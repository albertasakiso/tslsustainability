import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, MapPin } from 'lucide-react';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardSkeleton,
  MediaFrame,
  Section,
  SectionHeader,
} from '../../ui';
import {
  asRecordArray,
  calculateEventPricing,
  formatCurrency,
  formatDate,
  formatDateRange,
  formatDeliveryMode,
  formatEventStatus,
  formatNumber,
} from '../../../lib/format';
import type { CmsSectionRow, EventRow } from '../../../context/CmsContext';
import { resolveCmsCta, safeCmsHref } from '../../../lib/cmsSafety';
import { TSL_STORAGE_PUBLIC_BASE } from '../../../lib/mediaDefaults';

function DateBlock({ startDate }: { startDate: string }) {
  const month = formatDate(startDate, { month: 'short' });
  const day = formatDate(startDate, { day: '2-digit' });
  const year = formatDate(startDate, { year: 'numeric' });
  const fullDate = formatDate(startDate);

  return (
    <time
      dateTime={startDate}
      className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] px-2 py-2.5 text-center"
    >
      <span className="visually-hidden">{fullDate}</span>
      <span aria-hidden="true" className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
        {month}
      </span>
      <span
        aria-hidden="true"
        className="mt-0.5 font-display text-xl leading-none font-bold text-[#024526] tabular-nums"
      >
        {day}
      </span>
      <span aria-hidden="true" className="mt-1 text-[10px] font-semibold text-slate-600 tabular-nums">
        {year}
      </span>
    </time>
  );
}

function extractEventSlugFromHref(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/\/events\/([a-z0-9-]+)/i);
  return match ? match[1].toLowerCase() : null;
}

function isEventLapsed(ev: EventRow, nowMs: number): boolean {
  if (ev.status === 'completed' || ev.status === 'cancelled') return true;
  const endTs = Date.parse(ev.end_date || ev.start_date);
  return Number.isFinite(endTs) && endTs < nowMs;
}

function spotlightMentionsPastDate(spotlight: CmsSectionRow, nowMs: number): boolean {
  const combined = [
    spotlight.title ?? '',
    spotlight.subtitle ?? '',
    spotlight.body ?? '',
    JSON.stringify(spotlight.items ?? []),
  ].join(' ');
  // Detect explicit past calendar dates like "16–17 December 2026" or "Dec 16, 2026"
  const monthMatch = combined.match(
    /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(?:\d{1,2}\s*[-–]\s*)?(\d{1,2})?,?\s*(20\d{2})\b/i
  );
  if (monthMatch) {
    const parsed = Date.parse(`${monthMatch[0].replace(/[-–]\s*\d{1,2}/, '')}`);
    if (Number.isFinite(parsed) && parsed + 86_400_000 < nowMs) return true;
  }
  const dayFirstMatch = combined.match(
    /\b(?:\d{1,2}\s*[-–]\s*)?(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/i
  );
  if (dayFirstMatch) {
    const parsed = Date.parse(`${dayFirstMatch[1]} ${dayFirstMatch[2]} ${dayFirstMatch[3]}`);
    if (Number.isFinite(parsed) && parsed + 86_400_000 < nowMs) return true;
  }
  return false;
}

export function HomeEventsSection({
  spotlight,
  eventsHeader,
  upcomingEvents,
  allEvents = [],
  loading,
  onRegister,
}: {
  spotlight?: CmsSectionRow;
  eventsHeader?: CmsSectionRow;
  upcomingEvents: EventRow[];
  allEvents?: EventRow[];
  loading: boolean;
  onRegister: (event: EventRow) => void;
}) {
  // Auto-hide the entire upcoming events section cleanly when no future events are scheduled
  if (!loading && upcomingEvents.length === 0) {
    return null;
  }

  const nowMs = Date.now();
  const flagshipEvent = upcomingEvents[0] ?? null;

  // Determine whether CMS spotlight references a lapsed event or past calendar date
  const spotlightSlug =
    extractEventSlugFromHref(spotlight?.cta_primary_url) ||
    extractEventSlugFromHref(spotlight?.cta_secondary_url);
  const matchedUpcomingFromSpotlight = spotlightSlug
    ? upcomingEvents.find((ev) => ev.slug.toLowerCase() === spotlightSlug) ?? null
    : null;
  const matchedAnyFromSpotlight = spotlightSlug
    ? allEvents.find((ev) => ev.slug.toLowerCase() === spotlightSlug) ?? null
    : null;

  const isCmsSpotlightLapsed = Boolean(
    spotlight &&
      ((matchedAnyFromSpotlight && isEventLapsed(matchedAnyFromSpotlight, nowMs)) ||
        (spotlightSlug && !matchedUpcomingFromSpotlight && !matchedAnyFromSpotlight) ||
        spotlightMentionsPastDate(spotlight, nowMs))
  );

  const activeSpotlightEvent = matchedUpcomingFromSpotlight ?? flagshipEvent;
  const useCmsSpotlightCopy = Boolean(spotlight && !isCmsSpotlightLapsed);

  const flagshipQuote = activeSpotlightEvent ? calculateEventPricing(activeSpotlightEvent, 1) : null;
  const liveEventFacts: { label: string; value: string }[] = activeSpotlightEvent
    ? [
        {
          label: 'Schedule',
          value: formatDateRange(activeSpotlightEvent.start_date, activeSpotlightEvent.end_date),
        },
        {
          label: 'Format & Venue',
          value: [
            formatDeliveryMode(activeSpotlightEvent.delivery_mode),
            activeSpotlightEvent.location_name,
          ]
            .filter(Boolean)
            .join(' · '),
        },
        ...(flagshipQuote
          ? [
              {
                label: flagshipQuote.isEarlyBirdActive ? 'Early-Bird Fee' : 'Standard Fee',
                value:
                  flagshipQuote.unitPrice > 0
                    ? formatCurrency(flagshipQuote.unitPrice, flagshipQuote.currency)
                    : 'Complimentary',
              },
            ]
          : []),
        ...(activeSpotlightEvent.group_discount_percent > 0
          ? [
              {
                label: 'Corporate Teams',
                value: `${formatNumber(activeSpotlightEvent.group_discount_percent)}% savings for ${formatNumber(activeSpotlightEvent.group_discount_min_qty)}+ delegates`,
              },
            ]
          : []),
      ]
    : [];

  const cmsSpotlightFacts = useCmsSpotlightCopy
    ? asRecordArray<{ label?: string; value?: string }>(spotlight?.items)
    : [];
  const spotlightFacts = cmsSpotlightFacts.length > 0 ? cmsSpotlightFacts : liveEventFacts;

  const spotlightMediaUrl =
    (useCmsSpotlightCopy && spotlight?.media_url) ||
    activeSpotlightEvent?.cover_image_url ||
    `${TSL_STORAGE_PUBLIC_BASE}/events/ifrs-s1-s2-preparers-banner.webp`;
  const spotlightTitle =
    (useCmsSpotlightCopy && spotlight?.title?.trim()) || activeSpotlightEvent?.title || '';
  const spotlightSubtitle =
    (useCmsSpotlightCopy && spotlight?.subtitle?.trim()) ||
    activeSpotlightEvent?.subtitle ||
    (activeSpotlightEvent
      ? `${formatDateRange(activeSpotlightEvent.start_date, activeSpotlightEvent.end_date)}${
          activeSpotlightEvent.location_name ? ` · ${activeSpotlightEvent.location_name}` : ''
        }`
      : '');
  const spotlightBody =
    (useCmsSpotlightCopy && spotlight?.body?.trim()) || activeSpotlightEvent?.summary || '';
  const spotlightEyebrow =
    (useCmsSpotlightCopy && spotlight?.eyebrow?.trim()) || 'Flagship Upcoming Cohort';
  const spotlightDetailsUrl = activeSpotlightEvent
    ? `/events/${activeSpotlightEvent.slug}`
    : safeCmsHref(spotlight?.cta_secondary_url, '/events') || '/events';

  const eventsHeaderCta = resolveCmsCta(eventsHeader, 'primary', {
    label: 'View All Events',
    url: '/events',
  });

  return (
    <Section tone="tint" padding="md" border="bottom" container="default">
      {activeSpotlightEvent ? (
        <article className="mb-14 overflow-hidden rounded-2xl border border-[#0C6460]/25 bg-white shadow-[var(--shadow-sm)]">
          <div className="grid lg:grid-cols-12">
            <div className="flex items-center justify-center bg-slate-900/5 p-4 sm:p-6 lg:col-span-5">
              <MediaFrame
                src={spotlightMediaUrl}
                alt={
                  (useCmsSpotlightCopy && spotlight?.media_alt) ||
                  spotlightTitle ||
                  'Flagship workshop programme banner'
                }
                kind="poster"
                ratio="4/3"
                width={720}
                height={540}
                className="w-full border-slate-200/80 bg-white"
              />
            </div>

            <div className="flex min-w-0 flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-10">
              <div className="flex flex-wrap items-center gap-2">
                <Badge label={spotlightEyebrow} tone="amber" />
                <Badge label="ISSB Training Partner" tone="teal" />
              </div>

              <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-3xl">
                {spotlightTitle}
              </h2>

              {spotlightSubtitle ? (
                <p className="mt-2 text-sm font-semibold text-[#0C6460] break-words [overflow-wrap:anywhere]">
                  {spotlightSubtitle}
                </p>
              ) : null}

              {spotlightBody ? (
                <p className="mt-3 text-sm leading-relaxed text-slate-700 break-words [overflow-wrap:anywhere] sm:text-base">
                  {spotlightBody}
                </p>
              ) : null}

              {spotlightFacts.length > 0 ? (
                <dl className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/90 p-4 sm:grid-cols-2">
                  {spotlightFacts.map((fact, idx) => (
                    <div key={`${fact.label}-${idx}`} className="min-w-0">
                      <dt className="text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">
                        {fact.label}
                      </dt>
                      <dd className="mt-0.5 text-xs font-semibold text-slate-900 tabular-nums">
                        {fact.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => onRegister(activeSpotlightEvent)}
                  iconRight={
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  }
                >
                  {(useCmsSpotlightCopy && spotlight?.cta_primary_label?.trim()) ||
                    'Book Individual or Group Seats'}
                </Button>

                <ButtonLink to={spotlightDetailsUrl} variant="secondary" size="lg">
                  {(useCmsSpotlightCopy && spotlight?.cta_secondary_label?.trim()) ||
                    'View Programme & Fees'}
                </ButtonLink>
              </div>
            </div>
          </div>
        </article>
      ) : null}

      <SectionHeader
        eyebrow={eventsHeader?.eyebrow || 'Workshops & Executive Cohorts'}
        title={eventsHeader?.title || 'Upcoming TSL Events & Registration'}
        lede={
          eventsHeader?.subtitle ||
          'Reserve individual or corporate group seats with documented early-bird rates, 10% savings for teams of three or more, and proforma invoicing.'
        }
        action={
          eventsHeaderCta ? (
            <ButtonLink
              to={eventsHeaderCta.url}
              external={eventsHeaderCta.external}
              variant="link"
              className="min-h-11 py-2"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              {eventsHeaderCta.label}
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="mt-8">
        {loading && upcomingEvents.length === 0 ? (
          <CardSkeleton count={3} />
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {upcomingEvents.map((ev) => {
              const quote = calculateEventPricing(ev, 1);
              const status = formatEventStatus(ev.status);

              return (
                <Card
                  key={ev.id}
                  hoverable
                  padding="md"
                  media={
                    ev.cover_image_url ? (
                      <MediaFrame
                        src={ev.cover_image_url}
                        alt={ev.title}
                        ratio="16/10"
                        width={640}
                        height={400}
                        className="rounded-none border-0 border-b border-slate-100"
                      />
                    ) : undefined
                  }
                  footer={
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <span className="font-display text-lg font-bold text-[#024526] tabular-nums">
                            {formatCurrency(quote.unitPrice, quote.currency)}
                          </span>
                          {quote.isEarlyBirdActive ? (
                            <span className="text-xs text-slate-500 line-through tabular-nums">
                              {formatCurrency(quote.regularPrice, quote.currency)}
                            </span>
                          ) : null}
                        </div>
                        {ev.group_discount_percent > 0 ? (
                          <span className="text-xs font-semibold text-[#B45309] tabular-nums">
                            {formatNumber(ev.group_discount_percent)}% off{' '}
                            {formatNumber(ev.group_discount_min_qty)}+ delegates
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onRegister(ev)}
                          className="flex-1"
                        >
                          Register
                        </Button>
                        <ButtonLink to={`/events/${ev.slug}`} variant="secondary" size="sm">
                          Details
                        </ButtonLink>
                      </div>
                    </div>
                  }
                >
                  <div className="flex items-start gap-4">
                    <DateBlock startDate={ev.start_date} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge label={status.label} tone={status.tone} />
                        <Badge label={formatDeliveryMode(ev.delivery_mode)} tone="slate" />
                      </div>
                      <h3 className="mt-2.5 text-base leading-snug font-bold text-slate-900">
                        <Link
                          to={`/events/${ev.slug}`}
                          className="transition-colors hover:text-[#0C6460]"
                        >
                          {ev.title}
                        </Link>
                      </h3>
                    </div>
                  </div>

                  <ul role="list" className="mt-4 space-y-1.5 text-xs text-slate-600">
                    <li className="flex items-start gap-2">
                      <Calendar
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0C6460]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="visually-hidden">Dates: </span>
                      <span className="min-w-0 tabular-nums">
                        {formatDateRange(ev.start_date, ev.end_date)}
                      </span>
                    </li>
                    {ev.location_name ? (
                      <li className="flex items-start gap-2">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="visually-hidden">Venue: </span>
                        <span className="min-w-0">{ev.location_name}</span>
                      </li>
                    ) : null}
                  </ul>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </Section>
  );
}

import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, MapPin } from 'lucide-react';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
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

export function HomeEventsSection({
  spotlight,
  eventsHeader,
  upcomingEvents,
  loading,
  onRegister,
}: {
  spotlight?: CmsSectionRow;
  eventsHeader?: CmsSectionRow;
  upcomingEvents: EventRow[];
  loading: boolean;
  onRegister: (event: EventRow) => void;
}) {
  const spotlightFacts = asRecordArray<{ label?: string; value?: string }>(spotlight?.items);
  const flagshipEvent = upcomingEvents[0];
  const spotlightPrimaryUrl = safeCmsHref(spotlight?.cta_primary_url, '/events') || '/events';
  const spotlightSecondaryCta = resolveCmsCta(spotlight, 'secondary', {
    label: 'View Programme & Fees',
    url: spotlightPrimaryUrl,
  });
  const eventsHeaderCta = resolveCmsCta(eventsHeader, 'primary', {
    label: 'View All Events',
    url: '/events',
  });

  return (
    <Section tone="tint" padding="md" border="bottom" container="default">
      {spotlight ? (
        <article className="mb-14 overflow-hidden rounded-2xl border border-[#0C6460]/25 bg-white shadow-[var(--shadow-sm)]">
          <div className="grid lg:grid-cols-12">
            <div className="flex items-center justify-center bg-slate-900/5 p-4 sm:p-6 lg:col-span-5">
              <MediaFrame
                src={
                  spotlight.media_url ||
                  `${TSL_STORAGE_PUBLIC_BASE}/events/ifrs-s1-s2-preparers-banner.webp`
                }
                alt={spotlight.media_alt || spotlight.title || 'Flagship workshop programme banner'}
                kind="poster"
                ratio="4/3"
                width={720}
                height={540}
                className="w-full border-slate-200/80 bg-white"
              />
            </div>

            <div className="flex min-w-0 flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-10">
              <div className="flex flex-wrap items-center gap-2">
                <Badge label={spotlight.eyebrow || 'Flagship Upcoming Cohort'} tone="amber" />
                <Badge label="ISSB Training Partner" tone="teal" />
              </div>

              <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-3xl">
                {spotlight.title}
              </h2>

              {spotlight.subtitle ? (
                <p className="mt-2 text-sm font-semibold text-[#0C6460] break-words [overflow-wrap:anywhere]">
                  {spotlight.subtitle}
                </p>
              ) : null}

              {spotlight.body ? (
                <p className="mt-3 text-sm leading-relaxed text-slate-700 break-words [overflow-wrap:anywhere] sm:text-base">
                  {spotlight.body}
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
                {flagshipEvent ? (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => onRegister(flagshipEvent)}
                    iconRight={
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    }
                  >
                    {spotlight.cta_primary_label?.trim() || 'Book Individual or Group Seats'}
                  </Button>
                ) : spotlight.cta_primary_label?.trim() ? (
                  <ButtonLink
                    to={spotlightPrimaryUrl}
                    variant="primary"
                    size="lg"
                    iconRight={
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    }
                  >
                    {spotlight.cta_primary_label.trim()}
                  </ButtonLink>
                ) : null}

                {spotlightSecondaryCta ? (
                  <ButtonLink
                    to={spotlightSecondaryCta.url}
                    external={spotlightSecondaryCta.external}
                    variant="secondary"
                    size="lg"
                  >
                    {spotlightSecondaryCta.label}
                  </ButtonLink>
                ) : null}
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
        ) : upcomingEvents.length === 0 ? (
          <EmptyState
            icon={<Calendar className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
            title="Upcoming Workshop Schedule"
            description="New open-enrolment cohorts and executive roundtables are announced here as dates are confirmed. Contact our Accra desk for bespoke in-house cohorts."
            actionLabel="Browse Event Archive"
            actionTo="/events"
          />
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

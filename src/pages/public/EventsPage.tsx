import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  Images,
  MapPin,
  Users,
} from 'lucide-react';
import { AdCampaignEngine } from '../../components/ads/AdCampaignEngine';
import {
  CalendarFeedSubscribeButton,
  CalendarSyncMenu,
} from '../../components/events/CalendarSyncMenu';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
  MediaFrame,
  PageHero,
  Section,
  Tabs,
  type TabItem,
} from '../../components/ui';
import { useCms, type EventRow } from '../../context/CmsContext';
import {
  calculateEventPricing,
  formatCurrency,
  formatDate,
  formatDateRange,
  formatDeliveryMode,
  formatEventStatus,
  formatTimeRange,
} from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

function extractDateBadgeParts(startIso: string, endIso: string): {
  month: string;
  dayRange: string;
  year: string;
} {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime())) {
    return { month: 'TBD', dayRange: '—', year: '' };
  }
  const month = formatDate(startIso, { month: 'short' }).toUpperCase();
  const year = formatDate(startIso, { year: 'numeric' });
  const startDay = formatDate(startIso, { day: 'numeric' });
  const endDay = Number.isNaN(end.getTime()) ? '' : formatDate(endIso, { day: 'numeric' });
  const endMonth = Number.isNaN(end.getTime())
    ? ''
    : formatDate(endIso, { month: 'short' }).toUpperCase();

  const dayRange =
    endDay && endDay !== startDay && endMonth === month ? `${startDay}–${endDay}` : startDay;

  return { month, dayRange, year };
}

function isUpcomingEvent(ev: EventRow): boolean {
  return (
    ev.status === 'registration_open' || ev.status === 'published' || ev.status === 'sold_out'
  );
}

export function EventsPage() {
  const { events, articles, loading, openEventRegistration } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const [callbackStatus, setCallbackStatus] = useState<{
    checked: boolean;
    ok?: boolean;
    message?: string;
  }>({ checked: false });

  const rawStatus = searchParams.get('status') || 'upcoming';
  const statusFilter =
    rawStatus === 'past' ? 'completed' : rawStatus === 'all' || rawStatus === 'completed' ? rawStatus : 'upcoming';
  const modeFilter = searchParams.get('mode') || 'all';
  const categoryFilter = searchParams.get('category') || 'all';

  // Handle gateway redirect callbacks landing on /events/payment-callback
  useEffect(() => {
    const reference = searchParams.get('reference') || searchParams.get('trxref');
    const provider = searchParams.get('provider');
    if (!reference) return;

    let cancelled = false;
    async function verifyCallback() {
      try {
        const res = await fetch('/api/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify',
            reference,
            provider_key: provider || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          message?: string;
          payment_status?: string;
        };
        if (!cancelled) {
          setCallbackStatus({
            checked: true,
            ok: Boolean(data.ok),
            message:
              data.message ||
              (data.ok
                ? `Payment reference ${reference} verified (${data.payment_status ?? 'confirmed'}).`
                : `Could not confirm payment reference ${reference}.`),
          });
        }
      } catch {
        if (!cancelled) {
          setCallbackStatus({
            checked: true,
            ok: false,
            message: 'Unable to contact payment verification right now. Please check your confirmation email.',
          });
        }
      }
    }
    void verifyCallback();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      if (ev.category) set.add(ev.category);
    }
    return Array.from(set);
  }, [events]);

  const counts = useMemo(() => {
    let upcoming = 0;
    let completed = 0;
    for (const ev of events) {
      if (isUpcomingEvent(ev)) upcoming += 1;
      if (ev.status === 'completed') completed += 1;
    }
    return { upcoming, completed, all: events.length };
  }, [events]);

  const filtered = useMemo(() => {
    const list = events.filter((ev) => {
      if (statusFilter === 'upcoming' && !isUpcomingEvent(ev)) return false;
      if (statusFilter === 'completed' && ev.status !== 'completed') return false;
      if (modeFilter !== 'all' && ev.delivery_mode !== modeFilter) return false;
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      return true;
    });

    return list.sort((a, b) => {
      const aTime = new Date(a.start_date).getTime();
      const bTime = new Date(b.start_date).getTime();
      // Upcoming chronological (soonest first); past/all reverse chronological
      return statusFilter === 'upcoming' ? aTime - bTime : bTime - aTime;
    });
  }, [events, statusFilter, modeFilter, categoryFilter]);

  const pastArchivePreview = useMemo(
    () =>
      events
        .filter((ev) => ev.status === 'completed')
        .sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime()),
    [events]
  );

  // Map completed events to matching Insights recap articles when available
  function findRecapArticleSlug(ev: EventRow): string | null {
    const lowerSlug = ev.slug.toLowerCase();
    const match = articles.find(
      (art) =>
        (lowerSlug.includes('summit') && art.slug.toLowerCase().includes('summit')) ||
        (lowerSlug.includes('roundtable') && art.slug.toLowerCase().includes('roundtable'))
    );
    return match ? match.slug : null;
  }

  usePageSeo({
    title: 'Workshops, Roundtables & ESG Summits',
    description:
      'Register online for TSL Sustainability and TSL Academy executive workshops, IFRS S1 and S2 intensive cohorts, roundtables, and Africa Global ESG Summits with QR passes and calendar sync.',
    path: '/events',
    image: `${TSL_STORAGE_PUBLIC_BASE}/events/panel.webp`,
  });

  function updateParams(nextStatus: string, nextMode = modeFilter, nextCategory = categoryFilter) {
    const p = new URLSearchParams();
    if (nextStatus !== 'upcoming') p.set('status', nextStatus);
    if (nextMode !== 'all') p.set('mode', nextMode);
    if (nextCategory !== 'all') p.set('category', nextCategory);
    setSearchParams(p, { replace: true });
  }

  const statusTabs: TabItem[] = [
    { id: 'upcoming', label: 'Upcoming & Open', count: counts.upcoming },
    { id: 'completed', label: 'Past Events Archive', count: counts.completed },
    { id: 'all', label: 'All Events', count: counts.all },
  ];

  return (
    <>
      <PageHero
        eyebrow="Workshops, Roundtables & Summits"
        title="TSL Sustainability & TSL Academy Events"
        lede="Register for upcoming IFRS S1 and S2 executive workshops and virtual clinics, or browse archives of our Accra roundtables and the Africa Global ESG Summit."
        mediaUrl={`${TSL_STORAGE_PUBLIC_BASE}/events/panel.webp`}
        mediaAlt="Panel speakers during a TSL Sustainability summit in Accra"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Events' }]}
      />

      <Section tone="plain" padding="md" container="default">
        {callbackStatus.checked ? (
          <div
            role="status"
            aria-live="polite"
            className={`mb-8 rounded-xl border p-4 text-sm font-medium ${
              callbackStatus.ok
                ? 'border-emerald-200 bg-emerald-50 text-[#024526]'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            {callbackStatus.message}
          </div>
        ) : null}

        {/* Live Calendar Feed Utility Bar */}
        <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-[#0C6460]/20 bg-[#EFFDFC]/70 p-4 sm:flex-row sm:items-center sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
              Calendar Sync
            </p>
            <p className="mt-0.5 text-sm text-slate-700">
              Subscribe to the live <span translate="no">TSL Academy</span> events feed to receive
              new workshop cohorts and roundtables directly in your calendar application.
            </p>
          </div>
          <div className="shrink-0">
            <CalendarFeedSubscribeButton />
          </div>
        </div>

        {/* URL-Synced Tabs, Mode & Category Filters */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] sm:p-5">
          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
            <Tabs
              items={statusTabs}
              value={statusFilter}
              onChange={(nextStatus) => updateParams(nextStatus)}
              ariaLabel="Filter events by status"
              tabsOnly
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <p className="text-xs font-medium text-slate-600 tabular-nums">
                Showing {filtered.length} {filtered.length === 1 ? 'event' : 'events'}
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="event-mode-filter"
                    className="shrink-0 text-xs font-semibold text-slate-600"
                  >
                    Delivery Mode
                  </label>
                  <select
                    id="event-mode-filter"
                    name="mode"
                    value={modeFilter}
                    onChange={(e) => updateParams(statusFilter, e.target.value, categoryFilter)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 sm:w-44"
                  >
                    <option value="all">All Formats</option>
                    <option value="in_person">In-Person</option>
                    <option value="virtual">Virtual Live</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>

                {categories.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="event-category-filter"
                      className="shrink-0 text-xs font-semibold text-slate-600"
                    >
                      Category
                    </label>
                    <select
                      id="event-category-filter"
                      name="category"
                      value={categoryFilter}
                      onChange={(e) => updateParams(statusFilter, modeFilter, e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 sm:w-48"
                    >
                      <option value="all">All Categories</option>
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            </div>
          </form>
        </search>

        {/* Events List */}
        <div className="mt-8" aria-live="polite">
          <h2 className="visually-hidden">Events Directory</h2>
          {loading && events.length === 0 ? (
            <CardSkeleton count={4} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No events match these filters"
              description="Reset the status, delivery mode, or category filters to view all upcoming TSL Academy workshops and past flagship summits."
              actionLabel="View All Events"
              onAction={() => updateParams('all', 'all', 'all')}
            />
          ) : (
            <div className="space-y-6">
              {filtered.map((ev) => {
                const quote = calculateEventPricing(ev, 1);
                const groupMin = Math.max(3, ev.group_discount_min_qty || 3);
                const groupQuote = calculateEventPricing(ev, groupMin);
                const status = formatEventStatus(ev.status);
                const canRegister = ev.status === 'registration_open' || ev.status === 'published';
                const dateBadge = extractDateBadgeParts(ev.start_date, ev.end_date);
                const recapSlug = ev.status === 'completed' ? findRecapArticleSlug(ev) : null;

                return (
                  <article
                    key={ev.id}
                    className="overflow-visible rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-xs)] transition-[box-shadow,border-color] duration-200 hover:border-[#0C6460]/35 hover:shadow-[var(--shadow-md)]"
                  >
                    <div className="grid lg:grid-cols-12">
                      {/* Media Column */}
                      <div className="overflow-hidden rounded-t-2xl border-b border-slate-200 bg-slate-900/5 lg:col-span-4 lg:rounded-t-none lg:rounded-l-2xl lg:border-r lg:border-b-0">
                        <MediaFrame
                          src={
                            ev.cover_image_url ||
                            `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`
                          }
                          alt={ev.title}
                          ratio="auto"
                          width={640}
                          height={480}
                          className="aspect-[4/3] w-full rounded-none border-0 lg:aspect-auto lg:h-full lg:min-h-64"
                        />
                      </div>

                      {/* Event Editorial Content */}
                      <div className="flex min-w-0 flex-col justify-between p-6 sm:p-8 lg:col-span-8">
                        <div>
                          <div className="flex items-start gap-4">
                            {/* Architectural Date Block */}
                            <div
                              aria-hidden="true"
                              className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] px-2 py-2.5 text-center tabular-nums"
                            >
                              <span className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
                                {dateBadge.month}
                              </span>
                              <span className="mt-0.5 font-display text-lg leading-tight font-extrabold text-[#024526]">
                                {dateBadge.dayRange}
                              </span>
                              <span className="mt-0.5 text-[10px] font-semibold text-slate-600">
                                {dateBadge.year}
                              </span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge label={status.label} tone={status.tone} />
                                <Badge label={formatDeliveryMode(ev.delivery_mode)} tone="teal" />
                                {ev.category ? <Badge label={ev.category} tone="slate" /> : null}
                              </div>

                              <h3 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                                <Link
                                  to={`/events/${ev.slug}`}
                                  className="transition-colors hover:text-[#0C6460]"
                                >
                                  {ev.title}
                                </Link>
                              </h3>
                            </div>
                          </div>

                          {ev.summary ? (
                            <p className="mt-3.5 text-sm leading-relaxed text-slate-600">
                              {ev.summary}
                            </p>
                          ) : null}

                          <ul
                            role="list"
                            className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-slate-700"
                          >
                            <li className="flex items-center gap-1.5">
                              <Calendar
                                className="h-4 w-4 shrink-0 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span className="visually-hidden">Dates: </span>
                              <span>{formatDateRange(ev.start_date, ev.end_date)}</span>
                            </li>
                            <li className="flex items-center gap-1.5 tabular-nums">
                              <Clock
                                className="h-4 w-4 shrink-0 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span className="visually-hidden">Daily hours: </span>
                              <span>{formatTimeRange(ev.start_date, ev.end_date)}</span>
                            </li>
                            {ev.location_name ? (
                              <li className="flex items-center gap-1.5">
                                <MapPin
                                  className="h-4 w-4 shrink-0 text-[#0C6460]"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span className="visually-hidden">Venue: </span>
                                <span>{ev.location_name}</span>
                              </li>
                            ) : null}
                            {ev.capacity && canRegister ? (
                              <li className="flex items-center gap-1.5 tabular-nums">
                                <Users
                                  className="h-4 w-4 shrink-0 text-[#0C6460]"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span className="visually-hidden">Availability: </span>
                                <span>
                                  {Math.max(0, ev.capacity - ev.registered_count)} of {ev.capacity}{' '}
                                  seats available
                                </span>
                              </li>
                            ) : null}
                          </ul>
                        </div>

                        {/* Pricing & Actions Footer */}
                        <div className="mt-6 flex flex-col justify-between gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-end">
                          <div className="min-w-0">
                            {canRegister && ev.regular_price !== null ? (
                              <div>
                                <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                                  {ev.group_discount_percent > 0 ? 'Fee From' : 'Delegate Fee'}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                                  <span className="text-xl font-extrabold text-[#024526] tabular-nums">
                                    {formatCurrency(
                                      ev.group_discount_percent > 0
                                        ? groupQuote.effectivePerSeat
                                        : quote.unitPrice,
                                      quote.currency
                                    )}
                                  </span>
                                  {quote.isEarlyBirdActive ? (
                                    <>
                                      <span className="text-sm text-slate-500 line-through tabular-nums">
                                        {formatCurrency(quote.regularPrice, quote.currency)}
                                      </span>
                                      <Badge label="Early-Bird Active" tone="amber" />
                                    </>
                                  ) : null}
                                </div>
                                {ev.group_discount_percent > 0 ? (
                                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                    Single seat {formatCurrency(quote.unitPrice, quote.currency)} ·{' '}
                                    {ev.group_discount_percent}% off for {groupMin}+ delegates
                                  </p>
                                ) : null}
                              </div>
                            ) : (
                              <div>
                                <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                                  Archive Record
                                </p>
                                <p className="mt-0.5 text-sm font-semibold text-slate-700">
                                  Completed Convening &amp; Highlights
                                </p>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            {canRegister ? (
                              <>
                                <Button
                                  variant="primary"
                                  onClick={() => openEventRegistration(ev)}
                                  iconRight={
                                    <ArrowRight
                                      className="h-4 w-4"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  }
                                >
                                  Register Online
                                </Button>
                                <ButtonLink to={`/events/${ev.slug}`} variant="secondary">
                                  Agenda &amp; Pricing
                                </ButtonLink>
                                <CalendarSyncMenu event={ev} variant="compact" align="end" />
                              </>
                            ) : (
                              <>
                                <ButtonLink to={`/events/${ev.slug}`} variant="secondary">
                                  Event Archive
                                </ButtonLink>
                                {recapSlug ? (
                                  <ButtonLink
                                    to={`/insights/${recapSlug}`}
                                    variant="ghost"
                                    className="border border-slate-200"
                                    iconLeft={
                                      <BookOpen
                                        className="h-4 w-4 text-[#0C6460]"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    }
                                  >
                                    Read Recap
                                  </ButtonLink>
                                ) : null}
                                <ButtonLink
                                  to="/gallery"
                                  variant="ghost"
                                  className="border border-slate-200"
                                  iconLeft={
                                    <Images
                                      className="h-4 w-4 text-[#0C6460]"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  }
                                >
                                  Photo Gallery
                                </ButtonLink>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Past Events Archive Summary Strip when viewing Upcoming tab */}
        {statusFilter === 'upcoming' && pastArchivePreview.length > 0 ? (
          <div className="mt-14 border-t border-slate-200 pt-10">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Convening Track Record
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
                  Past Events Archive &amp; Recaps
                </h2>
              </div>
              <Button
                variant="secondary"
                onClick={() => updateParams('completed', 'all', 'all')}
              >
                Browse Past Archive ({pastArchivePreview.length})
              </Button>
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {pastArchivePreview.map((pastEv) => {
                const recapSlug = findRecapArticleSlug(pastEv);
                return (
                  <Card key={pastEv.id} tone="subtle" padding="md">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge label="Completed" tone="slate" />
                      <span className="text-xs font-medium text-slate-600 tabular-nums">
                        {formatDateRange(pastEv.start_date, pastEv.end_date)}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-base font-bold text-slate-900">
                      <Link
                        to={`/events/${pastEv.slug}`}
                        className="transition-colors hover:text-[#0C6460]"
                      >
                        {pastEv.title}
                      </Link>
                    </h3>
                    {pastEv.location_name ? (
                      <p className="mt-1 text-xs text-slate-600">{pastEv.location_name}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                      <Link
                        to={`/events/${pastEv.slug}`}
                        className="inline-flex min-h-11 items-center text-[#0C6460] hover:text-[#024526] hover:underline"
                      >
                        View Programme Archive
                      </Link>
                      {recapSlug ? (
                        <Link
                          to={`/insights/${recapSlug}`}
                          className="inline-flex min-h-11 items-center text-[#0C6460] hover:text-[#024526] hover:underline"
                        >
                          Read Summit Recap
                        </Link>
                      ) : null}
                      <Link
                        to="/gallery"
                        className="inline-flex min-h-11 items-center text-slate-700 hover:text-[#0C6460] hover:underline"
                      >
                        Event Photos
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-10">
          <AdCampaignEngine placement="inline_banner" />
        </div>
      </Section>
    </>
  );
}

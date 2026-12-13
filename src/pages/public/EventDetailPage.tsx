import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { CalendarSyncMenu } from '../../components/events/CalendarSyncMenu';
import { isPosterOrFlyerImage } from '../../components/events/calendarSync';
import { EarlyBirdCountdown } from '../../components/sections/programs/EarlyBirdCountdown';
import { PartnersSponsorsSection } from '../../components/sections/PartnersSponsorsSection';
import { ShareActions } from '../../components/sections/programs/ShareActions';
import {
  SpeakerProfileDialog,
  type EventSpeakerProfile,
} from '../../components/sections/programs/SpeakerProfileDialog';
import {
  Accordion,
  Badge,
  Button,
  ButtonLink,
  Card,
  Container,
  EmptyState,
  MediaFrame,
  PageHero,
  Section,
  Skeleton,
  type AccordionItem,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import {
  asRecordArray,
  asStringArray,
  calculateEventPricing,
  formatCurrency,
  formatDate,
  formatDateRange,
  formatDeliveryMode,
  formatEventStatus,
  formatTimeRange,
  normalizePhoneHref,
} from '../../lib/format';
import { usePageSeo } from '../../lib/seo';
import { trackFunnelEvent } from '../../lib/telemetry';

interface AgendaItem extends Record<string, unknown> {
  day?: string;
  time?: string;
  session?: string;
  title?: string;
}

interface PartnerItem extends Record<string, unknown> {
  name?: string;
  badge?: string;
  logo_url?: string;
}

export function EventDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { events, programs, loading, openEventRegistration } = useCms();
  const consumedRegisterRef = useRef<string | null>(null);

  const [selectedSpeaker, setSelectedSpeaker] = useState<EventSpeakerProfile | null>(null);
  const [callbackStatus, setCallbackStatus] = useState<{
    checked: boolean;
    ok?: boolean;
    message?: string;
  }>({ checked: false });

  const event = events.find((e) => e.slug === slug);
  const linkedProgram = event?.program_id
    ? programs.find((p) => p.id === event.program_id)
    : undefined;

  // Auto-open registration modal once when navigated with ?register=1 (from WebMCP or Ad links)
  useEffect(() => {
    if (
      event &&
      searchParams.get('register') === '1' &&
      consumedRegisterRef.current !== event.id &&
      (event.status === 'registration_open' || event.status === 'published')
    ) {
      consumedRegisterRef.current = event.id;
      openEventRegistration(event);
      const next = new URLSearchParams(searchParams);
      next.delete('register');
      setSearchParams(next, { replace: true });
    }
  }, [event, searchParams, setSearchParams, openEventRegistration]);

  // Verify returning payment gateway callback if payment params present
  useEffect(() => {
    const reference =
      searchParams.get('reference') ||
      searchParams.get('trxref') ||
      searchParams.get('tx_ref') ||
      searchParams.get('session_id');
    const transactionId = searchParams.get('transaction_id');
    const sessionId = searchParams.get('session_id');
    const provider = searchParams.get('provider');
    if (!reference && !transactionId) return;

    let cancelled = false;
    async function verifyPayment() {
      try {
        const res = await fetch('/api/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify',
            reference: reference || undefined,
            transaction_id: transactionId || sessionId || undefined,
            provider_key: provider || undefined,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          verified?: boolean;
          status?: string;
          payment_status?: string;
          message?: string;
          error?: string;
        };
        const isVerified = Boolean(res.ok && data.ok && data.verified === true);
        const displayRef = reference || transactionId || '';
        const statusLabel = data.status ?? data.payment_status ?? (isVerified ? 'paid' : 'unverified');
        if (!cancelled) {
          if (isVerified) {
            trackFunnelEvent('payment_completed', {
              ctaId: 'payment_callback_verified',
              ctaLabel: slug || 'event_payment',
              metadata: { event_slug: slug || '', provider: provider || 'gateway' },
            });
          }
          setCallbackStatus({
            checked: true,
            ok: isVerified,
            message: isVerified
              ? data.message ||
                `Payment reference ${displayRef} verified (${statusLabel}). Your registration is confirmed.`
              : data.error ||
                data.message ||
                `Payment reference ${displayRef} has not been confirmed yet (status: ${statusLabel}).`,
          });
        }
      } catch {
        if (!cancelled) {
          setCallbackStatus({
            checked: true,
            ok: false,
            message:
              'Unable to contact payment verification endpoint right now. Please check your confirmation email or contact our finance desk.',
          });
        }
      }
    }
    void verifyPayment();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const quoteSingle = event ? calculateEventPricing(event, 1) : null;
  const groupMinQty = event ? Math.max(3, event.group_discount_min_qty || 3) : 3;
  const quoteGroup = event ? calculateEventPricing(event, groupMinQty) : null;

  const agenda = asRecordArray<AgendaItem>(event?.agenda);
  const speakers = asRecordArray<EventSpeakerProfile & Record<string, unknown>>(event?.speakers);
  const inclusions = asStringArray(event?.inclusions);
  const partners = asRecordArray<PartnerItem>(event?.partner_logos);
  const contactPhones = asStringArray(event?.contact_phones);

  // Group agenda items cleanly by day preserving sequence
  const agendaByDay = useMemo(() => {
    const groups: { day: string; items: AgendaItem[] }[] = [];
    const lookup = new Map<string, AgendaItem[]>();

    for (const item of agenda) {
      const dayLabel = item.day?.trim() || 'Event Schedule';
      let bucket = lookup.get(dayLabel);
      if (!bucket) {
        bucket = [];
        lookup.set(dayLabel, bucket);
        groups.push({ day: dayLabel, items: bucket });
      }
      bucket.push(item);
    }
    return groups;
  }, [agenda]);

  // Event-specific formal FAQs
  const faqItems: AccordionItem[] = useMemo(() => {
    if (!event || !quoteSingle || !quoteGroup) return [];
    const items: AccordionItem[] = [];

    const isPaidEvent = event.require_payment !== false && quoteSingle.totalAmount > 0;
    const isOnlineCheckoutAvailable = isPaidEvent && event.online_payment_enabled !== false;

    if (isPaidEvent) {
      items.push({
        id: 'faq-billing',
        title: 'Can our organization settle delegate fees by corporate bank transfer or proforma invoice?',
        content: (
          <p>
            Yes. Select Bank Transfer / Corporate Proforma Invoice during online registration to
            generate an immediate proforma invoice bearing your invoice number and registration
            reference for procurement approval, EFT, or cheque settlement.
            {isOnlineCheckoutAvailable
              ? ' Online settlement via Paystack (Mobile Money and Visa/Mastercard) is also available.'
              : ' For this session, fees are settled via Bank Transfer / Corporate Proforma Invoice rather than online card checkout.'}
          </p>
        ),
      });
    }

    if (event.group_discount_percent > 0 && isPaidEvent) {
      items.push({
        id: 'faq-group',
        title: `How does the ${event.group_discount_percent}% corporate group reduction apply?`,
        content: (
          <p>
            When registering {groupMinQty} or more participants from the same institution in a single
            group booking, the {event.group_discount_percent}% reduction is calculated automatically
            at checkout, reducing the effective fee to{' '}
            <strong className="tabular-nums">
              {formatCurrency(quoteGroup.effectivePerSeat, quoteGroup.currency)}
            </strong>{' '}
            per participant. Each nominated delegate still receives an individual QR check-in pass,
            6-digit check-in PIN, and lanyard badge.
          </p>
        ),
      });
    }

    items.push({
      id: 'faq-pass-calendar',
      title: 'What do delegates receive immediately after completing registration?',
      content: (
        <p>
          Registrants immediately receive on-screen a registration code,{' '}
          {isPaidEvent ? 'proforma invoice, ' : ''}printable physical name badges, individual QR
          check-in passes with a 6-digit check-in PIN, and direct Google Calendar, Outlook, and
          Apple Calendar (.ics) sync links.{' '}
          {isPaidEvent
            ? 'Official email receipts and calendar invitations are dispatched automatically after online payment verification or upon manual confirmation by our Accra coordination desk.'
            : 'Official follow-up correspondence is issued by our Accra coordination desk.'}
        </p>
      ),
    });

    items.push({
      id: 'faq-certificate',
      title: 'Are certificates issued and verifiable by employers or regulators?',
      content: (
        <p>
          Participants who attend the sessions receive an official TSL Academy Certificate of
          Participation or Completion with a unique verification code. Employers, auditors, and
          regulators can confirm authenticity at any time via the{' '}
          <Link to="/verify" className="font-semibold text-[#0C6460] underline underline-offset-2">
            Certificate Verification portal
          </Link>
          .
        </p>
      ),
    });

    items.push({
      id: 'faq-substitution',
      title: 'What is the policy for delegate substitutions or attendance mode changes?',
      content: (
        <p>
          Organizations may nominate a substitute delegate prior to the start of the event by
          notifying our coordination desk at{' '}
          <a
            href={`mailto:${event.contact_email || 'u.abiba@tslsustainability.com'}`}
            className="font-semibold text-[#0C6460] underline underline-offset-2"
          >
            {event.contact_email || 'u.abiba@tslsustainability.com'}
          </a>{' '}
          with the registration code and replacement participant details.
        </p>
      ),
    });

    return items;
  }, [event, quoteSingle, quoteGroup, groupMinQty]);

  usePageSeo({
    title: event ? event.title : 'Event Details',
    description:
      event?.summary ||
      'Agenda, speakers, transparent pricing tiers, venue logistics, and online registration for TSL Sustainability and TSL Academy events.',
    path: `/events/${slug ?? ''}`,
    image: event?.cover_image_url || undefined,
    type: 'event',
    noIndex: !loading && !event,
    jsonLd: event
      ? {
          '@context': 'https://schema.org',
          '@type': 'Event',
          name: event.title,
          description: event.summary || event.description,
          startDate: event.start_date,
          endDate: event.end_date,
          eventAttendanceMode:
            event.delivery_mode === 'virtual'
              ? 'https://schema.org/OnlineEventAttendanceMode'
              : event.delivery_mode === 'hybrid'
                ? 'https://schema.org/MixedEventAttendanceMode'
                : 'https://schema.org/OfflineEventAttendanceMode',
          eventStatus:
            event.status === 'cancelled'
              ? 'https://schema.org/EventCancelled'
              : 'https://schema.org/EventScheduled',
          image: event.cover_image_url ? [event.cover_image_url] : undefined,
          location:
            event.delivery_mode === 'virtual'
              ? {
                  '@type': 'VirtualLocation',
                  url: `https://tslsustainability.com/events/${event.slug}`,
                }
              : {
                  '@type': 'Place',
                  name: event.location_name || 'Accra, Ghana',
                  address: event.location_address || 'Accra, Ghana',
                },
          performer:
            speakers.length > 0
              ? speakers.map((sp) => ({
                  '@type': 'Person',
                  name: sp.name,
                  jobTitle: sp.role || undefined,
                }))
              : undefined,
          organizer: {
            '@type': 'Organization',
            name: 'TSL Sustainability & TSL Academy',
            url: 'https://tslsustainability.com',
          },
          offers:
            quoteSingle && event.regular_price !== null
              ? {
                  '@type': 'Offer',
                  price: quoteSingle.unitPrice,
                  priceCurrency: quoteSingle.currency,
                  url: `https://tslsustainability.com/events/${event.slug}`,
                  availability:
                    event.status === 'registration_open' || event.status === 'published'
                      ? 'https://schema.org/InStock'
                      : 'https://schema.org/SoldOut',
                }
              : undefined,
        }
      : undefined,
  });

  if (!loading && !event) {
    return (
      <>
        <PageHero
          compact
          eyebrow="TSL Events"
          title="Event Not Found"
          lede="The requested workshop or summit record could not be found."
          breadcrumbs={[
            { label: 'Home', to: '/' },
            { label: 'Events', to: '/events' },
            { label: 'Not Found' },
          ]}
        />
        <Section tone="plain" padding="md" container="default">
          <h2 className="visually-hidden">Browse Scheduled Events</h2>
          <EmptyState
            title="Explore TSL Sustainability Events"
            description="Browse all upcoming TSL Academy workshops and past ESG summit archives."
            actionLabel="Browse Events"
            actionTo="/events"
          />
        </Section>
      </>
    );
  }

  if (!event || !quoteSingle || !quoteGroup) {
    return (
      <Section tone="plain" padding="lg" container="default">
        <h1 id="main-content" tabIndex={-1} className="visually-hidden">
          Loading Event Details…
        </h1>
        <div className="space-y-6">
          <Skeleton variant="media" className="max-h-72" />
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <Skeleton variant="line" count={5} />
            </div>
            <div className="lg:col-span-4">
              <Skeleton variant="list" count={3} />
            </div>
          </div>
        </div>
      </Section>
    );
  }

  const statusMeta = formatEventStatus(event.status);
  const canRegister = event.status === 'registration_open' || event.status === 'published';
  const requirePayment = event.require_payment !== false;
  const onlinePaymentEnabled = requirePayment && event.online_payment_enabled !== false;
  const customPaymentInstructions = event.payment_instructions?.trim() || null;
  const paymentModeBadge = !requirePayment
    ? { label: 'Complimentary Registration', tone: 'emerald' as const }
    : !onlinePaymentEnabled
      ? { label: 'Invoice / Bank Transfer Only', tone: 'amber' as const }
      : { label: 'Online Payment & Invoice', tone: 'teal' as const };
  const remainingSeats =
    event.capacity !== null ? Math.max(0, event.capacity - (event.registered_count ?? 0)) : null;
  const coverIsFlyer = isPosterOrFlyerImage(event.cover_image_url);
  const hasPhysicalVenue = event.delivery_mode !== 'virtual' && Boolean(event.location_name);
  const mapQuery = [event.location_name, event.location_address].filter(Boolean).join(', ');
  const mapUrl = mapQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`
    : null;

  return (
    <>
      <PageHero
        eyebrow={`${event.category || 'TSL Event'} · ${formatDeliveryMode(event.delivery_mode)}`}
        title={event.title}
        lede={event.subtitle || event.summary}
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Events', to: '/events' },
          { label: event.title },
        ]}
        actions={
          <>
            {canRegister ? (
              <Button
                variant="inverse"
                size="lg"
                data-cta={`event_detail_hero_register_${event.slug}`}
                onClick={() => openEventRegistration(event)}
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Register Individual or Group
              </Button>
            ) : null}
            <CalendarSyncMenu event={event} variant="inverse" align="start" />
            <Link
              to="/events"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              All Events
            </Link>
          </>
        }
        aside={
          event.cover_image_url ? (
            <div className="rounded-2xl border border-white/20 bg-white/95 p-2 shadow-lg">
              <MediaFrame
                src={event.cover_image_url}
                alt={event.title}
                kind={coverIsFlyer ? 'poster' : 'photo'}
                ratio={coverIsFlyer ? '4/3' : '16/10'}
                priority
                width={800}
                height={coverIsFlyer ? 600 : 500}
                className="rounded-xl border-0"
              />
            </div>
          ) : undefined
        }
      />

      <Section tone="plain" padding="md">
        <Container>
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

          <div className="grid gap-10 lg:grid-cols-12">
            {/* Main Editorial Column */}
            <div className="min-w-0 space-y-8 lg:col-span-8">
              {/* Overview & Deliverables */}
              <Card tone="plain" padding="lg">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge label={statusMeta.label} tone={statusMeta.tone} />
                  <Badge label={formatDeliveryMode(event.delivery_mode)} tone="teal" />
                  <Badge label={paymentModeBadge.label} tone={paymentModeBadge.tone} />
                  {event.category ? <Badge label={event.category} tone="slate" /> : null}
                </div>

                <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                  Event Overview
                </h2>
                <p className="mt-3 text-base leading-relaxed whitespace-pre-line text-slate-700">
                  {event.description || event.summary}
                </p>

                {inclusions.length > 0 ? (
                  <div className="mt-6 border-t border-slate-200 pt-6">
                    <h3 className="text-base font-bold text-slate-900">
                      Delegate Materials &amp; Inclusions
                    </h3>
                    <ul role="list" className="mt-3 space-y-2.5 text-sm text-slate-700">
                      {inclusions.map((inc, idx) => (
                        <li key={`${inc}-${idx}`} className="flex items-start gap-2.5">
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>{inc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-6 border-t border-slate-200 pt-6">
                  <ShareActions
                    title={event.title}
                    url={`/events/${event.slug}`}
                    summary={event.summary}
                    heading="Share This Event"
                  />
                </div>
              </Card>

              {/* Agenda Timeline Grouped by Day */}
              {agendaByDay.length > 0 ? (
                <Card tone="plain" padding="lg">
                  <h2 className="text-xl font-bold text-slate-900">
                    Programme Schedule &amp; Agenda
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-600">
                    All session times are listed in Africa/Accra (GMT).
                  </p>

                  <div className="mt-6 space-y-8">
                    {agendaByDay.map((group) => (
                      <div key={group.day}>
                        <h3 className="inline-flex items-center gap-2 rounded-lg border border-[#0C6460]/20 bg-[#EFFDFC] px-3 py-1.5 text-xs font-bold tracking-wide text-[#024526] uppercase">
                          <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          {group.day}
                        </h3>

                        <ol
                          role="list"
                          className="mt-4 space-y-4 border-l-2 border-[#0C6460]/25 pl-5"
                        >
                          {group.items.map((item, idx) => (
                            <li key={`${group.day}-${idx}`} className="relative">
                              <span
                                aria-hidden="true"
                                className="absolute top-1.5 -left-[1.6rem] h-2.5 w-2.5 rounded-full border-2 border-[#0C6460] bg-white"
                              />
                              {item.time ? (
                                <p className="font-mono text-xs font-semibold text-[#0C6460] tabular-nums">
                                  {item.time}
                                </p>
                              ) : null}
                              <p className="mt-1 text-sm font-semibold text-slate-900">
                                {item.session || item.title}
                              </p>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}

              {/* Speakers Grid with Profile Dialog */}
              {speakers.length > 0 ? (
                <Card tone="plain" padding="lg">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-xl font-bold text-slate-900">Speakers &amp; Faculty</h2>
                    <p className="text-xs text-slate-500">Select a speaker to view profile details</p>
                  </div>

                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    {speakers.map((sp, idx) => {
                      const initials = (sp.name || 'TSL')
                        .replace(/^(Dr\.|Ing\.|Prof\.|Hon\.|Mr\.|Ms\.|Mrs\.|Sir)\s+/gi, '')
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase() ?? '')
                        .join('');

                      return (
                        <button
                          key={`${sp.name}-${idx}`}
                          type="button"
                          onClick={() => setSelectedSpeaker(sp)}
                          aria-label={`View speaker profile for ${sp.name || 'Speaker'}`}
                          className="group flex min-h-20 w-full items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-[border-color,background-color] duration-150 hover:border-[#0C6460]/50 hover:bg-[#EFFDFC]/50"
                        >
                          {sp.photo_url ? (
                            <img
                              src={sp.photo_url}
                              alt=""
                              width={64}
                              height={64}
                              loading="lazy"
                              decoding="async"
                              className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover object-top"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#0C6460]/20 bg-white text-sm font-bold text-[#024526]"
                            >
                              {initials || <User className="h-5 w-5 text-[#0C6460]" strokeWidth={1.75} />}
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-slate-900 group-hover:text-[#0C6460]">
                              {sp.name}
                            </span>
                            {sp.role ? (
                              <span className="mt-0.5 block truncate text-xs font-medium text-[#0C6460]">
                                {sp.role}
                              </span>
                            ) : null}
                            {sp.organization ? (
                              <span className="mt-0.5 block truncate text-xs text-slate-600">
                                {sp.organization}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Card>
              ) : null}

              {/* Venue & Access Block */}
              {(event.location_name || event.location_address) ? (
                <Card tone="plain" padding="lg">
                  <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
                    <MapPin className="h-5 w-5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    Venue &amp; Attendance Logistics
                  </h2>

                  <div className="mt-4 grid gap-5 sm:grid-cols-2">
                    <div className="space-y-2 text-sm text-slate-700">
                      <p className="font-bold text-slate-900">{event.location_name}</p>
                      {event.location_address ? (
                        <p className="text-slate-600">{event.location_address}</p>
                      ) : null}
                      <p className="text-xs text-slate-600">
                        Format: <strong className="text-slate-800">{formatDeliveryMode(event.delivery_mode)}</strong>
                      </p>
                      <p className="text-xs text-slate-600 tabular-nums">
                        Hours: {formatTimeRange(event.start_date, event.end_date)}
                      </p>
                    </div>

                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                      <p className="leading-relaxed">
                        {hasPhysicalVenue
                          ? 'In-person delegates receive printed name badges and training workbooks upon QR check-in at the venue desk.'
                          : 'Joining links and digital delegate workbooks are dispatched to registered participants prior to the session.'}
                      </p>
                      {hasPhysicalVenue && mapUrl ? (
                        <ButtonLink
                          to={mapUrl}
                          external
                          variant="secondary"
                          size="md"
                          iconRight={
                            <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          }
                        >
                          Open Venue in Google Maps
                        </ButtonLink>
                      ) : null}
                    </div>
                  </div>
                </Card>
              ) : null}

              {/* Live Event Sponsors & Institutional Partners */}
              <PartnersSponsorsSection mode="event_detail" eventId={event.id} embedded />

              {/* Legacy Event-Level Partner Alignment Badges (when configured on event record) */}
              {partners.length > 0 ? (
                <Card tone="plain" padding="lg">
                  <h2 className="text-xl font-bold text-slate-900">
                    Partners, Sponsors &amp; Alignment
                  </h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {partners.map((p, idx) => (
                      <div
                        key={`${p.name}-${idx}`}
                        className="flex items-center gap-3 rounded-xl border border-[#0C6460]/20 bg-[#EFFDFC]/70 px-4 py-3 text-sm"
                      >
                        <ShieldCheck
                          className="h-5 w-5 shrink-0 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[#024526]">{p.name}</p>
                          {p.badge ? <p className="text-xs text-slate-600">{p.badge}</p> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}

              {/* Event FAQ Accordion */}
              {faqItems.length > 0 ? (
                <section aria-labelledby="event-faq-heading" className="space-y-4">
                  <div className="flex items-center gap-2">
                    <HelpCircle
                      className="h-5 w-5 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 id="event-faq-heading" className="text-xl font-bold text-slate-900">
                      Frequently Asked Questions
                    </h2>
                  </div>
                  <Accordion
                    items={faqItems}
                    allowExpandAll
                    ariaLabel="Event registration frequently asked questions"
                  />
                </section>
              ) : null}
            </div>

            {/* Sticky Registration & Pricing Sidebar */}
            <aside className="min-w-0 lg:col-span-4">
              <div className="sticky top-28 space-y-5">
                <Card tone="plain" padding="md" className="border-[#0C6460]/30 shadow-[var(--shadow-sm)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      {requirePayment ? 'Registration & Fees' : 'Registration Details'}
                    </h2>
                    <Badge label={statusMeta.label} tone={statusMeta.tone} />
                  </div>
                  <div className="mt-2">
                    <Badge label={paymentModeBadge.label} tone={paymentModeBadge.tone} />
                  </div>

                  <dl className="mt-4 space-y-3 border-t border-slate-200 pt-4 text-sm text-slate-700">
                    <div>
                      <dt className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                        <Calendar
                          className="h-4 w-4 shrink-0 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Dates</span>
                      </dt>
                      <dd className="mt-0.5 pl-6 font-semibold text-slate-900">
                        {formatDateRange(event.start_date, event.end_date)}
                      </dd>
                    </div>

                    <div>
                      <dt className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                        <Clock
                          className="h-4 w-4 shrink-0 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Daily Hours</span>
                      </dt>
                      <dd className="mt-0.5 pl-6 tabular-nums">
                        {formatTimeRange(event.start_date, event.end_date)}
                      </dd>
                    </div>

                    {event.location_name ? (
                      <div>
                        <dt className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                          <MapPin
                            className="h-4 w-4 shrink-0 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Venue</span>
                        </dt>
                        <dd className="mt-0.5 pl-6 font-medium text-slate-900">
                          {event.location_name}
                        </dd>
                      </div>
                    ) : null}

                    {remainingSeats !== null && canRegister ? (
                      <div>
                        <dt className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                          <Users
                            className="h-4 w-4 shrink-0 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Capacity</span>
                        </dt>
                        <dd className="mt-0.5 pl-6 font-semibold text-slate-900 tabular-nums">
                          {remainingSeats} of {event.capacity} seats remaining
                        </dd>
                      </div>
                    ) : null}

                    {event.registration_deadline && canRegister ? (
                      <div>
                        <dt className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                          <Clock
                            className="h-4 w-4 shrink-0 text-[#B45309]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Nominations Close</span>
                        </dt>
                        <dd className="mt-0.5 pl-6 font-semibold text-[#B45309]">
                          {formatDate(event.registration_deadline)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {/* Transparent Pricing Tiers or Complimentary Notice */}
                  {!requirePayment && canRegister ? (
                    <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
                      <h3 className="text-xs font-bold tracking-wider text-[#024526] uppercase">
                        Complimentary Attendance
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-emerald-950/90">
                        Registration is complimentary for this session. Complete the participant
                        form to receive an instant QR Check-In Pass and calendar sync link.
                      </p>
                    </div>
                  ) : event.regular_price !== null && canRegister ? (
                    <div className="mt-5 rounded-xl border border-[#0C6460]/20 bg-[#EFFDFC]/85 p-4">
                      <h3 className="text-xs font-bold tracking-wider text-[#024526] uppercase">
                        Pricing Tiers
                      </h3>
                      <dl className="mt-3 space-y-2.5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-700">Regular Individual Fee</dt>
                          <dd
                            className={`font-semibold tabular-nums ${
                              quoteSingle.isEarlyBirdActive
                                ? 'text-slate-600 line-through'
                                : 'text-slate-900'
                            }`}
                          >
                            {formatCurrency(event.regular_price, event.currency)}
                          </dd>
                        </div>

                        {quoteSingle.isEarlyBirdActive && event.early_bird_price !== null ? (
                          <div className="flex items-center justify-between gap-2">
                            <dt className="font-semibold text-[#024526]">
                              Early-Bird / Seasonal Rate
                            </dt>
                            <dd className="text-base font-extrabold text-[#024526] tabular-nums">
                              {formatCurrency(event.early_bird_price, event.currency)}
                            </dd>
                          </div>
                        ) : null}

                        {event.group_discount_percent > 0 && event.regular_price > 0 ? (
                          <div className="flex items-center justify-between gap-2 border-t border-[#0C6460]/15 pt-2.5">
                            <dt className="text-xs font-semibold text-[#92400E]">
                              Group ({groupMinQty}+ delegates · {event.group_discount_percent}% off)
                            </dt>
                            <dd className="font-extrabold text-[#92400E] tabular-nums">
                              {formatCurrency(quoteGroup.effectivePerSeat, event.currency)} / seat
                            </dd>
                          </div>
                        ) : null}
                      </dl>

                      {quoteSingle.isEarlyBirdActive && event.early_bird_deadline ? (
                        <EarlyBirdCountdown deadlineIso={event.early_bird_deadline} />
                      ) : null}
                    </div>
                  ) : null}

                  {customPaymentInstructions ? (
                    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                      <p className="font-bold text-slate-900">Payment &amp; Settlement Instructions</p>
                      <p className="mt-1 whitespace-pre-line">{customPaymentInstructions}</p>
                    </div>
                  ) : null}

                  <div className="mt-5 space-y-2.5">
                    {canRegister ? (
                      <Button
                        variant="primary"
                        size="lg"
                        data-cta={`event_detail_sidebar_register_${event.slug}`}
                        onClick={() => openEventRegistration(event)}
                        className="w-full"
                        iconRight={
                          <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        }
                      >
                        {requirePayment
                          ? 'Register & Get QR Pass'
                          : 'Register Complimentary Seat'}
                      </Button>
                    ) : null}

                    <CalendarSyncMenu
                      event={event}
                      variant="full"
                      align="end"
                      label="Sync to Calendar"
                    />

                    {linkedProgram ? (
                      <ButtonLink
                        to={`/academy/${linkedProgram.slug}`}
                        variant="ghost"
                        size="md"
                        className="w-full border border-slate-200"
                        iconLeft={
                          <BookOpen
                            className="h-4 w-4 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        }
                      >
                        View Linked Academy Syllabus
                      </ButtonLink>
                    ) : null}
                  </div>
                </Card>

                {/* Nominations & Coordination Contacts */}
                {(event.contact_email || contactPhones.length > 0) ? (
                  <Card tone="subtle" padding="sm">
                    <h3 className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                      Nominations &amp; Enquiries Desk
                    </h3>
                    <div className="mt-2 space-y-1 text-xs">
                      {event.contact_email ? (
                        <a
                          href={`mailto:${event.contact_email}`}
                          className="flex min-h-11 items-center gap-2 font-semibold text-[#0C6460] hover:underline"
                        >
                          <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          {event.contact_email}
                        </a>
                      ) : null}
                      {contactPhones.map((ph) => (
                        <a
                          key={ph}
                          href={normalizePhoneHref(ph)}
                          className="flex min-h-11 items-center gap-2 font-semibold text-slate-700 tabular-nums hover:text-[#0C6460]"
                        >
                          <Phone
                            className="h-4 w-4 shrink-0 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {ph}
                        </a>
                      ))}
                    </div>
                  </Card>
                ) : null}
              </div>
            </aside>
          </div>
        </Container>
      </Section>

      <SpeakerProfileDialog
        speaker={selectedSpeaker}
        eventTitle={event.title}
        onClose={() => setSelectedSpeaker(null)}
      />
    </>
  );
}

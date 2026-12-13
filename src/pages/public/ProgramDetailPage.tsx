import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { CalendarSyncMenu } from '../../components/events/CalendarSyncMenu';
import { isPosterOrFlyerImage } from '../../components/events/calendarSync';
import { AcademyInquiryDialog } from '../../components/sections/programs/AcademyInquiryDialog';
import {
  Accordion,
  Badge,
  Button,
  ButtonLink,
  Card,
  Container,
  EmptyState,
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
  formatDateRange,
  formatDeliveryMode,
  formatTimeRange,
  normalizePhoneHref,
} from '../../lib/format';
import { usePageSeo } from '../../lib/seo';

interface CurriculumModule extends Record<string, unknown> {
  module?: string;
  title?: string;
  topics?: string[];
}

interface FacilitatorItem extends Record<string, unknown> {
  name?: string;
  role?: string;
  photo_url?: string;
}

export function ProgramDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { programs, events, settings, loading, openEventRegistration } = useCms();
  const [inquiryOpen, setInquiryOpen] = useState(false);

  const program = programs.find((p) => p.slug === slug);

  const upcomingCohorts = useMemo(() => {
    if (!program) return [];
    return events
      .filter(
        (ev) =>
          ev.program_id === program.id &&
          (ev.status === 'registration_open' || ev.status === 'published')
      )
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
  }, [events, program]);

  const modules = asRecordArray<CurriculumModule>(program?.curriculum);
  const outcomes = asStringArray(program?.learning_outcomes);
  const facilitators = asRecordArray<FacilitatorItem>(program?.facilitators);

  const audienceGroups = useMemo(() => {
    if (!program?.target_audience) return [];
    return program.target_audience
      .split(/,|;|\n/)
      .map((item) => item.trim())
      .filter(Boolean);
  }, [program?.target_audience]);

  const curriculumItems: AccordionItem[] = useMemo(
    () =>
      modules.map((mod, idx) => {
        const topics = Array.isArray(mod.topics) ? mod.topics : [];
        return {
          id: `module-${idx + 1}`,
          title: mod.title || `Module ${idx + 1}`,
          meta: mod.module || `Module ${idx + 1}`,
          defaultOpen: idx === 0,
          content:
            topics.length > 0 ? (
              <ul role="list" className="space-y-2 pt-1 text-sm text-slate-700">
                {topics.map((topic, tIdx) => (
                  <li key={`${topic}-${tIdx}`} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{topic}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-600">
                Full topic schedule is issued in the delegate syllabus pack upon enrolment.
              </p>
            ),
        };
      }),
    [modules]
  );

  usePageSeo({
    title: program ? program.title : 'TSL Academy Programme',
    description:
      program?.summary ||
      'Full course syllabus, learning outcomes, faculty, and enrolment details for this TSL Academy executive training programme.',
    path: `/academy/${slug ?? ''}`,
    image: program?.cover_image_url || undefined,
    noIndex: !loading && !program,
    jsonLd: program
      ? {
          '@context': 'https://schema.org',
          '@type': 'Course',
          name: program.title,
          courseCode: program.code || undefined,
          description: program.summary || program.overview,
          educationalCredentialAwarded: program.cpd_credits || 'Certificate of Participation',
          provider: {
            '@type': 'EducationalOrganization',
            name: 'TSL Academy (TSL Sustainability Ltd)',
            sameAs: 'https://tslsustainability.com/academy',
          },
          hasCourseInstance:
            upcomingCohorts.length > 0
              ? upcomingCohorts.map((ev) => ({
                  '@type': 'CourseInstance',
                  courseMode: ev.delivery_mode,
                  startDate: ev.start_date,
                  endDate: ev.end_date,
                  location: ev.location_name || 'Accra, Ghana',
                }))
              : {
                  '@type': 'CourseInstance',
                  courseMode: program.delivery_mode,
                },
          offers:
            program.standard_fee !== null
              ? {
                  '@type': 'Offer',
                  price: program.standard_fee,
                  priceCurrency: program.currency || 'GHS',
                  category: 'Executive Training',
                }
              : undefined,
        }
      : undefined,
  });

  if (!loading && !program) {
    return (
      <>
        <PageHero
          compact
          eyebrow="TSL Academy"
          title="Academy Programme Not Found"
          lede="The requested programme could not be found in the published TSL Academy catalogue."
          breadcrumbs={[
            { label: 'Home', to: '/' },
            { label: 'TSL Academy', to: '/academy' },
            { label: 'Not Found' },
          ]}
        />
        <Section tone="plain" padding="md" container="default">
          <h2 className="visually-hidden">Browse Available Programmes</h2>
          <EmptyState
            title="Explore Published TSL Academy Programmes"
            description="Browse our full catalogue of ISSB-aligned IFRS S1 and S2, GHG accounting, and ESG executive programmes."
            actionLabel="View TSL Academy Catalogue"
            actionTo="/academy"
          />
        </Section>
      </>
    );
  }

  if (!program) {
    return (
      <Section tone="plain" padding="lg" container="default">
        <h1 id="main-content" tabIndex={-1} className="visually-hidden">
          Loading Academy Programme…
        </h1>
        <div className="space-y-6">
          <Skeleton variant="media" className="max-h-64" />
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

  const nextCohort = upcomingCohorts[0];
  const nextCohortQuote = nextCohort ? calculateEventPricing(nextCohort, 1) : null;
  const heroMediaKind = isPosterOrFlyerImage(program.cover_image_url) ? 'poster' : 'photo';

  return (
    <>
      <PageHero
        eyebrow={`${program.code ? `${program.code} · ` : ''}${program.category || 'TSL Academy'}`}
        title={program.title}
        lede={program.subtitle || program.summary}
        mediaUrl={program.cover_image_url}
        mediaAlt={program.title}
        mediaKind={heroMediaKind}
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'TSL Academy', to: '/academy' },
          { label: program.title },
        ]}
        actions={
          <>
            {nextCohort ? (
              <Button
                variant="inverse"
                size="lg"
                onClick={() => openEventRegistration(nextCohort)}
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Enrol in Next Cohort
              </Button>
            ) : (
              <Button
                variant="inverse"
                size="lg"
                onClick={() => setInquiryOpen(true)}
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Enquire About Enrolment
              </Button>
            )}
            <Link
              to="/academy"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              All Programmes
            </Link>
          </>
        }
      />

      <Section tone="plain" padding="md">
        <Container>
          <div className="grid gap-10 lg:grid-cols-12">
            {/* Main Editorial Content */}
            <div className="min-w-0 space-y-8 lg:col-span-8">
              {/* Overview */}
              <Card tone="plain" padding="lg">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge label="ISSB Training Partner" tone="teal" />
                  <Badge label={formatDeliveryMode(program.delivery_mode)} tone="emerald" />
                  {program.code ? (
                    <span
                      translate="no"
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700"
                    >
                      {program.code}
                    </span>
                  ) : null}
                </div>

                <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                  Programme Overview
                </h2>
                <p className="mt-3 text-base leading-relaxed whitespace-pre-line text-slate-700">
                  {program.overview || program.summary}
                </p>
              </Card>

              {/* Curriculum Accordion */}
              {curriculumItems.length > 0 ? (
                <section aria-labelledby="curriculum-heading" className="space-y-4">
                  <div className="flex items-center gap-2.5">
                    <BookOpen
                      className="h-5 w-5 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 id="curriculum-heading" className="text-xl font-bold text-slate-900">
                      Curriculum by Module
                    </h2>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-600">
                    Each module combines technical guidance on the standard with structured
                    templates and working sessions.
                  </p>
                  <Accordion
                    items={curriculumItems}
                    allowExpandAll
                    ariaLabel="Programme curriculum modules"
                  />
                </section>
              ) : null}

              {/* Learning Outcomes */}
              {outcomes.length > 0 ? (
                <Card tone="plain" padding="lg">
                  <h2 className="flex items-center gap-2.5 text-xl font-bold text-slate-900">
                    <GraduationCap
                      className="h-5 w-5 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Learning Outcomes
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Participants who complete this programme will be able to perform the following
                    tasks within their reporting and governance teams.
                  </p>
                  <ol className="mt-5 space-y-3" role="list">
                    {outcomes.map((item, idx) => (
                      <li
                        key={`${item}-${idx}`}
                        className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-800"
                      >
                        <span
                          aria-hidden="true"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFFDFC] text-xs font-bold text-[#0C6460] tabular-nums"
                        >
                          {idx + 1}
                        </span>
                        <span>{item.endsWith('.') ? item : `${item}.`}</span>
                      </li>
                    ))}
                  </ol>
                </Card>
              ) : null}

              {/* Who Should Attend */}
              {program.target_audience ? (
                <Card tone="plain" padding="lg">
                  <h2 className="flex items-center gap-2.5 text-xl font-bold text-slate-900">
                    <Users
                      className="h-5 w-5 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Who Should Attend
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-slate-700">
                    This programme is designed for practitioners and oversight leaders involved in
                    preparing, reviewing, or governing sustainability disclosures.
                  </p>
                  {audienceGroups.length > 1 ? (
                    <ul role="list" className="mt-4 flex flex-wrap gap-2">
                      {audienceGroups.map((role) => (
                        <li
                          key={role}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800"
                        >
                          {role}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-relaxed text-slate-700">
                      {program.target_audience}
                    </p>
                  )}
                </Card>
              ) : null}

              {/* Facilitators */}
              {facilitators.length > 0 ? (
                <Card tone="plain" padding="lg">
                  <h2 className="text-xl font-bold text-slate-900">Facilitators</h2>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Led by TSL Sustainability specialists and reporting practitioners.
                  </p>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    {facilitators.map((fac, idx) => (
                      <div
                        key={`${fac.name}-${idx}`}
                        className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                      >
                        {fac.photo_url ? (
                          <img
                            src={fac.photo_url}
                            alt={fac.name || 'Facilitator'}
                            width={72}
                            height={72}
                            loading="lazy"
                            decoding="async"
                            className="h-18 w-18 shrink-0 rounded-xl border border-slate-200 object-cover object-top"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#0C6460]/20 bg-[#EFFDFC] text-[#0C6460]"
                          >
                            <User className="h-6 w-6" strokeWidth={1.75} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">{fac.name}</p>
                          {fac.role ? (
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                              {fac.role}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}

              {/* Upcoming Cohorts Linked to Events */}
              <Card tone="tint" padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">Upcoming Cohorts</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Open-enrolment cohorts scheduled for individual and corporate group bookings.
                    </p>
                  </div>
                  <ButtonLink to="/events?status=upcoming" variant="link" className="min-h-11">
                    View all scheduled events
                  </ButtonLink>
                </div>

                {upcomingCohorts.length > 0 ? (
                  <div className="mt-5 space-y-4">
                    {upcomingCohorts.map((ev) => {
                      const quote = calculateEventPricing(ev, 1);
                      const seatsLeft =
                        ev.capacity !== null
                          ? Math.max(0, ev.capacity - (ev.registered_count ?? 0))
                          : null;

                      return (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-[#0C6460]/25 bg-white p-5 shadow-[var(--shadow-xs)]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge label={formatDeliveryMode(ev.delivery_mode)} tone="teal" />
                                {quote.isEarlyBirdActive ? (
                                  <Badge label="Early-Bird Rate Active" tone="amber" />
                                ) : null}
                              </div>
                              <h3 className="text-base font-bold text-slate-900">
                                <Link
                                  to={`/events/${ev.slug}`}
                                  className="transition-colors hover:text-[#0C6460]"
                                >
                                  {ev.title}
                                </Link>
                              </h3>
                              <dl className="flex flex-wrap gap-x-5 gap-y-1.5 pt-1 text-xs text-slate-600">
                                <div className="flex items-center gap-1.5">
                                  <dt className="inline-flex items-center">
                                    <Calendar
                                      className="h-3.5 w-3.5 text-[#0C6460]"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                    <span className="visually-hidden">Dates</span>
                                  </dt>
                                  <dd>{formatDateRange(ev.start_date, ev.end_date)}</dd>
                                </div>
                                <div className="flex items-center gap-1.5 tabular-nums">
                                  <dt className="inline-flex items-center">
                                    <Clock
                                      className="h-3.5 w-3.5 text-[#0C6460]"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                    <span className="visually-hidden">Daily hours</span>
                                  </dt>
                                  <dd>{formatTimeRange(ev.start_date, ev.end_date)}</dd>
                                </div>
                                {ev.location_name ? (
                                  <div className="flex items-center gap-1.5">
                                    <dt className="inline-flex items-center">
                                      <MapPin
                                        className="h-3.5 w-3.5 text-[#0C6460]"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                      <span className="visually-hidden">Venue</span>
                                    </dt>
                                    <dd>{ev.location_name}</dd>
                                  </div>
                                ) : null}
                              </dl>
                            </div>

                            <div className="shrink-0 text-left sm:text-right">
                              <p className="text-lg font-extrabold text-[#024526] tabular-nums">
                                {formatCurrency(quote.unitPrice, quote.currency)}
                              </p>
                              {quote.isEarlyBirdActive ? (
                                <p className="text-xs text-slate-500 line-through tabular-nums">
                                  {formatCurrency(quote.regularPrice, quote.currency)}
                                </p>
                              ) : null}
                              {seatsLeft !== null ? (
                                <p className="mt-1 text-xs font-medium text-slate-600 tabular-nums">
                                  {seatsLeft} seats available
                                </p>
                              ) : null}
                            </div>
                          </div>

                          <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
                            <Button
                              variant="primary"
                              size="md"
                              onClick={() => openEventRegistration(ev)}
                              iconRight={
                                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              }
                            >
                              Register Online
                            </Button>
                            <ButtonLink to={`/events/${ev.slug}`} variant="secondary" size="md">
                              Event Details &amp; Agenda
                            </ButtonLink>
                            <CalendarSyncMenu event={ev} variant="compact" align="start" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4 rounded-xl border border-[#0C6460]/20 bg-white p-5">
                    <p className="text-sm leading-relaxed text-slate-700">
                      Dates for the next open cohort of this programme are scheduled on request.
                      Contact our training desk to register interest or arrange an in-house
                      corporate session for your institution.
                    </p>
                    <div className="mt-4">
                      <Button variant="primary" size="md" onClick={() => setInquiryOpen(true)}>
                        Request Next Cohort or In-House Dates
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>

            {/* Sticky Summary Sidebar */}
            <aside className="min-w-0 lg:col-span-4">
              <div className="sticky top-28 space-y-5">
                <Card tone="plain" padding="md" className="border-[#0C6460]/30 shadow-[var(--shadow-sm)]">
                  <p className="text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                    {nextCohortQuote?.isEarlyBirdActive
                      ? 'Active Cohort Tuition'
                      : 'Standard Tuition Fee'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-2.5">
                    <p className="text-3xl font-extrabold text-[#024526] tabular-nums">
                      {nextCohortQuote?.isEarlyBirdActive
                        ? formatCurrency(nextCohortQuote.unitPrice, nextCohortQuote.currency)
                        : formatCurrency(program.standard_fee, program.currency)}
                    </p>
                    {nextCohortQuote?.isEarlyBirdActive ? (
                      <span className="text-sm text-slate-500 line-through tabular-nums">
                        {formatCurrency(nextCohortQuote.regularPrice, nextCohortQuote.currency)}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    Corporate groups of 3 or more delegates receive an automatic 10% tuition
                    reduction.
                  </p>

                  <dl className="mt-5 space-y-3.5 border-t border-slate-200 pt-5 text-sm">
                    {program.code ? (
                      <div className="flex items-start justify-between gap-3">
                        <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                          Programme Code
                        </dt>
                        <dd translate="no" className="font-mono text-xs font-bold text-slate-900">
                          {program.code}
                        </dd>
                      </div>
                    ) : null}
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        Delivery Mode
                      </dt>
                      <dd className="text-right font-medium text-slate-900">
                        {formatDeliveryMode(program.delivery_mode)}
                      </dd>
                    </div>
                    {program.duration_label ? (
                      <div className="flex items-start justify-between gap-3">
                        <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                          Duration
                        </dt>
                        <dd className="text-right font-medium text-slate-900">
                          {program.duration_label}
                        </dd>
                      </div>
                    ) : null}
                    {program.cpd_credits ? (
                      <div className="flex items-start justify-between gap-3">
                        <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                          CPD &amp; Credential
                        </dt>
                        <dd className="text-right font-medium text-slate-900">
                          {program.cpd_credits}
                        </dd>
                      </div>
                    ) : null}
                    {nextCohort ? (
                      <div className="flex items-start justify-between gap-3">
                        <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                          Next Cohort
                        </dt>
                        <dd className="text-right font-semibold text-[#0C6460]">
                          {formatDateRange(nextCohort.start_date, nextCohort.end_date)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  <div className="mt-6 space-y-2.5">
                    {nextCohort ? (
                      <Button
                        variant="primary"
                        size="lg"
                        onClick={() => openEventRegistration(nextCohort)}
                        className="w-full"
                        iconRight={
                          <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        }
                      >
                        Enrol Online Now
                      </Button>
                    ) : null}
                    <Button
                      variant={nextCohort ? 'secondary' : 'primary'}
                      size="md"
                      onClick={() => setInquiryOpen(true)}
                      className="w-full"
                    >
                      Enquire / In-House Quote
                    </Button>
                    <ButtonLink
                      to="/verify"
                      variant="ghost"
                      size="md"
                      className="w-full border border-slate-200"
                      iconLeft={
                        <ShieldCheck
                          className="h-4 w-4 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      }
                    >
                      Verify an Issued Certificate
                    </ButtonLink>
                  </div>
                </Card>

                {/* Academy Desk Contact */}
                <Card tone="subtle" padding="sm">
                  <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                    Academy Coordination Desk
                  </p>
                  <div className="mt-2 space-y-1 text-xs">
                    <a
                      href="mailto:u.abiba@tslsustainability.com"
                      className="flex min-h-11 items-center gap-2 font-semibold text-[#0C6460] hover:underline"
                    >
                      <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      u.abiba@tslsustainability.com
                    </a>
                    {settings.support_phone ? (
                      <a
                        href={normalizePhoneHref(settings.support_phone)}
                        className="flex min-h-11 items-center gap-2 font-medium text-slate-700 tabular-nums hover:text-[#0C6460]"
                      >
                        <Phone
                          className="h-4 w-4 shrink-0 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {settings.support_phone}
                      </a>
                    ) : null}
                  </div>
                </Card>
              </div>
            </aside>
          </div>
        </Container>
      </Section>

      <AcademyInquiryDialog
        program={program}
        open={inquiryOpen}
        onClose={() => setInquiryOpen(false)}
      />
    </>
  );
}

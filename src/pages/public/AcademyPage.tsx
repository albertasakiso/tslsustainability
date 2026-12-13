import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Clock,
  FileCheck2,
  GraduationCap,
  Landmark,
  MonitorPlay,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AdCampaignEngine } from '../../components/ads/AdCampaignEngine';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { AcademyInquiryDialog } from '../../components/sections/programs/AcademyInquiryDialog';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
  IconBadge,
  MediaFrame,
  PageHero,
  Section,
  SectionHeader,
  Tabs,
  type TabItem,
} from '../../components/ui';
import { useCms, type AcademyProgramRow, type EventRow } from '../../context/CmsContext';
import {
  asRecordArray,
  calculateEventPricing,
  formatCurrency,
  formatDateRange,
  formatDeliveryMode,
} from '../../lib/format';
import { usePageSeo } from '../../lib/seo';
import { WEBMCP_EVENTS, type AcademyFilterArgs } from '../../lib/webmcp';

// Backwards-compatible export for any existing call site
export const AcademyInquiryModal = AcademyInquiryDialog;

const DELIVERY_MODES = [
  { id: 'all', label: 'All Delivery Modes' },
  { id: 'in_person', label: 'In-Person (Accra)' },
  { id: 'virtual', label: 'Virtual Live' },
  { id: 'hybrid', label: 'Hybrid' },
] as const;

const ACADEMY_FORMATS = [
  {
    title: 'Training Programmes',
    icon: GraduationCap,
    description:
      'Structured multi-day executive curricula prepared for finance teams, ESG leads, internal auditors, and audit committees.',
  },
  {
    title: 'Hands-On Workshops',
    icon: FileCheck2,
    description:
      'Template-based technical clinics where teams draft IFRS S1 and S2 sustainability disclosures and compile Scope 1 and 2 emissions records.',
  },
  {
    title: 'Expert Seminars',
    icon: Landmark,
    description:
      'Focused governance briefings for boards of directors, regulators, and senior institutional leadership.',
  },
  {
    title: 'Online Webinars',
    icon: MonitorPlay,
    description:
      'Live virtual clinics examining ISSB technical requirements, ICAG reporting milestones, and ISSA 5000 assurance expectations.',
  },
  {
    title: 'Technical Memos',
    icon: BookOpen,
    description:
      'Structured reporting notes written specifically for Ghanaian and West African corporate preparers.',
  },
  {
    title: 'Research Findings',
    icon: BarChart3,
    description:
      'Applied studies examining sustainability disclosure practices and corporate resilience in developing economies.',
  },
] as const;

export function AcademyPage() {
  const { programs, events, loading, getSection, openEventRegistration } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const [inquiryProgram, setInquiryProgram] = useState<AcademyProgramRow | null>(null);
  const [inquiryOpen, setInquiryOpen] = useState(false);

  const selectedMode = searchParams.get('mode') || 'all';
  const selectedCategory = searchParams.get('category') || 'all';
  const query = searchParams.get('q') || '';

  const hero = getSection('academy', 'hero');
  const reasonsSection = getSection('academy', 'offerings_and_reasons');
  const heroFacts = asRecordArray<{ label?: string; value?: string }>(hero?.items);
  const reasons = asRecordArray<{ title?: string; description?: string }>(reasonsSection?.items);

  // Preserve WebMCP filter event integration
  useEffect(() => {
    const handler = (evt: Event) => {
      const detail = (evt as CustomEvent<AcademyFilterArgs>).detail;
      if (!detail) return;
      const next = new URLSearchParams();
      if (detail.delivery_mode) next.set('mode', detail.delivery_mode);
      if (detail.category) next.set('category', detail.category);
      if (detail.query) next.set('q', detail.query);
      setSearchParams(next, { replace: true });
    };
    window.addEventListener(WEBMCP_EVENTS.FILTER_ACADEMY, handler);
    return () => window.removeEventListener(WEBMCP_EVENTS.FILTER_ACADEMY, handler);
  }, [setSearchParams]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const prog of programs) {
      if (prog.category) set.add(prog.category);
    }
    return Array.from(set);
  }, [programs]);

  const modeCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: programs.length,
      in_person: 0,
      virtual: 0,
      hybrid: 0,
    };
    for (const prog of programs) {
      counts[prog.delivery_mode] = (counts[prog.delivery_mode] ?? 0) + 1;
    }
    return counts;
  }, [programs]);

  const filteredPrograms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return programs.filter((prog) => {
      const modeOk = selectedMode === 'all' || prog.delivery_mode === selectedMode;
      if (!modeOk) return false;
      const catOk = selectedCategory === 'all' || prog.category === selectedCategory;
      if (!catOk) return false;
      if (!needle) return true;
      return `${prog.title} ${prog.subtitle ?? ''} ${prog.code ?? ''} ${prog.category ?? ''} ${prog.summary ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [programs, selectedMode, selectedCategory, query]);

  // Map each programme to its earliest upcoming open/published event cohort
  const nextCohortByProgram = useMemo(() => {
    const map = new Map<string, EventRow>();
    const openEvents = events
      .filter((ev) => ev.program_id && (ev.status === 'registration_open' || ev.status === 'published'))
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());

    for (const ev of openEvents) {
      if (ev.program_id && !map.has(ev.program_id)) {
        map.set(ev.program_id, ev);
      }
    }
    return map;
  }, [events]);

  usePageSeo({
    title: 'TSL Academy — ISSB Training Partner Programmes',
    description:
      hero?.subtitle ||
      'TSL Academy (ISSB Training Partner) delivers in-person, virtual, and hybrid IFRS S1 and S2 reporting workshops, Scope 1 and 2 GHG accounting labs, and ISSA 5000 assurance courses in Ghana.',
    path: '/academy',
    image: hero?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/academy/training-1.webp`,
  });

  function updateFilters(nextMode: string, nextCategory = selectedCategory, nextQ = query) {
    const params = new URLSearchParams();
    if (nextMode !== 'all') params.set('mode', nextMode);
    if (nextCategory !== 'all') params.set('category', nextCategory);
    if (nextQ.trim()) params.set('q', nextQ.trim());
    setSearchParams(params, { replace: true });
  }

  const modeTabs: TabItem[] = DELIVERY_MODES.map((mode) => ({
    id: mode.id,
    label: mode.label,
    count: modeCounts[mode.id] ?? 0,
  }));

  const defaultFacts = [
    { label: 'Accreditation', value: 'ISSB Training Partner' },
    { label: 'Delivery Modes', value: 'In-Person, Virtual & Hybrid' },
    { label: 'Credentials', value: 'QR-Verified Certificates' },
    { label: 'Corporate Groups', value: '10% Off 3+ Delegates' },
  ];
  const accreditationFacts = heroFacts.length > 0 ? heroFacts : defaultFacts;

  return (
    <>
      <PageHero
        eyebrow={hero?.eyebrow || 'Capacity Building Arm of TSL Sustainability'}
        title={hero?.title || 'TSL Academy — ISSB Training Partner'}
        lede={
          hero?.subtitle ||
          'Practical executive education, IFRS S1 and S2 preparation workshops, GHG accounting clinics, and verifiable professional credentials for African corporate teams.'
        }
        mediaUrl={hero?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/academy/training-1.webp`}
        mediaAlt={hero?.media_alt || 'TSL Academy technical workshop session in Accra'}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'TSL Academy' }]}
        actions={
          <>
            <Button
              variant="inverse"
              size="lg"
              onClick={() => {
                setInquiryProgram(null);
                setInquiryOpen(true);
              }}
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Request In-House Cohort
            </Button>
            <Link
              to="/verify"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              <ShieldCheck className="h-4 w-4 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
              Verify a Certificate
            </Link>
          </>
        }
        aside={
          <div className="rounded-2xl border border-white/20 bg-[#022c22]/80 p-6 backdrop-blur-xs">
            <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.14em] text-amber-200 uppercase">
                  Accredited Designation
                </p>
                <p className="mt-1 font-display text-lg font-bold text-white" translate="no">
                  ISSB Training Partner
                </p>
              </div>
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-200/30 bg-amber-300/15 text-amber-200">
                <Award className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
            </div>

            <dl className="mt-4 grid gap-3.5 sm:grid-cols-2">
              {accreditationFacts.map((fact, idx) => (
                <div key={`${fact.label}-${idx}`} className="border-l-2 border-emerald-400/50 pl-3">
                  <dt className="text-[11px] font-semibold tracking-wider text-emerald-200/90 uppercase">
                    {fact.label}
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium text-white">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        }
      />

      {/* Learning Formats Overview */}
      <Section tone="tint" padding="md" border="bottom" container="default">
        <SectionHeader
          eyebrow="Academic Formats"
          title="Six Formats for Institutional Capacity Building"
          lede={
            hero?.body ||
            'TSL Academy pairs technical standard interpretation with structured drafting workbooks across six formats for boards, finance teams, auditors, and sustainability practitioners.'
          }
        />

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {ACADEMY_FORMATS.map((fmt) => {
            const Icon = fmt.icon;
            return (
              <Card key={fmt.title} tone="plain" padding="md" as="article">
                <div className="flex items-start gap-4">
                  <IconBadge
                    tone="teal"
                    size="md"
                    icon={<Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                  />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">{fmt.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {fmt.description}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </Section>

      {/* Course Catalogue with URL-Synced Delivery Mode Tabs */}
      <Section tone="plain" padding="md" container="default">
        <SectionHeader
          eyebrow="Published Curricula"
          title="TSL Academy Course Catalogue"
          lede="Filter programmes by delivery format or subject area to review course codes, module syllabi, CPD hours, tuition schedules, and upcoming cohort dates."
        />

        <search className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] sm:p-5">
          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
            <Tabs
              items={modeTabs}
              value={selectedMode}
              onChange={(nextMode) => updateFilters(nextMode)}
              ariaLabel="Filter academy programmes by delivery mode"
              tabsOnly
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-md">
                <label htmlFor="academy-search" className="visually-hidden">
                  Search TSL Academy courses
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="academy-search"
                  name="q"
                  type="search"
                  autoComplete="off"
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => updateFilters(selectedMode, selectedCategory, e.target.value)}
                  placeholder="Search IFRS S1, GHG, ISSA 5000, board…"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900"
                />
              </div>

              {categories.length > 1 ? (
                <div className="flex items-center gap-2.5">
                  <label
                    htmlFor="academy-category-filter"
                    className="shrink-0 text-xs font-semibold text-slate-600"
                  >
                    Subject Area
                  </label>
                  <select
                    id="academy-category-filter"
                    name="category"
                    value={selectedCategory}
                    onChange={(e) => updateFilters(selectedMode, e.target.value, query)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 sm:w-56"
                  >
                    <option value="all">All Subject Areas</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
          </form>
        </search>

        <div className="mt-8" aria-live="polite">
          {loading && programs.length === 0 ? (
            <CardSkeleton count={6} />
          ) : filteredPrograms.length === 0 ? (
            <EmptyState
              title="No programmes matched your filters"
              description="Reset the delivery mode, subject area, or search query to view all published TSL Academy programmes."
              actionLabel="Reset Filters"
              onAction={() => setSearchParams({}, { replace: true })}
            />
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredPrograms.map((prog) => {
                const nextEvent = nextCohortByProgram.get(prog.id);
                const eventQuote = nextEvent ? calculateEventPricing(nextEvent, 1) : null;

                return (
                  <Card
                    key={prog.id}
                    hoverable
                    padding="md"
                    media={
                      prog.cover_image_url ? (
                        <MediaFrame
                          src={prog.cover_image_url}
                          alt={prog.title}
                          ratio="16/9"
                          width={640}
                          height={360}
                          className="rounded-none border-0 border-b border-slate-200"
                        />
                      ) : null
                    }
                    header={
                      <div className="flex flex-wrap items-center gap-2">
                        {prog.code ? (
                          <span
                            translate="no"
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700"
                          >
                            {prog.code}
                          </span>
                        ) : null}
                        <Badge
                          label={formatDeliveryMode(prog.delivery_mode)}
                          tone={prog.delivery_mode === 'virtual' ? 'teal' : 'emerald'}
                        />
                      </div>
                    }
                    footer={
                      <div className="space-y-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-lg font-extrabold text-[#024526] tabular-nums">
                              {eventQuote && eventQuote.isEarlyBirdActive
                                ? formatCurrency(eventQuote.unitPrice, eventQuote.currency)
                                : formatCurrency(prog.standard_fee, prog.currency)}
                            </span>
                            {eventQuote && eventQuote.isEarlyBirdActive ? (
                              <span className="ml-2 text-xs text-slate-500 line-through tabular-nums">
                                {formatCurrency(eventQuote.regularPrice, eventQuote.currency)}
                              </span>
                            ) : null}
                          </div>
                          <span className="shrink-0 text-[11px] font-medium text-slate-600">
                            10% off 3+ delegates
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {nextEvent ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => openEventRegistration(nextEvent)}
                              className="min-h-11 flex-1"
                            >
                              Enrol in Cohort
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => {
                                setInquiryProgram(prog);
                                setInquiryOpen(true);
                              }}
                              className="min-h-11 flex-1"
                            >
                              Enquire / Enrol
                            </Button>
                          )}
                          <ButtonLink
                            to={`/academy/${prog.slug}`}
                            variant="secondary"
                            size="sm"
                            className="min-h-11"
                          >
                            Syllabus
                          </ButtonLink>
                        </div>
                      </div>
                    }
                  >
                    <h3 className="text-lg font-bold tracking-tight text-slate-900">
                      <Link
                        to={`/academy/${prog.slug}`}
                        className="transition-colors hover:text-[#0C6460]"
                      >
                        {prog.title}
                      </Link>
                    </h3>

                    {prog.summary ? (
                      <p className="mt-2.5 flex-1 text-sm leading-relaxed text-slate-600">
                        {prog.summary}
                      </p>
                    ) : null}

                    <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-700">
                      {prog.duration_label ? (
                        <div className="flex items-start gap-2">
                          <Clock
                            className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <dt className="visually-hidden">Duration</dt>
                          <dd>{prog.duration_label}</dd>
                        </div>
                      ) : null}
                      {prog.cpd_credits ? (
                        <div className="flex items-start gap-2">
                          <Award
                            className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <dt className="visually-hidden">Certification</dt>
                          <dd>{prog.cpd_credits}</dd>
                        </div>
                      ) : null}
                      <div className="flex items-center gap-2">
                        <Calendar
                          className="h-4 w-4 shrink-0 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <dt className="visually-hidden">Next cohort</dt>
                        <dd className="min-w-0">
                          {nextEvent ? (
                            <Link
                              to={`/events/${nextEvent.slug}`}
                              className="inline-flex min-h-11 items-center font-semibold text-[#0C6460] hover:text-[#024526] hover:underline"
                            >
                              Next cohort: {formatDateRange(nextEvent.start_date, nextEvent.end_date)}
                            </Link>
                          ) : (
                            <span className="inline-flex min-h-11 items-center text-slate-600">
                              Available for scheduled &amp; in-house cohorts
                            </span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </Section>

      {/* Corporate & In-House Training Block */}
      <Section tone="tint" padding="md" border="top" container="default">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
              Institutional Training
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Corporate &amp; In-House Training Programmes
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-700">
              {reasonsSection?.body ||
                'TSL Academy delivers tailored in-house workshops for boards of directors, audit committees, finance departments, and cross-functional reporting teams preparing for Ghana’s mandatory IFRS S1 and S2 reporting timetable.'}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Programmes can be delivered at your offices in Accra, at an executive training venue,
              or via live virtual classrooms. Institutions nominating three or more delegates to an
              open cohort receive a 10% group tuition reduction automatically.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                onClick={() => {
                  setInquiryProgram(null);
                  setInquiryOpen(true);
                }}
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Request Corporate Proposal
              </Button>
              <ButtonLink to="/contact?tab=rfp" variant="secondary">
                Contact Advisory Desk
              </ButtonLink>
            </div>
          </div>

          <div className="lg:col-span-7">
            <Card tone="plain" padding="lg">
              <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
                <IconBadge
                  tone="forest"
                  size="md"
                  icon={<Building2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                />
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Programme Standards at <span translate="no">TSL Academy</span>
                  </h3>
                  <p className="text-xs text-slate-600">
                    Structured around <span translate="no">ISSB</span> standards and Ghanaian regulatory milestones
                  </p>
                </div>
              </div>

              {reasons.length > 0 ? (
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  {reasons.map((item, idx) => (
                    <div
                      key={`${item.title}-${idx}`}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
                    >
                      <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <h4 className="text-sm font-bold text-slate-900">Drafting-First Curriculum</h4>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      Sessions centre on completed disclosure templates, materiality matrices, and
                      Scope 1 and 2 calculation registers rather than slide lectures alone.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <h4 className="text-sm font-bold text-slate-900">Verifiable Credentials</h4>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      Graduates receive certificates bearing unique verification codes validated
                      through the public TSL verification portal.
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                  <Users className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  Dedicated coordination desk: Ms. Abiba Nibalanaa Umar
                </span>
                <a
                  href="mailto:u.abiba@tslsustainability.com"
                  className="inline-flex min-h-11 items-center font-semibold text-[#0C6460] hover:text-[#024526] hover:underline"
                >
                  u.abiba@tslsustainability.com
                </a>
              </div>
            </Card>
          </div>
        </div>

        <div className="mt-10">
          <AdCampaignEngine placement="inline_banner" />
        </div>
      </Section>

      <AcademyInquiryDialog
        program={inquiryProgram}
        open={inquiryOpen}
        onClose={() => setInquiryOpen(false)}
      />
    </>
  );
}

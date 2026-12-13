import { useEffect, useMemo, useRef, useState } from 'react';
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
  ListControlsBar,
  MediaFrame,
  PageHero,
  Pagination,
  Section,
  SectionHeader,
  Tabs,
  type ListActiveChip,
  type ListFilterConfig,
  type ListSortOption,
  type TabItem,
} from '../../components/ui';
import { useCms, type AcademyProgramRow, type EventRow } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import { resolveCmsCta } from '../../lib/cmsSafety';
import {
  asRecordArray,
  calculateEventPricing,
  formatCurrency,
  formatDateRange,
  formatDeliveryMode,
  formatNumber,
} from '../../lib/format';
import { usePageSeo } from '../../lib/seo';
import { trackFunnelEvent } from '../../lib/telemetry';
import { WEBMCP_EVENTS, type AcademyFilterArgs } from '../../lib/webmcp';

// Backwards-compatible export for any existing call site
export const AcademyInquiryModal = AcademyInquiryDialog;

type AcademyModeFilter = 'all' | 'in_person' | 'virtual' | 'hybrid';
type AcademyFeeFilter = 'all' | 'under_5000' | '5000_plus';
type AcademySortKey = 'featured' | 'fee_asc' | 'fee_desc' | 'title_asc';

const ACADEMY_PAGE_SIZES = [6, 9, 18];
const DEFAULT_ACADEMY_PAGE_SIZE = 6;

const DELIVERY_MODES = [
  { id: 'all', label: 'All Delivery Modes' },
  { id: 'in_person', label: 'In-Person (Accra)' },
  { id: 'virtual', label: 'Virtual Live' },
  { id: 'hybrid', label: 'Hybrid' },
] as const;

const FEE_BAND_OPTIONS = [
  { value: 'all', label: 'All Fee Bands' },
  { value: 'under_5000', label: 'Under GHS 5,000' },
  { value: '5000_plus', label: 'GHS 5,000 & Above' },
] as const;

const ACADEMY_SORT_OPTIONS: ListSortOption[] = [
  { value: 'featured', label: 'Recommended Order' },
  { value: 'fee_asc', label: 'Fee: Low to High' },
  { value: 'fee_desc', label: 'Fee: High to Low' },
  { value: 'title_asc', label: 'Title A–Z' },
];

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

function parseAcademyMode(raw: string | null): AcademyModeFilter {
  if (raw === 'in_person' || raw === 'virtual' || raw === 'hybrid') return raw;
  return 'all';
}

function parseAcademyFee(raw: string | null): AcademyFeeFilter {
  if (raw === 'under_5000' || raw === '5000_plus') return raw;
  return 'all';
}

function parseAcademySort(raw: string | null): AcademySortKey {
  if (raw === 'fee_asc' || raw === 'fee_desc' || raw === 'title_asc') return raw;
  return 'featured';
}

function parseAcademyPageSize(raw: string | null): number {
  const parsed = Number(raw);
  return ACADEMY_PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_ACADEMY_PAGE_SIZE;
}

function extractCurriculumText(curriculum: unknown): string {
  if (!Array.isArray(curriculum)) return '';
  return curriculum
    .map((mod) => {
      if (typeof mod === 'string') return mod;
      if (mod && typeof mod === 'object') {
        const rec = mod as Record<string, unknown>;
        const parts: string[] = [];
        if (typeof rec.module === 'string') parts.push(rec.module);
        if (typeof rec.title === 'string') parts.push(rec.title);
        if (Array.isArray(rec.topics)) {
          for (const topic of rec.topics) {
            if (typeof topic === 'string') parts.push(topic);
          }
        }
        return parts.join(' ');
      }
      return '';
    })
    .filter(Boolean)
    .join(' ');
}

function getEffectiveProgramFee(
  prog: AcademyProgramRow,
  nextCohort?: EventRow
): number | null {
  if (nextCohort) {
    const quote = calculateEventPricing(nextCohort, 1);
    if (quote.isEarlyBirdActive) return quote.unitPrice;
  }
  return prog.standard_fee !== null && Number.isFinite(Number(prog.standard_fee))
    ? Number(prog.standard_fee)
    : null;
}

export function AcademyPage() {
  const { programs, events, loading, getSection, isSectionVisible, openEventRegistration } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const [inquiryProgram, setInquiryProgram] = useState<AcademyProgramRow | null>(null);
  const [inquiryOpen, setInquiryOpen] = useState(false);

  const selectedMode = parseAcademyMode(searchParams.get('mode'));
  const selectedCategory = searchParams.get('category') || 'all';
  const selectedFee = parseAcademyFee(searchParams.get('fee'));
  const query = searchParams.get('q') || '';
  const sort = parseAcademySort(searchParams.get('sort'));
  const pageSize = parseAcademyPageSize(searchParams.get('per_page'));
  const rawPage = Number(searchParams.get('page') || '1');
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const hero = getSection('academy', 'hero');
  const reasonsSection = getSection('academy', 'offerings_and_reasons');
  const corporateSection = getSection('academy', 'corporate_training');
  const showCorporateTraining = isSectionVisible('academy', 'corporate_training');
  const heroSecondaryCta = resolveCmsCta(hero, 'secondary', {
    label: 'Verify a Certificate',
    url: '/verify',
  });
  const corpSecondaryCta = resolveCmsCta(corporateSection, 'secondary', {
    label: 'Contact Advisory Desk',
    url: '/contact?tab=rfp',
  });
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
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [programs]);

  const activeCategory = useMemo(() => {
    if (selectedCategory === 'all') return 'all';
    const exact = categories.find((c) => c === selectedCategory);
    if (exact) return exact;
    const lower = selectedCategory.toLowerCase();
    return categories.find((c) => c.toLowerCase() === lower) ?? 'all';
  }, [selectedCategory, categories]);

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

  const filteredAndSortedPrograms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = programs.filter((prog) => {
      if (selectedMode !== 'all' && prog.delivery_mode !== selectedMode) return false;
      if (activeCategory !== 'all' && prog.category !== activeCategory) return false;

      if (selectedFee !== 'all') {
        const fee = getEffectiveProgramFee(prog, nextCohortByProgram.get(prog.id));
        if (fee === null) return false;
        if (selectedFee === 'under_5000' && fee >= 5000) return false;
        if (selectedFee === '5000_plus' && fee < 5000) return false;
      }

      if (!needle) return true;
      const haystack = [
        prog.code ?? '',
        prog.title,
        prog.subtitle ?? '',
        prog.category ?? '',
        prog.summary ?? '',
        extractCurriculumText(prog.curriculum),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });

    if (sort === 'featured') return matched;

    const sorted = [...matched];
    if (sort === 'fee_asc') {
      sorted.sort((a, b) => {
        const feeA = getEffectiveProgramFee(a, nextCohortByProgram.get(a.id));
        const feeB = getEffectiveProgramFee(b, nextCohortByProgram.get(b.id));
        const valA = feeA ?? Number.POSITIVE_INFINITY;
        const valB = feeB ?? Number.POSITIVE_INFINITY;
        return valA - valB || a.title.localeCompare(b.title);
      });
    } else if (sort === 'fee_desc') {
      sorted.sort((a, b) => {
        const feeA = getEffectiveProgramFee(a, nextCohortByProgram.get(a.id));
        const feeB = getEffectiveProgramFee(b, nextCohortByProgram.get(b.id));
        const valA = feeA ?? Number.NEGATIVE_INFINITY;
        const valB = feeB ?? Number.NEGATIVE_INFINITY;
        return valB - valA || a.title.localeCompare(b.title);
      });
    } else if (sort === 'title_asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    }

    return sorted;
  }, [programs, selectedMode, activeCategory, selectedFee, query, sort, nextCohortByProgram]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedPrograms.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedPrograms = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSortedPrograms.slice(start, start + pageSize);
  }, [filteredAndSortedPrograms, safePage, pageSize]);

  usePageSeo({
    title: 'TSL Academy — ISSB Training Partner Programmes',
    description:
      hero?.subtitle ||
      'TSL Academy (ISSB Training Partner) delivers in-person, virtual, and hybrid IFRS S1 and S2 reporting workshops, Scope 1 and 2 GHG accounting labs, and ISSA 5000 assurance courses in Ghana.',
    path: '/academy',
    image: hero?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/academy/training-1.webp`,
  });

  function updateParams(next: {
    mode?: AcademyModeFilter;
    category?: string;
    fee?: AcademyFeeFilter;
    q?: string;
    sort?: AcademySortKey;
    page?: number;
    perPage?: number;
  }) {
    const nextMode = next.mode ?? selectedMode;
    const nextCategory = next.category ?? activeCategory;
    const nextFee = next.fee ?? selectedFee;
    const nextQ = next.q !== undefined ? next.q : query.trim();
    const nextSort = next.sort ?? sort;
    const nextPerPage = next.perPage ?? pageSize;
    const nextPage = next.page ?? 1;

    const params = new URLSearchParams();
    if (nextMode !== 'all') params.set('mode', nextMode);
    if (nextCategory && nextCategory !== 'all') params.set('category', nextCategory);
    if (nextFee !== 'all') params.set('fee', nextFee);
    if (nextQ.trim().length > 0) params.set('q', nextQ);
    if (nextSort !== 'featured') params.set('sort', nextSort);
    if (nextPage > 1) params.set('page', String(nextPage));
    if (nextPerPage !== DEFAULT_ACADEMY_PAGE_SIZE) params.set('per_page', String(nextPerPage));
    setSearchParams(params, { replace: true });
  }

  function scrollToResultsTop() {
    resultsTopRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  const modeTabs: TabItem[] = DELIVERY_MODES.map((mode) => ({
    id: mode.id,
    label: mode.label,
    count: modeCounts[mode.id] ?? 0,
  }));

  const filterConfigs = useMemo<ListFilterConfig[]>(
    () => [
      {
        key: 'category',
        label: 'Category',
        value: activeCategory,
        options: [
          { value: 'all', label: 'All Subject Areas' },
          ...categories.map((cat) => ({ value: cat, label: cat })),
        ],
        onChange: (nextCategory) => updateParams({ category: nextCategory, page: 1 }),
      },
      {
        key: 'fee',
        label: 'Fee Band',
        value: selectedFee,
        options: FEE_BAND_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
        onChange: (nextFee) => updateParams({ fee: parseAcademyFee(nextFee), page: 1 }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeCategory, categories, selectedFee, selectedMode, query, sort, pageSize]
  );

  const activeChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (selectedMode !== 'all') {
      const modeLabel =
        DELIVERY_MODES.find((m) => m.id === selectedMode)?.label ?? selectedMode;
      chips.push({
        key: 'mode',
        label: `Mode: ${modeLabel}`,
        onRemove: () => updateParams({ mode: 'all', page: 1 }),
      });
    }
    if (activeCategory !== 'all') {
      chips.push({
        key: 'category',
        label: `Category: ${activeCategory}`,
        onRemove: () => updateParams({ category: 'all', page: 1 }),
      });
    }
    if (selectedFee !== 'all') {
      const feeLabel =
        FEE_BAND_OPTIONS.find((opt) => opt.value === selectedFee)?.label ?? selectedFee;
      chips.push({
        key: 'fee',
        label: `Fee: ${feeLabel}`,
        onRemove: () => updateParams({ fee: 'all', page: 1 }),
      });
    }
    if (query.trim()) {
      chips.push({
        key: 'q',
        label: `Search: “${query.trim()}”`,
        onRemove: () => updateParams({ q: '', page: 1 }),
      });
    }
    if (sort !== 'featured') {
      const sortLabel =
        ACADEMY_SORT_OPTIONS.find((opt) => opt.value === sort)?.label ?? sort;
      chips.push({
        key: 'sort',
        label: `Sorted: ${sortLabel}`,
        onRemove: () => updateParams({ sort: 'featured', page: 1 }),
      });
    }
    return chips;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMode, activeCategory, selectedFee, query, sort, pageSize]);

  const startIdx = filteredAndSortedPrograms.length > 0 ? (safePage - 1) * pageSize + 1 : 0;
  const endIdx = Math.min(filteredAndSortedPrograms.length, safePage * pageSize);
  const summaryText =
    filteredAndSortedPrograms.length === 0
      ? `0 matching programmes out of ${formatNumber(programs.length)} published ${
          programs.length === 1 ? 'programme' : 'programmes'
        }.`
      : `Showing ${formatNumber(startIdx)}–${formatNumber(endIdx)} of ${formatNumber(
          filteredAndSortedPrograms.length
        )} ${filteredAndSortedPrograms.length === 1 ? 'programme' : 'programmes'}${
          activeCategory !== 'all' ? ` in ${activeCategory}` : ''
        }${query.trim() ? ` matching “${query.trim()}”` : ''}.`;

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
              data-cta="academy_hero_inhouse_cohort"
              onClick={() => {
                setInquiryProgram(null);
                setInquiryOpen(true);
                trackFunnelEvent('form_open', {
                  ctaId: 'academy_inhouse_cohort',
                  ctaLabel: 'Request In-House Cohort',
                });
              }}
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              {hero?.cta_primary_label?.trim() || 'Request In-House Cohort'}
            </Button>
            {heroSecondaryCta ? (
              <ButtonLink
                to={heroSecondaryCta.url}
                external={heroSecondaryCta.external}
                data-cta="academy_hero_secondary"
                variant="ghost"
                size="lg"
                className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                iconLeft={<ShieldCheck className="h-4 w-4 text-amber-300" strokeWidth={1.75} aria-hidden="true" />}
              >
                {heroSecondaryCta.label}
              </ButtonLink>
            ) : null}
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

      {/* Course Catalogue with URL-Synced Delivery Mode Tabs, Search, Facets, Sort & Pagination */}
      <Section tone="plain" padding="md" container="default">
        <SectionHeader
          eyebrow="Published Curricula"
          title="TSL Academy Course Catalogue"
          lede="Filter programmes by delivery format, subject area, or fee band to review course codes, module syllabi, CPD hours, tuition schedules, and upcoming cohort dates."
        />

        <div ref={resultsTopRef} className="mt-8 scroll-mt-24 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 pt-3.5 pb-2 shadow-[var(--shadow-xs)] sm:px-5">
            <p className="mb-1.5 text-[11px] font-semibold tracking-[0.12em] text-slate-600 uppercase">
              Delivery Mode
            </p>
            <Tabs
              items={modeTabs}
              value={selectedMode}
              onChange={(nextMode) =>
                updateParams({ mode: parseAcademyMode(nextMode), page: 1 })
              }
              ariaLabel="Filter academy programmes by delivery mode"
              tabsOnly
            />
          </div>

          <ListControlsBar
            ariaLabel="Search, filter, and sort TSL Academy programmes"
            searchLabel="Search Courses, Codes & Syllabus Topics"
            searchPlaceholder="Search TSL-IFRS-101, Scope 1, ISSA 5000, materiality…"
            searchValue={query}
            onSearchChange={(nextQ) => updateParams({ q: nextQ, page: 1 })}
            filters={filterConfigs}
            sortLabel="Sort by"
            sortValue={sort}
            sortOptions={ACADEMY_SORT_OPTIONS}
            onSortChange={(nextSort) =>
              updateParams({ sort: parseAcademySort(nextSort), page: 1 })
            }
            activeChips={activeChips}
            onClearAll={() => setSearchParams({}, { replace: true })}
            summaryText={summaryText}
          />
        </div>

        <div className="mt-8">
          {loading && programs.length === 0 ? (
            <CardSkeleton count={6} />
          ) : filteredAndSortedPrograms.length === 0 ? (
            <EmptyState
              title="No Programmes Matched Your Filters"
              description="Reset the delivery mode, subject area, fee band, or search query to view all published TSL Academy programmes."
              actionLabel="Clear All Filters"
              onAction={() => setSearchParams({}, { replace: true })}
            />
          ) : (
            <div className="space-y-8">
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {paginatedPrograms.map((prog) => {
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
                                <span className="ml-2 text-xs text-slate-600 line-through tabular-nums">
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
                                data-cta={`academy_enrol_${prog.slug}`}
                                onClick={() => openEventRegistration(nextEvent)}
                                className="min-h-11 flex-1"
                              >
                                Enrol in Cohort
                              </Button>
                            ) : (
                              <Button
                                variant="primary"
                                size="sm"
                                data-cta={`academy_enquire_${prog.slug}`}
                                onClick={() => {
                                  setInquiryProgram(prog);
                                  setInquiryOpen(true);
                                  trackFunnelEvent('form_open', {
                                    ctaId: 'academy_program_inquiry',
                                    ctaLabel: prog.title,
                                    metadata: { program_slug: prog.slug },
                                  });
                                }}
                                className="min-h-11 flex-1"
                              >
                                Enquire / Enrol
                              </Button>
                            )}
                            <ButtonLink
                              to={`/academy/${prog.slug}`}
                              data-cta={`academy_syllabus_${prog.slug}`}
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

              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filteredAndSortedPrograms.length}
                pageSize={pageSize}
                pageSizeOptions={ACADEMY_PAGE_SIZES}
                itemLabel="programmes"
                alwaysShowSummary
                onPageChange={(nextPage) => {
                  updateParams({ page: nextPage });
                  scrollToResultsTop();
                }}
                onPageSizeChange={(nextSize) => {
                  updateParams({ perPage: nextSize, page: 1 });
                  scrollToResultsTop();
                }}
              />
            </div>
          )}
        </div>
      </Section>

      {/* Corporate & In-House Training Block (optional — hides cleanly if unpublished) */}
      {showCorporateTraining ? (
      <Section tone="tint" padding="md" border="top" container="default">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 lg:col-span-5">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase break-words [overflow-wrap:anywhere]">
              {corporateSection?.eyebrow || 'Institutional Training'}
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-3xl">
              {corporateSection?.title || 'Corporate & In-House Training Programmes'}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-700 break-words [overflow-wrap:anywhere]">
              {corporateSection?.subtitle ||
                reasonsSection?.body ||
                'TSL Academy delivers tailored in-house workshops for boards of directors, audit committees, finance departments, and cross-functional reporting teams preparing for Ghana’s mandatory IFRS S1 and S2 reporting timetable.'}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 break-words [overflow-wrap:anywhere]">
              {corporateSection?.body ||
                'Programmes can be delivered at your offices in Accra, at an executive training venue, or via live virtual classrooms. Institutions nominating three or more delegates to an open cohort receive a 10% group tuition reduction automatically.'}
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
                {corporateSection?.cta_primary_label?.trim() || 'Request Corporate Proposal'}
              </Button>
              {corpSecondaryCta ? (
                <ButtonLink
                  to={corpSecondaryCta.url}
                  external={corpSecondaryCta.external}
                  variant="secondary"
                >
                  {corpSecondaryCta.label}
                </ButtonLink>
              ) : null}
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
      ) : null}

      <AcademyInquiryDialog
        program={inquiryProgram}
        open={inquiryOpen}
        onClose={() => setInquiryOpen(false)}
      />
    </>
  );
}

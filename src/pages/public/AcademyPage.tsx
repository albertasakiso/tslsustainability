import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  Calendar,
  Clock,
  FileCheck2,
  GraduationCap,
  Landmark,
  MonitorPlay,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';

const AdCampaignEngine = lazy(() =>
  import('../../components/ads/AdCampaignEngine').then((m) => ({
    default: m.AdCampaignEngine,
  }))
);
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
  convertGhsToUsd,
  DEFAULT_FX_USD_RATE,
  formatDualCurrency,
} from '../../lib/financePolicy';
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
type AcademyFeeFilter = 'all' | 'under_5000' | '5000_plus' | 'custom';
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
  { value: 'custom', label: 'Upon Request / Custom' },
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
  if (raw === 'under_5000' || raw === '5000_plus' || raw === 'custom') return raw;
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
  const { programs, events, settings, loading, getSection, isSectionVisible, openEventRegistration } =
    useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const [inquiryProgram, setInquiryProgram] = useState<AcademyProgramRow | null>(null);
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<'GHS' | 'USD'>('GHS');
  const [estimatorProgramSlug, setEstimatorProgramSlug] = useState<string>('');
  const [estimatorDelegates, setEstimatorDelegates] = useState<number>(5);
  const estimatorProgSelectId = useId();
  const estimatorRangeId = useId();

  const fxUsdRate =
    typeof settings.fx_usd_rate === 'number' && settings.fx_usd_rate > 0
      ? settings.fx_usd_rate
      : DEFAULT_FX_USD_RATE;

  function formatTuition(amount: number | null | undefined, currency = 'GHS'): string {
    if (amount === null || amount === undefined || Number.isNaN(amount)) return 'Upon Request';
    if (amount === 0) return 'Complimentary';
    if (displayCurrency === 'USD' && (currency || 'GHS').toUpperCase() === 'GHS') {
      const usd = convertGhsToUsd(amount, fxUsdRate);
      return `~USD ${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return formatCurrency(amount, currency);
  }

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

  // Map each programme to its earliest date-aware upcoming open/published event cohort
  const nextCohortByProgram = useMemo(() => {
    const nowMs = Date.now();
    const map = new Map<string, EventRow>();
    const openEvents = events
      .filter((ev) => {
        if (!ev.program_id) return false;
        const openStatus = ev.status === 'registration_open' || ev.status === 'published';
        const endTs = Date.parse(ev.end_date || ev.start_date);
        const notEnded = Number.isFinite(endTs) ? endTs >= nowMs : true;
        return openStatus && notEnded;
      })
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());

    for (const ev of openEvents) {
      if (ev.program_id && !map.has(ev.program_id)) {
        map.set(ev.program_id, ev);
      }
    }
    return map;
  }, [events]);

  const pricedProgramsForEstimator = useMemo(
    () =>
      programs.filter(
        (p) =>
          (p.standard_fee !== null && Number(p.standard_fee) > 0) ||
          nextCohortByProgram.has(p.id)
      ),
    [programs, nextCohortByProgram]
  );

  const selectedEstimatorProgram = useMemo(
    () =>
      pricedProgramsForEstimator.find((p) => p.slug === estimatorProgramSlug) ??
      pricedProgramsForEstimator[0] ??
      programs[0] ??
      null,
    [pricedProgramsForEstimator, estimatorProgramSlug, programs]
  );

  const estimatorSummary = useMemo(() => {
    if (!selectedEstimatorProgram) return null;
    const cohort = nextCohortByProgram.get(selectedEstimatorProgram.id);
    if (cohort && cohort.regular_price !== null && Number(cohort.regular_price) > 0) {
      return {
        cohort,
        quote: calculateEventPricing(cohort, estimatorDelegates),
      };
    }
    const stdFee = Number(selectedEstimatorProgram.standard_fee ?? 0);
    if (stdFee <= 0) return null;
    return {
      cohort: undefined,
      quote: calculateEventPricing(
        {
          regular_price: stdFee,
          early_bird_price: null,
          early_bird_deadline: null,
          group_discount_min_qty: 3,
          group_discount_percent: 10,
          currency: selectedEstimatorProgram.currency || 'GHS',
        },
        estimatorDelegates
      ),
    };
  }, [selectedEstimatorProgram, nextCohortByProgram, estimatorDelegates]);

  const filteredAndSortedPrograms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = programs.filter((prog) => {
      if (selectedMode !== 'all' && prog.delivery_mode !== selectedMode) return false;
      if (activeCategory !== 'all' && prog.category !== activeCategory) return false;

      if (selectedFee !== 'all') {
        const fee = getEffectiveProgramFee(prog, nextCohortByProgram.get(prog.id));
        if (selectedFee === 'custom') {
          if (fee !== null && fee > 0) return false;
        } else {
          if (fee === null || fee <= 0) return false;
          if (selectedFee === 'under_5000' && fee >= 5000) return false;
          if (selectedFee === '5000_plus' && fee < 5000) return false;
        }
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
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'TSL Academy — ISSB Training Partner Programmes',
        url: 'https://tslsustainability.com/academy',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: programs.length,
          itemListElement: programs.map((prog, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: prog.title,
            url: `https://tslsustainability.com/academy/${prog.slug}`,
          })),
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: 'https://tslsustainability.com/',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'TSL Academy',
            item: 'https://tslsustainability.com/academy',
          },
        ],
      },
    ],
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
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:px-5">
            <div className="min-w-0 flex-1">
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

            <div className="flex shrink-0 flex-col items-start gap-1 border-t border-slate-100 pt-3 sm:items-end sm:border-t-0 sm:pt-0">
              <div role="group" aria-label="Toggle tuition display currency" className="inline-flex rounded-xl border border-slate-300 bg-slate-50 p-1">
                {(['GHS', 'USD'] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    aria-pressed={displayCurrency === cur}
                    onClick={() => setDisplayCurrency(cur)}
                    className={`min-h-10 rounded-lg px-3 text-xs font-bold transition-colors ${
                      displayCurrency === cur
                        ? 'bg-[#024526] text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {cur === 'GHS' ? 'GHS (Binding)' : 'USD (Indicative)'}
                  </button>
                ))}
              </div>
              {displayCurrency === 'USD' ? (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  Indicative rate: GHS {fxUsdRate.toFixed(2)}/USD · Binding settlement in GHS
                </p>
              ) : null}
            </div>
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
                                  ? formatTuition(eventQuote.unitPrice, eventQuote.currency)
                                  : formatTuition(prog.standard_fee, prog.currency)}
                              </span>
                              {eventQuote && eventQuote.isEarlyBirdActive ? (
                                <span className="ml-2 text-xs text-slate-600 line-through tabular-nums">
                                  {formatTuition(eventQuote.regularPrice, eventQuote.currency)}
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

        {/* Corporate Group Quote Estimator (1–50 Delegates) */}
        {selectedEstimatorProgram && estimatorSummary ? (
          <div className="mt-12 rounded-3xl border border-[#0C6460]/25 bg-[#EFFDFC]/65 p-6 shadow-[var(--shadow-xs)] sm:p-8">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="min-w-0 space-y-4 lg:col-span-7">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.14em] text-[#0C6460] uppercase">
                  <Calculator className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Corporate Group Quote Estimator</span>
                </p>
                <h3 className="text-xl font-bold text-[#024526] sm:text-2xl">
                  Calculate Tuition &amp; 10% Team Savings (1–50 Delegates)
                </h3>
                <div className="grid gap-4 sm:grid-cols-12">
                  <div className="sm:col-span-8">
                    <label
                      htmlFor={estimatorProgSelectId}
                      className="block text-xs font-bold text-slate-800"
                    >
                      Select TSL Academy Programme
                    </label>
                    <select
                      id={estimatorProgSelectId}
                      value={selectedEstimatorProgram.slug}
                      onChange={(e) => setEstimatorProgramSlug(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900"
                    >
                      {pricedProgramsForEstimator.map((prog) => (
                        <option key={prog.id} value={prog.slug}>
                          {prog.code ? `${prog.code} — ` : ''}
                          {prog.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label htmlFor={estimatorRangeId} className="block text-xs font-bold text-slate-800">
                      Delegates: {estimatorDelegates}
                    </label>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        id={estimatorRangeId}
                        type="range"
                        min={1}
                        max={50}
                        value={estimatorDelegates}
                        onChange={(e) => setEstimatorDelegates(Number(e.target.value))}
                        className="h-2 flex-1 cursor-pointer accent-[#0C6460]"
                      />
                      <input
                        type="number"
                        min={1}
                        max={50}
                        aria-label="Number of delegates"
                        value={estimatorDelegates}
                        onChange={(e) =>
                          setEstimatorDelegates(
                            Math.max(1, Math.min(50, Number(e.target.value) || 1))
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center font-mono text-xs font-bold tabular-nums text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#0C6460]/20 bg-white p-5 lg:col-span-5">
                <dl className="space-y-2 text-xs sm:text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-600">Unit Tuition ({estimatorDelegates}×)</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {formatTuition(
                        estimatorSummary.quote.unitPrice,
                        estimatorSummary.quote.currency
                      )}
                    </dd>
                  </div>
                  {estimatorSummary.quote.isEarlyBirdActive ? (
                    <div className="flex justify-between gap-2 text-emerald-800">
                      <dt>Early-Bird Savings</dt>
                      <dd className="font-semibold tabular-nums">
                        -
                        {formatTuition(
                          estimatorSummary.quote.earlyBirdSavingsPerSeat * estimatorDelegates,
                          estimatorSummary.quote.currency
                        )}
                      </dd>
                    </div>
                  ) : null}
                  {estimatorSummary.quote.groupDiscountApplied ? (
                    <div className="flex justify-between gap-2 text-[#92400E]">
                      <dt>Group Reduction ({estimatorSummary.quote.groupDiscountPercent}%)</dt>
                      <dd className="font-semibold tabular-nums">
                        -
                        {formatTuition(
                          estimatorSummary.quote.groupDiscountAmount,
                          estimatorSummary.quote.currency
                        )}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2.5 text-base font-extrabold text-[#024526]">
                    <dt>Estimated Total</dt>
                    <dd className="text-right tabular-nums">
                      {displayCurrency === 'USD'
                        ? formatDualCurrency(
                            estimatorSummary.quote.totalAmount,
                            estimatorSummary.quote.currency,
                            fxUsdRate
                          )
                        : formatCurrency(
                            estimatorSummary.quote.totalAmount,
                            estimatorSummary.quote.currency
                          )}
                    </dd>
                  </div>
                </dl>
                <p className="mt-1.5 text-[11px] text-slate-600 tabular-nums">
                  Effective fee:{' '}
                  <strong>
                    {formatTuition(
                      estimatorSummary.quote.effectivePerSeat,
                      estimatorSummary.quote.currency
                    )}
                  </strong>{' '}
                  per delegate. Binding invoices are settled in GHS.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {estimatorSummary.cohort ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => openEventRegistration(estimatorSummary.cohort!)}
                      className="flex-1"
                    >
                      Register Cohort Online
                    </Button>
                  ) : null}
                  <ButtonLink
                    to={`/contact?tab=academy&program=${encodeURIComponent(selectedEstimatorProgram.slug)}&delegates=${estimatorDelegates}`}
                    variant={estimatorSummary.cohort ? 'secondary' : 'primary'}
                    size="sm"
                    className="flex-1 justify-center"
                  >
                    Request Formal Quote
                  </ButtonLink>
                </div>
              </div>
            </div>
          </div>
        ) : null}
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
          <Suspense fallback={null}>
            <AdCampaignEngine placement="inline_banner" />
          </Suspense>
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

import { useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, FileText } from 'lucide-react';
import { AdCampaignEngine } from '../../components/ads/AdCampaignEngine';
import {
  Badge,
  ButtonLink,
  Card,
  CardSkeleton,
  CtaBand,
  EmptyState,
  IconBadge,
  ListControlsBar,
  MediaFrame,
  PageHero,
  Pagination,
  Section,
  ServiceIcon,
  Tabs,
  Tag,
  type ListActiveChip,
  type ListFilterConfig,
  type ListSortOption,
  type TabItem,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import { resolveCmsCta } from '../../lib/cmsSafety';
import { formatNumber } from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

type ServiceSortKey = 'featured' | 'title_asc' | 'title_desc' | 'category';

const SERVICE_PAGE_SIZES = [6, 9, 18];
const DEFAULT_SERVICE_PAGE_SIZE = 6;

const SERVICE_SORT_OPTIONS: ListSortOption[] = [
  { value: 'featured', label: 'Featured Order' },
  { value: 'title_asc', label: 'Title A–Z' },
  { value: 'title_desc', label: 'Title Z–A' },
  { value: 'category', label: 'Practice Area' },
];

function parseFrameworks(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
}

function extractDeliverablesText(deliverables: unknown): string {
  if (!deliverables) return '';
  if (typeof deliverables === 'string') return deliverables;
  if (Array.isArray(deliverables)) {
    return deliverables
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          return Object.values(item as Record<string, unknown>)
            .filter((v): v is string => typeof v === 'string')
            .join(' ');
        }
        return '';
      })
      .join(' ');
  }
  return '';
}

function parsePageSize(raw: string | null): number {
  const n = Number(raw);
  return SERVICE_PAGE_SIZES.includes(n) ? n : DEFAULT_SERVICE_PAGE_SIZE;
}

function parseServiceSort(raw: string | null): ServiceSortKey {
  if (raw === 'title_asc' || raw === 'title_desc' || raw === 'category') return raw;
  return 'featured';
}

export function ServicesPage() {
  const { services, loading, getSection, isSectionVisible } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultsTopRef = useRef<HTMLDivElement>(null);

  const selectedCategory = searchParams.get('category') || 'all';
  const selectedFramework = searchParams.get('framework') || 'all';
  const query = searchParams.get('q') || '';
  const sort = parseServiceSort(searchParams.get('sort'));
  const pageSize = parsePageSize(searchParams.get('per_page'));
  const rawPage = Number(searchParams.get('page') || '1');
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const heroSection = getSection('services', 'hero');
  const ctaSection = getSection('services', 'cta');
  const showCtaSection = isSectionVisible('services', 'cta');

  const heroPrimaryCta = resolveCmsCta(heroSection, 'primary', {
    label: 'Request Technical Proposal',
    url: '/contact?tab=rfp',
  });
  const heroSecondaryCta = resolveCmsCta(heroSection, 'secondary', {
    label: 'Read Ghana ICAG Roadmap',
    url: '/esg',
  });
  const ctaPrimary = resolveCmsCta(ctaSection, 'primary', {
    label: 'Submit Proposal Request',
    url: '/contact?tab=rfp',
  });
  const ctaSecondary = resolveCmsCta(ctaSection, 'secondary', {
    label: 'Explore TSL Academy',
    url: '/academy',
  });

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of services) {
      if (s.category) {
        map.set(s.category, (map.get(s.category) ?? 0) + 1);
      }
    }
    return map;
  }, [services]);

  const frameworkOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of services) {
      for (const fw of parseFrameworks(s.standard_framework)) {
        set.add(fw);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [services]);

  const tabItems = useMemo<TabItem[]>(() => {
    const items: TabItem[] = [
      { id: 'all', label: 'All Practices', count: services.length },
    ];
    for (const [cat, count] of categoryCounts.entries()) {
      items.push({ id: cat, label: cat, count });
    }
    return items;
  }, [categoryCounts, services.length]);

  const activeCategory =
    selectedCategory === 'all' || categoryCounts.has(selectedCategory)
      ? selectedCategory
      : 'all';

  const activeFramework =
    selectedFramework === 'all' || frameworkOptions.includes(selectedFramework)
      ? selectedFramework
      : 'all';

  const filteredAndSorted = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = services.filter((s) => {
      if (activeCategory !== 'all' && s.category !== activeCategory) return false;
      if (activeFramework !== 'all') {
        const fws = parseFrameworks(s.standard_framework);
        if (!fws.includes(activeFramework)) return false;
      }
      if (!needle) return true;
      const haystack = [
        s.title,
        s.summary ?? '',
        s.description ?? '',
        extractDeliverablesText(s.deliverables),
        s.standard_framework ?? '',
        s.category ?? '',
        s.target_audience ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });

    if (sort === 'featured') return matched;

    const copy = [...matched];
    if (sort === 'title_asc') {
      copy.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === 'title_desc') {
      copy.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sort === 'category') {
      copy.sort(
        (a, b) =>
          (a.category || '').localeCompare(b.category || '') || a.title.localeCompare(b.title)
      );
    }
    return copy;
  }, [services, activeCategory, activeFramework, query, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedServices = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  usePageSeo({
    title: 'ESG & Sustainability Advisory Services',
    description:
      heroSection?.subtitle ||
      'Explore TSL Sustainability advisory practices: ESG Strategy, IFRS S1 and S2 Sustainability Reporting, Scope 1 and 2 GHG Accounting, ISSA 5000 Limited Assurance Readiness, Supply Chain ESG, and Green Finance Counsel.',
    path: '/services',
    image: heroSection?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'ESG & Sustainability Advisory Services',
        url: 'https://tslsustainability.com/services',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: services.length,
          itemListElement: services.map((s, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: s.title,
            url: `https://tslsustainability.com/services/${s.slug}`,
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
            name: 'Services',
            item: 'https://tslsustainability.com/services',
          },
        ],
      },
    ],
  });

  function updateParams(next: {
    category?: string;
    framework?: string;
    q?: string;
    sort?: ServiceSortKey;
    page?: number;
    perPage?: number;
  }) {
    const nextCategory = next.category ?? activeCategory;
    const nextFramework = next.framework ?? activeFramework;
    const nextQ = next.q ?? query;
    const nextSort = next.sort ?? sort;
    const nextPerPage = next.perPage ?? pageSize;
    const nextPage = next.page ?? 1;

    const params = new URLSearchParams();
    if (nextCategory && nextCategory !== 'all') params.set('category', nextCategory);
    if (nextFramework && nextFramework !== 'all') params.set('framework', nextFramework);
    if (nextQ.trim().length > 0) params.set('q', nextQ);
    if (nextSort !== 'featured') params.set('sort', nextSort);
    if (nextPage > 1) params.set('page', String(nextPage));
    if (nextPerPage !== DEFAULT_SERVICE_PAGE_SIZE) params.set('per_page', String(nextPerPage));
    setSearchParams(params, { replace: true });
  }

  function scrollToResultsTop() {
    resultsTopRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  const filterConfigs = useMemo<ListFilterConfig[]>(
    () => [
      {
        key: 'framework',
        label: 'Framework',
        value: activeFramework,
        options: [
          { value: 'all', label: 'All Frameworks' },
          ...frameworkOptions.map((fw) => ({ value: fw, label: fw })),
        ],
        onChange: (nextFramework) => updateParams({ framework: nextFramework, page: 1 }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeFramework, frameworkOptions, activeCategory, query, sort, pageSize]
  );

  const activeChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (activeCategory !== 'all') {
      chips.push({
        key: 'category',
        label: `Practice: ${activeCategory}`,
        onRemove: () => updateParams({ category: 'all', page: 1 }),
      });
    }
    if (activeFramework !== 'all') {
      chips.push({
        key: 'framework',
        label: `Framework: ${activeFramework}`,
        onRemove: () => updateParams({ framework: 'all', page: 1 }),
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
        SERVICE_SORT_OPTIONS.find((opt) => opt.value === sort)?.label ?? sort;
      chips.push({
        key: 'sort',
        label: `Sorted: ${sortLabel}`,
        onRemove: () => updateParams({ sort: 'featured', page: 1 }),
      });
    }
    return chips;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, activeFramework, query, sort, pageSize]);

  const startIdx = filteredAndSorted.length > 0 ? (safePage - 1) * pageSize + 1 : 0;
  const endIdx = Math.min(filteredAndSorted.length, safePage * pageSize);
  const summaryText =
    filteredAndSorted.length === 0
      ? `0 matching practices out of ${formatNumber(services.length)} advisory ${
          services.length === 1 ? 'practice' : 'practices'
        }.`
      : `Showing ${formatNumber(startIdx)}–${formatNumber(endIdx)} of ${formatNumber(
          filteredAndSorted.length
        )} advisory ${filteredAndSorted.length === 1 ? 'practice' : 'practices'}${
          activeCategory !== 'all' ? ` in ${activeCategory}` : ''
        }${activeFramework !== 'all' ? ` · ${activeFramework}` : ''}.`;

  return (
    <>
      <PageHero
        eyebrow={heroSection?.eyebrow || 'Advisory Practices'}
        title={heroSection?.title || 'ESG & Sustainability Advisory Services'}
        lede={
          heroSection?.subtitle ||
          'Board-level strategy, IFRS S1 and S2 sustainability disclosures, Scope 1 and 2 greenhouse gas inventories, and ISSA 5000 limited assurance readiness tailored for Ghanaian and African enterprises.'
        }
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Services' }]}
        mediaUrl={
          heroSection?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`
        }
        mediaAlt={heroSection?.media_alt || 'TSL Sustainability advisory practitioners and executives'}
        actions={
          heroPrimaryCta || heroSecondaryCta ? (
            <>
              {heroPrimaryCta ? (
                <ButtonLink
                  to={heroPrimaryCta.url}
                  external={heroPrimaryCta.external}
                  variant="inverse"
                  size="lg"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {heroPrimaryCta.label}
                </ButtonLink>
              ) : null}
              {heroSecondaryCta ? (
                <ButtonLink
                  to={heroSecondaryCta.url}
                  external={heroSecondaryCta.external}
                  variant="ghost"
                  size="lg"
                  className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  {heroSecondaryCta.label}
                </ButtonLink>
              ) : null}
            </>
          ) : undefined
        }
      />

      <Section tone="plain" padding="md" container="default">
        {/* Practice Area Tabs + Unified Search, Framework Filter & Sort Controls */}
        <div ref={resultsTopRef} className="scroll-mt-24 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 pt-3.5 pb-2 shadow-[var(--shadow-xs)] sm:px-5">
            <p className="mb-1.5 text-[11px] font-semibold tracking-[0.12em] text-slate-600 uppercase">
              Practice Area
            </p>
            <Tabs
              items={tabItems}
              value={activeCategory}
              onChange={(nextCat) => updateParams({ category: nextCat, page: 1 })}
              ariaLabel="Filter advisory services by practice category"
              tabsOnly
            />
          </div>

          <ListControlsBar
            ariaLabel="Search, filter, and sort advisory services"
            searchLabel="Search Practices & Deliverables"
            searchPlaceholder="Search IFRS, GHG, assurance, deliverables…"
            searchValue={query}
            onSearchChange={(nextQ) => updateParams({ q: nextQ, page: 1 })}
            filters={filterConfigs}
            sortLabel="Sort by"
            sortValue={sort}
            sortOptions={SERVICE_SORT_OPTIONS}
            onSortChange={(nextSort) =>
              updateParams({ sort: parseServiceSort(nextSort), page: 1 })
            }
            activeChips={activeChips}
            onClearAll={() => setSearchParams({}, { replace: true })}
            summaryText={summaryText}
          />
        </div>

        {/* Service Cards Grid */}
        <div className="mt-8">
          <h2 className="visually-hidden">Advisory Practice Directory</h2>
          {loading && services.length === 0 ? (
            <CardSkeleton count={6} />
          ) : filteredAndSorted.length === 0 ? (
            <EmptyState
              title="No Advisory Services Matched Your Filter"
              description="Reset the practice category, framework, or search keyword to browse the full directory of TSL Sustainability advisory services."
              actionLabel="Show All Services"
              onAction={() => setSearchParams({}, { replace: true })}
            />
          ) : (
            <div className="space-y-8">
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {paginatedServices.map((service) => {
                  const frameworks = parseFrameworks(service.standard_framework);

                  return (
                    <Card
                      key={service.id}
                      hoverable
                      padding="md"
                      media={
                        service.cover_image_url ? (
                          <MediaFrame
                            src={service.cover_image_url}
                            alt={service.title}
                            ratio="16/9"
                            width={640}
                            height={360}
                            className="rounded-none border-0 border-b border-slate-100"
                          />
                        ) : undefined
                      }
                      header={
                        <div className="flex items-start justify-between gap-3">
                          <IconBadge
                            icon={
                              <ServiceIcon
                                name={service.icon_name || service.title}
                                className="h-5 w-5"
                              />
                            }
                            tone="teal"
                            size="md"
                          />
                          {service.category ? (
                            <Badge label={service.category} tone="slate" />
                          ) : null}
                        </div>
                      }
                      footer={
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/services/${service.slug}`}
                            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0C6460] transition-colors hover:text-[#024526]"
                          >
                            View Scope &amp; Deliverables
                            <ArrowRight
                              className="h-4 w-4"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </Link>
                          <Link
                            to={`/contact?tab=rfp&service=${encodeURIComponent(service.title)}`}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-[#0C6460]"
                          >
                            <FileText
                              className="h-3.5 w-3.5"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Request RFP</span>
                          </Link>
                        </div>
                      }
                    >
                      <h3 className="text-xl leading-snug font-bold tracking-tight text-slate-900">
                        <Link
                          to={`/services/${service.slug}`}
                          className="transition-colors hover:text-[#0C6460]"
                        >
                          {service.title}
                        </Link>
                      </h3>

                      {service.summary ? (
                        <p className="mt-2.5 flex-1 text-sm leading-relaxed text-slate-600">
                          {service.summary}
                        </p>
                      ) : null}

                      {frameworks.length > 0 ? (
                        <ul
                          role="list"
                          aria-label="Applicable standards and frameworks"
                          className="mt-4 flex flex-wrap gap-1.5"
                        >
                          {frameworks.slice(0, 3).map((fw) => (
                            <li key={fw}>
                              <Tag label={fw} tone="teal" />
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </Card>
                  );
                })}
              </div>

              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filteredAndSorted.length}
                pageSize={pageSize}
                pageSizeOptions={SERVICE_PAGE_SIZES}
                itemLabel={filteredAndSorted.length === 1 ? 'advisory practice' : 'advisory practices'}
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

        <AdCampaignEngine placement="inline_banner" />

        {showCtaSection ? (
          <div className="mt-12">
            <CtaBand
              eyebrow={ctaSection?.eyebrow || 'Tailored Advisory Mandates'}
              title={
                ctaSection?.title || 'Need a Scope Proposal for Your Board or Reporting Team?'
              }
              lede={
                ctaSection?.subtitle ||
                ctaSection?.body ||
                'Share your reporting deadline, sector, and assurance objectives to receive a formal scope and workplan from our Accra practice.'
              }
              tone="forest"
              primaryAction={
                ctaPrimary ? (
                  <ButtonLink
                    to={ctaPrimary.url}
                    external={ctaPrimary.external}
                    variant="inverse"
                    size="lg"
                    iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {ctaPrimary.label}
                  </ButtonLink>
                ) : undefined
              }
              secondaryAction={
                ctaSecondary ? (
                  <ButtonLink
                    to={ctaSecondary.url}
                    external={ctaSecondary.external}
                    variant="ghost"
                    size="lg"
                    className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    {ctaSecondary.label}
                  </ButtonLink>
                ) : undefined
              }
            />
          </div>
        ) : null}
      </Section>
    </>
  );
}

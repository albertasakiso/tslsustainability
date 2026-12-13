import { useId, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, FileText, Search, X } from 'lucide-react';
import { AdCampaignEngine } from '../../components/ads/AdCampaignEngine';
import {
  Badge,
  ButtonLink,
  Card,
  CardSkeleton,
  CtaBand,
  EmptyState,
  IconBadge,
  MediaFrame,
  PageHero,
  Section,
  ServiceIcon,
  Tabs,
  Tag,
  type TabItem,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { formatNumber } from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

function parseFrameworks(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function ServicesPage() {
  const { services, loading, getSection } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputId = useId();

  const selectedCategory = searchParams.get('category') || 'all';
  const query = searchParams.get('q') || '';

  const heroSection = getSection('services', 'hero');

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of services) {
      if (s.category) {
        map.set(s.category, (map.get(s.category) ?? 0) + 1);
      }
    }
    return map;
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

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return services.filter((s) => {
      const catOk = activeCategory === 'all' || s.category === activeCategory;
      if (!catOk) return false;
      if (!needle) return true;
      return `${s.title} ${s.summary ?? ''} ${s.standard_framework ?? ''} ${s.category ?? ''} ${s.target_audience ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [services, activeCategory, query]);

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

  function updateFilter(nextCategory: string, nextQ = query) {
    const params = new URLSearchParams();
    if (nextCategory && nextCategory !== 'all') params.set('category', nextCategory);
    if (nextQ.trim()) params.set('q', nextQ.trim());
    setSearchParams(params, { replace: true });
  }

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
          <>
            <ButtonLink
              to="/contact?tab=rfp"
              variant="inverse"
              size="lg"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Request Technical Proposal
            </ButtonLink>
            <ButtonLink
              to="/esg"
              variant="ghost"
              size="lg"
              className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              Read Ghana ICAG Roadmap
            </ButtonLink>
          </>
        }
      />

      <Section tone="plain" padding="md" container="default">
        {/* Category Filter Tabs + Search Synced to URL */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 flex-1">
              <p className="mb-2 text-xs font-semibold tracking-[0.12em] text-slate-500 uppercase">
                Practice Area
              </p>
              <Tabs
                items={tabItems}
                value={activeCategory}
                onChange={(nextCat) => updateFilter(nextCat)}
                ariaLabel="Filter advisory services by practice category"
                tabsOnly
              />
            </div>

            <search className="w-full shrink-0 lg:w-80">
              <form onSubmit={(e) => e.preventDefault()} className="relative">
                <label htmlFor={searchInputId} className="block text-xs font-semibold text-slate-600">
                  Search Practices &amp; Standards
                </label>
                <div className="relative mt-1.5">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={searchInputId}
                    name="q"
                    type="search"
                    autoComplete="off"
                    enterKeyHint="search"
                    value={query}
                    onChange={(e) => updateFilter(activeCategory, e.target.value)}
                    placeholder="Filter by IFRS, GHG, assurance…"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-slate-900"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => updateFilter(activeCategory, '')}
                      aria-label="Clear search filter"
                      className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </form>
            </search>
          </div>

          <div
            aria-live="polite"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs text-slate-600"
          >
            <p className="tabular-nums">
              Showing {formatNumber(filtered.length)} of {formatNumber(services.length)} advisory{' '}
              {services.length === 1 ? 'practice' : 'practices'}
              {activeCategory !== 'all' ? ` in ${activeCategory}` : ''}
              {query.trim() ? ` matching “${query.trim()}”` : ''}.
            </p>
            {(activeCategory !== 'all' || query.trim()) ? (
              <button
                type="button"
                onClick={() => setSearchParams({}, { replace: true })}
                className="inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-[#0C6460] underline-offset-4 transition-colors hover:text-[#024526] hover:underline"
              >
                Reset filters
              </button>
            ) : null}
          </div>
        </div>

        {/* Service Cards Grid */}
        <div className="mt-10">
          <h2 className="visually-hidden">Advisory Practice Directory</h2>
          {loading && services.length === 0 ? (
            <CardSkeleton count={6} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No Advisory Services Matched Your Filter"
              description="Reset the practice category or search keyword to browse the full directory of TSL Sustainability advisory services."
              actionLabel="Show All Services"
              onAction={() => setSearchParams({}, { replace: true })}
            />
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((service) => {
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
                        {service.category ? <Badge label={service.category} tone="slate" /> : null}
                      </div>
                    }
                    footer={
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/services/${service.slug}`}
                          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0C6460] transition-colors hover:text-[#024526]"
                        >
                          View Scope &amp; Deliverables
                          <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                        <Link
                          to={`/contact?tab=rfp&service=${encodeURIComponent(service.title)}`}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-[#0C6460]"
                        >
                          <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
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
          )}
        </div>

        <AdCampaignEngine placement="inline_banner" />

        <div className="mt-12">
          <CtaBand
            eyebrow="Tailored Advisory Mandates"
            title="Need a Scope Proposal for Your Board or Reporting Team?"
            lede="Share your reporting deadline, sector, and assurance objectives to receive a formal scope and workplan from our Accra practice."
            tone="forest"
            primaryAction={
              <ButtonLink
                to="/contact?tab=rfp"
                variant="inverse"
                size="lg"
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Submit Proposal Request
              </ButtonLink>
            }
            secondaryAction={
              <ButtonLink
                to="/academy"
                variant="ghost"
                size="lg"
                className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                Explore TSL Academy
              </ButtonLink>
            }
          />
        </div>
      </Section>
    </>
  );
}

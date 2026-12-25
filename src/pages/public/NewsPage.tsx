import { useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Calendar, Clock, Mail, User } from 'lucide-react';
import { estimateReadingTimeMinutes } from '../../components/sections/programs/markdownProse';
import {
  Badge,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
  ListControlsBar,
  MediaFrame,
  PageHero,
  Pagination,
  Section,
  Tabs,
  Tag,
  type ListActiveChip,
  type ListFilterConfig,
  type ListSortOption,
  type TabItem,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import { formatDate, formatNumber } from '../../lib/format';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

type NewsSortKey = 'newest' | 'oldest' | 'title_asc';

const NEWS_PAGE_SIZES = [6, 12, 24];
const DEFAULT_NEWS_PAGE_SIZE = 6;

const NEWS_SORT_OPTIONS: ListSortOption[] = [
  { value: 'newest', label: 'Newest First' },
  { value: 'oldest', label: 'Oldest First' },
  { value: 'title_asc', label: 'Title A–Z' },
];

function parseNewsPageSize(raw: string | null): number {
  const n = Number(raw);
  return NEWS_PAGE_SIZES.includes(n) ? n : DEFAULT_NEWS_PAGE_SIZE;
}

function parseNewsSort(raw: string | null): NewsSortKey {
  if (raw === 'oldest' || raw === 'title_asc') return raw;
  return 'newest';
}

function getPublishedTimestamp(publishedAt: string | null, createdAt: string): number {
  const value = publishedAt || createdAt;
  const ts = Date.parse(value);
  return Number.isFinite(ts) ? ts : 0;
}

export function NewsPage() {
  const { articles, loading, getSection } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const heroSection = getSection('insights', 'hero');

  const selectedCategory = searchParams.get('category') || 'all';
  const selectedTag = searchParams.get('tag') || 'all';
  const query = searchParams.get('q') || '';
  const sort = parseNewsSort(searchParams.get('sort'));
  const pageSize = parseNewsPageSize(searchParams.get('per_page'));
  const rawPage = Number(searchParams.get('page') || '1');
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const art of articles) {
      if (art.category) {
        counts.set(art.category, (counts.get(art.category) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [articles]);

  const topicTags = useMemo(() => {
    const set = new Set<string>();
    for (const art of articles) {
      for (const t of art.tags ?? []) {
        const clean = t.trim();
        if (clean) set.add(clean);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [articles]);

  const activeCategory =
    selectedCategory === 'all' || categories.some((c) => c.name === selectedCategory)
      ? selectedCategory
      : 'all';

  const activeTag =
    selectedTag === 'all' || topicTags.includes(selectedTag) ? selectedTag : 'all';

  const filteredAndSorted = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = articles.filter((a) => {
      if (activeCategory !== 'all' && a.category !== activeCategory) return false;
      if (activeTag !== 'all' && !(a.tags ?? []).some((t) => t.trim() === activeTag)) {
        return false;
      }
      if (!needle) return true;
      return `${a.title} ${a.excerpt ?? ''} ${a.category ?? ''} ${a.author_name ?? ''} ${(a.tags ?? []).join(' ')}`
        .toLowerCase()
        .includes(needle);
    });

    const copy = [...matched];
    if (sort === 'newest') {
      copy.sort(
        (a, b) =>
          getPublishedTimestamp(b.published_at, b.created_at) -
          getPublishedTimestamp(a.published_at, a.created_at)
      );
    } else if (sort === 'oldest') {
      copy.sort(
        (a, b) =>
          getPublishedTimestamp(a.published_at, a.created_at) -
          getPublishedTimestamp(b.published_at, b.created_at)
      );
    } else if (sort === 'title_asc') {
      copy.sort((a, b) => a.title.localeCompare(b.title));
    }
    return copy;
  }, [articles, activeCategory, activeTag, query, sort]);

  const isUnfilteredDefaultBrowse =
    activeCategory === 'all' &&
    activeTag === 'all' &&
    !query.trim() &&
    sort === 'newest' &&
    filteredAndSorted.length > 0;

  const spotlightCandidate = useMemo(() => {
    if (!isUnfilteredDefaultBrowse) return null;
    return filteredAndSorted.find((a) => a.is_featured) ?? filteredAndSorted[0] ?? null;
  }, [isUnfilteredDefaultBrowse, filteredAndSorted]);

  const listArticles = useMemo(() => {
    if (!spotlightCandidate) return filteredAndSorted;
    return filteredAndSorted.filter((a) => a.id !== spotlightCandidate.id);
  }, [filteredAndSorted, spotlightCandidate]);

  const totalPages = Math.max(1, Math.ceil(listArticles.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const featuredArticle = safePage === 1 ? spotlightCandidate : null;

  const paginatedArticles = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return listArticles.slice(start, start + pageSize);
  }, [listArticles, safePage, pageSize]);

  usePageSeo({
    title: 'Insights, News & Technical Memos',
    description:
      'Read TSL Sustainability technical memos on Ghana ICAG IFRS S1 and S2 compliance, Scope 1 and 2 GHG accounting, ISSA 5000 limited assurance, and Africa Global ESG Summit highlights.',
    path: '/insights',
    image: featuredArticle?.cover_image_url || undefined,
    jsonLd: [
      buildWebPageJsonLd({
        type: 'CollectionPage',
        name: 'Insights, News & Technical Memos',
        description:
          'Technical memos, regulatory analyses, and convening reports published by TSL Sustainability and TSL Academy.',
        path: '/insights',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Insights', path: '/insights' },
      ]),
    ],
  });

  function updateParams(next: {
    category?: string;
    tag?: string;
    q?: string;
    sort?: NewsSortKey;
    page?: number;
    perPage?: number;
  }) {
    const nextCategory = next.category ?? activeCategory;
    const nextTag = next.tag ?? activeTag;
    const nextQ = next.q ?? query;
    const nextSort = next.sort ?? sort;
    const nextPerPage = next.perPage ?? pageSize;
    const nextPage = next.page ?? 1;

    const p = new URLSearchParams();
    if (nextCategory !== 'all') p.set('category', nextCategory);
    if (nextTag !== 'all') p.set('tag', nextTag);
    if (nextQ.trim().length > 0) p.set('q', nextQ);
    if (nextSort !== 'newest') p.set('sort', nextSort);
    if (nextPage > 1) p.set('page', String(nextPage));
    if (nextPerPage !== DEFAULT_NEWS_PAGE_SIZE) p.set('per_page', String(nextPerPage));
    setSearchParams(p, { replace: true });
  }

  function scrollToResultsTop() {
    resultsTopRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  const categoryTabs: TabItem[] = [
    { id: 'all', label: 'All Publications', count: articles.length },
    ...categories.map((cat) => ({
      id: cat.name,
      label: cat.name,
      count: cat.count,
    })),
  ];

  const filterConfigs = useMemo<ListFilterConfig[]>(
    () => [
      {
        key: 'tag',
        label: 'Topic Tag',
        value: activeTag,
        options: [
          { value: 'all', label: 'All Topics' },
          ...topicTags.map((t) => ({ value: t, label: t })),
        ],
        onChange: (nextTag) => updateParams({ tag: nextTag, page: 1 }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTag, topicTags, activeCategory, query, sort, pageSize]
  );

  const activeChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (activeCategory !== 'all') {
      chips.push({
        key: 'category',
        label: `Category: ${activeCategory}`,
        onRemove: () => updateParams({ category: 'all', page: 1 }),
      });
    }
    if (activeTag !== 'all') {
      chips.push({
        key: 'tag',
        label: `Topic: ${activeTag}`,
        onRemove: () => updateParams({ tag: 'all', page: 1 }),
      });
    }
    if (query.trim()) {
      chips.push({
        key: 'q',
        label: `Search: “${query.trim()}”`,
        onRemove: () => updateParams({ q: '', page: 1 }),
      });
    }
    if (sort !== 'newest') {
      const sortLabel = NEWS_SORT_OPTIONS.find((opt) => opt.value === sort)?.label ?? sort;
      chips.push({
        key: 'sort',
        label: `Sorted: ${sortLabel}`,
        onRemove: () => updateParams({ sort: 'newest', page: 1 }),
      });
    }
    return chips;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, activeTag, query, sort, pageSize]);

  const summaryText =
    filteredAndSorted.length === 0
      ? `0 matching publications out of ${formatNumber(articles.length)} published ${
          articles.length === 1 ? 'article' : 'articles'
        }.`
      : `${formatNumber(filteredAndSorted.length)} ${
          filteredAndSorted.length === 1 ? 'publication' : 'publications'
        }${activeCategory !== 'all' ? ` in ${activeCategory}` : ''}${
          activeTag !== 'all' ? ` tagged “${activeTag}”` : ''
        }${query.trim() ? ` matching “${query.trim()}”` : ''}.`;

  return (
    <>
      <PageHero
        eyebrow={heroSection?.eyebrow || 'Editorial & Research'}
        title={heroSection?.title || 'Insights, Technical Memos & Summit Reports'}
        lede={
          heroSection?.subtitle ||
          'Practical guidance on IFRS S1 and S2 preparation, Ghana’s mandatory sustainability reporting milestones, Scope 1 and 2 greenhouse gas accounting, and flagship convening reports.'
        }
        mediaUrl={heroSection?.media_url}
        mediaAlt={heroSection?.media_alt}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Insights' }]}
        actions={
          <ButtonLink
            to="/newsletters"
            variant="inverse"
            iconLeft={<Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          >
            Company Newsletters Archive
          </ButtonLink>
        }
      />

      <Section tone="plain" padding="md" container="default">
        {/* Category Tabs + Unified Search, Topic Tag & Sort Controls */}
        <div ref={resultsTopRef} className="scroll-mt-24 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 pt-3.5 pb-2 shadow-[var(--shadow-xs)] sm:px-5">
            <p className="mb-1.5 text-[11px] font-semibold tracking-[0.12em] text-slate-600 uppercase">
              Publication Category
            </p>
            <Tabs
              items={categoryTabs}
              value={activeCategory}
              onChange={(nextCat) => updateParams({ category: nextCat, page: 1 })}
              ariaLabel="Filter insights by category"
              tabsOnly
            />
          </div>

          <ListControlsBar
            ariaLabel="Search, filter, and sort insights and technical memos"
            searchLabel="Search Publications"
            searchPlaceholder="Search IFRS, ICAG, Scope 1, ISSA 5000, author…"
            searchValue={query}
            onSearchChange={(nextQ) => updateParams({ q: nextQ, page: 1 })}
            filters={filterConfigs}
            sortLabel="Sort by"
            sortValue={sort}
            sortOptions={NEWS_SORT_OPTIONS}
            onSortChange={(nextSort) => updateParams({ sort: parseNewsSort(nextSort), page: 1 })}
            activeChips={activeChips}
            onClearAll={() => setSearchParams({}, { replace: true })}
            summaryText={summaryText}
          />
        </div>

        <div className="mt-8">
          {!featuredArticle ? (
            <h2 className="visually-hidden">Published Insights &amp; Technical Memos</h2>
          ) : null}
          {loading && articles.length === 0 ? (
            <CardSkeleton count={4} />
          ) : filteredAndSorted.length === 0 ? (
            <EmptyState
              title="No publications matched your filter"
              description="Reset the category, topic tag, or search keyword to read all published TSL Sustainability technical memos and summit coverage."
              actionLabel="View All Insights"
              onAction={() => setSearchParams({}, { replace: true })}
            />
          ) : (
            <div className="space-y-10">
              {/* Featured Article Spotlight */}
              {featuredArticle ? (
                <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-sm)] transition-[border-color,box-shadow] duration-200 hover:border-[#0C6460]/40 hover:shadow-[var(--shadow-md)]">
                  <div className="grid lg:grid-cols-12">
                    {featuredArticle.cover_image_url ? (
                      <div className="overflow-hidden border-b border-slate-200 bg-slate-100 lg:col-span-6 lg:border-r lg:border-b-0">
                        <MediaFrame
                          src={featuredArticle.cover_image_url}
                          alt={featuredArticle.cover_image_alt || featuredArticle.title}
                          ratio="auto"
                          priority
                          width={840}
                          height={525}
                          className="aspect-[16/10] w-full rounded-none border-0 lg:aspect-auto lg:h-full lg:min-h-[22rem]"
                        />
                      </div>
                    ) : null}

                    <div
                      className={`flex min-w-0 flex-col justify-between p-6 sm:p-8 ${
                        featuredArticle.cover_image_url ? 'lg:col-span-6' : 'lg:col-span-12'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge label="Featured Publication" tone="amber" />
                          {featuredArticle.category ? (
                            <Badge label={featuredArticle.category} tone="teal" />
                          ) : null}
                        </div>

                        <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                          <Link
                            to={`/insights/${featuredArticle.slug}`}
                            className="transition-colors hover:text-[#0C6460]"
                          >
                            {featuredArticle.title}
                          </Link>
                        </h2>

                        {featuredArticle.excerpt ? (
                          <p className="mt-3 text-base leading-relaxed text-slate-600">
                            {featuredArticle.excerpt}
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-6 space-y-5 border-t border-slate-100 pt-5">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
                          {featuredArticle.author_name ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                              <User
                                className="h-4 w-4 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              {featuredArticle.author_name}
                            </span>
                          ) : null}
                          {featuredArticle.published_at ? (
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <Calendar
                                className="h-4 w-4 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              {formatDate(featuredArticle.published_at)}
                            </span>
                          ) : null}
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Clock
                              className="h-4 w-4 text-[#0C6460]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            {estimateReadingTimeMinutes(
                              featuredArticle.body || featuredArticle.excerpt
                            )}{' '}
                            min read
                          </span>
                        </div>

                        <ButtonLink
                          to={`/insights/${featuredArticle.slug}`}
                          variant="primary"
                          iconRight={
                            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          }
                        >
                          Read Featured Publication
                        </ButtonLink>
                      </div>
                    </div>
                  </div>
                </article>
              ) : null}

              {/* Publications Grid */}
              {paginatedArticles.length > 0 ? (
                <div className="space-y-6">
                  {featuredArticle ? (
                    <h2 className="text-xl font-bold tracking-tight text-slate-900">
                      Technical Memos &amp; Published Briefings
                    </h2>
                  ) : null}

                  <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {paginatedArticles.map((article) => {
                      const minutes = estimateReadingTimeMinutes(article.body || article.excerpt);

                      return (
                        <Card
                          key={article.id}
                          hoverable
                          padding="md"
                          media={
                            article.cover_image_url ? (
                              <MediaFrame
                                src={article.cover_image_url}
                                alt={article.cover_image_alt || article.title}
                                ratio="16/9"
                                width={640}
                                height={360}
                                className="rounded-none border-0 border-b border-slate-200"
                              />
                            ) : null
                          }
                          header={
                            <div className="flex flex-wrap items-center gap-2">
                              {article.category ? (
                                <Badge label={article.category} tone="teal" />
                              ) : null}
                              <span className="inline-flex items-center gap-1 text-xs text-slate-600 tabular-nums">
                                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                {minutes} min read
                              </span>
                            </div>
                          }
                          footer={
                            <div className="flex items-center justify-between gap-3 text-xs">
                              {article.author_name ? (
                                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-slate-700">
                                  <User
                                    className="h-4 w-4 shrink-0 text-[#0C6460]"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{article.author_name}</span>
                                </span>
                              ) : (
                                <span />
                              )}
                              <Link
                                to={`/insights/${article.slug}`}
                                className="inline-flex min-h-11 shrink-0 items-center gap-1 px-1 font-semibold text-[#0C6460] transition-colors hover:text-[#024526]"
                              >
                                Read
                                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              </Link>
                            </div>
                          }
                        >
                          {article.published_at ? (
                            <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
                              <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              {formatDate(article.published_at)}
                            </p>
                          ) : null}

                          <h3 className="mt-2 text-lg font-bold tracking-tight text-slate-900">
                            <Link
                              to={`/insights/${article.slug}`}
                              className="transition-colors hover:text-[#0C6460]"
                            >
                              {article.title}
                            </Link>
                          </h3>

                          {article.excerpt ? (
                            <p className="mt-2.5 flex-1 text-sm leading-relaxed text-slate-600">
                              {article.excerpt}
                            </p>
                          ) : null}

                          {article.tags && article.tags.length > 0 ? (
                            <ul
                              role="list"
                              aria-label="Article topics"
                              className="mt-3.5 flex flex-wrap gap-1.5"
                            >
                              {article.tags.slice(0, 3).map((tag) => (
                                <li key={tag}>
                                  <Tag label={tag} tone="slate" />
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
                    totalItems={listArticles.length}
                    pageSize={pageSize}
                    pageSizeOptions={NEWS_PAGE_SIZES}
                    itemLabel={listArticles.length === 1 ? 'article' : 'articles'}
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
              ) : null}
            </div>
          )}
        </div>
      </Section>
    </>
  );
}

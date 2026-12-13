import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Calendar, Clock, Search, User } from 'lucide-react';
import { estimateReadingTimeMinutes } from '../../components/sections/programs/markdownProse';
import {
  Badge,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
  MediaFrame,
  PageHero,
  Pagination,
  Section,
  Tabs,
  type TabItem,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { formatDate } from '../../lib/format';
import { usePageSeo } from '../../lib/seo';

const PAGE_SIZE = 6;

export function NewsPage() {
  const { articles, loading } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();

  const selectedCategory = searchParams.get('category') || 'all';
  const query = searchParams.get('q') || '';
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

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return articles.filter((a) => {
      if (selectedCategory !== 'all' && a.category !== selectedCategory) return false;
      if (!needle) return true;
      return `${a.title} ${a.excerpt ?? ''} ${a.category ?? ''} ${a.author_name ?? ''} ${(a.tags ?? []).join(' ')}`
        .toLowerCase()
        .includes(needle);
    });
  }, [articles, selectedCategory, query]);

  const showFeaturedSpotlight =
    selectedCategory === 'all' && !query.trim() && currentPage === 1 && filtered.length > 0;

  const featuredArticle = useMemo(() => {
    if (!showFeaturedSpotlight) return null;
    return filtered.find((a) => a.is_featured) ?? filtered[0] ?? null;
  }, [showFeaturedSpotlight, filtered]);

  const listArticles = useMemo(() => {
    if (!featuredArticle) return filtered;
    return filtered.filter((a) => a.id !== featuredArticle.id);
  }, [filtered, featuredArticle]);

  const totalPages = Math.max(1, Math.ceil(listArticles.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedArticles = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return listArticles.slice(start, start + PAGE_SIZE);
  }, [listArticles, safePage]);

  usePageSeo({
    title: 'Insights, News & Technical Memos',
    description:
      'Read TSL Sustainability technical memos on Ghana ICAG IFRS S1 and S2 compliance, Scope 1 and 2 GHG accounting, ISSA 5000 limited assurance, and Africa Global ESG Summit highlights.',
    path: '/insights',
    image: featuredArticle?.cover_image_url || undefined,
  });

  function updateParams(nextCategory: string, nextQ = query, nextPage = 1) {
    const p = new URLSearchParams();
    if (nextCategory !== 'all') p.set('category', nextCategory);
    if (nextQ.trim()) p.set('q', nextQ.trim());
    if (nextPage > 1) p.set('page', String(nextPage));
    setSearchParams(p, { replace: true });
  }

  const categoryTabs: TabItem[] = [
    { id: 'all', label: 'All Publications', count: articles.length },
    ...categories.map((cat) => ({
      id: cat.name,
      label: cat.name,
      count: cat.count,
    })),
  ];

  return (
    <>
      <PageHero
        eyebrow="Editorial & Research"
        title="Insights, Technical Memos & Summit Reports"
        lede="Practical guidance on IFRS S1 and S2 preparation, Ghana’s mandatory sustainability reporting milestones, Scope 1 and 2 greenhouse gas accounting, and flagship convening reports."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Insights' }]}
      />

      <Section tone="plain" padding="md" container="default">
        {/* Category Tabs & Search Synced to URL */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] sm:p-5">
          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
            <Tabs
              items={categoryTabs}
              value={selectedCategory}
              onChange={(nextCat) => updateParams(nextCat, query, 1)}
              ariaLabel="Filter insights by category"
              tabsOnly
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-medium text-slate-600 tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'publication' : 'publications'}
                {selectedCategory !== 'all' ? ` in ${selectedCategory}` : ''}
                {query.trim() ? ` matching “${query.trim()}”` : ''}
              </p>

              <div className="relative w-full sm:w-80">
                <label htmlFor="insights-search" className="visually-hidden">
                  Search insights and technical memos
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="insights-search"
                  name="q"
                  type="search"
                  autoComplete="off"
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => updateParams(selectedCategory, e.target.value, 1)}
                  placeholder="Search IFRS, ICAG, Scope 1, ISSA 5000…"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900"
                />
              </div>
            </div>
          </form>
        </search>

        <div className="mt-10" aria-live="polite">
          {!featuredArticle ? (
            <h2 className="visually-hidden">Published Insights &amp; Technical Memos</h2>
          ) : null}
          {loading && articles.length === 0 ? (
            <CardSkeleton count={4} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No publications matched your filter"
              description="Reset the category or search filter to read all published TSL Sustainability technical memos and summit coverage."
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
                              <span className="inline-flex items-center gap-1 text-xs text-slate-500 tabular-nums">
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
                            <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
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
                        </Card>
                      );
                    })}
                  </div>

                  <Pagination
                    page={safePage}
                    totalPages={totalPages}
                    totalItems={listArticles.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={(nextPage) => {
                      updateParams(selectedCategory, query, nextPage);
                      window.scrollTo({ top: 0, behavior: 'auto' });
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

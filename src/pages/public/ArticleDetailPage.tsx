import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Calendar, Clock, PlayCircle, Tag, User } from 'lucide-react';
import { LiteYouTubeEmbed } from '../../components/sections/programs/LiteYouTubeEmbed';
import {
  ArticleMarkdownBody,
  estimateReadingTimeMinutes,
  extractYoutubeId,
} from '../../components/sections/programs/markdownProse';
import { ShareActions } from '../../components/sections/programs/ShareActions';
import {
  Badge,
  ButtonLink,
  Card,
  Container,
  EmptyState,
  MediaFrame,
  PageHero,
  Section,
  Skeleton,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { formatDate } from '../../lib/format';
import {
  resolveShareImage,
  TSL_DEFAULT_LOGO_URL,
  TSL_STORAGE_PUBLIC_BASE,
} from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

function resolveAuthorPortrait(authorName: string | null | undefined): string | null {
  if (!authorName) return null;
  const lower = authorName.toLowerCase();
  if (lower.includes('shelter') || lower.includes('lotsu')) {
    return `${TSL_STORAGE_PUBLIC_BASE}/team/dr-lotsu.webp`;
  }
  if (lower.includes('abiba')) {
    return `${TSL_STORAGE_PUBLIC_BASE}/team/abiba.webp`;
  }
  return null;
}

function getAuthorInitials(authorName: string): string {
  const honorifics = new Set(['dr', 'dr.', 'ing', 'ing.', 'mr', 'mr.', 'ms', 'ms.', 'mrs', 'mrs.', 'prof', 'prof.']);
  const tokens = authorName
    .replace(/[^a-zA-Z\s.-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !honorifics.has(token.toLowerCase()));
  if (tokens.length === 0) return 'TS';
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

export function ArticleDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { articles, settings, loading } = useCms();
  const [failedPortraitUrl, setFailedPortraitUrl] = useState<string | null>(null);

  const article = articles.find((a) => a.slug === slug);

  const related = useMemo(() => {
    if (!article) return [];
    const others = articles.filter((a) => a.slug !== article.slug);
    const sameCategory = others.filter((a) => a.category && a.category === article.category);
    const differentCategory = others.filter((a) => !a.category || a.category !== article.category);
    return [...sameCategory, ...differentCategory].slice(0, 3);
  }, [articles, article]);

  const isSummitArticle = Boolean(
    article &&
      (article.slug.includes('summit') ||
        article.title.toLowerCase().includes('summit') ||
        (article.body ?? '').includes('95aEOvN9smM'))
  );

  const inlineYoutubeId = article ? extractYoutubeId(article.body ?? '') : null;
  const fallbackYoutubeId =
    !inlineYoutubeId && isSummitArticle ? '95aEOvN9smM' : null;

  const readingTimeMinutes = estimateReadingTimeMinutes(article?.body || article?.excerpt);
  const wordCount = (article?.body || article?.excerpt || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  usePageSeo({
    title: article ? article.seo_title || article.title : 'Insight Publication',
    description:
      article?.seo_description ||
      article?.excerpt ||
      'Technical memo and editorial publication from TSL Sustainability and TSL Academy.',
    path: `/insights/${slug ?? ''}`,
    image: article?.cover_image_url || undefined,
    type: 'article',
    noIndex: !loading && !article,
    jsonLd: article
      ? {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: article.title,
          description: article.excerpt,
          image: [resolveShareImage(article.cover_image_url, settings.logo_url)],
          datePublished: article.published_at || article.created_at,
          dateModified: article.updated_at,
          wordCount,
          articleSection: article.category || 'Insights',
          author: {
            '@type': 'Person',
            name: article.author_name || 'TSL Sustainability Editorial Team',
            jobTitle: article.author_role || undefined,
          },
          publisher: {
            '@type': 'Organization',
            name: 'TSL Sustainability Ltd',
            logo: {
              '@type': 'ImageObject',
              url: settings.logo_url || TSL_DEFAULT_LOGO_URL,
            },
          },
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': `https://tslsustainability.com/insights/${article.slug}`,
          },
        }
      : undefined,
  });

  if (!loading && !article) {
    return (
      <>
        <PageHero
          compact
          eyebrow="TSL Insights"
          title="Publication Not Found"
          lede="The requested technical memo or article could not be found."
          breadcrumbs={[
            { label: 'Home', to: '/' },
            { label: 'Insights', to: '/insights' },
            { label: 'Not Found' },
          ]}
        />
        <Section tone="plain" padding="md" container="default">
          <h2 className="visually-hidden">Browse Published Insights</h2>
          <EmptyState
            title="Explore TSL Sustainability Insights"
            description="Return to our Insights library to read published technical memos and summit coverage."
            actionLabel="Browse Insights"
            actionTo="/insights"
          />
        </Section>
      </>
    );
  }

  if (!article) {
    return (
      <Section tone="plain" padding="lg" container="narrow">
        <h1 id="main-content" tabIndex={-1} className="visually-hidden">
          Loading Publication…
        </h1>
        <div className="space-y-6">
          <Skeleton variant="media" />
          <Skeleton variant="line" count={6} />
        </div>
      </Section>
    );
  }

  const authorPortrait = resolveAuthorPortrait(article.author_name);
  const showAuthorPortrait = Boolean(authorPortrait && failedPortraitUrl !== authorPortrait);

  return (
    <>
      <PageHero
        compact
        eyebrow={article.category || 'Technical Memo'}
        title={article.title}
        lede={article.excerpt}
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Insights', to: '/insights' },
          { label: article.title },
        ]}
      />

      <Section tone="plain" padding="md">
        <Container className="max-w-4xl">
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
            {/* Editorial Metadata Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
                {article.author_name ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <User className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    {article.author_name}
                  </span>
                ) : null}
                {article.published_at ? (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar
                      className="h-4 w-4 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {formatDate(article.published_at)}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  {readingTimeMinutes} min read
                </span>
              </div>

              {article.category ? <Badge label={article.category} tone="teal" /> : null}
            </div>

            {/* Lead Editorial Figure */}
            {article.cover_image_url ? (
              <div className="mt-6">
                <MediaFrame
                  src={article.cover_image_url}
                  alt={article.cover_image_alt || article.title}
                  kind="photo"
                  ratio="16/9"
                  priority
                  width={960}
                  height={540}
                  caption={article.cover_image_alt || undefined}
                />
              </div>
            ) : null}

            {/* Prose Long-Form Body (inline LiteYouTubeEmbed when body contains a YouTube URL) */}
            <div className="mt-8">
              <ArticleMarkdownBody
                body={article.body || article.excerpt || ''}
                renderYoutubeEmbed={(vid) => (
                  <LiteYouTubeEmbed
                    videoId={vid}
                    title={`${article.title} video highlights`}
                    posterUrl={article.cover_image_url || undefined}
                  />
                )}
              />
            </div>

            {/* Fallback Summit Video Section only when not already embedded inline in the body */}
            {fallbackYoutubeId ? (
              <section
                aria-labelledby="video-coverage-heading"
                className="mt-10 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6"
              >
                <h2
                  id="video-coverage-heading"
                  className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900"
                >
                  <PlayCircle
                    className="h-5 w-5 text-[#0C6460]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  Official Summit Video Coverage
                </h2>
                <LiteYouTubeEmbed
                  videoId={fallbackYoutubeId}
                  title={`${article.title} video highlights`}
                  posterUrl={article.cover_image_url || undefined}
                />
              </section>
            ) : null}

            {/* Tags */}
            {article.tags && article.tags.length > 0 ? (
              <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-6">
                <Tag className="h-4 w-4 text-slate-500" strokeWidth={1.75} aria-hidden="true" />
                {article.tags.map((tag) => (
                  <Link
                    key={tag}
                    to={`/insights?tag=${encodeURIComponent(tag)}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            ) : null}

            {/* Share Actions */}
            <div className="mt-8 border-t border-slate-200 pt-6">
              <ShareActions
                title={article.title}
                url={`/insights/${article.slug}`}
                summary={article.excerpt}
                heading="Share This Publication"
              />
            </div>

            {/* Author Block */}
            {article.author_name ? (
              <aside
                aria-label="About the author"
                className="mt-8 flex flex-col items-start gap-4 rounded-2xl border border-[#0C6460]/20 bg-[#EFFDFC]/70 p-5 sm:flex-row sm:items-center"
              >
                {showAuthorPortrait && authorPortrait ? (
                  <img
                    src={authorPortrait}
                    alt={article.author_name}
                    width={72}
                    height={72}
                    loading="lazy"
                    decoding="async"
                    onError={() => setFailedPortraitUrl(authorPortrait)}
                    className="h-18 w-18 shrink-0 rounded-xl border border-slate-200 object-cover object-top"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#0C6460]/25 bg-gradient-to-br from-[#024526] to-[#0C6460] font-display text-lg font-bold tracking-wider text-white shadow-2xs"
                  >
                    {getAuthorInitials(article.author_name)}
                  </div>
                )}

                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                    Author
                  </p>
                  <p className="mt-0.5 text-base font-bold text-slate-900">{article.author_name}</p>
                  {article.author_role ? (
                    <p className="text-xs font-medium text-slate-700">{article.author_role}</p>
                  ) : null}
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    Published by <span translate="no">TSL Sustainability</span> &amp;{' '}
                    <span translate="no">TSL Academy</span> in Accra, Ghana.
                  </p>
                </div>
              </aside>
            ) : null}

            {/* Footer Navigation */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6">
              <ButtonLink
                to="/insights"
                variant="secondary"
                iconLeft={<ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Back to All Insights
              </ButtonLink>
              <ButtonLink
                to="/contact?tab=rfp"
                variant="primary"
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Consult With TSL Advisory
              </ButtonLink>
            </div>
          </article>

          {/* Related Articles */}
          {related.length > 0 ? (
            <section aria-labelledby="related-insights-heading" className="mt-12">
              <h2
                id="related-insights-heading"
                className="text-xl font-bold tracking-tight text-slate-900"
              >
                Related Publications
              </h2>
              <div className="mt-5 grid gap-5 sm:grid-cols-3">
                {related.map((rel) => {
                  const mins = estimateReadingTimeMinutes(rel.body || rel.excerpt);
                  return (
                    <Card
                      key={rel.id}
                      hoverable
                      padding="sm"
                      media={
                        rel.cover_image_url ? (
                          <MediaFrame
                            src={rel.cover_image_url}
                            alt={rel.cover_image_alt || rel.title}
                            ratio="16/9"
                            width={420}
                            height={236}
                            className="rounded-none border-0 border-b border-slate-200"
                          />
                        ) : null
                      }
                    >
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {rel.category ? (
                          <span className="font-bold tracking-wider text-[#0C6460] uppercase">
                            {rel.category}
                          </span>
                        ) : null}
                        <span className="text-slate-500 tabular-nums">· {mins} min</span>
                      </div>
                      <h3 className="mt-2 text-sm font-bold leading-snug text-slate-900">
                        <Link
                          to={`/insights/${rel.slug}`}
                          className="transition-colors hover:text-[#0C6460]"
                        >
                          {rel.title}
                        </Link>
                      </h3>
                      {rel.published_at ? (
                        <p className="mt-auto pt-3 text-xs text-slate-500 tabular-nums">
                          {formatDate(rel.published_at)}
                        </p>
                      ) : null}
                    </Card>
                  );
                })}
              </div>
            </section>
          ) : null}
        </Container>
      </Section>
    </>
  );
}

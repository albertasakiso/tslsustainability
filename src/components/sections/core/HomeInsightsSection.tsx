import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen } from 'lucide-react';
import {
  Badge,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
  MediaFrame,
  Section,
  SectionHeader,
} from '../../ui';
import { resolveCmsCta } from '../../../lib/cmsSafety';
import { formatDate } from '../../../lib/format';
import type { CmsSectionRow, NewsArticleRow } from '../../../context/CmsContext';

export function HomeInsightsSection({
  insightsHeader,
  articles,
  loading,
}: {
  insightsHeader?: CmsSectionRow;
  articles: NewsArticleRow[];
  loading: boolean;
}) {
  const latest = articles.slice(0, 3);
  const headerCta = resolveCmsCta(insightsHeader, 'primary', {
    label: 'Read All Insights',
    url: '/insights',
  });

  return (
    <Section tone="plain" padding="md" border="bottom" container="default">
      <SectionHeader
        eyebrow={insightsHeader?.eyebrow || 'Technical Memos & Briefings'}
        title={insightsHeader?.title || 'Latest Insights from TSL Sustainability'}
        lede={
          insightsHeader?.subtitle ||
          'Regulatory commentary, GHG accounting notes, and summit briefings authored by TSL Sustainability advisors and fellows.'
        }
        action={
          headerCta ? (
            <ButtonLink
              to={headerCta.url}
              external={headerCta.external}
              variant="link"
              className="min-h-11 py-2"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              {headerCta.label}
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="mt-8">
        {loading && latest.length === 0 ? (
          <CardSkeleton count={3} />
        ) : latest.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
            title="Technical Memos Coming Soon"
            description="Published technical guidance notes on IFRS S1, IFRS S2, and ISSA 5000 assurance readiness appear here."
            actionLabel="Visit ESG Hub"
            actionTo="/esg"
          />
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {latest.map((article) => (
              <Card
                key={article.id}
                hoverable
                padding="md"
                media={
                  article.cover_image_url ? (
                    <MediaFrame
                      src={article.cover_image_url}
                      alt={article.cover_image_alt || article.title}
                      ratio="16/10"
                      width={640}
                      height={400}
                      className="rounded-none border-0 border-b border-slate-100"
                    />
                  ) : undefined
                }
                footer={
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-xs font-medium text-slate-600">
                      {article.author_name || 'TSL Sustainability Editorial'}
                    </span>
                    <Link
                      to={`/insights/${article.slug}`}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1 px-1 text-xs font-semibold text-[#0C6460] transition-colors hover:text-[#024526]"
                    >
                      Read Article
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </div>
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {article.category ? <Badge label={article.category} tone="teal" /> : null}
                  {article.published_at ? (
                    <time
                      dateTime={article.published_at}
                      className="text-xs font-medium text-slate-500 tabular-nums"
                    >
                      {formatDate(article.published_at)}
                    </time>
                  ) : null}
                </div>

                <h3 className="mt-3 text-lg leading-snug font-bold text-slate-900">
                  <Link
                    to={`/insights/${article.slug}`}
                    className="transition-colors hover:text-[#0C6460]"
                  >
                    {article.title}
                  </Link>
                </h3>

                {article.excerpt ? (
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-slate-600">
                    {article.excerpt}
                  </p>
                ) : null}
              </Card>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}

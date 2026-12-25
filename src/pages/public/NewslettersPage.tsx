import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  Mail,
  Printer,
  X,
} from 'lucide-react';
import {
  ArticleMarkdownBody,
  estimateReadingTimeMinutes,
} from '../../components/sections/programs/markdownProse';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
  ListControlsBar,
  MediaFrame,
  PageHero,
  Pagination,
  PublicFormGuard,
  Section,
  submitPublicForm,
  usePublicFormGuard,
  type BadgeTone,
  type ListActiveChip,
  type ListFilterConfig,
  type ListSortOption,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import { safeCmsHref } from '../../lib/cmsSafety';
import type { NewsletterEditionType } from '../../lib/database.types';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { normalizeNewsletterSponsorSnapshot } from '../../lib/documentBranding';
import { formatDate, formatNumber } from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { usePageSeo } from '../../lib/seo';

export interface PublicNewsletterIssue {
  id: string;
  issue_number: string;
  slug: string;
  title: string;
  subtitle: string | null;
  edition_type: NewsletterEditionType;
  cover_image_url: string | null;
  summary: string | null;
  content_markdown: string;
  pdf_url: string | null;
  pdf_filename: string | null;
  sponsor_partner_id?: string | null;
  sponsor_snapshot?: unknown;
  status: string;
  sent_at: string | null;
  created_at: string;
}

type NewsletterSortKey = 'newest' | 'oldest' | 'title_asc' | 'issue_desc';

const NEWSLETTER_PAGE_SIZES = [6, 12, 24];
const DEFAULT_NEWSLETTER_PAGE_SIZE = 6;

const EDITION_TYPE_META: Record<NewsletterEditionType, { label: string; tone: BadgeTone }> = {
  monthly_briefing: { label: 'Monthly Briefing', tone: 'teal' },
  regulatory_alert: { label: 'Regulatory Alert', tone: 'amber' },
  academy_digest: { label: 'TSL Academy Digest', tone: 'emerald' },
  summit_update: { label: 'Summit Update', tone: 'teal' },
  special_report: { label: 'Special Report', tone: 'slate' },
};

const NEWSLETTER_SORT_OPTIONS: ListSortOption[] = [
  { value: 'newest', label: 'Newest Edition' },
  { value: 'oldest', label: 'Oldest Edition' },
  { value: 'title_asc', label: 'Title A–Z' },
  { value: 'issue_desc', label: 'Issue Number' },
];

function parseNewsletterSort(raw: string | null): NewsletterSortKey {
  if (raw === 'oldest' || raw === 'title_asc' || raw === 'issue_desc') return raw;
  return 'newest';
}

function parseNewsletterPageSize(raw: string | null): number {
  const n = Number(raw);
  return NEWSLETTER_PAGE_SIZES.includes(n) ? n : DEFAULT_NEWSLETTER_PAGE_SIZE;
}

function getIssueTimestamp(issue: PublicNewsletterIssue): number {
  const ts = Date.parse(issue.sent_at || issue.created_at);
  return Number.isFinite(ts) ? ts : 0;
}

function getEditionMeta(type: string): { label: string; tone: BadgeTone } {
  return (
    EDITION_TYPE_META[type as NewsletterEditionType] ?? {
      label: 'Briefing Edition',
      tone: 'teal',
    }
  );
}

function NewsletterReaderDialog({
  issue,
  onClose,
}: {
  issue: PublicNewsletterIssue | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [copied, setCopied] = useState(false);

  const open = Boolean(issue);
  useModalDialog(dialogRef, open, onClose, { lightDismiss: true });

  useEffect(() => {
    setCopied(false);
  }, [issue?.id]);

  const editionMeta = issue ? getEditionMeta(issue.edition_type) : null;
  const safePdfUrl = issue ? safeCmsHref(issue.pdf_url, null) : null;
  const sponsor = issue ? normalizeNewsletterSponsorSnapshot(issue.sponsor_snapshot) : null;
  const readingMinutes = issue
    ? estimateReadingTimeMinutes(issue.content_markdown || issue.summary)
    : 1;

  async function handleCopyShareLink() {
    if (!issue || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/newsletters?issue=${encodeURIComponent(issue.slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      data-printable="true"
      style={{ maxInlineSize: 'min(54rem, calc(100vw - 1.5rem))' }}
      className="w-full rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      {...getClosedByProps('any')}
    >
      {issue && editionMeta ? (
        <div className="flex max-h-[92dvh] flex-col">
          {/* Modal Top Action Bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="rounded-lg border border-[#0C6460]/25 bg-[#EFFDFC] px-2.5 py-1 font-mono text-xs font-bold text-[#024526] tabular-nums">
                {issue.issue_number}
              </span>
              <Badge label={editionMeta.label} tone={editionMeta.tone} size="md" />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {safePdfUrl ? (
                <a
                  href={safePdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={issue.pdf_filename || undefined}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#0C6460] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#024526]"
                >
                  <FileDown className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Download PDF</span>
                </a>
              ) : null}

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
              >
                <Printer className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <span>Print / Save A4 PDF</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    <span className="hidden sm:inline">Copy Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close newsletter edition"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Printable Edition Body */}
          <article className="flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
            <header className="border-b border-slate-200 pb-6">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                <span className="font-mono font-bold text-[#024526] tabular-nums">
                  {issue.issue_number}
                </span>
                <span>{editionMeta.label}</span>
                {issue.sent_at || issue.created_at ? (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    {formatDate(issue.sent_at || issue.created_at)}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  {readingMinutes} min read
                </span>
              </div>

              <h2
                id={headingId}
                className="mt-3 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
              >
                {issue.title}
              </h2>

              {issue.subtitle ? (
                <p className="mt-2 text-base font-medium leading-relaxed text-[#0C6460]">
                  {issue.subtitle}
                </p>
              ) : null}

              {issue.summary ? (
                <p className="mt-4 rounded-xl border border-[#0C6460]/20 bg-[#EFFDFC]/65 p-4 text-sm leading-relaxed text-slate-800">
                  {issue.summary}
                </p>
              ) : null}

              {sponsor ? (
                <aside
                  aria-label="Edition sponsor attribution"
                  className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border border-amber-300/60 bg-amber-50/50 p-4 sm:flex-row sm:items-center sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    {sponsor.logo_url ? (
                      <div className="flex h-14 w-28 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-2 shadow-2xs">
                        <img
                          src={sponsor.logo_url}
                          alt={`${sponsor.name} sponsor logo`}
                          width={96}
                          height={40}
                          decoding="async"
                          className="max-h-10 max-w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white text-amber-800"
                      >
                        <Award className="h-5 w-5" strokeWidth={1.75} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold tracking-[0.14em] text-amber-900 uppercase">
                        {sponsor.cta_label || 'This Edition Is Sponsored By'}
                      </p>
                      <p className="mt-0.5 text-base font-bold text-slate-900">{sponsor.name}</p>
                      {sponsor.tagline ? (
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                          {sponsor.tagline}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {sponsor.website_url ? (
                    <a
                      href={sponsor.website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-print inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-400/70 bg-white px-4 py-2 text-xs font-semibold text-amber-950 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                    >
                      <span>Visit Sponsor</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  ) : null}
                </aside>
              ) : null}
            </header>

            {issue.cover_image_url ? (
              <div className="mt-6">
                <MediaFrame
                  src={issue.cover_image_url}
                  alt={issue.title}
                  ratio="16/9"
                  width={960}
                  height={540}
                />
              </div>
            ) : null}

            <div className="mt-6">
              {issue.content_markdown?.trim() ? (
                <ArticleMarkdownBody body={issue.content_markdown} />
              ) : (
                <p className="text-sm leading-relaxed text-slate-700">
                  {issue.summary ||
                    'Download the attached PDF edition to read this TSL Sustainability briefing in full.'}
                </p>
              )}
            </div>

            {safePdfUrl ? (
              <div className="no-print mt-8 flex flex-col justify-between gap-4 rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/60 p-5 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wider text-[#0C6460] uppercase">
                    Official PDF Attachment
                  </p>
                  <p className="mt-1 truncate text-sm font-bold text-[#024526]">
                    {issue.pdf_filename || `${issue.issue_number}.pdf`}
                  </p>
                </div>
                <a
                  href={safePdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={issue.pdf_filename || undefined}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0C6460] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#024526]"
                >
                  <FileDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Download PDF Edition</span>
                </a>
              </div>
            ) : null}
          </article>

          {/* Modal Footer */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
            <p className="text-xs text-slate-600">
              Published by TSL Sustainability Ltd. &amp; TSL Academy, Accra.
            </p>
            <div className="flex items-center gap-2">
              <ButtonLink to="/contact?tab=rfp" onClick={onClose} variant="secondary" size="sm">
                Speak With Our Advisory Desk
              </ButtonLink>
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

export function NewslettersPage() {
  const { settings, contactVisibility } = useCms();
  const { slug: routeSlug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultsTopRef = useRef<HTMLDivElement>(null);

  const [issues, setIssues] = useState<PublicNewsletterIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Inline subscription box state
  const subNameId = useId();
  const subOrgId = useId();
  const subEmailId = useId();
  const subEmailErrId = useId();
  const subEmailRef = useRef<HTMLInputElement>(null);
  const subGuardInputRef = useRef<HTMLInputElement>(null);
  const [subName, setSubName] = useState('');
  const [subOrg, setSubOrg] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subGuardOpen, setSubGuardOpen] = useState(false);
  const [subGuardError, setSubGuardError] = useState<string | null>(null);
  const [subSubmitting, setSubSubmitting] = useState(false);
  const [subState, setSubState] = useState<'idle' | 'success' | 'error'>('idle');
  const [subMessage, setSubMessage] = useState('');

  const subGuard = usePublicFormGuard({ active: subGuardOpen });

  const query = searchParams.get('q') || '';
  const selectedEditionType = searchParams.get('edition_type') || 'all';
  const sort = parseNewsletterSort(searchParams.get('sort'));
  const pageSize = parseNewsletterPageSize(searchParams.get('per_page'));
  const rawPage = Number(searchParams.get('page') || '1');
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const activeIssueSlug = (searchParams.get('issue') || routeSlug || '').trim().toLowerCase();

  // Fetch public archive via GET /api/newsletters?action=public_archive with resilient RLS fallback
  useEffect(() => {
    let cancelled = false;

    async function loadArchive() {
      setLoading(true);
      setFetchError(null);
      try {
        const res = await fetch('/api/newsletters?action=public_archive&page_size=100');
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as {
            ok?: boolean;
            issues?: PublicNewsletterIssue[];
            items?: PublicNewsletterIssue[];
          } | null;
          if (!cancelled && json && json.ok !== false) {
            const list = json.issues ?? json.items ?? [];
            setIssues(Array.isArray(list) ? list : []);
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fall through to direct public RLS read below
      }

      if (isSupabaseConfigured) {
        const { data, error } = await supabase
          .from('newsletter_issues')
          .select(
            'id, issue_number, slug, title, subtitle, edition_type, cover_image_url, summary, content_markdown, pdf_url, pdf_filename, sponsor_partner_id, sponsor_snapshot, status, sent_at, created_at'
          )
          .eq('published_publicly', true)
          .in('status', ['sent', 'archived'])
          .order('sent_at', { ascending: false, nullsFirst: false });

        if (!cancelled) {
          if (error) {
            setFetchError('Unable to load the newsletter archive right now. Please try again shortly.');
          } else {
            setIssues((data ?? []) as PublicNewsletterIssue[]);
          }
        }
      } else if (!cancelled) {
        setIssues([]);
      }

      if (!cancelled) setLoading(false);
    }

    void loadArchive();
    return () => {
      cancelled = true;
    };
  }, []);

  const availableEditionTypes = useMemo(() => {
    const present = new Set<NewsletterEditionType>();
    for (const issue of issues) {
      present.add(issue.edition_type);
    }
    return (Object.keys(EDITION_TYPE_META) as NewsletterEditionType[]).filter((t) =>
      present.has(t)
    );
  }, [issues]);

  const activeEditionType =
    selectedEditionType === 'all' ||
    availableEditionTypes.includes(selectedEditionType as NewsletterEditionType)
      ? selectedEditionType
      : 'all';

  const filteredAndSorted = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = issues.filter((issue) => {
      if (activeEditionType !== 'all' && issue.edition_type !== activeEditionType) return false;
      if (!needle) return true;
      const editionLabel = getEditionMeta(issue.edition_type).label;
      return [
        issue.issue_number,
        issue.title,
        issue.subtitle ?? '',
        issue.summary ?? '',
        issue.content_markdown ?? '',
        editionLabel,
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });

    const copy = [...matched];
    if (sort === 'newest') {
      copy.sort((a, b) => getIssueTimestamp(b) - getIssueTimestamp(a));
    } else if (sort === 'oldest') {
      copy.sort((a, b) => getIssueTimestamp(a) - getIssueTimestamp(b));
    } else if (sort === 'title_asc') {
      copy.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === 'issue_desc') {
      copy.sort((a, b) => b.issue_number.localeCompare(a.issue_number));
    }
    return copy;
  }, [issues, activeEditionType, query, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedIssues = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  const activeIssue = useMemo(() => {
    if (!activeIssueSlug) return null;
    return issues.find((i) => i.slug.toLowerCase() === activeIssueSlug) ?? null;
  }, [issues, activeIssueSlug]);

  const updateParams = useCallback(
    (patch: {
      q?: string;
      editionType?: string;
      sort?: NewsletterSortKey;
      page?: number;
      perPage?: number;
      issue?: string | null;
    }) => {
      const nextQ = patch.q ?? query;
      const nextType = patch.editionType ?? activeEditionType;
      const nextSort = patch.sort ?? sort;
      const nextPerPage = patch.perPage ?? pageSize;
      const nextPage = patch.page ?? 1;
      const nextIssue =
        patch.issue !== undefined ? patch.issue : searchParams.get('issue') || null;

      const p = new URLSearchParams();
      if (nextQ.trim()) p.set('q', nextQ);
      if (nextType !== 'all') p.set('edition_type', nextType);
      if (nextSort !== 'newest') p.set('sort', nextSort);
      if (nextPage > 1) p.set('page', String(nextPage));
      if (nextPerPage !== DEFAULT_NEWSLETTER_PAGE_SIZE) p.set('per_page', String(nextPerPage));
      if (nextIssue) p.set('issue', nextIssue);

      if (routeSlug && patch.issue === null) {
        const qs = p.toString();
        navigate(qs ? `/newsletters?${qs}` : '/newsletters', { replace: true });
        return;
      }
      setSearchParams(p, { replace: true });
    },
    [query, activeEditionType, sort, pageSize, searchParams, routeSlug, navigate, setSearchParams]
  );

  const openIssue = useCallback(
    (issue: PublicNewsletterIssue) => {
      updateParams({ issue: issue.slug, page: safePage });
    },
    [updateParams, safePage]
  );

  const closeIssue = useCallback(() => {
    updateParams({ issue: null, page: safePage });
  }, [updateParams, safePage]);

  const scrollToResultsTop = useCallback(() => {
    resultsTopRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const filterConfigs = useMemo<ListFilterConfig[]>(
    () => [
      {
        key: 'edition_type',
        label: 'Edition Type',
        value: activeEditionType,
        options: [
          { value: 'all', label: 'All Edition Types' },
          ...(Object.keys(EDITION_TYPE_META) as NewsletterEditionType[]).map((key) => ({
            value: key,
            label: EDITION_TYPE_META[key].label,
          })),
        ],
        onChange: (nextVal) => updateParams({ editionType: nextVal, page: 1 }),
      },
    ],
    [activeEditionType, updateParams]
  );

  const activeChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (activeEditionType !== 'all') {
      chips.push({
        key: 'edition_type',
        label: `Edition: ${getEditionMeta(activeEditionType).label}`,
        onRemove: () => updateParams({ editionType: 'all', page: 1 }),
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
      const label = NEWSLETTER_SORT_OPTIONS.find((o) => o.value === sort)?.label ?? sort;
      chips.push({
        key: 'sort',
        label: `Sorted: ${label}`,
        onRemove: () => updateParams({ sort: 'newest', page: 1 }),
      });
    }
    return chips;
  }, [activeEditionType, query, sort, updateParams]);

  const summaryText =
    filteredAndSorted.length === 0
      ? `0 matching editions out of ${formatNumber(issues.length)} published ${
          issues.length === 1 ? 'newsletter' : 'newsletters'
        }.`
      : `${formatNumber(filteredAndSorted.length)} published ${
          filteredAndSorted.length === 1 ? 'edition' : 'editions'
        }${activeEditionType !== 'all' ? ` in ${getEditionMeta(activeEditionType).label}` : ''}${
          query.trim() ? ` matching “${query.trim()}”` : ''
        }.`;

  usePageSeo({
    title: activeIssue
      ? `${activeIssue.title} (${activeIssue.issue_number}) — Newsletters`
      : 'Company Newsletters & Regulatory Briefings Archive',
    description:
      activeIssue?.summary ||
      'Browse published TSL Sustainability and TSL Academy newsletters, Ghana ICAG IFRS S1 & S2 regulatory alerts, executive training digests, and summit dispatches.',
    path: activeIssue
      ? `/newsletters?issue=${encodeURIComponent(activeIssue.slug)}`
      : '/newsletters',
    image: activeIssue?.cover_image_url || undefined,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'TSL Sustainability Company Newsletters Archive',
        url: 'https://tslsustainability.com/newsletters',
        description:
          'Published ESG regulatory alerts, IFRS S1 & S2 briefings, and TSL Academy training digests.',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://tslsustainability.com/' },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Insights',
            item: 'https://tslsustainability.com/insights',
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: 'Newsletters',
            item: 'https://tslsustainability.com/newsletters',
          },
        ],
      },
    ],
  });

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    if (subSubmitting) return;
    setSubGuardError(null);
    const cleanEmail = subEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setSubState('error');
      setSubMessage('Enter a valid work email address, such as name@organization.com.');
      subEmailRef.current?.focus();
      return;
    }
    if (!subGuardOpen) {
      setSubGuardOpen(true);
      setSubState('idle');
      setSubMessage('');
      window.setTimeout(() => subGuardInputRef.current?.focus(), 120);
      return;
    }
    const captchaErr = subGuard.validateBeforeSubmit();
    if (captchaErr) {
      setSubGuardError(captchaErr);
      subGuardInputRef.current?.focus();
      return;
    }

    setSubSubmitting(true);
    setSubState('idle');
    setSubMessage('');
    try {
      const result = await submitPublicForm(
        'newsletter_subscribe',
        {
          email: cleanEmail,
          full_name: subName.trim() || null,
          organization: subOrg.trim() || null,
        },
        subGuard.getGuardPayload()
      );
      if (!result.ok) {
        if (result.code === 'captcha_failed') {
          setSubGuardError(
            result.error || 'Security check failed. Complete the new prompt and try again.'
          );
          void subGuard.resetChallenge(true);
        } else {
          const fallbackEmail =
            contactVisibility.show_email && settings.primary_email?.trim()
              ? settings.primary_email.trim()
              : null;
          setSubState('error');
          setSubMessage(
            result.error ||
              (fallbackEmail
                ? `Subscription could not be recorded right now. Please retry or email ${fallbackEmail}.`
                : 'Subscription could not be recorded right now. Please try again shortly.')
          );
          if (result.code !== 'rate_limited') void subGuard.resetChallenge(true);
        }
        return;
      }

      setSubState('success');
      setSubMessage(
        'You are subscribed to TSL Sustainability company newsletters, regulatory alerts, and TSL Academy cohort notices.'
      );
      setSubName('');
      setSubOrg('');
      setSubEmail('');
      setSubGuardOpen(false);
      setSubGuardError(null);
      void subGuard.resetChallenge(false);
    } finally {
      setSubSubmitting(false);
    }
  }

  return (
    <>
      <PageHero
        eyebrow="TSL Briefings & Regulatory Dispatches"
        title="Company Newsletters Archive"
        lede="Read and download published TSL Sustainability and TSL Academy newsletters covering Ghana ICAG IFRS S1 & S2 milestones, ISSA 5000 assurance guidance, executive cohorts, and continental ESG summits."
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Insights', to: '/insights' },
          { label: 'Newsletters' },
        ]}
        actions={
          <>
            <a
              href="#subscribe-newsletter"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#024526] shadow-[var(--shadow-xs)] transition-colors hover:bg-emerald-50"
            >
              <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Subscribe to Briefings</span>
            </a>
            <ButtonLink
              to="/insights"
              variant="ghost"
              className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Technical Memos &amp; Articles
            </ButtonLink>
          </>
        }
      />

      <Section tone="plain" padding="md" border="bottom" container="default">
        <div ref={resultsTopRef} className="scroll-mt-24">
          <ListControlsBar
            ariaLabel="Search, filter, and sort published newsletters"
            searchLabel="Search Newsletter Editions"
            searchPlaceholder="Search issue number (TSL-NL-…), IFRS S1/S2, ICAG, Scope 1, Academy…"
            searchValue={query}
            onSearchChange={(val) => updateParams({ q: val, page: 1 })}
            filters={filterConfigs}
            sortLabel="Sort by"
            sortValue={sort}
            sortOptions={NEWSLETTER_SORT_OPTIONS}
            onSortChange={(val) => updateParams({ sort: parseNewsletterSort(val), page: 1 })}
            activeChips={activeChips}
            onClearAll={
              activeChips.length > 0
                ? () => updateParams({ q: '', editionType: 'all', sort: 'newest', page: 1 })
                : undefined
            }
            summaryText={summaryText}
          />
        </div>

        <div className="mt-8">
          {fetchError ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900"
            >
              {fetchError}
            </div>
          ) : loading ? (
            <CardSkeleton count={3} />
          ) : filteredAndSorted.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
              title={
                issues.length === 0
                  ? 'No Public Editions Archived Yet'
                  : 'No Newsletter Editions Matched Your Filter'
              }
              description={
                issues.length === 0
                  ? 'Subscribe below to receive the next TSL Sustainability briefing and regulatory alert directly in your inbox.'
                  : 'Reset your search or edition filter to browse all archived company newsletters.'
              }
              actionLabel={issues.length === 0 ? 'Subscribe Below' : 'Reset Filters'}
              onAction={
                issues.length === 0
                  ? () => {
                      document.getElementById('subscribe-newsletter')?.scrollIntoView({
                        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
                      });
                    }
                  : () => updateParams({ q: '', editionType: 'all', sort: 'newest', page: 1 })
              }
            />
          ) : (
            <>
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {paginatedIssues.map((issue) => {
                  const meta = getEditionMeta(issue.edition_type);
                  const safePdf = safeCmsHref(issue.pdf_url, null);
                  const sponsor = normalizeNewsletterSponsorSnapshot(issue.sponsor_snapshot);
                  const minutes = estimateReadingTimeMinutes(
                    issue.content_markdown || issue.summary
                  );

                  return (
                    <Card
                      key={issue.id}
                      hoverable
                      padding="md"
                      media={
                        issue.cover_image_url ? (
                          <MediaFrame
                            src={issue.cover_image_url}
                            alt={issue.title}
                            ratio="16/9"
                            width={640}
                            height={360}
                            className="rounded-none border-0 border-b border-slate-200"
                          />
                        ) : undefined
                      }
                      header={
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-md border border-[#0C6460]/25 bg-[#EFFDFC] px-2 py-0.5 font-mono text-[11px] font-bold text-[#024526] tabular-nums">
                            {issue.issue_number}
                          </span>
                          <Badge label={meta.label} tone={meta.tone} />
                        </div>
                      }
                      footer={
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => openIssue(issue)}
                            className="flex-1"
                            iconLeft={
                              <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            }
                          >
                            Read Edition
                          </Button>
                          {safePdf ? (
                            <a
                              href={safePdf}
                              target="_blank"
                              rel="noopener noreferrer"
                              download={issue.pdf_filename || undefined}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                            >
                              <FileDown className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              <span>PDF</span>
                            </a>
                          ) : null}
                        </div>
                      }
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                        {issue.sent_at || issue.created_at ? (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                            {formatDate(issue.sent_at || issue.created_at)}
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          {minutes} min read
                        </span>
                      </div>

                      <h2 className="mt-2.5 text-lg font-bold tracking-tight text-slate-900">
                        <button
                          type="button"
                          onClick={() => openIssue(issue)}
                          className="cursor-pointer text-left transition-colors hover:text-[#0C6460]"
                        >
                          {issue.title}
                        </button>
                      </h2>

                      {issue.subtitle ? (
                        <p className="mt-1 text-xs font-semibold text-[#0C6460]">
                          {issue.subtitle}
                        </p>
                      ) : null}

                      {issue.summary ? (
                        <p className="mt-2.5 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600">
                          {issue.summary}
                        </p>
                      ) : null}

                      {sponsor ? (
                        <div className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3 py-2">
                          {sponsor.logo_url ? (
                            <img
                              src={sponsor.logo_url}
                              alt={`${sponsor.name} logo`}
                              width={44}
                              height={20}
                              loading="lazy"
                              decoding="async"
                              className="h-5 max-w-[44px] shrink-0 rounded bg-white object-contain p-0.5"
                            />
                          ) : (
                            <Award className="h-4 w-4 shrink-0 text-amber-800" strokeWidth={1.75} aria-hidden="true" />
                          )}
                          <p className="min-w-0 truncate text-[11px] font-medium text-amber-950">
                            <span className="text-amber-800">Sponsored by</span>{' '}
                            <strong className="font-bold">{sponsor.name}</strong>
                          </p>
                        </div>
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
                pageSizeOptions={NEWSLETTER_PAGE_SIZES}
                itemLabel={filteredAndSorted.length === 1 ? 'edition' : 'editions'}
                alwaysShowSummary
                onPageChange={(nextPage) => {
                  updateParams({ page: nextPage });
                  scrollToResultsTop();
                }}
                onPageSizeChange={(nextSize) => {
                  updateParams({ perPage: nextSize, page: 1 });
                  scrollToResultsTop();
                }}
                className="mt-8"
              />
            </>
          )}
        </div>
      </Section>

      {/* Inline Newsletter Subscription Section */}
      <Section id="subscribe-newsletter" tone="tint" padding="md" container="default" className="scroll-mt-24">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-8">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-5">
              <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Direct Email Briefings</span>
              </p>
              <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                Subscribe to TSL Sustainability Newsletters
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Receive Ghana ICAG IFRS&nbsp;S1 &amp; S2 regulatory alerts, Scope&nbsp;1 &amp; 2
                technical guidance, and upcoming TSL Academy cohort schedules. Manage preferences or{' '}
                <Link to="/unsubscribe" className="font-semibold text-[#0C6460] underline underline-offset-2">
                  unsubscribe at any time
                </Link>{' '}
                under Ghana Act&nbsp;843.
              </p>
            </div>

            <form onSubmit={(e) => void handleSubscribe(e)} noValidate className="space-y-3 lg:col-span-7">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={subNameId} className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id={subNameId}
                    type="text"
                    autoComplete="name"
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    placeholder="Ama Mensah"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor={subOrgId} className="block text-xs font-semibold text-slate-700">
                    Organization
                  </label>
                  <input
                    id={subOrgId}
                    type="text"
                    autoComplete="organization"
                    value={subOrg}
                    onChange={(e) => setSubOrg(e.target.value)}
                    placeholder="Organization name"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <label htmlFor={subEmailId} className="block text-xs font-semibold text-slate-700">
                    Work Email Address <span className="text-rose-700">*</span>
                  </label>
                  <input
                    ref={subEmailRef}
                    id={subEmailId}
                    type="email"
                    inputMode="email"
                    required
                    autoComplete="email"
                    spellCheck={false}
                    aria-invalid={subState === 'error'}
                    aria-describedby={subState === 'error' ? subEmailErrId : undefined}
                    value={subEmail}
                    onFocus={() => {
                      if (!subGuardOpen) setSubGuardOpen(true);
                    }}
                    onChange={(e) => {
                      setSubEmail(e.target.value);
                      if (!subGuardOpen && e.target.value.trim().length > 0) setSubGuardOpen(true);
                      if (subState === 'error') {
                        setSubState('idle');
                        setSubMessage('');
                      }
                    }}
                    placeholder="name@organization.com"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>

                <Button
                  type="submit"
                  variant="amber"
                  size="md"
                  loading={subSubmitting}
                  loadingText="Subscribing…"
                  className="shrink-0"
                >
                  Subscribe
                </Button>
              </div>

              {subGuardOpen ? (
                <PublicFormGuard
                  guard={subGuard}
                  compact
                  error={subGuardError}
                  inputRef={subGuardInputRef}
                />
              ) : null}

              <div aria-live="polite">
                {subState === 'success' ? (
                  <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-[#024526]">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{subMessage}</span>
                  </p>
                ) : null}
                {subState === 'error' ? (
                  <p
                    id={subEmailErrId}
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
                  >
                    {subMessage}
                  </p>
                ) : null}
              </div>
            </form>
          </div>
        </div>
      </Section>

      {/* Light-Dismiss Printable Edition Reader Modal */}
      <NewsletterReaderDialog issue={activeIssue} onClose={closeIssue} />
    </>
  );
}

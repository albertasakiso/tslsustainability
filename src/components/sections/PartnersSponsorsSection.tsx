import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Handshake,
  Pause,
  Play,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCms, type PartnerSponsorRow } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import type { PartnerSponsorCategory } from '../../lib/database.types';
import { safeCmsHref } from '../../lib/cmsSafety';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { formatNumber } from '../../lib/format';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Container,
  EmptyState,
  ListControlsBar,
  Pagination,
  Section,
  SectionHeader,
  type BadgeTone,
  type ListActiveChip,
  type ListFilterConfig,
  type ListSortOption,
} from '../ui';

const CATEGORY_ORDER: PartnerSponsorCategory[] = [
  'strategic_partner',
  'regulatory_partner',
  'training_partner',
  'client',
  'platinum_sponsor',
  'gold_sponsor',
  'silver_sponsor',
  'institutional_sponsor',
  'media_partner',
];

type RelationshipGroup = 'all' | 'partners' | 'clients' | 'sponsors' | 'media';
type DirectorySortKey = 'featured' | 'name_asc' | 'name_desc' | 'category';

const DIRECTORY_PAGE_SIZES = [8, 12, 24, 48];
const DEFAULT_DIRECTORY_PAGE_SIZE = 12;

const DIRECTORY_SORT_OPTIONS: ListSortOption[] = [
  { value: 'featured', label: 'Featured Order' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'category', label: 'Category Order' },
];

const CATEGORY_META: Record<
  PartnerSponsorCategory,
  { label: string; shortLabel: string; tone: BadgeTone; group: Exclude<RelationshipGroup, 'all'> }
> = {
  strategic_partner: {
    label: 'Strategic Partners',
    shortLabel: 'Strategic Partner',
    tone: 'teal',
    group: 'partners',
  },
  regulatory_partner: {
    label: 'Regulatory & Institutional Partners',
    shortLabel: 'Regulatory Partner',
    tone: 'emerald',
    group: 'partners',
  },
  training_partner: {
    label: 'Accredited Training Partners',
    shortLabel: 'Training Partner',
    tone: 'teal',
    group: 'partners',
  },
  client: {
    label: 'Corporate & Institutional Clients',
    shortLabel: 'Client',
    tone: 'emerald',
    group: 'clients',
  },
  platinum_sponsor: {
    label: 'Platinum Sponsors',
    shortLabel: 'Platinum Sponsor',
    tone: 'amber',
    group: 'sponsors',
  },
  gold_sponsor: {
    label: 'Gold Sponsors',
    shortLabel: 'Gold Sponsor',
    tone: 'amber',
    group: 'sponsors',
  },
  silver_sponsor: {
    label: 'Silver Sponsors',
    shortLabel: 'Silver Sponsor',
    tone: 'slate',
    group: 'sponsors',
  },
  institutional_sponsor: {
    label: 'Institutional & Summit Sponsors',
    shortLabel: 'Institutional Sponsor',
    tone: 'emerald',
    group: 'sponsors',
  },
  media_partner: {
    label: 'Media & Broadcast Partners',
    shortLabel: 'Media & Press',
    tone: 'slate',
    group: 'media',
  },
};

const GROUP_LABELS: Record<RelationshipGroup, string> = {
  all: 'All',
  partners: 'Partners',
  clients: 'Clients',
  sponsors: 'Corporate Sponsors',
  media: 'Media & Press',
};

const DIRECTORY_GROUP_LABELS: Record<RelationshipGroup, string> = {
  all: 'All',
  partners: 'Partners',
  clients: 'Clients',
  sponsors: 'Sponsors',
  media: 'Media & Press',
};

function parseRelationshipGroup(raw: string | null): RelationshipGroup {
  if (raw === 'partners' || raw === 'clients' || raw === 'sponsors' || raw === 'media') return raw;
  return 'all';
}

function parseDirectorySort(raw: string | null): DirectorySortKey {
  if (raw === 'name_asc' || raw === 'name_desc' || raw === 'category') return raw;
  return 'featured';
}

function parseDirectoryPageSize(raw: string | null): number {
  const n = Number(raw);
  return DIRECTORY_PAGE_SIZES.includes(n) ? n : DEFAULT_DIRECTORY_PAGE_SIZE;
}

function getRelationshipGroup(category: PartnerSponsorCategory): Exclude<RelationshipGroup, 'all'> {
  return CATEGORY_META[category]?.group ?? 'partners';
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['of', 'and', 'the', 'for', 'in'].includes(w.toLowerCase()));
  if (words.length === 0) return 'TSL';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function sortLogoFirst(items: PartnerSponsorRow[]): PartnerSponsorRow[] {
  return [...items].sort((a, b) => {
    const aHasLogo = Boolean(a.logo_url && a.logo_url.trim().length > 0) ? 1 : 0;
    const bHasLogo = Boolean(b.logo_url && b.logo_url.trim().length > 0) ? 1 : 0;
    if (bHasLogo !== aHasLogo) return bHasLogo - aHasLogo;
    const aFeatured = a.featured_on_home ? 1 : 0;
    const bFeatured = b.featured_on_home ? 1 : 0;
    if (bFeatured !== aFeatured) return bFeatured - aFeatured;
    return (a.display_order ?? 999) - (b.display_order ?? 999) || a.name.localeCompare(b.name);
  });
}

export function PartnerSpotlightDialog({
  items,
  activeIndex,
  onSelectIndex,
  onClose,
}: {
  items: PartnerSponsorRow[];
  activeIndex: number | null;
  onSelectIndex: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [zoomed, setZoomed] = useState(false);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  const open = activeIndex !== null && activeIndex >= 0 && activeIndex < items.length;
  const partner = open ? items[activeIndex] : null;
  const total = items.length;

  useModalDialog(dialogRef, open, onClose, { lightDismiss: true });

  // Reset zoom level cleanly when stepping to another organization
  useEffect(() => {
    setZoomed(false);
  }, [partner?.id]);

  // Support ArrowLeft / ArrowRight keyboard browsing while Spotlight Dialog is open
  useEffect(() => {
    if (!open || total <= 1 || activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onSelectIndex((activeIndex - 1 + total) % total);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onSelectIndex((activeIndex + 1) % total);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, total, activeIndex, onSelectIndex]);

  const meta = partner
    ? CATEGORY_META[partner.category] ?? {
        label: 'Institutional Partner',
        shortLabel: 'Partner',
        tone: 'slate' as BadgeTone,
        group: 'partners' as const,
      }
    : null;

  const safeWebsite = partner ? safeCmsHref(partner.website_url, null) : null;
  const isExternalWebsite = Boolean(safeWebsite && /^https?:\/\//i.test(safeWebsite));
  const showLogo = Boolean(partner?.logo_url && failedLogoUrl !== partner.logo_url);
  const mediaChannel = partner?.media_channel?.trim() || null;

  const fallbackSummary = meta
    ? `${partner?.name} collaborates with TSL Sustainability and TSL Academy as part of our ${meta.label.toLowerCase()} network supporting ESG governance, IFRS S1 & S2 sustainability reporting, and climate resilience across Ghana and Africa.`
    : '';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      style={{ maxInlineSize: 'min(46rem, calc(100vw - 1.5rem))' }}
      className="w-full rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      {...getClosedByProps('any')}
    >
      {partner && meta ? (
        <div className="flex max-h-[90dvh] flex-col">
          {/* Header Bar */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Badge label={meta.shortLabel} tone={meta.tone} size="md" />
              {mediaChannel ? <Badge label={mediaChannel} tone="teal" size="md" /> : null}
              {total > 1 && activeIndex !== null ? (
                <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                  {activeIndex + 1} of {total}
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {showLogo ? (
                <button
                  type="button"
                  onClick={() => setZoomed((prev) => !prev)}
                  aria-label={zoomed ? 'Reset logo zoom to 1x' : 'Zoom logo to 1.4x'}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  {zoomed ? (
                    <>
                      <ZoomOut className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                      <span>1×</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                      <span>1.4× Zoom</span>
                    </>
                  )}
                </button>
              ) : null}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close partner spotlight"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Spotlight Content */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-7">
            {/* High-Resolution White Studio Logo Showcase Canvas */}
            <div className="flex min-h-56 w-full items-center justify-center overflow-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs sm:min-h-64 sm:p-10">
              {showLogo && partner.logo_url ? (
                <img
                  src={partner.logo_url}
                  alt={`${partner.name} official logo`}
                  width={360}
                  height={200}
                  decoding="async"
                  onError={() => setFailedLogoUrl(partner.logo_url ?? null)}
                  style={zoomed ? { transform: 'scale(1.4)' } : undefined}
                  className="max-h-44 w-auto max-w-full object-contain motion-safe:transition-transform motion-safe:duration-200 sm:max-h-52"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-center">
                  <div
                    aria-hidden="true"
                    className="flex h-24 min-w-24 items-center justify-center rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC] px-6 font-display text-2xl font-extrabold tracking-wider text-[#024526]"
                  >
                    {getInitials(partner.name)}
                  </div>
                  <p className="mt-3 text-xs font-medium text-slate-500">
                    Institutional monogram crest
                  </p>
                </div>
              )}
            </div>

            {/* Organization Identity & Relationship Summary */}
            <div className="mt-6">
              <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                {mediaChannel ? `${meta.label} · ${mediaChannel}` : meta.label}
              </p>
              <h2
                id={headingId}
                className="mt-1.5 font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
              >
                {partner.name}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-700 sm:text-base">
                {partner.description?.trim() || fallbackSummary}
              </p>
            </div>
          </div>

          {/* Footer Navigation & Official Actions */}
          <div className="flex flex-col justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            {/* Previous / Next Stepping */}
            {total > 1 && activeIndex !== null ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectIndex((activeIndex - 1 + total) % total)}
                  aria-label="Previous organization"
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectIndex((activeIndex + 1) % total)}
                  aria-label="Next organization"
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div />
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {safeWebsite ? (
                isExternalWebsite ? (
                  <a
                    href={safeWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cta={`partner_spotlight_website_${partner.slug}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#0C6460] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#024526]"
                  >
                    <span>Visit Official Website</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                ) : (
                  <Link
                    to={safeWebsite}
                    onClick={onClose}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#0C6460] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#024526]"
                  >
                    <span>View Profile</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                )
              ) : null}

              <ButtonLink
                to="/contact?tab=rfp"
                onClick={onClose}
                variant="secondary"
                size="sm"
              >
                Partner or Sponsor With TSL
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

function PartnerCard({
  partner,
  onSelect,
  compact = false,
  carousel = false,
  inertClone = false,
  headingLevel = 'h3',
}: {
  partner: PartnerSponsorRow;
  onSelect: (partner: PartnerSponsorRow) => void;
  compact?: boolean;
  carousel?: boolean;
  inertClone?: boolean;
  headingLevel?: 'h3' | 'h4';
}) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const meta = CATEGORY_META[partner.category] ?? {
    label: 'Institutional Partner',
    shortLabel: 'Partner',
    tone: 'slate' as BadgeTone,
    group: 'partners' as const,
  };
  const showLogo = Boolean(partner.logo_url && failedLogoUrl !== partner.logo_url);
  const mediaChannel = partner.media_channel?.trim() || null;
  const HeadingTag = headingLevel;

  return (
    <button
      type="button"
      tabIndex={inertClone ? -1 : undefined}
      onClick={() => onSelect(partner)}
      data-cta={`partner_profile_${partner.slug}`}
      className={`group relative z-0 flex h-full w-full cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white text-left motion-safe:transition-[transform,border-color,box-shadow] motion-safe:duration-200 hover:z-20 hover:border-[#0C6460]/60 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C6460] ${
        carousel
          ? 'p-4 hover:-translate-y-2 hover:scale-[1.05] hover:shadow-xl focus-visible:-translate-y-1.5 focus-visible:scale-[1.03] focus-visible:shadow-lg'
          : compact
            ? 'p-4 hover:-translate-y-1 hover:shadow-[var(--shadow-md)]'
            : 'p-5 hover:-translate-y-1 hover:shadow-[var(--shadow-md)]'
      }`}
    >
      <div className="w-full">
        {/* Executive Clean White Logo Stage (object-contain, zero cropping) */}
        <div
          className={`relative flex w-full items-center justify-center overflow-hidden rounded-xl border ${
            showLogo
              ? 'border-slate-200/80 bg-white'
              : 'border-[#0C6460]/15 bg-[#EFFDFC]/55'
          } ${carousel ? 'mb-3.5 h-24 p-3.5' : compact ? 'mb-3 h-20 p-3' : 'mb-4 h-24 p-3.5'}`}
        >
          {showLogo && partner.logo_url ? (
            <img
              src={partner.logo_url}
              alt={inertClone ? '' : `${partner.name} logo`}
              width={200}
              height={96}
              loading="lazy"
              fetchPriority={inertClone ? 'low' : undefined}
              decoding="async"
              onError={() => setFailedLogoUrl(partner.logo_url ?? null)}
              className="h-auto max-h-full w-auto max-w-full object-contain motion-safe:transition-transform motion-safe:duration-200 group-hover:scale-110"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-12 min-w-12 items-center justify-center rounded-xl border border-[#0C6460]/20 bg-white px-3 font-display text-sm font-extrabold tracking-wider text-[#024526] shadow-2xs motion-safe:transition-transform motion-safe:duration-200 group-hover:scale-110"
            >
              {getInitials(partner.name)}
            </div>
          )}

          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2 bottom-2 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/90 bg-white/95 text-slate-500 opacity-0 shadow-2xs transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 group-hover:text-[#0C6460]"
          >
            <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} />
          </span>
        </div>

        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <Badge label={meta.shortLabel} tone={meta.tone} />
          {mediaChannel ? <Badge label={mediaChannel} tone="teal" /> : null}
        </div>

        <HeadingTag
          className={`font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] group-hover:text-[#024526] ${
            compact || carousel ? 'line-clamp-2 text-sm leading-snug' : 'text-base leading-snug'
          }`}
        >
          {partner.name}
        </HeadingTag>

        {!compact && !carousel && partner.description ? (
          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
            {partner.description}
          </p>
        ) : null}
      </div>

      <div className="mt-3.5 flex w-full items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs font-semibold text-[#0C6460] group-hover:text-[#024526]">
        <span>View Profile</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </div>
    </button>
  );
}

function GroupFilterBar({
  activeGroup,
  onChange,
  counts,
  compact = false,
  labels = DIRECTORY_GROUP_LABELS,
  linkToAboutDirectory = false,
}: {
  activeGroup: RelationshipGroup;
  onChange: (next: RelationshipGroup) => void;
  counts: Record<RelationshipGroup, number>;
  compact?: boolean;
  labels?: Record<RelationshipGroup, string>;
  linkToAboutDirectory?: boolean;
}) {
  const pills: RelationshipGroup[] = ['all', 'partners', 'clients', 'sponsors', 'media'].filter(
    (g): g is RelationshipGroup => g === 'all' || counts[g as RelationshipGroup] > 0
  );

  // Only render filter pills when at least 2 distinct non-empty groups exist and there are enough entries
  if (pills.length < 3 || counts.all < 4) return null;

  return (
    <div
      role="group"
      aria-label="Filter organizations by category"
      className={`flex flex-wrap items-center gap-2 ${compact ? 'mt-4' : 'mt-6'}`}
    >
      {pills.map((key) => {
        const active = activeGroup === key;
        const pillClasses = `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C6460] ${
          active
            ? 'border-[#024526] bg-[#024526] text-white'
            : 'border-slate-300 bg-white text-slate-800 hover:border-[#0C6460] hover:text-[#024526]'
        }`;

        if (linkToAboutDirectory) {
          const href =
            key === 'all' ? '/about#live-partners' : `/about?group=${key}#live-partners`;
          return (
            <Link key={key} to={href} className={pillClasses}>
              <span>{labels[key]}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {counts[key]}
              </span>
            </Link>
          );
        }

        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(key)}
            className={pillClasses}
          >
            <span>{labels[key]}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {counts[key]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export interface PartnersSponsorsSectionProps {
  mode?: 'home' | 'home_carousel' | 'full' | 'events' | 'event_detail';
  eventId?: string;
  items?: PartnerSponsorRow[];
  id?: string;
  eyebrow?: string;
  title?: string;
  lede?: string;
  /** When true, renders as an embedded card block without wrapping `<Section>`. */
  embedded?: boolean;
  className?: string;
}

const MAX_HOME_FEATURED_PARTNERS = 12;

export function PartnersSponsorsSection({
  mode = 'full',
  eventId,
  items,
  id,
  eyebrow,
  title,
  lede,
  embedded = false,
  className = '',
}: PartnersSponsorsSectionProps) {
  const { partnersSponsors } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const source = items ?? partnersSponsors;

  const isDirectoryMode = mode === 'full' || mode === 'events';
  const syncUrlParams = mode === 'full';

  const [activeGroup, setActiveGroup] = useState<RelationshipGroup>(() =>
    syncUrlParams ? parseRelationshipGroup(searchParams.get('group')) : 'all'
  );
  const [searchQuery, setSearchQuery] = useState<string>(() =>
    syncUrlParams ? searchParams.get('partner_q') || '' : ''
  );
  const [selectedCategory, setSelectedCategory] = useState<string>(() =>
    syncUrlParams ? searchParams.get('partner_cat') || 'all' : 'all'
  );
  const [sortBy, setSortBy] = useState<DirectorySortKey>(() =>
    syncUrlParams ? parseDirectorySort(searchParams.get('partner_sort')) : 'featured'
  );
  const [pageSize, setPageSize] = useState<number>(() =>
    syncUrlParams ? parseDirectoryPageSize(searchParams.get('partner_per_page')) : DEFAULT_DIRECTORY_PAGE_SIZE
  );
  const [currentPage, setCurrentPage] = useState<number>(() => {
    if (!syncUrlParams) return 1;
    const n = Number(searchParams.get('partner_page') || '1');
    return Number.isInteger(n) && n >= 1 ? n : 1;
  });

  const [spotlightPartnerId, setSpotlightPartnerId] = useState<string | null>(null);
  const directoryTopRef = useRef<HTMLDivElement>(null);

  // Continuous Marquee Carousel refs & state (for mode="home_carousel")
  const viewportRef = useRef<HTMLDivElement>(null);
  const marqueeTrackRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [carouselLiveStatus, setCarouselLiveStatus] = useState('');

  // Honor ?group= URL parameter when navigating via deep-linked category links onto /about
  useEffect(() => {
    if (!syncUrlParams) return;
    setActiveGroup(parseRelationshipGroup(searchParams.get('group')));
  }, [syncUrlParams, searchParams]);

  const publishedAll = useMemo(
    () => source.filter((p) => p.is_published !== false),
    [source]
  );

  // Auto-open Partner Spotlight modal when arriving via /about?partner=<slug>#live-partners
  const deepLinkPartnerSlug = syncUrlParams ? searchParams.get('partner')?.trim().toLowerCase() || '' : '';
  useEffect(() => {
    if (!syncUrlParams || !deepLinkPartnerSlug || publishedAll.length === 0) return;
    const matched = publishedAll.find((p) => p.slug.toLowerCase() === deepLinkPartnerSlug);
    if (matched) {
      setSpotlightPartnerId(matched.id);
    }
  }, [syncUrlParams, deepLinkPartnerSlug, publishedAll]);

  const baseList = useMemo(() => {
    if (mode === 'home_carousel') {
      return sortLogoFirst(publishedAll);
    }
    if (mode === 'home') {
      const pool = publishedAll.filter((p) => p.featured_on_home);
      const candidates = pool.length > 0 ? pool : publishedAll.filter((p) => !p.event_id);
      return sortLogoFirst(candidates).slice(0, MAX_HOME_FEATURED_PARTNERS);
    }
    if (mode === 'event_detail') {
      const eligible = publishedAll.filter((p) => p.show_on_event_detail !== false);
      if (eventId) {
        const eventSpecific = eligible.filter((p) => p.event_id === eventId);
        const globalInstitutional = eligible.filter(
          (p) => !p.event_id && p.category !== 'client'
        );
        const seen = new Set<string>();
        const merged: PartnerSponsorRow[] = [];
        for (const item of [...eventSpecific, ...globalInstitutional]) {
          const key = item.name.trim().toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(item);
        }
        return sortLogoFirst(merged);
      }
      return sortLogoFirst(eligible);
    }
    return sortLogoFirst(publishedAll);
  }, [publishedAll, mode, eventId]);

  const groupCounts = useMemo<Record<RelationshipGroup, number>>(() => {
    const countSource = mode === 'home' ? publishedAll : baseList;
    const counts: Record<RelationshipGroup, number> = {
      all: countSource.length,
      partners: 0,
      clients: 0,
      sponsors: 0,
      media: 0,
    };
    for (const item of countSource) {
      counts[getRelationshipGroup(item.category)] += 1;
    }
    return counts;
  }, [mode, publishedAll, baseList]);

  const effectiveGroup: RelationshipGroup =
    activeGroup !== 'all' && groupCounts[activeGroup] === 0 ? 'all' : activeGroup;

  const availableCategories = useMemo(() => {
    const present = new Set<PartnerSponsorCategory>();
    for (const item of baseList) {
      if (effectiveGroup === 'all' || getRelationshipGroup(item.category) === effectiveGroup) {
        present.add(item.category);
      }
    }
    return CATEGORY_ORDER.filter((cat) => present.has(cat));
  }, [baseList, effectiveGroup]);

  const effectiveCategory =
    selectedCategory === 'all' || availableCategories.includes(selectedCategory as PartnerSponsorCategory)
      ? selectedCategory
      : 'all';

  const filteredAndSorted = useMemo(() => {
    const needle = isDirectoryMode ? searchQuery.trim().toLowerCase() : '';
    const matched = baseList.filter((item) => {
      if (effectiveGroup !== 'all' && getRelationshipGroup(item.category) !== effectiveGroup) {
        return false;
      }
      if (isDirectoryMode && effectiveCategory !== 'all' && item.category !== effectiveCategory) {
        return false;
      }
      if (!needle) return true;
      const catMeta = CATEGORY_META[item.category];
      const haystack = [
        item.name,
        item.description ?? '',
        item.media_channel ?? '',
        catMeta?.label ?? '',
        catMeta?.shortLabel ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });

    if (!isDirectoryMode) return matched;

    const copy = [...matched];
    if (sortBy === 'name_asc') {
      copy.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'name_desc') {
      copy.sort((a, b) => b.name.localeCompare(a.name));
    } else if (sortBy === 'category') {
      copy.sort(
        (a, b) =>
          CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
          a.name.localeCompare(b.name)
      );
    }
    // 'featured' retains sortLogoFirst order
    return copy;
  }, [baseList, effectiveGroup, isDirectoryMode, effectiveCategory, searchQuery, sortBy]);

  // Pagination for full & events directory modes
  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedDirectoryItems = useMemo(() => {
    if (!isDirectoryMode) return filteredAndSorted;
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [isDirectoryMode, filteredAndSorted, safePage, pageSize]);

  const groupedByTier = useMemo(() => {
    const sourceSlice = isDirectoryMode ? paginatedDirectoryItems : filteredAndSorted;
    const buckets: {
      category: PartnerSponsorCategory;
      label: string;
      items: PartnerSponsorRow[];
    }[] = [];

    for (const cat of CATEGORY_ORDER) {
      const matches = sourceSlice.filter((p) => p.category === cat);
      if (matches.length > 0) {
        buckets.push({
          category: cat,
          label: CATEGORY_META[cat].label,
          items: matches,
        });
      }
    }
    return buckets;
  }, [isDirectoryMode, paginatedDirectoryItems, filteredAndSorted]);

  // Spotlight modal list: full filtered list across pages, plus deep-linked partner fallback
  const spotlightList = useMemo(() => {
    const candidate = mode === 'home' ? baseList : filteredAndSorted;
    if (!spotlightPartnerId) return candidate;
    if (candidate.some((p) => p.id === spotlightPartnerId)) return candidate;
    const deepLinked = publishedAll.find((p) => p.id === spotlightPartnerId);
    return deepLinked ? [deepLinked, ...candidate] : candidate;
  }, [mode, baseList, filteredAndSorted, spotlightPartnerId, publishedAll]);

  const spotlightIndex = useMemo(() => {
    if (!spotlightPartnerId) return null;
    const idx = spotlightList.findIndex((p) => p.id === spotlightPartnerId);
    return idx >= 0 ? idx : null;
  }, [spotlightPartnerId, spotlightList]);

  const openSpotlightFor = useCallback((partner: PartnerSponsorRow) => {
    setSpotlightPartnerId(partner.id);
  }, []);

  const closeSpotlight = useCallback(() => {
    setSpotlightPartnerId(null);
    if (syncUrlParams && searchParams.has('partner')) {
      const next = new URLSearchParams(searchParams);
      next.delete('partner');
      setSearchParams(next, { replace: true });
    }
  }, [syncUrlParams, searchParams, setSearchParams]);

  const handleSpotlightSelectIndex = useCallback(
    (nextIndex: number) => {
      const target = spotlightList[nextIndex];
      if (target) setSpotlightPartnerId(target.id);
    },
    [spotlightList]
  );

  const syncDirectoryParams = useCallback(
    (patch: {
      group?: RelationshipGroup;
      q?: string;
      cat?: string;
      sort?: DirectorySortKey;
      page?: number;
      perPage?: number;
    }) => {
      const nextGroup = patch.group ?? activeGroup;
      const nextQ = patch.q ?? searchQuery;
      const nextCat = patch.cat ?? effectiveCategory;
      const nextSort = patch.sort ?? sortBy;
      const nextPerPage = patch.perPage ?? pageSize;
      const nextPage = patch.page ?? 1;

      setActiveGroup(nextGroup);
      setSearchQuery(nextQ);
      setSelectedCategory(nextCat);
      setSortBy(nextSort);
      setPageSize(nextPerPage);
      setCurrentPage(nextPage);

      if (syncUrlParams) {
        const params = new URLSearchParams(searchParams);
        if (nextGroup === 'all') params.delete('group');
        else params.set('group', nextGroup);

        if (!nextQ.trim()) params.delete('partner_q');
        else params.set('partner_q', nextQ);

        if (nextCat === 'all') params.delete('partner_cat');
        else params.set('partner_cat', nextCat);

        if (nextSort === 'featured') params.delete('partner_sort');
        else params.set('partner_sort', nextSort);

        if (nextPage <= 1) params.delete('partner_page');
        else params.set('partner_page', String(nextPage));

        if (nextPerPage === DEFAULT_DIRECTORY_PAGE_SIZE) params.delete('partner_per_page');
        else params.set('partner_per_page', String(nextPerPage));

        setSearchParams(params, { replace: true });
      }
    },
    [
      activeGroup,
      searchQuery,
      effectiveCategory,
      sortBy,
      pageSize,
      syncUrlParams,
      searchParams,
      setSearchParams,
    ]
  );

  const handleGroupChange = useCallback(
    (next: RelationshipGroup) => {
      setSpotlightPartnerId(null);
      if (isDirectoryMode) {
        syncDirectoryParams({ group: next, cat: 'all', page: 1 });
        return;
      }
      setActiveGroup(next);
      if (mode === 'home_carousel') {
        viewportRef.current?.scrollTo({ left: 0, behavior: 'auto' });
        const label = next === 'all' ? 'all categories' : GROUP_LABELS[next].toLowerCase();
        setCarouselLiveStatus(`Filtered carousel to ${label}.`);
      }
    },
    [isDirectoryMode, syncDirectoryParams, mode]
  );

  const marqueeDurationSec = Math.max(24, Math.round(filteredAndSorted.length * 2.6));
  const useInfiniteMarquee = mode === 'home_carousel' && filteredAndSorted.length >= 3;

  // Manual Previous / Next step for both continuous CSS marquee & reduced-motion scroll track
  const stepCarousel = useCallback(
    (direction: 'prev' | 'next') => {
      const reduced = prefersReducedMotion();
      const track = marqueeTrackRef.current;
      const viewport = viewportRef.current;

      if (!reduced && useInfiniteMarquee && track && typeof track.getAnimations === 'function') {
        const anim = track.getAnimations()[0];
        if (anim && typeof anim.currentTime === 'number') {
          const durationMs = marqueeDurationSec * 1000;
          const stepMs = Math.max(2200, Math.round(durationMs / Math.max(filteredAndSorted.length, 4)) * 2);
          const delta = direction === 'next' ? stepMs : -stepMs;
          const nextTime = (((anim.currentTime + delta) % durationMs) + durationMs) % durationMs;
          anim.currentTime = nextTime;
          setCarouselLiveStatus(
            direction === 'next'
              ? 'Advanced carousel to next organizations.'
              : 'Moved carousel to previous organizations.'
          );
          return;
        }
      }

      if (viewport) {
        const stepPx = Math.max(260, Math.round(viewport.clientWidth * 0.7));
        const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        if (maxScroll <= 4) return;
        const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
        if (direction === 'next') {
          if (viewport.scrollLeft >= maxScroll - 12) viewport.scrollTo({ left: 0, behavior });
          else viewport.scrollBy({ left: stepPx, behavior });
          setCarouselLiveStatus('Advanced to next organizations.');
        } else {
          if (viewport.scrollLeft <= 12) viewport.scrollTo({ left: maxScroll, behavior });
          else viewport.scrollBy({ left: -stepPx, behavior });
          setCarouselLiveStatus('Moved to previous organizations.');
        }
      }
    },
    [useInfiniteMarquee, marqueeDurationSec, filteredAndSorted.length]
  );

  if (baseList.length === 0) return null;

  const hasClients = groupCounts.clients > 0;
  const hasMedia = groupCounts.media > 0;

  const defaultEyebrow =
    mode === 'home_carousel'
      ? 'Partnerships & Institutional Trust'
      : mode === 'home'
        ? hasClients
          ? 'Institutional Partners, Clients & Sponsors'
          : 'Institutional Partners & Sponsors'
        : mode === 'events'
          ? 'Convening Partners & Event Sponsors'
          : mode === 'event_detail'
            ? 'Event Partners & Institutional Alignment'
            : hasClients
              ? 'Partners, Clients, Sponsors & Media'
              : 'Institutional Partners & Sponsors';

  const defaultTitle =
    mode === 'home_carousel'
      ? hasMedia
        ? 'Partners, Clients, Sponsors & Media'
        : 'Partners, Clients & Corporate Sponsors'
      : mode === 'home'
        ? hasClients
          ? 'Trusted by Regulators, Corporate Clients & Event Sponsors'
          : 'Trusted by Regulators, Standard-Setters & Corporate Sponsors'
        : mode === 'events'
          ? 'Partners & Sponsors Supporting TSL Academy Convenings'
          : mode === 'event_detail'
            ? 'Partners, Sponsors & Institutional Backing'
            : hasClients
              ? 'Partners, Clients & Sponsors Directory'
              : 'Partners & Sponsors Directory';

  const defaultLede =
    mode === 'home_carousel' || mode === 'home'
      ? 'TSL Sustainability and TSL Academy collaborate with recognized global reporting standard-setters, national regulators, corporate clients, event sponsors, and Ghanaian press outlets to advance credible ESG adoption.'
      : mode === 'events'
        ? 'Explore the strategic partners, regulatory bodies, corporate sponsors, and media outlets supporting our IFRS S1/S2 technical workshops and executive ESG summits.'
        : 'Recognized institutional partners, corporate clients, event sponsors, and media outlets collaborating with TSL Sustainability and TSL Academy across advisory mandates, executive training, and national ESG summits.';

  // 1. Footer-Adjacent Continuous Infinite Marquee Homepage Carousel (mode="home_carousel")
  if (mode === 'home_carousel') {
    return (
      <>
        <section
          id={id}
          aria-roledescription="carousel"
          aria-label="Partners, clients, corporate sponsors, and media"
          className={`border-t border-slate-200 bg-white py-12 sm:py-16 ${className}`}
        >
          <Container>
            {/* Carousel Header & Directory Link */}
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-5 lg:flex-row lg:items-end">
              <div className="min-w-0 max-w-2xl">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  <Award className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{eyebrow || defaultEyebrow}</span>
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  {title || defaultTitle}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Filter by category or select any organization to view its profile and official
                  website.
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  to="/about#live-partners"
                  data-cta="home_carousel_full_directory"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  <span>Full Directory</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Classification Filter Pills + Accessible Pause/Play & Manual Controls */}
            <div className="mt-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div className="-mt-4">
                <GroupFilterBar
                  activeGroup={effectiveGroup}
                  onChange={handleGroupChange}
                  counts={groupCounts}
                  labels={GROUP_LABELS}
                  compact
                />
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsPaused((prev) => {
                      const next = !prev;
                      setCarouselLiveStatus(
                        next ? 'Carousel motion paused.' : 'Carousel motion resumed.'
                      );
                      return next;
                    });
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  {isPaused ? (
                    <>
                      <Play className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={2} aria-hidden="true" />
                      <span>Play</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={2} aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => stepCarousel('prev')}
                  aria-label="Previous organizations"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => stepCarousel('next')}
                  aria-label="Next organizations"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  <ChevronRight className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>

            <p className="visually-hidden" aria-live="polite">
              {carouselLiveStatus ||
                `Showing ${filteredAndSorted.length} ${
                  effectiveGroup === 'all'
                    ? 'organizations'
                    : GROUP_LABELS[effectiveGroup].toLowerCase()
                }.`}
            </p>
          </Container>

          {/* Continuous Infinite Marquee Viewport (overflow-x: clip + py-6 allows unclipped hover pop-up) */}
          <div className="mx-auto mt-2 max-w-[90rem] px-4 sm:px-6 lg:px-8">
            <div
              ref={viewportRef}
              role="region"
              aria-label={`${GROUP_LABELS[effectiveGroup]} continuous showcase`}
              className="tsl-partner-marquee-viewport"
            >
              <div
                key={`${effectiveGroup}-${filteredAndSorted.length}`}
                ref={marqueeTrackRef}
                data-marquee-active={useInfiniteMarquee ? 'true' : 'false'}
                data-paused={isPaused || spotlightIndex !== null ? 'true' : 'false'}
                style={
                  useInfiniteMarquee
                    ? ({ '--tsl-marquee-duration': `${marqueeDurationSec}s` } as React.CSSProperties)
                    : undefined
                }
                className="tsl-partner-marquee-track"
              >
                {/* Set 1 (Primary accessible sequence — read once by keyboard & screen readers) */}
                <div className="flex shrink-0 gap-4 pr-4">
                  {filteredAndSorted.map((partner) => (
                    <div
                      key={partner.id}
                      className="tsl-partner-carousel-slide w-[232px] sm:w-[252px]"
                    >
                      <PartnerCard partner={partner} onSelect={openSpotlightFor} carousel />
                    </div>
                  ))}
                </div>

                {/* Set 2 (Continuous visual duplicate for infinite marquee; hidden from AT & reduced-motion) */}
                {useInfiniteMarquee ? (
                  <div
                    aria-hidden="true"
                    className="tsl-partner-marquee-clone flex shrink-0 gap-4 pr-4"
                  >
                    {filteredAndSorted.map((partner) => (
                      <div
                        key={`clone-${partner.id}`}
                        className="tsl-partner-carousel-slide w-[232px] sm:w-[252px]"
                      >
                        <PartnerCard
                          partner={partner}
                          onSelect={openSpotlightFor}
                          carousel
                          inertClone
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <PartnerSpotlightDialog
          items={spotlightList}
          activeIndex={spotlightIndex}
          onSelectIndex={handleSpotlightSelectIndex}
          onClose={closeSpotlight}
        />
      </>
    );
  }

  // 2. Embedded mode for EventDetailPage main column
  if (embedded) {
    return (
      <>
        <Card tone="plain" padding="lg" className={className}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                <Handshake className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {eyebrow || defaultEyebrow}
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">{title || defaultTitle}</h2>
            </div>
            <Link
              to="/contact?tab=rfp"
              data-cta="event_detail_sponsor_inquiry"
              className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[#0C6460] underline-offset-4 hover:text-[#024526] hover:underline"
            >
              Become a Sponsor
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          <GroupFilterBar
            activeGroup={effectiveGroup}
            onChange={handleGroupChange}
            counts={groupCounts}
            compact
          />

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {filteredAndSorted.map((partner) => (
              <PartnerCard
                key={partner.id}
                partner={partner}
                onSelect={openSpotlightFor}
                compact
              />
            ))}
          </div>
        </Card>

        <PartnerSpotlightDialog
          items={spotlightList}
          activeIndex={spotlightIndex}
          onSelectIndex={handleSpotlightSelectIndex}
          onClose={closeSpotlight}
        />
      </>
    );
  }

  // 3. Compact home strip mode (retained for backwards compatibility if referenced)
  if (mode === 'home') {
    return (
      <>
        <section
          id={id}
          aria-labelledby="tsl-partners-home-heading"
          className={`border-b border-slate-200 bg-white py-10 sm:py-12 ${className}`}
        >
          <Container>
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-end">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  <Award className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  {eyebrow || defaultEyebrow}
                </p>
                <h2
                  id="tsl-partners-home-heading"
                  className="mt-1 text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
                >
                  {title || defaultTitle}
                </h2>
              </div>
              <Link
                to="/about#live-partners"
                data-cta="home_partners_view_directory"
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-[#0C6460] underline-offset-4 transition-colors hover:text-[#024526] hover:underline"
              >
                {hasClients ? 'View All Partners, Clients & Sponsors' : 'View All Partners & Sponsors'}
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>

            <GroupFilterBar
              activeGroup={effectiveGroup}
              onChange={handleGroupChange}
              counts={groupCounts}
              compact
              linkToAboutDirectory
            />

            <p className="visually-hidden" aria-live="polite">
              Showing {baseList.length} featured organizations out of {groupCounts.all} published directory entries.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {baseList.map((partner) => (
                <PartnerCard
                  key={partner.id}
                  partner={partner}
                  onSelect={openSpotlightFor}
                  compact
                />
              ))}
            </div>
          </Container>
        </section>

        <PartnerSpotlightDialog
          items={spotlightList}
          activeIndex={spotlightIndex}
          onSelectIndex={handleSpotlightSelectIndex}
          onClose={closeSpotlight}
        />
      </>
    );
  }

  // 4. Full searchable, filterable, paginated executive directory for AboutPage & EventsPage
  const directoryFilters: ListFilterConfig[] = [
    {
      key: 'category',
      label: 'Tier / Category',
      value: effectiveCategory,
      options: [
        { value: 'all', label: 'All Tiers' },
        ...availableCategories.map((cat) => ({
          value: cat,
          label: CATEGORY_META[cat].label,
        })),
      ],
      onChange: (nextCat) => syncDirectoryParams({ cat: nextCat, page: 1 }),
    },
  ];

  const directoryChips: ListActiveChip[] = [];
  if (effectiveGroup !== 'all') {
    directoryChips.push({
      key: 'group',
      label: `Group: ${DIRECTORY_GROUP_LABELS[effectiveGroup]}`,
      onRemove: () => syncDirectoryParams({ group: 'all', cat: 'all', page: 1 }),
    });
  }
  if (effectiveCategory !== 'all') {
    directoryChips.push({
      key: 'cat',
      label: `Category: ${CATEGORY_META[effectiveCategory as PartnerSponsorCategory]?.shortLabel ?? effectiveCategory}`,
      onRemove: () => syncDirectoryParams({ cat: 'all', page: 1 }),
    });
  }
  if (searchQuery.trim()) {
    directoryChips.push({
      key: 'q',
      label: `Search: “${searchQuery.trim()}”`,
      onRemove: () => syncDirectoryParams({ q: '', page: 1 }),
    });
  }
  if (sortBy !== 'featured') {
    const label = DIRECTORY_SORT_OPTIONS.find((o) => o.value === sortBy)?.label ?? sortBy;
    directoryChips.push({
      key: 'sort',
      label: `Sorted: ${label}`,
      onRemove: () => syncDirectoryParams({ sort: 'featured', page: 1 }),
    });
  }

  const directorySummary =
    filteredAndSorted.length === 0
      ? `0 matching organizations out of ${formatNumber(baseList.length)} published entries.`
      : `${formatNumber(filteredAndSorted.length)} ${
          filteredAndSorted.length === 1 ? 'organization' : 'organizations'
        }${effectiveGroup !== 'all' ? ` in ${DIRECTORY_GROUP_LABELS[effectiveGroup]}` : ''}${
          searchQuery.trim() ? ` matching “${searchQuery.trim()}”` : ''
        }.`;

  const scrollToDirectoryTop = () => {
    directoryTopRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <>
      <Section
        id={id}
        tone={mode === 'events' ? 'tint' : 'plain'}
        padding="md"
        border="bottom"
        container="default"
        className={`scroll-mt-24 ${className}`}
      >
        <div ref={directoryTopRef} className="scroll-mt-24">
          <SectionHeader
            eyebrow={eyebrow || defaultEyebrow}
            title={title || defaultTitle}
            lede={lede || defaultLede}
            action={
              <Link
                to="/contact?tab=rfp"
                data-cta={`partners_${mode}_sponsor_inquiry`}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0C6460] underline-offset-4 transition-colors hover:text-[#024526] hover:underline"
              >
                Partner or Sponsor With TSL
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            }
          />
        </div>

        <GroupFilterBar
          activeGroup={effectiveGroup}
          onChange={handleGroupChange}
          counts={groupCounts}
        />

        <ListControlsBar
          ariaLabel="Search, filter, and sort partners, clients, sponsors, and media"
          searchLabel="Search Organizations"
          searchPlaceholder="Search organization name, sector, or media channel…"
          searchValue={searchQuery}
          onSearchChange={(val) => syncDirectoryParams({ q: val, page: 1 })}
          filters={directoryFilters}
          sortLabel="Sort by"
          sortValue={sortBy}
          sortOptions={DIRECTORY_SORT_OPTIONS}
          onSortChange={(val) => syncDirectoryParams({ sort: parseDirectorySort(val), page: 1 })}
          activeChips={directoryChips}
          onClearAll={
            directoryChips.length > 0
              ? () =>
                  syncDirectoryParams({
                    group: 'all',
                    q: '',
                    cat: 'all',
                    sort: 'featured',
                    page: 1,
                  })
              : undefined
          }
          summaryText={directorySummary}
          className="mt-5"
        />

        <p className="mt-3 text-xs text-slate-600">
          Select any organization to view its full logo and partnership details.
        </p>

        {filteredAndSorted.length === 0 ? (
          <div className="mt-7">
            <EmptyState
              title="No organizations matched your filter"
              description="Reset your search or category filter to view all published partners, corporate clients, sponsors, and media outlets."
              actionLabel="Reset Directory Filters"
              onAction={() =>
                syncDirectoryParams({
                  group: 'all',
                  q: '',
                  cat: 'all',
                  sort: 'featured',
                  page: 1,
                })
              }
            />
          </div>
        ) : (
          <>
            <div className="mt-7 space-y-8">
              {groupedByTier.map((tier) => (
                <div key={tier.category}>
                  <div className="mb-4 flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                    <Building2 className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    <h3 className="text-sm font-bold tracking-[0.08em] text-[#024526] uppercase">
                      {tier.label}
                    </h3>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                      {tier.items.length}
                    </span>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {tier.items.map((partner) => (
                      <PartnerCard
                        key={partner.id}
                        partner={partner}
                        onSelect={openSpotlightFor}
                        headingLevel="h4"
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <Pagination
              page={safePage}
              totalPages={totalPages}
              totalItems={filteredAndSorted.length}
              pageSize={pageSize}
              pageSizeOptions={DIRECTORY_PAGE_SIZES}
              itemLabel={filteredAndSorted.length === 1 ? 'organization' : 'organizations'}
              alwaysShowSummary
              onPageChange={(nextPage) => {
                syncDirectoryParams({ page: nextPage });
                scrollToDirectoryTop();
              }}
              onPageSizeChange={(nextSize) => {
                syncDirectoryParams({ perPage: nextSize, page: 1 });
                scrollToDirectoryTop();
              }}
              className="mt-8"
            />
          </>
        )}
      </Section>

      <PartnerSpotlightDialog
        items={spotlightList}
        activeIndex={spotlightIndex}
        onSelectIndex={handleSpotlightSelectIndex}
        onClose={closeSpotlight}
      />
    </>
  );
}

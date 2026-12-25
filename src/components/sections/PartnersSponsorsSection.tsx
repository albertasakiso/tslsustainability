import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Award, Building2, ExternalLink, Handshake } from 'lucide-react';
import { useCms, type PartnerSponsorRow } from '../../context/CmsContext';
import type { PartnerSponsorCategory } from '../../lib/database.types';
import { safeCmsHref } from '../../lib/cmsSafety';
import { Badge, Card, Container, Section, SectionHeader, type BadgeTone } from '../ui';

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

type RelationshipGroup = 'all' | 'partners' | 'clients' | 'sponsors';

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
    shortLabel: 'Media Partner',
    tone: 'slate',
    group: 'partners',
  },
};

const GROUP_LABELS: Record<RelationshipGroup, string> = {
  all: 'All',
  partners: 'Partners',
  clients: 'Clients',
  sponsors: 'Sponsors',
};

function parseRelationshipGroup(raw: string | null): RelationshipGroup {
  if (raw === 'partners' || raw === 'clients' || raw === 'sponsors') return raw;
  return 'all';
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

function PartnerCard({
  partner,
  compact = false,
  headingLevel = 'h3',
}: {
  partner: PartnerSponsorRow;
  compact?: boolean;
  headingLevel?: 'h3' | 'h4';
}) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const meta = CATEGORY_META[partner.category] ?? {
    label: 'Institutional Partner',
    shortLabel: 'Partner',
    tone: 'slate' as BadgeTone,
    group: 'partners' as const,
  };
  const safeHref = safeCmsHref(partner.website_url, null);
  const isExternal = Boolean(safeHref && /^https?:\/\//i.test(safeHref));
  const showLogo = Boolean(partner.logo_url && failedLogoUrl !== partner.logo_url);
  const HeadingTag = headingLevel;

  const inner = (
    <div
      className={`group flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white transition-[border-color,box-shadow] duration-200 ${
        safeHref ? 'hover:border-[#0C6460]/50 hover:shadow-[var(--shadow-sm)]' : ''
      } ${compact ? 'p-4' : 'p-5'}`}
    >
      <div>
        {/* Executive Clean White Logo Stage (object-contain, zero cropping) */}
        <div
          className={`flex w-full items-center justify-center rounded-xl border ${
            showLogo
              ? 'border-slate-200/80 bg-white'
              : 'border-[#0C6460]/15 bg-[#EFFDFC]/55'
          } ${compact ? 'mb-3 h-20 p-3' : 'mb-4 h-24 p-3.5'}`}
        >
          {showLogo && partner.logo_url ? (
            <img
              src={partner.logo_url}
              alt={`${partner.name} logo`}
              loading="lazy"
              decoding="async"
              onError={() => setFailedLogoUrl(partner.logo_url ?? null)}
              className="h-auto max-h-full w-auto max-w-full object-contain"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-12 min-w-12 items-center justify-center rounded-xl border border-[#0C6460]/20 bg-white px-3 font-display text-sm font-extrabold tracking-wider text-[#024526] shadow-2xs"
            >
              {getInitials(partner.name)}
            </div>
          )}
        </div>

        <div className="mb-2 flex items-center justify-between gap-2">
          <Badge label={meta.shortLabel} tone={meta.tone} />
        </div>

        <HeadingTag
          className={`font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] ${
            compact ? 'text-sm leading-snug' : 'text-base leading-snug'
          }`}
        >
          {partner.name}
        </HeadingTag>

        {!compact && partner.description ? (
          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
            {partner.description}
          </p>
        ) : null}
      </div>

      {safeHref ? (
        <div className="mt-3.5 flex items-center gap-1.5 border-t border-slate-100 pt-2.5 text-xs font-semibold text-[#0C6460] group-hover:text-[#024526]">
          <span>{isExternal ? 'Visit Website' : 'View Profile'}</span>
          {isExternal ? (
            <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
        </div>
      ) : null}
    </div>
  );

  if (!safeHref) return inner;

  if (isExternal) {
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        data-cta={`partner_visit_${partner.slug}`}
        aria-label={`Visit ${partner.name} website (opens in a new tab)`}
        className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C6460]"
      >
        {inner}
      </a>
    );
  }

  return (
    <Link
      to={safeHref}
      data-cta={`partner_visit_${partner.slug}`}
      className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C6460]"
    >
      {inner}
    </Link>
  );
}

function GroupFilterBar({
  activeGroup,
  onChange,
  counts,
  compact = false,
  linkToAboutDirectory = false,
}: {
  activeGroup: RelationshipGroup;
  onChange: (next: RelationshipGroup) => void;
  counts: Record<RelationshipGroup, number>;
  compact?: boolean;
  linkToAboutDirectory?: boolean;
}) {
  const pills: RelationshipGroup[] = ['all', 'partners', 'clients', 'sponsors'].filter(
    (g): g is RelationshipGroup => g === 'all' || counts[g as RelationshipGroup] > 0
  );

  // Only render filter pills when at least 2 distinct non-empty groups exist and there are enough entries
  if (pills.length < 3 || counts.all < 4) return null;

  return (
    <div
      role="group"
      aria-label="Filter organizations by relationship type"
      className={`flex flex-wrap items-center gap-2 ${compact ? 'mt-5' : 'mt-6'}`}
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
              <span>{GROUP_LABELS[key]}</span>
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
            <span>{GROUP_LABELS[key]}</span>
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
  mode?: 'home' | 'full' | 'events' | 'event_detail';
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

const MAX_HOME_CURATED_PARTNERS = 12;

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
  const [activeGroup, setActiveGroup] = useState<RelationshipGroup>(() =>
    mode === 'full' ? parseRelationshipGroup(searchParams.get('group')) : 'all'
  );

  // Honor ?group= URL parameter when navigating via homepage deep-linked category pills onto /about
  useEffect(() => {
    if (mode !== 'full') return;
    const urlGroup = parseRelationshipGroup(searchParams.get('group'));
    setActiveGroup(urlGroup);
  }, [mode, searchParams]);

  const handleGroupChange = (next: RelationshipGroup) => {
    setActiveGroup(next);
    if (mode === 'full') {
      const params = new URLSearchParams(searchParams);
      if (next === 'all') {
        params.delete('group');
      } else {
        params.set('group', next);
      }
      setSearchParams(params, { replace: true });
    }
  };

  const publishedAll = useMemo(
    () => source.filter((p) => p.is_published !== false),
    [source]
  );

  const baseList = useMemo(() => {
    if (mode === 'home') {
      // Curate a clean homepage strip (12 entries max), prioritizing uploaded logos & featured entries
      const pool = publishedAll.filter((p) => p.featured_on_home);
      const candidates = pool.length > 0 ? pool : publishedAll.filter((p) => !p.event_id);
      return [...candidates]
        .sort((a, b) => {
          const aHasLogo = Boolean(a.logo_url && a.logo_url.trim().length > 0) ? 1 : 0;
          const bHasLogo = Boolean(b.logo_url && b.logo_url.trim().length > 0) ? 1 : 0;
          if (bHasLogo !== aHasLogo) return bHasLogo - aHasLogo;
          return (a.display_order ?? 999) - (b.display_order ?? 999) || a.name.localeCompare(b.name);
        })
        .slice(0, MAX_HOME_CURATED_PARTNERS);
    }
    if (mode === 'event_detail' && eventId) {
      const eventSpecific = publishedAll.filter((p) => p.event_id === eventId);
      const globalInstitutional = publishedAll.filter(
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
      return merged;
    }
    if (mode === 'events') {
      return publishedAll;
    }
    // mode === 'full' (About page)
    return publishedAll;
  }, [publishedAll, mode, eventId]);

  const groupCounts = useMemo<Record<RelationshipGroup, number>>(() => {
    const countSource = mode === 'home' ? publishedAll : baseList;
    const counts: Record<RelationshipGroup, number> = {
      all: countSource.length,
      partners: 0,
      clients: 0,
      sponsors: 0,
    };
    for (const item of countSource) {
      counts[getRelationshipGroup(item.category)] += 1;
    }
    return counts;
  }, [mode, publishedAll, baseList]);

  const effectiveGroup: RelationshipGroup =
    activeGroup !== 'all' && groupCounts[activeGroup] === 0 ? 'all' : activeGroup;

  const filtered = useMemo(() => {
    if (effectiveGroup === 'all') return baseList;
    return baseList.filter((item) => getRelationshipGroup(item.category) === effectiveGroup);
  }, [baseList, effectiveGroup]);

  const groupedByTier = useMemo(() => {
    const buckets: {
      category: PartnerSponsorCategory;
      label: string;
      items: PartnerSponsorRow[];
    }[] = [];

    for (const cat of CATEGORY_ORDER) {
      const matches = filtered.filter((p) => p.category === cat);
      if (matches.length > 0) {
        buckets.push({
          category: cat,
          label: CATEGORY_META[cat].label,
          items: matches,
        });
      }
    }
    return buckets;
  }, [filtered]);

  if (baseList.length === 0) return null;

  const hasClients = groupCounts.clients > 0;

  const defaultEyebrow =
    mode === 'home'
      ? hasClients
        ? 'Institutional Partners, Clients & Sponsors'
        : 'Accredited Ecosystem & Institutional Partners'
      : mode === 'events'
        ? 'Convening Partners & Event Sponsors'
        : mode === 'event_detail'
          ? 'Event Partners & Institutional Alignment'
          : hasClients
            ? 'Verified Partners, Clients & Sponsors'
            : 'Verified Institutional Partners & Sponsors';

  const defaultTitle =
    mode === 'home'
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
    mode === 'home'
      ? 'TSL Sustainability and TSL Academy collaborate with recognized global reporting standard-setters, national regulators, corporate clients, and event sponsors to advance credible ESG adoption in Ghana.'
      : mode === 'events'
        ? 'Explore the strategic partners, regulatory bodies, and corporate sponsors backing our IFRS S1/S2 technical workshops and executive ESG summits.'
        : 'Recognized institutional partners, corporate clients, and event sponsors collaborating with TSL Sustainability and TSL Academy across advisory mandates, executive training, and national ESG summits.';

  // Embedded mode for EventDetailPage main column
  if (embedded) {
    return (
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
          onChange={setActiveGroup}
          counts={groupCounts}
          compact
        />

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {filtered.map((partner) => (
            <PartnerCard key={partner.id} partner={partner} compact />
          ))}
        </div>
      </Card>
    );
  }

  // Home compact featured band
  if (mode === 'home') {
    return (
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
              <PartnerCard key={partner.id} partner={partner} compact />
            ))}
          </div>
        </Container>
      </section>
    );
  }

  // Full tier-grouped showcase for AboutPage & EventsPage
  return (
    <Section
      id={id}
      tone={mode === 'events' ? 'tint' : 'plain'}
      padding="md"
      border="bottom"
      container="default"
      className={`scroll-mt-24 ${className}`}
    >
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

      <GroupFilterBar
        activeGroup={effectiveGroup}
        onChange={handleGroupChange}
        counts={groupCounts}
      />

      <p className="visually-hidden" aria-live="polite">
        Showing {filtered.length} {effectiveGroup === 'all' ? 'organizations' : GROUP_LABELS[effectiveGroup].toLowerCase()}.
      </p>

      <div className="mt-8 space-y-8">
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
                <PartnerCard key={partner.id} partner={partner} headingLevel="h4" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

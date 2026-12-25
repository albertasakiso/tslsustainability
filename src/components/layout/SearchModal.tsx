import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  Calendar,
  Compass,
  FileText,
  Globe,
  GraduationCap,
  Images,
  Loader2,
  Mail,
  Search,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { formatNumber } from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

type SearchScopeKey =
  | 'all'
  | 'services'
  | 'academy'
  | 'events'
  | 'partners'
  | 'insights'
  | 'team_gallery'
  | 'careers_pages';

interface UnifiedSearchResult {
  entity_type: string;
  scope: Exclude<SearchScopeKey, 'all'>;
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  category: string | null;
  url_path: string;
  cover_image_url: string | null;
  is_logo_thumb?: boolean;
  score: number;
}

const SCOPE_CHIPS: { key: SearchScopeKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'services', label: 'Services' },
  { key: 'academy', label: 'Academy' },
  { key: 'events', label: 'Events' },
  { key: 'partners', label: 'Partners & Media' },
  { key: 'insights', label: 'Insights & Newsletters' },
  { key: 'team_gallery', label: 'Team & Gallery' },
  { key: 'careers_pages', label: 'Careers & Pages' },
];

const ENTITY_META: Record<
  string,
  { label: string; scope: Exclude<SearchScopeKey, 'all'>; icon: typeof Compass }
> = {
  service: { label: 'Service', scope: 'services', icon: Compass },
  academy_program: { label: 'TSL Academy', scope: 'academy', icon: GraduationCap },
  event: { label: 'Event', scope: 'events', icon: Calendar },
  partner: { label: 'Partner / Client', scope: 'partners', icon: Building2 },
  media_partner: { label: 'Media & Press', scope: 'partners', icon: Tv },
  news_article: { label: 'Insight', scope: 'insights', icon: FileText },
  newsletter: { label: 'Newsletter', scope: 'insights', icon: Mail },
  team_member: { label: 'Team', scope: 'team_gallery', icon: Users },
  gallery: { label: 'Gallery', scope: 'team_gallery', icon: Images },
  career: { label: 'Career', scope: 'careers_pages', icon: Briefcase },
  page_section: { label: 'Page Section', scope: 'careers_pages', icon: Globe },
  page_tool: { label: 'Portal & Tool', scope: 'careers_pages', icon: Globe },
};

interface StaticToolEntry {
  id: string;
  title: string;
  category: string;
  summary: string;
  url_path: string;
  keywords: string;
}

const FUNCTIONAL_PAGES_AND_TOOLS: StaticToolEntry[] = [
  {
    id: 'tool-my-pass',
    title: 'My Pass, Receipts & Course Evaluation Portal',
    category: 'Delegate Portal',
    summary:
      'Retrieve your event QR pass, 6-digit venue check-in PIN, A4 invoice & receipt, issued certificates, and post-event course evaluation survey.',
    url_path: '/my-pass',
    keywords: 'my pass ticket qr code pin receipt invoice certificate download evaluation nps survey delegate portal',
  },
  {
    id: 'tool-payment-dispute',
    title: 'Report a Payment Challenge & Refund Policy',
    category: 'Finance Support',
    summary:
      'Submit a payment inquiry or refund request (deducted not reflected, duplicate charge, bank transfer), review TSL refund terms, or check a PC-TSL case number.',
    url_path: '/my-pass?tab=dispute',
    keywords: 'payment challenge dispute refund paystack momo bank transfer deducted not reflected duplicate charge case status pc-tsl',
  },
  {
    id: 'tool-verify-cert',
    title: 'Public Certificate Registry & Credential Check',
    category: 'TSL Academy',
    summary:
      'Check the authenticity of a TSL Academy certificate by certificate code or QR scan and download official credential statements.',
    url_path: '/verify',
    keywords: 'certificate check credential registry qr scan cpd hours academy authenticity',
  },
  {
    id: 'tool-ifrs-checker',
    title: 'Ghana ICAG IFRS S1 & S2 Readiness Checker',
    category: 'Interactive Diagnostic',
    summary:
      '2-minute compliance self-assessment determining your statutory ICAG wave (1 Jan 2027 SPIE vs. 2028 OMA), Year-2 ISSA 5000 limited assurance deadline, and priority actions.',
    url_path: '/esg#readiness-checker',
    keywords: 'ifrs s1 s2 readiness checker icag ghana spie 2027 oma 2028 issa 5000 limited assurance diagnostic self assessment',
  },
  {
    id: 'tool-newsletters',
    title: 'Company Newsletters & Regulatory Briefings Archive',
    category: 'Briefings Archive',
    summary:
      'Browse, read, print, and download published TSL Sustainability company newsletters, regulatory alerts, and TSL Academy digests.',
    url_path: '/newsletters',
    keywords: 'newsletters briefing archive regulatory alert monthly briefing academy digest pdf tsl-nl subscribe',
  },
  {
    id: 'tool-contact-rfp',
    title: 'Contact Accra Office & Request Advisory Proposal (RFP)',
    category: 'Accra Advisory Desk',
    summary:
      'Reach TSL Sustainability headquarters in Teshie Nungua Estates, Accra, view GhanaPostGPS address, or submit an advisory or in-house training proposal request.',
    url_path: '/contact?tab=rfp',
    keywords: 'contact accra office address ghanapostgps gps phone email proposal rfp in-house training quote',
  },
  {
    id: 'tool-in-the-media',
    title: 'In the Media — Press & Broadcast Coverage',
    category: 'Media & Press',
    summary:
      'Ghanaian television, radio, print, and digital media coverage of the Africa Global ESG & Sustainability Reporting Summit.',
    url_path: '/about#in-the-media',
    keywords: 'media press broadcast television radio print digital daily graphic gbc metro tv joy news ghanaweb citi fm',
  },
  {
    id: 'tool-partners-directory',
    title: 'Partners, Clients, Corporate Sponsors & Media Directory',
    category: 'Institutional Network',
    summary:
      'Browse regulatory partners, corporate clients, summit sponsors, and press partners collaborating with TSL Sustainability and TSL Academy.',
    url_path: '/about#live-partners',
    keywords: 'partners clients sponsors regulatory standard setters directory logos',
  },
  {
    id: 'tool-privacy',
    title: 'Data Protection & Privacy Policy (Ghana Act 843)',
    category: 'Governance & Legal',
    summary:
      'How TSL Sustainability Ltd. collects, safeguards, and processes personal and delegate information under the Ghana Data Protection Act, 2012 (Act 843).',
    url_path: '/privacy',
    keywords: 'privacy policy data protection act 843 gdpr consent personal data',
  },
  {
    id: 'tool-cookies',
    title: 'Cookie Policy & Consent Preferences',
    category: 'Governance & Legal',
    summary:
      'Details on essential cookies, optional analytics consent, and managing privacy preferences on tslsustainability.com.',
    url_path: '/cookies',
    keywords: 'cookies consent policy analytics preferences',
  },
  {
    id: 'tool-accessibility',
    title: 'Accessibility Statement (WCAG 2.2 AA)',
    category: 'Governance & Legal',
    summary:
      'TSL Sustainability’s WCAG 2.2 AA accessibility commitment, keyboard navigation support, and accessibility feedback desk.',
    url_path: '/accessibility',
    keywords: 'accessibility wcag 2.2 aa screen reader keyboard contrast feedback',
  },
  {
    id: 'tool-terms',
    title: 'Terms of Use & Event Registration Conditions',
    category: 'Governance & Legal',
    summary:
      'Website terms of use, intellectual property notices, delegate substitution terms, and event participation conditions.',
    url_path: '/terms',
    keywords: 'terms of use conditions legal refund substitution policy',
  },
];

const SUGGESTED_QUERIES = [
  'IFRS S1',
  'Scope 1 & 2',
  'PwC',
  'Joy News',
  'Newsletter',
  'My Pass',
];

function scoreTextMatch(queryLower: string, tokens: string[], primary: string, secondary: string): number {
  const pLower = primary.toLowerCase();
  const sLower = secondary.toLowerCase();
  const combined = `${pLower} ${sLower}`;

  if (pLower === queryLower) return 120;
  if (pLower.startsWith(queryLower)) return 98;
  if (pLower.includes(queryLower)) return 86;
  if (sLower.includes(queryLower)) return 64;

  if (tokens.length > 1 && tokens.every((tok) => combined.includes(tok))) {
    const primaryHits = tokens.filter((tok) => pLower.includes(tok)).length;
    return 48 + primaryHits * 10;
  }
  return 0;
}

function mapCmsPageSlugToUrl(pageSlug: string): string {
  const clean = pageSlug.trim().toLowerCase();
  switch (clean) {
    case 'home':
      return '/';
    case 'about':
      return '/about';
    case 'esg':
      return '/esg';
    case 'academy':
      return '/academy';
    case 'services':
      return '/services';
    case 'events':
      return '/events';
    case 'contact':
      return '/contact';
    case 'insights':
    case 'news':
      return '/insights';
    case 'gallery':
      return '/gallery';
    case 'careers':
      return '/careers';
    default:
      return '/';
  }
}

function normalizeUrlPath(entityType: string, slug: string, rawPath: string): string {
  if (entityType === 'partner' || entityType === 'media_partner') {
    return slug ? `/about?partner=${encodeURIComponent(slug)}#live-partners` : '/about#live-partners';
  }
  if (entityType === 'team_member') {
    return '/about#team';
  }
  if (entityType === 'newsletter') {
    return slug ? `/newsletters?issue=${encodeURIComponent(slug)}` : '/newsletters';
  }
  if (rawPath.startsWith('/news/')) {
    return rawPath.replace('/news/', '/insights/');
  }
  return rawPath || '/';
}

function getPartnerCategoryLabel(category: string): string {
  switch (category) {
    case 'strategic_partner':
      return 'Strategic Partner';
    case 'regulatory_partner':
      return 'Regulatory Partner';
    case 'training_partner':
      return 'Training Partner';
    case 'client':
      return 'Corporate Client';
    case 'platinum_sponsor':
      return 'Platinum Sponsor';
    case 'gold_sponsor':
      return 'Gold Sponsor';
    case 'silver_sponsor':
      return 'Silver Sponsor';
    case 'institutional_sponsor':
      return 'Institutional Sponsor';
    case 'media_partner':
      return 'Media & Press';
    default:
      return 'Partner';
  }
}

export function SearchModal() {
  const {
    searchOpen,
    searchInitialQuery,
    closeSearch,
    services,
    programs,
    events,
    articles,
    newsletters,
    partnersSponsors,
    teamMembers,
    albums,
    media,
    careers,
    sections,
    settings,
  } = useCms();
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const headingId = useId();
  const inputId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [activeScope, setActiveScope] = useState<SearchScopeKey>('all');
  const [rpcResults, setRpcResults] = useState<UnifiedSearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loadingRpc, setLoadingRpc] = useState(false);
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [hasSearchedRpc, setHasSearchedRpc] = useState(false);

  useModalDialog(dialogRef, searchOpen, closeSearch, { lightDismiss: true });

  useEffect(() => {
    if (searchOpen) {
      setQuery(searchInitialQuery);
      setActiveScope('all');
      setActiveIndex(-1);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [searchOpen, searchInitialQuery]);

  // Fast client-side lookup across all CmsContext collections + functional portals
  const clientResults = useMemo<UnifiedSearchResult[]>(() => {
    const trimmed = query.trim();
    if (!searchOpen || trimmed.length < 2) return [];
    const qLower = trimmed.toLowerCase();
    const tokens = qLower.split(/\s+/).filter((t) => t.length >= 2);
    const out: UnifiedSearchResult[] = [];

    // 1. Advisory Services
    for (const s of services) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        s.title,
        `${s.category ?? ''} ${s.summary ?? ''} ${s.standard_framework ?? ''} ${s.target_audience ?? ''}`
      );
      if (score > 0) {
        out.push({
          entity_type: 'service',
          scope: 'services',
          id: s.id,
          slug: s.slug,
          title: s.title,
          subtitle: s.standard_framework,
          summary: s.summary,
          category: s.category || 'ESG Advisory',
          url_path: `/services/${s.slug}`,
          cover_image_url: s.cover_image_url,
          score: score + 6,
        });
      }
    }

    // 2. TSL Academy Programs
    for (const p of programs) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        `${p.title} ${p.code ?? ''}`,
        `${p.subtitle ?? ''} ${p.summary ?? ''} ${p.category ?? ''} ${p.target_audience ?? ''} ${p.cpd_credits ?? ''}`
      );
      if (score > 0) {
        out.push({
          entity_type: 'academy_program',
          scope: 'academy',
          id: p.id,
          slug: p.slug,
          title: p.title,
          subtitle: p.code || p.duration_label,
          summary: p.summary,
          category: p.category || 'TSL Academy',
          url_path: `/academy/${p.slug}`,
          cover_image_url: p.cover_image_url,
          score: score + 6,
        });
      }
    }

    // 3. Events & Workshops
    for (const ev of events) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        ev.title,
        `${ev.subtitle ?? ''} ${ev.summary ?? ''} ${ev.location_name ?? ''} ${ev.category ?? ''} ${ev.delivery_mode}`
      );
      if (score > 0) {
        out.push({
          entity_type: 'event',
          scope: 'events',
          id: ev.id,
          slug: ev.slug,
          title: ev.title,
          subtitle: ev.location_name,
          summary: ev.summary,
          category: ev.category || 'Event',
          url_path: `/events/${ev.slug}`,
          cover_image_url: ev.cover_image_url,
          score: score + 5,
        });
      }
    }

    // 4. Partners, Clients, Corporate Sponsors & Media / Press
    for (const partner of partnersSponsors) {
      if (partner.is_published === false) continue;
      const isMedia = partner.category === 'media_partner';
      const catLabel = getPartnerCategoryLabel(partner.category);
      const score = scoreTextMatch(
        qLower,
        tokens,
        partner.name,
        `${partner.description ?? ''} ${partner.media_channel ?? ''} ${catLabel} ${partner.slug} ${isMedia ? 'media press broadcast tv radio print digital' : 'partner client sponsor'}`
      );
      if (score > 0) {
        out.push({
          entity_type: isMedia ? 'media_partner' : 'partner',
          scope: 'partners',
          id: partner.id,
          slug: partner.slug,
          title: partner.name,
          subtitle: partner.media_channel,
          summary: partner.description,
          category: partner.media_channel ? `${catLabel} · ${partner.media_channel}` : catLabel,
          url_path: `/about?partner=${encodeURIComponent(partner.slug)}#live-partners`,
          cover_image_url: partner.logo_url,
          is_logo_thumb: true,
          score: score + 8,
        });
      }
    }

    // 5. News & Technical Memos
    for (const art of articles) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        art.title,
        `${art.excerpt ?? ''} ${art.category ?? ''} ${art.author_name ?? ''} ${(art.tags ?? []).join(' ')}`
      );
      if (score > 0) {
        out.push({
          entity_type: 'news_article',
          scope: 'insights',
          id: art.id,
          slug: art.slug,
          title: art.title,
          subtitle: art.author_name,
          summary: art.excerpt,
          category: art.category || 'Technical Memo',
          url_path: `/insights/${art.slug}`,
          cover_image_url: art.cover_image_url,
          score: score + 4,
        });
      }
    }

    // 6. Company Newsletters
    for (const nl of newsletters) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        `${nl.title} ${nl.issue_number}`,
        `${nl.subtitle ?? ''} ${nl.summary ?? ''} ${nl.edition_type} ${nl.content_markdown ?? ''} newsletter briefing`
      );
      if (score > 0) {
        out.push({
          entity_type: 'newsletter',
          scope: 'insights',
          id: nl.id,
          slug: nl.slug,
          title: nl.title,
          subtitle: nl.issue_number,
          summary: nl.summary || nl.subtitle,
          category: `${nl.issue_number} · Newsletter`,
          url_path: `/newsletters?issue=${encodeURIComponent(nl.slug)}`,
          cover_image_url: nl.cover_image_url,
          score: score + 6,
        });
      }
    }

    // 7. Leadership & Specialist Team Members
    for (const tm of teamMembers) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        tm.full_name,
        `${tm.role_title} ${tm.department ?? ''} ${tm.bio ?? ''} ${tm.credentials ?? ''} leadership team`
      );
      if (score > 0) {
        out.push({
          entity_type: 'team_member',
          scope: 'team_gallery',
          id: tm.id,
          slug: tm.slug,
          title: tm.full_name,
          subtitle: tm.role_title,
          summary: tm.bio || tm.role_title,
          category: tm.role_title,
          url_path: '/about#team',
          cover_image_url: tm.photo_url,
          score: score + 5,
        });
      }
    }

    // 8. Gallery Albums & Media
    const albumById = new Map(albums.map((a) => [a.id, a]));
    for (const album of albums) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        album.title,
        `${album.description ?? ''} ${album.location ?? ''} ${album.category ?? ''} gallery photos`
      );
      if (score > 0) {
        out.push({
          entity_type: 'gallery',
          scope: 'team_gallery',
          id: `album-${album.id}`,
          slug: album.slug,
          title: album.title,
          subtitle: album.location,
          summary: album.description,
          category: album.category || 'Photo Album',
          url_path: `/gallery/${album.slug}`,
          cover_image_url: album.cover_image_url,
          score: score + 2,
        });
      }
    }
    for (const photo of media) {
      const album = albumById.get(photo.album_id);
      const score = scoreTextMatch(
        qLower,
        tokens,
        photo.title || photo.alt_text || 'Gallery Photograph',
        `${photo.caption ?? ''} ${(photo.tags ?? []).join(' ')} ${album?.title ?? ''}`
      );
      if (score > 0) {
        out.push({
          entity_type: 'gallery',
          scope: 'team_gallery',
          id: `photo-${photo.id}`,
          slug: album?.slug || photo.id,
          title: photo.title || album?.title || 'Event Photograph',
          subtitle: album?.title ?? null,
          summary: photo.caption || photo.alt_text,
          category: album?.title ? `Gallery · ${album.title}` : 'Event Gallery',
          url_path: `/gallery?q=${encodeURIComponent(photo.title || trimmed)}`,
          cover_image_url: photo.image_url,
          score,
        });
      }
    }

    // 9. Career Openings
    for (const role of careers) {
      const score = scoreTextMatch(
        qLower,
        tokens,
        role.title,
        `${role.department ?? ''} ${role.location ?? ''} ${role.employment_type ?? ''} ${role.summary ?? ''} career job vacancy`
      );
      if (score > 0) {
        out.push({
          entity_type: 'career',
          scope: 'careers_pages',
          id: role.id,
          slug: role.slug,
          title: role.title,
          subtitle: role.location,
          summary: role.summary,
          category: role.department || 'Careers',
          url_path: `/careers?role=${encodeURIComponent(role.slug)}`,
          cover_image_url: null,
          score: score + 4,
        });
      }
    }

    // 10. CMS Page Sections & Contact / GPS Details
    for (const sec of sections) {
      const heading = sec.title || sec.eyebrow;
      if (!heading) continue;
      const score = scoreTextMatch(
        qLower,
        tokens,
        heading,
        `${sec.subtitle ?? ''} ${sec.body ?? ''} ${sec.page_slug}`
      );
      if (score > 0) {
        out.push({
          entity_type: 'page_section',
          scope: 'careers_pages',
          id: sec.id,
          slug: `${sec.page_slug}-${sec.section_key}`,
          title: heading,
          subtitle: sec.eyebrow,
          summary: sec.subtitle || sec.body?.slice(0, 180) || null,
          category: `Page · ${sec.page_slug.toUpperCase()}`,
          url_path: mapCmsPageSlugToUrl(sec.page_slug),
          cover_image_url: null,
          score: score - 12,
        });
      }
    }

    // Functional Pages, Portals & Site Contact Metadata (including GhanaPostGPS)
    const gpsExtra = settings.ghana_post_gps ? ` ${settings.ghana_post_gps}` : '';
    for (const tool of FUNCTIONAL_PAGES_AND_TOOLS) {
      const extra = tool.id === 'tool-contact-rfp' ? `${gpsExtra} ${settings.address ?? ''}` : '';
      const score = scoreTextMatch(
        qLower,
        tokens,
        tool.title,
        `${tool.summary} ${tool.keywords}${extra}`
      );
      if (score > 0) {
        out.push({
          entity_type: 'page_tool',
          scope: 'careers_pages',
          id: tool.id,
          slug: tool.id,
          title: tool.title,
          subtitle: null,
          summary: tool.summary,
          category: tool.category,
          url_path: tool.url_path,
          cover_image_url: null,
          score: score + 3,
        });
      }
    }

    return out;
  }, [
    query,
    searchOpen,
    services,
    programs,
    events,
    articles,
    newsletters,
    partnersSponsors,
    teamMembers,
    albums,
    media,
    careers,
    sections,
    settings.ghana_post_gps,
    settings.address,
  ]);

  // Live 10-scope Supabase RPC search (`search_tsl_content`) merged with client results
  useEffect(() => {
    const trimmed = query.trim();
    if (!searchOpen || trimmed.length < 2) {
      setRpcResults([]);
      setHasSearchedRpc(false);
      setRpcError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoadingRpc(true);
      setRpcError(null);
      try {
        if (!isSupabaseConfigured) {
          setRpcResults([]);
          setHasSearchedRpc(true);
          return;
        }
        const { data, error: rpcErr } = await supabase.rpc('search_tsl_content', {
          query_text: trimmed,
          max_results: 25,
        });
        if (cancelled) return;
        if (rpcErr) {
          // Keep instant client results smoothly even if RPC fails
          setRpcError(null);
          setRpcResults([]);
        } else {
          const partnerBySlug = new Map(
            partnersSponsors.map((p) => [p.slug.toLowerCase(), p])
          );
          const mapped: UnifiedSearchResult[] = (data ?? []).map((item) => {
            const rawType = item.entity_type;
            const matchedPartner =
              rawType === 'partner' || rawType === 'media_partner'
                ? partnerBySlug.get(item.slug.toLowerCase())
                : undefined;
            const entityType =
              matchedPartner?.category === 'media_partner' ? 'media_partner' : rawType;
            const meta = ENTITY_META[entityType] ?? ENTITY_META.page_section;
            const urlPath = normalizeUrlPath(entityType, item.slug, item.url_path);
            return {
              entity_type: entityType,
              scope: meta.scope,
              id: item.id,
              slug: item.slug,
              title: item.title,
              subtitle: item.subtitle,
              summary: item.summary,
              category:
                matchedPartner?.media_channel
                  ? `${getPartnerCategoryLabel(matchedPartner.category)} · ${matchedPartner.media_channel}`
                  : item.category,
              url_path: urlPath,
              cover_image_url: matchedPartner?.logo_url || item.cover_image_url,
              is_logo_thumb: entityType === 'partner' || entityType === 'media_partner',
              score: Math.round((Number(item.score) || 0.5) * 100),
            };
          });
          setRpcResults(mapped);
        }
        setHasSearchedRpc(true);
      } finally {
        if (!cancelled) setLoadingRpc(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, searchOpen, partnersSponsors]);

  // Merge, deduplicate, and rank client + live RPC hits
  const mergedResults = useMemo<UnifiedSearchResult[]>(() => {
    const byKey = new Map<string, UnifiedSearchResult>();

    const upsert = (item: UnifiedSearchResult) => {
      const dedupeKey =
        item.entity_type === 'team_member'
          ? `team:${item.title.trim().toLowerCase()}`
          : item.entity_type === 'gallery'
            ? `gallery:${item.title.trim().toLowerCase()}`
            : item.entity_type === 'page_section'
              ? `section:${item.url_path}:${item.title.trim().toLowerCase()}`
              : item.url_path.toLowerCase();

      const existing = byKey.get(dedupeKey);
      if (!existing) {
        byKey.set(dedupeKey, item);
        return;
      }
      byKey.set(dedupeKey, {
        ...existing,
        score: Math.max(existing.score, item.score) + 5,
        cover_image_url: existing.cover_image_url || item.cover_image_url,
        is_logo_thumb: existing.is_logo_thumb || item.is_logo_thumb,
        summary: existing.summary || item.summary,
        category: existing.category || item.category,
      });
    };

    for (const item of clientResults) upsert(item);
    for (const item of rpcResults) upsert(item);

    return Array.from(byKey.values())
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      .slice(0, 40);
  }, [clientResults, rpcResults]);

  const scopeCounts = useMemo<Record<SearchScopeKey, number>>(() => {
    const counts: Record<SearchScopeKey, number> = {
      all: mergedResults.length,
      services: 0,
      academy: 0,
      events: 0,
      partners: 0,
      insights: 0,
      team_gallery: 0,
      careers_pages: 0,
    };
    for (const item of mergedResults) {
      counts[item.scope] += 1;
    }
    return counts;
  }, [mergedResults]);

  const effectiveScope: SearchScopeKey =
    activeScope !== 'all' && scopeCounts[activeScope] === 0 ? 'all' : activeScope;

  const visibleResults = useMemo(() => {
    if (effectiveScope === 'all') return mergedResults;
    return mergedResults.filter((item) => item.scope === effectiveScope);
  }, [mergedResults, effectiveScope]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [visibleResults]);

  useEffect(() => {
    if (activeIndex >= 0) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (visibleResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % visibleResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? visibleResults.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && visibleResults[activeIndex]) {
      e.preventDefault();
      const chosen = visibleResults[activeIndex];
      closeSearch();
      navigate(chosen.url_path);
    }
  }

  const trimmedQuery = query.trim();
  const showEmptyState =
    trimmedQuery.length >= 2 && hasSearchedRpc && !loadingRpc && visibleResults.length === 0 && !rpcError;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-3xl p-0"
      {...getClosedByProps('any')}
    >
      <div className="flex max-h-[88dvh] flex-col bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id={headingId} className="text-base font-bold text-slate-900">
              Search TSL Sustainability &amp; TSL Academy
            </h2>
            <p className="text-xs text-slate-600">
              Services, Academy courses, workshops, partners &amp; media, newsletters, team, gallery, and portals
            </p>
          </div>
          <button
            type="button"
            onClick={closeSearch}
            aria-label="Close search dialog"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <search className="border-b border-slate-200 bg-slate-50 px-5 py-4">
          <form onSubmit={(e) => e.preventDefault()} className="relative">
            <label htmlFor={inputId} className="visually-hidden">
              Search services, academy programs, events, partners, media, newsletters, team, gallery, and careers
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-500"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              id={inputId}
              name="q"
              type="search"
              role="combobox"
              aria-expanded={visibleResults.length > 0}
              aria-controls={visibleResults.length > 0 ? listboxId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 && visibleResults[activeIndex]
                  ? `${listboxId}-opt-${activeIndex}`
                  : undefined
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search IFRS S1/S2, PwC, Joy News, newsletters, Dr. Shelter, my pass, careers…"
              enterKeyHint="search"
              autoComplete="off"
              className="w-full rounded-xl border border-slate-300 bg-white py-3 pr-11 pl-11 text-base text-slate-900 placeholder:text-slate-500 focus:border-[#0C6460] [&::-webkit-search-cancel-button]:hidden"
            />
            {loadingRpc ? (
              <Loader2
                className="absolute top-1/2 right-3.5 h-5 w-5 -translate-y-1/2 text-[#0C6460] motion-safe:animate-spin"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            ) : query.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveScope('all');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search query"
                className="absolute top-1/2 right-1 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </form>

          {/* Scope Filter Chips when query has matches; Quick Topics when empty */}
          {mergedResults.length > 0 ? (
            <div
              role="group"
              aria-label="Filter search results by scope"
              className="mt-3 flex flex-wrap items-center gap-1.5"
            >
              {SCOPE_CHIPS.filter((chip) => chip.key === 'all' || scopeCounts[chip.key] > 0).map(
                (chip) => {
                  const selected = effectiveScope === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActiveScope(chip.key)}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-[#024526] bg-[#024526] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-[#0C6460] hover:text-[#024526]'
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {formatNumber(scopeCounts[chip.key])}
                      </span>
                    </button>
                  );
                }
              )}
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Quick topics:</span>
              {SUGGESTED_QUERIES.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setQuery(topic)}
                  className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#0C6460]"
                >
                  {topic}
                </button>
              ))}
            </div>
          )}
        </search>

        <div className="flex-1 overflow-y-auto p-5" aria-live="polite">
          {rpcError ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {rpcError}
            </p>
          ) : null}

          {trimmedQuery.length < 2 ? (
            <p className="py-6 text-center text-sm text-slate-600">
              Enter at least 2 characters to search advisory services, TSL Academy courses,
              workshops, partner &amp; media organizations, newsletters, team members, gallery
              albums, careers, and self-service portals.
            </p>
          ) : null}

          {showEmptyState ? (
            <div className="py-8 text-center">
              <p className="text-sm font-semibold text-slate-900">
                No published entries matched “{trimmedQuery}”.
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Try broader terms such as IFRS, ESG, PwC, Joy News, newsletter, workshop, or Accra.
              </p>
            </div>
          ) : null}

          {visibleResults.length > 0 ? (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Search results"
              className="divide-y divide-slate-100"
            >
              {visibleResults.map((item, idx) => {
                const meta = ENTITY_META[item.entity_type] ?? {
                  label: item.entity_type,
                  scope: 'careers_pages' as const,
                  icon: Compass,
                };
                const Icon = meta.icon;
                const isActive = activeIndex === idx;
                const showLogoThumb = Boolean(item.is_logo_thumb && item.cover_image_url);

                return (
                  <li
                    key={`${item.entity_type}-${item.id}-${idx}`}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isActive}
                  >
                    <Link
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      to={item.url_path}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={closeSearch}
                      className={`group flex min-h-11 items-start gap-3.5 rounded-xl px-3 py-3.5 transition-colors ${
                        isActive ? 'bg-[#EFFDFC] ring-1 ring-[#0C6460]/30' : 'hover:bg-[#EFFDFC]'
                      }`}
                    >
                      {showLogoThumb && item.cover_image_url ? (
                        <span className="mt-0.5 flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
                          <img
                            src={item.cover_image_url}
                            alt=""
                            width={56}
                            height={40}
                            loading="lazy"
                            decoding="async"
                            className="h-auto max-h-full w-auto max-w-full object-contain"
                          />
                        </span>
                      ) : (
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0C6460]/10 text-[#0C6460]">
                          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </span>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {meta.label}
                          </span>
                          {item.category ? (
                            <span className="text-xs text-slate-500">{item.category}</span>
                          ) : null}
                        </div>
                        <p
                          className={`mt-1 truncate text-sm font-semibold ${
                            isActive ? 'text-[#0C6460]' : 'text-slate-900 group-hover:text-[#0C6460]'
                          }`}
                        >
                          {item.title}
                        </p>
                        {item.summary ? (
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {item.summary}
                          </p>
                        ) : null}
                      </div>

                      <ArrowUpRight
                        className={`mt-1 h-4 w-4 shrink-0 transition-colors ${
                          isActive ? 'text-[#0C6460]' : 'text-slate-400 group-hover:text-[#0C6460]'
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}

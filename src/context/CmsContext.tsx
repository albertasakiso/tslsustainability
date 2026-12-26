import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  isSupabaseConfigured,
  REALTIME_CMS_TABLES,
  subscribeToTableChangesDebounced,
  supabase,
} from '../lib/supabase';
import type { PublicTableName, TableRow } from '../lib/database.types';
import {
  DEFAULT_FX_USD_RATE,
  DEFAULT_REFUND_POLICY_CONFIG,
  DEFAULT_TAX_CONFIG,
} from '../lib/financePolicy';
import {
  DEFAULT_BADGE_BRANDING_CONFIG,
  DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG,
} from '../lib/documentBranding';
import { safeCmsHref, safeCmsText } from '../lib/cmsSafety';
import {
  DEFAULT_CONTACT_DISPLAY_CONFIG,
  parseContactDisplayConfig,
  type ContactDisplayConfig,
} from '../lib/ghanaPostGps';
import { TSL_DEFAULT_LOGO_URL, TSL_DEFAULT_OG_IMAGE_URL } from '../lib/mediaDefaults';
import { setSiteSeoFallback } from '../lib/seo';

export type { ContactDisplayConfig };

export type SiteSettingsRow = TableRow<'site_settings'>;
export type CmsSectionRow = TableRow<'cms_sections'>;
export type AdCampaignRow = TableRow<'ad_campaigns'>;
export type ServiceRow = TableRow<'services'>;
export type AcademyProgramRow = TableRow<'academy_programs'>;
export type EventRow = TableRow<'events'>;
export type NewsArticleRow = TableRow<'news_articles'>;
export type GalleryAlbumRow = TableRow<'gallery_albums'>;
export type GalleryMediaRow = TableRow<'gallery_media'>;
export type CareerOpeningRow = TableRow<'career_openings'>;
export type PartnerSponsorRow = TableRow<'partners_sponsors'>;
export type TeamMemberRow = TableRow<'team_members'>;
export type NewsletterIssueRow = TableRow<'newsletter_issues'>;

export interface NavItemConfig {
  label: string;
  path: string;
  external?: boolean;
  children?: { label: string; path: string; external?: boolean }[];
}

export interface FooterColumnConfig {
  title: string;
  links: { label: string; path: string; external?: boolean }[];
}

export const FALLBACK_SITE_SETTINGS: SiteSettingsRow = {
  id: 'fallback-settings',
  singleton_key: 'default',
  org_name: 'TSL Sustainability',
  tagline: "Tomorrow's Prosperity, Today's Responsibility",
  logo_url: TSL_DEFAULT_LOGO_URL,
  dark_logo_url: TSL_DEFAULT_LOGO_URL,
  primary_email: 'info@tslsustainability.com',
  support_phone: '+233 244 641 447',
  secondary_phone: '+233 (0) 302 720 629',
  tertiary_phone: '+233 (0) 53 506 5476',
  address: 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana',
  ghana_post_gps: null,
  contact_display_config: { ...DEFAULT_CONTACT_DISPLAY_CONFIG },
  social_links: {
    youtube: 'https://www.youtube.com/channel/UCBFCYxm31dw2EGDFz2QGdAg',
  },
  nav_items: [
    { label: 'Home', path: '/' },
    { label: 'About', path: '/about' },
    { label: 'Services', path: '/services' },
    { label: 'ESG Hub', path: '/esg' },
    { label: 'TSL Academy', path: '/academy' },
    { label: 'Events', path: '/events' },
    { label: 'Insights', path: '/news' },
    { label: 'Gallery', path: '/gallery' },
    { label: 'Careers', path: '/careers' },
    { label: 'Contact', path: '/contact' },
  ],
  footer_columns: [
    {
      title: 'Advisory & Practice',
      links: [
        { label: 'ESG & Sustainability Services', path: '/services' },
        { label: 'ESG Knowledge Hub', path: '/esg' },
        { label: 'TSL Academy', path: '/academy' },
        { label: 'Workshops & Summits', path: '/events' },
      ],
    },
    {
      title: 'Organization',
      links: [
        { label: 'About TSL Sustainability', path: '/about' },
        { label: 'Insights & Technical Memos', path: '/news' },
        { label: 'Company Newsletters', path: '/newsletters' },
        { label: 'Event & Summit Gallery', path: '/gallery' },
        { label: 'Careers', path: '/careers' },
      ],
    },
    {
      title: 'Verification & Governance',
      links: [
        { label: 'My Pass & Receipts', path: '/my-pass' },
        { label: 'Verify Certificate', path: '/verify' },
        { label: 'Request Proposal (RFP)', path: '/contact?tab=rfp' },
        { label: 'Data & Privacy Policy', path: '/privacy' },
        { label: 'Accessibility Statement', path: '/accessibility' },
      ],
    },
  ],
  seo_defaults: {
    title: 'TSL Sustainability & TSL Academy | ESG Advisory & IFRS S1/S2 Training Ghana',
    description:
      'TSL Sustainability and TSL Academy provide ESG strategy, IFRS S1 & S2 disclosure readiness, Scope 1 & 2 GHG accounting, limited assurance advisory, and ISSB-aligned executive training in Ghana and across Africa.',
    og_image: TSL_DEFAULT_OG_IMAGE_URL,
  },
  maintenance_mode: false,
  maintenance_title: 'Scheduled Platform Maintenance',
  maintenance_message:
    'TSL Sustainability is currently performing scheduled platform updates. For urgent workshop nominations or ESG advisory inquiries, contact our Accra office directly.',
  maintenance_scheduled_start: null,
  maintenance_scheduled_end: null,
  downtime_banner_active: false,
  downtime_banner_text: null,
  org_tin: null,
  tax_config: { ...DEFAULT_TAX_CONFIG },
  fx_usd_rate: DEFAULT_FX_USD_RATE,
  company_profile_pdf_url: null,
  mfa_required_roles: [],
  refund_policy_config: { ...DEFAULT_REFUND_POLICY_CONFIG },
  settlement_accounts_config:
    DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG as unknown as SiteSettingsRow['settlement_accounts_config'],
  badge_branding_config:
    DEFAULT_BADGE_BRANDING_CONFIG as unknown as SiteSettingsRow['badge_branding_config'],
  updated_at: new Date().toISOString(),
};

interface CmsContextValue {
  settings: SiteSettingsRow;
  contactVisibility: ContactDisplayConfig;
  sections: CmsSectionRow[];
  ads: AdCampaignRow[];
  services: ServiceRow[];
  programs: AcademyProgramRow[];
  events: EventRow[];
  articles: NewsArticleRow[];
  albums: GalleryAlbumRow[];
  media: GalleryMediaRow[];
  careers: CareerOpeningRow[];
  partnersSponsors: PartnerSponsorRow[];
  teamMembers: TeamMemberRow[];
  newsletters: NewsletterIssueRow[];
  loading: boolean;
  /** True once the initial live `site_settings` check has settled (or timed out). */
  settingsReady: boolean;
  /** True once live CMS sections have finished their initial fetch from Supabase. */
  cmsReady: boolean;
  realtimeConnected: boolean;
  lastUpdatedAt: string | null;
  refreshAll: () => Promise<void>;
  ensurePublicCatalogLoaded: () => Promise<void>;
  getPageSections: (pageSlug: string) => CmsSectionRow[];
  getSection: (pageSlug: string, sectionKey: string) => CmsSectionRow | undefined;
  /**
   * Returns true while initial CMS load is pending (to prevent CLS), or when the
   * section is currently published in live `cms_sections`. Returns false when an
   * admin unpublishes or removes an optional section so hardcoded copy does not reappear.
   */
  isSectionVisible: (pageSlug: string, sectionKey: string) => boolean;
  navItems: NavItemConfig[];
  footerColumns: FooterColumnConfig[];
  openSearch: (initialQuery?: string) => void;
  closeSearch: () => void;
  searchOpen: boolean;
  searchInitialQuery: string;
  activeRegistrationEvent: EventRow | null;
  openEventRegistration: (event: EventRow) => void;
  closeEventRegistration: () => void;
}

const CmsContext = createContext<CmsContextValue | null>(null);

const SITE_SETTINGS_CACHE_KEY = 'tsl_site_settings_snapshot_v2';
const HOME_HERO_CACHE_KEY = 'tsl_home_hero_snapshot_v1';
const SITE_SETTINGS_SYNC_EVENT = 'tsl:site-settings-sync';
const SETTINGS_BOOTSTRAP_TIMEOUT_MS = 2500;

function readCachedHomeHero(): CmsSectionRow | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(HOME_HERO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CmsSectionRow> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.page_slug !== 'home' ||
      parsed.section_key !== 'hero'
    ) {
      return null;
    }
    return parsed as CmsSectionRow;
  } catch {
    return null;
  }
}

function writeCachedHomeHero(hero: CmsSectionRow): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HOME_HERO_CACHE_KEY, JSON.stringify(hero));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function readCachedSiteSettings(): SiteSettingsRow | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SITE_SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SiteSettingsRow> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.maintenance_mode !== 'boolean') {
      return null;
    }
    return { ...FALLBACK_SITE_SETTINGS, ...parsed };
  } catch {
    return null;
  }
}

export function writeCachedSiteSettings(next: Partial<SiteSettingsRow>): void {
  if (typeof window === 'undefined') return;
  const existing = readCachedSiteSettings() ?? FALLBACK_SITE_SETTINGS;
  const merged: SiteSettingsRow = { ...existing, ...next };
  try {
    window.localStorage.setItem(SITE_SETTINGS_CACHE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
  try {
    window.dispatchEvent(new CustomEvent<SiteSettingsRow>(SITE_SETTINGS_SYNC_EVENT, { detail: merged }));
  } catch {
    // Ignore event dispatch errors
  }
}

function requestLiveSiteSettings(): Promise<SiteSettingsRow | null> {
  if (!isSupabaseConfigured) return Promise.resolve(null);
  const rawUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '')
    .trim()
    .replace(/\/$/, '');
  const publishableKey = (
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? ''
  ).trim();

  // CORS Simple Request (ZERO custom headers -> eliminates cross-origin OPTIONS preflight)
  if (typeof fetch === 'function' && rawUrl && publishableKey) {
    return fetch(
      `${rawUrl}/rest/v1/site_settings?apikey=${encodeURIComponent(publishableKey)}&singleton_key=eq.default&select=*`,
      { method: 'GET', mode: 'cors', credentials: 'omit' }
    )
      .then(async (res) => {
        if (!res.ok) return null;
        const json = (await res.json()) as SiteSettingsRow[] | SiteSettingsRow | null;
        const row = Array.isArray(json) ? json[0] ?? null : json;
        return row && typeof row === 'object' ? row : null;
      })
      .catch(() => null);
  }

  return Promise.resolve(
    supabase.from('site_settings').select('*').eq('singleton_key', 'default').maybeSingle()
  )
    .then(({ data }) => (data ? (data as SiteSettingsRow) : null))
    .catch(() => null);
}

const REALTIME_PUBLIC_TABLES: readonly PublicTableName[] = REALTIME_CMS_TABLES;

function isStandaloneCheckinPathname(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase();
  return p === '/checkin' || p.startsWith('/checkin/');
}

// Kick off the single-row `site_settings` fetch eagerly at module load so
// MaintenanceGate resolves live status as fast as possible with zero frontend flash.
let pendingInitialSettingsRequest: Promise<SiteSettingsRow | null> | null =
  typeof window !== 'undefined' && isSupabaseConfigured ? requestLiveSiteSettings() : null;

export function CmsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<SiteSettingsRow>(
    () => readCachedSiteSettings() ?? FALLBACK_SITE_SETTINGS
  );
  const [settingsReady, setSettingsReady] = useState<boolean>(() => !isSupabaseConfigured);
  const [sections, setSections] = useState<CmsSectionRow[]>(() => {
    const cachedHero = readCachedHomeHero();
    return cachedHero ? [cachedHero] : [];
  });
  const [ads, setAds] = useState<AdCampaignRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [programs, setPrograms] = useState<AcademyProgramRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [articles, setArticles] = useState<NewsArticleRow[]>([]);
  const [albums, setAlbums] = useState<GalleryAlbumRow[]>([]);
  const [media, setMedia] = useState<GalleryMediaRow[]>([]);
  const [careers, setCareers] = useState<CareerOpeningRow[]>([]);
  const [partnersSponsors, setPartnersSponsors] = useState<PartnerSponsorRow[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRow[]>([]);
  const [newsletters, setNewsletters] = useState<NewsletterIssueRow[]>([]);
  const [fullCatalogLoaded, setFullCatalogLoaded] = useState<boolean>(false);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const tier2TimerRef = useRef<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sectionsFetched, setSectionsFetched] = useState<boolean>(false);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  // Global UX overlays shared across navbar, ad engine, WebMCP, and event pages
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [activeRegistrationEvent, setActiveRegistrationEvent] = useState<EventRow | null>(null);

  const fetchSettings = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setSettingsReady(true);
      return;
    }
    try {
      const req = pendingInitialSettingsRequest ?? requestLiveSiteSettings();
      pendingInitialSettingsRequest = null;
      const data = await req;
      if (data) {
        setSettings(data);
        writeCachedSiteSettings(data);
      }
    } finally {
      setSettingsReady(true);
    }
  }, []);

  const fetchSections = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data, error } = await supabase
      .from('cms_sections')
      .select('*')
      .eq('is_published', true)
      .order('sort_order', { ascending: true });
    if (!error && data) {
      setSections(data);
      setSectionsFetched(true);
      const liveHero = data.find((s) => s.page_slug === 'home' && s.section_key === 'hero');
      if (liveHero) writeCachedHomeHero(liveHero);
    }
  }, []);

  const fetchAds = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('ad_campaigns')
      .select('*')
      .eq('is_active', true)
      .order('priority', { ascending: true });
    if (data) setAds(data);
  }, []);

  const fetchServices = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('services')
      .select('*')
      .eq('is_published', true)
      .order('sort_order', { ascending: true });
    if (data) setServices(data);
  }, []);

  const fetchPrograms = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('academy_programs')
      .select('*')
      .eq('is_published', true)
      .order('sort_order', { ascending: true });
    if (data) setPrograms(data);
  }, []);

  const fetchEvents = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('events')
      .select('*')
      .in('status', ['registration_open', 'published', 'sold_out', 'completed'])
      .order('start_date', { ascending: false });
    if (data) setEvents(data);
  }, []);

  const fetchArticles = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('news_articles')
      .select('*')
      .eq('is_published', true)
      .order('published_at', { ascending: false });
    if (data) setArticles(data);
  }, []);

  const fetchGallery = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const [albumRes, mediaRes] = await Promise.all([
      supabase
        .from('gallery_albums')
        .select('*')
        .eq('is_published', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('gallery_media')
        .select('*')
        .order('sort_order', { ascending: true }),
    ]);
    if (albumRes.data) setAlbums(albumRes.data);
    if (mediaRes.data) setMedia(mediaRes.data);
  }, []);

  const fetchCareers = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('career_openings')
      .select('*')
      .eq('is_published', true)
      .order('department', { ascending: true })
      .order('title', { ascending: true });
    if (data) setCareers(data);
  }, []);

  const fetchPartnersSponsors = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('partners_sponsors')
      .select('*')
      .eq('is_published', true)
      .order('display_order', { ascending: true })
      .order('name', { ascending: true });
    if (data) setPartnersSponsors(data);
  }, []);

  const fetchTeamMembers = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('team_members')
      .select('*')
      .eq('is_published', true)
      .order('display_order', { ascending: true })
      .order('full_name', { ascending: true });
    if (data) setTeamMembers(data);
  }, []);

  const fetchNewsletters = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('newsletter_issues')
      .select('*')
      .eq('published_publicly', true)
      .in('status', ['sent', 'archived'])
      .order('sent_at', { ascending: false, nullsFirst: false });
    if (data) setNewsletters(data);
  }, []);

  const fetchTier2Catalog = useCallback(async () => {
    await Promise.allSettled([
      fetchPartnersSponsors(),
      fetchArticles(),
      fetchGallery(),
      fetchTeamMembers(),
      fetchCareers(),
      fetchNewsletters(),
      fetchAds(),
    ]);
    setFullCatalogLoaded(true);
    setLastUpdatedAt(new Date().toISOString());
  }, [
    fetchPartnersSponsors,
    fetchArticles,
    fetchGallery,
    fetchTeamMembers,
    fetchCareers,
    fetchNewsletters,
    fetchAds,
  ]);

  const refreshAll = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const run = (async () => {
      try {
        // Tier 1 (Immediate): critical settings, CMS copy, primary services, academy & events
        await Promise.allSettled([
          fetchSettings(),
          fetchSections(),
          fetchServices(),
          fetchPrograms(),
          fetchEvents(),
        ]);
        setLastUpdatedAt(new Date().toISOString());
      } catch {
        // Retain existing/fallback CMS state on transient network failure
      } finally {
        setLoading(false);
      }

      // Tier 2 (Below-the-fold & secondary routes): deferred slightly so main thread & LCP stay clear
      await new Promise<void>((resolve) => {
        const win =
          typeof window !== 'undefined'
            ? (window as Window & {
                requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
              })
            : null;
        if (win && typeof win.requestIdleCallback === 'function') {
          win.requestIdleCallback(
            () => {
              void fetchTier2Catalog().finally(resolve);
            },
            { timeout: 120 }
          );
        } else if (typeof window !== 'undefined') {
          tier2TimerRef.current = window.setTimeout(() => {
            tier2TimerRef.current = null;
            void fetchTier2Catalog().finally(resolve);
          }, 80);
        } else {
          void fetchTier2Catalog().finally(resolve);
        }
      });
    })().finally(() => {
      inFlightRefreshRef.current = null;
    });

    inFlightRefreshRef.current = run;
    return run;
  }, [
    fetchSettings,
    fetchSections,
    fetchServices,
    fetchPrograms,
    fetchEvents,
    fetchTier2Catalog,
  ]);

  const ensurePublicCatalogLoaded = useCallback(async () => {
    if (fullCatalogLoaded || !isSupabaseConfigured) return;
    if (inFlightRefreshRef.current) {
      await inFlightRefreshRef.current;
      return;
    }
    await refreshAll();
  }, [fullCatalogLoaded, refreshAll]);

  useEffect(() => {
    return () => {
      if (tier2TimerRef.current !== null) {
        window.clearTimeout(tier2TimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    // Standalone /checkin portal skips unnecessary CMS queries (albums, media, careers, articles, etc.)
    if (isStandaloneCheckinPathname()) {
      void Promise.allSettled([fetchSettings(), fetchEvents()]).finally(() => {
        setLoading(false);
      });
      return;
    }
    void refreshAll();
  }, [fetchSettings, fetchEvents, refreshAll]);

  // Failsafe so slow or offline networks never block the public shell indefinitely
  useEffect(() => {
    if (settingsReady) return;
    const timer = window.setTimeout(() => {
      setSettingsReady(true);
    }, SETTINGS_BOOTSTRAP_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [settingsReady]);

  // Synchronize maintenance / site_settings updates immediately across same-tab and cross-tab views
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SITE_SETTINGS_CACHE_KEY || !event.newValue) return;
      const next = readCachedSiteSettings();
      if (next) {
        setSettings(next);
        setSettingsReady(true);
      }
    };
    const onLocalSync = (event: Event) => {
      const detail = (event as CustomEvent<SiteSettingsRow>).detail;
      if (detail && typeof detail.maintenance_mode === 'boolean') {
        setSettings(detail);
        setSettingsReady(true);
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(SITE_SETTINGS_SYNC_EVENT, onLocalSync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(SITE_SETTINGS_SYNC_EVENT, onLocalSync);
    };
  }, []);

  useEffect(() => {
    const seoRec =
      settings.seo_defaults && typeof settings.seo_defaults === 'object'
        ? (settings.seo_defaults as Record<string, unknown>)
        : null;
    const ogImg = typeof seoRec?.og_image === 'string' ? seoRec.og_image : null;
    setSiteSeoFallback(ogImg, settings.logo_url);
  }, [settings.seo_defaults, settings.logo_url]);

  // Defer Supabase Realtime WebSocket subscription until browser idle so WebSockets never block LCP/TBT
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let disposed = false;
    let unsubscribe: (() => void) | null = null;
    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;

    const connectRealtime = () => {
      if (disposed) return;
      const tablesToWatch: readonly PublicTableName[] = isStandaloneCheckinPathname()
        ? (['site_settings', 'events'] as const)
        : REALTIME_PUBLIC_TABLES;
      unsubscribe = subscribeToTableChangesDebounced(
        'tsl-public-cms-live',
        tablesToWatch,
        (_latestPayload, batchedTables) => {
          if (disposed) return;
          setRealtimeConnected(true);
          setLastUpdatedAt(new Date().toISOString());
          let galleryQueued = false;
          for (const table of batchedTables) {
            switch (table) {
              case 'site_settings':
                void fetchSettings();
                break;
              case 'cms_sections':
                void fetchSections();
                break;
              case 'ad_campaigns':
                void fetchAds();
                break;
              case 'services':
                void fetchServices();
                break;
              case 'academy_programs':
                void fetchPrograms();
                break;
              case 'events':
                void fetchEvents();
                break;
              case 'news_articles':
                void fetchArticles();
                break;
              case 'gallery_albums':
              case 'gallery_media':
                if (!galleryQueued) {
                  galleryQueued = true;
                  void fetchGallery();
                }
                break;
              case 'career_openings':
                void fetchCareers();
                break;
              case 'partners_sponsors':
                void fetchPartnersSponsors();
                break;
              case 'team_members':
                void fetchTeamMembers();
                break;
              case 'newsletter_issues':
                void fetchNewsletters();
                break;
              default:
                break;
            }
          }
        },
        {
          debounceMs: 250,
          onStatusChange: (status) => {
            if (!disposed) {
              setRealtimeConnected(status === 'SUBSCRIBED');
            }
          },
        }
      );
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      idleHandle = win.requestIdleCallback(connectRealtime, { timeout: 1500 });
    } else {
      timeoutHandle = window.setTimeout(connectRealtime, 1200);
    }

    return () => {
      disposed = true;
      if (idleHandle !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle !== null) {
        window.clearTimeout(timeoutHandle);
      }
      setRealtimeConnected(false);
      unsubscribe?.();
    };
  }, [
    fetchSettings,
    fetchSections,
    fetchAds,
    fetchServices,
    fetchPrograms,
    fetchEvents,
    fetchArticles,
    fetchGallery,
    fetchCareers,
    fetchPartnersSponsors,
    fetchTeamMembers,
    fetchNewsletters,
  ]);

  // Silent tab-focus and network-recovery resync so public visitors always see fresh CMS changes without reloading
  useEffect(() => {
    if (!isSupabaseConfigured || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    let lastResyncAt = 0;
    let disposed = false;

    const runSilentResync = (force: boolean) => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && now - lastResyncAt < 5000) return;
      lastResyncAt = now;

      const jobs = isStandaloneCheckinPathname()
        ? [fetchSettings(), fetchEvents()]
        : [fetchSettings(), fetchSections(), fetchEvents(), fetchServices(), fetchPrograms()];

      void Promise.allSettled(jobs).then(() => {
        if (!disposed) {
          setLastUpdatedAt(new Date().toISOString());
        }
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runSilentResync(false);
      }
    };
    const onOnline = () => {
      runSilentResync(true);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
    };
  }, [fetchSettings, fetchSections, fetchEvents, fetchServices, fetchPrograms]);

  const cmsReady = !loading && sectionsFetched;

  const getPageSections = useCallback(
    (pageSlug: string) =>
      sections
        .filter((s) => s.page_slug === pageSlug)
        .sort((a, b) => a.sort_order - b.sort_order),
    [sections]
  );

  const getSection = useCallback(
    (pageSlug: string, sectionKey: string) =>
      sections.find((s) => s.page_slug === pageSlug && s.section_key === sectionKey),
    [sections]
  );

  const isSectionVisible = useCallback(
    (pageSlug: string, sectionKey: string) => {
      if (!cmsReady) return true;
      return sections.some((s) => s.page_slug === pageSlug && s.section_key === sectionKey);
    },
    [cmsReady, sections]
  );

  const navItems = useMemo<NavItemConfig[]>(() => {
    const raw = settings.nav_items as unknown;
    const isFromLiveSettings = settings.id !== 'fallback-settings';
    const isPublicLink = (label: string, path: string | null): path is string =>
      Boolean(label && path) &&
      !path!.toLowerCase().startsWith('/admin') &&
      !label.toLowerCase().includes('admin portal');

    if (Array.isArray(raw)) {
      if (raw.length === 0 && isFromLiveSettings) {
        return [];
      }
      if (raw.length > 0) {
        const normalized: NavItemConfig[] = [];
        for (const item of raw) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const label = safeCmsText(rec.label);
          const safePath = safeCmsHref(rec.path ?? rec.href, null);
          if (!isPublicLink(label, safePath)) continue;

          const children: { label: string; path: string; external?: boolean }[] = [];
          if (Array.isArray(rec.children)) {
            for (const child of rec.children) {
              if (!child || typeof child !== 'object') continue;
              const childRec = child as Record<string, unknown>;
              const childLabel = safeCmsText(childRec.label);
              const childPath = safeCmsHref(childRec.path ?? childRec.href, null);
              if (!isPublicLink(childLabel, childPath)) continue;
              children.push({
                label: childLabel,
                path: childPath,
                external: Boolean(childRec.external) || /^(https?:|mailto:|tel:)/i.test(childPath),
              });
            }
          }

          normalized.push({
            label,
            path: safePath,
            external: Boolean(rec.external) || /^(https?:|mailto:|tel:)/i.test(safePath),
            ...(children.length > 0 ? { children } : {}),
          });
        }
        if (normalized.length > 0 || isFromLiveSettings) return normalized;
      }
    }

    return (FALLBACK_SITE_SETTINGS.nav_items as unknown as NavItemConfig[]).filter((item) =>
      isPublicLink(item.label, safeCmsHref(item.path, null))
    );
  }, [settings.id, settings.nav_items]);

  const footerColumns = useMemo<FooterColumnConfig[]>(() => {
    const raw = settings.footer_columns as unknown;
    const isFromLiveSettings = settings.id !== 'fallback-settings';
    const isPublicLink = (label: string, path: string | null): path is string =>
      Boolean(label && path) &&
      !path!.toLowerCase().startsWith('/admin') &&
      !label.toLowerCase().includes('admin portal');

    if (Array.isArray(raw)) {
      if (raw.length === 0 && isFromLiveSettings) {
        return [];
      }
      if (raw.length > 0) {
        const normalized: FooterColumnConfig[] = [];
        for (const col of raw) {
          if (!col || typeof col !== 'object') continue;
          const colRec = col as Record<string, unknown>;
          const title = safeCmsText(colRec.heading ?? colRec.title);
          if (!title) continue;
          const links: FooterColumnConfig['links'] = [];
          if (Array.isArray(colRec.links)) {
            for (const l of colRec.links) {
              if (!l || typeof l !== 'object') continue;
              const linkRec = l as Record<string, unknown>;
              const label = safeCmsText(linkRec.label);
              const safePath = safeCmsHref(linkRec.path ?? linkRec.href, null);
              if (!isPublicLink(label, safePath)) continue;
              links.push({
                label,
                path: safePath,
                external: Boolean(linkRec.external) || /^(https?:|mailto:|tel:)/i.test(safePath),
              });
            }
          }
          if (links.length > 0) {
            normalized.push({ title, links });
          }
        }
        if (normalized.length > 0 || isFromLiveSettings) return normalized;
      }
    }

    return FALLBACK_SITE_SETTINGS.footer_columns as unknown as FooterColumnConfig[];
  }, [settings.id, settings.footer_columns]);

  const openSearch = useCallback((initialQuery = '') => {
    setSearchInitialQuery(initialQuery);
    setSearchOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
  }, []);

  const openEventRegistration = useCallback((event: EventRow) => {
    setActiveRegistrationEvent(event);
  }, []);

  const closeEventRegistration = useCallback(() => {
    setActiveRegistrationEvent(null);
  }, []);

  const contactVisibility = useMemo<ContactDisplayConfig>(
    () => parseContactDisplayConfig(settings.contact_display_config),
    [settings.contact_display_config]
  );

  const value = useMemo<CmsContextValue>(
    () => ({
      settings,
      contactVisibility,
      sections,
      ads,
      services,
      programs,
      events,
      articles,
      albums,
      media,
      careers,
      partnersSponsors,
      teamMembers,
      newsletters,
      loading,
      settingsReady,
      cmsReady,
      realtimeConnected,
      lastUpdatedAt,
      refreshAll,
      ensurePublicCatalogLoaded,
      getPageSections,
      getSection,
      isSectionVisible,
      navItems,
      footerColumns,
      openSearch,
      closeSearch,
      searchOpen,
      searchInitialQuery,
      activeRegistrationEvent,
      openEventRegistration,
      closeEventRegistration,
    }),
    [
      settings,
      contactVisibility,
      sections,
      ads,
      services,
      programs,
      events,
      articles,
      albums,
      media,
      careers,
      partnersSponsors,
      teamMembers,
      newsletters,
      loading,
      settingsReady,
      cmsReady,
      realtimeConnected,
      lastUpdatedAt,
      refreshAll,
      ensurePublicCatalogLoaded,
      getPageSections,
      getSection,
      isSectionVisible,
      navItems,
      footerColumns,
      openSearch,
      closeSearch,
      searchOpen,
      searchInitialQuery,
      activeRegistrationEvent,
      openEventRegistration,
      closeEventRegistration,
    ]
  );

  return <CmsContext.Provider value={value}>{children}</CmsContext.Provider>;
}

export function useCms(): CmsContextValue {
  const ctx = useContext(CmsContext);
  if (!ctx) {
    throw new Error('useCms must be used within a CmsProvider.');
  }
  return ctx;
}

export function useOptionalCms(): CmsContextValue | null {
  return useContext(CmsContext);
}

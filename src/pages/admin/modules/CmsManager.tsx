import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Building2,
  Bot,
  CheckCircle2,
  Code2,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Info,
  Layers,
  ListChecks,
  Loader2,
  MapPin,
  MessageCircle,
  PanelBottom,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { Json, TableRow } from '../../../lib/database.types';
import {
  FALLBACK_SITE_SETTINGS,
  writeCachedSiteSettings,
  type FooterColumnConfig,
  type NavItemConfig,
} from '../../../context/CmsContext';
import {
  GHANA_POST_GPS_REGEX,
  DEFAULT_CONTACT_DISPLAY_CONFIG,
  isValidGhanaPostGps,
  normalizeGhanaPostGps,
  parseContactDisplayConfig,
  type ContactDisplayConfig,
} from '../../../lib/ghanaPostGps';
import { convertGhsToUsd, DEFAULT_FX_USD_RATE } from '../../../lib/financePolicy';
import {
  formatFileSize,
  MAX_UPLOAD_BYTES,
  TSL_MEDIA_BUCKET,
} from '../../../lib/mediaUpload';
import { useAdmin, useAdminSearchParams } from '../../../components/admin/AdminContext';
import { AdminDataTable, type BulkAction, type TableColumn } from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import { AdminImageUploader } from '../../../components/admin/AdminImageUploader';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
} from '../../../components/admin/AdminPrimitives';
import {
  asRecord,
  formatDate,
  formatNumber,
  logAudit,
  slugify,
} from '../../../components/admin/adminUtils';

type SiteSettingsRow = TableRow<'site_settings'>;
type CmsSectionRow = TableRow<'cms_sections'>;
type CmsTab = 'sections' | 'navigation' | 'settings';

const STANDARD_PAGES = [
  'home',
  'about',
  'services',
  'esg',
  'academy',
  'events',
  'insights',
  'gallery',
  'careers',
  'contact',
  'verify',
  'unsubscribe',
  'privacy',
  'terms',
  'cookies',
  'accessibility',
] as const;

const PAGE_LABELS: Record<string, string> = {
  home: 'Home',
  about: 'About',
  services: 'Services',
  esg: 'ESG Hub',
  academy: 'TSL Academy',
  events: 'Events',
  insights: 'Insights',
  gallery: 'Gallery',
  careers: 'Careers',
  contact: 'Contact',
  verify: 'Verify',
  unsubscribe: 'Unsubscribe',
  privacy: 'Privacy',
  terms: 'Terms',
  cookies: 'Cookies',
  accessibility: 'Accessibility',
};

const PUBLIC_ROUTE_SUGGESTIONS: readonly string[] = [
  '/',
  '/about',
  '/services',
  '/esg',
  '/academy',
  '/events',
  '/calendar.ics',
  '/insights',
  '/news',
  '/gallery',
  '/careers',
  '/contact',
  '/contact?tab=rfp',
  '/contact?tab=academy',
  '/verify',
  '/unsubscribe',
  '/privacy',
  '/terms',
  '/cookies',
  '/accessibility',
];

const RECOMMENDED_NAV_LABEL_MAX = 18;
const RECOMMENDED_HERO_TITLE_MAX = 90;
const RECOMMENDED_CTA_LABEL_MAX = 28;
const DESKTOP_PRIMARY_NAV_INLINE_MAX = 8;

const DANGEROUS_URL_SCHEME_RE = /^(javascript|vbscript|data):/i;
const SAFE_URL_PREFIX_RE = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

interface CmsUrlValidationResult {
  valid: boolean;
  normalized: string;
  wasNormalized?: boolean;
  error?: string;
}

function validateAndNormalizeCmsUrl(raw: string, allowEmpty = false): CmsUrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return allowEmpty
      ? { valid: true, normalized: '' }
      : {
          valid: false,
          normalized: '',
          error: 'Enter an internal route path (e.g. /services) or an https:// URL.',
        };
  }

  // Strip ASCII control characters and spaces before inspecting the URI scheme
  // eslint-disable-next-line no-control-regex
  const schemeProbe = trimmed.replace(/[\u0000-\u0020]+/g, '');
  if (DANGEROUS_URL_SCHEME_RE.test(schemeProbe)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Unsafe URL protocol blocked. javascript:, vbscript:, and data: URLs are not permitted.',
    };
  }

  if (trimmed.startsWith('//')) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Protocol-relative URLs (//…) are not permitted. Use https:// or an internal /path.',
    };
  }

  if (SAFE_URL_PREFIX_RE.test(trimmed)) {
    return { valid: true, normalized: trimmed };
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(schemeProbe)) {
    return {
      valid: false,
      normalized: trimmed,
      error:
        'Unsupported URL protocol. Use an internal /path, #anchor, https://, http://, mailto:, or tel: link.',
    };
  }

  const normalized = `/${trimmed.replace(/^\/+/, '')}`;
  return { valid: true, normalized, wasNormalized: true };
}

function findUnsafeJsonUrl(value: unknown, pathLabel = 'items'): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = findUnsafeJsonUrl(value[i], `${pathLabel}[${i}]`);
      if (err) return err;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === 'string' && /(url|href|link)$/i.test(k) && v.trim()) {
        // eslint-disable-next-line no-control-regex
        const probe = v.trim().replace(/[\u0000-\u0020]+/g, '');
        if (DANGEROUS_URL_SCHEME_RE.test(probe)) {
          return `${pathLabel}.${k} contains an unsafe URL protocol (javascript:, vbscript:, and data: URLs are blocked).`;
        }
      } else if (v && typeof v === 'object') {
        const err = findUnsafeJsonUrl(v, `${pathLabel}.${k}`);
        if (err) return err;
      }
    }
  }
  return null;
}

function SoftLengthMeter({
  length,
  max,
  overHint,
}: {
  length: number;
  max: number;
  overHint: string;
}) {
  const exceeded = length > max;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums ${
        exceeded ? 'text-[#92400E]' : 'text-slate-600'
      }`}
      aria-live={exceeded ? 'polite' : undefined}
    >
      <span>
        {formatNumber(length)}/{formatNumber(max)} chars
      </span>
      {exceeded && <span>· {overHint}</span>}
    </span>
  );
}

interface SectionPreset {
  key: string;
  label: string;
  sortOrder: number;
  eyebrow: string;
  titlePlaceholder: string;
  starterItems?: StructuredCardDraft[];
}

const SECTION_PRESETS: readonly SectionPreset[] = [
  {
    key: 'hero',
    label: 'Hero Banner',
    sortOrder: 10,
    eyebrow: 'TSL Sustainability',
    titlePlaceholder: 'Primary page headline',
  },
  {
    key: 'overview',
    label: 'Executive Overview',
    sortOrder: 20,
    eyebrow: 'Overview',
    titlePlaceholder: 'Institutional overview heading',
  },
  {
    key: 'highlights',
    label: 'Key Highlights',
    sortOrder: 30,
    eyebrow: 'Highlights',
    titlePlaceholder: 'Core practice highlights',
    starterItems: [
      { title: 'IFRS S1 & S2 Alignment', subtitle: 'ISSB Standards', description: '', url: '', bio: '', photo_url: '', email: '', extra: {} },
      { title: 'Ghana ICAG Roadmap', subtitle: 'Regulatory Readiness', description: '', url: '', bio: '', photo_url: '', email: '', extra: {} },
    ],
  },
  {
    key: 'pillars',
    label: 'Strategic Pillars',
    sortOrder: 40,
    eyebrow: 'Practice Pillars',
    titlePlaceholder: 'Core advisory & training pillars',
    starterItems: [
      { title: 'Governance & Strategy', subtitle: '', description: '', url: '', bio: '', photo_url: '', email: '', extra: {} },
      { title: 'Metrics & Assurance', subtitle: '', description: '', url: '', bio: '', photo_url: '', email: '', extra: {} },
    ],
  },
  {
    key: 'team',
    label: 'Leadership & Faculty',
    sortOrder: 50,
    eyebrow: 'Leadership',
    titlePlaceholder: 'Practice leaders & ISSB faculty',
    starterItems: [
      {
        title: 'Facilitator Name',
        subtitle: 'Managing Partner / Lead Facilitator',
        description: '',
        url: '',
        bio: '',
        photo_url: '',
        email: '',
        extra: {
          __titleKey: 'name',
          __subKey: 'role',
          __hasBioKey: true,
          __hasPhotoKey: true,
          __hasEmailKey: true,
        },
      },
    ],
  },
  {
    key: 'partners',
    label: 'Institutional Partners',
    sortOrder: 60,
    eyebrow: 'Partnerships',
    titlePlaceholder: 'Accreditation & institutional partners',
    starterItems: [
      { title: 'Partner Organisation', subtitle: 'Accreditation / Collaboration', description: '', url: '', bio: '', photo_url: '', email: '', extra: {} },
    ],
  },
  {
    key: 'faq',
    label: 'FAQ Subsection',
    sortOrder: 70,
    eyebrow: 'Frequently Asked Questions',
    titlePlaceholder: 'Common questions from preparers & institutions',
    starterItems: [
      { title: 'Question heading', subtitle: '', description: 'Clear institutional answer.', url: '', bio: '', photo_url: '', email: '', extra: {} },
    ],
  },
  {
    key: 'policy_clauses',
    label: 'Policy Clauses',
    sortOrder: 25,
    eyebrow: 'Governance & Statutory Policy',
    titlePlaceholder: 'Policy provisions & regulatory disclosures',
    starterItems: [
      { title: '1. Scope & Purpose', subtitle: 'Effective Clause', description: 'Describe institutional scope and Act 843 compliance.', url: '', bio: '', photo_url: '', email: '', extra: {} },
    ],
  },
  {
    key: 'office_and_verticals',
    label: 'Office & Verticals',
    sortOrder: 35,
    eyebrow: 'Accra Office',
    titlePlaceholder: 'Advisory desks & direct channels',
  },
  {
    key: 'cta',
    label: 'Call to Action',
    sortOrder: 90,
    eyebrow: 'Engage TSL Sustainability',
    titlePlaceholder: 'Schedule an advisory consultation or training cohort',
  },
];

interface NavItemDraft {
  label: string;
  path: string;
}

interface FooterLinkDraft {
  label: string;
  path: string;
  external: boolean;
}

interface FooterColumnDraft {
  title: string;
  links: FooterLinkDraft[];
}

type NavFooterConfirmAction =
  | { kind: 'nav_item'; index: number; label: string }
  | { kind: 'footer_column'; colIndex: number; label: string }
  | { kind: 'footer_link'; colIndex: number; linkIndex: number; label: string }
  | { kind: 'restore_defaults' };

function normalizeNavItemsDraft(raw: unknown): NavItemDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      label: String(item.label ?? ''),
      path: String(item.path ?? item.href ?? '/'),
    }));
}

function normalizeFooterColumnsDraft(raw: unknown): FooterColumnDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((col): col is Record<string, unknown> => Boolean(col && typeof col === 'object'))
    .map((col) => ({
      title: String(col.title ?? col.heading ?? ''),
      links: Array.isArray(col.links)
        ? (col.links as unknown[])
            .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
            .map((l) => ({
              label: String(l.label ?? ''),
              path: String(l.path ?? l.href ?? '/'),
              external: Boolean(l.external),
            }))
        : [],
    }));
}

function getDefaultNavItemsDraft(): NavItemDraft[] {
  return ((FALLBACK_SITE_SETTINGS.nav_items as unknown as NavItemConfig[]) ?? []).map((item) => ({
    label: item.label,
    path: item.path,
  }));
}

function getDefaultFooterColumnsDraft(): FooterColumnDraft[] {
  return ((FALLBACK_SITE_SETTINGS.footer_columns as unknown as FooterColumnConfig[]) ?? []).map(
    (col) => ({
      title: col.title,
      links: col.links
        .filter((l) => !l.path.trim().toLowerCase().startsWith('/admin'))
        .map((l) => ({
          label: l.label,
          path: l.path,
          external: Boolean(l.external),
        })),
    })
  );
}

function formatPageLabel(slug: string): string {
  return (
    PAGE_LABELS[slug.toLowerCase()] ??
    slug
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  );
}

type SocialChannelKey = 'youtube' | 'linkedin' | 'x' | 'facebook' | 'instagram' | 'whatsapp';

interface SocialChannelMeta {
  key: SocialChannelKey;
  label: string;
  placeholder: string;
  helper: string;
  inputType: 'url' | 'text';
}

const SOCIAL_CHANNELS: readonly SocialChannelMeta[] = [
  {
    key: 'youtube',
    label: 'YouTube Channel',
    placeholder: 'https://www.youtube.com/channel/…',
    helper: 'Displayed in Navbar, Footer, Contact, and Organization schema.',
    inputType: 'url',
  },
  {
    key: 'linkedin',
    label: 'LinkedIn Page',
    placeholder: 'https://www.linkedin.com/company/tsl-sustainability',
    helper: 'Corporate LinkedIn company page URL.',
    inputType: 'url',
  },
  {
    key: 'x',
    label: 'X (Twitter)',
    placeholder: 'https://x.com/tslsustainability',
    helper: 'Stored under the canonical x key across site channels.',
    inputType: 'url',
  },
  {
    key: 'facebook',
    label: 'Facebook Page',
    placeholder: 'https://www.facebook.com/tslsustainability',
    helper: 'Official organisation Facebook page URL.',
    inputType: 'url',
  },
  {
    key: 'instagram',
    label: 'Instagram Profile',
    placeholder: 'https://www.instagram.com/tslsustainability',
    helper: 'Official Instagram profile URL.',
    inputType: 'url',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp Business',
    placeholder: 'https://wa.me/233535065476 or +233 (0) 53 506 5476',
    helper: 'Accepts a wa.me URL or international phone number.',
    inputType: 'text',
  },
] as const;

const CONTACT_VISIBILITY_CONTROLS: ReadonlyArray<{
  key: keyof ContactDisplayConfig;
  label: string;
  description: string;
}> = [
  {
    key: 'show_email',
    label: 'Show Primary Email',
    description: 'Publish primary contact email across public headers, footers, contact page, and invoices.',
  },
  {
    key: 'show_support_phone',
    label: 'Show Primary Phone',
    description: 'Publish primary support telephone number on public contact cards and discovery feeds.',
  },
  {
    key: 'show_secondary_phone',
    label: 'Show Secondary Phone',
    description: 'Publish secondary office telephone line across public contact channels.',
  },
  {
    key: 'show_tertiary_phone',
    label: 'Show Tertiary Phone',
    description: 'Publish tertiary phone line alongside primary and secondary lines.',
  },
  {
    key: 'show_address',
    label: 'Show Street Address',
    description: 'Publish the Accra office street address in footers, contact cards, and invoices.',
  },
  {
    key: 'show_ghana_post_gps',
    label: 'Show Ghana Post GPS Address',
    description: 'Publish the standardized GhanaPostGPS digital address badge when a valid code is saved.',
  },
];

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveSocialPreviewHref(key: SocialChannelKey, rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  // eslint-disable-next-line no-control-regex
  const schemeProbe = trimmed.replace(/[\u0000-\u0020]+/g, '');
  if (DANGEROUS_URL_SCHEME_RE.test(schemeProbe)) return null;
  if (key === 'whatsapp') {
    if (/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(trimmed)) return trimmed;
    const digits = trimmed.replace(/[^\d]/g, '');
    return digits.length >= 9 ? `https://wa.me/${digits}` : null;
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

interface SectionFormState {
  id?: string;
  duplicatedFrom?: string;
  page_slug: string;
  section_key: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  body: string;
  cta_primary_label: string;
  cta_primary_url: string;
  cta_secondary_label: string;
  cta_secondary_url: string;
  media_url: string;
  media_alt: string;
  items_json: string;
  sort_order: number;
  is_published: boolean;
}

const EMPTY_SECTION: SectionFormState = {
  page_slug: 'home',
  section_key: '',
  eyebrow: '',
  title: '',
  subtitle: '',
  body: '',
  cta_primary_label: '',
  cta_primary_url: '',
  cta_secondary_label: '',
  cta_secondary_url: '',
  media_url: '',
  media_alt: '',
  items_json: '[]',
  sort_order: 10,
  is_published: true,
};

interface StructuredCardDraft {
  title: string;
  subtitle: string;
  description: string;
  url: string;
  bio: string;
  photo_url: string;
  email: string;
  extra: Record<string, unknown>;
}

function tryParseStructuredItems(rawJson: string): StructuredCardDraft[] | null {
  try {
    const parsed: unknown = JSON.parse(rawJson || '[]');
    if (!Array.isArray(parsed)) return null;
    const out: StructuredCardDraft[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return null;
      }
      const rec = entry as Record<string, unknown>;
      const {
        title,
        name,
        label,
        subtitle,
        role,
        value,
        description,
        body,
        url,
        href,
        bio,
        photo_url,
        email,
        ...rest
      } = rec;
      const primaryTitle = String(title ?? name ?? label ?? '');
      const secondary = String(subtitle ?? role ?? value ?? '');
      const desc = String(description ?? body ?? '');
      const link = String(url ?? href ?? '');
      out.push({
        title: primaryTitle,
        subtitle: secondary,
        description: desc,
        url: link,
        bio: typeof bio === 'string' ? bio : '',
        photo_url: typeof photo_url === 'string' ? photo_url : '',
        email: typeof email === 'string' ? email : '',
        extra: {
          ...rest,
          __titleKey: title !== undefined ? 'title' : name !== undefined ? 'name' : label !== undefined ? 'label' : 'title',
          __subKey: subtitle !== undefined ? 'subtitle' : role !== undefined ? 'role' : value !== undefined ? 'value' : 'subtitle',
          __descKey: description !== undefined ? 'description' : body !== undefined ? 'body' : 'description',
          __urlKey: url !== undefined ? 'url' : href !== undefined ? 'href' : 'url',
          __hasBioKey: 'bio' in rec,
          __hasPhotoKey: 'photo_url' in rec,
          __hasEmailKey: 'email' in rec,
        },
      });
    }
    return out;
  } catch {
    return null;
  }
}

function serializeStructuredItems(
  drafts: StructuredCardDraft[],
  isTeamSection = false
): string {
  const objects = drafts.map((item) => {
    const {
      __titleKey,
      __subKey,
      __descKey,
      __urlKey,
      __hasBioKey,
      __hasPhotoKey,
      __hasEmailKey,
      ...rest
    } = item.extra;
    const tKey = String(__titleKey || (isTeamSection ? 'name' : 'title'));
    const sKey = String(__subKey || (isTeamSection ? 'role' : 'subtitle'));
    const dKey = String(__descKey || 'description');
    const uKey = String(__urlKey || 'url');
    const obj: Record<string, unknown> = { ...rest };
    if (item.title.trim()) obj[tKey] = item.title.trim();
    if (item.subtitle.trim()) obj[sKey] = item.subtitle.trim();
    if (item.description.trim()) obj[dKey] = item.description.trim();
    if (item.url.trim()) obj[uKey] = item.url.trim();
    if (item.bio.trim()) {
      obj.bio = item.bio.trim();
    } else if (__hasBioKey) {
      delete obj.bio;
    }
    if (item.photo_url.trim()) {
      obj.photo_url = item.photo_url.trim();
    } else if (isTeamSection || __hasPhotoKey) {
      obj.photo_url = null;
    }
    if (item.email.trim()) {
      obj.email = item.email.trim();
    } else if (__hasEmailKey) {
      delete obj.email;
    }
    return obj;
  });
  return JSON.stringify(objects, null, 2);
}

export function CmsManager() {
  const { actor, hasPermission, isSuperAdmin, notify } = useAdmin();
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: CmsTab =
    rawTab === 'settings' ? 'settings' : rawTab === 'navigation' ? 'navigation' : 'sections';
  const activePageFilter = searchParams.get('page') || 'all';
  const canEdit = isSuperAdmin || hasPermission('cms.edit');

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);
  const formIdPrefix = useId();

  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [savingNavigation, setSavingNavigation] = useState(false);
  const [settingsRow, setSettingsRow] = useState<SiteSettingsRow | null>(null);
  const [settingsLoadError, setSettingsLoadError] = useState(false);
  const [sections, setSections] = useState<CmsSectionRow[]>([]);

  // Site settings controlled state
  const [orgName, setOrgName] = useState('');
  const [tagline, setTagline] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [darkLogoUrl, setDarkLogoUrl] = useState('');
  const [companyProfilePdfUrl, setCompanyProfilePdfUrl] = useState('');
  const [fxUsdRateInput, setFxUsdRateInput] = useState(String(DEFAULT_FX_USD_RATE));
  const [primaryEmail, setPrimaryEmail] = useState('');
  const [academyEmail, setAcademyEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [tertiaryPhone, setTertiaryPhone] = useState('');
  const [address, setAddress] = useState('');
  const [ghanaPostGps, setGhanaPostGps] = useState('');
  const [contactDisplayConfig, setContactDisplayConfig] = useState<ContactDisplayConfig>(
    DEFAULT_CONTACT_DISPLAY_CONFIG
  );
  const [officeHours, setOfficeHours] = useState('');
  const [socialDrafts, setSocialDrafts] = useState<Record<SocialChannelKey, string>>({
    youtube: '',
    linkedin: '',
    x: '',
    facebook: '',
    instagram: '',
    whatsapp: '',
  });
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [seoOgImage, setSeoOgImage] = useState('');
  const [robotsAllowAiBots, setRobotsAllowAiBots] = useState(true);
  const [robotsExtraDisallowText, setRobotsExtraDisallowText] = useState('');

  // Navigation & Footer structured editor state
  const [navItemsDraft, setNavItemsDraft] = useState<NavItemDraft[]>([]);
  const [footerColumnsDraft, setFooterColumnsDraft] = useState<FooterColumnDraft[]>([]);
  const [navDirty, setNavDirty] = useState(false);
  const [navDeleteConfirm, setNavDeleteConfirm] = useState<NavFooterConfirmAction | null>(null);

  // Section editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [formState, setFormState] = useState<SectionFormState>(EMPTY_SECTION);
  const [itemsEditorMode, setItemsEditorMode] = useState<'structured' | 'json'>('json');
  const [structuredItems, setStructuredItems] = useState<StructuredCardDraft[]>([]);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [savingSection, setSavingSection] = useState(false);

  // Single & bulk delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<CmsSectionRow | null>(null);
  const [bulkDeleteState, setBulkDeleteState] = useState<{
    rows: CmsSectionRow[];
    clear: () => void;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, sectionsRes] = await Promise.all([
        supabase.from('site_settings').select('*').limit(1).maybeSingle(),
        supabase
          .from('cms_sections')
          .select('*')
          .order('page_slug', { ascending: true })
          .order('sort_order', { ascending: true }),
      ]);

      if (settingsRes.error) {
        setSettingsLoadError(true);
        notify('error', `Site settings: ${settingsRes.error.message}`);
      } else if (settingsRes.data) {
        setSettingsLoadError(false);
        const s = settingsRes.data;
        setSettingsRow(s);
        setOrgName(s.org_name || '');
        setTagline(s.tagline || '');
        setLogoUrl(s.logo_url || '');
        setDarkLogoUrl(s.dark_logo_url || '');
        setCompanyProfilePdfUrl(s.company_profile_pdf_url || '');
        const liveFxRate = Number(s.fx_usd_rate);
        setFxUsdRateInput(
          Number.isFinite(liveFxRate) && liveFxRate > 0
            ? String(liveFxRate)
            : String(DEFAULT_FX_USD_RATE)
        );
        setPrimaryEmail(s.primary_email || '');
        setSupportPhone(s.support_phone || '');
        setSecondaryPhone(s.secondary_phone || '');
        setTertiaryPhone(s.tertiary_phone || '');
        setAddress(s.address || '');
        setGhanaPostGps(s.ghana_post_gps || '');
        setContactDisplayConfig(parseContactDisplayConfig(s.contact_display_config));

        const social = asRecord(s.social_links);
        setAcademyEmail(String(social.academy_contact_email ?? ''));
        setOfficeHours(String(social.office_hours ?? ''));
        setSocialDrafts({
          youtube: String(social.youtube ?? ''),
          linkedin: String(social.linkedin ?? ''),
          x: String(social.x ?? social.twitter ?? ''),
          facebook: String(social.facebook ?? ''),
          instagram: String(social.instagram ?? ''),
          whatsapp: String(social.whatsapp ?? ''),
        });

        const seo = asRecord(s.seo_defaults);
        setSeoTitle(String(seo.title ?? ''));
        setSeoDescription(String(seo.description ?? ''));
        setSeoOgImage(String(seo.og_image ?? ''));
        setRobotsAllowAiBots(seo.robots_allow_ai_bots !== false);
        const rawDisallow = seo.robots_extra_disallow;
        if (Array.isArray(rawDisallow)) {
          setRobotsExtraDisallowText(
            rawDisallow.map((v) => String(v ?? '').trim()).filter(Boolean).join('\n')
          );
        } else if (typeof rawDisallow === 'string') {
          setRobotsExtraDisallowText(rawDisallow.trim());
        } else {
          setRobotsExtraDisallowText('');
        }

        const parsedNav = normalizeNavItemsDraft(s.nav_items);
        setNavItemsDraft(parsedNav.length > 0 ? parsedNav : getDefaultNavItemsDraft());
        const parsedFooter = normalizeFooterColumnsDraft(s.footer_columns);
        setFooterColumnsDraft(
          parsedFooter.length > 0 ? parsedFooter : getDefaultFooterColumnsDraft()
        );
        setNavDirty(false);
      } else {
        setSettingsLoadError(false);
        setSettingsRow(null);
        setCompanyProfilePdfUrl('');
        setFxUsdRateInput(String(DEFAULT_FX_USD_RATE));
        setTertiaryPhone('');
        setGhanaPostGps('');
        setContactDisplayConfig(DEFAULT_CONTACT_DISPLAY_CONFIG);
        setNavItemsDraft(getDefaultNavItemsDraft());
        setFooterColumnsDraft(getDefaultFooterColumnsDraft());
        setNavDirty(false);
      }

      if (sectionsRes.error) {
        notify('error', `Page sections: ${sectionsRes.error.message}`);
      } else {
        setSections(sectionsRes.data ?? []);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load CMS content.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const setTab = (tab: CmsTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const setPageFilter = (pageSlug: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'sections');
    if (pageSlug === 'all') next.delete('page');
    else next.set('page', pageSlug);
    setSearchParams(next, { replace: true });
  };

  const tabOrder: CmsTab[] = ['sections', 'navigation', 'settings'];
  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabOrder.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabOrder.length) % tabOrder.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabOrder.length - 1;
    else return;
    e.preventDefault();
    tabRefs.current[nextIdx]?.focus();
    setTab(tabOrder[nextIdx]);
  };

  const configuredSocialCount = useMemo(
    () =>
      SOCIAL_CHANNELS.filter((ch) => Boolean(resolveSocialPreviewHref(ch.key, socialDrafts[ch.key])))
        .length,
    [socialDrafts]
  );

  const totalFooterLinkCount = useMemo(
    () => footerColumnsDraft.reduce((acc, col) => acc + col.links.length, 0),
    [footerColumnsDraft]
  );

  // Navigation & Footer manipulation helpers
  const moveNavItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= navItemsDraft.length) return;
    setNavItemsDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setNavDirty(true);
  };

  const moveFooterColumn = (colIndex: number, delta: -1 | 1) => {
    const target = colIndex + delta;
    if (target < 0 || target >= footerColumnsDraft.length) return;
    setFooterColumnsDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(colIndex, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setNavDirty(true);
  };

  const moveFooterLink = (colIndex: number, linkIndex: number, delta: -1 | 1) => {
    setFooterColumnsDraft((prev) =>
      prev.map((col, idx) => {
        if (idx !== colIndex) return col;
        const target = linkIndex + delta;
        if (target < 0 || target >= col.links.length) return col;
        const links = [...col.links];
        const [moved] = links.splice(linkIndex, 1);
        links.splice(target, 0, moved);
        return { ...col, links };
      })
    );
    setNavDirty(true);
  };

  const handleConfirmNavFooterAction = () => {
    if (!navDeleteConfirm) return;
    if (navDeleteConfirm.kind === 'nav_item') {
      setNavItemsDraft((prev) => prev.filter((_, i) => i !== navDeleteConfirm.index));
      setNavDirty(true);
    } else if (navDeleteConfirm.kind === 'footer_column') {
      setFooterColumnsDraft((prev) => prev.filter((_, i) => i !== navDeleteConfirm.colIndex));
      setNavDirty(true);
    } else if (navDeleteConfirm.kind === 'footer_link') {
      setFooterColumnsDraft((prev) =>
        prev.map((col, ci) =>
          ci === navDeleteConfirm.colIndex
            ? { ...col, links: col.links.filter((_, li) => li !== navDeleteConfirm.linkIndex) }
            : col
        )
      );
      setNavDirty(true);
    } else if (navDeleteConfirm.kind === 'restore_defaults') {
      setNavItemsDraft(getDefaultNavItemsDraft());
      setFooterColumnsDraft(getDefaultFooterColumnsDraft());
      setNavDirty(true);
      notify('success', 'Loaded default TSL navigation and footer structure. Save to publish live.');
    }
    setNavDeleteConfirm(null);
  };

  const handleSaveNavigation = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      notify('error', 'Your account has read-only CMS access.');
      return;
    }

    const cleanNav: NavItemDraft[] = [];
    let normalizedPathCount = 0;
    for (let i = 0; i < navItemsDraft.length; i += 1) {
      const label = navItemsDraft[i].label.trim();
      const rawPath = navItemsDraft[i].path.trim();
      if (!label || !rawPath) {
        notify('error', `Header link #${i + 1} requires both a label and a URL or route path.`);
        return;
      }
      const checked = validateAndNormalizeCmsUrl(rawPath, false);
      if (!checked.valid) {
        notify('error', `Header link #${i + 1} (“${label}”): ${checked.error}`);
        return;
      }
      if (checked.wasNormalized) normalizedPathCount += 1;
      cleanNav.push({ label, path: checked.normalized });
    }

    const cleanFooter: FooterColumnDraft[] = [];
    for (let ci = 0; ci < footerColumnsDraft.length; ci += 1) {
      const title = footerColumnsDraft[ci].title.trim();
      if (!title) {
        notify('error', `Footer column #${ci + 1} requires a heading.`);
        return;
      }
      const cleanLinks: FooterLinkDraft[] = [];
      for (let li = 0; li < footerColumnsDraft[ci].links.length; li += 1) {
        const l = footerColumnsDraft[ci].links[li];
        const label = l.label.trim();
        const rawPath = l.path.trim();
        if (!label || !rawPath) {
          notify(
            'error',
            `Footer column “${title}”, link #${li + 1} requires both a label and a URL or route path.`
          );
          return;
        }
        const checked = validateAndNormalizeCmsUrl(rawPath, false);
        if (!checked.valid) {
          notify('error', `Footer column “${title}”, link #${li + 1} (“${label}”): ${checked.error}`);
          return;
        }
        if (checked.wasNormalized) normalizedPathCount += 1;
        cleanLinks.push({ label, path: checked.normalized, external: Boolean(l.external) });
      }
      cleanFooter.push({ title, links: cleanLinks });
    }

    if (normalizedPathCount > 0) {
      setNavItemsDraft(cleanNav);
      setFooterColumnsDraft(cleanFooter);
    }

    if (!settingsRow && settingsLoadError) {
      notify(
        'error',
        'Site settings failed to load. Click Refresh before saving navigation changes.'
      );
      return;
    }

    setSavingNavigation(true);
    try {
      const payload = {
        nav_items: cleanNav as unknown as Json,
        footer_columns: cleanFooter as unknown as Json,
      };
      const linkTotal = cleanFooter.reduce((sum, col) => sum + col.links.length, 0);

      if (settingsRow) {
        const { data: updatedNavRow, error } = await supabase
          .from('site_settings')
          .update(payload)
          .eq('id', settingsRow.id)
          .select('*')
          .single();
        if (error) throw error;
        if (updatedNavRow) {
          setSettingsRow(updatedNavRow);
          writeCachedSiteSettings(updatedNavRow);
        } else {
          writeCachedSiteSettings(payload);
        }
        await logAudit(actor, {
          action: 'site_settings.navigation_update',
          entityType: 'site_settings',
          entityId: settingsRow.id,
          summary: `Updated Header navigation (${cleanNav.length} links) & Footer (${cleanFooter.length} columns, ${linkTotal} links)`,
          metadata: {
            nav_item_count: cleanNav.length,
            footer_column_count: cleanFooter.length,
            footer_link_count: linkTotal,
          },
        });
      } else {
        const { data, error } = await supabase
          .from('site_settings')
          .insert({
            singleton_key: 'default',
            org_name: orgName.trim() || FALLBACK_SITE_SETTINGS.org_name,
            ...payload,
          })
          .select('*')
          .single();
        if (error) throw error;
        setSettingsRow(data);
        writeCachedSiteSettings(data);
        await logAudit(actor, {
          action: 'site_settings.navigation_create',
          entityType: 'site_settings',
          entityId: data.id,
          summary: `Initialised Header navigation (${cleanNav.length} links) & Footer (${cleanFooter.length} columns)`,
        });
      }

      setNavDirty(false);
      notify('success', 'Navigation and footer menus saved and published live via Supabase Realtime.');
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save navigation settings.');
    } finally {
      setSavingNavigation(false);
    }
  };

  const handleUploadCompanyProfilePdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!canEdit) {
      notify('error', 'Your account has read-only CMS access.');
      if (pdfFileInputRef.current) pdfFileInputRef.current.value = '';
      return;
    }

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      notify('error', 'Company Profile must be a PDF document (.pdf / application/pdf).');
      if (pdfFileInputRef.current) pdfFileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      notify(
        'error',
        `PDF "${file.name}" (${formatFileSize(file.size)}) exceeds the ${formatFileSize(MAX_UPLOAD_BYTES)} maximum size.`
      );
      if (pdfFileInputRef.current) pdfFileInputRef.current.value = '';
      return;
    }

    setUploadingPdf(true);
    try {
      const baseName = slugify(file.name.replace(/\.pdf$/i, '')) || 'tsl-company-profile';
      let shortId = Math.random().toString(36).slice(2, 10);
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(4);
        crypto.getRandomValues(bytes);
        shortId = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      }
      const storagePath = `documents/${Date.now()}-${shortId}-${baseName}.pdf`;

      const { error: uploadError } = await supabase.storage
        .from(TSL_MEDIA_BUCKET)
        .upload(storagePath, file, {
          contentType: 'application/pdf',
          cacheControl: '3600',
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from(TSL_MEDIA_BUCKET)
        .getPublicUrl(storagePath);
      const publicUrl = urlData?.publicUrl;
      if (!publicUrl) {
        throw new Error('Uploaded PDF to storage, but could not resolve its public URL.');
      }

      setCompanyProfilePdfUrl(publicUrl);
      notify(
        'success',
        `Uploaded "${file.name}" (${formatFileSize(file.size)}) to tsl-media/documents/. Click "Save Site Settings" to publish.`
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Unable to upload Company Profile PDF.'
      );
    } finally {
      setUploadingPdf(false);
      if (pdfFileInputRef.current) {
        pdfFileInputRef.current.value = '';
      }
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      notify('error', 'Your account has read-only CMS access.');
      return;
    }
    if (!orgName.trim()) {
      notify('error', 'Enter the organisation name before saving.');
      return;
    }

    // Validate non-empty social URLs (except whatsapp which also accepts phone numbers)
    for (const ch of SOCIAL_CHANNELS) {
      const val = socialDrafts[ch.key].trim();
      if (!val) continue;
      if (!resolveSocialPreviewHref(ch.key, val)) {
        notify(
          'error',
          ch.key === 'whatsapp'
            ? 'WhatsApp must be a valid https://wa.me/… link or an international phone number.'
            : `${ch.label} must start with https:// or http:// (javascript:, vbscript:, and data: URLs are blocked).`
        );
        return;
      }
    }

    for (const [label, rawUrl] of [
      ['Primary Logo URL', logoUrl],
      ['Dark-Background Logo URL', darkLogoUrl],
      ['OpenGraph Image URL', seoOgImage],
    ] as const) {
      if (!rawUrl.trim()) continue;
      const checked = validateAndNormalizeCmsUrl(rawUrl, true);
      if (!checked.valid) {
        notify('error', `${label}: ${checked.error}`);
        return;
      }
    }

    const pdfUrlCheck = validateAndNormalizeCmsUrl(companyProfilePdfUrl, true);
    if (!pdfUrlCheck.valid) {
      notify('error', `Company Profile PDF URL: ${pdfUrlCheck.error}`);
      return;
    }
    if (
      pdfUrlCheck.normalized &&
      !/^https:\/\//i.test(pdfUrlCheck.normalized) &&
      !pdfUrlCheck.normalized.startsWith('/')
    ) {
      notify(
        'error',
        'Company Profile PDF URL must use https:// (or upload directly to Supabase Storage).'
      );
      return;
    }

    const parsedFxRate = Number(fxUsdRateInput.trim());
    if (!Number.isFinite(parsedFxRate) || parsedFxRate <= 0) {
      notify(
        'error',
        'Indicative USD Exchange Rate must be a valid positive number greater than 0 (e.g. 15.00).'
      );
      return;
    }
    const cleanFxRate = Math.round(parsedFxRate * 10000) / 10000;

    const trimmedGps = ghanaPostGps.trim();
    const normalizedGps = trimmedGps ? normalizeGhanaPostGps(trimmedGps) : '';
    if (trimmedGps && !isValidGhanaPostGps(normalizedGps)) {
      notify(
        'error',
        'Invalid Ghana Post GPS digital address. Use standardized format XX-000-0000 or XX-0000-0000 (e.g. GA-183-8164 or GZ-0123-4567).'
      );
      return;
    }

    if (!settingsRow && settingsLoadError) {
      notify(
        'error',
        'Site settings failed to load. Click Refresh before saving global settings.'
      );
      return;
    }

    setSavingSettings(true);
    try {
      const existingSocial = { ...(asRecord(settingsRow?.social_links) as Record<string, Json>) };
      // Clear legacy `twitter` key so public navigation renders canonical `x` once without duplication
      delete existingSocial.twitter;

      const social_links: Json = {
        ...existingSocial,
        youtube: socialDrafts.youtube.trim() || null,
        linkedin: socialDrafts.linkedin.trim() || null,
        x: socialDrafts.x.trim() || null,
        facebook: socialDrafts.facebook.trim() || null,
        instagram: socialDrafts.instagram.trim() || null,
        whatsapp: socialDrafts.whatsapp.trim() || null,
        academy_contact_email: academyEmail.trim() || null,
        office_hours: officeHours.trim() || null,
      };

      const extraDisallowPaths = robotsExtraDisallowText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => (line.startsWith('/') ? line : `/${line}`));

      const seo_defaults: Json = {
        ...(asRecord(settingsRow?.seo_defaults) as Record<string, Json>),
        title: seoTitle.trim() || null,
        description: seoDescription.trim() || null,
        og_image: seoOgImage.trim() || null,
        robots_allow_ai_bots: robotsAllowAiBots,
        robots_extra_disallow: extraDisallowPaths,
      };

      const cleanContactDisplayConfig = parseContactDisplayConfig(contactDisplayConfig);
      const payload = {
        org_name: orgName.trim(),
        tagline: tagline.trim() || null,
        logo_url: logoUrl.trim() || null,
        dark_logo_url: darkLogoUrl.trim() || null,
        company_profile_pdf_url: pdfUrlCheck.normalized || null,
        fx_usd_rate: cleanFxRate,
        primary_email: primaryEmail.trim() || null,
        support_phone: supportPhone.trim() || null,
        secondary_phone: secondaryPhone.trim() || null,
        tertiary_phone: tertiaryPhone.trim() || null,
        address: address.trim() || null,
        ghana_post_gps: normalizedGps || null,
        contact_display_config: cleanContactDisplayConfig as unknown as Json,
        social_links,
        seo_defaults,
      };

      if (settingsRow) {
        const { data: updatedRow, error } = await supabase
          .from('site_settings')
          .update(payload)
          .eq('id', settingsRow.id)
          .select('*')
          .single();
        if (error) throw error;
        if (updatedRow) {
          setSettingsRow(updatedRow);
          writeCachedSiteSettings(updatedRow);
        } else {
          writeCachedSiteSettings(payload);
        }
        setCompanyProfilePdfUrl(payload.company_profile_pdf_url ?? '');
        setFxUsdRateInput(String(cleanFxRate));
        setGhanaPostGps(normalizedGps);
        await logAudit(actor, {
          action: 'site_settings.update',
          entityType: 'site_settings',
          entityId: settingsRow.id,
          summary: `Updated global site settings, company profile, FX rate (GHS ${cleanFxRate}/USD), contact visibility, socials & crawler governance for ${payload.org_name}`,
          metadata: {
            active_social_channels: configuredSocialCount,
            has_company_profile_pdf: Boolean(payload.company_profile_pdf_url),
            fx_usd_rate: cleanFxRate,
            has_tertiary_phone: Boolean(payload.tertiary_phone),
            ghana_post_gps: payload.ghana_post_gps,
            contact_display_config: cleanContactDisplayConfig,
            robots_allow_ai_bots: robotsAllowAiBots,
            robots_extra_disallow_count: extraDisallowPaths.length,
          },
        });
      } else {
        const { data, error } = await supabase
          .from('site_settings')
          .insert({ singleton_key: 'default', ...payload })
          .select('*')
          .single();
        if (error) throw error;
        setSettingsRow(data);
        writeCachedSiteSettings(data);
        setCompanyProfilePdfUrl(payload.company_profile_pdf_url ?? '');
        setFxUsdRateInput(String(cleanFxRate));
        setGhanaPostGps(normalizedGps);
        await logAudit(actor, {
          action: 'site_settings.create',
          entityType: 'site_settings',
          entityId: data.id,
          summary: `Created global site settings for ${payload.org_name}`,
        });
      }

      notify('success', 'Site settings saved and broadcast live via Supabase Realtime.');
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save site settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const getUniqueSectionKey = useCallback(
    (pageSlug: string, baseKey: string): string => {
      const normalizedPage = pageSlug.trim().toLowerCase();
      const normalizedBase = baseKey.trim().toLowerCase();
      const existing = new Set(
        sections
          .filter((s) => s.page_slug === normalizedPage)
          .map((s) => s.section_key.toLowerCase())
      );
      if (!existing.has(normalizedBase)) return normalizedBase;
      let suffix = 2;
      while (existing.has(`${normalizedBase}-${suffix}`)) {
        suffix += 1;
      }
      return `${normalizedBase}-${suffix}`;
    },
    [sections]
  );

  const openCreateSection = () => {
    if (!canEdit) {
      notify('error', 'Your account has read-only CMS access.');
      return;
    }
    const initial: SectionFormState = {
      ...EMPTY_SECTION,
      page_slug: activePageFilter !== 'all' ? activePageFilter : 'home',
    };
    setFormState(initial);
    setStructuredItems([]);
    setItemsEditorMode('structured');
    setJsonError(null);
    setEditorOpen(true);
  };

  const applySectionPreset = (preset: SectionPreset) => {
    const uniqueKey = getUniqueSectionKey(formState.page_slug || 'home', preset.key);
    const starter = (preset.starterItems ?? []).map((item) => ({ ...item, extra: { ...item.extra } }));
    const serialized = serializeStructuredItems(starter, preset.key === 'team');
    setFormState((prev) => ({
      ...prev,
      section_key: uniqueKey,
      sort_order: preset.sortOrder,
      eyebrow: prev.eyebrow || preset.eyebrow,
      items_json: serialized,
    }));
    setStructuredItems(starter);
    setItemsEditorMode('structured');
    setJsonError(null);
  };

  const openDuplicateSection = (row: CmsSectionRow) => {
    if (!canEdit) {
      notify('error', 'Your account has read-only CMS access.');
      return;
    }
    const prettyJson = JSON.stringify(row.items ?? [], null, 2);
    const parsedStructured = tryParseStructuredItems(prettyJson);
    const uniqueKey = getUniqueSectionKey(row.page_slug, `${row.section_key}-copy`);
    setFormState({
      id: undefined,
      duplicatedFrom: `${row.page_slug}/${row.section_key}`,
      page_slug: row.page_slug,
      section_key: uniqueKey,
      eyebrow: row.eyebrow ?? '',
      title: row.title ? `${row.title} (Copy)` : '',
      subtitle: row.subtitle ?? '',
      body: row.body ?? '',
      cta_primary_label: row.cta_primary_label ?? '',
      cta_primary_url: row.cta_primary_url ?? '',
      cta_secondary_label: row.cta_secondary_label ?? '',
      cta_secondary_url: row.cta_secondary_url ?? '',
      media_url: row.media_url ?? '',
      media_alt: row.media_alt ?? '',
      items_json: prettyJson,
      sort_order: (row.sort_order ?? 0) + 5,
      is_published: false,
    });
    setStructuredItems(parsedStructured ?? []);
    setItemsEditorMode(parsedStructured !== null ? 'structured' : 'json');
    setJsonError(null);
    setEditorOpen(true);
  };

  const openEditSection = (row: CmsSectionRow) => {
    if (!canEdit) {
      notify('error', 'Your account has read-only CMS access.');
      return;
    }
    const prettyJson = JSON.stringify(row.items ?? [], null, 2);
    const parsedStructured = tryParseStructuredItems(prettyJson);
    setFormState({
      id: row.id,
      page_slug: row.page_slug,
      section_key: row.section_key,
      eyebrow: row.eyebrow ?? '',
      title: row.title ?? '',
      subtitle: row.subtitle ?? '',
      body: row.body ?? '',
      cta_primary_label: row.cta_primary_label ?? '',
      cta_primary_url: row.cta_primary_url ?? '',
      cta_secondary_label: row.cta_secondary_label ?? '',
      cta_secondary_url: row.cta_secondary_url ?? '',
      media_url: row.media_url ?? '',
      media_alt: row.media_alt ?? '',
      items_json: prettyJson,
      sort_order: row.sort_order ?? 0,
      is_published: row.is_published,
    });
    setStructuredItems(parsedStructured ?? []);
    setItemsEditorMode(parsedStructured !== null ? 'structured' : 'json');
    setJsonError(null);
    setEditorOpen(true);
  };

  const isTeamSection = useMemo(() => {
    const pageSlug = formState.page_slug.trim().toLowerCase();
    const sectionKey = formState.section_key.trim().toLowerCase();
    return sectionKey === 'team' || (pageSlug === 'about' && sectionKey.includes('team'));
  }, [formState.page_slug, formState.section_key]);

  const moveStructuredItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= structuredItems.length) return;
    setStructuredItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const switchItemsMode = (nextMode: 'structured' | 'json') => {
    if (nextMode === itemsEditorMode) return;
    if (nextMode === 'json') {
      setFormState((prev) => ({
        ...prev,
        items_json: serializeStructuredItems(structuredItems, isTeamSection),
      }));
      setJsonError(null);
      setItemsEditorMode('json');
    } else {
      const parsed = tryParseStructuredItems(formState.items_json);
      if (parsed === null) {
        setJsonError('Structured editor requires a JSON array of objects. Fix JSON syntax first.');
        return;
      }
      setStructuredItems(parsed);
      setJsonError(null);
      setItemsEditorMode('structured');
    }
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(formState.items_json || '[]');
      setFormState((prev) => ({ ...prev, items_json: JSON.stringify(parsed, null, 2) }));
      setJsonError(null);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
    }
  };

  const handleSaveSection = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      notify('error', 'Your account has read-only CMS access.');
      return;
    }
    setJsonError(null);

    if (!formState.page_slug.trim() || !formState.section_key.trim()) {
      notify('error', 'Page slug and section key are required.');
      return;
    }

    const primaryUrlCheck = validateAndNormalizeCmsUrl(formState.cta_primary_url, true);
    if (!primaryUrlCheck.valid) {
      notify('error', `Primary CTA URL: ${primaryUrlCheck.error}`);
      return;
    }

    const secondaryUrlCheck = validateAndNormalizeCmsUrl(formState.cta_secondary_url, true);
    if (!secondaryUrlCheck.valid) {
      notify('error', `Secondary CTA URL: ${secondaryUrlCheck.error}`);
      return;
    }

    const mediaUrlCheck = validateAndNormalizeCmsUrl(formState.media_url, true);
    if (!mediaUrlCheck.valid) {
      notify('error', `Section Media URL: ${mediaUrlCheck.error}`);
      return;
    }

    let normalizedStructuredItems = structuredItems;
    if (itemsEditorMode === 'structured') {
      const nextItems: StructuredCardDraft[] = [];
      for (let i = 0; i < structuredItems.length; i += 1) {
        const it = structuredItems[i];
        const urlCheck = validateAndNormalizeCmsUrl(it.url, true);
        if (!urlCheck.valid) {
          notify('error', `Structured Item #${i + 1} URL: ${urlCheck.error}`);
          return;
        }
        const photoCheck = validateAndNormalizeCmsUrl(it.photo_url, true);
        if (!photoCheck.valid) {
          notify('error', `Structured Item #${i + 1} Portrait Photo URL: ${photoCheck.error}`);
          return;
        }
        const trimmedEmail = it.email.trim();
        if (trimmedEmail && !SIMPLE_EMAIL_RE.test(trimmedEmail)) {
          notify(
            'error',
            `Structured Item #${i + 1} Contact Email: Enter a valid email address or leave blank.`
          );
          return;
        }
        nextItems.push({
          ...it,
          url: urlCheck.wasNormalized ? urlCheck.normalized : it.url,
          photo_url: photoCheck.wasNormalized ? photoCheck.normalized : it.photo_url,
        });
      }
      normalizedStructuredItems = nextItems;
    }

    let parsedItems: Json = [];
    const rawJsonToParse =
      itemsEditorMode === 'structured'
        ? serializeStructuredItems(normalizedStructuredItems, isTeamSection)
        : formState.items_json.trim() || '[]';

    try {
      parsedItems = JSON.parse(rawJsonToParse) as Json;
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Structured items must be valid JSON.');
      return;
    }

    const unsafeJsonErr = findUnsafeJsonUrl(parsedItems);
    if (unsafeJsonErr) {
      setJsonError(unsafeJsonErr);
      notify('error', unsafeJsonErr);
      return;
    }

    setSavingSection(true);
    try {
      const payload = {
        page_slug: formState.page_slug.trim().toLowerCase(),
        section_key: formState.section_key.trim().toLowerCase(),
        eyebrow: formState.eyebrow.trim() || null,
        title: formState.title.trim() || null,
        subtitle: formState.subtitle.trim() || null,
        body: formState.body.trim() || null,
        cta_primary_label: formState.cta_primary_label.trim() || null,
        cta_primary_url: primaryUrlCheck.normalized || null,
        cta_secondary_label: formState.cta_secondary_label.trim() || null,
        cta_secondary_url: secondaryUrlCheck.normalized || null,
        media_url: mediaUrlCheck.normalized || null,
        media_alt: formState.media_alt.trim() || null,
        items: parsedItems,
        sort_order: Number(formState.sort_order) || 0,
        is_published: formState.is_published,
      };

      if (formState.id) {
        const { error } = await supabase
          .from('cms_sections')
          .update(payload)
          .eq('id', formState.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'cms_section.update',
          entityType: 'cms_sections',
          entityId: formState.id,
          summary: `Updated CMS section ${payload.page_slug}/${payload.section_key}`,
        });
        notify('success', `Saved “${payload.page_slug}/${payload.section_key}” live.`);
      } else {
        const { data, error } = await supabase
          .from('cms_sections')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        const isDuplicate = Boolean(formState.duplicatedFrom);
        await logAudit(actor, {
          action: isDuplicate ? 'cms_section.duplicate' : 'cms_section.create',
          entityType: 'cms_sections',
          entityId: data.id,
          summary: isDuplicate
            ? `Duplicated CMS section ${formState.duplicatedFrom} → ${payload.page_slug}/${payload.section_key}`
            : `Created CMS section ${payload.page_slug}/${payload.section_key}`,
          metadata: isDuplicate ? { source_section: formState.duplicatedFrom } : undefined,
        });
        notify(
          'success',
          isDuplicate
            ? `Duplicated section into “${payload.page_slug}/${payload.section_key}”.`
            : `Created CMS section “${payload.page_slug}/${payload.section_key}”.`
        );
      }

      setEditorOpen(false);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save CMS section.');
    } finally {
      setSavingSection(false);
    }
  };

  const togglePublishSection = async (row: CmsSectionRow) => {
    if (!canEdit) return;
    const nextVal = !row.is_published;
    const { error } = await supabase
      .from('cms_sections')
      .update({ is_published: nextVal })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'cms_section.toggle_publish',
      entityType: 'cms_sections',
      entityId: row.id,
      summary: `${nextVal ? 'Published' : 'Unpublished'} CMS section ${row.page_slug}/${row.section_key}`,
    });
    notify(
      'success',
      nextVal
        ? `Section “${row.page_slug}/${row.section_key}” published live.`
        : `Section “${row.page_slug}/${row.section_key}” set to Draft — optional sections hide cleanly on the live frontend without breaking layout.`
    );
    await loadData();
  };

  const handleDeleteSection = async () => {
    if (!deleteTarget || !canEdit) return;
    setDeleting(true);
    try {
      const { data: deletedRows, error } = await supabase
        .from('cms_sections')
        .delete()
        .eq('id', deleteTarget.id)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'No CMS section was deleted. Your account may lack permission to delete CMS sections.'
        );
      }
      await logAudit(actor, {
        action: 'cms_section.delete',
        entityType: 'cms_sections',
        entityId: deleteTarget.id,
        summary: `Deleted CMS section ${deleteTarget.page_slug}/${deleteTarget.section_key}`,
      });
      notify('success', `Deleted section “${deleteTarget.section_key}”.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete section.');
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDeleteSections = async () => {
    if (!bulkDeleteState || !canEdit) return;
    setDeleting(true);
    try {
      const ids = bulkDeleteState.rows.map((r) => r.id);
      const { data: deletedRows, error } = await supabase
        .from('cms_sections')
        .delete()
        .in('id', ids)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'No CMS sections were deleted. Your account may lack permission to delete CMS sections.'
        );
      }
      const deletedIds = deletedRows.map((r) => r.id);
      await logAudit(actor, {
        action: 'cms_section.bulk_delete',
        entityType: 'cms_sections',
        summary: `Deleted ${deletedIds.length} CMS section(s)`,
        metadata: { count: deletedIds.length, ids: deletedIds },
      });
      notify(
        'success',
        `Deleted ${deletedIds.length} CMS section${deletedIds.length === 1 ? '' : 's'}.`
      );
      bulkDeleteState.clear();
      setBulkDeleteState(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const pageSlugs = useMemo(() => {
    const set = new Set<string>(STANDARD_PAGES);
    sections.forEach((s) => set.add(s.page_slug));
    return Array.from(set);
  }, [sections]);

  const displayedSections = useMemo(() => {
    if (activePageFilter === 'all') return sections;
    return sections.filter((s) => s.page_slug === activePageFilter);
  }, [sections, activePageFilter]);

  const publishedCount = useMemo(
    () => sections.filter((s) => s.is_published).length,
    [sections]
  );

  const columns: TableColumn<CmsSectionRow>[] = [
    {
      key: 'section_key',
      label: 'Page & Section',
      sortable: true,
      isRowHeader: true,
      sortValue: (row) => `${row.page_slug}/${row.section_key}`,
      exportValue: (row) => `${row.page_slug}/${row.section_key}`,
      render: (row) => (
        <div className="max-w-[155px] min-w-0">
          <AdminStatusPill label={formatPageLabel(row.page_slug)} tone="teal" />
          <p
            className="font-mono text-xs font-semibold text-slate-800 truncate mt-1"
            title={row.section_key}
            translate="no"
          >
            {row.section_key}
          </p>
        </div>
      ),
    },
    {
      key: 'title',
      label: 'Headline & Summary',
      sortable: true,
      render: (row) => {
        const itemCount = Array.isArray(row.items) ? row.items.length : 0;
        return (
          <div className="max-w-[195px] min-w-0">
            <p className="font-semibold text-slate-900 truncate" title={row.title ?? ''}>
              {row.title || '—'}
            </p>
            <p className="text-xs text-slate-600 truncate">
              {row.subtitle || row.body || 'No body copy'}
            </p>
            {itemCount > 0 && (
              <span className="inline-block mt-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
                {formatNumber(itemCount)} structured item{itemCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'sort_order',
      label: 'Order',
      sortable: true,
      numeric: true,
      align: 'right',
      className: 'w-12 px-2.5',
      render: (row) => <span className="tabular-nums text-xs text-slate-700">{row.sort_order}</span>,
    },
    {
      key: 'is_published',
      label: 'Status',
      sortable: true,
      className: 'px-2.5',
      exportValue: (row) => (row.is_published ? 'Published' : 'Draft'),
      render: (row) => (
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => void togglePublishSection(row)}
          title={
            row.is_published
              ? 'Click to unpublish — hides optional sections cleanly on the live frontend without breaking layout'
              : 'Click to publish this section on the live website'
          }
          className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            row.is_published
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
              : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
          }`}
        >
          {row.is_published ? (
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          )}
          {row.is_published ? 'Published' : 'Draft'}
        </button>
      ),
    },
    {
      key: 'updated_at',
      label: 'Updated',
      sortable: true,
      numeric: true,
      className: 'px-2.5',
      exportValue: (row) => formatDate(row.updated_at, true),
      render: (row) => (
        <span
          className="text-xs text-slate-600 whitespace-nowrap"
          title={formatDate(row.updated_at, true)}
        >
          {formatDate(row.updated_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-2.5',
      render: (row) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {canEdit ? (
            <>
              <button
                type="button"
                onClick={() => openEditSection(row)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => openDuplicateSection(row)}
                aria-label={`Duplicate section ${row.page_slug}/${row.section_key}`}
                title="Duplicate Section"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(row)}
                aria-label={`Delete section ${row.page_slug}/${row.section_key}`}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          ) : (
            <span className="text-xs font-medium text-slate-500 px-2">Read-only</span>
          )}
        </div>
      ),
    },
  ];

  const sectionBulkActions: BulkAction<CmsSectionRow>[] = canEdit
    ? [
        {
          label: 'Publish Selected',
          variant: 'primary',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (rows, clear) => {
            const ids = rows.map((r) => r.id);
            const { error } = await supabase
              .from('cms_sections')
              .update({ is_published: true })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'cms_section.bulk_publish',
              entityType: 'cms_sections',
              summary: `Published ${ids.length} CMS section(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Published ${ids.length} section${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadData();
          },
        },
        {
          label: 'Unpublish Selected',
          variant: 'default',
          icon: <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (rows, clear) => {
            const ids = rows.map((r) => r.id);
            const { error } = await supabase
              .from('cms_sections')
              .update({ is_published: false })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'cms_section.bulk_unpublish',
              entityType: 'cms_sections',
              summary: `Unpublished ${ids.length} CMS section(s)`,
              metadata: { count: ids.length, ids },
            });
            notify(
              'success',
              `Unpublished ${ids.length} section${ids.length === 1 ? '' : 's'} — optional sections hide cleanly on the live frontend without breaking layout.`
            );
            clear();
            await loadData();
          },
        },
        {
          label: 'Delete Selected',
          variant: 'danger',
          icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (rows, clear) => {
            setBulkDeleteState({ rows, clear });
          },
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Real-Time Content Management"
        title="Site Settings & Page Sections"
        description="Edit global organisation details, social media channels, SEO defaults, and structured page sections published directly to the public website."
        breadcrumbs={[{ label: 'Overview', to: '/admin' }, { label: 'Site & Page CMS' }]}
        badge={
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
            <Radio className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
            Supabase Realtime Live
          </span>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Refresh
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openCreateSection}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Add CMS Section
              </button>
            )}
          </>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="CMS overview metrics">
        <AdminKpiCard
          label="Total Page Sections"
          value={formatNumber(sections.length)}
          hint={`Across ${formatNumber(pageSlugs.length)} page groups`}
          icon={<Layers className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Published Live"
          value={formatNumber(publishedCount)}
          hint={`${formatNumber(sections.length - publishedCount)} in draft`}
          icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
        <AdminKpiCard
          label="Social Media Channels"
          value={`${formatNumber(configuredSocialCount)} / ${SOCIAL_CHANNELS.length}`}
          hint="Synced to Navbar, Footer & Contact"
          icon={<Share2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Site Settings Status"
          value={settingsRow ? 'Configured' : 'Uninitialised'}
          hint={settingsRow ? `Updated ${formatDate(settingsRow.updated_at)}` : 'Save Global Settings'}
          icon={<Globe className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Primary Domain Tabs */}
      <div
        role="tablist"
        aria-label="CMS views"
        className="tsl-tablist gap-2 border-b border-slate-200"
      >
        <button
          ref={(el) => {
            tabRefs.current[0] = el;
          }}
          id={`${formIdPrefix}-tab-sections`}
          type="button"
          role="tab"
          aria-selected={activeTab === 'sections'}
          tabIndex={activeTab === 'sections' ? 0 : -1}
          onClick={() => setTab('sections')}
          onKeyDown={(e) => handleTabKeyDown(e, 0)}
          className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            activeTab === 'sections'
              ? 'text-[#0C6460] bg-[#EFFDFC]/60'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
          }`}
        >
          <Layers className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Page Sections</span>
          <span className="px-2 py-0.5 text-xs rounded-full bg-white border border-slate-200 text-slate-700 tabular-nums">
            {formatNumber(sections.length)}
          </span>
        </button>

        <button
          ref={(el) => {
            tabRefs.current[1] = el;
          }}
          id={`${formIdPrefix}-tab-navigation`}
          type="button"
          role="tab"
          aria-selected={activeTab === 'navigation'}
          tabIndex={activeTab === 'navigation' ? 0 : -1}
          onClick={() => setTab('navigation')}
          onKeyDown={(e) => handleTabKeyDown(e, 1)}
          className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            activeTab === 'navigation'
              ? 'text-[#0C6460] bg-[#EFFDFC]/60'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
          }`}
        >
          <Compass className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Navigation &amp; Footer</span>
          <span className="px-2 py-0.5 text-xs rounded-full bg-white border border-slate-200 text-slate-700 tabular-nums">
            {formatNumber(navItemsDraft.length + totalFooterLinkCount)}
          </span>
        </button>

        <button
          ref={(el) => {
            tabRefs.current[2] = el;
          }}
          id={`${formIdPrefix}-tab-settings`}
          type="button"
          role="tab"
          aria-selected={activeTab === 'settings'}
          tabIndex={activeTab === 'settings' ? 0 : -1}
          onClick={() => setTab('settings')}
          onKeyDown={(e) => handleTabKeyDown(e, 2)}
          className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            activeTab === 'settings'
              ? 'text-[#0C6460] bg-[#EFFDFC]/60'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
          }`}
        >
          <Globe className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Global Site Settings &amp; Socials</span>
        </button>
      </div>

      {activeTab === 'sections' && (
        <div
          role="tabpanel"
          aria-labelledby={`${formIdPrefix}-tab-sections`}
          className="space-y-4"
        >
          <AdminSectionCard
            title="Page-Grouped CMS Sections"
            description="Manage sections across all 16 public pages and legal documents, duplicate existing blocks, or run bulk actions."
            icon={<Layers className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <div className="space-y-4">
              {/* Page Filter Pills covering all 16 public pages */}
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter sections by page"
              >
                <button
                  type="button"
                  onClick={() => setPageFilter('all')}
                  className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    activePageFilter === 'all'
                      ? 'bg-[#024526] text-white border-[#024526]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  All Pages ({formatNumber(sections.length)})
                </button>
                {pageSlugs.map((slug) => {
                  const count = sections.filter((s) => s.page_slug === slug).length;
                  const active = activePageFilter === slug;
                  return (
                    <button
                      key={slug}
                      type="button"
                      onClick={() => setPageFilter(slug)}
                      className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        active
                          ? 'bg-[#0C6460] text-white border-[#0C6460]'
                          : count > 0
                            ? 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-white'
                      }`}
                    >
                      {formatPageLabel(slug)} ({formatNumber(count)})
                    </button>
                  );
                })}
              </div>

              <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/80 text-xs text-slate-700">
                <Info
                  className="w-4 h-4 text-[#0C6460] shrink-0 mt-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  Toggling a section to <strong className="font-semibold text-slate-900">Draft</strong>{' '}
                  unpublishes optional blocks cleanly on the live frontend without breaking page layout.
                  Core page heroes retain a safe structural heading fallback so pages never lose their H1.
                </p>
              </div>

              <AdminDataTable
                caption="CMS Page Sections"
                data={displayedSections}
                columns={columns}
                getRowId={(r) => r.id}
                loading={loading}
                searchPlaceholder="Search page, section key, headline, subtitle, body…"
                searchAccessor={(r) =>
                  `${r.page_slug} ${formatPageLabel(r.page_slug)} ${r.section_key} ${r.eyebrow ?? ''} ${r.title ?? ''} ${r.subtitle ?? ''} ${r.body ?? ''}`
                }
                filters={[
                  {
                    key: 'published',
                    label: 'Status',
                    options: [
                      { value: 'published', label: 'Published' },
                      { value: 'draft', label: 'Draft' },
                    ],
                    predicate: (r, v) => (v === 'published' ? r.is_published : !r.is_published),
                  },
                ]}
                dateAccessor={(r) => r.updated_at}
                dateFilterLabel="Updated"
                defaultSortKey="sort_order"
                defaultSortDir="asc"
                csvFilename="tsl-cms-sections.csv"
                bulkActions={sectionBulkActions}
                emptyTitle={
                  activePageFilter !== 'all'
                    ? `No sections published yet for ${formatPageLabel(activePageFilter)}`
                    : 'No CMS sections found'
                }
                emptyDescription={
                  activePageFilter !== 'all'
                    ? `Use “Add CMS Section” with a subsection preset to manage copy on the ${formatPageLabel(activePageFilter)} page.`
                    : 'Create your first CMS section using the button above.'
                }
              />
            </div>
          </AdminSectionCard>
        </div>
      )}

      {activeTab === 'navigation' && (
        <form
          role="tabpanel"
          aria-labelledby={`${formIdPrefix}-tab-navigation`}
          onSubmit={(e) => void handleSaveNavigation(e)}
          className="space-y-6"
        >
          <datalist id={`${formIdPrefix}-route-suggestions`}>
            {PUBLIC_ROUTE_SUGGESTIONS.map((route) => (
              <option key={route} value={route} />
            ))}
          </datalist>

          {navDirty && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs font-medium"
            >
              <span>
                You have unsaved Navigation or Footer edits. Save below to broadcast updates to the live site.
              </span>
              {canEdit && (
                <button
                  type="submit"
                  disabled={savingNavigation}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {savingNavigation ? 'Publishing…' : 'Save Navigation & Footer'}
                </button>
              )}
            </div>
          )}

          {/* Header Navigation Structured Editor */}
          <AdminSectionCard
            title="Header Navigation Links"
            description="Manage the primary navigation bar links stored in site_settings.nav_items. Reorder, rename, add, or remove routes without editing JSON."
            icon={<Compass className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => setNavDeleteConfirm({ kind: 'restore_defaults' })}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Restore Defaults
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNavItemsDraft((prev) => [...prev, { label: '', path: '/' }]);
                        setNavDirty(true);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Add Header Link
                    </button>
                  </>
                )}
              </div>
            }
          >
            <div className="mb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/70 text-slate-800">
              <div className="flex items-start gap-2.5 min-w-0">
                <Info
                  className="w-4 h-4 text-[#0C6460] shrink-0 mt-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <div className="space-y-1 text-xs leading-relaxed">
                  <p className="font-semibold text-[#024526]">
                    Desktop Navbar Overflow &amp; Link Guardrails
                  </p>
                  <p className="text-slate-700">
                    The desktop Navbar safely displays up to{' '}
                    <strong className="font-semibold text-slate-900">
                      {DESKTOP_PRIMARY_NAV_INLINE_MAX} primary links
                    </strong>{' '}
                    inline and automatically moves additional links (link #9 and onward) into an
                    accessible <strong className="font-semibold text-slate-900">More</strong>{' '}
                    dropdown menu — while the mobile drawer shows every link — so editing navigation
                    can never break layout or overlap Search. Keep labels concise (recommended ≤{' '}
                    {RECOMMENDED_NAV_LABEL_MAX} characters); internal routes missing a leading{' '}
                    <code className="font-mono text-slate-900">/</code> are normalized automatically
                    and unsafe URL protocols are blocked.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center self-start shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums border border-[#0C6460]/30 bg-white text-[#024526]">
                {navItemsDraft.length <= DESKTOP_PRIMARY_NAV_INLINE_MAX
                  ? `${formatNumber(navItemsDraft.length)}/${DESKTOP_PRIMARY_NAV_INLINE_MAX} inline desktop`
                  : `${DESKTOP_PRIMARY_NAV_INLINE_MAX} inline + ${formatNumber(
                      navItemsDraft.length - DESKTOP_PRIMARY_NAV_INLINE_MAX
                    )} in More`}
              </span>
            </div>

            {navItemsDraft.length === 0 ? (
              <p className="text-xs text-slate-600 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                No header navigation links configured. Add a link above or restore TSL defaults.
              </p>
            ) : (
              <div className="space-y-2.5">
                {navItemsDraft.map((item, idx) => {
                  const pathCheck = item.path.trim()
                    ? validateAndNormalizeCmsUrl(item.path, false)
                    : { valid: true, normalized: '' };
                  const inMoreMenu = idx >= DESKTOP_PRIMARY_NAV_INLINE_MAX;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 md:grid-cols-[auto_1fr_1fr_auto] items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70"
                    >
                      <div className="flex md:flex-col items-center md:items-start gap-1.5 pt-2.5 px-1.5">
                        <span className="text-xs font-semibold text-slate-600 tabular-nums">
                          #{idx + 1}
                        </span>
                        {inMoreMenu && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-200/80 text-slate-700 whitespace-nowrap">
                            More menu
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <label
                          htmlFor={`${formIdPrefix}-nav-label-${idx}`}
                          className="sr-only"
                        >
                          Header link {idx + 1} label
                        </label>
                        <input
                          id={`${formIdPrefix}-nav-label-${idx}`}
                          type="text"
                          required
                          disabled={!canEdit}
                          value={item.label}
                          onChange={(e) => {
                            setNavItemsDraft((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, label: e.target.value } : row
                              )
                            );
                            setNavDirty(true);
                          }}
                          placeholder="Link Label (e.g. TSL Academy)"
                          className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                        <div className="mt-1 px-0.5">
                          <SoftLengthMeter
                            length={item.label.trim().length}
                            max={RECOMMENDED_NAV_LABEL_MAX}
                            overHint="Truncates on desktop"
                          />
                        </div>
                      </div>
                      <div className="min-w-0">
                        <label
                          htmlFor={`${formIdPrefix}-nav-path-${idx}`}
                          className="sr-only"
                        >
                          Header link {idx + 1} URL or route path
                        </label>
                        <input
                          id={`${formIdPrefix}-nav-path-${idx}`}
                          type="text"
                          required
                          spellCheck={false}
                          disabled={!canEdit}
                          list={`${formIdPrefix}-route-suggestions`}
                          value={item.path}
                          aria-invalid={!pathCheck.valid}
                          onChange={(e) => {
                            setNavItemsDraft((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, path: e.target.value } : row
                              )
                            );
                            setNavDirty(true);
                          }}
                          onBlur={() => {
                            const check = validateAndNormalizeCmsUrl(item.path, true);
                            if (check.valid && check.wasNormalized) {
                              setNavItemsDraft((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, path: check.normalized } : row
                                )
                              );
                              setNavDirty(true);
                            }
                          }}
                          placeholder="/academy or https://…"
                          className={`w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 ${
                            !pathCheck.valid
                              ? 'border-red-500 focus-visible:ring-red-700'
                              : 'border-slate-300 focus-visible:ring-[#0C6460]'
                          }`}
                        />
                        {!pathCheck.valid && (
                          <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                            {pathCheck.error}
                          </p>
                        )}
                      </div>
                      {canEdit && (
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveNavItem(idx, -1)}
                            aria-label={`Move header link “${item.label || idx + 1}” up`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <ArrowUp className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === navItemsDraft.length - 1}
                            onClick={() => moveNavItem(idx, 1)}
                            aria-label={`Move header link “${item.label || idx + 1}” down`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <ArrowDown className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setNavDeleteConfirm({
                                kind: 'nav_item',
                                index: idx,
                                label: item.label.trim() || `Header link #${idx + 1}`,
                              })
                            }
                            aria-label={`Delete header link “${item.label || idx + 1}”`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </AdminSectionCard>

          {/* Footer Columns & Links Structured Editor */}
          <AdminSectionCard
            title="Footer Column Groups & Links"
            description="Organise footer link columns stored in site_settings.footer_columns. Mark external URLs so they open cleanly in a new tab."
            icon={<PanelBottom className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              canEdit ? (
                <button
                  type="button"
                  onClick={() => {
                    setFooterColumnsDraft((prev) => [
                      ...prev,
                      { title: '', links: [{ label: '', path: '/', external: false }] },
                    ]);
                    setNavDirty(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Add Footer Column
                </button>
              ) : undefined
            }
            footer={
              <>
                <span className="text-xs text-slate-600 tabular-nums">
                  {formatNumber(navItemsDraft.length)} header links ·{' '}
                  {formatNumber(footerColumnsDraft.length)} footer columns (
                  {formatNumber(totalFooterLinkCount)} links)
                </span>
                {canEdit && (
                  <button
                    type="submit"
                    disabled={savingNavigation}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {savingNavigation ? 'Saving Navigation…' : 'Save Navigation & Footer'}
                  </button>
                )}
              </>
            }
          >
            {footerColumnsDraft.length === 0 ? (
              <p className="text-xs text-slate-600 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                No footer columns configured. Add a column above or restore TSL defaults.
              </p>
            ) : (
              <div className="space-y-5">
                {footerColumnsDraft.map((col, colIdx) => (
                  <div
                    key={colIdx}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-2.5 pb-3 border-b border-slate-200">
                      <span className="text-xs font-semibold text-slate-600 tabular-nums">
                        Column {colIdx + 1}
                      </span>
                      <div className="flex-1 min-w-[200px]">
                        <label
                          htmlFor={`${formIdPrefix}-fcol-title-${colIdx}`}
                          className="sr-only"
                        >
                          Footer column {colIdx + 1} heading
                        </label>
                        <input
                          id={`${formIdPrefix}-fcol-title-${colIdx}`}
                          type="text"
                          required
                          disabled={!canEdit}
                          value={col.title}
                          onChange={(e) => {
                            setFooterColumnsDraft((prev) =>
                              prev.map((c, i) =>
                                i === colIdx ? { ...c, title: e.target.value } : c
                              )
                            );
                            setNavDirty(true);
                          }}
                          placeholder="Column Heading (e.g. Verification & Governance)"
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>
                      {canEdit && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={colIdx === 0}
                            onClick={() => moveFooterColumn(colIdx, -1)}
                            aria-label={`Move footer column “${col.title || colIdx + 1}” up`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <ArrowUp className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={colIdx === footerColumnsDraft.length - 1}
                            onClick={() => moveFooterColumn(colIdx, 1)}
                            aria-label={`Move footer column “${col.title || colIdx + 1}” down`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <ArrowDown className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setNavDeleteConfirm({
                                kind: 'footer_column',
                                colIndex: colIdx,
                                label: col.title.trim() || `Footer column #${colIdx + 1}`,
                              })
                            }
                            aria-label={`Delete footer column “${col.title || colIdx + 1}”`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      {col.links.map((link, linkIdx) => (
                        <div
                          key={linkIdx}
                          className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto_auto] items-center gap-2 p-2.5 bg-white border border-slate-200 rounded-lg"
                        >
                          <div>
                            <label
                              htmlFor={`${formIdPrefix}-fl-${colIdx}-${linkIdx}-label`}
                              className="sr-only"
                            >
                              Column {colIdx + 1}, link {linkIdx + 1} label
                            </label>
                            <input
                              id={`${formIdPrefix}-fl-${colIdx}-${linkIdx}-label`}
                              type="text"
                              required
                              disabled={!canEdit}
                              value={link.label}
                              onChange={(e) => {
                                setFooterColumnsDraft((prev) =>
                                  prev.map((c, ci) =>
                                    ci === colIdx
                                      ? {
                                          ...c,
                                          links: c.links.map((l, li) =>
                                            li === linkIdx ? { ...l, label: e.target.value } : l
                                          ),
                                        }
                                      : c
                                  )
                                );
                                setNavDirty(true);
                              }}
                              placeholder="Link Label"
                              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            />
                          </div>
                          <div className="min-w-0">
                            <label
                              htmlFor={`${formIdPrefix}-fl-${colIdx}-${linkIdx}-path`}
                              className="sr-only"
                            >
                              Column {colIdx + 1}, link {linkIdx + 1} path or URL
                            </label>
                            {(() => {
                              const flCheck = link.path.trim()
                                ? validateAndNormalizeCmsUrl(link.path, false)
                                : { valid: true, normalized: '' };
                              return (
                                <>
                                  <input
                                    id={`${formIdPrefix}-fl-${colIdx}-${linkIdx}-path`}
                                    type="text"
                                    required
                                    spellCheck={false}
                                    disabled={!canEdit}
                                    list={`${formIdPrefix}-route-suggestions`}
                                    value={link.path}
                                    aria-invalid={!flCheck.valid}
                                    onChange={(e) => {
                                      setFooterColumnsDraft((prev) =>
                                        prev.map((c, ci) =>
                                          ci === colIdx
                                            ? {
                                                ...c,
                                                links: c.links.map((l, li) =>
                                                  li === linkIdx ? { ...l, path: e.target.value } : l
                                                ),
                                              }
                                            : c
                                        )
                                      );
                                      setNavDirty(true);
                                    }}
                                    onBlur={() => {
                                      const check = validateAndNormalizeCmsUrl(link.path, true);
                                      if (check.valid && check.wasNormalized) {
                                        setFooterColumnsDraft((prev) =>
                                          prev.map((c, ci) =>
                                            ci === colIdx
                                              ? {
                                                  ...c,
                                                  links: c.links.map((l, li) =>
                                                    li === linkIdx
                                                      ? { ...l, path: check.normalized }
                                                      : l
                                                  ),
                                                }
                                              : c
                                          )
                                        );
                                        setNavDirty(true);
                                      }
                                    }}
                                    placeholder="/privacy or https://…"
                                    className={`w-full min-h-[44px] px-3 py-2 text-sm font-mono border rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 ${
                                      !flCheck.valid
                                        ? 'border-red-500 focus-visible:ring-red-700'
                                        : 'border-slate-300 focus-visible:ring-[#0C6460]'
                                    }`}
                                  />
                                  {!flCheck.valid && (
                                    <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                                      {flCheck.error}
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                          <label className="inline-flex items-center gap-2 min-h-[44px] px-2 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap">
                            <input
                              type="checkbox"
                              disabled={!canEdit}
                              checked={link.external}
                              onChange={(e) => {
                                setFooterColumnsDraft((prev) =>
                                  prev.map((c, ci) =>
                                    ci === colIdx
                                      ? {
                                          ...c,
                                          links: c.links.map((l, li) =>
                                            li === linkIdx
                                              ? { ...l, external: e.target.checked }
                                              : l
                                          ),
                                        }
                                      : c
                                  )
                                );
                                setNavDirty(true);
                              }}
                              className="w-4 h-4 accent-[#0C6460] rounded"
                            />
                            External
                          </label>
                          {canEdit && (
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                disabled={linkIdx === 0}
                                onClick={() => moveFooterLink(colIdx, linkIdx, -1)}
                                aria-label={`Move footer link “${link.label || linkIdx + 1}” up`}
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                <ArrowUp className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={linkIdx === col.links.length - 1}
                                onClick={() => moveFooterLink(colIdx, linkIdx, 1)}
                                aria-label={`Move footer link “${link.label || linkIdx + 1}” down`}
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                <ArrowDown className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setNavDeleteConfirm({
                                    kind: 'footer_link',
                                    colIndex: colIdx,
                                    linkIndex: linkIdx,
                                    label: link.label.trim() || `Link #${linkIdx + 1}`,
                                  })
                                }
                                aria-label={`Delete footer link “${link.label || linkIdx + 1}”`}
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setFooterColumnsDraft((prev) =>
                            prev.map((c, ci) =>
                              ci === colIdx
                                ? { ...c, links: [...c.links, { label: '', path: '/', external: false }] }
                                : c
                            )
                          );
                          setNavDirty(true);
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-[#0C6460] bg-white border border-[#0C6460]/30 rounded-lg hover:bg-[#EFFDFC] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Add Link to Column
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </AdminSectionCard>
        </form>
      )}

      {activeTab === 'settings' && (
        <form
          role="tabpanel"
          aria-labelledby={`${formIdPrefix}-tab-settings`}
          onSubmit={(e) => void handleSaveSettings(e)}
          className="space-y-6"
        >
          {/* 1. Organisation Profile */}
          <AdminSectionCard
            title="Organisation Profile & Brand Assets"
            description="Primary identity details displayed across headers, footers, certificates, and structured metadata."
            icon={<Building2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor={`${formIdPrefix}-org`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Organisation Name
                </label>
                <input
                  id={`${formIdPrefix}-org`}
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${formIdPrefix}-tagline`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Institutional Tagline
                </label>
                <input
                  id={`${formIdPrefix}-tagline`}
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Sustainability Advisory & ISSB Training Partner"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <AdminImageUploader
                  label="Primary Organisation Logo"
                  value={logoUrl}
                  onChange={(url) => setLogoUrl(url)}
                  folder="brand"
                  aspectHint="logo"
                  disabled={!canEdit}
                  hint="Converted to WebP and stored in Supabase Storage (tsl-media/brand). Used in the navigation bar, certificates, and structured metadata."
                />
              </div>

              <div>
                <AdminImageUploader
                  label="Dark / Inverse Logo"
                  value={darkLogoUrl}
                  onChange={(url) => setDarkLogoUrl(url)}
                  folder="brand"
                  aspectHint="logo"
                  disabled={!canEdit}
                  hint="Optional light or inverse logo mark displayed on dark green banners and footers (tsl-media/brand)."
                />
              </div>
            </div>
          </AdminSectionCard>

          {/* 1B. Company Profile PDF & Indicative USD Exchange Rate */}
          <AdminSectionCard
            title="Company Profile Document & Indicative Currency Rate"
            description="Publish the official downloadable TSL Sustainability Company Profile PDF and configure the indicative GHS-to-USD reference rate displayed alongside programme and workshop fees."
            icon={<FileText className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            {(() => {
              const pdfCheck = validateAndNormalizeCmsUrl(companyProfilePdfUrl, true);
              const pdfIsHttpsOrInternal =
                !pdfCheck.normalized ||
                /^https:\/\//i.test(pdfCheck.normalized) ||
                pdfCheck.normalized.startsWith('/');
              const pdfValid = pdfCheck.valid && pdfIsHttpsOrInternal;
              const parsedFx = Number(fxUsdRateInput.trim());
              const fxIsValid = Number.isFinite(parsedFx) && parsedFx > 0;
              const effectiveFx = fxIsValid ? parsedFx : DEFAULT_FX_USD_RATE;
              const sampleUsd = convertGhsToUsd(5000, effectiveFx);

              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Company Profile PDF Upload + HTTPS URL Fallback */}
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor={`${formIdPrefix}-company-pdf`}
                        className="text-xs font-semibold text-slate-700"
                      >
                        Company Profile PDF (Direct Upload or HTTPS URL)
                      </label>
                      <AdminStatusPill
                        label={
                          companyProfilePdfUrl.trim() && pdfValid
                            ? 'PDF Configured'
                            : 'Not Configured'
                        }
                        tone={companyProfilePdfUrl.trim() && pdfValid ? 'emerald' : 'slate'}
                        dot
                      />
                    </div>

                    <input
                      ref={pdfFileInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      disabled={!canEdit || uploadingPdf}
                      onChange={(e) => void handleUploadCompanyProfilePdf(e)}
                      aria-label="Upload Company Profile PDF"
                      className="sr-only"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!canEdit || uploadingPdf}
                        onClick={() => pdfFileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {uploadingPdf ? (
                          <Loader2
                            className="w-4 h-4 motion-safe:animate-spin"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        {uploadingPdf ? 'Uploading PDF…' : 'Upload PDF to Storage'}
                      </button>

                      {companyProfilePdfUrl.trim() && pdfValid && (
                        <a
                          href={pdfCheck.normalized}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Open Current PDF
                        </a>
                      )}

                      {companyProfilePdfUrl.trim() && canEdit && (
                        <button
                          type="button"
                          disabled={uploadingPdf}
                          onClick={() => setCompanyProfilePdfUrl('')}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                        >
                          <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Clear PDF
                        </button>
                      )}
                    </div>

                    <div>
                      <input
                        id={`${formIdPrefix}-company-pdf`}
                        type="url"
                        spellCheck={false}
                        disabled={!canEdit || uploadingPdf}
                        value={companyProfilePdfUrl}
                        aria-invalid={!pdfValid}
                        aria-describedby={`${formIdPrefix}-company-pdf-help`}
                        onChange={(e) => setCompanyProfilePdfUrl(e.target.value)}
                        placeholder="https://…/tsl-sustainability-company-profile.pdf"
                        className={`w-full min-h-[44px] px-3.5 py-2 text-sm font-mono border rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 ${
                          !pdfValid
                            ? 'border-red-500 bg-red-50/40 focus-visible:ring-red-700'
                            : 'border-slate-300 bg-white focus-visible:ring-[#0C6460]'
                        }`}
                      />
                      {!pdfValid ? (
                        <p
                          id={`${formIdPrefix}-company-pdf-help`}
                          role="alert"
                          className="mt-1 text-xs font-medium text-red-700"
                        >
                          {pdfCheck.error ||
                            'Enter a valid https:// URL or upload a PDF file directly.'}
                        </p>
                      ) : (
                        <p
                          id={`${formIdPrefix}-company-pdf-help`}
                          className="mt-1 text-[11px] text-slate-600"
                        >
                          Accepts PDF documents up to {formatFileSize(MAX_UPLOAD_BYTES)} stored in{' '}
                          <code className="font-mono text-slate-800">tsl-media/documents/</code>,
                          or paste a verified HTTPS document URL.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Indicative USD Exchange Rate */}
                  <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-slate-200 text-[#0C6460] shrink-0">
                        <ArrowRightLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div>
                        <label
                          htmlFor={`${formIdPrefix}-fx-usd`}
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Indicative USD Exchange Rate (GHS per 1 USD)
                        </label>
                        <p className="text-[11px] text-slate-600">
                          Reference rate for dual-currency fee previews.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                        1 USD = GHS
                      </span>
                      <input
                        id={`${formIdPrefix}-fx-usd`}
                        type="number"
                        step="0.01"
                        min="0.01"
                        inputMode="decimal"
                        disabled={!canEdit}
                        value={fxUsdRateInput}
                        aria-invalid={!fxIsValid}
                        aria-describedby={`${formIdPrefix}-fx-usd-help`}
                        onChange={(e) => setFxUsdRateInput(e.target.value)}
                        placeholder={String(DEFAULT_FX_USD_RATE.toFixed(2))}
                        className={`flex-1 min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums border rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 ${
                          !fxIsValid
                            ? 'border-red-500 bg-red-50/40 focus-visible:ring-red-700'
                            : 'border-slate-300 bg-white focus-visible:ring-[#0C6460]'
                        }`}
                      />
                    </div>

                    {!fxIsValid ? (
                      <p
                        id={`${formIdPrefix}-fx-usd-help`}
                        role="alert"
                        className="text-xs font-medium text-red-700"
                      >
                        Enter a positive exchange rate greater than 0 (default {DEFAULT_FX_USD_RATE.toFixed(2)}).
                      </p>
                    ) : (
                      <div
                        id={`${formIdPrefix}-fx-usd-help`}
                        className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs text-slate-700 tabular-nums"
                      >
                        <p className="font-semibold text-[#024526]">
                          Live preview: GHS 5,000 ≈ USD{' '}
                          {sampleUsd.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Used as an indicative USD equivalent for international delegates; statutory settlement remains in GHS.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </AdminSectionCard>

          {/* 2. Accra Office & Contact Channels */}
          <AdminSectionCard
            title="Accra Office & Contact Details"
            description="Public office address, GhanaPostGPS digital address, three official telephone lines, academy enquiry address, and per-field public visibility toggles."
            icon={<MapPin className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            {(() => {
              const normalizedGpsDraft = normalizeGhanaPostGps(ghanaPostGps);
              const gpsHasValue = ghanaPostGps.trim().length > 0;
              const gpsIsValid = !gpsHasValue || isValidGhanaPostGps(normalizedGpsDraft);
              const fieldHasValue: Record<keyof ContactDisplayConfig, boolean> = {
                show_email: Boolean(primaryEmail.trim()),
                show_support_phone: Boolean(supportPhone.trim()),
                show_secondary_phone: Boolean(secondaryPhone.trim()),
                show_tertiary_phone: Boolean(tertiaryPhone.trim()),
                show_address: Boolean(address.trim()),
                show_ghana_post_gps: Boolean(normalizedGpsDraft && gpsIsValid),
              };

              return (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-email`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Primary Contact Email
                      </label>
                      <input
                        id={`${formIdPrefix}-email`}
                        type="email"
                        spellCheck={false}
                        disabled={!canEdit}
                        value={primaryEmail}
                        onChange={(e) => setPrimaryEmail(e.target.value)}
                        placeholder="info@tslsustainability.com"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-academy-email`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        TSL Academy Coordinator Email
                      </label>
                      <input
                        id={`${formIdPrefix}-academy-email`}
                        type="email"
                        spellCheck={false}
                        disabled={!canEdit}
                        value={academyEmail}
                        onChange={(e) => setAcademyEmail(e.target.value)}
                        placeholder="u.abiba@tslsustainability.com"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-phone1`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Primary Support Phone
                      </label>
                      <input
                        id={`${formIdPrefix}-phone1`}
                        type="tel"
                        disabled={!canEdit}
                        value={supportPhone}
                        onChange={(e) => setSupportPhone(e.target.value)}
                        placeholder="+233 244 641 447"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-phone2`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Secondary Phone
                      </label>
                      <input
                        id={`${formIdPrefix}-phone2`}
                        type="tel"
                        disabled={!canEdit}
                        value={secondaryPhone}
                        onChange={(e) => setSecondaryPhone(e.target.value)}
                        placeholder="+233 (0) 302 720 629"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-phone3`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Tertiary Phone
                      </label>
                      <input
                        id={`${formIdPrefix}-phone3`}
                        type="tel"
                        disabled={!canEdit}
                        value={tertiaryPhone}
                        onChange={(e) => setTertiaryPhone(e.target.value)}
                        placeholder="+233 (0) 53 506 5476"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`${formIdPrefix}-hours`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Office Hours
                      </label>
                      <input
                        id={`${formIdPrefix}-hours`}
                        type="text"
                        disabled={!canEdit}
                        value={officeHours}
                        onChange={(e) => setOfficeHours(e.target.value)}
                        placeholder="Monday – Friday, 08:30 – 17:00 GMT"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label
                        htmlFor={`${formIdPrefix}-addr`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Accra Office Street Address
                      </label>
                      <input
                        id={`${formIdPrefix}-addr`}
                        type="text"
                        disabled={!canEdit}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor={`${formIdPrefix}-gps`}
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Ghana Post GPS Digital Address
                        </label>
                        {gpsHasValue ? (
                          gpsIsValid ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                              Standardized:{' '}
                              <code className="font-mono tabular-nums">{normalizedGpsDraft}</code>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                              <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                              Invalid GhanaPostGPS format
                            </span>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-600 font-mono">
                            Format: XX-000-0000 or XX-0000-0000
                          </span>
                        )}
                      </div>
                      <input
                        id={`${formIdPrefix}-gps`}
                        type="text"
                        spellCheck={false}
                        autoCapitalize="characters"
                        disabled={!canEdit}
                        value={ghanaPostGps}
                        aria-invalid={gpsHasValue && !gpsIsValid}
                        aria-describedby={`${formIdPrefix}-gps-help`}
                        onChange={(e) => {
                          const upper = e.target.value.toUpperCase().replace(/[^A-Z0-9\s-]/g, '');
                          const candidate = normalizeGhanaPostGps(upper);
                          if (candidate && GHANA_POST_GPS_REGEX.test(candidate)) {
                            setGhanaPostGps(candidate);
                          } else {
                            setGhanaPostGps(upper);
                          }
                        }}
                        onBlur={() => {
                          if (ghanaPostGps.trim()) {
                            setGhanaPostGps(normalizeGhanaPostGps(ghanaPostGps));
                          }
                        }}
                        placeholder="GA-183-8164 or GZ-0123-4567"
                        className={`w-full min-h-[44px] px-3.5 py-2 text-sm font-mono uppercase tracking-wide border rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 ${
                          gpsHasValue && !gpsIsValid
                            ? 'border-red-500 bg-red-50/40 focus-visible:ring-red-700'
                            : 'border-slate-300 bg-white focus-visible:ring-[#0C6460]'
                        }`}
                      />
                      {gpsHasValue && !gpsIsValid ? (
                        <p
                          id={`${formIdPrefix}-gps-help`}
                          role="alert"
                          className="mt-1 text-xs font-medium text-red-700"
                        >
                          Enter a valid GhanaPostGPS digital address matching{' '}
                          <code className="font-mono">XX-000-0000</code> or{' '}
                          <code className="font-mono">XX-0000-0000</code> (for example{' '}
                          <code className="font-mono">GA-183-8164</code> or{' '}
                          <code className="font-mono">GZ-0123-4567</code>).
                        </p>
                      ) : (
                        <p id={`${formIdPrefix}-gps-help`} className="mt-1 text-[11px] text-slate-600">
                          Auto-uppercased and standardized to GhanaPostGPS format (
                          <code className="font-mono text-slate-800">XX-000-0000</code> or{' '}
                          <code className="font-mono text-slate-800">XX-0000-0000</code>). Leave
                          blank if not yet assigned, and toggle{' '}
                          <strong className="font-semibold text-slate-800">
                            Show Ghana Post GPS Address
                          </strong>{' '}
                          below to publish publicly.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Public Contact Display Visibility Switches */}
                  <div className="pt-5 border-t border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Public Contact Display Visibility
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Control which contact fields render across the public website, invoices,
                          and AI discovery endpoints. Empty fields remain hidden automatically.
                        </p>
                      </div>
                      <AdminStatusPill
                        label={`${
                          CONTACT_VISIBILITY_CONTROLS.filter((c) => contactDisplayConfig[c.key]).length
                        } of ${CONTACT_VISIBILITY_CONTROLS.length} visible`}
                        tone="teal"
                        dot
                      />
                    </div>

                    <div
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
                      role="group"
                      aria-label="Public contact display visibility controls"
                    >
                      {CONTACT_VISIBILITY_CONTROLS.map((ctrl) => {
                        const enabled = Boolean(contactDisplayConfig[ctrl.key]);
                        const hasValue = fieldHasValue[ctrl.key];
                        return (
                          <button
                            key={ctrl.key}
                            type="button"
                            aria-pressed={enabled}
                            disabled={!canEdit}
                            onClick={() =>
                              setContactDisplayConfig((prev) => ({
                                ...prev,
                                [ctrl.key]: !prev[ctrl.key],
                              }))
                            }
                            className={`flex items-start justify-between gap-3 w-full min-h-[44px] p-3.5 text-left rounded-xl border transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                              enabled
                                ? 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50/70'
                                : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-slate-900">
                                  {ctrl.label}
                                </span>
                                {enabled && !hasValue && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-900">
                                    No value yet
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                                {ctrl.description}
                              </p>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 border ${
                                enabled
                                  ? 'bg-[#0C6460] text-white border-[#0C6460]'
                                  : 'bg-white text-slate-700 border-slate-300'
                              }`}
                            >
                              {enabled ? (
                                <Eye className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                              ) : (
                                <EyeOff className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                              )}
                              {enabled ? 'Shown' : 'Hidden'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}
          </AdminSectionCard>

          {/* 3. Dedicated Social Media Channels Structured Editor */}
          <AdminSectionCard
            title="Social Media Channels"
            description="Structured social links stored in site_settings.social_links. Configured URLs render automatically in the Navbar, Footer, Contact page, and JSON-LD schema without code edits."
            icon={<Share2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <AdminStatusPill
                label={`${configuredSocialCount} of ${SOCIAL_CHANNELS.length} configured`}
                tone={configuredSocialCount > 0 ? 'emerald' : 'slate'}
                dot
              />
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SOCIAL_CHANNELS.map((ch) => {
                const rawValue = socialDrafts[ch.key];
                const resolvedHref = resolveSocialPreviewHref(ch.key, rawValue);
                const hasInvalidInput = rawValue.trim().length > 0 && !resolvedHref;

                return (
                  <div
                    key={ch.key}
                    className={`p-4 rounded-xl border transition-colors ${
                      resolvedHref
                        ? 'border-emerald-200 bg-emerald-50/25'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor={`${formIdPrefix}-social-${ch.key}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                      >
                        {ch.key === 'whatsapp' ? (
                          <MessageCircle
                            className="w-3.5 h-3.5 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Globe
                            className="w-3.5 h-3.5 text-[#0C6460]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                        <span>{ch.label}</span>
                        <span className="font-mono text-[11px] font-normal text-slate-600" translate="no">
                          ({ch.key})
                        </span>
                      </label>
                      <AdminStatusPill
                        label={resolvedHref ? 'Active' : hasInvalidInput ? 'Invalid URL' : 'Not set'}
                        tone={resolvedHref ? 'emerald' : hasInvalidInput ? 'rose' : 'slate'}
                        dot
                      />
                    </div>

                    <p className="text-[11px] text-slate-600 mb-2">{ch.helper}</p>

                    <div className="flex items-center gap-2">
                      <input
                        id={`${formIdPrefix}-social-${ch.key}`}
                        type={ch.inputType}
                        spellCheck={false}
                        value={rawValue}
                        onChange={(e) =>
                          setSocialDrafts((prev) => ({ ...prev, [ch.key]: e.target.value }))
                        }
                        placeholder={ch.placeholder}
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                      {rawValue.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            setSocialDrafts((prev) => ({ ...prev, [ch.key]: '' }))
                          }
                          aria-label={`Clear ${ch.label}`}
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-600 bg-white border border-slate-300 rounded-lg hover:text-red-700 hover:border-red-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      )}
                      {resolvedHref && (
                        <a
                          href={resolvedHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${ch.label} in new tab`}
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <ExternalLink className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    {ch.key === 'whatsapp' && resolvedHref && (
                      <p className="mt-1.5 text-[11px] font-mono text-slate-600 truncate">
                        Resolved link: {resolvedHref}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </AdminSectionCard>

          {/* 4. SEO & Open Graph Defaults */}
          <AdminSectionCard
            title="SEO & Open Graph Defaults"
            description="Fallback metadata titles, descriptions, and social sharing imagery for public routes."
            icon={<Search className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor={`${formIdPrefix}-seot`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Default Meta Title
                </label>
                <input
                  id={`${formIdPrefix}-seot`}
                  type="text"
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  placeholder="TSL Sustainability & TSL Academy | ESG Advisory & ISSB Training"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
              <div className="md:col-span-2">
                <AdminImageUploader
                  label="Default Social Share / Open Graph Image"
                  value={seoOgImage}
                  onChange={(url) => setSeoOgImage(url)}
                  folder="brand"
                  aspectHint="banner"
                  maxWidth={1200}
                  disabled={!canEdit}
                  hint="Recommended 1200×630 WebP card used by WhatsApp, LinkedIn, X, and Facebook when a page has no dedicated cover image (tsl-media/brand)."
                />
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor={`${formIdPrefix}-seod`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Default Meta Description
                </label>
                <textarea
                  id={`${formIdPrefix}-seod`}
                  rows={2}
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            </div>
          </AdminSectionCard>

          {/* 5. Search, AI Discovery & Crawler Governance */}
          <AdminSectionCard
            title="Search, AI Discovery & Crawler Governance"
            description="Control dynamic /robots.txt directives and inspect live machine-readable feeds populated from your published Services, Academy programmes, Events, News, Galleries, Careers, and About Team Staff."
            icon={<Bot className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <AdminStatusPill
                label={robotsAllowAiBots ? 'AI Crawlers Permitted' : 'AI Crawlers Disallowed'}
                tone={robotsAllowAiBots ? 'emerald' : 'amber'}
                dot
              />
            }
            footer={
              <>
                <span className="text-xs text-slate-600">
                  {settingsRow
                    ? `Last published: ${formatDate(settingsRow.updated_at, true)}`
                    : 'Not saved yet'}
                </span>
                {canEdit && (
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {savingSettings ? 'Saving Settings…' : 'Save Site Settings'}
                  </button>
                )}
              </>
            }
          >
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    Permit AI Search &amp; Research Crawlers in /robots.txt
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Allows public indexing by AI assistants (GPTBot, ClaudeBot, PerplexityBot, Google-Extended) alongside standard search engines. Protected <code className="font-mono text-slate-800">/admin/</code> and <code className="font-mono text-slate-800">/api/admin-*</code> paths always remain disallowed.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={robotsAllowAiBots}
                    onChange={(e) => setRobotsAllowAiBots(e.target.checked)}
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  {robotsAllowAiBots ? 'Allowed' : 'Blocked'}
                </label>
              </div>

              <div>
                <label
                  htmlFor={`${formIdPrefix}-robots-disallow`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Additional Disallowed Paths (one path per line)
                </label>
                <textarea
                  id={`${formIdPrefix}-robots-disallow`}
                  rows={3}
                  spellCheck={false}
                  disabled={!canEdit}
                  value={robotsExtraDisallowText}
                  onChange={(e) => setRobotsExtraDisallowText(e.target.value)}
                  placeholder={'/internal-drafts/\n/private-briefings/'}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
                <p className="text-[11px] text-slate-600 mt-1">
                  Saved to <code className="font-mono text-slate-800">site_settings.seo_defaults.robots_extra_disallow</code> and applied immediately on the live <code className="font-mono text-slate-800">/robots.txt</code> endpoint.
                </p>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Live Dynamic Discovery &amp; Indexing Endpoints
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Every published Service, TSL Academy programme, Event, News article, Gallery album, Career opening, and About Team Staff profile updates these endpoints automatically from Supabase without code redeployment.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { href: '/robots.txt', label: 'Inspect /robots.txt' },
                    { href: '/sitemap.xml', label: 'Inspect /sitemap.xml' },
                    { href: '/llms.txt', label: 'Inspect /llms.txt' },
                    { href: '/llms-full.txt', label: 'Inspect /llms-full.txt' },
                    { href: '/.well-known/mcp.json', label: 'Inspect /.well-known/mcp.json' },
                  ].map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>{item.label}</span>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </AdminSectionCard>
        </form>
      )}

      {/* Section Create/Edit Native Dialog */}
      <AdminDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={
          formState.id
            ? `Edit Section: ${formState.page_slug}/${formState.section_key}`
            : formState.duplicatedFrom
              ? `Duplicate Section from ${formState.duplicatedFrom}`
              : 'Add CMS Section'
        }
        description={
          formState.duplicatedFrom
            ? 'Review the target page slug and section key before saving this draft duplicate.'
            : 'Updates broadcast immediately to the public website via Supabase Realtime.'
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            {canEdit && (
              <button
                type="submit"
                form="cms-section-form"
                disabled={savingSection}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {savingSection ? 'Saving…' : 'Save Section'}
              </button>
            )}
          </>
        }
      >
        <form id="cms-section-form" onSubmit={(e) => void handleSaveSection(e)} className="space-y-4">
          {/* Quick Subsection Presets when creating a new section */}
          {!formState.id && !formState.duplicatedFrom && (
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Sparkles className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <span>Subsection Presets</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SECTION_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applySectionPreset(preset)}
                    className="inline-flex items-center min-h-[44px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:border-[#0C6460] hover:text-[#0C6460] hover:bg-[#EFFDFC]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`${formIdPrefix}-spage`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Page Slug
              </label>
              <input
                id={`${formIdPrefix}-spage`}
                list={`${formIdPrefix}-page-list`}
                required
                spellCheck={false}
                value={formState.page_slug}
                onChange={(e) => setFormState((p) => ({ ...p, page_slug: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
              <datalist id={`${formIdPrefix}-page-list`}>
                {pageSlugs.map((slug) => (
                  <option key={slug} value={slug}>
                    {formatPageLabel(slug)}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-skey`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Section Key
              </label>
              <input
                id={`${formIdPrefix}-skey`}
                type="text"
                required
                spellCheck={false}
                value={formState.section_key}
                onChange={(e) => setFormState((p) => ({ ...p, section_key: e.target.value }))}
                placeholder="hero, team, overview…"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-sorder`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Sort Order
              </label>
              <input
                id={`${formIdPrefix}-sorder`}
                type="number"
                value={formState.sort_order}
                onChange={(e) => setFormState((p) => ({ ...p, sort_order: Number(e.target.value) }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${formIdPrefix}-seyebrow`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Eyebrow Label
              </label>
              <input
                id={`${formIdPrefix}-seyebrow`}
                type="text"
                value={formState.eyebrow}
                onChange={(e) => setFormState((p) => ({ ...p, eyebrow: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label
                  htmlFor={`${formIdPrefix}-stitle`}
                  className="block text-xs font-semibold text-slate-700"
                >
                  Headline Title
                </label>
                <SoftLengthMeter
                  length={formState.title.trim().length}
                  max={RECOMMENDED_HERO_TITLE_MAX}
                  overHint="Recommended ≤ 90 chars for hero & section titles"
                />
              </div>
              <input
                id={`${formIdPrefix}-stitle`}
                type="text"
                value={formState.title}
                onChange={(e) => setFormState((p) => ({ ...p, title: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${formIdPrefix}-ssub`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Subtitle
            </label>
            <input
              id={`${formIdPrefix}-ssub`}
              type="text"
              value={formState.subtitle}
              onChange={(e) => setFormState((p) => ({ ...p, subtitle: e.target.value }))}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          <div>
            <label
              htmlFor={`${formIdPrefix}-sbody`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Body Copy
            </label>
            <textarea
              id={`${formIdPrefix}-sbody`}
              rows={4}
              value={formState.body}
              onChange={(e) => setFormState((p) => ({ ...p, body: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label
                  htmlFor={`${formIdPrefix}-c1l`}
                  className="block text-xs font-semibold text-slate-700"
                >
                  Primary CTA Label
                </label>
                <SoftLengthMeter
                  length={formState.cta_primary_label.trim().length}
                  max={RECOMMENDED_CTA_LABEL_MAX}
                  overHint="Recommended ≤ 28 chars"
                />
              </div>
              <input
                id={`${formIdPrefix}-c1l`}
                type="text"
                value={formState.cta_primary_label}
                onChange={(e) => setFormState((p) => ({ ...p, cta_primary_label: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${formIdPrefix}-c1u`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Primary CTA URL
              </label>
              {(() => {
                const c1Check = validateAndNormalizeCmsUrl(formState.cta_primary_url, true);
                return (
                  <>
                    <input
                      id={`${formIdPrefix}-c1u`}
                      type="text"
                      spellCheck={false}
                      value={formState.cta_primary_url}
                      aria-invalid={!c1Check.valid}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, cta_primary_url: e.target.value }))
                      }
                      onBlur={() => {
                        const check = validateAndNormalizeCmsUrl(formState.cta_primary_url, true);
                        if (check.valid && check.wasNormalized) {
                          setFormState((p) => ({ ...p, cta_primary_url: check.normalized }));
                        }
                      }}
                      placeholder="/academy or https://…"
                      className={`w-full min-h-[44px] px-3 py-2 text-sm border rounded-lg focus-visible:outline-none focus-visible:ring-2 ${
                        !c1Check.valid
                          ? 'border-red-500 focus-visible:ring-red-700'
                          : 'border-slate-300 focus-visible:ring-[#0C6460]'
                      }`}
                    />
                    {!c1Check.valid && (
                      <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                        {c1Check.error}
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label
                  htmlFor={`${formIdPrefix}-c2l`}
                  className="block text-xs font-semibold text-slate-700"
                >
                  Secondary CTA Label
                </label>
                <SoftLengthMeter
                  length={formState.cta_secondary_label.trim().length}
                  max={RECOMMENDED_CTA_LABEL_MAX}
                  overHint="Recommended ≤ 28 chars"
                />
              </div>
              <input
                id={`${formIdPrefix}-c2l`}
                type="text"
                value={formState.cta_secondary_label}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, cta_secondary_label: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${formIdPrefix}-c2u`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Secondary CTA URL
              </label>
              {(() => {
                const c2Check = validateAndNormalizeCmsUrl(formState.cta_secondary_url, true);
                return (
                  <>
                    <input
                      id={`${formIdPrefix}-c2u`}
                      type="text"
                      spellCheck={false}
                      value={formState.cta_secondary_url}
                      aria-invalid={!c2Check.valid}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, cta_secondary_url: e.target.value }))
                      }
                      onBlur={() => {
                        const check = validateAndNormalizeCmsUrl(formState.cta_secondary_url, true);
                        if (check.valid && check.wasNormalized) {
                          setFormState((p) => ({ ...p, cta_secondary_url: check.normalized }));
                        }
                      }}
                      placeholder="/contact…"
                      className={`w-full min-h-[44px] px-3 py-2 text-sm border rounded-lg focus-visible:outline-none focus-visible:ring-2 ${
                        !c2Check.valid
                          ? 'border-red-500 focus-visible:ring-red-700'
                          : 'border-slate-300 focus-visible:ring-[#0C6460]'
                      }`}
                    />
                    {!c2Check.valid && (
                      <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                        {c2Check.error}
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
            <div className="sm:col-span-2">
              <AdminImageUploader
                label="Section Media Image"
                value={formState.media_url}
                onChange={(url) => setFormState((p) => ({ ...p, media_url: url }))}
                folder="cms"
                aspectHint="photo"
                disabled={!canEdit}
                hint="Converted automatically to WebP and stored in Supabase Storage (tsl-media/cms)."
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor={`${formIdPrefix}-malt`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Media Alt Text
              </label>
              <input
                id={`${formIdPrefix}-malt`}
                type="text"
                value={formState.media_alt}
                onChange={(e) => setFormState((p) => ({ ...p, media_alt: e.target.value }))}
                placeholder="Describe the image for screen readers and accessibility compliance…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          {/* Structured Items Editor (Visual Cards + Raw JSON Toggle) */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Structured Items (Cards, Team Members, Pillars, Partners)
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => switchItemsMode('structured')}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    itemsEditorMode === 'structured'
                      ? 'bg-[#0C6460] text-white border-[#0C6460]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Structured Cards ({formatNumber(structuredItems.length)})
                </button>
                <button
                  type="button"
                  onClick={() => switchItemsMode('json')}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    itemsEditorMode === 'json'
                      ? 'bg-[#0C6460] text-white border-[#0C6460]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Raw JSON
                </button>
              </div>
            </div>

            {itemsEditorMode === 'structured' ? (
              <div className="space-y-3">
                {structuredItems.length === 0 ? (
                  <p className="text-xs text-slate-600 p-3 rounded-lg bg-slate-50 border border-slate-200">
                    No structured items added yet. Use “{isTeamSection ? 'Add Team Member' : 'Add Structured Item'}” below or switch to Raw JSON for custom schemas.
                  </p>
                ) : (
                  structuredItems.map((item, idx) => {
                    const isTeamItem =
                      isTeamSection ||
                      Boolean(item.extra.__hasPhotoKey) ||
                      Boolean(item.extra.__hasBioKey) ||
                      Boolean(item.extra.__hasEmailKey) ||
                      Boolean(item.photo_url.trim()) ||
                      Boolean(item.bio.trim()) ||
                      Boolean(item.email.trim());
                    const itemEmailTrimmed = item.email.trim();
                    const itemEmailValid =
                      !itemEmailTrimmed || SIMPLE_EMAIL_RE.test(itemEmailTrimmed);

                    return (
                      <div
                        key={idx}
                        className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700 tabular-nums">
                            {isTeamSection ? `Team Member #${idx + 1}` : `Item ${idx + 1}`}
                            {item.title.trim() ? ` — ${item.title.trim()}` : ''}
                          </span>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveStructuredItem(idx, -1)}
                              aria-label={`Move ${isTeamSection ? 'team member' : 'item'} ${idx + 1} up`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <ArrowUp className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === structuredItems.length - 1}
                              onClick={() => moveStructuredItem(idx, 1)}
                              aria-label={`Move ${isTeamSection ? 'team member' : 'item'} ${idx + 1} down`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <ArrowDown className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${isTeamSection ? 'team member' : 'structured item'} ${idx + 1}`}
                              onClick={() =>
                                setStructuredItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 hover:bg-red-50 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                            >
                              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {isTeamItem ? (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label
                                  htmlFor={`${formIdPrefix}-item-${idx}-name`}
                                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                                >
                                  Full Name
                                </label>
                                <input
                                  id={`${formIdPrefix}-item-${idx}-name`}
                                  type="text"
                                  disabled={!canEdit}
                                  placeholder="e.g. Dr. Ing. Shelter Lotsu"
                                  value={item.title}
                                  onChange={(e) =>
                                    setStructuredItems((prev) =>
                                      prev.map((it, i) =>
                                        i === idx ? { ...it, title: e.target.value } : it
                                      )
                                    )
                                  }
                                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                />
                              </div>
                              <div>
                                <label
                                  htmlFor={`${formIdPrefix}-item-${idx}-role`}
                                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                                >
                                  Role / Institutional Title
                                </label>
                                <input
                                  id={`${formIdPrefix}-item-${idx}-role`}
                                  type="text"
                                  disabled={!canEdit}
                                  placeholder="e.g. Founder & CEO, TSL Sustainability Ltd."
                                  value={item.subtitle}
                                  onChange={(e) =>
                                    setStructuredItems((prev) =>
                                      prev.map((it, i) =>
                                        i === idx ? { ...it, subtitle: e.target.value } : it
                                      )
                                    )
                                  }
                                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                />
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor={`${formIdPrefix}-item-${idx}-email`}
                                className="block text-[11px] font-semibold text-slate-700 mb-1"
                              >
                                Contact Email (Optional — Public)
                              </label>
                              <input
                                id={`${formIdPrefix}-item-${idx}-email`}
                                type="email"
                                spellCheck={false}
                                disabled={!canEdit}
                                aria-invalid={!itemEmailValid}
                                placeholder="e.g. u.abiba@tslsustainability.com (leave blank to keep private)"
                                value={item.email}
                                onChange={(e) =>
                                  setStructuredItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, email: e.target.value } : it
                                    )
                                  )
                                }
                                className={`w-full min-h-[44px] px-3 py-2 text-sm bg-white border rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 ${
                                  !itemEmailValid
                                    ? 'border-red-500 focus-visible:ring-red-700'
                                    : 'border-slate-300 focus-visible:ring-[#0C6460]'
                                }`}
                              />
                              {!itemEmailValid && (
                                <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                                  Enter a valid email address or leave this field blank.
                                </p>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor={`${formIdPrefix}-item-${idx}-bio`}
                                className="block text-[11px] font-semibold text-slate-700 mb-1"
                              >
                                Executive Biography
                              </label>
                              <textarea
                                id={`${formIdPrefix}-item-${idx}-bio`}
                                rows={3}
                                disabled={!canEdit}
                                placeholder="Concise factual biography and sustainability advisory role…"
                                value={item.bio}
                                onChange={(e) =>
                                  setStructuredItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, bio: e.target.value } : it
                                    )
                                  )
                                }
                                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              />
                            </div>

                            <div>
                              <AdminImageUploader
                                label="Portrait Photo"
                                value={item.photo_url}
                                onChange={(url) =>
                                  setStructuredItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, photo_url: url } : it
                                    )
                                  )
                                }
                                folder="team"
                                aspectHint="square"
                                maxWidth={900}
                                disabled={!canEdit}
                                hint="Uploaded as WebP to tsl-media/team. Leave empty to display an executive monogram crest on the About page."
                              />
                            </div>

                            {(!isTeamSection ||
                              Boolean(item.description.trim()) ||
                              Boolean(item.url.trim())) && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200">
                                <input
                                  type="text"
                                  aria-label={`Item ${idx + 1} additional description`}
                                  placeholder="Additional Description (optional)…"
                                  value={item.description}
                                  onChange={(e) =>
                                    setStructuredItems((prev) =>
                                      prev.map((it, i) =>
                                        i === idx ? { ...it, description: e.target.value } : it
                                      )
                                    )
                                  }
                                  className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                                />
                                <div className="min-w-0">
                                  {(() => {
                                    const itemUrlCheck = validateAndNormalizeCmsUrl(item.url, true);
                                    return (
                                      <>
                                        <input
                                          type="text"
                                          spellCheck={false}
                                          aria-label={`Item ${idx + 1} URL`}
                                          aria-invalid={!itemUrlCheck.valid}
                                          placeholder="Link URL (optional)…"
                                          value={item.url}
                                          onChange={(e) =>
                                            setStructuredItems((prev) =>
                                              prev.map((it, i) =>
                                                i === idx ? { ...it, url: e.target.value } : it
                                              )
                                            )
                                          }
                                          onBlur={() => {
                                            const check = validateAndNormalizeCmsUrl(item.url, true);
                                            if (check.valid && check.wasNormalized) {
                                              setStructuredItems((prev) =>
                                                prev.map((it, i) =>
                                                  i === idx ? { ...it, url: check.normalized } : it
                                                )
                                              );
                                            }
                                          }}
                                          className={`w-full min-h-[44px] px-3 py-2 text-sm bg-white border rounded-lg focus-visible:outline-none focus-visible:ring-2 ${
                                            !itemUrlCheck.valid
                                              ? 'border-red-500 focus-visible:ring-red-700'
                                              : 'border-slate-300 focus-visible:ring-[#0C6460]'
                                          }`}
                                        />
                                        {!itemUrlCheck.valid && (
                                          <p
                                            role="alert"
                                            className="mt-1 text-[11px] font-medium text-red-700"
                                          >
                                            {itemUrlCheck.error}
                                          </p>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="text"
                              aria-label={`Item ${idx + 1} title`}
                              placeholder="Title / Name / Label…"
                              value={item.title}
                              onChange={(e) =>
                                setStructuredItems((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, title: e.target.value } : it
                                  )
                                )
                              }
                              className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            />
                            <input
                              type="text"
                              aria-label={`Item ${idx + 1} subtitle or value`}
                              placeholder="Subtitle / Role / Value…"
                              value={item.subtitle}
                              onChange={(e) =>
                                setStructuredItems((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, subtitle: e.target.value } : it
                                  )
                                )
                              }
                              className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            />
                            <input
                              type="text"
                              aria-label={`Item ${idx + 1} description`}
                              placeholder="Description / Details…"
                              value={item.description}
                              onChange={(e) =>
                                setStructuredItems((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, description: e.target.value } : it
                                  )
                                )
                              }
                              className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            />
                            <div className="min-w-0">
                              {(() => {
                                const itemUrlCheck = validateAndNormalizeCmsUrl(item.url, true);
                                return (
                                  <>
                                    <input
                                      type="text"
                                      spellCheck={false}
                                      aria-label={`Item ${idx + 1} URL`}
                                      aria-invalid={!itemUrlCheck.valid}
                                      placeholder="Link URL (optional)…"
                                      value={item.url}
                                      onChange={(e) =>
                                        setStructuredItems((prev) =>
                                          prev.map((it, i) =>
                                            i === idx ? { ...it, url: e.target.value } : it
                                          )
                                        )
                                      }
                                      onBlur={() => {
                                        const check = validateAndNormalizeCmsUrl(item.url, true);
                                        if (check.valid && check.wasNormalized) {
                                          setStructuredItems((prev) =>
                                            prev.map((it, i) =>
                                              i === idx ? { ...it, url: check.normalized } : it
                                            )
                                          );
                                        }
                                      }}
                                      className={`w-full min-h-[44px] px-3 py-2 text-sm bg-white border rounded-lg focus-visible:outline-none focus-visible:ring-2 ${
                                        !itemUrlCheck.valid
                                          ? 'border-red-500 focus-visible:ring-red-700'
                                          : 'border-slate-300 focus-visible:ring-[#0C6460]'
                                      }`}
                                    />
                                    {!itemUrlCheck.valid && (
                                      <p
                                        role="alert"
                                        className="mt-1 text-[11px] font-medium text-red-700"
                                      >
                                        {itemUrlCheck.error}
                                      </p>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <button
                  type="button"
                  onClick={() =>
                    setStructuredItems((prev) => [
                      ...prev,
                      isTeamSection
                        ? {
                            title: '',
                            subtitle: '',
                            description: '',
                            url: '',
                            bio: '',
                            photo_url: '',
                            email: '',
                            extra: {
                              __titleKey: 'name',
                              __subKey: 'role',
                              __hasBioKey: true,
                              __hasPhotoKey: true,
                              __hasEmailKey: true,
                            },
                          }
                        : {
                            title: '',
                            subtitle: '',
                            description: '',
                            url: '',
                            bio: '',
                            photo_url: '',
                            email: '',
                            extra: {},
                          },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {isTeamSection ? 'Add Team Member' : 'Add Structured Item'}
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor={`${formIdPrefix}-items`}
                    className="text-xs font-medium text-slate-600"
                  >
                    JSON Payload
                  </label>
                  <button
                    type="button"
                    onClick={handleFormatJson}
                    className="inline-flex items-center min-h-[44px] text-xs font-semibold text-[#0C6460] hover:underline px-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Format &amp; Validate JSON
                  </button>
                </div>
                <textarea
                  id={`${formIdPrefix}-items`}
                  rows={8}
                  spellCheck={false}
                  value={formState.items_json}
                  onChange={(e) => {
                    setFormState((p) => ({ ...p, items_json: e.target.value }));
                    setJsonError(null);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            )}
            {jsonError && <p className="text-xs font-medium text-red-700">{jsonError}</p>}
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={formState.is_published}
                onChange={(e) => setFormState((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460] rounded"
              />
              Publish section on live public website
            </label>
            {!formState.is_published ? (
              <div
                role="status"
                className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs leading-relaxed"
              >
                <AlertTriangle
                  className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <p>
                  <strong className="font-semibold">Unpublished (Draft):</strong> Unpublishing
                  hides optional sections cleanly on the live frontend without breaking page layout.
                  Core page hero sections retain a safe structural heading fallback so pages never
                  lose their H1.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-slate-600">
                Unchecking this hides optional sections cleanly on the live frontend without
                breaking layout.
              </p>
            )}
          </div>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteSection}
        busy={deleting}
        title="Delete CMS Section"
        message={`Permanently delete “${deleteTarget?.page_slug}/${deleteTarget?.section_key}”? This immediately removes the section from the live site.`}
        confirmLabel="Delete Section"
      />

      <ConfirmDialog
        open={Boolean(bulkDeleteState)}
        onClose={() => setBulkDeleteState(null)}
        onConfirm={handleBulkDeleteSections}
        busy={deleting}
        title="Delete Selected CMS Sections"
        message={`Permanently delete ${bulkDeleteState?.rows.length ?? 0} selected CMS section(s)? This removes them immediately from the public website.`}
        confirmLabel="Delete Selected"
      />

      <ConfirmDialog
        open={Boolean(navDeleteConfirm)}
        onClose={() => setNavDeleteConfirm(null)}
        onConfirm={handleConfirmNavFooterAction}
        variant={navDeleteConfirm?.kind === 'restore_defaults' ? 'warning' : 'danger'}
        title={
          navDeleteConfirm?.kind === 'restore_defaults'
            ? 'Restore Default TSL Navigation & Footer'
            : navDeleteConfirm?.kind === 'footer_column'
              ? 'Remove Footer Column'
              : navDeleteConfirm?.kind === 'footer_link'
                ? 'Remove Footer Link'
                : 'Remove Header Navigation Link'
        }
        message={
          navDeleteConfirm?.kind === 'restore_defaults'
            ? 'Replace the current Header and Footer draft menus with TSL Sustainability’s default structure? You must still click “Save Navigation & Footer” to publish.'
            : navDeleteConfirm?.kind === 'footer_column'
              ? `Remove the footer column “${navDeleteConfirm.label}” and all links inside it from the draft menu?`
              : navDeleteConfirm?.kind === 'footer_link'
                ? `Remove the footer link “${navDeleteConfirm.label}” from this column?`
                : navDeleteConfirm?.kind === 'nav_item'
                  ? `Remove the header navigation link “${navDeleteConfirm.label}” from the draft menu?`
                  : ''
        }
        confirmLabel={
          navDeleteConfirm?.kind === 'restore_defaults' ? 'Restore Defaults' : 'Remove Item'
        }
      />
    </div>
  );
}

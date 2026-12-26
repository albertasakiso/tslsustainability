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
  AlertCircle,
  Award,
  Bold,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Heading2,
  Heading3,
  Link2,
  List,
  Loader2,
  Mail,
  MailCheck,
  MailX,
  Monitor,
  Newspaper,
  PauseCircle,
  Play,
  Plus,
  Printer,
  Quote,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type {
  Json,
  NewsletterEditionType,
  NewsletterIssueStatus,
  NewsletterTargetAudience,
  TableRow,
} from '../../../lib/database.types';
import {
  isTrustedTslStorageUrl,
  normalizeNewsletterSponsorSnapshot,
  sanitizeTrustedStorageUrl,
  type NewsletterSponsorSnapshot,
} from '../../../lib/documentBranding';
import { formatFileSize, MAX_UPLOAD_BYTES, TSL_MEDIA_BUCKET } from '../../../lib/mediaUpload';
import { safeCmsHref } from '../../../lib/cmsSafety';
import {
  useAdmin,
  useAdminRealtimeSync,
  useAdminSearchParams,
} from '../../../components/admin/AdminContext';
import {
  AdminDataTable,
  type BulkAction,
  type TableColumn,
} from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import { AdminImageUploader } from '../../../components/admin/AdminImageUploader';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminStatusPill,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  callAdminApi,
  formatDate,
  formatNumber,
  fromLocalDateTimeInput,
  logAudit,
  slugify,
  toLocalDateTimeInput,
} from '../../../components/admin/adminUtils';

type NewsletterRow = TableRow<'newsletter_issues'>;
type ContactRow = TableRow<'contacts'>;
type PartnerRow = TableRow<'partners_sponsors'>;
type StudioTab = 'editions' | 'subscribers';

const TAB_KEYS: readonly StudioTab[] = ['editions', 'subscribers'] as const;
const DEFAULT_SPONSOR_BANNER_LABEL = 'This Edition Is Sponsored By';

const EDITION_TYPE_OPTIONS: ReadonlyArray<{
  value: NewsletterEditionType;
  label: string;
  tone: AdminTone;
}> = [
  { value: 'monthly_briefing', label: 'Monthly Briefing', tone: 'teal' },
  { value: 'regulatory_alert', label: 'Regulatory Alert', tone: 'amber' },
  { value: 'academy_digest', label: 'Academy Digest', tone: 'forest' },
  { value: 'summit_update', label: 'Summit Update', tone: 'sky' },
  { value: 'special_report', label: 'Special Report', tone: 'emerald' },
];

const EDITION_TYPE_META: Record<NewsletterEditionType, { label: string; tone: AdminTone }> =
  Object.fromEntries(
    EDITION_TYPE_OPTIONS.map((opt) => [opt.value, { label: opt.label, tone: opt.tone }])
  ) as Record<NewsletterEditionType, { label: string; tone: AdminTone }>;

const AUDIENCE_OPTIONS: ReadonlyArray<{
  value: NewsletterTargetAudience;
  label: string;
  hint: string;
}> = [
  {
    value: 'all_subscribers',
    label: 'All Opted-In Subscribers',
    hint: 'Every contact with a valid email address and email opt-in enabled.',
  },
  {
    value: 'academy_alumni',
    label: 'TSL Academy Alumni',
    hint: 'Contacts tagged with academy/alumni or sourced from course enrollments.',
  },
  {
    value: 'corporate_clients',
    label: 'Corporate & Institutional Clients',
    hint: 'Contacts tagged as corporate, client, advisory, or institutional partners.',
  },
  {
    value: 'event_attendees',
    label: 'Event Attendees & Delegates',
    hint: 'Contacts from event registrations, delegate passes, or summit attendance.',
  },
  {
    value: 'custom_tags',
    label: 'Custom Segment Tags',
    hint: 'Filter recipients strictly by one or more CRM contact tags.',
  },
];

const AUDIENCE_LABEL_MAP: Record<NewsletterTargetAudience, string> = Object.fromEntries(
  AUDIENCE_OPTIONS.map((opt) => [opt.value, opt.label])
) as Record<NewsletterTargetAudience, string>;

const STATUS_META: Record<NewsletterIssueStatus, { label: string; tone: AdminTone }> = {
  draft: { label: 'Draft', tone: 'slate' },
  scheduled: { label: 'Scheduled', tone: 'sky' },
  sending: { label: 'Sending', tone: 'amber' },
  sent: { label: 'Sent', tone: 'emerald' },
  archived: { label: 'Archived', tone: 'slate' },
};

interface IssueFormState {
  id?: string;
  issue_number: string;
  slug: string;
  title: string;
  subtitle: string;
  edition_type: NewsletterEditionType;
  cover_image_url: string;
  summary: string;
  content_markdown: string;
  pdf_url: string;
  pdf_filename: string;
  sponsor_partner_id: string;
  sponsor_snapshot: NewsletterSponsorSnapshot | null;
  target_audience: NewsletterTargetAudience;
  target_tags: string;
  status: NewsletterIssueStatus;
  scheduled_for: string;
  published_publicly: boolean;
}

const DEFAULT_MARKDOWN = `## Executive Briefing

Key sustainability reporting, IFRS S1 & S2 implementation, and ESG governance developments across Ghana and West Africa.

### Regulatory & Standards Highlights
- **ICAG / IFRS S1 & S2 Readiness:** Practical milestones for listed entities and financial institutions preparing baseline disclosures.
- **Assurance & Data Controls:** Establishing auditable Scope 1, 2, and 3 emissions inventories across operations.

### Upcoming TSL Academy & Events
- Register your finance, risk, and sustainability leads for our next executive cohort via [tslsustainability.com/academy](https://tslsustainability.com/academy).

> "Transparent sustainability reporting builds lasting institutional trust across regulators, investors, and communities."`;

function suggestNextIssueNumber(existing: NewsletterRow[]): string {
  const year = new Date().getFullYear();
  const prefix = `TSL-NL-${year}-`;
  let highest = 0;
  for (const row of existing) {
    if (row.issue_number.startsWith(prefix)) {
      const parsed = Number.parseInt(row.issue_number.slice(prefix.length), 10);
      if (Number.isFinite(parsed) && parsed > highest) highest = parsed;
    }
  }
  return `${prefix}${String(highest + 1).padStart(2, '0')}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#0C6460;text-decoration:underline;font-weight:600;">$1</a>'
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(
    /`([^`]+)`/g,
    '<code style="background:#f1f5f9;padding:1px 5px;border-radius:4px;font-family:monospace;font-size:0.9em;">$1</code>'
  );
  return out;
}

function renderMarkdownToSafeHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inList = false;

  const closeListIfOpen = () => {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeListIfOpen();
      continue;
    }
    if (line.startsWith('### ')) {
      closeListIfOpen();
      htmlParts.push(
        `<h3 style="margin:18px 0 8px;font-size:16px;font-weight:700;color:#024526;">${formatInlineMarkdown(line.slice(4))}</h3>`
      );
      continue;
    }
    if (line.startsWith('## ')) {
      closeListIfOpen();
      htmlParts.push(
        `<h2 style="margin:22px 0 10px;font-size:19px;font-weight:700;color:#024526;border-bottom:1px solid #e2e8f0;padding-bottom:6px;">${formatInlineMarkdown(line.slice(3))}</h2>`
      );
      continue;
    }
    if (line.startsWith('# ')) {
      closeListIfOpen();
      htmlParts.push(
        `<h1 style="margin:24px 0 10px;font-size:22px;font-weight:700;color:#024526;">${formatInlineMarkdown(line.slice(2))}</h1>`
      );
      continue;
    }
    if (line.startsWith('> ')) {
      closeListIfOpen();
      htmlParts.push(
        `<blockquote style="margin:16px 0;padding:12px 16px;border-left:4px solid #0C6460;background:#EFFDFC;color:#0f172a;font-style:italic;border-radius:0 8px 8px 0;">${formatInlineMarkdown(line.slice(2))}</blockquote>`
      );
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        htmlParts.push('<ul style="margin:10px 0 14px;padding-left:20px;color:#334155;">');
        inList = true;
      }
      htmlParts.push(
        `<li style="margin:6px 0;line-height:1.6;">${formatInlineMarkdown(line.replace(/^[-*]\s+/, ''))}</li>`
      );
      continue;
    }
    closeListIfOpen();
    htmlParts.push(
      `<p style="margin:10px 0;line-height:1.68;color:#334155;font-size:14.5px;">${formatInlineMarkdown(line)}</p>`
    );
  }
  closeListIfOpen();
  return htmlParts.join('\n');
}

function buildSponsorBannerHtml(rawSponsor: unknown): string {
  const sponsor = normalizeNewsletterSponsorSnapshot(rawSponsor);
  if (!sponsor) return '';
  const bannerLabel = sponsor.cta_label?.trim() || DEFAULT_SPONSOR_BANNER_LABEL;
  const trustedLogo =
    sponsor.logo_url && isTrustedTslStorageUrl(sponsor.logo_url) ? sponsor.logo_url : null;
  const logoCell = trustedLogo
    ? `<td style="width:128px;vertical-align:middle;padding-right:16px;">
         <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;text-align:center;">
           <img src="${escapeHtml(trustedLogo)}" alt="${escapeHtml(sponsor.name)}" style="display:block;max-height:44px;max-width:110px;width:auto;height:auto;margin:0 auto;object-fit:contain;" />
         </div>
       </td>`
    : '';
  const categoryBadge = sponsor.category
    ? `<span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#e0f2fe;color:#0C6460;font-size:10px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;vertical-align:middle;">${escapeHtml(sponsor.category.replace(/_/g, ' '))}</span>`
    : '';
  const taglineHtml = sponsor.tagline
    ? `<p style="margin:5px 0 0;font-size:13px;line-height:1.5;color:#475569;">${escapeHtml(sponsor.tagline)}</p>`
    : '';
  const linkHtml = sponsor.website_url
    ? `<div style="margin-top:8px;"><a href="${escapeHtml(sponsor.website_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;font-size:12px;font-weight:700;color:#024526;text-decoration:underline;">Visit Sponsor &rarr;</a></div>`
    : '';

  return `<div style="margin:0 0 22px;padding:16px 18px;background:#f8faf9;border:1px solid #cbd5e1;border-top:3px solid #024526;border-radius:10px;">
      <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#0C6460;margin-bottom:10px;">${escapeHtml(bannerLabel)}</div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
        <tr>
          ${logoCell}
          <td style="vertical-align:middle;">
            <div style="font-size:16px;font-weight:700;color:#0f172a;line-height:1.3;">${escapeHtml(sponsor.name)}${categoryBadge}</div>
            ${taglineHtml}
            ${linkHtml}
          </td>
        </tr>
      </table>
    </div>`;
}

function buildFallbackEmailHtml(issue: {
  issue_number: string;
  title: string;
  subtitle?: string | null;
  edition_type: NewsletterEditionType;
  cover_image_url?: string | null;
  summary?: string | null;
  content_markdown: string;
  pdf_url?: string | null;
  pdf_filename?: string | null;
  sponsor_snapshot?: unknown;
  sent_at?: string | null;
}): string {
  const editionLabel = EDITION_TYPE_META[issue.edition_type]?.label ?? 'Briefing';
  const coverUrl = issue.cover_image_url ? safeCmsHref(issue.cover_image_url, null) : null;
  const safePdfUrl = issue.pdf_url ? safeCmsHref(issue.pdf_url, null) : null;
  const renderedBody = renderMarkdownToSafeHtml(issue.content_markdown || '');
  const sponsorBannerHtml = buildSponsorBannerHtml(issue.sponsor_snapshot);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(issue.title)}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background:#024526;padding:24px 28px;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#99f6e4;font-weight:700;">
          TSL Sustainability · ${escapeHtml(editionLabel)} · ${escapeHtml(issue.issue_number)}
        </div>
        <h1 style="margin:10px 0 6px;font-size:24px;line-height:1.25;font-weight:700;color:#ffffff;">
          ${escapeHtml(issue.title || 'Untitled Newsletter Edition')}
        </h1>
        ${
          issue.subtitle
            ? `<p style="margin:0;font-size:14px;line-height:1.5;color:#d1fae5;">${escapeHtml(issue.subtitle)}</p>`
            : ''
        }
      </td>
    </tr>
    ${
      coverUrl
        ? `<tr><td style="padding:0;"><img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(issue.title)}" style="display:block;width:100%;max-height:280px;object-fit:cover;" /></td></tr>`
        : ''
    }
    <tr>
      <td style="padding:26px 28px;">
        ${sponsorBannerHtml}
        ${
          issue.summary
            ? `<div style="margin:0 0 20px;padding:14px 16px;background:#EFFDFC;border:1px solid #99f6e4;border-radius:10px;font-size:14px;line-height:1.6;color:#0f172a;"><strong>Executive Summary:</strong> ${escapeHtml(issue.summary)}</div>`
            : ''
        }
        ${renderedBody}
        ${
          safePdfUrl
            ? `<div style="margin:24px 0 8px;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;text-align:center;">
                <p style="margin:0 0 10px;font-size:13px;color:#475569;">Full PDF Edition Available</p>
                <a href="${escapeHtml(safePdfUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 20px;background:#0C6460;color:#ffffff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700;">
                  Download ${escapeHtml(issue.pdf_filename || 'PDF Edition')}
                </a>
              </div>`
            : ''
        }
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 28px;font-size:12px;color:#64748b;line-height:1.6;">
        <strong style="color:#024526;">TSL Sustainability</strong> · Accra, Ghana<br />
        You received this briefing because you subscribed to TSL Sustainability updates. Manage preferences or view the public archive at tslsustainability.com/newsletters.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function estimateMatchingSubscribers(
  contacts: ContactRow[],
  audience: NewsletterTargetAudience,
  rawTags: string
): number {
  const optedIn = contacts.filter((c) => Boolean(c.email_opt_in && c.email && c.email.trim()));
  if (audience === 'all_subscribers') return optedIn.length;

  const customTags = rawTags
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  return optedIn.filter((c) => {
    const tags = (c.tags ?? []).map((t) => t.toLowerCase());
    const source = (c.source ?? '').toLowerCase();
    if (audience === 'academy_alumni') {
      return (
        source.includes('academy') ||
        source.includes('course') ||
        tags.some((t) => t.includes('academy') || t.includes('alumni') || t.includes('training'))
      );
    }
    if (audience === 'corporate_clients') {
      return (
        source.includes('inquiry') ||
        source.includes('client') ||
        tags.some((t) => t.includes('client') || t.includes('corporate') || t.includes('advisory'))
      );
    }
    if (audience === 'event_attendees') {
      return (
        source.includes('event') ||
        tags.some((t) => t.includes('event') || t.includes('delegate') || t.includes('summit'))
      );
    }
    if (audience === 'custom_tags') {
      if (customTags.length === 0) return false;
      return customTags.some((target) => tags.includes(target));
    }
    return true;
  }).length;
}

function formatSourceLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function NewsletterManager() {
  const { actor, hasPermission, notify } = useAdmin();
  const canManage = hasPermission('marketing.manage') || hasPermission('cms.edit');
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const activeTab: StudioTab =
    searchParams.get('tab') === 'subscribers' ? 'subscribers' : 'editions';

  const fid = useId();
  const tabRefs = useRef<Partial<Record<StudioTab, HTMLButtonElement | null>>>({});
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const markdownRef = useRef<HTMLTextAreaElement>(null);
  const pauseSendRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [issues, setIssues] = useState<NewsletterRow[]>([]);
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [partners, setPartners] = useState<PartnerRow[]>([]);

  // Issue Composer dialog state
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<'write' | 'preview'>('write');
  const [saving, setSaving] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [form, setForm] = useState<IssueFormState>(() => ({
    issue_number: `TSL-NL-${new Date().getFullYear()}-01`,
    slug: '',
    title: '',
    subtitle: '',
    edition_type: 'monthly_briefing',
    cover_image_url: '',
    summary: '',
    content_markdown: DEFAULT_MARKDOWN,
    pdf_url: '',
    pdf_filename: '',
    sponsor_partner_id: '',
    sponsor_snapshot: null,
    target_audience: 'all_subscribers',
    target_tags: '',
    status: 'draft',
    scheduled_for: '',
    published_publicly: true,
  }));

  // Branded HTML Email Preview + Send Test state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewIssue, setPreviewIssue] = useState<NewsletterRow | null>(null);
  const [previewSourceNote, setPreviewSourceNote] = useState<string | null>(null);
  const [testEmail, setTestEmail] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  // Chunked Distribution dialog state
  const [distributeConfirmIssue, setDistributeConfirmIssue] = useState<NewsletterRow | null>(null);
  const [sendingModalIssue, setSendingModalIssue] = useState<NewsletterRow | null>(null);
  const [sendProgress, setSendProgress] = useState<{
    running: boolean;
    paused: boolean;
    done: boolean;
    sentCount: number;
    failedCount: number;
    recipientCount: number;
    batchesCompleted: number;
    error: string | null;
  }>({
    running: false,
    paused: false,
    done: false,
    sentCount: 0,
    failedCount: 0,
    recipientCount: 0,
    batchesCompleted: 0,
    error: null,
  });

  // Delete confirmation state
  const [deleteConfirm, setDeleteConfirm] = useState<{
    rows: NewsletterRow[];
    clearSelection?: () => void;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Manual Add Subscriber modal state
  const [subscriberModalOpen, setSubscriberModalOpen] = useState(false);
  const [subscriberSaving, setSubscriberSaving] = useState(false);
  const [subscriberForm, setSubscriberForm] = useState({
    full_name: '',
    email: '',
    organization: '',
    job_title: '',
    tags: 'newsletter',
    email_opt_in: true,
  });

  useEffect(() => {
    if (actor?.email && !testEmail) {
      setTestEmail(actor.email);
    }
  }, [actor?.email, testEmail]);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      if (!silent) setLoading(true);
      try {
        const [issuesRes, contactsRes, partnersRes] = await Promise.all([
          supabase
            .from('newsletter_issues')
            .select('*')
            .order('created_at', { ascending: false }),
          supabase
            .from('contacts')
            .select('*')
            .order('created_at', { ascending: false }),
          supabase
            .from('partners_sponsors')
            .select('*')
            .eq('is_published', true)
            .order('display_order', { ascending: true })
            .order('name', { ascending: true }),
        ]);

        if (issuesRes.error) {
          if (!silent) notify('error', issuesRes.error.message);
        } else setIssues(issuesRes.data ?? []);

        if (contactsRes.error) {
          if (!silent) notify('error', contactsRes.error.message);
        } else setContacts(contactsRes.data ?? []);

        if (!partnersRes.error) setPartners(partnersRes.data ?? []);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useAdminRealtimeSync(
    'admin-newsletter-live',
    ['newsletter_issues', 'contacts', 'partners_sponsors'],
    () => loadAll({ silent: true }),
    { debounceMs: 400 }
  );

  const setTab = (tab: StudioTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % TAB_KEYS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + TAB_KEYS.length) % TAB_KEYS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TAB_KEYS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const target = TAB_KEYS[nextIdx];
      setTab(target);
      tabRefs.current[target]?.focus();
    }
  };

  const kpis = useMemo(() => {
    const sentIssues = issues.filter((i) => i.status === 'sent').length;
    const draftIssues = issues.filter((i) => i.status === 'draft').length;
    const scheduledIssues = issues.filter((i) => i.status === 'scheduled').length;
    const publicArchive = issues.filter((i) => i.published_publicly).length;
    const totalDispatched = issues.reduce((acc, i) => acc + (i.sent_count || 0), 0);
    const optedInSubscribers = contacts.filter(
      (c) => c.email_opt_in && Boolean(c.email && c.email.trim())
    ).length;
    const contactsWithEmail = contacts.filter((c) => Boolean(c.email && c.email.trim())).length;
    return {
      sentIssues,
      draftIssues,
      scheduledIssues,
      publicArchive,
      totalDispatched,
      optedInSubscribers,
      contactsWithEmail,
    };
  }, [issues, contacts]);

  const distinctContactSources = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) {
      if (c.source) set.add(c.source);
    }
    return Array.from(set).sort();
  }, [contacts]);

  const estimatedComposerAudience = useMemo(
    () => estimateMatchingSubscribers(contacts, form.target_audience, form.target_tags),
    [contacts, form.target_audience, form.target_tags]
  );

  const storageBackedPartners = useMemo(
    () => partners.filter((p) => isTrustedTslStorageUrl(p.logo_url)),
    [partners]
  );

  const sponsorSelectorGroups = useMemo(() => {
    const approved = storageBackedPartners.filter((p) => Boolean(p.show_on_newsletters));
    const others = storageBackedPartners.filter((p) => !p.show_on_newsletters);
    return { approved, others };
  }, [storageBackedPartners]);

  const sponsorPartnerMap = useMemo(
    () => new Map(storageBackedPartners.map((p) => [p.id, p])),
    [storageBackedPartners]
  );

  const sponsorLogoInvalid = Boolean(
    form.sponsor_snapshot?.logo_url &&
      !isTrustedTslStorageUrl(form.sponsor_snapshot.logo_url)
  );

  const handleSelectSponsorPartner = (partnerId: string) => {
    if (!partnerId) {
      setForm((prev) => ({
        ...prev,
        sponsor_partner_id: '',
        sponsor_snapshot: null,
      }));
      return;
    }
    const partner = sponsorPartnerMap.get(partnerId);
    if (!partner) return;
    const trustedLogo = sanitizeTrustedStorageUrl(partner.logo_url);
    if (!trustedLogo) {
      notify(
        'error',
        'Selected partner does not have a TSL Storage logo. Upload their logo in Partners & Sponsors first.'
      );
      return;
    }
    setForm((prev) => ({
      ...prev,
      sponsor_partner_id: partner.id,
      sponsor_snapshot: {
        partner_id: partner.id,
        slug: partner.slug,
        name: partner.name,
        category: partner.category,
        logo_url: trustedLogo,
        website_url: partner.website_url?.trim() || null,
        tagline: (partner.description || '').trim().slice(0, 280) || null,
        cta_label: prev.sponsor_snapshot?.cta_label?.trim() || DEFAULT_SPONSOR_BANNER_LABEL,
        captured_at: new Date().toISOString(),
      },
    }));
  };

  const openCreateComposer = () => {
    if (!canManage) {
      notify('error', 'You do not have permission to compose newsletter editions.');
      return;
    }
    const nextNumber = suggestNextIssueNumber(issues);
    setForm({
      issue_number: nextNumber,
      slug: slugify(nextNumber),
      title: '',
      subtitle: '',
      edition_type: 'monthly_briefing',
      cover_image_url: '',
      summary: '',
      content_markdown: DEFAULT_MARKDOWN,
      pdf_url: '',
      pdf_filename: '',
      sponsor_partner_id: '',
      sponsor_snapshot: null,
      target_audience: 'all_subscribers',
      target_tags: '',
      status: 'draft',
      scheduled_for: '',
      published_publicly: true,
    });
    setComposerMode('write');
    setComposerOpen(true);
  };

  const openEditComposer = (row: NewsletterRow) => {
    if (!canManage) {
      notify('error', 'You do not have permission to edit newsletter editions.');
      return;
    }
    const normalizedSponsor = normalizeNewsletterSponsorSnapshot(row.sponsor_snapshot);
    setForm({
      id: row.id,
      issue_number: row.issue_number,
      slug: row.slug,
      title: row.title,
      subtitle: row.subtitle ?? '',
      edition_type: row.edition_type,
      cover_image_url: row.cover_image_url ?? '',
      summary: row.summary ?? '',
      content_markdown: row.content_markdown ?? '',
      pdf_url: row.pdf_url ?? '',
      pdf_filename: row.pdf_filename ?? '',
      sponsor_partner_id: row.sponsor_partner_id ?? normalizedSponsor?.partner_id ?? '',
      sponsor_snapshot: normalizedSponsor,
      target_audience: row.target_audience,
      target_tags: (row.target_tags ?? []).join(', '),
      status: row.status,
      scheduled_for: toLocalDateTimeInput(row.scheduled_for),
      published_publicly: row.published_publicly,
    });
    setComposerMode('write');
    setComposerOpen(true);
  };

  const insertMarkdownSnippet = (before: string, after = '', placeholder = 'text') => {
    const textarea = markdownRef.current;
    if (!textarea) {
      setForm((p) => ({
        ...p,
        content_markdown: `${p.content_markdown}${p.content_markdown.endsWith('\n') ? '' : '\n'}${before}${placeholder}${after}`,
      }));
      return;
    }
    const start = textarea.selectionStart ?? form.content_markdown.length;
    const end = textarea.selectionEnd ?? start;
    const selected = form.content_markdown.slice(start, end) || placeholder;
    const updated =
      form.content_markdown.slice(0, start) +
      before +
      selected +
      after +
      form.content_markdown.slice(end);
    setForm((p) => ({ ...p, content_markdown: updated }));
    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursorStart = start + before.length;
      textarea.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const handlePdfUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (pdfInputRef.current) pdfInputRef.current.value = '';

    const isPdfMime = file.type === 'application/pdf';
    const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      notify('error', 'Only PDF files (.pdf) are supported for newsletter editions.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      notify(
        'error',
        `PDF "${file.name}" (${formatFileSize(file.size)}) exceeds the ${formatFileSize(MAX_UPLOAD_BYTES)} limit.`
      );
      return;
    }

    setUploadingPdf(true);
    try {
      const safeBase = slugify(file.name.replace(/\.pdf$/i, '')) || 'newsletter-edition';
      const storagePath = `newsletters/${Date.now()}-${safeBase}.pdf`;
      const { error: uploadError } = await supabase.storage
        .from(TSL_MEDIA_BUCKET)
        .upload(storagePath, file, {
          contentType: 'application/pdf',
          cacheControl: '31536000',
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from(TSL_MEDIA_BUCKET)
        .getPublicUrl(storagePath);
      const publicUrl = urlData?.publicUrl;
      if (!publicUrl) throw new Error('PDF uploaded, but public URL could not be resolved.');

      setForm((prev) => ({
        ...prev,
        pdf_url: publicUrl,
        pdf_filename: file.name,
      }));
      notify('success', `Uploaded PDF "${file.name}" (${formatFileSize(file.size)}) to tsl-media/newsletters/.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload PDF edition.');
    } finally {
      setUploadingPdf(false);
    }
  };

  const saveIssue = async (e?: FormEvent): Promise<NewsletterRow | null> => {
    e?.preventDefault();
    if (!canManage) {
      notify('error', 'You do not have permission to save newsletter editions.');
      return null;
    }
    if (!form.title.trim()) {
      notify('error', 'Newsletter title is required.');
      return null;
    }
    if (!form.issue_number.trim()) {
      notify('error', 'Issue number (for example TSL-NL-2026-01) is required.');
      return null;
    }
    if (
      form.sponsor_snapshot?.logo_url &&
      !isTrustedTslStorageUrl(form.sponsor_snapshot.logo_url)
    ) {
      notify(
        'error',
        'Sponsor logo URL must be hosted in TSL Storage. Select a Storage-backed partner from the list.'
      );
      return null;
    }

    setSaving(true);
    try {
      const parsedTags = form.target_tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const scheduledIso = fromLocalDateTimeInput(form.scheduled_for);
      const derivedStatus: NewsletterIssueStatus =
        form.status === 'sent' || form.status === 'sending' || form.status === 'archived'
          ? form.status
          : scheduledIso
            ? 'scheduled'
            : 'draft';

      const computedSlug =
        slugify(form.slug.trim() || `${form.issue_number}-${form.title}`) ||
        slugify(form.title) ||
        `edition-${Date.now()}`;

      const normalizedSponsor = form.sponsor_snapshot
        ? normalizeNewsletterSponsorSnapshot({
            ...form.sponsor_snapshot,
            partner_id: form.sponsor_partner_id.trim() || form.sponsor_snapshot.partner_id,
            cta_label:
              form.sponsor_snapshot.cta_label?.trim() || DEFAULT_SPONSOR_BANNER_LABEL,
            captured_at: form.sponsor_snapshot.captured_at || new Date().toISOString(),
          })
        : null;
      const resolvedSponsorPartnerId = normalizedSponsor
        ? form.sponsor_partner_id.trim() || normalizedSponsor.partner_id || null
        : null;

      const payload = {
        issue_number: form.issue_number.trim(),
        slug: computedSlug,
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || null,
        edition_type: form.edition_type,
        cover_image_url: form.cover_image_url.trim() || null,
        summary: form.summary.trim() || null,
        content_markdown: form.content_markdown,
        pdf_url: form.pdf_url.trim() || null,
        pdf_filename: form.pdf_filename.trim() || null,
        sponsor_partner_id: resolvedSponsorPartnerId,
        sponsor_snapshot: normalizedSponsor,
        target_audience: form.target_audience,
        target_tags: parsedTags,
        status: derivedStatus,
        scheduled_for: scheduledIso,
        published_publicly: form.published_publicly,
      };

      const apiRes = await callAdminApi<{ issue?: NewsletterRow }>(
        '/api/newsletters',
        form.id ? { action: 'update', id: form.id, ...payload } : { action: 'create', ...payload }
      );

      let savedRow: NewsletterRow | null = apiRes.ok && apiRes.data?.issue ? apiRes.data.issue : null;

      if (!savedRow) {
        const supabaseSponsorPayload = {
          ...payload,
          sponsor_snapshot: normalizedSponsor as unknown as Json | null,
          body_html: buildFallbackEmailHtml(payload),
        };
        // Direct Supabase persistence fallback when API middleware is unavailable in local dev
        if (form.id) {
          const { data, error } = await supabase
            .from('newsletter_issues')
            .update(supabaseSponsorPayload)
            .eq('id', form.id)
            .select('*')
            .single();
          if (error) throw error;
          savedRow = data;
        } else {
          const { data, error } = await supabase
            .from('newsletter_issues')
            .insert({
              ...supabaseSponsorPayload,
              created_by: actor?.id ?? null,
            })
            .select('*')
            .single();
          if (error) throw error;
          savedRow = data;
        }
      }

      await logAudit(actor, {
        action: form.id ? 'newsletter.update' : 'newsletter.create',
        entityType: 'newsletter_issues',
        entityId: savedRow.id,
        summary: `${form.id ? 'Updated' : 'Created'} newsletter edition ${savedRow.issue_number}: "${savedRow.title}"`,
      });

      notify(
        'success',
        form.id
          ? `Saved changes to ${savedRow.issue_number}.`
          : `Created newsletter edition ${savedRow.issue_number}.`
      );
      setComposerOpen(false);
      await loadAll();
      return savedRow;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save newsletter edition.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleOpenPreview = async (issueOrDraft: NewsletterRow | IssueFormState) => {
    const isExistingRow = 'created_at' in issueOrDraft;
    setPreviewIssue(isExistingRow ? issueOrDraft : null);
    setPreviewSourceNote(null);
    setPreviewOpen(true);
    setPreviewLoading(true);

    const draftSponsor = isExistingRow
      ? normalizeNewsletterSponsorSnapshot(issueOrDraft.sponsor_snapshot)
      : issueOrDraft.sponsor_snapshot
        ? normalizeNewsletterSponsorSnapshot(issueOrDraft.sponsor_snapshot)
        : null;
    const draftSponsorPartnerId = isExistingRow
      ? issueOrDraft.sponsor_partner_id ?? draftSponsor?.partner_id ?? null
      : issueOrDraft.sponsor_partner_id.trim() || draftSponsor?.partner_id || null;

    try {
      const apiRes = await callAdminApi<{ html?: string }>('/api/newsletters', {
        action: 'preview_html',
        ...(isExistingRow
          ? {
              id: issueOrDraft.id,
              sponsor_partner_id: draftSponsorPartnerId,
              sponsor_snapshot: draftSponsor,
            }
          : {
              issue_number: issueOrDraft.issue_number,
              title: issueOrDraft.title || 'Untitled Newsletter Edition',
              subtitle: issueOrDraft.subtitle || null,
              edition_type: issueOrDraft.edition_type,
              cover_image_url: issueOrDraft.cover_image_url || null,
              summary: issueOrDraft.summary || null,
              content_markdown: issueOrDraft.content_markdown,
              pdf_url: issueOrDraft.pdf_url || null,
              pdf_filename: issueOrDraft.pdf_filename || null,
              sponsor_partner_id: draftSponsorPartnerId,
              sponsor_snapshot: draftSponsor,
            }),
      });

      if (apiRes.ok && apiRes.data?.html) {
        setPreviewHtml(apiRes.data.html);
        setPreviewSourceNote('Rendered live via /api/newsletters branded email engine.');
      } else {
        setPreviewHtml(buildFallbackEmailHtml(issueOrDraft));
        setPreviewSourceNote('Rendered with local branded HTML preview template.');
      }
    } catch {
      setPreviewHtml(buildFallbackEmailHtml(issueOrDraft));
      setPreviewSourceNote('Rendered with local branded HTML preview template.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSendTestEmail = async (issueOrDraft: NewsletterRow | IssueFormState | null) => {
    const recipient = testEmail.trim();
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      notify('error', 'Enter a valid email address for the test dispatch.');
      return;
    }
    const target = issueOrDraft ?? form;
    const normalizedSponsor = normalizeNewsletterSponsorSnapshot(target.sponsor_snapshot);
    const resolvedSponsorPartnerId =
      (typeof target.sponsor_partner_id === 'string' && target.sponsor_partner_id.trim()) ||
      normalizedSponsor?.partner_id ||
      null;
    setSendingTest(true);
    try {
      const payload: Record<string, unknown> = {
        action: 'send_test',
        recipient_email: recipient,
        ...('id' in target && target.id ? { id: target.id } : {}),
        issue_number: target.issue_number,
        slug: target.slug || undefined,
        title: target.title || 'Newsletter Preview',
        subtitle: target.subtitle || null,
        edition_type: target.edition_type,
        cover_image_url: target.cover_image_url || null,
        summary: target.summary || null,
        content_markdown: target.content_markdown,
        pdf_url: target.pdf_url || null,
        pdf_filename: target.pdf_filename || null,
        sponsor_partner_id: resolvedSponsorPartnerId,
        sponsor_snapshot: normalizedSponsor,
      };
      const res = await callAdminApi<{
        recipient?: string;
        subject?: string;
        pdf_attached?: boolean;
      }>('/api/newsletters', payload);
      if (!res.ok) {
        throw new Error(res.error || 'Test dispatch failed. Check email provider configuration.');
      }
      notify(
        'success',
        `Test edition dispatched to ${res.data?.recipient || recipient}${res.data?.pdf_attached ? ' (with PDF attachment)' : ''}.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send test email.');
    } finally {
      setSendingTest(false);
    }
  };

  const handlePrintA4Edition = (issue: {
    issue_number: string;
    title: string;
    subtitle?: string | null;
    edition_type: NewsletterEditionType;
    cover_image_url?: string | null;
    summary?: string | null;
    content_markdown: string;
    pdf_url?: string | null;
    pdf_filename?: string | null;
    sponsor_snapshot?: unknown;
    sent_at?: string | null;
  }) => {
    const htmlBody = renderMarkdownToSafeHtml(issue.content_markdown || '');
    const editionLabel = EDITION_TYPE_META[issue.edition_type]?.label ?? 'Briefing';
    const coverUrl = issue.cover_image_url ? safeCmsHref(issue.cover_image_url, null) : null;
    const sponsorBannerHtml = buildSponsorBannerHtml(issue.sponsor_snapshot);
    const printWin = window.open('', '_blank', 'width=900,height=1080');
    if (!printWin) {
      notify('error', 'Allow pop-ups to open the A4 print preview.');
      return;
    }

    printWin.document.open();
    printWin.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(issue.issue_number)} — ${escapeHtml(issue.title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; line-height: 1.6; }
    .sheet { max-width: 740px; margin: 0 auto; padding: 12px 0; }
    .banner { background: #024526; color: #fff; padding: 24px 28px; border-radius: 12px; }
    .meta { font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #99f6e4; font-weight: 700; }
    h1 { margin: 8px 0 6px; font-size: 24px; line-height: 1.25; }
    .sub { margin: 0; font-size: 14px; color: #d1fae5; }
    .cover { width: 100%; max-height: 260px; object-fit: cover; border-radius: 10px; margin-top: 18px; }
    .summary { margin: 18px 0; padding: 14px 16px; background: #EFFDFC; border: 1px solid #99f6e4; border-radius: 10px; font-size: 14px; }
    .footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #cbd5e1; font-size: 11px; color: #475569; display: flex; justify-content: space-between; }
    .print-bar { margin-bottom: 16px; display: flex; justify-content: flex-end; gap: 8px; }
    .print-btn { background: #0C6460; color: #fff; border: none; border-radius: 8px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
    @media print { .print-bar { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="print-bar">
      <button class="print-btn" onclick="window.print()">Print / Save A4 PDF</button>
    </div>
    <header class="banner">
      <div class="meta">TSL Sustainability · ${escapeHtml(editionLabel)} · ${escapeHtml(issue.issue_number)}</div>
      <h1>${escapeHtml(issue.title || 'Newsletter Edition')}</h1>
      ${issue.subtitle ? `<p class="sub">${escapeHtml(issue.subtitle)}</p>` : ''}
    </header>
    ${sponsorBannerHtml ? `<div style="margin-top:18px;">${sponsorBannerHtml}</div>` : ''}
    ${coverUrl ? `<img class="cover" src="${escapeHtml(coverUrl)}" alt="" />` : ''}
    ${issue.summary ? `<section class="summary"><strong>Executive Summary:</strong> ${escapeHtml(issue.summary)}</section>` : ''}
    <main>${htmlBody}</main>
    <footer class="footer">
      <span>TSL Sustainability · Accra, Ghana</span>
      <span>${escapeHtml(issue.issue_number)} · Printed ${escapeHtml(formatDate(new Date().toISOString()))}</span>
    </footer>
  </div>
</body>
</html>`);
    printWin.document.close();
  };

  const runChunkedDistribution = async (issue: NewsletterRow) => {
    setDistributeConfirmIssue(null);
    setSendingModalIssue(issue);
    pauseSendRef.current = false;

    const initialTarget =
      issue.recipient_count > 0
        ? issue.recipient_count
        : estimateMatchingSubscribers(
            contacts,
            issue.target_audience,
            (issue.target_tags ?? []).join(',')
          );

    setSendProgress({
      running: true,
      paused: false,
      done: false,
      sentCount: issue.sent_count || 0,
      failedCount: issue.failed_count || 0,
      recipientCount: initialTarget,
      batchesCompleted: 0,
      error: null,
    });

    let batches = 0;
    let done = false;
    let shouldResetCursor = issue.status === 'sent';

    try {
      while (!done && !pauseSendRef.current) {
        const res = await callAdminApi<{
          done?: boolean;
          sent_count?: number;
          failed_count?: number;
          recipient_count?: number;
          next_cursor?: number;
          status?: NewsletterIssueStatus;
        }>('/api/newsletters', {
          action: 'send_issue',
          id: issue.id,
          batch_size: 25,
          reset_cursor: shouldResetCursor,
        });
        shouldResetCursor = false;

        if (!res.ok || !res.data) {
          throw new Error(
            res.error ||
              'Distribution batch failed. Your progress cursor is preserved and can be resumed.'
          );
        }

        batches += 1;
        done = Boolean(res.data.done);
        const sentCount = res.data.sent_count ?? 0;
        const failedCount = res.data.failed_count ?? 0;
        const recipientCount = res.data.recipient_count ?? initialTarget;

        setSendProgress({
          running: !done && !pauseSendRef.current,
          paused: !done && pauseSendRef.current,
          done,
          sentCount,
          failedCount,
          recipientCount,
          batchesCompleted: batches,
          error: null,
        });

        if (!done && !pauseSendRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }

      await loadAll();

      if (done) {
        await logAudit(actor, {
          action: 'newsletter.send_issue',
          entityType: 'newsletter_issues',
          entityId: issue.id,
          summary: `Completed distribution of ${issue.issue_number}: "${issue.title}"`,
        });
        notify('success', `Distribution completed for ${issue.issue_number}.`);
      } else if (pauseSendRef.current) {
        notify('info', `Paused distribution of ${issue.issue_number}. You can resume safely anytime.`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Distribution interrupted.';
      setSendProgress((prev) => ({
        ...prev,
        running: false,
        paused: true,
        error: message,
      }));
      notify('error', message);
      await loadAll();
    }
  };

  const handleDuplicateIssue = async (row: NewsletterRow) => {
    if (!canManage) return;
    try {
      const apiRes = await callAdminApi<{ issue?: NewsletterRow }>('/api/newsletters', {
        action: 'duplicate',
        id: row.id,
      });

      if (!apiRes.ok) {
        const nextNumber = suggestNextIssueNumber(issues);
        const copySlug = `${slugify(`${nextNumber}-${row.title}`)}-${Date.now().toString(36).slice(-4)}`;
        const { error } = await supabase.from('newsletter_issues').insert({
          issue_number: nextNumber,
          slug: copySlug,
          title: `${row.title} (Copy)`,
          subtitle: row.subtitle,
          edition_type: row.edition_type,
          cover_image_url: row.cover_image_url,
          summary: row.summary,
          content_markdown: row.content_markdown,
          body_html: row.body_html,
          pdf_url: row.pdf_url,
          pdf_filename: row.pdf_filename,
          sponsor_partner_id: row.sponsor_partner_id ?? null,
          sponsor_snapshot: row.sponsor_snapshot ?? null,
          target_audience: row.target_audience,
          target_tags: row.target_tags,
          status: 'draft',
          published_publicly: false,
          created_by: actor?.id ?? null,
        });
        if (error) throw error;
      }

      await logAudit(actor, {
        action: 'newsletter.duplicate',
        entityType: 'newsletter_issues',
        entityId: row.id,
        summary: `Duplicated newsletter edition ${row.issue_number}`,
      });
      notify('success', `Duplicated "${row.title}" as a new draft edition.`);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to duplicate edition.');
    }
  };

  const handleTogglePublicArchive = async (row: NewsletterRow) => {
    if (!canManage) return;
    const nextVal = !row.published_publicly;
    const { error } = await supabase
      .from('newsletter_issues')
      .update({ published_publicly: nextVal })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'newsletter.toggle_public',
      entityType: 'newsletter_issues',
      entityId: row.id,
      summary: `${nextVal ? 'Published' : 'Removed'} ${row.issue_number} on public /newsletters archive`,
    });
    notify(
      'success',
      nextVal
        ? `${row.issue_number} is now visible on /newsletters.`
        : `${row.issue_number} hidden from the public /newsletters archive.`
    );
    await loadAll();
  };

  const handleConfirmDeleteIssues = async () => {
    if (!canManage || !deleteConfirm || deleteConfirm.rows.length === 0) return;
    setDeleting(true);
    try {
      for (const row of deleteConfirm.rows) {
        const apiRes = await callAdminApi('/api/newsletters', {
          action: 'delete',
          id: row.id,
        });
        if (!apiRes.ok) {
          const { error } = await supabase.from('newsletter_issues').delete().eq('id', row.id);
          if (error) throw error;
        }
      }
      await logAudit(actor, {
        action: 'newsletter.delete',
        entityType: 'newsletter_issues',
        summary: `Deleted ${deleteConfirm.rows.length} newsletter edition(s)`,
      });
      notify(
        'success',
        deleteConfirm.rows.length === 1
          ? `Deleted edition ${deleteConfirm.rows[0].issue_number}.`
          : `Deleted ${formatNumber(deleteConfirm.rows.length)} newsletter editions.`
      );
      deleteConfirm.clearSelection?.();
      setDeleteConfirm(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete edition.');
    } finally {
      setDeleting(false);
    }
  };

  // --- Subscriber Actions (Tab 2 backed by public.contacts) ---
  const handleToggleSubscriberOptIn = async (row: ContactRow) => {
    if (!canManage) return;
    const nextOptIn = !row.email_opt_in;
    const { error } = await supabase
      .from('contacts')
      .update({ email_opt_in: nextOptIn })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'newsletter.subscriber_opt_in',
      entityType: 'contacts',
      entityId: row.id,
      summary: `${nextOptIn ? 'Subscribed' : 'Unsubscribed'} ${row.email || row.full_name} for newsletter delivery`,
    });
    notify(
      'success',
      nextOptIn
        ? `Opted in ${row.full_name} for email briefings.`
        : `Unsubscribed ${row.full_name} from email briefings.`
    );
    await loadAll();
  };

  const handleBulkSubscriberOptIn = async (
    rows: ContactRow[],
    optIn: boolean,
    clearSelection: () => void
  ) => {
    if (!canManage || rows.length === 0) return;
    const ids = rows.map((r) => r.id);
    const { error } = await supabase
      .from('contacts')
      .update({ email_opt_in: optIn })
      .in('id', ids);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: optIn ? 'newsletter.bulk_opt_in' : 'newsletter.bulk_opt_out',
      entityType: 'contacts',
      summary: `${optIn ? 'Opted in' : 'Unsubscribed'} ${ids.length} subscriber(s)`,
    });
    notify(
      'success',
      `${optIn ? 'Subscribed' : 'Unsubscribed'} ${formatNumber(ids.length)} contact(s).`
    );
    clearSelection();
    await loadAll();
  };

  const handleSaveNewSubscriber = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const fullName = subscriberForm.full_name.trim();
    const email = subscriberForm.email.trim().toLowerCase();
    if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      notify('error', 'Full name and a valid email address are required.');
      return;
    }
    setSubscriberSaving(true);
    try {
      const parsedTags = subscriberForm.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const existing = contacts.find((c) => (c.email ?? '').toLowerCase() === email);
      if (existing) {
        const mergedTags = Array.from(new Set([...(existing.tags ?? []), ...parsedTags]));
        const { error } = await supabase
          .from('contacts')
          .update({
            full_name: fullName,
            organization: subscriberForm.organization.trim() || existing.organization,
            job_title: subscriberForm.job_title.trim() || existing.job_title,
            tags: mergedTags,
            email_opt_in: subscriberForm.email_opt_in,
          })
          .eq('id', existing.id);
        if (error) throw error;
        notify('success', `Updated existing subscriber ${email}.`);
      } else {
        const { error } = await supabase.from('contacts').insert({
          full_name: fullName,
          email,
          organization: subscriberForm.organization.trim() || null,
          job_title: subscriberForm.job_title.trim() || null,
          source: 'newsletter',
          tags: parsedTags.length > 0 ? parsedTags : ['newsletter'],
          email_opt_in: subscriberForm.email_opt_in,
          sms_opt_in: false,
        });
        if (error) throw error;
        notify('success', `Added ${fullName} (${email}) to newsletter subscribers.`);
      }

      await logAudit(actor, {
        action: 'newsletter.add_subscriber',
        entityType: 'contacts',
        summary: `Added/updated newsletter subscriber ${email}`,
      });
      setSubscriberModalOpen(false);
      setSubscriberForm({
        full_name: '',
        email: '',
        organization: '',
        job_title: '',
        tags: 'newsletter',
        email_opt_in: true,
      });
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save subscriber.');
    } finally {
      setSubscriberSaving(false);
    }
  };

  // --- Editions Table Columns ---
  const issueColumns: TableColumn<NewsletterRow>[] = [
    {
      key: 'issue_number',
      label: 'Edition & Title',
      sortable: true,
      isRowHeader: true,
      render: (row) => {
        const sponsor = normalizeNewsletterSponsorSnapshot(row.sponsor_snapshot);
        return (
          <div className="flex items-start gap-3 max-w-[340px] min-w-0">
            {row.cover_image_url ? (
              <img
                src={row.cover_image_url}
                alt=""
                className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <span className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-[#EFFDFC] border border-[#0C6460]/20 text-[#0C6460] shrink-0">
                <Newspaper className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] font-bold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/20 px-1.5 py-0.5 rounded">
                  {row.issue_number}
                </span>
                {row.pdf_url && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                    <FileText className="w-3 h-3 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    PDF
                  </span>
                )}
                {sponsor && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-900 bg-amber-50 border border-amber-300/80 px-1.5 py-0.5 rounded max-w-[175px]"
                    title={`Sponsored by ${sponsor.name}`}
                  >
                    <Award className="w-3 h-3 text-amber-700 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">Sponsor: {sponsor.name}</span>
                  </span>
                )}
              </div>
              <p className="font-semibold text-slate-900 truncate mt-0.5" title={row.title}>
                {row.title}
              </p>
              {row.subtitle && (
                <p className="text-xs text-slate-600 truncate" title={row.subtitle}>
                  {row.subtitle}
                </p>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'edition_type',
      label: 'Type',
      sortable: true,
      render: (row) => {
        const meta = EDITION_TYPE_META[row.edition_type] ?? {
          label: row.edition_type,
          tone: 'slate' as AdminTone,
        };
        return <AdminStatusPill label={meta.label} tone={meta.tone} />;
      },
    },
    {
      key: 'target_audience',
      label: 'Audience',
      sortable: true,
      render: (row) => (
        <div className="text-xs max-w-[180px]">
          <p className="font-medium text-slate-800 truncate">
            {AUDIENCE_LABEL_MAP[row.target_audience] ?? row.target_audience}
          </p>
          {row.target_tags && row.target_tags.length > 0 && (
            <p className="text-[11px] text-slate-500 truncate">
              Tags: {row.target_tags.join(', ')}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status & Archive',
      sortable: true,
      exportValue: (row) =>
        `${STATUS_META[row.status]?.label ?? row.status} | ${row.published_publicly ? 'Public Archive' : 'Email Only'}`,
      render: (row) => {
        const meta = STATUS_META[row.status] ?? { label: row.status, tone: 'slate' as AdminTone };
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <AdminStatusPill label={meta.label} tone={meta.tone} dot />
            <button
              type="button"
              disabled={!canManage}
              aria-pressed={row.published_publicly}
              onClick={() => void handleTogglePublicArchive(row)}
              aria-label={
                row.published_publicly
                  ? `Hide ${row.issue_number} from public archive`
                  : `Publish ${row.issue_number} to public archive`
              }
              className="inline-flex items-center min-h-[44px] px-0.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] disabled:cursor-default"
            >
              <AdminStatusPill
                label={row.published_publicly ? 'Public Archive' : 'Private'}
                tone={row.published_publicly ? 'forest' : 'slate'}
              />
            </button>
          </div>
        );
      },
    },
    {
      key: 'sent_count',
      label: 'Delivery',
      sortable: true,
      numeric: true,
      align: 'right',
      render: (row) => (
        <div className="text-xs tabular-nums whitespace-nowrap">
          {row.status === 'sent' || row.status === 'sending' ? (
            <>
              <p className="font-semibold text-slate-900">
                {formatNumber(row.sent_count)} / {formatNumber(row.recipient_count)}
              </p>
              <p className={row.failed_count > 0 ? 'text-red-700 font-medium' : 'text-slate-500'}>
                {row.failed_count > 0
                  ? `${formatNumber(row.failed_count)} failed`
                  : formatDate(row.sent_at, true)}
              </p>
            </>
          ) : row.scheduled_for ? (
            <>
              <p className="font-semibold text-sky-900">Scheduled</p>
              <p className="text-slate-600">{formatDate(row.scheduled_for, true)}</p>
            </>
          ) : (
            <span className="text-slate-500">Not sent yet</span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => void handleOpenPreview(row)}
            aria-label={`Preview email HTML for ${row.issue_number}`}
            title="Preview HTML Email & Test Send"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handlePrintA4Edition(row)}
            aria-label={`Print or save A4 PDF for ${row.issue_number}`}
            title="Print / Save A4 PDF"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          {canManage && row.status !== 'archived' && (
            <button
              type="button"
              onClick={() => setDistributeConfirmIssue(row)}
              className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {row.status === 'sending' ? (
                <>
                  <Play className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Resume
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {row.status === 'sent' ? 'Resend' : 'Distribute'}
                </>
              )}
            </button>
          )}
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openEditComposer(row)}
                aria-label={`Edit ${row.issue_number}`}
                title="Edit edition"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicateIssue(row)}
                aria-label={`Duplicate ${row.issue_number}`}
                title="Duplicate edition"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirm({ rows: [row] })}
                aria-label={`Delete ${row.issue_number}`}
                title="Delete edition"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const issueBulkActions: BulkAction<NewsletterRow>[] = [
    {
      label: 'Delete Selected',
      variant: 'danger',
      icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => setDeleteConfirm({ rows, clearSelection: clear }),
    },
  ];

  // --- Subscribers Table Columns ---
  const subscriberColumns: TableColumn<ContactRow>[] = [
    {
      key: 'full_name',
      label: 'Subscriber',
      sortable: true,
      isRowHeader: true,
      render: (row) => (
        <div className="min-w-0 max-w-[260px]">
          <p className="font-semibold text-slate-900 truncate" title={row.full_name}>
            {row.full_name}
          </p>
          <p className="text-xs font-mono text-slate-600 truncate" title={row.email ?? ''}>
            {row.email || 'No email address'}
          </p>
        </div>
      ),
    },
    {
      key: 'organization',
      label: 'Organization & Role',
      sortable: true,
      render: (row) => (
        <div className="text-xs max-w-[220px]">
          <p className="font-medium text-slate-800 truncate">{row.organization || '—'}</p>
          {row.job_title && <p className="text-slate-500 truncate">{row.job_title}</p>}
        </div>
      ),
    },
    {
      key: 'source',
      label: 'Source & Segments',
      sortable: true,
      exportValue: (row) => `${row.source} | ${(row.tags ?? []).join('; ')}`,
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1 max-w-[240px]">
          <AdminStatusPill label={formatSourceLabel(row.source)} tone="slate" />
          {(row.tags ?? []).slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/20"
            >
              {tag}
            </span>
          ))}
          {(row.tags ?? []).length > 3 && (
            <span className="text-[11px] text-slate-500">+{(row.tags ?? []).length - 3}</span>
          )}
        </div>
      ),
    },
    {
      key: 'email_opt_in',
      label: 'Newsletter Status',
      sortable: true,
      exportValue: (row) => (row.email_opt_in ? 'Subscribed' : 'Unsubscribed'),
      render: (row) => (
        <button
          type="button"
          disabled={!canManage}
          aria-pressed={row.email_opt_in}
          onClick={() => void handleToggleSubscriberOptIn(row)}
          aria-label={
            row.email_opt_in
              ? `Unsubscribe ${row.full_name} from newsletter`
              : `Subscribe ${row.full_name} to newsletter`
          }
          className="inline-flex items-center min-h-[44px] px-0.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] disabled:cursor-default"
        >
          <AdminStatusPill
            label={row.email_opt_in ? 'Subscribed' : 'Unsubscribed'}
            tone={row.email_opt_in ? 'emerald' : 'slate'}
            dot={row.email_opt_in}
          />
        </button>
      ),
    },
    {
      key: 'created_at',
      label: 'Joined',
      sortable: true,
      render: (row) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {formatDate(row.created_at)}
        </span>
      ),
    },
  ];

  const subscriberBulkActions: BulkAction<ContactRow>[] = [
    {
      label: 'Subscribe Selected',
      variant: 'primary',
      icon: <MailCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkSubscriberOptIn(rows, true, clear),
    },
    {
      label: 'Unsubscribe Selected',
      variant: 'default',
      icon: <MailX className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkSubscriberOptIn(rows, false, clear),
    },
  ];

  const progressPercent =
    sendProgress.recipientCount > 0
      ? Math.min(
          100,
          Math.round(
            ((sendProgress.sentCount + sendProgress.failedCount) / sendProgress.recipientCount) *
              100
          )
        )
      : sendProgress.done
        ? 100
        : 0;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Newsletter Studio' },
        ]}
        eyebrow="Editorial & Subscriber Communications"
        title="Company Newsletter Studio"
        description="Author monthly briefings, regulatory alerts, and Academy digests, attach PDF editions, preview branded HTML emails, distribute in safe resumable batches, and publish directly to /newsletters."
        badge={!canManage ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/newsletters"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Globe className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Public Archive
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => void loadAll()}
              aria-label="Refresh newsletter studio"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
            {canManage && activeTab === 'subscribers' ? (
              <button
                type="button"
                onClick={() => setSubscriberModalOpen(true)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Add Subscriber
              </button>
            ) : canManage ? (
              <button
                type="button"
                onClick={openCreateComposer}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Compose New Edition
              </button>
            ) : null}
          </div>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Newsletter studio metrics">
        <AdminKpiCard
          label="Total Editions"
          value={formatNumber(issues.length)}
          hint={`${formatNumber(kpis.draftIssues)} draft · ${formatNumber(kpis.scheduledIssues)} scheduled`}
          icon={<Newspaper className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Sent Issues"
          value={formatNumber(kpis.sentIssues)}
          hint={`${formatNumber(kpis.totalDispatched)} total emails delivered`}
          icon={<Send className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
        <AdminKpiCard
          label="Public Archive Editions"
          value={formatNumber(kpis.publicArchive)}
          hint="Published on /newsletters"
          icon={<BookOpen className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="Opted-In Subscribers"
          value={formatNumber(kpis.optedInSubscribers)}
          hint={`of ${formatNumber(kpis.contactsWithEmail)} contacts with email`}
          icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Primary Studio Tabs */}
      <div
        role="tablist"
        aria-label="Newsletter Studio sections"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2"
      >
        {(
          [
            {
              key: 'editions',
              label: `Newsletter Editions (${formatNumber(issues.length)})`,
              icon: Newspaper,
            },
            {
              key: 'subscribers',
              label: `Newsletter Subscribers (${formatNumber(kpis.optedInSubscribers)} opted in)`,
              icon: Mail,
            },
          ] as const
        ).map((tab, idx) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[tab.key] = el;
              }}
              id={`${fid}-tab-${tab.key}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls={`${fid}-panel-${tab.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(tab.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                active
                  ? 'bg-[#024526] text-white border-[#024526]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: NEWSLETTER EDITIONS */}
      {activeTab === 'editions' ? (
        <div
          id={`${fid}-panel-editions`}
          role="tabpanel"
          aria-labelledby={`${fid}-tab-editions`}
        >
          <AdminDataTable
            caption="TSL Sustainability Newsletter Editions"
            data={issues}
            columns={issueColumns}
            getRowId={(row) => row.id}
            loading={loading}
            defaultSortKey="created_at"
            defaultSortDir="desc"
            searchPlaceholder="Search issue number, title, subtitle, summary, sponsor, tags…"
            searchAccessor={(row) => {
              const sponsor = normalizeNewsletterSponsorSnapshot(row.sponsor_snapshot);
              return `${row.issue_number} ${row.title} ${row.subtitle ?? ''} ${row.summary ?? ''} ${row.edition_type} ${sponsor?.name ?? ''} ${(row.target_tags ?? []).join(' ')}`;
            }}
            dateAccessor={(row) => row.sent_at || row.scheduled_for || row.created_at}
            dateFilterLabel="Edition Date"
            filters={[
              {
                key: 'edition_type',
                label: 'Edition Type',
                options: EDITION_TYPE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                })),
                predicate: (row, val) => row.edition_type === val,
              },
              {
                key: 'status',
                label: 'Status',
                options: [
                  { value: 'draft', label: 'Draft' },
                  { value: 'scheduled', label: 'Scheduled' },
                  { value: 'sending', label: 'Sending (In Progress)' },
                  { value: 'sent', label: 'Sent' },
                  { value: 'archived', label: 'Archived' },
                ],
                predicate: (row, val) => row.status === val,
              },
              {
                key: 'archive',
                label: 'Public Archive',
                options: [
                  { value: 'public', label: 'Published on /newsletters' },
                  { value: 'private', label: 'Private / Email-Only' },
                ],
                predicate: (row, val) =>
                  val === 'public' ? row.published_publicly : !row.published_publicly,
              },
            ]}
            enableSelection={canManage}
            bulkActions={canManage ? issueBulkActions : undefined}
            csvFilename="tsl-newsletter-editions.csv"
            emptyTitle="No newsletter editions yet"
            emptyDescription="Compose your first Monthly Briefing, Regulatory Alert, or Academy Digest to publish on /newsletters and dispatch to subscribers."
          />
        </div>
      ) : (
        /* TAB 2: NEWSLETTER SUBSCRIBERS (public.contacts) */
        <div
          id={`${fid}-panel-subscribers`}
          role="tabpanel"
          aria-labelledby={`${fid}-tab-subscribers`}
        >
          <AdminDataTable
            caption="TSL Sustainability Newsletter Subscribers"
            data={contacts}
            columns={subscriberColumns}
            getRowId={(row) => row.id}
            loading={loading}
            defaultSortKey="created_at"
            defaultSortDir="desc"
            searchPlaceholder="Search name, email, organization, role, segment tags…"
            searchAccessor={(row) =>
              `${row.full_name} ${row.email ?? ''} ${row.organization ?? ''} ${row.job_title ?? ''} ${row.source} ${(row.tags ?? []).join(' ')}`
            }
            dateAccessor={(row) => row.created_at}
            dateFilterLabel="Subscribed Date"
            filters={[
              {
                key: 'subscription',
                label: 'Subscription',
                options: [
                  { value: 'opted_in', label: 'Subscribed (Email Opt-In)' },
                  { value: 'unsubscribed', label: 'Unsubscribed (Opted Out)' },
                  { value: 'missing_email', label: 'No Email on File' },
                ],
                predicate: (row, val) =>
                  val === 'opted_in'
                    ? Boolean(row.email_opt_in && row.email && row.email.trim())
                    : val === 'unsubscribed'
                      ? !row.email_opt_in
                      : !row.email || !row.email.trim(),
              },
              {
                key: 'source',
                label: 'Source',
                options: distinctContactSources.map((src) => ({
                  value: src,
                  label: formatSourceLabel(src),
                })),
                predicate: (row, val) => row.source === val,
              },
            ]}
            enableSelection={canManage}
            bulkActions={canManage ? subscriberBulkActions : undefined}
            csvFilename="tsl-newsletter-subscribers.csv"
            emptyTitle="No subscribers matching these filters"
            emptyDescription="Add subscribers manually or collect sign-ups through the public website and event registrations."
          />
        </div>
      )}

      {/* ISSUE COMPOSER MODAL */}
      <AdminDialog
        open={composerOpen}
        onClose={() => {
          if (!saving && !uploadingPdf) setComposerOpen(false);
        }}
        lightDismiss={!saving && !uploadingPdf}
        title={form.id ? `Edit Edition: ${form.issue_number}` : 'Compose Newsletter Edition'}
        description="Write your briefing in Markdown, attach a cover image and downloadable PDF edition, preview the branded HTML email, and schedule or publish to /newsletters."
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleOpenPreview(form)}
              className="mr-auto inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-[#d8f8f5] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Preview Email HTML
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handlePrintA4Edition(form)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Print / Save A4 PDF
            </button>
            <button
              type="button"
              disabled={saving || uploadingPdf}
              onClick={() => setComposerOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="newsletter-composer-form"
              disabled={saving || uploadingPdf || sponsorLogoInvalid}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Save Edition'}
            </button>
          </>
        }
      >
        <form
          id="newsletter-composer-form"
          onSubmit={(e) => void saveIssue(e)}
          className="space-y-6"
        >
          {/* Hidden PDF file picker */}
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            disabled={uploadingPdf || saving}
            onChange={(e) => void handlePdfUpload(e)}
            aria-label="Upload PDF edition"
            className="sr-only"
          />

          {/* Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`${fid}-iss-num`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Issue Number <span className="text-red-700">*</span>
              </label>
              <input
                id={`${fid}-iss-num`}
                type="text"
                required
                value={form.issue_number}
                onChange={(e) => setForm((p) => ({ ...p, issue_number: e.target.value }))}
                placeholder="TSL-NL-2026-01"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-iss-type`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Edition Type
              </label>
              <select
                id={`${fid}-iss-type`}
                value={form.edition_type}
                onChange={(e) =>
                  setForm((p) => ({ ...p, edition_type: e.target.value as NewsletterEditionType }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {EDITION_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${fid}-iss-slug`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Public Archive URL Slug
              </label>
              <input
                id={`${fid}-iss-slug`}
                type="text"
                spellCheck={false}
                value={form.slug}
                onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                placeholder="tsl-nl-2026-01-ifrs-readiness"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-iss-title`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Headline / Title <span className="text-red-700">*</span>
              </label>
              <input
                id={`${fid}-iss-title`}
                type="text"
                required
                value={form.title}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setForm((p) => ({
                    ...p,
                    title: nextTitle,
                    slug: p.id ? p.slug : slugify(`${p.issue_number}-${nextTitle}`),
                  }));
                }}
                placeholder="IFRS S1 & S2 Readiness: Q2 Ghana Corporate Briefing"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-iss-subtitle`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Subtitle / Deck
              </label>
              <input
                id={`${fid}-iss-subtitle`}
                type="text"
                value={form.subtitle}
                onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
                placeholder="Practical governance steps for boards, CFOs, and assurance teams"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          {/* Cover Image + PDF Edition Attachment */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7">
              <AdminImageUploader
                label="Cover Image (Auto WebP · tsl-media/newsletters/)"
                value={form.cover_image_url}
                onChange={(url) => setForm((p) => ({ ...p, cover_image_url: url }))}
                folder="newsletters"
                aspectHint="banner"
                maxWidth={1600}
                hint="Recommended: 1200×630 landscape cover photo. Displayed at the top of emails and public archive cards."
                disabled={saving}
              />
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Downloadable PDF Edition
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Attach an optional print-ready PDF (max 15 MB) stored in{' '}
                    <code className="font-mono text-[11px]">tsl-media/newsletters/</code>.
                  </p>
                </div>
                {form.pdf_url && <AdminStatusPill label="PDF Attached" tone="emerald" dot />}
              </div>

              {form.pdf_url ? (
                <div className="rounded-lg border border-emerald-200 bg-white p-3 space-y-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText
                      className="w-5 h-5 text-[#0C6460] shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span
                      className="text-xs font-semibold text-slate-900 truncate"
                      title={form.pdf_filename || form.pdf_url}
                    >
                      {form.pdf_filename || 'Attached PDF Edition'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={safeCmsHref(form.pdf_url, '#') ?? '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-[#d8f8f5] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      Open PDF
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      disabled={uploadingPdf}
                      onClick={() => pdfInputRef.current?.click()}
                      className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Replace
                    </button>
                    <button
                      type="button"
                      disabled={uploadingPdf}
                      onClick={() => setForm((p) => ({ ...p, pdf_url: '', pdf_filename: '' }))}
                      aria-label="Remove attached PDF"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingPdf || saving}
                  onClick={() => pdfInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-xs font-semibold text-[#0C6460] bg-white border border-dashed border-[#0C6460]/50 hover:bg-[#EFFDFC] rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {uploadingPdf ? (
                    <>
                      <Loader2
                        className="w-4 h-4 motion-safe:animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      Uploading PDF…
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Upload PDF Edition (max 15 MB)
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Executive Summary */}
          <div>
            <label
              htmlFor={`${fid}-iss-summary`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Executive Summary (Shown in Archive Cards &amp; Email Callout)
            </label>
            <textarea
              id={`${fid}-iss-summary`}
              rows={2}
              value={form.summary}
              onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
              placeholder="Concise 1–2 sentence overview of what readers will gain from this edition…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          {/* Sponsored Edition Spotlight */}
          <section
            aria-label="Sponsored edition spotlight configuration"
            className="rounded-xl border border-amber-300/70 bg-amber-50/40 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-amber-950 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  Sponsored Edition Spotlight (Optional)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Attach a Storage-backed partner or sponsor to feature an executive attribution
                  banner in both the dispatched email and public /newsletters archive. Only
                  published partners with logos hosted in TSL Storage are listed.
                </p>
              </div>
              {form.sponsor_snapshot ? (
                <AdminStatusPill label="Sponsor Attached" tone="amber" dot />
              ) : (
                <AdminStatusPill label="Unsponsored Edition" tone="slate" />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-iss-sponsor`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Select Edition Sponsor (TSL Storage Logos Only)
                </label>
                <select
                  id={`${fid}-iss-sponsor`}
                  value={form.sponsor_partner_id}
                  onChange={(e) => handleSelectSponsorPartner(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="">No Sponsor (Standard TSL Editorial Edition)</option>
                  {form.sponsor_partner_id &&
                    !sponsorPartnerMap.has(form.sponsor_partner_id) &&
                    form.sponsor_snapshot && (
                      <option value={form.sponsor_partner_id}>
                        {form.sponsor_snapshot.name} (Frozen Snapshot)
                      </option>
                    )}
                  {sponsorSelectorGroups.approved.length > 0 && (
                    <optgroup label="Newsletter-Approved Sponsors">
                      {sponsorSelectorGroups.approved.map((partner) => (
                        <option key={partner.id} value={partner.id}>
                          {partner.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {sponsorSelectorGroups.others.length > 0 && (
                    <optgroup label="Other Storage-Backed Partners">
                      {sponsorSelectorGroups.others.map((partner) => (
                        <option key={partner.id} value={partner.id}>
                          {partner.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {storageBackedPartners.length === 0 && (
                  <p className="text-[11px] text-amber-900 mt-1">
                    No published partners currently have logos uploaded in TSL Storage. Upload
                    logos in Partners, Clients &amp; Sponsors to enable edition sponsorships.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${fid}-iss-sponsor-label`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Sponsor Banner Label
                </label>
                <input
                  id={`${fid}-iss-sponsor-label`}
                  type="text"
                  maxLength={64}
                  disabled={!form.sponsor_snapshot}
                  value={form.sponsor_snapshot?.cta_label ?? DEFAULT_SPONSOR_BANNER_LABEL}
                  onChange={(e) =>
                    setForm((prev) =>
                      prev.sponsor_snapshot
                        ? {
                            ...prev,
                            sponsor_snapshot: {
                              ...prev.sponsor_snapshot,
                              cta_label: e.target.value,
                            },
                          }
                        : prev
                    )
                  }
                  placeholder={DEFAULT_SPONSOR_BANNER_LABEL}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
                <p className="text-[11px] text-slate-600 mt-1">
                  Defaults to &ldquo;{DEFAULT_SPONSOR_BANNER_LABEL}&rdquo; (max 64 characters).
                </p>
              </div>
            </div>

            {form.sponsor_snapshot && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor={`${fid}-iss-sponsor-tagline`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Sponsor Tagline / Attribution Note (Optional)
                  </label>
                  <input
                    id={`${fid}-iss-sponsor-tagline`}
                    type="text"
                    maxLength={280}
                    value={form.sponsor_snapshot.tagline ?? ''}
                    onChange={(e) =>
                      setForm((prev) =>
                        prev.sponsor_snapshot
                          ? {
                              ...prev,
                              sponsor_snapshot: {
                                ...prev.sponsor_snapshot,
                                tagline: e.target.value || null,
                              },
                            }
                          : prev
                      )
                    }
                    placeholder="Brief institutional description shown inside the sponsor spotlight card"
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                {sponsorLogoInvalid && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-900"
                  >
                    <ShieldAlert
                      className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>
                      The current sponsor logo URL is outside TSL Storage and is blocked. Choose a
                      Storage-backed partner above or remove this sponsor before saving.
                    </span>
                  </div>
                )}

                {/* Live Sponsor Thumbnail Preview Card */}
                <div className="rounded-xl border border-slate-200 border-t-[3px] border-t-[#024526] bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    {form.sponsor_snapshot.logo_url &&
                    isTrustedTslStorageUrl(form.sponsor_snapshot.logo_url) ? (
                      <div className="w-28 h-14 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-2 shrink-0">
                        <img
                          src={form.sponsor_snapshot.logo_url}
                          alt={`${form.sponsor_snapshot.name} sponsor preview`}
                          className="max-h-10 max-w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-lg border border-amber-200 bg-amber-50 flex items-center justify-center text-amber-800 shrink-0">
                        <Award className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#0C6460]">
                        {form.sponsor_snapshot.cta_label?.trim() || DEFAULT_SPONSOR_BANNER_LABEL}
                      </p>
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {form.sponsor_snapshot.name}
                      </p>
                      {form.sponsor_snapshot.tagline && (
                        <p className="text-xs text-slate-600 line-clamp-2">
                          {form.sponsor_snapshot.tagline}
                        </p>
                      )}
                      {form.sponsor_snapshot.website_url && (
                        <p className="text-[11px] font-medium text-[#024526] truncate">
                          {form.sponsor_snapshot.website_url.replace(/^https?:\/\//i, '')}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        sponsor_partner_id: '',
                        sponsor_snapshot: null,
                      }))
                    }
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Remove Sponsor
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Rich Markdown Content Editor */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={`${fid}-iss-md`}
                className="text-xs font-semibold text-slate-700"
              >
                Newsletter Body Content (Markdown)
              </label>

              <div className="flex flex-wrap items-center gap-1">
                {composerMode === 'write' && (
                  <div
                    role="toolbar"
                    aria-label="Markdown formatting helpers"
                    className="inline-flex items-center gap-1 mr-2"
                  >
                    <button
                      type="button"
                      onClick={() => insertMarkdownSnippet('\n## ', '\n', 'Section Heading')}
                      aria-label="Insert section heading"
                      title="Section Heading (##)"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Heading2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertMarkdownSnippet('\n### ', '\n', 'Subheading')}
                      aria-label="Insert subheading"
                      title="Subheading (###)"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Heading3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertMarkdownSnippet('**', '**', 'bold text')}
                      aria-label="Bold text"
                      title="Bold"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Bold className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertMarkdownSnippet('\n- ', '', 'Key point')}
                      aria-label="Insert bullet list item"
                      title="Bullet list"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <List className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertMarkdownSnippet('\n> ', '', 'Executive callout quote')}
                      aria-label="Insert callout quote"
                      title="Callout quote"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Quote className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertMarkdownSnippet('[', '](https://tslsustainability.com)', 'Read more')
                      }
                      aria-label="Insert link"
                      title="Insert link"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Link2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                )}

                <div
                  role="group"
                  aria-label="Editor view mode"
                  className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-50 p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={composerMode === 'write'}
                    onClick={() => setComposerMode('write')}
                    className={`min-h-[40px] px-3 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                      composerMode === 'write'
                        ? 'bg-white text-[#024526] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Markdown
                  </button>
                  <button
                    type="button"
                    aria-pressed={composerMode === 'preview'}
                    onClick={() => setComposerMode('preview')}
                    className={`min-h-[40px] px-3 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                      composerMode === 'preview'
                        ? 'bg-white text-[#024526] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Formatted Preview
                  </button>
                </div>
              </div>
            </div>

            {composerMode === 'write' ? (
              <textarea
                ref={markdownRef}
                id={`${fid}-iss-md`}
                rows={12}
                value={form.content_markdown}
                onChange={(e) => setForm((p) => ({ ...p, content_markdown: e.target.value }))}
                placeholder="Write newsletter sections using Markdown headings (##), bullets (- ), quotes (> ), and links…"
                className="w-full px-3.5 py-3 text-sm font-mono leading-relaxed border border-slate-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            ) : (
              <div className="min-h-[260px] rounded-xl border border-slate-200 bg-white p-5 overflow-y-auto">
                <iframe
                  title="Formatted newsletter body preview"
                  sandbox=""
                  srcDoc={`<!DOCTYPE html><html><body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">${renderMarkdownToSafeHtml(
                    form.content_markdown
                  )}</body></html>`}
                  className="w-full min-h-[260px] border-0"
                />
              </div>
            )}
          </div>

          {/* Target Audience, Scheduling & Public Archive */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Audience Targeting, Schedule &amp; Public Archive
              </h3>
              <AdminStatusPill
                label={`Est. ${formatNumber(estimatedComposerAudience)} Opted-In Recipient${estimatedComposerAudience === 1 ? '' : 's'}`}
                tone={estimatedComposerAudience > 0 ? 'teal' : 'amber'}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-iss-aud`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Target Audience
                </label>
                <select
                  id={`${fid}-iss-aud`}
                  value={form.target_audience}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      target_audience: e.target.value as NewsletterTargetAudience,
                    }))
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {AUDIENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-600 mt-1">
                  {AUDIENCE_OPTIONS.find((o) => o.value === form.target_audience)?.hint}
                </p>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-iss-sched`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Schedule Delivery Date &amp; Time (Optional)
                </label>
                <div className="relative">
                  <CalendarClock
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={`${fid}-iss-sched`}
                    type="datetime-local"
                    value={form.scheduled_for}
                    onChange={(e) => setForm((p) => ({ ...p, scheduled_for: e.target.value }))}
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Leave empty to save as Draft and distribute manually when ready.
                </p>
              </div>
            </div>

            {form.target_audience === 'custom_tags' && (
              <div>
                <label
                  htmlFor={`${fid}-iss-tags`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Target Segment Tags (Comma-Separated)
                </label>
                <input
                  id={`${fid}-iss-tags`}
                  type="text"
                  value={form.target_tags}
                  onChange={(e) => setForm((p) => ({ ...p, target_tags: e.target.value }))}
                  placeholder="ifrs-cohort, banking-esg, board-directors"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            )}

            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-white cursor-pointer">
              <input
                type="checkbox"
                checked={form.published_publicly}
                onChange={(e) => setForm((p) => ({ ...p, published_publicly: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="block text-slate-900">
                  Publish on Public /newsletters Archive
                </strong>
                <span className="text-slate-600">
                  Makes this edition readable on the public website and exposes any attached PDF for
                  direct download.
                </span>
              </span>
            </label>
          </section>
        </form>
      </AdminDialog>

      {/* LIVE BRANDED HTML EMAIL PREVIEW + TEST SEND MODAL */}
      <AdminDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={
          previewIssue
            ? `Email Preview · ${previewIssue.issue_number}`
            : `Email Preview · ${form.issue_number}`
        }
        description={previewSourceNote ?? 'Branded HTML email preview as received by subscribers.'}
        size="xl"
        footer={
          <>
            <div className="flex flex-wrap items-center gap-2 mr-auto">
              <label htmlFor={`${fid}-test-email`} className="sr-only">
                Test email recipient
              </label>
              <input
                id={`${fid}-test-email`}
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="name@company.com"
                className="min-h-[44px] w-60 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
              <button
                type="button"
                disabled={sendingTest}
                onClick={() => void handleSendTestEmail(previewIssue ?? form)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {sendingTest ? (
                  <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                )}
                {sendingTest ? 'Sending Test…' : 'Send Test Email'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Close
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Email preview viewport width"
              className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-50 p-0.5"
            >
              <button
                type="button"
                aria-pressed={previewViewport === 'desktop'}
                onClick={() => setPreviewViewport('desktop')}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                  previewViewport === 'desktop'
                    ? 'bg-white text-[#024526] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Monitor className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Desktop (680px)
              </button>
              <button
                type="button"
                aria-pressed={previewViewport === 'mobile'}
                onClick={() => setPreviewViewport('mobile')}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                  previewViewport === 'mobile'
                    ? 'bg-white text-[#024526] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Mobile (375px)
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-100 p-4 flex justify-center overflow-x-auto">
            {previewLoading ? (
              <div className="h-[460px] flex flex-col items-center justify-center gap-2 text-slate-600">
                <Loader2 className="w-6 h-6 motion-safe:animate-spin text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <span className="text-xs font-medium">Rendering branded email preview…</span>
              </div>
            ) : (
              <iframe
                title="Branded newsletter email preview"
                sandbox=""
                srcDoc={previewHtml}
                style={{ width: previewViewport === 'mobile' ? '375px' : '680px' }}
                className="h-[520px] bg-white rounded-lg border border-slate-200 shadow-sm shrink-0"
              />
            )}
          </div>
        </div>
      </AdminDialog>

      {/* DISTRIBUTE CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={Boolean(distributeConfirmIssue)}
        onClose={() => setDistributeConfirmIssue(null)}
        onConfirm={() => {
          if (distributeConfirmIssue) void runChunkedDistribution(distributeConfirmIssue);
        }}
        title={
          distributeConfirmIssue?.status === 'sending'
            ? `Resume Distribution · ${distributeConfirmIssue.issue_number}`
            : `Distribute Edition · ${distributeConfirmIssue?.issue_number ?? ''}`
        }
        message={
          distributeConfirmIssue
            ? distributeConfirmIssue.status === 'sending'
              ? `Resume chunked email delivery for "${distributeConfirmIssue.title}" from cursor ${formatNumber(distributeConfirmIssue.send_cursor_index)} (${formatNumber(distributeConfirmIssue.sent_count)} already sent)?`
              : `Dispatch "${distributeConfirmIssue.title}" to ${AUDIENCE_LABEL_MAP[distributeConfirmIssue.target_audience]} (estimated ${formatNumber(
                  estimateMatchingSubscribers(
                    contacts,
                    distributeConfirmIssue.target_audience,
                    (distributeConfirmIssue.target_tags ?? []).join(',')
                  )
                )} opted-in subscribers)? Emails are sent in safe resumable batches.`
            : ''
        }
        confirmLabel={
          distributeConfirmIssue?.status === 'sending' ? 'Resume Distribution' : 'Distribute Now'
        }
        variant="primary"
      />

      {/* CHUNKED BATCH PROGRESS DIALOG */}
      <AdminDialog
        open={Boolean(sendingModalIssue)}
        onClose={() => {
          if (!sendProgress.running) setSendingModalIssue(null);
        }}
        lightDismiss={!sendProgress.running}
        title={
          sendingModalIssue
            ? `Distributing ${sendingModalIssue.issue_number}`
            : 'Newsletter Distribution'
        }
        description={sendingModalIssue?.title}
        size="md"
        footer={
          <>
            {sendProgress.running ? (
              <button
                type="button"
                onClick={() => {
                  pauseSendRef.current = true;
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-[#92400E] bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <PauseCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Pause After Current Batch
              </button>
            ) : (
              <>
                {!sendProgress.done && sendingModalIssue && (
                  <button
                    type="button"
                    onClick={() => void runChunkedDistribution(sendingModalIssue)}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Play className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Resume Remaining Batches
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSendingModalIssue(null)}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  Close
                </button>
              </>
            )}
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800 tabular-nums">
              <span className="inline-flex items-center gap-2">
                {sendProgress.running ? (
                  <Loader2 className="w-4 h-4 motion-safe:animate-spin text-[#0C6460]" strokeWidth={2} aria-hidden="true" />
                ) : sendProgress.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-700" strokeWidth={2} aria-hidden="true" />
                )}
                {sendProgress.running
                  ? `Sending batch ${formatNumber(sendProgress.batchesCompleted + 1)}…`
                  : sendProgress.done
                    ? 'Distribution complete'
                    : 'Distribution paused — cursor saved'}
              </span>
              <span>{progressPercent}%</span>
            </div>

            <div className="h-3 w-full rounded-full bg-slate-100 border border-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] ${
                  sendProgress.done ? 'bg-emerald-600' : 'bg-[#0C6460]'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center tabular-nums">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Targeted</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {formatNumber(sendProgress.recipientCount)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase text-emerald-800">Delivered</p>
              <p className="text-lg font-bold text-emerald-900 mt-0.5">
                {formatNumber(sendProgress.sentCount)}
              </p>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase text-red-800">Failed</p>
              <p className="text-lg font-bold text-red-900 mt-0.5">
                {formatNumber(sendProgress.failedCount)}
              </p>
            </div>
          </div>

          {sendProgress.error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{sendProgress.error}</span>
            </div>
          )}
        </div>
      </AdminDialog>

      {/* ADD SUBSCRIBER MODAL */}
      <AdminDialog
        open={subscriberModalOpen}
        onClose={() => {
          if (!subscriberSaving) setSubscriberModalOpen(false);
        }}
        lightDismiss={!subscriberSaving}
        title="Add Newsletter Subscriber"
        description="Adds a new opted-in subscriber (or updates an existing email) directly in the CRM contacts directory."
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={subscriberSaving}
              onClick={() => setSubscriberModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-subscriber-form"
              disabled={subscriberSaving}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {subscriberSaving ? 'Saving…' : 'Save Subscriber'}
            </button>
          </>
        }
      >
        <form
          id="add-subscriber-form"
          onSubmit={(e) => void handleSaveNewSubscriber(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-sub-name`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Full Name <span className="text-red-700">*</span>
              </label>
              <input
                id={`${fid}-sub-name`}
                type="text"
                required
                value={subscriberForm.full_name}
                onChange={(e) => setSubscriberForm((p) => ({ ...p, full_name: e.target.value }))}
                placeholder="Ama Mensah"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-sub-email`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Work Email <span className="text-red-700">*</span>
              </label>
              <input
                id={`${fid}-sub-email`}
                type="email"
                required
                value={subscriberForm.email}
                onChange={(e) => setSubscriberForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="ama.mensah@institution.gh"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-sub-org`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Organization
              </label>
              <input
                id={`${fid}-sub-org`}
                type="text"
                value={subscriberForm.organization}
                onChange={(e) => setSubscriberForm((p) => ({ ...p, organization: e.target.value }))}
                placeholder="Ghana Commercial Bank"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-sub-role`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Job Title
              </label>
              <input
                id={`${fid}-sub-role`}
                type="text"
                value={subscriberForm.job_title}
                onChange={(e) => setSubscriberForm((p) => ({ ...p, job_title: e.target.value }))}
                placeholder="Head of Sustainability"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${fid}-sub-tags`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Segment Tags (Comma-Separated)
            </label>
            <input
              id={`${fid}-sub-tags`}
              type="text"
              value={subscriberForm.tags}
              onChange={(e) => setSubscriberForm((p) => ({ ...p, tags: e.target.value }))}
              placeholder="newsletter, corporate_clients, ifrs"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={subscriberForm.email_opt_in}
              onChange={(e) => setSubscriberForm((p) => ({ ...p, email_opt_in: e.target.checked }))}
              className="w-4 h-4 accent-[#0C6460]"
            />
            Opted in to receive TSL Sustainability email briefings
          </label>
        </form>
      </AdminDialog>

      {/* DELETE EDITION CONFIRM DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        onClose={() => {
          if (!deleting) setDeleteConfirm(null);
        }}
        onConfirm={() => void handleConfirmDeleteIssues()}
        busy={deleting}
        title="Delete Newsletter Edition"
        message={
          deleteConfirm
            ? deleteConfirm.rows.length === 1
              ? `Permanently delete ${deleteConfirm.rows[0].issue_number} ("${deleteConfirm.rows[0].title}")? This also removes it from the public /newsletters archive.`
              : `Permanently delete ${formatNumber(deleteConfirm.rows.length)} selected newsletter editions? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Permanently"
        variant="danger"
      />
    </div>
  );
}

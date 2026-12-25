import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type {
  Database,
  Json,
  NewsletterEditionType,
  NewsletterIssueStatus,
  NewsletterTargetAudience,
} from '../src/lib/database.types';
import {
  isTrustedTslStorageUrl,
  normalizeNewsletterSponsorSnapshot,
  type NewsletterSponsorSnapshot,
} from '../src/lib/documentBranding';
import { normalizeGhanaPostGps, parseContactDisplayConfig } from '../src/lib/ghanaPostGps';
import { createUnsubscribeToken } from './_lib/unsubscribeToken';
import {
  applyCors,
  escapeHtml,
  escapeLikeExact,
  getAdminSupabase,
  getQueryParam,
  getSiteUrl,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAnyPermissionRequest,
} from './_lib/supabase';
import {
  sendGuardedSystemEmail,
  type EmailBinaryAttachment,
} from './notifications';

const EDITION_TYPES: readonly [NewsletterEditionType, ...NewsletterEditionType[]] = [
  'monthly_briefing',
  'regulatory_alert',
  'academy_digest',
  'summit_update',
  'special_report',
];

const TARGET_AUDIENCES: readonly [NewsletterTargetAudience, ...NewsletterTargetAudience[]] = [
  'all_subscribers',
  'academy_alumni',
  'corporate_clients',
  'event_attendees',
  'custom_tags',
];

const ISSUE_STATUSES: readonly [NewsletterIssueStatus, ...NewsletterIssueStatus[]] = [
  'draft',
  'scheduled',
  'sending',
  'sent',
  'archived',
];

const EDITION_LABELS: Record<NewsletterEditionType, string> = {
  monthly_briefing: 'Monthly Briefing',
  regulatory_alert: 'Regulatory Alert',
  academy_digest: 'TSL Academy Digest',
  summit_update: 'Summit Update',
  special_report: 'Special Report',
};

const DEFAULT_LOGO_FALLBACK =
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp';

const MAX_PDF_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB attachment ceiling
const DEFAULT_SEND_BATCH_SIZE = 25;

type NewsletterRow = Database['public']['Tables']['newsletter_issues']['Row'];
type ContactRow = Database['public']['Tables']['contacts']['Row'];

function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw || !raw.trim()) return true;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

const safeOptionalUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => !v || isSafeHttpUrl(v), 'URL must start with https:// or http://')
  .optional()
  .nullable();

const publicArchiveQuerySchema = z.object({
  action: z.literal('public_archive').optional().default('public_archive'),
  q: z.string().trim().max(160).optional(),
  edition_type: z.enum(EDITION_TYPES).optional(),
  slug: z.string().trim().max(200).optional(),
  sort: z.enum(['newest', 'oldest', 'title']).optional().default('newest'),
  page: z.number().int().min(1).max(500).optional().default(1),
  page_size: z.number().int().min(1).max(100).optional().default(12),
});

const listSchema = z.object({
  action: z.literal('list'),
});

const createIssueSchema = z.object({
  action: z.literal('create'),
  issue_number: z.string().trim().max(60).optional().nullable(),
  slug: z.string().trim().max(180).optional().nullable(),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(240),
  subtitle: z.string().trim().max(320).optional().nullable(),
  edition_type: z.enum(EDITION_TYPES).default('monthly_briefing'),
  cover_image_url: safeOptionalUrl,
  summary: z.string().trim().max(2000).optional().nullable(),
  content_markdown: z.string().max(100_000).default(''),
  body_html: z.string().max(150_000).optional().nullable(),
  pdf_url: safeOptionalUrl,
  pdf_filename: z.string().trim().max(240).optional().nullable(),
  target_audience: z.enum(TARGET_AUDIENCES).default('all_subscribers'),
  target_tags: z.array(z.string().trim().max(64)).max(30).default([]),
  status: z.enum(ISSUE_STATUSES).optional().default('draft'),
  scheduled_for: z.string().trim().max(64).optional().nullable(),
  published_publicly: z.boolean().optional().default(false),
  sponsor_partner_id: z.string().uuid().optional().nullable(),
  sponsor_snapshot: z.record(z.string(), z.unknown()).optional().nullable(),
});

const updateIssueSchema = z.object({
  action: z.literal('update'),
  id: z.string().uuid(),
  issue_number: z.string().trim().min(2).max(60).optional(),
  slug: z.string().trim().min(2).max(180).optional(),
  title: z.string().trim().min(3).max(240).optional(),
  subtitle: z.string().trim().max(320).optional().nullable(),
  edition_type: z.enum(EDITION_TYPES).optional(),
  cover_image_url: safeOptionalUrl,
  summary: z.string().trim().max(2000).optional().nullable(),
  content_markdown: z.string().max(100_000).optional(),
  body_html: z.string().max(150_000).optional().nullable(),
  pdf_url: safeOptionalUrl,
  pdf_filename: z.string().trim().max(240).optional().nullable(),
  target_audience: z.enum(TARGET_AUDIENCES).optional(),
  target_tags: z.array(z.string().trim().max(64)).max(30).optional(),
  status: z.enum(ISSUE_STATUSES).optional(),
  scheduled_for: z.string().trim().max(64).optional().nullable(),
  published_publicly: z.boolean().optional(),
  sponsor_partner_id: z.string().uuid().optional().nullable(),
  sponsor_snapshot: z.record(z.string(), z.unknown()).optional().nullable(),
});

const deleteIssueSchema = z.object({
  action: z.literal('delete'),
  id: z.string().uuid(),
});

const duplicateIssueSchema = z.object({
  action: z.literal('duplicate'),
  id: z.string().uuid(),
});

const previewHtmlSchema = z.object({
  action: z.literal('preview_html'),
  id: z.string().uuid().optional(),
  issue_id: z.string().uuid().optional(),
  issue_number: z.string().trim().max(60).optional().nullable(),
  slug: z.string().trim().max(180).optional().nullable(),
  title: z.string().trim().max(240).optional().nullable(),
  subtitle: z.string().trim().max(320).optional().nullable(),
  edition_type: z.enum(EDITION_TYPES).optional(),
  cover_image_url: safeOptionalUrl,
  summary: z.string().trim().max(2000).optional().nullable(),
  content_markdown: z.string().max(100_000).optional().nullable(),
  body_html: z.string().max(150_000).optional().nullable(),
  pdf_url: safeOptionalUrl,
  pdf_filename: z.string().trim().max(240).optional().nullable(),
  sent_at: z.string().trim().max(64).optional().nullable(),
  sponsor_partner_id: z.string().uuid().optional().nullable(),
  sponsor_snapshot: z.record(z.string(), z.unknown()).optional().nullable(),
});

const sendTestSchema = z.object({
  action: z.literal('send_test'),
  recipient_email: z.string().trim().email('Enter a valid recipient email address.').max(200),
  id: z.string().uuid().optional(),
  issue_id: z.string().uuid().optional(),
  issue_number: z.string().trim().max(60).optional().nullable(),
  slug: z.string().trim().max(180).optional().nullable(),
  title: z.string().trim().max(240).optional().nullable(),
  subtitle: z.string().trim().max(320).optional().nullable(),
  edition_type: z.enum(EDITION_TYPES).optional(),
  cover_image_url: safeOptionalUrl,
  summary: z.string().trim().max(2000).optional().nullable(),
  content_markdown: z.string().max(100_000).optional().nullable(),
  body_html: z.string().max(150_000).optional().nullable(),
  pdf_url: safeOptionalUrl,
  pdf_filename: z.string().trim().max(240).optional().nullable(),
  sponsor_partner_id: z.string().uuid().optional().nullable(),
  sponsor_snapshot: z.record(z.string(), z.unknown()).optional().nullable(),
});

const sendIssueSchema = z
  .object({
    action: z.literal('send_issue'),
    id: z.string().uuid().optional(),
    issue_id: z.string().uuid().optional(),
    batch_size: z.number().int().min(1).max(25).optional().default(DEFAULT_SEND_BATCH_SIZE),
    reset_cursor: z.boolean().optional().default(false),
  })
  .refine((v) => Boolean(v.id || v.issue_id), {
    message: 'Provide either id or issue_id.',
  });

const newsletterPostSchema = z.discriminatedUnion('action', [
  publicArchiveQuerySchema.extend({ action: z.literal('public_archive') }),
  listSchema,
  createIssueSchema,
  updateIssueSchema,
  deleteIssueSchema,
  duplicateIssueSchema,
  previewHtmlSchema,
  sendTestSchema,
  sendIssueSchema,
]);

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || `newsletter-${Date.now().toString(36)}`;
}

function normalizeUrlOrNull(raw: string | null | undefined): string | null {
  const clean = (raw ?? '').trim();
  return clean && isSafeHttpUrl(clean) ? clean : null;
}

function formatInlineMarkdown(raw: string, siteUrl: string): string {
  let out = escapeHtml(raw);
  // Inline links: [label](url) — allow relative paths or http(s) URLs only
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, hrefRaw: string) => {
    const href = hrefRaw.replace(/&amp;/g, '&').trim();
    if (href.startsWith('/')) {
      return `<a href="${escapeHtml(`${siteUrl}${href}`)}" style="color:#0C6460;font-weight:600;text-decoration:underline">${label}</a>`;
    }
    if (/^https?:\/\//i.test(href)) {
      return `<a href="${escapeHtml(href)}" style="color:#0C6460;font-weight:600;text-decoration:underline">${label}</a>`;
    }
    if (/^mailto:[^\s]+@[^\s]+$/i.test(href)) {
      return `<a href="${escapeHtml(href)}" style="color:#0C6460;text-decoration:underline">${label}</a>`;
    }
    return label;
  });
  // Bold **text**
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong style="color:#0F172A">$1</strong>');
  // Italic *text*
  out = out.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
  // Inline code `code`
  out = out.replace(
    /`([^`]+)`/g,
    '<code style="background:#F1F5F9;color:#024526;padding:1px 5px;border-radius:4px;font-family:ui-monospace,Consolas,monospace;font-size:13px">$1</code>'
  );
  return out;
}

/**
 * Safely converts plain Markdown into clean, inline-styled HTML suitable for
 * desktop and mobile email clients (Gmail, Outlook, Apple Mail).
 */
export function markdownToEmailHtml(markdown: string, siteUrl: string): string {
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inUl = false;
  let inOl = false;
  let paraLines: string[] = [];

  const flushParagraph = () => {
    if (paraLines.length === 0) return;
    const joined = paraLines.join(' ').trim();
    if (joined) {
      htmlParts.push(
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#1E293B">${formatInlineMarkdown(joined, siteUrl)}</p>`
      );
    }
    paraLines = [];
  };

  const closeLists = () => {
    if (inUl) {
      htmlParts.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlParts.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushParagraph();
      closeLists();
      continue;
    }

    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      flushParagraph();
      closeLists();
      htmlParts.push('<hr style="border:0;border-top:1px solid #E2E8F0;margin:20px 0" />');
      continue;
    }

    const h1 = /^#\s+(.+)$/.exec(trimmed);
    if (h1) {
      flushParagraph();
      closeLists();
      htmlParts.push(
        `<h1 style="margin:22px 0 10px;font-size:21px;line-height:1.3;font-weight:700;color:#024526">${formatInlineMarkdown(h1[1], siteUrl)}</h1>`
      );
      continue;
    }

    const h2 = /^##\s+(.+)$/.exec(trimmed);
    if (h2) {
      flushParagraph();
      closeLists();
      htmlParts.push(
        `<h2 style="margin:22px 0 10px;font-size:18px;line-height:1.35;font-weight:700;color:#024526">${formatInlineMarkdown(h2[1], siteUrl)}</h2>`
      );
      continue;
    }

    const h3 = /^###\s+(.+)$/.exec(trimmed);
    if (h3) {
      flushParagraph();
      closeLists();
      htmlParts.push(
        `<h3 style="margin:18px 0 8px;font-size:15px;line-height:1.4;font-weight:700;color:#0C6460">${formatInlineMarkdown(h3[1], siteUrl)}</h3>`
      );
      continue;
    }

    const quote = /^>\s+(.+)$/.exec(trimmed);
    if (quote) {
      flushParagraph();
      closeLists();
      htmlParts.push(
        `<blockquote style="margin:14px 0;padding:12px 16px;border-left:3px solid #0C6460;background:#F8FAFC;color:#334155;font-size:14px;line-height:1.6">${formatInlineMarkdown(quote[1], siteUrl)}</blockquote>`
      );
      continue;
    }

    const ulItem = /^[-*]\s+(.+)$/.exec(trimmed);
    if (ulItem) {
      flushParagraph();
      if (inOl) {
        htmlParts.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlParts.push('<ul style="margin:0 0 16px;padding-left:22px;color:#1E293B;font-size:15px;line-height:1.65">');
        inUl = true;
      }
      htmlParts.push(`<li style="margin-bottom:6px">${formatInlineMarkdown(ulItem[1], siteUrl)}</li>`);
      continue;
    }

    const olItem = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (olItem) {
      flushParagraph();
      if (inUl) {
        htmlParts.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlParts.push('<ol style="margin:0 0 16px;padding-left:22px;color:#1E293B;font-size:15px;line-height:1.65">');
        inOl = true;
      }
      htmlParts.push(`<li style="margin-bottom:6px">${formatInlineMarkdown(olItem[1], siteUrl)}</li>`);
      continue;
    }

    closeLists();
    paraLines.push(trimmed);
  }

  flushParagraph();
  closeLists();
  return htmlParts.join('\n');
}

interface NewsletterRenderInput {
  issue_number?: string | null;
  slug?: string | null;
  title?: string | null;
  subtitle?: string | null;
  edition_type?: NewsletterEditionType | null;
  cover_image_url?: string | null;
  summary?: string | null;
  content_markdown?: string | null;
  body_html?: string | null;
  pdf_url?: string | null;
  pdf_filename?: string | null;
  sent_at?: string | null;
  sponsor_partner_id?: string | null;
  sponsor_snapshot?: Json | NewsletterSponsorSnapshot | Record<string, unknown> | null;
}

type ResolvedSponsorResult =
  | { ok: true; sponsor_partner_id: string | null; sponsor_snapshot: NewsletterSponsorSnapshot | null }
  | { ok: false; status: number; error: string };

/**
 * Validates and freezes a newsletter edition's sponsor attribution.
 * Strictly blocks external image hotlinks (`logo_url` MUST reside inside
 * TSL Supabase Storage `tsl-media`) with HTTP 400.
 */
async function resolveAndValidateSponsorInput(input: {
  sponsor_partner_id?: string | null;
  sponsor_snapshot?: Record<string, unknown> | null;
}): Promise<ResolvedSponsorResult> {
  const rawSnapshot = input.sponsor_snapshot;
  const rawPartnerId = input.sponsor_partner_id ?? null;

  // Explicit clearing when both are null/omitted
  if (!rawSnapshot && !rawPartnerId) {
    return { ok: true, sponsor_partner_id: null, sponsor_snapshot: null };
  }

  // Validate explicit snapshot logo_url before normalization (reject hotlinks with 400)
  if (rawSnapshot && typeof rawSnapshot === 'object') {
    const rawLogo = rawSnapshot.logo_url;
    if (typeof rawLogo === 'string' && rawLogo.trim().length > 0 && !isTrustedTslStorageUrl(rawLogo.trim())) {
      return {
        ok: false,
        status: 400,
        error:
          'Sponsor logo_url must be hosted in TSL Supabase Storage (tsl-media bucket). External image hotlinks are not permitted.',
      };
    }

    const normalized = normalizeNewsletterSponsorSnapshot(rawSnapshot);
    if (normalized) {
      return {
        ok: true,
        sponsor_partner_id: rawPartnerId ?? normalized.partner_id,
        sponsor_snapshot: {
          ...normalized,
          partner_id: rawPartnerId ?? normalized.partner_id,
          captured_at: normalized.captured_at ?? new Date().toISOString(),
        },
      };
    }

    if (!rawPartnerId) {
      return {
        ok: false,
        status: 400,
        error: 'Sponsor snapshot must include a valid sponsor name.',
      };
    }
  }

  // Snapshot omitted — freeze from partners_sponsors row by sponsor_partner_id
  if (rawPartnerId) {
    const supabase = getAdminSupabase();
    const { data: partner, error } = await supabase
      .from('partners_sponsors')
      .select('id, slug, name, category, logo_url, website_url, description')
      .eq('id', rawPartnerId)
      .maybeSingle();

    if (error || !partner) {
      return { ok: false, status: 400, error: 'Selected sponsor partner was not found.' };
    }

    const partnerLogo = (partner.logo_url || '').trim();
    if (partnerLogo && !isTrustedTslStorageUrl(partnerLogo)) {
      return {
        ok: false,
        status: 400,
        error:
          'Selected sponsor partner logo is an external URL. Upload the logo to TSL Supabase Storage before attaching it to a newsletter edition.',
      };
    }

    const frozen = normalizeNewsletterSponsorSnapshot({
      partner_id: partner.id,
      slug: partner.slug,
      name: partner.name,
      category: partner.category,
      logo_url: partnerLogo || null,
      website_url: partner.website_url,
      tagline: partner.description ? partner.description.trim().slice(0, 280) : null,
      cta_label: 'This Edition Is Sponsored By',
      captured_at: new Date().toISOString(),
    });

    return {
      ok: true,
      sponsor_partner_id: partner.id,
      sponsor_snapshot: frozen,
    };
  }

  return { ok: true, sponsor_partner_id: null, sponsor_snapshot: null };
}

function renderNewsletterSponsorHtml(sponsor: NewsletterSponsorSnapshot | null): string {
  if (!sponsor) return '';
  const bannerLabel = sponsor.cta_label || 'This Edition Is Sponsored By';
  const logoHtml =
    sponsor.logo_url && isTrustedTslStorageUrl(sponsor.logo_url)
      ? `<td style="width:128px;vertical-align:middle;padding-right:16px">
           <div style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;text-align:center">
             <img src="${escapeHtml(sponsor.logo_url)}" alt="${escapeHtml(sponsor.name)}" style="display:block;max-height:44px;max-width:110px;width:auto;height:auto;margin:0 auto;object-fit:contain" />
           </div>
         </td>`
      : '';
  const categoryLabel = sponsor.category ? sponsor.category.replace(/_/g, ' ').trim() : '';
  const categoryHtml = categoryLabel
    ? `<span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#E0F2FE;color:#0C6460;font-size:10px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;vertical-align:middle">${escapeHtml(categoryLabel)}</span>`
    : '';
  const taglineHtml = sponsor.tagline
    ? `<p style="margin:5px 0 0;font-size:13px;line-height:1.5;color:#475569">${escapeHtml(sponsor.tagline)}</p>`
    : '';
  const ctaHtml = sponsor.website_url
    ? `<div style="margin-top:8px"><a href="${escapeHtml(sponsor.website_url)}" style="display:inline-block;font-size:12px;font-weight:700;color:#024526;text-decoration:underline">Visit Sponsor &rarr;</a></div>`
    : '';

  return `<div style="margin:0 0 22px;padding:16px 18px;background:#F8FAF9;border:1px solid #CBD5E1;border-top:3px solid #024526;border-radius:10px">
      <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#0C6460;margin-bottom:10px">${escapeHtml(bannerLabel)}</div>
      <table style="width:100%;border-collapse:collapse">
        <tr>
          ${logoHtml}
          <td style="vertical-align:middle">
            <div style="font-size:16px;font-weight:700;color:#0F172A;line-height:1.3">${escapeHtml(sponsor.name)}${categoryHtml}</div>
            ${taglineHtml}
            ${ctaHtml}
          </td>
        </tr>
      </table>
    </div>`;
}

function renderNewsletterSponsorText(sponsor: NewsletterSponsorSnapshot | null): string {
  if (!sponsor) return '';
  const bannerLabel = (sponsor.cta_label || 'This Edition Is Sponsored By').toUpperCase();
  const categoryLabel = sponsor.category ? sponsor.category.replace(/_/g, ' ').trim() : '';
  const parts = [
    `${bannerLabel}: ${sponsor.name}${categoryLabel ? ` (${categoryLabel})` : ''}`,
  ];
  if (sponsor.tagline) parts.push(sponsor.tagline);
  if (sponsor.website_url) {
    parts.push(`Visit Sponsor: ${sponsor.website_url}`);
  }
  return `${parts.join('\n')}\n`;
}

interface NewsletterSiteFooter {
  org_name: string;
  logo_url: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  ghana_post_gps: string | null;
}

async function loadNewsletterSiteFooter(): Promise<NewsletterSiteFooter> {
  const supabase = getAdminSupabase();
  const { data } = await supabase
    .from('site_settings')
    .select(
      'org_name, logo_url, primary_email, support_phone, secondary_phone, tertiary_phone, address, ghana_post_gps, contact_display_config'
    )
    .eq('singleton_key', 'default')
    .maybeSingle();

  const hasRow = Boolean(data);
  const cfg = parseContactDisplayConfig(data?.contact_display_config);
  const rawEmail = (hasRow ? data?.primary_email ?? '' : 'info@tslsustainability.com').trim();
  const phones = [
    cfg.show_support_phone ? (hasRow ? data?.support_phone ?? '' : '+233 244 641 447').trim() : '',
    cfg.show_secondary_phone ? (hasRow ? data?.secondary_phone ?? '' : '+233 (0) 302 720 629').trim() : '',
    cfg.show_tertiary_phone ? (hasRow ? data?.tertiary_phone ?? '' : '+233 (0) 53 506 5476').trim() : '',
  ].filter(Boolean);
  const rawAddress = (
    hasRow
      ? data?.address ?? ''
      : 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana'
  ).trim();
  const rawGps = normalizeGhanaPostGps(data?.ghana_post_gps);

  return {
    org_name: data?.org_name || 'TSL Sustainability & TSL Academy',
    logo_url: normalizeUrlOrNull(data?.logo_url) || DEFAULT_LOGO_FALLBACK,
    email: cfg.show_email && rawEmail ? rawEmail : null,
    phone: phones.length > 0 ? phones.join(' | ') : null,
    address: cfg.show_address && rawAddress ? rawAddress : null,
    ghana_post_gps: cfg.show_ghana_post_gps && rawGps ? rawGps : null,
  };
}

function renderNewsletterEmailDocument(params: {
  issue: NewsletterRenderInput;
  site: NewsletterSiteFooter;
  siteUrl: string;
  recipientName?: string | null;
  unsubscribePageUrl: string;
}): { subject: string; html: string; text: string } {
  const { issue, site, siteUrl, recipientName, unsubscribePageUrl } = params;
  const issueNumber = (issue.issue_number || 'TSL-NL-DRAFT').trim();
  const title = (issue.title || 'TSL Sustainability Company Newsletter').trim();
  const subtitle = (issue.subtitle || '').trim();
  const editionType: NewsletterEditionType = issue.edition_type ?? 'monthly_briefing';
  const editionLabel = EDITION_LABELS[editionType] || 'Briefing';
  const coverUrl = normalizeUrlOrNull(issue.cover_image_url);
  const pdfUrl = normalizeUrlOrNull(issue.pdf_url);
  const pdfLabel = (issue.pdf_filename || `${issueNumber}.pdf`).trim();
  const summary = (issue.summary || '').trim();
  const markdown = (issue.content_markdown || '').trim();
  const archiveUrl = issue.slug
    ? `${siteUrl}/newsletters?issue=${encodeURIComponent(issue.slug)}`
    : `${siteUrl}/newsletters`;

  const issueDate = new Date(issue.sent_at || new Date().toISOString()).toLocaleDateString(
    'en-GB',
    { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Accra' }
  );

  // Always render from safe Markdown when present; only fall back to stored body_html when markdown is blank
  const contentHtml = markdown
    ? markdownToEmailHtml(markdown, siteUrl)
    : issue.body_html?.trim() || '<p style="margin:0;color:#475569">No body content provided.</p>';

  const subject = `${issueNumber}: ${title}`;

  const greetingHtml = recipientName
    ? `<p style="margin:0 0 14px;font-size:14px;color:#475569">Dear <strong style="color:#0F172A">${escapeHtml(recipientName)}</strong>,</p>`
    : '';

  const coverHtml = coverUrl
    ? `<div style="margin:0 0 20px"><img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(title)}" style="display:block;width:100%;max-height:300px;object-fit:cover;border-radius:10px;border:1px solid #E2E8F0" /></div>`
    : '';

  const summaryHtml = summary
    ? `<div style="margin:0 0 20px;padding:14px 16px;background:#EFFDFC;border:1px solid #BFEDE8;border-left:4px solid #0C6460;border-radius:8px;font-size:14px;line-height:1.6;color:#0F172A"><strong style="display:block;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#0C6460;margin-bottom:4px">Executive Summary</strong>${escapeHtml(summary)}</div>`
    : '';

  const sponsor = normalizeNewsletterSponsorSnapshot(issue.sponsor_snapshot);
  const sponsorHtml = renderNewsletterSponsorHtml(sponsor);
  const sponsorText = renderNewsletterSponsorText(sponsor);

  const pdfCtaHtml = pdfUrl
    ? `<div style="margin:24px 0 8px;padding:18px 20px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#024526;margin-bottom:6px">Full PDF Edition Available</div>
        <p style="margin:0 0 12px;font-size:13px;color:#475569">Download or circulate the formatted print edition (<strong>${escapeHtml(pdfLabel)}</strong>) with your board, finance, or sustainability committee.</p>
        <a href="${escapeHtml(pdfUrl)}" style="display:inline-block;background:#024526;color:#FFFFFF;font-size:14px;font-weight:600;padding:11px 20px;border-radius:8px;text-decoration:none;margin-right:10px">Download PDF Edition</a>
        <a href="${escapeHtml(archiveUrl)}" style="display:inline-block;background:#FFFFFF;color:#024526;border:1px solid #024526;font-size:14px;font-weight:600;padding:10px 18px;border-radius:8px;text-decoration:none">Read Online Archive</a>
      </div>`
    : `<div style="margin:24px 0 8px">
        <a href="${escapeHtml(archiveUrl)}" style="display:inline-block;background:#024526;color:#FFFFFF;font-size:14px;font-weight:600;padding:11px 20px;border-radius:8px;text-decoration:none">Read Edition Online</a>
      </div>`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:16px;background:#F3F6F4;font-family:Inter,Arial,Helvetica,sans-serif;color:#0F172A">
  <div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #DDE5E1;border-radius:12px;overflow:hidden">
    <div style="background:#024526;color:#FFFFFF;padding:24px 28px">
      <table style="width:100%;border-collapse:collapse">
        <tr>
          <td style="vertical-align:middle">
            <img src="${escapeHtml(site.logo_url)}" alt="${escapeHtml(site.org_name)}" style="height:36px;background:#FFFFFF;padding:4px 8px;border-radius:6px;display:inline-block;vertical-align:middle;margin-right:10px" />
            <span style="font-size:16px;font-weight:700;vertical-align:middle;color:#FFFFFF">${escapeHtml(site.org_name)}</span>
          </td>
          <td style="text-align:right;vertical-align:middle">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#0C6460;color:#EFFDFC;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase">${escapeHtml(editionLabel)}</span>
            <div style="font-size:12px;color:#A7F3D0;margin-top:4px;font-family:ui-monospace,Consolas,monospace">${escapeHtml(issueNumber)}</div>
          </td>
        </tr>
      </table>
      <h1 style="margin:18px 0 6px;font-size:23px;line-height:1.25;font-weight:700;color:#FFFFFF">${escapeHtml(title)}</h1>
      ${subtitle ? `<p style="margin:0;font-size:14px;line-height:1.5;color:#D1FAE5">${escapeHtml(subtitle)}</p>` : ''}
      <div style="margin-top:10px;font-size:12px;color:#A7F3D0">${escapeHtml(issueDate)}</div>
    </div>

    <div style="padding:26px 28px">
      ${greetingHtml}
      ${sponsorHtml}
      ${coverHtml}
      ${summaryHtml}
      <div>${contentHtml}</div>
      ${pdfCtaHtml}
    </div>

    <div style="padding:18px 28px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.6;color:#475569">
      <div style="font-weight:700;color:#0F172A">${escapeHtml(site.org_name)}</div>
      <div>${[site.address, site.ghana_post_gps ? `GhanaPostGPS: ${site.ghana_post_gps}` : '', site.email, site.phone].filter(Boolean).map(escapeHtml).join(' &middot; ')}</div>
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B">
        You are receiving this newsletter in accordance with the Ghana Data Protection Act, 2012 (Act 843) because you subscribed or opted in to TSL Sustainability communications.
        <br />
        <a href="${escapeHtml(unsubscribePageUrl)}" style="color:#0C6460;font-weight:600;text-decoration:underline">Unsubscribe in one click or manage communication preferences</a> &middot;
        <a href="${escapeHtml(siteUrl)}/newsletters" style="color:#0C6460;text-decoration:underline">Newsletter Archive</a>
      </div>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `${site.org_name} — ${editionLabel} (${issueNumber})`,
    title,
    subtitle,
    issueDate,
    '',
    recipientName ? `Dear ${recipientName},` : '',
    sponsorText,
    summary ? `Summary: ${summary}\n` : '',
    markdown || '',
    pdfUrl ? `\nDownload PDF Edition (${pdfLabel}): ${pdfUrl}` : '',
    `Read Online: ${archiveUrl}`,
    '',
    '---',
    [site.org_name, site.address, site.ghana_post_gps ? `GhanaPostGPS: ${site.ghana_post_gps}` : '', site.email, site.phone]
      .filter(Boolean)
      .join(' | '),
    `Ghana Data Protection Act, 2012 (Act 843) — One-click unsubscribe: ${unsubscribePageUrl}`,
  ]
    .filter((line) => line !== undefined && line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { subject, html, text };
}

function isSupabaseTslMediaUrl(pdfUrl: string | null | undefined): boolean {
  if (!pdfUrl) return false;
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const trimmed = pdfUrl.trim();
  if (supabaseUrl && trimmed.startsWith(`${supabaseUrl}/storage/v1/object/public/tsl-media/`)) {
    return true;
  }
  return /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/tsl-media\//i.test(
    trimmed
  );
}

async function fetchPdfAttachmentIfEligible(
  pdfUrl: string | null | undefined,
  pdfFilename: string | null | undefined,
  fallbackBaseName: string
): Promise<EmailBinaryAttachment | undefined> {
  if (!isSupabaseTslMediaUrl(pdfUrl)) return undefined;
  try {
    const resp = await fetch(pdfUrl!.trim());
    if (!resp.ok) return undefined;
    const lenHeader = Number(resp.headers.get('content-length') || 0);
    if (lenHeader > MAX_PDF_ATTACHMENT_BYTES) return undefined;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_PDF_ATTACHMENT_BYTES) return undefined;

    const rawName = (pdfFilename || `${fallbackBaseName}.pdf`).replace(/[^a-zA-Z0-9._-]/g, '-');
    const filename = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;
    return {
      filename,
      contentType: 'application/pdf',
      base64Content: buf.toString('base64'),
    };
  } catch {
    return undefined;
  }
}

function filterContactsForAudience(
  optedInContacts: ContactRow[],
  targetAudience: NewsletterTargetAudience,
  targetTags: string[] = []
): ContactRow[] {
  const normTags = targetTags.map((t) => t.trim().toLowerCase()).filter(Boolean);

  switch (targetAudience) {
    case 'all_subscribers':
      return optedInContacts;
    case 'academy_alumni':
      return optedInContacts.filter((c) => {
        const lowerTags = (c.tags ?? []).map((t) => t.toLowerCase());
        return (
          c.source === 'academy_inquiry' ||
          (c.events_attended_count ?? 0) > 0 ||
          lowerTags.some((t) =>
            ['academy', 'alumni', 'training', 'training-digest', 'ifrs-s1-s2'].includes(t)
          )
        );
      });
    case 'corporate_clients':
      return optedInContacts.filter((c) => {
        const lowerTags = (c.tags ?? []).map((t) => t.toLowerCase());
        return (
          Boolean(c.organization && c.organization.trim().length > 0) ||
          c.source === 'contact_form' ||
          c.source === 'manual_import' ||
          lowerTags.some((t) =>
            ['corporate', 'client', 'esg_advisory', 'assurance', 'advisory'].includes(t)
          )
        );
      });
    case 'event_attendees':
      return optedInContacts.filter(
        (c) => c.source === 'event_registration' || (c.events_attended_count ?? 0) > 0
      );
    case 'custom_tags':
      if (normTags.length === 0) return optedInContacts;
      return optedInContacts.filter((c) => {
        const lowerTags = (c.tags ?? []).map((t) => t.toLowerCase());
        return normTags.some((tag) => lowerTags.includes(tag));
      });
  }
}

async function loadOptedInContacts(): Promise<ContactRow[]> {
  const supabase = getAdminSupabase();
  const { data } = await supabase
    .from('contacts')
    .select('*')
    .eq('email_opt_in', true)
    .not('email', 'is', null)
    .order('id', { ascending: true })
    .limit(5000);

  return (data ?? []).filter((c) => Boolean(c.email && c.email.trim()));
}

function projectPublicIssue(row: NewsletterRow) {
  return {
    id: row.id,
    issue_number: row.issue_number,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    edition_type: row.edition_type,
    cover_image_url: row.cover_image_url,
    summary: row.summary,
    content_markdown: row.content_markdown,
    body_html: row.body_html,
    pdf_url: row.pdf_url,
    pdf_filename: row.pdf_filename,
    sponsor_partner_id: row.sponsor_partner_id,
    sponsor_snapshot: normalizeNewsletterSponsorSnapshot(row.sponsor_snapshot),
    status: row.status,
    sent_at: row.sent_at,
    published_publicly: row.published_publicly,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export interface NewsletterDispatchChunkResult {
  ok: boolean;
  done: boolean;
  issue_id: string;
  status: NewsletterIssueStatus;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  batch_sent: number;
  batch_failed: number;
  next_cursor: number;
  pdf_attached?: boolean;
  blocked_code?: string;
  blocked_reason?: string;
  error?: string;
  issue?: NewsletterRow | null;
}

/**
 * Cursor-resumable chunked newsletter distributor shared by `POST /api/newsletters`
 * (`action: 'send_issue'`) and `api/cron-jobs.ts`. Processes up to 25 opted-in
 * subscribers per invocation with unique per-recipient HMAC Act 843 unsubscribe links.
 */
export async function dispatchNewsletterIssueChunk(
  issueId: string,
  options: {
    batchSize?: number;
    resetCursor?: boolean;
    actorId?: string | null;
    actorEmail?: string | null;
  } = {}
): Promise<NewsletterDispatchChunkResult> {
  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  const { data: issue, error: loadErr } = await supabase
    .from('newsletter_issues')
    .select('*')
    .eq('id', issueId)
    .maybeSingle();

  if (loadErr || !issue) {
    return {
      ok: false,
      done: true,
      issue_id: issueId,
      status: 'draft',
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      batch_sent: 0,
      batch_failed: 0,
      next_cursor: 0,
      error: 'Newsletter issue not found.',
    };
  }

  if (issue.status === 'archived') {
    return {
      ok: false,
      done: true,
      issue_id: issue.id,
      status: issue.status,
      recipient_count: issue.recipient_count,
      sent_count: issue.sent_count,
      failed_count: issue.failed_count,
      batch_sent: 0,
      batch_failed: 0,
      next_cursor: issue.send_cursor_index,
      error: 'Archived newsletter issues cannot be sent. Duplicate this edition first.',
      issue,
    };
  }

  const [optedInContacts, site] = await Promise.all([
    loadOptedInContacts(),
    loadNewsletterSiteFooter(),
  ]);

  const audience = filterContactsForAudience(
    optedInContacts,
    issue.target_audience,
    issue.target_tags ?? []
  );
  const totalRecipients = audience.length;
  const startCursor =
    options.resetCursor || issue.status === 'draft' || issue.status === 'scheduled'
      ? 0
      : Math.max(0, issue.send_cursor_index);

  if (totalRecipients === 0) {
    const nowIso = new Date().toISOString();
    const { data: emptyUpdated } = await supabase
      .from('newsletter_issues')
      .update({
        status: 'sent',
        sent_at: issue.sent_at || nowIso,
        recipient_count: 0,
        sent_count: 0,
        failed_count: 0,
        send_cursor_index: 0,
      })
      .eq('id', issue.id)
      .select('*')
      .single();

    return {
      ok: true,
      done: true,
      issue_id: issue.id,
      status: 'sent',
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      batch_sent: 0,
      batch_failed: 0,
      next_cursor: 0,
      issue: emptyUpdated ?? issue,
    };
  }

  // Mark issue as actively sending before dispatching this chunk
  const priorSent = startCursor === 0 ? 0 : issue.sent_count;
  const priorFailed = startCursor === 0 ? 0 : issue.failed_count;

  await supabase
    .from('newsletter_issues')
    .update({
      status: 'sending',
      recipient_count: totalRecipients,
      ...(startCursor === 0 ? { sent_count: 0, failed_count: 0, send_cursor_index: 0 } : {}),
    })
    .eq('id', issue.id);

  const batchSize = Math.min(Math.max(options.batchSize ?? DEFAULT_SEND_BATCH_SIZE, 1), 25);
  const chunk = audience.slice(startCursor, startCursor + batchSize);
  const pdfAttachment = await fetchPdfAttachmentIfEligible(
    issue.pdf_url,
    issue.pdf_filename,
    issue.issue_number
  );

  let batchSent = 0;
  let batchFailed = 0;
  let processedInChunk = 0;
  let blockedCode: string | undefined;
  let blockedReason: string | undefined;

  for (const contact of chunk) {
    const recipientEmail = (contact.email || '').trim();
    if (!recipientEmail) {
      processedInChunk += 1;
      continue;
    }

    const unsubToken = createUnsubscribeToken({
      email: recipientEmail,
      phone: contact.phone,
      contactId: contact.id,
    });
    const oneClickApiUrl = `${siteUrl}/api/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
    const unsubscribePageUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

    const rendered = renderNewsletterEmailDocument({
      issue,
      site,
      siteUrl,
      recipientName: contact.full_name,
      unsubscribePageUrl,
    });

    const outcome = await sendGuardedSystemEmail({
      to: recipientEmail,
      toName: contact.full_name,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      context: `newsletter_issue:${issue.issue_number}`,
      isAdminAction: true,
      isVerifiedPaidTransaction: false,
      listUnsubscribeUrl: oneClickApiUrl,
      attachments: pdfAttachment ? [pdfAttachment] : undefined,
    });

    if (outcome.blocked) {
      blockedCode = outcome.code;
      blockedReason = outcome.error;
      break;
    }

    processedInChunk += 1;
    if (outcome.ok) batchSent += 1;
    else batchFailed += 1;
  }

  const nextCursor = startCursor + processedInChunk;
  const totalSent = priorSent + batchSent;
  const totalFailed = priorFailed + batchFailed;
  const done = !blockedCode && nextCursor >= totalRecipients;
  const nextStatus: NewsletterIssueStatus = done ? 'sent' : 'sending';
  const nowIso = new Date().toISOString();

  const { data: updatedIssue } = await supabase
    .from('newsletter_issues')
    .update({
      status: nextStatus,
      ...(done ? { sent_at: issue.sent_at || nowIso } : {}),
      recipient_count: totalRecipients,
      sent_count: totalSent,
      failed_count: totalFailed,
      send_cursor_index: nextCursor,
    })
    .eq('id', issue.id)
    .select('*')
    .single();

  await logAuditEvent({
    actorId: options.actorId ?? null,
    actorEmail: options.actorEmail ?? null,
    action: done ? 'newsletter.sent' : 'newsletter.chunk_dispatched',
    entityType: 'newsletter_issues',
    entityId: issue.id,
    summary: `Newsletter ${issue.issue_number}: batch ${batchSent} sent / ${batchFailed} failed (${nextCursor}/${totalRecipients}${blockedCode ? `, paused: ${blockedCode}` : ''})`,
    metadata: {
      issue_number: issue.issue_number,
      status: nextStatus,
      batch_sent: batchSent,
      batch_failed: batchFailed,
      sent_count: totalSent,
      failed_count: totalFailed,
      next_cursor: nextCursor,
      recipient_count: totalRecipients,
      pdf_attached: Boolean(pdfAttachment),
      ...(blockedCode ? { blocked_code: blockedCode } : {}),
    },
  });

  return {
    ok: !blockedCode,
    done,
    issue_id: issue.id,
    status: nextStatus,
    recipient_count: totalRecipients,
    sent_count: totalSent,
    failed_count: totalFailed,
    batch_sent: batchSent,
    batch_failed: batchFailed,
    next_cursor: nextCursor,
    pdf_attached: Boolean(pdfAttachment),
    ...(blockedCode ? { blocked_code: blockedCode, blocked_reason: blockedReason, error: blockedReason } : {}),
    issue: updatedIssue ?? issue,
  };
}

async function handlePublicArchive(
  params: z.infer<typeof publicArchiveQuerySchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const page = params.page ?? 1;
  const pageSize = params.page_size ?? 12;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('newsletter_issues')
    .select('*', { count: 'exact' })
    .eq('published_publicly', true)
    .in('status', ['sent', 'archived']);

  if (params.edition_type) {
    query = query.eq('edition_type', params.edition_type);
  }
  if (params.slug) {
    query = query.eq('slug', params.slug);
  }
  if (params.q) {
    const safe = escapeLikeExact(params.q);
    query = query.or(
      `title.ilike.%${safe}%,subtitle.ilike.%${safe}%,summary.ilike.%${safe}%,issue_number.ilike.%${safe}%,content_markdown.ilike.%${safe}%`
    );
  }

  if (params.sort === 'oldest') {
    query = query.order('sent_at', { ascending: true, nullsFirst: false });
  } else if (params.sort === 'title') {
    query = query.order('title', { ascending: true });
  } else {
    query = query.order('sent_at', { ascending: false, nullsFirst: false });
  }

  const { data, count, error } = await query.range(from, to);
  if (error) {
    sendJson(res, 500, { ok: false, error: 'Unable to load newsletter archive.' });
    return;
  }

  const issues = (data ?? []).map(projectPublicIssue);
  sendJson(
    res,
    200,
    {
      ok: true,
      issues,
      items: issues,
      total: count ?? issues.length,
      page,
      page_size: pageSize,
    },
    'public, max-age=60, stale-while-revalidate=300'
  );
}

async function handleListAdmin(req: VercelRequest, res: VercelResponse): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'marketing.manage',
    'marketing.view',
    'cms.edit',
    'cms.view',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const [issuesRes, optedInContacts, totalContactsRes] = await Promise.all([
    supabase
      .from('newsletter_issues')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500),
    loadOptedInContacts(),
    supabase.from('contacts').select('id', { count: 'exact', head: true }),
  ]);

  if (issuesRes.error) {
    sendJson(res, 500, { ok: false, error: issuesRes.error.message });
    return;
  }

  const tagSet = new Set<string>();
  for (const c of optedInContacts) {
    for (const t of c.tags ?? []) {
      const clean = t.trim();
      if (clean) tagSet.add(clean);
    }
  }

  const audienceCounts: Record<Exclude<NewsletterTargetAudience, 'custom_tags'>, number> = {
    all_subscribers: optedInContacts.length,
    academy_alumni: filterContactsForAudience(optedInContacts, 'academy_alumni').length,
    corporate_clients: filterContactsForAudience(optedInContacts, 'corporate_clients').length,
    event_attendees: filterContactsForAudience(optedInContacts, 'event_attendees').length,
  };

  const issues = issuesRes.data ?? [];
  sendJson(res, 200, {
    ok: true,
    issues,
    items: issues,
    audience_counts: audienceCounts,
    available_tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b)),
    total_contacts: totalContactsRes.count ?? optedInContacts.length,
    total_opted_in: optedInContacts.length,
  });
}

async function handleCreate(
  req: VercelRequest,
  payload: z.infer<typeof createIssueSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'cms.edit']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  let issueNumber = payload.issue_number?.trim() || '';
  if (!issueNumber) {
    const { data: genNum } = await supabase.rpc('generate_newsletter_issue_number');
    issueNumber =
      typeof genNum === 'string' && genNum.trim()
        ? genNum.trim()
        : `TSL-NL-${new Date().getUTCFullYear()}-${String(Date.now()).slice(-2)}`;
  }

  let slug = payload.slug?.trim() ? slugifyTitle(payload.slug) : slugifyTitle(payload.title);
  const { data: slugClash } = await supabase
    .from('newsletter_issues')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
  if (slugClash) {
    slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
  }

  const bodyHtml =
    payload.body_html?.trim() ||
    (payload.content_markdown.trim()
      ? markdownToEmailHtml(payload.content_markdown, siteUrl)
      : null);

  const scheduledFor =
    payload.scheduled_for && !Number.isNaN(Date.parse(payload.scheduled_for))
      ? new Date(payload.scheduled_for).toISOString()
      : null;

  const sponsorResolved = await resolveAndValidateSponsorInput({
    sponsor_partner_id: payload.sponsor_partner_id ?? null,
    sponsor_snapshot: payload.sponsor_snapshot ?? null,
  });
  if (!sponsorResolved.ok) {
    sendJson(res, sponsorResolved.status, { ok: false, error: sponsorResolved.error });
    return;
  }

  const { data: created, error } = await supabase
    .from('newsletter_issues')
    .insert({
      issue_number: issueNumber,
      slug,
      title: payload.title,
      subtitle: payload.subtitle?.trim() || null,
      edition_type: payload.edition_type,
      cover_image_url: normalizeUrlOrNull(payload.cover_image_url),
      summary: payload.summary?.trim() || null,
      content_markdown: payload.content_markdown,
      body_html: bodyHtml,
      pdf_url: normalizeUrlOrNull(payload.pdf_url),
      pdf_filename: payload.pdf_filename?.trim() || null,
      target_audience: payload.target_audience,
      target_tags: payload.target_tags,
      status: payload.status,
      scheduled_for: scheduledFor,
      published_publicly: payload.published_publicly,
      sponsor_partner_id: sponsorResolved.sponsor_partner_id,
      sponsor_snapshot: sponsorResolved.sponsor_snapshot as unknown as Json,
      created_by: auth.user.id,
    })
    .select('*')
    .single();

  if (error || !created) {
    sendJson(res, error?.code === '23505' ? 409 : 500, {
      ok: false,
      error:
        error?.code === '23505'
          ? 'An edition with that issue number or slug already exists.'
          : error?.message || 'Unable to create newsletter edition.',
    });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'newsletter.created',
    entityType: 'newsletter_issues',
    entityId: created.id,
    summary: `Created newsletter edition ${created.issue_number}: "${created.title}"`,
    metadata: { issue_number: created.issue_number, slug: created.slug, edition_type: created.edition_type },
  });

  sendJson(res, 201, { ok: true, issue: created });
}

async function handleUpdate(
  req: VercelRequest,
  payload: z.infer<typeof updateIssueSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'cms.edit']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  const patch: Database['public']['Tables']['newsletter_issues']['Update'] = {};
  if (payload.issue_number !== undefined) patch.issue_number = payload.issue_number.trim();
  if (payload.slug !== undefined) patch.slug = slugifyTitle(payload.slug);
  if (payload.title !== undefined) patch.title = payload.title.trim();
  if (payload.subtitle !== undefined) patch.subtitle = payload.subtitle?.trim() || null;
  if (payload.edition_type !== undefined) patch.edition_type = payload.edition_type;
  if (payload.cover_image_url !== undefined) {
    patch.cover_image_url = normalizeUrlOrNull(payload.cover_image_url);
  }
  if (payload.summary !== undefined) patch.summary = payload.summary?.trim() || null;
  if (payload.content_markdown !== undefined) {
    patch.content_markdown = payload.content_markdown;
    if (payload.body_html === undefined) {
      patch.body_html = payload.content_markdown.trim()
        ? markdownToEmailHtml(payload.content_markdown, siteUrl)
        : null;
    }
  }
  if (payload.body_html !== undefined) patch.body_html = payload.body_html?.trim() || null;
  if (payload.pdf_url !== undefined) patch.pdf_url = normalizeUrlOrNull(payload.pdf_url);
  if (payload.pdf_filename !== undefined) patch.pdf_filename = payload.pdf_filename?.trim() || null;
  if (payload.target_audience !== undefined) patch.target_audience = payload.target_audience;
  if (payload.target_tags !== undefined) patch.target_tags = payload.target_tags;
  if (payload.status !== undefined) patch.status = payload.status;
  if (payload.scheduled_for !== undefined) {
    patch.scheduled_for =
      payload.scheduled_for && !Number.isNaN(Date.parse(payload.scheduled_for))
        ? new Date(payload.scheduled_for).toISOString()
        : null;
  }
  if (payload.published_publicly !== undefined) {
    patch.published_publicly = payload.published_publicly;
  }
  if (payload.sponsor_partner_id !== undefined || payload.sponsor_snapshot !== undefined) {
    const sponsorResolved = await resolveAndValidateSponsorInput({
      sponsor_partner_id: payload.sponsor_partner_id ?? null,
      sponsor_snapshot: payload.sponsor_snapshot ?? null,
    });
    if (!sponsorResolved.ok) {
      sendJson(res, sponsorResolved.status, { ok: false, error: sponsorResolved.error });
      return;
    }
    patch.sponsor_partner_id = sponsorResolved.sponsor_partner_id;
    patch.sponsor_snapshot = sponsorResolved.sponsor_snapshot as unknown as Json;
  }

  if (Object.keys(patch).length === 0) {
    sendJson(res, 400, { ok: false, error: 'No fields provided to update.' });
    return;
  }

  const { data: updated, error } = await supabase
    .from('newsletter_issues')
    .update(patch)
    .eq('id', payload.id)
    .select('*')
    .maybeSingle();

  if (error) {
    sendJson(res, error.code === '23505' ? 409 : 500, {
      ok: false,
      error:
        error.code === '23505'
          ? 'Issue number or slug conflicts with another newsletter edition.'
          : error.message,
    });
    return;
  }
  if (!updated) {
    sendJson(res, 404, { ok: false, error: 'Newsletter edition not found.' });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'newsletter.updated',
    entityType: 'newsletter_issues',
    entityId: updated.id,
    summary: `Updated newsletter edition ${updated.issue_number}: "${updated.title}"`,
    metadata: { changed_fields: Object.keys(patch) },
  });

  sendJson(res, 200, { ok: true, issue: updated });
}

async function handleDelete(
  req: VercelRequest,
  payload: z.infer<typeof deleteIssueSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'cms.edit']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: existing } = await supabase
    .from('newsletter_issues')
    .select('id, issue_number, title')
    .eq('id', payload.id)
    .maybeSingle();

  if (!existing) {
    sendJson(res, 404, { ok: false, error: 'Newsletter edition not found.' });
    return;
  }

  const { error } = await supabase.from('newsletter_issues').delete().eq('id', payload.id);
  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'newsletter.deleted',
    entityType: 'newsletter_issues',
    entityId: existing.id,
    summary: `Deleted newsletter edition ${existing.issue_number}: "${existing.title}"`,
  });

  sendJson(res, 200, { ok: true, deleted_id: existing.id });
}

async function handleDuplicate(
  req: VercelRequest,
  payload: z.infer<typeof duplicateIssueSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'cms.edit']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: orig, error: loadErr } = await supabase
    .from('newsletter_issues')
    .select('*')
    .eq('id', payload.id)
    .maybeSingle();

  if (loadErr || !orig) {
    sendJson(res, 404, { ok: false, error: 'Newsletter edition not found.' });
    return;
  }

  const { data: genNum } = await supabase.rpc('generate_newsletter_issue_number');
  const nextIssueNum =
    typeof genNum === 'string' && genNum.trim()
      ? genNum.trim()
      : `TSL-NL-${new Date().getUTCFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const nextSlug = `${orig.slug.slice(0, 64)}-copy-${crypto.randomBytes(2).toString('hex')}`;

  const { data: copy, error: insErr } = await supabase
    .from('newsletter_issues')
    .insert({
      issue_number: nextIssueNum,
      slug: nextSlug,
      title: `${orig.title} (Copy)`,
      subtitle: orig.subtitle,
      edition_type: orig.edition_type,
      cover_image_url: orig.cover_image_url,
      summary: orig.summary,
      content_markdown: orig.content_markdown,
      body_html: orig.body_html,
      pdf_url: orig.pdf_url,
      pdf_filename: orig.pdf_filename,
      sponsor_partner_id: orig.sponsor_partner_id,
      sponsor_snapshot: orig.sponsor_snapshot,
      target_audience: orig.target_audience,
      target_tags: orig.target_tags,
      status: 'draft',
      scheduled_for: null,
      sent_at: null,
      published_publicly: false,
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      send_cursor_index: 0,
      created_by: auth.user.id,
    })
    .select('*')
    .single();

  if (insErr || !copy) {
    sendJson(res, 500, { ok: false, error: insErr?.message || 'Unable to duplicate edition.' });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'newsletter.duplicated',
    entityType: 'newsletter_issues',
    entityId: copy.id,
    summary: `Duplicated ${orig.issue_number} -> ${copy.issue_number}`,
    metadata: { source_id: orig.id, new_issue_number: copy.issue_number },
  });

  sendJson(res, 201, { ok: true, issue: copy });
}

async function resolvePreviewOrTestInput(
  payload: z.infer<typeof previewHtmlSchema> | z.infer<typeof sendTestSchema>
): Promise<
  | { ok: true; input: NewsletterRenderInput }
  | { ok: false; status: number; error: string }
> {
  const issueId = payload.issue_id || payload.id;
  let base: NewsletterRenderInput = {};

  if (issueId) {
    const supabase = getAdminSupabase();
    const { data } = await supabase
      .from('newsletter_issues')
      .select('*')
      .eq('id', issueId)
      .maybeSingle();
    if (!data) return { ok: false, status: 404, error: 'Newsletter edition not found.' };
    base = data;
  }

  let sponsorPatch: Partial<NewsletterRenderInput> = {};
  if (payload.sponsor_partner_id !== undefined || payload.sponsor_snapshot !== undefined) {
    const sponsorResolved = await resolveAndValidateSponsorInput({
      sponsor_partner_id: payload.sponsor_partner_id ?? null,
      sponsor_snapshot: payload.sponsor_snapshot ?? null,
    });
    if (!sponsorResolved.ok) {
      return { ok: false, status: sponsorResolved.status, error: sponsorResolved.error };
    }
    sponsorPatch = {
      sponsor_partner_id: sponsorResolved.sponsor_partner_id,
      sponsor_snapshot: sponsorResolved.sponsor_snapshot,
    };
  }

  return {
    ok: true,
    input: {
      ...base,
      ...(payload.issue_number !== undefined ? { issue_number: payload.issue_number } : {}),
      ...(payload.slug !== undefined ? { slug: payload.slug } : {}),
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.subtitle !== undefined ? { subtitle: payload.subtitle } : {}),
      ...(payload.edition_type !== undefined ? { edition_type: payload.edition_type } : {}),
      ...(payload.cover_image_url !== undefined ? { cover_image_url: payload.cover_image_url } : {}),
      ...(payload.summary !== undefined ? { summary: payload.summary } : {}),
      ...(payload.content_markdown !== undefined ? { content_markdown: payload.content_markdown } : {}),
      ...(payload.body_html !== undefined ? { body_html: payload.body_html } : {}),
      ...(payload.pdf_url !== undefined ? { pdf_url: payload.pdf_url } : {}),
      ...(payload.pdf_filename !== undefined ? { pdf_filename: payload.pdf_filename } : {}),
      ...('sent_at' in payload && payload.sent_at !== undefined ? { sent_at: payload.sent_at } : {}),
      ...sponsorPatch,
    },
  };
}

async function handlePreviewHtml(
  req: VercelRequest,
  payload: z.infer<typeof previewHtmlSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'marketing.manage',
    'marketing.view',
    'cms.edit',
    'cms.view',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const resolved = await resolvePreviewOrTestInput(payload);
  if (!resolved.ok) {
    sendJson(res, resolved.status, { ok: false, error: resolved.error });
    return;
  }
  const issueInput = resolved.input;

  const siteUrl = getSiteUrl();
  const site = await loadNewsletterSiteFooter();
  const rendered = renderNewsletterEmailDocument({
    issue: issueInput,
    site,
    siteUrl,
    recipientName: auth.user.full_name || 'Colleague',
    unsubscribePageUrl: `${siteUrl}/unsubscribe`,
  });

  sendJson(res, 200, {
    ok: true,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
  });
}

async function handleSendTest(
  req: VercelRequest,
  payload: z.infer<typeof sendTestSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'cms.edit']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const resolved = await resolvePreviewOrTestInput(payload);
  if (!resolved.ok) {
    sendJson(res, resolved.status, { ok: false, error: resolved.error });
    return;
  }
  const issueInput = resolved.input;

  const siteUrl = getSiteUrl();
  const site = await loadNewsletterSiteFooter();
  const unsubToken = createUnsubscribeToken({ email: payload.recipient_email });
  const unsubscribePageUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
  const oneClickApiUrl = `${siteUrl}/api/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

  const rendered = renderNewsletterEmailDocument({
    issue: issueInput,
    site,
    siteUrl,
    recipientName: auth.user.full_name || 'TSL Reviewer',
    unsubscribePageUrl,
  });

  const pdfAttachment = await fetchPdfAttachmentIfEligible(
    issueInput.pdf_url,
    issueInput.pdf_filename,
    issueInput.issue_number || 'tsl-newsletter'
  );

  const testSubject = rendered.subject.startsWith('[TEST]')
    ? rendered.subject
    : `[TEST] ${rendered.subject}`;

  const delivery = await sendGuardedSystemEmail({
    to: payload.recipient_email,
    toName: auth.user.full_name,
    subject: testSubject,
    html: rendered.html,
    text: rendered.text,
    context: `newsletter_test:${issueInput.issue_number || 'draft'}`,
    isAdminAction: true,
    isVerifiedPaidTransaction: false,
    listUnsubscribeUrl: oneClickApiUrl,
    attachments: pdfAttachment ? [pdfAttachment] : undefined,
  });

  if (delivery.blocked) {
    sendJson(res, 403, {
      ok: false,
      code: delivery.code,
      error: delivery.error || 'Outbound email dispatch is currently paused.',
    });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'newsletter.test_sent',
    entityType: 'newsletter_issues',
    entityId: payload.issue_id || payload.id || null,
    summary: `Sent test newsletter "${testSubject}" to ${payload.recipient_email} (${delivery.ok ? 'sent' : 'failed'})`,
    metadata: {
      recipient: payload.recipient_email,
      pdf_attached: Boolean(pdfAttachment),
      provider_key: delivery.providerKey ?? null,
    },
  });

  sendJson(res, delivery.ok ? 200 : 502, {
    ok: delivery.ok,
    recipient: payload.recipient_email,
    subject: testSubject,
    pdf_attached: Boolean(pdfAttachment),
    ...(delivery.error ? { error: delivery.error } : {}),
  });
}

async function handleSendIssue(
  req: VercelRequest,
  payload: z.infer<typeof sendIssueSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'cms.edit']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const issueId = (payload.issue_id || payload.id)!;
  const result = await dispatchNewsletterIssueChunk(issueId, {
    batchSize: payload.batch_size,
    resetCursor: payload.reset_cursor,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
  });

  if (result.error === 'Newsletter issue not found.') {
    sendJson(res, 404, result);
    return;
  }
  if (result.blocked_code) {
    sendJson(res, 403, result);
    return;
  }
  if (!result.ok) {
    sendJson(res, 400, result);
    return;
  }

  sendJson(res, 200, result);
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  try {
    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'public_archive';
      if (action !== 'public_archive') {
        sendJson(res, 400, { ok: false, error: `Unsupported GET action: ${action}` });
        return;
      }
      const editionRaw = getQueryParam(req, 'edition_type');
      const sortRaw = getQueryParam(req, 'sort');
      const parsed = publicArchiveQuerySchema.safeParse({
        action: 'public_archive',
        q: getQueryParam(req, 'q') || undefined,
        edition_type: editionRaw || undefined,
        slug: getQueryParam(req, 'slug') || undefined,
        sort: sortRaw || undefined,
        page: Number(getQueryParam(req, 'page') || 1) || 1,
        page_size: Number(getQueryParam(req, 'page_size') || 12) || 12,
      });
      if (!parsed.success) {
        sendJson(res, 400, {
          ok: false,
          error: parsed.error.issues[0]?.message || 'Invalid archive query parameters.',
        });
        return;
      }
      await handlePublicArchive(parsed.data, res);
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
      return;
    }

    const parsed = parseBody(req, newsletterPostSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, {
        ok: false,
        error: parsed.error,
        issues: parsed.issues,
      });
      return;
    }

    switch (parsed.data.action) {
      case 'public_archive':
        await handlePublicArchive(parsed.data, res);
        return;
      case 'list':
        await handleListAdmin(req, res);
        return;
      case 'create':
        await handleCreate(req, parsed.data, res);
        return;
      case 'update':
        await handleUpdate(req, parsed.data, res);
        return;
      case 'delete':
        await handleDelete(req, parsed.data, res);
        return;
      case 'duplicate':
        await handleDuplicate(req, parsed.data, res);
        return;
      case 'preview_html':
        await handlePreviewHtml(req, parsed.data, res);
        return;
      case 'send_test':
        await handleSendTest(req, parsed.data, res);
        return;
      case 'send_issue':
        await handleSendIssue(req, parsed.data, res);
        return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Newsletter service error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

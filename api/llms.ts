import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  normalizeGhanaPostGps,
  parseContactDisplayConfig,
} from '../src/lib/ghanaPostGps';
import { loadPublicStaffDirectory } from './_lib/staffDirectory';
import {
  applyCors,
  asStringArray,
  formatMoney,
  getAdminSupabase,
  getQueryParam,
  getSiteUrl,
  sendMarkdown,
} from './_lib/supabase';

function formatDateRange(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime())) return start;
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'Africa/Accra',
  };
  const sText = s.toLocaleDateString('en-GB', opts);
  if (Number.isNaN(e.getTime()) || s.toDateString() === e.toDateString()) {
    return sText;
  }
  return `${sText} – ${e.toLocaleDateString('en-GB', opts)}`;
}

function describeEventPaymentMode(ev: {
  require_payment?: boolean;
  online_payment_enabled?: boolean;
  allowed_payment_providers?: string[] | null;
}): string {
  if (ev.require_payment === false) return 'Complimentary / Free Registration (No Payment Required)';
  if (ev.online_payment_enabled === false) return 'Corporate Invoice / Bank Transfer Only';
  if (Array.isArray(ev.allowed_payment_providers) && ev.allowed_payment_providers.length > 0) {
    return `Online Payment & Invoice (${ev.allowed_payment_providers.join(', ')})`;
  }
  return 'Online Payment (Paystack / Card / Mobile Money) & Corporate Invoice';
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, HEAD, OPTIONS' })) return;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).end();
    return;
  }

  const mode = getQueryParam(req, 'mode').toLowerCase() === 'full' ? 'full' : 'summary';
  const siteUrl = getSiteUrl();

  try {
    const supabase = getAdminSupabase();

    const [
      settingsRes,
      staffDirectory,
      servicesRes,
      programsRes,
      eventsRes,
      newsRes,
      newslettersRes,
      galleryRes,
      careersRes,
    ] = await Promise.all([
      supabase.from('site_settings').select('*').limit(1).maybeSingle(),
      loadPublicStaffDirectory(supabase),
      supabase
        .from('services')
        .select('*')
        .eq('is_published', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('academy_programs')
        .select('*')
        .eq('is_published', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('events')
        .select('*')
        .in('status', ['registration_open', 'published', 'sold_out', 'completed'])
        .order('start_date', { ascending: true }),
      supabase
        .from('news_articles')
        .select('*')
        .eq('is_published', true)
        .order('published_at', { ascending: false })
        .limit(mode === 'full' ? 25 : 8),
      supabase
        .from('newsletter_issues')
        .select('issue_number, slug, title, subtitle, edition_type, summary, content_markdown, pdf_url, sent_at')
        .eq('published_publicly', true)
        .in('status', ['sent', 'archived'])
        .order('sent_at', { ascending: false })
        .limit(mode === 'full' ? 25 : 8),
      supabase
        .from('gallery_albums')
        .select('slug, title, description, location, event_date')
        .eq('is_published', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('career_openings')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false }),
    ]);

    const settings = settingsRes.data;
    const orgName = settings?.org_name || 'TSL Sustainability';
    const tagline =
      settings?.tagline ||
      "Tomorrow's Prosperity, Today's Responsibility — ESG Advisory, IFRS S1 & S2 Sustainability Reporting, Climate Risk, GHG Accounting & TSL Academy Executive Training in Ghana and Africa.";

    const contactConfig = parseContactDisplayConfig(settings?.contact_display_config);
    const primaryEmail = (
      settings ? settings.primary_email ?? '' : 'info@tslsustainability.com'
    ).trim();
    const supportPhone = (settings ? settings.support_phone ?? '' : '+233 244 641 447').trim();
    const secondaryPhone = (
      settings ? settings.secondary_phone ?? '' : '+233 (0) 302 720 629'
    ).trim();
    const tertiaryPhone = (
      settings ? settings.tertiary_phone ?? '' : '+233 (0) 53 506 5476'
    ).trim();
    const officeAddress = (
      settings
        ? settings.address ?? ''
        : 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana'
    ).trim();
    const ghanaPostGps = normalizeGhanaPostGps(settings?.ghana_post_gps);

    const lines: string[] = [];

    lines.push(`# ${orgName} & TSL Academy`);
    lines.push('');
    lines.push(`> ${tagline}`);
    lines.push('');
    lines.push(`- Canonical Website: ${siteUrl}`);
    if (contactConfig.show_email && primaryEmail) {
      lines.push(`- Primary Email: ${primaryEmail}`);
    }
    if (contactConfig.show_support_phone && supportPhone) {
      lines.push(`- Primary Phone: ${supportPhone}`);
    }
    if (contactConfig.show_secondary_phone && secondaryPhone) {
      lines.push(`- Secondary Phone: ${secondaryPhone}`);
    }
    if (contactConfig.show_tertiary_phone && tertiaryPhone) {
      lines.push(`- Tertiary Phone: ${tertiaryPhone}`);
    }
    if (contactConfig.show_address && officeAddress) {
      lines.push(`- Office Address: ${officeAddress}`);
    }
    if (contactConfig.show_ghana_post_gps && ghanaPostGps) {
      lines.push(`- Ghana Post GPS Digital Address: ${ghanaPostGps}`);
    }
    lines.push(`- Certificate Verification: ${siteUrl}/verify`);
    lines.push(`- Updated: ${new Date().toISOString()}`);
    lines.push('');

    lines.push('## AI Agent & Machine-Readable Endpoints');
    lines.push('');
    lines.push(`- [Robots & Crawler Policy](${siteUrl}/robots.txt): Dynamic admin-configured crawler rules`);
    lines.push(`- [LLMs Summary](${siteUrl}/llms.txt): Concise machine-readable index`);
    lines.push(`- [LLMs Full Reference](${siteUrl}/llms-full.txt): Complete structured Markdown catalog`);
    lines.push(`- [MCP Manifest](${siteUrl}/.well-known/mcp.json): Public Model Context Protocol discovery`);
    lines.push(`- [Agent Card](${siteUrl}/.well-known/agent.json): A2A / autonomous agent capability card`);
    lines.push(`- [MCP Server Endpoint](${siteUrl}/api/mcp): Streamable HTTP JSON-RPC 2.0 MCP server`);
    lines.push(`- [UCP Discovery](${siteUrl}/.well-known/ucp.json): Universal Commerce Protocol manifest`);
    lines.push(`- [UCP Live Catalog](${siteUrl}/api/ucp/catalog): Live JSON catalog of workshops, academy courses, services & checkout providers`);
    lines.push(`- [XML Sitemap](${siteUrl}/sitemap.xml): Canonical dynamic page index`);
    lines.push(`- [Live Event Calendar (.ics)](${siteUrl}/calendar.ics): RFC 5545 subscribable workshop schedule`);
    lines.push(`- Markdown Negotiation: Send \`Accept: text/markdown\` to any public URL on \`${siteUrl}\` for live Markdown rendering.`);
    lines.push('');

    // Leadership & Staff Directory
    lines.push('## Leadership & Staff Directory');
    lines.push('');
    if (staffDirectory.length === 0) {
      lines.push(`- [About TSL Sustainability & Partners](${siteUrl}/about): Leadership and team profiles`);
    } else {
      for (const member of staffDirectory) {
        const dept = member.department ? ` (${member.department})` : '';
        const contact = member.public_email ? ` · Contact: ${member.public_email}` : '';
        lines.push(`- **${member.name}** — ${member.role}${dept}${contact}`);
        if (member.bio) {
          lines.push(`  - Profile: ${mode === 'full' ? member.bio : member.bio.slice(0, 260)}`);
        }
      }
    }
    lines.push(`- [About TSL Sustainability & Partners](${siteUrl}/about): Institutional background, leadership profiles, and partner network`);
    lines.push('');

    // Services
    const services = servicesRes.data ?? [];
    lines.push('## ESG & Sustainability Advisory Services');
    lines.push('');
    if (services.length === 0) {
      lines.push(`- [ESG & Sustainability Advisory Services](${siteUrl}/services): Explore all advisory practices`);
    } else {
      for (const svc of services) {
        const url = `${siteUrl}/services/${svc.slug}`;
        const meta = [svc.category, svc.standard_framework].filter(Boolean).join(' · ');
        lines.push(`- [${svc.title}](${url})${meta ? ` (${meta})` : ''}: ${svc.summary || 'Sustainability advisory service.'}`);
        if (mode === 'full') {
          if (svc.description) lines.push(`  - Overview: ${svc.description}`);
          if (svc.target_audience) lines.push(`  - Target Audience: ${svc.target_audience}`);
          const deliverables = asStringArray(svc.deliverables);
          if (deliverables.length > 0) {
            lines.push(`  - Key Deliverables: ${deliverables.join('; ')}`);
          }
        }
      }
    }
    lines.push('');

    // TSL Academy Programs
    const programs = programsRes.data ?? [];
    lines.push('## TSL Academy — Executive Training & IFRS S1/S2 Programmes');
    lines.push('');
    if (programs.length === 0) {
      lines.push(`- [TSL Academy Programmes](${siteUrl}/academy): Executive training and IFRS S1/S2 programmes`);
    } else {
      for (const prog of programs) {
        const url = `${siteUrl}/academy/${prog.slug}`;
        const feeText =
          prog.standard_fee != null
            ? formatMoney(prog.standard_fee, prog.currency)
            : 'Custom / Request Quote';
        lines.push(
          `- [${prog.title}](${url})${prog.code ? ` [${prog.code}]` : ''} — ${prog.delivery_mode} · ${prog.duration_label || 'Executive Format'} · Standard Fee: ${feeText}${prog.cpd_credits ? ` · CPD: ${prog.cpd_credits}` : ''}`
        );
        if (prog.summary) lines.push(`  - Summary: ${prog.summary}`);
        if (mode === 'full') {
          if (prog.overview) lines.push(`  - Overview: ${prog.overview}`);
          if (prog.target_audience) lines.push(`  - Who Should Attend: ${prog.target_audience}`);
          const outcomes = asStringArray(prog.learning_outcomes);
          if (outcomes.length > 0) {
            lines.push(`  - Learning Outcomes: ${outcomes.join('; ')}`);
          }
          const curriculum = asStringArray(prog.curriculum);
          if (curriculum.length > 0) {
            lines.push(`  - Curriculum Modules: ${curriculum.join('; ')}`);
          }
        }
      }
    }
    lines.push('');

    // Events & Pricing Tiers (including per-event payment configuration)
    const events = eventsRes.data ?? [];
    lines.push('## Upcoming Workshops, Cohorts & Events');
    lines.push('');
    if (events.length === 0) {
      lines.push(`- [Upcoming Workshops & Events](${siteUrl}/events): Check upcoming dates and registrations`);
    } else {
      for (const ev of events) {
        const url = `${siteUrl}/events/${ev.slug}`;
        const paymentMode = describeEventPaymentMode(ev);
        const regular =
          ev.require_payment === false
            ? 'Complimentary (Free)'
            : formatMoney(ev.regular_price, ev.currency);
        const earlyBird =
          ev.require_payment !== false && ev.early_bird_price != null
            ? ` | Early-Bird/Seasonal: ${formatMoney(ev.early_bird_price, ev.currency)}${ev.early_bird_deadline ? ` (by ${new Date(ev.early_bird_deadline).toLocaleDateString('en-GB', { timeZone: 'Africa/Accra' })})` : ''}`
            : '';
        const groupTier =
          ev.require_payment !== false && ev.group_discount_percent > 0
            ? ` | Group Discount: ${ev.group_discount_percent}% off for ${ev.group_discount_min_qty}+ delegates`
            : '';
        const seats =
          ev.capacity != null
            ? ` | Seats Remaining: ${Math.max(ev.capacity - ev.registered_count, 0)}/${ev.capacity}`
            : '';

        lines.push(
          `- [${ev.title}](${url}) [${ev.status}] — ${formatDateRange(ev.start_date, ev.end_date)} · ${ev.location_name || ev.delivery_mode}`
        );
        lines.push(`  - Pricing: Regular ${regular}${earlyBird}${groupTier}${seats}`);
        lines.push(`  - Payment Mode: ${paymentMode}`);
        if (ev.summary) lines.push(`  - Summary: ${ev.summary}`);

        if (mode === 'full') {
          if (ev.description) lines.push(`  - Details: ${ev.description}`);
          if (ev.location_address) lines.push(`  - Venue Address: ${ev.location_address}`);
          if (ev.registration_deadline) {
            lines.push(`  - Registration Deadline: ${ev.registration_deadline}`);
          }
          if (ev.payment_instructions) {
            lines.push(`  - Payment Instructions: ${ev.payment_instructions}`);
          }
          const inclusions = asStringArray(ev.inclusions);
          if (inclusions.length > 0) {
            lines.push(`  - Inclusions: ${inclusions.join('; ')}`);
          }
          if (ev.contact_email) {
            lines.push(`  - Coordinator Contact: ${ev.contact_email}`);
          }
        }
      }
    }
    lines.push('');

    // Insights / News
    const articles = newsRes.data ?? [];
    if (articles.length > 0) {
      lines.push('## Insights, Regulatory Updates & News');
      lines.push('');
      for (const art of articles) {
        const url = `${siteUrl}/insights/${art.slug}`;
        lines.push(
          `- [${art.title}](${url})${art.category ? ` (${art.category})` : ''}: ${art.excerpt || ''}`
        );
        if (mode === 'full' && art.body) {
          lines.push(`  - Excerpt/Content: ${art.body.slice(0, 1200)}${art.body.length > 1200 ? '…' : ''}`);
        }
      }
      lines.push('');
    }

    // Company Newsletters
    const newsletters = newslettersRes.data ?? [];
    lines.push('## Company Newsletters & Technical Briefings');
    lines.push('');
    lines.push(`- [Newsletter Archive](${siteUrl}/newsletters): Published TSL Sustainability briefings, regulatory alerts, and TSL Academy digests`);
    for (const issue of newsletters) {
      const url = `${siteUrl}/newsletters?issue=${encodeURIComponent(issue.slug)}`;
      lines.push(
        `- [${issue.issue_number} — ${issue.title}](${url}) (${issue.edition_type}): ${issue.summary || issue.subtitle || ''}`
      );
      if (mode === 'full') {
        if (issue.pdf_url) lines.push(`  - PDF Edition: ${issue.pdf_url}`);
        if (issue.content_markdown) {
          lines.push(
            `  - Excerpt: ${issue.content_markdown.slice(0, 1200)}${issue.content_markdown.length > 1200 ? '…' : ''}`
          );
        }
      }
    }
    lines.push('');

    // Gallery Albums
    const albums = galleryRes.data ?? [];
    if (albums.length > 0) {
      lines.push('## Summit & Workshop Photo Galleries');
      lines.push('');
      for (const album of albums) {
        const url = `${siteUrl}/gallery/${album.slug}`;
        const meta = [album.location, album.event_date].filter(Boolean).join(' · ');
        lines.push(
          `- [${album.title}](${url})${meta ? ` (${meta})` : ''}: ${album.description || 'Event photo album.'}`
        );
      }
      lines.push('');
    }

    // Careers
    const careers = careersRes.data ?? [];
    lines.push('## Careers at TSL Sustainability');
    lines.push('');
    if (careers.length === 0) {
      lines.push(`- [Careers at TSL Sustainability](${siteUrl}/careers): Current opportunities and speculative applications`);
    } else {
      for (const role of careers) {
        const url = `${siteUrl}/careers/${role.slug}`;
        lines.push(
          `- [${role.title}](${url}) — ${[role.department, role.location, role.employment_type].filter(Boolean).join(' · ')}${role.deadline ? ` (Deadline: ${role.deadline})` : ''}`
        );
        if (mode === 'full' && role.summary) {
          lines.push(`  - Summary: ${role.summary}`);
        }
      }
    }
    lines.push('');

    lines.push('## Verification & Contact');
    lines.push('');
    lines.push(`- [Certificate Verification Portal](${siteUrl}/verify): Check any TSL Academy certificate online by verification code`);
    lines.push(`- [Delegate Pass, Invoices & Receipts](${siteUrl}/my-pass): Access event passes, download GRA-compliant invoices, and check payment status`);
    lines.push(`- [Contact & Advisory Proposals](${siteUrl}/contact): Request ESG advisory, IFRS S1/S2 readiness, or in-house training`);

    sendMarkdown(res, 200, lines.join('\n') + '\n');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate llms.txt';
    sendMarkdown(
      res,
      500,
      `# TSL Sustainability\n\nTemporary data loading issue: ${message}\nWebsite: ${siteUrl}\n`,
      'no-store'
    );
  }
}

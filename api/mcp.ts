import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  normalizeGhanaPostGps,
  parseContactDisplayConfig,
} from '../src/lib/ghanaPostGps';
import { enforcePersistentRateLimit } from './_lib/antiAbuse';
import { loadPublicStaffDirectory } from './_lib/staffDirectory';
import {
  applyCors,
  assertBodyWithinLimit,
  getAdminSupabase,
  getQueryParam,
  getSiteUrl,
  sendJson,
} from './_lib/supabase';

const MAX_MCP_BATCH_SIZE = 10;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MCP_PROTOCOL_VERSION = '2025-03-26';
const SERVER_INFO = {
  name: 'tsl-sustainability-mcp',
  version: '1.0.0',
  title: 'TSL Sustainability & TSL Academy Public MCP Server',
};

interface McpToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
    idempotentHint?: boolean;
    destructiveHint?: boolean;
    openWorldHint?: boolean;
  };
}

const MCP_TOOLS: McpToolSpec[] = [
  {
    name: 'get_organization_profile',
    description:
      'Return TSL Sustainability and TSL Academy official organization profile, Accra office contact details, tagline, navigation, and discovery URLs.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'list_leadership_and_staff',
    description:
      'Return the live public TSL Sustainability leadership team and staff directory (names, roles, departments, institutional bios, and WebP portraits, without private PII).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'list_services',
    description:
      'List published TSL Sustainability ESG advisory, IFRS S1 & S2 reporting, climate risk, GHG accounting, and sustainability assurance readiness services.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Optional category filter.' },
        featured_only: { type: 'boolean', description: 'Return only featured services.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'list_academy_programs',
    description:
      'List published TSL Academy executive training programmes, IFRS S1/S2 workshops, delivery modes, durations, CPD credits, and standard fees.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Optional programme category filter.' },
        delivery_mode: {
          type: 'string',
          enum: ['in_person', 'virtual', 'hybrid'],
          description: 'Optional delivery mode filter.',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'list_events',
    description:
      'List published TSL Sustainability and TSL Academy workshops, cohorts, and events including schedules, venues, remaining seats, regular fees, early-bird rates, and group discounts.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['published', 'registration_open', 'sold_out', 'completed'],
          description: 'Optional event status filter.',
        },
        upcoming_only: {
          type: 'boolean',
          description: 'If true, only return events ending today or in the future.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Maximum number of events (default 20).',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'get_event_details',
    description:
      'Get full details for a specific event by slug or UUID, including agenda, speakers, inclusions, pricing tiers, group discounts, seat availability, and registration link.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Event slug (e.g. "ifrs-s1-s2-preparers-workshop").' },
        event_id: { type: 'string', description: 'Optional event UUID if slug is not provided.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'search_tsl_content',
    description:
      'Run hybrid PostgreSQL full-text + trigram fuzzy search across all 10 published scopes: TSL services, TSL Academy programmes, events, insights articles, partners and media outlets, leadership team, gallery, company newsletters, careers, and website sections.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query text.' },
        max_results: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Maximum results to return (default 10).',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'verify_certificate',
    description:
      'Verify the authenticity and validity status of an issued TSL Academy certificate by its unique certificate code.',
    inputSchema: {
      type: 'object',
      properties: {
        certificate_code: {
          type: 'string',
          description: 'Certificate verification code printed on the certificate or QR payload.',
        },
      },
      required: ['certificate_code'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'submit_inquiry',
    description:
      'Submit a validated consultation, ESG advisory, IFRS S1/S2 training, or callback inquiry directly to TSL Sustainability.',
    inputSchema: {
      type: 'object',
      properties: {
        full_name: { type: 'string', description: 'Full name of the requester.' },
        email: { type: 'string', description: 'Valid email address.' },
        phone: { type: 'string', description: 'Optional telephone or WhatsApp number.' },
        organization: { type: 'string', description: 'Optional organization or institution name.' },
        inquiry_type: {
          type: 'string',
          enum: [
            'general',
            'academy_training',
            'esg_advisory',
            'assurance',
            'event_sponsorship',
            'callback',
          ],
          description: 'Inquiry category (default: general).',
        },
        subject: { type: 'string', description: 'Short subject line.' },
        message: { type: 'string', description: 'Inquiry message (minimum 10 characters).' },
      },
      required: ['full_name', 'email', 'message'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
];

const MCP_RESOURCES = [
  {
    uri: 'tsl://organization/profile',
    name: 'TSL Sustainability Organization Profile',
    description: 'Live site settings, contact info, office address, and brand metadata.',
    mimeType: 'application/json',
  },
  {
    uri: 'tsl://organization/leadership-and-staff',
    name: 'TSL Sustainability Leadership & Staff Directory',
    description: 'Live public executive leadership and team directory from About CMS and staff profiles.',
    mimeType: 'application/json',
  },
  {
    uri: 'tsl://catalog/services',
    name: 'Published ESG & Sustainability Services',
    description: 'All published TSL Sustainability advisory practices and deliverables.',
    mimeType: 'application/json',
  },
  {
    uri: 'tsl://catalog/academy-programs',
    name: 'TSL Academy Executive Programmes',
    description: 'Published IFRS S1/S2, GHG accounting, and ESG executive courses.',
    mimeType: 'application/json',
  },
  {
    uri: 'tsl://catalog/events',
    name: 'TSL Workshops & Events Schedule',
    description: 'Published cohorts, schedules, seat counts, and regular/early-bird/group pricing.',
    mimeType: 'application/json',
  },
  {
    uri: 'tsl://catalog/newsletters',
    name: 'TSL Company Newsletters Archive',
    description: 'Publicly published TSL Sustainability newsletters, regulatory alerts, and Academy digests.',
    mimeType: 'application/json',
  },
];

const submitInquirySchema = z.object({
  full_name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional(),
  organization: z.string().trim().max(180).optional(),
  inquiry_type: z
    .enum([
      'general',
      'academy_training',
      'esg_advisory',
      'assurance',
      'event_sponsorship',
      'callback',
    ])
    .default('general'),
  subject: z.string().trim().max(200).optional(),
  message: z.string().trim().min(10).max(4000),
});

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function buildMcpManifest(siteUrl: string) {
  return {
    schema_version: '1.0',
    protocol_version: MCP_PROTOCOL_VERSION,
    name: SERVER_INFO.name,
    display_name: SERVER_INFO.title,
    description:
      'Public Model Context Protocol (MCP) server for TSL Sustainability and TSL Academy in Ghana. Query ESG advisory practices, IFRS S1 & S2 training programmes, live workshop seats & pricing, verify issued certificates, and submit consultation inquiries.',
    endpoint: `${siteUrl}/api/mcp`,
    transport: 'streamable-http',
    authentication: { type: 'none' },
    capabilities: {
      tools: true,
      resources: true,
      prompts: false,
    },
    tools: MCP_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      read_only: Boolean(t.annotations?.readOnlyHint),
    })),
    resources: MCP_RESOURCES,
    links: {
      website: siteUrl,
      llms_txt: `${siteUrl}/llms.txt`,
      llms_full_txt: `${siteUrl}/llms-full.txt`,
      agent_card: `${siteUrl}/.well-known/agent.json`,
      ucp_discovery: `${siteUrl}/.well-known/ucp.json`,
      ucp_catalog: `${siteUrl}/api/ucp/catalog`,
      sitemap: `${siteUrl}/sitemap.xml`,
    },
  };
}

function buildAgentCard(siteUrl: string) {
  return {
    name: 'TSL Sustainability & TSL Academy Agent',
    description:
      'Official public AI discovery & service interface for TSL Sustainability (ESG Advisory, IFRS S1 & S2 Readiness, GHG Accounting, Sustainability Assurance) and TSL Academy (Executive Workshops, Group Registration & Certificate Verification).',
    url: `${siteUrl}/api/mcp`,
    version: SERVER_INFO.version,
    provider: {
      organization: 'TSL Sustainability',
      url: siteUrl,
    },
    documentationUrl: `${siteUrl}/llms-full.txt`,
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
      mcp: {
        endpoint: `${siteUrl}/api/mcp`,
        manifest: `${siteUrl}/.well-known/mcp.json`,
        transport: 'streamable-http',
        protocolVersion: MCP_PROTOCOL_VERSION,
      },
      ucp: {
        discovery: `${siteUrl}/.well-known/ucp.json`,
        catalog: `${siteUrl}/api/ucp/catalog`,
      },
    },
    defaultInputModes: ['application/json', 'text/plain'],
    defaultOutputModes: ['application/json', 'text/markdown'],
    authentication: {
      schemes: ['none'],
    },
    skills: [
      {
        id: 'esg-advisory-discovery',
        name: 'ESG & IFRS S1/S2 Advisory Discovery',
        description: 'Explore TSL Sustainability ESG advisory practices, frameworks, and deliverables.',
        tags: ['esg', 'ifrs-s1', 'ifrs-s2', 'ghg', 'assurance', 'ghana'],
      },
      {
        id: 'academy-programs-events',
        name: 'TSL Academy Programmes & Workshop Registration Info',
        description: 'Search training programmes, live cohort dates, early-bird/group pricing, and remaining seats.',
        tags: ['academy', 'training', 'workshops', 'ifrs', 'icag', 'accra'],
      },
      {
        id: 'certificate-verification',
        name: 'Issued Certificate Verification',
        description: 'Verify authenticity of TSL Academy certificates by unique code.',
        tags: ['verification', 'certificates', 'credentials'],
      },
      {
        id: 'consultation-intake',
        name: 'Advisory & Corporate Training Inquiry Intake',
        description: 'Log validated consultation, in-house training, or callback requests directly into TSL CRM.',
        tags: ['contact', 'inquiry', 'consultation'],
      },
    ],
  };
}

const FALLBACK_PUBLIC_CONTACT = {
  org_name: 'TSL Sustainability',
  tagline: "Tomorrow's Prosperity, Today's Responsibility",
  primary_email: 'info@tslsustainability.com',
  support_phone: '+233 244 641 447',
  secondary_phone: '+233 (0) 302 720 629',
  tertiary_phone: '+233 (0) 53 506 5476',
  address: 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana',
} as const;

interface RawOrganizationSettings {
  org_name?: string | null;
  tagline?: string | null;
  logo_url?: string | null;
  primary_email?: string | null;
  support_phone?: string | null;
  secondary_phone?: string | null;
  tertiary_phone?: string | null;
  address?: string | null;
  ghana_post_gps?: string | null;
  contact_display_config?: unknown;
  social_links?: unknown;
  seo_defaults?: unknown;
  maintenance_mode?: boolean;
  downtime_banner_active?: boolean;
  downtime_banner_text?: string | null;
  updated_at?: string | null;
}

function projectPublicOrganizationProfile(
  data: RawOrganizationSettings | null | undefined,
  includeExtended = false
): Record<string, unknown> {
  const hasRow = Boolean(data);
  const contactConfig = parseContactDisplayConfig(data?.contact_display_config);

  const rawEmail = (hasRow ? data?.primary_email ?? '' : FALLBACK_PUBLIC_CONTACT.primary_email).trim();
  const rawSupportPhone = (
    hasRow ? data?.support_phone ?? '' : FALLBACK_PUBLIC_CONTACT.support_phone
  ).trim();
  const rawSecondaryPhone = (
    hasRow ? data?.secondary_phone ?? '' : FALLBACK_PUBLIC_CONTACT.secondary_phone
  ).trim();
  const rawTertiaryPhone = (
    hasRow ? data?.tertiary_phone ?? '' : FALLBACK_PUBLIC_CONTACT.tertiary_phone
  ).trim();
  const rawAddress = (hasRow ? data?.address ?? '' : FALLBACK_PUBLIC_CONTACT.address).trim();
  const normalizedGps = normalizeGhanaPostGps(data?.ghana_post_gps);

  const support_phone = contactConfig.show_support_phone && rawSupportPhone ? rawSupportPhone : null;
  const secondary_phone =
    contactConfig.show_secondary_phone && rawSecondaryPhone ? rawSecondaryPhone : null;
  const tertiary_phone =
    contactConfig.show_tertiary_phone && rawTertiaryPhone ? rawTertiaryPhone : null;

  const base: Record<string, unknown> = {
    org_name: data?.org_name || FALLBACK_PUBLIC_CONTACT.org_name,
    tagline: data?.tagline || FALLBACK_PUBLIC_CONTACT.tagline,
    primary_email: contactConfig.show_email && rawEmail ? rawEmail : null,
    support_phone,
    secondary_phone,
    tertiary_phone,
    phones: [support_phone, secondary_phone, tertiary_phone].filter((p): p is string => Boolean(p)),
    address: contactConfig.show_address && rawAddress ? rawAddress : null,
    ghana_post_gps:
      contactConfig.show_ghana_post_gps && normalizedGps ? normalizedGps : null,
    social_links: data?.social_links ?? {},
    updated_at: data?.updated_at ?? null,
  };

  if (includeExtended) {
    return {
      ...base,
      logo_url: data?.logo_url ?? null,
      seo_defaults: data?.seo_defaults ?? {},
      maintenance_mode: Boolean(data?.maintenance_mode),
      downtime_banner_active: Boolean(data?.downtime_banner_active),
      downtime_banner_text: data?.downtime_banner_text ?? null,
    };
  }

  return base;
}

async function executeTool(
  req: VercelRequest,
  toolName: string,
  rawArgs: Record<string, unknown>
): Promise<{ isError?: boolean; data: unknown }> {
  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  switch (toolName) {
    case 'get_organization_profile': {
      const { data, error } = await supabase
        .from('site_settings')
        .select(
          'org_name, tagline, logo_url, primary_email, support_phone, secondary_phone, tertiary_phone, address, ghana_post_gps, contact_display_config, social_links, seo_defaults, maintenance_mode, downtime_banner_active, downtime_banner_text, updated_at'
        )
        .limit(1)
        .maybeSingle();

      if (error) return { isError: true, data: { error: error.message } };
      return {
        data: {
          ...projectPublicOrganizationProfile(data, true),
          canonical_url: siteUrl,
          verification_url: `${siteUrl}/verify`,
          endpoints: {
            llms: `${siteUrl}/llms.txt`,
            llms_full: `${siteUrl}/llms-full.txt`,
            mcp: `${siteUrl}/api/mcp`,
            ucp_catalog: `${siteUrl}/api/ucp/catalog`,
          },
        },
      };
    }

    case 'list_leadership_and_staff': {
      const staff = await loadPublicStaffDirectory(supabase);
      return {
        data: {
          count: staff.length,
          about_url: `${siteUrl}/about`,
          directory: staff,
        },
      };
    }

    case 'list_services': {
      let query = supabase
        .from('services')
        .select(
          'id, slug, title, category, summary, description, deliverables, target_audience, standard_framework, is_featured, updated_at'
        )
        .eq('is_published', true)
        .order('sort_order', { ascending: true });

      if (typeof rawArgs.category === 'string' && rawArgs.category.trim()) {
        query = query.ilike('category', `%${rawArgs.category.trim()}%`);
      }
      if (rawArgs.featured_only === true) {
        query = query.eq('is_featured', true);
      }

      const { data, error } = await query;
      if (error) return { isError: true, data: { error: error.message } };

      return {
        data: {
          count: (data ?? []).length,
          services: (data ?? []).map((s) => ({
            ...s,
            url: `${siteUrl}/services/${s.slug}`,
          })),
        },
      };
    }

    case 'list_academy_programs': {
      let query = supabase
        .from('academy_programs')
        .select(
          'id, slug, code, title, subtitle, category, delivery_mode, duration_label, target_audience, summary, curriculum, learning_outcomes, standard_fee, currency, cpd_credits, is_featured'
        )
        .eq('is_published', true)
        .order('sort_order', { ascending: true });

      if (typeof rawArgs.category === 'string' && rawArgs.category.trim()) {
        query = query.ilike('category', `%${rawArgs.category.trim()}%`);
      }
      if (
        rawArgs.delivery_mode === 'in_person' ||
        rawArgs.delivery_mode === 'virtual' ||
        rawArgs.delivery_mode === 'hybrid'
      ) {
        query = query.eq('delivery_mode', rawArgs.delivery_mode);
      }

      const { data, error } = await query;
      if (error) return { isError: true, data: { error: error.message } };

      return {
        data: {
          count: (data ?? []).length,
          programs: (data ?? []).map((p) => ({
            ...p,
            url: `${siteUrl}/academy/${p.slug}`,
          })),
        },
      };
    }

    case 'list_events': {
      const limit = Math.min(Math.max(Number(rawArgs.limit ?? 20) || 20, 1), 50);
      let query = supabase
        .from('events')
        .select(
          'id, slug, title, subtitle, category, delivery_mode, start_date, end_date, registration_deadline, timezone, location_name, summary, capacity, registered_count, regular_price, early_bird_price, early_bird_deadline, group_discount_min_qty, group_discount_percent, currency, require_payment, online_payment_enabled, allowed_payment_providers, payment_instructions, status, is_featured'
        )
        .in('status', ['published', 'registration_open', 'sold_out', 'completed'])
        .order('start_date', { ascending: true })
        .limit(limit);

      if (
        rawArgs.status === 'published' ||
        rawArgs.status === 'registration_open' ||
        rawArgs.status === 'sold_out' ||
        rawArgs.status === 'completed'
      ) {
        query = query.eq('status', rawArgs.status);
      }
      if (rawArgs.upcoming_only === true) {
        query = query.gte('end_date', new Date().toISOString());
      }

      const { data, error } = await query;
      if (error) return { isError: true, data: { error: error.message } };

      return {
        data: {
          count: (data ?? []).length,
          events: (data ?? []).map((ev) => ({
            ...ev,
            seats_remaining:
              ev.capacity != null ? Math.max(ev.capacity - ev.registered_count, 0) : null,
            url: `${siteUrl}/events/${ev.slug}`,
            registration_url: `${siteUrl}/events/${ev.slug}?register=1`,
          })),
        },
      };
    }

    case 'get_event_details': {
      const slug = typeof rawArgs.slug === 'string' ? rawArgs.slug.trim() : '';
      const eventId = typeof rawArgs.event_id === 'string' ? rawArgs.event_id.trim() : '';
      if (!slug && !eventId) {
        return {
          isError: true,
          data: { error: 'Provide either "slug" or "event_id".' },
        };
      }
      if (!slug && !UUID_RE.test(eventId)) {
        return {
          isError: true,
          data: { error: 'Parameter "event_id" must be a valid UUID.' },
        };
      }

      let query = supabase
        .from('events')
        .select(
          'id, slug, program_id, title, subtitle, category, delivery_mode, start_date, end_date, registration_deadline, timezone, location_name, location_address, summary, description, agenda, speakers, inclusions, capacity, registered_count, regular_price, early_bird_price, early_bird_deadline, group_discount_min_qty, group_discount_percent, currency, require_payment, online_payment_enabled, allowed_payment_providers, payment_instructions, cover_image_url, contact_email, contact_phones, status, is_featured'
        )
        .in('status', ['published', 'registration_open', 'sold_out', 'completed']);

      query = slug ? query.eq('slug', slug) : query.eq('id', eventId);

      const { data, error } = await query.maybeSingle();
      if (error) return { isError: true, data: { error: error.message } };
      if (!data) return { isError: true, data: { error: 'Event not found.' } };

      const isFreeEvent = data.require_payment === false;
      const now = Date.now();
      const earlyBirdActive = Boolean(
        !isFreeEvent &&
          data.early_bird_price != null &&
          data.early_bird_deadline &&
          new Date(data.early_bird_deadline).getTime() >= now
      );
      const effectiveUnitPrice = isFreeEvent
        ? 0
        : earlyBirdActive
          ? data.early_bird_price
          : data.regular_price;

      return {
        data: {
          ...data,
          early_bird_active: earlyBirdActive,
          effective_unit_price: effectiveUnitPrice,
          seats_remaining:
            data.capacity != null ? Math.max(data.capacity - data.registered_count, 0) : null,
          url: `${siteUrl}/events/${data.slug}`,
          registration_url: `${siteUrl}/events/${data.slug}?register=1`,
        },
      };
    }

    case 'search_tsl_content': {
      const queryText = typeof rawArgs.query === 'string' ? rawArgs.query.trim() : '';
      const maxResults = Math.min(Math.max(Number(rawArgs.max_results ?? 10) || 10, 1), 50);
      if (!queryText) {
        return { isError: true, data: { error: 'Parameter "query" is required.' } };
      }

      const { data, error } = await supabase.rpc('search_tsl_content', {
        query_text: queryText,
        max_results: maxResults,
      });

      if (error) return { isError: true, data: { error: error.message } };

      return {
        data: {
          query: queryText,
          count: (data ?? []).length,
          results: (data ?? []).map((item) => ({
            ...item,
            url: `${siteUrl}${item.url_path}`,
          })),
        },
      };
    }

    case 'verify_certificate': {
      const code =
        typeof rawArgs.certificate_code === 'string'
          ? rawArgs.certificate_code.trim().toUpperCase()
          : '';
      if (code.length < 4) {
        return {
          isError: true,
          data: { error: 'Parameter "certificate_code" must be at least 4 characters.' },
        };
      }

      const { data, error } = await supabase.rpc('verify_certificate', {
        cert_code: code,
      });

      if (error) return { isError: true, data: { error: error.message } };

      const record = Array.isArray(data) ? data[0] ?? null : null;
      if (!record) {
        return {
          data: {
            verified: false,
            certificate_code: code,
            message: 'No certificate record matches this verification code.',
          },
        };
      }

      return {
        data: {
          verified: record.is_valid,
          verification_url: `${siteUrl}/verify?code=${encodeURIComponent(record.certificate_code)}`,
          certificate: record,
        },
      };
    }

    case 'submit_inquiry': {
      const parsed = submitInquirySchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          isError: true,
          data: {
            error: 'Validation failed',
            issues: parsed.error.issues.map((i) => ({
              path: i.path.join('.'),
              message: i.message,
            })),
          },
        };
      }

      const rl = await enforcePersistentRateLimit(req, 'mcp_submit_inquiry');
      if (!rl.allowed) {
        return {
          isError: true,
          data: {
            code: 'rate_limited',
            error: rl.error,
            retry_after_seconds: rl.retryAfterSeconds,
          },
        };
      }

      const input = parsed.data;
      const { data, error } = await supabase
        .from('inquiries')
        .insert({
          full_name: input.full_name,
          email: input.email.toLowerCase(),
          phone: input.phone ?? null,
          organization: input.organization ?? null,
          inquiry_type: input.inquiry_type,
          subject: input.subject ?? `MCP Inquiry (${input.inquiry_type})`,
          message: input.message,
          source_page: '/api/mcp',
          status: 'new',
        })
        .select('id, inquiry_type, status, created_at')
        .single();

      if (error) return { isError: true, data: { error: error.message } };

      return {
        data: {
          submitted: true,
          inquiry_id: data.id,
          inquiry_type: data.inquiry_type,
          status: data.status,
          created_at: data.created_at,
          message:
            'Inquiry recorded successfully. TSL Sustainability advisory team will respond via email.',
        },
      };
    }

    default:
      return {
        isError: true,
        data: { error: `Unknown MCP tool: ${toolName}` },
      };
  }
}

async function readResource(uri: string): Promise<{
  ok: boolean;
  mimeType: string;
  text: string;
  error?: string;
}> {
  const supabase = getAdminSupabase();

  switch (uri) {
    case 'tsl://organization/profile': {
      const { data } = await supabase
        .from('site_settings')
        .select(
          'org_name, tagline, primary_email, support_phone, secondary_phone, tertiary_phone, address, ghana_post_gps, contact_display_config, social_links, updated_at'
        )
        .limit(1)
        .maybeSingle();
      return {
        ok: true,
        mimeType: 'application/json',
        text: JSON.stringify(projectPublicOrganizationProfile(data, false), null, 2),
      };
    }

    case 'tsl://organization/leadership-and-staff': {
      const staff = await loadPublicStaffDirectory(supabase);
      return {
        ok: true,
        mimeType: 'application/json',
        text: JSON.stringify(staff, null, 2),
      };
    }

    case 'tsl://catalog/services': {
      const { data } = await supabase
        .from('services')
        .select('slug, title, category, summary, standard_framework, deliverables')
        .eq('is_published', true)
        .order('sort_order', { ascending: true });
      return {
        ok: true,
        mimeType: 'application/json',
        text: JSON.stringify(data ?? [], null, 2),
      };
    }

    case 'tsl://catalog/academy-programs': {
      const { data } = await supabase
        .from('academy_programs')
        .select(
          'slug, code, title, subtitle, category, delivery_mode, duration_label, standard_fee, currency, cpd_credits, summary'
        )
        .eq('is_published', true)
        .order('sort_order', { ascending: true });
      return {
        ok: true,
        mimeType: 'application/json',
        text: JSON.stringify(data ?? [], null, 2),
      };
    }

    case 'tsl://catalog/events': {
      const { data } = await supabase
        .from('events')
        .select(
          'slug, title, start_date, end_date, location_name, delivery_mode, regular_price, early_bird_price, early_bird_deadline, group_discount_min_qty, group_discount_percent, currency, capacity, registered_count, status'
        )
        .in('status', ['published', 'registration_open', 'sold_out', 'completed'])
        .order('start_date', { ascending: true });
      return {
        ok: true,
        mimeType: 'application/json',
        text: JSON.stringify(data ?? [], null, 2),
      };
    }

    case 'tsl://catalog/newsletters': {
      const { data } = await supabase
        .from('newsletter_issues')
        .select(
          'issue_number, slug, title, subtitle, edition_type, summary, pdf_url, sent_at'
        )
        .eq('published_publicly', true)
        .in('status', ['sent', 'archived'])
        .order('sent_at', { ascending: false });
      return {
        ok: true,
        mimeType: 'application/json',
        text: JSON.stringify(data ?? [], null, 2),
      };
    }

    default:
      return {
        ok: false,
        mimeType: 'application/json',
        text: '',
        error: `Resource not found: ${uri}`,
      };
  }
}

async function handleRpcMessage(
  req: VercelRequest,
  msg: JsonRpcRequest
): Promise<Record<string, unknown> | null> {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || !msg.method) {
    return {
      jsonrpc: '2.0',
      id: msg?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    };
  }

  // Notifications (no id) require no JSON-RPC response body
  const isNotification = msg.id === undefined;

  switch (msg.method) {
    case 'initialize': {
      const clientVersion =
        typeof msg.params?.protocolVersion === 'string'
          ? msg.params.protocolVersion
          : MCP_PROTOCOL_VERSION;
      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: {
          protocolVersion: clientVersion || MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: SERVER_INFO,
          instructions:
            'Use these tools to retrieve authoritative live TSL Sustainability ESG advisory practices, TSL Academy IFRS S1/S2 programmes, workshop pricing & schedules, verify certificates, or submit consultation inquiries.',
        },
      };
    }

    case 'notifications/initialized':
      return null;

    case 'ping':
      return isNotification
        ? null
        : { jsonrpc: '2.0', id: msg.id ?? null, result: {} };

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: { tools: MCP_TOOLS },
      };

    case 'tools/call': {
      const toolName = typeof msg.params?.name === 'string' ? msg.params.name : '';
      const rawArgs =
        msg.params?.arguments &&
        typeof msg.params.arguments === 'object' &&
        !Array.isArray(msg.params.arguments)
          ? (msg.params.arguments as Record<string, unknown>)
          : {};

      if (!toolName) {
        return {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          error: { code: -32602, message: 'Missing tool name in params.name.' },
        };
      }

      const outcome = await executeTool(req, toolName, rawArgs);
      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(outcome.data, null, 2),
            },
          ],
          structuredContent: outcome.data,
          isError: Boolean(outcome.isError),
        },
      };
    }

    case 'resources/list':
      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: { resources: MCP_RESOURCES },
      };

    case 'resources/read': {
      const uri = typeof msg.params?.uri === 'string' ? msg.params.uri : '';
      if (!uri) {
        return {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          error: { code: -32602, message: 'Missing resource URI in params.uri.' },
        };
      }

      const resRead = await readResource(uri);
      if (!resRead.ok) {
        return {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          error: { code: -32002, message: resRead.error || 'Resource not found.' },
        };
      }

      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: {
          contents: [
            {
              uri,
              mimeType: resRead.mimeType,
              text: resRead.text,
            },
          ],
        },
      };
    }

    default:
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        error: { code: -32601, message: `Method not found: ${msg.method}` },
      };
  }
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (
    applyCors(req, res, {
      methods: 'GET, POST, DELETE, OPTIONS',
      headers: 'Content-Type, Accept, Mcp-Session-Id, Last-Event-ID, Authorization',
      exposeHeaders: 'Mcp-Session-Id',
    })
  ) {
    return;
  }

  const siteUrl = getSiteUrl();

  if (req.method === 'DELETE') {
    res.status(204).end();
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const manifest = getQueryParam(req, 'manifest').toLowerCase();
    if (manifest === 'mcp') {
      sendJson(
        res,
        200,
        buildMcpManifest(siteUrl),
        'public, max-age=300, stale-while-revalidate=600'
      );
      return;
    }
    if (manifest === 'agent') {
      sendJson(
        res,
        200,
        buildAgentCard(siteUrl),
        'public, max-age=300, stale-while-revalidate=600'
      );
      return;
    }

    sendJson(
      res,
      200,
      {
        status: 'ok',
        protocol: 'Model Context Protocol (Streamable HTTP)',
        protocolVersion: MCP_PROTOCOL_VERSION,
        serverInfo: SERVER_INFO,
        endpoint: `${siteUrl}/api/mcp`,
        manifests: {
          mcp: `${siteUrl}/.well-known/mcp.json`,
          agent: `${siteUrl}/.well-known/agent.json`,
        },
      },
      'public, max-age=120'
    );
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST for MCP JSON-RPC requests.' });
    return;
  }

  const sizeCheck = assertBodyWithinLimit(req);
  if (!sizeCheck.ok) {
    sendJson(res, 413, {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: sizeCheck.error },
    });
    return;
  }

  let body: unknown = req.body;
  if (typeof body === 'string') {
    try {
      body = body.trim() ? JSON.parse(body) : {};
    } catch {
      sendJson(res, 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON payload.' },
      });
      return;
    }
  }

  const existingSession = req.headers['mcp-session-id'];
  const sessionId =
    typeof existingSession === 'string' && existingSession.trim()
      ? existingSession.trim()
      : crypto.randomUUID();
  res.setHeader('Mcp-Session-Id', sessionId);

  try {
    if (Array.isArray(body)) {
      if (body.length === 0 || body.length > MAX_MCP_BATCH_SIZE) {
        sendJson(res, 400, {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32600,
            message: `JSON-RPC batch must contain between 1 and ${MAX_MCP_BATCH_SIZE} requests.`,
          },
        });
        return;
      }

      const results = (
        await Promise.all(body.map((item) => handleRpcMessage(req, item as JsonRpcRequest)))
      ).filter((r): r is Record<string, unknown> => r !== null);

      if (results.length === 0) {
        res.status(202).end();
        return;
      }
      sendJson(res, 200, results);
      return;
    }

    const result = await handleRpcMessage(req, (body ?? {}) as JsonRpcRequest);
    if (result === null) {
      res.status(202).end();
      return;
    }
    sendJson(res, 200, result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    sendJson(res, 500, {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32603, message },
    });
  }
}

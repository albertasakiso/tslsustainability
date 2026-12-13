import { supabase, isSupabaseConfigured } from './supabase';
import type { DeliveryMode, InquiryType } from './database.types';

/**
 * W3C WebMCP (`navigator.modelContext`) browser integration for TSL Sustainability & TSL Academy.
 * Gracefully feature-detects `navigator.modelContext` so unsupported browsers remain unaffected.
 */

export interface WebMcpToolSchema {
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface WebMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: WebMcpToolSchema;
  annotations?: {
    readOnlyHint?: boolean;
    idempotentHint?: boolean;
    destructiveHint?: boolean;
  };
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

interface NavigatorModelContext {
  registerTool?: (tool: WebMcpToolDefinition) => void | (() => void);
  unregisterTool?: (name: string) => void;
  provideContext?: (context: { tools: WebMcpToolDefinition[] }) => void;
  clearContext?: () => void;
}

interface NavigatorWithModelContext extends Navigator {
  modelContext?: NavigatorModelContext;
}

export interface AcademyFilterArgs {
  category?: string;
  delivery_mode?: DeliveryMode;
  query?: string;
}

export interface WebMcpRegistrationOptions {
  /** Optional React Router `navigate` callback for smooth client-side transitions. */
  navigate?: (path: string) => void;
  /** Optional UI hook when an AI agent filters TSL Academy programs. */
  onFilterAcademy?: (filters: AcademyFilterArgs) => void;
  /** Optional UI hook when an AI agent triggers a site search. */
  onSearch?: (query: string) => void;
}

export const WEBMCP_EVENTS = {
  NAVIGATE: 'tsl:webmcp:navigate',
  FILTER_ACADEMY: 'tsl:webmcp:filter-academy',
  SEARCH: 'tsl:webmcp:search',
} as const;

export function isWebMcpSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ctx = (navigator as NavigatorWithModelContext).modelContext;
  return Boolean(ctx && (typeof ctx.registerTool === 'function' || typeof ctx.provideContext === 'function'));
}

function dispatchNavigation(path: string, navigate?: (path: string) => void): void {
  if (navigate) {
    navigate(path);
    return;
  }
  if (typeof window !== 'undefined') {
    const evt = new CustomEvent<{ path: string }>(WEBMCP_EVENTS.NAVIGATE, {
      detail: { path },
      cancelable: true,
    });
    const notCanceled = window.dispatchEvent(evt);
    if (notCanceled && window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }
}

export function buildTslWebMcpTools(
  options: WebMcpRegistrationOptions = {}
): WebMcpToolDefinition[] {
  const { navigate, onFilterAcademy, onSearch } = options;

  return [
    {
      name: 'search_tsl_catalog',
      description:
        'Search TSL Sustainability ESG advisory services, TSL Academy IFRS S1/S2 training programs, upcoming workshops/events, insights articles, and open careers.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search keywords (e.g. "IFRS S1", "Scope 2 GHG", "assurance", "Accra workshop").',
          },
          limit: {
            type: 'integer',
            description: 'Maximum number of results to return (1–25, default 10).',
            minimum: 1,
            maximum: 25,
          },
        },
        required: ['query'],
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      async execute(args) {
        const query = String(args.query ?? '').trim();
        const limit = Math.min(Math.max(Number(args.limit ?? 10) || 10, 1), 25);
        if (!query) {
          return { ok: false, error: 'A non-empty search query is required.' };
        }

        if (onSearch) {
          onSearch(query);
        } else if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent(WEBMCP_EVENTS.SEARCH, { detail: { query } })
          );
        }

        if (!isSupabaseConfigured) {
          return { ok: false, error: 'Catalog backend is not configured.' };
        }

        const { data, error } = await supabase.rpc('search_tsl_content', {
          query_text: query,
          max_results: limit,
        });

        if (error) {
          return { ok: false, error: error.message };
        }

        return {
          ok: true,
          query,
          count: Array.isArray(data) ? data.length : 0,
          results: data ?? [],
        };
      },
    },
    {
      name: 'filter_academy_programs',
      description:
        'Filter TSL Academy executive training programs by category, delivery mode (in_person, virtual, hybrid), or keyword and navigate the Academy view.',
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: 'Optional program category (e.g. "IFRS Sustainability", "Executive Training", "Climate & GHG").',
          },
          delivery_mode: {
            type: 'string',
            enum: ['in_person', 'virtual', 'hybrid'],
            description: 'Optional delivery mode filter.',
          },
          query: {
            type: 'string',
            description: 'Optional keyword to filter program title, code, or summary.',
          },
          navigate_to_page: {
            type: 'boolean',
            description: 'If true, navigate the browser to /academy with filters applied.',
          },
        },
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      async execute(args) {
        const filters: AcademyFilterArgs = {
          category: typeof args.category === 'string' && args.category.trim() ? args.category.trim() : undefined,
          delivery_mode:
            args.delivery_mode === 'in_person' ||
            args.delivery_mode === 'virtual' ||
            args.delivery_mode === 'hybrid'
              ? args.delivery_mode
              : undefined,
          query: typeof args.query === 'string' && args.query.trim() ? args.query.trim() : undefined,
        };

        if (onFilterAcademy) {
          onFilterAcademy(filters);
        } else if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent(WEBMCP_EVENTS.FILTER_ACADEMY, { detail: filters })
          );
        }

        if (args.navigate_to_page) {
          const params = new URLSearchParams();
          if (filters.category) params.set('category', filters.category);
          if (filters.delivery_mode) params.set('mode', filters.delivery_mode);
          if (filters.query) params.set('q', filters.query);
          const qs = params.toString();
          dispatchNavigation(qs ? `/academy?${qs}` : '/academy', navigate);
        }

        if (!isSupabaseConfigured) {
          return { ok: false, error: 'Supabase client is not configured.' };
        }

        let dbQuery = supabase
          .from('academy_programs')
          .select(
            'id, slug, code, title, subtitle, category, delivery_mode, duration_label, standard_fee, currency, cpd_credits, summary'
          )
          .eq('is_published', true)
          .order('sort_order', { ascending: true });

        if (filters.category) {
          dbQuery = dbQuery.ilike('category', `%${filters.category}%`);
        }
        if (filters.delivery_mode) {
          dbQuery = dbQuery.eq('delivery_mode', filters.delivery_mode);
        }

        const { data, error } = await dbQuery;
        if (error) {
          return { ok: false, error: error.message };
        }

        let programs = data ?? [];
        if (filters.query) {
          const needle = filters.query.toLowerCase();
          programs = programs.filter((p) =>
            `${p.title} ${p.subtitle ?? ''} ${p.code ?? ''} ${p.summary ?? ''}`
              .toLowerCase()
              .includes(needle)
          );
        }

        return {
          ok: true,
          filters,
          count: programs.length,
          programs,
        };
      },
    },
    {
      name: 'open_event_registration',
      description:
        'Look up a TSL Sustainability or TSL Academy workshop/event by slug or keyword and open its interactive registration checkout view.',
      inputSchema: {
        type: 'object',
        properties: {
          event_slug: {
            type: 'string',
            description: 'Exact event slug if known.',
          },
          query: {
            type: 'string',
            description: 'Keyword to match an upcoming event when slug is unknown.',
          },
        },
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
      async execute(args) {
        const slug = typeof args.event_slug === 'string' ? args.event_slug.trim() : '';
        const query = typeof args.query === 'string' ? args.query.trim() : '';

        if (!isSupabaseConfigured) {
          dispatchNavigation(slug ? `/events/${encodeURIComponent(slug)}?register=1` : '/events', navigate);
          return { ok: true, navigated_to: slug ? `/events/${slug}?register=1` : '/events' };
        }

        let targetEvent: {
          id: string;
          slug: string;
          title: string;
          start_date: string;
          end_date: string;
          location_name: string | null;
          regular_price: number | null;
          early_bird_price: number | null;
          early_bird_deadline: string | null;
          group_discount_min_qty: number;
          group_discount_percent: number;
          currency: string;
          status: string;
        } | null = null;

        if (slug) {
          const { data } = await supabase
            .from('events')
            .select(
              'id, slug, title, start_date, end_date, location_name, regular_price, early_bird_price, early_bird_deadline, group_discount_min_qty, group_discount_percent, currency, status'
            )
            .eq('slug', slug)
            .maybeSingle();
          targetEvent = data;
        } else {
          const { data } = await supabase
            .from('events')
            .select(
              'id, slug, title, start_date, end_date, location_name, regular_price, early_bird_price, early_bird_deadline, group_discount_min_qty, group_discount_percent, currency, status'
            )
            .in('status', ['registration_open', 'published'])
            .order('start_date', { ascending: true })
            .limit(20);

          const list = data ?? [];
          if (query) {
            const needle = query.toLowerCase();
            targetEvent =
              list.find((ev) => ev.title.toLowerCase().includes(needle)) ?? list[0] ?? null;
          } else {
            targetEvent = list[0] ?? null;
          }
        }

        if (!targetEvent) {
          dispatchNavigation('/events', navigate);
          return {
            ok: false,
            error: 'No matching open event found. Navigated to /events directory.',
          };
        }

        const targetPath = `/events/${encodeURIComponent(targetEvent.slug)}?register=1`;
        dispatchNavigation(targetPath, navigate);

        return {
          ok: true,
          navigated_to: targetPath,
          event: targetEvent,
        };
      },
    },
    {
      name: 'verify_certificate_code',
      description:
        'Verify the authenticity of a TSL Academy issued certificate using its unique certificate verification code.',
      inputSchema: {
        type: 'object',
        properties: {
          certificate_code: {
            type: 'string',
            description: 'Unique TSL Academy certificate code (e.g. "TSL-CERT-2026-0001").',
          },
          open_verification_page: {
            type: 'boolean',
            description: 'If true, navigate the user to /verify?code=<code>.',
          },
        },
        required: ['certificate_code'],
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      async execute(args) {
        const code = String(args.certificate_code ?? '').trim().toUpperCase();
        if (code.length < 4) {
          return { ok: false, error: 'Certificate code must be at least 4 characters.' };
        }

        if (args.open_verification_page) {
          dispatchNavigation(`/verify?code=${encodeURIComponent(code)}`, navigate);
        }

        if (!isSupabaseConfigured) {
          return { ok: false, error: 'Verification service is not configured.' };
        }

        const { data, error } = await supabase.rpc('verify_certificate', {
          cert_code: code,
        });

        if (error) {
          return { ok: false, error: error.message };
        }

        const record = Array.isArray(data) ? data[0] ?? null : null;
        if (!record) {
          return {
            ok: true,
            verified: false,
            certificate_code: code,
            message: 'No matching certificate record was found for that code.',
          };
        }

        return {
          ok: true,
          verified: record.status === 'valid',
          certificate: record,
        };
      },
    },
    {
      name: 'request_consultation',
      description:
        'Submit a consultation or training inquiry to TSL Sustainability (ESG advisory, IFRS S1/S2 readiness, limited assurance, in-house corporate training, or callback).',
      inputSchema: {
        type: 'object',
        properties: {
          full_name: { type: 'string', description: 'Contact person full name.' },
          email: { type: 'string', description: 'Work email address.' },
          phone: { type: 'string', description: 'Optional telephone number.' },
          organization: { type: 'string', description: 'Company or institution name.' },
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
            description: 'Category of consultation request.',
          },
          subject: { type: 'string', description: 'Short subject line.' },
          message: { type: 'string', description: 'Detailed inquiry or consultation requirements.' },
        },
        required: ['full_name', 'email', 'message'],
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
      async execute(args) {
        const fullName = String(args.full_name ?? '').trim();
        const email = String(args.email ?? '').trim().toLowerCase();
        const message = String(args.message ?? '').trim();

        if (!fullName || !email || !email.includes('@') || message.length < 5) {
          return {
            ok: false,
            error: 'Valid full_name, email, and message (at least 5 characters) are required.',
          };
        }

        const allowedTypes: readonly InquiryType[] = [
          'general',
          'academy_training',
          'esg_advisory',
          'assurance',
          'event_sponsorship',
          'callback',
        ];
        const rawType = String(args.inquiry_type ?? 'esg_advisory') as InquiryType;
        const inquiryType: InquiryType = allowedTypes.includes(rawType)
          ? rawType
          : 'esg_advisory';

        if (!isSupabaseConfigured) {
          dispatchNavigation(`/contact?type=${encodeURIComponent(inquiryType)}`, navigate);
          return { ok: false, error: 'Database client unavailable; opened contact form.' };
        }

        const { error } = await supabase.from('inquiries').insert({
          full_name: fullName,
          email,
          phone: typeof args.phone === 'string' && args.phone.trim() ? args.phone.trim() : null,
          organization:
            typeof args.organization === 'string' && args.organization.trim()
              ? args.organization.trim()
              : null,
          inquiry_type: inquiryType,
          subject:
            typeof args.subject === 'string' && args.subject.trim()
              ? args.subject.trim()
              : `Consultation request (${inquiryType})`,
          message,
          source_page:
            typeof window !== 'undefined' ? window.location.pathname : '/webmcp',
        });

        if (error) {
          return { ok: false, error: error.message };
        }

        return {
          ok: true,
          status: 'submitted',
          inquiry_type: inquiryType,
          message:
            'Your consultation inquiry has been logged with TSL Sustainability. Our advisory team will follow up promptly.',
        };
      },
    },
  ];
}

/**
 * Registers all TSL WebMCP tools on `navigator.modelContext` when supported by the browser.
 * Safe no-op in browsers without WebMCP. Returns a cleanup function for React `useEffect`.
 */
export function registerTslWebMcpTools(
  options: WebMcpRegistrationOptions = {}
): () => void {
  if (!isWebMcpSupported()) {
    return () => {};
  }

  const ctx = (navigator as NavigatorWithModelContext).modelContext!;
  const tools = buildTslWebMcpTools(options);
  const disposers: (() => void)[] = [];

  try {
    if (typeof ctx.registerTool === 'function') {
      for (const tool of tools) {
        const dispose = ctx.registerTool(tool);
        if (typeof dispose === 'function') {
          disposers.push(dispose);
        } else if (typeof ctx.unregisterTool === 'function') {
          const name = tool.name;
          disposers.push(() => ctx.unregisterTool?.(name));
        }
      }
    } else if (typeof ctx.provideContext === 'function') {
      ctx.provideContext({ tools });
      if (typeof ctx.clearContext === 'function') {
        disposers.push(() => ctx.clearContext?.());
      }
    }
  } catch {
    // Graceful degradation: never break UI rendering if an experimental browser rejects WebMCP calls.
  }

  return () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        // Ignore cleanup errors.
      }
    }
  };
}

/** Alias exported for convenience alongside `registerTslWebMcpTools`. */
export const registerWebMcpTools = registerTslWebMcpTools;

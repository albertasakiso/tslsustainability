import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applyCors,
  asStringArray,
  getAdminSupabase,
  getQueryParam,
  getSiteUrl,
  sendJson,
} from './_lib/supabase';

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, HEAD, OPTIONS' })) return;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const mode = getQueryParam(req, 'mode').toLowerCase() === 'catalog' ? 'catalog' : 'discovery';
  const siteUrl = getSiteUrl();

  try {
    const supabase = getAdminSupabase();

    if (mode === 'discovery') {
      const [settingsRes, providersRes] = await Promise.all([
        supabase
          .from('site_settings')
          .select('org_name, tagline, primary_email, support_phone, address, logo_url')
          .limit(1)
          .maybeSingle(),
        supabase
          .from('payment_providers')
          .select('provider_key, display_name, supported_currencies, supported_methods, is_active, is_default, mode')
          .eq('is_active', true)
          .order('is_default', { ascending: false }),
      ]);

      const activeProviders = providersRes.data ?? [];
      const currencies = Array.from(
        new Set(
          activeProviders.flatMap((p) => asStringArray(p.supported_currencies))
        )
      );
      const methods = Array.from(
        new Set(
          activeProviders.flatMap((p) => asStringArray(p.supported_methods))
        )
      );

      sendJson(
        res,
        200,
        {
          ucp_version: '2026-01',
          merchant: {
            id: 'tsl-sustainability-gh',
            name: settingsRes.data?.org_name || 'TSL Sustainability & TSL Academy',
            description:
              settingsRes.data?.tagline ||
              'ESG Advisory, IFRS S1 & S2 Sustainability Reporting, and Executive Training in Ghana.',
            url: siteUrl,
            logo_url: settingsRes.data?.logo_url ?? null,
            country: 'GH',
            contact: {
              email: settingsRes.data?.primary_email ?? null,
              phone: settingsRes.data?.support_phone ?? null,
              address: settingsRes.data?.address ?? null,
            },
          },
          capabilities: {
            catalog: true,
            event_registration: true,
            group_bookings: true,
            early_bird_pricing: true,
            corporate_invoicing: true,
            certificate_verification: true,
            checkout_providers: activeProviders.map((p) => ({
              provider_key: p.provider_key,
              display_name: p.display_name,
              is_default: p.is_default,
              mode: p.mode,
              supported_currencies: p.supported_currencies,
              supported_methods: p.supported_methods,
            })),
            supported_currencies: currencies.length > 0 ? currencies : ['GHS', 'USD'],
            supported_payment_methods:
              methods.length > 0 ? methods : ['mobile_money', 'card', 'bank_transfer'],
          },
          endpoints: {
            catalog: `${siteUrl}/api/ucp/catalog`,
            payments: `${siteUrl}/api/payments`,
            mcp: `${siteUrl}/api/mcp`,
            mcp_manifest: `${siteUrl}/.well-known/mcp.json`,
            agent_card: `${siteUrl}/.well-known/agent.json`,
            llms_txt: `${siteUrl}/llms.txt`,
            verify_certificate: `${siteUrl}/verify`,
            delegate_pass_portal: `${siteUrl}/my-pass`,
            payment_disputes: `${siteUrl}/my-pass?tab=dispute`,
          },
        },
        'public, max-age=300, stale-while-revalidate=600'
      );
      return;
    }

    // mode === 'catalog'
    const [eventsRes, programsRes, servicesRes, providersRes] = await Promise.all([
      supabase
        .from('events')
        .select(
          'id, slug, title, subtitle, category, delivery_mode, start_date, end_date, registration_deadline, timezone, location_name, summary, capacity, registered_count, regular_price, early_bird_price, early_bird_deadline, group_discount_min_qty, group_discount_percent, currency, require_payment, online_payment_enabled, allowed_payment_providers, payment_instructions, cover_image_url, status, is_featured'
        )
        .in('status', ['registration_open', 'published', 'sold_out'])
        .order('start_date', { ascending: true }),
      supabase
        .from('academy_programs')
        .select(
          'id, slug, code, title, subtitle, category, delivery_mode, duration_label, summary, standard_fee, currency, cpd_credits, cover_image_url, is_featured'
        )
        .eq('is_published', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('services')
        .select(
          'id, slug, title, category, summary, standard_framework, deliverables, cover_image_url, is_featured'
        )
        .eq('is_published', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('payment_providers')
        .select(
          'provider_key, display_name, description, supported_currencies, supported_methods, is_active, is_default, mode'
        )
        .eq('is_active', true)
        .order('is_default', { ascending: false }),
    ]);

    const now = Date.now();

    const events = (eventsRes.data ?? []).map((ev) => {
      const isFreeEvent = ev.require_payment === false;
      const earlyBirdActive = Boolean(
        !isFreeEvent &&
          ev.early_bird_price != null &&
          ev.early_bird_deadline &&
          new Date(ev.early_bird_deadline).getTime() >= now
      );
      const effectivePrice = isFreeEvent
        ? 0
        : earlyBirdActive
          ? Number(ev.early_bird_price)
          : Number(ev.regular_price ?? 0);
      const groupUnitPrice =
        !isFreeEvent && ev.group_discount_percent > 0
          ? Number(
              (effectivePrice * (1 - Number(ev.group_discount_percent) / 100)).toFixed(2)
            )
          : effectivePrice;
      const paymentMode = isFreeEvent
        ? 'free'
        : ev.online_payment_enabled === false
          ? 'invoice_only'
          : 'online_and_invoice';

      return {
        id: ev.id,
        type: 'event',
        slug: ev.slug,
        title: ev.title,
        subtitle: ev.subtitle,
        category: ev.category,
        delivery_mode: ev.delivery_mode,
        schedule: {
          start_date: ev.start_date,
          end_date: ev.end_date,
          registration_deadline: ev.registration_deadline,
          timezone: ev.timezone,
          location_name: ev.location_name,
        },
        availability: {
          status: ev.status,
          capacity: ev.capacity,
          registered_count: ev.registered_count,
          seats_remaining:
            ev.capacity != null ? Math.max(ev.capacity - ev.registered_count, 0) : null,
        },
        pricing: {
          currency: ev.currency,
          require_payment: ev.require_payment !== false,
          online_payment_enabled: ev.online_payment_enabled !== false,
          payment_mode: paymentMode,
          allowed_payment_providers: ev.allowed_payment_providers ?? null,
          payment_instructions: ev.payment_instructions ?? null,
          regular_price: isFreeEvent ? 0 : Number(ev.regular_price ?? 0),
          early_bird_price:
            !isFreeEvent && ev.early_bird_price != null ? Number(ev.early_bird_price) : null,
          early_bird_deadline: !isFreeEvent ? ev.early_bird_deadline : null,
          early_bird_active: earlyBirdActive,
          effective_unit_price: effectivePrice,
          group_tier: {
            min_participants: ev.group_discount_min_qty,
            discount_percent: isFreeEvent ? 0 : Number(ev.group_discount_percent),
            unit_price_after_discount: groupUnitPrice,
          },
        },
        url: `${siteUrl}/events/${ev.slug}`,
        checkout_url: `${siteUrl}/events/${ev.slug}?register=1`,
        pass_portal_url: `${siteUrl}/my-pass`,
        image_url: ev.cover_image_url,
      };
    });

    const academyPrograms = (programsRes.data ?? []).map((prog) => ({
      id: prog.id,
      type: 'academy_program',
      slug: prog.slug,
      code: prog.code,
      title: prog.title,
      subtitle: prog.subtitle,
      category: prog.category,
      delivery_mode: prog.delivery_mode,
      duration_label: prog.duration_label,
      cpd_credits: prog.cpd_credits,
      summary: prog.summary,
      pricing: {
        currency: prog.currency,
        standard_fee: prog.standard_fee != null ? Number(prog.standard_fee) : null,
        pricing_model: prog.standard_fee != null ? 'per_delegate' : 'custom_quote',
      },
      url: `${siteUrl}/academy/${prog.slug}`,
      inquiry_url: `${siteUrl}/contact?type=academy_training&program=${encodeURIComponent(prog.slug)}`,
      image_url: prog.cover_image_url,
    }));

    const services = (servicesRes.data ?? []).map((svc) => ({
      id: svc.id,
      type: 'advisory_service',
      slug: svc.slug,
      title: svc.title,
      category: svc.category,
      standard_framework: svc.standard_framework,
      summary: svc.summary,
      deliverables: asStringArray(svc.deliverables),
      pricing: {
        pricing_model: 'engagement_proposal',
      },
      url: `${siteUrl}/services/${svc.slug}`,
      inquiry_url: `${siteUrl}/contact?type=esg_advisory&service=${encodeURIComponent(svc.slug)}`,
      image_url: svc.cover_image_url,
    }));

    sendJson(
      res,
      200,
      {
        ucp_version: '2026-01',
        generated_at: new Date().toISOString(),
        merchant_url: siteUrl,
        checkout_methods: providersRes.data ?? [],
        counts: {
          events: events.length,
          academy_programs: academyPrograms.length,
          services: services.length,
        },
        catalog: {
          events,
          academy_programs: academyPrograms,
          services,
        },
      },
      'public, max-age=120, stale-while-revalidate=300'
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to build UCP catalog.';
    sendJson(res, 500, { error: message });
  }
}

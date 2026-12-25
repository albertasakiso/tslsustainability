import type { VercelRequest, VercelResponse } from '@vercel/node';
import { buildIcsCalendar, type CalendarEventInput } from './_lib/ics';
import {
  applyCors,
  checkRateLimit,
  formatMoney,
  getAdminSupabase,
  getClientIp,
  getQueryParam,
  getSiteUrl,
  sendCalendar,
  sendJson,
} from './_lib/supabase';

function toCalendarEvent(
  ev: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    category: string | null;
    delivery_mode: string;
    start_date: string;
    end_date: string;
    location_name: string | null;
    location_address: string | null;
    virtual_meeting_url: string | null;
    summary: string | null;
    regular_price: number | null;
    early_bird_price: number | null;
    early_bird_deadline: string | null;
    group_discount_min_qty: number;
    group_discount_percent: number;
    currency: string;
    contact_email: string | null;
    status: string;
    updated_at: string;
  },
  siteUrl: string,
  extra?: { registrationCode?: string; invoiceNumber?: string }
): CalendarEventInput {
  const eventUrl = `${siteUrl}/events/${ev.slug}`;
  const locationParts = [ev.location_name, ev.location_address].filter(Boolean);
  const location =
    locationParts.length > 0
      ? locationParts.join(', ')
      : ev.delivery_mode === 'virtual'
        ? ev.virtual_meeting_url || 'Online (Virtual Workshop)'
        : 'Accra, Ghana';

  const descLines: string[] = [];
  if (ev.subtitle) descLines.push(ev.subtitle);
  if (ev.summary) descLines.push(ev.summary);
  if (extra?.registrationCode) {
    descLines.push(`Registration Code: ${extra.registrationCode}`);
  }
  if (extra?.invoiceNumber) {
    descLines.push(`Invoice Number: ${extra.invoiceNumber}`);
  }

  const priceLine = [
    ev.regular_price != null
      ? `Regular Fee: ${formatMoney(ev.regular_price, ev.currency)}`
      : '',
    ev.early_bird_price != null
      ? `Early-Bird Rate: ${formatMoney(ev.early_bird_price, ev.currency)}`
      : '',
    ev.group_discount_percent > 0
      ? `Group Offer: ${ev.group_discount_percent}% off for ${ev.group_discount_min_qty}+ delegates`
      : '',
  ]
    .filter(Boolean)
    .join(' | ');

  if (priceLine) descLines.push(priceLine);
  descLines.push(`Event & Registration Details: ${eventUrl}`);
  if (ev.contact_email) descLines.push(`Coordinator: ${ev.contact_email}`);

  const icsStatus: 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED' =
    ev.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED';

  return {
    uid: extra?.registrationCode
      ? `${extra.registrationCode.toLowerCase()}@tslsustainability.com`
      : `event-${ev.slug}@tslsustainability.com`,
    title: ev.title,
    description: descLines.join('\n'),
    location,
    url: eventUrl,
    startDate: ev.start_date,
    endDate: ev.end_date,
    updatedAt: ev.updated_at,
    categories: ['TSL Sustainability', 'TSL Academy', ev.category || 'Event'].filter(Boolean),
    status: icsStatus,
    organizerName: 'TSL Sustainability & TSL Academy',
    organizerEmail: ev.contact_email || 'info@tslsustainability.com',
  };
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, HEAD, OPTIONS' })) return;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
    return;
  }

  const siteUrl = getSiteUrl();
  const slug = getQueryParam(req, 'slug');
  const regCode = getQueryParam(req, 'registration');

  try {
    const supabase = getAdminSupabase();

    // 1. Single-event .ics download by registration code
    if (regCode) {
      const ip = getClientIp(req);
      const rl = checkRateLimit(`calendar_reg:${ip}`, 30, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        sendJson(res, 429, { error: 'Too many calendar lookup requests. Please retry shortly.' });
        return;
      }

      const { data: reg, error: regErr } = await supabase
        .from('event_registrations')
        .select('registration_code, invoice_number, event_id')
        .eq('registration_code', regCode)
        .maybeSingle();

      if (regErr || !reg) {
        sendJson(res, 404, { error: 'Registration not found.' });
        return;
      }

      const { data: ev, error: evErr } = await supabase
        .from('events')
        .select('*')
        .eq('id', reg.event_id)
        .maybeSingle();

      if (evErr || !ev) {
        sendJson(res, 404, { error: 'Associated event not found.' });
        return;
      }

      const ics = buildIcsCalendar({
        method: 'PUBLISH',
        calendarName: ev.title,
        timezone: ev.timezone || 'Africa/Accra',
        events: [
          toCalendarEvent(ev, siteUrl, {
            registrationCode: reg.registration_code,
            invoiceNumber: reg.invoice_number ?? undefined,
          }),
        ],
      });

      sendCalendar(
        res,
        200,
        ics,
        `${ev.slug}-${reg.registration_code.toLowerCase()}.ics`,
        'private, max-age=60'
      );
      return;
    }

    // 2. Single-event .ics download by event slug
    if (slug) {
      const { data: ev, error } = await supabase
        .from('events')
        .select('*')
        .eq('slug', slug)
        .in('status', ['published', 'registration_open', 'sold_out', 'completed'])
        .maybeSingle();

      if (error) {
        sendJson(res, 500, { error: error.message });
        return;
      }
      if (!ev) {
        sendJson(res, 404, { error: 'Event not found.' });
        return;
      }

      const ics = buildIcsCalendar({
        method: 'PUBLISH',
        calendarName: ev.title,
        timezone: ev.timezone || 'Africa/Accra',
        events: [toCalendarEvent(ev, siteUrl)],
      });

      sendCalendar(res, 200, ics, `${ev.slug}.ics`);
      return;
    }

    // 3. Full subscribable TSL Sustainability & TSL Academy Events calendar feed
    const { data: events, error } = await supabase
      .from('events')
      .select('*')
      .in('status', ['published', 'registration_open', 'sold_out', 'completed'])
      .order('start_date', { ascending: true });

    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }

    const ics = buildIcsCalendar({
      method: 'PUBLISH',
      calendarName: 'TSL Sustainability & TSL Academy Events',
      timezone: 'Africa/Accra',
      events: (events ?? []).map((ev) => toCalendarEvent(ev, siteUrl)),
    });

    sendCalendar(res, 200, ics);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate calendar feed.';
    sendJson(res, 500, { error: message });
  }
}

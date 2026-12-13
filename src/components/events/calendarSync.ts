import { buildIcsDownload } from '../../lib/format';

export interface CalendarSyncEventInput {
  slug: string;
  title: string;
  summary?: string | null;
  start_date: string;
  end_date: string;
  location_name?: string | null;
  location_address?: string | null;
  registration_code?: string;
}

function getSiteOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  const envUrl = import.meta.env.VITE_SITE_URL as string | undefined;
  return (envUrl || 'https://tslsustainability.com').replace(/\/$/, '');
}

function formatUtcCompact(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function formatOutlookIso(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function buildLocationString(event: CalendarSyncEventInput): string {
  return (
    [event.location_name, event.location_address].filter(Boolean).join(', ') || 'Accra, Ghana'
  );
}

function buildEventDescription(event: CalendarSyncEventInput): string {
  const origin = getSiteOrigin();
  const lines = [
    event.summary?.trim() || 'TSL Sustainability & TSL Academy executive event.',
    event.registration_code ? `Registration Code: ${event.registration_code}` : '',
    `Event details: ${origin}/events/${event.slug}`,
  ].filter(Boolean);
  return lines.join('\n\n');
}

export function buildGoogleCalendarUrl(event: CalendarSyncEventInput): string {
  const start = formatUtcCompact(event.start_date);
  const end = formatUtcCompact(event.end_date) || start;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${start}/${end}`,
    details: buildEventDescription(event),
    location: buildLocationString(event),
    ctz: 'Africa/Accra',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarUrl(event: CalendarSyncEventInput): string {
  const start = formatOutlookIso(event.start_date);
  const end = formatOutlookIso(event.end_date) || start;
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: event.title,
    startdt: start,
    enddt: end,
    body: buildEventDescription(event),
    location: buildLocationString(event),
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

export function buildOffice365CalendarUrl(event: CalendarSyncEventInput): string {
  const start = formatOutlookIso(event.start_date);
  const end = formatOutlookIso(event.end_date) || start;
  const params = new URLSearchParams({
    rru: 'addevent',
    subject: event.title,
    startdt: start,
    enddt: end,
    body: buildEventDescription(event),
    location: buildLocationString(event),
  });
  return `https://outlook.office.com/calendar/0/action/compose?${params.toString()}`;
}

export function buildYahooCalendarUrl(event: CalendarSyncEventInput): string {
  const start = formatUtcCompact(event.start_date);
  const end = formatUtcCompact(event.end_date) || start;
  const params = new URLSearchParams({
    v: '60',
    title: event.title,
    st: start,
    et: end,
    desc: buildEventDescription(event),
    in_loc: buildLocationString(event),
  });
  return `https://calendar.yahoo.com/?${params.toString()}`;
}

export function buildSingleEventIcsPath(event: CalendarSyncEventInput): string {
  const params = new URLSearchParams({ slug: event.slug });
  if (event.registration_code) {
    params.set('registration', event.registration_code);
  }
  return `/api/calendar?${params.toString()}`;
}

export function getCalendarFeedUrls(): { httpUrl: string; webcalUrl: string; path: string } {
  const origin = getSiteOrigin();
  const path = '/calendar.ics';
  const httpUrl = `${origin}${path}`;
  const webcalUrl = httpUrl.replace(/^https?:\/\//i, 'webcal://');
  return { httpUrl, webcalUrl, path };
}

/**
 * Attempts to download the server-generated RFC 5545 `.ics` file from `/api/calendar`,
 * falling back cleanly to the client-side `buildIcsDownload` generator if the API endpoint
 * is unavailable (e.g. static preview without middleware).
 */
export async function downloadEventIcs(event: CalendarSyncEventInput): Promise<void> {
  try {
    const res = await fetch(buildSingleEventIcsPath(event), {
      headers: { Accept: 'text/calendar' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('text/calendar')) {
      const text = await res.text();
      if (text.includes('BEGIN:VCALENDAR')) {
        const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${event.slug}.ics`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return;
      }
    }
  } catch {
    // Fall back to client-side ICS generator below
  }

  buildIcsDownload({
    slug: event.slug,
    title: event.title,
    summary: event.summary,
    start_date: event.start_date,
    end_date: event.end_date,
    location_name: event.location_name,
    location_address: event.location_address,
  });
}

export function isPosterOrFlyerImage(url: string | null | undefined): boolean {
  if (!url) return false;
  return /(banner|flyer|poster|roundtable|6b02e3aa6d99f)/i.test(url);
}

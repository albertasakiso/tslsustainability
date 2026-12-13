/**
 * RFC 5545 iCalendar (.ics) generator for TSL Sustainability & TSL Academy.
 * Produces compliant CRLF-delimited, 75-octet folded VCALENDAR feeds and
 * email-embeddable METHOD:REQUEST calendar invites with VALARM reminders.
 */

export interface CalendarEventInput {
  uid: string;
  title: string;
  description?: string | null;
  location?: string | null;
  url?: string | null;
  startDate: string | Date;
  endDate: string | Date;
  updatedAt?: string | Date | null;
  categories?: string[];
  status?: 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED';
  organizerName?: string;
  organizerEmail?: string;
  attendees?: { name?: string | null; email: string }[];
  sequence?: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a Date/ISO string as RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ
 */
export function formatIcsUtc(input: string | Date): string {
  const d = input instanceof Date ? input : new Date(input);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return (
    `${safe.getUTCFullYear()}` +
    `${pad2(safe.getUTCMonth() + 1)}` +
    `${pad2(safe.getUTCDate())}T` +
    `${pad2(safe.getUTCHours())}` +
    `${pad2(safe.getUTCMinutes())}` +
    `${pad2(safe.getUTCSeconds())}Z`
  );
}

/**
 * Escapes RFC 5545 TEXT values (\, ;, ,, newlines).
 */
export function escapeIcsText(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Escapes RFC 5545 quoted parameter values (e.g. CN="...").
 */
function sanitizeParam(value: string): string {
  return value.replace(/["\r\n;]/g, ' ').trim();
}

/**
 * Folds a single iCalendar content line to <= 75 octets per RFC 5545 §3.1.
 */
function foldIcsLine(line: string): string {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + chBytes > limit) {
      chunks.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      limit = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) chunks.push(current);
  return chunks.join('\r\n');
}

function sanitizeSingleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function buildVEventLines(ev: CalendarEventInput, includeAttendees: boolean): string[] {
  const dtStamp = formatIcsUtc(ev.updatedAt || new Date());
  const dtStart = formatIcsUtc(ev.startDate);
  const startMs = new Date(ev.startDate).getTime();
  const endMs = new Date(ev.endDate).getTime();
  // Ensure DTEND is strictly after DTSTART
  const safeEnd =
    Number.isFinite(endMs) && Number.isFinite(startMs) && endMs > startMs
      ? ev.endDate
      : new Date((Number.isFinite(startMs) ? startMs : Date.now()) + 2 * 60 * 60 * 1000);
  const dtEnd = formatIcsUtc(safeEnd);

  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:${sanitizeSingleLine(ev.uid)}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(ev.title)}`,
  ];

  if (ev.description) {
    lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
  }
  if (ev.location) {
    lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
  }
  if (ev.url) {
    lines.push(`URL:${sanitizeSingleLine(ev.url)}`);
  }
  if (ev.categories && ev.categories.length > 0) {
    lines.push(`CATEGORIES:${ev.categories.map((c) => escapeIcsText(c)).join(',')}`);
  }

  lines.push(`STATUS:${ev.status ?? 'CONFIRMED'}`);
  lines.push(`SEQUENCE:${ev.sequence ?? 0}`);
  lines.push('TRANSP:OPAQUE');

  if (ev.organizerEmail) {
    const orgName = sanitizeParam(ev.organizerName || 'TSL Sustainability & TSL Academy');
    lines.push(`ORGANIZER;CN="${orgName}":mailto:${sanitizeSingleLine(ev.organizerEmail)}`);
  }

  if (includeAttendees && ev.attendees && ev.attendees.length > 0) {
    for (const att of ev.attendees) {
      if (!att.email) continue;
      const cn = sanitizeParam(att.name || att.email);
      lines.push(
        `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN="${cn}":mailto:${sanitizeSingleLine(att.email)}`
      );
    }
  }

  // 24-hour reminder
  lines.push(
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder: ${ev.title} starts in 24 hours`)}`,
    'TRIGGER:-P1D',
    'END:VALARM'
  );

  // 1-hour reminder
  lines.push(
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder: ${ev.title} starts in 1 hour`)}`,
    'TRIGGER:-PT1H',
    'END:VALARM'
  );

  lines.push('END:VEVENT');
  return lines;
}

/**
 * Generates an RFC 5545 VCALENDAR document (`METHOD:PUBLISH` for feeds/downloads
 * or `METHOD:REQUEST` for email calendar invites).
 */
export function buildIcsCalendar(options: {
  method: 'PUBLISH' | 'REQUEST';
  calendarName?: string;
  timezone?: string;
  events: CalendarEventInput[];
}): string {
  const calName = options.calendarName || 'TSL Sustainability & TSL Academy Events';
  const tz = sanitizeSingleLine(options.timezone || 'Africa/Accra');
  const includeAttendees = options.method === 'REQUEST';

  const headerLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TSL Sustainability//TSL Academy Events//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${options.method}`,
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    `X-WR-TIMEZONE:${tz}`,
  ];

  const eventLines = options.events.flatMap((ev) =>
    buildVEventLines(ev, includeAttendees)
  );

  const allLines = [...headerLines, ...eventLines, 'END:VCALENDAR'];
  return allLines.map(foldIcsLine).join('\r\n') + '\r\n';
}

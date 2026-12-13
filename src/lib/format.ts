/**
 * Locale-aware formatting & pricing helpers for TSL Sustainability & TSL Academy.
 * Strictly uses Intl.DateTimeFormat and Intl.NumberFormat (no hardcoded date/currency strings).
 */

export function formatCurrency(amount: number | null | undefined, currency = 'GHS'): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Upon Request';
  }
  if (amount === 0) {
    return 'Complimentary';
  }
  try {
    return new Intl.NumberFormat('en-GH', {
      style: 'currency',
      currency: currency || 'GHS',
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${new Intl.NumberFormat('en-GH').format(amount)}`;
  }
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-GH').format(value);
}

export function formatDate(
  iso: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }
): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Accra',
    ...options,
  }).format(date);
}

export function formatDateRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime())) return '';
  if (Number.isNaN(end.getTime()) || start.toDateString() === end.toDateString()) {
    return formatDate(startIso);
  }
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Accra',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    if (typeof fmt.formatRange === 'function') {
      return fmt.formatRange(start, end);
    }
  } catch {
    // Fallback below
  }
  return `${formatDate(startIso, { day: 'numeric', month: 'short' })} – ${formatDate(endIso)}`;
}

export function formatTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime())) return '';
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Accra',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const startStr = fmt.format(start);
  if (Number.isNaN(end.getTime())) return `${startStr} GMT`;
  return `${startStr} – ${fmt.format(end)} GMT`;
}

export interface EventPricingQuote {
  unitPrice: number;
  regularPrice: number;
  isEarlyBirdActive: boolean;
  earlyBirdSavingsPerSeat: number;
  subtotal: number;
  groupDiscountApplied: boolean;
  groupDiscountPercent: number;
  groupDiscountAmount: number;
  totalAmount: number;
  effectivePerSeat: number;
  currency: string;
}

export function calculateEventPricing(
  event: {
    regular_price: number | null;
    early_bird_price: number | null;
    early_bird_deadline: string | null;
    group_discount_min_qty: number;
    group_discount_percent: number;
    currency: string;
  },
  participantCount: number,
  nowMs = Date.now()
): EventPricingQuote {
  const qty = Math.max(1, Math.min(100, Math.floor(participantCount || 1)));
  const regularPrice = Number(event.regular_price ?? 0);
  const earlyBirdPrice = event.early_bird_price !== null ? Number(event.early_bird_price) : null;
  const deadlineMs = event.early_bird_deadline ? new Date(event.early_bird_deadline).getTime() : 0;

  const isEarlyBirdActive = Boolean(
    earlyBirdPrice !== null &&
      earlyBirdPrice < regularPrice &&
      deadlineMs > 0 &&
      nowMs <= deadlineMs
  );

  const unitPrice = isEarlyBirdActive && earlyBirdPrice !== null ? earlyBirdPrice : regularPrice;
  const earlyBirdSavingsPerSeat =
    isEarlyBirdActive && earlyBirdPrice !== null ? Math.max(0, regularPrice - earlyBirdPrice) : 0;

  const subtotal = Math.round(unitPrice * qty * 100) / 100;
  const minQty = event.group_discount_min_qty || 3;
  const discountPct = Number(event.group_discount_percent || 0);
  const groupDiscountApplied = qty >= minQty && discountPct > 0 && subtotal > 0;
  const groupDiscountAmount = groupDiscountApplied
    ? Math.round(subtotal * (discountPct / 100) * 100) / 100
    : 0;
  const totalAmount = Math.max(0, Math.round((subtotal - groupDiscountAmount) * 100) / 100);
  const effectivePerSeat = qty > 0 ? Math.round((totalAmount / qty) * 100) / 100 : unitPrice;

  return {
    unitPrice,
    regularPrice,
    isEarlyBirdActive,
    earlyBirdSavingsPerSeat,
    subtotal,
    groupDiscountApplied,
    groupDiscountPercent: discountPct,
    groupDiscountAmount,
    totalAmount,
    effectivePerSeat,
    currency: event.currency || 'GHS',
  };
}

export function formatDeliveryMode(mode: string | null | undefined): string {
  switch (mode) {
    case 'in_person':
      return 'In-Person';
    case 'virtual':
      return 'Virtual Live';
    case 'hybrid':
      return 'Hybrid (In-Person & Virtual)';
    default:
      return 'In-Person';
  }
}

export function formatEventStatus(status: string | null | undefined): {
  label: string;
  tone: 'emerald' | 'amber' | 'slate' | 'rose';
} {
  switch (status) {
    case 'registration_open':
      return { label: 'Registration Open', tone: 'emerald' };
    case 'published':
      return { label: 'Upcoming', tone: 'emerald' };
    case 'sold_out':
      return { label: 'Sold Out', tone: 'amber' };
    case 'completed':
      return { label: 'Completed', tone: 'slate' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'rose' };
    default:
      return { label: 'Scheduled', tone: 'slate' };
  }
}

export function buildIcsDownload(event: {
  title: string;
  summary?: string | null;
  start_date: string;
  end_date: string;
  location_name?: string | null;
  location_address?: string | null;
  slug: string;
}): void {
  const formatIcsDate = (iso: string) => {
    const d = new Date(iso);
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  };
  const escapeIcs = (str: string) =>
    str.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const location = [event.location_name, event.location_address].filter(Boolean).join(', ') || 'Accra, Ghana';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TSL Sustainability & TSL Academy//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.slug}@tslsustainability.com`,
    `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
    `DTSTART:${formatIcsDate(event.start_date)}`,
    `DTEND:${formatIcsDate(event.end_date)}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `DESCRIPTION:${escapeIcs(event.summary ?? 'TSL Sustainability & TSL Academy executive event.')}`,
    `LOCATION:${escapeIcs(location)}`,
    `URL:https://tslsustainability.com/events/${event.slug}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.slug}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        return String(rec.title ?? rec.label ?? rec.name ?? rec.text ?? '');
      }
      return '';
    })
    .filter(Boolean);
}

export function asRecordArray<T extends Record<string, unknown>>(value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is T => Boolean(item && typeof item === 'object' && !Array.isArray(item)));
}

export function normalizePhoneHref(phone: string): string {
  const cleaned = phone.replace(/\(0\)/g, '').replace(/[^+\d]/g, '');
  return `tel:${cleaned}`;
}

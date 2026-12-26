/**
 * TSL Sustainability & TSL Academy — Expiring Registration QR Links
 * Shared pure browser + Node utilities (zero server-only imports).
 */

export type QrLinkTargetType = 'event' | 'academy_program';

export type QrLinkComputedStatus =
  | 'active'
  | 'expired'
  | 'revoked'
  | 'closed'
  | 'unpublished';

export interface QrLinkExpiryEvaluation {
  status: QrLinkComputedStatus;
  isActive: boolean;
  effectiveExpiresAt: string | null;
  reason: string;
}

export interface QrLinkEventTarget {
  id?: string;
  slug?: string | null;
  title?: string | null;
  status?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  registration_deadline?: string | null;
}

export interface QrLinkProgramTarget {
  id?: string;
  slug?: string | null;
  title?: string | null;
  is_published?: boolean | null;
}

export type QrLinkTargetSummary = QrLinkEventTarget | QrLinkProgramTarget;

export interface QrLinkEvaluationInput {
  target_type: QrLinkTargetType;
  auto_expire_with_event?: boolean | null;
  expires_at?: string | null;
  is_revoked?: boolean | null;
  revoked_at?: string | null;
}

export interface RegistrationQrLinkRecord {
  id: string;
  short_code: string;
  target_type: QrLinkTargetType;
  event_id: string | null;
  program_id: string | null;
  label: string;
  auto_expire_with_event: boolean;
  expires_at: string | null;
  is_revoked: boolean;
  revoked_at: string | null;
  scan_count: number;
  last_scanned_at: string | null;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  evaluation?: QrLinkExpiryEvaluation;
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_SHORT_CODE_RE = /^[A-Za-z0-9_-]{4,32}$/;
const CLOSED_EVENT_STATUSES = new Set(['completed', 'cancelled', 'archived', 'draft']);
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

interface ParsedBoundary {
  ms: number;
  iso: string;
  source: 'custom' | 'registration_deadline' | 'end_date';
}

function parseBoundaryTimestamp(
  raw: string | null | undefined,
  source: ParsedBoundary['source']
): ParsedBoundary | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const normalized = DATE_ONLY_RE.test(trimmed)
    ? `${trimmed}T23:59:59.000Z`
    : trimmed;
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return null;
  return { ms, iso: new Date(ms).toISOString(), source };
}

function formatUtcShortDate(ms: number): string {
  const dt = new Date(ms);
  const day = dt.getUTCDate();
  const month = SHORT_MONTHS[dt.getUTCMonth()] ?? 'Jan';
  const year = dt.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Computes the authoritative live status and effective expiration boundary for
 * a registration QR link against its target event or academy programme.
 */
export function evaluateQrLinkStatus(
  link: QrLinkEvaluationInput,
  target: QrLinkTargetSummary | null | undefined,
  nowMs: number = Date.now()
): QrLinkExpiryEvaluation {
  if (link.is_revoked) {
    const revokedBoundary =
      parseBoundaryTimestamp(link.revoked_at, 'custom') ??
      parseBoundaryTimestamp(link.expires_at, 'custom');
    return {
      status: 'revoked',
      isActive: false,
      effectiveExpiresAt: revokedBoundary?.iso ?? null,
      reason: 'This registration QR link was manually deactivated by TSL Sustainability.',
    };
  }

  if (link.target_type === 'event') {
    const eventTarget = (target ?? null) as QrLinkEventTarget | null;
    const customExp = parseBoundaryTimestamp(link.expires_at, 'custom');
    const autoExpire = link.auto_expire_with_event !== false;

    const candidates: ParsedBoundary[] = [];
    if (customExp) candidates.push(customExp);
    if (autoExpire && eventTarget) {
      const regDeadline = parseBoundaryTimestamp(
        eventTarget.registration_deadline,
        'registration_deadline'
      );
      const endDate = parseBoundaryTimestamp(eventTarget.end_date, 'end_date');
      if (regDeadline) candidates.push(regDeadline);
      if (endDate) candidates.push(endDate);
    }

    candidates.sort((a, b) => a.ms - b.ms);
    const earliest = candidates[0] ?? null;
    const effectiveExpiresAt = earliest?.iso ?? null;

    if (!eventTarget) {
      return {
        status: 'closed',
        isActive: false,
        effectiveExpiresAt,
        reason: 'The event linked to this registration QR code is no longer available.',
      };
    }

    const eventStatus = (eventTarget.status ?? '').trim().toLowerCase();
    if (CLOSED_EVENT_STATUSES.has(eventStatus)) {
      const closedReasons: Record<string, string> = {
        completed: 'This event has concluded and registration is now closed.',
        cancelled: 'This event has been cancelled and registration is closed.',
        archived: 'This event is archived and registration is closed.',
        draft: 'Registration for this event is not open yet.',
      };
      return {
        status: 'closed',
        isActive: false,
        effectiveExpiresAt,
        reason:
          closedReasons[eventStatus] ??
          'Registration for this event is currently closed.',
      };
    }

    if (earliest && earliest.ms <= nowMs) {
      const expiredReason =
        earliest.source === 'registration_deadline'
          ? 'The registration deadline for this event has passed.'
          : earliest.source === 'end_date'
            ? 'This event has ended and its registration QR link has automatically expired.'
            : 'This registration QR link has passed its scheduled expiry date.';
      return {
        status: 'expired',
        isActive: false,
        effectiveExpiresAt: earliest.iso,
        reason: expiredReason,
      };
    }

    return {
      status: 'active',
      isActive: true,
      effectiveExpiresAt,
      reason: 'Registration QR link is active and accepting scans.',
    };
  }

  // target_type === 'academy_program'
  const programTarget = (target ?? null) as QrLinkProgramTarget | null;
  const customExp = parseBoundaryTimestamp(link.expires_at, 'custom');
  const effectiveExpiresAt = customExp?.iso ?? null;

  if (!programTarget || programTarget.is_published === false) {
    return {
      status: 'unpublished',
      isActive: false,
      effectiveExpiresAt,
      reason: 'This academy programme is not currently published for public enrolment.',
    };
  }

  if (customExp && customExp.ms <= nowMs) {
    return {
      status: 'expired',
      isActive: false,
      effectiveExpiresAt: customExp.iso,
      reason: 'This academy programme enrolment QR link has passed its scheduled expiry date.',
    };
  }

  return {
    status: 'active',
    isActive: true,
    effectiveExpiresAt,
    reason: 'Programme enrolment QR link is active and accepting scans.',
  };
}

/**
 * Builds the canonical short scan URL (`/q/<CODE>`) for print flyers and brochures.
 */
export function buildShortQrUrl(shortCode: string, origin?: string): string {
  const cleanCode = (shortCode || '').trim().toUpperCase();
  const runtimeOrigin = (globalThis as { location?: { origin?: string } }).location?.origin;
  const fallbackOrigin = runtimeOrigin || 'https://www.tslsustainability.com';
  const cleanOrigin = (origin && origin.trim() ? origin.trim() : fallbackOrigin).replace(
    /\/+$/,
    ''
  );
  return `${cleanOrigin}/q/${encodeURIComponent(cleanCode)}`;
}

/**
 * Sanitizes a user-provided custom short code into uppercase `[A-Z0-9_-]`
 * (up to 32 characters). Pair with `isValidShortCode()` to enforce the 4-char minimum.
 */
export function sanitizeCustomShortCode(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]+/g, '')
    .slice(0, 32);
}

/**
 * Checks whether a short code satisfies the DB CHECK constraint (`^[A-Za-z0-9_-]{4,32}$`).
 */
export function isValidShortCode(code: string): boolean {
  return VALID_SHORT_CODE_RE.test((code || '').trim());
}

/**
 * Formats an expiry timestamp into a human-friendly countdown or past-date label.
 */
export function formatExpiryCountdown(
  iso: string | null,
  nowMs: number = Date.now()
): string {
  const parsed = parseBoundaryTimestamp(iso, 'custom');
  if (!parsed) {
    return 'No expiry set (Open Enrolment)';
  }

  if (parsed.ms <= nowMs) {
    return `Expired on ${formatUtcShortDate(parsed.ms)}`;
  }

  const diffMs = parsed.ms - nowMs;
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  if (totalMinutes < 60) {
    return `Expires in ${totalMinutes} ${totalMinutes === 1 ? 'minute' : 'minutes'}`;
  }

  const totalHours = Math.ceil(diffMs / 3600000);
  if (totalHours < 48) {
    return `Expires in ${totalHours} ${totalHours === 1 ? 'hour' : 'hours'}`;
  }

  const totalDays = Math.ceil(diffMs / 86400000);
  return `Expires in ${totalDays} ${totalDays === 1 ? 'day' : 'days'}`;
}

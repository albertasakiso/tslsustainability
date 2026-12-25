import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Images,
  MapPin,
  QrCode,
  Users,
  X,
} from 'lucide-react';
import { PartnersSponsorsSection } from '../../components/sections/PartnersSponsorsSection';

const AdCampaignEngine = lazy(() =>
  import('../../components/ads/AdCampaignEngine').then((m) => ({
    default: m.AdCampaignEngine,
  }))
);
import {
  CalendarFeedSubscribeButton,
  CalendarSyncMenu,
} from '../../components/events/CalendarSyncMenu';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardSkeleton,
  EmptyState,
  ListControlsBar,
  MediaFrame,
  PageHero,
  Pagination,
  PublicFormGuard,
  Section,
  Tabs,
  usePublicFormGuard,
  type ListActiveChip,
  type ListFilterConfig,
  type ListSortOption,
  type TabItem,
} from '../../components/ui';
import { useCms, type EventRow } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import {
  calculateEventPricing,
  formatCurrency,
  formatDate,
  formatDateRange,
  formatDeliveryMode,
  formatEventStatus,
  formatNumber,
  formatTimeRange,
} from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

type EventStatusFilter = 'upcoming' | 'completed' | 'all';
type EventDeliveryFilter = 'all' | 'in_person' | 'virtual' | 'hybrid';
type EventPaymentFilter = 'all' | 'online' | 'invoice_only' | 'free';
type EventSortKey = 'date_asc' | 'date_desc' | 'price_asc' | 'price_desc' | 'title_asc';

const EVENT_PAGE_SIZES = [6, 12, 24];
const DEFAULT_EVENT_PAGE_SIZE = 6;

const EVENT_MODE_OPTIONS = [
  { value: 'all', label: 'All Formats' },
  { value: 'in_person', label: 'In-Person' },
  { value: 'virtual', label: 'Virtual Live' },
  { value: 'hybrid', label: 'Hybrid' },
] as const;

const EVENT_PAYMENT_OPTIONS = [
  { value: 'all', label: 'All Payment Modes' },
  { value: 'online', label: 'Online + Invoice' },
  { value: 'invoice_only', label: 'Invoice Only' },
  { value: 'free', label: 'Complimentary' },
] as const;

const EVENT_SORT_OPTIONS: ListSortOption[] = [
  { value: 'date_asc', label: 'Soonest First' },
  { value: 'date_desc', label: 'Latest First' },
  { value: 'price_asc', label: 'Fee: Low to High' },
  { value: 'price_desc', label: 'Fee: High to Low' },
  { value: 'title_asc', label: 'Title A–Z' },
];

function parseEventStatus(raw: string | null): EventStatusFilter {
  if (raw === 'past' || raw === 'completed') return 'completed';
  if (raw === 'all') return 'all';
  return 'upcoming';
}

function parseEventMode(raw: string | null): EventDeliveryFilter {
  if (raw === 'in_person' || raw === 'virtual' || raw === 'hybrid') return raw;
  return 'all';
}

function parseEventPayment(raw: string | null): EventPaymentFilter {
  if (raw === 'online' || raw === 'invoice_only' || raw === 'free') return raw;
  return 'all';
}

function parseEventSort(raw: string | null, fallback: EventSortKey): EventSortKey {
  if (
    raw === 'date_asc' ||
    raw === 'date_desc' ||
    raw === 'price_asc' ||
    raw === 'price_desc' ||
    raw === 'title_asc'
  ) {
    return raw;
  }
  return fallback;
}

function parseEventPageSize(raw: string | null): number {
  const parsed = Number(raw);
  return EVENT_PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_EVENT_PAGE_SIZE;
}

function getTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
}

function getEventPaymentMode(ev: EventRow): Exclude<EventPaymentFilter, 'all'> {
  if (ev.require_payment === false) return 'free';
  const quote = calculateEventPricing(ev, 1);
  if (quote.unitPrice <= 0) return 'free';
  if (ev.online_payment_enabled === false) return 'invoice_only';
  return 'online';
}

function getEffectiveEventPrice(ev: EventRow): number {
  if (ev.require_payment === false) return 0;
  return calculateEventPricing(ev, 1).unitPrice;
}

function extractSpeakersText(speakers: unknown): string {
  if (!Array.isArray(speakers)) return '';
  return speakers
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        return [rec.name, rec.role, rec.organization]
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .join(' ');
      }
      return '';
    })
    .filter(Boolean)
    .join(' ');
}

function extractDateBadgeParts(startIso: string, endIso: string): {
  month: string;
  dayRange: string;
  year: string;
} {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime())) {
    return { month: 'TBD', dayRange: '—', year: '' };
  }
  const month = formatDate(startIso, { month: 'short' }).toUpperCase();
  const year = formatDate(startIso, { year: 'numeric' });
  const startDay = formatDate(startIso, { day: 'numeric' });
  const endDay = Number.isNaN(end.getTime()) ? '' : formatDate(endIso, { day: 'numeric' });
  const endMonth = Number.isNaN(end.getTime())
    ? ''
    : formatDate(endIso, { month: 'short' }).toUpperCase();

  const dayRange =
    endDay && endDay !== startDay && endMonth === month ? `${startDay}–${endDay}` : startDay;

  return { month, dayRange, year };
}

function isFutureEventDate(ev: EventRow, nowMs = Date.now()): boolean {
  const endTs = Date.parse(ev.end_date || ev.start_date);
  return Number.isFinite(endTs) ? endTs >= nowMs : true;
}

function isUpcomingEvent(ev: EventRow, nowMs = Date.now()): boolean {
  const statusOk =
    ev.status === 'registration_open' || ev.status === 'published' || ev.status === 'sold_out';
  return statusOk && isFutureEventDate(ev, nowMs);
}

function isCompletedOrPastEvent(ev: EventRow, nowMs = Date.now()): boolean {
  if (ev.status === 'completed') return true;
  if (ev.status === 'cancelled') return false;
  return !isFutureEventDate(ev, nowMs);
}

function isRegistrationCurrentlyOpen(ev: EventRow, nowMs = Date.now()): boolean {
  if (!(ev.status === 'registration_open' || ev.status === 'published')) return false;
  if (!isFutureEventDate(ev, nowMs)) return false;
  if (ev.capacity !== null && (ev.registered_count ?? 0) >= ev.capacity) return false;
  if (ev.registration_deadline) {
    const dl = Date.parse(ev.registration_deadline);
    if (Number.isFinite(dl) && dl < nowMs) return false;
  }
  return true;
}

function canJoinEventWaitlist(ev: EventRow, nowMs = Date.now()): boolean {
  if (ev.status === 'cancelled') return false;
  const isFull =
    ev.status === 'sold_out' ||
    (ev.capacity !== null && (ev.registered_count ?? 0) >= ev.capacity);
  const pastDeadline = Boolean(
    ev.registration_deadline &&
      Number.isFinite(Date.parse(ev.registration_deadline)) &&
      Date.parse(ev.registration_deadline) < nowMs
  );
  return (isFull || pastDeadline) && isFutureEventDate(ev, nowMs);
}

function EventWaitlistDialog({
  event,
  onClose,
}: {
  event: EventRow | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const orgId = useId();
  const seatsId = useId();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [seatsRequested, setSeatsRequested] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const open = Boolean(event);
  const waitlistGuard = usePublicFormGuard({ active: open && !submitted });
  useModalDialog(dialogRef, open, onClose, { lightDismiss: !submitting, preventClose: submitting });

  useEffect(() => {
    if (!event) return;
    setError(null);
    setGuardError(null);
    setSubmitted(false);
    setSeatsRequested(1);
  }, [event?.id]);

  async function handleWaitlistSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!event || submitting) return;
    setError(null);
    setGuardError(null);

    if (fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError('Enter a valid work email address.');
      return;
    }

    const captchaErr = waitlistGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/my-pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'join_waitlist',
          event_id: event.id,
          full_name: fullName.trim(),
          email: cleanEmail,
          phone: phone.trim() || undefined,
          organization: organization.trim() || undefined,
          seats_requested: Math.max(1, Math.min(50, seatsRequested)),
          guard: waitlistGuard.getGuardPayload(),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        error?: string;
      } | null;

      if (!res.ok || !json || json.ok === false) {
        const msg = json?.error || 'Could not add you to the cohort waitlist right now.';
        if (json?.code === 'captcha_failed') {
          setGuardError(msg);
          void waitlistGuard.resetChallenge(true);
        } else {
          setError(msg);
          if (json?.code !== 'rate_limited') void waitlistGuard.resetChallenge(true);
        }
        return;
      }

      setSubmitted(true);
      void waitlistGuard.resetChallenge(false);
    } catch {
      setError('Network error while joining the cohort waitlist. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!event) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
      {...getClosedByProps(submitting ? 'none' : 'any')}
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#024526] px-5 py-4 text-white">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wider text-amber-200 uppercase">
            Priority Cohort Waitlist
          </p>
          <h2 id={headingId} className="mt-0.5 text-base font-bold text-white">
            {event.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Close cohort waitlist dialog"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
        >
          <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="p-5">
        {submitted ? (
          <div role="status" className="py-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#024526]" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="mt-3 text-lg font-bold text-slate-900">Waitlist Place Reserved</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Our Accra coordination desk has recorded your priority waitlist request for{' '}
              <strong>{seatsRequested}</strong> {seatsRequested === 1 ? 'seat' : 'seats'} and will
              notify <strong>{email.trim().toLowerCase()}</strong> as soon as seats open or the next
              cohort dates are released.
            </p>
            <div className="mt-5">
              <Button variant="primary" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleWaitlistSubmit(e)} noValidate className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-600">
              This cohort is currently at capacity or past its standard registration cutoff. Join the
              priority waitlist to receive first notice if seats open or when the next intake launches.
            </p>

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <p>{error}</p>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor={nameId} className="block text-xs font-semibold text-slate-800">
                  Full Name <span className="text-rose-700">*</span>
                </label>
                <input
                  id={nameId}
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor={emailId} className="block text-xs font-semibold text-slate-800">
                  Work Email <span className="text-rose-700">*</span>
                </label>
                <input
                  id={emailId}
                  type="email"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor={phoneId} className="block text-xs font-semibold text-slate-800">
                  Telephone / WhatsApp
                </label>
                <input
                  id={phoneId}
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+233 244 000 000"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor={orgId} className="block text-xs font-semibold text-slate-800">
                  Organization
                </label>
                <input
                  id={orgId}
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Organization name"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor={seatsId} className="block text-xs font-semibold text-slate-800">
                  Seats Needed
                </label>
                <input
                  id={seatsId}
                  type="number"
                  min={1}
                  max={50}
                  value={seatsRequested}
                  onChange={(e) =>
                    setSeatsRequested(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900"
                />
              </div>
            </div>

            <PublicFormGuard guard={waitlistGuard} compact error={guardError} />

            <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-3">
              <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={submitting} loadingText="Joining…">
                Join Cohort Waitlist
              </Button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

export function EventsPage() {
  const { events, articles, settings, loading, getSection, isSectionVisible, openEventRegistration } =
    useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const heroSection = getSection('events', 'hero');
  const calendarBar = getSection('events', 'calendar_bar');
  const showCalendarBar = isSectionVisible('events', 'calendar_bar');
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const [callbackStatus, setCallbackStatus] = useState<{
    checked: boolean;
    ok?: boolean;
    code?: string;
    registrationCode?: string | null;
    message?: string;
  }>({ checked: false });
  const [waitlistEvent, setWaitlistEvent] = useState<EventRow | null>(null);
  const autoPivotedRef = useRef(false);

  const hasExplicitStatusParam = searchParams.has('status');
  const statusFilter = parseEventStatus(searchParams.get('status'));
  const modeFilter = parseEventMode(searchParams.get('mode'));
  const selectedCategory = searchParams.get('category') || 'all';
  const paymentFilter = parseEventPayment(searchParams.get('payment'));
  const query = searchParams.get('q') || '';
  const defaultSort: EventSortKey = statusFilter === 'upcoming' ? 'date_asc' : 'date_desc';
  const rawSortParam = searchParams.get('sort');
  const sort = parseEventSort(rawSortParam, defaultSort);
  const pageSize = parseEventPageSize(searchParams.get('per_page'));
  const rawPage = Number(searchParams.get('page') || '1');
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  // Handle gateway redirect callbacks landing on /events/payment-callback or ?cancelled=<REG_CODE>
  useEffect(() => {
    const reference =
      searchParams.get('reference') ||
      searchParams.get('trxref') ||
      searchParams.get('tx_ref') ||
      searchParams.get('session_id');
    const transactionId = searchParams.get('transaction_id');
    const sessionId = searchParams.get('session_id');
    const provider = searchParams.get('provider');
    const regParam = searchParams.get('reg');
    const cancelledReg = searchParams.get('cancelled');

    if (!reference && !transactionId) {
      if (cancelledReg) {
        setCallbackStatus({
          checked: true,
          ok: false,
          code: 'cancelled',
          registrationCode: cancelledReg,
          message: `Online checkout was cancelled before settlement. Your registration (${cancelledReg}) remains saved — open My Pass & Receipts to settle by Bank Transfer / Corporate Proforma Invoice or retry later.`,
        });
      }
      return;
    }

    const financeEmail = settings.primary_email || 'info@tslsustainability.com';
    const financePhone = settings.support_phone || '+233 244 641 447';

    let cancelled = false;
    async function confirmCallback() {
      try {
        const res = await fetch('/api/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify',
            reference: reference || undefined,
            transaction_id: transactionId || sessionId || undefined,
            provider_key: provider || undefined,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          verified?: boolean;
          code?: string;
          retry_after_seconds?: number;
          status?: string;
          payment_status?: string;
          message?: string;
          error?: string;
        };
        const isConfirmed = Boolean(res.ok && data.ok && data.verified === true);
        const displayRef = reference || transactionId || '';
        const statusLabel =
          data.status ?? data.payment_status ?? (isConfirmed ? 'paid' : 'pending confirmation');
        const rawCode = (data.code || '').trim().toLowerCase();
        const errCode =
          rawCode === 'online_payments_paused' || res.status === 503
            ? 'online_payments_paused'
            : rawCode === 'payment_rate_limited' || rawCode === 'rate_limited' || res.status === 429
              ? 'payment_rate_limited'
              : rawCode === 'fraud_blocked' || res.status === 403
                ? 'fraud_blocked'
                : undefined;

        const retryHeader = Number(res.headers.get('Retry-After'));
        const retrySec =
          typeof data.retry_after_seconds === 'number' && data.retry_after_seconds > 0
            ? data.retry_after_seconds
            : Number.isFinite(retryHeader) && retryHeader > 0
              ? retryHeader
              : undefined;
        const retryWait = retrySec
          ? retrySec < 60
            ? `${Math.ceil(retrySec)} seconds`
            : `${Math.ceil(retrySec / 60)} minute${Math.ceil(retrySec / 60) === 1 ? '' : 's'}`
          : 'a few minutes';

        if (!cancelled) {
          let message: string;
          if (isConfirmed) {
            message =
              data.message ||
              `Payment reference ${displayRef} confirmed (${statusLabel}). Your registration is active.`;
          } else if (errCode === 'online_payments_paused') {
            message =
              data.error ||
              data.message ||
              'Online payment checkout is temporarily paused for security maintenance. Your registration remains recorded — open My Pass & Receipts for your Bank Transfer / Corporate Proforma Invoice.';
          } else if (errCode === 'payment_rate_limited') {
            message =
              data.error ||
              data.message ||
              `Too many payment status checks were received. Please wait ${retryWait} before refreshing again and avoid rapid retries.`;
          } else if (errCode === 'fraud_blocked') {
            message =
              data.error ||
              data.message ||
              `Payment reference ${displayRef}${regParam ? ` (Reg: ${regParam})` : ''} requires manual confirmation by TSL Finance. Contact ${financeEmail} or ${financePhone} with your registration code for prompt assistance.`;
          } else {
            message =
              data.error ||
              data.message ||
              `Payment reference ${displayRef} has not been confirmed yet (status: ${statusLabel}).`;
          }

          setCallbackStatus({
            checked: true,
            ok: isConfirmed,
            code: errCode,
            registrationCode: regParam,
            message,
          });
        }
      } catch {
        if (!cancelled) {
          setCallbackStatus({
            checked: true,
            ok: false,
            registrationCode: regParam,
            message:
              'Unable to reach the payment status service right now. Please check your confirmation email or retrieve your status in My Pass & Receipts.',
          });
        }
      }
    }
    void confirmCallback();
    return () => {
      cancelled = true;
    };
  }, [searchParams, settings.primary_email, settings.support_phone]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      if (ev.category) set.add(ev.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [events]);

  const activeCategory = useMemo(() => {
    if (selectedCategory === 'all') return 'all';
    const exact = categories.find((c) => c === selectedCategory);
    if (exact) return exact;
    const lower = selectedCategory.toLowerCase();
    return categories.find((c) => c.toLowerCase() === lower) ?? 'all';
  }, [selectedCategory, categories]);

  const counts = useMemo(() => {
    const nowMs = Date.now();
    let upcoming = 0;
    let completed = 0;
    for (const ev of events) {
      if (isUpcomingEvent(ev, nowMs)) upcoming += 1;
      if (isCompletedOrPastEvent(ev, nowMs)) completed += 1;
    }
    return { upcoming, completed, all: events.length };
  }, [events]);

  // Auto-pivot /events away from empty Upcoming tab cleanly to Past Archive when 0 future events are open
  useEffect(() => {
    if (
      !loading &&
      events.length > 0 &&
      !hasExplicitStatusParam &&
      counts.upcoming === 0 &&
      !autoPivotedRef.current
    ) {
      autoPivotedRef.current = true;
      const next = new URLSearchParams(searchParams);
      next.set('status', counts.completed > 0 ? 'completed' : 'all');
      setSearchParams(next, { replace: true });
    }
  }, [
    loading,
    events.length,
    hasExplicitStatusParam,
    counts.upcoming,
    counts.completed,
    searchParams,
    setSearchParams,
  ]);

  const filteredAndSorted = useMemo(() => {
    const nowMs = Date.now();
    const needle = query.trim().toLowerCase();
    const list = events.filter((ev) => {
      if (statusFilter === 'upcoming' && !isUpcomingEvent(ev, nowMs)) return false;
      if (statusFilter === 'completed' && !isCompletedOrPastEvent(ev, nowMs)) return false;
      if (modeFilter !== 'all' && ev.delivery_mode !== modeFilter) return false;
      if (activeCategory !== 'all' && ev.category !== activeCategory) return false;
      if (paymentFilter !== 'all' && getEventPaymentMode(ev) !== paymentFilter) return false;

      if (!needle) return true;
      const haystack = [
        ev.title,
        ev.subtitle ?? '',
        ev.summary ?? '',
        ev.location_name ?? '',
        ev.location_address ?? '',
        ev.category ?? '',
        extractSpeakersText(ev.speakers),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });

    const sorted = [...list];
    if (sort === 'date_asc') {
      sorted.sort(
        (a, b) =>
          getTimestamp(a.start_date) - getTimestamp(b.start_date) ||
          a.title.localeCompare(b.title)
      );
    } else if (sort === 'date_desc') {
      sorted.sort(
        (a, b) =>
          getTimestamp(b.start_date) - getTimestamp(a.start_date) ||
          a.title.localeCompare(b.title)
      );
    } else if (sort === 'price_asc') {
      sorted.sort(
        (a, b) =>
          getEffectiveEventPrice(a) - getEffectiveEventPrice(b) ||
          getTimestamp(a.start_date) - getTimestamp(b.start_date) ||
          a.title.localeCompare(b.title)
      );
    } else if (sort === 'price_desc') {
      sorted.sort(
        (a, b) =>
          getEffectiveEventPrice(b) - getEffectiveEventPrice(a) ||
          getTimestamp(a.start_date) - getTimestamp(b.start_date) ||
          a.title.localeCompare(b.title)
      );
    } else if (sort === 'title_asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    }

    return sorted;
  }, [events, statusFilter, modeFilter, activeCategory, paymentFilter, query, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEvents = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  const pastArchivePreview = useMemo(() => {
    const nowMs = Date.now();
    return events
      .filter((ev) => isCompletedOrPastEvent(ev, nowMs))
      .sort((a, b) => getTimestamp(b.start_date) - getTimestamp(a.start_date));
  }, [events]);

  // Map completed events to matching Insights recap articles when available
  function findRecapArticleSlug(ev: EventRow): string | null {
    const lowerSlug = ev.slug.toLowerCase();
    const match = articles.find(
      (art) =>
        (lowerSlug.includes('summit') && art.slug.toLowerCase().includes('summit')) ||
        (lowerSlug.includes('roundtable') && art.slug.toLowerCase().includes('roundtable'))
    );
    return match ? match.slug : null;
  }

  usePageSeo({
    title: 'Workshops, Roundtables & ESG Summits',
    description:
      'Register online for TSL Sustainability and TSL Academy executive workshops, IFRS S1 and S2 intensive cohorts, roundtables, and Africa Global ESG Summits with QR passes and calendar sync.',
    path: '/events',
    image: `${TSL_STORAGE_PUBLIC_BASE}/events/panel.webp`,
    jsonLd: [
      buildWebPageJsonLd({
        type: 'CollectionPage',
        name: 'Workshops, Roundtables & ESG Summits',
        description:
          'Upcoming and archived TSL Sustainability and TSL Academy executive workshops, IFRS S1 and S2 cohorts, and Africa Global ESG Summits.',
        path: '/events',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Events', path: '/events' },
      ]),
    ],
  });

  function updateParams(next: {
    status?: EventStatusFilter;
    mode?: EventDeliveryFilter;
    category?: string;
    payment?: EventPaymentFilter;
    q?: string;
    sort?: EventSortKey;
    page?: number;
    perPage?: number;
  }) {
    const nextStatus = next.status ?? statusFilter;
    const nextMode = next.mode ?? modeFilter;
    const nextCategory = next.category ?? activeCategory;
    const nextPayment = next.payment ?? paymentFilter;
    const nextQ = next.q !== undefined ? next.q : query.trim();
    const nextDefaultSort: EventSortKey = nextStatus === 'upcoming' ? 'date_asc' : 'date_desc';
    const nextSort =
      next.sort !== undefined
        ? next.sort
        : next.status !== undefined && !rawSortParam
          ? nextDefaultSort
          : sort;
    const nextPerPage = next.perPage ?? pageSize;
    const nextPage = next.page ?? 1;

    const p = new URLSearchParams();
    if (nextStatus !== 'upcoming') p.set('status', nextStatus);
    if (nextMode !== 'all') p.set('mode', nextMode);
    if (nextCategory && nextCategory !== 'all') p.set('category', nextCategory);
    if (nextPayment !== 'all') p.set('payment', nextPayment);
    if (nextQ.trim().length > 0) p.set('q', nextQ);
    if (nextSort !== nextDefaultSort) p.set('sort', nextSort);
    if (nextPage > 1) p.set('page', String(nextPage));
    if (nextPerPage !== DEFAULT_EVENT_PAGE_SIZE) p.set('per_page', String(nextPerPage));
    setSearchParams(p, { replace: true });
  }

  function scrollToResultsTop() {
    resultsTopRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  const statusTabs: TabItem[] = [
    { id: 'upcoming', label: 'Upcoming', count: counts.upcoming },
    { id: 'completed', label: 'Past Archive', count: counts.completed },
    { id: 'all', label: 'All', count: counts.all },
  ];

  const filterConfigs = useMemo<ListFilterConfig[]>(
    () => [
      {
        key: 'mode',
        label: 'Delivery Mode',
        value: modeFilter,
        options: EVENT_MODE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
        onChange: (nextMode) => updateParams({ mode: parseEventMode(nextMode), page: 1 }),
      },
      {
        key: 'category',
        label: 'Category',
        value: activeCategory,
        options: [
          { value: 'all', label: 'All Categories' },
          ...categories.map((cat) => ({ value: cat, label: cat })),
        ],
        onChange: (nextCategory) => updateParams({ category: nextCategory, page: 1 }),
      },
      {
        key: 'payment',
        label: 'Payment Mode',
        value: paymentFilter,
        options: EVENT_PAYMENT_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
        onChange: (nextPayment) =>
          updateParams({ payment: parseEventPayment(nextPayment), page: 1 }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      modeFilter,
      activeCategory,
      categories,
      paymentFilter,
      statusFilter,
      query,
      sort,
      pageSize,
      rawSortParam,
    ]
  );

  const activeChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (statusFilter !== 'upcoming') {
      const statusLabel = statusFilter === 'completed' ? 'Past Archive' : 'All';
      chips.push({
        key: 'status',
        label: `Status: ${statusLabel}`,
        onRemove: () => updateParams({ status: 'upcoming', page: 1 }),
      });
    }
    if (modeFilter !== 'all') {
      const modeLabel =
        EVENT_MODE_OPTIONS.find((opt) => opt.value === modeFilter)?.label ?? modeFilter;
      chips.push({
        key: 'mode',
        label: `Mode: ${modeLabel}`,
        onRemove: () => updateParams({ mode: 'all', page: 1 }),
      });
    }
    if (activeCategory !== 'all') {
      chips.push({
        key: 'category',
        label: `Category: ${activeCategory}`,
        onRemove: () => updateParams({ category: 'all', page: 1 }),
      });
    }
    if (paymentFilter !== 'all') {
      const paymentLabel =
        EVENT_PAYMENT_OPTIONS.find((opt) => opt.value === paymentFilter)?.label ?? paymentFilter;
      chips.push({
        key: 'payment',
        label: `Payment: ${paymentLabel}`,
        onRemove: () => updateParams({ payment: 'all', page: 1 }),
      });
    }
    if (query.trim()) {
      chips.push({
        key: 'q',
        label: `Search: “${query.trim()}”`,
        onRemove: () => updateParams({ q: '', page: 1 }),
      });
    }
    if (sort !== defaultSort) {
      const sortLabel = EVENT_SORT_OPTIONS.find((opt) => opt.value === sort)?.label ?? sort;
      chips.push({
        key: 'sort',
        label: `Sorted: ${sortLabel}`,
        onRemove: () => updateParams({ sort: defaultSort, page: 1 }),
      });
    }
    return chips;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    statusFilter,
    modeFilter,
    activeCategory,
    paymentFilter,
    query,
    sort,
    defaultSort,
    pageSize,
    rawSortParam,
  ]);

  const startIdx = filteredAndSorted.length > 0 ? (safePage - 1) * pageSize + 1 : 0;
  const endIdx = Math.min(filteredAndSorted.length, safePage * pageSize);
  const statusContextLabel =
    statusFilter === 'upcoming'
      ? 'upcoming'
      : statusFilter === 'completed'
        ? 'past archive'
        : 'published';

  const summaryText =
    filteredAndSorted.length === 0
      ? `0 matching events out of ${formatNumber(events.length)} published ${
          events.length === 1 ? 'event' : 'events'
        }.`
      : `Showing ${formatNumber(startIdx)}–${formatNumber(endIdx)} of ${formatNumber(
          filteredAndSorted.length
        )} ${statusContextLabel} ${filteredAndSorted.length === 1 ? 'event' : 'events'}${
          activeCategory !== 'all' ? ` in ${activeCategory}` : ''
        }${query.trim() ? ` matching “${query.trim()}”` : ''}.`;

  return (
    <>
      <PageHero
        eyebrow={heroSection?.eyebrow || 'Workshops, Roundtables & Summits'}
        title={heroSection?.title || 'TSL Sustainability & TSL Academy Events'}
        lede={
          heroSection?.subtitle ||
          'Register for upcoming IFRS S1 and S2 executive workshops and virtual clinics, or browse archives of our Accra roundtables and the Africa Global ESG Summit.'
        }
        mediaUrl={heroSection?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/panel.webp`}
        mediaAlt={heroSection?.media_alt || 'Panel speakers during a TSL Sustainability summit in Accra'}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Events' }]}
      />

      <Section tone="plain" padding="md" container="default">
        {callbackStatus.checked ? (
          <div
            role={callbackStatus.ok ? 'status' : 'alert'}
            aria-live="polite"
            className={`mb-8 flex flex-col justify-between gap-3 rounded-xl border p-4 text-sm font-medium sm:flex-row sm:items-center ${
              callbackStatus.ok
                ? 'border-emerald-200 bg-emerald-50 text-[#024526]'
                : callbackStatus.code === 'fraud_blocked'
                  ? 'border-rose-200 bg-rose-50 text-rose-950'
                  : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <p className="min-w-0 flex-1">{callbackStatus.message}</p>
            {!callbackStatus.ok ? (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  to={
                    callbackStatus.registrationCode
                      ? `/my-pass?code=${encodeURIComponent(callbackStatus.registrationCode)}`
                      : '/my-pass'
                  }
                  className="inline-flex min-h-11 items-center rounded-xl border border-current/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#024526] transition-colors hover:bg-[#EFFDFC]"
                >
                  Open My Pass &amp; Proforma Invoice
                </Link>
                <Link
                  to="/my-pass?tab=dispute"
                  className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-xs font-semibold underline underline-offset-2"
                >
                  Payment Support
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Live Calendar Feed Utility Bar */}
        {showCalendarBar ? (
          <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-[#0C6460]/20 bg-[#EFFDFC]/70 p-4 sm:flex-row sm:items-center sm:px-6">
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase break-words [overflow-wrap:anywhere]">
                {calendarBar?.eyebrow || 'Calendar Sync'}
              </p>
              <p className="mt-0.5 text-sm text-slate-700 break-words [overflow-wrap:anywhere]">
                {calendarBar?.subtitle ||
                  calendarBar?.title ||
                  'Subscribe to the live TSL Academy events feed to receive new workshop cohorts and roundtables directly in your calendar application.'}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <ButtonLink
                to="/my-pass"
                variant="secondary"
                size="sm"
                iconLeft={<QrCode className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
              >
                My Pass &amp; Receipts
              </ButtonLink>
              <CalendarFeedSubscribeButton />
            </div>
          </div>
        ) : null}

        {/* URL-Synced Status Tabs + Unified Search, Multi-Facet Filters & Sort */}
        <div ref={resultsTopRef} className="scroll-mt-24 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 pt-3.5 pb-2 shadow-[var(--shadow-xs)] sm:px-5">
            <p className="mb-1.5 text-[11px] font-semibold tracking-[0.12em] text-slate-600 uppercase">
              Event Status
            </p>
            <Tabs
              items={statusTabs}
              value={statusFilter}
              onChange={(nextStatus) =>
                updateParams({ status: parseEventStatus(nextStatus), page: 1 })
              }
              ariaLabel="Filter events by status"
              tabsOnly
            />
          </div>

          <ListControlsBar
            ariaLabel="Search, filter, and sort events"
            searchLabel="Search Events, Venues & Speakers"
            searchPlaceholder="Search IFRS, Accra, Labadi, speaker name…"
            searchValue={query}
            onSearchChange={(nextQ) => updateParams({ q: nextQ, page: 1 })}
            filters={filterConfigs}
            sortLabel="Sort by"
            sortValue={sort}
            sortOptions={EVENT_SORT_OPTIONS}
            onSortChange={(nextSort) =>
              updateParams({ sort: parseEventSort(nextSort, defaultSort), page: 1 })
            }
            activeChips={activeChips}
            onClearAll={() => setSearchParams({}, { replace: true })}
            summaryText={summaryText}
          />
        </div>

        {/* Events List */}
        <div className="mt-8">
          <h2 className="visually-hidden">Events Directory</h2>
          {loading && events.length === 0 ? (
            <CardSkeleton count={4} />
          ) : filteredAndSorted.length === 0 ? (
            <EmptyState
              title="No Events Matched Your Filters"
              description="Reset the status, delivery mode, category, payment mode, or search query to browse upcoming TSL Academy workshops and past flagship summits."
              actionLabel="View All Events"
              onAction={() => setSearchParams({ status: 'all' }, { replace: true })}
            />
          ) : (
            <div className="space-y-8">
              <div className="space-y-6">
                {paginatedEvents.map((ev) => {
                  const quote = calculateEventPricing(ev, 1);
                  const groupMin = Math.max(3, ev.group_discount_min_qty || 3);
                  const groupQuote = calculateEventPricing(ev, groupMin);
                  const nowMs = Date.now();
                  const isPastDate = !isFutureEventDate(ev, nowMs);
                  const status = formatEventStatus(isPastDate ? 'completed' : ev.status);
                  const canRegister = isRegistrationCurrentlyOpen(ev, nowMs);
                  const waitlistAvailable = canJoinEventWaitlist(ev, nowMs);
                  const paymentMode = getEventPaymentMode(ev);
                  const paymentBadge =
                    paymentMode === 'free'
                      ? { label: 'Complimentary', tone: 'emerald' as const }
                      : paymentMode === 'invoice_only'
                        ? { label: 'Invoice Only', tone: 'amber' as const }
                        : { label: 'Online + Invoice', tone: 'slate' as const };
                  const dateBadge = extractDateBadgeParts(ev.start_date, ev.end_date);
                  const recapSlug =
                    isCompletedOrPastEvent(ev, nowMs) ? findRecapArticleSlug(ev) : null;

                  return (
                    <article
                      key={ev.id}
                      className="overflow-visible rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-xs)] transition-[box-shadow,border-color] duration-200 hover:border-[#0C6460]/35 hover:shadow-[var(--shadow-md)]"
                    >
                      <div className="grid lg:grid-cols-12">
                        {/* Media Column */}
                        <div className="overflow-hidden rounded-t-2xl border-b border-slate-200 bg-slate-900/5 lg:col-span-4 lg:rounded-t-none lg:rounded-l-2xl lg:border-r lg:border-b-0">
                          <MediaFrame
                            src={
                              ev.cover_image_url ||
                              `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`
                            }
                            alt={ev.title}
                            ratio="auto"
                            width={640}
                            height={480}
                            className="aspect-[4/3] w-full rounded-none border-0 lg:aspect-auto lg:h-full lg:min-h-64"
                          />
                        </div>

                        {/* Event Editorial Content */}
                        <div className="flex min-w-0 flex-col justify-between p-6 sm:p-8 lg:col-span-8">
                          <div>
                            <div className="flex items-start gap-4">
                              {/* Architectural Date Block */}
                              <div
                                aria-hidden="true"
                                className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] px-2 py-2.5 text-center tabular-nums"
                              >
                                <span className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
                                  {dateBadge.month}
                                </span>
                                <span className="mt-0.5 font-display text-lg leading-tight font-extrabold text-[#024526]">
                                  {dateBadge.dayRange}
                                </span>
                                <span className="mt-0.5 text-[10px] font-semibold text-slate-600">
                                  {dateBadge.year}
                                </span>
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge label={status.label} tone={status.tone} />
                                  <Badge label={formatDeliveryMode(ev.delivery_mode)} tone="teal" />
                                  {ev.category ? <Badge label={ev.category} tone="slate" /> : null}
                                  {canRegister ? (
                                    <Badge label={paymentBadge.label} tone={paymentBadge.tone} />
                                  ) : null}
                                </div>

                                <h3 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                                  <Link
                                    to={`/events/${ev.slug}`}
                                    className="transition-colors hover:text-[#0C6460]"
                                  >
                                    {ev.title}
                                  </Link>
                                </h3>
                              </div>
                            </div>

                            {ev.summary ? (
                              <p className="mt-3.5 text-sm leading-relaxed text-slate-600">
                                {ev.summary}
                              </p>
                            ) : null}

                            <ul
                              role="list"
                              className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-slate-700"
                            >
                              <li className="flex items-center gap-1.5">
                                <Calendar
                                  className="h-4 w-4 shrink-0 text-[#0C6460]"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span className="visually-hidden">Dates: </span>
                                <span>{formatDateRange(ev.start_date, ev.end_date)}</span>
                              </li>
                              <li className="flex items-center gap-1.5 tabular-nums">
                                <Clock
                                  className="h-4 w-4 shrink-0 text-[#0C6460]"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span className="visually-hidden">Daily hours: </span>
                                <span>{formatTimeRange(ev.start_date, ev.end_date)}</span>
                              </li>
                              {ev.location_name ? (
                                <li className="flex items-center gap-1.5">
                                  <MapPin
                                    className="h-4 w-4 shrink-0 text-[#0C6460]"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span className="visually-hidden">Venue: </span>
                                  <span>{ev.location_name}</span>
                                </li>
                              ) : null}
                              {ev.capacity && canRegister ? (
                                <li className="flex items-center gap-1.5 tabular-nums">
                                  <Users
                                    className="h-4 w-4 shrink-0 text-[#0C6460]"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span className="visually-hidden">Availability: </span>
                                  <span>
                                    {formatNumber(Math.max(0, ev.capacity - ev.registered_count))} of{' '}
                                    {formatNumber(ev.capacity)} seats available
                                  </span>
                                </li>
                              ) : null}
                            </ul>
                          </div>

                          {/* Pricing & Actions Footer */}
                          <div className="mt-6 flex flex-col justify-between gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-end">
                            <div className="min-w-0">
                              {canRegister && paymentMode === 'free' ? (
                                <div>
                                  <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                                    Delegate Fee
                                  </p>
                                  <p className="mt-0.5 text-xl font-extrabold text-[#024526]">
                                    Complimentary
                                  </p>
                                </div>
                              ) : canRegister && ev.regular_price !== null ? (
                                <div>
                                  <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                                    {ev.group_discount_percent > 0 ? 'Fee From' : 'Delegate Fee'}
                                  </p>
                                  <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                                    <span className="text-xl font-extrabold text-[#024526] tabular-nums">
                                      {formatCurrency(
                                        ev.group_discount_percent > 0
                                          ? groupQuote.effectivePerSeat
                                          : quote.unitPrice,
                                        quote.currency
                                      )}
                                    </span>
                                    {quote.isEarlyBirdActive ? (
                                      <>
                                        <span className="text-sm text-slate-600 line-through tabular-nums">
                                          {formatCurrency(quote.regularPrice, quote.currency)}
                                        </span>
                                        <Badge label="Early-Bird Active" tone="amber" />
                                      </>
                                    ) : null}
                                  </div>
                                  {ev.group_discount_percent > 0 ? (
                                    <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                      Single seat {formatCurrency(quote.unitPrice, quote.currency)} ·{' '}
                                      {ev.group_discount_percent}% off for {groupMin}+ delegates
                                    </p>
                                  ) : null}
                                </div>
                              ) : (
                                <div>
                                  <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                                    Archive Record
                                  </p>
                                  <p className="mt-0.5 text-sm font-semibold text-slate-700">
                                    Completed Convening &amp; Highlights
                                  </p>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                              {canRegister ? (
                                <>
                                  <Button
                                    variant="primary"
                                    data-cta={`events_list_register_${ev.slug}`}
                                    onClick={() => openEventRegistration(ev)}
                                    iconRight={
                                      <ArrowRight
                                        className="h-4 w-4"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    }
                                  >
                                    Register Online
                                  </Button>
                                  <ButtonLink to={`/events/${ev.slug}`} variant="secondary">
                                    Agenda &amp; Pricing
                                  </ButtonLink>
                                  <CalendarSyncMenu event={ev} variant="compact" align="end" />
                                </>
                              ) : waitlistAvailable ? (
                                <>
                                  <Button
                                    variant="primary"
                                    onClick={() => setWaitlistEvent(ev)}
                                    iconRight={
                                      <ArrowRight
                                        className="h-4 w-4"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    }
                                  >
                                    Join Cohort Waitlist
                                  </Button>
                                  <ButtonLink to={`/events/${ev.slug}`} variant="secondary">
                                    Event Details
                                  </ButtonLink>
                                </>
                              ) : (
                                <>
                                  <ButtonLink to={`/events/${ev.slug}`} variant="secondary">
                                    Event Archive
                                  </ButtonLink>
                                  {recapSlug ? (
                                    <ButtonLink
                                      to={`/insights/${recapSlug}`}
                                      variant="ghost"
                                      className="border border-slate-200"
                                      iconLeft={
                                        <BookOpen
                                          className="h-4 w-4 text-[#0C6460]"
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                      }
                                    >
                                      Read Recap
                                    </ButtonLink>
                                  ) : null}
                                  <ButtonLink
                                    to="/gallery"
                                    variant="ghost"
                                    className="border border-slate-200"
                                    iconLeft={
                                      <Images
                                        className="h-4 w-4 text-[#0C6460]"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    }
                                  >
                                    Photo Gallery
                                  </ButtonLink>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filteredAndSorted.length}
                pageSize={pageSize}
                pageSizeOptions={EVENT_PAGE_SIZES}
                itemLabel="events"
                alwaysShowSummary
                onPageChange={(nextPage) => {
                  updateParams({ page: nextPage });
                  scrollToResultsTop();
                }}
                onPageSizeChange={(nextSize) => {
                  updateParams({ perPage: nextSize, page: 1 });
                  scrollToResultsTop();
                }}
              />
            </div>
          )}
        </div>

        {/* Past Events Archive Summary Strip when viewing Upcoming tab */}
        {statusFilter === 'upcoming' && pastArchivePreview.length > 0 ? (
          <div className="mt-14 border-t border-slate-200 pt-10">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Convening Track Record
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
                  Past Events Archive &amp; Recaps
                </h2>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchParams({ status: 'completed' }, { replace: true });
                  scrollToResultsTop();
                }}
              >
                Browse Past Archive ({formatNumber(pastArchivePreview.length)})
              </Button>
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {pastArchivePreview.map((pastEv) => {
                const recapSlug = findRecapArticleSlug(pastEv);
                return (
                  <Card key={pastEv.id} tone="subtle" padding="md">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge label="Completed" tone="slate" />
                      <span className="text-xs font-medium text-slate-600 tabular-nums">
                        {formatDateRange(pastEv.start_date, pastEv.end_date)}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-base font-bold text-slate-900">
                      <Link
                        to={`/events/${pastEv.slug}`}
                        className="transition-colors hover:text-[#0C6460]"
                      >
                        {pastEv.title}
                      </Link>
                    </h3>
                    {pastEv.location_name ? (
                      <p className="mt-1 text-xs text-slate-600">{pastEv.location_name}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                      <Link
                        to={`/events/${pastEv.slug}`}
                        className="inline-flex min-h-11 items-center text-[#0C6460] hover:text-[#024526] hover:underline"
                      >
                        View Programme Archive
                      </Link>
                      {recapSlug ? (
                        <Link
                          to={`/insights/${recapSlug}`}
                          className="inline-flex min-h-11 items-center text-[#0C6460] hover:text-[#024526] hover:underline"
                        >
                          Read Summit Recap
                        </Link>
                      ) : null}
                      <Link
                        to="/gallery"
                        className="inline-flex min-h-11 items-center text-slate-700 hover:text-[#0C6460] hover:underline"
                      >
                        Event Photos
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-10">
          <Suspense fallback={null}>
            <AdCampaignEngine placement="inline_banner" />
          </Suspense>
        </div>
      </Section>

      {/* Live Partners & Event Sponsors Showcase */}
      <PartnersSponsorsSection mode="events" />

      <EventWaitlistDialog event={waitlistEvent} onClose={() => setWaitlistEvent(null)} />
    </>
  );
}

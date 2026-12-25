import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Megaphone,
  PhoneCall,
  Sparkles,
  X,
} from 'lucide-react';
import { useCms, type AdCampaignRow } from '../../context/CmsContext';
import { getConsent, hasConsent, subscribeConsent } from '../../lib/consent';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { formatNumber } from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { trackCtaClick, trackFunnelEvent } from '../../lib/telemetry';
import type { AdPlacement, AdThemeVariant } from '../../lib/database.types';
import {
  PublicFormGuard,
  submitPublicForm,
  usePublicFormGuard,
} from '../ui';

function matchesRoute(targetPages: string[] | null | undefined, pathname: string): boolean {
  if (!targetPages || targetPages.length === 0) return true;
  return targetPages.some((pattern) => {
    const clean = pattern.trim();
    if (!clean || clean === '*' || clean === 'all') return true;
    if (clean === pathname) return true;
    if (clean.endsWith('*')) {
      const prefix = clean.slice(0, -1);
      return pathname.startsWith(prefix);
    }
    return false;
  });
}

function isWithinSchedule(ad: AdCampaignRow, nowMs: number): boolean {
  if (!ad.is_active) return false;
  if (ad.starts_at) {
    const startMs = Date.parse(ad.starts_at);
    if (Number.isFinite(startMs) && startMs > nowMs) return false;
  }
  if (ad.ends_at) {
    const endMs = Date.parse(ad.ends_at);
    if (Number.isFinite(endMs) && endMs < nowMs) return false;
  }
  return true;
}

function useCountdown(deadlineIso: string | null): {
  active: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
} {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!deadlineIso) return;
    const target = new Date(deadlineIso).getTime();
    if (Number.isNaN(target) || target <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [deadlineIso]);

  if (!deadlineIso) return { active: false, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const diff = Math.max(0, new Date(deadlineIso).getTime() - now);
  if (diff <= 0) return { active: false, days: 0, hours: 0, minutes: 0, seconds: 0 };

  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { active: true, days, hours, minutes, seconds };
}

const THEME_STYLES: Record<
  AdThemeVariant,
  { bar: string; card: string; badge: string; button: string; subtleBtn: string }
> = {
  emerald: {
    bar: 'bg-[#024526] text-white border-b border-emerald-900',
    card: 'border-[#0C6460]/30 bg-white text-slate-900',
    badge: 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/25',
    button: 'bg-[#0C6460] text-white hover:bg-[#024526]',
    subtleBtn: 'border-slate-300 text-slate-700 hover:bg-slate-100',
  },
  gold: {
    bar: 'bg-[#78350F] text-white border-b border-amber-900',
    card: 'border-amber-300 bg-amber-50/50 text-slate-900',
    badge: 'bg-amber-100 text-[#92400E] border-amber-300',
    button: 'bg-[#B45309] text-white hover:bg-[#92400E]',
    subtleBtn: 'border-amber-300 text-amber-950 hover:bg-amber-100',
  },
  urgent: {
    bar: 'bg-[#9A3412] text-white border-b border-orange-950',
    card: 'border-orange-300 bg-white text-slate-900',
    badge: 'bg-orange-50 text-[#9A3412] border-orange-300',
    button: 'bg-[#B45309] text-white hover:bg-[#9A3412]',
    subtleBtn: 'border-slate-300 text-slate-700 hover:bg-slate-100',
  },
  slate: {
    bar: 'bg-slate-900 text-white border-b border-slate-700',
    card: 'border-slate-200 bg-slate-50 text-slate-900',
    badge: 'bg-slate-200 text-slate-800 border-slate-300',
    button: 'bg-slate-900 text-white hover:bg-[#0C6460]',
    subtleBtn: 'border-slate-300 text-slate-700 hover:bg-white',
  },
};

const trackedImpressions = new Set<string>();

/**
 * Fires `track_ad_event` RPC strictly when the visitor has granted analytics consent
 * under Ghana Data Protection Act, 2012 (Act 843).
 */
function trackAd(adId: string, eventType: 'impression' | 'click') {
  if (!isSupabaseConfigured) return;
  if (!hasConsent('analytics')) return;
  if (eventType === 'impression') {
    if (trackedImpressions.has(adId)) return;
    trackedImpressions.add(adId);
  }
  void supabase.rpc('track_ad_event', {
    p_ad_id: adId,
    p_event_type: eventType,
  });
}

function CountdownPills({
  deadlineIso,
  dark = false,
}: {
  deadlineIso: string | null;
  dark?: boolean;
}) {
  const { active, days, hours, minutes, seconds } = useCountdown(deadlineIso);
  if (!active) return null;

  const pad = (n: number) => String(n).padStart(2, '0');
  const boxCls = dark
    ? 'rounded bg-black/35 px-1.5 py-0.5 font-mono text-xs font-semibold text-white tabular-nums'
    : 'rounded bg-[#EFFDFC] px-2 py-1 font-mono text-xs font-semibold text-[#024526] tabular-nums border border-[#0C6460]/20';

  return (
    <span className="inline-flex items-center gap-1" aria-label="Offer countdown timer">
      <Clock
        className={`h-3.5 w-3.5 shrink-0 ${dark ? 'text-amber-300' : 'text-[#B45309]'}`}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className={boxCls}>{formatNumber(days)}d</span>
      <span className={boxCls}>{pad(hours)}h</span>
      <span className={boxCls}>{pad(minutes)}m</span>
      <span className={boxCls}>{pad(seconds)}s</span>
    </span>
  );
}

function CallbackRequestDialog({
  ad,
  open,
  onClose,
}: {
  ad: AdCampaignRow | null;
  open: boolean;
  onClose: () => void;
}) {
  const { settings, contactVisibility } = useCms();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const nameId = useId();
  const phoneId = useId();
  const emailId = useId();
  const orgId = useId();
  const notesId = useId();
  const location = useLocation();

  const fallbackVisiblePhone =
    (contactVisibility.show_support_phone && settings.support_phone?.trim()) ||
    (contactVisibility.show_secondary_phone && settings.secondary_phone?.trim()) ||
    (contactVisibility.show_tertiary_phone && settings.tertiary_phone?.trim()) ||
    '';

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const formGuard = usePublicFormGuard({ active: open && !submitted });

  useModalDialog(dialogRef, open, onClose, { lightDismiss: true });

  useEffect(() => {
    if (open) {
      setSubmitted(false);
      setError(null);
      setGuardError(null);
      trackFunnelEvent('form_open', {
        ctaId: 'ad_callback_form',
        ctaLabel: ad?.headline || 'Callback Request',
        metadata: ad ? { ad_placement: ad.placement } : undefined,
      });
    }
  }, [open, ad?.id]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setGuardError(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (!fullName.trim() || !phone.trim() || !cleanedEmail) {
      setError('Enter your full name, telephone number, and work email address.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanedEmail)) {
      setError('Enter a valid work email address, such as name@organization.com.');
      return;
    }
    const captchaErr = formGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitPublicForm(
        'callback_request',
        {
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          organization: organization.trim() || null,
          subject: ad ? `Callback request: ${ad.headline}` : 'Executive Callback Request',
          message:
            notes.trim() ||
            `Requested a callback regarding ${ad?.headline ?? 'TSL Sustainability programmes'}.`,
          source_page: location.pathname,
          ad_campaign_id: ad?.id ?? null,
        },
        formGuard.getGuardPayload()
      );
      if (!result.ok) {
        if (result.code === 'captcha_failed') {
          setGuardError(result.error || 'Verification failed. Solve the new challenge and try again.');
          void formGuard.resetChallenge(true);
        } else {
          setError(
            result.error ||
              (fallbackVisiblePhone
                ? `Unable to record your callback request. Call ${fallbackVisiblePhone} directly.`
                : 'Unable to record your callback request right now. Please try again or visit our Contact page.')
          );
          if (result.code !== 'rate_limited') {
            void formGuard.resetChallenge(true);
          }
        }
        return;
      }
      setSubmitted(true);
      trackFunnelEvent('form_submit', {
        ctaId: 'ad_callback_form',
        ctaLabel: ad?.headline || 'Callback Request',
        metadata: ad ? { ad_placement: ad.placement } : undefined,
      });
      setFullName('');
      setPhone('');
      setEmail('');
      setOrganization('');
      setNotes('');
      setGuardError(null);
      void formGuard.resetChallenge(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-lg p-0"
      {...getClosedByProps('any')}
    >
      <div className="flex flex-col bg-white">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-6 py-5 text-white">
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-emerald-200 uppercase">
              Direct Advisory &amp; Nominations Desk
            </p>
            <h2 id={headingId} className="mt-1 text-lg font-bold">
              Request an Immediate Callback
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close callback form"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="p-6">
          {submitted ? (
            <div className="py-4 text-center" role="status" aria-live="polite">
              <CheckCircle2
                className="mx-auto h-12 w-12 text-[#0C6460]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h2 className="mt-4 text-lg font-bold text-slate-900">Callback Request Logged</h2>
              <p className="mt-2 text-sm text-slate-600">
                Our Accra coordination desk has recorded your details and will contact you shortly
                regarding {ad?.headline || 'your inquiry'}.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0C6460] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#024526]"
              >
                Return to Page
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {ad ? (
                <div className="rounded-xl border border-[#0C6460]/20 bg-[#EFFDFC] px-4 py-3 text-xs text-[#024526]">
                  <span className="font-semibold">Subject:</span> {ad.headline}
                </div>
              ) : null}

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {error}
                </p>
              ) : null}

              <div>
                <label htmlFor={nameId} className="block text-sm font-semibold text-slate-800">
                  Full Name <span className="text-rose-700">*</span>
                </label>
                <input
                  id={nameId}
                  name="full_name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ama Mensah…"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:border-[#0C6460]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={phoneId} className="block text-sm font-semibold text-slate-800">
                    Phone Number <span className="text-rose-700">*</span>
                  </label>
                  <input
                    id={phoneId}
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    required
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+233 244 641 447…"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:border-[#0C6460]"
                  />
                </div>
                <div>
                  <label htmlFor={emailId} className="block text-sm font-semibold text-slate-800">
                    Work Email <span className="text-rose-700">*</span>
                  </label>
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    inputMode="email"
                    required
                    autoComplete="email"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@organization.com…"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:border-[#0C6460]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={orgId} className="block text-sm font-semibold text-slate-800">
                  Organization
                </label>
                <input
                  id={orgId}
                  name="organization"
                  type="text"
                  autoComplete="organization"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Organization or institution name…"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:border-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={notesId} className="block text-sm font-semibold text-slate-800">
                  Participant Count or Questions
                </label>
                <textarea
                  id={notesId}
                  name="notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share preferred callback time, group nomination count, or proforma invoice needs…"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:border-[#0C6460]"
                />
              </div>

              <PublicFormGuard guard={formGuard} compact error={guardError} />

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0C6460] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#024526] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <PhoneCall className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {submitting ? 'Submitting…' : 'Request Callback'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}

export function AdCampaignEngine({ placement }: { placement: AdPlacement }) {
  const { ads, events, openEventRegistration } = useCms();
  const location = useLocation();
  const [consentState, setConsentState] = useState(() => getConsent());
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem('tsl_dismissed_ads');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [slideVisible, setSlideVisible] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [callbackAd, setCallbackAd] = useState<AdCampaignRow | null>(null);
  const modalRef = useRef<HTMLDialogElement>(null);
  const announcementBarRef = useRef<HTMLDivElement>(null);
  const modalHeadingId = useId();

  useEffect(() => subscribeConsent((next) => setConsentState(next)), []);

  const matchingAds = useMemo(() => {
    const nowMs = Date.now();
    return ads
      .filter((ad) => {
        if (ad.placement !== placement) return false;
        if (!isWithinSchedule(ad, nowMs)) return false;
        if (!matchesRoute(ad.target_pages, location.pathname)) return false;
        if (dismissedIds.includes(ad.id)) return false;
        if (ad.event_id) {
          const ev = events.find((e) => e.id === ad.event_id);
          if (ev) {
            const evEnd = Date.parse(ev.end_date || ev.start_date);
            if (
              ev.status === 'completed' ||
              ev.status === 'cancelled' ||
              (Number.isFinite(evEnd) && evEnd < nowMs)
            ) {
              return false;
            }
          }
        }
        return true;
      })
      .sort((a, b) => a.priority - b.priority);
  }, [ads, events, placement, location.pathname, dismissedIds]);

  const activeAd = matchingAds[0] ?? null;

  // Defer slide-in / modal overlays politely; avoid colliding with undecided bottom cookie banner
  useEffect(() => {
    if (!activeAd) {
      setSlideVisible(false);
      setModalOpen(false);
      return;
    }
    if (placement === 'slide_in_card') {
      if (!consentState.decided) {
        setSlideVisible(false);
        return;
      }
      const timer = window.setTimeout(() => setSlideVisible(true), 2400);
      return () => window.clearTimeout(timer);
    }
    if (placement === 'modal_offer') {
      if (!consentState.decided) {
        setModalOpen(false);
        return;
      }
      const timer = window.setTimeout(() => setModalOpen(true), 5000);
      return () => window.clearTimeout(timer);
    }
  }, [activeAd?.id, placement, consentState.decided]);

  // Publish live rendered height of fixed bottom announcement bar so floating controls never overlap it
  useEffect(() => {
    if (placement !== 'announcement_bar') return;
    const root = document.documentElement;
    if (!activeAd) {
      root.style.setProperty('--tsl-bottom-bar-height', '0px');
      return;
    }
    const el = announcementBarRef.current;
    if (!el) {
      root.style.setProperty('--tsl-bottom-bar-height', '0px');
      return;
    }
    const syncHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      root.style.setProperty('--tsl-bottom-bar-height', `${h}px`);
    };
    syncHeight();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncHeight);
      ro.observe(el);
    }
    window.addEventListener('resize', syncHeight, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncHeight);
      root.style.setProperty('--tsl-bottom-bar-height', '0px');
    };
  }, [placement, activeAd]);

  // Track impression only when visible AND analytics consent has been granted
  useEffect(() => {
    if (!activeAd || !consentState.categories.analytics || !consentState.decided) return;
    if (placement === 'slide_in_card' && !slideVisible) return;
    if (placement === 'modal_offer' && !modalOpen) return;
    trackAd(activeAd.id, 'impression');
  }, [activeAd, placement, slideVisible, modalOpen, consentState]);

  const dismissAd = (id: string) => {
    setDismissedIds((prev) => {
      const next = Array.from(new Set([...prev, id]));
      try {
        sessionStorage.setItem('tsl_dismissed_ads', JSON.stringify(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
    if (placement === 'modal_offer') setModalOpen(false);
  };

  useModalDialog(modalRef, placement === 'modal_offer' && modalOpen && Boolean(activeAd), () => {
    if (activeAd) dismissAd(activeAd.id);
    setModalOpen(false);
  });

  if (!activeAd) {
    return (
      <CallbackRequestDialog
        ad={callbackAd}
        open={Boolean(callbackAd)}
        onClose={() => setCallbackAd(null)}
      />
    );
  }

  const theme = THEME_STYLES[activeAd.theme_variant] ?? THEME_STYLES.emerald;
  const linkedEvent = activeAd.event_id ? events.find((ev) => ev.id === activeAd.event_id) : null;

  const handlePrimaryAction = () => {
    trackAd(activeAd.id, 'click');
    trackCtaClick(`ad_${placement}_primary`, activeAd.cta_label || activeAd.headline, {
      placement,
    });
    if (
      linkedEvent &&
      (linkedEvent.status === 'registration_open' || linkedEvent.status === 'published')
    ) {
      if (placement === 'modal_offer') setModalOpen(false);
      openEventRegistration(linkedEvent);
      return true;
    }
    return false;
  };

  const renderPrimaryCta = (compact = false) => {
    const label = activeAd.cta_label || (linkedEvent ? 'Register Now' : 'View Details');
    const cls = compact
      ? 'inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-[#024526] transition-colors hover:bg-emerald-50'
      : `inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${theme.button}`;

    if (
      linkedEvent &&
      (linkedEvent.status === 'registration_open' || linkedEvent.status === 'published')
    ) {
      return (
        <button type="button" onClick={handlePrimaryAction} className={cls}>
          {label}
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      );
    }

    const url = activeAd.cta_url || '/events';
    const isExternal = url.startsWith('http');
    if (isExternal) {
      return (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackAd(activeAd.id, 'click');
            trackCtaClick(`ad_${placement}_primary`, label, { placement });
          }}
          className={cls}
        >
          {label}
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </a>
      );
    }

    return (
      <Link
        to={url}
        onClick={() => {
          trackAd(activeAd.id, 'click');
          trackCtaClick(`ad_${placement}_primary`, label, { placement });
        }}
        className={cls}
      >
        {label}
        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </Link>
    );
  };

  // 1. Fixed Bottom Announcement Bar (zero-CLS non-layout-shifting overlay, compact on mobile)
  if (placement === 'announcement_bar') {
    return (
      <>
        <div
          ref={announcementBarRef}
          role="region"
          aria-label="Featured announcement"
          data-theme="dark"
          className={`no-print fixed inset-x-0 bottom-0 z-30 border-t border-white/15 shadow-[var(--shadow-lg)] ${theme.bar}`}
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 text-xs sm:flex-wrap sm:gap-3 sm:px-6 sm:py-2.5 sm:text-sm lg:px-8">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
              {activeAd.badge_text ? (
                <span className="hidden shrink-0 items-center gap-1 rounded-full bg-black/30 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase sm:inline-flex">
                  <Megaphone className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                  {activeAd.badge_text}
                </span>
              ) : null}
              <p className="min-w-0 line-clamp-2 break-words font-semibold text-white sm:line-clamp-none">
                {activeAd.headline}
              </p>
              {activeAd.subheadline ? (
                <span className="hidden text-emerald-100/90 md:inline">
                  — {activeAd.subheadline}
                </span>
              ) : null}
              <span className="hidden sm:inline-flex">
                <CountdownPills deadlineIso={activeAd.countdown_end} dark />
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {renderPrimaryCta(true)}
              <button
                type="button"
                onClick={() => {
                  trackAd(activeAd.id, 'click');
                  setCallbackAd(activeAd);
                }}
                className="hidden min-h-11 items-center gap-1.5 rounded-lg border border-white/30 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15 md:inline-flex"
              >
                <PhoneCall className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Callback
              </button>
              <button
                type="button"
                onClick={() => dismissAd(activeAd.id)}
                aria-label="Dismiss announcement bar"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white/85 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
        <CallbackRequestDialog
          ad={callbackAd}
          open={Boolean(callbackAd)}
          onClose={() => setCallbackAd(null)}
        />
      </>
    );
  }

  // 2. Hero Spotlight Card
  if (placement === 'hero_spotlight') {
    return (
      <>
        <aside
          aria-label="Featured workshop spotlight"
          className={`rounded-2xl border p-6 shadow-[var(--shadow-md)] ${theme.card}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {activeAd.badge_text ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide uppercase ${theme.badge}`}
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                {activeAd.badge_text}
              </span>
            ) : null}
            <CountdownPills deadlineIso={activeAd.countdown_end} />
          </div>

          <h2 className="mt-4 text-xl font-bold tracking-tight text-slate-900">
            {activeAd.headline}
          </h2>
          {activeAd.subheadline ? (
            <p className="mt-1.5 text-sm font-semibold text-[#0C6460]">{activeAd.subheadline}</p>
          ) : null}
          {activeAd.body ? (
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{activeAd.body}</p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {renderPrimaryCta()}
            <button
              type="button"
              onClick={() => {
                trackAd(activeAd.id, 'click');
                setCallbackAd(activeAd);
              }}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${theme.subtleBtn}`}
            >
              <PhoneCall className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Request Callback
            </button>
          </div>
        </aside>
        <CallbackRequestDialog
          ad={callbackAd}
          open={Boolean(callbackAd)}
          onClose={() => setCallbackAd(null)}
        />
      </>
    );
  }

  // 3. Inline Banner
  if (placement === 'inline_banner') {
    return (
      <>
        <section
          aria-label={activeAd.title}
          data-theme="dark"
          className="my-10 overflow-hidden rounded-2xl border border-[#0C6460]/30 bg-gradient-to-r from-[#024526] via-[#064e3b] to-[#0C6460] p-6 text-white shadow-[var(--shadow-sm)] sm:p-8 lg:p-10"
        >
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                {activeAd.badge_text ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wider text-amber-200 uppercase">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {activeAd.badge_text}
                  </span>
                ) : null}
                <CountdownPills deadlineIso={activeAd.countdown_end} dark />
              </div>
              <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {activeAd.headline}
              </h2>
              {activeAd.subheadline ? (
                <p className="mt-2 text-base font-medium text-emerald-100">
                  {activeAd.subheadline}
                </p>
              ) : null}
              {activeAd.body ? (
                <p className="mt-2 text-sm leading-relaxed text-emerald-100/90">{activeAd.body}</p>
              ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              {linkedEvent &&
              (linkedEvent.status === 'registration_open' || linkedEvent.status === 'published') ? (
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#024526] shadow-xs transition-colors hover:bg-emerald-50"
                >
                  {activeAd.cta_label || 'Register Now'}
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : (
                <Link
                  to={activeAd.cta_url || '/contact'}
                  onClick={() => trackAd(activeAd.id, 'click')}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#024526] shadow-xs transition-colors hover:bg-emerald-50"
                >
                  {activeAd.cta_label || 'Speak With Advisory'}
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  trackAd(activeAd.id, 'click');
                  setCallbackAd(activeAd);
                }}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20"
              >
                <PhoneCall className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Request Callback
              </button>
            </div>
          </div>
        </section>
        <CallbackRequestDialog
          ad={callbackAd}
          open={Boolean(callbackAd)}
          onClose={() => setCallbackAd(null)}
        />
      </>
    );
  }

  // 4. Dismissible Slide-In Promo Card (positioned cleanly clear of BackToTop)
  if (placement === 'slide_in_card') {
    if (!slideVisible) {
      return (
        <CallbackRequestDialog
          ad={callbackAd}
          open={Boolean(callbackAd)}
          onClose={() => setCallbackAd(null)}
        />
      );
    }

    return (
      <>
        <aside
          aria-label="Promotional campaign card"
          style={{ bottom: 'calc(var(--tsl-bottom-bar-height, 0px) + 4.25rem)' }}
          className="no-print fixed right-4 z-[var(--z-floating)] w-[min(21.5rem,calc(100vw-2rem))] max-w-sm overflow-hidden rounded-2xl border border-[#0C6460]/30 bg-white shadow-[var(--shadow-lg)]"
        >
          <div className="flex items-center justify-between gap-2 bg-[#024526] px-4 py-2.5 text-white">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold tracking-wider text-amber-200 uppercase">
              <Megaphone className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{activeAd.badge_text || 'Featured Offer'}</span>
            </span>
            <button
              type="button"
              onClick={() => dismissAd(activeAd.id)}
              aria-label="Dismiss promotional card"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="p-4">
            <div className="flex items-start gap-3">
              {activeAd.image_url ? (
                <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-900/5 p-0.5">
                  <img
                    src={activeAd.image_url}
                    alt={activeAd.headline}
                    width={80}
                    height={64}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : null}
              <div className="min-w-0 flex-1">
                <h2 className="text-sm leading-snug font-bold text-slate-900">
                  {activeAd.headline}
                </h2>
                {activeAd.subheadline ? (
                  <p className="mt-1 text-xs font-semibold text-[#0C6460]">
                    {activeAd.subheadline}
                  </p>
                ) : null}
              </div>
            </div>

            {activeAd.body ? (
              <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                {activeAd.body}
              </p>
            ) : null}

            {activeAd.countdown_end ? (
              <div className="mt-3">
                <CountdownPills deadlineIso={activeAd.countdown_end} />
              </div>
            ) : null}

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {renderPrimaryCta()}
              <button
                type="button"
                onClick={() => {
                  trackAd(activeAd.id, 'click');
                  setCallbackAd(activeAd);
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <PhoneCall className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Callback
              </button>
            </div>
          </div>
        </aside>
        <CallbackRequestDialog
          ad={callbackAd}
          open={Boolean(callbackAd)}
          onClose={() => setCallbackAd(null)}
        />
      </>
    );
  }

  // 5. Modal Offer (Native <dialog>)
  return (
    <>
      <dialog
        ref={modalRef}
        aria-labelledby={modalHeadingId}
        className="w-full max-w-xl p-0"
        {...getClosedByProps('any')}
      >
        <div className="overflow-hidden bg-white">
          <div className="flex items-center justify-between bg-[#024526] px-6 py-4 text-white">
            <span className="text-xs font-semibold tracking-wider text-amber-200 uppercase">
              {activeAd.badge_text || 'Special Offer'}
            </span>
            <button
              type="button"
              onClick={() => dismissAd(activeAd.id)}
              aria-label="Close promotional offer"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          {activeAd.image_url ? (
            <div className="flex items-center justify-center bg-slate-900/5 p-3">
              <img
                src={activeAd.image_url}
                alt={activeAd.headline}
                width={640}
                height={260}
                loading="lazy"
                decoding="async"
                className="max-h-56 w-full object-contain"
              />
            </div>
          ) : null}
          <div className="p-6">
            <h1 id={modalHeadingId} className="text-2xl font-bold text-slate-900">
              {activeAd.headline}
            </h1>
            {activeAd.subheadline ? (
              <p className="mt-1.5 text-sm font-semibold text-[#0C6460]">{activeAd.subheadline}</p>
            ) : null}
            {activeAd.body ? (
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{activeAd.body}</p>
            ) : null}
            {activeAd.countdown_end ? (
              <div className="mt-4">
                <CountdownPills deadlineIso={activeAd.countdown_end} />
              </div>
            ) : null}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {renderPrimaryCta()}
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setCallbackAd(activeAd);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <PhoneCall className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Request Callback
              </button>
            </div>
          </div>
        </div>
      </dialog>
      <CallbackRequestDialog
        ad={callbackAd}
        open={Boolean(callbackAd)}
        onClose={() => setCallbackAd(null)}
      />
    </>
  );
}

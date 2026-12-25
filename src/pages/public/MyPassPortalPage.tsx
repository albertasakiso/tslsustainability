import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileWarning,
  HelpCircle,
  Loader2,
  MapPin,
  MessageSquare,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  Star,
  Ticket,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { CalendarSyncMenu } from '../../components/events/CalendarSyncMenu';
import {
  InvoiceModal,
  type InvoiceRecord,
} from '../../components/shared/InvoiceModal';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  PageHero,
  PublicFormGuard,
  Section,
  Tabs,
  usePublicFormGuard,
  useToast,
  type BadgeTone,
  type TabItem,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import type { PaymentChallengeStatus, PaymentChallengeType } from '../../lib/database.types';
import {
  DEFAULT_REFUND_POLICY_CONFIG,
  PAYMENT_CHALLENGE_STATUS_META,
  PAYMENT_CHALLENGE_TYPE_LABELS,
  parseRefundPolicyConfig,
  type RefundPolicyConfig,
} from '../../lib/financePolicy';
import {
  formatCurrency,
  formatDate,
  formatDateRange,
  formatDeliveryMode,
  formatTimeRange,
  normalizePhoneHref,
} from '../../lib/format';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

type PortalTab = 'pass' | 'survey' | 'dispute';

const OFFLINE_CACHE_KEY = 'tsl_my_pass_offline_cache_v1';

const PUBLIC_CHALLENGE_TYPES: readonly PaymentChallengeType[] = [
  'deducted_not_reflected',
  'duplicate_charge',
  'refund_request',
  'partial_mismatch',
  'wrong_amount',
  'bank_transfer_uncredited',
  'other',
] as const;

const PAYMENT_PROVIDER_OPTIONS = [
  { value: 'paystack', label: 'Paystack (Card / Mobile Money)' },
  { value: 'mobile_money', label: 'Mobile Money (MTN MoMo / Telecel / AT)' },
  { value: 'bank_transfer', label: 'Corporate Bank Transfer / EFT' },
  { value: 'hubtel', label: 'Hubtel Checkout' },
  { value: 'flutterwave', label: 'Flutterwave' },
  { value: 'stripe', label: 'Stripe (International Card)' },
] as const;

interface CheckedInSessionRecord {
  session_label?: string;
  checked_in_at?: string | null;
}

interface PassAttendee {
  id: string;
  full_name: string;
  email?: string | null;
  organization?: string | null;
  job_title?: string | null;
  ticket_qr_code: string;
  checkin_pin?: string | null;
  attendee_role?: string | null;
  checked_in?: boolean;
  checked_in_at?: string | null;
  checked_in_sessions?: (string | CheckedInSessionRecord)[];
  certificate_issued?: boolean;
  certificate_code?: string | null;
}

interface PassCertificate {
  id?: string;
  certificate_code: string;
  recipient_name: string;
  program_title?: string | null;
  issue_date?: string | null;
  completion_date?: string | null;
  status?: string | null;
}

interface PassChallengeSummary {
  id?: string;
  case_number: string;
  challenge_type: PaymentChallengeType | string;
  status: PaymentChallengeStatus | string;
  amount_claimed?: number;
  currency?: string;
  resolution_notes?: string | null;
  resolved_at?: string | null;
  created_at?: string | null;
  credit_note_number?: string | null;
}

interface PassEventSummary {
  id: string;
  slug: string;
  title: string;
  start_date: string;
  end_date: string;
  delivery_mode: string;
  location_name?: string | null;
  location_address?: string | null;
  summary?: string | null;
  currency?: string;
  require_feedback_for_certificate?: boolean;
}

interface PassRegistrationSummary {
  id: string;
  registration_code: string;
  booking_type?: string;
  primary_contact_name: string;
  primary_contact_email: string;
  primary_contact_phone?: string | null;
  organization?: string | null;
  participant_count: number;
  total_amount?: number | null;
  currency?: string;
  payment_status: string;
  payment_provider?: string | null;
  payment_reference?: string | null;
  invoice_number?: string | null;
  status: string;
  promo_code?: string | null;
  promo_discount_amount?: number | null;
}

interface LookupPassPayload {
  registration: PassRegistrationSummary;
  event: PassEventSummary;
  attendees: PassAttendee[];
  invoice?: InvoiceRecord | null;
  certificates?: PassCertificate[];
  certificates_gated_by_feedback?: boolean;
  certificates_available_count?: number;
  feedback_submitted?: boolean;
  payment_challenges?: PassChallengeSummary[];
  refund_policy?: Partial<RefundPolicyConfig> | null;
}

interface OfflinePassSnapshot {
  savedAt: string;
  lookupCode: string;
  lookupEmail: string;
  payload: LookupPassPayload;
  qrMap: Record<string, string>;
}

function parseTabParam(raw: string | null): PortalTab {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'survey' || val === 'feedback' || val === 'nps' || val === 'evaluation') {
    return 'survey';
  }
  if (val === 'dispute' || val === 'refund' || val === 'challenge' || val === 'payment') {
    return 'dispute';
  }
  return 'pass';
}

function mapChallengeStatusTone(status: string): BadgeTone {
  const meta = PAYMENT_CHALLENGE_STATUS_META[status as PaymentChallengeStatus];
  if (!meta) return 'slate';
  switch (meta.tone) {
    case 'emerald':
      return 'emerald';
    case 'amber':
      return 'amber';
    case 'rose':
      return 'rose';
    case 'sky':
    case 'indigo':
      return 'teal';
    default:
      return 'slate';
  }
}

function formatPaymentStatusBadge(status: string): { label: string; tone: BadgeTone } {
  const clean = (status || '').toLowerCase();
  if (clean === 'paid') return { label: 'Paid in Full', tone: 'emerald' };
  if (clean === 'waived') return { label: 'Complimentary', tone: 'teal' };
  if (clean === 'partially_paid') return { label: 'Partially Paid', tone: 'amber' };
  if (clean === 'refunded') return { label: 'Refunded', tone: 'slate' };
  if (clean === 'failed') return { label: 'Payment Failed', tone: 'rose' };
  return { label: 'Payment Pending', tone: 'amber' };
}

function readOfflineCache(): OfflinePassSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflinePassSnapshot> | null;
    if (!parsed?.payload?.registration?.registration_code || !parsed?.payload?.event?.id) {
      return null;
    }
    return {
      savedAt: parsed.savedAt || new Date().toISOString(),
      lookupCode: parsed.lookupCode || parsed.payload.registration.registration_code,
      lookupEmail: parsed.lookupEmail || parsed.payload.registration.primary_contact_email,
      payload: parsed.payload,
      qrMap: parsed.qrMap && typeof parsed.qrMap === 'object' ? parsed.qrMap : {},
    };
  } catch {
    return null;
  }
}

function writeOfflineCache(snapshot: OfflinePassSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function clearOfflineCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(OFFLINE_CACHE_KEY);
  } catch {
    // Ignore
  }
}

function extractSessionBadges(att: PassAttendee): string[] {
  const list = att.checked_in_sessions;
  if (!Array.isArray(list) || list.length === 0) return [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim());
    } else if (item && typeof item === 'object' && typeof item.session_label === 'string') {
      const label = item.session_label.trim();
      if (label) out.push(label);
    }
  }
  return Array.from(new Set(out));
}

export function MyPassPortalPage() {
  const { code: routeCode } = useParams<{ code?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings } = useCms();
  const { notify } = useToast();

  const activeTab = parseTabParam(searchParams.get('tab'));
  const initialCode = (routeCode || searchParams.get('code') || '').trim().toUpperCase();
  const initialEmail = (searchParams.get('email') || '').trim().toLowerCase();

  // Online / Offline detection for conference hall pass resilience
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const [cachedSnapshot, setCachedSnapshot] = useState<OfflinePassSnapshot | null>(() =>
    readOfflineCache()
  );

  // Live refund policy state (bootstrapped from CmsContext + live GET /api/finance?action=public_policy)
  const [policy, setPolicy] = useState<RefundPolicyConfig>(() =>
    parseRefundPolicyConfig(settings.refund_policy_config ?? DEFAULT_REFUND_POLICY_CONFIG)
  );
  const [liveOrgTin, setLiveOrgTin] = useState<string | null>(settings.org_tin ?? null);

  // Tab 1: Pass lookup state
  const [lookupCode, setLookupCode] = useState(initialCode);
  const [lookupEmail, setLookupEmail] = useState(initialEmail);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [passData, setPassData] = useState<LookupPassPayload | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loadedFromCache, setLoadedFromCache] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);

  // Tab 2: NPS & Post-Event Course Evaluation state
  const [surveyCode, setSurveyCode] = useState(initialCode);
  const [surveyEmail, setSurveyEmail] = useState(initialEmail);
  const [npsScore, setNpsScore] = useState<number | null>(null);
  const [contentRating, setContentRating] = useState<number>(5);
  const [facilitatorRating, setFacilitatorRating] = useState<number>(5);
  const [logisticsRating, setLogisticsRating] = useState<number>(5);
  const [keyTakeaways, setKeyTakeaways] = useState('');
  const [improvementSuggestions, setImprovementSuggestions] = useState('');
  const [allowTestimonialQuote, setAllowTestimonialQuote] = useState(false);
  const [surveySubmitting, setSurveySubmitting] = useState(false);
  const [surveyError, setSurveyError] = useState<string | null>(null);
  const [surveySuccess, setSurveySuccess] = useState(false);

  // Tab 3: Payment Challenge & Refund Request state
  const [hasRegCodeMode, setHasRegCodeMode] = useState<boolean>(Boolean(initialCode));
  const [challengeType, setChallengeType] = useState<PaymentChallengeType>('deducted_not_reflected');
  const [reporterName, setReporterName] = useState('');
  const [reporterEmail, setReporterEmail] = useState(initialEmail);
  const [reporterPhone, setReporterPhone] = useState('');
  const [challengeRegCode, setChallengeRegCode] = useState(initialCode);
  const [paymentProvider, setPaymentProvider] = useState<string>('paystack');
  const [transactionRef, setTransactionRef] = useState('');
  const [amountClaimed, setAmountClaimed] = useState('');
  const [challengeCurrency, setChallengeCurrency] = useState<'GHS' | 'USD'>('GHS');
  const [deductedAt, setDeductedAt] = useState('');
  const [challengeDescription, setChallengeDescription] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [policyAcknowledged, setPolicyAcknowledged] = useState(false);
  const [challengeGuardError, setChallengeGuardError] = useState<string | null>(null);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [challengeSubmitting, setChallengeSubmitting] = useState(false);
  const [submittedCase, setSubmittedCase] = useState<{
    case_number: string;
    challenge_type: string;
    status: string;
  } | null>(null);

  // Tab 3: Track Existing Case Status widget state
  const [trackCaseNumber, setTrackCaseNumber] = useState('');
  const [trackEmail, setTrackEmail] = useState(initialEmail);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedChallenge, setTrackedChallenge] = useState<PassChallengeSummary | null>(null);

  const hasVerifiedPassSession = Boolean(
    passData?.registration.registration_code && passData.registration.primary_contact_email
  );
  const requiresCaptchaForChallenge = !hasRegCodeMode || !hasVerifiedPassSession;
  const challengeGuard = usePublicFormGuard({
    active: activeTab === 'dispute' && requiresCaptchaForChallenge && !submittedCase,
  });

  const autoLookupAttemptedRef = useRef(false);

  // Form field IDs for strict accessibility
  const lookupCodeId = useId();
  const lookupEmailId = useId();
  const surveyCodeId = useId();
  const surveyEmailId = useId();
  const takeawaysId = useId();
  const improvementsId = useId();
  const chTypeId = useId();
  const chNameId = useId();
  const chEmailId = useId();
  const chPhoneId = useId();
  const chRegCodeId = useId();
  const chProviderId = useId();
  const chTxRefId = useId();
  const chAmountId = useId();
  const chCurrencyId = useId();
  const chDateId = useId();
  const chDescId = useId();
  const chEvidenceId = useId();
  const trackCaseId = useId();
  const trackEmailId = useId();

  usePageSeo({
    title: 'My Delegate Pass, Receipts, Evaluation & Payment Support',
    description:
      'Retrieve your TSL Academy QR check-in pass, 6-digit PIN, official A4 invoice and receipt, complete post-event evaluations, or report a payment challenge and track refund cases.',
    path: '/my-pass',
    jsonLd: [
      buildWebPageJsonLd({
        type: 'WebPage',
        name: 'My Delegate Pass, Receipts, Evaluation & Payment Support',
        description:
          'Delegate self-service portal for TSL Academy QR passes, invoices, course evaluations, and payment challenge tracking.',
        path: '/my-pass',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'My Pass & Receipts', path: '/my-pass' },
      ]),
    ],
  });

  // Listen for browser online/offline transitions
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Automatically restore saved pass when opening /my-pass offline inside a venue
  useEffect(() => {
    if (isOffline && !passData && cachedSnapshot) {
      setPassData(cachedSnapshot.payload);
      setQrMap(cachedSnapshot.qrMap);
      setLookupCode(cachedSnapshot.lookupCode);
      setLookupEmail(cachedSnapshot.lookupEmail);
      setLoadedFromCache(true);
    }
  }, [isOffline, passData, cachedSnapshot]);

  // Fetch live Refund & Payment Dispute Policy from GET /api/finance?action=public_policy
  useEffect(() => {
    setPolicy(parseRefundPolicyConfig(settings.refund_policy_config));
    if (settings.org_tin) setLiveOrgTin(settings.org_tin);
  }, [settings.refund_policy_config, settings.org_tin]);

  useEffect(() => {
    if (isOffline) return;
    let cancelled = false;
    fetch('/api/finance?action=public_policy', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {
        refund_policy?: Partial<RefundPolicyConfig>;
        org_tin?: string | null;
      } | null) => {
        if (cancelled || !data) return;
        if (data.refund_policy) {
          setPolicy(parseRefundPolicyConfig(data.refund_policy));
        }
        if (typeof data.org_tin === 'string' && data.org_tin.trim()) {
          setLiveOrgTin(data.org_tin.trim());
        }
      })
      .catch(() => {
        // Retain CMS fallback policy cleanly
      });
    return () => {
      cancelled = true;
    };
  }, [isOffline]);

  const generateQrCodesForAttendees = useCallback(async (attendees: PassAttendee[]) => {
    const next: Record<string, string> = {};
    for (const att of attendees) {
      if (!att.ticket_qr_code) continue;
      try {
        next[att.ticket_qr_code] = await QRCode.toDataURL(att.ticket_qr_code, {
          width: 240,
          margin: 1,
          color: { dark: '#022c22', light: '#ffffff' },
        });
      } catch {
        // Ignore individual QR rendering issue
      }
    }
    return next;
  }, []);

  const performPassLookup = useCallback(
    async (rawCode: string, rawEmail: string): Promise<LookupPassPayload | null> => {
      const cleanCode = rawCode.trim().toUpperCase();
      const cleanEmail = rawEmail.trim().toLowerCase();
      if (cleanCode.length < 4 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
        setLookupError(
          'Enter both your exact Registration Code (e.g. TSL-REG-...) and registered email address.'
        );
        return null;
      }

      setLookupLoading(true);
      setLookupError(null);
      setLoadedFromCache(false);

      try {
        const res = await fetch('/api/my-pass', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'lookup',
            registration_code: cleanCode,
            email: cleanEmail,
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | (LookupPassPayload & { ok?: boolean; error?: string })
          | null;

        if (!res.ok || !data || data.ok === false || !data.registration || !data.event) {
          setLookupError(
            data?.error ||
              'No registration matched that code and email address. Confirm both details or use the Payment Support tab if your checkout was interrupted.'
          );
          return null;
        }

        const qrs = await generateQrCodesForAttendees(data.attendees ?? []);
        setPassData(data);
        setQrMap(qrs);
        if (data.refund_policy) {
          setPolicy(parseRefundPolicyConfig(data.refund_policy));
        }

        // Sync form defaults across Survey & Payment Challenge tabs
        setSurveyCode(data.registration.registration_code);
        setSurveyEmail(data.registration.primary_contact_email);
        setSurveySuccess(Boolean(data.feedback_submitted));
        setHasRegCodeMode(true);
        setChallengeRegCode(data.registration.registration_code);
        setReporterName((prev) => prev || data.registration.primary_contact_name || '');
        setReporterEmail(data.registration.primary_contact_email);
        setReporterPhone((prev) => prev || data.registration.primary_contact_phone || '');
        setTrackEmail((prev) => prev || data.registration.primary_contact_email);
        if (data.registration.total_amount && !amountClaimed) {
          setAmountClaimed(String(data.registration.total_amount));
        }

        const snapshot: OfflinePassSnapshot = {
          savedAt: new Date().toISOString(),
          lookupCode: cleanCode,
          lookupEmail: cleanEmail,
          payload: data,
          qrMap: qrs,
        };
        writeOfflineCache(snapshot);
        setCachedSnapshot(snapshot);
        return data;
      } catch {
        // Fallback to cached snapshot if offline and matching
        if (
          cachedSnapshot &&
          cachedSnapshot.lookupCode.toUpperCase() === cleanCode &&
          cachedSnapshot.lookupEmail.toLowerCase() === cleanEmail
        ) {
          setPassData(cachedSnapshot.payload);
          setQrMap(cachedSnapshot.qrMap);
          setLoadedFromCache(true);
          return cachedSnapshot.payload;
        }
        setLookupError(
          'Unable to reach the TSL pass service right now. Check your network connection or load a previously saved offline pass.'
        );
        return null;
      } finally {
        setLookupLoading(false);
      }
    },
    [amountClaimed, cachedSnapshot, generateQrCodesForAttendees]
  );

  // Auto-lookup when both ?code= and ?email= arrive via link
  useEffect(() => {
    if (
      !autoLookupAttemptedRef.current &&
      initialCode.length >= 4 &&
      /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(initialEmail)
    ) {
      autoLookupAttemptedRef.current = true;
      void performPassLookup(initialCode, initialEmail);
    }
  }, [initialCode, initialEmail, performPassLookup]);

  function switchTab(nextId: string) {
    const nextTab = parseTabParam(nextId);
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'pass') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', nextTab);
    }
    setSearchParams(nextParams, { replace: true });
  }

  function handleRestoreCachedPass() {
    if (!cachedSnapshot) return;
    setPassData(cachedSnapshot.payload);
    setQrMap(cachedSnapshot.qrMap);
    setLookupCode(cachedSnapshot.lookupCode);
    setLookupEmail(cachedSnapshot.lookupEmail);
    setSurveyCode(cachedSnapshot.lookupCode);
    setSurveyEmail(cachedSnapshot.lookupEmail);
    setSurveySuccess(Boolean(cachedSnapshot.payload.feedback_submitted));
    setLoadedFromCache(true);
    setLookupError(null);
  }

  function handleClearOfflinePass() {
    clearOfflineCache();
    setCachedSnapshot(null);
    if (loadedFromCache) {
      setPassData(null);
      setQrMap({});
      setLoadedFromCache(false);
    }
    notify({
      title: 'Offline pass cleared',
      description: 'Removed saved pass data from this browser.',
      tone: 'info',
    });
  }

  async function handleLookupSubmit(e: React.FormEvent) {
    e.preventDefault();
    await performPassLookup(lookupCode, lookupEmail);
  }

  async function handleSurveySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (surveySubmitting) return;
    setSurveyError(null);

    const code = (surveyCode || passData?.registration.registration_code || '').trim().toUpperCase();
    const emailVal = (surveyEmail || passData?.registration.primary_contact_email || '')
      .trim()
      .toLowerCase();

    if (code.length < 4 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailVal)) {
      setSurveyError('Enter your valid Registration Code and registered email address.');
      return;
    }
    if (npsScore === null || npsScore < 0 || npsScore > 10) {
      setSurveyError('Select a recommendation score from 0 to 10 before submitting.');
      return;
    }

    setSurveySubmitting(true);
    try {
      let eventId = passData?.event?.id || '';
      if (!eventId) {
        const lookedUp = await performPassLookup(code, emailVal);
        eventId = lookedUp?.event?.id || '';
      }
      if (!eventId) {
        setSurveyError(
          'Could not verify your registration for this evaluation. Confirm your registration code and email.'
        );
        return;
      }

      const res = await fetch('/api/my-pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_feedback',
          registration_code: code,
          email: emailVal,
          event_id: eventId,
          nps_score: npsScore,
          content_rating: contentRating,
          facilitator_rating: facilitatorRating,
          logistics_rating: logisticsRating,
          key_takeaways: keyTakeaways.trim() || undefined,
          improvement_suggestions: improvementSuggestions.trim() || undefined,
          allow_testimonial_quote: allowTestimonialQuote,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || json?.ok === false) {
        setSurveyError(
          json?.error || 'Could not record your course evaluation right now. Please try again.'
        );
        return;
      }

      setSurveySuccess(true);
      notify({
        title: 'Course evaluation submitted',
        description: 'Thank you. Your feedback has been recorded by TSL Academy.',
        tone: 'success',
      });
      // Refresh pass data so any feedback-gated certificates unlock immediately
      await performPassLookup(code, emailVal);
    } catch {
      setSurveyError('Network error while submitting your evaluation. Please retry shortly.');
    } finally {
      setSurveySubmitting(false);
    }
  }

  async function handleChallengeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (challengeSubmitting) return;
    setChallengeError(null);
    setChallengeGuardError(null);

    const cleanName = reporterName.trim();
    const cleanEmail = reporterEmail.trim().toLowerCase();
    const cleanDesc = challengeDescription.trim();
    const parsedAmount = Number(amountClaimed);

    if (cleanName.length < 2) {
      setChallengeError('Enter your full name.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setChallengeError('Enter a valid email address so Finance can send case updates.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setChallengeError('Enter the positive payment amount involved in this inquiry.');
      return;
    }
    if (cleanDesc.length < 10) {
      setChallengeError(
        'Provide at least 10 characters explaining what occurred, including any debit SMS or bank reference details.'
      );
      return;
    }
    if (!policyAcknowledged) {
      setChallengeError(
        'Please acknowledge TSL Sustainability’s Refund & Payment Dispute Policy before submitting.'
      );
      return;
    }

    if (requiresCaptchaForChallenge) {
      const captchaErr = challengeGuard.validateBeforeSubmit();
      if (captchaErr) {
        setChallengeGuardError(captchaErr);
        return;
      }
    }

    setChallengeSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        action: 'report_challenge',
        challenge_type: challengeType,
        reporter_name: cleanName,
        reporter_email: cleanEmail,
        email: cleanEmail,
        reporter_phone: reporterPhone.trim() || undefined,
        registration_code:
          hasRegCodeMode && challengeRegCode.trim()
            ? challengeRegCode.trim().toUpperCase()
            : undefined,
        payment_provider: paymentProvider,
        transaction_reference: transactionRef.trim() || undefined,
        amount_claimed: Math.round(parsedAmount * 100) / 100,
        currency: challengeCurrency,
        deducted_at: deductedAt ? new Date(deductedAt).toISOString() : undefined,
        description: cleanDesc,
        evidence_url: evidenceUrl.trim() || undefined,
        policy_acknowledged: true,
      };
      if (requiresCaptchaForChallenge) {
        payload.guard = challengeGuard.getGuardPayload();
      }

      const res = await fetch('/api/my-pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        error?: string;
        case_number?: string;
        challenge?: { case_number?: string; challenge_type?: string; status?: string };
      } | null;

      if (!res.ok || !json || json.ok === false) {
        const msg =
          json?.error || 'Could not log your payment challenge right now. Please try again.';
        if (json?.code === 'captcha_failed') {
          setChallengeGuardError(msg);
          void challengeGuard.resetChallenge(true);
        } else {
          setChallengeError(msg);
          if (requiresCaptchaForChallenge && json?.code !== 'rate_limited') {
            void challengeGuard.resetChallenge(true);
          }
        }
        return;
      }

      const caseNumber = json.case_number || json.challenge?.case_number || 'PC-TSL-SUBMITTED';
      setSubmittedCase({
        case_number: caseNumber,
        challenge_type: json.challenge?.challenge_type || challengeType,
        status: json.challenge?.status || 'open',
      });
      setTrackCaseNumber(caseNumber);
      setTrackEmail(cleanEmail);
      notify({
        title: `Payment Case Logged (${caseNumber})`,
        description: 'Our Finance Desk has received your case and will respond within SLA.',
        tone: 'success',
      });
      if (requiresCaptchaForChallenge) {
        void challengeGuard.resetChallenge(false);
      }
    } catch {
      setChallengeError(
        'Network error while submitting your payment challenge. Please retry or contact our Finance Desk directly.'
      );
    } finally {
      setChallengeSubmitting(false);
    }
  }

  async function runCaseStatusLookup(rawCase: string, rawEmail: string) {
    const cleanCase = rawCase.trim().toUpperCase();
    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!cleanCase || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setTrackError('Enter both your Case Number (e.g. PC-TSL-2026-0001) and email address.');
      return;
    }

    setTrackLoading(true);
    setTrackError(null);
    setTrackedChallenge(null);

    try {
      const res = await fetch('/api/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'lookup_challenge_status',
          case_number: cleanCase,
          email: cleanEmail,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        challenge?: PassChallengeSummary;
        case_number?: string;
        status?: string;
        challenge_type?: string;
        amount_claimed?: number;
        currency?: string;
        resolution_notes?: string | null;
        resolved_at?: string | null;
        created_at?: string | null;
        credit_note_number?: string | null;
      } | null;

      if (!res.ok || !json || json.ok === false) {
        setTrackError(
          json?.error ||
            'No payment challenge matched that case number and email address. Confirm your spelling and retry.'
        );
        return;
      }

      const record: PassChallengeSummary | null = json.challenge
        ? json.challenge
        : json.case_number
          ? {
              case_number: json.case_number,
              status: json.status || 'open',
              challenge_type: json.challenge_type || 'other',
              amount_claimed: json.amount_claimed,
              currency: json.currency,
              resolution_notes: json.resolution_notes,
              resolved_at: json.resolved_at,
              created_at: json.created_at,
              credit_note_number: json.credit_note_number,
            }
          : null;

      if (!record) {
        setTrackError('No payment challenge record was returned for those details.');
        return;
      }
      setTrackedChallenge(record);
    } catch {
      setTrackError('Unable to reach the case tracker right now. Please try again shortly.');
    } finally {
      setTrackLoading(false);
    }
  }

  async function handleCopyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify({
        title: `${label} copied`,
        description: `${text} copied to clipboard.`,
        tone: 'success',
      });
    } catch {
      // Ignore clipboard failures
    }
  }

  const invoiceRecordForModal = useMemo<InvoiceRecord | null>(() => {
    if (!passData) return null;
    if (passData.invoice && passData.invoice.invoice_number) {
      return {
        ...passData.invoice,
        event_title: passData.invoice.event_title || passData.event.title,
        event_dates:
          passData.invoice.event_dates ||
          formatDateRange(passData.event.start_date, passData.event.end_date),
        event_location:
          passData.invoice.event_location || passData.event.location_name || 'Accra, Ghana',
        org_tin: passData.invoice.org_tin || liveOrgTin,
        refund_policy_summary: passData.invoice.refund_policy_summary || policy.policy_summary,
      };
    }
    const reg = passData.registration;
    const total = Number(reg.total_amount ?? 0);
    return {
      invoice_number: reg.invoice_number || reg.registration_code,
      registration_id: reg.id,
      registration_code: reg.registration_code,
      event_id: passData.event.id,
      event_title: passData.event.title,
      event_dates: formatDateRange(passData.event.start_date, passData.event.end_date),
      event_location: passData.event.location_name || 'Accra, Ghana',
      bill_to_name: reg.primary_contact_name,
      bill_to_email: reg.primary_contact_email,
      bill_to_phone: reg.primary_contact_phone,
      bill_to_organization: reg.organization,
      currency: reg.currency || passData.event.currency || 'GHS',
      line_items: [
        {
          description: `${passData.event.title} (${formatDeliveryMode(passData.event.delivery_mode)})`,
          quantity: Math.max(1, reg.participant_count || 1),
          unit_price:
            reg.participant_count > 0 ? Math.round((total / reg.participant_count) * 100) / 100 : total,
          total,
        },
      ],
      subtotal: total,
      discount_total: Number(reg.promo_discount_amount ?? 0),
      total_amount: total,
      amount_paid: reg.payment_status === 'paid' ? total : 0,
      status: reg.payment_status === 'paid' ? 'paid' : reg.payment_status === 'waived' ? 'waived' : 'issued',
      payment_method: reg.payment_provider,
      payment_reference: reg.payment_reference,
      org_tin: liveOrgTin,
      refund_policy_summary: policy.policy_summary,
    };
  }, [passData, liveOrgTin, policy.policy_summary]);

  const certificatesBlockedByFeedback = Boolean(
    passData &&
      (passData.certificates_gated_by_feedback ||
        (passData.event.require_feedback_for_certificate && !passData.feedback_submitted))
  );

  // TAB 1 CONTENT: Retrieve My Pass & Receipt
  const tabPassContent = (
    <div className="space-y-8">
      {/* Offline Banner & Saved Pass Restore */}
      {isOffline ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <div className="flex items-start gap-3">
            <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="font-bold">Offline Venue Mode Active</p>
              <p className="mt-0.5 text-xs leading-relaxed">
                {passData
                  ? 'Displaying your locally saved delegate QR pass and 6-digit check-in PIN for fast venue entrance check-in.'
                  : 'You are currently offline. Passes previously retrieved on this device remain accessible here without internet.'}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {cachedSnapshot && !passData ? (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/80 p-4 sm:flex-row sm:items-center sm:px-5">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wider text-[#024526] uppercase">
              Saved Offline Pass Available
            </p>
            <p className="mt-0.5 text-sm text-slate-700">
              <strong className="font-mono text-[#024526]">{cachedSnapshot.lookupCode}</strong> ·{' '}
              {cachedSnapshot.payload.event.title} (cached {formatDate(cachedSnapshot.savedAt)})
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button type="button" variant="primary" size="sm" onClick={handleRestoreCachedPass}>
              Open Saved Pass
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearOfflinePass}
              iconLeft={<Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      {/* Lookup Form */}
      <Card tone="plain" padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Retrieve Your Delegate Pass, Invoice &amp; Certificates
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Enter your registration code and email address. Retrieved passes are saved automatically
              on this device so your QR code and 6-digit PIN stay readable inside conference halls.
            </p>
          </div>
          <ButtonLink
            to="/checkin"
            variant="secondary"
            size="sm"
            iconLeft={<QrCode className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
          >
            Venue Entrance Check-In
          </ButtonLink>
        </div>

        <form onSubmit={(e) => void handleLookupSubmit(e)} noValidate className="mt-5 grid gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-4">
            <label htmlFor={lookupCodeId} className="block text-sm font-semibold text-slate-800">
              Registration Code <span className="text-rose-700">*</span>
            </label>
            <input
              id={lookupCodeId}
              name="registration_code"
              type="text"
              required
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
              placeholder="TSL-REG-2026-..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-semibold text-slate-900 uppercase"
            />
          </div>

          <div className="md:col-span-5">
            <label htmlFor={lookupEmailId} className="block text-sm font-semibold text-slate-800">
              Registered Email Address <span className="text-rose-700">*</span>
            </label>
            <input
              id={lookupEmailId}
              name="email"
              type="email"
              inputMode="email"
              required
              autoComplete="email"
              spellCheck={false}
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
              placeholder="delegate@organization.com"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
            />
          </div>

          <div className="md:col-span-3">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={lookupLoading}
              loadingText="Retrieving…"
              className="w-full"
              iconLeft={<Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Retrieve Pass
            </Button>
          </div>
        </form>

        {lookupError ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <p>{lookupError}</p>
              <button
                type="button"
                onClick={() => switchTab('dispute')}
                className="mt-1.5 inline-flex min-h-11 items-center font-semibold text-[#0C6460] underline underline-offset-2"
              >
                Was your payment deducted without a registration code? Report a payment challenge
              </button>
            </div>
          </div>
        ) : null}
      </Card>

      {/* Loaded Registration & Delegate Passes */}
      {passData ? (
        <div className="space-y-6">
          {/* Event & Registration Summary Card */}
          <Card tone="tint" padding="lg">
            <div className="flex flex-col justify-between gap-4 border-b border-[#0C6460]/15 pb-5 lg:flex-row lg:items-start">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    label={formatPaymentStatusBadge(passData.registration.payment_status).label}
                    tone={formatPaymentStatusBadge(passData.registration.payment_status).tone}
                    size="md"
                  />
                  <Badge label={formatDeliveryMode(passData.event.delivery_mode)} tone="teal" />
                  {loadedFromCache ? (
                    <Badge label="Offline Saved Copy" tone="amber" />
                  ) : null}
                </div>
                <h3 className="text-xl font-bold text-[#024526] sm:text-2xl">
                  {passData.event.title}
                </h3>
                <p className="font-mono text-xs font-bold text-slate-700">
                  Registration Code: {passData.registration.registration_code}
                  {passData.registration.invoice_number
                    ? ` · Invoice: ${passData.registration.invoice_number}`
                    : ''}
                </p>
                <ul role="list" className="flex flex-wrap gap-x-5 gap-y-1.5 pt-1 text-xs font-medium text-slate-700">
                  <li className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    <span>{formatDateRange(passData.event.start_date, passData.event.end_date)}</span>
                  </li>
                  <li className="inline-flex items-center gap-1.5 tabular-nums">
                    <Clock className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    <span>{formatTimeRange(passData.event.start_date, passData.event.end_date)}</span>
                  </li>
                  {passData.event.location_name ? (
                    <li className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{passData.event.location_name}</span>
                    </li>
                  ) : null}
                </ul>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => setInvoiceModalOpen(true)}
                  iconLeft={<Receipt className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  View / Print Official A4 Invoice &amp; Receipt
                </Button>
                <CalendarSyncMenu
                  event={{
                    slug: passData.event.slug,
                    title: passData.event.title,
                    summary: passData.event.summary,
                    start_date: passData.event.start_date,
                    end_date: passData.event.end_date,
                    location_name: passData.event.location_name,
                    location_address: passData.event.location_address,
                    registration_code: passData.registration.registration_code,
                  }}
                  variant="default"
                  align="end"
                  label="Add to Calendar"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
              <span>
                Primary Contact: <strong>{passData.registration.primary_contact_name}</strong> (
                {passData.registration.primary_contact_email}) ·{' '}
                <span className="tabular-nums">{passData.registration.participant_count}</span>{' '}
                {passData.registration.participant_count === 1 ? 'delegate' : 'delegates'}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => switchTab('dispute')}
                  className="inline-flex min-h-11 items-center font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                >
                  Report a Payment Issue or Request Refund
                </button>
                <button
                  type="button"
                  onClick={handleClearOfflinePass}
                  className="inline-flex min-h-11 items-center gap-1 text-slate-600 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Clear Offline Copy
                </button>
              </div>
            </div>
          </Card>

          {/* Attendee QR Check-In Passes */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Ticket className="h-5 w-5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Delegate Check-In Passes ({passData.attendees.length})
              </h3>
              <p className="text-xs text-slate-600">
                Present QR code or 6-digit PIN at the Accra registration desk.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {passData.attendees.map((att) => {
                const sessions = extractSessionBadges(att);
                return (
                  <article
                    key={att.id || att.ticket_qr_code}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)]"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold tracking-[0.12em] text-[#0C6460] uppercase">
                          Official Delegate Pass
                        </p>
                        <h4 className="mt-1 text-base font-bold text-slate-900">{att.full_name}</h4>
                        {att.job_title ? (
                          <p className="text-xs font-medium text-slate-700">{att.job_title}</p>
                        ) : null}
                        {att.organization ? (
                          <p className="text-xs text-slate-600">{att.organization}</p>
                        ) : null}

                        <p className="mt-2.5 font-mono text-xs font-semibold text-slate-700">
                          {att.ticket_qr_code}
                        </p>

                        {att.checkin_pin ? (
                          <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-[#0C6460]/30 bg-[#EFFDFC] px-3 py-1.5">
                            <span className="text-[10px] font-bold tracking-wider text-[#0C6460] uppercase">
                              6-Digit PIN
                            </span>
                            <code
                              translate="no"
                              className="font-mono text-sm font-extrabold tracking-widest text-[#024526] tabular-nums"
                            >
                              {att.checkin_pin}
                            </code>
                          </div>
                        ) : null}
                      </div>

                      {qrMap[att.ticket_qr_code] ? (
                        <img
                          src={qrMap[att.ticket_qr_code]}
                          alt={`Check-in QR code for ${att.full_name}`}
                          width={120}
                          height={120}
                          className="h-30 w-30 shrink-0 rounded-xl border border-slate-200 bg-white p-1.5"
                        />
                      ) : null}
                    </div>

                    {/* Multi-Day Checked-In Session Badges */}
                    <div className="border-t border-slate-100 pt-3">
                      <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                        Attendance &amp; Checked-In Sessions
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {sessions.length > 0 ? (
                          sessions.map((session) => (
                            <Badge key={session} label={`Checked In: ${session}`} tone="emerald" />
                          ))
                        ) : att.checked_in ? (
                          <Badge label="Checked In" tone="emerald" />
                        ) : (
                          <Badge label="Awaiting Venue Check-In" tone="slate" />
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Issued Certificates or Feedback-Gated Unlock Prompt */}
          <Card tone="plain" padding="lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Award className="h-5 w-5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-lg font-bold text-slate-900">Issued Certificates &amp; Credentials</h3>
              </div>
              <ButtonLink to="/verify" variant="secondary" size="sm">
                Public Certificate Registry
              </ButtonLink>
            </div>

            {certificatesBlockedByFeedback ? (
              <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="text-xs font-bold tracking-wider text-amber-900 uppercase">
                      Evaluation Required Before Download
                    </p>
                    <p className="mt-1 text-sm font-semibold text-amber-950">
                      Complete the 2-minute Post-Event Course Evaluation to access your official
                      TSL Academy certificate.
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-amber-900">
                      Delegate feedback helps TSL Academy maintain ISSB Training Partner curriculum
                      standards and CPD accreditation quality.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => switchTab('survey')}
                    className="shrink-0"
                    iconLeft={<Star className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Complete Evaluation Survey
                  </Button>
                </div>
              </div>
            ) : passData.certificates && passData.certificates.length > 0 ? (
              <ul role="list" className="mt-4 divide-y divide-slate-200">
                {passData.certificates.map((cert) => (
                  <li
                    key={cert.certificate_code}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">{cert.recipient_name}</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {cert.program_title || passData.event.title}
                        {cert.issue_date ? ` · Issued ${formatDate(cert.issue_date)}` : ''}
                      </p>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-[#024526]">
                        {cert.certificate_code}
                      </p>
                    </div>
                    <ButtonLink
                      to={`/verify/${encodeURIComponent(cert.certificate_code)}`}
                      variant="primary"
                      size="sm"
                      iconLeft={<ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      View &amp; Download Certificate
                    </ButtonLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-600">
                Certificates for this cohort will appear here automatically once issued by TSL
                Academy following attendance verification.
              </p>
            )}
          </Card>

          {/* Linked Payment Challenges on File */}
          {passData.payment_challenges && passData.payment_challenges.length > 0 ? (
            <Card tone="subtle" padding="md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Payment Support Cases Linked to This Registration
                </h3>
                <button
                  type="button"
                  onClick={() => switchTab('dispute')}
                  className="inline-flex min-h-11 items-center text-xs font-semibold text-[#0C6460] underline underline-offset-2"
                >
                  Open Payment Support Desk
                </button>
              </div>
              <ul role="list" className="mt-3 space-y-2 text-xs">
                {passData.payment_challenges.map((ch) => (
                  <li
                    key={ch.case_number}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[#024526]">{ch.case_number}</span>
                      <span className="ml-2 text-slate-700">
                        {PAYMENT_CHALLENGE_TYPE_LABELS[ch.challenge_type as PaymentChallengeType]
                          ?.shortLabel || ch.challenge_type}
                      </span>
                    </div>
                    <Badge
                      label={
                        PAYMENT_CHALLENGE_STATUS_META[ch.status as PaymentChallengeStatus]?.label ||
                        ch.status
                      }
                      tone={mapChallengeStatusTone(ch.status)}
                    />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  // TAB 2 CONTENT: Post-Event Course Evaluation (NPS)
  const tabSurveyContent = (
    <Card tone="plain" padding="lg">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-[0.14em] text-[#0C6460] uppercase">
          TSL Academy Quality Assurance
        </p>
        <h2 className="mt-1 text-xl font-bold text-slate-900">
          Post-Event Course Evaluation &amp; NPS Survey
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          Share candid ratings on curriculum depth, facilitation, and logistics. Where required by
          the cohort, submitting this evaluation immediately enables certificate downloads in Tab 1.
        </p>
      </div>

      {surveySuccess ? (
        <div role="status" className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-[#024526]" strokeWidth={1.75} aria-hidden="true" />
          <h3 className="mt-3 text-lg font-bold text-[#024526]">
            Thank You — Evaluation Recorded
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-emerald-950/90">
            Your course evaluation has been linked to registration{' '}
            <strong className="font-mono">{surveyCode || passData?.registration.registration_code}</strong>.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button type="button" variant="primary" onClick={() => switchTab('pass')}>
              Return to My Pass &amp; Certificates
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSurveySubmit(e)} noValidate className="mt-6 space-y-6">
          {surveyError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <p>{surveyError}</p>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={surveyCodeId} className="block text-sm font-semibold text-slate-800">
                Registration Code <span className="text-rose-700">*</span>
              </label>
              <input
                id={surveyCodeId}
                type="text"
                required
                autoCapitalize="characters"
                value={surveyCode}
                onChange={(e) => setSurveyCode(e.target.value.toUpperCase())}
                placeholder="TSL-REG-2026-..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-semibold text-slate-900 uppercase"
              />
            </div>
            <div>
              <label htmlFor={surveyEmailId} className="block text-sm font-semibold text-slate-800">
                Registered Email Address <span className="text-rose-700">*</span>
              </label>
              <input
                id={surveyEmailId}
                type="email"
                inputMode="email"
                required
                value={surveyEmail}
                onChange={(e) => setSurveyEmail(e.target.value)}
                placeholder="delegate@organization.com"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
          </div>

          {/* 0–10 NPS Selector */}
          <fieldset>
            <legend className="text-sm font-bold text-slate-900">
              How likely are you to recommend this TSL Academy workshop to a colleague or peer? (0–10){' '}
              <span className="text-rose-700">*</span>
            </legend>
            <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-11">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                const active = npsScore === val;
                return (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setNpsScore(val)}
                    className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border font-mono text-sm font-bold tabular-nums transition-colors ${
                      active
                        ? 'border-[#024526] bg-[#024526] text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:border-[#0C6460] hover:bg-[#EFFDFC]'
                    }`}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
              <span>0 — Not at all likely</span>
              <span>10 — Extremely likely</span>
            </div>
          </fieldset>

          {/* 1–5 Dimension Ratings */}
          <div className="grid gap-5 md:grid-cols-3">
            {(
              [
                {
                  label: 'Technical Content & Materials',
                  value: contentRating,
                  setter: setContentRating,
                },
                {
                  label: 'Facilitator Expertise & Clarity',
                  value: facilitatorRating,
                  setter: setFacilitatorRating,
                },
                {
                  label: 'Venue, Coordination & Logistics',
                  value: logisticsRating,
                  setter: setLogisticsRating,
                },
              ] as const
            ).map((dim) => (
              <fieldset
                key={dim.label}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <legend className="text-xs font-bold text-slate-900">{dim.label}</legend>
                <div className="mt-2.5 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((rating) => {
                    const active = dim.value === rating;
                    return (
                      <button
                        key={rating}
                        type="button"
                        aria-pressed={active}
                        aria-label={`${dim.label}: ${rating} out of 5`}
                        onClick={() => dim.setter(rating)}
                        className={`inline-flex h-11 flex-1 items-center justify-center rounded-lg border font-mono text-sm font-bold tabular-nums transition-colors ${
                          active
                            ? 'border-[#0C6460] bg-[#0C6460] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:border-[#0C6460]'
                        }`}
                      >
                        {rating}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-600">1 = Poor · 5 = Excellent</p>
              </fieldset>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor={takeawaysId} className="block text-sm font-semibold text-slate-800">
                Key Takeaways for Your Organization (Optional)
              </label>
              <textarea
                id={takeawaysId}
                rows={3}
                value={keyTakeaways}
                onChange={(e) => setKeyTakeaways(e.target.value)}
                placeholder="Which IFRS S1/S2 tools, GHG methodologies, or drafting clinics were most practical?"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor={improvementsId} className="block text-sm font-semibold text-slate-800">
                Suggestions for Future Cohorts (Optional)
              </label>
              <textarea
                id={improvementsId}
                rows={3}
                value={improvementSuggestions}
                onChange={(e) => setImprovementSuggestions(e.target.value)}
                placeholder="Share any pacing, sector case study, or logistics recommendations…"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={allowTestimonialQuote}
              onChange={(e) => setAllowTestimonialQuote(e.target.checked)}
              className="mt-1 h-4 w-4"
            />
            <span>
              Permission for <span translate="no">TSL Academy</span> to reference my feedback as an
              anonymous or attributed delegate testimonial in future programme brochures.
            </span>
          </label>

          <div className="flex justify-end border-t border-slate-200 pt-4">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={surveySubmitting}
              loadingText="Submitting Evaluation…"
              iconLeft={<ClipboardCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Submit Course Evaluation
            </Button>
          </div>
        </form>
      )}
    </Card>
  );

  // TAB 3 CONTENT: Report a Payment Challenge / Request Refund + Live Policy + Case Tracker
  const selectedChallengeMeta = PAYMENT_CHALLENGE_TYPE_LABELS[challengeType];

  const tabDisputeContent = (
    <div className="space-y-8">
      {/* Live Refund & Payment Dispute Policy Panel */}
      <section
        aria-labelledby="refund-policy-heading"
        className="rounded-2xl border border-[#0C6460]/30 bg-[#EFFDFC]/75 p-5 sm:p-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0C6460]/20 pb-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.14em] text-[#0C6460] uppercase">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Official Institutional Policy</span>
            </p>
            <h2 id="refund-policy-heading" className="mt-1 text-xl font-bold text-[#024526]">
              TSL Sustainability Refund &amp; Payment Dispute Policy
            </h2>
          </div>
          <div className="text-xs text-slate-700">
            <p className="font-semibold text-[#024526]">Finance Reconciliation Desk</p>
            <p className="mt-0.5 tabular-nums">
              <a
                href={`mailto:${policy.dispute_contact_email}`}
                className="font-semibold text-[#0C6460] underline underline-offset-2"
              >
                {policy.dispute_contact_email}
              </a>{' '}
              ·{' '}
              <a
                href={normalizePhoneHref(policy.dispute_contact_phone)}
                className="font-semibold text-slate-800 hover:text-[#0C6460]"
              >
                {policy.dispute_contact_phone}
              </a>
            </p>
          </div>
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-[#0C6460]/15 bg-white p-4">
            <dt className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
              Full Refund (100%)
            </dt>
            <dd className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
              {policy.full_refund_days_before}+ calendar days before start
            </dd>
            <dd className="mt-0.5 text-xs text-slate-600">
              Written cancellations submitted at least {policy.full_refund_days_before} days prior
              qualify for a full 100% refund.
            </dd>
          </div>

          <div className="rounded-xl border border-[#0C6460]/15 bg-white p-4">
            <dt className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
              Partial Refund ({policy.partial_refund_percent}%)
            </dt>
            <dd className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
              {policy.partial_refund_days_before}–
              {Math.max(policy.full_refund_days_before - 1, policy.partial_refund_days_before)}{' '}
              calendar days prior
            </dd>
            <dd className="mt-0.5 text-xs text-slate-600">
              Eligible for a {policy.partial_refund_percent}% refund or 100% cohort credit transfer.
            </dd>
          </div>

          <div className="rounded-xl border border-[#0C6460]/15 bg-white p-4">
            <dt className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
              Delegate Substitution
            </dt>
            <dd className="mt-1 text-sm font-bold text-slate-900">
              {policy.allow_delegate_substitution ? 'Free Colleague Substitution' : 'By Approval'}
            </dd>
            <dd className="mt-0.5 text-xs text-slate-600">
              Organizations may nominate a replacement colleague at no extra cost prior to event start.
            </dd>
          </div>

          <div className="rounded-xl border border-[#0C6460]/15 bg-white p-4">
            <dt className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
              Cohort Credit Transfer
            </dt>
            <dd className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
              Valid for {policy.allow_credit_transfer_months} months
            </dd>
            <dd className="mt-0.5 text-xs text-slate-600">
              Transfer 100% of paid tuition toward any scheduled TSL Academy cohort within{' '}
              {policy.allow_credit_transfer_months} months.
            </dd>
          </div>

          <div className="rounded-xl border border-amber-300/70 bg-amber-50/75 p-4">
            <dt className="text-[11px] font-bold tracking-wider text-amber-900 uppercase">
              Deducted — Not Reflected SLA
            </dt>
            <dd className="mt-1 text-sm font-bold text-amber-950 tabular-nums">
              24–{policy.deducted_not_reflected_sla_hours} business hours
            </dd>
            <dd className="mt-0.5 text-xs text-amber-950/85">
              MoMo, card, or EFT debits that did not reflect automatically are investigated and
              reconciled on priority.
            </dd>
          </div>

          <div className="rounded-xl border border-[#0C6460]/15 bg-white p-4">
            <dt className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
              Refund Settlement Window
            </dt>
            <dd className="mt-1 text-sm font-bold text-slate-900">
              {policy.refund_processing_business_days}
            </dd>
            <dd className="mt-0.5 text-xs text-slate-600">
              Approved refunds settle via the original Paystack, MoMo, card, or bank transfer rail.
            </dd>
          </div>
        </dl>

        <p className="mt-4 text-xs leading-relaxed text-slate-700">{policy.policy_summary}</p>
      </section>

      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Submit a Payment Challenge / Refund Request Form */}
        <div className="min-w-0 lg:col-span-8">
          <Card tone="plain" padding="lg">
            <div className="border-b border-slate-200 pb-4">
              <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <FileWarning className="h-5 w-5 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
                Report a Payment Challenge or Request a Refund
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Log a deducted-not-reflected payment, duplicate charge, bank transfer proof, or
                cancellation refund request to receive a trackable case number (
                <code className="font-mono text-xs font-bold text-[#024526]">PC-TSL-YYYY-NNNN</code>
                ).
              </p>
            </div>

            {submittedCase ? (
              <div
                role="status"
                className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center"
              >
                <CheckCircle2
                  className="mx-auto h-10 w-10 text-[#024526]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h4 className="mt-3 text-lg font-bold text-[#024526]">
                  Payment Support Case Logged
                </h4>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-emerald-950/90">
                  Our Finance Reconciliation Desk has received your report and logged it for
                  priority verification.
                </p>

                <div className="mx-auto mt-5 max-w-sm rounded-xl border border-[#0C6460]/30 bg-white px-4 py-3.5">
                  <p className="text-[11px] font-bold tracking-[0.14em] text-[#0C6460] uppercase">
                    Trackable Case Number
                  </p>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <code
                      translate="no"
                      className="font-mono text-lg font-extrabold text-[#024526] tabular-nums"
                    >
                      {submittedCase.case_number}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(submittedCase.case_number, 'Case number')}
                      aria-label="Copy payment case number"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#0C6460] transition-colors hover:bg-[#EFFDFC]"
                    >
                      <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Investigation SLA: 24–{policy.deducted_not_reflected_sla_hours} business hours ·
                    Refund settlement: {policy.refund_processing_business_days}.
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => void runCaseStatusLookup(submittedCase.case_number, reporterEmail)}
                  >
                    Check Live Case Status
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setSubmittedCase(null);
                      setTransactionRef('');
                      setChallengeDescription('');
                      setEvidenceUrl('');
                    }}
                  >
                    Submit Another Report
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleChallengeSubmit(e)} noValidate className="mt-5 space-y-5">
                {challengeError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <p>{challengeError}</p>
                  </div>
                ) : null}

                {/* Registered vs Interrupted / Unregistered Payer Toggle */}
                <fieldset>
                  <legend className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                    Do You Have a TSL Registration Code?
                  </legend>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        hasRegCodeMode
                          ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="has_reg_code"
                        checked={hasRegCodeMode}
                        onChange={() => setHasRegCodeMode(true)}
                        className="h-4 w-4"
                      />
                      <span>Yes — I have a Registration Code</span>
                    </label>
                    <label
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        !hasRegCodeMode
                          ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="has_reg_code"
                        checked={!hasRegCodeMode}
                        onChange={() => setHasRegCodeMode(false)}
                        className="h-4 w-4"
                      />
                      <span>No — Payment Deducted Before Code Issued</span>
                    </label>
                  </div>
                </fieldset>

                {/* Challenge Category */}
                <div>
                  <label htmlFor={chTypeId} className="block text-sm font-semibold text-slate-800">
                    Nature of Payment Challenge <span className="text-rose-700">*</span>
                  </label>
                  <select
                    id={chTypeId}
                    value={challengeType}
                    onChange={(e) => setChallengeType(e.target.value as PaymentChallengeType)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  >
                    {PUBLIC_CHALLENGE_TYPES.map((typeKey) => (
                      <option key={typeKey} value={typeKey}>
                        {PAYMENT_CHALLENGE_TYPE_LABELS[typeKey].label}
                      </option>
                    ))}
                  </select>
                  {selectedChallengeMeta ? (
                    <p className="mt-1.5 text-xs text-slate-600">
                      {selectedChallengeMeta.description}
                    </p>
                  ) : null}
                </div>

                {/* Reporter & Registration Fields */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor={chNameId} className="block text-sm font-semibold text-slate-800">
                      Full Name <span className="text-rose-700">*</span>
                    </label>
                    <input
                      id={chNameId}
                      type="text"
                      required
                      autoComplete="name"
                      value={reporterName}
                      onChange={(e) => setReporterName(e.target.value)}
                      placeholder="Full name of payer or coordinator"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor={chEmailId} className="block text-sm font-semibold text-slate-800">
                      Email Address <span className="text-rose-700">*</span>
                    </label>
                    <input
                      id={chEmailId}
                      type="email"
                      inputMode="email"
                      required
                      autoComplete="email"
                      value={reporterEmail}
                      onChange={(e) => setReporterEmail(e.target.value)}
                      placeholder="name@organization.com"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor={chPhoneId} className="block text-sm font-semibold text-slate-800">
                      Telephone / Mobile Money Number
                    </label>
                    <input
                      id={chPhoneId}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={reporterPhone}
                      onChange={(e) => setReporterPhone(e.target.value)}
                      placeholder="+233 244 000 000"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  {hasRegCodeMode ? (
                    <div>
                      <label htmlFor={chRegCodeId} className="block text-sm font-semibold text-slate-800">
                        Registration Code
                      </label>
                      <input
                        id={chRegCodeId}
                        type="text"
                        autoCapitalize="characters"
                        value={challengeRegCode}
                        onChange={(e) => setChallengeRegCode(e.target.value.toUpperCase())}
                        placeholder="TSL-REG-2026-..."
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-semibold text-slate-900 uppercase"
                      />
                    </div>
                  ) : null}
                </div>

                {/* Transaction Details */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor={chProviderId} className="block text-sm font-semibold text-slate-800">
                      Payment Channel / Provider <span className="text-rose-700">*</span>
                    </label>
                    <select
                      id={chProviderId}
                      value={paymentProvider}
                      onChange={(e) => setPaymentProvider(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    >
                      {PAYMENT_PROVIDER_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={chTxRefId} className="block text-sm font-semibold text-slate-800">
                      Transaction / MoMo / Bank Reference
                    </label>
                    <input
                      id={chTxRefId}
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder="Paystack ref, MoMo TxID, or bank slip ref"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label htmlFor={chAmountId} className="block text-sm font-semibold text-slate-800">
                        Amount Claimed <span className="text-rose-700">*</span>
                      </label>
                      <input
                        id={chAmountId}
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="0.01"
                        required
                        value={amountClaimed}
                        onChange={(e) => setAmountClaimed(e.target.value)}
                        placeholder="0.00"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums text-slate-900"
                      />
                    </div>
                    <div>
                      <label htmlFor={chCurrencyId} className="block text-sm font-semibold text-slate-800">
                        Currency
                      </label>
                      <select
                        id={chCurrencyId}
                        value={challengeCurrency}
                        onChange={(e) => setChallengeCurrency(e.target.value as 'GHS' | 'USD')}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2.5 text-sm font-semibold text-slate-900"
                      >
                        <option value="GHS">GHS</option>
                        <option value="USD">USD</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor={chDateId} className="block text-sm font-semibold text-slate-800">
                      Deduction Date &amp; Time
                    </label>
                    <input
                      id={chDateId}
                      type="datetime-local"
                      value={deductedAt}
                      onChange={(e) => setDeductedAt(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor={chDescId} className="block text-sm font-semibold text-slate-800">
                    Detailed Description of Issue <span className="text-rose-700">*</span>
                  </label>
                  <textarea
                    id={chDescId}
                    rows={4}
                    required
                    value={challengeDescription}
                    onChange={(e) => setChallengeDescription(e.target.value)}
                    placeholder="Describe the event name, payment channel used, debit SMS details, or cancellation refund reason…"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor={chEvidenceId} className="block text-sm font-semibold text-slate-800">
                    Receipt / Bank Advice Link (Optional)
                  </label>
                  <input
                    id={chEvidenceId}
                    type="url"
                    value={evidenceUrl}
                    onChange={(e) => setEvidenceUrl(e.target.value)}
                    placeholder="https://… (or email attachment quoting your case number after submission)"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>

                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs leading-relaxed text-slate-700">
                  <input
                    type="checkbox"
                    required
                    checked={policyAcknowledged}
                    onChange={(e) => setPolicyAcknowledged(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span>
                    I have reviewed and acknowledge TSL Sustainability’s{' '}
                    <strong>Refund &amp; Payment Dispute Policy</strong> above (including the 14-day
                    full refund, 7–13 day {policy.partial_refund_percent}% refund, colleague
                    substitution, {policy.allow_credit_transfer_months}-month credit transfer, and{' '}
                    {policy.refund_processing_business_days} settlement window).{' '}
                    <span className="text-rose-700">*</span>
                  </span>
                </label>

                {requiresCaptchaForChallenge ? (
                  <PublicFormGuard guard={challengeGuard} compact error={challengeGuardError} />
                ) : null}

                <div className="flex justify-end border-t border-slate-200 pt-4">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={challengeSubmitting}
                    loadingText="Logging Case…"
                    iconLeft={<FileWarning className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Submit Payment Challenge / Refund Request
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>

        {/* Track Existing Case Status Widget */}
        <aside className="min-w-0 space-y-5 lg:col-span-4">
          <Card tone="plain" padding="md" className="border-[#0C6460]/30">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Search className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Track Existing Case Status
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Enter your case reference number and email to check real-time reconciliation or refund
              status from our Finance Desk.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runCaseStatusLookup(trackCaseNumber, trackEmail);
              }}
              noValidate
              className="mt-4 space-y-3"
            >
              <div>
                <label htmlFor={trackCaseId} className="block text-xs font-semibold text-slate-800">
                  Case Number
                </label>
                <input
                  id={trackCaseId}
                  type="text"
                  autoCapitalize="characters"
                  value={trackCaseNumber}
                  onChange={(e) => setTrackCaseNumber(e.target.value.toUpperCase())}
                  placeholder="PC-TSL-2026-0001"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 uppercase"
                />
              </div>
              <div>
                <label htmlFor={trackEmailId} className="block text-xs font-semibold text-slate-800">
                  Email Used on Report
                </label>
                <input
                  id={trackEmailId}
                  type="email"
                  inputMode="email"
                  value={trackEmail}
                  onChange={(e) => setTrackEmail(e.target.value)}
                  placeholder="name@organization.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                size="md"
                loading={trackLoading}
                loadingText="Checking…"
                className="w-full"
              >
                Check Case Status
              </Button>
            </form>

            {trackError ? (
              <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
                {trackError}
              </p>
            ) : null}

            {trackedChallenge ? (
              <div
                role="status"
                className="mt-4 space-y-2.5 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/70 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="font-mono font-bold text-[#024526]">
                    {trackedChallenge.case_number}
                  </code>
                  <Badge
                    label={
                      PAYMENT_CHALLENGE_STATUS_META[
                        trackedChallenge.status as PaymentChallengeStatus
                      ]?.label || trackedChallenge.status
                    }
                    tone={mapChallengeStatusTone(trackedChallenge.status)}
                  />
                </div>
                <p className="font-semibold text-slate-900">
                  {PAYMENT_CHALLENGE_TYPE_LABELS[
                    trackedChallenge.challenge_type as PaymentChallengeType
                  ]?.label || trackedChallenge.challenge_type}
                </p>
                {trackedChallenge.amount_claimed !== undefined ? (
                  <p className="text-slate-700 tabular-nums">
                    Amount Claimed:{' '}
                    <strong>
                      {formatCurrency(
                        Number(trackedChallenge.amount_claimed),
                        trackedChallenge.currency || 'GHS'
                      )}
                    </strong>
                  </p>
                ) : null}
                {trackedChallenge.created_at ? (
                  <p className="text-slate-600 tabular-nums">
                    Logged: {formatDate(trackedChallenge.created_at)}
                  </p>
                ) : null}
                {trackedChallenge.credit_note_number ? (
                  <p className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-semibold text-[#024526]">
                    Credit Note Issued:{' '}
                    <code className="font-mono">{trackedChallenge.credit_note_number}</code>
                  </p>
                ) : null}
                {trackedChallenge.resolution_notes ? (
                  <div className="border-t border-[#0C6460]/15 pt-2 text-slate-700">
                    <p className="font-semibold text-slate-900">Finance Desk Update</p>
                    <p className="mt-0.5 leading-relaxed whitespace-pre-line">
                      {trackedChallenge.resolution_notes}
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-600">
                    Your case is actively queued with the TSL Finance Reconciliation Desk.
                  </p>
                )}
                {trackedChallenge.resolved_at ? (
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    Resolved: {formatDate(trackedChallenge.resolved_at)}
                  </p>
                ) : null}
              </div>
            ) : null}
          </Card>

          <Card tone="subtle" padding="md">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <HelpCircle className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Need Urgent Assistance?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              If your workshop begins within 24 hours and a Mobile Money or bank debit has not
              reflected, submit a case above first so you receive a case number, then call our Accra
              desk directly.
            </p>
            <div className="mt-3 flex flex-col gap-1 text-xs font-semibold">
              <a
                href={normalizePhoneHref(policy.dispute_contact_phone)}
                className="inline-flex min-h-11 items-center text-[#024526] tabular-nums hover:underline"
              >
                {policy.dispute_contact_phone}
              </a>
              <a
                href={`mailto:${policy.dispute_contact_email}`}
                className="inline-flex min-h-11 items-center text-[#0C6460] hover:underline"
              >
                {policy.dispute_contact_email}
              </a>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );

  const portalTabs: TabItem[] = [
    {
      id: 'pass',
      label: 'Retrieve My Pass & Receipt',
      icon: <QrCode className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />,
      content: tabPassContent,
    },
    {
      id: 'survey',
      label: 'Post-Event Course Evaluation (NPS)',
      icon: <MessageSquare className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />,
      content: tabSurveyContent,
    },
    {
      id: 'dispute',
      label: 'Report Payment Challenge / Refund',
      icon: <FileWarning className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />,
      content: tabDisputeContent,
    },
  ];

  return (
    <>
      <PageHero
        eyebrow="Delegate Self-Service Portal"
        title="My Pass, Official Receipts & Payment Support"
        lede="Access your offline-ready QR check-in pass and 6-digit PIN, print official A4 GRA-compliant receipts, submit post-event evaluations, or log and track a payment reconciliation or refund case."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'My Pass & Receipts' }]}
      />

      <Section tone="plain" padding="md" container="default">
        <Tabs
          items={portalTabs}
          value={activeTab}
          onChange={switchTab}
          ariaLabel="Delegate self-service portal sections"
          panelClassName="pt-6"
        />

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-xs text-slate-600">
          <p>
            Looking for upcoming workshops or need to verify an issued credential?
          </p>
          <div className="flex flex-wrap items-center gap-4 font-semibold">
            <Link
              to="/events"
              className="inline-flex min-h-11 items-center text-[#0C6460] hover:text-[#024526] hover:underline"
            >
              Browse Events
            </Link>
            <Link
              to="/verify"
              className="inline-flex min-h-11 items-center text-[#0C6460] hover:text-[#024526] hover:underline"
            >
              Verify Certificate
            </Link>
            <Link
              to="/contact"
              className="inline-flex min-h-11 items-center text-[#0C6460] hover:text-[#024526] hover:underline"
            >
              Contact Accra Office
            </Link>
          </div>
        </div>
      </Section>

      <InvoiceModal
        open={invoiceModalOpen}
        invoice={invoiceRecordForModal}
        onClose={() => setInvoiceModalOpen(false)}
        orgName={settings.org_name ? `${settings.org_name} Ltd` : 'TSL Sustainability Ltd'}
        orgAddress={settings.address}
        orgGhanaPostGps={settings.ghana_post_gps}
        orgEmail={settings.primary_email}
        orgPhone={settings.support_phone}
        orgSecondaryPhone={settings.secondary_phone}
        orgTertiaryPhone={settings.tertiary_phone}
        orgLogoUrl={settings.logo_url}
        orgTin={liveOrgTin}
        refundPolicySummary={policy.policy_summary}
      />

      {lookupLoading ? (
        <div className="visually-hidden" role="status" aria-live="polite">
          <Loader2 /> Retrieving pass details…
        </div>
      ) : null}
    </>
  );
}

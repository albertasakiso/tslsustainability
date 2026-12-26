import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BadgeCheck,
  Building2,
  Calendar,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Image as ImageIcon,
  Landmark,
  Loader2,
  Plus,
  Printer,
  QrCode,
  Receipt,
  ShieldCheck,
  Tag as TagIcon,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { EventRow } from '../../context/CmsContext';
import { useCms } from '../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { parseRefundPolicyConfig } from '../../lib/financePolicy';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import {
  calculateEventPricing,
  formatCurrency,
  formatDateRange,
  formatDeliveryMode,
} from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { trackFunnelEvent } from '../../lib/telemetry';
import type {
  AttendanceMode,
  BookingType,
  PaymentProviderKey,
  PaymentTerms,
} from '../../lib/database.types';
import {
  Badge,
  Button,
  PublicFormGuard,
  submitPublicForm,
  usePublicFormGuard,
  useToast,
} from '../ui';
import type { DelegatePassExportData } from '../../lib/passExport';
import {
  InvoiceModal,
  type InvoiceBankDetails,
  type InvoiceRecord,
} from '../shared/InvoiceModal';
import {
  OfficialReceiptModal,
  type OfficialReceiptRecord,
} from '../shared/OfficialReceiptModal';
import { CalendarSyncMenu } from './CalendarSyncMenu';

interface AttendeeInput {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  organization: string;
  job_title: string;
  dietary_requirements: string;
}

interface PublicPaymentProvider {
  id: string;
  provider_key: PaymentProviderKey;
  display_name: string;
  description: string | null;
  supported_currencies: string[];
  supported_methods: string[];
  is_active: boolean;
  is_default: boolean;
  mode: 'sandbox' | 'live';
  public_config: Record<string, unknown>;
}

interface RegistrationConfirmation {
  registration_id: string;
  registration_code: string;
  invoice_number: string;
  event_id: string;
  event_title: string;
  participant_count: number;
  unit_price: number;
  discount_amount: number;
  total_amount: number;
  currency: string;
  payment_status: string;
  payment_provider?: string;
  require_payment?: boolean;
  online_payment_enabled?: boolean;
  payment_instructions?: string | null;
  status: string;
  attendees: {
    full_name: string;
    email: string;
    ticket_qr_code: string;
    checkin_pin?: string | null;
    organization?: string;
    job_title?: string;
  }[];
  paymentInit?: {
    ok?: boolean;
    configured?: boolean;
    reused_session?: boolean;
    provider_key?: string;
    reference?: string;
    authorization_url?: string;
    checkout_url?: string;
    message?: string;
    error_code?: string;
    http_status?: number;
    retry_after_seconds?: number;
    bank_details?: Record<string, unknown>;
  };
}

function generateCheckoutIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tsl_chk_${crypto.randomUUID()}`;
  }
  return `tsl_chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function formatRetryWaitWindow(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return 'a few minutes';
  const rounded = Math.ceil(seconds);
  if (rounded < 60) return `${rounded} second${rounded === 1 ? '' : 's'}`;
  const mins = Math.ceil(rounded / 60);
  return `${mins} minute${mins === 1 ? '' : 's'}`;
}

function resolvePaymentErrorCode(
  httpStatus: number,
  rawCode?: string | null
): 'online_payments_paused' | 'payment_rate_limited' | 'fraud_blocked' | string | undefined {
  const clean = (rawCode || '').trim().toLowerCase();
  if (clean === 'online_payments_paused' || httpStatus === 503) return 'online_payments_paused';
  if (clean === 'payment_rate_limited' || clean === 'rate_limited' || httpStatus === 429) {
    return 'payment_rate_limited';
  }
  if (clean === 'fraud_blocked' || httpStatus === 403) return 'fraud_blocked';
  return clean || undefined;
}

interface AppliedPromoState {
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  description?: string | null;
}

const FALLBACK_PROVIDERS: PublicPaymentProvider[] = [
  {
    id: 'fallback-paystack',
    provider_key: 'paystack',
    display_name: 'Paystack Ghana (MoMo & Cards)',
    description: 'MTN MoMo, Telecel Cash, AT Money, Visa & Mastercard checkout.',
    supported_currencies: ['GHS', 'USD'],
    supported_methods: ['mobile_money', 'card', 'bank_transfer'],
    is_active: true,
    is_default: true,
    mode: 'sandbox',
    public_config: {},
  },
  {
    id: 'fallback-bank',
    provider_key: 'bank_transfer',
    display_name: 'Bank Transfer / Corporate Proforma Invoice',
    description: 'Generate an instant proforma invoice for corporate EFT or cheque settlement.',
    supported_currencies: ['GHS', 'USD'],
    supported_methods: ['bank_transfer'],
    is_active: true,
    is_default: false,
    mode: 'live',
    public_config: {
      account_name: 'TSL Sustainability Ltd',
      instructions:
        'Quote your Proforma Invoice Number as payment reference and forward remittance advice to info@tslsustainability.com.',
    },
  },
];

function createEmptyAttendee(index: number, org = ''): AttendeeInput {
  return {
    id: `att-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    full_name: '',
    email: '',
    phone: '',
    organization: org,
    job_title: '',
    dietary_requirements: '',
  };
}

export function EventRegistrationModal({
  event,
  onClose,
}: {
  event: EventRow | null;
  onClose: () => void;
}) {
  const { settings } = useCms();
  const { notify } = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);

  const headingId = useId();
  const primaryNameId = useId();
  const primaryEmailId = useId();
  const primaryPhoneId = useId();
  const orgId = useId();
  const roleId = useId();
  const notesId = useId();
  const attendeesHeadingId = useId();
  const invoiceCaptionId = useId();
  const poTermsId = useId();
  const poNumberId = useId();
  const poFileId = useId();

  const [step, setStep] = useState<'details' | 'payment' | 'confirmation'>('details');
  const [bookingType, setBookingType] = useState<BookingType>('individual');
  const [attendanceMode, setAttendanceMode] = useState<AttendanceMode>('in_person');
  const [primaryName, setPrimaryName] = useState('');
  const [primaryEmail, setPrimaryEmail] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(true);
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [attendees, setAttendees] = useState<AttendeeInput[]>([]);

  const [providers, setProviders] = useState<PublicPaymentProvider[]>(FALLBACK_PROVIDERS);
  const [selectedProvider, setSelectedProvider] = useState<PaymentProviderKey>('paystack');
  const userSelectedProviderRef = useRef(false);
  const checkoutIdempotencyRef = useRef<Map<string, string>>(new Map());
  const [switchingToBank, setSwitchingToBank] = useState(false);
  const [retryingOnlinePayment, setRetryingOnlinePayment] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [step2ReverifyNeeded, setStep2ReverifyNeeded] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [liveStatus, setLiveStatus] = useState('');
  const [confirmation, setConfirmation] = useState<RegistrationConfirmation | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [printView, setPrintView] = useState<'pass' | 'invoice' | 'badge'>('pass');
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<OfficialReceiptRecord | null>(null);
  const [passActionBusy, setPassActionBusy] = useState<string | null>(null);
  const [copiedActionKey, setCopiedActionKey] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  // Promo / Voucher Code state
  const promoInputId = useId();
  const [promoInput, setPromoInput] = useState('');
  const [promoChecking, setPromoChecking] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromoState | null>(null);

  // Corporate PO & Net-15/Net-30 Payment Terms state
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>('immediate');
  const [poNumber, setPoNumber] = useState('');
  const [poDocumentUrl, setPoDocumentUrl] = useState<string | null>(null);
  const [poDocumentName, setPoDocumentName] = useState<string | null>(null);
  const [poUploading, setPoUploading] = useState(false);
  const [poError, setPoError] = useState<string | null>(null);

  const refundPolicy = useMemo(
    () => parseRefundPolicyConfig(settings.refund_policy_config),
    [settings.refund_policy_config]
  );

  const open = Boolean(event);
  const regGuard = usePublicFormGuard({ active: open && step !== 'confirmation' });

  const participantCount = bookingType === 'group' ? Math.max(2, attendees.length) : 1;

  const quote = useMemo(() => {
    if (!event) return null;
    return calculateEventPricing(event, participantCount);
  }, [event, participantCount]);

  const promoDiscountAmount = useMemo(() => {
    if (!quote || !appliedPromo || quote.totalAmount <= 0) return 0;
    const raw =
      appliedPromo.discount_type === 'percent'
        ? quote.totalAmount * (Math.min(100, Math.max(0, appliedPromo.discount_value)) / 100)
        : Math.max(0, appliedPromo.discount_value);
    return Math.min(quote.totalAmount, Math.round(raw * 100) / 100);
  }, [quote, appliedPromo]);

  const finalTotalPayable = useMemo(() => {
    if (!quote) return 0;
    return Math.max(0, Math.round((quote.totalAmount - promoDiscountAmount) * 100) / 100);
  }, [quote, promoDiscountAmount]);

  const finalEffectivePerSeat = useMemo(() => {
    if (!quote || participantCount <= 0) return 0;
    return Math.round((finalTotalPayable / participantCount) * 100) / 100;
  }, [quote, finalTotalPayable, participantCount]);

  const requirePayment = Boolean(
    event &&
      event.require_payment !== false &&
      (quote ? quote.totalAmount > 0 : Number(event.regular_price ?? 0) > 0)
  );
  const onlinePaymentEnabled =
    requirePayment && (event ? event.online_payment_enabled !== false : true);
  const allowedProviderKeys = useMemo(
    () =>
      event &&
      Array.isArray(event.allowed_payment_providers) &&
      event.allowed_payment_providers.length > 0
        ? event.allowed_payment_providers.map((k) => k.trim().toLowerCase())
        : null,
    [event]
  );
  const customPaymentInstructions = event?.payment_instructions?.trim() || null;

  const availableProviders = useMemo<PublicPaymentProvider[]>(() => {
    if (!requirePayment) return [];
    const bankFallback = FALLBACK_PROVIDERS.find((p) => p.provider_key === 'bank_transfer')!;
    if (!onlinePaymentEnabled) {
      const bankOnly = providers.filter((p) => p.provider_key === 'bank_transfer');
      return bankOnly.length > 0 ? bankOnly : [bankFallback];
    }
    if (allowedProviderKeys) {
      const filtered = providers.filter((p) =>
        allowedProviderKeys.includes(p.provider_key.toLowerCase())
      );
      if (filtered.length > 0) return filtered;
    }
    return providers;
  }, [requirePayment, onlinePaymentEnabled, allowedProviderKeys, providers]);

  useEffect(() => {
    if (!requirePayment || availableProviders.length === 0) return;
    const stillValid = availableProviders.some((p) => p.provider_key === selectedProvider);
    if (!stillValid || !userSelectedProviderRef.current) {
      const def = availableProviders.find((p) => p.is_default) ?? availableProviders[0];
      if (def && def.provider_key !== selectedProvider) {
        setSelectedProvider(def.provider_key);
      }
    }
  }, [requirePayment, availableProviders, selectedProvider]);

  const hasUnsavedDetails = step === 'details' && Boolean(primaryName.trim() || primaryEmail.trim());
  useModalDialog(dialogRef, open, onClose, {
    lightDismiss: !hasUnsavedDetails,
  });

  // Reset form state whenever the modal opens or active event changes
  useEffect(() => {
    if (!event) return;
    userSelectedProviderRef.current = false;
    checkoutIdempotencyRef.current.clear();
    setSwitchingToBank(false);
    setRetryingOnlinePayment(false);
    setStep('details');
    setBookingType('individual');
    setAttendanceMode(event.delivery_mode === 'virtual' ? 'virtual' : 'in_person');
    setPrimaryName('');
    setPrimaryEmail('');
    setPrimaryPhone('');
    setOrganization('');
    setJobTitle('');
    setNotes('');
    setAttendees([]);
    setFieldErrors({});
    setErrorMessage(null);
    setGuardError(null);
    setStep2ReverifyNeeded(false);
    setLiveStatus('');
    setConfirmation(null);
    setQrMap({});
    setPrintView('pass');
    setInvoiceModalOpen(false);
    setActiveInvoice(null);
    setInvoiceError(null);
    setReceiptModalOpen(false);
    setReceiptLoading(false);
    setReceiptError(null);
    setActiveReceipt(null);
    setPassActionBusy(null);
    setCopiedActionKey(null);
    setPromoInput('');
    setPromoError(null);
    setAppliedPromo(null);
    setPaymentTerms('immediate');
    setPoNumber('');
    setPoDocumentUrl(null);
    setPoDocumentName(null);
    setPoUploading(false);
    setPoError(null);
    if (open) {
      trackFunnelEvent('registration_started', {
        ctaId: 'event_registration_open',
        ctaLabel: event.title,
        metadata: { event_slug: event.slug },
      });
    }
  }, [event?.id, event?.delivery_mode, open]);

  // Scroll modal body to top when advancing between steps
  useEffect(() => {
    bodyScrollRef.current?.scrollTo({ top: 0 });
  }, [step]);

  // Load active payment providers from public_payment_providers view
  useEffect(() => {
    if (!event || !isSupabaseConfigured) return;
    let cancelled = false;
    async function loadProviders() {
      const { data } = await supabase
        .from('public_payment_providers')
        .select(
          'id, provider_key, display_name, description, supported_currencies, supported_methods, is_active, is_default, mode, public_config'
        )
        .eq('is_active', true)
        .order('is_default', { ascending: false });

      if (cancelled || !data || data.length === 0) return;
      const mapped: PublicPaymentProvider[] = data.map((row) => ({
        id: row.id,
        provider_key: row.provider_key,
        display_name: row.display_name,
        description: row.description,
        supported_currencies: Array.isArray(row.supported_currencies)
          ? (row.supported_currencies as string[])
          : ['GHS'],
        supported_methods: Array.isArray(row.supported_methods)
          ? (row.supported_methods as string[])
          : [],
        is_active: row.is_active,
        is_default: row.is_default,
        mode: row.mode,
        public_config:
          row.public_config && typeof row.public_config === 'object'
            ? (row.public_config as Record<string, unknown>)
            : {},
      }));
      setProviders(mapped);
    }
    void loadProviders();
    return () => {
      cancelled = true;
    };
  }, [event?.id]);

  // Generate QR data URLs whenever confirmation arrives
  useEffect(() => {
    if (!confirmation) return;
    let cancelled = false;
    async function buildQrs() {
      const next: Record<string, string> = {};
      for (const att of confirmation!.attendees) {
        try {
          next[att.ticket_qr_code] = await QRCode.toDataURL(att.ticket_qr_code, {
            width: 220,
            margin: 1,
            color: { dark: '#022c22', light: '#ffffff' },
          });
        } catch {
          // Ignore QR generation error
        }
      }
      if (!cancelled) setQrMap(next);
    }
    void buildQrs();
    return () => {
      cancelled = true;
    };
  }, [confirmation]);

  // Silently sync payment status while Step 3 confirmation is pending (on tab focus + every 12s)
  useEffect(() => {
    const paymentState = (confirmation?.payment_status || '').toLowerCase();
    const isPending = paymentState === 'pending' || paymentState === 'partially_paid';
    const cleanEmail = primaryEmail.trim().toLowerCase();
    if (!open || step !== 'confirmation' || !confirmation || !isPending || !cleanEmail) {
      return;
    }

    let disposed = false;
    let inFlight = false;

    const pollLiveStatus = async () => {
      if (disposed || inFlight) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      inFlight = true;
      try {
        const res = await fetch('/api/my-pass', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'lookup',
            registration_code: confirmation.registration_code,
            email: cleanEmail,
          }),
        });
        if (!res.ok || disposed) return;
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          registration?: {
            payment_status?: string;
            status?: string;
            payment_provider?: string | null;
          };
          receipt?: OfficialReceiptRecord | null;
        } | null;
        if (!json || json.ok === false || !json.registration || disposed) return;

        const nextPaymentStatus = json.registration.payment_status || confirmation.payment_status;
        const nextRegStatus = json.registration.status || confirmation.status;

        if (json.receipt && json.receipt.receipt_number) {
          setActiveReceipt(json.receipt);
        }

        if (
          nextPaymentStatus !== confirmation.payment_status ||
          nextRegStatus !== confirmation.status
        ) {
          setConfirmation((prev) =>
            prev
              ? {
                  ...prev,
                  payment_status: nextPaymentStatus,
                  status: nextRegStatus,
                  payment_provider: json.registration?.payment_provider ?? prev.payment_provider,
                }
              : prev
          );
          if (nextPaymentStatus === 'paid' || nextPaymentStatus === 'waived') {
            setLiveStatus('Payment confirmed. Your official payment receipt is now ready.');
            notify({
              title: 'Payment Confirmed',
              description: 'Your official payment receipt is ready to view, print, or download.',
              tone: 'success',
            });
          }
        }
      } catch {
        // Silent background poll — ignore transient network hiccups
      } finally {
        inFlight = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void pollLiveStatus();
    }, 12000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void pollLiveStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [open, step, confirmation, primaryEmail, notify]);

  function switchBookingType(nextType: BookingType) {
    setBookingType(nextType);
    if (nextType === 'group' && attendees.length < 2) {
      setAttendees([
        {
          id: 'att-primary',
          full_name: primaryName,
          email: primaryEmail,
          phone: primaryPhone,
          organization,
          job_title: jobTitle,
          dietary_requirements: '',
        },
        createEmptyAttendee(2, organization),
        createEmptyAttendee(3, organization),
      ]);
    }
    if (fieldErrors.attendees) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.attendees;
        return next;
      });
    }
  }

  function updateAttendee(id: string, field: keyof AttendeeInput, value: string) {
    setAttendees((prev) => prev.map((a) => (a.id === id ? { ...a, [field]: value } : a)));
    if (field === 'full_name' && fieldErrors.attendees) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.attendees;
        return next;
      });
    }
  }

  function addAttendee() {
    setAttendees((prev) => [...prev, createEmptyAttendee(prev.length + 1, organization)]);
    setLiveStatus(`Added delegate row ${attendees.length + 1}.`);
  }

  function removeAttendee(id: string) {
    setAttendees((prev) => (prev.length <= 2 ? prev : prev.filter((a) => a.id !== id)));
    setLiveStatus('Delegate removed from group list.');
  }

  async function handleApplyPromoCode() {
    if (!event || promoChecking) return;
    const code = promoInput.trim().toUpperCase();
    if (code.length < 2) {
      setPromoError('Enter a valid promo or partner voucher code.');
      return;
    }

    setPromoChecking(true);
    setPromoError(null);
    try {
      const res = await fetch('/api/my-pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'validate_promo',
          code,
          event_id: event.id,
          delegate_count: participantCount,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        valid?: boolean;
        reason?: string;
        error?: string;
        code?: string;
        discount_type?: 'percent' | 'fixed';
        discount_value?: number;
        description?: string | null;
      } | null;

      if (!res.ok || !json || json.valid !== true) {
        setAppliedPromo(null);
        setPromoError(
          json?.reason || json?.error || 'That promo or voucher code is invalid or expired.'
        );
        return;
      }

      const applied: AppliedPromoState = {
        code: (json.code || code).toUpperCase(),
        discount_type: json.discount_type === 'fixed' ? 'fixed' : 'percent',
        discount_value: Number(json.discount_value || 0),
        description: json.description ?? null,
      };
      setAppliedPromo(applied);
      setPromoInput(applied.code);
      setLiveStatus(`Promo code ${applied.code} applied.`);
    } catch {
      setPromoError('Could not validate promo code right now. Please try again.');
    } finally {
      setPromoChecking(false);
    }
  }

  function validateSingleField(field: 'primaryName' | 'primaryEmail' | 'primaryPhone', val: string): string {
    const trimmed = val.trim();
    if (field === 'primaryName' && trimmed.length < 2) {
      return 'Enter the primary registrant or coordinator full name.';
    }
    if (field === 'primaryEmail' && (!trimmed || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed))) {
      return 'Enter a valid work email address for tickets, receipts, and calendar invites.';
    }
    if (field === 'primaryPhone' && (!trimmed || trimmed.replace(/\D/g, '').length < 9)) {
      return 'Enter a valid telephone number including country or local code.';
    }
    return '';
  }

  function validateStep1(): boolean {
    const errors: Record<string, string> = {};
    const nameErr = validateSingleField('primaryName', primaryName);
    const emailErr = validateSingleField('primaryEmail', primaryEmail);
    const phoneErr = validateSingleField('primaryPhone', primaryPhone);
    if (nameErr) errors.primaryName = nameErr;
    if (emailErr) errors.primaryEmail = emailErr;
    if (phoneErr) errors.primaryPhone = phoneErr;

    if (bookingType === 'group') {
      const namedCount = attendees.filter((a) => a.full_name.trim().length > 1).length;
      if (attendees.length < 2 || namedCount < 2) {
        errors.attendees =
          'Enter full names for at least 2 participants for a corporate group booking.';
      } else if (namedCount < attendees.length) {
        errors.attendees =
          'Enter a full name for every listed delegate row (or remove unused rows) so your quoted seat count and invoice total match exactly.';
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const count = Object.keys(errors).length;
      setLiveStatus(`Registration form has ${count} ${count === 1 ? 'error' : 'errors'}. Review the error summary.`);
      window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return false;
    }
    return true;
  }

  async function handleStep1Submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setGuardError(null);
    if (!validateStep1()) return;

    const captchaErr = regGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      setLiveStatus(captchaErr);
      return;
    }

    if (!requirePayment) {
      await handleFinalizeRegistration();
      return;
    }

    setStep('payment');
    setStep2ReverifyNeeded(false);
    setLiveStatus('Step 2 of 3: Select payment or settlement method.');
  }

  async function handlePoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPoError(null);

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setPoError('Upload a PDF document (.pdf) for your Corporate Purchase Order.');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPoError('Purchase Order PDF must be 10 MB or smaller.');
      e.target.value = '';
      return;
    }
    if (!isSupabaseConfigured) {
      setPoError('File storage is unavailable right now. Enter your PO Number and email the PDF to our finance desk.');
      e.target.value = '';
      return;
    }

    setPoUploading(true);
    try {
      const safeName = file.name
        .toLowerCase()
        .replace(/[^a-z0-9.-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 72);
      const storagePath = `purchase-orders/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName || 'corporate-po.pdf'}`;
      const { error: uploadErr } = await supabase.storage
        .from('tsl-media')
        .upload(storagePath, file, {
          contentType: 'application/pdf',
          upsert: false,
        });
      if (uploadErr) {
        setPoError(
          'Unable to upload the PO PDF directly. Enter your PO Number below and email the PO PDF to our Accra finance desk.'
        );
        return;
      }
      const { data: pub } = supabase.storage.from('tsl-media').getPublicUrl(storagePath);
      setPoDocumentUrl(pub.publicUrl);
      setPoDocumentName(file.name);
      setLiveStatus(`Purchase Order PDF ${file.name} attached.`);
    } catch {
      setPoError('Network error while uploading the PO PDF. Please try again.');
    } finally {
      setPoUploading(false);
      e.target.value = '';
    }
  }

  function getOrCreateCheckoutIdempotencyKey(
    registrationId: string,
    providerKey: PaymentProviderKey,
    promoCode?: string | null
  ): string {
    const scopeKey = `${registrationId}:${providerKey}:${(promoCode || '').trim().toUpperCase()}`;
    const existing = checkoutIdempotencyRef.current.get(scopeKey);
    if (existing) return existing;
    const fresh = generateCheckoutIdempotencyKey();
    checkoutIdempotencyRef.current.set(scopeKey, fresh);
    return fresh;
  }

  async function initiatePaymentSession(params: {
    registrationId: string;
    registrationCode: string;
    eventSlug: string;
    providerKey: PaymentProviderKey;
    promoCode?: string | null;
    poNumber?: string | null;
    poDocumentUrl?: string | null;
    paymentTerms: PaymentTerms;
  }): Promise<NonNullable<RegistrationConfirmation['paymentInit']>> {
    const idempotencyKey = getOrCreateCheckoutIdempotencyKey(
      params.registrationId,
      params.providerKey,
      params.promoCode
    );
    const financeEmail = settings.primary_email || 'info@tslsustainability.com';
    const financePhone = settings.support_phone || '+233 244 641 447';

    try {
      const payRes = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'initiate',
          registration_id: params.registrationId,
          provider_key: params.providerKey,
          idempotency_key: idempotencyKey,
          promo_code: params.promoCode || undefined,
          po_number: params.poNumber || undefined,
          po_document_url: params.poDocumentUrl || undefined,
          payment_terms: params.paymentTerms,
          callback_url: `${window.location.origin}/events/${encodeURIComponent(params.eventSlug)}?payment_callback=1&reg=${encodeURIComponent(params.registrationCode)}`,
        }),
      });
      const payJson = (await payRes.json().catch(() => null)) as
        | (RegistrationConfirmation['paymentInit'] & {
            error?: string;
            code?: string;
            retry_after_seconds?: number;
          })
        | null;

      if (payRes.ok && payJson && payJson.ok !== false) {
        return {
          ...payJson,
          provider_key: payJson.provider_key || params.providerKey,
          reused_session: Boolean(payJson.reused_session),
        };
      }

      const retryHeader = Number(payRes.headers.get('Retry-After'));
      const retryAfterSeconds =
        typeof payJson?.retry_after_seconds === 'number' && payJson.retry_after_seconds > 0
          ? payJson.retry_after_seconds
          : Number.isFinite(retryHeader) && retryHeader > 0
            ? retryHeader
            : undefined;
      const errorCode = resolvePaymentErrorCode(payRes.status, payJson?.code);

      if (errorCode === 'online_payments_paused') {
        return {
          ok: false,
          configured: false,
          provider_key: params.providerKey,
          error_code: 'online_payments_paused',
          http_status: payRes.status,
          message:
            payJson?.error ||
            payJson?.message ||
            'Online card and Mobile Money checkout is temporarily paused for security maintenance. Your registration is safely recorded — continue with Bank Transfer / Corporate Invoice below.',
        };
      }

      if (errorCode === 'payment_rate_limited') {
        const waitText = formatRetryWaitWindow(retryAfterSeconds);
        return {
          ok: false,
          configured: false,
          provider_key: params.providerKey,
          error_code: 'payment_rate_limited',
          http_status: payRes.status,
          retry_after_seconds: retryAfterSeconds,
          message:
            payJson?.error ||
            payJson?.message ||
            `Too many checkout attempts were detected. Please wait ${waitText} before trying online checkout again (avoid rapid retries), or continue via Bank Transfer / Corporate Invoice.`,
        };
      }

      if (errorCode === 'fraud_blocked') {
        return {
          ok: false,
          configured: false,
          provider_key: params.providerKey,
          error_code: 'fraud_blocked',
          http_status: payRes.status,
          message:
            payJson?.error ||
            payJson?.message ||
            `Online checkout could not be completed automatically for registration ${params.registrationCode}. Please contact TSL Finance at ${financeEmail} or ${financePhone} with your registration code for prompt assistance.`,
        };
      }

      return {
        ok: false,
        configured: false,
        provider_key: params.providerKey,
        error_code: errorCode,
        http_status: payRes.status,
        message:
          payJson?.error ||
          payJson?.message ||
          `Your registration and proforma invoice are recorded. Use the invoice details below for corporate settlement or contact ${financeEmail}.`,
      };
    } catch {
      return {
        ok: false,
        configured: false,
        provider_key: params.providerKey,
        error_code: 'network_error',
        message: `Your registration and proforma invoice are recorded, though online checkout could not be reached. Use the invoice details below for corporate settlement or contact ${financeEmail}.`,
      };
    }
  }

  async function handleSwitchToBankTransfer() {
    if (!event || !confirmation || switchingToBank) return;
    setSwitchingToBank(true);
    setLiveStatus('Switching settlement to Bank Transfer / Corporate Proforma Invoice…');
    try {
      const bankInit = await initiatePaymentSession({
        registrationId: confirmation.registration_id,
        registrationCode: confirmation.registration_code,
        eventSlug: event.slug,
        providerKey: 'bank_transfer',
        promoCode: appliedPromo?.code || null,
        poNumber: poNumber.trim() || null,
        poDocumentUrl,
        paymentTerms,
      });
      setSelectedProvider('bank_transfer');
      setConfirmation((prev) =>
        prev
          ? {
              ...prev,
              payment_provider: 'bank_transfer',
              paymentInit: {
                ...bankInit,
                ok: bankInit.ok !== false,
                provider_key: 'bank_transfer',
                error_code: undefined,
                message:
                  bankInit.message ||
                  `Your registration (${prev.registration_code}) is set to Bank Transfer / Corporate Proforma Invoice. Save or print Invoice ${prev.invoice_number} below to complete corporate settlement.`,
              },
            }
          : prev
      );
      setPrintView('invoice');
      setLiveStatus('Switched to Bank Transfer / Corporate Proforma Invoice.');
    } finally {
      setSwitchingToBank(false);
    }
  }

  async function handleRetryOnlineCheckout() {
    if (!event || !confirmation || retryingOnlinePayment) return;
    const retryProvider =
      (confirmation.paymentInit?.provider_key as PaymentProviderKey | undefined) ||
      selectedProvider;
    if (retryProvider === 'bank_transfer') return;
    setRetryingOnlinePayment(true);
    setLiveStatus('Retrying online payment session…');
    try {
      const nextInit = await initiatePaymentSession({
        registrationId: confirmation.registration_id,
        registrationCode: confirmation.registration_code,
        eventSlug: event.slug,
        providerKey: retryProvider,
        promoCode: appliedPromo?.code || null,
        poNumber: null,
        poDocumentUrl: null,
        paymentTerms: 'immediate',
      });
      setConfirmation((prev) => (prev ? { ...prev, paymentInit: nextInit } : prev));
      if (nextInit.authorization_url || nextInit.checkout_url) {
        setLiveStatus('Online checkout session is ready.');
      } else if (nextInit.message) {
        setLiveStatus(nextInit.message);
      }
    } finally {
      setRetryingOnlinePayment(false);
    }
  }

  async function handleFinalizeRegistration() {
    if (!event || submitting) return;
    setErrorMessage(null);
    setGuardError(null);
    setPoError(null);

    const isCorporateInvoicePath =
      requirePayment && (!onlinePaymentEnabled || selectedProvider === 'bank_transfer');
    const cleanPoNumber = isCorporateInvoicePath ? poNumber.trim() : '';
    const effectiveTerms: PaymentTerms = isCorporateInvoicePath ? paymentTerms : 'immediate';

    if (isCorporateInvoicePath && effectiveTerms !== 'immediate' && cleanPoNumber.length < 2) {
      setPoError('Enter your Corporate Purchase Order (PO) Number for Net-15 or Net-30 terms.');
      document.getElementById(poNumberId)?.focus();
      return;
    }

    const captchaErr = regGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      if (step === 'payment') setStep2ReverifyNeeded(true);
      setLiveStatus(captchaErr);
      return;
    }

    setSubmitting(true);

    const attendeePayload =
      bookingType === 'group'
        ? attendees
            .filter((a) => a.full_name.trim())
            .map((a) => ({
              full_name: a.full_name.trim(),
              email: (a.email.trim() || primaryEmail.trim()).toLowerCase(),
              phone: a.phone.trim() || primaryPhone.trim(),
              organization: a.organization.trim() || organization.trim() || null,
              job_title: a.job_title.trim() || jobTitle.trim() || null,
              dietary_requirements: a.dietary_requirements.trim() || null,
            }))
        : [
            {
              full_name: primaryName.trim(),
              email: primaryEmail.trim().toLowerCase(),
              phone: primaryPhone.trim(),
              organization: organization.trim() || null,
              job_title: jobTitle.trim() || null,
              dietary_requirements: null,
            },
          ];

    try {
      const submitRes = await submitPublicForm<{
        registration?: RegistrationConfirmation;
        automated_external_email_sent?: boolean;
      }>(
        'event_registration',
        {
          event_id: event.id,
          booking_type: attendeePayload.length > 1 ? 'group' : 'individual',
          primary_contact_name: primaryName.trim(),
          primary_contact_email: primaryEmail.trim().toLowerCase(),
          primary_contact_phone: primaryPhone.trim(),
          organization: organization.trim() || null,
          job_title: jobTitle.trim() || null,
          attendance_mode: attendanceMode,
          marketing_opt_in: marketingOptIn,
          sms_opt_in: smsOptIn,
          notes: notes.trim() || null,
          promo_code: appliedPromo?.code || null,
          po_number: cleanPoNumber || null,
          po_document_url: isCorporateInvoicePath ? poDocumentUrl : null,
          payment_terms: effectiveTerms,
          attendees: attendeePayload,
        },
        regGuard.getGuardPayload()
      );

      if (!submitRes.ok || !submitRes.data?.registration) {
        const msg =
          submitRes.error ||
          'Could not complete registration. Please check your details and try again.';
        if (submitRes.code === 'captcha_failed') {
          setGuardError(msg);
          if (step === 'payment') setStep2ReverifyNeeded(true);
          void regGuard.resetChallenge(true);
        } else {
          setErrorMessage(msg);
          if (submitRes.code !== 'rate_limited') {
            if (step === 'payment') setStep2ReverifyNeeded(true);
            void regGuard.resetChallenge(true);
          }
        }
        setLiveStatus(msg);
        return;
      }

      const regResult: RegistrationConfirmation = {
        ...submitRes.data.registration,
        attendees: (submitRes.data.registration.attendees ?? []).map((att, idx) => ({
          ...att,
          organization: attendeePayload[idx]?.organization ?? organization.trim() ?? '',
          job_title: attendeePayload[idx]?.job_title ?? jobTitle.trim() ?? '',
        })),
      };

      // Initiate selected payment provider ONLY when event requires payment and total > 0
      const effectiveProvider: PaymentProviderKey = onlinePaymentEnabled
        ? selectedProvider
        : 'bank_transfer';

      if (requirePayment && Number(regResult.total_amount ?? 0) > 0) {
        regResult.paymentInit = await initiatePaymentSession({
          registrationId: regResult.registration_id,
          registrationCode: regResult.registration_code,
          eventSlug: event.slug,
          providerKey: effectiveProvider,
          promoCode: appliedPromo?.code || null,
          poNumber: cleanPoNumber || null,
          poDocumentUrl: isCorporateInvoicePath && poDocumentUrl ? poDocumentUrl : null,
          paymentTerms: effectiveTerms,
        });

        // Explicitly register Corporate PO & Net-15/Net-30 workflow with Finance Desk when a PO Number is supplied
        if (isCorporateInvoicePath && cleanPoNumber.length >= 2) {
          try {
            await fetch('/api/finance', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'submit_po',
                registration_id: regResult.registration_id,
                registration_code: regResult.registration_code,
                email: primaryEmail.trim().toLowerCase(),
                po_number: cleanPoNumber,
                po_document_url: poDocumentUrl || undefined,
                payment_terms: effectiveTerms,
              }),
            });
          } catch {
            // Non-fatal: PO metadata is already attached to registration/payment initiation
          }
        }
      }

      // Security invariant: never trigger automated external emails for unconfirmed unpaid registrations.
      // Automated receipts + .ics invites dispatch strictly after confirmed online payment or Admin action.
      setConfirmation(regResult);
      setStep('confirmation');
      setStep2ReverifyNeeded(false);
      setGuardError(null);
      setLiveStatus(`Registration confirmed. Reference code ${regResult.registration_code}.`);
      trackFunnelEvent('registration_completed', {
        ctaId: 'event_registration_submit',
        ctaLabel: event.title,
        metadata: {
          event_slug: event.slug,
          booking_type: attendeePayload.length > 1 ? 'group' : 'individual',
          participant_count: regResult.participant_count,
          payment_provider: requirePayment ? effectiveProvider : 'waived',
        },
      });
      void regGuard.resetChallenge(false);
    } finally {
      setSubmitting(false);
    }
  }

  function markCopied(key: string) {
    setCopiedActionKey(key);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedActionKey((prev) => (prev === key ? null : prev));
    }, 2400);
  }

  function buildPassExportData(
    att: RegistrationConfirmation['attendees'][number]
  ): DelegatePassExportData {
    return {
      fullName: att.full_name,
      organization: att.organization || organization.trim() || null,
      jobTitle: att.job_title || null,
      attendeeRole: 'Delegate',
      ticketQrCode: att.ticket_qr_code,
      checkinPin: att.checkin_pin || null,
      registrationCode: confirmation?.registration_code || null,
      eventTitle: event?.title || confirmation?.event_title || 'TSL Academy Event',
      eventDateLine: event ? formatDateRange(event.start_date, event.end_date) : null,
      eventLocation: event?.location_name || 'Accra, Ghana',
      orgName: settings.org_name ? `${settings.org_name} & TSL Academy` : 'TSL Sustainability & TSL Academy',
      orgLogoUrl: settings.logo_url,
    };
  }

  async function handleDownloadPassPng(att: RegistrationConfirmation['attendees'][number]) {
    const busyKey = `dl-pass:${att.ticket_qr_code}`;
    if (passActionBusy) return;
    setPassActionBusy(busyKey);
    try {
      const { downloadCheckInPassPng } = await import('../../lib/passExport');
      const filename = await downloadCheckInPassPng(buildPassExportData(att));
      notify({
        title: 'Check-In Pass PNG Downloaded',
        description: `Saved 300 DPI pass (${filename}).`,
        tone: 'success',
      });
    } catch {
      notify({
        title: 'Download Failed',
        description: 'Could not generate Check-In Pass PNG right now. Please try Print / Save PDF.',
        tone: 'error',
      });
    } finally {
      setPassActionBusy(null);
    }
  }

  async function handleCopyPassImage(att: RegistrationConfirmation['attendees'][number]) {
    const busyKey = `cp-pass:${att.ticket_qr_code}`;
    if (passActionBusy) return;
    setPassActionBusy(busyKey);
    try {
      const { renderCheckInPassPngBlob, copyPngImageToClipboard, formatPassShareText } =
        await import('../../lib/passExport');
      const exportData = buildPassExportData(att);
      const blob = await renderCheckInPassPngBlob(exportData);
      const mode = await copyPngImageToClipboard(blob, formatPassShareText(exportData));
      markCopied(busyKey);
      notify({
        title: mode === 'image' ? 'Pass Image Copied' : 'Pass Details Copied',
        description:
          mode === 'image'
            ? '300 DPI Check-In Pass PNG copied to your clipboard.'
            : 'Browser restricted image clipboard write — pass code & PIN copied as text.',
        tone: 'success',
      });
    } catch {
      notify({
        title: 'Copy Unavailable',
        description: 'Could not copy pass image to clipboard in this browser.',
        tone: 'error',
      });
    } finally {
      setPassActionBusy(null);
    }
  }

  async function handleDownloadBadgePng(att: RegistrationConfirmation['attendees'][number]) {
    const busyKey = `dl-badge:${att.ticket_qr_code}`;
    if (passActionBusy) return;
    setPassActionBusy(busyKey);
    try {
      const { downloadLanyardBadgePng } = await import('../../lib/passExport');
      const filename = await downloadLanyardBadgePng(buildPassExportData(att));
      notify({
        title: 'Name Badge PNG Downloaded',
        description: `Saved 300 DPI lanyard badge (${filename}).`,
        tone: 'success',
      });
    } catch {
      notify({
        title: 'Download Failed',
        description: 'Could not generate Lanyard Name Badge PNG right now.',
        tone: 'error',
      });
    } finally {
      setPassActionBusy(null);
    }
  }

  async function handleCopyBadgeImage(att: RegistrationConfirmation['attendees'][number]) {
    const busyKey = `cp-badge:${att.ticket_qr_code}`;
    if (passActionBusy) return;
    setPassActionBusy(busyKey);
    try {
      const { renderLanyardBadgePngBlob, copyPngImageToClipboard, formatPassShareText } =
        await import('../../lib/passExport');
      const exportData = buildPassExportData(att);
      const blob = await renderLanyardBadgePngBlob(exportData);
      const mode = await copyPngImageToClipboard(blob, formatPassShareText(exportData));
      markCopied(busyKey);
      notify({
        title: mode === 'image' ? 'Badge Image Copied' : 'Badge Details Copied',
        description:
          mode === 'image'
            ? '300 DPI Lanyard Name Badge PNG copied to your clipboard.'
            : 'Browser restricted image clipboard write — badge details copied as text.',
        tone: 'success',
      });
    } catch {
      notify({
        title: 'Copy Unavailable',
        description: 'Could not copy badge image to clipboard in this browser.',
        tone: 'error',
      });
    } finally {
      setPassActionBusy(null);
    }
  }

  async function handleDownloadAllBadgesPng() {
    if (!confirmation || passActionBusy) return;
    setPassActionBusy('dl-all-badges');
    try {
      const { downloadLanyardBadgePng } = await import('../../lib/passExport');
      for (const att of confirmation.attendees) {
        await downloadLanyardBadgePng(buildPassExportData(att));
        await new Promise((r) => window.setTimeout(r, 180));
      }
      notify({
        title: 'All Name Badges Downloaded',
        description: `Downloaded ${confirmation.attendees.length} high-resolution 300 DPI badge PNG files.`,
        tone: 'success',
      });
    } catch {
      notify({
        title: 'Batch Download Interrupted',
        description: 'You can still download individual badges below or use Print / Save PDF.',
        tone: 'error',
      });
    } finally {
      setPassActionBusy(null);
    }
  }

  async function handleCopyCodeAndPin(
    att: RegistrationConfirmation['attendees'][number],
    scopePrefix: 'pass' | 'badge'
  ) {
    const copyKey = `cp-pin:${scopePrefix}:${att.ticket_qr_code}`;
    const lines = [
      `Delegate: ${att.full_name}`,
      `Ticket Code: ${att.ticket_qr_code}`,
      ...(att.checkin_pin ? [`6-Digit Check-In PIN: ${att.checkin_pin}`] : []),
      ...(confirmation?.registration_code
        ? [`Registration Code: ${confirmation.registration_code}`]
        : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      markCopied(copyKey);
      notify({
        title: 'Code & PIN Copied',
        description: `${att.ticket_qr_code}${att.checkin_pin ? ` · PIN ${att.checkin_pin}` : ''} copied to clipboard.`,
        tone: 'success',
      });
    } catch {
      notify({
        title: 'Clipboard Unavailable',
        description: 'Select and copy your ticket code and 6-digit PIN manually.',
        tone: 'error',
      });
    }
  }

  async function handleOpenOfficialInvoice() {
    if (!event || !confirmation) return;
    setInvoiceModalOpen(true);
    setInvoiceError(null);

    const bankProviderCfg =
      providers.find((p) => p.provider_key === 'bank_transfer')?.public_config ?? {};
    const fallbackBankDetails: InvoiceBankDetails = {
      ...(bankProviderCfg as InvoiceBankDetails),
      ...(confirmation.paymentInit?.bank_details as InvoiceBankDetails | undefined),
      instructions:
        customPaymentInstructions ||
        (typeof bankProviderCfg.instructions === 'string'
          ? bankProviderCfg.instructions
          : undefined),
    };

    const subtotal =
      Math.round(confirmation.unit_price * confirmation.participant_count * 100) / 100;
    const fallbackRecord: InvoiceRecord = {
      invoice_number: confirmation.invoice_number,
      registration_id: confirmation.registration_id,
      registration_code: confirmation.registration_code,
      event_id: event.id,
      event_title: event.title,
      event_dates: formatDateRange(event.start_date, event.end_date),
      event_location: event.location_name || 'Accra, Ghana',
      bill_to_name: primaryName.trim(),
      bill_to_email: primaryEmail.trim().toLowerCase(),
      bill_to_phone: primaryPhone.trim() || null,
      bill_to_organization: organization.trim() || null,
      currency: confirmation.currency || event.currency || 'GHS',
      line_items: [
        {
          description: `${event.title} (${formatDeliveryMode(event.delivery_mode)})`,
          quantity: confirmation.participant_count,
          unit_price: confirmation.unit_price,
          total: subtotal,
          note:
            confirmation.attendees.length > 0
              ? `Delegates: ${confirmation.attendees.map((a) => a.full_name).join(', ')}`
              : null,
        },
      ],
      subtotal,
      discount_total: Number(confirmation.discount_amount || 0),
      total_amount: Number(confirmation.total_amount || 0),
      amount_paid:
        confirmation.payment_status === 'paid' ? Number(confirmation.total_amount || 0) : 0,
      status:
        confirmation.payment_status === 'paid'
          ? 'paid'
          : confirmation.payment_status === 'waived'
            ? 'waived'
            : 'issued',
      payment_method: confirmation.paymentInit?.provider_key || confirmation.payment_provider || selectedProvider,
      payment_reference: confirmation.paymentInit?.reference || null,
      due_date: event.start_date,
      issued_at: new Date().toISOString(),
      notes: customPaymentInstructions,
      bank_details: fallbackBankDetails,
      po_number: poNumber.trim() || null,
      po_document_url: poDocumentUrl,
      payment_terms:
        selectedProvider === 'bank_transfer' || !onlinePaymentEnabled ? paymentTerms : 'immediate',
      po_approval_status:
        (selectedProvider === 'bank_transfer' || !onlinePaymentEnabled) &&
        (poNumber.trim() || paymentTerms !== 'immediate')
          ? 'pending_review'
          : 'not_required',
    };

    setActiveInvoice(fallbackRecord);
    setInvoiceLoading(true);

    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'public_get',
          registration_code: confirmation.registration_code,
          email: primaryEmail.trim().toLowerCase(),
        }),
      });
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as {
          invoice?: Partial<InvoiceRecord>;
          data?: Partial<InvoiceRecord>;
        } | null;
        const remote = json?.invoice ?? json?.data;
        if (remote && remote.invoice_number) {
          setActiveInvoice({
            ...fallbackRecord,
            ...remote,
            line_items:
              Array.isArray(remote.line_items) && remote.line_items.length > 0
                ? remote.line_items
                : fallbackRecord.line_items,
            bank_details:
              remote.bank_details && typeof remote.bank_details === 'object'
                ? { ...fallbackBankDetails, ...remote.bank_details }
                : fallbackBankDetails,
          });
        }
      }
    } catch {
      // Keep cleanly constructed confirmation-backed invoice if offline/local preview
    } finally {
      setInvoiceLoading(false);
    }
  }

  async function handleOpenOfficialReceipt() {
    if (!event || !confirmation) return;
    setInvoiceModalOpen(false);
    setReceiptModalOpen(true);
    setReceiptError(null);

    const subtotal =
      Math.round(confirmation.unit_price * confirmation.participant_count * 100) / 100;
    const isWaived = confirmation.payment_status === 'waived';
    const fallbackReceipt: OfficialReceiptRecord = {
      receipt_number: activeReceipt?.receipt_number || confirmation.invoice_number,
      invoice_number: confirmation.invoice_number,
      registration_id: confirmation.registration_id,
      registration_code: confirmation.registration_code,
      event_id: event.id,
      event_title: event.title,
      event_dates: formatDateRange(event.start_date, event.end_date),
      event_location: event.location_name || 'Accra, Ghana',
      receipt_source: isWaived
        ? 'waived'
        : confirmation.paymentInit?.provider_key || confirmation.payment_provider || selectedProvider,
      payer_name: primaryName.trim(),
      payer_email: primaryEmail.trim().toLowerCase(),
      payer_phone: primaryPhone.trim() || null,
      payer_organization: organization.trim() || null,
      currency: confirmation.currency || event.currency || 'GHS',
      amount_paid: isWaived ? 0 : Number(confirmation.total_amount || 0),
      line_items: [
        {
          description: `${event.title} (${formatDeliveryMode(event.delivery_mode)})`,
          quantity: confirmation.participant_count,
          unit_price: confirmation.unit_price,
          total: subtotal,
          note:
            confirmation.attendees.length > 0
              ? `Delegates: ${confirmation.attendees.map((a) => a.full_name).join(', ')}`
              : null,
        },
      ],
      payment_method:
        confirmation.paymentInit?.provider_key || confirmation.payment_provider || selectedProvider,
      gateway_provider:
        confirmation.paymentInit?.provider_key || confirmation.payment_provider || selectedProvider,
      gateway_reference: confirmation.paymentInit?.reference || null,
      payment_date: new Date().toISOString(),
      issued_at: new Date().toISOString(),
      status: 'issued',
      org_tin: settings.org_tin,
    };

    if (!activeReceipt) {
      setActiveReceipt(fallbackReceipt);
    }
    setReceiptLoading(true);

    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'public_get_receipt',
          registration_code: confirmation.registration_code,
          email: primaryEmail.trim().toLowerCase(),
        }),
      });
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          receipt?: Partial<OfficialReceiptRecord>;
        } | null;
        if (json?.receipt && json.receipt.receipt_number) {
          setActiveReceipt({
            ...fallbackReceipt,
            ...json.receipt,
            line_items:
              Array.isArray(json.receipt.line_items) && json.receipt.line_items.length > 0
                ? json.receipt.line_items
                : fallbackReceipt.line_items,
          });
        }
      }
    } catch {
      // Retain confirmation-backed receipt snapshot cleanly if offline
    } finally {
      setReceiptLoading(false);
    }
  }

  if (!event || !quote) return null;

  const remainingSeats =
    event.capacity !== null ? Math.max(0, event.capacity - (event.registered_count ?? 0)) : null;

  const selectedProviderObj = availableProviders.find((p) => p.provider_key === selectedProvider);
  const totalSteps = requirePayment ? 3 : 2;
  const stepItems = requirePayment
    ? [
        { id: 'details', num: 1, label: 'Participant Details' },
        { id: 'payment', num: 2, label: onlinePaymentEnabled ? 'Payment Method' : 'Proforma Settlement' },
        { id: 'confirmation', num: 3, label: 'QR Pass & Calendar' },
      ]
    : [
        { id: 'details', num: 1, label: 'Participant Details' },
        { id: 'confirmation', num: 2, label: 'QR Pass & Calendar' },
      ];
  const activeStepNumber =
    step === 'details' ? 1 : step === 'payment' ? 2 : totalSteps;

  const errorEntries = Object.entries(fieldErrors).filter(([, msg]) => Boolean(msg));
  const fieldTargetMap: Record<string, string> = {
    primaryName: primaryNameId,
    primaryEmail: primaryEmailId,
    primaryPhone: primaryPhoneId,
    attendees: attendeesHeadingId,
  };

  const confirmationTabs: {
    id: 'pass' | 'invoice' | 'badge';
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'pass',
      label: 'QR Tickets',
      icon: <QrCode className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />,
    },
    ...(requirePayment
      ? [
          {
            id: 'invoice' as const,
            label: 'Proforma Invoice',
            icon: <Receipt className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />,
          },
        ]
      : []),
    {
      id: 'badge',
      label: 'Lanyard Name Badge',
      icon: <BadgeCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />,
    },
  ];

  const isPaidOrWaived = Boolean(
    confirmation &&
      (confirmation.payment_status === 'paid' || confirmation.payment_status === 'waived')
  );

  return (
    <>
    <dialog
      ref={dialogRef}
      data-printable={invoiceModalOpen || receiptModalOpen ? 'false' : 'true'}
      aria-labelledby={headingId}
      style={{ maxInlineSize: 'min(56rem, calc(100vw - 1.5rem))' }}
      className="w-full p-0"
      {...getClosedByProps(step === 'confirmation' ? 'any' : 'closerequest')}
    >
      <div className="flex max-h-[90dvh] flex-col bg-white">
        {/* Modal Header */}
        <div className="no-print flex items-start justify-between gap-4 border-b border-emerald-950/30 bg-[#024526] px-5 py-5 text-white sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.12em] text-emerald-200 uppercase">
              <span translate="no">TSL Academy</span> · Official Registration &amp; Ticketing
            </p>
            <h2 id={headingId} className="mt-1 text-lg font-bold text-white sm:text-xl">
              {event.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-emerald-100/90">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
                {formatDateRange(event.start_date, event.end_date)}
              </span>
              {event.location_name ? <span>{event.location_name}</span> : null}
              {remainingSeats !== null ? (
                <span className="tabular-nums">{remainingSeats} seats remaining</span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration modal"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Multi-Step Progress Indicator */}
        <div className="no-print border-b border-slate-200 bg-slate-50 px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ol className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold sm:text-sm">
              {stepItems.map((item) => {
                const active = step === item.id;
                const done = activeStepNumber > item.num;
                return (
                  <li
                    key={item.id}
                    aria-current={active ? 'step' : undefined}
                    className={`flex items-center gap-2 ${
                      active ? 'text-[#024526]' : done ? 'text-[#0C6460]' : 'text-slate-600'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                        done
                          ? 'bg-[#0C6460] text-white'
                          : active
                            ? 'border-2 border-[#024526] bg-[#EFFDFC] text-[#024526]'
                            : 'border border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        item.num
                      )}
                    </span>
                    <span>{item.label}</span>
                  </li>
                );
              })}
            </ol>

            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              Step {activeStepNumber} of {totalSteps}
            </span>
          </div>

          <div
            aria-hidden="true"
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className="h-full rounded-full bg-[#0C6460] motion-safe:transition-transform duration-200"
              style={{
                transformOrigin: 'left center',
                transform: `scaleX(${activeStepNumber / totalSteps})`,
              }}
            />
          </div>
        </div>

        {/* Scrollable Modal Body */}
        <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-5 sm:p-6">
          <div aria-live="polite" className="visually-hidden">
            {liveStatus}
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          ) : null}

          {/* STEP 1: PARTICIPANT DETAILS */}
          {step === 'details' ? (
            <form onSubmit={(e) => void handleStep1Submit(e)} noValidate className="grid gap-6 lg:grid-cols-12">
              <div className="min-w-0 space-y-5 lg:col-span-8">
                {/* Inline Error Summary */}
                {errorEntries.length > 0 ? (
                  <div
                    ref={errorSummaryRef}
                    tabIndex={-1}
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
                  >
                    <p className="flex items-center gap-2 font-semibold">
                      <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      Please correct the following {errorEntries.length === 1 ? 'item' : 'items'}:
                    </p>
                    <ul role="list" className="mt-2 space-y-1 pl-6 text-xs">
                      {errorEntries.map(([key, msg]) => (
                        <li key={key}>
                          <a
                            href={`#${fieldTargetMap[key] || primaryNameId}`}
                            onClick={(evt) => {
                              evt.preventDefault();
                              document.getElementById(fieldTargetMap[key] || primaryNameId)?.focus();
                            }}
                            className="font-medium underline underline-offset-2 hover:text-rose-950"
                          >
                            {msg}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* Booking Type */}
                <fieldset>
                  <legend className="text-sm font-bold text-slate-900">Registration Type</legend>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label
                      className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                        bookingType === 'individual'
                          ? 'border-[#0C6460] bg-[#EFFDFC]'
                          : 'border-slate-300 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="booking_type"
                        checked={bookingType === 'individual'}
                        onChange={() => switchBookingType('individual')}
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">
                          Individual Participant
                        </span>
                        <span className="block text-xs text-slate-600">
                          Single delegate seat with QR pass and certificate.
                        </span>
                      </span>
                    </label>
                    <label
                      className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                        bookingType === 'group'
                          ? 'border-[#0C6460] bg-[#EFFDFC]'
                          : 'border-slate-300 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="booking_type"
                        checked={bookingType === 'group'}
                        onChange={() => switchBookingType('group')}
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">
                          Corporate Group Nomination
                        </span>
                        <span className="block text-xs text-slate-600">
                          {event.group_discount_percent > 0
                            ? `Automatic ${event.group_discount_percent}% reduction for ${event.group_discount_min_qty}+ delegates.`
                            : 'Register multiple team members on one invoice.'}
                        </span>
                      </span>
                    </label>
                  </div>
                </fieldset>

                {/* Attendance Mode if Hybrid */}
                {event.delivery_mode === 'hybrid' ? (
                  <fieldset>
                    <legend className="text-sm font-bold text-slate-900">Attendance Mode</legend>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {(['in_person', 'virtual'] as const).map((mode) => (
                        <label
                          key={mode}
                          className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
                            attendanceMode === mode
                              ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                              : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="attendance_mode"
                            checked={attendanceMode === mode}
                            onChange={() => setAttendanceMode(mode)}
                            className="h-4 w-4"
                          />
                          {mode === 'in_person' ? 'In-Person (Accra Venue)' : 'Virtual Live Classroom'}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}

                {/* Primary Contact Fields */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
                  <h2 className="text-sm font-bold text-slate-900">
                    {bookingType === 'group'
                      ? 'Primary Coordinator & Billing Contact'
                      : 'Participant Information'}
                  </h2>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label htmlFor={primaryNameId} className="block text-sm font-semibold text-slate-800">
                        Full Name <span className="text-rose-700" aria-hidden="true">*</span>
                      </label>
                      <input
                        id={primaryNameId}
                        name="primary_contact_name"
                        type="text"
                        required
                        autoComplete="name"
                        aria-invalid={fieldErrors.primaryName ? 'true' : 'false'}
                        aria-describedby={fieldErrors.primaryName ? `${primaryNameId}-err` : undefined}
                        value={primaryName}
                        onChange={(e) => {
                          setPrimaryName(e.target.value);
                          if (fieldErrors.primaryName) {
                            setFieldErrors((p) => ({
                              ...p,
                              primaryName: validateSingleField('primaryName', e.target.value),
                            }));
                          }
                        }}
                        onBlur={() => {
                          const err = validateSingleField('primaryName', primaryName);
                          if (err || fieldErrors.primaryName) {
                            setFieldErrors((p) => ({ ...p, primaryName: err }));
                          }
                        }}
                        placeholder="Dr. Kwame Boateng…"
                        className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
                          fieldErrors.primaryName ? 'border-rose-600 bg-rose-50/30' : 'border-slate-300'
                        }`}
                      />
                      {fieldErrors.primaryName ? (
                        <p id={`${primaryNameId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                          {fieldErrors.primaryName}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label htmlFor={primaryEmailId} className="block text-sm font-semibold text-slate-800">
                        Work Email <span className="text-rose-700" aria-hidden="true">*</span>
                      </label>
                      <p id={`${primaryEmailId}-hint`} className="text-xs text-slate-600">
                        Used for your registration record, QR pass, and official payment receipt.
                      </p>
                      <input
                        id={primaryEmailId}
                        name="primary_contact_email"
                        type="email"
                        inputMode="email"
                        required
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-invalid={fieldErrors.primaryEmail ? 'true' : 'false'}
                        aria-describedby={
                          fieldErrors.primaryEmail
                            ? `${primaryEmailId}-hint ${primaryEmailId}-err`
                            : `${primaryEmailId}-hint`
                        }
                        value={primaryEmail}
                        onChange={(e) => {
                          setPrimaryEmail(e.target.value);
                          if (fieldErrors.primaryEmail) {
                            setFieldErrors((p) => ({
                              ...p,
                              primaryEmail: validateSingleField('primaryEmail', e.target.value),
                            }));
                          }
                        }}
                        onBlur={() => {
                          const err = validateSingleField('primaryEmail', primaryEmail);
                          if (err || fieldErrors.primaryEmail) {
                            setFieldErrors((p) => ({ ...p, primaryEmail: err }));
                          }
                        }}
                        placeholder="name@organization.com…"
                        className={`mt-1 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
                          fieldErrors.primaryEmail ? 'border-rose-600 bg-rose-50/30' : 'border-slate-300'
                        }`}
                      />
                      {fieldErrors.primaryEmail ? (
                        <p id={`${primaryEmailId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                          {fieldErrors.primaryEmail}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label htmlFor={primaryPhoneId} className="block text-sm font-semibold text-slate-800">
                        Telephone / WhatsApp <span className="text-rose-700" aria-hidden="true">*</span>
                      </label>
                      <p id={`${primaryPhoneId}-hint`} className="text-xs text-slate-600">
                        Include country code, e.g. +233 535 065 476
                      </p>
                      <input
                        id={primaryPhoneId}
                        name="primary_contact_phone"
                        type="tel"
                        inputMode="tel"
                        required
                        autoComplete="tel"
                        aria-invalid={fieldErrors.primaryPhone ? 'true' : 'false'}
                        aria-describedby={
                          fieldErrors.primaryPhone
                            ? `${primaryPhoneId}-hint ${primaryPhoneId}-err`
                            : `${primaryPhoneId}-hint`
                        }
                        value={primaryPhone}
                        onChange={(e) => {
                          setPrimaryPhone(e.target.value);
                          if (fieldErrors.primaryPhone) {
                            setFieldErrors((p) => ({
                              ...p,
                              primaryPhone: validateSingleField('primaryPhone', e.target.value),
                            }));
                          }
                        }}
                        onBlur={() => {
                          const err = validateSingleField('primaryPhone', primaryPhone);
                          if (err || fieldErrors.primaryPhone) {
                            setFieldErrors((p) => ({ ...p, primaryPhone: err }));
                          }
                        }}
                        placeholder="+233 535 065 476…"
                        className={`mt-1 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
                          fieldErrors.primaryPhone ? 'border-rose-600 bg-rose-50/30' : 'border-slate-300'
                        }`}
                      />
                      {fieldErrors.primaryPhone ? (
                        <p id={`${primaryPhoneId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                          {fieldErrors.primaryPhone}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label htmlFor={orgId} className="block text-sm font-semibold text-slate-800">
                        Organization / Institution
                      </label>
                      <input
                        id={orgId}
                        name="organization"
                        type="text"
                        autoComplete="organization"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder="Organization name…"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                      />
                    </div>

                    <div>
                      <label htmlFor={roleId} className="block text-sm font-semibold text-slate-800">
                        Job Title / Role
                      </label>
                      <input
                        id={roleId}
                        name="job_title"
                        type="text"
                        autoComplete="organization-title"
                        value={jobTitle}
                        onChange={(e) => setJobTitle(e.target.value)}
                        placeholder="Head of Finance, ESG Lead…"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                {/* Corporate Group Attendee Repeater */}
                {bookingType === 'group' ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2
                          id={attendeesHeadingId}
                          tabIndex={-1}
                          className="flex items-center gap-2 text-sm font-bold text-slate-900"
                        >
                          <Users className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          Nominated Delegates ({attendees.length})
                        </h2>
                        <p className="text-xs text-slate-600">
                          Each delegate receives an individual QR check-in pass and lanyard name badge.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addAttendee}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#0C6460] bg-[#EFFDFC] px-3.5 py-2 text-xs font-semibold text-[#0C6460] transition-colors hover:bg-[#0C6460] hover:text-white"
                      >
                        <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        Add Delegate
                      </button>
                    </div>

                    {fieldErrors.attendees ? (
                      <p className="mt-2.5 text-xs font-medium text-rose-700" role="alert">
                        {fieldErrors.attendees}
                      </p>
                    ) : null}

                    <div className="mt-4 space-y-3">
                      {attendees.map((att, idx) => (
                        <div
                          key={att.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                        >
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              Delegate #{idx + 1}
                            </span>
                            {attendees.length > 2 ? (
                              <button
                                type="button"
                                onClick={() => removeAttendee(att.id)}
                                aria-label={`Remove delegate ${idx + 1}`}
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50"
                              >
                                <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                Remove
                              </button>
                            ) : null}
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div>
                              <label
                                htmlFor={`${att.id}-name`}
                                className="block text-xs font-semibold text-slate-700"
                              >
                                Full Name <span className="text-rose-700" aria-hidden="true">*</span>
                              </label>
                              <input
                                id={`${att.id}-name`}
                                name={`attendee_name_${idx + 1}`}
                                type="text"
                                autoComplete="off"
                                value={att.full_name}
                                onChange={(e) => updateAttendee(att.id, 'full_name', e.target.value)}
                                placeholder="Delegate full name…"
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`${att.id}-email`}
                                className="block text-xs font-semibold text-slate-700"
                              >
                                Email
                              </label>
                              <input
                                id={`${att.id}-email`}
                                name={`attendee_email_${idx + 1}`}
                                type="email"
                                inputMode="email"
                                autoComplete="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={att.email}
                                onChange={(e) => updateAttendee(att.id, 'email', e.target.value)}
                                placeholder="delegate@company.com…"
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`${att.id}-role`}
                                className="block text-xs font-semibold text-slate-700"
                              >
                                Job Title
                              </label>
                              <input
                                id={`${att.id}-role`}
                                name={`attendee_role_${idx + 1}`}
                                type="text"
                                autoComplete="off"
                                value={att.job_title}
                                onChange={(e) => updateAttendee(att.id, 'job_title', e.target.value)}
                                placeholder="Role or department…"
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div>
                  <label htmlFor={notesId} className="block text-sm font-semibold text-slate-800">
                    Dietary Requirements or Billing Notes (Optional)
                  </label>
                  <p id={`${notesId}-hint`} className="text-xs text-slate-500">
                    Share dietary preferences, purchase order numbers, or accessibility requests.
                  </p>
                  <textarea
                    id={notesId}
                    name="notes"
                    rows={2}
                    aria-describedby={`${notesId}-hint`}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Purchase order reference, dietary notes, or accessibility support…"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                  />
                </div>

                <div className="space-y-3 text-sm text-slate-700">
                  <label className="flex min-h-11 cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      name="sms_opt_in"
                      checked={smsOptIn}
                      onChange={(e) => setSmsOptIn(e.target.checked)}
                      className="mt-1 h-4 w-4"
                    />
                    <span>Send SMS registration confirmation and venue reminders to my telephone number.</span>
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      name="marketing_opt_in"
                      checked={marketingOptIn}
                      onChange={(e) => setMarketingOptIn(e.target.checked)}
                      className="mt-1 h-4 w-4"
                    />
                    <span>
                      Receive <span translate="no">TSL Academy</span> technical memos and future{' '}
                      <span translate="no">IFRS&nbsp;S1/S2</span> cohort notices (Ghana Data
                      Protection Act 843 compliant).
                    </span>
                  </label>
                </div>

                <PublicFormGuard guard={regGuard} compact error={guardError} />

                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={submitting}
                    loadingText="Confirming Registration…"
                  >
                    {!requirePayment
                      ? 'Complete Complimentary Registration'
                      : onlinePaymentEnabled
                        ? 'Proceed to Payment & Invoice'
                        : 'Proceed to Proforma Invoice'}
                  </Button>
                </div>
              </div>

              {/* Order Summary Sidebar */}
              <aside className="min-w-0 lg:col-span-4">
                <div className="sticky top-0 rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/75 p-5">
                  <h2 className="text-xs font-bold tracking-[0.12em] text-[#024526] uppercase">
                    {requirePayment ? 'Order Summary' : 'Registration Summary'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {formatDeliveryMode(event.delivery_mode)}
                  </p>

                  {!requirePayment ? (
                    <div className="mt-4 space-y-3 border-t border-[#0C6460]/15 pt-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-700">Participants</span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {participantCount}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-[#0C6460]/20 pt-3 text-base font-bold text-[#024526]">
                        <span>Fee Due</span>
                        <span className="tabular-nums">Complimentary</span>
                      </div>
                      <p className="rounded-xl border border-emerald-200 bg-white/85 p-3 text-xs leading-relaxed text-slate-700">
                        No payment is required for this event. Complete your details to receive an
                        instant QR Check-In Pass and calendar sync link.
                      </p>
                    </div>
                  ) : (
                    <>
                      <dl className="mt-4 space-y-2.5 border-t border-[#0C6460]/15 pt-4 text-sm">
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-700">
                            {quote.isEarlyBirdActive ? 'Early-Bird / Seasonal Rate' : 'Standard Rate'}
                          </dt>
                          <dd className="font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(quote.unitPrice, quote.currency)}
                          </dd>
                        </div>
                        {quote.isEarlyBirdActive ? (
                          <div className="flex justify-between gap-2 text-xs text-[#0C6460]">
                            <dt>Standard rate</dt>
                            <dd className="line-through tabular-nums">
                              {formatCurrency(quote.regularPrice, quote.currency)}
                            </dd>
                          </div>
                        ) : null}
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-700">Participants</dt>
                          <dd className="font-semibold text-slate-900 tabular-nums">
                            {participantCount}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-700">Subtotal</dt>
                          <dd className="font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(quote.subtotal, quote.currency)}
                          </dd>
                        </div>
                        {quote.groupDiscountApplied ? (
                          <div className="flex justify-between gap-2 font-semibold text-[#024526]">
                            <dt>Group Reduction ({quote.groupDiscountPercent}%)</dt>
                            <dd className="tabular-nums">
                              -{formatCurrency(quote.groupDiscountAmount, quote.currency)}
                            </dd>
                          </div>
                        ) : null}
                        {appliedPromo && promoDiscountAmount > 0 ? (
                          <div className="flex justify-between gap-2 font-semibold text-[#024526]">
                            <dt>
                              Voucher ({appliedPromo.code}
                              {appliedPromo.discount_type === 'percent'
                                ? ` · ${appliedPromo.discount_value}%`
                                : ''}
                              )
                            </dt>
                            <dd className="tabular-nums">
                              -{formatCurrency(promoDiscountAmount, quote.currency)}
                            </dd>
                          </div>
                        ) : null}
                        <div className="flex justify-between gap-2 border-t border-[#0C6460]/20 pt-3 text-base font-bold text-slate-900">
                          <dt>Total Payable</dt>
                          <dd className="tabular-nums">
                            {formatCurrency(finalTotalPayable, quote.currency)}
                          </dd>
                        </div>
                      </dl>

                      {participantCount > 1 ? (
                        <p className="mt-2 text-right text-xs text-[#0C6460] tabular-nums">
                          Effective fee: {formatCurrency(finalEffectivePerSeat, quote.currency)} per
                          delegate
                        </p>
                      ) : null}

                      {/* Promo / Partner Voucher Code Input */}
                      <div className="mt-4 rounded-xl border border-[#0C6460]/20 bg-white p-3">
                        <label
                          htmlFor={promoInputId}
                          className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
                        >
                          <TagIcon className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          Promo or Partner Voucher Code
                        </label>
                        {appliedPromo ? (
                          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs">
                            <div className="min-w-0">
                              <p className="font-mono font-bold text-[#024526]">
                                {appliedPromo.code}
                              </p>
                              <p className="truncate text-[11px] text-emerald-900">
                                {appliedPromo.description ||
                                  (appliedPromo.discount_type === 'percent'
                                    ? `${appliedPromo.discount_value}% voucher applied`
                                    : `${formatCurrency(appliedPromo.discount_value, quote.currency)} voucher applied`)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAppliedPromo(null);
                                setPromoInput('');
                                setPromoError(null);
                              }}
                              className="inline-flex min-h-9 shrink-0 items-center rounded-md px-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <div className="mt-2 flex gap-2">
                            <input
                              id={promoInputId}
                              type="text"
                              autoCapitalize="characters"
                              value={promoInput}
                              onChange={(e) => {
                                setPromoInput(e.target.value.toUpperCase());
                                if (promoError) setPromoError(null);
                              }}
                              placeholder="Enter code…"
                              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 uppercase"
                            />
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={promoChecking}
                              loadingText="Checking…"
                              onClick={() => void handleApplyPromoCode()}
                            >
                              Apply
                            </Button>
                          </div>
                        )}
                        {promoError ? (
                          <p role="alert" className="mt-1.5 text-[11px] font-medium text-rose-700">
                            {promoError}
                          </p>
                        ) : null}
                      </div>

                      {!quote.groupDiscountApplied && event.group_discount_percent > 0 && quote.regularPrice > 0 ? (
                        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                          <strong className="font-semibold">Corporate Group Rate:</strong> Nominate{' '}
                          {event.group_discount_min_qty} or more participants to qualify for an
                          automatic {event.group_discount_percent}% fee reduction.
                        </div>
                      ) : null}

                      {!onlinePaymentEnabled ? (
                        <div className="mt-4 rounded-xl border border-[#0C6460]/20 bg-white/85 p-3 text-xs leading-relaxed text-slate-700">
                          <strong className="font-semibold text-[#024526]">Invoice Settlement:</strong>{' '}
                          This event uses Bank Transfer / Proforma Invoice settlement.
                        </div>
                      ) : null}
                    </>
                  )}

                  {customPaymentInstructions ? (
                    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                      <p className="font-semibold text-slate-900">Settlement Instructions</p>
                      <p className="mt-1 whitespace-pre-line">{customPaymentInstructions}</p>
                    </div>
                  ) : null}
                </div>
              </aside>
            </form>
          ) : null}

          {/* STEP 2: PAYMENT PROVIDER SELECTION */}
          {step === 'payment' && requirePayment ? (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="min-w-0 space-y-5 lg:col-span-8">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {onlinePaymentEnabled
                      ? 'Select Payment or Settlement Method'
                      : 'Corporate Proforma Invoice & Bank Settlement'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {onlinePaymentEnabled
                      ? 'Choose online checkout (Mobile Money or Card) or generate a corporate proforma invoice for bank transfer settlement.'
                      : 'Online card and mobile money checkout is disabled for this event. Confirm below to generate your official Proforma Invoice for bank transfer settlement.'}
                  </p>
                </div>

                {customPaymentInstructions ? (
                  <div className="rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/70 px-4 py-3 text-xs leading-relaxed text-slate-800">
                    <p className="font-bold text-[#024526]">Event Payment &amp; Settlement Instructions</p>
                    <p className="mt-1 whitespace-pre-line">{customPaymentInstructions}</p>
                  </div>
                ) : null}

                <fieldset className="space-y-3">
                  <legend className="visually-hidden">Payment provider options</legend>
                  {availableProviders.map((provider) => {
                    const selected = selectedProvider === provider.provider_key;
                    const isBank = provider.provider_key === 'bank_transfer';
                    return (
                      <label
                        key={provider.id}
                        className={`flex cursor-pointer items-start gap-3.5 rounded-2xl border p-4 transition-colors ${
                          selected
                            ? 'border-[#0C6460] bg-[#EFFDFC]'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="payment_provider"
                          checked={selected}
                          onChange={() => {
                            userSelectedProviderRef.current = true;
                            setSelectedProvider(provider.provider_key);
                          }}
                          className="mt-1 h-4 w-4"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {isBank ? (
                              <Landmark
                                className="h-4 w-4 shrink-0 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <CreditCard
                                className="h-4 w-4 shrink-0 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            )}
                            <span className="text-sm font-bold text-slate-900">
                              {provider.display_name}
                            </span>
                            {provider.is_default ? (
                              <Badge label="Recommended" tone="teal" />
                            ) : null}
                            {provider.mode === 'sandbox' && !isBank ? (
                              <Badge label="Test / Sandbox Mode" tone="amber" />
                            ) : null}
                          </div>
                          {provider.description ? (
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                              {provider.description}
                            </p>
                          ) : null}
                          {provider.supported_methods.length > 0 ? (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {provider.supported_methods.map((method) => (
                                <span
                                  key={method}
                                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 capitalize"
                                >
                                  {method.replace(/_/g, ' ')}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </label>
                    );
                  })}
                </fieldset>

                {/* Corporate Purchase Order (PO) & Net-15 / Net-30 Payment Terms */}
                {selectedProvider === 'bank_transfer' || !onlinePaymentEnabled ? (
                  <div className="rounded-2xl border border-[#0C6460]/25 bg-white p-4 sm:p-5">
                    <div className="flex items-start gap-2.5">
                      <Building2
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#024526]">
                          Corporate Purchase Order (PO) &amp; Settlement Terms
                        </h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                          Organizations paying via Corporate EFT may submit an official Purchase
                          Order for Net-15 or Net-30 settlement. Seats are confirmed once our
                          Finance Desk approves your PO and dispatches your official invoice PDF.
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={poTermsId}
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Payment Terms
                        </label>
                        <select
                          id={poTermsId}
                          value={paymentTerms}
                          onChange={(e) => {
                            setPaymentTerms(e.target.value as PaymentTerms);
                            if (poError) setPoError(null);
                          }}
                          className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900"
                        >
                          <option value="immediate">Immediate Settlement (Standard Proforma)</option>
                          <option value="net_15">Net-15 Corporate PO (Due in 15 Days)</option>
                          <option value="net_30">Net-30 Corporate PO (Due in 30 Days)</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={poNumberId}
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Purchase Order (PO) Number
                          {paymentTerms !== 'immediate' ? (
                            <span className="ml-1 text-rose-700" aria-hidden="true">*</span>
                          ) : (
                            <span className="ml-1 font-normal text-slate-500">(optional)</span>
                          )}
                        </label>
                        <input
                          id={poNumberId}
                          type="text"
                          value={poNumber}
                          onChange={(e) => {
                            setPoNumber(e.target.value);
                            if (poError) setPoError(null);
                          }}
                          placeholder="e.g. PO-2027-0418"
                          className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <p className="block text-xs font-semibold text-slate-800">
                          Upload Official Purchase Order PDF{' '}
                          <span className="font-normal text-slate-500">(optional · PDF up to 10 MB)</span>
                        </p>

                        {poDocumentUrl ? (
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
                            <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-[#024526]">
                              <FileText className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              <span className="truncate">{poDocumentName || 'Corporate PO Attached'}</span>
                            </span>
                            <div className="flex shrink-0 items-center gap-2">
                              <a
                                href={poDocumentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-9 items-center font-semibold text-[#0C6460] underline underline-offset-2"
                              >
                                Open PDF
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  setPoDocumentUrl(null);
                                  setPoDocumentName(null);
                                }}
                                className="inline-flex min-h-9 items-center rounded-lg px-2 font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1.5">
                            <label
                              htmlFor={poFileId}
                              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-400 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                            >
                              {poUploading ? (
                                <Loader2 className="h-4 w-4 motion-safe:animate-spin text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              ) : (
                                <FileUp className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              )}
                              <span>{poUploading ? 'Uploading PO PDF…' : 'Attach Purchase Order PDF'}</span>
                              <input
                                id={poFileId}
                                type="file"
                                accept="application/pdf,.pdf"
                                disabled={poUploading}
                                onChange={(e) => void handlePoFileChange(e)}
                                className="visually-hidden"
                              />
                            </label>
                          </div>
                        )}

                        {poError ? (
                          <p role="alert" className="mt-1.5 text-xs font-medium text-rose-700">
                            {poError}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}

                {step2ReverifyNeeded ? (
                  <PublicFormGuard guard={regGuard} compact error={guardError} />
                ) : null}

                {/* Live Refund & Dispute Policy Summary */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 text-xs leading-relaxed text-slate-700">
                  <p className="font-bold text-[#024526]">
                    Refund &amp; Payment Dispute Protection
                  </p>
                  <p className="mt-1">
                    {refundPolicy.full_refund_days_before}+ days full refund ·{' '}
                    {refundPolicy.partial_refund_days_before}–
                    {Math.max(
                      refundPolicy.full_refund_days_before - 1,
                      refundPolicy.partial_refund_days_before
                    )}{' '}
                    days {refundPolicy.partial_refund_percent}% refund · Free colleague substitution
                    · {refundPolicy.allow_credit_transfer_months}-month cohort credit transfer ·
                    24–{refundPolicy.deducted_not_reflected_sla_hours}h investigation for deducted
                    payments not automatically reflected.
                  </p>
                  <p className="mt-2">
                    <Link
                      to="/my-pass?tab=dispute"
                      onClick={onClose}
                      className="inline-flex min-h-9 items-center font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                    >
                      Payment deducted or need help? Open Payment Support Portal
                    </Link>
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Button variant="secondary" onClick={() => setStep('details')}>
                    Back to Details
                  </Button>
                  <Button
                    variant="primary"
                    size="lg"
                    loading={submitting}
                    loadingText="Confirming Registration…"
                    onClick={() => void handleFinalizeRegistration()}
                    iconLeft={
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    }
                  >
                    {selectedProvider === 'bank_transfer'
                      ? 'Confirm & Generate Proforma Invoice'
                      : `Confirm & Proceed via ${selectedProviderObj?.display_name || 'Gateway'}`}
                  </Button>
                </div>
              </div>

              <aside className="min-w-0 lg:col-span-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm">
                  <h3 className="font-bold text-slate-900">Booking Summary</h3>
                  <dl className="mt-3 space-y-2.5 text-xs text-slate-700">
                    <div>
                      <dt className="text-slate-600">Primary Contact</dt>
                      <dd className="font-semibold text-slate-900">{primaryName}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-600">Email</dt>
                      <dd className="font-medium break-all text-slate-900">{primaryEmail}</dd>
                    </div>
                    {organization ? (
                      <div>
                        <dt className="text-slate-600">Organization</dt>
                        <dd className="font-medium text-slate-900">{organization}</dd>
                      </div>
                    ) : null}
                    <div className="border-t border-slate-200 pt-2.5">
                      <dt className="text-slate-600">Delegates &amp; Total</dt>
                      <dd className="mt-0.5 text-base font-bold text-[#024526] tabular-nums">
                        {participantCount} seat{participantCount > 1 ? 's' : ''} ·{' '}
                        {formatCurrency(finalTotalPayable, quote.currency)}
                      </dd>
                      {appliedPromo && promoDiscountAmount > 0 ? (
                        <dd className="mt-0.5 text-[11px] font-semibold text-emerald-800">
                          Includes promo {appliedPromo.code} (-
                          {formatCurrency(promoDiscountAmount, quote.currency)})
                        </dd>
                      ) : null}
                    </div>
                  </dl>
                </div>
              </aside>
            </div>
          ) : null}

          {/* STEP 3: CONFIRMATION, CALENDAR SYNC, QR TICKETS, INVOICE & LANYARD BADGE */}
          {step === 'confirmation' && confirmation ? (
            <div className="space-y-6">
              {/* Registration & Payment Confirmation Banner */}
              <div className="no-print rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <CheckCircle2
                      className="mt-0.5 h-6 w-6 shrink-0 text-[#024526]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <h2 className="text-lg font-bold text-[#024526]">
                        Registration Confirmed — {confirmation.registration_code}
                      </h2>
                      <p className="mt-1 text-sm text-emerald-950/90">
                        {!requirePayment || confirmation.payment_status === 'waived' ? (
                          <>
                            Complimentary registration recorded for {confirmation.participant_count}{' '}
                            participant{confirmation.participant_count > 1 ? 's' : ''}. No fee is due.
                          </>
                        ) : (
                          <>
                            Invoice <strong className="font-mono">{confirmation.invoice_number}</strong>{' '}
                            has been generated for {confirmation.participant_count} participant
                            {confirmation.participant_count > 1 ? 's' : ''} (
                            <span className="font-semibold tabular-nums">
                              {formatCurrency(confirmation.total_amount, confirmation.currency)}
                            </span>
                            ).
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {isPaidOrWaived ? (
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        data-cta="event_confirmation_view_receipt"
                        onClick={() => void handleOpenOfficialReceipt()}
                        iconLeft={<BadgeCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        Official Receipt
                      </Button>
                    ) : null}

                    {requirePayment && confirmation.payment_status !== 'waived' ? (
                      <Button
                        type="button"
                        variant={isPaidOrWaived ? 'secondary' : 'primary'}
                        size="md"
                        data-cta="event_confirmation_view_invoice"
                        onClick={() => void handleOpenOfficialInvoice()}
                        iconLeft={<Receipt className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        View / Print Official Invoice
                      </Button>
                    ) : null}

                    {!isPaidOrWaived &&
                    (confirmation.paymentInit?.authorization_url ||
                      confirmation.paymentInit?.checkout_url) ? (
                      <a
                        href={
                          confirmation.paymentInit.authorization_url ||
                          confirmation.paymentInit.checkout_url
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        data-cta="event_confirmation_pay_online"
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#B45309] px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#92400E]"
                      >
                        Complete Online Payment
                        <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>
                </div>

                {confirmation.paymentInit?.error_code === 'online_payments_paused' ? (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-800"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-amber-950">
                          Online Card &amp; Mobile Money Checkout Temporarily Paused
                        </p>
                        <p className="mt-1">
                          {confirmation.paymentInit.message ||
                            'Online card and Mobile Money checkout is temporarily paused for security maintenance. Your registration is safely saved — continue immediately via Bank Transfer or Corporate Proforma Invoice.'}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2.5">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={switchingToBank}
                            loadingText="Switching…"
                            onClick={() => void handleSwitchToBankTransfer()}
                            iconLeft={
                              <Landmark className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            }
                          >
                            Continue with Bank Transfer / Corporate Invoice
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : confirmation.paymentInit?.error_code === 'payment_rate_limited' ? (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-800"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-amber-950">
                          Short Checkout Cooldown Active
                        </p>
                        <p className="mt-1">
                          {confirmation.paymentInit.message ||
                            `Please wait ${formatRetryWaitWindow(confirmation.paymentInit.retry_after_seconds)} before retrying online checkout. Avoid rapid retries to prevent duplicate payment attempts.`}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={retryingOnlinePayment}
                            loadingText="Retrying…"
                            onClick={() => void handleRetryOnlineCheckout()}
                          >
                            Retry Online Checkout
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={switchingToBank}
                            loadingText="Switching…"
                            onClick={() => void handleSwitchToBankTransfer()}
                            iconLeft={
                              <Landmark className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            }
                          >
                            Continue with Bank Transfer / Corporate Invoice
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : confirmation.paymentInit?.error_code === 'fraud_blocked' ? (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs leading-relaxed text-rose-950"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-rose-700"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-rose-950">
                          Manual Finance Desk Assistance Required
                        </p>
                        <p className="mt-1">
                          {confirmation.paymentInit.message ||
                            `Online checkout could not be processed automatically for registration ${confirmation.registration_code}. Please contact TSL Finance with your registration code so our desk can assist promptly.`}
                        </p>
                        <p className="mt-2 font-semibold text-rose-900">
                          TSL Finance Desk:{' '}
                          <a
                            href={`mailto:${settings.primary_email || 'info@tslsustainability.com'}?subject=${encodeURIComponent(`Registration Payment Assistance — ${confirmation.registration_code}`)}`}
                            className="underline underline-offset-2"
                          >
                            {settings.primary_email || 'info@tslsustainability.com'}
                          </a>{' '}
                          ·{' '}
                          <span className="tabular-nums">
                            {settings.support_phone || '+233 244 641 447'}
                          </span>{' '}
                          · Ref: <code className="font-mono">{confirmation.registration_code}</code>
                        </p>
                      </div>
                    </div>
                  </div>
                ) : confirmation.paymentInit?.message ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300/60 bg-white/85 px-4 py-2.5 text-xs text-slate-700">
                    <p className="min-w-0 flex-1">{confirmation.paymentInit.message}</p>
                    {confirmation.paymentInit.ok === false &&
                    confirmation.paymentInit.provider_key !== 'bank_transfer' ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={switchingToBank}
                        loadingText="Switching…"
                        onClick={() => void handleSwitchToBankTransfer()}
                      >
                        Switch to Bank Transfer
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Calendar Sync & Confirmation Notice (No Unconfirmed Auto-Email Claim) */}
              <div className="no-print rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/80 p-4 sm:p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 items-start gap-3">
                    <CalendarCheck2
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 text-xs leading-relaxed text-slate-700">
                      <p className="text-sm font-bold text-[#024526]">
                        {!requirePayment || confirmation.payment_status === 'waived'
                          ? 'Save Your QR Pass & Sync Directly to Your Calendar'
                          : confirmation.paymentInit?.authorization_url ||
                              confirmation.paymentInit?.checkout_url
                            ? 'Complete Checkout & Sync Directly to Your Calendar'
                            : 'Proforma Invoice Recorded — Sync Directly to Your Calendar'}
                      </p>
                      <p className="mt-1">
                        {!requirePayment || confirmation.payment_status === 'waived'
                          ? 'Your complimentary QR Check-In Pass and Lanyard Name Badge are ready below. Add this session to Google Calendar, Outlook, or Apple Calendar now. Official follow-up correspondence is issued by our Accra coordination desk.'
                          : confirmation.paymentInit?.authorization_url ||
                              confirmation.paymentInit?.checkout_url
                            ? 'Use Complete Online Payment above to finish settlement. Official email receipts and .ics calendar invites are dispatched automatically only after online payment verification.'
                            : 'To protect email deliverability, automated external email confirmations are sent only after payment verification or manual confirmation by our Accra coordination desk. Save or print your Proforma Invoice and QR Pass below and sync the event to your calendar now.'}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <CalendarSyncMenu
                      event={{
                        slug: event.slug,
                        title: event.title,
                        summary: event.summary,
                        start_date: event.start_date,
                        end_date: event.end_date,
                        location_name: event.location_name,
                        location_address: event.location_address,
                        registration_code: confirmation.registration_code,
                      }}
                      variant="default"
                      align="end"
                      label="Sync to Calendar"
                    />
                  </div>
                </div>
              </div>

              {/* View Switcher (Unclipped Wrapping 2-Group Toolbar) & Print */}
              <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-3.5">
                <div
                  role="tablist"
                  aria-label="Switch registration document preview"
                  className="flex flex-wrap items-center gap-2"
                >
                  {confirmationTabs.map((tab) => {
                    const active = printView === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setPrintView(tab.id)}
                        className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C6460] ${
                          active
                            ? 'border-[#024526] bg-[#024526] text-white shadow-2xs'
                            : 'border-slate-300 bg-white text-slate-800 hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]'
                        }`}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isPaidOrWaived ? (
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => void handleOpenOfficialReceipt()}
                      iconLeft={<BadgeCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      Official Receipt
                    </Button>
                  ) : null}
                  {requirePayment && confirmation.payment_status !== 'waived' ? (
                    <Button
                      variant={isPaidOrWaived ? 'secondary' : 'primary'}
                      size="md"
                      onClick={() => void handleOpenOfficialInvoice()}
                      iconLeft={<Receipt className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      Official A4 Invoice
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => window.print()}
                    iconLeft={<Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Print / Save PDF
                  </Button>
                </div>
              </div>

              {/* VIEW A: Digital QR Tickets */}
              {printView === 'pass' ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {confirmation.attendees.map((att) => {
                    const dlBusy = passActionBusy === `dl-pass:${att.ticket_qr_code}`;
                    const cpImgBusy = passActionBusy === `cp-pass:${att.ticket_qr_code}`;
                    const cpImgDone = copiedActionKey === `cp-pass:${att.ticket_qr_code}`;
                    const cpPinDone = copiedActionKey === `cp-pin:pass:${att.ticket_qr_code}`;

                    return (
                      <article
                        key={att.ticket_qr_code}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold tracking-wider text-[#0C6460] uppercase">
                              Official Check-In Pass
                            </p>
                            <h3 className="mt-1 truncate text-base font-bold text-slate-900">
                              {att.full_name}
                            </h3>
                            {att.organization ? (
                              <p className="truncate text-xs text-slate-600">{att.organization}</p>
                            ) : null}
                            <p className="mt-2 font-mono text-xs font-semibold text-slate-700">
                              {att.ticket_qr_code}
                            </p>
                            {att.checkin_pin ? (
                              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#0C6460]/30 bg-[#EFFDFC] px-2.5 py-1 font-mono text-xs font-bold text-[#024526] tabular-nums">
                                <span className="font-sans text-[10px] font-semibold tracking-wider text-[#0C6460] uppercase">
                                  Check-In PIN
                                </span>
                                <span>{att.checkin_pin}</span>
                              </p>
                            ) : null}
                            <p className="mt-1 text-xs text-slate-500">
                              {formatDateRange(event.start_date, event.end_date)}
                            </p>
                          </div>
                          {qrMap[att.ticket_qr_code] ? (
                            <img
                              src={qrMap[att.ticket_qr_code]}
                              alt={`QR check-in code for ${att.full_name}`}
                              width={108}
                              height={108}
                              className="h-27 w-27 shrink-0 rounded-lg border border-slate-200 p-1"
                            />
                          ) : null}
                        </div>

                        <div className="no-print mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                          <button
                            type="button"
                            disabled={Boolean(passActionBusy)}
                            onClick={() => void handleDownloadPassPng(att)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#0C6460] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#024526] disabled:opacity-60"
                          >
                            {dlBusy ? (
                              <Loader2
                                className="h-4 w-4 motion-safe:animate-spin"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span>{dlBusy ? 'Generating…' : 'Download Pass PNG'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(passActionBusy)}
                            onClick={() => void handleCopyPassImage(att)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526] disabled:opacity-60"
                          >
                            {cpImgBusy ? (
                              <Loader2
                                className="h-4 w-4 motion-safe:animate-spin text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : cpImgDone ? (
                              <Check className="h-4 w-4 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span>{cpImgDone ? 'Copied!' : 'Copy Image'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyCodeAndPin(att, 'pass')}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                          >
                            {cpPinDone ? (
                              <Check className="h-4 w-4 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <Copy className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span>{cpPinDone ? 'Copied!' : 'Copy Code & PIN'}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : null}

              {/* VIEW B: Printable Proforma Invoice */}
              {printView === 'invoice' ? (
                <div className="rounded-2xl border border-slate-300 bg-white p-6 sm:p-8">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                    <div>
                      <p className="text-lg font-bold text-[#024526]" translate="no">
                        {settings.org_name} Ltd
                      </p>
                      <p className="text-xs text-slate-600">{settings.address}</p>
                      <p className="text-xs text-slate-600">
                        {settings.primary_email} · {settings.support_phone}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-xs font-bold tracking-wider text-[#0C6460] uppercase">
                        Proforma Invoice
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                        {confirmation.invoice_number}
                      </p>
                      <p className="text-xs text-slate-500">
                        Ref: {confirmation.registration_code}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase">Billed To</p>
                      <p className="mt-1 font-semibold text-slate-900">{primaryName}</p>
                      {organization ? <p className="text-slate-700">{organization}</p> : null}
                      <p className="break-all text-slate-600">{primaryEmail}</p>
                      <p className="text-slate-600 tabular-nums">{primaryPhone}</p>
                    </div>
                    <div className="sm:text-right">
                      <p className="text-xs font-semibold text-slate-500 uppercase">Programme / Event</p>
                      <p className="mt-1 font-semibold text-slate-900">{event.title}</p>
                      <p className="text-slate-600">
                        {formatDateRange(event.start_date, event.end_date)}
                      </p>
                      <p className="text-slate-600">{event.location_name || 'Accra, Ghana'}</p>
                    </div>
                  </div>

                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby={invoiceCaptionId}
                    className="table-wrapper mt-6"
                  >
                    <table>
                      <caption id={invoiceCaptionId} className="visually-hidden">
                        Proforma invoice line items for {confirmation.invoice_number}
                      </caption>
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs font-bold text-slate-700 uppercase">
                          <th scope="col" className="px-4 py-3">
                            Description
                          </th>
                          <th scope="col" className="px-4 py-3 text-right">
                            Qty
                          </th>
                          <th scope="col" className="px-4 py-3 text-right">
                            Unit Fee
                          </th>
                          <th scope="col" className="px-4 py-3 text-right">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        <tr>
                          <th scope="row" className="px-4 py-3 text-left font-medium text-slate-900">
                            {event.title}
                          </th>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {confirmation.participant_count}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatCurrency(confirmation.unit_price, confirmation.currency)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatCurrency(
                              confirmation.unit_price * confirmation.participant_count,
                              confirmation.currency
                            )}
                          </td>
                        </tr>
                        {confirmation.discount_amount > 0 ? (
                          <tr className="text-[#024526]">
                            <td colSpan={3} className="px-4 py-2.5 text-right font-semibold">
                              Corporate Group Reduction
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                              -{formatCurrency(confirmation.discount_amount, confirmation.currency)}
                            </td>
                          </tr>
                        ) : null}
                        <tr className="bg-slate-50 font-bold text-slate-900">
                          <td colSpan={3} className="px-4 py-3 text-right">
                            Total Due ({confirmation.currency})
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatCurrency(confirmation.total_amount, confirmation.currency)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <p className="mt-5 text-xs leading-relaxed text-slate-600">
                    {customPaymentInstructions ? (
                      <span className="mb-2 block whitespace-pre-line font-medium text-slate-800">
                        {customPaymentInstructions}
                      </span>
                    ) : null}
                    For corporate EFT, cheque, or procurement onboarding, quote{' '}
                    <strong>{confirmation.invoice_number}</strong> and send remittance confirmation
                    to <strong>{settings.primary_email || 'info@tslsustainability.com'}</strong>.
                  </p>
                </div>
              ) : null}

              {/* VIEW C: Print-Ready Physical Lanyard Name Badge Sheet */}
              {printView === 'badge' ? (
                <div className="space-y-4">
                  {confirmation.attendees.length > 1 ? (
                    <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-xs font-medium text-slate-700">
                        {confirmation.attendees.length} delegate lanyard badges ready for 300 DPI
                        PNG download or direct printing.
                      </p>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={passActionBusy === 'dl-all-badges'}
                        loadingText="Downloading Badges…"
                        disabled={Boolean(passActionBusy) && passActionBusy !== 'dl-all-badges'}
                        onClick={() => void handleDownloadAllBadgesPng()}
                        iconLeft={<Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        Download All Badges PNG
                      </Button>
                    </div>
                  ) : null}

                  <div className="print-badge-sheet grid justify-center gap-6 sm:grid-cols-2">
                    {confirmation.attendees.map((att) => {
                      const dlBusy = passActionBusy === `dl-badge:${att.ticket_qr_code}`;
                      const cpImgBusy = passActionBusy === `cp-badge:${att.ticket_qr_code}`;
                      const cpImgDone = copiedActionKey === `cp-badge:${att.ticket_qr_code}`;
                      const cpPinDone = copiedActionKey === `cp-pin:badge:${att.ticket_qr_code}`;

                      return (
                        <div
                          key={att.ticket_qr_code}
                          className="mx-auto flex w-full max-w-[345px] flex-col items-center gap-3"
                        >
                          <div className="print-badge-card mx-auto flex w-full max-w-[325px] flex-col overflow-hidden rounded-2xl border-2 border-[#024526] bg-white shadow-md">
                            <div className="bg-[#024526] px-5 pt-3 pb-4 text-center text-white">
                              <div
                                aria-hidden="true"
                                className="mx-auto mb-3 h-2.5 w-14 rounded-full border border-white/30 bg-[#022c22]"
                              />
                              <div className="flex items-center justify-center gap-2.5">
                                <img
                                  src={settings.logo_url || TSL_DEFAULT_LOGO_URL}
                                  alt=""
                                  width={36}
                                  height={36}
                                  className="h-9 w-9 rounded-full border border-white/25 bg-white object-cover"
                                />
                                <div className="text-left">
                                  <p className="text-xs font-bold tracking-wide uppercase" translate="no">
                                    TSL Academy
                                  </p>
                                  <p className="text-[10px] text-emerald-200">ISSB Training Partner</p>
                                </div>
                              </div>
                              <p className="mt-3 line-clamp-2 text-[11px] font-semibold text-amber-200">
                                {event.title}
                              </p>
                            </div>

                            <div className="flex flex-1 flex-col items-center justify-between px-5 py-5 text-center">
                              <div>
                                <p className="text-xl font-extrabold tracking-tight text-slate-900">
                                  {att.full_name}
                                </p>
                                {att.job_title ? (
                                  <p className="mt-1 text-xs font-semibold text-[#0C6460]">
                                    {att.job_title}
                                  </p>
                                ) : null}
                                {att.organization ? (
                                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-600">
                                    <Building2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    {att.organization}
                                  </p>
                                ) : null}
                              </div>

                              {qrMap[att.ticket_qr_code] ? (
                                <div className="mt-4">
                                  <img
                                    src={qrMap[att.ticket_qr_code]}
                                    alt={`Lanyard badge QR code for ${att.full_name}`}
                                    width={116}
                                    height={116}
                                    className="mx-auto h-29 w-29 rounded-lg border border-slate-200 p-1"
                                  />
                                  <p className="mt-1.5 font-mono text-[10px] font-semibold text-slate-500">
                                    {att.ticket_qr_code}
                                  </p>
                                  {att.checkin_pin ? (
                                    <p className="mt-1 inline-flex items-center gap-1 rounded-md border border-[#0C6460]/25 bg-[#EFFDFC] px-2 py-0.5 font-mono text-[11px] font-bold text-[#024526] tabular-nums">
                                      PIN: {att.checkin_pin}
                                    </p>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>

                            <div className="bg-[#0C6460] py-2 text-center text-xs font-bold tracking-widest text-white uppercase">
                              Delegate
                            </div>
                          </div>

                          <div className="no-print flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              disabled={Boolean(passActionBusy)}
                              onClick={() => void handleDownloadBadgePng(att)}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#024526] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0C6460] disabled:opacity-60"
                            >
                              {dlBusy ? (
                                <Loader2
                                  className="h-4 w-4 motion-safe:animate-spin"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              ) : (
                                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              )}
                              <span>{dlBusy ? 'Generating…' : 'Download Badge PNG'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(passActionBusy)}
                              onClick={() => void handleCopyBadgeImage(att)}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526] disabled:opacity-60"
                            >
                              {cpImgBusy ? (
                                <Loader2
                                  className="h-4 w-4 motion-safe:animate-spin text-[#0C6460]"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              ) : cpImgDone ? (
                                <Check className="h-4 w-4 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                              ) : (
                                <ImageIcon className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              )}
                              <span>{cpImgDone ? 'Copied!' : 'Copy Badge Image'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleCopyCodeAndPin(att, 'badge')}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                            >
                              {cpPinDone ? (
                                <Check className="h-4 w-4 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                              ) : (
                                <Copy className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              )}
                              <span>{cpPinDone ? 'Copied!' : 'Copy Code & PIN'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <Link
                    to={`/my-pass?code=${encodeURIComponent(confirmation.registration_code)}&email=${encodeURIComponent(primaryEmail.trim().toLowerCase())}`}
                    onClick={onClose}
                    className="inline-flex min-h-11 items-center font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                  >
                    Open in My Pass Portal (Offline Ready)
                  </Link>
                  <Link
                    to="/my-pass?tab=dispute"
                    onClick={onClose}
                    className="inline-flex min-h-11 items-center font-semibold text-slate-700 underline underline-offset-2 hover:text-[#0C6460]"
                  >
                    Payment deducted or need help?
                  </Link>
                </div>
                <Button variant="primary" size="md" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </dialog>

    <InvoiceModal
      open={invoiceModalOpen}
      invoice={activeInvoice}
      loading={invoiceLoading}
      error={invoiceError}
      onClose={() => setInvoiceModalOpen(false)}
      onOpenReceipt={isPaidOrWaived ? () => void handleOpenOfficialReceipt() : undefined}
      orgName={settings.org_name ? `${settings.org_name} Ltd` : 'TSL Sustainability Ltd'}
      orgAddress={settings.address}
      orgGhanaPostGps={settings.ghana_post_gps}
      orgEmail={settings.primary_email}
      orgPhone={settings.support_phone}
      orgSecondaryPhone={settings.secondary_phone}
      orgTertiaryPhone={settings.tertiary_phone}
      orgLogoUrl={settings.logo_url}
      orgTin={settings.org_tin}
      refundPolicySummary={refundPolicy.policy_summary}
      settlementAccountsConfig={settings.settlement_accounts_config}
    />

    <OfficialReceiptModal
      open={receiptModalOpen}
      receipt={activeReceipt}
      loading={receiptLoading}
      error={receiptError}
      onClose={() => setReceiptModalOpen(false)}
      orgName={settings.org_name ? `${settings.org_name} Ltd` : 'TSL Sustainability Ltd'}
      orgAddress={settings.address}
      orgGhanaPostGps={settings.ghana_post_gps}
      orgEmail={settings.primary_email}
      orgPhone={settings.support_phone}
      orgSecondaryPhone={settings.secondary_phone}
      orgTertiaryPhone={settings.tertiary_phone}
      orgLogoUrl={settings.logo_url}
      orgTin={settings.org_tin}
    />
    </>
  );
}

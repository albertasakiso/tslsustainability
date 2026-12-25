import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Copy,
  FileDown,
  FileText,
  FileWarning,
  GraduationCap,
  MessageSquare,
  Send,
} from 'lucide-react';
import {
  Button,
  ButtonLink,
  PageHero,
  PublicFormGuard,
  Section,
  submitPublicForm,
  Tabs,
  usePublicFormGuard,
  useToast,
  type TabItem,
} from '../../components/ui';
import { ContactMapCard } from '../../components/sections/engage/ContactMapCard';
import { ContactOfficeCard } from '../../components/sections/engage/ContactOfficeCard';
import {
  generateReferenceCode,
  getAcademyContactEmail,
  getOfficeHoursFromCms,
  parseConfiguredSocialLinks,
  VERIFIED_INDUSTRY_VERTICALS,
} from '../../components/sections/engage/engageUtils';
import { useCms } from '../../context/CmsContext';
import { safeCmsHref } from '../../lib/cmsSafety';
import type { InquiryType } from '../../lib/database.types';
import { normalizeGhanaPostGps } from '../../lib/ghanaPostGps';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';
import { trackFunnelEvent } from '../../lib/telemetry';

type ContactTab = 'general' | 'academy' | 'rfp';
type ContactFieldKey = 'fullName' | 'email' | 'organization' | 'message';
type ContactFieldErrors = Partial<Record<ContactFieldKey, string>>;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface SubmittedConfirmation {
  reference: string;
  tab: ContactTab;
  email: string;
  subject: string;
}

export function ContactPage() {
  const { settings, contactVisibility, services, programs, getSection } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const errorSummaryRef = useRef<HTMLDivElement>(null);

  const heroSection = getSection('contact', 'hero');
  const contactSection = getSection('contact', 'office_and_verticals');
  const heroSource = heroSection ?? contactSection;
  const companyProfilePdfUrl = safeCmsHref(settings.company_profile_pdf_url, null);

  const prefilledService = searchParams.get('service') || '';
  const prefilledProgram = searchParams.get('program') || '';
  const prefilledDelegatesRaw = searchParams.get('delegates') || '';
  const prefilledSubject = searchParams.get('subject') || '';

  const rawTab = searchParams.get('tab') || searchParams.get('type') || '';
  const activeTab: ContactTab =
    rawTab === 'rfp' || rawTab === 'esg_advisory' || rawTab === 'assurance'
      ? 'rfp'
      : rawTab === 'academy' || rawTab === 'academy_training'
        ? 'academy'
        : !rawTab && prefilledProgram
          ? 'academy'
          : !rawTab && prefilledService
            ? 'rfp'
            : 'general';

  const matchedServiceRecord = useMemo(() => {
    if (!prefilledService) return null;
    const needle = prefilledService.trim().toLowerCase();
    return (
      services.find((s) => s.slug.toLowerCase() === needle) ??
      services.find((s) => s.title.toLowerCase() === needle) ??
      services.find(
        (s) =>
          s.slug.toLowerCase().includes(needle) || s.title.toLowerCase().includes(needle)
      ) ??
      null
    );
  }, [prefilledService, services]);

  const matchedProgramRecord = useMemo(() => {
    if (!prefilledProgram) return null;
    const needle = prefilledProgram.trim().toLowerCase();
    return (
      programs.find((p) => p.slug.toLowerCase() === needle) ??
      programs.find((p) => p.title.toLowerCase() === needle) ??
      programs.find((p) => (p.code ?? '').toLowerCase() === needle) ??
      programs.find(
        (p) =>
          p.slug.toLowerCase().includes(needle) || p.title.toLowerCase().includes(needle)
      ) ??
      null
    );
  }, [prefilledProgram, programs]);

  const rfpScopeOptions = useMemo(() => {
    const defaults = [
      'IFRS S1 & S2 Readiness & Reporting',
      'Scope 1 & 2 GHG Emissions Accounting',
      'ISSA 5000 Limited Assurance Readiness',
      'ESG Strategy & Board Governance',
      'Supply Chain Sustainability & Due Diligence',
      'Green & Sustainable Finance Counsel',
    ];
    const seen = new Set<string>();
    const list: string[] = [];
    const pushUnique = (val: string) => {
      const trimmed = val.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(trimmed);
    };
    for (const s of services) pushUnique(s.title);
    for (const d of defaults) pushUnique(d);
    if (matchedServiceRecord) pushUnique(matchedServiceRecord.title);
    else if (prefilledService) pushUnique(prefilledService);
    return list;
  }, [services, matchedServiceRecord, prefilledService]);

  const matchedPrefilledScope = useMemo(() => {
    if (matchedServiceRecord) return matchedServiceRecord.title;
    if (!prefilledService) return '';
    const needle = prefilledService.trim().toLowerCase();
    return (
      rfpScopeOptions.find((opt) => opt.toLowerCase() === needle) ??
      rfpScopeOptions.find((opt) => opt.toLowerCase().includes(needle)) ??
      prefilledService.trim()
    );
  }, [matchedServiceRecord, prefilledService, rfpScopeOptions]);

  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const orgId = useId();
  const subjectId = useId();
  const messageId = useId();
  const rfpIndustryId = useId();
  const rfpOrgTypeId = useId();
  const rfpExchangeId = useId();
  const rfpScopeId = useId();
  const acadDeliveryId = useId();
  const acadDelegatesId = useId();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [subject, setSubject] = useState(
    prefilledSubject || (prefilledService ? `RFP: ${prefilledService}` : '')
  );
  const [message, setMessage] = useState('');
  const [guardError, setGuardError] = useState<string | null>(null);
  const formGuard = usePublicFormGuard({ active: true });

  // Structured RFP fields
  const [industry, setIndustry] = useState<string>(VERIFIED_INDUSTRY_VERTICALS[0]);
  const [orgType, setOrgType] = useState('Listed Entity / SPIE (2027 Mandatory)');
  const [exchangeListing, setExchangeListing] = useState('Ghana Stock Exchange (GSE)');
  const [rfpScope, setRfpScope] = useState(
    matchedPrefilledScope || rfpScopeOptions[0] || 'IFRS S1 & S2 Readiness & Reporting'
  );

  // Academy training request fields
  const [deliveryPreference, setDeliveryPreference] = useState('Hybrid (Accra + Virtual)');
  const [delegateCount, setDelegateCount] = useState('5–15 delegates');

  const [touched, setTouched] = useState<Partial<Record<ContactFieldKey, boolean>>>({});
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<SubmittedConfirmation | null>(null);
  const [liveStatus, setLiveStatus] = useState('');
  const formOpenTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (formOpenTrackedRef.current !== activeTab) {
      formOpenTrackedRef.current = activeTab;
      trackFunnelEvent('form_open', {
        ctaId: `contact_${activeTab}_form`,
        ctaLabel:
          activeTab === 'rfp'
            ? 'RFP Proposal Form'
            : activeTab === 'academy'
              ? 'TSL Academy Training Request'
              : 'General Contact Form',
        metadata: { tab: activeTab },
      });
    }
  }, [activeTab]);

  useEffect(() => {
    if (matchedPrefilledScope) {
      setRfpScope(matchedPrefilledScope);
      setSubject((prev) => prev || `RFP: ${matchedPrefilledScope}`);
    }
  }, [matchedPrefilledScope]);

  useEffect(() => {
    if (matchedProgramRecord) {
      setSubject(
        (prev) =>
          prev ||
          `TSL Academy Training Enquiry: ${matchedProgramRecord.title}`
      );
    } else if (prefilledProgram) {
      setSubject((prev) => prev || `TSL Academy Training Enquiry: ${prefilledProgram}`);
    }
  }, [matchedProgramRecord, prefilledProgram]);

  useEffect(() => {
    const count = Number(prefilledDelegatesRaw);
    if (!Number.isFinite(count) || count <= 0) return;
    if (count <= 2) setDelegateCount('1–2 individuals');
    else if (count <= 4) setDelegateCount('3–4 delegates (10% group savings)');
    else if (count <= 15) setDelegateCount('5–15 delegates');
    else setDelegateCount('16–40 delegates (In-House Cohort)');
  }, [prefilledDelegatesRaw]);

  useEffect(() => {
    if (prefilledSubject) {
      setSubject(prefilledSubject);
    }
  }, [prefilledSubject]);

  const isDirty = Boolean(
    !confirmation &&
      (fullName.trim() || email.trim() || phone.trim() || organization.trim() || message.trim())
  );

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  usePageSeo({
    title: 'Contact & Request for Proposal (RFP)',
    description:
      'Contact TSL Sustainability & TSL Academy in Accra, Ghana for ESG advisory RFPs, IFRS S1 & S2 readiness proposals, corporate training cohorts, and general enquiries.',
    path: '/contact',
    jsonLd: [
      buildWebPageJsonLd({
        type: 'ContactPage',
        name: 'Contact TSL Sustainability & Request Proposal (RFP)',
        description:
          'Accra advisory desk contact information, GhanaPostGPS location, and RFP submission portal.',
        path: '/contact',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Contact', path: '/contact' },
      ]),
    ],
  });

  const fieldIdMap: Record<ContactFieldKey, string> = useMemo(
    () => ({
      fullName: nameId,
      email: emailId,
      organization: orgId,
      message: messageId,
    }),
    [nameId, emailId, orgId, messageId]
  );

  function switchTab(nextId: string) {
    const next: ContactTab =
      nextId === 'rfp' ? 'rfp' : nextId === 'academy' ? 'academy' : 'general';
    const p = new URLSearchParams();
    if (next !== 'general') p.set('tab', next);
    setSearchParams(p, { replace: true });
    setConfirmation(null);
    setSubmitError(null);
    setFieldErrors({});
    setTouched({});
  }

  function validateField(
    key: ContactFieldKey,
    override?: Partial<{
      fullName: string;
      email: string;
      organization: string;
      message: string;
    }>
  ): string | undefined {
    const fn = override?.fullName ?? fullName;
    const em = override?.email ?? email;
    const org = override?.organization ?? organization;
    const msg = override?.message ?? message;

    switch (key) {
      case 'fullName':
        if (fn.trim().length < 2) return 'Enter your full name.';
        return undefined;
      case 'email':
        if (!em.trim() || !EMAIL_RE.test(em.trim())) {
          return 'Enter a valid work email address (for example, name@organization.com).';
        }
        return undefined;
      case 'organization':
        if (activeTab === 'rfp' && org.trim().length < 2) {
          return 'Enter your organisation or institution name for a proposal request.';
        }
        return undefined;
      case 'message':
        if (msg.trim().length < 10) {
          return 'Provide at least 10 characters describing your scope, training request, or question.';
        }
        return undefined;
      default:
        return undefined;
    }
  }

  function handleBlur(key: ContactFieldKey) {
    setTouched((prev) => ({ ...prev, [key]: true }));
    const err = validateField(key);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (err) next[key] = err;
      else delete next[key];
      return next;
    });
  }

  function revalidateIfTouched(
    key: ContactFieldKey,
    override: Parameters<typeof validateField>[1]
  ) {
    if (!fieldErrors[key] && !touched[key]) return;
    const err = validateField(key, override);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (err) next[key] = err;
      else delete next[key];
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    setGuardError(null);

    const refPrefix = activeTab === 'rfp' ? 'RFP' : activeTab === 'academy' ? 'ACD' : 'ENQ';
    const referenceCode = generateReferenceCode(refPrefix);

    const keys: ContactFieldKey[] = ['fullName', 'email', 'organization', 'message'];
    const nextErrors: ContactFieldErrors = {};
    for (const key of keys) {
      const err = validateField(key);
      if (err) nextErrors[key] = err;
    }

    setFieldErrors(nextErrors);
    setTouched({ fullName: true, email: true, organization: true, message: true });

    const errorEntries = Object.entries(nextErrors) as [ContactFieldKey, string][];
    if (errorEntries.length > 0) {
      setLiveStatus(
        `There ${errorEntries.length === 1 ? 'is 1 error' : `are ${errorEntries.length} errors`} in the contact form.`
      );
      window.requestAnimationFrame(() => {
        errorSummaryRef.current?.focus();
      });
      return;
    }

    const captchaErr = formGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      setLiveStatus(captchaErr);
      return;
    }

    const inquiryType: InquiryType =
      activeTab === 'academy'
        ? 'academy_training'
        : activeTab === 'rfp'
          ? rfpScope.toLowerCase().includes('assurance')
            ? 'assurance'
            : 'esg_advisory'
          : 'general';

    const resolvedSubject =
      subject.trim() ||
      (activeTab === 'rfp'
        ? `RFP: ${rfpScope} (${industry})`
        : activeTab === 'academy'
          ? `TSL Academy Training Request (${delegateCount})`
          : 'General Website Enquiry');

    const structuredPrefix =
      activeTab === 'rfp'
        ? `[Reference: ${referenceCode}]\n[RFP Profile]\nIndustry Vertical: ${industry}\nEntity Category: ${orgType}\nStock Exchange / Regulator: ${exchangeListing}\nPrimary Advisory Scope: ${rfpScope}\n\n`
        : activeTab === 'academy'
          ? `[Reference: ${referenceCode}]\n[TSL Academy Request]\nPreferred Delivery: ${deliveryPreference}\nEstimated Participants: ${delegateCount}\n\n`
          : `[Reference: ${referenceCode}]\n\n`;

    setSubmitting(true);
    setLiveStatus('Submitting your enquiry…');
    const submittedEmail = email.trim().toLowerCase();

    try {
      const result = await submitPublicForm(
        activeTab === 'academy' ? 'academy_inquiry' : 'contact_inquiry',
        {
          inquiry_type: inquiryType,
          full_name: fullName.trim(),
          email: submittedEmail,
          phone: phone.trim() || null,
          organization: organization.trim() || null,
          subject: resolvedSubject,
          message: `${structuredPrefix}${message.trim()}`,
          source_page: `/contact?tab=${activeTab}`,
        },
        formGuard.getGuardPayload()
      );

      if (!result.ok) {
        if (result.code === 'captcha_failed') {
          setGuardError(result.error || 'Verification failed. Solve the new challenge and try again.');
          void formGuard.resetChallenge(true);
        } else {
          const fallbackEmail =
            contactVisibility.show_email && settings.primary_email?.trim()
              ? settings.primary_email.trim()
              : null;
          setSubmitError(
            result.error ||
              (fallbackEmail
                ? `Unable to record your submission right now. Please email ${fallbackEmail} directly.`
                : 'Unable to record your submission right now. Please try again shortly.')
          );
          if (result.code !== 'rate_limited') {
            void formGuard.resetChallenge(true);
          }
          window.requestAnimationFrame(() => {
            errorSummaryRef.current?.focus();
          });
        }
        setLiveStatus('Submission could not be recorded.');
        return;
      }

      setConfirmation({
        reference: referenceCode,
        tab: activeTab,
        email: submittedEmail,
        subject: resolvedSubject,
      });
      trackFunnelEvent('form_submit', {
        ctaId: `contact_${activeTab}_form`,
        ctaLabel:
          activeTab === 'rfp'
            ? 'RFP Proposal Submitted'
            : activeTab === 'academy'
              ? 'TSL Academy Request Submitted'
              : 'Contact Enquiry Submitted',
        metadata: { tab: activeTab, inquiry_type: inquiryType },
      });
      setLiveStatus(`Submission recorded with reference number ${referenceCode}.`);
      setFullName('');
      setEmail('');
      setPhone('');
      setOrganization('');
      setSubject('');
      setMessage('');
      setFieldErrors({});
      setTouched({});
      setGuardError(null);
      void formGuard.resetChallenge(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyReference(refCode: string) {
    try {
      await navigator.clipboard.writeText(refCode);
      notify({
        title: 'Reference number copied',
        description: `${refCode} copied to your clipboard.`,
        tone: 'success',
      });
    } catch {
      // Ignore clipboard failure
    }
  }

  const visibleEmail = contactVisibility.show_email ? settings.primary_email?.trim() || null : null;
  const visibleSupportPhone = contactVisibility.show_support_phone
    ? settings.support_phone?.trim() || null
    : null;
  const visibleSecondaryPhone = contactVisibility.show_secondary_phone
    ? settings.secondary_phone?.trim() || null
    : null;
  const visibleTertiaryPhone = contactVisibility.show_tertiary_phone
    ? settings.tertiary_phone?.trim() || null
    : null;
  const visibleAddress = contactVisibility.show_address ? settings.address?.trim() || null : null;
  const visibleGhanaPostGps = contactVisibility.show_ghana_post_gps
    ? normalizeGhanaPostGps(settings.ghana_post_gps) || null
    : null;
  const visibleAcademyEmail = contactVisibility.show_email
    ? getAcademyContactEmail(settings.social_links)
    : null;
  const officeHours = getOfficeHoursFromCms(contactSection?.items, settings.social_links);
  const configuredSocials = useMemo(
    () => parseConfiguredSocialLinks(settings.social_links),
    [settings.social_links]
  );

  const errorList = Object.entries(fieldErrors) as [ContactFieldKey, string][];

  const formContent = confirmation ? (
    <div className="py-6 text-center" role="status" aria-live="polite">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-[#024526]">
        <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-xl font-bold text-slate-900">
        {confirmation.tab === 'rfp'
          ? 'Proposal Request Recorded'
          : confirmation.tab === 'academy'
            ? 'TSL Academy Training Request Received'
            : 'Enquiry Recorded'}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
        Our Accra desk has logged your submission regarding{' '}
        <strong className="text-slate-900">{confirmation.subject}</strong> and will respond via{' '}
        <span translate="no" className="font-medium text-slate-900">
          {confirmation.email}
        </span>{' '}
        or telephone.
      </p>

      <div className="mx-auto mt-6 max-w-sm rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] px-4 py-3.5">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
          Enquiry Reference Number
        </p>
        <div className="mt-1 flex items-center justify-center gap-2">
          <code
            translate="no"
            className="font-mono text-base font-bold text-[#024526] tabular-nums"
          >
            {confirmation.reference}
          </code>
          <button
            type="button"
            onClick={() => handleCopyReference(confirmation.reference)}
            aria-label="Copy enquiry reference number"
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-lg text-[#0C6460] transition-colors hover:bg-white"
          >
            <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1 text-[11px] text-slate-600">
          Quote this reference in follow-up correspondence with our office.
        </p>
      </div>

      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Button variant="primary" onClick={() => setConfirmation(null)}>
          Submit Another Request
        </Button>
      </div>
    </div>
  ) : (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {/* Focusable Inline Error Summary */}
      {errorList.length > 0 || submitError ? (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-700"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-rose-950">
                {submitError || 'Please review the following fields before submitting:'}
              </p>
              {errorList.length > 0 ? (
                <ul role="list" className="mt-2 space-y-1">
                  {errorList.map(([key, msg]) => (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => document.getElementById(fieldIdMap[key])?.focus()}
                        className="inline-flex min-h-11 items-center py-1 text-left text-xs font-semibold text-rose-800 underline underline-offset-2 hover:text-rose-950"
                      >
                        {msg}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Anti-abuse honeypot & CAPTCHA verification handled via PublicFormGuard */}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={nameId} className="block text-sm font-semibold text-slate-900">
            Full Name <span className="text-rose-700">*</span>
          </label>
          <input
            id={nameId}
            name="full_name"
            type="text"
            required
            autoComplete="name"
            value={fullName}
            aria-invalid={Boolean(fieldErrors.fullName)}
            aria-describedby={fieldErrors.fullName ? `${nameId}-err` : undefined}
            onBlur={() => handleBlur('fullName')}
            onChange={(e) => {
              const val = e.target.value;
              setFullName(val);
              revalidateIfTouched('fullName', { fullName: val });
            }}
            placeholder="Ama Boateng…"
            className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
              fieldErrors.fullName ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
            }`}
          />
          {fieldErrors.fullName ? (
            <p id={`${nameId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
              {fieldErrors.fullName}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor={emailId} className="block text-sm font-semibold text-slate-900">
            Work Email <span className="text-rose-700">*</span>
          </label>
          <input
            id={emailId}
            name="email"
            type="email"
            inputMode="email"
            required
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="email"
            value={email}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? `${emailId}-err` : undefined}
            onBlur={() => handleBlur('email')}
            onChange={(e) => {
              const val = e.target.value;
              setEmail(val);
              revalidateIfTouched('email', { email: val });
            }}
            placeholder="name@organization.com…"
            className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
              fieldErrors.email ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
            }`}
          />
          {fieldErrors.email ? (
            <p id={`${emailId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={phoneId} className="block text-sm font-semibold text-slate-900">
            Telephone Number
          </label>
          <input
            id={phoneId}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+233 244 641 447…"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
          />
        </div>

        <div>
          <label htmlFor={orgId} className="block text-sm font-semibold text-slate-900">
            Organisation / Institution{' '}
            {activeTab === 'rfp' ? <span className="text-rose-700">*</span> : null}
          </label>
          <input
            id={orgId}
            name="organization"
            type="text"
            required={activeTab === 'rfp'}
            autoComplete="organization"
            value={organization}
            aria-invalid={Boolean(fieldErrors.organization)}
            aria-describedby={fieldErrors.organization ? `${orgId}-err` : undefined}
            onBlur={() => handleBlur('organization')}
            onChange={(e) => {
              const val = e.target.value;
              setOrganization(val);
              revalidateIfTouched('organization', { organization: val });
            }}
            placeholder="Company, bank, or public agency…"
            className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
              fieldErrors.organization ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
            }`}
          />
          {fieldErrors.organization ? (
            <p id={`${orgId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
              {fieldErrors.organization}
            </p>
          ) : null}
        </div>
      </div>

      {/* Structured RFP Profile Fields */}
      {activeTab === 'rfp' ? (
        <fieldset className="grid gap-4 rounded-2xl border border-[#0C6460]/20 bg-[#EFFDFC]/60 p-4 sm:grid-cols-2">
          <legend className="px-1 text-xs font-bold tracking-wider text-[#024526] uppercase">
            Proposal Scope Profile
          </legend>

          <div>
            <label htmlFor={rfpIndustryId} className="block text-xs font-bold text-[#024526]">
              Industry Vertical
            </label>
            <select
              id={rfpIndustryId}
              name="industry_vertical"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {VERIFIED_INDUSTRY_VERTICALS.map((vertical) => (
                <option key={vertical} value={vertical}>
                  {vertical}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={rfpOrgTypeId} className="block text-xs font-bold text-[#024526]">
              Entity Classification (ICAG Roadmap)
            </label>
            <select
              id={rfpOrgTypeId}
              name="entity_classification"
              value={orgType}
              onChange={(e) => setOrgType(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="Listed Entity / SPIE (2027 Mandatory)">
                Listed Entity / SPIE (2027 Mandatory)
              </option>
              <option value="Other Mandatory Adopter / OMA (2028)">
                Other Mandatory Adopter / OMA (2028)
              </option>
              <option value="Private Enterprise / Group Subsidiary">
                Private Enterprise / Group Subsidiary
              </option>
              <option value="State-Owned Enterprise / Public Institution">
                State-Owned Enterprise / Public Institution
              </option>
              <option value="Development Partner / NGO">Development Partner / NGO</option>
            </select>
          </div>

          <div>
            <label htmlFor={rfpExchangeId} className="block text-xs font-bold text-[#024526]">
              Exchange or Regulatory Context
            </label>
            <select
              id={rfpExchangeId}
              name="exchange_listing"
              value={exchangeListing}
              onChange={(e) => setExchangeListing(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="Ghana Stock Exchange (GSE)">Ghana Stock Exchange (GSE)</option>
              <option value="Bank of Ghana / NIC Regulated">Bank of Ghana / NIC Regulated</option>
              <option value="Regional / International Exchange">
                Regional / International Exchange
              </option>
              <option value="Unlisted / Private">Unlisted / Private</option>
            </select>
          </div>

          <div>
            <label htmlFor={rfpScopeId} className="block text-xs font-bold text-[#024526]">
              Primary Advisory Scope
            </label>
            <select
              id={rfpScopeId}
              name="advisory_scope"
              value={rfpScope}
              onChange={(e) => setRfpScope(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {rfpScopeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </fieldset>
      ) : null}

      {/* Academy Training Request Specific Fields */}
      {activeTab === 'academy' ? (
        <fieldset className="grid gap-4 rounded-2xl border border-[#0C6460]/20 bg-[#EFFDFC]/60 p-4 sm:grid-cols-2">
          <legend className="px-1 text-xs font-bold tracking-wider text-[#024526] uppercase">
            Cohort Preferences
          </legend>

          <div>
            <label htmlFor={acadDeliveryId} className="block text-xs font-bold text-[#024526]">
              Preferred Delivery Mode
            </label>
            <select
              id={acadDeliveryId}
              name="delivery_mode"
              value={deliveryPreference}
              onChange={(e) => setDeliveryPreference(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="In-Person (Accra)">In-Person (Accra)</option>
              <option value="Virtual Live Classroom">Virtual Live Classroom</option>
              <option value="Hybrid (Accra + Virtual)">Hybrid (Accra + Virtual)</option>
              <option value="On-Site Corporate Premises">On-Site Corporate Premises</option>
            </select>
          </div>

          <div>
            <label htmlFor={acadDelegatesId} className="block text-xs font-bold text-[#024526]">
              Estimated Participant Count
            </label>
            <select
              id={acadDelegatesId}
              name="delegate_count"
              value={delegateCount}
              onChange={(e) => setDelegateCount(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="1–2 individuals">1–2 individuals</option>
              <option value="3–4 delegates (10% group savings)">
                3–4 delegates (10% group savings)
              </option>
              <option value="5–15 delegates">5–15 delegates</option>
              <option value="16–40 delegates (In-House Cohort)">
                16–40 delegates (In-House Cohort)
              </option>
            </select>
          </div>
        </fieldset>
      ) : null}

      <div>
        <label htmlFor={subjectId} className="block text-sm font-semibold text-slate-900">
          Subject
        </label>
        <input
          id={subjectId}
          name="subject"
          type="text"
          autoComplete="off"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Brief subject line…"
          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
        />
      </div>

      <div>
        <label htmlFor={messageId} className="block text-sm font-semibold text-slate-900">
          Project Scope, Timelines, or Questions <span className="text-rose-700">*</span>
        </label>
        <p id={`${messageId}-hint`} className="mt-0.5 text-xs text-slate-600">
          Provide at least 10 characters outlining your reporting milestone, training objective, or
          enquiry.
        </p>
        <textarea
          id={messageId}
          name="message"
          rows={5}
          required
          value={message}
          aria-invalid={Boolean(fieldErrors.message)}
          aria-describedby={
            fieldErrors.message ? `${messageId}-hint ${messageId}-err` : `${messageId}-hint`
          }
          onBlur={() => handleBlur('message')}
          onChange={(e) => {
            const val = e.target.value;
            setMessage(val);
            revalidateIfTouched('message', { message: val });
          }}
          placeholder="Outline your target reporting year, assurance milestones, team training goals, or partnership enquiry…"
          className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
            fieldErrors.message ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
          }`}
        />
        {fieldErrors.message ? (
          <p id={`${messageId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
            {fieldErrors.message}
          </p>
        ) : null}
      </div>

      <PublicFormGuard guard={formGuard} error={guardError} />

      <div className="flex items-center justify-end pt-2">
        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          loadingText="Submitting…"
          iconLeft={<Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
        >
          {activeTab === 'rfp'
            ? 'Submit Proposal Request'
            : activeTab === 'academy'
              ? 'Send Training Request'
              : 'Send Enquiry'}
        </Button>
      </div>
    </form>
  );

  const tabItems: TabItem[] = [
    {
      id: 'general',
      label: 'General',
      icon: (
        <MessageSquare
          className="hidden h-4 w-4 shrink-0 sm:inline-block"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      ),
      content: activeTab === 'general' ? formContent : null,
    },
    {
      id: 'academy',
      label: 'Academy',
      icon: (
        <GraduationCap
          className="hidden h-4 w-4 shrink-0 sm:inline-block"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      ),
      content: activeTab === 'academy' ? formContent : null,
    },
    {
      id: 'rfp',
      label: 'Proposal',
      icon: (
        <FileText
          className="hidden h-4 w-4 shrink-0 sm:inline-block"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      ),
      content: activeTab === 'rfp' ? formContent : null,
    },
  ];

  return (
    <>
      <PageHero
        eyebrow={heroSource?.eyebrow || 'Contact & Request for Proposal'}
        title={heroSource?.title || 'Engage TSL Sustainability & TSL Academy'}
        lede={
          heroSource?.subtitle ||
          'Speak with our Accra advisory and training coordination desk for ESG proposals, corporate cohort nominations, or institutional enquiries.'
        }
        mediaUrl={heroSource?.media_url}
        mediaAlt={
          heroSource?.media_alt ||
          'Corporate executives exchanging insights at a TSL Sustainability convening in Accra'
        }
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Contact' }]}
      />

      <Section id="inquiry-form" tone="plain" padding="md" container="default">
        <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
          {liveStatus}
        </div>

        <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Office Card, Click-to-Load Map, Industry Verticals (below form on mobile, left sidebar on desktop) */}
          <aside className="order-2 space-y-6 lg:order-1 lg:col-span-5">
            <ContactOfficeCard
              orgName={settings.org_name || 'TSL Sustainability'}
              introBody={
                contactSection?.body ||
                'Reach our Accra office for IFRS S1 and S2 technical proposals, Scope 1 and 2 greenhouse gas baselines, limited assurance readiness, and TSL Academy team nominations.'
              }
              address={visibleAddress}
              ghanaPostGps={visibleGhanaPostGps}
              supportPhone={visibleSupportPhone}
              secondaryPhone={visibleSecondaryPhone}
              tertiaryPhone={visibleTertiaryPhone}
              primaryEmail={visibleEmail}
              academyEmail={visibleAcademyEmail}
              officeHours={officeHours}
              socialLinks={configuredSocials}
            />

            {companyProfilePdfUrl ? (
              <div className="rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/75 p-5 shadow-[var(--shadow-xs)]">
                <p className="text-xs font-bold tracking-[0.12em] text-[#0C6460] uppercase">
                  Corporate Capability Document
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  Download the official <span translate="no">TSL Sustainability</span> company
                  profile for board briefings and procurement vendor onboarding.
                </p>
                <div className="mt-3">
                  <ButtonLink
                    to={companyProfilePdfUrl}
                    external
                    variant="primary"
                    size="sm"
                    className="w-full justify-center"
                    iconLeft={<FileDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Download Official Company Profile (PDF)
                  </ButtonLink>
                </div>
              </div>
            ) : null}

            <div className="rounded-2xl border border-amber-300/80 bg-amber-50/70 p-5 shadow-[var(--shadow-xs)]">
              <h3 className="flex items-center gap-2 text-sm font-bold text-amber-950">
                <FileWarning className="h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
                <span>Payment Deducted or Refund Inquiry?</span>
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-amber-950/90">
                For workshop payments deducted without reflecting, duplicate charges, bank transfer
                reconciliation, or cancellation refunds, log a trackable Finance case directly for
                24–48 hour SLA handling.
              </p>
              <Link
                to="/my-pass?tab=dispute"
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-[#024526] underline underline-offset-4 hover:text-[#0C6460]"
              >
                Open Payment Support &amp; Refund Portal
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>

            {visibleAddress ? <ContactMapCard address={visibleAddress} /> : null}

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)]">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Building2 className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <span>Industry Verticals Served</span>
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Advisory and training mandates are delivered across{' '}
                {VERIFIED_INDUSTRY_VERTICALS.length} sector verticals in Ghana and across Africa,
                including Electricity &amp; Power and Agriculture &amp; Agribusiness.
              </p>
              <ul role="list" className="mt-3.5 flex flex-wrap gap-1.5">
                {VERIFIED_INDUSTRY_VERTICALS.map((vertical) => (
                  <li
                    key={vertical}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {vertical}
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          {/* Accessible Tabbed Forms (first on mobile, right column on desktop) */}
          <div className="order-1 min-w-0 lg:order-2 lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] sm:p-8">
              <div className="mb-5">
                <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Direct Engagement Desk
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
                  Submit an Enquiry or Proposal Request
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Choose the appropriate tab below so your request is routed directly to our
                  advisory or <span translate="no">TSL Academy</span> coordination team.
                </p>
              </div>

              <Tabs
                items={tabItems}
                value={activeTab}
                onChange={switchTab}
                ariaLabel="Select enquiry category"
                panelClassName="pt-6"
              />
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}

import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import type { AcademyProgramRow } from '../../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';
import {
  PublicFormGuard,
  submitPublicForm,
  usePublicFormGuard,
} from '../../ui';

interface AcademyInquiryDialogProps {
  program: AcademyProgramRow | null;
  open: boolean;
  onClose: () => void;
}

interface FieldErrors {
  fullName?: string;
  email?: string;
  phone?: string;
}

export function AcademyInquiryDialog({ program, open, onClose }: AcademyInquiryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);

  const headingId = useId();
  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const orgId = useId();
  const teamSizeId = useId();
  const deliveryId = useId();
  const msgId = useId();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [teamSize, setTeamSize] = useState('5–15 delegates');
  const [preferredMode, setPreferredMode] = useState('in_person');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [guardError, setGuardError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const formGuard = usePublicFormGuard({ active: open && !submitted });

  const isDirty = Boolean(fullName.trim() || email.trim() || message.trim());
  useModalDialog(dialogRef, open, onClose, { lightDismiss: !isDirty || submitted });

  useEffect(() => {
    if (open) {
      setSubmitted(false);
      setSubmitError(null);
      setGuardError(null);
      setFieldErrors({});
      setLiveStatus('');
      if (program?.delivery_mode) {
        setPreferredMode(program.delivery_mode);
      }
    }
  }, [open, program?.id, program?.delivery_mode]);

  function validateField(field: keyof FieldErrors, value: string): string | undefined {
    const trimmed = value.trim();
    if (field === 'fullName' && trimmed.length < 2) {
      return 'Enter your full name so our coordination desk can address your enquiry.';
    }
    if (field === 'email' && (!trimmed || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed))) {
      return 'Enter a valid work email address, for example name@organization.com.';
    }
    if (field === 'phone' && trimmed && trimmed.replace(/\D/g, '').length < 9) {
      return 'Enter a valid telephone number with country or local code, or leave blank.';
    }
    return undefined;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    setGuardError(null);

    const nextErrors: FieldErrors = {};
    const nameErr = validateField('fullName', fullName);
    const emailErr = validateField('email', email);
    const phoneErr = validateField('phone', phone);
    if (nameErr) nextErrors.fullName = nameErr;
    if (emailErr) nextErrors.email = emailErr;
    if (phoneErr) nextErrors.phone = phoneErr;

    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const count = Object.keys(nextErrors).length;
      setLiveStatus(`Form has ${count} ${count === 1 ? 'error' : 'errors'}. Review the highlighted fields.`);
      window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }

    const captchaErr = formGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      setLiveStatus(captchaErr);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitPublicForm(
        'academy_inquiry',
        {
          inquiry_type: 'academy_training',
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || null,
          organization: organization.trim() || null,
          subject: program
            ? `TSL Academy Enrolment / In-House Enquiry: ${program.title}`
            : 'TSL Academy Corporate Training Enquiry',
          message: `Estimated delegates: ${teamSize}\nPreferred delivery: ${preferredMode}\n\n${
            message.trim() ||
            'Requesting full syllabus, upcoming cohort dates, and institutional fee schedule.'
          }`,
          source_page: program ? `/academy/${program.slug}` : '/academy',
        },
        formGuard.getGuardPayload()
      );

      if (!result.ok) {
        if (result.code === 'captcha_failed') {
          setGuardError(result.error || 'Verification failed. Solve the new challenge and try again.');
          void formGuard.resetChallenge(true);
        } else {
          setSubmitError(
            result.error ||
              'Your enquiry could not be submitted right now. Please try again or email u.abiba@tslsustainability.com directly.'
          );
          if (result.code !== 'rate_limited') {
            void formGuard.resetChallenge(true);
          }
        }
        setLiveStatus('Enquiry submission failed. Please review the notice.');
        return;
      }

      setSubmitted(true);
      setLiveStatus('Training enquiry received by TSL Academy.');
      setFullName('');
      setEmail('');
      setPhone('');
      setOrganization('');
      setMessage('');
      setFieldErrors({});
      setGuardError(null);
      void formGuard.resetChallenge(false);
    } finally {
      setSubmitting(false);
    }
  }

  const errorEntries = Object.entries(fieldErrors).filter(([, msg]) => Boolean(msg)) as [
    keyof FieldErrors,
    string,
  ][];
  const fieldIdMap: Record<keyof FieldErrors, string> = {
    fullName: nameId,
    email: emailId,
    phone: phoneId,
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-xl p-0"
      {...getClosedByProps(isDirty && !submitted ? 'closerequest' : 'any')}
    >
      <div className="flex max-h-[90dvh] flex-col bg-white">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-6 py-5 text-white">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wider text-emerald-200 uppercase">
              <span translate="no">TSL Academy</span> · Corporate &amp; Individual Enrolment
            </p>
            <h2 id={headingId} className="mt-1 text-lg font-bold text-white">
              {program ? `Enquire: ${program.title}` : 'Request In-House or Corporate Training'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close academy enquiry dialog"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div aria-live="polite" className="visually-hidden">
            {liveStatus}
          </div>

          {submitted ? (
            <div className="py-6 text-center" role="status">
              <CheckCircle2
                className="mx-auto h-12 w-12 text-[#0C6460]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h2 className="mt-4 text-lg font-bold text-slate-900">Academy Enquiry Received</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                Our <span translate="no">TSL Academy</span> coordination desk (Ms. Abiba Nibalanaa
                Umar) will respond with cohort dates, syllabus details, and corporate fee schedules.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-[#0C6460] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#024526]"
              >
                Close Dialog
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
              {errorEntries.length > 0 ? (
                <div
                  ref={errorSummaryRef}
                  tabIndex={-1}
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
                >
                  <p className="flex items-center gap-2 font-semibold">
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    Correct the following details before submitting:
                  </p>
                  <ul role="list" className="mt-2 space-y-1 pl-6 text-xs">
                    {errorEntries.map(([key, msg]) => (
                      <li key={key}>
                        <a
                          href={`#${fieldIdMap[key]}`}
                          onClick={(evt) => {
                            evt.preventDefault();
                            document.getElementById(fieldIdMap[key])?.focus();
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

              {submitError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <p>{submitError}</p>
                </div>
              ) : null}

              <div>
                <label htmlFor={nameId} className="block text-sm font-semibold text-slate-800">
                  Full Name <span className="text-rose-700" aria-hidden="true">*</span>
                </label>
                <input
                  id={nameId}
                  name="full_name"
                  type="text"
                  required
                  autoComplete="name"
                  aria-invalid={fieldErrors.fullName ? 'true' : 'false'}
                  aria-describedby={fieldErrors.fullName ? `${nameId}-err` : undefined}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (fieldErrors.fullName) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        fullName: validateField('fullName', e.target.value),
                      }));
                    }
                  }}
                  onBlur={() =>
                    setFieldErrors((prev) => ({
                      ...prev,
                      fullName: validateField('fullName', fullName),
                    }))
                  }
                  placeholder="Dr. Kwame Boateng…"
                  className={`mt-1.5 w-full rounded-lg border bg-white px-3.5 py-2.5 text-slate-900 ${
                    fieldErrors.fullName ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.fullName ? (
                  <p id={`${nameId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                    {fieldErrors.fullName}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={emailId} className="block text-sm font-semibold text-slate-800">
                    Work Email <span className="text-rose-700" aria-hidden="true">*</span>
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
                    aria-invalid={fieldErrors.email ? 'true' : 'false'}
                    aria-describedby={fieldErrors.email ? `${emailId}-err` : undefined}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          email: validateField('email', e.target.value),
                        }));
                      }
                    }}
                    onBlur={() =>
                      setFieldErrors((prev) => ({
                        ...prev,
                        email: validateField('email', email),
                      }))
                    }
                    placeholder="name@organization.com…"
                    className={`mt-1.5 w-full rounded-lg border bg-white px-3.5 py-2.5 text-slate-900 ${
                      fieldErrors.email ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
                    }`}
                  />
                  {fieldErrors.email ? (
                    <p id={`${emailId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                      {fieldErrors.email}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor={phoneId} className="block text-sm font-semibold text-slate-800">
                    Telephone
                  </label>
                  <p id={`${phoneId}-hint`} className="text-xs text-slate-500">
                    Include country code, e.g. +233 535 065 476
                  </p>
                  <input
                    id={phoneId}
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    aria-invalid={fieldErrors.phone ? 'true' : 'false'}
                    aria-describedby={
                      fieldErrors.phone ? `${phoneId}-hint ${phoneId}-err` : `${phoneId}-hint`
                    }
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (fieldErrors.phone) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          phone: validateField('phone', e.target.value),
                        }));
                      }
                    }}
                    onBlur={() =>
                      setFieldErrors((prev) => ({
                        ...prev,
                        phone: validateField('phone', phone),
                      }))
                    }
                    placeholder="+233 535 065 476…"
                    className={`mt-1 w-full rounded-lg border bg-white px-3.5 py-2.5 text-slate-900 ${
                      fieldErrors.phone ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
                    }`}
                  />
                  {fieldErrors.phone ? (
                    <p id={`${phoneId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                      {fieldErrors.phone}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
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
                    placeholder="Institution or company…"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor={teamSizeId} className="block text-sm font-semibold text-slate-800">
                    Expected Delegates
                  </label>
                  <select
                    id={teamSizeId}
                    name="team_size"
                    value={teamSize}
                    onChange={(e) => setTeamSize(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                  >
                    <option value="1 delegate (individual)">1 delegate (Individual)</option>
                    <option value="3–4 delegates (10% group rate)">3–4 delegates (10% group rate)</option>
                    <option value="5–15 delegates">5–15 delegates</option>
                    <option value="16–40 delegates (in-house cohort)">16–40 delegates (In-House)</option>
                    <option value="Board / Executive Briefing">Board / Executive Briefing</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor={deliveryId} className="block text-sm font-semibold text-slate-800">
                  Preferred Delivery Format
                </label>
                <select
                  id={deliveryId}
                  name="preferred_delivery"
                  value={preferredMode}
                  onChange={(e) => setPreferredMode(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                >
                  <option value="in_person">In-Person (Accra or Client Site)</option>
                  <option value="virtual">Virtual Live Classroom</option>
                  <option value="hybrid">Hybrid (In-Person &amp; Virtual)</option>
                </select>
              </div>

              <div>
                <label htmlFor={msgId} className="block text-sm font-semibold text-slate-800">
                  Training Objectives &amp; Timing
                </label>
                <p id={`${msgId}-hint`} className="text-xs text-slate-500">
                  Share preferred dates, reporting standards focus, or sector context.
                </p>
                <textarea
                  id={msgId}
                  name="message"
                  rows={3}
                  aria-describedby={`${msgId}-hint`}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="IFRS S1/S2 readiness timeline, Scope 1 & 2 GHG needs, or preferred month…"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
              </div>

              <PublicFormGuard guard={formGuard} compact error={guardError} />

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0C6460] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#024526] disabled:opacity-70"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                  ) : null}
                  {submitting ? 'Submitting Enquiry…' : 'Submit Training Enquiry'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}

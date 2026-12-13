import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FileText,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CareerOpeningRow } from '../../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';
import { isSupabaseConfigured, supabase } from '../../../lib/supabase';
import {
  Button,
  PublicFormGuard,
  submitPublicForm,
  usePublicFormGuard,
  useToast,
} from '../../ui';
import {
  formatFileSize,
  generateReferenceCode,
  isValidHttpUrl,
  validateResumeFile,
} from './engageUtils';

interface CareerApplicationDialogProps {
  role: CareerOpeningRow | null;
  open: boolean;
  onClose: () => void;
}

type FieldKey =
  | 'fullName'
  | 'email'
  | 'linkedinUrl'
  | 'portfolioUrl'
  | 'resumeFile'
  | 'coverLetter'
  | 'consent';

type FieldErrors = Partial<Record<FieldKey, string>>;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function CareerApplicationDialog({ role, open, onClose }: CareerApplicationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { notify } = useToast();

  const headingId = useId();
  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const linkedinId = useId();
  const portfolioId = useId();
  const fileId = useId();
  const coverId = useId();
  const consentId = useId();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submittedRoleTitle, setSubmittedRoleTitle] = useState<string>('');
  const [liveStatus, setLiveStatus] = useState('');

  const formGuard = usePublicFormGuard({ active: open && !submittedRef });

  const isDirty = Boolean(
    !submittedRef &&
      (fullName.trim() ||
        email.trim() ||
        phone.trim() ||
        linkedinUrl.trim() ||
        portfolioUrl.trim() ||
        resumeFile ||
        coverLetter.trim())
  );

  useModalDialog(dialogRef, open, onClose, {
    lightDismiss: !isDirty,
    preventClose: submitting,
  });

  // Warn before unloading browser tab when candidate has unsaved application inputs
  useEffect(() => {
    if (!open || !isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [open, isDirty]);

  // Reset transient feedback when opening for a new role
  useEffect(() => {
    if (open) {
      setSubmittedRef(null);
      setSubmitError(null);
      setGuardError(null);
      setFieldErrors({});
      setTouched({});
      setLiveStatus('');
    }
  }, [open, role?.id]);

  const fieldIdMap: Record<FieldKey, string> = useMemo(
    () => ({
      fullName: nameId,
      email: emailId,
      linkedinUrl: linkedinId,
      portfolioUrl: portfolioId,
      resumeFile: fileId,
      coverLetter: coverId,
      consent: consentId,
    }),
    [nameId, emailId, linkedinId, portfolioId, fileId, coverId, consentId]
  );

  function validateField(key: FieldKey, override?: Partial<{
    fullName: string;
    email: string;
    linkedinUrl: string;
    portfolioUrl: string;
    resumeFile: File | null;
    coverLetter: string;
    consentAccepted: boolean;
  }>): string | undefined {
    const fn = override?.fullName ?? fullName;
    const em = override?.email ?? email;
    const li = override?.linkedinUrl ?? linkedinUrl;
    const pu = override?.portfolioUrl ?? portfolioUrl;
    const rf = override && 'resumeFile' in override ? override.resumeFile : resumeFile;
    const cl = override?.coverLetter ?? coverLetter;
    const cs = override?.consentAccepted ?? consentAccepted;

    switch (key) {
      case 'fullName':
        if (fn.trim().length < 2) return 'Enter your full name.';
        return undefined;
      case 'email':
        if (!em.trim() || !EMAIL_RE.test(em.trim())) {
          return 'Enter a valid email address (for example, name@example.com).';
        }
        return undefined;
      case 'linkedinUrl':
        if (li.trim() && !isValidHttpUrl(li)) {
          return 'Enter a full LinkedIn URL starting with https://.';
        }
        return undefined;
      case 'portfolioUrl':
        if (pu.trim() && !isValidHttpUrl(pu)) {
          return 'Enter a valid web address starting with https://.';
        }
        return undefined;
      case 'resumeFile':
        if (rf) {
          return validateResumeFile(rf) ?? undefined;
        }
        return undefined;
      case 'coverLetter':
        if (cl.trim().length < 20) {
          return 'Provide a cover note of at least 20 characters summarizing your relevant experience.';
        }
        return undefined;
      case 'consent':
        if (!cs) {
          return 'Confirm that you consent to TSL Sustainability processing your application data.';
        }
        return undefined;
      default:
        return undefined;
    }
  }

  function handleBlur(key: FieldKey) {
    setTouched((prev) => ({ ...prev, [key]: true }));
    const err = validateField(key);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (err) next[key] = err;
      else delete next[key];
      return next;
    });
  }

  function clearErrorIfValid(
    key: FieldKey,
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

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setTouched((prev) => ({ ...prev, resumeFile: true }));
    if (!file) {
      setResumeFile(null);
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.resumeFile;
        return next;
      });
      return;
    }
    const validationError = validateResumeFile(file);
    if (validationError) {
      setResumeFile(null);
      setFieldErrors((prev) => ({ ...prev, resumeFile: validationError }));
      setLiveStatus(validationError);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setResumeFile(file);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.resumeFile;
      return next;
    });
    setLiveStatus(`Attached ${file.name} (${formatFileSize(file.size)}).`);
  }

  function removeSelectedFile() {
    setResumeFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.resumeFile;
      return next;
    });
  }

  async function resolveResumeReference(
    file: File | null,
    explicitUrl: string,
    referenceCode: string
  ): Promise<{ storedUrl: string | null; fileNote: string }> {
    const cleanUrl = explicitUrl.trim();
    if (!file) {
      return { storedUrl: cleanUrl || null, fileNote: '' };
    }

    const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    // Attempt Supabase Storage upload if a bucket is configured; fall back cleanly if absent
    if (isSupabaseConfigured) {
      try {
        const objectPath = `${referenceCode}/${sanitizedName}`;
        const { error: uploadError } = await supabase.storage
          .from('career-resumes')
          .upload(objectPath, file, { contentType: file.type || undefined, upsert: false });

        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage
            .from('career-resumes')
            .getPublicUrl(objectPath);
          const uploadedUrl = publicUrlData?.publicUrl || `storage://career-resumes/${objectPath}`;
          return {
            storedUrl: cleanUrl || uploadedUrl,
            fileNote: cleanUrl
              ? `\n\n[Uploaded CV: ${uploadedUrl} (${file.name}, ${formatFileSize(file.size)})]`
              : '',
          };
        }
      } catch {
        // Storage bucket unavailable — store validated file metadata reference cleanly
      }
    }

    const fallbackFileRef = `cv-attachment://${encodeURIComponent(sanitizedName)}?size=${file.size}`;
    return {
      storedUrl: cleanUrl || fallbackFileRef,
      fileNote: `\n\n[Selected CV Document: ${file.name} (${formatFileSize(file.size)}) — direct file storage is not active on this portal; candidate will provide document upon confirmation]`,
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!role || submitting) return;
    setSubmitError(null);
    setGuardError(null);

    const keys: FieldKey[] = [
      'fullName',
      'email',
      'linkedinUrl',
      'portfolioUrl',
      'resumeFile',
      'coverLetter',
      'consent',
    ];
    const nextErrors: FieldErrors = {};
    for (const key of keys) {
      const err = validateField(key);
      if (err) nextErrors[key] = err;
    }

    setFieldErrors(nextErrors);
    setTouched({
      fullName: true,
      email: true,
      linkedinUrl: true,
      portfolioUrl: true,
      resumeFile: true,
      coverLetter: true,
      consent: true,
    });

    const errorEntries = Object.entries(nextErrors) as [FieldKey, string][];
    if (errorEntries.length > 0) {
      setLiveStatus(
        `There ${errorEntries.length === 1 ? 'is 1 error' : `are ${errorEntries.length} errors`} in your application form.`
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

    const referenceCode = generateReferenceCode('APP');
    setSubmitting(true);
    setLiveStatus('Submitting your application…');

    try {
      const { storedUrl, fileNote } = await resolveResumeReference(
        resumeFile,
        portfolioUrl,
        referenceCode
      );

      const safePortfolioUrl =
        storedUrl && isValidHttpUrl(storedUrl) ? storedUrl : null;

      const finalCoverLetter = `${coverLetter.trim()}${fileNote}\n\n[Application Reference: ${referenceCode} | Data Protection Consent: Confirmed under Ghana Act 843]`;

      const result = await submitPublicForm(
        'career_application',
        {
          career_id: role.id,
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || null,
          linkedin_url: linkedinUrl.trim() || null,
          portfolio_url: safePortfolioUrl,
          cover_letter: finalCoverLetter,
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
              'Your application could not be saved right now. Please retry or email info@tslsustainability.com with your CV.'
          );
          if (result.code !== 'rate_limited') {
            void formGuard.resetChallenge(true);
          }
          window.requestAnimationFrame(() => {
            errorSummaryRef.current?.focus();
          });
        }
        setLiveStatus('Application submission failed. Please review the notice.');
        return;
      }

      setSubmittedRef(referenceCode);
      setSubmittedRoleTitle(role.title);
      setLiveStatus(`Application submitted successfully. Reference number ${referenceCode}.`);
      setFullName('');
      setEmail('');
      setPhone('');
      setLinkedinUrl('');
      setPortfolioUrl('');
      setResumeFile(null);
      setCoverLetter('');
      setConsentAccepted(false);
      setFieldErrors({});
      setTouched({});
      setGuardError(null);
      void formGuard.resetChallenge(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyReference() {
    if (!submittedRef) return;
    try {
      await navigator.clipboard.writeText(submittedRef);
      notify({
        title: 'Reference copied',
        description: `${submittedRef} copied to your clipboard.`,
        tone: 'success',
      });
    } catch {
      // Ignore clipboard failure
    }
  }

  const errorList = Object.entries(fieldErrors) as [FieldKey, string][];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-2xl bg-white p-0"
      {...getClosedByProps(isDirty ? 'none' : 'any')}
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
          {liveStatus}
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-6 py-5 text-white">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.14em] text-emerald-200 uppercase">
              TSL Sustainability Recruitment
            </p>
            <h2 id={headingId} className="mt-1 text-lg font-bold text-white sm:text-xl">
              {submittedRef ? 'Application Confirmed' : `Apply for ${role?.title ?? 'Open Position'}`}
            </h2>
            {role && !submittedRef ? (
              <p className="mt-1 text-xs text-emerald-100">
                {[role.department, role.location, role.employment_type].filter(Boolean).join(' · ')}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Close application form"
            className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {submittedRef ? (
            <div className="py-4 text-center" role="status" aria-live="polite">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-[#024526]">
                <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-xl font-bold text-slate-900">Application Received</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                Your application for <strong className="text-slate-900">{submittedRoleTitle}</strong>{' '}
                has been recorded. Our People and Talent team reviews every submission and contacts
                shortlisted candidates directly.
              </p>

              <div className="mx-auto mt-6 max-w-sm rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] px-4 py-3.5">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                  Application Reference Number
                </p>
                <div className="mt-1 flex items-center justify-center gap-2">
                  <code
                    translate="no"
                    className="font-mono text-base font-bold text-[#024526] tabular-nums"
                  >
                    {submittedRef}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyReference}
                    aria-label="Copy application reference number"
                    className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-lg text-[#0C6460] transition-colors hover:bg-white"
                  >
                    <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mt-7 flex justify-center">
                <Button variant="primary" onClick={onClose}>
                  Return to Careers
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Focusable Error Summary */}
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
                      clearErrorIfValid('fullName', { fullName: val });
                    }}
                    placeholder="Kofi Mensah…"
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
                    Email Address <span className="text-rose-700">*</span>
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
                      clearErrorIfValid('email', { email: val });
                    }}
                    placeholder="name@example.com…"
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
                    placeholder="+233 535 065 476…"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor={linkedinId} className="block text-sm font-semibold text-slate-900">
                    LinkedIn Profile URL
                  </label>
                  <input
                    id={linkedinId}
                    name="linkedin_url"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={linkedinUrl}
                    aria-invalid={Boolean(fieldErrors.linkedinUrl)}
                    aria-describedby={fieldErrors.linkedinUrl ? `${linkedinId}-err` : undefined}
                    onBlur={() => handleBlur('linkedinUrl')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLinkedinUrl(val);
                      clearErrorIfValid('linkedinUrl', { linkedinUrl: val });
                    }}
                    placeholder="https://linkedin.com/in/…"
                    className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
                      fieldErrors.linkedinUrl ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
                    }`}
                  />
                  {fieldErrors.linkedinUrl ? (
                    <p id={`${linkedinId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
                      {fieldErrors.linkedinUrl}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Curriculum Vitae: Shareable Link or File Attachment */}
              <fieldset className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <legend className="px-1 text-xs font-bold tracking-wider text-[#024526] uppercase">
                  Curriculum Vitae / Resume
                </legend>

                <div>
                  <label htmlFor={portfolioId} className="block text-sm font-semibold text-slate-900">
                    CV / Portfolio Link (Recommended)
                  </label>
                  <p id={`${portfolioId}-hint`} className="mt-0.5 text-xs text-slate-600">
                    Provide a link to your CV or portfolio on Google Drive, OneDrive, or your
                    personal website.
                  </p>
                  <input
                    id={portfolioId}
                    name="portfolio_url"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={portfolioUrl}
                    aria-invalid={Boolean(fieldErrors.portfolioUrl)}
                    aria-describedby={
                      fieldErrors.portfolioUrl
                        ? `${portfolioId}-hint ${portfolioId}-err`
                        : `${portfolioId}-hint`
                    }
                    onBlur={() => handleBlur('portfolioUrl')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPortfolioUrl(val);
                      clearErrorIfValid('portfolioUrl', { portfolioUrl: val });
                    }}
                    placeholder="https://drive.google.com/file/…"
                    className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
                      fieldErrors.portfolioUrl ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
                    }`}
                  />
                  {fieldErrors.portfolioUrl ? (
                    <p id={`${portfolioId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
                      {fieldErrors.portfolioUrl}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor={fileId} className="block text-sm font-semibold text-slate-900">
                    Or Attach a CV Document
                  </label>
                  <p id={`${fileId}-hint`} className="mt-0.5 text-xs text-slate-600">
                    Accepted formats: PDF, DOC, or DOCX up to 5&nbsp;MB.
                  </p>

                  <div className="mt-2">
                    <input
                      ref={fileInputRef}
                      id={fileId}
                      name="resume_file"
                      type="file"
                      accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      aria-invalid={Boolean(fieldErrors.resumeFile)}
                      aria-describedby={
                        fieldErrors.resumeFile ? `${fileId}-hint ${fileId}-err` : `${fileId}-hint`
                      }
                      onChange={handleFileChange}
                      className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#EFFDFC] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-[#0C6460] hover:border-[#0C6460]"
                    />
                  </div>

                  {resumeFile ? (
                    <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2 text-[#024526]">
                        <FileText className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate font-semibold">{resumeFile.name}</span>
                        <span className="shrink-0 text-slate-600 tabular-nums">
                          ({formatFileSize(resumeFile.size)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={removeSelectedFile}
                        aria-label="Remove attached CV file"
                        className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-600">
                      <Upload className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      Document type and size are verified in your browser before submission.
                    </p>
                  )}

                  {fieldErrors.resumeFile ? (
                    <p id={`${fileId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
                      {fieldErrors.resumeFile}
                    </p>
                  ) : null}
                </div>
              </fieldset>

              {/* Cover Note */}
              <div>
                <label htmlFor={coverId} className="block text-sm font-semibold text-slate-900">
                  Cover Note and Relevant Experience <span className="text-rose-700">*</span>
                </label>
                <p id={`${coverId}-hint`} className="mt-0.5 text-xs text-slate-600">
                  Include at least 20 characters outlining your experience in sustainability,
                  finance, research, training, or operations.
                </p>
                <textarea
                  id={coverId}
                  name="cover_letter"
                  rows={5}
                  required
                  value={coverLetter}
                  aria-invalid={Boolean(fieldErrors.coverLetter)}
                  aria-describedby={
                    fieldErrors.coverLetter
                      ? `${coverId}-hint ${coverId}-err`
                      : `${coverId}-hint`
                  }
                  onBlur={() => handleBlur('coverLetter')}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCoverLetter(val);
                    clearErrorIfValid('coverLetter', { coverLetter: val });
                  }}
                  placeholder="Outline your experience relevant to this position…"
                  className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-slate-900 ${
                    fieldErrors.coverLetter ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.coverLetter ? (
                  <p id={`${coverId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
                    {fieldErrors.coverLetter}
                  </p>
                ) : null}
              </div>

              {/* Privacy Consent Checkbox (Single Hit Target) */}
              <div>
                <label
                  htmlFor={consentId}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs leading-relaxed ${
                    fieldErrors.consent
                      ? 'border-rose-500 bg-rose-50/50 text-rose-950'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700'
                  }`}
                >
                  <input
                    id={consentId}
                    name="privacy_consent"
                    type="checkbox"
                    required
                    checked={consentAccepted}
                    aria-invalid={Boolean(fieldErrors.consent)}
                    aria-describedby={fieldErrors.consent ? `${consentId}-err` : undefined}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setConsentAccepted(checked);
                      clearErrorIfValid('consent', { consentAccepted: checked });
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-slate-400"
                  />
                  <span>
                    I consent to <span translate="no">TSL Sustainability</span> processing my
                    application details for recruitment evaluation in accordance with the{' '}
                    <Link
                      to="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                    >
                      Privacy Policy
                    </Link>{' '}
                    and the Ghana Data Protection Act, 2012 (Act 843).{' '}
                    <span className="text-rose-700">*</span>
                  </span>
                </label>
                {fieldErrors.consent ? (
                  <p id={`${consentId}-err`} className="mt-1.5 text-xs font-medium text-rose-700">
                    {fieldErrors.consent}
                  </p>
                ) : null}
              </div>

              <PublicFormGuard guard={formGuard} compact error={guardError} />

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <Button variant="secondary" onClick={onClose} disabled={submitting}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={submitting}
                  loadingText="Submitting…"
                  iconLeft={<Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Submit Application
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}

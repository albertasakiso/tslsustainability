import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCms } from '../../context/CmsContext';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import { logAuthEvent } from '../../components/admin/adminUtils';

export function AdminForgotPassword() {
  const { settings } = useCms();
  const brandLogoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;
  const brandName = settings.org_name || 'TSL Sustainability';
  const emailId = useId();
  const errorId = useId();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMessage('Enter a valid staff email address to receive a password reset link.');
      return;
    }

    setSubmitting(true);
    try {
      const origin =
        typeof window !== 'undefined' && window.location.origin
          ? window.location.origin
          : 'https://tslsustainability.com';

      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${origin}/admin/reset-password`,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      await logAuthEvent('password_reset_requested', `Password reset requested for ${trimmed}`, {
        email: trimmed,
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#FAFBF9] flex flex-col justify-center py-12 px-4 safe-area-inset">
      <main className="w-full max-w-md mx-auto space-y-6">
        <Link
          to="/admin"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0C6460] transition-colors rounded px-2 -mx-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          Back to Admin Sign In
        </Link>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="bg-[#024526] px-7 py-6 text-white">
            <div className="flex items-center gap-3 mb-4">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white p-1.5 ring-1 ring-white/20 shrink-0">
                <img
                  src={brandLogoUrl}
                  alt={brandName}
                  width={36}
                  height={36}
                  className="w-full h-full object-contain"
                />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white leading-tight truncate">{brandName}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                  Account Recovery
                </p>
              </div>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Reset Staff Password
            </h1>
            <p className="text-sm text-emerald-100/90 mt-1">
              Enter your registered TSL staff email to receive a one-time recovery link.
            </p>
          </div>

          <div className="p-7">
            {submitted ? (
              <div role="status" className="space-y-4">
                <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-sm">
                  <CheckCircle2
                    className="w-5 h-5 text-[#024526] shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-semibold">Reset instructions dispatched</p>
                    <p className="text-xs text-emerald-900 leading-relaxed">
                      If an active staff account matches{' '}
                      <span className="font-semibold">{email.trim().toLowerCase()}</span>, a recovery
                      link has been sent. Open the link from your inbox to set a new password.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setEmail('');
                    }}
                    className="inline-flex min-h-[44px] items-center px-2 text-xs font-semibold text-slate-600 hover:text-slate-900 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Try another email address
                  </button>
                  <Link
                    to="/admin"
                    className="inline-flex items-center min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Return to Sign In
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
                {errorMessage && (
                  <div
                    id={errorId}
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
                  >
                    <AlertCircle
                      className="w-4 h-4 mt-0.5 shrink-0 text-red-700"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor={emailId}
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Staff Email Address
                  </label>
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(errorMessage)}
                    aria-describedby={errorMessage ? errorId : undefined}
                    placeholder="name@tslsustainability.com"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {submitting ? 'Sending Recovery Link…' : 'Send Password Reset Link'}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

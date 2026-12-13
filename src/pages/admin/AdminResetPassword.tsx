import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCms } from '../../context/CmsContext';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import { evaluatePasswordStrength, logAuthEvent } from '../../components/admin/adminUtils';

export function AdminResetPassword({ mode = 'reset' }: { mode?: 'reset' | 'invite' }) {
  const { settings } = useCms();
  const brandLogoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;
  const brandName = settings.org_name || 'TSL Sustainability';
  const navigate = useNavigate();
  const passwordId = useId();
  const confirmId = useId();
  const rulesId = useId();
  const errorId = useId();

  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    let fallbackTimer: number | null = null;

    const hashOrSearch = `${window.location.hash}${window.location.search}`.toLowerCase();
    const hasPendingRecoveryTokens =
      hashOrSearch.includes('access_token=') ||
      hashOrSearch.includes('code=') ||
      hashOrSearch.includes('token_hash=') ||
      hashOrSearch.includes('type=recovery') ||
      hashOrSearch.includes('type=invite');

    const inspectSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!active) return;
      if (session?.user) {
        setHasRecoverySession(true);
        setUserEmail(session.user.email ?? null);
        setCheckingSession(false);
        return;
      }
      if (hasPendingRecoveryTokens) {
        fallbackTimer = window.setTimeout(() => {
          if (active) setCheckingSession(false);
        }, 2500);
      } else {
        setCheckingSession(false);
      }
    };

    void inspectSession();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (
        event === 'PASSWORD_RECOVERY' ||
        event === 'SIGNED_IN' ||
        Boolean(session?.user)
      ) {
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        setHasRecoverySession(Boolean(session?.user));
        setUserEmail(session?.user?.email ?? null);
        setCheckingSession(false);
      }
    });

    return () => {
      active = false;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
      sub.subscription.unsubscribe();
    };
  }, []);

  const evaluation = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!evaluation.valid) {
      setErrorMessage(
        'Your new password must meet every security requirement listed above before saving.'
      );
      return;
    }

    if (!passwordsMatch) {
      setErrorMessage('The confirmation password does not match. Re-enter both fields identically.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMessage(error.message);
        return;
      }

      await logAuthEvent(
        'password_changed',
        mode === 'invite'
          ? 'Completed staff invitation and configured initial password'
          : 'Completed password reset via recovery link'
      );

      setCompleted(true);
      redirectTimerRef.current = window.setTimeout(() => {
        navigate('/admin', { replace: true });
      }, 1400);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  const heading =
    mode === 'invite' ? 'Accept Staff Invitation' : 'Choose a New Password';
  const subtext =
    mode === 'invite'
      ? 'Set a strong password to activate your TSL Sustainability Admin Console account.'
      : 'Enter a strong password to restore access to your TSL Sustainability staff account.';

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
                  {mode === 'invite' ? 'Staff Onboarding' : 'Password Security'}
                </p>
              </div>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">{heading}</h1>
            <p className="text-sm text-emerald-100/90 mt-1">{subtext}</p>
          </div>

          <div className="p-7">
            {checkingSession ? (
              <p className="text-sm text-slate-600 py-4 text-center">
                Validating recovery link…
              </p>
            ) : completed ? (
              <div role="status" className="space-y-4">
                <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-sm">
                  <CheckCircle2
                    className="w-5 h-5 text-[#024526] shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">Password updated</p>
                    <p className="text-xs text-emerald-900 mt-1">
                      Redirecting you to the TSL Sustainability Admin Console…
                    </p>
                  </div>
                </div>
                <Link
                  to="/admin"
                  className="w-full min-h-[44px] inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors"
                >
                  Open Admin Console
                </Link>
              </div>
            ) : !hasRecoverySession ? (
              <div role="alert" className="space-y-4">
                <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm">
                  <AlertCircle
                    className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-semibold">Recovery link missing or expired</p>
                    <p className="text-xs leading-relaxed">
                      Open this page directly from the link in your invitation or password reset email, or request a new reset email below.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link
                    to="/admin/forgot-password"
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors"
                  >
                    Request New Reset Link
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
                {userEmail && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    Updating password for <strong className="text-slate-900">{userEmail}</strong>
                  </p>
                )}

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

                {/* Password policy hints ABOVE input per Modern Web Guidance */}
                <div
                  id={rulesId}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Password requirements</span>
                    <span
                      className={`font-semibold ${
                        evaluation.valid ? 'text-[#024526]' : 'text-slate-600'
                      }`}
                    >
                      {password ? evaluation.strengthLabel : 'Required'}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((step) => (
                      <div
                        key={step}
                        className={`h-1.5 rounded-full transition-colors ${
                          evaluation.score >= step
                            ? evaluation.valid
                              ? 'bg-[#0C6460]'
                              : 'bg-[#B45309]'
                            : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <ul role="list" className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs pt-0.5">
                    {evaluation.rules.map((rule) => (
                      <li
                        key={rule.key}
                        className={`flex items-center gap-1.5 ${
                          rule.met ? 'text-[#024526] font-medium' : 'text-slate-600'
                        }`}
                      >
                        {rule.met ? (
                          <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <X className="w-3.5 h-3.5 shrink-0 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        <span>{rule.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <label
                    htmlFor={passwordId}
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id={passwordId}
                      name="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-describedby={rulesId}
                      aria-invalid={Boolean(errorMessage) && !evaluation.valid}
                      placeholder="Create a strong password…"
                      className="w-full min-h-[44px] pl-3.5 pr-12 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={confirmId}
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id={confirmId}
                    name="confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    aria-invalid={confirmPassword.length > 0 && !passwordsMatch}
                    placeholder="Re-enter your new password…"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  {confirmPassword.length > 0 && !passwordsMatch && (
                    <p className="text-xs text-red-700 mt-1">Passwords do not match yet.</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <KeyRound className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {submitting ? 'Updating Password…' : 'Save New Password'}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

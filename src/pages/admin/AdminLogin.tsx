import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { useCms } from '../../context/CmsContext';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import {
  ADMIN_ROLES,
  ROLE_LABELS,
  isAdminRole,
  logAuthEvent,
} from '../../components/admin/adminUtils';

interface AdminLoginProps {
  externalError?: string | null;
  unauthorizedUser?: { email: string; role: string } | null;
  onSignOutUnauthorized?: () => Promise<void>;
  onAuthDenied?: (message: string) => void;
  onClearExternalError?: () => void;
  mfaChallengeRequired?: boolean;
  onMfaVerified?: () => Promise<void> | void;
  onCancelMfa?: () => Promise<void>;
}

export function AdminLogin({
  externalError,
  unauthorizedUser,
  onSignOutUnauthorized,
  onAuthDenied,
  onClearExternalError,
  mfaChallengeRequired = false,
  onMfaVerified,
  onCancelMfa,
}: AdminLoginProps) {
  const { settings } = useCms();
  const brandLogoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;
  const brandName = settings.org_name || 'TSL Sustainability';
  const emailId = useId();
  const passwordId = useId();
  const totpId = useId();
  const errorId = useId();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // TOTP 2FA verification step state
  const [mfaStep, setMfaStep] = useState(mfaChallengeRequired);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [verifyingMfa, setVerifyingMfa] = useState(false);
  const [pendingRole, setPendingRole] = useState<string | null>(null);

  useEffect(() => {
    if (!mfaChallengeRequired) return;
    setMfaStep(true);
    let active = true;
    void (async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      const verified = (data?.totp ?? []).find((f) => f.status === 'verified');
      if (verified) {
        setMfaFactorId(verified.id);
      } else {
        setErrorMessage(
          'No verified authenticator app factor was found for this account. Sign out and try again.'
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [mfaChallengeRequired]);

  const displayedError = errorMessage || externalError;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    onClearExternalError?.();

    const trimmedEmail = email.trim().toLowerCase();
    if (!isSupabaseConfigured) {
      setErrorMessage(
        'Supabase environment variables are missing in this deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) in Netlify/Vercel Environment Variables and redeploy.'
      );
      return;
    }
    if (!trimmedEmail || !password) {
      setErrorMessage('Enter both your staff email address and password to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data.user) {
        setErrorMessage(
          error?.message ||
            'Sign-in failed. Verify your email address and password, then try again.'
        );
        return;
      }

      const { data: profile, error: profErr } = await supabase
        .from('user_profiles')
        .select('role, is_active')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profErr) {
        const msg = `Unable to verify staff role permissions: ${profErr.message}`;
        onAuthDenied?.(msg);
        setErrorMessage(msg);
        await supabase.auth.signOut();
        return;
      }

      if (!profile || !profile.is_active || !isAdminRole(profile.role)) {
        const roleLabel = profile?.role
          ? ROLE_LABELS[profile.role] ?? profile.role
          : 'Unassigned';
        const msg = !profile?.is_active && profile
          ? `Your account (${trimmedEmail}) has been deactivated. Contact a Super Administrator for assistance.`
          : `Access denied for role "${roleLabel}". An active staff account (${ADMIN_ROLES.map((r) => ROLE_LABELS[r]).join(', ')}) is required.`;
        onAuthDenied?.(msg);
        setErrorMessage(msg);
        await supabase.auth.signOut();
        return;
      }

      // Check whether this account requires TOTP 2FA verification (AAL2)
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.nextLevel === 'aal2' && aalData?.currentLevel !== 'aal2') {
        const { data: factorsData, error: factorsErr } = await supabase.auth.mfa.listFactors();
        const verifiedTotp = (factorsData?.totp ?? []).find((f) => f.status === 'verified');
        if (factorsErr || !verifiedTotp) {
          setErrorMessage(
            factorsErr?.message ||
              'Two-factor authentication is required, but no verified authenticator factor could be loaded.'
          );
          return;
        }
        setPendingRole(profile.role);
        setMfaFactorId(verifiedTotp.id);
        setMfaCode('');
        setMfaStep(true);
        return;
      }

      await logAuthEvent('sign_in', `Signed in to TSL Admin Console (${profile.role})`, {
        role: profile.role,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unexpected authentication error.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (verifyingMfa) return;
    setErrorMessage(null);
    onClearExternalError?.();

    const cleanedCode = mfaCode.replace(/\D+/g, '').trim();
    if (cleanedCode.length !== 6) {
      setErrorMessage('Enter the 6-digit verification code from your authenticator app.');
      return;
    }

    setVerifyingMfa(true);
    try {
      let factorId = mfaFactorId;
      if (!factorId) {
        const { data: factorsData } = await supabase.auth.mfa.listFactors();
        factorId = (factorsData?.totp ?? []).find((f) => f.status === 'verified')?.id ?? null;
        if (factorId) setMfaFactorId(factorId);
      }

      if (!factorId) {
        setErrorMessage('Authenticator factor unavailable. Sign out and sign in again.');
        return;
      }

      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: cleanedCode,
      });

      if (error) {
        setErrorMessage(
          error.message || 'Invalid verification code. Check your authenticator app and try again.'
        );
        return;
      }

      await logAuthEvent(
        'sign_in',
        `Signed in to TSL Admin Console with TOTP 2FA${pendingRole ? ` (${pendingRole})` : ''}`,
        { mfa: 'totp', aal: 'aal2', ...(pendingRole ? { role: pendingRole } : {}) }
      );
      setMfaCode('');
      setMfaStep(false);
      await onMfaVerified?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to verify two-factor authentication code.'
      );
    } finally {
      setVerifyingMfa(false);
    }
  };

  const handleAbortMfa = async () => {
    setErrorMessage(null);
    setMfaCode('');
    setMfaStep(false);
    setMfaFactorId(null);
    if (onCancelMfa) {
      await onCancelMfa();
    } else {
      await supabase.auth.signOut();
    }
  };

  return (
    <div className="min-h-dvh bg-[#FAFBF9] flex flex-col lg:flex-row safe-area-inset">
      {/* Left Institutional Panel */}
      <div className="lg:w-[44%] bg-[#024526] text-white px-8 py-10 lg:px-14 lg:py-16 flex flex-col justify-between relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #EFFDFC 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 space-y-6">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 text-xs font-semibold text-emerald-100 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded px-2 -mx-2"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Return to TSL Sustainability Website
          </Link>

          <div className="flex items-center gap-3 pt-4">
            <img
              src={brandLogoUrl}
              alt={brandName}
              width={48}
              height={48}
              className="w-12 h-12 rounded-xl object-contain bg-white p-1.5 shrink-0"
            />
            <div>
              <p className="text-lg font-bold tracking-tight text-white leading-tight">
                {brandName}
              </p>
              <p className="text-xs text-emerald-200 font-medium">
                Advisory &amp; TSL Academy Console
              </p>
            </div>
          </div>

          <div className="pt-6 space-y-3 max-w-md">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold uppercase tracking-wider text-emerald-100">
              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Role-Based Operations Console
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white leading-tight">
              Institutional platform administration.
            </h1>
            <p className="text-sm text-emerald-100/90 leading-relaxed">
              Manage live CMS content, advisory services, TSL Academy cohorts, delegate registrations, QR check-in badges, accredited certificates, and payment or messaging gateways from a single audited workspace.
            </p>
          </div>
        </div>

        <div className="relative z-10 pt-10 mt-10 border-t border-white/15 text-xs text-emerald-100/80 space-y-1">
          <p className="font-semibold text-white">Security &amp; Governance Notice</p>
          <p>
            Access permissions are enforced by PostgreSQL Row-Level Security. Sign-in events, role updates, and configuration changes are logged in the administrative audit trail.
          </p>
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-7 sm:p-9 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0C6460]">
              {mfaStep ? 'Two-Factor Verification' : 'Staff Authentication'}
            </p>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight mt-1">
              {mfaStep ? 'Authenticator App Verification' : 'Sign in to Admin Console'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {mfaStep
                ? 'Enter the 6-digit TOTP code generated by your authenticator app to complete sign-in.'
                : 'Use your authorized TSL Sustainability staff email and password.'}
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1.5"
            >
              <p className="font-semibold text-sm">Supabase Connection Not Configured</p>
              <p className="leading-relaxed">
                This deployment was built without public Supabase environment variables. Set{' '}
                <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">VITE_SUPABASE_URL</code>{' '}
                and{' '}
                <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">
                  VITE_SUPABASE_PUBLISHABLE_KEY
                </code>{' '}
                (or the <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">NEXT_PUBLIC_*</code>{' '}
                equivalents) in your hosting dashboard, then trigger a fresh deploy.
              </p>
            </div>
          )}

          {unauthorizedUser && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm space-y-2.5"
            >
              <p className="font-semibold">Account lacks Admin Console privileges</p>
              <p className="text-xs leading-relaxed">
                You are signed in as <span className="font-semibold">{unauthorizedUser.email}</span>{' '}
                (role: <span className="font-semibold">{unauthorizedUser.role}</span>). Sign out to
                switch to an authorized staff account.
              </p>
              {onSignOutUnauthorized && (
                <button
                  type="button"
                  onClick={() => void onSignOutUnauthorized()}
                  className="inline-flex items-center min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
                >
                  Sign Out Current Account
                </button>
              )}
            </div>
          )}

          {displayedError && (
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
              <span>{displayedError}</span>
            </div>
          )}

          {mfaStep ? (
            <form onSubmit={(e) => void handleVerifyMfa(e)} noValidate className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#EFFDFC] border border-[#0C6460]/25 text-xs text-[#024526] flex items-start gap-2.5">
                <KeyRound
                  className="w-4 h-4 text-[#0C6460] shrink-0 mt-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  Open Google Authenticator, Microsoft Authenticator, Authy, or 1Password and enter the current 6-digit security code for TSL Admin.
                </span>
              </div>

              <div>
                <label
                  htmlFor={totpId}
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  6-Digit Authenticator Code
                </label>
                <input
                  id={totpId}
                  name="totp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  aria-invalid={Boolean(displayedError)}
                  aria-describedby={displayedError ? errorId : undefined}
                  placeholder="000000"
                  className="w-full min-h-[48px] px-4 py-2.5 text-center font-mono text-xl font-bold tracking-[0.4em] bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <button
                type="submit"
                disabled={verifyingMfa || mfaCode.length !== 6}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg shadow-xs transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <ShieldCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {verifyingMfa ? 'Verifying Code…' : 'Verify & Enter Console'}
              </button>

              <button
                type="button"
                disabled={verifyingMfa}
                onClick={() => void handleAbortMfa()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Sign Out &amp; Use Another Account
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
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
                aria-invalid={Boolean(displayedError)}
                aria-describedby={displayedError ? errorId : undefined}
                placeholder="admin@tslsustainability.com"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor={passwordId} className="block text-sm font-semibold text-slate-800">
                  Password
                </label>
                <Link
                  to="/admin/forgot-password"
                  className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#0C6460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded px-2 -mr-2"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id={passwordId}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(displayedError)}
                  placeholder="Enter your password…"
                  className="w-full min-h-[44px] pl-3.5 pr-12 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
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

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg shadow-xs transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <Lock className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {submitting ? 'Signing In…' : 'Sign In to Console'}
            </button>
          </form>
          )}
        </div>
      </main>
    </div>
  );
}

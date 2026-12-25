import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Save,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { TableRow } from '../../../lib/database.types';
import { useAdmin } from '../../../components/admin/AdminContext';
import { ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
} from '../../../components/admin/AdminPrimitives';
import {
  ROLE_LABELS,
  evaluatePasswordStrength,
  formatDate,
  logAudit,
  logAuthEvent,
} from '../../../components/admin/adminUtils';

type AuditRow = TableRow<'audit_logs'>;

interface VerifiedTotpFactor {
  id: string;
  friendly_name?: string;
  created_at?: string;
  status: string;
}

interface PendingTotpEnrollment {
  factorId: string;
  qrSrc: string;
  secret: string;
}

function toQrImageSrc(rawQr: string): string {
  const trimmed = rawQr.trim();
  if (trimmed.startsWith('data:')) return trimmed;
  if (trimmed.startsWith('<svg')) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function MyAccountManager() {
  const { actor, permissions, notify, refreshProfile } = useAdmin();
  const fid = useId();

  // Personal Profile State
  const [fullName, setFullName] = useState(actor.full_name);
  const [jobTitle, setJobTitle] = useState(actor.job_title ?? '');
  const [department, setDepartment] = useState(actor.department ?? '');
  const [phone, setPhone] = useState(actor.phone ?? '');
  const [organization, setOrganization] = useState(actor.organization ?? 'TSL Sustainability');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change Password State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Activity & Global Sign Out
  const [recentActivity, setRecentActivity] = useState<AuditRow[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [signOutAllOpen, setSignOutAllOpen] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  // Two-Factor Authentication (TOTP 2FA) State
  const [mfaLoading, setMfaLoading] = useState(true);
  const [verifiedFactors, setVerifiedFactors] = useState<VerifiedTotpFactor[]>([]);
  const [currentAal, setCurrentAal] = useState<string | null>(null);
  const [enrollData, setEnrollData] = useState<PendingTotpEnrollment | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [unenrollTarget, setUnenrollTarget] = useState<VerifiedTotpFactor | null>(null);

  useEffect(() => {
    setFullName(actor.full_name);
    setJobTitle(actor.job_title ?? '');
    setDepartment(actor.department ?? '');
    setPhone(actor.phone ?? '');
    setOrganization(actor.organization ?? 'TSL Sustainability');
  }, [actor]);

  const loadPersonalActivity = useCallback(async () => {
    setLoadingActivity(true);
    const { data } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('actor_id', actor.id)
      .order('created_at', { ascending: false })
      .limit(15);
    setRecentActivity(data ?? []);
    setLoadingActivity(false);
  }, [actor.id]);

  useEffect(() => {
    void loadPersonalActivity();
  }, [loadPersonalActivity]);

  const loadMfaStatus = useCallback(async () => {
    setMfaLoading(true);
    try {
      const [factorsRes, aalRes] = await Promise.all([
        supabase.auth.mfa.listFactors(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);
      const verified = (factorsRes.data?.totp ?? []).filter(
        (f) => f.status === 'verified'
      ) as VerifiedTotpFactor[];
      setVerifiedFactors(verified);
      setCurrentAal(aalRes.data?.currentLevel ?? null);
    } catch {
      setVerifiedFactors([]);
    } finally {
      setMfaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMfaStatus();
  }, [loadMfaStatus]);

  const handleStartMfaEnroll = async () => {
    setMfaError(null);
    setMfaBusy(true);
    try {
      // Remove any leftover unverified TOTP factors so enrollment never collides
      const { data: existing } = await supabase.auth.mfa.listFactors();
      const unverified = (existing?.totp ?? []).filter((f) => f.status !== 'verified');
      for (const stale of unverified) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id });
      }

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'TSL Admin Authenticator',
      });
      if (error || !data?.totp) {
        setMfaError(error?.message || 'Unable to start authenticator enrollment.');
        return;
      }

      setEnrollData({
        factorId: data.id,
        qrSrc: toQrImageSrc(data.totp.qr_code),
        secret: data.totp.secret,
      });
      setTotpCode('');
      setCopiedSecret(false);
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Unable to initialize 2FA setup.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyMfaEnrollment = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollData) return;
    setMfaError(null);
    const cleaned = totpCode.replace(/\D+/g, '').trim();
    if (cleaned.length !== 6) {
      setMfaError('Enter the 6-digit code displayed in your authenticator app.');
      return;
    }

    setMfaBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrollData.factorId,
        code: cleaned,
      });
      if (error) {
        setMfaError(error.message || 'Verification code invalid. Confirm your device clock and retry.');
        return;
      }

      await supabase
        .from('user_profiles')
        .update({ mfa_enrolled: true })
        .eq('id', actor.id);

      await logAudit(actor, {
        action: 'mfa.enrolled',
        entityType: 'user_profiles',
        entityId: actor.id,
        summary: 'Enrolled Authenticator App (TOTP 2FA) on staff account',
      });

      setEnrollData(null);
      setTotpCode('');
      await Promise.all([loadMfaStatus(), refreshProfile(), loadPersonalActivity()]);
      notify('success', 'Two-Factor Authentication (TOTP 2FA) is now active on your account.');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Unable to verify TOTP code.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleCancelMfaEnroll = async () => {
    if (enrollData) {
      try {
        await supabase.auth.mfa.unenroll({ factorId: enrollData.factorId });
      } catch {
        // Ignore cleanup failure
      }
    }
    setEnrollData(null);
    setTotpCode('');
    setMfaError(null);
  };

  const handleConfirmUnenrollMfa = async () => {
    if (!unenrollTarget) return;
    setMfaBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: unenrollTarget.id });
      if (error) throw error;

      const { data: remaining } = await supabase.auth.mfa.listFactors();
      const stillEnrolled = (remaining?.totp ?? []).some((f) => f.status === 'verified');

      await supabase
        .from('user_profiles')
        .update({ mfa_enrolled: stillEnrolled })
        .eq('id', actor.id);

      await logAudit(actor, {
        action: 'mfa.unenrolled',
        entityType: 'user_profiles',
        entityId: actor.id,
        summary: 'Disabled Authenticator App (TOTP 2FA) factor',
      });

      setUnenrollTarget(null);
      await Promise.all([loadMfaStatus(), refreshProfile(), loadPersonalActivity()]);
      notify('success', 'Two-Factor Authentication has been disabled on your account.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to disable 2FA.');
    } finally {
      setMfaBusy(false);
    }
  };

  const evaluation = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      notify('error', 'Full name cannot be empty.');
      return;
    }

    setSavingProfile(true);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({
          full_name: fullName.trim(),
          job_title: jobTitle.trim() || null,
          department: department.trim() || null,
          phone: phone.trim() || null,
          organization: organization.trim() || null,
        })
        .eq('id', actor.id);

      if (error) throw error;

      await logAudit(actor, {
        action: 'user_profile.self_update',
        entityType: 'user_profiles',
        entityId: actor.id,
        summary: `Updated own staff profile (${fullName.trim()})`,
      });

      await refreshProfile();
      notify('success', 'Your staff profile has been updated.');
      await loadPersonalActivity();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError('Enter your current password to verify your identity.');
      return;
    }
    if (!evaluation.valid) {
      setPasswordError('New password must satisfy all five security requirements.');
      return;
    }
    if (!passwordsMatch) {
      setPasswordError('Confirmation password does not match your new password.');
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordError('Choose a new password that differs from your current password.');
      return;
    }

    setSavingPassword(true);
    try {
      // Re-authenticate with current password first
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: actor.email,
        password: currentPassword,
      });

      if (verifyErr) {
        setPasswordError('Current password is incorrect. Verify it and try again.');
        return;
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        setPasswordError(updateErr.message);
        return;
      }

      // RPC logs password_changed AND clears must_change_password
      await logAuthEvent('password_changed', 'Staff member updated own password via My Account');
      await refreshProfile();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('success', 'Your password has been changed and recorded in the audit trail.');
      await loadPersonalActivity();
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOutAllDevices = async () => {
    setSigningOutAll(true);
    try {
      await logAudit(actor, {
        action: 'sign_out_all_devices',
        entityType: 'user_profiles',
        entityId: actor.id,
        summary: 'Signed out from all active browser sessions',
      });
      await supabase.auth.signOut({ scope: 'global' });
    } finally {
      setSigningOutAll(false);
      setSignOutAllOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'My Account & Security' },
        ]}
        title="My Account & Security"
        description="Maintain your staff profile details, update your password, review assigned permissions, and manage active sessions."
        badge={<AdminStatusPill label={ROLE_LABELS[actor.role]} tone="teal" dot />}
      />

      {actor.must_change_password && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3"
        >
          <AlertTriangle
            className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="text-sm">
            <p className="font-semibold">Password update required</p>
            <p className="text-xs text-amber-900 mt-0.5">
              An administrator requires you to replace your temporary or current password before continuing normal operations. Complete the Change Password form below.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Profile Form */}
        <div className="xl:col-span-6 space-y-6">
          <AdminSectionCard
            title="Staff Profile"
            description="Your details appear on audit records and internal staff assignments."
            icon={<User className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              <div>
                <label htmlFor={`${fid}-email`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Email Address (Managed by Super Admin)
                </label>
                <input
                  id={`${fid}-email`}
                  type="email"
                  value={actor.email}
                  disabled
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${fid}-name`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id={`${fid}-name`}
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-phone`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    id={`${fid}-phone`}
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+233…"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-title`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Job Title
                  </label>
                  <input
                    id={`${fid}-title`}
                    type="text"
                    autoComplete="organization-title"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Sustainability Advisory Lead…"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-dept`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Department
                  </label>
                  <input
                    id={`${fid}-dept`}
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="ESG Advisory / TSL Academy…"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${fid}-org`} className="block text-xs font-semibold text-slate-700 mb-1">
                  Organization
                </label>
                <input
                  id={`${fid}-org`}
                  type="text"
                  autoComplete="organization"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <span className="text-xs text-slate-600 tabular-nums">
                  Last sign-in: {formatDate(actor.last_sign_in_at, true)}
                </span>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors shrink-0 whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {savingProfile ? 'Saving…' : 'Save Profile'}
                </button>
              </div>
            </form>
          </AdminSectionCard>

          {/* Active Role & Permissions */}
          <AdminSectionCard
            title="Role & Granted Permissions"
            description="Permissions granted to your account by the PostgreSQL RBAC policy table."
            icon={<Shield className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Assigned Role
                </span>
                <AdminStatusPill label={ROLE_LABELS[actor.role]} tone="forest" />
              </div>

              {permissions.length === 0 ? (
                <p className="text-xs text-slate-600">
                  No granular permission keys loaded for this role.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {permissions.map((perm) => (
                    <span
                      key={perm}
                      translate="no"
                      className="px-2.5 py-1 text-xs font-mono font-medium rounded-md bg-slate-100 text-slate-800 border border-slate-200"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </AdminSectionCard>
        </div>

        {/* Self-Service 2FA, Password & Sessions */}
        <div className="xl:col-span-6 space-y-6">
          {/* Two-Factor Authentication (TOTP) Card */}
          <AdminSectionCard
            title="Two-Factor Authentication (Authenticator App / TOTP)"
            description="Protect your TSL Admin Console sign-in with a time-based 6-digit code from Google Authenticator, Microsoft Authenticator, Authy, or 1Password."
            icon={<Smartphone className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <AdminStatusPill
                label={
                  mfaLoading
                    ? 'Checking…'
                    : verifiedFactors.length > 0
                      ? currentAal === 'aal2'
                        ? '2FA Active (AAL2)'
                        : '2FA Enrolled'
                      : 'Not Enrolled'
                }
                tone={verifiedFactors.length > 0 ? 'emerald' : 'slate'}
                dot={verifiedFactors.length > 0}
              />
            }
          >
            <div className="space-y-4">
              {mfaError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs"
                >
                  {mfaError}
                </div>
              )}

              {verifiedFactors.length > 0 ? (
                <div className="space-y-3">
                  {verifiedFactors.map((factor) => (
                    <div
                      key={factor.id}
                      className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ShieldCheck
                          className="w-5 h-5 text-emerald-700 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-emerald-950 truncate">
                            {factor.friendly_name || 'TSL Admin Authenticator'}
                          </p>
                          <p className="text-xs text-emerald-800">
                            Active TOTP authenticator
                            {factor.created_at ? ` · Added ${formatDate(factor.created_at)}` : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={mfaBusy}
                        onClick={() => setUnenrollTarget(factor)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Disable 2FA
                      </button>
                    </div>
                  ))}
                </div>
              ) : enrollData ? (
                <form
                  onSubmit={(e) => void handleVerifyMfaEnrollment(e)}
                  className="space-y-4 p-4 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 shrink-0">
                      <img
                        src={enrollData.qrSrc}
                        alt="Scan this QR code with your authenticator app"
                        width={168}
                        height={168}
                        className="w-42 h-42 object-contain"
                      />
                    </div>
                    <div className="space-y-2 text-xs text-slate-700 flex-1 min-w-0">
                      <p className="font-bold text-sm text-slate-900">
                        Step 1: Scan QR Code or Enter Setup Key
                      </p>
                      <p className="leading-relaxed">
                        Scan the QR code in your authenticator app. If your camera cannot scan it, copy the manual setup secret below:
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <code
                          translate="no"
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-mono text-xs font-bold text-slate-900 break-all"
                        >
                          {enrollData.secret}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(enrollData.secret);
                            setCopiedSecret(true);
                            notify('success', 'Setup secret copied to clipboard.');
                          }}
                          className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                        >
                          {copiedSecret ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={2} aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          )}
                          {copiedSecret ? 'Copied' : 'Copy Secret'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <label
                      htmlFor={`${fid}-totp-verify`}
                      className="block text-xs font-semibold text-slate-800"
                    >
                      Step 2: Enter the 6-Digit Verification Code from Your App
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id={`${fid}-totp-verify`}
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="w-44 min-h-[44px] px-3.5 py-2 text-center font-mono text-base font-bold tracking-[0.3em] bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                      <button
                        type="submit"
                        disabled={mfaBusy || totpCode.length !== 6}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
                      >
                        <ShieldCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        {mfaBusy ? 'Verifying…' : 'Verify & Activate 2FA'}
                      </button>
                      <button
                        type="button"
                        disabled={mfaBusy}
                        onClick={() => void handleCancelMfaEnroll()}
                        className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-xs text-slate-600 leading-relaxed max-w-md">
                    Add a second verification step at sign-in. Strongly recommended for Super Administrators, Finance Officers, and Event Coordinators.
                  </p>
                  <button
                    type="button"
                    disabled={mfaBusy || mfaLoading}
                    onClick={() => void handleStartMfaEnroll()}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Smartphone className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {mfaBusy ? 'Preparing QR…' : 'Enroll Authenticator App (2FA)'}
                  </button>
                </div>
              )}
            </div>
          </AdminSectionCard>

          <AdminSectionCard
            title="Change Password"
            description="Verify your current password and choose a strong replacement."
            icon={<KeyRound className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <form onSubmit={(e) => void handleChangePassword(e)} noValidate className="space-y-4">
              {passwordError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
                >
                  {passwordError}
                </div>
              )}

              <div>
                <label htmlFor={`${fid}-curpw`} className="block text-xs font-semibold text-slate-700 mb-1">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    id={`${fid}-curpw`}
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter your current password…"
                    className="w-full min-h-[44px] pl-3.5 pr-12 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                    className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {showPasswords ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Password policy rules above new password input */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">New password strength</span>
                  <span className={evaluation.valid ? 'font-semibold text-[#024526]' : 'text-slate-600'}>
                    {newPassword ? evaluation.strengthLabel : 'Enter a password'}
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
                <ul role="list" className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs">
                  {evaluation.rules.map((r) => (
                    <li
                      key={r.key}
                      className={`flex items-center gap-1.5 ${
                        r.met ? 'text-[#024526] font-medium' : 'text-slate-600'
                      }`}
                    >
                      {r.met ? (
                        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <X className="w-3.5 h-3.5 shrink-0 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{r.label}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${fid}-newpw`} className="block text-xs font-semibold text-slate-700 mb-1">
                    New Password
                  </label>
                  <input
                    id={`${fid}-newpw`}
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password…"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-confpw`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    id={`${fid}-confpw`}
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password…"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSignOutAllOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                >
                  <LogOut className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Sign Out All Devices
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <KeyRound className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {savingPassword ? 'Updating…' : 'Update Password'}
                </button>
              </div>
            </form>
          </AdminSectionCard>

          {/* Recent Personal Activity */}
          <AdminSectionCard
            title="Recent Account Activity"
            description="Your latest recorded actions in the administrative audit trail."
            icon={<Activity className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            padding="none"
          >
            {loadingActivity ? (
              <p className="p-5 text-sm text-slate-600">Loading activity…</p>
            ) : recentActivity.length === 0 ? (
              <AdminEmptyState
                title="No personal audit records visible"
                description="Audit history visibility depends on your role permissions, or no recent actions have been recorded yet."
              />
            ) : (
              <ul role="list" className="divide-y divide-slate-100">
                {recentActivity.map((log) => (
                  <li
                    key={log.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <span
                        translate="no"
                        className="inline-block px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-slate-100 text-slate-800 mr-2"
                      >
                        {log.action}
                      </span>
                      <span className="text-slate-800">{log.summary || log.entity_type}</span>
                    </div>
                    <span className="text-xs text-slate-600 tabular-nums shrink-0">
                      {formatDate(log.created_at, true)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </AdminSectionCard>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(unenrollTarget)}
        onClose={() => setUnenrollTarget(null)}
        onConfirm={handleConfirmUnenrollMfa}
        busy={mfaBusy}
        variant="danger"
        title="Disable Two-Factor Authentication"
        message="Remove this authenticator app factor from your staff account? Your next sign-in will rely solely on your password unless role policy requires 2FA."
        confirmLabel="Disable 2FA"
      />

      <ConfirmDialog
        open={signOutAllOpen}
        onClose={() => setSignOutAllOpen(false)}
        onConfirm={handleSignOutAllDevices}
        busy={signingOutAll}
        variant="warning"
        title="Sign Out All Devices"
        message="This revokes your active sessions across every browser and device immediately, including this console window. Continue?"
        confirmLabel="Sign Out Everywhere"
      />
    </div>
  );
}

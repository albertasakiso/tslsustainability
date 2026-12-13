import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Save,
  Shield,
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

        {/* Self-Service Password & Sessions */}
        <div className="xl:col-span-6 space-y-6">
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

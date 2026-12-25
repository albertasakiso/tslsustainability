import { Fragment, useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { TableRow, UserRole } from '../../../lib/database.types';
import { useAdmin, useAdminSearchParams } from '../../../components/admin/AdminContext';
import { AdminDataTable, type BulkAction, type TableColumn } from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
} from '../../../components/admin/AdminPrimitives';
import {
  ADMIN_ROLES,
  callAdminApi,
  formatDate,
  formatNumber,
  logAudit,
  ROLE_BADGE_CLASSES,
  ROLE_LABELS,
} from '../../../components/admin/adminUtils';

type UserRow = TableRow<'user_profiles'>;
type RoleRow = TableRow<'roles'>;
type RolePermRow = TableRow<'role_permissions'>;

const ALL_ROLES: readonly UserRole[] = [
  'super_admin',
  'admin',
  'content_manager',
  'event_coordinator',
  'finance_officer',
  'marketing_officer',
  'viewer',
  'member',
] as const;

interface BulkResultItem {
  user_id: string;
  ok: boolean;
  message: string;
}

export function UsersManagementManager() {
  const { actor, hasPermission, isSuperAdmin, notify, refreshProfile } = useAdmin();
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const activeTab = searchParams.get('tab') === 'roles' ? 'roles' : 'users';
  const fid = useId();

  const canManageUsers = isSuperAdmin || hasPermission('users.manage');

  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [rolePerms, setRolePerms] = useState<RolePermRow[]>([]);

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    full_name: '',
    email: '',
    role: 'content_manager' as UserRole,
    job_title: '',
    department: '',
    phone: '',
    organization: 'TSL Sustainability',
  });

  // Create with temp password modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'content_manager' as UserRole,
    job_title: '',
    department: '',
    phone: '',
    organization: 'TSL Sustainability',
    must_change_password: true,
  });
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    full_name: string;
    role: string;
    temporary_password?: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Edit user modal
  const [editTarget, setEditTarget] = useState<UserRow | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: '',
    job_title: '',
    department: '',
    phone: '',
    organization: '',
    role: 'member' as UserRole,
    is_active: true,
  });

  // Deactivate / Hard Delete / Recovery link dialogs
  const [deactivateTarget, setDeactivateTarget] = useState<UserRow | null>(null);
  const [deactivateReason, setDeactivateReason] = useState('');
  const [hardDeleteTarget, setHardDeleteTarget] = useState<UserRow | null>(null);
  const [hardDeleteInput, setHardDeleteInput] = useState('');
  const [recoveryInfo, setRecoveryInfo] = useState<{ email: string; link: string } | null>(null);

  // Bulk Change Role & Bulk Deactivate modals + Bulk results summary
  const [bulkRoleRows, setBulkRoleRows] = useState<UserRow[] | null>(null);
  const [bulkRoleClear, setBulkRoleClear] = useState<(() => void) | null>(null);
  const [bulkTargetRole, setBulkTargetRole] = useState<UserRole>('viewer');

  const [bulkDeactivateRows, setBulkDeactivateRows] = useState<UserRow[] | null>(null);
  const [bulkDeactivateClear, setBulkDeactivateClear] = useState<(() => void) | null>(null);
  const [bulkDeactivateReason, setBulkDeactivateReason] = useState('');

  const [bulkSummary, setBulkSummary] = useState<{
    operation: string;
    succeeded: number;
    failed: number;
    results: BulkResultItem[];
  } | null>(null);

  // Interactive Role Management & Assignment (Super Admin)
  const [editRoleTarget, setEditRoleTarget] = useState<RoleRow | null>(null);
  const [editRoleForm, setEditRoleForm] = useState({
    display_name: '',
    description: '',
    is_staff: true,
    rank: 10,
  });
  const [assignRoleTarget, setAssignRoleTarget] = useState<RoleRow | null>(null);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignFilter, setAssignFilter] = useState<'all' | 'unassigned' | 'assigned'>('all');
  const [assignSelectedIds, setAssignSelectedIds] = useState<Set<string>>(() => new Set());
  const [draftPerms, setDraftPerms] = useState<Record<string, string[]>>({});
  const [savingPerms, setSavingPerms] = useState(false);

  // Super-Admin 2FA Enforcement by Role (site_settings.mfa_required_roles)
  const [siteSettingsId, setSiteSettingsId] = useState<string | null>(null);
  const [mfaRequiredRoles, setMfaRequiredRoles] = useState<UserRole[]>([]);
  const [savingMfaPolicy, setSavingMfaPolicy] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  const assignableRoles = useMemo(
    () => (isSuperAdmin ? ALL_ROLES : ALL_ROLES.filter((r) => r !== 'super_admin')),
    [isSuperAdmin]
  );

  const roleLabelMap = useMemo(() => {
    const map = new Map<UserRole, string>(ALL_ROLES.map((r) => [r, ROLE_LABELS[r]]));
    for (const r of roles) {
      map.set(r.role, r.display_name);
    }
    return map;
  }, [roles]);

  const getRoleLabel = useCallback(
    (role: UserRole) => roleLabelMap.get(role) ?? ROLE_LABELS[role],
    [roleLabelMap]
  );

  const rankBounds = useMemo(() => {
    const superRole = roles.find((r) => r.role === 'super_admin');
    const superRank = Number(superRole?.rank ?? 100);
    const maxOtherRank = roles
      .filter((r) => r.role !== 'super_admin')
      .reduce((max, r) => Math.max(max, Number(r.rank ?? 0)), 0);
    return { superRank, maxOtherRank };
  }, [roles]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [apiList, rolesRes, permsRes, settingsRes] = await Promise.all([
        canManageUsers
          ? callAdminApi<{ items?: UserRow[] }>('/api/admin-users', {
              action: 'list',
              page: 1,
              page_size: 100,
              status: 'all',
              sort_by: 'created_at',
              sort_dir: 'desc',
            })
          : Promise.resolve({ ok: false, status: 403, data: undefined, error: undefined }),
        supabase.from('roles').select('*').order('rank', { ascending: false }),
        supabase.from('role_permissions').select('*').order('permission', { ascending: true }),
        supabase.from('site_settings').select('id, mfa_required_roles').limit(1).maybeSingle(),
      ]);

      if (apiList.ok && Array.isArray(apiList.data?.items)) {
        setUsers(apiList.data.items);
      } else {
        // Fallback read via RLS when viewer/non-manager inspects staff directory
        const { data: fallbackUsers } = await supabase
          .from('user_profiles')
          .select('*')
          .order('created_at', { ascending: false });
        setUsers(fallbackUsers ?? []);
      }

      setRoles(rolesRes.data ?? []);
      setRolePerms(permsRes.data ?? []);
      if (settingsRes.data) {
        setSiteSettingsId(settingsRes.data.id);
        const raw = settingsRes.data.mfa_required_roles;
        setMfaRequiredRoles(Array.isArray(raw) ? (raw as UserRole[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, [canManageUsers]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const setTab = (tab: 'users' | 'roles') => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  // --- Invite Staff ---
  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteForm.full_name.trim() || !inviteForm.email.trim()) {
      notify('error', 'Full name and email address are required.');
      return;
    }
    setSubmitting(true);
    const res = await callAdminApi<{ user?: UserRow }>('/api/admin-users', {
      action: 'invite',
      full_name: inviteForm.full_name.trim(),
      email: inviteForm.email.trim().toLowerCase(),
      role: inviteForm.role,
      job_title: inviteForm.job_title.trim() || undefined,
      department: inviteForm.department.trim() || undefined,
      phone: inviteForm.phone.trim() || undefined,
      organization: inviteForm.organization.trim() || undefined,
    });
    setSubmitting(false);

    if (res.ok) {
      notify('success', `Invitation sent to ${inviteForm.email.trim().toLowerCase()}.`);
      setInviteOpen(false);
      setInviteForm({
        full_name: '',
        email: '',
        role: 'content_manager',
        job_title: '',
        department: '',
        phone: '',
        organization: 'TSL Sustainability',
      });
      await loadData();
    } else {
      notify('error', res.error || 'Unable to send staff invitation.');
    }
  };

  // --- Create User with Temporary Password ---
  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!createForm.full_name.trim() || !createForm.email.trim()) {
      notify('error', 'Full name and email address are required.');
      return;
    }
    if (createForm.password && createForm.password.length < 8) {
      notify('error', 'Custom temporary password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    const res = await callAdminApi<{ user?: UserRow; temporary_password?: string }>(
      '/api/admin-users',
      {
        action: 'create',
        full_name: createForm.full_name.trim(),
        email: createForm.email.trim().toLowerCase(),
        ...(createForm.password.trim() ? { password: createForm.password.trim() } : {}),
        role: createForm.role,
        job_title: createForm.job_title.trim() || undefined,
        department: createForm.department.trim() || undefined,
        phone: createForm.phone.trim() || undefined,
        organization: createForm.organization.trim() || undefined,
        must_change_password: createForm.must_change_password,
      }
    );
    setSubmitting(false);

    if (res.ok) {
      setCreateOpen(false);
      setCreatedCredentials({
        email: createForm.email.trim().toLowerCase(),
        full_name: createForm.full_name.trim(),
        role: getRoleLabel(createForm.role),
        temporary_password: res.data?.temporary_password || createForm.password.trim() || undefined,
      });
      setCopiedCreds(false);
      setCreateForm({
        full_name: '',
        email: '',
        password: '',
        role: 'content_manager',
        job_title: '',
        department: '',
        phone: '',
        organization: 'TSL Sustainability',
        must_change_password: true,
      });
      notify('success', 'User account created.');
      await loadData();
    } else {
      notify('error', res.error || 'Unable to create user account.');
    }
  };

  // --- Edit User ---
  const openEditModal = (u: UserRow) => {
    setEditTarget(u);
    setEditForm({
      full_name: u.full_name,
      job_title: u.job_title ?? '',
      department: u.department ?? '',
      phone: u.phone ?? '',
      organization: u.organization ?? '',
      role: u.role,
      is_active: u.is_active,
    });
  };

  const handleUpdateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSubmitting(true);
    const res = await callAdminApi('/api/admin-users', {
      action: 'update',
      user_id: editTarget.id,
      full_name: editForm.full_name.trim(),
      job_title: editForm.job_title.trim() || null,
      department: editForm.department.trim() || null,
      phone: editForm.phone.trim() || null,
      organization: editForm.organization.trim() || null,
      ...(editTarget.id !== actor.id ? { role: editForm.role, is_active: editForm.is_active } : {}),
    });
    setSubmitting(false);

    if (res.ok) {
      notify('success', `Updated account for ${editTarget.email}.`);
      setEditTarget(null);
      await loadData();
    } else {
      notify('error', res.error || 'Unable to update user profile.');
    }
  };

  // --- Single Account Actions ---
  const handleDeactivateConfirm = async () => {
    if (!deactivateTarget) return;
    setSubmitting(true);
    const res = await callAdminApi('/api/admin-users', {
      action: 'deactivate',
      user_id: deactivateTarget.id,
      reason: deactivateReason.trim() || undefined,
    });
    setSubmitting(false);
    if (res.ok) {
      notify('success', `Deactivated ${deactivateTarget.email}.`);
      setDeactivateTarget(null);
      setDeactivateReason('');
      await loadData();
    } else {
      notify('error', res.error || 'Unable to deactivate user.');
    }
  };

  const handleReactivate = async (u: UserRow) => {
    const res = await callAdminApi('/api/admin-users', {
      action: 'reactivate',
      user_id: u.id,
    });
    if (res.ok) {
      notify('success', `Reactivated ${u.email}.`);
      await loadData();
    } else {
      notify('error', res.error || 'Unable to reactivate user.');
    }
  };

  const handleSendReset = async (u: UserRow) => {
    const res = await callAdminApi<{ message?: string; recovery_link?: string }>(
      '/api/admin-users',
      {
        action: 'send_password_reset',
        user_id: u.id,
      }
    );
    if (res.ok) {
      if (res.data?.recovery_link) {
        setRecoveryInfo({ email: u.email, link: res.data.recovery_link });
      }
      notify('success', res.data?.message || `Password reset triggered for ${u.email}.`);
    } else {
      notify('error', res.error || 'Failed to trigger password reset.');
    }
  };

  const handleForcePasswordChange = async (u: UserRow) => {
    const nextVal = !u.must_change_password;
    const res = await callAdminApi('/api/admin-users', {
      action: 'force_password_change',
      user_id: u.id,
      must_change_password: nextVal,
    });
    if (res.ok) {
      notify(
        'success',
        nextVal
          ? `${u.email} will be prompted to change password at next sign-in.`
          : `Cleared mandatory password reset flag for ${u.email}.`
      );
      await loadData();
    } else {
      notify('error', res.error || 'Unable to toggle password reset requirement.');
    }
  };

  const handleHardDeleteConfirm = async () => {
    if (!hardDeleteTarget) return;
    setSubmitting(true);
    const res = await callAdminApi('/api/admin-users', {
      action: 'delete',
      user_id: hardDeleteTarget.id,
      hard: true,
      confirmation_token: hardDeleteInput.trim(),
    });
    setSubmitting(false);
    if (res.ok) {
      notify('success', `Permanently deleted ${hardDeleteTarget.email}.`);
      setHardDeleteTarget(null);
      setHardDeleteInput('');
      await loadData();
    } else {
      notify('error', res.error || 'Permanent deletion failed.');
    }
  };

  // --- Bulk Operations ---
  const executeBulkOperation = async (
    operation: 'activate' | 'deactivate' | 'role_change' | 'send_reset',
    rows: UserRow[],
    clearSelection: () => void,
    extra?: { role?: UserRole; reason?: string }
  ) => {
    setSubmitting(true);
    const res = await callAdminApi<{
      summary?: { total: number; succeeded: number; failed: number };
      results?: BulkResultItem[];
    }>('/api/admin-users', {
      action: 'bulk',
      operation,
      user_ids: rows.map((r) => r.id),
      ...(extra?.role ? { role: extra.role } : {}),
      ...(extra?.reason ? { reason: extra.reason } : {}),
    });
    setSubmitting(false);

    const results = res.data?.results ?? [];
    const succeeded = res.data?.summary?.succeeded ?? results.filter((r) => r.ok).length;
    const failed = res.data?.summary?.failed ?? results.filter((r) => !r.ok).length;

    if (results.length > 0) {
      setBulkSummary({
        operation: operation.replace(/_/g, ' '),
        succeeded,
        failed,
        results,
      });
      clearSelection();
      await loadData();
    } else {
      notify('error', res.error || 'Bulk operation failed.');
    }
  };

  const userEmailMap = useMemo(() => new Map(users.map((u) => [u.id, u.email])), [users]);

  const kpis = useMemo(() => {
    const activeStaff = users.filter((u) => u.is_active && u.role !== 'member').length;
    const superAdmins = users.filter((u) => u.is_active && u.role === 'super_admin').length;
    const pendingReset = users.filter((u) => u.must_change_password).length;
    return { total: users.length, activeStaff, superAdmins, pendingReset };
  }, [users]);

  const bulkActions: BulkAction<UserRow>[] = canManageUsers
    ? [
        {
          label: 'Activate',
          icon: <UserCheck className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          variant: 'primary',
          onClick: async (rows, clear) => {
            await executeBulkOperation('activate', rows, clear);
          },
        },
        {
          label: 'Deactivate',
          icon: <UserX className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          variant: 'danger',
          onClick: (rows, clear) => {
            setBulkDeactivateRows(rows);
            setBulkDeactivateClear(() => clear);
            setBulkDeactivateReason('');
          },
        },
        {
          label: 'Change Role',
          icon: <Shield className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          variant: 'default',
          onClick: (rows, clear) => {
            setBulkRoleRows(rows);
            setBulkRoleClear(() => clear);
            setBulkTargetRole('viewer');
          },
        },
        {
          label: 'Send Reset Email',
          icon: <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          variant: 'amber',
          onClick: async (rows, clear) => {
            await executeBulkOperation('send_reset', rows, clear);
          },
        },
      ]
    : [];

  const columns: TableColumn<UserRow>[] = [
    {
      key: 'full_name',
      label: 'Staff Member',
      sortable: true,
      isRowHeader: true,
      render: (u) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-semibold text-slate-900">{u.full_name}</p>
            {u.id === actor.id && (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-600">
                You
              </span>
            )}
            {u.must_change_password && (
              <AdminStatusPill label="Password change required" tone="amber" />
            )}
          </div>
          <p className="text-xs text-slate-600">{u.email}</p>
          {(u.job_title || u.department) && (
            <p className="text-[11px] text-slate-600 mt-0.5">
              {[u.job_title, u.department].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role',
      sortable: true,
      render: (u) => (
        <span
          className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded-full border whitespace-nowrap ${ROLE_BADGE_CLASSES[u.role]}`}
        >
          {getRoleLabel(u.role)}
        </span>
      ),
    },
    {
      key: 'is_active',
      label: 'Status',
      sortable: true,
      render: (u) => (
        <AdminStatusPill
          label={u.is_active ? 'Active' : 'Deactivated'}
          tone={u.is_active ? 'emerald' : 'rose'}
          dot
        />
      ),
    },
    {
      key: 'mfa_enrolled',
      label: '2FA',
      sortable: true,
      render: (u) => (
        <AdminStatusPill
          label={u.mfa_enrolled ? '2FA Active' : 'No 2FA'}
          tone={u.mfa_enrolled ? 'emerald' : 'slate'}
          dot={Boolean(u.mfa_enrolled)}
        />
      ),
    },
    {
      key: 'last_sign_in_at',
      label: 'Last Sign-In',
      sortable: true,
      render: (u) => (
        <span className="text-xs text-slate-600 tabular-nums">
          {formatDate(u.last_sign_in_at, true)}
        </span>
      ),
    },
    {
      key: 'created_at',
      label: 'Created',
      sortable: true,
      render: (u) => (
        <span className="text-xs text-slate-600 tabular-nums">{formatDate(u.created_at)}</span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (u) => {
        const canTouchTarget =
          canManageUsers && (isSuperAdmin || u.role !== 'super_admin');
        const isSelf = u.id === actor.id;

        if (!canTouchTarget) {
          return <span className="text-xs text-slate-600 font-medium">Protected</span>;
        }

        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => openEditModal(u)}
              aria-label={`Edit ${u.full_name}`}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Edit
            </button>

            <button
              type="button"
              onClick={() => void handleSendReset(u)}
              aria-label={`Send password reset to ${u.email}`}
              title="Send password reset email"
              className="inline-flex items-center justify-center w-11 h-11 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <KeyRound className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>

            {!isSelf && (
              <>
                <button
                  type="button"
                  onClick={() => void handleForcePasswordChange(u)}
                  aria-label={
                    u.must_change_password
                      ? `Clear forced password change for ${u.email}`
                      : `Force password change on next login for ${u.email}`
                  }
                  title={
                    u.must_change_password
                      ? 'Clear forced password change'
                      : 'Require password change at next sign-in'
                  }
                  className={`inline-flex items-center justify-center w-11 h-11 rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    u.must_change_password
                      ? 'bg-amber-50 border-amber-300 text-[#B45309]'
                      : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>

                {u.is_active ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeactivateTarget(u);
                      setDeactivateReason('');
                    }}
                    aria-label={`Deactivate ${u.email}`}
                    title="Deactivate account"
                    className="inline-flex items-center justify-center w-11 h-11 text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
                  >
                    <UserX className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleReactivate(u)}
                    aria-label={`Reactivate ${u.email}`}
                    title="Reactivate account"
                    className="inline-flex items-center justify-center w-11 h-11 text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setHardDeleteTarget(u);
                      setHardDeleteInput('');
                    }}
                    aria-label={`Permanently delete ${u.email}`}
                    title="Permanent delete (Super Admin)"
                    className="inline-flex items-center justify-center w-11 h-11 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </>
            )}
          </div>
        );
      },
    },
  ];

  // Permissions grouped by domain for the interactive matrix
  const distinctPermissions = useMemo(
    () => Array.from(new Set(rolePerms.map((p) => p.permission))).sort(),
    [rolePerms]
  );

  const permLookup = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const rp of rolePerms) {
      if (!map.has(rp.role)) map.set(rp.role, new Set());
      map.get(rp.role)!.add(rp.permission);
    }
    return map;
  }, [rolePerms]);

  const permDescriptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const rp of rolePerms) {
      if (rp.description && (!map.has(rp.permission) || rp.role === 'super_admin')) {
        map.set(rp.permission, rp.description);
      }
    }
    return map;
  }, [rolePerms]);

  // Keep interactive permission draft synchronized when server rolePerms reload
  useEffect(() => {
    const nextDraft: Record<string, string[]> = {};
    for (const r of roles) {
      nextDraft[r.role] = Array.from(permLookup.get(r.role) ?? []).sort();
    }
    setDraftPerms(nextDraft);
  }, [roles, permLookup]);

  const permissionGroups = useMemo(() => {
    const DOMAIN_LABELS: Record<string, string> = {
      cms: 'Real-Time CMS & Site Content',
      services: 'Advisory Services',
      academy: 'TSL Academy',
      events: 'Events, Attendance & Badges',
      certificates: 'Certificates & Verification',
      finance: 'Finance & Payments',
      marketing: 'Participant CRM & Campaigns',
      ads: 'Interactive Ads',
      media: 'News & Image Galleries',
      careers: 'Careers & Applications',
      inquiries: 'Inquiries & RFPs',
      consent: 'Privacy & Act 843 Compliance',
      accessibility: 'Accessibility Feedback',
      audit: 'Audit Trail',
      users: 'Users & RBAC Governance',
      settings: 'System Configuration',
    };

    const grouped = new Map<string, { domain: string; label: string; perms: string[] }>();
    for (const perm of distinctPermissions) {
      const domain = perm.split('.')[0] || 'general';
      if (!grouped.has(domain)) {
        grouped.set(domain, {
          domain,
          label: DOMAIN_LABELS[domain] ?? `${domain.charAt(0).toUpperCase()}${domain.slice(1)}`,
          perms: [],
        });
      }
      grouped.get(domain)!.perms.push(perm);
    }
    return Array.from(grouped.values());
  }, [distinctPermissions]);

  const assignedCountByRole = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of users) {
      counts.set(u.role, (counts.get(u.role) ?? 0) + 1);
    }
    return counts;
  }, [users]);

  const { dirtyRoles, pendingPermChangeCount } = useMemo(() => {
    const dirty: UserRole[] = [];
    let changeCount = 0;

    for (const r of roles) {
      if (r.role === 'super_admin') continue;
      const serverSet = permLookup.get(r.role) ?? new Set<string>();
      const draftSet = new Set(draftPerms[r.role] ?? Array.from(serverSet));
      let roleDiffs = 0;
      for (const perm of distinctPermissions) {
        if (serverSet.has(perm) !== draftSet.has(perm)) {
          roleDiffs += 1;
        }
      }
      if (roleDiffs > 0) {
        dirty.push(r.role);
        changeCount += roleDiffs;
      }
    }

    return { dirtyRoles: dirty, pendingPermChangeCount: changeCount };
  }, [roles, permLookup, draftPerms, distinctPermissions]);

  const toggleDraftPermission = (roleKey: UserRole, perm: string) => {
    if (!isSuperAdmin || roleKey === 'super_admin') return;
    setDraftPerms((prev) => {
      const current = new Set(prev[roleKey] ?? Array.from(permLookup.get(roleKey) ?? []));
      if (current.has(perm)) current.delete(perm);
      else current.add(perm);
      return { ...prev, [roleKey]: Array.from(current).sort() };
    });
  };

  const resetDraftPermissions = () => {
    const restored: Record<string, string[]> = {};
    for (const r of roles) {
      restored[r.role] = Array.from(permLookup.get(r.role) ?? []).sort();
    }
    setDraftPerms(restored);
  };

  const handleSavePermissions = async () => {
    if (!isSuperAdmin || dirtyRoles.length === 0) return;
    setSavingPerms(true);
    let savedRoles = 0;
    const errors: string[] = [];

    for (const roleKey of dirtyRoles) {
      const res = await callAdminApi('/api/admin-users', {
        action: 'set_role_permissions',
        role: roleKey,
        permissions: draftPerms[roleKey] ?? [],
      });
      if (res.ok) {
        savedRoles += 1;
      } else {
        errors.push(`${getRoleLabel(roleKey)}: ${res.error || 'Update failed'}`);
      }
    }

    setSavingPerms(false);

    if (errors.length > 0) {
      notify('error', errors.join(' | '));
    } else {
      notify(
        'success',
        `Saved permissions across ${savedRoles} role${savedRoles === 1 ? '' : 's'}.`
      );
    }

    await Promise.all([loadData(), refreshProfile()]);
  };

  const openEditRoleModal = (r: RoleRow) => {
    setEditRoleTarget(r);
    setEditRoleForm({
      display_name: r.display_name,
      description: r.description ?? '',
      is_staff: r.is_staff,
      rank: r.rank,
    });
  };

  const handleUpdateRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!editRoleTarget) return;
    const trimmedName = editRoleForm.display_name.trim();
    if (trimmedName.length < 2) {
      notify('error', 'Role display name must be at least 2 characters.');
      return;
    }
    const parsedRank = Number(editRoleForm.rank);
    if (!Number.isInteger(parsedRank) || parsedRank < 0 || parsedRank > 1000) {
      notify('error', 'Role hierarchy rank must be a whole number between 0 and 1000.');
      return;
    }
    if (editRoleTarget.role === 'super_admin' && parsedRank <= rankBounds.maxOtherRank) {
      notify(
        'error',
        `Super Admin rank must remain higher than all other roles (above ${rankBounds.maxOtherRank}).`
      );
      return;
    }
    if (editRoleTarget.role !== 'super_admin' && parsedRank >= rankBounds.superRank) {
      notify(
        'error',
        `Role rank must remain below Super Admin rank (${rankBounds.superRank}).`
      );
      return;
    }

    setSubmitting(true);
    const res = await callAdminApi('/api/admin-users', {
      action: 'update_role',
      role: editRoleTarget.role,
      display_name: trimmedName,
      description: editRoleForm.description.trim() || null,
      is_staff: editRoleTarget.role === 'super_admin' ? true : editRoleForm.is_staff,
      rank: parsedRank,
    });
    setSubmitting(false);

    if (res.ok) {
      notify('success', `Updated role "${trimmedName}".`);
      setEditRoleTarget(null);
      await Promise.all([loadData(), refreshProfile()]);
    } else {
      notify('error', res.error || 'Unable to update role definition.');
    }
  };

  const openAssignRoleModal = (r: RoleRow) => {
    setAssignRoleTarget(r);
    setAssignSearch('');
    setAssignFilter('all');
    setAssignSelectedIds(new Set());
  };

  const filteredAssignUsers = useMemo(() => {
    if (!assignRoleTarget) return [];
    const q = assignSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (assignFilter === 'assigned' && u.role !== assignRoleTarget.role) return false;
      if (assignFilter === 'unassigned' && u.role === assignRoleTarget.role) return false;
      if (!q) return true;
      return `${u.full_name} ${u.email} ${getRoleLabel(u.role)} ${u.department ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [users, assignRoleTarget, assignSearch, assignFilter, getRoleLabel]);

  const handleAssignRoleMembers = async () => {
    if (!assignRoleTarget || assignSelectedIds.size === 0) return;
    setSubmitting(true);
    const res = await callAdminApi<{
      summary?: { total: number; succeeded: number; failed: number };
      results?: BulkResultItem[];
    }>('/api/admin-users', {
      action: 'assign_role_members',
      role: assignRoleTarget.role,
      user_ids: Array.from(assignSelectedIds),
    });
    setSubmitting(false);

    const results = res.data?.results ?? [];
    const succeeded = res.data?.summary?.succeeded ?? results.filter((item) => item.ok).length;
    const failed = res.data?.summary?.failed ?? results.filter((item) => !item.ok).length;

    if (results.length > 0) {
      setAssignRoleTarget(null);
      setAssignSelectedIds(new Set());
      if (failed > 0) {
        setBulkSummary({
          operation: `assign to ${assignRoleTarget.display_name}`,
          succeeded,
          failed,
          results,
        });
      } else {
        notify(
          'success',
          `Assigned ${succeeded} user${succeeded === 1 ? '' : 's'} to ${assignRoleTarget.display_name}.`
        );
      }
      await Promise.all([loadData(), refreshProfile()]);
    } else {
      notify('error', res.error || 'Unable to assign users to role.');
    }
  };

  const handleSaveMfaRolePolicy = async () => {
    if (!isSuperAdmin || !siteSettingsId) return;
    setSavingMfaPolicy(true);
    try {
      const { error } = await supabase
        .from('site_settings')
        .update({ mfa_required_roles: mfaRequiredRoles })
        .eq('id', siteSettingsId);
      if (error) throw error;

      await logAudit(actor, {
        action: 'settings.mfa_required_roles',
        entityType: 'site_settings',
        entityId: siteSettingsId,
        summary: `Updated mandatory 2FA roles (${mfaRequiredRoles.length > 0 ? mfaRequiredRoles.join(', ') : 'none'})`,
        metadata: { mfa_required_roles: mfaRequiredRoles },
      });
      notify(
        'success',
        mfaRequiredRoles.length > 0
          ? `Mandatory TOTP 2FA enabled for ${mfaRequiredRoles.length} staff role(s).`
          : 'Cleared mandatory 2FA role enforcement.'
      );
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save 2FA policy.');
    } finally {
      setSavingMfaPolicy(false);
    }
  };

  const expectedHardDeleteToken = hardDeleteTarget
    ? `DELETE:${hardDeleteTarget.email.toLowerCase()}`
    : '';

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Users & RBAC' },
        ]}
        title="Users & Role-Based Access Control"
        description="Provision staff accounts via email invite or temporary password, govern role permissions, enforce password resets, and manage account status."
        actions={
          canManageUsers ? (
            <>
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => setInviteOpen(true)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Mail className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Invite Staff
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Create User
              </button>
            </>
          ) : undefined
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="User directory summary">
        <AdminKpiCard
          label="Total Accounts"
          value={formatNumber(kpis.total)}
          hint="All registered profiles"
          icon={<Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="slate"
          loading={loading}
        />
        <AdminKpiCard
          label="Active Staff"
          value={formatNumber(kpis.activeStaff)}
          hint="Authorized console roles"
          icon={<UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Active Super Admins"
          value={formatNumber(kpis.superAdmins)}
          hint="Protected by last-admin trigger"
          icon={<Shield className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="Password Update Pending"
          value={formatNumber(kpis.pendingReset)}
          hint="Accounts flagged must_change_password"
          icon={<KeyRound className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="amber"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Tabs with roving ArrowLeft/ArrowRight/Home/End keyboard navigation */}
      <div
        role="tablist"
        aria-label="User management views"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            const nextTab: 'users' | 'roles' =
              e.key === 'Home'
                ? 'users'
                : e.key === 'End'
                  ? 'roles'
                  : activeTab === 'users'
                    ? 'roles'
                    : 'users';
            setTab(nextTab);
            const targetBtn = document.getElementById(`${fid}-tab-${nextTab}`);
            targetBtn?.focus();
          }
        }}
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      >
        <button
          id={`${fid}-tab-users`}
          type="button"
          role="tab"
          tabIndex={activeTab === 'users' ? 0 : -1}
          aria-selected={activeTab === 'users'}
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            activeTab === 'users'
              ? 'bg-[#0C6460] text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          User Directory ({formatNumber(users.length)})
        </button>
        <button
          id={`${fid}-tab-roles`}
          type="button"
          role="tab"
          tabIndex={activeTab === 'roles' ? 0 : -1}
          aria-selected={activeTab === 'roles'}
          onClick={() => setTab('roles')}
          className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            activeTab === 'roles'
              ? 'bg-[#0C6460] text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Shield className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          Roles &amp; Permissions Matrix ({formatNumber(roles.length)})
        </button>
      </div>

      {activeTab === 'users' ? (
        <AdminDataTable
          caption="TSL Staff and User Accounts"
          data={users}
          columns={columns}
          getRowId={(u) => u.id}
          loading={loading}
          enableSelection={canManageUsers}
          bulkActions={bulkActions}
          searchPlaceholder="Search name, email, department, job title…"
          searchAccessor={(u) =>
            `${u.full_name} ${u.email} ${u.job_title ?? ''} ${u.department ?? ''} ${u.organization ?? ''} ${u.role}`
          }
          filters={[
            {
              key: 'role',
              label: 'Role',
              options: ALL_ROLES.map((r) => ({ value: r, label: getRoleLabel(r) })),
              predicate: (u, v) => u.role === v,
            },
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Deactivated' },
              ],
              predicate: (u, v) => (v === 'active' ? u.is_active : !u.is_active),
            },
          ]}
          dateAccessor={(u) => u.created_at}
          dateFilterLabel="Created"
          defaultSortKey="created_at"
          defaultSortDir="desc"
          csvFilename="tsl-users-directory.csv"
        />
      ) : (
        <div className="space-y-6">
          {/* Super-Admin 2FA Policy by Role */}
          {isSuperAdmin && (
            <AdminSectionCard
              title="Two-Factor Authentication Policy (Require 2FA by Role)"
              description="Require Authenticator App (TOTP 2FA) for selected staff roles. Staff in enforced roles without 2FA are directed to My Account to enroll immediately."
              icon={<Smartphone className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              actions={
                <button
                  type="button"
                  disabled={savingMfaPolicy || !siteSettingsId}
                  onClick={() => void handleSaveMfaRolePolicy()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <ShieldCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {savingMfaPolicy ? 'Saving 2FA Policy…' : 'Save 2FA Role Policy'}
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {ADMIN_ROLES.map((roleKey) => {
                  const checked = mfaRequiredRoles.includes(roleKey);
                  const roleUsers = users.filter((u) => u.role === roleKey && u.is_active);
                  const enrolledCount = roleUsers.filter((u) => u.mfa_enrolled).length;
                  return (
                    <label
                      key={roleKey}
                      className={`flex items-start gap-2.5 min-h-[52px] p-3 rounded-xl border transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[#EFFDFC] border-[#0C6460]/40'
                          : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setMfaRequiredRoles((prev) =>
                            prev.includes(roleKey)
                              ? prev.filter((r) => r !== roleKey)
                              : [...prev, roleKey]
                          )
                        }
                        className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                      />
                      <span className="text-xs leading-snug min-w-0">
                        <strong className="block text-slate-900">{getRoleLabel(roleKey)}</strong>
                        <span className="text-slate-600 tabular-nums">
                          {formatNumber(enrolledCount)} / {formatNumber(roleUsers.length)} enrolled
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </AdminSectionCard>
          )}

          <AdminSectionCard
            title="Defined Institutional Roles"
            description="Role hierarchy and assigned headcount enforced in PostgreSQL (public.roles and public.role_permissions)."
            padding="none"
          >
            <div className="divide-y divide-slate-100">
              {roles.map((r) => {
                const assignedCount = assignedCountByRole.get(r.role) ?? 0;
                return (
                  <div
                    key={r.role}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${ROLE_BADGE_CLASSES[r.role]}`}
                        >
                          {r.display_name}
                        </span>
                        <span translate="no" className="text-xs font-mono text-slate-600">
                          {r.role}
                        </span>
                        <AdminStatusPill
                          label={`${formatNumber(assignedCount)} assigned`}
                          tone={assignedCount > 0 ? 'emerald' : 'slate'}
                        />
                        <AdminStatusPill
                          label={r.is_staff ? 'Staff Console Access' : 'Public Member'}
                          tone={r.is_staff ? 'teal' : 'slate'}
                        />
                        <span className="text-xs text-slate-600 tabular-nums">Rank {r.rank}</span>
                      </div>
                      {r.description && (
                        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                          {r.description}
                        </p>
                      )}
                    </div>

                    {isSuperAdmin && (
                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0 min-w-0 max-w-full">
                        <button
                          type="button"
                          onClick={() => openEditRoleModal(r)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Edit Role
                        </button>
                        <button
                          type="button"
                          onClick={() => openAssignRoleModal(r)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Assign Users
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </AdminSectionCard>

          {/* Sticky Unsaved Permission Changes Bar (Super Admin) */}
          {isSuperAdmin && pendingPermChangeCount > 0 && (
            <div
              role="region"
              aria-label="Unsaved permission changes"
              className="sticky top-[4.25rem] z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#0C6460]/40 bg-[#024526] text-white shadow-md"
            >
              <p className="text-xs font-semibold tabular-nums">
                {formatNumber(pendingPermChangeCount)} permission change
                {pendingPermChangeCount === 1 ? '' : 's'} pending across{' '}
                {formatNumber(dirtyRoles.length)} role{dirtyRoles.length === 1 ? '' : 's'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingPerms}
                  onClick={resetDraftPermissions}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Reset
                </button>
                <button
                  type="button"
                  disabled={savingPerms}
                  onClick={() => void handleSavePermissions()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <Save className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  {savingPerms ? 'Saving Permissions…' : 'Save Permissions'}
                </button>
              </div>
            </div>
          )}

          <AdminSectionCard
            title={isSuperAdmin ? 'Interactive Permission Matrix' : 'Live Permission Matrix'}
            description={
              isSuperAdmin
                ? 'Toggle capability checkboxes for any non-Super Admin role, then save changes to update PostgreSQL RLS grants live.'
                : 'Checkmarks reflect live grants stored in public.role_permissions.'
            }
            padding="none"
          >
            <div
              tabIndex={0}
              role="region"
              aria-label="Role permissions matrix"
              className="table-wrapper border-0 rounded-none"
            >
              <table className="w-full text-xs text-left">
                <caption className="visually-hidden">
                  Permissions granted per administrative role
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th
                      scope="col"
                      className="px-3.5 py-3 font-semibold text-slate-700 align-bottom md:sticky md:left-0 bg-slate-50 z-10 min-w-[180px] max-w-[230px]"
                    >
                      Permission Key
                    </th>
                    {roles.map((r) => (
                      <th
                        key={r.role}
                        scope="col"
                        className="px-1.5 py-3 text-center font-semibold text-slate-700 leading-tight align-bottom max-w-[104px]"
                      >
                        <span className="inline-flex flex-wrap items-center justify-center gap-1">
                          <span>{r.display_name}</span>
                          {r.role === 'super_admin' && (
                            <span title="Permanent full access">
                              <Lock
                                className="w-3 h-3 text-[#0C6460] shrink-0"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                            </span>
                          )}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {permissionGroups.map((group) => (
                    <Fragment key={group.domain}>
                      <tr className="bg-slate-50/90">
                        <th
                          colSpan={roles.length + 1}
                          scope="colgroup"
                          className="px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-700"
                        >
                          {group.label}
                        </th>
                      </tr>
                      {group.perms.map((perm) => {
                        const permDesc = permDescriptions.get(perm);
                        return (
                          <tr key={perm} className="hover:bg-slate-50/70">
                            <th
                              scope="row"
                              className="px-3.5 py-2 font-medium text-slate-800 md:sticky md:left-0 bg-white z-10 min-w-[180px] max-w-[230px]"
                            >
                              <span translate="no" className="block font-mono font-semibold text-slate-900">
                                {perm}
                              </span>
                              {permDesc && (
                                <span className="block text-[11px] font-sans font-normal text-slate-600 leading-snug whitespace-normal mt-0.5">
                                  {permDesc}
                                </span>
                              )}
                            </th>
                            {roles.map((r) => {
                              const serverGranted = permLookup.get(r.role)?.has(perm) ?? false;
                              const draftSet = new Set(
                                draftPerms[r.role] ?? Array.from(permLookup.get(r.role) ?? [])
                              );
                              const checked =
                                r.role === 'super_admin' ? true : draftSet.has(perm);
                              const isModified =
                                isSuperAdmin &&
                                r.role !== 'super_admin' &&
                                checked !== serverGranted;

                              if (isSuperAdmin) {
                                if (r.role === 'super_admin') {
                                  return (
                                    <td key={`${r.role}-${perm}`} className="p-0 text-center">
                                      <span
                                        title="Permanent full access"
                                        aria-label={`${r.display_name} has permanent full access for ${perm}`}
                                        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px]"
                                      >
                                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/30">
                                          <Lock className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                                        </span>
                                      </span>
                                    </td>
                                  );
                                }

                                return (
                                  <td
                                    key={`${r.role}-${perm}`}
                                    className={`p-0 text-center ${isModified ? 'bg-amber-50/80' : ''}`}
                                  >
                                    <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] w-full cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleDraftPermission(r.role, perm)}
                                        aria-label={`Grant ${perm} to ${r.display_name}`}
                                        className="w-4 h-4 rounded border-slate-400 accent-[#0C6460] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                      />
                                    </label>
                                  </td>
                                );
                              }

                              return (
                                <td key={`${r.role}-${perm}`} className="px-3 py-2.5 text-center">
                                  {serverGranted ? (
                                    <span
                                      aria-label={`${r.display_name} has ${perm}`}
                                      className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 text-[#024526]"
                                    >
                                      <Check className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
                                    </span>
                                  ) : (
                                    <span
                                      aria-label={`${r.display_name} does not have ${perm}`}
                                      className="text-slate-600 font-medium"
                                    >
                                      —
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </AdminSectionCard>
        </div>
      )}

      {/* INVITE STAFF MODAL */}
      <AdminDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Staff Member"
        description="Sends a Supabase invitation email redirecting to /admin/accept-invite so the user sets their own password."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="invite-staff-form"
              disabled={submitting}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {submitting ? 'Sending Invite…' : 'Send Invitation'}
            </button>
          </>
        }
      >
        <form id="invite-staff-form" onSubmit={(e) => void handleInvite(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-iname`} className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id={`${fid}-iname`}
                type="text"
                required
                value={inviteForm.full_name}
                onChange={(e) => setInviteForm((p) => ({ ...p, full_name: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-iemail`} className="block text-xs font-semibold text-slate-700 mb-1">
                Work Email
              </label>
              <input
                id={`${fid}-iemail`}
                type="email"
                required
                spellCheck={false}
                value={inviteForm.email}
                onChange={(e) => setInviteForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="colleague@tslsustainability.com"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-irole`} className="block text-xs font-semibold text-slate-700 mb-1">
                Assigned Role
              </label>
              <select
                id={`${fid}-irole`}
                value={inviteForm.role}
                onChange={(e) => setInviteForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {getRoleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${fid}-iphone`} className="block text-xs font-semibold text-slate-700 mb-1">
                Phone (Optional)
              </label>
              <input
                id={`${fid}-iphone`}
                type="tel"
                value={inviteForm.phone}
                onChange={(e) => setInviteForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-ititle`} className="block text-xs font-semibold text-slate-700 mb-1">
                Job Title
              </label>
              <input
                id={`${fid}-ititle`}
                type="text"
                value={inviteForm.job_title}
                onChange={(e) => setInviteForm((p) => ({ ...p, job_title: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-idept`} className="block text-xs font-semibold text-slate-700 mb-1">
                Department
              </label>
              <input
                id={`${fid}-idept`}
                type="text"
                value={inviteForm.department}
                onChange={(e) => setInviteForm((p) => ({ ...p, department: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </form>
      </AdminDialog>

      {/* CREATE USER WITH TEMPORARY PASSWORD MODAL */}
      <AdminDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Staff Account"
        description="Creates an immediately active account with a temporary password and enforces a password change on first sign-in."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-staff-form"
              disabled={submitting}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {submitting ? 'Creating…' : 'Create Account'}
            </button>
          </>
        }
      >
        <form id="create-staff-form" onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-cname`} className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id={`${fid}-cname`}
                type="text"
                required
                value={createForm.full_name}
                onChange={(e) => setCreateForm((p) => ({ ...p, full_name: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-cemail`} className="block text-xs font-semibold text-slate-700 mb-1">
                Work Email
              </label>
              <input
                id={`${fid}-cemail`}
                type="email"
                required
                spellCheck={false}
                value={createForm.email}
                onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-crole`} className="block text-xs font-semibold text-slate-700 mb-1">
                Role
              </label>
              <select
                id={`${fid}-crole`}
                value={createForm.role}
                onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {getRoleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${fid}-cpw`} className="block text-xs font-semibold text-slate-700 mb-1">
                Temporary Password (Leave blank to auto-generate)
              </label>
              <input
                id={`${fid}-cpw`}
                type="text"
                autoComplete="new-password"
                value={createForm.password}
                onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                placeholder="Auto-generated if empty…"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-ctitle`} className="block text-xs font-semibold text-slate-700 mb-1">
                Job Title
              </label>
              <input
                id={`${fid}-ctitle`}
                type="text"
                value={createForm.job_title}
                onChange={(e) => setCreateForm((p) => ({ ...p, job_title: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-cdept`} className="block text-xs font-semibold text-slate-700 mb-1">
                Department
              </label>
              <input
                id={`${fid}-cdept`}
                type="text"
                value={createForm.department}
                onChange={(e) => setCreateForm((p) => ({ ...p, department: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={createForm.must_change_password}
              onChange={(e) =>
                setCreateForm((p) => ({ ...p, must_change_password: e.target.checked }))
              }
              className="w-4 h-4 accent-[#0C6460]"
            />
            Require user to set a new password immediately after first sign-in
          </label>
        </form>
      </AdminDialog>

      {/* ONE-TIME CREATED CREDENTIALS MODAL */}
      <AdminDialog
        open={Boolean(createdCredentials)}
        onClose={() => setCreatedCredentials(null)}
        title="Staff Account Created"
        description="Share these temporary credentials through a secure channel. The temporary password will not be shown again."
        size="sm"
        footer={
          <button
            type="button"
            onClick={() => setCreatedCredentials(null)}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
          >
            Done
          </button>
        }
      >
        {createdCredentials && (
          <div className="space-y-3 text-sm">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <p>
                <span className="text-slate-600 text-xs block">Name &amp; Role</span>
                <strong>{createdCredentials.full_name}</strong> ({createdCredentials.role})
              </p>
              <p>
                <span className="text-slate-600 text-xs block">Email</span>
                <span className="font-mono text-xs">{createdCredentials.email}</span>
              </p>
              {createdCredentials.temporary_password && (
                <p>
                  <span className="text-slate-600 text-xs block">Temporary Password</span>
                  <span className="font-mono text-sm font-bold text-[#024526]">
                    {createdCredentials.temporary_password}
                  </span>
                </p>
              )}
            </div>
            {createdCredentials.temporary_password && (
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    `TSL Sustainability Admin Console\nEmail: ${createdCredentials.email}\nTemporary Password: ${createdCredentials.temporary_password}`
                  );
                  setCopiedCreds(true);
                  notify('success', 'Credentials copied to clipboard.');
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                {copiedCreds ? (
                  <Check className="w-4 h-4 text-[#024526]" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                )}
                {copiedCreds ? 'Copied to Clipboard' : 'Copy Sign-In Credentials'}
              </button>
            )}
          </div>
        )}
      </AdminDialog>

      {/* EDIT USER MODAL */}
      <AdminDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit User: ${editTarget?.full_name ?? ''}`}
        description={editTarget?.email}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-staff-form"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              {submitting ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="edit-staff-form" onSubmit={(e) => void handleUpdateUser(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-ename`} className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id={`${fid}-ename`}
                type="text"
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-ephone`} className="block text-xs font-semibold text-slate-700 mb-1">
                Phone
              </label>
              <input
                id={`${fid}-ephone`}
                type="tel"
                value={editForm.phone}
                onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-etitle`} className="block text-xs font-semibold text-slate-700 mb-1">
                Job Title
              </label>
              <input
                id={`${fid}-etitle`}
                type="text"
                value={editForm.job_title}
                onChange={(e) => setEditForm((p) => ({ ...p, job_title: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-edept`} className="block text-xs font-semibold text-slate-700 mb-1">
                Department
              </label>
              <input
                id={`${fid}-edept`}
                type="text"
                value={editForm.department}
                onChange={(e) => setEditForm((p) => ({ ...p, department: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-eorg`} className="block text-xs font-semibold text-slate-700 mb-1">
                Organization
              </label>
              <input
                id={`${fid}-eorg`}
                type="text"
                value={editForm.organization}
                onChange={(e) => setEditForm((p) => ({ ...p, organization: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-erole`} className="block text-xs font-semibold text-slate-700 mb-1">
                Role
              </label>
              <select
                id={`${fid}-erole`}
                disabled={editTarget?.id === actor.id}
                value={editForm.role}
                onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {getRoleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {editTarget?.id !== actor.id && (
            <label className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.is_active}
                onChange={(e) => setEditForm((p) => ({ ...p, is_active: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460]"
              />
              Account is active
            </label>
          )}
        </form>
      </AdminDialog>

      {/* DEACTIVATE SINGLE USER CONFIRM */}
      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivateConfirm}
        busy={submitting}
        variant="warning"
        title="Deactivate User Account"
        message={`Deactivate ${deactivateTarget?.full_name} (${deactivateTarget?.email})? They will immediately lose access to the Admin Console.`}
        confirmLabel="Deactivate Account"
      >
        <div>
          <label htmlFor={`${fid}-dreason`} className="block text-xs font-semibold text-slate-700 mb-1">
            Reason for audit log (Optional)
          </label>
          <input
            id={`${fid}-dreason`}
            type="text"
            value={deactivateReason}
            onChange={(e) => setDeactivateReason(e.target.value)}
            placeholder="Role transition, contract ended…"
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </ConfirmDialog>

      {/* HARD DELETE CONFIRM (SUPER ADMIN ONLY) */}
      <ConfirmDialog
        open={Boolean(hardDeleteTarget)}
        onClose={() => setHardDeleteTarget(null)}
        onConfirm={handleHardDeleteConfirm}
        busy={submitting}
        variant="danger"
        title="Permanently Delete User"
        message={`This permanently deletes ${hardDeleteTarget?.email} from Supabase Auth and user_profiles. Type ${expectedHardDeleteToken} below to confirm.`}
        confirmLabel="Permanently Delete"
        confirmDisabled={
          hardDeleteInput.trim().toLowerCase() !== expectedHardDeleteToken.toLowerCase()
        }
      >
        <div>
          <label htmlFor={`${fid}-hdel`} className="block text-xs font-semibold text-slate-700 mb-1">
            Confirmation Token
          </label>
          <input
            id={`${fid}-hdel`}
            type="text"
            spellCheck={false}
            value={hardDeleteInput}
            onChange={(e) => setHardDeleteInput(e.target.value)}
            placeholder={expectedHardDeleteToken}
            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
          />
        </div>
      </ConfirmDialog>

      {/* BULK CHANGE ROLE MODAL */}
      <AdminDialog
        open={Boolean(bulkRoleRows)}
        onClose={() => setBulkRoleRows(null)}
        title={`Bulk Change Role (${bulkRoleRows?.length ?? 0} selected)`}
        description="Assign a target role to all selected accounts. Self-demotion and last super_admin safeguards remain enforced server-side."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkRoleRows(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                if (!bulkRoleRows || !bulkRoleClear) return;
                const rows = bulkRoleRows;
                const clear = bulkRoleClear;
                setBulkRoleRows(null);
                await executeBulkOperation('role_change', rows, clear, { role: bulkTargetRole });
              }}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
            >
              Apply Role Change
            </button>
          </>
        }
      >
        <div>
          <label htmlFor={`${fid}-brole`} className="block text-xs font-semibold text-slate-700 mb-1">
            Target Role
          </label>
          <select
            id={`${fid}-brole`}
            value={bulkTargetRole}
            onChange={(e) => setBulkTargetRole(e.target.value as UserRole)}
            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            {assignableRoles.map((r) => (
              <option key={r} value={r}>
                {getRoleLabel(r)}
              </option>
            ))}
          </select>
        </div>
      </AdminDialog>

      {/* BULK DEACTIVATE CONFIRM */}
      <ConfirmDialog
        open={Boolean(bulkDeactivateRows)}
        onClose={() => setBulkDeactivateRows(null)}
        onConfirm={async () => {
          if (!bulkDeactivateRows || !bulkDeactivateClear) return;
          const rows = bulkDeactivateRows;
          const clear = bulkDeactivateClear;
          const reason = bulkDeactivateReason.trim() || undefined;
          setBulkDeactivateRows(null);
          await executeBulkOperation('deactivate', rows, clear, { reason });
        }}
        busy={submitting}
        variant="danger"
        title={`Bulk Deactivate (${bulkDeactivateRows?.length ?? 0} selected)`}
        message="Selected accounts will be banned in Supabase Auth and marked inactive. Your own account and the last active Super Admin are protected."
        confirmLabel="Deactivate Selected"
      >
        <div>
          <label htmlFor={`${fid}-bdreason`} className="block text-xs font-semibold text-slate-700 mb-1">
            Deactivation Reason (Optional)
          </label>
          <input
            id={`${fid}-bdreason`}
            type="text"
            value={bulkDeactivateReason}
            onChange={(e) => setBulkDeactivateReason(e.target.value)}
            placeholder="Quarterly access review…"
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </ConfirmDialog>

      {/* BULK RESULTS PER-ITEM SUMMARY MODAL */}
      <AdminDialog
        open={Boolean(bulkSummary)}
        onClose={() => setBulkSummary(null)}
        title={`Bulk Operation Results: ${bulkSummary?.operation ?? ''}`}
        description={
          bulkSummary
            ? `${bulkSummary.succeeded} succeeded, ${bulkSummary.failed} skipped or blocked by policy.`
            : undefined
        }
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setBulkSummary(null)}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
          >
            Close
          </button>
        }
      >
        {bulkSummary && (
          <ul role="list" className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {bulkSummary.results.map((item) => (
              <li
                key={item.user_id}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {userEmailMap.get(item.user_id) || item.user_id}
                  </p>
                  <p className="text-slate-600">{item.message}</p>
                </div>
                <AdminStatusPill
                  label={item.ok ? 'Succeeded' : 'Skipped'}
                  tone={item.ok ? 'emerald' : 'amber'}
                />
              </li>
            ))}
          </ul>
        )}
      </AdminDialog>

      {/* EDIT ROLE DEFINITION MODAL (SUPER ADMIN) */}
      <AdminDialog
        open={Boolean(editRoleTarget)}
        onClose={() => setEditRoleTarget(null)}
        title={`Edit Role: ${editRoleTarget?.display_name ?? ''}`}
        description={editRoleTarget ? `Role key: ${editRoleTarget.role}` : undefined}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditRoleTarget(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-role-form"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {submitting ? 'Saving…' : 'Save Role'}
            </button>
          </>
        }
      >
        <form id="edit-role-form" onSubmit={(e) => void handleUpdateRole(e)} className="space-y-4">
          <div>
            <label htmlFor={`${fid}-rdname`} className="block text-xs font-semibold text-slate-700 mb-1">
              Display Name
            </label>
            <input
              id={`${fid}-rdname`}
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={editRoleForm.display_name}
              onChange={(e) => setEditRoleForm((p) => ({ ...p, display_name: e.target.value }))}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-rdesc`} className="block text-xs font-semibold text-slate-700 mb-1">
              Role Scope &amp; Description
            </label>
            <textarea
              id={`${fid}-rdesc`}
              rows={3}
              maxLength={500}
              value={editRoleForm.description}
              onChange={(e) => setEditRoleForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-rrank`} className="block text-xs font-semibold text-slate-700 mb-1">
              Hierarchy Rank (Higher = Greater Authority)
            </label>
            <input
              id={`${fid}-rrank`}
              type="number"
              min={editRoleTarget?.role === 'super_admin' ? rankBounds.maxOtherRank + 1 : 0}
              max={
                editRoleTarget?.role === 'super_admin'
                  ? 1000
                  : Math.max(0, rankBounds.superRank - 1)
              }
              step={1}
              required
              value={editRoleForm.rank}
              onChange={(e) => setEditRoleForm((p) => ({ ...p, rank: Number(e.target.value) }))}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
            <p className="text-[11px] text-slate-600 mt-1 tabular-nums">
              {editRoleTarget?.role === 'super_admin'
                ? `Must remain above ${rankBounds.maxOtherRank} (highest non-Super Admin rank).`
                : `Valid range: 0 to ${Math.max(0, rankBounds.superRank - 1)} (below Super Admin rank ${rankBounds.superRank}).`}
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              disabled={editRoleTarget?.role === 'super_admin'}
              checked={editRoleTarget?.role === 'super_admin' ? true : editRoleForm.is_staff}
              onChange={(e) => setEditRoleForm((p) => ({ ...p, is_staff: e.target.checked }))}
              className="w-4 h-4 accent-[#0C6460] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
            Grants Staff Admin Console Access
          </label>
          {editRoleTarget?.role === 'super_admin' && (
            <p className="text-xs text-slate-600">
              Super Admin always retains staff console access and must keep the highest rank.
            </p>
          )}
        </form>
      </AdminDialog>

      {/* ASSIGN USERS TO ROLE MODAL (SUPER ADMIN) */}
      <AdminDialog
        open={Boolean(assignRoleTarget)}
        onClose={() => setAssignRoleTarget(null)}
        title={`Assign Users to ${assignRoleTarget?.display_name ?? ''}`}
        description="Select one or more accounts below to move them into this role. Self-demotion and last active Super Admin safeguards are enforced server-side."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignRoleTarget(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || assignSelectedIds.size === 0}
              onClick={() => void handleAssignRoleMembers()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {submitting
                ? 'Assigning…'
                : `Assign ${formatNumber(assignSelectedIds.size)} User${assignSelectedIds.size === 1 ? '' : 's'}`}
            </button>
          </>
        }
      >
        {assignRoleTarget && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Filter users to assign"
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Search by name, email, or current role…"
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'unassigned', label: 'Not in role' },
                    { key: 'assigned', label: 'In role' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={assignFilter === tab.key}
                    onClick={() => setAssignFilter(tab.key)}
                    className={`min-h-[44px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                      assignFilter === tab.key
                        ? 'bg-[#0C6460] text-white border-[#0C6460]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="tabular-nums">
                Showing {formatNumber(filteredAssignUsers.length)} of {formatNumber(users.length)} accounts ·{' '}
                <strong className="text-slate-900">{formatNumber(assignSelectedIds.size)} selected</strong>
              </span>
              {assignSelectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setAssignSelectedIds(new Set())}
                  className="min-h-[44px] px-2.5 py-1 text-xs font-semibold text-[#0C6460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                >
                  Clear selection
                </button>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
              {filteredAssignUsers.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-600">
                  No users match the current filter.
                </p>
              ) : (
                filteredAssignUsers.map((u) => {
                  const alreadyInRole = u.role === assignRoleTarget.role;
                  const checked = assignSelectedIds.has(u.id);
                  return (
                    <label
                      key={u.id}
                      className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-4 py-2.5 min-h-[52px] cursor-pointer hover:bg-slate-50 ${
                        checked ? 'bg-[#EFFDFC]/70' : ''
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setAssignSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(u.id)) next.delete(u.id);
                              else next.add(u.id);
                              return next;
                            });
                          }}
                          className="w-4 h-4 rounded border-slate-400 accent-[#0C6460] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {u.full_name}
                            </span>
                            {u.id === actor.id && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 shrink-0">
                                You
                              </span>
                            )}
                          </span>
                          <span className="block text-xs text-slate-600 truncate">{u.email}</span>
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border whitespace-nowrap ${ROLE_BADGE_CLASSES[u.role]}`}
                        >
                          {getRoleLabel(u.role)}
                        </span>
                        {alreadyInRole && (
                          <AdminStatusPill label="Current" tone="emerald" />
                        )}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}
      </AdminDialog>

      {/* FALLBACK RECOVERY LINK DIALOG */}
      <AdminDialog
        open={Boolean(recoveryInfo)}
        onClose={() => setRecoveryInfo(null)}
        title="Password Recovery Link Generated"
        description={`Share this one-time link securely with ${recoveryInfo?.email ?? ''}.`}
        size="sm"
        footer={
          <button
            type="button"
            onClick={() => setRecoveryInfo(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] rounded-lg"
          >
            Close
          </button>
        }
      >
        {recoveryInfo && (
          <div className="space-y-3">
            <p className="text-xs font-mono break-all p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-800">
              {recoveryInfo.link}
            </p>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(recoveryInfo.link);
                notify('success', 'Recovery link copied.');
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Copy Recovery Link
            </button>
          </div>
        )}
      </AdminDialog>
    </div>
  );
}

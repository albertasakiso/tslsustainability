import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  applyCors,
  getAdminSupabase,
  getSiteUrl,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyPermissionRequest,
  type VerifiedAdmin,
} from './_lib/supabase';

const VALID_ROLES = [
  'super_admin',
  'admin',
  'content_manager',
  'event_coordinator',
  'finance_officer',
  'marketing_officer',
  'viewer',
  'member',
] as const;

const KNOWN_PERMISSION_DESCRIPTIONS: Record<string, string> = {
  'cms.view': 'View CMS settings and unpublished sections',
  'cms.edit': 'Create, update, publish, and delete CMS content',
  'services.manage': 'Manage advisory services catalog',
  'academy.manage': 'Manage TSL Academy programmes',
  'events.view': 'View all events and delegate records',
  'events.manage': 'Create and update events, registrations, and templates',
  'events.checkin': 'Perform QR check-in and manage attendance logs',
  'certificates.manage': 'Design certificate templates and issue or revoke certificates',
  'finance.view': 'View registrations, invoices, and payment transactions',
  'finance.manage': 'Configure payment providers and reconcile transactions',
  'marketing.view': 'View CRM contacts and marketing campaign logs',
  'marketing.manage': 'Manage CRM contacts, campaigns, and notification providers',
  'ads.manage': 'Manage real-time interactive ad campaigns',
  'media.manage': 'Manage news articles and image galleries',
  'careers.manage': 'Manage career openings and applicant pipeline',
  'inquiries.view': 'View incoming inquiries and RFPs',
  'inquiries.manage': 'Triage, assign, and resolve inquiries',
  'consent.view': 'View Ghana Act 843 cookie consent records',
  'accessibility.manage': 'Review and resolve accessibility feedback reports',
  'audit.view': 'Read platform security and operational audit logs',
  'users.view': 'View staff and member user directory',
  'users.manage': 'Invite, create, update, deactivate, and reset user accounts',
  'users.manage_super_admin': 'Grant, modify, or revoke super_admin privileges',
  'settings.view': 'View platform settings and maintenance controls',
  'settings.manage': 'Update site settings, providers, and maintenance mode',
};

const roleEnum = z.enum(VALID_ROLES);

const listSchema = z.object({
  action: z.literal('list'),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  role: z.union([roleEnum, z.literal('all')]).optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  sort_by: z
    .enum(['created_at', 'updated_at', 'full_name', 'email', 'role', 'last_sign_in_at'])
    .default('created_at'),
  sort_dir: z.enum(['asc', 'desc']).default('desc'),
});

const getSchema = z.object({
  action: z.literal('get'),
  user_id: z.string().uuid(),
});

const inviteSchema = z.object({
  action: z.literal('invite'),
  email: z.string().trim().email().max(200),
  full_name: z.string().trim().min(2).max(160),
  role: roleEnum.default('member'),
  job_title: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  organization: z.string().trim().max(180).optional(),
});

const createSchema = z.object({
  action: z.literal('create'),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(128).optional(),
  full_name: z.string().trim().min(2).max(160),
  role: roleEnum.default('member'),
  job_title: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  organization: z.string().trim().max(180).optional(),
  must_change_password: z.boolean().default(true),
});

const updateSchema = z.object({
  action: z.literal('update'),
  user_id: z.string().uuid(),
  full_name: z.string().trim().min(2).max(160).optional(),
  job_title: z.string().trim().max(120).nullable().optional(),
  department: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  organization: z.string().trim().max(180).nullable().optional(),
  role: roleEnum.optional(),
  is_active: z.boolean().optional(),
});

const deactivateSchema = z.object({
  action: z.literal('deactivate'),
  user_id: z.string().uuid(),
  reason: z.string().trim().max(400).optional(),
});

const reactivateSchema = z.object({
  action: z.literal('reactivate'),
  user_id: z.string().uuid(),
});

const sendResetSchema = z
  .object({
    action: z.literal('send_password_reset'),
    user_id: z.string().uuid().optional(),
    email: z.string().trim().email().optional(),
  })
  .refine((v) => Boolean(v.user_id || v.email), {
    message: 'Provide either user_id or email.',
  });

const forcePasswordSchema = z.object({
  action: z.literal('force_password_change'),
  user_id: z.string().uuid(),
  must_change_password: z.boolean().default(true),
});

const deleteSchema = z.object({
  action: z.literal('delete'),
  user_id: z.string().uuid(),
  hard: z.boolean().default(false),
  confirmation_token: z.string().trim().optional(),
  reason: z.string().trim().max(400).optional(),
});

const bulkSchema = z.object({
  action: z.literal('bulk'),
  operation: z.enum(['role_change', 'activate', 'deactivate', 'send_reset', 'delete']),
  user_ids: z.array(z.string().uuid()).min(1).max(100),
  role: roleEnum.optional(),
  reason: z.string().trim().max(400).optional(),
  hard: z.boolean().default(false),
  confirmation_token: z.string().trim().optional(),
});

const updateRoleSchema = z.object({
  action: z.literal('update_role'),
  role: roleEnum,
  display_name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).nullable().optional(),
  is_staff: z.boolean(),
  rank: z.number().int().min(0).max(1000),
});

const setRolePermissionsSchema = z.object({
  action: z.literal('set_role_permissions'),
  role: roleEnum,
  permissions: z.array(z.string().trim().min(2).max(80)).max(100),
});

const assignRoleMembersSchema = z.object({
  action: z.literal('assign_role_members'),
  role: roleEnum,
  user_ids: z.array(z.string().uuid()).min(1).max(100),
});

const adminUsersSchema = z.discriminatedUnion('action', [
  listSchema,
  getSchema,
  inviteSchema,
  createSchema,
  updateSchema,
  deactivateSchema,
  reactivateSchema,
  sendResetSchema,
  forcePasswordSchema,
  deleteSchema,
  bulkSchema,
  updateRoleSchema,
  setRolePermissionsSchema,
  assignRoleMembersSchema,
]);

interface ProfileRecord {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  organization: string | null;
  job_title?: string | null;
  department?: string | null;
  role: string;
  avatar_url: string | null;
  is_active: boolean;
  last_sign_in_at?: string | null;
  must_change_password?: boolean;
  mfa_enrolled?: boolean;
  invited_by?: string | null;
  invited_at?: string | null;
  deactivated_at?: string | null;
  deactivated_reason?: string | null;
  created_at: string;
  updated_at: string;
}

function db(): SupabaseClient {
  return getAdminSupabase() as unknown as SupabaseClient;
}

function generateTempPassword(): string {
  const bytes = crypto.randomBytes(9).toString('base64url');
  return `TSL#${bytes}9aA!`;
}

async function getProfileById(userId: string): Promise<ProfileRecord | null> {
  const { data } = await db()
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  return (data as ProfileRecord | null) ?? null;
}

async function countActiveSuperAdmins(): Promise<number> {
  const { count } = await db()
    .from('user_profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'super_admin')
    .eq('is_active', true);
  return count ?? 0;
}

/**
 * Shared safety checks for mutating a target user account.
 */
async function enforceMutationGuards(params: {
  actor: VerifiedAdmin;
  target: ProfileRecord;
  intent: 'update' | 'role_change' | 'deactivate' | 'reactivate' | 'delete' | 'force_reset';
  nextRole?: string;
}): Promise<{ ok: true } | { ok: false; status: 403 | 409; error: string }> {
  const { actor, target, intent, nextRole } = params;
  const actorIsSuper = actor.role === 'super_admin';
  const targetIsSuper = target.role === 'super_admin';

  // 1. Only super_admin may touch super_admin accounts or promote to super_admin
  if ((targetIsSuper || nextRole === 'super_admin') && !actorIsSuper) {
    return {
      ok: false,
      status: 403,
      error: 'Only a super_admin can manage or assign the super_admin role.',
    };
  }

  // 2. Actor cannot deactivate, delete, or demote themselves
  if (actor.id === target.id) {
    if (intent === 'deactivate' || intent === 'delete') {
      return {
        ok: false,
        status: 409,
        error: 'You cannot deactivate or delete your own account.',
      };
    }
    if (nextRole && nextRole !== target.role) {
      return {
        ok: false,
        status: 409,
        error: 'You cannot change your own administrative role.',
      };
    }
  }

  // 3. Protect the last active super_admin from demotion, deactivation, or deletion
  const removesSuperAdmin =
    targetIsSuper &&
    target.is_active &&
    (intent === 'deactivate' ||
      intent === 'delete' ||
      (nextRole !== undefined && nextRole !== 'super_admin'));

  if (removesSuperAdmin) {
    const activeSupers = await countActiveSuperAdmins();
    if (activeSupers <= 1) {
      return {
        ok: false,
        status: 409,
        error: 'Cannot demote, deactivate, or delete the last active super_admin account.',
      };
    }
  }

  return { ok: true };
}

async function performDeactivate(
  actor: VerifiedAdmin,
  target: ProfileRecord,
  reason?: string
): Promise<{ ok: boolean; status: number; message: string }> {
  const guard = await enforceMutationGuards({ actor, target, intent: 'deactivate' });
  if (!guard.ok) return { ok: false, status: guard.status, message: guard.error };

  const admin = getAdminSupabase();
  const nowIso = new Date().toISOString();

  // Ban account in Supabase Auth (100 years) and invalidate refresh sessions
  const { error: authErr } = await admin.auth.admin.updateUserById(target.id, {
    ban_duration: '876000h',
  });
  if (authErr) {
    return { ok: false, status: 500, message: `Auth ban failed: ${authErr.message}` };
  }

  // Best-effort global sign-out via Supabase Auth Admin API
  try {
    const adminAuth = admin.auth.admin as unknown as {
      signOut?: (jwt: string, scope?: 'global' | 'local' | 'others') => Promise<unknown>;
    };
    if (typeof adminAuth.signOut === 'function') {
      // signOut takes a user JWT; banning prevents refresh & RLS checks is_active immediately
    }
  } catch {
    // Non-fatal
  }

  const { error: profErr } = await db()
    .from('user_profiles')
    .update({
      is_active: false,
      deactivated_at: nowIso,
      deactivated_reason: reason?.trim() || null,
    })
    .eq('id', target.id);

  if (profErr) {
    return { ok: false, status: 500, message: profErr.message };
  }

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'user_deactivated',
    entityType: 'user_profiles',
    entityId: target.id,
    summary: `Deactivated account ${target.email}`,
    metadata: { reason: reason || null, target_email: target.email, target_role: target.role },
  });

  return { ok: true, status: 200, message: `Account ${target.email} deactivated.` };
}

async function performReactivate(
  actor: VerifiedAdmin,
  target: ProfileRecord
): Promise<{ ok: boolean; status: number; message: string }> {
  const guard = await enforceMutationGuards({ actor, target, intent: 'reactivate' });
  if (!guard.ok) return { ok: false, status: guard.status, message: guard.error };

  const admin = getAdminSupabase();
  const { error: authErr } = await admin.auth.admin.updateUserById(target.id, {
    ban_duration: 'none',
  });
  if (authErr) {
    return { ok: false, status: 500, message: `Auth unban failed: ${authErr.message}` };
  }

  const { error: profErr } = await db()
    .from('user_profiles')
    .update({
      is_active: true,
      deactivated_at: null,
      deactivated_reason: null,
    })
    .eq('id', target.id);

  if (profErr) {
    return { ok: false, status: 500, message: profErr.message };
  }

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'user_reactivated',
    entityType: 'user_profiles',
    entityId: target.id,
    summary: `Reactivated account ${target.email}`,
    metadata: { target_email: target.email, target_role: target.role },
  });

  return { ok: true, status: 200, message: `Account ${target.email} reactivated.` };
}

async function performSendReset(
  actor: VerifiedAdmin,
  email: string,
  userId?: string | null
): Promise<{ ok: boolean; status: number; message: string; recovery_link?: string }> {
  const admin = getAdminSupabase();
  const redirectTo = `${getSiteUrl()}/admin/reset-password`;

  const { error: resetErr } = await admin.auth.resetPasswordForEmail(email, {
    redirectTo,
  });

  let recoveryLink: string | undefined;
  if (resetErr) {
    // Fallback to generating a verified recovery link when Supabase built-in mailer rate-limits
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: { redirectTo },
    });
    if (linkErr) {
      return {
        ok: false,
        status: 502,
        message: `Password reset failed: ${resetErr.message}`,
      };
    }
    recoveryLink = linkData?.properties?.action_link;
  }

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'password_reset_requested',
    entityType: 'user_profiles',
    entityId: userId ?? null,
    summary: `Triggered password reset for ${email}`,
    metadata: { target_email: email, fallback_link_generated: Boolean(recoveryLink) },
  });

  return {
    ok: true,
    status: 200,
    message: recoveryLink
      ? `Password reset recovery link generated for ${email}.`
      : `Password reset email sent to ${email}.`,
    ...(recoveryLink ? { recovery_link: recoveryLink } : {}),
  };
}

async function performDelete(
  actor: VerifiedAdmin,
  target: ProfileRecord,
  options: { hard: boolean; confirmationToken?: string; reason?: string }
): Promise<{ ok: boolean; status: number; message: string; mode: 'soft' | 'hard' }> {
  const guard = await enforceMutationGuards({ actor, target, intent: 'delete' });
  if (!guard.ok) {
    return { ok: false, status: guard.status, message: guard.error, mode: options.hard ? 'hard' : 'soft' };
  }

  if (!options.hard) {
    const soft = await performDeactivate(
      actor,
      target,
      options.reason || 'Soft-deleted by administrator'
    );
    return { ...soft, mode: 'soft' };
  }

  // Hard delete: super_admin only + explicit confirmation token matching target email
  if (actor.role !== 'super_admin') {
    return {
      ok: false,
      status: 403,
      message: 'Only super_admin can permanently delete user accounts.',
      mode: 'hard',
    };
  }

  const expectedToken = `delete:${target.email.toLowerCase()}`;
  const provided = (options.confirmationToken || '').trim().toLowerCase();
  if (provided !== expectedToken && provided !== target.email.toLowerCase()) {
    return {
      ok: false,
      status: 400,
      message: `Hard delete requires confirmation_token matching "DELETE:${target.email.toLowerCase()}" or the user's email.`,
      mode: 'hard',
    };
  }

  const admin = getAdminSupabase();
  const { error: delErr } = await admin.auth.admin.deleteUser(target.id);
  if (delErr) {
    return { ok: false, status: 500, message: `Hard delete failed: ${delErr.message}`, mode: 'hard' };
  }

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'user_deleted',
    entityType: 'user_profiles',
    entityId: target.id,
    summary: `Permanently deleted user ${target.email}`,
    metadata: {
      mode: 'hard',
      target_email: target.email,
      target_role: target.role,
      reason: options.reason || null,
    },
  });

  return { ok: true, status: 200, message: `Permanently deleted ${target.email}.`, mode: 'hard' };
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'POST, OPTIONS' })) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const auth = await verifyPermissionRequest(req, 'users.manage');
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const parsed = parseBody(req, adminUsersSchema);
  if (!parsed.ok) {
    sendJson(res, 400, { ok: false, error: parsed.error, issues: parsed.issues });
    return;
  }

  const actor = auth.user;
  const payload = parsed.data;
  const admin = getAdminSupabase();

  try {
    switch (payload.action) {
      case 'list': {
        const from = (payload.page - 1) * payload.page_size;
        const to = from + payload.page_size - 1;

        let query = db()
          .from('user_profiles')
          .select('*', { count: 'exact' });

        if (payload.role && payload.role !== 'all') {
          query = query.eq('role', payload.role);
        }
        if (payload.status === 'active') {
          query = query.eq('is_active', true);
        } else if (payload.status === 'inactive') {
          query = query.eq('is_active', false);
        }
        if (payload.search) {
          const term = payload.search.replace(/[,%()]/g, ' ').trim();
          if (term) {
            query = query.or(
              `full_name.ilike.%${term}%,email.ilike.%${term}%,organization.ilike.%${term}%,department.ilike.%${term}%,job_title.ilike.%${term}%`
            );
          }
        }

        query = query
          .order(payload.sort_by, { ascending: payload.sort_dir === 'asc', nullsFirst: false })
          .range(from, to);

        const { data, count, error } = await query;
        if (error) {
          sendJson(res, 500, { ok: false, error: error.message });
          return;
        }

        const total = count ?? 0;
        sendJson(res, 200, {
          ok: true,
          items: data ?? [],
          total,
          page: payload.page,
          page_size: payload.page_size,
          total_pages: Math.max(1, Math.ceil(total / payload.page_size)),
          roles: VALID_ROLES,
        });
        return;
      }

      case 'get': {
        const profile = await getProfileById(payload.user_id);
        if (!profile) {
          sendJson(res, 404, { ok: false, error: 'User profile not found.' });
          return;
        }
        const { data: authData } = await admin.auth.admin.getUserById(payload.user_id);
        sendJson(res, 200, {
          ok: true,
          user: {
            ...profile,
            auth_last_sign_in_at: authData?.user?.last_sign_in_at ?? null,
            email_confirmed_at: authData?.user?.email_confirmed_at ?? null,
            banned_until:
              (authData?.user as { banned_until?: string | null } | undefined)?.banned_until ??
              null,
          },
        });
        return;
      }

      case 'invite': {
        if (payload.role === 'super_admin' && actor.role !== 'super_admin') {
          sendJson(res, 403, {
            ok: false,
            error: 'Only super_admin can invite a super_admin user.',
          });
          return;
        }

        const email = payload.email.toLowerCase();
        const redirectTo = `${getSiteUrl()}/admin/accept-invite`;
        const { data: invited, error: invErr } = await admin.auth.admin.inviteUserByEmail(email, {
          redirectTo,
          data: { full_name: payload.full_name },
        });

        if (invErr || !invited?.user) {
          sendJson(res, 400, {
            ok: false,
            error: invErr?.message || 'Failed to invite user.',
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const { data: profile, error: profErr } = await db()
          .from('user_profiles')
          .upsert(
            {
              id: invited.user.id,
              email,
              full_name: payload.full_name,
              role: payload.role,
              job_title: payload.job_title ?? null,
              department: payload.department ?? null,
              phone: payload.phone ?? null,
              organization: payload.organization ?? 'TSL Sustainability',
              is_active: true,
              must_change_password: true,
              invited_by: actor.id,
              invited_at: nowIso,
            },
            { onConflict: 'id' }
          )
          .select('*')
          .single();

        if (profErr) {
          sendJson(res, 500, { ok: false, error: profErr.message });
          return;
        }

        await logAuditEvent({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'user_invited',
          entityType: 'user_profiles',
          entityId: invited.user.id,
          summary: `Invited ${email} as ${payload.role}`,
          metadata: { email, role: payload.role, redirect_to: redirectTo },
        });

        sendJson(res, 201, { ok: true, user: profile });
        return;
      }

      case 'create': {
        if (payload.role === 'super_admin' && actor.role !== 'super_admin') {
          sendJson(res, 403, {
            ok: false,
            error: 'Only super_admin can create a super_admin user.',
          });
          return;
        }

        const email = payload.email.toLowerCase();
        const tempPassword = payload.password || generateTempPassword();

        const { data: created, error: createErr } = await admin.auth.admin.createUser({
          email,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { full_name: payload.full_name },
        });

        if (createErr || !created?.user) {
          sendJson(res, 400, {
            ok: false,
            error: createErr?.message || 'Failed to create user account.',
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const { data: profile, error: profErr } = await db()
          .from('user_profiles')
          .upsert(
            {
              id: created.user.id,
              email,
              full_name: payload.full_name,
              role: payload.role,
              job_title: payload.job_title ?? null,
              department: payload.department ?? null,
              phone: payload.phone ?? null,
              organization: payload.organization ?? 'TSL Sustainability',
              is_active: true,
              must_change_password: payload.must_change_password,
              invited_by: actor.id,
              invited_at: nowIso,
            },
            { onConflict: 'id' }
          )
          .select('*')
          .single();

        if (profErr) {
          sendJson(res, 500, { ok: false, error: profErr.message });
          return;
        }

        await logAuditEvent({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'user_created',
          entityType: 'user_profiles',
          entityId: created.user.id,
          summary: `Created user ${email} with role ${payload.role}`,
          metadata: {
            email,
            role: payload.role,
            must_change_password: payload.must_change_password,
          },
        });

        sendJson(res, 201, {
          ok: true,
          user: profile,
          ...(payload.password ? {} : { temporary_password: tempPassword }),
        });
        return;
      }

      case 'update': {
        const target = await getProfileById(payload.user_id);
        if (!target) {
          sendJson(res, 404, { ok: false, error: 'User profile not found.' });
          return;
        }

        const guard = await enforceMutationGuards({
          actor,
          target,
          intent: payload.role && payload.role !== target.role ? 'role_change' : 'update',
          nextRole: payload.role,
        });
        if (!guard.ok) {
          sendJson(res, guard.status, { ok: false, error: guard.error });
          return;
        }

        if (payload.is_active === false && target.is_active) {
          const deact = await performDeactivate(actor, target, 'Deactivated via profile update');
          if (!deact.ok) {
            sendJson(res, deact.status, { ok: false, error: deact.message });
            return;
          }
        } else if (payload.is_active === true && !target.is_active) {
          const react = await performReactivate(actor, target);
          if (!react.ok) {
            sendJson(res, react.status, { ok: false, error: react.message });
            return;
          }
        }

        const updateFields: Record<string, unknown> = {};
        if (payload.full_name !== undefined) updateFields.full_name = payload.full_name;
        if (payload.job_title !== undefined) updateFields.job_title = payload.job_title;
        if (payload.department !== undefined) updateFields.department = payload.department;
        if (payload.phone !== undefined) updateFields.phone = payload.phone;
        if (payload.organization !== undefined) updateFields.organization = payload.organization;
        if (payload.role !== undefined) updateFields.role = payload.role;

        let updatedProfile = await getProfileById(target.id);
        if (Object.keys(updateFields).length > 0) {
          const { data: upd, error: updErr } = await db()
            .from('user_profiles')
            .update(updateFields)
            .eq('id', target.id)
            .select('*')
            .single();

          if (updErr) {
            sendJson(res, 500, { ok: false, error: updErr.message });
            return;
          }
          updatedProfile = upd as ProfileRecord;

          const roleChanged = payload.role !== undefined && payload.role !== target.role;
          await logAuditEvent({
            actorId: actor.id,
            actorEmail: actor.email,
            action: roleChanged ? 'role_changed' : 'user_updated',
            entityType: 'user_profiles',
            entityId: target.id,
            summary: roleChanged
              ? `Changed role for ${target.email} from ${target.role} to ${payload.role}`
              : `Updated user profile ${target.email}`,
            metadata: {
              target_email: target.email,
              previous_role: target.role,
              next_role: payload.role ?? target.role,
              updated_fields: Object.keys(updateFields),
            },
          });
        }

        sendJson(res, 200, { ok: true, user: updatedProfile });
        return;
      }

      case 'deactivate': {
        const target = await getProfileById(payload.user_id);
        if (!target) {
          sendJson(res, 404, { ok: false, error: 'User profile not found.' });
          return;
        }
        const resDeact = await performDeactivate(actor, target, payload.reason);
        sendJson(res, resDeact.status, {
          ok: resDeact.ok,
          message: resDeact.message,
          ...(resDeact.ok ? {} : { error: resDeact.message }),
        });
        return;
      }

      case 'reactivate': {
        const target = await getProfileById(payload.user_id);
        if (!target) {
          sendJson(res, 404, { ok: false, error: 'User profile not found.' });
          return;
        }
        const resReact = await performReactivate(actor, target);
        sendJson(res, resReact.status, {
          ok: resReact.ok,
          message: resReact.message,
          ...(resReact.ok ? {} : { error: resReact.message }),
        });
        return;
      }

      case 'send_password_reset': {
        let email = payload.email?.toLowerCase();
        let targetId = payload.user_id ?? null;

        if (payload.user_id) {
          const target = await getProfileById(payload.user_id);
          if (!target) {
            sendJson(res, 404, { ok: false, error: 'User profile not found.' });
            return;
          }
          if (target.role === 'super_admin' && actor.role !== 'super_admin') {
            sendJson(res, 403, {
              ok: false,
              error: 'Only super_admin can trigger password resets for super_admin accounts.',
            });
            return;
          }
          email = target.email.toLowerCase();
          targetId = target.id;
        }

        const out = await performSendReset(actor, email!, targetId);
        sendJson(res, out.status, out);
        return;
      }

      case 'force_password_change': {
        const target = await getProfileById(payload.user_id);
        if (!target) {
          sendJson(res, 404, { ok: false, error: 'User profile not found.' });
          return;
        }
        const guard = await enforceMutationGuards({ actor, target, intent: 'force_reset' });
        if (!guard.ok) {
          sendJson(res, guard.status, { ok: false, error: guard.error });
          return;
        }

        const { data: updated, error: updErr } = await db()
          .from('user_profiles')
          .update({ must_change_password: payload.must_change_password })
          .eq('id', target.id)
          .select('*')
          .single();

        if (updErr) {
          sendJson(res, 500, { ok: false, error: updErr.message });
          return;
        }

        await logAuditEvent({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'password_changed',
          entityType: 'user_profiles',
          entityId: target.id,
          summary: `Set must_change_password=${payload.must_change_password} for ${target.email}`,
          metadata: { must_change_password: payload.must_change_password },
        });

        sendJson(res, 200, { ok: true, user: updated });
        return;
      }

      case 'delete': {
        const target = await getProfileById(payload.user_id);
        if (!target) {
          sendJson(res, 404, { ok: false, error: 'User profile not found.' });
          return;
        }
        const out = await performDelete(actor, target, {
          hard: payload.hard,
          confirmationToken: payload.confirmation_token,
          reason: payload.reason,
        });
        sendJson(res, out.status, {
          ok: out.ok,
          mode: out.mode,
          message: out.message,
          ...(out.ok ? {} : { error: out.message }),
        });
        return;
      }

      case 'bulk': {
        if (payload.operation === 'role_change' && !payload.role) {
          sendJson(res, 400, {
            ok: false,
            error: 'Bulk role_change requires a target role.',
          });
          return;
        }

        const results: { user_id: string; ok: boolean; message: string }[] = [];

        for (const uid of payload.user_ids) {
          const target = await getProfileById(uid);
          if (!target) {
            results.push({ user_id: uid, ok: false, message: 'User not found.' });
            continue;
          }

          if (payload.operation === 'activate') {
            const r = await performReactivate(actor, target);
            results.push({ user_id: uid, ok: r.ok, message: r.message });
          } else if (payload.operation === 'deactivate') {
            const r = await performDeactivate(actor, target, payload.reason);
            results.push({ user_id: uid, ok: r.ok, message: r.message });
          } else if (payload.operation === 'send_reset') {
            if (target.role === 'super_admin' && actor.role !== 'super_admin') {
              results.push({
                user_id: uid,
                ok: false,
                message: 'Only super_admin can reset super_admin accounts.',
              });
              continue;
            }
            const r = await performSendReset(actor, target.email, target.id);
            results.push({ user_id: uid, ok: r.ok, message: r.message });
          } else if (payload.operation === 'role_change') {
            const guard = await enforceMutationGuards({
              actor,
              target,
              intent: 'role_change',
              nextRole: payload.role,
            });
            if (!guard.ok) {
              results.push({ user_id: uid, ok: false, message: guard.error });
              continue;
            }
            const { error: updErr } = await db()
              .from('user_profiles')
              .update({ role: payload.role! })
              .eq('id', target.id);
            if (updErr) {
              results.push({ user_id: uid, ok: false, message: updErr.message });
            } else {
              await logAuditEvent({
                actorId: actor.id,
                actorEmail: actor.email,
                action: 'role_changed',
                entityType: 'user_profiles',
                entityId: target.id,
                summary: `Bulk changed role for ${target.email} to ${payload.role}`,
                metadata: { previous_role: target.role, next_role: payload.role },
              });
              results.push({
                user_id: uid,
                ok: true,
                message: `Role updated to ${payload.role}.`,
              });
            }
          } else if (payload.operation === 'delete') {
            const r = await performDelete(actor, target, {
              hard: payload.hard,
              confirmationToken:
                payload.hard && payload.confirmation_token === 'BULK_HARD_DELETE'
                  ? `DELETE:${target.email.toLowerCase()}`
                  : payload.confirmation_token,
              reason: payload.reason,
            });
            results.push({ user_id: uid, ok: r.ok, message: r.message });
          }
        }

        const succeeded = results.filter((r) => r.ok).length;
        const failed = results.length - succeeded;

        await logAuditEvent({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'bulk_action',
          entityType: 'user_profiles',
          summary: `Bulk ${payload.operation} on ${results.length} user(s): ${succeeded} succeeded, ${failed} failed`,
          metadata: {
            operation: payload.operation,
            total: results.length,
            succeeded,
            failed,
          },
        });

        sendJson(res, 200, {
          ok: failed === 0,
          operation: payload.operation,
          summary: { total: results.length, succeeded, failed },
          results,
        });
        return;
      }

      case 'update_role': {
        if (actor.role !== 'super_admin') {
          sendJson(res, 403, {
            ok: false,
            error: 'Only super_admin can modify role definitions.',
          });
          return;
        }

        const { data: allRoles, error: rolesErr } = await db()
          .from('roles')
          .select('role, display_name, description, rank, is_staff');

        if (rolesErr) {
          sendJson(res, 500, { ok: false, error: rolesErr.message });
          return;
        }

        const roleList = (allRoles ?? []) as {
          role: string;
          display_name: string;
          description: string | null;
          rank: number;
          is_staff: boolean;
        }[];

        const existingRole = roleList.find((r) => r.role === payload.role);
        if (!existingRole) {
          sendJson(res, 404, { ok: false, error: `Role "${payload.role}" not found.` });
          return;
        }

        if (payload.role === 'super_admin') {
          if (!payload.is_staff) {
            sendJson(res, 400, {
              ok: false,
              error: 'Super Administrator must retain staff access (is_staff cannot be disabled).',
            });
            return;
          }
          const maxOtherRank = roleList
            .filter((r) => r.role !== 'super_admin')
            .reduce((max, r) => Math.max(max, Number(r.rank ?? 0)), 0);
          if (payload.rank <= maxOtherRank) {
            sendJson(res, 400, {
              ok: false,
              error: `Super Administrator rank must remain strictly higher than all other roles (highest other role rank: ${maxOtherRank}).`,
            });
            return;
          }
        } else {
          const superRole = roleList.find((r) => r.role === 'super_admin');
          const superRank = Number(superRole?.rank ?? 100);
          if (payload.rank >= superRank) {
            sendJson(res, 400, {
              ok: false,
              error: `Role rank must remain strictly below Super Administrator rank (${superRank}).`,
            });
            return;
          }
        }

        const nextDescription =
          payload.description === undefined
            ? existingRole.description
            : payload.description?.trim() || null;

        const { data: updatedRole, error: updErr } = await db()
          .from('roles')
          .update({
            display_name: payload.display_name,
            description: nextDescription,
            is_staff: payload.is_staff,
            rank: payload.rank,
          })
          .eq('role', payload.role)
          .select('*')
          .single();

        if (updErr) {
          sendJson(res, 500, { ok: false, error: updErr.message });
          return;
        }

        await logAuditEvent({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'role_updated',
          entityType: 'roles',
          entityId: payload.role,
          summary: `Updated role definition for ${payload.role} (${payload.display_name})`,
          metadata: {
            role: payload.role,
            previous: {
              display_name: existingRole.display_name,
              description: existingRole.description,
              is_staff: existingRole.is_staff,
              rank: existingRole.rank,
            },
            next: {
              display_name: payload.display_name,
              description: nextDescription,
              is_staff: payload.is_staff,
              rank: payload.rank,
            },
          },
        });

        sendJson(res, 200, { ok: true, role: updatedRole });
        return;
      }

      case 'set_role_permissions': {
        if (actor.role !== 'super_admin') {
          sendJson(res, 403, {
            ok: false,
            error: 'Only super_admin can modify role permissions.',
          });
          return;
        }

        if (payload.role === 'super_admin') {
          sendJson(res, 403, {
            ok: false,
            error:
              'Super Administrator permissions are permanently locked to full access and cannot be modified.',
          });
          return;
        }

        const { data: roleRow, error: roleErr } = await db()
          .from('roles')
          .select('role')
          .eq('role', payload.role)
          .maybeSingle();

        if (roleErr || !roleRow) {
          sendJson(res, 404, { ok: false, error: `Role "${payload.role}" not found.` });
          return;
        }

        // Build authoritative catalog of valid permissions + descriptions
        const { data: allPermRows, error: permLoadErr } = await db()
          .from('role_permissions')
          .select('role, permission, description');

        if (permLoadErr) {
          sendJson(res, 500, { ok: false, error: permLoadErr.message });
          return;
        }

        const permDescriptions = new Map<string, string>(
          Object.entries(KNOWN_PERMISSION_DESCRIPTIONS)
        );
        const existingRowsForRole: {
          role: string;
          permission: string;
          description: string | null;
        }[] = [];

        for (const row of (allPermRows ?? []) as {
          role: string;
          permission: string;
          description: string | null;
        }[]) {
          if (row.permission && !permDescriptions.has(row.permission)) {
            permDescriptions.set(row.permission, row.description || row.permission);
          } else if (row.permission && row.description && row.role === 'super_admin') {
            permDescriptions.set(row.permission, row.description);
          }
          if (row.role === payload.role) {
            existingRowsForRole.push(row);
          }
        }

        const nextPerms = Array.from(new Set(payload.permissions));
        const unknownPerms = nextPerms.filter((p) => !permDescriptions.has(p));
        if (unknownPerms.length > 0) {
          sendJson(res, 400, {
            ok: false,
            error: `Unknown permission key(s): ${unknownPerms.join(', ')}`,
          });
          return;
        }

        const prevSet = new Set(existingRowsForRole.map((r) => r.permission));
        const nextSet = new Set(nextPerms);
        const added = nextPerms.filter((p) => !prevSet.has(p));
        const removed = existingRowsForRole
          .map((r) => r.permission)
          .filter((p) => !nextSet.has(p));

        // Sequential delete + insert with rollback safety restoring previous snapshot if insert fails
        const { error: delErr } = await db()
          .from('role_permissions')
          .delete()
          .eq('role', payload.role);

        if (delErr) {
          sendJson(res, 500, { ok: false, error: `Failed clearing permissions: ${delErr.message}` });
          return;
        }

        if (nextPerms.length > 0) {
          const rowsToInsert = nextPerms.map((permission) => ({
            role: payload.role,
            permission,
            description: permDescriptions.get(permission) ?? null,
          }));

          const { error: insErr } = await db().from('role_permissions').insert(rowsToInsert);
          if (insErr) {
            // Rollback safety: restore prior permission set
            if (existingRowsForRole.length > 0) {
              await db()
                .from('role_permissions')
                .insert(
                  existingRowsForRole.map((r) => ({
                    role: r.role,
                    permission: r.permission,
                    description: r.description,
                  }))
                );
            }
            sendJson(res, 500, {
              ok: false,
              error: `Failed saving permissions (previous state restored): ${insErr.message}`,
            });
            return;
          }
        }

        await logAuditEvent({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'role_permissions_updated',
          entityType: 'role_permissions',
          entityId: payload.role,
          summary: `Updated permissions for role ${payload.role} (+${added.length} / -${removed.length}, total ${nextPerms.length})`,
          metadata: {
            role: payload.role,
            added,
            removed,
            total: nextPerms.length,
          },
        });

        sendJson(res, 200, {
          ok: true,
          role: payload.role,
          permissions: nextPerms,
          added,
          removed,
        });
        return;
      }

      case 'assign_role_members': {
        if (actor.role !== 'super_admin') {
          sendJson(res, 403, {
            ok: false,
            error: 'Only super_admin can batch-assign role members.',
          });
          return;
        }

        const { data: roleRow, error: roleErr } = await db()
          .from('roles')
          .select('role, display_name')
          .eq('role', payload.role)
          .maybeSingle();

        if (roleErr || !roleRow) {
          sendJson(res, 404, { ok: false, error: `Role "${payload.role}" not found.` });
          return;
        }

        const uniqueUserIds = Array.from(new Set(payload.user_ids));
        const results: {
          user_id: string;
          ok: boolean;
          message: string;
          previous_role?: string;
          next_role?: string;
        }[] = [];

        for (const uid of uniqueUserIds) {
          const target = await getProfileById(uid);
          if (!target) {
            results.push({ user_id: uid, ok: false, message: 'User not found.' });
            continue;
          }

          if (target.role === payload.role) {
            results.push({
              user_id: uid,
              ok: true,
              previous_role: target.role,
              next_role: payload.role,
              message: `Already assigned to ${payload.role}.`,
            });
            continue;
          }

          const guard = await enforceMutationGuards({
            actor,
            target,
            intent: 'role_change',
            nextRole: payload.role,
          });

          if (!guard.ok) {
            results.push({ user_id: uid, ok: false, message: guard.error });
            continue;
          }

          const { error: updErr } = await db()
            .from('user_profiles')
            .update({ role: payload.role })
            .eq('id', target.id);

          if (updErr) {
            results.push({ user_id: uid, ok: false, message: updErr.message });
            continue;
          }

          results.push({
            user_id: uid,
            ok: true,
            previous_role: target.role,
            next_role: payload.role,
            message: `Assigned ${target.email} from ${target.role} to ${payload.role}.`,
          });
        }

        const succeeded = results.filter((r) => r.ok).length;
        const failed = results.length - succeeded;

        await logAuditEvent({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'role_assigned',
          entityType: 'roles',
          entityId: payload.role,
          summary: `Assigned ${succeeded}/${results.length} user(s) to role ${payload.role}`,
          metadata: {
            role: payload.role,
            total: results.length,
            succeeded,
            failed,
            results,
          },
        });

        sendJson(res, 200, {
          ok: failed === 0,
          role: payload.role,
          summary: { total: results.length, succeeded, failed },
          results,
        });
        return;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Admin users operation failed.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

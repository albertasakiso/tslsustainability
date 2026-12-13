-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 005: Identity, Hardened RBAC, Permission Matrix, Super-Admin Guard,
--                Act 843 Cookie Consent Log & Accessibility Feedback Triage
-- Target: PostgreSQL 17 (Supabase)
-- ============================================================================

-- ============================================================================
-- 1. ROLES REFERENCE TABLE & ROLE_PERMISSIONS MATRIX
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.roles (
  role text PRIMARY KEY,
  display_name text NOT NULL,
  description text,
  rank integer NOT NULL DEFAULT 0,
  is_staff boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.roles (role, display_name, description, rank, is_staff)
VALUES
  ('super_admin', 'Super Administrator', 'Unrestricted platform, security, user governance, billing provider, and system configuration authority.', 100, true),
  ('admin', 'Administrator', 'Full operational management across CMS, academy, events, finance, marketing, and non-super-admin user accounts.', 85, true),
  ('content_manager', 'Content Manager', 'Manages CMS sections, services, academy programmes, news articles, galleries, careers, and accessibility triage.', 60, true),
  ('event_coordinator', 'Event Coordinator', 'Manages events, registrations, delegate badges, QR check-in, attendance logs, and certificates.', 60, true),
  ('finance_officer', 'Finance Officer', 'Manages payment providers, transaction reconciliation, registration payment verification, and audit review.', 60, true),
  ('marketing_officer', 'Marketing Officer', 'Manages interactive ad campaigns, participant CRM contacts, email/SMS campaigns, and notification providers.', 60, true),
  ('viewer', 'Executive Viewer', 'Read-only oversight across operational dashboards, reports, inquiries, consent logs, and audit trails.', 20, true),
  ('member', 'Member', 'Registered workshop delegate or portal member with access only to personal profile, registrations, and credentials.', 10, false)
ON CONFLICT (role) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  description = EXCLUDED.description,
  rank = EXCLUDED.rank,
  is_staff = EXCLUDED.is_staff;

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role text NOT NULL REFERENCES public.roles(role) ON DELETE CASCADE,
  permission text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_permissions_role_permission_unique UNIQUE (role, permission)
);

-- Seed default permission matrix (idempotent)
INSERT INTO public.role_permissions (role, permission, description)
VALUES
  -- super_admin: full authority including super_admin governance
  ('super_admin', 'cms.view', 'View CMS settings and unpublished sections'),
  ('super_admin', 'cms.edit', 'Create, update, publish, and delete CMS content'),
  ('super_admin', 'services.manage', 'Manage advisory services catalog'),
  ('super_admin', 'academy.manage', 'Manage TSL Academy programmes'),
  ('super_admin', 'events.view', 'View all events and delegate records'),
  ('super_admin', 'events.manage', 'Create and update events, registrations, and templates'),
  ('super_admin', 'events.checkin', 'Perform QR check-in and manage attendance logs'),
  ('super_admin', 'certificates.manage', 'Design certificate templates and issue or revoke certificates'),
  ('super_admin', 'finance.view', 'View registrations, invoices, and payment transactions'),
  ('super_admin', 'finance.manage', 'Configure payment providers and reconcile transactions'),
  ('super_admin', 'marketing.view', 'View CRM contacts and marketing campaign logs'),
  ('super_admin', 'marketing.manage', 'Manage CRM contacts, campaigns, and notification providers'),
  ('super_admin', 'ads.manage', 'Manage real-time interactive ad campaigns'),
  ('super_admin', 'media.manage', 'Manage news articles and image galleries'),
  ('super_admin', 'careers.manage', 'Manage career openings and applicant pipeline'),
  ('super_admin', 'inquiries.view', 'View incoming inquiries and RFPs'),
  ('super_admin', 'inquiries.manage', 'Triage, assign, and resolve inquiries'),
  ('super_admin', 'consent.view', 'View Ghana Act 843 cookie consent records'),
  ('super_admin', 'accessibility.manage', 'Review and resolve accessibility feedback reports'),
  ('super_admin', 'audit.view', 'Read platform security and operational audit logs'),
  ('super_admin', 'users.view', 'View staff and member user directory'),
  ('super_admin', 'users.manage', 'Invite, create, update, deactivate, and reset user accounts'),
  ('super_admin', 'users.manage_super_admin', 'Grant, modify, or revoke super_admin privileges'),
  ('super_admin', 'settings.view', 'View platform settings and maintenance controls'),
  ('super_admin', 'settings.manage', 'Update site settings, providers, and maintenance mode'),

  -- admin: full operational control EXCEPT super_admin governance
  ('admin', 'cms.view', 'View CMS settings and unpublished sections'),
  ('admin', 'cms.edit', 'Create, update, publish, and delete CMS content'),
  ('admin', 'services.manage', 'Manage advisory services catalog'),
  ('admin', 'academy.manage', 'Manage TSL Academy programmes'),
  ('admin', 'events.view', 'View all events and delegate records'),
  ('admin', 'events.manage', 'Create and update events, registrations, and templates'),
  ('admin', 'events.checkin', 'Perform QR check-in and manage attendance logs'),
  ('admin', 'certificates.manage', 'Design certificate templates and issue or revoke certificates'),
  ('admin', 'finance.view', 'View registrations, invoices, and payment transactions'),
  ('admin', 'finance.manage', 'Configure payment providers and reconcile transactions'),
  ('admin', 'marketing.view', 'View CRM contacts and marketing campaign logs'),
  ('admin', 'marketing.manage', 'Manage CRM contacts, campaigns, and notification providers'),
  ('admin', 'ads.manage', 'Manage real-time interactive ad campaigns'),
  ('admin', 'media.manage', 'Manage news articles and image galleries'),
  ('admin', 'careers.manage', 'Manage career openings and applicant pipeline'),
  ('admin', 'inquiries.view', 'View incoming inquiries and RFPs'),
  ('admin', 'inquiries.manage', 'Triage, assign, and resolve inquiries'),
  ('admin', 'consent.view', 'View Ghana Act 843 cookie consent records'),
  ('admin', 'accessibility.manage', 'Review and resolve accessibility feedback reports'),
  ('admin', 'audit.view', 'Read platform security and operational audit logs'),
  ('admin', 'users.view', 'View staff and member user directory'),
  ('admin', 'users.manage', 'Invite, create, update, deactivate, and reset non-super-admin accounts'),
  ('admin', 'settings.view', 'View platform settings and maintenance controls'),
  ('admin', 'settings.manage', 'Update site settings, providers, and maintenance mode'),

  -- content_manager
  ('content_manager', 'cms.view', 'View CMS settings and unpublished sections'),
  ('content_manager', 'cms.edit', 'Create, update, publish, and delete CMS content'),
  ('content_manager', 'services.manage', 'Manage advisory services catalog'),
  ('content_manager', 'academy.manage', 'Manage TSL Academy programmes'),
  ('content_manager', 'events.view', 'View all events'),
  ('content_manager', 'events.manage', 'Create and update event listings'),
  ('content_manager', 'ads.manage', 'Manage promotional banners and ad campaigns'),
  ('content_manager', 'media.manage', 'Manage news articles and image galleries'),
  ('content_manager', 'careers.manage', 'Manage career openings and applications'),
  ('content_manager', 'inquiries.view', 'View incoming inquiries'),
  ('content_manager', 'inquiries.manage', 'Triage and respond to inquiries'),
  ('content_manager', 'accessibility.manage', 'Review and resolve accessibility feedback reports'),
  ('content_manager', 'settings.view', 'View site settings'),

  -- event_coordinator
  ('event_coordinator', 'academy.manage', 'Manage TSL Academy programmes'),
  ('event_coordinator', 'events.view', 'View events and delegate rosters'),
  ('event_coordinator', 'events.manage', 'Manage events, registrations, and badge templates'),
  ('event_coordinator', 'events.checkin', 'Perform QR check-in and manage attendance logs'),
  ('event_coordinator', 'certificates.manage', 'Design certificate templates and issue certificates'),
  ('event_coordinator', 'marketing.view', 'View event participant CRM contacts'),
  ('event_coordinator', 'media.manage', 'View and publish event gallery albums'),
  ('event_coordinator', 'inquiries.view', 'View event and training inquiries'),
  ('event_coordinator', 'inquiries.manage', 'Triage event and training inquiries'),

  -- finance_officer
  ('finance_officer', 'events.view', 'View events for financial reconciliation'),
  ('finance_officer', 'finance.view', 'View registrations, invoices, and payment transactions'),
  ('finance_officer', 'finance.manage', 'Configure payment providers and verify registration payments'),
  ('finance_officer', 'audit.view', 'Read financial and system audit logs'),
  ('finance_officer', 'settings.view', 'View system configuration'),

  -- marketing_officer
  ('marketing_officer', 'cms.view', 'View CMS sections for campaign alignment'),
  ('marketing_officer', 'events.view', 'View events and registrant lists'),
  ('marketing_officer', 'marketing.view', 'View CRM contacts and campaign delivery logs'),
  ('marketing_officer', 'marketing.manage', 'Manage contacts, email/SMS campaigns, and notification providers'),
  ('marketing_officer', 'ads.manage', 'Manage real-time interactive ad campaigns'),
  ('marketing_officer', 'media.manage', 'Publish news articles and gallery media'),
  ('marketing_officer', 'inquiries.view', 'View marketing and callback inquiries'),
  ('marketing_officer', 'inquiries.manage', 'Triage leads and callback requests'),
  ('marketing_officer', 'consent.view', 'View cookie consent records for compliance'),

  -- viewer (read-only executive/auditor access)
  ('viewer', 'cms.view', 'View CMS settings and drafts'),
  ('viewer', 'events.view', 'View events and registrations read-only'),
  ('viewer', 'finance.view', 'View payment ledger read-only'),
  ('viewer', 'marketing.view', 'View contacts and campaign analytics read-only'),
  ('viewer', 'inquiries.view', 'View inquiries read-only'),
  ('viewer', 'consent.view', 'View cookie consent records read-only'),
  ('viewer', 'audit.view', 'View audit logs read-only'),
  ('viewer', 'users.view', 'View staff directory read-only'),
  ('viewer', 'settings.view', 'View system settings read-only')
ON CONFLICT (role, permission) DO UPDATE SET
  description = EXCLUDED.description;

-- ============================================================================
-- 2. USER_PROFILES EXTENSIONS, ROLE CONSTRAINT UPDATE & SUPER_ADMIN GUARD
-- ============================================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS job_title text,
  ADD COLUMN IF NOT EXISTS department text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mfa_enrolled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invited_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivated_reason text;

-- Replace the 6-role CHECK constraint with the expanded 8-role CHECK + FK to public.roles
DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.user_profiles'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.user_profiles DROP CONSTRAINT %I;', v_conname);
  END LOOP;

  ALTER TABLE public.user_profiles
    ADD CONSTRAINT user_profiles_role_check
    CHECK (role IN (
      'super_admin',
      'admin',
      'content_manager',
      'event_coordinator',
      'finance_officer',
      'marketing_officer',
      'viewer',
      'member'
    ));

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_profiles'::regclass
      AND conname = 'user_profiles_role_fkey'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_role_fkey
      FOREIGN KEY (role) REFERENCES public.roles(role)
      ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END $$;

-- Backfill last_sign_in_at from auth.users for existing profiles
UPDATE public.user_profiles up
SET last_sign_in_at = au.last_sign_in_at
FROM auth.users au
WHERE au.id = up.id
  AND up.last_sign_in_at IS DISTINCT FROM au.last_sign_in_at;

-- Mirror auth.users.last_sign_in_at updates automatically into public.user_profiles
CREATE OR REPLACE FUNCTION private.sync_user_last_sign_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.user_profiles
  SET last_sign_in_at = NEW.last_sign_in_at
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_user_last_sign_in() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_last_sign_in ON auth.users;
CREATE TRIGGER on_auth_user_last_sign_in
  AFTER UPDATE OF last_sign_in_at ON auth.users
  FOR EACH ROW
  WHEN (OLD.last_sign_in_at IS DISTINCT FROM NEW.last_sign_in_at)
  EXECUTE FUNCTION private.sync_user_last_sign_in();

-- Private permission helper (wrapped in SELECT in RLS policies for InitPlan caching)
CREATE OR REPLACE FUNCTION private.has_permission(required_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    LEFT JOIN public.role_permissions rp
      ON rp.role = up.role AND rp.permission = required_permission
    WHERE up.id = (SELECT auth.uid())
      AND up.is_active = true
      AND (
        up.role = 'super_admin'
        OR rp.permission IS NOT NULL
      )
  );
$$;

REVOKE ALL ON FUNCTION private.has_permission(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.has_permission(text) TO authenticated, service_role;

-- Database-level Super-Admin Governance Trigger:
-- 1. Only an active super_admin (or privileged backend service_role/postgres) may grant,
--    modify, deactivate, or delete a super_admin account.
-- 2. Under ALL callers (including super_admin and service_role), the last active
--    super_admin account can NEVER be demoted, deactivated, or deleted.
-- 3. Automatically stamps/clears deactivated_at when is_active toggles.
CREATE OR REPLACE FUNCTION private.guard_super_admin_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_uid uuid := (SELECT auth.uid());
  v_caller_is_super boolean := false;
  v_other_active_super_count integer := 0;
BEGIN
  IF v_caller_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.user_profiles up
      WHERE up.id = v_caller_uid
        AND up.role = 'super_admin'
        AND up.is_active = true
    )
    INTO v_caller_is_super;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role = 'super_admin' AND v_caller_uid IS NOT NULL AND NOT v_caller_is_super THEN
      RAISE EXCEPTION 'Only an active super_admin can assign the super_admin role.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Block non-super_admin authenticated callers from granting, revoking, or toggling super_admin
    IF (OLD.role = 'super_admin' OR NEW.role = 'super_admin')
       AND (OLD.role IS DISTINCT FROM NEW.role OR OLD.is_active IS DISTINCT FROM NEW.is_active)
       AND v_caller_uid IS NOT NULL
       AND NOT v_caller_is_super THEN
      RAISE EXCEPTION 'Only an active super_admin can grant, revoke, or deactivate a super_admin account.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Always prevent demoting or deactivating the last active super_admin
    IF OLD.role = 'super_admin' AND OLD.is_active = true
       AND (NEW.role <> 'super_admin' OR NEW.is_active = false) THEN
      SELECT count(*)::integer
      INTO v_other_active_super_count
      FROM public.user_profiles
      WHERE role = 'super_admin'
        AND is_active = true
        AND id <> OLD.id;

      IF v_other_active_super_count = 0 THEN
        RAISE EXCEPTION 'Cannot demote or deactivate the last active super_admin account.'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    -- Maintain deactivated_at automatically
    IF OLD.is_active = true AND NEW.is_active = false AND NEW.deactivated_at IS NULL THEN
      NEW.deactivated_at := now();
    ELSIF OLD.is_active = false AND NEW.is_active = true THEN
      NEW.deactivated_at := NULL;
      NEW.deactivated_reason := NULL;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'super_admin' AND v_caller_uid IS NOT NULL AND NOT v_caller_is_super THEN
      RAISE EXCEPTION 'Only an active super_admin can delete a super_admin account.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF OLD.role = 'super_admin' AND OLD.is_active = true THEN
      SELECT count(*)::integer
      INTO v_other_active_super_count
      FROM public.user_profiles
      WHERE role = 'super_admin'
        AND is_active = true
        AND id <> OLD.id;

      IF v_other_active_super_count = 0 THEN
        RAISE EXCEPTION 'Cannot delete the last active super_admin account.'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    RETURN OLD;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION private.guard_super_admin_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_super_admin_changes ON public.user_profiles;
CREATE TRIGGER trg_guard_super_admin_changes
  BEFORE INSERT OR UPDATE OR DELETE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_super_admin_changes();

-- ============================================================================
-- 3. AUTH SESSION & PASSWORD CHANGE AUDIT HELPER RPCs (reuses public.audit_logs)
--    Standard action keys supported in audit_logs:
--    'sign_in', 'password_changed', 'password_reset_requested',
--    'role_changed', 'user_invited', 'user_deactivated', 'bulk_action'
-- ============================================================================

CREATE OR REPLACE FUNCTION public.log_auth_event(
  p_action text,
  p_summary text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_email text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_action NOT IN ('sign_in', 'password_changed', 'password_reset_requested') THEN
    RAISE EXCEPTION 'Unsupported self-service auth audit action: %', p_action
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT email INTO v_email
  FROM public.user_profiles
  WHERE id = v_uid
  LIMIT 1;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_email,
    action,
    entity_type,
    entity_id,
    summary,
    metadata
  )
  VALUES (
    v_uid,
    v_email,
    p_action,
    'user_profile',
    v_uid::text,
    COALESCE(NULLIF(btrim(p_summary), ''), p_action),
    COALESCE(p_metadata, '{}'::jsonb)
  );

  IF p_action = 'password_changed' THEN
    UPDATE public.user_profiles
    SET must_change_password = false
    WHERE id = v_uid;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.log_auth_event(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_auth_event(text, text, jsonb) TO authenticated, service_role;

-- ============================================================================
-- 4. COOKIE CONSENTS (Ghana Data Protection Act, 2012 — Act 843)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cookie_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anonymous_id text NOT NULL,
  categories jsonb NOT NULL DEFAULT '{"necessary": true, "analytics": false, "marketing": false}'::jsonb,
  policy_version text NOT NULL DEFAULT '2026.1',
  user_agent_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 5. ACCESSIBILITY FEEDBACK (WCAG 2.2 AA Reporting & Admin Triage)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.accessibility_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_url text NOT NULL,
  message text NOT NULL,
  contact text,
  assistive_tech text,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'in_progress', 'resolved', 'archived')),
  resolution_notes text,
  assigned_to uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_accessibility_feedback_updated_at ON public.accessibility_feedback;
CREATE TRIGGER trg_accessibility_feedback_updated_at
  BEFORE UPDATE ON public.accessibility_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. RLS & EXPLICIT LEAST-PRIVILEGE GRANTS FOR NEW TABLES + EXTENDED ROLES
-- ============================================================================

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cookie_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accessibility_feedback ENABLE ROW LEVEL SECURITY;

-- Strip Supabase default broad ACLs on new tables first
REVOKE ALL ON public.roles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.role_permissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.cookie_consents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.accessibility_feedback FROM PUBLIC, anon, authenticated;

GRANT ALL ON
  public.roles,
  public.role_permissions,
  public.cookie_consents,
  public.accessibility_feedback
TO service_role;

-- roles & role_permissions: authenticated read (RLS-scoped), super_admin manage role_permissions
GRANT SELECT ON public.roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_permissions TO authenticated;

-- cookie_consents: anon & authenticated INSERT-only on safe columns; admin SELECT via RLS
GRANT INSERT (
  anonymous_id,
  categories,
  policy_version,
  user_agent_hash
) ON public.cookie_consents TO anon, authenticated;
GRANT SELECT ON public.cookie_consents TO authenticated;

-- accessibility_feedback: anon INSERT-only on safe columns; authenticated INSERT + admin triage
GRANT INSERT (
  page_url,
  message,
  contact,
  assistive_tech
) ON public.accessibility_feedback TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accessibility_feedback TO authenticated;

-- 6a. Policies for public.roles
DROP POLICY IF EXISTS "roles_authenticated_select" ON public.roles;
CREATE POLICY "roles_authenticated_select" ON public.roles
  FOR SELECT TO authenticated
  USING (
    role = (SELECT private.current_user_role())
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager', 'event_coordinator', 'finance_officer', 'marketing_officer', 'viewer']))
  );

-- 6b. Policies for public.role_permissions
DROP POLICY IF EXISTS "role_permissions_select_own_or_admin" ON public.role_permissions;
CREATE POLICY "role_permissions_select_own_or_admin" ON public.role_permissions
  FOR SELECT TO authenticated
  USING (
    role = (SELECT private.current_user_role())
    OR (SELECT private.has_permission('users.view'))
    OR (SELECT private.has_permission('users.manage'))
  );

DROP POLICY IF EXISTS "role_permissions_super_admin_insert" ON public.role_permissions;
CREATE POLICY "role_permissions_super_admin_insert" ON public.role_permissions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin'])));

DROP POLICY IF EXISTS "role_permissions_super_admin_update" ON public.role_permissions;
CREATE POLICY "role_permissions_super_admin_update" ON public.role_permissions
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin'])));

DROP POLICY IF EXISTS "role_permissions_super_admin_delete" ON public.role_permissions;
CREATE POLICY "role_permissions_super_admin_delete" ON public.role_permissions
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- 6c. Policies for public.cookie_consents (Act 843: anon insert only, admin/compliance select)
DROP POLICY IF EXISTS "cookie_consents_public_insert" ON public.cookie_consents;
CREATE POLICY "cookie_consents_public_insert" ON public.cookie_consents
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    char_length(btrim(anonymous_id)) >= 8
    AND jsonb_typeof(categories) = 'object'
  );

DROP POLICY IF EXISTS "cookie_consents_admin_select" ON public.cookie_consents;
CREATE POLICY "cookie_consents_admin_select" ON public.cookie_consents
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('consent.view')));

-- 6d. Policies for public.accessibility_feedback
DROP POLICY IF EXISTS "accessibility_feedback_public_insert" ON public.accessibility_feedback;
CREATE POLICY "accessibility_feedback_public_insert" ON public.accessibility_feedback
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'new'
    AND assigned_to IS NULL
    AND char_length(btrim(page_url)) >= 1
    AND char_length(btrim(message)) >= 5
  );

DROP POLICY IF EXISTS "accessibility_feedback_admin_select" ON public.accessibility_feedback;
CREATE POLICY "accessibility_feedback_admin_select" ON public.accessibility_feedback
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_permission('accessibility.manage'))
    OR (SELECT private.has_permission('inquiries.view'))
  );

DROP POLICY IF EXISTS "accessibility_feedback_admin_update" ON public.accessibility_feedback;
CREATE POLICY "accessibility_feedback_admin_update" ON public.accessibility_feedback
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('accessibility.manage')))
  WITH CHECK ((SELECT private.has_permission('accessibility.manage')));

DROP POLICY IF EXISTS "accessibility_feedback_admin_delete" ON public.accessibility_feedback;
CREATE POLICY "accessibility_feedback_admin_delete" ON public.accessibility_feedback
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

-- 6e. Extend existing operational policies seamlessly to include `admin` and `viewer`
--     without breaking any existing role rules.

-- user_profiles
DROP POLICY IF EXISTS "user_profiles_select_staff_directory" ON public.user_profiles;
CREATE POLICY "user_profiles_select_staff_directory" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_permission('users.view'))
    OR (
      role <> 'member'
      AND (SELECT private.has_any_role(ARRAY['content_manager', 'event_coordinator', 'finance_officer', 'marketing_officer']))
    )
  );

DROP POLICY IF EXISTS "user_profiles_insert_own_member" ON public.user_profiles;
CREATE POLICY "user_profiles_insert_own_member" ON public.user_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    (id = (SELECT auth.uid()) AND role = 'member' AND is_active = true)
    OR (SELECT private.has_permission('users.manage'))
  );

DROP POLICY IF EXISTS "user_profiles_update_super_admin" ON public.user_profiles;
CREATE POLICY "user_profiles_update_super_admin" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('users.manage')))
  WITH CHECK ((SELECT private.has_permission('users.manage')));

-- site_settings
DROP POLICY IF EXISTS "site_settings_admin_insert" ON public.site_settings;
CREATE POLICY "site_settings_admin_insert" ON public.site_settings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager'])));

DROP POLICY IF EXISTS "site_settings_admin_update" ON public.site_settings;
CREATE POLICY "site_settings_admin_update" ON public.site_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager'])));

-- cms_sections
DROP POLICY IF EXISTS "cms_sections_staff_select" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_select" ON public.cms_sections
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('cms.view')));

DROP POLICY IF EXISTS "cms_sections_staff_insert" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_insert" ON public.cms_sections
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('cms.edit')));

DROP POLICY IF EXISTS "cms_sections_staff_update" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_update" ON public.cms_sections
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('cms.edit')))
  WITH CHECK ((SELECT private.has_permission('cms.edit')));

DROP POLICY IF EXISTS "cms_sections_staff_delete" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_delete" ON public.cms_sections
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('cms.edit')));

-- services
DROP POLICY IF EXISTS "services_staff_select" ON public.services;
CREATE POLICY "services_staff_select" ON public.services
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('cms.view')) OR (SELECT private.has_permission('services.manage')));

DROP POLICY IF EXISTS "services_staff_insert" ON public.services;
CREATE POLICY "services_staff_insert" ON public.services
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('services.manage')));

DROP POLICY IF EXISTS "services_staff_update" ON public.services;
CREATE POLICY "services_staff_update" ON public.services
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('services.manage')))
  WITH CHECK ((SELECT private.has_permission('services.manage')));

DROP POLICY IF EXISTS "services_staff_delete" ON public.services;
CREATE POLICY "services_staff_delete" ON public.services
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('services.manage')));

-- academy_programs
DROP POLICY IF EXISTS "academy_programs_staff_select" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_select" ON public.academy_programs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('cms.view')) OR (SELECT private.has_permission('academy.manage')));

DROP POLICY IF EXISTS "academy_programs_staff_insert" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_insert" ON public.academy_programs
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('academy.manage')));

DROP POLICY IF EXISTS "academy_programs_staff_update" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_update" ON public.academy_programs
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('academy.manage')))
  WITH CHECK ((SELECT private.has_permission('academy.manage')));

DROP POLICY IF EXISTS "academy_programs_staff_delete" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_delete" ON public.academy_programs
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager'])));

-- events
DROP POLICY IF EXISTS "events_staff_select" ON public.events;
CREATE POLICY "events_staff_select" ON public.events
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('events.view')));

DROP POLICY IF EXISTS "events_staff_insert" ON public.events;
CREATE POLICY "events_staff_insert" ON public.events
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS "events_staff_update" ON public.events;
CREATE POLICY "events_staff_update" ON public.events
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('events.manage')))
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS "events_staff_delete" ON public.events;
CREATE POLICY "events_staff_delete" ON public.events
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])));

-- badge_templates & certificate_templates
DROP POLICY IF EXISTS "badge_templates_staff_select" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_select" ON public.badge_templates
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('events.view')));

DROP POLICY IF EXISTS "badge_templates_staff_insert" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_insert" ON public.badge_templates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "badge_templates_staff_update" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_update" ON public.badge_templates
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "badge_templates_staff_delete" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_delete" ON public.badge_templates
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "certificate_templates_staff_select" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_select" ON public.certificate_templates
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('events.view')) OR (SELECT private.has_permission('certificates.manage')));

DROP POLICY IF EXISTS "certificate_templates_staff_insert" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_insert" ON public.certificate_templates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('certificates.manage')));

DROP POLICY IF EXISTS "certificate_templates_staff_update" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_update" ON public.certificate_templates
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('certificates.manage')))
  WITH CHECK ((SELECT private.has_permission('certificates.manage')));

DROP POLICY IF EXISTS "certificate_templates_staff_delete" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_delete" ON public.certificate_templates
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('certificates.manage')));

-- event_registrations, registration_attendees, attendance_logs, issued_certificates
DROP POLICY IF EXISTS "event_registrations_select_own_or_staff" ON public.event_registrations;
CREATE POLICY "event_registrations_select_own_or_staff" ON public.event_registrations
  FOR SELECT TO authenticated
  USING (
    lower(primary_contact_email) = lower((SELECT private.current_user_email()))
    OR (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('finance.view'))
  );

DROP POLICY IF EXISTS "event_registrations_staff_insert" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_insert" ON public.event_registrations
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator', 'finance_officer'])));

DROP POLICY IF EXISTS "event_registrations_staff_update" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_update" ON public.event_registrations
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator', 'finance_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator', 'finance_officer'])));

DROP POLICY IF EXISTS "registration_attendees_select_own_or_staff" ON public.registration_attendees;
CREATE POLICY "registration_attendees_select_own_or_staff" ON public.registration_attendees
  FOR SELECT TO authenticated
  USING (
    lower(email) = lower((SELECT private.current_user_email()))
    OR EXISTS (
      SELECT 1 FROM public.event_registrations er
      WHERE er.id = registration_id
        AND lower(er.primary_contact_email) = lower((SELECT private.current_user_email()))
    )
    OR (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('finance.view'))
  );

DROP POLICY IF EXISTS "registration_attendees_staff_insert" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_insert" ON public.registration_attendees
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "registration_attendees_staff_update" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_update" ON public.registration_attendees
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "registration_attendees_staff_delete" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_delete" ON public.registration_attendees
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "attendance_logs_staff_select" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_select" ON public.attendance_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('events.checkin')) OR (SELECT private.has_any_role(ARRAY['viewer'])));

DROP POLICY IF EXISTS "attendance_logs_staff_insert" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_insert" ON public.attendance_logs
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('events.checkin')));

DROP POLICY IF EXISTS "attendance_logs_staff_update" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_update" ON public.attendance_logs
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('events.checkin')))
  WITH CHECK ((SELECT private.has_permission('events.checkin')));

DROP POLICY IF EXISTS "issued_certificates_select_own_or_staff" ON public.issued_certificates;
CREATE POLICY "issued_certificates_select_own_or_staff" ON public.issued_certificates
  FOR SELECT TO authenticated
  USING (
    lower(recipient_email) = lower((SELECT private.current_user_email()))
    OR (SELECT private.has_permission('certificates.manage'))
    OR (SELECT private.has_permission('events.view'))
  );

DROP POLICY IF EXISTS "issued_certificates_staff_insert" ON public.issued_certificates;
CREATE POLICY "issued_certificates_staff_insert" ON public.issued_certificates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('certificates.manage')));

DROP POLICY IF EXISTS "issued_certificates_staff_update" ON public.issued_certificates;
CREATE POLICY "issued_certificates_staff_update" ON public.issued_certificates
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('certificates.manage')))
  WITH CHECK ((SELECT private.has_permission('certificates.manage')));

-- payment_providers, payment_transactions, notification_providers
DROP POLICY IF EXISTS "payment_providers_finance_select" ON public.payment_providers;
CREATE POLICY "payment_providers_finance_select" ON public.payment_providers
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('finance.view')) OR (SELECT private.has_permission('settings.view')));

DROP POLICY IF EXISTS "payment_providers_finance_update" ON public.payment_providers;
CREATE POLICY "payment_providers_finance_update" ON public.payment_providers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('finance.manage')))
  WITH CHECK ((SELECT private.has_permission('finance.manage')));

DROP POLICY IF EXISTS "payment_transactions_select_own_or_finance" ON public.payment_transactions;
CREATE POLICY "payment_transactions_select_own_or_finance" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (
    lower(payer_email) = lower((SELECT private.current_user_email()))
    OR (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_any_role(ARRAY['event_coordinator']))
  );

DROP POLICY IF EXISTS "payment_transactions_finance_insert" ON public.payment_transactions;
CREATE POLICY "payment_transactions_finance_insert" ON public.payment_transactions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('finance.manage')));

DROP POLICY IF EXISTS "payment_transactions_finance_update" ON public.payment_transactions;
CREATE POLICY "payment_transactions_finance_update" ON public.payment_transactions
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('finance.manage')))
  WITH CHECK ((SELECT private.has_permission('finance.manage')));

DROP POLICY IF EXISTS "notification_providers_staff_select" ON public.notification_providers;
CREATE POLICY "notification_providers_staff_select" ON public.notification_providers
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('marketing.manage')) OR (SELECT private.has_permission('settings.view')));

DROP POLICY IF EXISTS "notification_providers_staff_update" ON public.notification_providers;
CREATE POLICY "notification_providers_staff_update" ON public.notification_providers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('marketing.manage')) OR (SELECT private.has_permission('settings.manage')))
  WITH CHECK ((SELECT private.has_permission('marketing.manage')) OR (SELECT private.has_permission('settings.manage')));

-- contacts, marketing_campaigns, campaign_deliveries, ad_campaigns
DROP POLICY IF EXISTS "contacts_staff_select" ON public.contacts;
CREATE POLICY "contacts_staff_select" ON public.contacts
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('marketing.view')));

DROP POLICY IF EXISTS "contacts_staff_insert" ON public.contacts;
CREATE POLICY "contacts_staff_insert" ON public.contacts
  FOR INSERT TO authenticated
  WITH CHECK (
    source IN ('newsletter', 'contact_form', 'academy_inquiry')
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_any_role(ARRAY['event_coordinator']))
  );

DROP POLICY IF EXISTS "contacts_staff_update" ON public.contacts;
CREATE POLICY "contacts_staff_update" ON public.contacts
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('marketing.manage')) OR (SELECT private.has_any_role(ARRAY['event_coordinator'])))
  WITH CHECK ((SELECT private.has_permission('marketing.manage')) OR (SELECT private.has_any_role(ARRAY['event_coordinator'])));

DROP POLICY IF EXISTS "contacts_staff_delete" ON public.contacts;
CREATE POLICY "contacts_staff_delete" ON public.contacts
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('marketing.manage')));

DROP POLICY IF EXISTS "marketing_campaigns_staff_select" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_select" ON public.marketing_campaigns
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('marketing.view')));

DROP POLICY IF EXISTS "marketing_campaigns_staff_insert" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_insert" ON public.marketing_campaigns
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('marketing.manage')));

DROP POLICY IF EXISTS "marketing_campaigns_staff_update" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_update" ON public.marketing_campaigns
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('marketing.manage')))
  WITH CHECK ((SELECT private.has_permission('marketing.manage')));

DROP POLICY IF EXISTS "marketing_campaigns_staff_delete" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_delete" ON public.marketing_campaigns
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('marketing.manage')));

DROP POLICY IF EXISTS "campaign_deliveries_staff_select" ON public.campaign_deliveries;
CREATE POLICY "campaign_deliveries_staff_select" ON public.campaign_deliveries
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('marketing.view')));

DROP POLICY IF EXISTS "campaign_deliveries_staff_insert" ON public.campaign_deliveries;
CREATE POLICY "campaign_deliveries_staff_insert" ON public.campaign_deliveries
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('marketing.manage')));

DROP POLICY IF EXISTS "campaign_deliveries_staff_update" ON public.campaign_deliveries;
CREATE POLICY "campaign_deliveries_staff_update" ON public.campaign_deliveries
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('marketing.manage')))
  WITH CHECK ((SELECT private.has_permission('marketing.manage')));

DROP POLICY IF EXISTS "ad_campaigns_staff_select" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_select" ON public.ad_campaigns
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('ads.manage')) OR (SELECT private.has_permission('marketing.view')));

DROP POLICY IF EXISTS "ad_campaigns_staff_insert" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_insert" ON public.ad_campaigns
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('ads.manage')));

DROP POLICY IF EXISTS "ad_campaigns_staff_update" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_update" ON public.ad_campaigns
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('ads.manage')))
  WITH CHECK ((SELECT private.has_permission('ads.manage')));

DROP POLICY IF EXISTS "ad_campaigns_staff_delete" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_delete" ON public.ad_campaigns
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('ads.manage')));

-- news_articles, gallery_albums, gallery_media, career_openings, career_applications, inquiries, audit_logs
DROP POLICY IF EXISTS "news_articles_staff_select" ON public.news_articles;
CREATE POLICY "news_articles_staff_select" ON public.news_articles
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('cms.view')) OR (SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "news_articles_staff_insert" ON public.news_articles;
CREATE POLICY "news_articles_staff_insert" ON public.news_articles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "news_articles_staff_update" ON public.news_articles;
CREATE POLICY "news_articles_staff_update" ON public.news_articles
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('media.manage')))
  WITH CHECK ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "news_articles_staff_delete" ON public.news_articles;
CREATE POLICY "news_articles_staff_delete" ON public.news_articles
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager'])));

DROP POLICY IF EXISTS "gallery_albums_staff_select" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_select" ON public.gallery_albums
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('cms.view')) OR (SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_albums_staff_insert" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_insert" ON public.gallery_albums
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_albums_staff_update" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_update" ON public.gallery_albums
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('media.manage')))
  WITH CHECK ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_albums_staff_delete" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_delete" ON public.gallery_albums
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager'])));

DROP POLICY IF EXISTS "gallery_media_staff_select" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_select" ON public.gallery_media
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('cms.view')) OR (SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_media_staff_insert" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_insert" ON public.gallery_media
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_media_staff_update" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_update" ON public.gallery_media
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('media.manage')))
  WITH CHECK ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_media_staff_delete" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_delete" ON public.gallery_media
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager'])));

DROP POLICY IF EXISTS "career_openings_staff_select" ON public.career_openings;
CREATE POLICY "career_openings_staff_select" ON public.career_openings
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('careers.manage')) OR (SELECT private.has_permission('cms.view')));

DROP POLICY IF EXISTS "career_openings_staff_insert" ON public.career_openings;
CREATE POLICY "career_openings_staff_insert" ON public.career_openings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('careers.manage')));

DROP POLICY IF EXISTS "career_openings_staff_update" ON public.career_openings;
CREATE POLICY "career_openings_staff_update" ON public.career_openings
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('careers.manage')))
  WITH CHECK ((SELECT private.has_permission('careers.manage')));

DROP POLICY IF EXISTS "career_openings_staff_delete" ON public.career_openings;
CREATE POLICY "career_openings_staff_delete" ON public.career_openings
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('careers.manage')));

DROP POLICY IF EXISTS "career_applications_staff_select" ON public.career_applications;
CREATE POLICY "career_applications_staff_select" ON public.career_applications
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('careers.manage')) OR (SELECT private.has_any_role(ARRAY['viewer'])));

DROP POLICY IF EXISTS "career_applications_staff_update" ON public.career_applications;
CREATE POLICY "career_applications_staff_update" ON public.career_applications
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('careers.manage')))
  WITH CHECK ((SELECT private.has_permission('careers.manage')));

DROP POLICY IF EXISTS "career_applications_staff_delete" ON public.career_applications;
CREATE POLICY "career_applications_staff_delete" ON public.career_applications
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

DROP POLICY IF EXISTS "inquiries_staff_select" ON public.inquiries;
CREATE POLICY "inquiries_staff_select" ON public.inquiries
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('inquiries.view')));

DROP POLICY IF EXISTS "inquiries_staff_update" ON public.inquiries;
CREATE POLICY "inquiries_staff_update" ON public.inquiries
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('inquiries.manage')))
  WITH CHECK ((SELECT private.has_permission('inquiries.manage')));

DROP POLICY IF EXISTS "inquiries_staff_delete" ON public.inquiries;
CREATE POLICY "inquiries_staff_delete" ON public.inquiries
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

DROP POLICY IF EXISTS "audit_logs_staff_select" ON public.audit_logs;
CREATE POLICY "audit_logs_staff_select" ON public.audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_permission('audit.view')));

DROP POLICY IF EXISTS "audit_logs_staff_insert" ON public.audit_logs;
CREATE POLICY "audit_logs_staff_insert" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    (actor_id IS NULL OR actor_id = (SELECT auth.uid()))
    AND (SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'content_manager', 'event_coordinator', 'finance_officer', 'marketing_officer']))
  );

-- Also update admin_get_provider_secret_status to include admin role via has_permission
CREATE OR REPLACE FUNCTION public.admin_get_provider_secret_status()
RETURNS TABLE (
  provider_group text,
  provider_key text,
  configured_keys text[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (
    private.has_permission('finance.manage')
    OR private.has_permission('marketing.manage')
    OR private.has_permission('settings.manage')
  ) THEN
    RAISE EXCEPTION 'Access denied: insufficient privileges.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT
    'payment'::text AS provider_group,
    pp.provider_key,
    COALESCE((
      SELECT array_agg(k ORDER BY k)
      FROM jsonb_each_text(pp.secret_config) AS kv(k, v)
      WHERE btrim(COALESCE(v, '')) <> ''
    ), ARRAY[]::text[]) AS configured_keys
  FROM public.payment_providers pp
  WHERE private.has_permission('finance.manage') OR private.has_permission('settings.manage')

  UNION ALL

  SELECT
    'notification'::text AS provider_group,
    np.provider_key,
    COALESCE((
      SELECT array_agg(k ORDER BY k)
      FROM jsonb_each_text(np.secret_config) AS kv(k, v)
      WHERE btrim(COALESCE(v, '')) <> ''
    ), ARRAY[]::text[]) AS configured_keys
  FROM public.notification_providers np
  WHERE private.has_permission('marketing.manage') OR private.has_permission('settings.manage');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_provider_secret_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_provider_secret_status() TO authenticated, service_role;

-- ============================================================================
-- 7. INDEXES (100% FK Coverage + Query Performance)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_user_profiles_role
  ON public.user_profiles (role);
CREATE INDEX IF NOT EXISTS idx_user_profiles_invited_by
  ON public.user_profiles (invited_by);
CREATE INDEX IF NOT EXISTS idx_user_profiles_active_role_created
  ON public.user_profiles (is_active, role, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role
  ON public.role_permissions (role);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission
  ON public.role_permissions (permission);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
  ON public.audit_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cookie_consents_anon_created
  ON public.cookie_consents (anonymous_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cookie_consents_policy_created
  ON public.cookie_consents (policy_version, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cookie_consents_created_desc
  ON public.cookie_consents (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_accessibility_feedback_assigned_to
  ON public.accessibility_feedback (assigned_to);
CREATE INDEX IF NOT EXISTS idx_accessibility_feedback_status_created
  ON public.accessibility_feedback (status, created_at DESC);

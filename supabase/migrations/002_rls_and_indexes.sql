-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 002: Row-Level Security, Least-Privilege Grants, Views,
--                Performance Indexes, and Supabase Realtime Publication
-- Target: PostgreSQL 17 (Supabase)
-- ============================================================================

-- ============================================================================
-- 1. PRIVATE AUTHORIZATION HELPER FUNCTIONS (Not exposed via PostgREST)
--    Never reads user-editable raw_user_meta_data; reads public.user_profiles
--    authoritatively for the authenticated auth.uid().
-- ============================================================================

CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT up.role
  FROM public.user_profiles up
  WHERE up.id = (SELECT auth.uid())
    AND up.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_user_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT up.email
  FROM public.user_profiles up
  WHERE up.id = (SELECT auth.uid())
    AND up.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.has_any_role(allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = (SELECT auth.uid())
      AND up.is_active = true
      AND up.role = ANY(allowed_roles)
  );
$$;

-- Lock down private schema & helpers: NEVER accessible to PUBLIC or anon.
-- authenticated receives USAGE/EXECUTE solely for evaluating RLS predicates
-- (private schema is NOT exposed in PostgREST db_schemas).
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO postgres, service_role, authenticated;

REVOKE ALL ON FUNCTION private.current_user_role() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.current_user_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.has_any_role(text[]) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.current_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.current_user_email() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_any_role(text[]) TO authenticated, service_role;

-- ============================================================================
-- 2. SAFE SECURITY-INVOKER VIEWS (Never expose secret_config)
-- ============================================================================

CREATE OR REPLACE VIEW public.public_payment_providers
WITH (security_invoker = true)
AS
SELECT
  id,
  provider_key,
  display_name,
  description,
  supported_currencies,
  supported_methods,
  is_active,
  is_default,
  mode,
  public_config,
  updated_at
FROM public.payment_providers
WHERE is_active = true;

CREATE OR REPLACE VIEW public.admin_payment_providers
WITH (security_invoker = true)
AS
SELECT
  id,
  provider_key,
  display_name,
  description,
  supported_currencies,
  supported_methods,
  is_active,
  is_default,
  mode,
  public_config,
  last_tested_at,
  last_test_status,
  last_test_message,
  updated_at
FROM public.payment_providers;

CREATE OR REPLACE VIEW public.admin_notification_providers
WITH (security_invoker = true)
AS
SELECT
  id,
  channel,
  provider_key,
  display_name,
  description,
  is_active,
  is_default,
  public_config,
  sender_name,
  sender_address_or_id,
  last_tested_at,
  last_test_status,
  last_test_message,
  updated_at
FROM public.notification_providers;

-- ============================================================================
-- 3. ENABLE ROW-LEVEL SECURITY ON EVERY TABLE IN PUBLIC
-- ============================================================================

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badge_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issued_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 4. EXPLICIT LEAST-PRIVILEGE GRANTS (Strip Supabase default broad ACLs first)
-- ============================================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- 4a. Public (anon) read-only access on published content tables & safe view
GRANT SELECT ON
  public.site_settings,
  public.cms_sections,
  public.services,
  public.academy_programs,
  public.events,
  public.ad_campaigns,
  public.news_articles,
  public.gallery_albums,
  public.gallery_media,
  public.career_openings,
  public.public_payment_providers
TO anon;

-- Column-level SELECT on payment_providers for anon (EXCLUDES secret_config & test logs)
GRANT SELECT (
  id,
  provider_key,
  display_name,
  description,
  supported_currencies,
  supported_methods,
  is_active,
  is_default,
  mode,
  public_config,
  updated_at
) ON public.payment_providers TO anon;

-- Column-level INSERT-only on public lead/application submission tables for anon
GRANT INSERT (
  inquiry_type,
  full_name,
  email,
  phone,
  organization,
  subject,
  message,
  source_page,
  ad_campaign_id
) ON public.inquiries TO anon;

GRANT INSERT (
  career_id,
  full_name,
  email,
  phone,
  linkedin_url,
  portfolio_url,
  cover_letter
) ON public.career_applications TO anon;

GRANT INSERT (
  full_name,
  email,
  phone,
  organization,
  job_title,
  source,
  email_opt_in,
  sms_opt_in
) ON public.contacts TO anon;

-- 4b. Authenticated role grants (strictly enforced by RBAC RLS policies below)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.user_profiles,
  public.cms_sections,
  public.services,
  public.academy_programs,
  public.badge_templates,
  public.certificate_templates,
  public.events,
  public.event_registrations,
  public.registration_attendees,
  public.attendance_logs,
  public.issued_certificates,
  public.contacts,
  public.marketing_campaigns,
  public.ad_campaigns,
  public.news_articles,
  public.gallery_albums,
  public.gallery_media,
  public.career_openings,
  public.career_applications,
  public.inquiries
TO authenticated;

-- Singleton site_settings: never DELETE via authenticated
GRANT SELECT, INSERT, UPDATE ON public.site_settings TO authenticated;

-- Financial & delivery logs: append/update only, no DELETE via authenticated
GRANT SELECT, INSERT, UPDATE ON public.payment_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.campaign_deliveries TO authenticated;

-- Immutable audit trail: read + append only
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;

-- Provider config tables: NEVER grant SELECT on secret_config to browser roles!
-- Secrets are write-only from authenticated admins and readable only by service_role.
GRANT SELECT (
  id,
  provider_key,
  display_name,
  description,
  supported_currencies,
  supported_methods,
  is_active,
  is_default,
  mode,
  public_config,
  last_tested_at,
  last_test_status,
  last_test_message,
  updated_at
) ON public.payment_providers TO authenticated;

GRANT UPDATE (
  display_name,
  description,
  supported_currencies,
  supported_methods,
  is_active,
  is_default,
  mode,
  public_config,
  secret_config,
  last_tested_at,
  last_test_status,
  last_test_message
) ON public.payment_providers TO authenticated;

GRANT SELECT (
  id,
  channel,
  provider_key,
  display_name,
  description,
  is_active,
  is_default,
  public_config,
  sender_name,
  sender_address_or_id,
  last_tested_at,
  last_test_status,
  last_test_message,
  updated_at
) ON public.notification_providers TO authenticated;

GRANT UPDATE (
  display_name,
  description,
  is_active,
  is_default,
  public_config,
  secret_config,
  sender_name,
  sender_address_or_id,
  last_tested_at,
  last_test_status,
  last_test_message
) ON public.notification_providers TO authenticated;

GRANT SELECT ON
  public.public_payment_providers,
  public.admin_payment_providers,
  public.admin_notification_providers
TO authenticated;

-- ============================================================================
-- 5. ROW-LEVEL SECURITY POLICIES (Idempotent DROP + CREATE)
--    - Explicit TO clauses (never deprecated auth.role())
--    - (SELECT ...) wrapped auth/helper calls for InitPlan caching
--    - Both USING and WITH CHECK on every UPDATE policy
-- ============================================================================

-- 5.1 user_profiles
DROP POLICY IF EXISTS "user_profiles_select_own" ON public.user_profiles;
CREATE POLICY "user_profiles_select_own" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_profiles_select_staff_directory" ON public.user_profiles;
CREATE POLICY "user_profiles_select_staff_directory" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_any_role(ARRAY['super_admin']))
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
    OR (SELECT private.has_any_role(ARRAY['super_admin']))
  );

DROP POLICY IF EXISTS "user_profiles_update_own_safe" ON public.user_profiles;
CREATE POLICY "user_profiles_update_own_safe" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) AND is_active = true)
  WITH CHECK (
    id = (SELECT auth.uid())
    AND role = (SELECT private.current_user_role())
    AND is_active = true
  );

DROP POLICY IF EXISTS "user_profiles_update_super_admin" ON public.user_profiles;
CREATE POLICY "user_profiles_update_super_admin" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin'])));

DROP POLICY IF EXISTS "user_profiles_delete_super_admin" ON public.user_profiles;
CREATE POLICY "user_profiles_delete_super_admin" ON public.user_profiles
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- 5.2 site_settings
DROP POLICY IF EXISTS "site_settings_public_select" ON public.site_settings;
CREATE POLICY "site_settings_public_select" ON public.site_settings
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "site_settings_admin_insert" ON public.site_settings;
CREATE POLICY "site_settings_admin_insert" ON public.site_settings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "site_settings_admin_update" ON public.site_settings;
CREATE POLICY "site_settings_admin_update" ON public.site_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.3 cms_sections
DROP POLICY IF EXISTS "cms_sections_public_select" ON public.cms_sections;
CREATE POLICY "cms_sections_public_select" ON public.cms_sections
  FOR SELECT TO anon, authenticated
  USING (is_published = true);

DROP POLICY IF EXISTS "cms_sections_staff_select" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_select" ON public.cms_sections
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "cms_sections_staff_insert" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_insert" ON public.cms_sections
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "cms_sections_staff_update" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_update" ON public.cms_sections
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "cms_sections_staff_delete" ON public.cms_sections;
CREATE POLICY "cms_sections_staff_delete" ON public.cms_sections
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.4 services
DROP POLICY IF EXISTS "services_public_select" ON public.services;
CREATE POLICY "services_public_select" ON public.services
  FOR SELECT TO anon, authenticated
  USING (is_published = true);

DROP POLICY IF EXISTS "services_staff_select" ON public.services;
CREATE POLICY "services_staff_select" ON public.services
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "services_staff_insert" ON public.services;
CREATE POLICY "services_staff_insert" ON public.services
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "services_staff_update" ON public.services;
CREATE POLICY "services_staff_update" ON public.services
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "services_staff_delete" ON public.services;
CREATE POLICY "services_staff_delete" ON public.services
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.5 academy_programs
DROP POLICY IF EXISTS "academy_programs_public_select" ON public.academy_programs;
CREATE POLICY "academy_programs_public_select" ON public.academy_programs
  FOR SELECT TO anon, authenticated
  USING (is_published = true);

DROP POLICY IF EXISTS "academy_programs_staff_select" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_select" ON public.academy_programs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator', 'marketing_officer'])));

DROP POLICY IF EXISTS "academy_programs_staff_insert" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_insert" ON public.academy_programs
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator'])));

DROP POLICY IF EXISTS "academy_programs_staff_update" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_update" ON public.academy_programs
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator'])));

DROP POLICY IF EXISTS "academy_programs_staff_delete" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_delete" ON public.academy_programs
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.6 badge_templates
DROP POLICY IF EXISTS "badge_templates_staff_select" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_select" ON public.badge_templates
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'content_manager'])));

DROP POLICY IF EXISTS "badge_templates_staff_insert" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_insert" ON public.badge_templates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "badge_templates_staff_update" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_update" ON public.badge_templates
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "badge_templates_staff_delete" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_delete" ON public.badge_templates
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

-- 5.7 certificate_templates
DROP POLICY IF EXISTS "certificate_templates_staff_select" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_select" ON public.certificate_templates
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'content_manager'])));

DROP POLICY IF EXISTS "certificate_templates_staff_insert" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_insert" ON public.certificate_templates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "certificate_templates_staff_update" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_update" ON public.certificate_templates
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "certificate_templates_staff_delete" ON public.certificate_templates;
CREATE POLICY "certificate_templates_staff_delete" ON public.certificate_templates
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

-- 5.8 events
DROP POLICY IF EXISTS "events_public_select" ON public.events;
CREATE POLICY "events_public_select" ON public.events
  FOR SELECT TO anon, authenticated
  USING (status IN ('published', 'registration_open', 'sold_out', 'completed'));

DROP POLICY IF EXISTS "events_staff_select" ON public.events;
CREATE POLICY "events_staff_select" ON public.events
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator', 'finance_officer', 'marketing_officer'])));

DROP POLICY IF EXISTS "events_staff_insert" ON public.events;
CREATE POLICY "events_staff_insert" ON public.events
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'content_manager'])));

DROP POLICY IF EXISTS "events_staff_update" ON public.events;
CREATE POLICY "events_staff_update" ON public.events
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'content_manager'])));

DROP POLICY IF EXISTS "events_staff_delete" ON public.events;
CREATE POLICY "events_staff_delete" ON public.events
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

-- 5.9 event_registrations
DROP POLICY IF EXISTS "event_registrations_select_own_or_staff" ON public.event_registrations;
CREATE POLICY "event_registrations_select_own_or_staff" ON public.event_registrations
  FOR SELECT TO authenticated
  USING (
    lower(primary_contact_email) = lower((SELECT private.current_user_email()))
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'finance_officer', 'marketing_officer']))
  );

DROP POLICY IF EXISTS "event_registrations_staff_insert" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_insert" ON public.event_registrations
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'finance_officer'])));

DROP POLICY IF EXISTS "event_registrations_staff_update" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_update" ON public.event_registrations
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'finance_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'finance_officer'])));

DROP POLICY IF EXISTS "event_registrations_staff_delete" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_delete" ON public.event_registrations
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- 5.10 registration_attendees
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
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator', 'finance_officer']))
  );

DROP POLICY IF EXISTS "registration_attendees_staff_insert" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_insert" ON public.registration_attendees
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "registration_attendees_staff_update" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_update" ON public.registration_attendees
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "registration_attendees_staff_delete" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_delete" ON public.registration_attendees
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

-- 5.11 attendance_logs
DROP POLICY IF EXISTS "attendance_logs_staff_select" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_select" ON public.attendance_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "attendance_logs_staff_insert" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_insert" ON public.attendance_logs
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "attendance_logs_staff_update" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_update" ON public.attendance_logs
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "attendance_logs_staff_delete" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_delete" ON public.attendance_logs
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- 5.12 issued_certificates (public lookup via verify_certificate RPC only)
DROP POLICY IF EXISTS "issued_certificates_select_own_or_staff" ON public.issued_certificates;
CREATE POLICY "issued_certificates_select_own_or_staff" ON public.issued_certificates
  FOR SELECT TO authenticated
  USING (
    lower(recipient_email) = lower((SELECT private.current_user_email()))
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator']))
  );

DROP POLICY IF EXISTS "issued_certificates_staff_insert" ON public.issued_certificates;
CREATE POLICY "issued_certificates_staff_insert" ON public.issued_certificates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "issued_certificates_staff_update" ON public.issued_certificates;
CREATE POLICY "issued_certificates_staff_update" ON public.issued_certificates
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'event_coordinator'])));

DROP POLICY IF EXISTS "issued_certificates_staff_delete" ON public.issued_certificates;
CREATE POLICY "issued_certificates_staff_delete" ON public.issued_certificates
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- 5.13 payment_providers (secret_config blocked via column-level grants above)
DROP POLICY IF EXISTS "payment_providers_public_active_select" ON public.payment_providers;
CREATE POLICY "payment_providers_public_active_select" ON public.payment_providers
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "payment_providers_finance_select" ON public.payment_providers;
CREATE POLICY "payment_providers_finance_select" ON public.payment_providers
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer'])));

DROP POLICY IF EXISTS "payment_providers_finance_update" ON public.payment_providers;
CREATE POLICY "payment_providers_finance_update" ON public.payment_providers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer'])));

-- 5.14 payment_transactions
DROP POLICY IF EXISTS "payment_transactions_select_own_or_finance" ON public.payment_transactions;
CREATE POLICY "payment_transactions_select_own_or_finance" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (
    lower(payer_email) = lower((SELECT private.current_user_email()))
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer', 'event_coordinator']))
  );

DROP POLICY IF EXISTS "payment_transactions_finance_insert" ON public.payment_transactions;
CREATE POLICY "payment_transactions_finance_insert" ON public.payment_transactions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer'])));

DROP POLICY IF EXISTS "payment_transactions_finance_update" ON public.payment_transactions;
CREATE POLICY "payment_transactions_finance_update" ON public.payment_transactions
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer'])));

-- 5.15 notification_providers (zero anon access; secret_config blocked via column-level grants)
DROP POLICY IF EXISTS "notification_providers_staff_select" ON public.notification_providers;
CREATE POLICY "notification_providers_staff_select" ON public.notification_providers
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

DROP POLICY IF EXISTS "notification_providers_staff_update" ON public.notification_providers;
CREATE POLICY "notification_providers_staff_update" ON public.notification_providers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

-- 5.16 contacts
DROP POLICY IF EXISTS "contacts_public_insert" ON public.contacts;
CREATE POLICY "contacts_public_insert" ON public.contacts
  FOR INSERT TO anon
  WITH CHECK (source IN ('newsletter', 'contact_form', 'academy_inquiry'));

DROP POLICY IF EXISTS "contacts_staff_select" ON public.contacts;
CREATE POLICY "contacts_staff_select" ON public.contacts
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'event_coordinator'])));

DROP POLICY IF EXISTS "contacts_staff_insert" ON public.contacts;
CREATE POLICY "contacts_staff_insert" ON public.contacts
  FOR INSERT TO authenticated
  WITH CHECK (
    source IN ('newsletter', 'contact_form', 'academy_inquiry')
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'event_coordinator']))
  );

DROP POLICY IF EXISTS "contacts_staff_update" ON public.contacts;
CREATE POLICY "contacts_staff_update" ON public.contacts
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'event_coordinator'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'event_coordinator'])));

DROP POLICY IF EXISTS "contacts_staff_delete" ON public.contacts;
CREATE POLICY "contacts_staff_delete" ON public.contacts
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

-- 5.17 marketing_campaigns
DROP POLICY IF EXISTS "marketing_campaigns_staff_select" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_select" ON public.marketing_campaigns
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'event_coordinator'])));

DROP POLICY IF EXISTS "marketing_campaigns_staff_insert" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_insert" ON public.marketing_campaigns
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

DROP POLICY IF EXISTS "marketing_campaigns_staff_update" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_update" ON public.marketing_campaigns
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

DROP POLICY IF EXISTS "marketing_campaigns_staff_delete" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_staff_delete" ON public.marketing_campaigns
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

-- 5.18 campaign_deliveries
DROP POLICY IF EXISTS "campaign_deliveries_staff_select" ON public.campaign_deliveries;
CREATE POLICY "campaign_deliveries_staff_select" ON public.campaign_deliveries
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

DROP POLICY IF EXISTS "campaign_deliveries_staff_insert" ON public.campaign_deliveries;
CREATE POLICY "campaign_deliveries_staff_insert" ON public.campaign_deliveries
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

DROP POLICY IF EXISTS "campaign_deliveries_staff_update" ON public.campaign_deliveries;
CREATE POLICY "campaign_deliveries_staff_update" ON public.campaign_deliveries
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

-- 5.19 ad_campaigns
DROP POLICY IF EXISTS "ad_campaigns_public_active_select" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_public_active_select" ON public.ad_campaigns
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  );

DROP POLICY IF EXISTS "ad_campaigns_staff_select" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_select" ON public.ad_campaigns
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'content_manager'])));

DROP POLICY IF EXISTS "ad_campaigns_staff_insert" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_insert" ON public.ad_campaigns
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'content_manager'])));

DROP POLICY IF EXISTS "ad_campaigns_staff_update" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_update" ON public.ad_campaigns
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer', 'content_manager'])));

DROP POLICY IF EXISTS "ad_campaigns_staff_delete" ON public.ad_campaigns;
CREATE POLICY "ad_campaigns_staff_delete" ON public.ad_campaigns
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'marketing_officer'])));

-- 5.20 news_articles
DROP POLICY IF EXISTS "news_articles_public_select" ON public.news_articles;
CREATE POLICY "news_articles_public_select" ON public.news_articles
  FOR SELECT TO anon, authenticated
  USING (is_published = true);

DROP POLICY IF EXISTS "news_articles_staff_select" ON public.news_articles;
CREATE POLICY "news_articles_staff_select" ON public.news_articles
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "news_articles_staff_insert" ON public.news_articles;
CREATE POLICY "news_articles_staff_insert" ON public.news_articles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "news_articles_staff_update" ON public.news_articles;
CREATE POLICY "news_articles_staff_update" ON public.news_articles
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "news_articles_staff_delete" ON public.news_articles;
CREATE POLICY "news_articles_staff_delete" ON public.news_articles
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.21 gallery_albums
DROP POLICY IF EXISTS "gallery_albums_public_select" ON public.gallery_albums;
CREATE POLICY "gallery_albums_public_select" ON public.gallery_albums
  FOR SELECT TO anon, authenticated
  USING (is_published = true);

DROP POLICY IF EXISTS "gallery_albums_staff_select" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_select" ON public.gallery_albums
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer', 'event_coordinator'])));

DROP POLICY IF EXISTS "gallery_albums_staff_insert" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_insert" ON public.gallery_albums
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "gallery_albums_staff_update" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_update" ON public.gallery_albums
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "gallery_albums_staff_delete" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_delete" ON public.gallery_albums
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.22 gallery_media
DROP POLICY IF EXISTS "gallery_media_public_select" ON public.gallery_media;
CREATE POLICY "gallery_media_public_select" ON public.gallery_media
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.gallery_albums ga
      WHERE ga.id = album_id AND ga.is_published = true
    )
  );

DROP POLICY IF EXISTS "gallery_media_staff_select" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_select" ON public.gallery_media
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer', 'event_coordinator'])));

DROP POLICY IF EXISTS "gallery_media_staff_insert" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_insert" ON public.gallery_media
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "gallery_media_staff_update" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_update" ON public.gallery_media
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'marketing_officer'])));

DROP POLICY IF EXISTS "gallery_media_staff_delete" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_delete" ON public.gallery_media
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.23 career_openings
DROP POLICY IF EXISTS "career_openings_public_select" ON public.career_openings;
CREATE POLICY "career_openings_public_select" ON public.career_openings
  FOR SELECT TO anon, authenticated
  USING (is_published = true);

DROP POLICY IF EXISTS "career_openings_staff_select" ON public.career_openings;
CREATE POLICY "career_openings_staff_select" ON public.career_openings
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "career_openings_staff_insert" ON public.career_openings;
CREATE POLICY "career_openings_staff_insert" ON public.career_openings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "career_openings_staff_update" ON public.career_openings;
CREATE POLICY "career_openings_staff_update" ON public.career_openings
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "career_openings_staff_delete" ON public.career_openings;
CREATE POLICY "career_openings_staff_delete" ON public.career_openings
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

-- 5.24 career_applications
DROP POLICY IF EXISTS "career_applications_public_insert" ON public.career_applications;
CREATE POLICY "career_applications_public_insert" ON public.career_applications
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'new'
    AND EXISTS (
      SELECT 1 FROM public.career_openings co
      WHERE co.id = career_id AND co.is_published = true
    )
  );

DROP POLICY IF EXISTS "career_applications_staff_select" ON public.career_applications;
CREATE POLICY "career_applications_staff_select" ON public.career_applications
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "career_applications_staff_update" ON public.career_applications;
CREATE POLICY "career_applications_staff_update" ON public.career_applications
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager'])));

DROP POLICY IF EXISTS "career_applications_staff_delete" ON public.career_applications;
CREATE POLICY "career_applications_staff_delete" ON public.career_applications
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- 5.25 inquiries
DROP POLICY IF EXISTS "inquiries_public_insert" ON public.inquiries;
CREATE POLICY "inquiries_public_insert" ON public.inquiries
  FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'new' AND assigned_to IS NULL);

DROP POLICY IF EXISTS "inquiries_staff_select" ON public.inquiries;
CREATE POLICY "inquiries_staff_select" ON public.inquiries
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator', 'marketing_officer'])));

DROP POLICY IF EXISTS "inquiries_staff_update" ON public.inquiries;
CREATE POLICY "inquiries_staff_update" ON public.inquiries
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator', 'marketing_officer'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator', 'marketing_officer'])));

DROP POLICY IF EXISTS "inquiries_staff_delete" ON public.inquiries;
CREATE POLICY "inquiries_staff_delete" ON public.inquiries
  FOR DELETE TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- 5.26 audit_logs (append-only for staff, read-only for super_admin & finance_officer)
DROP POLICY IF EXISTS "audit_logs_staff_select" ON public.audit_logs;
CREATE POLICY "audit_logs_staff_select" ON public.audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'finance_officer'])));

DROP POLICY IF EXISTS "audit_logs_staff_insert" ON public.audit_logs;
CREATE POLICY "audit_logs_staff_insert" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    (actor_id IS NULL OR actor_id = (SELECT auth.uid()))
    AND (SELECT private.has_any_role(ARRAY['super_admin', 'content_manager', 'event_coordinator', 'finance_officer', 'marketing_officer']))
  );

-- ============================================================================
-- 6. INDEXES (100% FK Coverage, Composite, Partial, GIN FTS, Trigram & Arrays)
-- ============================================================================

-- user_profiles
CREATE INDEX IF NOT EXISTS idx_user_profiles_role_active
  ON public.user_profiles (role) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_user_profiles_email_lower
  ON public.user_profiles (lower(email));

-- cms_sections
CREATE INDEX IF NOT EXISTS idx_cms_sections_page_sort_pub
  ON public.cms_sections (page_slug, sort_order) WHERE is_published = true;

-- services
CREATE INDEX IF NOT EXISTS idx_services_pub_sort
  ON public.services (is_published, sort_order);
CREATE INDEX IF NOT EXISTS idx_services_featured_pub
  ON public.services (sort_order) WHERE is_published = true AND is_featured = true;
CREATE INDEX IF NOT EXISTS idx_services_search_vector_gin
  ON public.services USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_services_title_trgm
  ON public.services USING gin (title extensions.gin_trgm_ops);

-- academy_programs
CREATE INDEX IF NOT EXISTS idx_academy_programs_pub_cat_sort
  ON public.academy_programs (is_published, category, sort_order);
CREATE INDEX IF NOT EXISTS idx_academy_programs_featured_pub
  ON public.academy_programs (sort_order) WHERE is_published = true AND is_featured = true;
CREATE INDEX IF NOT EXISTS idx_academy_programs_search_vector_gin
  ON public.academy_programs USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_academy_programs_title_trgm
  ON public.academy_programs USING gin (title extensions.gin_trgm_ops);

-- badge_templates & certificate_templates (enforce single default)
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_templates_single_default
  ON public.badge_templates (is_default) WHERE is_default = true;
CREATE UNIQUE INDEX IF NOT EXISTS idx_certificate_templates_single_default
  ON public.certificate_templates (is_default) WHERE is_default = true;

-- events (all 3 FKs + public schedule + search)
CREATE INDEX IF NOT EXISTS idx_events_program_id
  ON public.events (program_id);
CREATE INDEX IF NOT EXISTS idx_events_badge_template_id
  ON public.events (badge_template_id);
CREATE INDEX IF NOT EXISTS idx_events_certificate_template_id
  ON public.events (certificate_template_id);
CREATE INDEX IF NOT EXISTS idx_events_status_start_date
  ON public.events (status, start_date);
CREATE INDEX IF NOT EXISTS idx_events_featured_upcoming
  ON public.events (start_date)
  WHERE is_featured = true AND status IN ('published', 'registration_open');
CREATE INDEX IF NOT EXISTS idx_events_search_vector_gin
  ON public.events USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_events_title_trgm
  ON public.events USING gin (title extensions.gin_trgm_ops);

-- event_registrations (FK + lookup & finance reporting)
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_status_created
  ON public.event_registrations (event_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_event_registrations_payment_status_created
  ON public.event_registrations (payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_event_registrations_email_lower
  ON public.event_registrations (lower(primary_contact_email));

-- registration_attendees (both FKs + check-in desk lookups)
CREATE INDEX IF NOT EXISTS idx_registration_attendees_registration_id
  ON public.registration_attendees (registration_id);
CREATE INDEX IF NOT EXISTS idx_registration_attendees_event_checked_in
  ON public.registration_attendees (event_id, checked_in);
CREATE INDEX IF NOT EXISTS idx_registration_attendees_email_lower
  ON public.registration_attendees (lower(email));

-- attendance_logs (all 3 FKs)
CREATE INDEX IF NOT EXISTS idx_attendance_logs_event_recorded
  ON public.attendance_logs (event_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_logs_attendee_recorded
  ON public.attendance_logs (attendee_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_logs_scanned_by
  ON public.attendance_logs (scanned_by);

-- issued_certificates (all 4 FKs + verification lookup)
CREATE INDEX IF NOT EXISTS idx_issued_certificates_event_id
  ON public.issued_certificates (event_id);
CREATE INDEX IF NOT EXISTS idx_issued_certificates_program_id
  ON public.issued_certificates (program_id);
CREATE INDEX IF NOT EXISTS idx_issued_certificates_attendee_id
  ON public.issued_certificates (attendee_id);
CREATE INDEX IF NOT EXISTS idx_issued_certificates_template_id
  ON public.issued_certificates (template_id);
CREATE INDEX IF NOT EXISTS idx_issued_certificates_code_upper
  ON public.issued_certificates (upper(certificate_code));
CREATE INDEX IF NOT EXISTS idx_issued_certificates_email_lower
  ON public.issued_certificates (lower(recipient_email));

-- payment_providers (single default)
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_providers_single_default
  ON public.payment_providers (is_default) WHERE is_default = true;

-- payment_transactions (both FKs + webhook reconciliation)
CREATE INDEX IF NOT EXISTS idx_payment_transactions_registration_created
  ON public.payment_transactions (registration_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_provider_extref
  ON public.payment_transactions (provider_key, external_reference);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_status_created
  ON public.payment_transactions (status, created_at DESC);

-- notification_providers (single default per channel)
CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_providers_single_default_per_channel
  ON public.notification_providers (channel) WHERE is_default = true;

-- contacts (CRM filtering, tag targeting, deduplication)
CREATE INDEX IF NOT EXISTS idx_contacts_source_created
  ON public.contacts (source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contacts_email_lower
  ON public.contacts (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_phone
  ON public.contacts (phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_tags_gin
  ON public.contacts USING gin (tags);

-- marketing_campaigns (both FKs + scheduler + tags)
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_target_event_id
  ON public.marketing_campaigns (target_event_id);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_created_by
  ON public.marketing_campaigns (created_by);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_status_scheduled
  ON public.marketing_campaigns (status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_target_tags_gin
  ON public.marketing_campaigns USING gin (target_tags);

-- campaign_deliveries (both FKs)
CREATE INDEX IF NOT EXISTS idx_campaign_deliveries_campaign_status
  ON public.campaign_deliveries (campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_campaign_deliveries_contact_sent
  ON public.campaign_deliveries (contact_id, sent_at DESC);

-- ad_campaigns (FK + active placement/priority + page targeting)
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_event_id
  ON public.ad_campaigns (event_id);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_active_placement
  ON public.ad_campaigns (placement, priority DESC, starts_at, ends_at)
  WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_target_pages_gin
  ON public.ad_campaigns USING gin (target_pages);

-- news_articles
CREATE INDEX IF NOT EXISTS idx_news_articles_pub_date
  ON public.news_articles (is_published, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_articles_category_pub_date
  ON public.news_articles (category, published_at DESC) WHERE is_published = true;
CREATE INDEX IF NOT EXISTS idx_news_articles_tags_gin
  ON public.news_articles USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_news_articles_search_vector_gin
  ON public.news_articles USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_news_articles_title_trgm
  ON public.news_articles USING gin (title extensions.gin_trgm_ops);

-- gallery_albums & gallery_media
CREATE INDEX IF NOT EXISTS idx_gallery_albums_pub_sort
  ON public.gallery_albums (is_published, sort_order);
CREATE INDEX IF NOT EXISTS idx_gallery_media_album_sort
  ON public.gallery_media (album_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_gallery_media_tags_gin
  ON public.gallery_media USING gin (tags);

-- career_openings & career_applications
CREATE INDEX IF NOT EXISTS idx_career_openings_pub_deadline
  ON public.career_openings (is_published, deadline);
CREATE INDEX IF NOT EXISTS idx_career_openings_search_vector_gin
  ON public.career_openings USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_career_openings_title_trgm
  ON public.career_openings USING gin (title extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_career_applications_career_status_created
  ON public.career_applications (career_id, status, created_at DESC);

-- inquiries (both FKs + inbox filtering)
CREATE INDEX IF NOT EXISTS idx_inquiries_ad_campaign_id
  ON public.inquiries (ad_campaign_id);
CREATE INDEX IF NOT EXISTS idx_inquiries_assigned_to
  ON public.inquiries (assigned_to);
CREATE INDEX IF NOT EXISTS idx_inquiries_status_created
  ON public.inquiries (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inquiries_type_created
  ON public.inquiries (inquiry_type, created_at DESC);

-- audit_logs (FK + entity timeline)
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
  ON public.audit_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_created
  ON public.audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_desc
  ON public.audit_logs (created_at DESC);

-- ============================================================================
-- 7. SUPABASE REALTIME PUBLICATION (Idempotent)
--    Live propagation of CMS, events, services, ads & media changes.
-- ============================================================================

DO $$
DECLARE
  tbl text;
  realtime_tables text[] := ARRAY[
    'site_settings',
    'cms_sections',
    'ad_campaigns',
    'events',
    'academy_programs',
    'services',
    'news_articles',
    'gallery_albums',
    'gallery_media',
    'career_openings'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY realtime_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END $$;

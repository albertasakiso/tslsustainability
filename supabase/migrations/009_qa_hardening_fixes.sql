-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 009: Stage 2 Security, RBAC, Trigger, Media-Ref & Search Hardening
-- Target: PostgreSQL 17 (Supabase)
-- ============================================================================
-- 1. H9:  Revoke direct anon INSERT on public form tables & anon EXECUTE on
--         subscribe_newsletter / create_event_registration (all public writes
--         route strictly through /api/public-submit with CAPTCHA & rate limits).
-- 2. H11: Align operational RLS DELETE/WRITE policies with private.has_permission()
--         and harden private.guard_super_admin_changes() across ALL columns.
-- 3. M15: Atomic public.admin_set_role_permissions(p_role, p_permissions) RPC.
-- 4. M17: Query-string-normalized check_media_references() (+ user_profiles.avatar_url
--         + gallery album context), check_out/DELETE sync triggers on attendance_logs
--         and issued_certificates, case-insensitive contacts.email normalization &
--         unique index, and escaped LIKE wildcards in search_tsl_content().
-- ============================================================================

-- ============================================================================
-- 1. H9: CLOSE DIRECT POSTGREST `anon` ANTI-ABUSE BYPASSES
-- ============================================================================

REVOKE INSERT ON public.inquiries FROM anon;
REVOKE INSERT ON public.career_applications FROM anon;
REVOKE INSERT ON public.contacts FROM anon;
REVOKE INSERT ON public.accessibility_feedback FROM anon;

REVOKE EXECUTE ON FUNCTION public.subscribe_newsletter(text, text, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.create_event_registration(
  uuid, text, text, text, text, text, text, text, boolean, boolean, text, jsonb
) FROM anon;

-- Ensure authenticated & service_role retain walk-in registration & server-side RPCs
GRANT EXECUTE ON FUNCTION public.subscribe_newsletter(text, text, text, text)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_event_registration(
  uuid, text, text, text, text, text, text, text, boolean, boolean, text, jsonb
) TO authenticated, service_role;

-- Remove anon from public write policies (public submissions execute server-side via service_role)
DROP POLICY IF EXISTS "contacts_public_insert" ON public.contacts;

DROP POLICY IF EXISTS "inquiries_public_insert" ON public.inquiries;
CREATE POLICY "inquiries_public_insert" ON public.inquiries
  FOR INSERT TO authenticated
  WITH CHECK (status = 'new' AND assigned_to IS NULL);

DROP POLICY IF EXISTS "career_applications_public_insert" ON public.career_applications;
CREATE POLICY "career_applications_public_insert" ON public.career_applications
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'new'
    AND EXISTS (
      SELECT 1 FROM public.career_openings co
      WHERE co.id = career_id AND co.is_published = true
    )
  );

DROP POLICY IF EXISTS "accessibility_feedback_public_insert" ON public.accessibility_feedback;
CREATE POLICY "accessibility_feedback_public_insert" ON public.accessibility_feedback
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'new'
    AND assigned_to IS NULL
    AND char_length(btrim(page_url)) >= 1
    AND char_length(btrim(message)) >= 5
  );

-- ============================================================================
-- 2. H11: PERMISSION-ALIGNED OPERATIONAL RLS POLICIES & SUPER-ADMIN GUARD
-- ============================================================================

-- site_settings
DROP POLICY IF EXISTS "site_settings_admin_insert" ON public.site_settings;
CREATE POLICY "site_settings_admin_insert" ON public.site_settings
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('cms.edit'))
  );

DROP POLICY IF EXISTS "site_settings_admin_update" ON public.site_settings;
CREATE POLICY "site_settings_admin_update" ON public.site_settings
  FOR UPDATE TO authenticated
  USING (
    (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('cms.edit'))
  )
  WITH CHECK (
    (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('cms.edit'))
  );

-- academy_programs
DROP POLICY IF EXISTS "academy_programs_staff_delete" ON public.academy_programs;
CREATE POLICY "academy_programs_staff_delete" ON public.academy_programs
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('academy.manage')));

-- events
DROP POLICY IF EXISTS "events_staff_delete" ON public.events;
CREATE POLICY "events_staff_delete" ON public.events
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('events.manage')));

-- badge_templates
DROP POLICY IF EXISTS "badge_templates_staff_insert" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_insert" ON public.badge_templates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS "badge_templates_staff_update" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_update" ON public.badge_templates
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('events.manage')))
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS "badge_templates_staff_delete" ON public.badge_templates;
CREATE POLICY "badge_templates_staff_delete" ON public.badge_templates
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('events.manage')));

-- event_registrations
DROP POLICY IF EXISTS "event_registrations_staff_insert" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_insert" ON public.event_registrations
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.manage'))
  );

DROP POLICY IF EXISTS "event_registrations_staff_update" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_update" ON public.event_registrations
  FOR UPDATE TO authenticated
  USING (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.manage'))
  )
  WITH CHECK (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.manage'))
  );

DROP POLICY IF EXISTS "event_registrations_staff_delete" ON public.event_registrations;
CREATE POLICY "event_registrations_staff_delete" ON public.event_registrations
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('events.manage')));

-- registration_attendees
DROP POLICY IF EXISTS "registration_attendees_staff_insert" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_insert" ON public.registration_attendees
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS "registration_attendees_staff_update" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_update" ON public.registration_attendees
  FOR UPDATE TO authenticated
  USING (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('events.checkin'))
  )
  WITH CHECK (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('events.checkin'))
  );

DROP POLICY IF EXISTS "registration_attendees_staff_delete" ON public.registration_attendees;
CREATE POLICY "registration_attendees_staff_delete" ON public.registration_attendees
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('events.manage')));

-- attendance_logs (allows events.checkin staff — including admin & event_coordinator — to undo check-ins)
DROP POLICY IF EXISTS "attendance_logs_staff_select" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_select" ON public.attendance_logs
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_permission('events.checkin'))
    OR (SELECT private.has_permission('events.view'))
  );

DROP POLICY IF EXISTS "attendance_logs_staff_delete" ON public.attendance_logs;
CREATE POLICY "attendance_logs_staff_delete" ON public.attendance_logs
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('events.checkin')));

-- issued_certificates
DROP POLICY IF EXISTS "issued_certificates_staff_delete" ON public.issued_certificates;
CREATE POLICY "issued_certificates_staff_delete" ON public.issued_certificates
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('certificates.manage')));

-- news_articles, gallery_albums, gallery_media
DROP POLICY IF EXISTS "news_articles_staff_delete" ON public.news_articles;
CREATE POLICY "news_articles_staff_delete" ON public.news_articles
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_albums_staff_delete" ON public.gallery_albums;
CREATE POLICY "gallery_albums_staff_delete" ON public.gallery_albums
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('media.manage')));

DROP POLICY IF EXISTS "gallery_media_staff_delete" ON public.gallery_media;
CREATE POLICY "gallery_media_staff_delete" ON public.gallery_media
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('media.manage')));

-- inquiries, career_applications, accessibility_feedback
DROP POLICY IF EXISTS "inquiries_staff_delete" ON public.inquiries;
CREATE POLICY "inquiries_staff_delete" ON public.inquiries
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('inquiries.manage')));

DROP POLICY IF EXISTS "career_applications_staff_delete" ON public.career_applications;
CREATE POLICY "career_applications_staff_delete" ON public.career_applications
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('careers.manage')));

DROP POLICY IF EXISTS "accessibility_feedback_admin_delete" ON public.accessibility_feedback;
CREATE POLICY "accessibility_feedback_admin_delete" ON public.accessibility_feedback
  FOR DELETE TO authenticated
  USING ((SELECT private.has_permission('accessibility.manage')));

-- anti-abuse & opt-out logs aligned with dynamic RBAC
DROP POLICY IF EXISTS "email_anti_abuse_settings_admin_select" ON public.email_anti_abuse_settings;
CREATE POLICY "email_anti_abuse_settings_admin_select" ON public.email_anti_abuse_settings
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('settings.view'))
  );

DROP POLICY IF EXISTS "email_anti_abuse_settings_admin_update" ON public.email_anti_abuse_settings;
CREATE POLICY "email_anti_abuse_settings_admin_update" ON public.email_anti_abuse_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_permission('settings.manage')))
  WITH CHECK ((SELECT private.has_permission('settings.manage')));

DROP POLICY IF EXISTS "email_anti_abuse_logs_admin_select" ON public.email_anti_abuse_logs;
CREATE POLICY "email_anti_abuse_logs_admin_select" ON public.email_anti_abuse_logs
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('audit.view'))
  );

DROP POLICY IF EXISTS "opt_out_logs_admin_select" ON public.opt_out_logs;
CREATE POLICY "opt_out_logs_admin_select" ON public.opt_out_logs
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_permission('consent.view'))
    OR (SELECT private.has_permission('settings.manage'))
  );

-- Strengthen super_admin guard: non-super_admin authenticated callers CANNOT
-- modify ANY column on a super_admin profile (not even email, name, or flags).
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
    -- Block non-super_admin authenticated callers from modifying ANY column on a super_admin account
    IF (OLD.role = 'super_admin' OR NEW.role = 'super_admin')
       AND v_caller_uid IS NOT NULL
       AND NOT v_caller_is_super THEN
      RAISE EXCEPTION 'Only an active super_admin can modify a super_admin account or assign the super_admin role.'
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

-- ============================================================================
-- 3. M15: ATOMIC ROLE PERMISSIONS UPDATE RPC (Zero Intermediate 403 Window)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_set_role_permissions(
  p_role text,
  p_permissions text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(
    NULLIF((SELECT auth.jwt() ->> 'role'), ''),
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    ''
  );
  v_session_role text := COALESCE(NULLIF(current_setting('role', true), ''), '');
  v_is_service_or_superuser boolean := (
    v_jwt_role = 'service_role'
    OR (
      v_jwt_role = ''
      AND (SELECT auth.uid()) IS NULL
      AND (
        v_session_role = 'service_role'
        OR (
          session_user IN ('postgres', 'supabase_admin')
          AND v_session_role IN ('', 'none', 'postgres', 'supabase_admin')
        )
      )
    )
  );
  v_next text[];
  v_prev text[];
  v_added text[];
  v_removed text[];
  v_unknown text[];
BEGIN
  IF NOT v_is_service_or_superuser
     AND NOT private.has_any_role(ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'Only super_admin can modify role permissions.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_role IS NULL OR btrim(p_role) = '' THEN
    RAISE EXCEPTION 'Role key is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_role = 'super_admin' THEN
    RAISE EXCEPTION 'Super Administrator permissions are permanently locked to full access and cannot be modified.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.role = p_role) THEN
    RAISE EXCEPTION 'Role "%" not found.', p_role
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Lock target role row so concurrent permission updates serialize cleanly
  PERFORM 1 FROM public.roles r WHERE r.role = p_role FOR UPDATE;

  SELECT COALESCE(array_agg(DISTINCT btrim(p) ORDER BY btrim(p)), ARRAY[]::text[])
  INTO v_next
  FROM unnest(COALESCE(p_permissions, ARRAY[]::text[])) AS p
  WHERE btrim(COALESCE(p, '')) <> '';

  -- Validate every permission against canonical super_admin / seeded permission catalog
  SELECT COALESCE(array_agg(p ORDER BY p), ARRAY[]::text[])
  INTO v_unknown
  FROM unnest(v_next) AS p
  WHERE NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp WHERE rp.permission = p
  );

  IF COALESCE(array_length(v_unknown, 1), 0) > 0 THEN
    RAISE EXCEPTION 'Unknown permission key(s): %', array_to_string(v_unknown, ', ')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT COALESCE(array_agg(rp.permission ORDER BY rp.permission), ARRAY[]::text[])
  INTO v_prev
  FROM public.role_permissions rp
  WHERE rp.role = p_role;

  SELECT COALESCE(array_agg(p ORDER BY p), ARRAY[]::text[])
  INTO v_added
  FROM unnest(v_next) AS p
  WHERE NOT (p = ANY(v_prev));

  SELECT COALESCE(array_agg(p ORDER BY p), ARRAY[]::text[])
  INTO v_removed
  FROM unnest(v_prev) AS p
  WHERE NOT (p = ANY(v_next));

  -- Atomic diff-only mutation inside single transaction (no delete-all gap!)
  IF COALESCE(array_length(v_removed, 1), 0) > 0 THEN
    DELETE FROM public.role_permissions
    WHERE role = p_role
      AND permission = ANY(v_removed);
  END IF;

  IF COALESCE(array_length(v_added, 1), 0) > 0 THEN
    INSERT INTO public.role_permissions (role, permission, description)
    SELECT
      p_role,
      p,
      COALESCE(
        (
          SELECT rp.description
          FROM public.role_permissions rp
          WHERE rp.permission = p
            AND rp.description IS NOT NULL
          ORDER BY (rp.role = 'super_admin') DESC
          LIMIT 1
        ),
        p
      )
    FROM unnest(v_added) AS p
    ON CONFLICT (role, permission) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'role', p_role,
    'permissions', to_jsonb(v_next),
    'added', to_jsonb(v_added),
    'removed', to_jsonb(v_removed),
    'total', COALESCE(array_length(v_next, 1), 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_role_permissions(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_role_permissions(text, text[]) TO authenticated, service_role;

-- ============================================================================
-- 4. M17: MEDIA-REF NORMALIZATION, ATTENDANCE/CERT SYNC TRIGGERS,
--         CASE-INSENSITIVE CONTACTS UNIQUENESS & SEARCH WILDCARD ESCAPING
-- ============================================================================

-- 4a. Upgraded public.check_media_references(p_urls text[])
--     - Strips ?query & #fragment before comparing so cache-busted URLs match
--     - Includes public.user_profiles.avatar_url
--     - Includes Gallery album title & ID context on gallery_media hits
CREATE OR REPLACE FUNCTION public.check_media_references(p_urls text[])
RETURNS TABLE (
  url text,
  entity_type text,
  entity_id text,
  entity_label text,
  page_or_location text,
  field_name text,
  admin_route text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(
    NULLIF((SELECT auth.jwt() ->> 'role'), ''),
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    ''
  );
  v_session_role text := COALESCE(NULLIF(current_setting('role', true), ''), '');
  v_is_service_or_superuser boolean := (
    v_jwt_role = 'service_role'
    OR (
      v_jwt_role = ''
      AND (SELECT auth.uid()) IS NULL
      AND (
        v_session_role = 'service_role'
        OR (
          session_user IN ('postgres', 'supabase_admin')
          AND v_session_role IN ('', 'none', 'postgres', 'supabase_admin')
        )
      )
    )
  );
BEGIN
  IF NOT v_is_service_or_superuser
     AND NOT private.has_permission('media.manage')
     AND NOT private.has_any_role(
       ARRAY['super_admin', 'admin', 'content_manager', 'event_coordinator', 'marketing_officer']
     ) THEN
    RAISE EXCEPTION 'Access denied: staff privileges required to inspect media references.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_urls IS NULL OR array_length(p_urls, 1) IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH target_urls AS (
    SELECT DISTINCT
      btrim(u) AS target_url,
      split_part(split_part(btrim(u), '?', 1), '#', 1) AS norm_url
    FROM unnest(p_urls) AS u
    WHERE btrim(COALESCE(u, '')) <> ''
  )
  -- 1. Global Site Settings (logos & default OpenGraph card)
  SELECT
    tu.target_url AS url,
    'site_settings'::text AS entity_type,
    ss.id::text AS entity_id,
    COALESCE(ss.org_name, 'Global Site Settings') AS entity_label,
    'Global Site Settings'::text AS page_or_location,
    CASE
      WHEN split_part(split_part(COALESCE(ss.logo_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'logo_url'
      WHEN split_part(split_part(COALESCE(ss.dark_logo_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'dark_logo_url'
      ELSE 'seo_defaults.og_image'
    END AS field_name,
    '/admin/cms?tab=settings'::text AS admin_route
  FROM target_urls tu
  JOIN public.site_settings ss
    ON split_part(split_part(COALESCE(ss.logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ss.dark_logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ss.seo_defaults ->> 'og_image', ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 2. CMS Page Sections (media_url & nested items JSONB)
  SELECT
    tu.target_url,
    'cms_section'::text,
    cs.id::text,
    COALESCE(NULLIF(cs.title, ''), cs.page_slug || ' / ' || cs.section_key),
    'Page: /' || CASE WHEN cs.page_slug = 'home' THEN '' ELSE cs.page_slug END || ' (' || cs.section_key || ')',
    CASE
      WHEN split_part(split_part(COALESCE(cs.media_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'media_url'
      ELSE 'items (JSON)'
    END,
    '/admin/cms'::text
  FROM target_urls tu
  JOIN public.cms_sections cs
    ON split_part(split_part(COALESCE(cs.media_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(cs.items::text, ''), tu.norm_url) > 0

  UNION ALL

  -- 3. Advisory Services
  SELECT
    tu.target_url,
    'service'::text,
    s.id::text,
    s.title,
    '/services/' || s.slug,
    'cover_image_url'::text,
    '/admin/services'::text
  FROM target_urls tu
  JOIN public.services s
    ON split_part(split_part(COALESCE(s.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 4. TSL Academy Programmes (cover_image_url, brochure_url & facilitators JSONB)
  SELECT
    tu.target_url,
    'academy_program'::text,
    ap.id::text,
    ap.title,
    '/academy/' || ap.slug,
    CASE
      WHEN split_part(split_part(COALESCE(ap.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'cover_image_url'
      WHEN split_part(split_part(COALESCE(ap.brochure_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'brochure_url'
      ELSE 'facilitators (JSON)'
    END,
    '/admin/academy'::text
  FROM target_urls tu
  JOIN public.academy_programs ap
    ON split_part(split_part(COALESCE(ap.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ap.brochure_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(ap.facilitators::text, ''), tu.norm_url) > 0

  UNION ALL

  -- 5. Events (cover_image_url, speakers & partner_logos JSONB)
  SELECT
    tu.target_url,
    'event'::text,
    e.id::text,
    e.title,
    '/events/' || e.slug,
    CASE
      WHEN split_part(split_part(COALESCE(e.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'cover_image_url'
      WHEN strpos(COALESCE(e.speakers::text, ''), tu.norm_url) > 0 THEN 'speakers (JSON)'
      ELSE 'partner_logos (JSON)'
    END,
    '/admin/events'::text
  FROM target_urls tu
  JOIN public.events e
    ON split_part(split_part(COALESCE(e.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(e.speakers::text, ''), tu.norm_url) > 0
    OR strpos(COALESCE(e.partner_logos::text, ''), tu.norm_url) > 0

  UNION ALL

  -- 6. News & Insights Articles
  SELECT
    tu.target_url,
    'news_article'::text,
    na.id::text,
    na.title,
    '/insights/' || na.slug,
    CASE
      WHEN split_part(split_part(COALESCE(na.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'cover_image_url'
      ELSE 'body'
    END,
    '/admin/content'::text
  FROM target_urls tu
  JOIN public.news_articles na
    ON split_part(split_part(COALESCE(na.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(na.body, ''), tu.norm_url) > 0

  UNION ALL

  -- 7. Ad Campaigns
  SELECT
    tu.target_url,
    'ad_campaign'::text,
    ac.id::text,
    ac.title,
    'Ad Placement: ' || ac.placement,
    'image_url'::text,
    '/admin/ads'::text
  FROM target_urls tu
  JOIN public.ad_campaigns ac
    ON split_part(split_part(COALESCE(ac.image_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 8. Physical Badge Templates
  SELECT
    tu.target_url,
    'badge_template'::text,
    bt.id::text,
    bt.name,
    'Event Badge Template'::text,
    CASE
      WHEN split_part(split_part(COALESCE(bt.logo_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'logo_url'
      ELSE 'layout_config (JSON)'
    END,
    '/admin/events?tab=badges'::text
  FROM target_urls tu
  JOIN public.badge_templates bt
    ON split_part(split_part(COALESCE(bt.logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(bt.layout_config::text, ''), tu.norm_url) > 0

  UNION ALL

  -- 9. Certificate Templates
  SELECT
    tu.target_url,
    'certificate_template'::text,
    ct.id::text,
    ct.name,
    'Certificate Template'::text,
    CASE
      WHEN split_part(split_part(COALESCE(ct.logo_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'logo_url'
      WHEN split_part(split_part(COALESCE(ct.partner_logo_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'partner_logo_url'
      WHEN strpos(COALESCE(ct.signatories::text, ''), tu.norm_url) > 0 THEN 'signatories (JSON)'
      ELSE 'layout_config (JSON)'
    END,
    '/admin/certificates'::text
  FROM target_urls tu
  JOIN public.certificate_templates ct
    ON split_part(split_part(COALESCE(ct.logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ct.partner_logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(ct.signatories::text, ''), tu.norm_url) > 0
    OR strpos(COALESCE(ct.layout_config::text, ''), tu.norm_url) > 0

  UNION ALL

  -- 10. Gallery Albums
  SELECT
    tu.target_url,
    'gallery_album'::text,
    ga.id::text,
    ga.title,
    '/gallery/' || ga.slug,
    'cover_image_url'::text,
    '/admin/content?tab=gallery'::text
  FROM target_urls tu
  JOIN public.gallery_albums ga
    ON split_part(split_part(COALESCE(ga.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 11. Gallery Media Library (with parent Album title & ID context)
  SELECT
    tu.target_url,
    'gallery_media'::text,
    gm.id::text,
    COALESCE(NULLIF(gm.title, ''), 'Gallery Photo'),
    'Album: ' || COALESCE(NULLIF(ga.title, ''), 'Gallery') || ' (' || gm.album_id::text || ')',
    'image_url'::text,
    '/admin/content?tab=gallery'::text
  FROM target_urls tu
  JOIN public.gallery_media gm
    ON split_part(split_part(COALESCE(gm.image_url, ''), '?', 1), '#', 1) = tu.norm_url
  LEFT JOIN public.gallery_albums ga
    ON ga.id = gm.album_id

  UNION ALL

  -- 12. Staff Profile Avatars
  SELECT
    tu.target_url,
    'user_profile'::text,
    up.id::text,
    COALESCE(NULLIF(up.full_name, ''), up.email),
    'Staff Profile Avatar (' || up.role || ')',
    'avatar_url'::text,
    '/admin/users'::text
  FROM target_urls tu
  JOIN public.user_profiles up
    ON split_part(split_part(COALESCE(up.avatar_url, ''), '?', 1), '#', 1) = tu.norm_url;
END;
$$;

REVOKE ALL ON FUNCTION public.check_media_references(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_media_references(text[]) TO authenticated, service_role;

-- 4b. Attendance trigger: handle INSERT, UPDATE, AND DELETE (check_in, check_out, undo)
CREATE OR REPLACE FUNCTION private.recompute_attendee_check_in(p_attendee_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_last_action text;
  v_last_at timestamptz;
  v_first_checkin timestamptz;
BEGIN
  IF p_attendee_id IS NULL THEN
    RETURN;
  END IF;

  SELECT al.action, al.recorded_at
  INTO v_last_action, v_last_at
  FROM public.attendance_logs al
  WHERE al.attendee_id = p_attendee_id
  ORDER BY al.recorded_at DESC, al.id DESC
  LIMIT 1;

  IF v_last_action = 'check_in' THEN
    SELECT MIN(al.recorded_at)
    INTO v_first_checkin
    FROM public.attendance_logs al
    WHERE al.attendee_id = p_attendee_id
      AND al.action = 'check_in';

    UPDATE public.registration_attendees
    SET checked_in = true,
        checked_in_at = COALESCE(v_first_checkin, v_last_at)
    WHERE id = p_attendee_id;
  ELSE
    UPDATE public.registration_attendees
    SET checked_in = false,
        checked_in_at = NULL
    WHERE id = p_attendee_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.recompute_attendee_check_in(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.sync_attendee_check_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM private.recompute_attendee_check_in(OLD.attendee_id);
    RETURN OLD;
  END IF;

  PERFORM private.recompute_attendee_check_in(NEW.attendee_id);
  IF TG_OP = 'UPDATE' AND OLD.attendee_id IS DISTINCT FROM NEW.attendee_id THEN
    PERFORM private.recompute_attendee_check_in(OLD.attendee_id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_attendee_check_in() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_attendee_check_in ON public.attendance_logs;
CREATE TRIGGER trg_sync_attendee_check_in
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_attendee_check_in();

-- 4c. Certificate sync trigger: handle INSERT, UPDATE, AND DELETE cleanly
CREATE OR REPLACE FUNCTION private.recompute_attendee_certificate(p_attendee_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_valid_code text;
BEGIN
  IF p_attendee_id IS NULL THEN
    RETURN;
  END IF;

  SELECT ic.certificate_code
  INTO v_valid_code
  FROM public.issued_certificates ic
  WHERE ic.attendee_id = p_attendee_id
    AND ic.status = 'valid'
  ORDER BY ic.created_at DESC, ic.id DESC
  LIMIT 1;

  IF v_valid_code IS NOT NULL THEN
    UPDATE public.registration_attendees
    SET certificate_issued = true,
        certificate_code = v_valid_code
    WHERE id = p_attendee_id;
  ELSE
    UPDATE public.registration_attendees
    SET certificate_issued = false,
        certificate_code = NULL
    WHERE id = p_attendee_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.recompute_attendee_certificate(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.sync_certificate_issued()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM private.recompute_attendee_certificate(OLD.attendee_id);
    RETURN OLD;
  END IF;

  PERFORM private.recompute_attendee_certificate(NEW.attendee_id);
  IF TG_OP = 'UPDATE' AND OLD.attendee_id IS DISTINCT FROM NEW.attendee_id THEN
    PERFORM private.recompute_attendee_certificate(OLD.attendee_id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_certificate_issued() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_certificate_issued ON public.issued_certificates;
CREATE TRIGGER trg_sync_certificate_issued
  AFTER INSERT OR UPDATE OF status, certificate_code, attendee_id OR DELETE ON public.issued_certificates
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_certificate_issued();

-- 4d. Case-insensitive contacts.email deduplication, normalization trigger & unique index
DO $$
DECLARE
  v_dup record;
BEGIN
  FOR v_dup IN
    WITH ranked AS (
      SELECT
        id,
        lower(btrim(email)) AS norm_email,
        first_value(id) OVER (
          PARTITION BY lower(btrim(email))
          ORDER BY last_engaged_at DESC NULLS LAST, created_at ASC, id ASC
        ) AS keep_id,
        row_number() OVER (
          PARTITION BY lower(btrim(email))
          ORDER BY last_engaged_at DESC NULLS LAST, created_at ASC, id ASC
        ) AS rn
      FROM public.contacts
      WHERE email IS NOT NULL AND btrim(email) <> ''
    )
    SELECT id, keep_id, norm_email
    FROM ranked
    WHERE rn > 1
  LOOP
    -- Preserve audit links & respect any opt-out before removing case-only duplicate
    UPDATE public.campaign_deliveries
    SET contact_id = v_dup.keep_id
    WHERE contact_id = v_dup.id;

    UPDATE public.opt_out_logs
    SET contact_id = v_dup.keep_id
    WHERE contact_id = v_dup.id;

    UPDATE public.contacts keeper
    SET
      email_opt_in = keeper.email_opt_in AND dup.email_opt_in,
      sms_opt_in = keeper.sms_opt_in AND dup.sms_opt_in,
      phone = COALESCE(keeper.phone, dup.phone),
      organization = COALESCE(keeper.organization, dup.organization),
      job_title = COALESCE(keeper.job_title, dup.job_title),
      tags = (
        SELECT ARRAY(
          SELECT DISTINCT t
          FROM unnest(COALESCE(keeper.tags, ARRAY[]::text[]) || COALESCE(dup.tags, ARRAY[]::text[])) AS t
        )
      )
    FROM public.contacts dup
    WHERE keeper.id = v_dup.keep_id
      AND dup.id = v_dup.id;

    DELETE FROM public.contacts WHERE id = v_dup.id;
  END LOOP;

  -- Lowercase & trim all existing contacts & event_registrations emails
  UPDATE public.contacts
  SET email = NULLIF(lower(btrim(email)), '')
  WHERE email IS NOT NULL
    AND email IS DISTINCT FROM NULLIF(lower(btrim(email)), '');

  UPDATE public.event_registrations
  SET primary_contact_email = lower(btrim(primary_contact_email))
  WHERE primary_contact_email IS DISTINCT FROM lower(btrim(primary_contact_email));
END $$;

CREATE OR REPLACE FUNCTION private.normalize_contact_email()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    NEW.email := NULLIF(lower(btrim(NEW.email)), '');
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.normalize_contact_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_contacts_normalize_email ON public.contacts;
CREATE TRIGGER trg_contacts_normalize_email
  BEFORE INSERT OR UPDATE OF email ON public.contacts
  FOR EACH ROW
  EXECUTE FUNCTION private.normalize_contact_email();

CREATE OR REPLACE FUNCTION private.normalize_registration_email()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.primary_contact_email IS NOT NULL THEN
    NEW.primary_contact_email := lower(btrim(NEW.primary_contact_email));
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.normalize_registration_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_event_registrations_normalize_email ON public.event_registrations;
CREATE TRIGGER trg_event_registrations_normalize_email
  BEFORE INSERT OR UPDATE OF primary_contact_email ON public.event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION private.normalize_registration_email();

DROP INDEX IF EXISTS public.idx_contacts_email_lower;
CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_email_lower_unique
  ON public.contacts (lower(email))
  WHERE email IS NOT NULL;

-- 4e. Escape LIKE metacharacters (%, _, \) in public.search_tsl_content
CREATE OR REPLACE FUNCTION public.search_tsl_content(
  query_text text,
  max_results integer DEFAULT 10
)
RETURNS TABLE (
  entity_type text,
  id uuid,
  slug text,
  title text,
  subtitle text,
  summary text,
  category text,
  url_path text,
  cover_image_url text,
  published_or_start_at timestamptz,
  score double precision
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_clean text := btrim(COALESCE(query_text, ''));
  v_norm text;
  v_like text;
  v_limit integer := LEAST(GREATEST(COALESCE(max_results, 10), 1), 50);
  v_web_q tsquery;
  v_prefix_terms text;
  v_prefix_q tsquery;
  v_or_terms text;
  v_or_q tsquery;
BEGIN
  IF char_length(v_clean) < 1 THEN
    RETURN;
  END IF;

  v_norm := lower(extensions.unaccent('extensions.unaccent'::regdictionary, v_clean));
  v_like := replace(replace(replace(v_norm, '\', '\\'), '%', '\%'), '_', '\_');
  v_web_q := websearch_to_tsquery('english', v_clean);

  SELECT
    string_agg(tok || ':*', ' & '),
    string_agg(tok || ':*', ' | ')
  INTO v_prefix_terms, v_or_terms
  FROM (
    SELECT regexp_replace(word, '[^a-zA-Z0-9]+', '', 'g') AS tok
    FROM unnest(regexp_split_to_array(v_norm, '\s+')) AS word
  ) t
  WHERE char_length(tok) >= 2;

  IF v_prefix_terms IS NOT NULL AND v_prefix_terms <> '' THEN
    BEGIN
      v_prefix_q := to_tsquery('english', v_prefix_terms);
    EXCEPTION WHEN OTHERS THEN
      v_prefix_q := NULL;
    END;
  END IF;

  IF v_or_terms IS NOT NULL AND v_or_terms <> '' THEN
    BEGIN
      v_or_q := to_tsquery('english', v_or_terms);
    EXCEPTION WHEN OTHERS THEN
      v_or_q := NULL;
    END;
  END IF;

  RETURN QUERY
  WITH combined AS (
    -- Services
    SELECT
      'service'::text AS entity_type,
      s.id,
      s.slug,
      s.title,
      s.standard_framework AS subtitle,
      s.summary,
      s.category,
      ('/services/' || s.slug)::text AS url_path,
      s.cover_image_url,
      s.updated_at AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(s.search_vector, v_web_q), 0) * 1.8
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(s.search_vector, v_prefix_q) ELSE 0 END, 0) * 0.9
        + COALESCE(CASE WHEN v_or_q IS NOT NULL THEN ts_rank_cd(s.search_vector, v_or_q) ELSE 0 END, 0) * 0.35
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, s.title)), v_norm) * 1.4
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(s.title, '') || ' ' || coalesce(s.summary, '') || ' ' || coalesce(s.category, '')))) * 0.8
        + CASE WHEN s.is_featured THEN 0.05 ELSE 0 END
      )::double precision AS score,
      (
        s.search_vector @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND s.search_vector @@ v_prefix_q)
        OR (v_or_q IS NOT NULL AND s.search_vector @@ v_or_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, s.title)), v_norm) >= 0.2
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(s.title, '') || ' ' || coalesce(s.summary, '') || ' ' || coalesce(s.standard_framework, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.services s
    WHERE s.is_published = true

    UNION ALL

    -- Academy Programs
    SELECT
      'academy_program'::text AS entity_type,
      ap.id,
      ap.slug,
      ap.title,
      ap.subtitle,
      ap.summary,
      ap.category,
      ('/academy/' || ap.slug)::text AS url_path,
      ap.cover_image_url,
      ap.updated_at AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(ap.search_vector, v_web_q), 0) * 1.8
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(ap.search_vector, v_prefix_q) ELSE 0 END, 0) * 0.9
        + COALESCE(CASE WHEN v_or_q IS NOT NULL THEN ts_rank_cd(ap.search_vector, v_or_q) ELSE 0 END, 0) * 0.35
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, ap.title)), v_norm) * 1.4
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(ap.title, '') || ' ' || coalesce(ap.summary, '') || ' ' || coalesce(ap.code, '')))) * 0.8
        + CASE WHEN ap.is_featured THEN 0.05 ELSE 0 END
      )::double precision AS score,
      (
        ap.search_vector @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND ap.search_vector @@ v_prefix_q)
        OR (v_or_q IS NOT NULL AND ap.search_vector @@ v_or_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, ap.title)), v_norm) >= 0.2
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(ap.title, '') || ' ' || coalesce(ap.subtitle, '') || ' ' || coalesce(ap.summary, '') || ' ' || coalesce(ap.code, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.academy_programs ap
    WHERE ap.is_published = true

    UNION ALL

    -- Events
    SELECT
      'event'::text AS entity_type,
      e.id,
      e.slug,
      e.title,
      e.subtitle,
      e.summary,
      e.category,
      ('/events/' || e.slug)::text AS url_path,
      e.cover_image_url,
      e.start_date AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(e.search_vector, v_web_q), 0) * 1.8
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(e.search_vector, v_prefix_q) ELSE 0 END, 0) * 0.9
        + COALESCE(CASE WHEN v_or_q IS NOT NULL THEN ts_rank_cd(e.search_vector, v_or_q) ELSE 0 END, 0) * 0.35
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, e.title)), v_norm) * 1.4
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(e.title, '') || ' ' || coalesce(e.summary, '') || ' ' || coalesce(e.location_name, '')))) * 0.8
        + CASE WHEN e.status = 'registration_open' THEN 0.1 ELSE 0 END
      )::double precision AS score,
      (
        e.search_vector @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND e.search_vector @@ v_prefix_q)
        OR (v_or_q IS NOT NULL AND e.search_vector @@ v_or_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, e.title)), v_norm) >= 0.2
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(e.title, '') || ' ' || coalesce(e.subtitle, '') || ' ' || coalesce(e.summary, '') || ' ' || coalesce(e.location_name, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.events e
    WHERE e.status IN ('published', 'registration_open', 'sold_out', 'completed')

    UNION ALL

    -- News Articles
    SELECT
      'news_article'::text AS entity_type,
      na.id,
      na.slug,
      na.title,
      na.author_name AS subtitle,
      na.excerpt AS summary,
      na.category,
      ('/insights/' || na.slug)::text AS url_path,
      na.cover_image_url,
      COALESCE(na.published_at, na.created_at) AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(na.search_vector, v_web_q), 0) * 1.7
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(na.search_vector, v_prefix_q) ELSE 0 END, 0) * 0.85
        + COALESCE(CASE WHEN v_or_q IS NOT NULL THEN ts_rank_cd(na.search_vector, v_or_q) ELSE 0 END, 0) * 0.3
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, na.title)), v_norm) * 1.35
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(na.title, '') || ' ' || coalesce(na.excerpt, '')))) * 0.75
        + CASE WHEN v_norm = ANY(na.tags) THEN 0.4 ELSE 0 END
      )::double precision AS score,
      (
        na.search_vector @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND na.search_vector @@ v_prefix_q)
        OR (v_or_q IS NOT NULL AND na.search_vector @@ v_or_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, na.title)), v_norm) >= 0.2
        OR v_norm = ANY(na.tags)
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(na.title, '') || ' ' || coalesce(na.excerpt, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.news_articles na
    WHERE na.is_published = true

    UNION ALL

    -- Career Openings
    SELECT
      'career'::text AS entity_type,
      co.id,
      co.slug,
      co.title,
      co.location AS subtitle,
      co.summary,
      COALESCE(co.department, co.employment_type) AS category,
      ('/careers/' || co.slug)::text AS url_path,
      NULL::text AS cover_image_url,
      co.created_at AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(co.search_vector, v_web_q), 0) * 1.7
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(co.search_vector, v_prefix_q) ELSE 0 END, 0) * 0.85
        + COALESCE(CASE WHEN v_or_q IS NOT NULL THEN ts_rank_cd(co.search_vector, v_or_q) ELSE 0 END, 0) * 0.3
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, co.title)), v_norm) * 1.35
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(co.title, '') || ' ' || coalesce(co.summary, '') || ' ' || coalesce(co.department, '')))) * 0.75
      )::double precision AS score,
      (
        co.search_vector @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND co.search_vector @@ v_prefix_q)
        OR (v_or_q IS NOT NULL AND co.search_vector @@ v_or_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, co.title)), v_norm) >= 0.2
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(co.title, '') || ' ' || coalesce(co.summary, '') || ' ' || coalesce(co.department, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.career_openings co
    WHERE co.is_published = true
  )
  SELECT
    c.entity_type,
    c.id,
    c.slug,
    c.title,
    c.subtitle,
    c.summary,
    c.category,
    c.url_path,
    c.cover_image_url,
    c.published_or_start_at,
    round(c.score::numeric, 4)::double precision AS score
  FROM combined c
  WHERE c.matched = true
  ORDER BY c.score DESC, c.published_or_start_at DESC NULLS LAST
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.search_tsl_content(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_tsl_content(text, integer) TO anon, authenticated, service_role;

-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 019: Enterprise Next-Gen Upgrades
--   A. Live FX Auto-Sync, Multi-Channel Alert Webhooks & Off-Site Backup Config
--   B. Corporate Purchase Order (PO) & Net-15 / Net-30 Payment Terms
--   C. Alumni Passwordless OTP Sessions Ledger (`public.alumni_otp_sessions`)
--   D. Private Course Materials Vault (`public.course_materials`) &
--      Private Supabase Storage Bucket (`tsl-course-materials`)
--   E. Extended `check_media_references(text[])` & Orphan Storage Audit
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: 100% safe to re-run (--force) without duplicates or data loss.
-- ============================================================================

-- ============================================================================
-- A. SITE SETTINGS EXTENSIONS (FX Auto-Sync, Alert Webhooks, Off-Site Backups)
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS fx_auto_sync_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fx_locked_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fx_last_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS fx_source_label text NOT NULL DEFAULT 'Manual / Bank of Ghana Indicative',
  ADD COLUMN IF NOT EXISTS alert_webhook_config jsonb NOT NULL DEFAULT '{"enabled":false,"slack_enabled":false,"teams_enabled":false,"whatsapp_enabled":false,"events":{"payment_challenge_created":true,"po_submitted":true,"webhook_signature_failed":true,"health_degraded":true,"offsite_backup_completed":true}}'::jsonb,
  ADD COLUMN IF NOT EXISTS offsite_backup_config jsonb NOT NULL DEFAULT '{"enabled":false,"provider":"r2","endpoint":"","region":"auto","bucket":"","prefix":"tsl-backups/","schedule":"weekly","encrypt_snapshots":true,"last_pushed_at":null,"last_object_key":null,"last_status":null}'::jsonb;

-- ============================================================================
-- B. CORPORATE PURCHASE ORDER (PO) & NET-15 / NET-30 PAYMENT TERMS
-- ============================================================================

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS po_number text,
  ADD COLUMN IF NOT EXISTS po_document_url text,
  ADD COLUMN IF NOT EXISTS payment_terms text NOT NULL DEFAULT 'immediate',
  ADD COLUMN IF NOT EXISTS po_approval_status text NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS po_reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS po_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS po_review_notes text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'invoices'
      AND c.conname = 'invoices_payment_terms_check'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_payment_terms_check
      CHECK (payment_terms IN ('immediate', 'net_15', 'net_30'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'invoices'
      AND c.conname = 'invoices_po_approval_status_check'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_po_approval_status_check
      CHECK (po_approval_status IN ('not_required', 'pending_review', 'approved', 'rejected'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_invoices_po_approval_status
  ON public.invoices (po_approval_status);

CREATE INDEX IF NOT EXISTS idx_invoices_po_reviewed_by
  ON public.invoices (po_reviewed_by);

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS po_number text,
  ADD COLUMN IF NOT EXISTS po_document_url text,
  ADD COLUMN IF NOT EXISTS payment_terms text NOT NULL DEFAULT 'immediate';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'event_registrations'
      AND c.conname = 'event_registrations_payment_terms_check'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT event_registrations_payment_terms_check
      CHECK (payment_terms IN ('immediate', 'net_15', 'net_30'));
  END IF;
END $$;

-- ============================================================================
-- C. ALUMNI PASSWORDLESS OTP SESSIONS (public.alumni_otp_sessions)
--    Server-only table: RLS enabled, ZERO anon/authenticated access or policies.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.alumni_otp_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  otp_hash text NOT NULL,
  session_token_hash text UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  otp_expires_at timestamptz NOT NULL,
  session_expires_at timestamptz,
  verified_at timestamptz,
  revoked_at timestamptz,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alumni_otp_sessions_email
  ON public.alumni_otp_sessions (email);

CREATE INDEX IF NOT EXISTS idx_alumni_otp_sessions_email_lower_created
  ON public.alumni_otp_sessions (lower(email), created_at DESC);

CREATE INDEX IF NOT EXISTS idx_alumni_otp_sessions_session_token_hash
  ON public.alumni_otp_sessions (session_token_hash)
  WHERE session_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_alumni_otp_sessions_otp_expires_at
  ON public.alumni_otp_sessions (otp_expires_at);

REVOKE ALL ON TABLE public.alumni_otp_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.alumni_otp_sessions TO service_role;

ALTER TABLE public.alumni_otp_sessions ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- D. PRIVATE COURSE MATERIALS VAULT (public.course_materials) &
--    PRIVATE SUPABASE STORAGE BUCKET (tsl-course-materials)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.course_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid REFERENCES public.academy_programs(id) ON DELETE SET NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  material_type text NOT NULL DEFAULT 'slides'
    CHECK (material_type IN ('slides', 'workbook', 'template', 'checklist', 'recording_link', 'reference')),
  storage_bucket text NOT NULL DEFAULT 'tsl-course-materials',
  storage_path text,
  external_url text,
  file_name text,
  file_size_bytes bigint,
  mime_type text,
  sort_order integer NOT NULL DEFAULT 100,
  is_published boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_course_materials_program_id
  ON public.course_materials (program_id);

CREATE INDEX IF NOT EXISTS idx_course_materials_event_id
  ON public.course_materials (event_id);

CREATE INDEX IF NOT EXISTS idx_course_materials_created_by
  ON public.course_materials (created_by);

CREATE INDEX IF NOT EXISTS idx_course_materials_is_published_sort
  ON public.course_materials (is_published, sort_order, created_at DESC);

DROP TRIGGER IF EXISTS trg_course_materials_updated_at ON public.course_materials;
CREATE TRIGGER trg_course_materials_updated_at
  BEFORE UPDATE ON public.course_materials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.course_materials FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.course_materials TO authenticated, service_role;

ALTER TABLE public.course_materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS course_materials_staff_select ON public.course_materials;
CREATE POLICY course_materials_staff_select
  ON public.course_materials
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('academy.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_any_role(ARRAY['super_admin']))
  );

DROP POLICY IF EXISTS course_materials_staff_insert ON public.course_materials;
CREATE POLICY course_materials_staff_insert
  ON public.course_materials
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('academy.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_any_role(ARRAY['super_admin']))
  );

DROP POLICY IF EXISTS course_materials_staff_update ON public.course_materials;
CREATE POLICY course_materials_staff_update
  ON public.course_materials
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('academy.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_any_role(ARRAY['super_admin']))
  )
  WITH CHECK (
    (SELECT private.has_permission('academy.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_any_role(ARRAY['super_admin']))
  );

DROP POLICY IF EXISTS course_materials_staff_delete ON public.course_materials;
CREATE POLICY course_materials_staff_delete
  ON public.course_materials
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.has_permission('academy.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_any_role(ARRAY['super_admin']))
  );

-- Publish public.course_materials to Supabase Realtime (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'course_materials'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.course_materials;
  END IF;
END $$;

-- Private Supabase Storage bucket `tsl-course-materials` (public = false, 25 MB limit)
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'tsl-course-materials',
  'tsl-course-materials',
  false,
  26214400,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'text/csv',
    'image/webp',
    'image/png',
    'image/jpeg'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  name               = EXCLUDED.name,
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS policies for private `tsl-course-materials` (NO anon policy!)
DROP POLICY IF EXISTS "tsl_course_materials_staff_select" ON storage.objects;
CREATE POLICY "tsl_course_materials_staff_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'tsl-course-materials'
    AND (
      (SELECT private.has_permission('academy.manage'))
      OR (SELECT private.has_permission('events.manage'))
      OR (SELECT private.has_permission('cms.edit'))
      OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
    )
  );

DROP POLICY IF EXISTS "tsl_course_materials_staff_insert" ON storage.objects;
CREATE POLICY "tsl_course_materials_staff_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'tsl-course-materials'
    AND (
      (SELECT private.has_permission('academy.manage'))
      OR (SELECT private.has_permission('events.manage'))
      OR (SELECT private.has_permission('cms.edit'))
      OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
    )
  );

DROP POLICY IF EXISTS "tsl_course_materials_staff_update" ON storage.objects;
CREATE POLICY "tsl_course_materials_staff_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'tsl-course-materials'
    AND (
      (SELECT private.has_permission('academy.manage'))
      OR (SELECT private.has_permission('events.manage'))
      OR (SELECT private.has_permission('cms.edit'))
      OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
    )
  )
  WITH CHECK (
    bucket_id = 'tsl-course-materials'
    AND (
      (SELECT private.has_permission('academy.manage'))
      OR (SELECT private.has_permission('events.manage'))
      OR (SELECT private.has_permission('cms.edit'))
      OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
    )
  );

DROP POLICY IF EXISTS "tsl_course_materials_staff_delete" ON storage.objects;
CREATE POLICY "tsl_course_materials_staff_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'tsl-course-materials'
    AND (
      (SELECT private.has_permission('academy.manage'))
      OR (SELECT private.has_permission('events.manage'))
      OR (SELECT private.has_permission('cms.edit'))
      OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
    )
  );

-- Seed 2 grounded starter course material metadata rows linked to live IFRS S1/S2 & Scope 1/2 programmes (idempotent)
INSERT INTO public.course_materials (
  program_id,
  event_id,
  title,
  description,
  material_type,
  storage_bucket,
  storage_path,
  external_url,
  file_name,
  sort_order,
  is_published
)
SELECT
  (SELECT id FROM public.academy_programs WHERE slug = 'ifrs-s1-s2-sustainability-reporting-preparers' LIMIT 1),
  (SELECT id FROM public.events WHERE slug = 'ifrs-s1-s2-preparers-workshop-dec-2026' LIMIT 1),
  'IFRS S1 & IFRS S2 Preparer Disclosure Readiness Checklist (Ghana ICAG 2027/2028)',
  'Structured four-pillar disclosure checklist covering governance, strategy, risk management, and metrics aligned to Ghana ICAG SPIE (1 Jan 2027) and OMA (1 Jan 2028) adoption milestones.',
  'checklist',
  'tsl-course-materials',
  NULL,
  'https://www.ifrs.org/issued-standards/ifrs-sustainability-standards-navigator/',
  NULL,
  10,
  true
WHERE NOT EXISTS (
  SELECT 1
  FROM public.course_materials cm
  WHERE cm.title = 'IFRS S1 & IFRS S2 Preparer Disclosure Readiness Checklist (Ghana ICAG 2027/2028)'
);

INSERT INTO public.course_materials (
  program_id,
  event_id,
  title,
  description,
  material_type,
  storage_bucket,
  storage_path,
  external_url,
  file_name,
  sort_order,
  is_published
)
SELECT
  (SELECT id FROM public.academy_programs WHERE slug = 'scope-1-2-ghg-emissions-accounting-lab' LIMIT 1),
  (SELECT id FROM public.events WHERE slug = 'ifrs-scope-1-2-virtual-clinic-jan-2027' LIMIT 1),
  'GHG Protocol Scope 1 & Scope 2 Activity Data Workbook & Emission Factor Reference',
  'Reference activity-data workbook structure covering stationary combustion, fleet fuel, standby generators, purchased electricity, and Year-2 ISSA 5000 limited assurance evidence lineage.',
  'workbook',
  'tsl-course-materials',
  NULL,
  'https://ghgprotocol.org/corporate-standard',
  NULL,
  20,
  true
WHERE NOT EXISTS (
  SELECT 1
  FROM public.course_materials cm
  WHERE cm.title = 'GHG Protocol Scope 1 & Scope 2 Activity Data Workbook & Emission Factor Reference'
);

-- ============================================================================
-- E. EXTEND check_media_references(text[]) & admin_find_orphaned_storage_objects()
--    WITH invoices.po_document_url AND event_registrations.po_document_url
-- ============================================================================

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
       ARRAY['super_admin', 'admin', 'content_manager', 'event_coordinator', 'marketing_officer', 'finance_officer']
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
  -- 1. Global Site Settings
  SELECT
    tu.target_url AS url,
    'site_settings'::text AS entity_type,
    ss.id::text AS entity_id,
    COALESCE(ss.org_name, 'Global Site Settings') AS entity_label,
    'Global Site Settings'::text AS page_or_location,
    CASE
      WHEN split_part(split_part(COALESCE(ss.logo_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'logo_url'
      WHEN split_part(split_part(COALESCE(ss.dark_logo_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'dark_logo_url'
      WHEN split_part(split_part(COALESCE(ss.company_profile_pdf_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'company_profile_pdf_url'
      ELSE 'seo_defaults.og_image'
    END AS field_name,
    '/admin/cms?tab=settings'::text AS admin_route
  FROM target_urls tu
  JOIN public.site_settings ss
    ON split_part(split_part(COALESCE(ss.logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ss.dark_logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ss.company_profile_pdf_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ss.seo_defaults ->> 'og_image', ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 2. CMS Page Sections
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

  -- 4. TSL Academy Programmes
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

  -- 5. Events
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
      WHEN split_part(split_part(COALESCE(ct.background_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'background_image_url'
      WHEN strpos(COALESCE(ct.signatories::text, ''), tu.norm_url) > 0 THEN 'signatories (JSON)'
      ELSE 'layout_config (JSON)'
    END,
    '/admin/certificates'::text
  FROM target_urls tu
  JOIN public.certificate_templates ct
    ON split_part(split_part(COALESCE(ct.logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ct.partner_logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ct.background_image_url, ''), '?', 1), '#', 1) = tu.norm_url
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

  -- 11. Gallery Media Library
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
    ON split_part(split_part(COALESCE(up.avatar_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 13. Partners, Clients, Sponsors & Media Partners
  SELECT
    tu.target_url,
    'partner_sponsor'::text,
    ps.id::text,
    ps.name,
    'Partners & Sponsors (' || ps.category || ')',
    'logo_url'::text,
    '/admin/partners'::text
  FROM target_urls tu
  JOIN public.partners_sponsors ps
    ON split_part(split_part(COALESCE(ps.logo_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 14. Leadership & Team Directory
  SELECT
    tu.target_url,
    'team_member'::text,
    tm.id::text,
    tm.full_name,
    'Leadership & Team (' || tm.role_title || ')',
    'photo_url'::text,
    '/admin/team'::text
  FROM target_urls tu
  JOIN public.team_members tm
    ON split_part(split_part(COALESCE(tm.photo_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 15. Payment Challenge Evidence Attachments
  SELECT
    tu.target_url,
    'payment_challenge'::text,
    pc.id::text,
    pc.case_number || ' — ' || pc.reporter_name,
    'Payment Challenge (' || pc.status || ')',
    'evidence_url'::text,
    '/admin/finance'::text
  FROM target_urls tu
  JOIN public.payment_challenges pc
    ON split_part(split_part(COALESCE(pc.evidence_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 16. Company Newsletter Issues (cover image & PDF attachment)
  SELECT
    tu.target_url,
    'newsletter_issue'::text,
    ni.id::text,
    ni.issue_number || ' — ' || ni.title,
    '/newsletters?issue=' || ni.slug,
    CASE
      WHEN split_part(split_part(COALESCE(ni.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'cover_image_url'
      ELSE 'pdf_url'
    END,
    '/admin/newsletters'::text
  FROM target_urls tu
  JOIN public.newsletter_issues ni
    ON split_part(split_part(COALESCE(ni.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ni.pdf_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 17. Invoices Corporate Purchase Order (PO) Documents
  SELECT
    tu.target_url,
    'invoice'::text,
    inv.id::text,
    inv.invoice_number || ' — ' || inv.bill_to_name,
    'Invoice PO (' || inv.po_approval_status || ')',
    'po_document_url'::text,
    '/admin/finance'::text
  FROM target_urls tu
  JOIN public.invoices inv
    ON split_part(split_part(COALESCE(inv.po_document_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 18. Event Registrations Corporate Purchase Order (PO) Documents
  SELECT
    tu.target_url,
    'event_registration'::text,
    er.id::text,
    er.registration_code || ' — ' || er.primary_contact_name,
    'Registration PO (' || er.payment_terms || ')',
    'po_document_url'::text,
    '/admin/events'::text
  FROM target_urls tu
  JOIN public.event_registrations er
    ON split_part(split_part(COALESCE(er.po_document_url, ''), '?', 1), '#', 1) = tu.norm_url;
END;
$$;

REVOKE ALL ON FUNCTION public.check_media_references(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_media_references(text[]) TO authenticated, service_role;

-- Extend public.admin_find_orphaned_storage_objects() with invoices & event_registrations po_document_url
CREATE OR REPLACE FUNCTION public.admin_find_orphaned_storage_objects()
RETURNS TABLE (
  name text,
  bucket_id text,
  size_bytes bigint,
  mime_type text,
  created_at timestamptz,
  public_url text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(
    NULLIF((SELECT auth.jwt() ->> 'role'), ''),
    NULLIF(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    ''
  );
  v_session_role text := COALESCE(NULLIF(pg_catalog.current_setting('role', true), ''), '');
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
  v_public_base text;
BEGIN
  IF NOT v_is_service_or_superuser
     AND NOT private.has_permission('settings.view')
     AND NOT private.has_permission('settings.manage') THEN
    RAISE EXCEPTION 'Access denied: settings.view or settings.manage permission required.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(
    (
      SELECT substring(ss.logo_url FROM '^(https?://[^/]+/storage/v1/object/public/tsl-media/)')
      FROM public.site_settings ss
      WHERE ss.logo_url ~ '^https?://[^/]+/storage/v1/object/public/tsl-media/'
      LIMIT 1
    ),
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/'
  )
  INTO v_public_base;

  RETURN QUERY
  WITH media_blobs AS (
    SELECT ss.logo_url AS ref_text FROM public.site_settings ss WHERE ss.logo_url IS NOT NULL
    UNION ALL
    SELECT ss.dark_logo_url FROM public.site_settings ss WHERE ss.dark_logo_url IS NOT NULL
    UNION ALL
    SELECT ss.company_profile_pdf_url FROM public.site_settings ss WHERE ss.company_profile_pdf_url IS NOT NULL
    UNION ALL
    SELECT ss.seo_defaults::text FROM public.site_settings ss WHERE ss.seo_defaults IS NOT NULL
    UNION ALL
    SELECT cs.media_url FROM public.cms_sections cs WHERE cs.media_url IS NOT NULL
    UNION ALL
    SELECT cs.items::text FROM public.cms_sections cs WHERE cs.items IS NOT NULL
    UNION ALL
    SELECT s.cover_image_url FROM public.services s WHERE s.cover_image_url IS NOT NULL
    UNION ALL
    SELECT ap.cover_image_url FROM public.academy_programs ap WHERE ap.cover_image_url IS NOT NULL
    UNION ALL
    SELECT ap.brochure_url FROM public.academy_programs ap WHERE ap.brochure_url IS NOT NULL
    UNION ALL
    SELECT ap.facilitators::text FROM public.academy_programs ap WHERE ap.facilitators IS NOT NULL
    UNION ALL
    SELECT e.cover_image_url FROM public.events e WHERE e.cover_image_url IS NOT NULL
    UNION ALL
    SELECT e.speakers::text FROM public.events e WHERE e.speakers IS NOT NULL
    UNION ALL
    SELECT e.partner_logos::text FROM public.events e WHERE e.partner_logos IS NOT NULL
    UNION ALL
    SELECT na.cover_image_url FROM public.news_articles na WHERE na.cover_image_url IS NOT NULL
    UNION ALL
    SELECT na.body FROM public.news_articles na WHERE na.body IS NOT NULL
    UNION ALL
    SELECT ac.image_url FROM public.ad_campaigns ac WHERE ac.image_url IS NOT NULL
    UNION ALL
    SELECT bt.logo_url FROM public.badge_templates bt WHERE bt.logo_url IS NOT NULL
    UNION ALL
    SELECT bt.layout_config::text FROM public.badge_templates bt WHERE bt.layout_config IS NOT NULL
    UNION ALL
    SELECT ct.logo_url FROM public.certificate_templates ct WHERE ct.logo_url IS NOT NULL
    UNION ALL
    SELECT ct.partner_logo_url FROM public.certificate_templates ct WHERE ct.partner_logo_url IS NOT NULL
    UNION ALL
    SELECT ct.background_image_url FROM public.certificate_templates ct WHERE ct.background_image_url IS NOT NULL
    UNION ALL
    SELECT ct.signatories::text FROM public.certificate_templates ct WHERE ct.signatories IS NOT NULL
    UNION ALL
    SELECT ct.layout_config::text FROM public.certificate_templates ct WHERE ct.layout_config IS NOT NULL
    UNION ALL
    SELECT ga.cover_image_url FROM public.gallery_albums ga WHERE ga.cover_image_url IS NOT NULL
    UNION ALL
    SELECT gm.image_url FROM public.gallery_media gm WHERE gm.image_url IS NOT NULL
    UNION ALL
    SELECT up.avatar_url FROM public.user_profiles up WHERE up.avatar_url IS NOT NULL
    UNION ALL
    SELECT ps.logo_url FROM public.partners_sponsors ps WHERE ps.logo_url IS NOT NULL
    UNION ALL
    SELECT tm.photo_url FROM public.team_members tm WHERE tm.photo_url IS NOT NULL
    UNION ALL
    SELECT pc.evidence_url FROM public.payment_challenges pc WHERE pc.evidence_url IS NOT NULL
    UNION ALL
    SELECT ni.cover_image_url FROM public.newsletter_issues ni WHERE ni.cover_image_url IS NOT NULL
    UNION ALL
    SELECT ni.pdf_url FROM public.newsletter_issues ni WHERE ni.pdf_url IS NOT NULL
    UNION ALL
    SELECT inv.po_document_url FROM public.invoices inv WHERE inv.po_document_url IS NOT NULL
    UNION ALL
    SELECT er.po_document_url FROM public.event_registrations er WHERE er.po_document_url IS NOT NULL
  )
  SELECT
    o.name::text AS name,
    o.bucket_id::text AS bucket_id,
    CASE
      WHEN (o.metadata ->> 'size') ~ '^[0-9]+$' THEN (o.metadata ->> 'size')::bigint
      ELSE 0::bigint
    END AS size_bytes,
    COALESCE(NULLIF(o.metadata ->> 'mimetype', ''), 'application/octet-stream')::text AS mime_type,
    o.created_at AS created_at,
    (v_public_base || o.name)::text AS public_url
  FROM storage.objects o
  WHERE o.bucket_id = 'tsl-media'
    AND o.name IS NOT NULL
    AND o.name <> ''
    AND o.name NOT LIKE '%/.emptyFolderPlaceholder'
    AND right(o.name, 1) <> '/'
    AND NOT EXISTS (
      SELECT 1
      FROM media_blobs mb
      WHERE pg_catalog.strpos(mb.ref_text, '/tsl-media/' || o.name) > 0
         OR pg_catalog.strpos(mb.ref_text, '/tsl-media/' || pg_catalog.replace(o.name, ' ', '%20')) > 0
         OR mb.ref_text = o.name
    )
  ORDER BY size_bytes DESC, o.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_find_orphaned_storage_objects() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_find_orphaned_storage_objects() TO authenticated, service_role;

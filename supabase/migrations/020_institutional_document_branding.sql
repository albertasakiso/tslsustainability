-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 020: Institutional Certificate Co-Branding, Unified 5-Surface
--                Partner Placement Matrix, Multi-Currency Settlement Accounts,
--                Badge Role Themes, Newsletter Sponsor Spotlight & Historical
--                Media Reference Immutability
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: 100% safe to re-run (--force) without duplicates or data loss.
-- ============================================================================

-- ============================================================================
-- A. UNIFIED 5-SURFACE PARTNER PLACEMENT MATRIX (public.partners_sponsors)
-- ============================================================================

ALTER TABLE public.partners_sponsors
  ADD COLUMN IF NOT EXISTS show_on_certificates boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_on_newsletters boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_on_event_detail boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_partners_sponsors_certificates
  ON public.partners_sponsors (display_order, name)
  WHERE is_published = true AND show_on_certificates = true;

CREATE INDEX IF NOT EXISTS idx_partners_sponsors_newsletters
  ON public.partners_sponsors (display_order, name)
  WHERE is_published = true AND show_on_newsletters = true;

-- Idempotent default placement opt-ins
UPDATE public.partners_sponsors
SET show_on_certificates = true
WHERE slug IN (
  'ifrs-sustainability-alliance-issb',
  'institute-of-chartered-accountants-ghana-icag'
)
AND show_on_certificates = false;

UPDATE public.partners_sponsors
SET show_on_newsletters = true
WHERE category IN (
  'platinum_sponsor',
  'gold_sponsor',
  'institutional_sponsor'
)
AND show_on_newsletters = false;

-- ============================================================================
-- B. INSTITUTIONAL CERTIFICATE DESIGNER COLUMNS (public.certificate_templates)
-- ============================================================================

ALTER TABLE public.certificate_templates
  ADD COLUMN IF NOT EXISTS serial_prefix text NOT NULL DEFAULT 'TSL-CERT',
  ADD COLUMN IF NOT EXISTS accreditation_code text,
  ADD COLUMN IF NOT EXISTS validity_years integer,
  ADD COLUMN IF NOT EXISTS font_pairing text NOT NULL DEFAULT 'institutional_serif',
  ADD COLUMN IF NOT EXISTS stamp_mode text NOT NULL DEFAULT 'svg_seal',
  ADD COLUMN IF NOT EXISTS stamp_image_url text,
  ADD COLUMN IF NOT EXISTS watermark_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS watermark_image_url text,
  ADD COLUMN IF NOT EXISTS watermark_opacity numeric(4,2) NOT NULL DEFAULT 0.05,
  ADD COLUMN IF NOT EXISTS partner_branding_config jsonb NOT NULL DEFAULT '{"header_co_issuers":[],"client_co_brand":null,"footer_label":"In Partnership With","footer_sponsors":[],"logo_size":"standard","monochrome_sponsors":false,"auto_inherit_event_partners":false}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'certificate_templates'
      AND c.conname = 'certificate_templates_validity_years_check'
  ) THEN
    ALTER TABLE public.certificate_templates
      ADD CONSTRAINT certificate_templates_validity_years_check
      CHECK (validity_years IS NULL OR (validity_years >= 1 AND validity_years <= 20));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'certificate_templates'
      AND c.conname = 'certificate_templates_font_pairing_check'
  ) THEN
    ALTER TABLE public.certificate_templates
      ADD CONSTRAINT certificate_templates_font_pairing_check
      CHECK (font_pairing IN ('institutional_serif', 'executive_sans', 'academic_classic'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'certificate_templates'
      AND c.conname = 'certificate_templates_stamp_mode_check'
  ) THEN
    ALTER TABLE public.certificate_templates
      ADD CONSTRAINT certificate_templates_stamp_mode_check
      CHECK (stamp_mode IN ('svg_seal', 'uploaded_stamp', 'none'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'certificate_templates'
      AND c.conname = 'certificate_templates_watermark_opacity_check'
  ) THEN
    ALTER TABLE public.certificate_templates
      ADD CONSTRAINT certificate_templates_watermark_opacity_check
      CHECK (watermark_opacity >= 0.02 AND watermark_opacity <= 0.12);
  END IF;
END $$;

-- ============================================================================
-- C. ISSUED CERTIFICATES VALIDITY & IMMUTABLE HISTORICAL SNAPSHOT
--    (public.issued_certificates) + UPDATED verify_certificate() RPC
-- ============================================================================

ALTER TABLE public.issued_certificates
  ADD COLUMN IF NOT EXISTS valid_until date,
  ADD COLUMN IF NOT EXISTS template_snapshot jsonb;

CREATE OR REPLACE FUNCTION public.verify_certificate(cert_code text)
RETURNS TABLE(
  certificate_code text,
  status text,
  is_valid boolean,
  recipient_name text,
  organization text,
  program_title text,
  completion_date date,
  issue_date date,
  event_title text,
  event_slug text,
  program_slug text,
  rendered_metadata jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text := upper(btrim(COALESCE(cert_code, '')));
BEGIN
  IF char_length(v_code) < 4 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    ic.certificate_code,
    ic.status,
    (ic.status = 'valid') AS is_valid,
    ic.recipient_name,
    ic.organization,
    ic.program_title,
    ic.completion_date,
    ic.issue_date,
    e.title AS event_title,
    e.slug AS event_slug,
    ap.slug AS program_slug,
    COALESCE(ic.rendered_metadata, '{}'::jsonb)
      || CASE
           WHEN ic.valid_until IS NOT NULL THEN jsonb_build_object('valid_until', ic.valid_until)
           ELSE '{}'::jsonb
         END
      || CASE
           WHEN ic.template_snapshot IS NOT NULL AND jsonb_typeof(ic.template_snapshot) = 'object' THEN
             jsonb_build_object('template', ic.template_snapshot)
           WHEN ct.id IS NOT NULL THEN jsonb_build_object(
             'template', jsonb_build_object(
               'id', ct.id,
               'name', ct.name,
               'event_type', ct.event_type,
               'layout_style', ct.layout_style,
               'orientation', ct.orientation,
               'primary_color', ct.primary_color,
               'secondary_color', ct.secondary_color,
               'accent_color', ct.accent_color,
               'border_style', ct.border_style,
               'logo_url', ct.logo_url,
               'partner_logo_url', ct.partner_logo_url,
               'background_image_url', ct.background_image_url,
               'title_text', ct.title_text,
               'subtitle_text', ct.subtitle_text,
               'body_template', ct.body_template,
               'footer_note', ct.footer_note,
               'cpd_hours_label', ct.cpd_hours_label,
               'seal_text', ct.seal_text,
               'show_seal', ct.show_seal,
               'show_qr', ct.show_qr,
               'show_border', ct.show_border,
               'enable_digital_signatures', ct.enable_digital_signatures,
               'signatories', ct.signatories,
               'serial_prefix', ct.serial_prefix,
               'accreditation_code', ct.accreditation_code,
               'validity_years', ct.validity_years,
               'font_pairing', ct.font_pairing,
               'stamp_mode', ct.stamp_mode,
               'stamp_image_url', ct.stamp_image_url,
               'watermark_enabled', ct.watermark_enabled,
               'watermark_image_url', ct.watermark_image_url,
               'watermark_opacity', ct.watermark_opacity,
               'partner_branding_config', ct.partner_branding_config
             )
           )
           ELSE '{}'::jsonb
         END AS rendered_metadata
  FROM public.issued_certificates ic
  LEFT JOIN public.events e ON e.id = ic.event_id
  LEFT JOIN public.academy_programs ap ON ap.id = ic.program_id
  LEFT JOIN LATERAL (
    SELECT t.*
    FROM public.certificate_templates t
    WHERE t.id = COALESCE(ic.template_id, e.certificate_template_id)
       OR t.is_default = true
    ORDER BY (t.id = COALESCE(ic.template_id, e.certificate_template_id)) DESC, t.is_default DESC, t.created_at ASC
    LIMIT 1
  ) ct ON true
  WHERE upper(ic.certificate_code) = v_code
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(text) TO anon, authenticated, service_role;

-- ============================================================================
-- D. MULTI-CURRENCY SETTLEMENT ACCOUNTS, INVOICE STAMPS & BADGE ROLE THEMES
--    (public.site_settings)
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS settlement_accounts_config jsonb NOT NULL DEFAULT '{"accounts":[{"id":"ghs-primary","currency":"GHS","label":"Primary Ghana Cedis Settlement Account","bank_name":"TSL Sustainability Corporate Bank Account","branch":"Accra, Ghana","account_name":"TSL Sustainability Ltd","account_number":"Provided on official bank settlement instruction","swift_code":"","momo_network":"MTN MoMo","momo_number":"","momo_merchant_id":"","is_default":true},{"id":"usd-domiciliary","currency":"USD","label":"USD Domiciliary Account (International Transfers)","bank_name":"TSL Sustainability USD Domiciliary Account","branch":"Accra, Ghana","account_name":"TSL Sustainability Ltd","account_number":"Provided on official USD wire instruction","swift_code":"","momo_network":"","momo_number":"","momo_merchant_id":"","is_default":true}],"stamps":{"show_status_stamp":true,"paid_label":"PAID","proforma_label":"PROFORMA INVOICE","approved_po_label":"APPROVED CORPORATE PO","footer_terms_proforma":"Proforma invoice valid for 14 days. Seats are confirmed upon settlement or approved Corporate Purchase Order.","footer_terms_tax":"Official Tax Invoice issued by TSL Sustainability Ltd. Retain for corporate audit and CPD reimbursement.","footer_terms_po":"Issued under approved Corporate Purchase Order terms. Settle by the stated Net due date referencing this invoice number."}}'::jsonb,
  ADD COLUMN IF NOT EXISTS badge_branding_config jsonb NOT NULL DEFAULT '{"roles":{"vip_keynote":{"label":"VIP / Keynote","header_bg":"#92400E","accent":"#F59E0B","text":"#FFFFFF"},"delegate":{"label":"Delegate","header_bg":"#024526","accent":"#0C6460","text":"#FFFFFF"},"facilitator":{"label":"Facilitator","header_bg":"#0C6460","accent":"#14B8A6","text":"#FFFFFF"},"sponsor":{"label":"Sponsor","header_bg":"#153D63","accent":"#38BDF8","text":"#FFFFFF"},"media":{"label":"Media / Press","header_bg":"#334155","accent":"#94A3B8","text":"#FFFFFF"},"staff":{"label":"Organiser / Staff","header_bg":"#1E293B","accent":"#F59E0B","text":"#FFFFFF"}},"show_meal_session_icons":true,"default_sponsor_strip_enabled":true}'::jsonb;

-- ============================================================================
-- E. NEWSLETTER SPONSOR SPOTLIGHT (public.newsletter_issues)
-- ============================================================================

ALTER TABLE public.newsletter_issues
  ADD COLUMN IF NOT EXISTS sponsor_partner_id uuid REFERENCES public.partners_sponsors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sponsor_snapshot jsonb;

CREATE INDEX IF NOT EXISTS idx_newsletter_issues_sponsor_partner_id
  ON public.newsletter_issues (sponsor_partner_id);

-- ============================================================================
-- F. HISTORICAL IMMUTABILITY IN check_media_references(text[]) &
--    admin_find_orphaned_storage_objects()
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

  -- 9. Certificate Templates (incl. stamp, watermark & partner_branding_config)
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
      WHEN split_part(split_part(COALESCE(ct.stamp_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'stamp_image_url'
      WHEN split_part(split_part(COALESCE(ct.watermark_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'watermark_image_url'
      WHEN strpos(COALESCE(ct.partner_branding_config::text, ''), tu.norm_url) > 0 THEN 'partner_branding_config (JSON)'
      WHEN strpos(COALESCE(ct.signatories::text, ''), tu.norm_url) > 0 THEN 'signatories (JSON)'
      ELSE 'layout_config (JSON)'
    END,
    '/admin/certificates'::text
  FROM target_urls tu
  JOIN public.certificate_templates ct
    ON split_part(split_part(COALESCE(ct.logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ct.partner_logo_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ct.background_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ct.stamp_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ct.watermark_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(ct.partner_branding_config::text, ''), tu.norm_url) > 0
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

  -- 16. Company Newsletter Issues (cover image, PDF & sponsor_snapshot)
  SELECT
    tu.target_url,
    'newsletter_issue'::text,
    ni.id::text,
    ni.issue_number || ' — ' || ni.title,
    '/newsletters?issue=' || ni.slug,
    CASE
      WHEN split_part(split_part(COALESCE(ni.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'cover_image_url'
      WHEN split_part(split_part(COALESCE(ni.pdf_url, ''), '?', 1), '#', 1) = tu.norm_url THEN 'pdf_url'
      ELSE 'sponsor_snapshot (JSON)'
    END,
    '/admin/newsletters'::text
  FROM target_urls tu
  JOIN public.newsletter_issues ni
    ON split_part(split_part(COALESCE(ni.cover_image_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR split_part(split_part(COALESCE(ni.pdf_url, ''), '?', 1), '#', 1) = tu.norm_url
    OR strpos(COALESCE(ni.sponsor_snapshot::text, ''), tu.norm_url) > 0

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
    ON split_part(split_part(COALESCE(er.po_document_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 19. Issued Certificates Historical Immutable Snapshots (template_snapshot & rendered_metadata)
  SELECT
    tu.target_url,
    'issued_certificate'::text,
    ic.id::text,
    ic.certificate_code || ' — ' || ic.recipient_name,
    '/verify/' || ic.certificate_code,
    CASE
      WHEN strpos(COALESCE(ic.template_snapshot::text, ''), tu.norm_url) > 0 THEN 'template_snapshot'
      ELSE 'rendered_metadata'
    END,
    '/admin/certificates'::text
  FROM target_urls tu
  JOIN public.issued_certificates ic
    ON strpos(COALESCE(ic.template_snapshot::text, ''), tu.norm_url) > 0
    OR strpos(COALESCE(ic.rendered_metadata::text, ''), tu.norm_url) > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.check_media_references(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_media_references(text[]) TO authenticated, service_role;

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
    SELECT ct.stamp_image_url FROM public.certificate_templates ct WHERE ct.stamp_image_url IS NOT NULL
    UNION ALL
    SELECT ct.watermark_image_url FROM public.certificate_templates ct WHERE ct.watermark_image_url IS NOT NULL
    UNION ALL
    SELECT ct.partner_branding_config::text FROM public.certificate_templates ct WHERE ct.partner_branding_config IS NOT NULL
    UNION ALL
    SELECT ct.signatories::text FROM public.certificate_templates ct WHERE ct.signatories IS NOT NULL
    UNION ALL
    SELECT ct.layout_config::text FROM public.certificate_templates ct WHERE ct.layout_config IS NOT NULL
    UNION ALL
    SELECT ic.template_snapshot::text FROM public.issued_certificates ic WHERE ic.template_snapshot IS NOT NULL
    UNION ALL
    SELECT ic.rendered_metadata::text FROM public.issued_certificates ic WHERE ic.rendered_metadata IS NOT NULL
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
    SELECT ni.sponsor_snapshot::text FROM public.newsletter_issues ni WHERE ni.sponsor_snapshot IS NOT NULL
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

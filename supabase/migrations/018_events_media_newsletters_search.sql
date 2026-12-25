-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 018: Press & Broadcast Media Partners (38/38 Logos),
--                Auto-Expire Lapsed Events & Ad Campaigns,
--                Company Newsletter Schema (public.newsletter_issues),
--                Media Reference Extensions & Full 10-Scope Hybrid Search RPC
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: 100% safe to re-run (--force) without duplicates or data loss.
-- ============================================================================

-- ============================================================================
-- A. PARTNERS_SPONSORS.MEDIA_CHANNEL + 6 OFFICIAL GHANAIAN MEDIA PARTNERS
-- ============================================================================

ALTER TABLE public.partners_sponsors
  ADD COLUMN IF NOT EXISTS media_channel text;

INSERT INTO public.partners_sponsors (
  name,
  slug,
  category,
  logo_url,
  website_url,
  media_channel,
  description,
  event_id,
  featured_on_home,
  is_published,
  display_order
)
VALUES
  (
    'Daily Graphic',
    'daily-graphic',
    'media_partner',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/daily-graphic.webp',
    'https://www.graphic.com.gh',
    'Print & Digital',
    'Ghana''s national daily newspaper and digital newsroom covering the 2025 Africa Global ESG & Sustainability Reporting Summit and Ghana''s corporate IFRS S1 & S2 transition.',
    NULL,
    true,
    true,
    500
  ),
  (
    'GBC News',
    'gbc-news',
    'media_partner',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/gbc-news.webp',
    'https://www.gbcghanaonline.com',
    'TV & Radio',
    'Ghana Broadcasting Corporation''s national television and radio news service reporting on TSL Sustainability''s 2025 Africa Global ESG & Sustainability Reporting Summit in Accra.',
    NULL,
    true,
    true,
    510
  ),
  (
    'Metro TV',
    'metro-tv-ghana',
    'media_partner',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/metro-tv-ghana.webp',
    'https://metrotvonline.com',
    'TV',
    'National television broadcaster featuring keynote coverage and business interviews from the 2025 Africa Global ESG & Sustainability Reporting Summit.',
    NULL,
    true,
    true,
    520
  ),
  (
    'Joy News',
    'joy-news-ghana',
    'media_partner',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/joy-news-ghana.webp',
    'https://www.myjoyonline.com',
    'TV, Radio & Digital',
    'Multimedia Group television, radio, and digital news platform providing national business and policy coverage of TSL Sustainability''s 2025 Africa Global ESG Summit.',
    NULL,
    true,
    true,
    530
  ),
  (
    'GhanaWeb',
    'ghanaweb',
    'media_partner',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/ghanaweb.webp',
    'https://www.ghanaweb.com',
    'Digital',
    'Leading Ghanaian digital news portal publishing business and sustainability coverage of the 2025 Africa Global ESG & Sustainability Reporting Summit.',
    NULL,
    true,
    true,
    540
  ),
  (
    'Citi FM / Citi Newsroom',
    'citi-fm-newsroom',
    'media_partner',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/citi-fm-newsroom.webp',
    'https://citinewsroom.com',
    'Radio, TV & Digital',
    'Independent Ghanaian radio, television, and digital newsroom covering corporate sustainability leadership and policy dialogue at the 2025 Africa Global ESG Summit.',
    NULL,
    true,
    true,
    550
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  logo_url = COALESCE(NULLIF(btrim(public.partners_sponsors.logo_url), ''), EXCLUDED.logo_url),
  website_url = COALESCE(NULLIF(btrim(public.partners_sponsors.website_url), ''), EXCLUDED.website_url),
  media_channel = COALESCE(NULLIF(btrim(public.partners_sponsors.media_channel), ''), EXCLUDED.media_channel),
  description = EXCLUDED.description,
  featured_on_home = EXCLUDED.featured_on_home,
  is_published = EXCLUDED.is_published,
  display_order = EXCLUDED.display_order;

-- ============================================================================
-- B. AUTO-EXPIRE LAPSED EVENTS & EXPIRED AD CAMPAIGNS + REFRESH HOME SPOTLIGHT
-- ============================================================================

UPDATE public.events
SET
  status = 'completed',
  updated_at = now()
WHERE status IN ('registration_open', 'published')
  AND COALESCE(end_date, start_date) < now();

UPDATE public.ad_campaigns
SET
  is_active = false,
  updated_at = now()
WHERE is_active = true
  AND ends_at IS NOT NULL
  AND ends_at < now();

-- Refresh home/workshop_spotlight if it still hardcodes the lapsed Dec 2026 event
UPDATE public.cms_sections
SET
  title = 'IFRS S2 Scope 1 & Scope 2 GHG Reporting Virtual Clinic — Q1 2027 Cohort',
  subtitle = '27–28 January 2027 | Live Interactive Online Classroom | Early-Bird: GHS 2,800 (Regular GHS 3,500) | 10% Group Discount for 3+ Delegates',
  eyebrow = 'Open Q1 2027 Cohort',
  body = 'Prepare for Ghana''s mandatory 1 January 2027 Significant Public Interest Entity (SPIE) sustainability disclosure cycle under the ICAG adoption roadmap. Participants build a Scope 1 and Scope 2 greenhouse gas inventory workbook, organize audit-ready evidence packs for ISSA 5000 readiness, and earn a QR-signed TSL Academy Certificate of Participation.',
  cta_primary_label = 'Reserve Virtual Clinic Seats',
  cta_primary_url = '/events/ifrs-scope-1-2-virtual-clinic-jan-2027',
  media_url = 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-virtual-executive-clinic.webp',
  media_alt = 'Delegates participating in a live TSL Academy IFRS S2 Scope 1 and 2 virtual clinic',
  items = '[
    {"label": "Dates", "value": "27–28 January 2027, 9:00 AM – 1:30 PM GMT"},
    {"label": "Early-Bird Rate", "value": "GHS 2,800 per participant (Regular GHS 3,500)"},
    {"label": "Group Rate (3+)", "value": "10% group savings for corporate cohorts"},
    {"label": "Deliverables", "value": "GHG inventory workbook, IFRS S2 evidence pack & QR-signed digital certificate"}
  ]'::jsonb,
  updated_at = now()
WHERE page_slug = 'home'
  AND section_key = 'workshop_spotlight'
  AND (
    cta_primary_url = '/events/ifrs-s1-s2-preparers-workshop-dec-2026'
    OR COALESCE(subtitle, '') ILIKE '%December 2026%'
    OR COALESCE(items::text, '') ILIKE '%December 2026%'
  );

-- Refresh home/hero primary CTA if it still links to the lapsed Dec 2026 workshop
UPDATE public.cms_sections
SET
  cta_primary_label = 'Register for Q1 2027 IFRS Clinic',
  cta_primary_url = '/events/ifrs-scope-1-2-virtual-clinic-jan-2027',
  updated_at = now()
WHERE page_slug = 'home'
  AND section_key = 'hero'
  AND cta_primary_url = '/events/ifrs-s1-s2-preparers-workshop-dec-2026';

-- ============================================================================
-- C. COMPANY NEWSLETTER SCHEMA (public.newsletter_issues) & STORAGE HYGIENE
-- ============================================================================

-- Ensure tsl-media bucket accepts PDF newsletter attachments
UPDATE storage.buckets
SET allowed_mime_types = (
  SELECT ARRAY(
    SELECT DISTINCT m
    FROM unnest(COALESCE(allowed_mime_types, ARRAY[]::text[]) || ARRAY['application/pdf']) AS m
    ORDER BY m
  )
)
WHERE id = 'tsl-media'
  AND NOT ('application/pdf' = ANY(COALESCE(allowed_mime_types, ARRAY[]::text[])));

CREATE SEQUENCE IF NOT EXISTS public.newsletter_issue_seq
  START WITH 1
  INCREMENT BY 1
  MINVALUE 1;

CREATE OR REPLACE FUNCTION public.generate_newsletter_issue_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := nextval('public.newsletter_issue_seq');
  v_year := to_char(now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'TSL-NL-' || v_year || '-' || lpad(v_seq::text, 2, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_newsletter_issue_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_newsletter_issue_number() TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.newsletter_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_number text UNIQUE NOT NULL DEFAULT public.generate_newsletter_issue_number(),
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  subtitle text,
  edition_type text NOT NULL DEFAULT 'monthly_briefing'
    CHECK (edition_type IN (
      'monthly_briefing',
      'regulatory_alert',
      'academy_digest',
      'summit_update',
      'special_report'
    )),
  cover_image_url text,
  summary text,
  content_markdown text NOT NULL DEFAULT '',
  body_html text,
  pdf_url text,
  pdf_filename text,
  target_audience text NOT NULL DEFAULT 'all_subscribers'
    CHECK (target_audience IN (
      'all_subscribers',
      'academy_alumni',
      'corporate_clients',
      'event_attendees',
      'custom_tags'
    )),
  target_tags text[] NOT NULL DEFAULT '{}'::text[],
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'archived')),
  scheduled_for timestamptz,
  sent_at timestamptz,
  published_publicly boolean NOT NULL DEFAULT false,
  recipient_count integer NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  sent_count integer NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  send_cursor_index integer NOT NULL DEFAULT 0 CHECK (send_cursor_index >= 0),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_newsletter_issues_status
  ON public.newsletter_issues (status);

CREATE INDEX IF NOT EXISTS idx_newsletter_issues_published_publicly
  ON public.newsletter_issues (published_publicly, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_newsletter_issues_sent_at
  ON public.newsletter_issues (sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_newsletter_issues_created_by
  ON public.newsletter_issues (created_by);

DROP TRIGGER IF EXISTS trg_newsletter_issues_updated_at ON public.newsletter_issues;
CREATE TRIGGER trg_newsletter_issues_updated_at
  BEFORE UPDATE ON public.newsletter_issues
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.newsletter_issues FROM PUBLIC;
GRANT SELECT ON TABLE public.newsletter_issues TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.newsletter_issues TO authenticated, service_role;

ALTER TABLE public.newsletter_issues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS newsletter_issues_public_select ON public.newsletter_issues;
CREATE POLICY newsletter_issues_public_select
  ON public.newsletter_issues
  FOR SELECT
  TO anon
  USING (published_publicly = true AND status IN ('sent', 'archived'));

DROP POLICY IF EXISTS newsletter_issues_authenticated_select ON public.newsletter_issues;
CREATE POLICY newsletter_issues_authenticated_select
  ON public.newsletter_issues
  FOR SELECT
  TO authenticated
  USING (
    (published_publicly = true AND status IN ('sent', 'archived'))
    OR (SELECT private.has_permission('marketing.view'))
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('cms.view'))
    OR (SELECT private.has_permission('cms.edit'))
  );

DROP POLICY IF EXISTS newsletter_issues_staff_insert ON public.newsletter_issues;
CREATE POLICY newsletter_issues_staff_insert
  ON public.newsletter_issues
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('cms.edit'))
  );

DROP POLICY IF EXISTS newsletter_issues_staff_update ON public.newsletter_issues;
CREATE POLICY newsletter_issues_staff_update
  ON public.newsletter_issues
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('cms.edit'))
  )
  WITH CHECK (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('cms.edit'))
  );

DROP POLICY IF EXISTS newsletter_issues_staff_delete ON public.newsletter_issues;
CREATE POLICY newsletter_issues_staff_delete
  ON public.newsletter_issues
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('cms.edit'))
  );

-- Publish public.newsletter_issues to Supabase Realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'newsletter_issues'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.newsletter_issues;
  END IF;
END $$;

-- Seed 2 grounded starter newsletter editions (idempotent)
INSERT INTO public.newsletter_issues (
  issue_number,
  slug,
  title,
  subtitle,
  edition_type,
  cover_image_url,
  summary,
  content_markdown,
  body_html,
  target_audience,
  target_tags,
  status,
  sent_at,
  published_publicly
)
VALUES
  (
    'TSL-NL-2026-01',
    'tsl-ghana-ifrs-s1-s2-q1-2027-readiness-briefing',
    'Ghana IFRS S1 & S2 Q1 2027 Readiness Briefing',
    'Action Checklist for Significant Public Interest Entities Entering Mandatory Reporting on 1 January 2027',
    'regulatory_alert',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-virtual-executive-clinic.webp',
    'Operational checklist covering Ghana''s ICAG 1 January 2027 SPIE and 1 January 2028 OMA adoption dates, Year-2 ISSA 5000 limited assurance requirements, and registration details for TSL Academy''s Q1 2027 Scope 1 & 2 Virtual Clinic.',
    E'## Mandatory Reporting Begins 1 January 2027 for Ghanaian SPIEs\n\nUnder the phased adoption roadmap established by the Institute of Chartered Accountants, Ghana (ICAG), Significant Public Interest Entities (SPIEs)—including listed issuers, commercial banks, insurers, and designated public interest institutions—enter mandatory IFRS S1 and IFRS S2 reporting for annual periods beginning **1 January 2027**. Other Mandatory Adopters (OMAs) follow on **1 January 2028**.\n\n## Preparing Now for Year-2 ISSA 5000 Limited Assurance\n\nExternal limited assurance under **ISSA 5000** takes effect from each adopter''s second mandatory reporting year. Boards and finance committees that document data lineage, boundary decisions, and Scope 1 and Scope 2 emission factors during 2027 avoid costly remediation ahead of assurance sign-off.\n\n### Four Immediate Governance Actions for Q1 2027\n\n1. **Formalize Board Oversight:** Assign sustainability disclosure review explicitly within the Audit and Risk Committee charter.\n2. **Connect Financial & Sustainability Calendars:** Align IFRS S1 materiality judgements with annual financial statement close milestones.\n3. **Establish Scope 1 & 2 Controls:** Standardize utility bills, fuel logs, generator consumption records, and grid emission factors in a central inventory workbook.\n4. **Train Internal Preparers:** Equip finance controllers, internal audit, risk, and sustainability leads using ISSB-aligned disclosure templates.\n\n## Upcoming Cohort: IFRS S2 Scope 1 & Scope 2 GHG Reporting Virtual Clinic\n\nTSL Academy (an ISSB Training Partner) is hosting the **IFRS S2 Scope 1 & Scope 2 GHG Reporting Virtual Clinic — Q1 2027 Cohort** on **27–28 January 2027** (9:00 AM – 1:30 PM GMT). Corporate teams of three or more delegates qualify for a 10% group discount.\n\n- **Registration & Programme Details:** `/events/ifrs-scope-1-2-virtual-clinic-jan-2027`\n- **Advisory & In-House Training Desk:** `info@tslsustainability.com` | `+233 244 641 447` | `+233 (0) 302 720 629`',
    '<h2>Mandatory Reporting Begins 1 January 2027 for Ghanaian SPIEs</h2><p>Under the phased adoption roadmap established by the Institute of Chartered Accountants, Ghana (ICAG), Significant Public Interest Entities (SPIEs)&mdash;including listed issuers, commercial banks, insurers, and designated public interest institutions&mdash;enter mandatory IFRS S1 and IFRS S2 reporting for annual periods beginning <strong>1 January 2027</strong>. Other Mandatory Adopters (OMAs) follow on <strong>1 January 2028</strong>.</p><h2>Preparing Now for Year-2 ISSA 5000 Limited Assurance</h2><p>External limited assurance under <strong>ISSA 5000</strong> takes effect from each adopter&#39;s second mandatory reporting year. Boards and finance committees that document data lineage, boundary decisions, and Scope 1 and Scope 2 emission factors during 2027 avoid costly remediation ahead of assurance sign-off.</p><h3>Four Immediate Governance Actions for Q1 2027</h3><ol><li><strong>Formalize Board Oversight:</strong> Assign sustainability disclosure review explicitly within the Audit and Risk Committee charter.</li><li><strong>Connect Financial &amp; Sustainability Calendars:</strong> Align IFRS S1 materiality judgements with annual financial statement close milestones.</li><li><strong>Establish Scope 1 &amp; 2 Controls:</strong> Standardize utility bills, fuel logs, generator consumption records, and grid emission factors in a central inventory workbook.</li><li><strong>Train Internal Preparers:</strong> Equip finance controllers, internal audit, risk, and sustainability leads using ISSB-aligned disclosure templates.</li></ol><h2>Upcoming Cohort: IFRS S2 Scope 1 &amp; Scope 2 GHG Reporting Virtual Clinic</h2><p>TSL Academy (an ISSB Training Partner) is hosting the <strong>IFRS S2 Scope 1 &amp; Scope 2 GHG Reporting Virtual Clinic &mdash; Q1 2027 Cohort</strong> on <strong>27&ndash;28 January 2027</strong> (9:00 AM &ndash; 1:30 PM GMT). Corporate teams of three or more delegates qualify for a 10% group discount.</p>',
    'all_subscribers',
    ARRAY['newsletter', 'ifrs-s1-s2', 'icag-roadmap'],
    'sent',
    '2026-12-20T09:00:00+00:00',
    true
  ),
  (
    'TSL-NL-2027-01',
    'tsl-academy-2027-executive-training-digest-draft',
    'TSL Academy 2027 Executive Training Digest',
    'Quarterly Cohort Calendar, Sector Clinics & In-House Board Briefing Programmes',
    'academy_digest',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp',
    'Draft staff template summarizing TSL Academy''s 2027 executive cohorts across IFRS S1 & S2 reporting, Scope 1 & 2 GHG accounting, HSE governance, and clean energy transitions.',
    E'## 2027 Executive Training Priorities\n\nUse this draft digest to share upcoming TSL Academy open cohorts, corporate group nominations, and sector-specific workshops with subscribers and alumni.\n\n### Featured Q1–Q2 2027 Tracks\n\n- **IFRS S2 Scope 1 & Scope 2 GHG Reporting Virtual Clinic** (27–28 January 2027)\n- **Water, Waste & Biodiversity Management** (`TSL-ENV-205`)\n- **HSE Management & Sustainability Governance** (`TSL-HSE-206`)\n- **Energy Efficiency & Renewable Transitions** (`TSL-ENR-207`)\n\n### Corporate Nominations & Custom Schedules\n\nOrganizations nominating three or more executives receive a 10% corporate group rate. Contact the Accra coordination desk at `u.abiba@tslsustainability.com` or `info@tslsustainability.com` to request an in-house board or preparer cohort.',
    NULL,
    'academy_alumni',
    ARRAY['academy', 'training-digest'],
    'draft',
    NULL,
    false
  )
ON CONFLICT (slug) DO NOTHING;

-- Advance newsletter_issue_seq past seeded editions so next auto-generated code never collides
SELECT setval(
  'public.newsletter_issue_seq',
  GREATEST((SELECT last_value FROM public.newsletter_issue_seq), 2),
  true
);

-- Extend public.check_media_references(p_urls text[]) to cover 16 tables (+ newsletter_issues)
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
    OR split_part(split_part(COALESCE(ni.pdf_url, ''), '?', 1), '#', 1) = tu.norm_url;
END;
$$;

REVOKE ALL ON FUNCTION public.check_media_references(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_media_references(text[]) TO authenticated, service_role;

-- Extend public.admin_find_orphaned_storage_objects() with newsletter_issues cover_image_url & pdf_url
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

-- ============================================================================
-- D. FULL 10-SCOPE HYBRID SEARCH RPC: public.search_tsl_content
--    Backwards-compatible return table; SECURITY INVOKER; safe LIKE wildcard
--    escaping (`\`, `%`, `_`); FTS + pg_trgm + escaped substring matching
--    across all 10 published scopes (Services, Academy Programs, Events,
--    News Articles, Careers, Partners/Clients/Sponsors/Media, Leadership Team,
--    Gallery Photos, Newsletters, and CMS Page Sections).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.search_tsl_content(
  query_text text,
  max_results integer DEFAULT 25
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
  v_limit integer := LEAST(GREATEST(COALESCE(max_results, 25), 1), 50);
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
    -- 1. Advisory Services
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
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, s.title)) LIKE '%' || v_like || '%' ESCAPE '\' THEN 0.45 ELSE 0 END
        + CASE WHEN s.is_featured THEN 0.05 ELSE 0 END
      )::double precision AS score,
      (
        s.search_vector @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND s.search_vector @@ v_prefix_q)
        OR (v_or_q IS NOT NULL AND s.search_vector @@ v_or_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, s.title)), v_norm) >= 0.2
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(s.title, '') || ' ' || coalesce(s.summary, '') || ' ' || coalesce(s.description, '') || ' ' || coalesce(s.standard_framework, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.services s
    WHERE s.is_published = true

    UNION ALL

    -- 2. TSL Academy Programs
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
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(ap.title, '') || ' ' || coalesce(ap.code, ''))) LIKE '%' || v_like || '%' ESCAPE '\' THEN 0.45 ELSE 0 END
        + CASE WHEN ap.is_featured THEN 0.05 ELSE 0 END
      )::double precision AS score,
      (
        ap.search_vector @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND ap.search_vector @@ v_prefix_q)
        OR (v_or_q IS NOT NULL AND ap.search_vector @@ v_or_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, ap.title)), v_norm) >= 0.2
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(ap.title, '') || ' ' || coalesce(ap.subtitle, '') || ' ' || coalesce(ap.summary, '') || ' ' || coalesce(ap.overview, '') || ' ' || coalesce(ap.code, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.academy_programs ap
    WHERE ap.is_published = true

    UNION ALL

    -- 3. Events & Summits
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
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, e.title)) LIKE '%' || v_like || '%' ESCAPE '\' THEN 0.45 ELSE 0 END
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

    -- 4. News & Insights Articles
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
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(na.title, '') || ' ' || coalesce(na.excerpt, '') || ' ' || coalesce(na.body, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.news_articles na
    WHERE na.is_published = true

    UNION ALL

    -- 5. Career Openings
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

    UNION ALL

    -- 6. Partners, Clients, Corporate Sponsors & Media Partners
    SELECT
      'partner'::text AS entity_type,
      ps.id,
      ps.slug,
      ps.name AS title,
      COALESCE(ps.media_channel, initcap(replace(ps.category, '_', ' '))) AS subtitle,
      ps.description AS summary,
      ps.category,
      ('/about?partner=' || ps.slug || '#live-partners')::text AS url_path,
      ps.logo_url AS cover_image_url,
      ps.updated_at AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(to_tsvector('english', coalesce(ps.name, '') || ' ' || coalesce(ps.category, '') || ' ' || coalesce(ps.media_channel, '') || ' ' || coalesce(ps.description, '')), v_web_q), 0) * 1.8
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(to_tsvector('english', coalesce(ps.name, '') || ' ' || coalesce(ps.category, '') || ' ' || coalesce(ps.media_channel, '') || ' ' || coalesce(ps.description, '')), v_prefix_q) ELSE 0 END, 0) * 0.9
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, ps.name)), v_norm) * 1.5
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(ps.name, '') || ' ' || coalesce(ps.media_channel, '') || ' ' || coalesce(ps.description, '')))) * 0.9
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, ps.name)) LIKE '%' || v_like || '%' ESCAPE '\' THEN 1.1 ELSE 0 END
      )::double precision AS score,
      (
        to_tsvector('english', coalesce(ps.name, '') || ' ' || coalesce(ps.category, '') || ' ' || coalesce(ps.media_channel, '') || ' ' || coalesce(ps.description, '')) @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND to_tsvector('english', coalesce(ps.name, '') || ' ' || coalesce(ps.category, '') || ' ' || coalesce(ps.media_channel, '') || ' ' || coalesce(ps.description, '')) @@ v_prefix_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, ps.name)), v_norm) >= 0.25
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(ps.name, '') || ' ' || coalesce(ps.slug, '') || ' ' || coalesce(replace(ps.category, '_', ' '), '') || ' ' || coalesce(ps.media_channel, '') || ' ' || coalesce(ps.description, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.partners_sponsors ps
    WHERE ps.is_published = true

    UNION ALL

    -- 7. Leadership & Team Directory
    SELECT
      'team_member'::text AS entity_type,
      tm.id,
      tm.slug,
      tm.full_name AS title,
      tm.role_title AS subtitle,
      tm.bio AS summary,
      COALESCE(tm.department, 'Leadership & Team') AS category,
      '/about#team'::text AS url_path,
      tm.photo_url AS cover_image_url,
      tm.updated_at AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(to_tsvector('english', coalesce(tm.full_name, '') || ' ' || coalesce(tm.role_title, '') || ' ' || coalesce(tm.department, '') || ' ' || coalesce(tm.credentials, '') || ' ' || coalesce(tm.bio, '')), v_web_q), 0) * 1.8
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(to_tsvector('english', coalesce(tm.full_name, '') || ' ' || coalesce(tm.role_title, '') || ' ' || coalesce(tm.department, '') || ' ' || coalesce(tm.credentials, '') || ' ' || coalesce(tm.bio, '')), v_prefix_q) ELSE 0 END, 0) * 0.9
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, tm.full_name)), v_norm) * 1.5
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(tm.full_name, '') || ' ' || coalesce(tm.role_title, '') || ' ' || coalesce(tm.bio, '')))) * 0.85
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(tm.full_name, '') || ' ' || coalesce(tm.role_title, ''))) LIKE '%' || v_like || '%' ESCAPE '\' THEN 1.05 ELSE 0 END
      )::double precision AS score,
      (
        to_tsvector('english', coalesce(tm.full_name, '') || ' ' || coalesce(tm.role_title, '') || ' ' || coalesce(tm.department, '') || ' ' || coalesce(tm.credentials, '') || ' ' || coalesce(tm.bio, '')) @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND to_tsvector('english', coalesce(tm.full_name, '') || ' ' || coalesce(tm.role_title, '') || ' ' || coalesce(tm.department, '') || ' ' || coalesce(tm.credentials, '') || ' ' || coalesce(tm.bio, '')) @@ v_prefix_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, tm.full_name)), v_norm) >= 0.25
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(tm.full_name, '') || ' ' || coalesce(tm.role_title, '') || ' ' || coalesce(tm.department, '') || ' ' || coalesce(tm.credentials, '') || ' ' || coalesce(tm.bio, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.team_members tm
    WHERE tm.is_published = true

    UNION ALL

    -- 8. Gallery Photos & Albums
    SELECT
      'gallery'::text AS entity_type,
      gm.id,
      ga.slug,
      COALESCE(NULLIF(btrim(gm.title), ''), ga.title) AS title,
      ga.title AS subtitle,
      COALESCE(NULLIF(btrim(gm.caption), ''), gm.alt_text, ga.description) AS summary,
      COALESCE(ga.category, 'Gallery') AS category,
      ('/gallery?q=' || ga.slug)::text AS url_path,
      gm.image_url AS cover_image_url,
      gm.created_at AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(to_tsvector('english', coalesce(gm.title, '') || ' ' || coalesce(gm.caption, '') || ' ' || coalesce(gm.alt_text, '') || ' ' || coalesce(ga.title, '') || ' ' || coalesce(ga.description, '') || ' ' || coalesce(array_to_string(gm.tags, ' '), '')), v_web_q), 0) * 1.4
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(to_tsvector('english', coalesce(gm.title, '') || ' ' || coalesce(gm.caption, '') || ' ' || coalesce(gm.alt_text, '') || ' ' || coalesce(ga.title, '') || ' ' || coalesce(ga.description, '')), v_prefix_q) ELSE 0 END, 0) * 0.7
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(gm.title, '') || ' ' || coalesce(gm.caption, '') || ' ' || coalesce(ga.title, '')))) * 0.7
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(gm.title, '') || ' ' || coalesce(gm.caption, '') || ' ' || coalesce(ga.title, ''))) LIKE '%' || v_like || '%' ESCAPE '\' THEN 0.55 ELSE 0 END
      )::double precision AS score,
      (
        to_tsvector('english', coalesce(gm.title, '') || ' ' || coalesce(gm.caption, '') || ' ' || coalesce(gm.alt_text, '') || ' ' || coalesce(ga.title, '') || ' ' || coalesce(ga.description, '') || ' ' || coalesce(array_to_string(gm.tags, ' '), '')) @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND to_tsvector('english', coalesce(gm.title, '') || ' ' || coalesce(gm.caption, '') || ' ' || coalesce(gm.alt_text, '') || ' ' || coalesce(ga.title, '') || ' ' || coalesce(ga.description, '')) @@ v_prefix_q)
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(gm.title, '') || ' ' || coalesce(gm.caption, '') || ' ' || coalesce(gm.alt_text, '') || ' ' || coalesce(ga.title, '') || ' ' || coalesce(ga.location, '') || ' ' || coalesce(array_to_string(gm.tags, ' '), ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.gallery_media gm
    JOIN public.gallery_albums ga ON ga.id = gm.album_id
    WHERE ga.is_published = true

    UNION ALL

    -- 9. Published Company Newsletters
    SELECT
      'newsletter'::text AS entity_type,
      ni.id,
      ni.slug,
      ni.title,
      COALESCE(ni.subtitle, ni.issue_number) AS subtitle,
      ni.summary,
      ni.edition_type AS category,
      ('/newsletters?issue=' || ni.slug)::text AS url_path,
      ni.cover_image_url,
      COALESCE(ni.sent_at, ni.created_at) AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(to_tsvector('english', 'newsletter ' || coalesce(ni.issue_number, '') || ' ' || coalesce(ni.title, '') || ' ' || coalesce(ni.subtitle, '') || ' ' || coalesce(ni.summary, '') || ' ' || coalesce(ni.edition_type, '') || ' ' || coalesce(ni.content_markdown, '')), v_web_q), 0) * 1.8
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(to_tsvector('english', 'newsletter ' || coalesce(ni.issue_number, '') || ' ' || coalesce(ni.title, '') || ' ' || coalesce(ni.subtitle, '') || ' ' || coalesce(ni.summary, '') || ' ' || coalesce(ni.edition_type, '')), v_prefix_q) ELSE 0 END, 0) * 0.9
        + extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, ni.title)), v_norm) * 1.4
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, 'newsletter ' || coalesce(ni.issue_number, '') || ' ' || coalesce(ni.title, '') || ' ' || coalesce(ni.summary, ''))) LIKE '%' || v_like || '%' ESCAPE '\' THEN 0.95 ELSE 0 END
      )::double precision AS score,
      (
        to_tsvector('english', 'newsletter ' || coalesce(ni.issue_number, '') || ' ' || coalesce(ni.title, '') || ' ' || coalesce(ni.subtitle, '') || ' ' || coalesce(ni.summary, '') || ' ' || coalesce(ni.edition_type, '') || ' ' || coalesce(ni.content_markdown, '')) @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND to_tsvector('english', 'newsletter ' || coalesce(ni.issue_number, '') || ' ' || coalesce(ni.title, '') || ' ' || coalesce(ni.subtitle, '') || ' ' || coalesce(ni.summary, '') || ' ' || coalesce(ni.edition_type, '')) @@ v_prefix_q)
        OR extensions.similarity(lower(extensions.unaccent('extensions.unaccent'::regdictionary, ni.title)), v_norm) >= 0.25
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, 'newsletter ' || coalesce(ni.issue_number, '') || ' ' || coalesce(ni.title, '') || ' ' || coalesce(ni.subtitle, '') || ' ' || coalesce(ni.summary, '') || ' ' || coalesce(replace(ni.edition_type, '_', ' '), '') || ' ' || coalesce(ni.content_markdown, ''))) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.newsletter_issues ni
    WHERE ni.published_publicly = true
      AND ni.status IN ('sent', 'archived')

    UNION ALL

    -- 10. CMS Page Sections
    SELECT
      'page_section'::text AS entity_type,
      cs.id,
      (cs.page_slug || '-' || cs.section_key)::text AS slug,
      COALESCE(NULLIF(btrim(cs.title), ''), initcap(replace(cs.page_slug, '_', ' ')) || ' — ' || initcap(replace(cs.section_key, '_', ' '))) AS title,
      cs.eyebrow AS subtitle,
      COALESCE(NULLIF(btrim(cs.subtitle), ''), left(COALESCE(cs.body, ''), 240)) AS summary,
      cs.page_slug AS category,
      CASE cs.page_slug
        WHEN 'home' THEN '/'
        WHEN 'about' THEN '/about'
        WHEN 'esg' THEN '/esg'
        WHEN 'academy' THEN '/academy'
        WHEN 'services' THEN '/services'
        WHEN 'events' THEN '/events'
        WHEN 'contact' THEN '/contact'
        WHEN 'insights' THEN '/insights'
        WHEN 'gallery' THEN '/gallery'
        WHEN 'careers' THEN '/careers'
        WHEN 'verify' THEN '/verify'
        ELSE '/' || cs.page_slug
      END::text AS url_path,
      cs.media_url AS cover_image_url,
      cs.updated_at AS published_or_start_at,
      (
        COALESCE(ts_rank_cd(to_tsvector('english', coalesce(cs.title, '') || ' ' || coalesce(cs.subtitle, '') || ' ' || coalesce(cs.eyebrow, '') || ' ' || coalesce(cs.body, '') || CASE WHEN cs.page_slug = 'contact' AND cs.section_key = 'office_and_verticals' THEN ' ghana post gps address telephone email accra' ELSE '' END), v_web_q), 0) * 1.3
        + COALESCE(CASE WHEN v_prefix_q IS NOT NULL THEN ts_rank_cd(to_tsvector('english', coalesce(cs.title, '') || ' ' || coalesce(cs.subtitle, '') || ' ' || coalesce(cs.eyebrow, '') || ' ' || coalesce(cs.body, '') || CASE WHEN cs.page_slug = 'contact' AND cs.section_key = 'office_and_verticals' THEN ' ghana post gps address telephone email accra' ELSE '' END), v_prefix_q) ELSE 0 END, 0) * 0.65
        + extensions.word_similarity(v_norm, lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(cs.title, '') || ' ' || coalesce(cs.subtitle, '')))) * 0.65
        + CASE WHEN lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(cs.title, '') || ' ' || coalesce(cs.subtitle, '') || CASE WHEN cs.page_slug = 'contact' AND cs.section_key = 'office_and_verticals' THEN ' ghana post gps' ELSE '' END)) LIKE '%' || v_like || '%' ESCAPE '\' THEN 0.5 ELSE 0 END
      )::double precision AS score,
      (
        to_tsvector('english', coalesce(cs.title, '') || ' ' || coalesce(cs.subtitle, '') || ' ' || coalesce(cs.eyebrow, '') || ' ' || coalesce(cs.body, '') || CASE WHEN cs.page_slug = 'contact' AND cs.section_key = 'office_and_verticals' THEN ' ghana post gps address telephone email accra' ELSE '' END) @@ v_web_q
        OR (v_prefix_q IS NOT NULL AND to_tsvector('english', coalesce(cs.title, '') || ' ' || coalesce(cs.subtitle, '') || ' ' || coalesce(cs.eyebrow, '') || ' ' || coalesce(cs.body, '') || CASE WHEN cs.page_slug = 'contact' AND cs.section_key = 'office_and_verticals' THEN ' ghana post gps address telephone email accra' ELSE '' END) @@ v_prefix_q)
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(cs.title, '') || ' ' || coalesce(cs.subtitle, '') || ' ' || coalesce(cs.eyebrow, '') || ' ' || coalesce(cs.body, '') || ' ' || coalesce(cs.items::text, '') || CASE WHEN cs.page_slug = 'contact' AND cs.section_key = 'office_and_verticals' THEN ' ghana post gps' ELSE '' END)) LIKE '%' || v_like || '%' ESCAPE '\'
      ) AS matched
    FROM public.cms_sections cs
    WHERE cs.is_published = true
      AND cs.page_slug <> 'unsubscribe'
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

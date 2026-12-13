-- ============================================================================
-- TSL Sustainability & TSL Academy
-- Migration 008: Media Reference Protection RPC, Feature-Phone Check-In PINs,
--                and Email/SMS Opt-Out Compliance Ledger
-- ============================================================================
-- 1. public.check_media_references(p_urls text[]) — staff-only dependency scan
-- 2. public.registration_attendees.checkin_pin    — 6-digit feature-phone PIN
-- 3. Updated public.create_event_registration(...) returning checkin_pin
-- 4. public.opt_out_logs                          — Act 843 / RFC 8058 ledger
-- ============================================================================

-- ============================================================================
-- 1. STAFF-ONLY MEDIA USAGE REFERENCE CHECKER RPC
--    Scans all 11 content/config/template tables (including nested JSONB)
--    before any gallery asset or album is deleted.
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
  v_claim_role text := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), current_user);
BEGIN
  IF v_claim_role NOT IN ('service_role', 'postgres')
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
    SELECT DISTINCT btrim(u) AS target_url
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
      WHEN ss.logo_url = tu.target_url THEN 'logo_url'
      WHEN ss.dark_logo_url = tu.target_url THEN 'dark_logo_url'
      ELSE 'seo_defaults.og_image'
    END AS field_name,
    '/admin/cms?tab=settings'::text AS admin_route
  FROM target_urls tu
  JOIN public.site_settings ss
    ON ss.logo_url = tu.target_url
    OR ss.dark_logo_url = tu.target_url
    OR COALESCE(ss.seo_defaults ->> 'og_image', '') = tu.target_url

  UNION ALL

  -- 2. CMS Page Sections (media_url & nested items JSONB)
  SELECT
    tu.target_url,
    'cms_section'::text,
    cs.id::text,
    COALESCE(NULLIF(cs.title, ''), cs.page_slug || ' / ' || cs.section_key),
    'Page: /' || CASE WHEN cs.page_slug = 'home' THEN '' ELSE cs.page_slug END || ' (' || cs.section_key || ')',
    CASE
      WHEN cs.media_url = tu.target_url THEN 'media_url'
      ELSE 'items (JSON)'
    END,
    '/admin/cms'::text
  FROM target_urls tu
  JOIN public.cms_sections cs
    ON cs.media_url = tu.target_url
    OR strpos(COALESCE(cs.items::text, ''), tu.target_url) > 0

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
    ON s.cover_image_url = tu.target_url

  UNION ALL

  -- 4. TSL Academy Programmes (cover_image_url, brochure_url & facilitators JSONB)
  SELECT
    tu.target_url,
    'academy_program'::text,
    ap.id::text,
    ap.title,
    '/academy/' || ap.slug,
    CASE
      WHEN ap.cover_image_url = tu.target_url THEN 'cover_image_url'
      WHEN ap.brochure_url = tu.target_url THEN 'brochure_url'
      ELSE 'facilitators (JSON)'
    END,
    '/admin/academy'::text
  FROM target_urls tu
  JOIN public.academy_programs ap
    ON ap.cover_image_url = tu.target_url
    OR ap.brochure_url = tu.target_url
    OR strpos(COALESCE(ap.facilitators::text, ''), tu.target_url) > 0

  UNION ALL

  -- 5. Events (cover_image_url, speakers & partner_logos JSONB)
  SELECT
    tu.target_url,
    'event'::text,
    e.id::text,
    e.title,
    '/events/' || e.slug,
    CASE
      WHEN e.cover_image_url = tu.target_url THEN 'cover_image_url'
      WHEN strpos(COALESCE(e.speakers::text, ''), tu.target_url) > 0 THEN 'speakers (JSON)'
      ELSE 'partner_logos (JSON)'
    END,
    '/admin/events'::text
  FROM target_urls tu
  JOIN public.events e
    ON e.cover_image_url = tu.target_url
    OR strpos(COALESCE(e.speakers::text, ''), tu.target_url) > 0
    OR strpos(COALESCE(e.partner_logos::text, ''), tu.target_url) > 0

  UNION ALL

  -- 6. News & Insights Articles
  SELECT
    tu.target_url,
    'news_article'::text,
    na.id::text,
    na.title,
    '/insights/' || na.slug,
    CASE
      WHEN na.cover_image_url = tu.target_url THEN 'cover_image_url'
      ELSE 'body'
    END,
    '/admin/content'::text
  FROM target_urls tu
  JOIN public.news_articles na
    ON na.cover_image_url = tu.target_url
    OR strpos(COALESCE(na.body, ''), tu.target_url) > 0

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
    ON ac.image_url = tu.target_url

  UNION ALL

  -- 8. Physical Badge Templates
  SELECT
    tu.target_url,
    'badge_template'::text,
    bt.id::text,
    bt.name,
    'Event Badge Template'::text,
    CASE
      WHEN bt.logo_url = tu.target_url THEN 'logo_url'
      ELSE 'layout_config (JSON)'
    END,
    '/admin/events?tab=badges'::text
  FROM target_urls tu
  JOIN public.badge_templates bt
    ON bt.logo_url = tu.target_url
    OR strpos(COALESCE(bt.layout_config::text, ''), tu.target_url) > 0

  UNION ALL

  -- 9. Certificate Templates
  SELECT
    tu.target_url,
    'certificate_template'::text,
    ct.id::text,
    ct.name,
    'Certificate Template'::text,
    CASE
      WHEN ct.logo_url = tu.target_url THEN 'logo_url'
      WHEN ct.partner_logo_url = tu.target_url THEN 'partner_logo_url'
      WHEN strpos(COALESCE(ct.signatories::text, ''), tu.target_url) > 0 THEN 'signatories (JSON)'
      ELSE 'layout_config (JSON)'
    END,
    '/admin/certificates'::text
  FROM target_urls tu
  JOIN public.certificate_templates ct
    ON ct.logo_url = tu.target_url
    OR ct.partner_logo_url = tu.target_url
    OR strpos(COALESCE(ct.signatories::text, ''), tu.target_url) > 0
    OR strpos(COALESCE(ct.layout_config::text, ''), tu.target_url) > 0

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
    ON ga.cover_image_url = tu.target_url

  UNION ALL

  -- 11. Gallery Media Library
  SELECT
    tu.target_url,
    'gallery_media'::text,
    gm.id::text,
    COALESCE(NULLIF(gm.title, ''), 'Gallery Photo'),
    'Gallery Photo Library'::text,
    'image_url'::text,
    '/admin/content?tab=gallery'::text
  FROM target_urls tu
  JOIN public.gallery_media gm
    ON gm.image_url = tu.target_url;
END;
$$;

REVOKE ALL ON FUNCTION public.check_media_references(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_media_references(text[]) TO authenticated, service_role;

-- ============================================================================
-- 2. FEATURE-PHONE 6-DIGIT CHECK-IN PIN ON public.registration_attendees
-- ============================================================================

ALTER TABLE public.registration_attendees
  ADD COLUMN IF NOT EXISTS checkin_pin text;

CREATE OR REPLACE FUNCTION private.generate_event_checkin_pin(p_event_id uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bytes bytea;
  v_num bigint;
  v_pin text;
  v_attempts integer := 0;
BEGIN
  LOOP
    v_attempts := v_attempts + 1;
    v_bytes := extensions.gen_random_bytes(4);
    v_num := (
      (get_byte(v_bytes, 0)::bigint << 24) |
      (get_byte(v_bytes, 1)::bigint << 16) |
      (get_byte(v_bytes, 2)::bigint << 8)  |
      get_byte(v_bytes, 3)::bigint
    );
    v_pin := lpad(((v_num % 900000) + 100000)::text, 6, '0');

    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.registration_attendees ra
      WHERE ra.event_id = p_event_id
        AND ra.checkin_pin = v_pin
    );

    IF v_attempts >= 50 THEN
      RAISE EXCEPTION 'Unable to allocate unique 6-digit check-in PIN for event %.', p_event_id;
    END IF;
  END LOOP;

  RETURN v_pin;
END;
$$;

REVOKE ALL ON FUNCTION private.generate_event_checkin_pin(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.generate_event_checkin_pin(uuid) TO service_role;

-- Backfill existing rows cleanly
UPDATE public.registration_attendees
SET checkin_pin = private.generate_event_checkin_pin(event_id)
WHERE checkin_pin IS NULL OR btrim(checkin_pin) = '';

ALTER TABLE public.registration_attendees
  ALTER COLUMN checkin_pin SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'registration_attendees_checkin_pin_format'
      AND conrelid = 'public.registration_attendees'::regclass
  ) THEN
    ALTER TABLE public.registration_attendees
      ADD CONSTRAINT registration_attendees_checkin_pin_format
      CHECK (checkin_pin ~ '^[0-9]{6}$');
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_attendees_event_pin
  ON public.registration_attendees (event_id, checkin_pin);

CREATE OR REPLACE FUNCTION private.assign_attendee_checkin_pin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.checkin_pin IS NULL OR btrim(NEW.checkin_pin) = '' THEN
    NEW.checkin_pin := private.generate_event_checkin_pin(NEW.event_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_registration_attendees_checkin_pin ON public.registration_attendees;
CREATE TRIGGER trg_registration_attendees_checkin_pin
  BEFORE INSERT ON public.registration_attendees
  FOR EACH ROW
  EXECUTE FUNCTION private.assign_attendee_checkin_pin();

-- ============================================================================
-- 3. UPDATED create_event_registration(...) RPC RETURNING checkin_pin
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_event_registration(
  p_event_id uuid,
  p_booking_type text,
  p_primary_contact_name text,
  p_primary_contact_email text,
  p_primary_contact_phone text,
  p_organization text DEFAULT NULL,
  p_job_title text DEFAULT NULL,
  p_attendance_mode text DEFAULT 'in_person',
  p_marketing_opt_in boolean DEFAULT true,
  p_sms_opt_in boolean DEFAULT true,
  p_notes text DEFAULT NULL,
  p_attendees jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event record;
  v_attendees jsonb;
  v_count integer;
  v_unit_price numeric(12,2);
  v_subtotal numeric(12,2);
  v_discount numeric(12,2) := 0;
  v_total numeric(12,2);
  v_payment_status text;
  v_reg_status text;
  v_payment_provider text;
  v_reg_code text;
  v_inv_num text;
  v_reg_id uuid;
  v_item jsonb;
  v_qr text;
  v_pin text;
  v_out_attendees jsonb := '[]'::jsonb;
  v_email text := lower(btrim(COALESCE(p_primary_contact_email, '')));
  v_name text := btrim(COALESCE(p_primary_contact_name, ''));
  v_phone text := btrim(COALESCE(p_primary_contact_phone, ''));
  v_booking text := COALESCE(NULLIF(btrim(p_booking_type), ''), 'individual');
  v_mode text := COALESCE(NULLIF(btrim(p_attendance_mode), ''), 'in_person');
  v_suffix text;
BEGIN
  IF v_name = '' OR v_email = '' OR v_phone = '' THEN
    RAISE EXCEPTION 'Primary contact name, email, and phone are required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_booking NOT IN ('individual', 'group') THEN
    RAISE EXCEPTION 'Invalid booking_type: %', v_booking
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_mode NOT IN ('in_person', 'virtual') THEN
    RAISE EXCEPTION 'Invalid attendance_mode: %', v_mode
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Lock event row to prevent capacity race conditions
  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_event.status NOT IN ('registration_open', 'published') THEN
    RAISE EXCEPTION 'Registration is not open for this event (status: %).', v_event.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_event.registration_deadline IS NOT NULL AND now() > v_event.registration_deadline THEN
    RAISE EXCEPTION 'The registration deadline for this event has passed.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Normalize attendees array (default to primary contact for individual booking)
  IF p_attendees IS NULL OR jsonb_typeof(p_attendees) <> 'array' OR jsonb_array_length(p_attendees) = 0 THEN
    v_attendees := jsonb_build_array(
      jsonb_build_object(
        'full_name', v_name,
        'email', v_email,
        'phone', v_phone,
        'organization', p_organization,
        'job_title', p_job_title
      )
    );
  ELSE
    v_attendees := p_attendees;
  END IF;

  v_count := jsonb_array_length(v_attendees);
  IF v_count < 1 OR v_count > 100 THEN
    RAISE EXCEPTION 'Participant count must be between 1 and 100.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_event.capacity IS NOT NULL AND (v_event.registered_count + v_count) > v_event.capacity THEN
    RAISE EXCEPTION 'Only % seat(s) remaining for this event.', GREATEST(v_event.capacity - v_event.registered_count, 0)
      USING ERRCODE = 'check_violation';
  END IF;

  -- Authoritative server-side pricing respecting per-event payment configuration
  IF COALESCE(v_event.require_payment, true) = false THEN
    v_unit_price := 0;
    v_subtotal := 0;
    v_discount := 0;
    v_total := 0;
    v_payment_status := 'waived';
    v_reg_status := 'confirmed';
    v_payment_provider := 'free_registration';
  ELSE
    IF v_event.early_bird_price IS NOT NULL
       AND v_event.early_bird_deadline IS NOT NULL
       AND now() <= v_event.early_bird_deadline THEN
      v_unit_price := v_event.early_bird_price;
    ELSE
      v_unit_price := COALESCE(v_event.regular_price, 0);
    END IF;

    v_subtotal := round(v_unit_price * v_count, 2);

    IF v_count >= v_event.group_discount_min_qty AND v_event.group_discount_percent > 0 THEN
      v_discount := round(v_subtotal * (v_event.group_discount_percent / 100.0), 2);
    END IF;

    v_total := GREATEST(v_subtotal - v_discount, 0);

    IF v_total = 0 THEN
      v_payment_status := 'waived';
      v_reg_status := 'confirmed';
      v_payment_provider := 'free_registration';
    ELSIF COALESCE(v_event.online_payment_enabled, true) = false THEN
      v_payment_status := 'pending';
      v_reg_status := 'pending';
      v_payment_provider := 'bank_transfer';
    ELSE
      v_payment_status := 'pending';
      v_reg_status := 'pending';
      v_payment_provider := NULL;
    END IF;
  END IF;

  v_suffix := upper(encode(extensions.gen_random_bytes(4), 'hex'));
  v_reg_code := 'TSL-REG-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || v_suffix;
  v_inv_num := 'TSL-INV-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || v_suffix;

  INSERT INTO public.event_registrations (
    registration_code,
    event_id,
    booking_type,
    primary_contact_name,
    primary_contact_email,
    primary_contact_phone,
    organization,
    job_title,
    attendance_mode,
    participant_count,
    unit_price,
    discount_amount,
    total_amount,
    currency,
    payment_status,
    payment_provider,
    invoice_number,
    status,
    marketing_opt_in,
    sms_opt_in,
    notes
  )
  VALUES (
    v_reg_code,
    v_event.id,
    CASE WHEN v_count > 1 THEN 'group' ELSE v_booking END,
    v_name,
    v_email,
    v_phone,
    NULLIF(btrim(COALESCE(p_organization, '')), ''),
    NULLIF(btrim(COALESCE(p_job_title, '')), ''),
    v_mode,
    v_count,
    v_unit_price,
    v_discount,
    v_total,
    v_event.currency,
    v_payment_status,
    v_payment_provider,
    v_inv_num,
    v_reg_status,
    COALESCE(p_marketing_opt_in, true),
    COALESCE(p_sms_opt_in, true),
    NULLIF(btrim(COALESCE(p_notes, '')), '')
  )
  RETURNING id INTO v_reg_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_attendees) LOOP
    v_qr := 'TSL-TKT-' || upper(encode(extensions.gen_random_bytes(6), 'hex'));
    v_pin := private.generate_event_checkin_pin(v_event.id);

    INSERT INTO public.registration_attendees (
      registration_id,
      event_id,
      full_name,
      email,
      phone,
      organization,
      job_title,
      dietary_requirements,
      ticket_qr_code,
      checkin_pin
    )
    VALUES (
      v_reg_id,
      v_event.id,
      COALESCE(NULLIF(btrim(v_item ->> 'full_name'), ''), v_name),
      lower(COALESCE(NULLIF(btrim(v_item ->> 'email'), ''), v_email)),
      COALESCE(NULLIF(btrim(v_item ->> 'phone'), ''), v_phone),
      COALESCE(NULLIF(btrim(v_item ->> 'organization'), ''), NULLIF(btrim(COALESCE(p_organization, '')), '')),
      COALESCE(NULLIF(btrim(v_item ->> 'job_title'), ''), NULLIF(btrim(COALESCE(p_job_title, '')), '')),
      NULLIF(btrim(COALESCE(v_item ->> 'dietary_requirements', '')), ''),
      v_qr,
      v_pin
    );

    v_out_attendees := v_out_attendees || jsonb_build_array(
      jsonb_build_object(
        'full_name', COALESCE(NULLIF(btrim(v_item ->> 'full_name'), ''), v_name),
        'email', lower(COALESCE(NULLIF(btrim(v_item ->> 'email'), ''), v_email)),
        'ticket_qr_code', v_qr,
        'checkin_pin', v_pin
      )
    );
  END LOOP;

  -- Upsert primary contact into CRM contacts table
  INSERT INTO public.contacts (
    full_name,
    email,
    phone,
    organization,
    job_title,
    source,
    tags,
    email_opt_in,
    sms_opt_in,
    last_engaged_at
  )
  VALUES (
    v_name,
    v_email,
    v_phone,
    NULLIF(btrim(COALESCE(p_organization, '')), ''),
    NULLIF(btrim(COALESCE(p_job_title, '')), ''),
    'event_registration',
    ARRAY['event_registrant', v_event.slug],
    COALESCE(p_marketing_opt_in, true),
    COALESCE(p_sms_opt_in, true),
    now()
  )
  ON CONFLICT (email) DO UPDATE SET
    phone = COALESCE(EXCLUDED.phone, public.contacts.phone),
    organization = COALESCE(EXCLUDED.organization, public.contacts.organization),
    job_title = COALESCE(EXCLUDED.job_title, public.contacts.job_title),
    tags = (
      SELECT ARRAY(
        SELECT DISTINCT t
        FROM unnest(public.contacts.tags || EXCLUDED.tags) AS t
      )
    ),
    last_engaged_at = now();

  RETURN jsonb_build_object(
    'registration_id', v_reg_id,
    'registration_code', v_reg_code,
    'invoice_number', v_inv_num,
    'event_id', v_event.id,
    'event_title', v_event.title,
    'participant_count', v_count,
    'unit_price', v_unit_price,
    'discount_amount', v_discount,
    'total_amount', v_total,
    'currency', v_event.currency,
    'payment_status', v_payment_status,
    'payment_provider', v_payment_provider,
    'status', v_reg_status,
    'require_payment', COALESCE(v_event.require_payment, true),
    'online_payment_enabled', COALESCE(v_event.online_payment_enabled, true),
    'allowed_payment_providers', v_event.allowed_payment_providers,
    'payment_instructions', v_event.payment_instructions,
    'attendees', v_out_attendees
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_registration(uuid, text, text, text, text, text, text, text, boolean, boolean, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_event_registration(uuid, text, text, text, text, text, text, text, boolean, boolean, text, jsonb) TO anon, authenticated, service_role;

-- ============================================================================
-- 4. EMAIL & SMS OPT-OUT COMPLIANCE LEDGER (public.opt_out_logs)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.opt_out_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('email', 'sms', 'both')),
  action text NOT NULL CHECK (action IN ('opt_out', 'opt_in')),
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  identifier_hash text NOT NULL,
  source text NOT NULL CHECK (source IN ('one_click_header', 'signed_link', 'self_service_form', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_opt_out_logs_contact_id
  ON public.opt_out_logs (contact_id);

CREATE INDEX IF NOT EXISTS idx_opt_out_logs_created_at
  ON public.opt_out_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_opt_out_logs_channel_created
  ON public.opt_out_logs (channel, created_at DESC);

ALTER TABLE public.opt_out_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.opt_out_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.opt_out_logs TO authenticated;
GRANT ALL ON TABLE public.opt_out_logs TO service_role;

DROP POLICY IF EXISTS "opt_out_logs_admin_select" ON public.opt_out_logs;
CREATE POLICY "opt_out_logs_admin_select"
  ON public.opt_out_logs
  FOR SELECT
  TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

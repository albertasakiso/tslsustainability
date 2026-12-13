-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 003: Hybrid Search RPC, Safe Public/Admin RPCs,
--                Default Modular Provider Templates & Badge/Certificate Defaults
-- Target: PostgreSQL 17 (Supabase)
-- ============================================================================

-- ============================================================================
-- 1. HYBRID SEARCH RPC: public.search_tsl_content
--    Combines weighted PostgreSQL Full-Text Search (ts_rank_cd) +
--    pg_trgm fuzzy similarity across published Services, Academy Programs,
--    Events, News Articles, and Career Openings.
--    Uses SECURITY INVOKER so RLS policies are always respected natively.
-- ============================================================================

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
  v_web_q := websearch_to_tsquery('english', v_clean);

  -- Build safe AND-prefix and OR-prefix tsqueries for multi-word & type-ahead search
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
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(s.title, '') || ' ' || coalesce(s.summary, '') || ' ' || coalesce(s.standard_framework, ''))) LIKE '%' || v_norm || '%'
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
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(ap.title, '') || ' ' || coalesce(ap.subtitle, '') || ' ' || coalesce(ap.summary, '') || ' ' || coalesce(ap.code, ''))) LIKE '%' || v_norm || '%'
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
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(e.title, '') || ' ' || coalesce(e.subtitle, '') || ' ' || coalesce(e.summary, '') || ' ' || coalesce(e.location_name, ''))) LIKE '%' || v_norm || '%'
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
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(na.title, '') || ' ' || coalesce(na.excerpt, ''))) LIKE '%' || v_norm || '%'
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
        OR lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(co.title, '') || ' ' || coalesce(co.summary, '') || ' ' || coalesce(co.department, ''))) LIKE '%' || v_norm || '%'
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

-- ============================================================================
-- 2. SAFE PUBLIC CERTIFICATE VERIFICATION RPC: public.verify_certificate
--    Looks up by exact certificate_code without exposing recipient_email
--    or allowing bulk enumeration of issued_certificates.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_certificate(cert_code text)
RETURNS TABLE (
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
    ic.rendered_metadata
  FROM public.issued_certificates ic
  LEFT JOIN public.events e ON e.id = ic.event_id
  LEFT JOIN public.academy_programs ap ON ap.id = ic.program_id
  WHERE upper(ic.certificate_code) = v_code
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(text) TO anon, authenticated, service_role;

-- ============================================================================
-- 3. SAFE PUBLIC AD ANALYTICS RPC: public.track_ad_event
--    Atomically increments impressions_count or clicks_count for active ads
--    without granting direct UPDATE privileges on ad_campaigns to anon.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.track_ad_event(
  p_ad_id uuid,
  p_event_type text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_ad_id IS NULL THEN
    RETURN false;
  END IF;

  IF p_event_type = 'impression' THEN
    UPDATE public.ad_campaigns
    SET impressions_count = impressions_count + 1
    WHERE id = p_ad_id
      AND is_active = true
      AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at >= now());
    RETURN FOUND;
  ELSIF p_event_type = 'click' THEN
    UPDATE public.ad_campaigns
    SET clicks_count = clicks_count + 1
    WHERE id = p_ad_id
      AND is_active = true
      AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at >= now());
    RETURN FOUND;
  ELSE
    RAISE EXCEPTION 'Invalid ad event type: %. Expected impression or click.', p_event_type
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.track_ad_event(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_ad_event(uuid, text) TO anon, authenticated, service_role;

-- ============================================================================
-- 4. SAFE PUBLIC NEWSLETTER SUBSCRIPTION RPC: public.subscribe_newsletter
--    Upserts into contacts without leaking whether an email already exists.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.subscribe_newsletter(
  p_email text,
  p_full_name text DEFAULT '',
  p_organization text DEFAULT NULL,
  p_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_name text := btrim(COALESCE(p_full_name, ''));
BEGIN
  IF v_email = '' OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please provide a valid email address.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_name = '' THEN
    v_name := split_part(v_email, '@', 1);
  END IF;

  INSERT INTO public.contacts (
    full_name,
    email,
    phone,
    organization,
    source,
    tags,
    email_opt_in,
    last_engaged_at
  )
  VALUES (
    v_name,
    v_email,
    NULLIF(btrim(COALESCE(p_phone, '')), ''),
    NULLIF(btrim(COALESCE(p_organization, '')), ''),
    'newsletter',
    ARRAY['newsletter'],
    true,
    now()
  )
  ON CONFLICT (email) DO UPDATE SET
    full_name = CASE
      WHEN btrim(EXCLUDED.full_name) <> '' AND public.contacts.full_name = split_part(public.contacts.email, '@', 1)
        THEN EXCLUDED.full_name
      ELSE public.contacts.full_name
    END,
    phone = COALESCE(EXCLUDED.phone, public.contacts.phone),
    organization = COALESCE(EXCLUDED.organization, public.contacts.organization),
    email_opt_in = true,
    tags = CASE
      WHEN 'newsletter' = ANY(public.contacts.tags) THEN public.contacts.tags
      ELSE array_append(public.contacts.tags, 'newsletter')
    END,
    last_engaged_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.subscribe_newsletter(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.subscribe_newsletter(text, text, text, text) TO anon, authenticated, service_role;

-- ============================================================================
-- 5. ATOMIC SERVER-VALIDATED EVENT REGISTRATION RPC
--    Locks the event row, validates capacity & status, calculates authoritative
--    pricing (early-bird + group discount), generates registration/invoice/QR
--    codes, inserts attendees, and upserts CRM contact.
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
  v_reg_code text;
  v_inv_num text;
  v_reg_id uuid;
  v_item jsonb;
  v_qr text;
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

  -- Authoritative server-side pricing
  IF v_event.early_bird_price IS NOT NULL
     AND v_event.early_bird_deadline IS NOT NULL
     AND now() <= v_event.early_bird_deadline THEN
    v_unit_price := v_event.early_bird_price;
  ELSE
    v_unit_price := v_event.regular_price;
  END IF;

  v_subtotal := round(v_unit_price * v_count, 2);

  IF v_count >= v_event.group_discount_min_qty AND v_event.group_discount_percent > 0 THEN
    v_discount := round(v_subtotal * (v_event.group_discount_percent / 100.0), 2);
  END IF;

  v_total := GREATEST(v_subtotal - v_discount, 0);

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
    CASE WHEN v_total = 0 THEN 'waived' ELSE 'pending' END,
    v_inv_num,
    CASE WHEN v_total = 0 THEN 'confirmed' ELSE 'pending' END,
    COALESCE(p_marketing_opt_in, true),
    COALESCE(p_sms_opt_in, true),
    NULLIF(btrim(COALESCE(p_notes, '')), '')
  )
  RETURNING id INTO v_reg_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_attendees) LOOP
    v_qr := 'TSL-TKT-' || upper(encode(extensions.gen_random_bytes(6), 'hex'));

    INSERT INTO public.registration_attendees (
      registration_id,
      event_id,
      full_name,
      email,
      phone,
      organization,
      job_title,
      dietary_requirements,
      ticket_qr_code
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
      v_qr
    );

    v_out_attendees := v_out_attendees || jsonb_build_array(
      jsonb_build_object(
        'full_name', COALESCE(NULLIF(btrim(v_item ->> 'full_name'), ''), v_name),
        'email', lower(COALESCE(NULLIF(btrim(v_item ->> 'email'), ''), v_email)),
        'ticket_qr_code', v_qr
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
    'payment_status', CASE WHEN v_total = 0 THEN 'waived' ELSE 'pending' END,
    'status', CASE WHEN v_total = 0 THEN 'confirmed' ELSE 'pending' END,
    'attendees', v_out_attendees
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_registration(uuid, text, text, text, text, text, text, text, boolean, boolean, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_event_registration(uuid, text, text, text, text, text, text, text, boolean, boolean, text, jsonb) TO anon, authenticated, service_role;

-- ============================================================================
-- 6. SAFE ADMIN SECRET-STATUS RPC (Returns key names only, NEVER secret values)
-- ============================================================================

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
  IF NOT private.has_any_role(ARRAY['super_admin', 'finance_officer', 'marketing_officer']) THEN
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
  WHERE private.has_any_role(ARRAY['super_admin', 'finance_officer'])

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
  WHERE private.has_any_role(ARRAY['super_admin', 'marketing_officer']);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_provider_secret_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_provider_secret_status() TO authenticated, service_role;

-- ============================================================================
-- 7. SEED DEFAULT MODULAR PAYMENT PROVIDERS (Idempotent, empty secrets)
--    Paystack pre-marked as configurable default; Bank Transfer active for
--    corporate invoicing; Stripe, Hubtel & Flutterwave ready to activate.
-- ============================================================================

INSERT INTO public.payment_providers (
  provider_key,
  display_name,
  description,
  supported_currencies,
  supported_methods,
  is_active,
  is_default,
  mode,
  public_config,
  secret_config
)
VALUES
  (
    'paystack',
    'Paystack Ghana',
    'Accept Ghana Mobile Money (MTN MoMo, Telecel Cash, AT Money), Visa, Mastercard, and local bank transfers with instant webhook verification.',
    '["GHS", "USD", "NGN", "ZAR"]'::jsonb,
    '["mobile_money", "card", "bank_transfer", "apple_pay"]'::jsonb,
    true,
    true,
    'sandbox',
    '{
      "public_key": "",
      "channels": ["mobile_money", "card", "bank_transfer"],
      "callback_path": "/events/payment-callback",
      "fee_bearer": "account"
    }'::jsonb,
    '{
      "secret_key": "",
      "webhook_secret": ""
    }'::jsonb
  ),
  (
    'hubtel',
    'Hubtel Online Checkout',
    'Ghana payment gateway supporting MTN MoMo, Telecel Cash, AT Money, GhQR, and debit/credit cards.',
    '["GHS"]'::jsonb,
    '["mobile_money", "card", "ghqr"]'::jsonb,
    false,
    false,
    'sandbox',
    '{
      "merchant_account_number": "",
      "checkout_url": "https://payproxyapi.hubtel.com/items/initiate",
      "callback_path": "/api/payments/hubtel/webhook"
    }'::jsonb,
    '{
      "client_id": "",
      "client_secret": ""
    }'::jsonb
  ),
  (
    'flutterwave',
    'Flutterwave',
    'Pan-African payment checkout supporting Ghana Mobile Money, international Visa/Mastercard, and multi-currency settlement.',
    '["GHS", "USD", "GBP", "EUR", "NGN"]'::jsonb,
    '["mobile_money", "card", "bank_transfer"]'::jsonb,
    false,
    false,
    'sandbox',
    '{
      "public_key": "",
      "payment_options": "card,mobilemoneyghana,banktransfer",
      "callback_path": "/events/payment-callback"
    }'::jsonb,
    '{
      "secret_key": "",
      "encryption_key": "",
      "webhook_hash": ""
    }'::jsonb
  ),
  (
    'stripe',
    'Stripe International',
    'International card payments, Apple Pay, and Google Pay for cross-border corporate delegates and global sustainability programs.',
    '["USD", "GBP", "EUR"]'::jsonb,
    '["card", "apple_pay", "google_pay"]'::jsonb,
    false,
    false,
    'sandbox',
    '{
      "publishable_key": "",
      "automatic_payment_methods": true,
      "callback_path": "/events/payment-callback"
    }'::jsonb,
    '{
      "secret_key": "",
      "webhook_secret": ""
    }'::jsonb
  ),
  (
    'bank_transfer',
    'Direct Bank Transfer & Corporate Invoice',
    'Offline EFT, cheque, or institutional purchase order settlement with TSL Sustainability invoice reference verification.',
    '["GHS", "USD"]'::jsonb,
    '["bank_transfer", "corporate_invoice"]'::jsonb,
    true,
    false,
    'live',
    '{
      "bank_name": "",
      "account_name": "TSL Sustainability",
      "account_number": "",
      "branch": "Accra",
      "swift_code": "",
      "instructions": "Quote your TSL invoice number as transfer reference and email payment confirmation to finance."
    }'::jsonb,
    '{}'::jsonb
  )
ON CONFLICT (provider_key) DO NOTHING;

-- ============================================================================
-- 8. SEED DEFAULT MODULAR NOTIFICATION PROVIDERS (Email & SMS, empty secrets)
--    Brevo (Email) & Arkesel (SMS) pre-marked as configurable default templates.
-- ============================================================================

INSERT INTO public.notification_providers (
  channel,
  provider_key,
  display_name,
  description,
  is_active,
  is_default,
  public_config,
  secret_config,
  sender_name,
  sender_address_or_id
)
VALUES
  -- Email Providers
  (
    'email',
    'brevo',
    'Brevo (Transactional & Campaign Email)',
    'Transactional registration confirmations, QR tickets, certificate dispatch, and bulk campaign email delivery via Brevo API v3.',
    true,
    true,
    '{
      "api_base_url": "https://api.brevo.com/v3",
      "track_opens": true,
      "track_clicks": true,
      "reply_to": ""
    }'::jsonb,
    '{
      "api_key": ""
    }'::jsonb,
    'TSL Sustainability',
    'noreply@tslsustainability.com'
  ),
  (
    'email',
    'resend',
    'Resend Email API',
    'Developer-first transactional email API with SPF/DKIM/DMARC domain verification for high deliverability.',
    false,
    false,
    '{
      "api_base_url": "https://api.resend.com",
      "reply_to": ""
    }'::jsonb,
    '{
      "api_key": ""
    }'::jsonb,
    'TSL Sustainability',
    'noreply@tslsustainability.com'
  ),
  (
    'email',
    'custom_smtp',
    'Custom SMTP Server',
    'Connect an existing corporate mail relay (Microsoft 365, Google Workspace, or cPanel SMTP) using TLS credentials.',
    false,
    false,
    '{
      "host": "",
      "port": 587,
      "secure": false,
      "require_tls": true,
      "spf_dkim_verified": false
    }'::jsonb,
    '{
      "username": "",
      "password": ""
    }'::jsonb,
    'TSL Sustainability',
    'noreply@tslsustainability.com'
  ),
  -- SMS Providers
  (
    'sms',
    'arkesel',
    'Arkesel SMS Ghana',
    'Ghana bulk & transactional SMS delivery with registered sender ID support across MTN, Telecel, and AT networks.',
    true,
    true,
    '{
      "api_base_url": "https://sms.arkesel.com/api/v2/sms/send",
      "country_code": "233",
      "sandbox": true
    }'::jsonb,
    '{
      "api_key": ""
    }'::jsonb,
    'TSL Academy',
    'TSLAcademy'
  ),
  (
    'sms',
    'hubtel_sms',
    'Hubtel SMS Ghana',
    'Enterprise Ghanaian SMS gateway for event reminders, check-in alerts, and promotional training announcements.',
    false,
    false,
    '{
      "api_base_url": "https://smsc.hubtel.com/v1/messages/send",
      "country_code": "233"
    }'::jsonb,
    '{
      "client_id": "",
      "client_secret": ""
    }'::jsonb,
    'TSL Academy',
    'TSLAcademy'
  ),
  (
    'sms',
    'mnotify',
    'mNotify SMS Ghana',
    'Bulk SMS and campaign alerts platform for Ghana corporate training cohorts.',
    false,
    false,
    '{
      "api_base_url": "https://api.mnotify.com/api/sms/quick",
      "country_code": "233"
    }'::jsonb,
    '{
      "api_key": ""
    }'::jsonb,
    'TSL Academy',
    'TSLAcademy'
  ),
  (
    'sms',
    'twilio',
    'Twilio Programmable SMS',
    'Global SMS delivery for international executives and cross-border workshop delegates.',
    false,
    false,
    '{
      "api_base_url": "https://api.twilio.com/2010-04-01",
      "messaging_service_sid": ""
    }'::jsonb,
    '{
      "account_sid": "",
      "auth_token": ""
    }'::jsonb,
    'TSL Sustainability',
    ''
  )
ON CONFLICT (provider_key) DO NOTHING;

-- ============================================================================
-- 9. SEED DEFAULT PHYSICAL BADGE TEMPLATE & IFRS S1/S2 CERTIFICATE TEMPLATE
--    (Idempotent; admin can customize or add more templates in Admin CMS)
-- ============================================================================

INSERT INTO public.badge_templates (
  name,
  description,
  orientation,
  width_mm,
  height_mm,
  primary_color,
  accent_color,
  background_color,
  show_qr,
  show_photo,
  show_organization,
  show_role_ribbon,
  custom_fields,
  layout_config,
  is_default
)
VALUES (
  'TSL Executive Event Badge (Standard 90x125mm)',
  'Print-ready portrait physical delegate badge (90mm x 125mm) with TSL Sustainability header band, delegate name, organization, job title, role ribbon, and high-contrast QR check-in code.',
  'portrait',
  90,
  125,
  '#0B3B2E',
  '#C59B27',
  '#FFFFFF',
  true,
  false,
  true,
  true,
  '[
    {"key": "job_title", "label": "Job Title", "visible": true},
    {"key": "attendance_mode", "label": "Attendance Mode", "visible": true},
    {"key": "registration_code", "label": "Registration Code", "visible": true}
  ]'::jsonb,
  '{
    "lanyard_slot_mm": 12,
    "header_height_mm": 26,
    "qr_size_mm": 26,
    "font_family": "Plus Jakarta Sans",
    "role_ribbon_labels": {
      "delegate": "DELEGATE",
      "speaker": "FACILITATOR / SPEAKER",
      "vip": "EXECUTIVE VIP",
      "staff": "TSL TEAM"
    },
    "print_grid_a4": {
      "columns": 2,
      "rows": 2,
      "margin_mm": 10,
      "crop_marks": true
    }
  }'::jsonb,
  true
)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.certificate_templates (
  name,
  program_type,
  description,
  orientation,
  primary_color,
  secondary_color,
  accent_color,
  border_style,
  background_pattern,
  title_text,
  subtitle_text,
  body_template,
  signatories,
  show_qr_verification,
  layout_config,
  is_default
)
VALUES (
  'TSL Academy IFRS S1 & S2 Executive Certificate',
  'ifrs_sustainability',
  'Configurable landscape A4 executive completion certificate designed for TSL Sustainability Academy IFRS S1 & S2, ESG reporting, GHG accounting, and sustainability assurance cohorts with QR verification.',
  'landscape',
  '#0B3B2E',
  '#14532D',
  '#C59B27',
  'executive_double_gold',
  'subtle_botanical_grid',
  'Certificate of Executive Completion',
  'TSL Sustainability Academy — ESG & IFRS S1 / S2 Sustainability Reporting',
  'This certifies that {{recipient_name}} of {{organization}} has successfully completed the executive programme "{{program_title}}" delivered by TSL Sustainability Academy on {{completion_date}}.',
  '[
    {
      "name": "Lead Sustainability Partner",
      "role": "Managing Partner, TSL Sustainability",
      "signature_url": null
    },
    {
      "name": "Director of Academy Programmes",
      "role": "TSL Sustainability Academy",
      "signature_url": null
    }
  ]'::jsonb,
  true,
  '{
    "page_size": "A4",
    "title_font": "Fraunces",
    "body_font": "Plus Jakarta Sans",
    "show_certificate_code": true,
    "show_cpd_credits": true,
    "verification_url_prefix": "https://tslsustainability.com/verify/"
  }'::jsonb,
  true
)
ON CONFLICT (name) DO NOTHING;

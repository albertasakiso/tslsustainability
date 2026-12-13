-- ============================================================================
-- TSL Sustainability & TSL Academy
-- Migration 007: Outbound Email Anti-Abuse Protection & Per-Event Payments
-- ============================================================================
-- 1. public.email_anti_abuse_settings (singleton id=1, admin SELECT/UPDATE)
-- 2. public.captcha_challenges        (server-only cryptographic SVG challenges)
-- 3. public.form_rate_limits          (server-only persistent rate limiting)
-- 4. public.email_anti_abuse_logs     (security & outbound email audit ledger)
-- 5. Per-event payment configuration columns on public.events
-- 6. Updated public.create_event_registration(...) enforcing per-event payment mode
-- ============================================================================

-- ============================================================================
-- 1. EMAIL ANTI-ABUSE SETTINGS (Singleton Row id = 1)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.email_anti_abuse_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  outbound_email_enabled boolean NOT NULL DEFAULT true,
  disable_unverified_external_replies boolean NOT NULL DEFAULT true,
  require_captcha_public_forms boolean NOT NULL DEFAULT true,
  turnstile_site_key text,
  rate_limit_max_submissions integer NOT NULL DEFAULT 5
    CHECK (rate_limit_max_submissions >= 1 AND rate_limit_max_submissions <= 1000),
  rate_limit_window_minutes integer NOT NULL DEFAULT 15
    CHECK (rate_limit_window_minutes >= 1 AND rate_limit_window_minutes <= 1440),
  min_form_fill_ms integer NOT NULL DEFAULT 2500
    CHECK (min_form_fill_ms >= 0 AND min_form_fill_ms <= 60000),
  daily_outbound_email_cap integer NOT NULL DEFAULT 250
    CHECK (daily_outbound_email_cap >= 1 AND daily_outbound_email_cap <= 100000),
  internal_alert_recipients text[] NOT NULL DEFAULT ARRAY[]::text[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_email_anti_abuse_settings_updated_at ON public.email_anti_abuse_settings;
CREATE TRIGGER trg_email_anti_abuse_settings_updated_at
  BEFORE UPDATE ON public.email_anti_abuse_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.email_anti_abuse_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.email_anti_abuse_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.email_anti_abuse_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.email_anti_abuse_settings TO authenticated;
GRANT ALL ON TABLE public.email_anti_abuse_settings TO service_role;

DROP POLICY IF EXISTS "email_anti_abuse_settings_admin_select" ON public.email_anti_abuse_settings;
CREATE POLICY "email_anti_abuse_settings_admin_select"
  ON public.email_anti_abuse_settings
  FOR SELECT
  TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

DROP POLICY IF EXISTS "email_anti_abuse_settings_admin_update" ON public.email_anti_abuse_settings;
CREATE POLICY "email_anti_abuse_settings_admin_update"
  ON public.email_anti_abuse_settings
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

-- ============================================================================
-- 2. CAPTCHA CHALLENGES (Strictly Server-Only via SUPABASE_SECRET_KEY)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.captcha_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  answer_hash text NOT NULL,
  ip_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_captcha_challenges_expires_at
  ON public.captcha_challenges (expires_at);

CREATE INDEX IF NOT EXISTS idx_captcha_challenges_ip_created
  ON public.captcha_challenges (ip_hash, created_at DESC);

ALTER TABLE public.captcha_challenges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.captcha_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.captcha_challenges TO service_role;

-- Intentionally ZERO policies for anon or authenticated (default-deny).

-- ============================================================================
-- 3. FORM RATE LIMITS (Strictly Server-Only Persistent Ledger)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.form_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_hash text NOT NULL,
  form_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_form_rate_limits_ip_form_created
  ON public.form_rate_limits (ip_hash, form_type, created_at DESC);

ALTER TABLE public.form_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.form_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.form_rate_limits TO service_role;

-- Intentionally ZERO policies for anon or authenticated (default-deny).

-- ============================================================================
-- 4. EMAIL ANTI-ABUSE LOGS (Security Audit Ledger — Admin Read-Only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.email_anti_abuse_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  form_type text,
  ip_hash text,
  recipient_domain text,
  provider_key text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_anti_abuse_logs_created_at
  ON public.email_anti_abuse_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_anti_abuse_logs_event_created
  ON public.email_anti_abuse_logs (event_type, created_at DESC);

ALTER TABLE public.email_anti_abuse_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.email_anti_abuse_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.email_anti_abuse_logs TO authenticated;
GRANT ALL ON TABLE public.email_anti_abuse_logs TO service_role;

DROP POLICY IF EXISTS "email_anti_abuse_logs_admin_select" ON public.email_anti_abuse_logs;
CREATE POLICY "email_anti_abuse_logs_admin_select"
  ON public.email_anti_abuse_logs
  FOR SELECT
  TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

-- ============================================================================
-- 5. PER-EVENT CONFIGURABLE PAYMENT COLUMNS ON public.events
-- ============================================================================

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS require_payment boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS online_payment_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allowed_payment_providers text[],
  ADD COLUMN IF NOT EXISTS payment_instructions text;

-- ============================================================================
-- 6. UPDATED EVENT REGISTRATION RPC (Per-Event Configurable Payments)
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

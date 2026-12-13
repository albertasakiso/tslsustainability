-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 001: Initial Enterprise PostgreSQL Schema
-- Target: PostgreSQL 17 (Supabase)
-- ============================================================================

-- 1. Extensions (installed in `extensions` schema per Supabase security best practices)
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;

-- 2. Non-exposed private schema for internal RLS helpers and trigger functions
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO postgres, service_role;

-- 3. Shared updated_at trigger function (RETURNS trigger cannot be called via PostgREST)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- CORE IDENTITY & CONFIGURATION TABLES
-- ============================================================================

-- 1. user_profiles
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL,
  phone text,
  organization text,
  role text NOT NULL DEFAULT 'member'
    CHECK (role IN (
      'super_admin',
      'content_manager',
      'event_coordinator',
      'finance_officer',
      'marketing_officer',
      'member'
    )),
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Auto-create a least-privilege 'member' profile when a new auth.users row is created.
-- Never reads authorization roles from user-editable raw_user_meta_data.
CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, full_name, email, avatar_url, role, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, ''), '@', 1)),
    COALESCE(NEW.email, ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
    'member',
    true
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.handle_new_user();

-- 2. site_settings (singleton configuration row)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key text NOT NULL UNIQUE DEFAULT 'default' CHECK (singleton_key = 'default'),
  org_name text NOT NULL DEFAULT 'TSL Sustainability',
  tagline text,
  logo_url text,
  dark_logo_url text,
  primary_email text,
  support_phone text,
  secondary_phone text,
  address text,
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  nav_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  footer_columns jsonb NOT NULL DEFAULT '[]'::jsonb,
  seo_defaults jsonb NOT NULL DEFAULT '{}'::jsonb,
  maintenance_mode boolean NOT NULL DEFAULT false,
  maintenance_title text,
  maintenance_message text,
  maintenance_scheduled_start timestamptz,
  maintenance_scheduled_end timestamptz,
  downtime_banner_active boolean NOT NULL DEFAULT false,
  downtime_banner_text text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. cms_sections (100% CMS-managed page sections)
CREATE TABLE IF NOT EXISTS public.cms_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_slug text NOT NULL,
  section_key text NOT NULL,
  title text,
  subtitle text,
  eyebrow text,
  body text,
  cta_primary_label text,
  cta_primary_url text,
  cta_secondary_label text,
  cta_secondary_url text,
  media_url text,
  media_alt text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_sections_page_section_unique UNIQUE (page_slug, section_key)
);

-- ============================================================================
-- SERVICES & ACADEMY CATALOG
-- ============================================================================

-- 4. services
CREATE TABLE IF NOT EXISTS public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'ESG Advisory',
  summary text,
  description text,
  deliverables jsonb NOT NULL DEFAULT '[]'::jsonb,
  target_audience text,
  standard_framework text,
  icon_name text,
  cover_image_url text,
  sort_order integer NOT NULL DEFAULT 0,
  is_featured boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(category, '') || ' ' || coalesce(standard_framework, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(summary, '') || ' ' || coalesce(description, '') || ' ' || coalesce(target_audience, '')), 'C')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. academy_programs
CREATE TABLE IF NOT EXISTS public.academy_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  code text,
  title text NOT NULL,
  subtitle text,
  category text NOT NULL DEFAULT 'Executive Training',
  delivery_mode text NOT NULL DEFAULT 'hybrid'
    CHECK (delivery_mode IN ('in_person', 'virtual', 'hybrid')),
  duration_label text,
  target_audience text,
  summary text,
  overview text,
  curriculum jsonb NOT NULL DEFAULT '[]'::jsonb,
  learning_outcomes jsonb NOT NULL DEFAULT '[]'::jsonb,
  facilitators jsonb NOT NULL DEFAULT '[]'::jsonb,
  brochure_url text,
  standard_fee numeric(12,2) CHECK (standard_fee IS NULL OR standard_fee >= 0),
  currency text NOT NULL DEFAULT 'GHS',
  cpd_credits text,
  cover_image_url text,
  is_featured boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '') || ' ' || coalesce(code, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(subtitle, '') || ' ' || coalesce(category, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(summary, '') || ' ' || coalesce(overview, '') || ' ' || coalesce(target_audience, '')), 'C')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- BADGE & CERTIFICATE TEMPLATES
-- ============================================================================

-- 6. badge_templates
CREATE TABLE IF NOT EXISTS public.badge_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  orientation text NOT NULL DEFAULT 'portrait'
    CHECK (orientation IN ('portrait', 'landscape')),
  width_mm numeric(6,2) NOT NULL DEFAULT 90 CHECK (width_mm > 0),
  height_mm numeric(6,2) NOT NULL DEFAULT 125 CHECK (height_mm > 0),
  primary_color text NOT NULL DEFAULT '#0B3B2E',
  accent_color text NOT NULL DEFAULT '#C59B27',
  background_color text NOT NULL DEFAULT '#FFFFFF',
  logo_url text,
  show_qr boolean NOT NULL DEFAULT true,
  show_photo boolean NOT NULL DEFAULT false,
  show_organization boolean NOT NULL DEFAULT true,
  show_role_ribbon boolean NOT NULL DEFAULT true,
  custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  layout_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. certificate_templates
CREATE TABLE IF NOT EXISTS public.certificate_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  program_type text NOT NULL DEFAULT 'academy_workshop',
  description text,
  orientation text NOT NULL DEFAULT 'landscape'
    CHECK (orientation IN ('landscape', 'portrait')),
  primary_color text NOT NULL DEFAULT '#0B3B2E',
  secondary_color text NOT NULL DEFAULT '#14532D',
  accent_color text NOT NULL DEFAULT '#C59B27',
  border_style text NOT NULL DEFAULT 'classic_double',
  background_pattern text NOT NULL DEFAULT 'guilloche_subtle',
  logo_url text,
  partner_logo_url text,
  title_text text NOT NULL DEFAULT 'Certificate of Completion',
  subtitle_text text NOT NULL DEFAULT 'TSL Sustainability Academy',
  body_template text NOT NULL DEFAULT 'This certifies that {{recipient_name}} of {{organization}} has successfully completed {{program_title}} on {{completion_date}}.',
  signatories jsonb NOT NULL DEFAULT '[]'::jsonb,
  show_qr_verification boolean NOT NULL DEFAULT true,
  layout_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- EVENTS, REGISTRATIONS, ATTENDANCE & CERTIFICATES
-- ============================================================================

-- 8. events
CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  program_id uuid REFERENCES public.academy_programs(id) ON DELETE SET NULL,
  title text NOT NULL,
  subtitle text,
  category text NOT NULL DEFAULT 'Workshop',
  delivery_mode text NOT NULL DEFAULT 'in_person'
    CHECK (delivery_mode IN ('in_person', 'virtual', 'hybrid')),
  start_date timestamptz NOT NULL,
  end_date timestamptz NOT NULL,
  registration_deadline timestamptz,
  timezone text NOT NULL DEFAULT 'Africa/Accra',
  location_name text,
  location_address text,
  virtual_meeting_url text,
  summary text,
  description text,
  agenda jsonb NOT NULL DEFAULT '[]'::jsonb,
  speakers jsonb NOT NULL DEFAULT '[]'::jsonb,
  inclusions jsonb NOT NULL DEFAULT '[]'::jsonb,
  capacity integer CHECK (capacity IS NULL OR capacity > 0),
  registered_count integer NOT NULL DEFAULT 0 CHECK (registered_count >= 0),
  regular_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (regular_price >= 0),
  early_bird_price numeric(12,2) CHECK (early_bird_price IS NULL OR early_bird_price >= 0),
  early_bird_deadline timestamptz,
  group_discount_min_qty integer NOT NULL DEFAULT 3 CHECK (group_discount_min_qty >= 2),
  group_discount_percent numeric(5,2) NOT NULL DEFAULT 10 CHECK (group_discount_percent >= 0 AND group_discount_percent <= 100),
  currency text NOT NULL DEFAULT 'GHS',
  cover_image_url text,
  partner_logos jsonb NOT NULL DEFAULT '[]'::jsonb,
  contact_email text,
  contact_phones jsonb NOT NULL DEFAULT '[]'::jsonb,
  badge_template_id uuid REFERENCES public.badge_templates(id) ON DELETE SET NULL,
  certificate_template_id uuid REFERENCES public.certificate_templates(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'registration_open', 'sold_out', 'completed', 'cancelled')),
  is_featured boolean NOT NULL DEFAULT false,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(subtitle, '') || ' ' || coalesce(category, '') || ' ' || coalesce(location_name, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(summary, '') || ' ' || coalesce(description, '')), 'C')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_date_order_check CHECK (end_date >= start_date)
);

-- 9. event_registrations
CREATE TABLE IF NOT EXISTS public.event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_code text NOT NULL UNIQUE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE RESTRICT,
  booking_type text NOT NULL DEFAULT 'individual'
    CHECK (booking_type IN ('individual', 'group')),
  primary_contact_name text NOT NULL,
  primary_contact_email text NOT NULL,
  primary_contact_phone text NOT NULL,
  organization text,
  job_title text,
  attendance_mode text NOT NULL DEFAULT 'in_person'
    CHECK (attendance_mode IN ('in_person', 'virtual')),
  participant_count integer NOT NULL DEFAULT 1 CHECK (participant_count >= 1),
  unit_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  currency text NOT NULL DEFAULT 'GHS',
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'partially_paid', 'refunded', 'waived', 'failed')),
  payment_provider text,
  payment_reference text,
  invoice_number text UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'cancelled', 'attended')),
  marketing_opt_in boolean NOT NULL DEFAULT true,
  sms_opt_in boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Keep events.registered_count consistent whenever registrations change
CREATE OR REPLACE FUNCTION private.sync_event_registered_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_event_id := OLD.event_id;
  ELSE
    v_event_id := NEW.event_id;
  END IF;

  UPDATE public.events e
  SET registered_count = COALESCE((
    SELECT SUM(er.participant_count)::integer
    FROM public.event_registrations er
    WHERE er.event_id = v_event_id
      AND er.status <> 'cancelled'
  ), 0)
  WHERE e.id = v_event_id;

  IF TG_OP = 'UPDATE' AND OLD.event_id IS DISTINCT FROM NEW.event_id THEN
    UPDATE public.events e
    SET registered_count = COALESCE((
      SELECT SUM(er.participant_count)::integer
      FROM public.event_registrations er
      WHERE er.event_id = OLD.event_id
        AND er.status <> 'cancelled'
    ), 0)
    WHERE e.id = OLD.event_id;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION private.sync_event_registered_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_event_registered_count ON public.event_registrations;
CREATE TRIGGER trg_sync_event_registered_count
  AFTER INSERT OR UPDATE OF status, participant_count, event_id OR DELETE
  ON public.event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_event_registered_count();

-- 10. registration_attendees
CREATE TABLE IF NOT EXISTS public.registration_attendees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL REFERENCES public.event_registrations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE RESTRICT,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  organization text,
  job_title text,
  dietary_requirements text,
  ticket_qr_code text NOT NULL UNIQUE,
  badge_printed boolean NOT NULL DEFAULT false,
  badge_printed_at timestamptz,
  checked_in boolean NOT NULL DEFAULT false,
  checked_in_at timestamptz,
  certificate_issued boolean NOT NULL DEFAULT false,
  certificate_code text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 11. attendance_logs
CREATE TABLE IF NOT EXISTS public.attendance_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  attendee_id uuid NOT NULL REFERENCES public.registration_attendees(id) ON DELETE CASCADE,
  session_label text NOT NULL DEFAULT 'Main Session',
  action text NOT NULL DEFAULT 'check_in'
    CHECK (action IN ('check_in', 'check_out')),
  method text NOT NULL DEFAULT 'qr_scan'
    CHECK (method IN ('qr_scan', 'manual')),
  scanned_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  notes text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION private.sync_attendee_check_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.action = 'check_in' THEN
    UPDATE public.registration_attendees
    SET checked_in = true,
        checked_in_at = COALESCE(checked_in_at, NEW.recorded_at)
    WHERE id = NEW.attendee_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_attendee_check_in() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_attendee_check_in ON public.attendance_logs;
CREATE TRIGGER trg_sync_attendee_check_in
  AFTER INSERT ON public.attendance_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_attendee_check_in();

-- 12. issued_certificates
CREATE TABLE IF NOT EXISTS public.issued_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_code text NOT NULL UNIQUE,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  program_id uuid REFERENCES public.academy_programs(id) ON DELETE SET NULL,
  attendee_id uuid REFERENCES public.registration_attendees(id) ON DELETE SET NULL,
  template_id uuid REFERENCES public.certificate_templates(id) ON DELETE SET NULL,
  recipient_name text NOT NULL,
  recipient_email text,
  organization text,
  program_title text NOT NULL,
  completion_date date NOT NULL,
  issue_date date NOT NULL DEFAULT current_date,
  status text NOT NULL DEFAULT 'valid'
    CHECK (status IN ('valid', 'revoked')),
  rendered_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION private.sync_certificate_issued()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.attendee_id IS NOT NULL THEN
    UPDATE public.registration_attendees
    SET certificate_issued = (NEW.status = 'valid'),
        certificate_code = CASE WHEN NEW.status = 'valid' THEN NEW.certificate_code ELSE certificate_code END
    WHERE id = NEW.attendee_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_certificate_issued() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_certificate_issued ON public.issued_certificates;
CREATE TRIGGER trg_sync_certificate_issued
  AFTER INSERT OR UPDATE OF status, certificate_code ON public.issued_certificates
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_certificate_issued();

-- ============================================================================
-- MODULAR PAYMENT & NOTIFICATION PROVIDERS
-- ============================================================================

-- 13. payment_providers
CREATE TABLE IF NOT EXISTS public.payment_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_key text NOT NULL UNIQUE
    CHECK (provider_key IN ('paystack', 'stripe', 'hubtel', 'flutterwave', 'bank_transfer')),
  display_name text NOT NULL,
  description text,
  supported_currencies jsonb NOT NULL DEFAULT '["GHS"]'::jsonb,
  supported_methods jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'sandbox'
    CHECK (mode IN ('sandbox', 'live')),
  public_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_tested_at timestamptz,
  last_test_status text,
  last_test_message text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 14. payment_transactions
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  provider_key text NOT NULL REFERENCES public.payment_providers(provider_key) ON DELETE RESTRICT,
  external_reference text,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'GHS',
  status text NOT NULL DEFAULT 'initiated'
    CHECK (status IN ('initiated', 'pending', 'succeeded', 'failed', 'refunded')),
  payer_email text,
  payer_name text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 15. notification_providers
CREATE TABLE IF NOT EXISTS public.notification_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  provider_key text NOT NULL UNIQUE,
  display_name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  public_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  sender_name text,
  sender_address_or_id text,
  last_tested_at timestamptz,
  last_test_status text,
  last_test_message text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- CRM, CAMPAIGNS & INTERACTIVE ADVERTISING ENGINE
-- ============================================================================

-- 16. contacts
CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text UNIQUE,
  phone text,
  organization text,
  job_title text,
  source text NOT NULL DEFAULT 'contact_form'
    CHECK (source IN ('event_registration', 'academy_inquiry', 'newsletter', 'manual_import', 'contact_form')),
  tags text[] NOT NULL DEFAULT '{}',
  events_attended_count integer NOT NULL DEFAULT 0 CHECK (events_attended_count >= 0),
  email_opt_in boolean NOT NULL DEFAULT true,
  sms_opt_in boolean NOT NULL DEFAULT true,
  last_engaged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 17. marketing_campaigns
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'sms', 'both')),
  subject text,
  body_template text NOT NULL,
  target_event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  target_tags text[] NOT NULL DEFAULT '{}',
  target_source text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'failed')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  recipient_count integer NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  delivered_count integer NOT NULL DEFAULT 0 CHECK (delivered_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 18. campaign_deliveries
CREATE TABLE IF NOT EXISTS public.campaign_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  recipient_address text NOT NULL,
  provider_key text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'delivered', 'failed', 'test')),
  provider_message_id text,
  error_message text,
  sent_at timestamptz NOT NULL DEFAULT now()
);

-- 19. ad_campaigns
CREATE TABLE IF NOT EXISTS public.ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  placement text NOT NULL
    CHECK (placement IN ('announcement_bar', 'hero_spotlight', 'slide_in_card', 'modal_offer', 'inline_banner')),
  headline text NOT NULL,
  subheadline text,
  body text,
  badge_text text,
  cta_label text,
  cta_url text,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  image_url text,
  theme_variant text NOT NULL DEFAULT 'emerald'
    CHECK (theme_variant IN ('emerald', 'gold', 'slate', 'urgent')),
  countdown_end timestamptz,
  target_pages text[] NOT NULL DEFAULT ARRAY['*'],
  priority integer NOT NULL DEFAULT 10,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  impressions_count integer NOT NULL DEFAULT 0 CHECK (impressions_count >= 0),
  clicks_count integer NOT NULL DEFAULT 0 CHECK (clicks_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- NEWS, MEDIA GALLERY, CAREERS, INQUIRIES & AUDIT TRAIL
-- ============================================================================

-- 20. news_articles
CREATE TABLE IF NOT EXISTS public.news_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  excerpt text,
  body text,
  category text NOT NULL DEFAULT 'Insights',
  author_name text,
  author_role text,
  cover_image_url text,
  cover_image_alt text,
  tags text[] NOT NULL DEFAULT '{}',
  is_featured boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  seo_title text,
  seo_description text,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(category, '') || ' ' || coalesce(excerpt, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(body, '') || ' ' || coalesce(author_name, '')), 'C')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 21. gallery_albums
CREATE TABLE IF NOT EXISTS public.gallery_albums (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text,
  event_date date,
  location text,
  category text NOT NULL DEFAULT 'Events',
  cover_image_url text,
  is_published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 22. gallery_media
CREATE TABLE IF NOT EXISTS public.gallery_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  album_id uuid NOT NULL REFERENCES public.gallery_albums(id) ON DELETE CASCADE,
  title text,
  caption text,
  image_url text NOT NULL,
  alt_text text,
  tags text[] NOT NULL DEFAULT '{}',
  is_featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 23. career_openings
CREATE TABLE IF NOT EXISTS public.career_openings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  department text,
  location text,
  employment_type text NOT NULL DEFAULT 'Full-time',
  summary text,
  description text,
  requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
  deadline date,
  is_published boolean NOT NULL DEFAULT true,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(department, '') || ' ' || coalesce(location, '') || ' ' || coalesce(employment_type, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(summary, '') || ' ' || coalesce(description, '')), 'C')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 24. career_applications
CREATE TABLE IF NOT EXISTS public.career_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id uuid NOT NULL REFERENCES public.career_openings(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  linkedin_url text,
  portfolio_url text,
  cover_letter text,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'reviewing', 'shortlisted', 'rejected', 'hired')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 25. inquiries
CREATE TABLE IF NOT EXISTS public.inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_type text NOT NULL DEFAULT 'general'
    CHECK (inquiry_type IN ('general', 'academy_training', 'esg_advisory', 'assurance', 'event_sponsorship', 'callback')),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  organization text,
  subject text,
  message text NOT NULL,
  source_page text,
  ad_campaign_id uuid REFERENCES public.ad_campaigns(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'in_progress', 'resolved', 'archived')),
  assigned_to uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 26. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  summary text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- UPDATED_AT TRIGGERS (Idempotent)
-- ============================================================================

DO $$
DECLARE
  tbl text;
  tables_with_updated_at text[] := ARRAY[
    'user_profiles',
    'site_settings',
    'cms_sections',
    'services',
    'academy_programs',
    'badge_templates',
    'certificate_templates',
    'events',
    'event_registrations',
    'payment_providers',
    'notification_providers',
    'contacts',
    'marketing_campaigns',
    'ad_campaigns',
    'news_articles',
    'career_openings',
    'inquiries'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables_with_updated_at LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

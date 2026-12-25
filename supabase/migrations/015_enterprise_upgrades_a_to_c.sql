-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 015: Enterprise Upgrades A–C + Finance Payment Challenges,
--                Refund Policy, Multi-Day Attendance, Revenue & Engagement,
--                Normalized Team Directory, Scheduled Job Ledger & Storage Hygiene
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: 100% safe to re-run (--force) without duplicates or data loss.
-- ============================================================================

-- ============================================================================
-- 0. ENSURE CANONICAL FINANCE VIEW PERMISSION EXISTS IN ROLE MATRIX
-- ============================================================================

INSERT INTO public.role_permissions (role, permission, description)
VALUES
  ('super_admin', 'finance.view', 'View registrations, invoices, payment ledger, credit notes, and payment challenges'),
  ('admin', 'finance.view', 'View registrations, invoices, payment ledger, credit notes, and payment challenges'),
  ('finance_officer', 'finance.view', 'View registrations, invoices, payment ledger, credit notes, and payment challenges'),
  ('viewer', 'finance.view', 'View payment ledger, invoices, and finance reports read-only')
ON CONFLICT (role, permission) DO NOTHING;

-- ============================================================================
-- 1. EXTEND public.site_settings & public.invoices FOR ENTERPRISE A–C
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS org_tin text,
  ADD COLUMN IF NOT EXISTS tax_config jsonb NOT NULL DEFAULT '{"enabled":false,"vat_rate":15,"nhil_rate":2.5,"getfund_rate":2.5,"covid_levy_rate":1,"tax_inclusive":false,"label":"Ghana GRA VAT & Statutory Levies"}'::jsonb,
  ADD COLUMN IF NOT EXISTS fx_usd_rate numeric(10,4) NOT NULL DEFAULT 15.0000,
  ADD COLUMN IF NOT EXISTS company_profile_pdf_url text,
  ADD COLUMN IF NOT EXISTS mfa_required_roles text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS refund_policy_config jsonb NOT NULL DEFAULT '{"full_refund_days_before":14,"partial_refund_days_before":7,"partial_refund_percent":50,"allow_delegate_substitution":true,"allow_credit_transfer_months":12,"deducted_not_reflected_sla_hours":48,"refund_processing_business_days":"5–10 business days","policy_summary":"Full refund (100%) for written cancellations 14+ calendar days prior to event start; 50% refund for cancellations 7–13 days prior; within 7 days delegates may substitute a colleague at no cost or transfer 100% credit to any TSL Academy cohort within 12 months. Payments deducted by MoMo, card, or bank transfer that do not reflect automatically are investigated and reconciled within 24–48 business hours upon submission of a Payment Challenge reference; approved refunds settle within 5–10 business days via the original payment rail.","dispute_contact_email":"info@tslsustainability.com","dispute_contact_phone":"+233 244 641 447"}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'site_settings'
      AND c.conname = 'site_settings_fx_usd_rate_positive_check'
  ) THEN
    ALTER TABLE public.site_settings
      ADD CONSTRAINT site_settings_fx_usd_rate_positive_check
      CHECK (fx_usd_rate > 0);
  END IF;
END $$;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS tax_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ============================================================================
-- 2. MULTI-DAY SESSION ATTENDANCE COMPOSITE INDEX
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_attendance_logs_attendee_session_action
  ON public.attendance_logs (attendee_id, session_label, action, recorded_at DESC);

-- ============================================================================
-- 3. FINANCE TABLES: invoice_payments, credit_notes, payment_challenges,
--                    payment_webhook_events
-- ============================================================================

-- 3a. Partial / Installment Payment Ledger (public.invoice_payments)
CREATE TABLE IF NOT EXISTS public.invoice_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'GHS',
  payment_method text NOT NULL DEFAULT 'bank_transfer',
  reference text,
  received_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice_id
  ON public.invoice_payments (invoice_id, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_registration_id
  ON public.invoice_payments (registration_id);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_recorded_by
  ON public.invoice_payments (recorded_by);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_received_at
  ON public.invoice_payments (received_at DESC);

REVOKE ALL ON TABLE public.invoice_payments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invoice_payments TO authenticated, service_role;

ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS invoice_payments_staff_select ON public.invoice_payments;
CREATE POLICY invoice_payments_staff_select
  ON public.invoice_payments
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.view'))
  );

DROP POLICY IF EXISTS invoice_payments_staff_insert ON public.invoice_payments;
CREATE POLICY invoice_payments_staff_insert
  ON public.invoice_payments
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.has_permission('finance.manage')));

DROP POLICY IF EXISTS invoice_payments_staff_update ON public.invoice_payments;
CREATE POLICY invoice_payments_staff_update
  ON public.invoice_payments
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_permission('finance.manage')))
  WITH CHECK ((SELECT private.has_permission('finance.manage')));

DROP POLICY IF EXISTS invoice_payments_staff_delete ON public.invoice_payments;
CREATE POLICY invoice_payments_staff_delete
  ON public.invoice_payments
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_permission('finance.manage')));

-- 3b. Official Credit Notes & Refunds (CN-TSL-YYYY-NNNN)
CREATE SEQUENCE IF NOT EXISTS public.tsl_credit_note_seq
  START WITH 1001
  INCREMENT BY 1
  MINVALUE 1;

CREATE OR REPLACE FUNCTION public.generate_credit_note_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := nextval('public.tsl_credit_note_seq');
  v_year := to_char(now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'CN-TSL-' || v_year || '-' || lpad(v_seq::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_credit_note_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_credit_note_number() TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE DEFAULT public.generate_credit_note_number(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'GHS',
  reason text NOT NULL,
  policy_tier text NOT NULL DEFAULT 'full_refund'
    CHECK (policy_tier IN (
      'full_refund',
      'partial_refund',
      'duplicate_charge',
      'deducted_not_reflected',
      'event_cancelled',
      'goodwill',
      'other'
    )),
  refund_method text NOT NULL DEFAULT 'bank_transfer',
  gateway_refund_ref text,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('draft', 'issued', 'refunded', 'void')),
  issued_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  refunded_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_credit_notes_invoice_id
  ON public.credit_notes (invoice_id);

CREATE INDEX IF NOT EXISTS idx_credit_notes_registration_id
  ON public.credit_notes (registration_id);

CREATE INDEX IF NOT EXISTS idx_credit_notes_issued_by
  ON public.credit_notes (issued_by);

CREATE INDEX IF NOT EXISTS idx_credit_notes_status_issued_at
  ON public.credit_notes (status, issued_at DESC);

DROP TRIGGER IF EXISTS trg_credit_notes_updated_at ON public.credit_notes;
CREATE TRIGGER trg_credit_notes_updated_at
  BEFORE UPDATE ON public.credit_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.credit_notes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.credit_notes TO authenticated, service_role;

ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS credit_notes_staff_select ON public.credit_notes;
CREATE POLICY credit_notes_staff_select
  ON public.credit_notes
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('finance.manage'))
  );

DROP POLICY IF EXISTS credit_notes_staff_insert ON public.credit_notes;
CREATE POLICY credit_notes_staff_insert
  ON public.credit_notes
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.has_permission('finance.manage')));

DROP POLICY IF EXISTS credit_notes_staff_update ON public.credit_notes;
CREATE POLICY credit_notes_staff_update
  ON public.credit_notes
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_permission('finance.manage')))
  WITH CHECK ((SELECT private.has_permission('finance.manage')));

DROP POLICY IF EXISTS credit_notes_staff_delete ON public.credit_notes;
CREATE POLICY credit_notes_staff_delete
  ON public.credit_notes
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_permission('finance.manage')));

-- 3c. Payment Challenges & Reconciliation Disputes (PC-TSL-YYYY-NNNN)
CREATE SEQUENCE IF NOT EXISTS public.tsl_payment_challenge_seq
  START WITH 1001
  INCREMENT BY 1
  MINVALUE 1;

CREATE OR REPLACE FUNCTION public.generate_payment_challenge_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := nextval('public.tsl_payment_challenge_seq');
  v_year := to_char(now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'PC-TSL-' || v_year || '-' || lpad(v_seq::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_payment_challenge_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_payment_challenge_number() TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.payment_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number text NOT NULL UNIQUE DEFAULT public.generate_payment_challenge_number(),
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  challenge_type text NOT NULL
    CHECK (challenge_type IN (
      'deducted_not_reflected',
      'duplicate_charge',
      'refund_request',
      'partial_mismatch',
      'wrong_amount',
      'bank_transfer_uncredited',
      'chargeback_dispute',
      'other'
    )),
  reporter_name text NOT NULL,
  reporter_email text NOT NULL,
  reporter_phone text,
  registration_code text,
  payment_provider text,
  transaction_reference text,
  amount_claimed numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount_claimed >= 0),
  currency text NOT NULL DEFAULT 'GHS',
  deducted_at timestamptz,
  description text NOT NULL,
  evidence_url text,
  policy_acknowledged boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN (
      'open',
      'investigating',
      'awaiting_gateway',
      'approved_for_refund',
      'reconciled_paid',
      'refunded',
      'rejected',
      'closed'
    )),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('normal', 'high', 'urgent')),
  resolution_notes text,
  credit_note_id uuid REFERENCES public.credit_notes(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_challenges_registration_id
  ON public.payment_challenges (registration_id);

CREATE INDEX IF NOT EXISTS idx_payment_challenges_invoice_id
  ON public.payment_challenges (invoice_id);

CREATE INDEX IF NOT EXISTS idx_payment_challenges_event_id
  ON public.payment_challenges (event_id);

CREATE INDEX IF NOT EXISTS idx_payment_challenges_credit_note_id
  ON public.payment_challenges (credit_note_id);

CREATE INDEX IF NOT EXISTS idx_payment_challenges_assigned_to
  ON public.payment_challenges (assigned_to);

CREATE INDEX IF NOT EXISTS idx_payment_challenges_status_created_at
  ON public.payment_challenges (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_challenges_reporter_email_lower
  ON public.payment_challenges (lower(reporter_email));

CREATE INDEX IF NOT EXISTS idx_payment_challenges_transaction_reference
  ON public.payment_challenges (transaction_reference)
  WHERE transaction_reference IS NOT NULL;

DROP TRIGGER IF EXISTS trg_payment_challenges_updated_at ON public.payment_challenges;
CREATE TRIGGER trg_payment_challenges_updated_at
  BEFORE UPDATE ON public.payment_challenges
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.payment_challenges FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_challenges TO authenticated, service_role;

ALTER TABLE public.payment_challenges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_challenges_staff_select ON public.payment_challenges;
CREATE POLICY payment_challenges_staff_select
  ON public.payment_challenges
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('inquiries.view'))
  );

DROP POLICY IF EXISTS payment_challenges_staff_insert ON public.payment_challenges;
CREATE POLICY payment_challenges_staff_insert
  ON public.payment_challenges
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS payment_challenges_staff_update ON public.payment_challenges;
CREATE POLICY payment_challenges_staff_update
  ON public.payment_challenges
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.manage'))
  )
  WITH CHECK (
    (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS payment_challenges_staff_delete ON public.payment_challenges;
CREATE POLICY payment_challenges_staff_delete
  ON public.payment_challenges
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_permission('finance.manage')));

-- 3d. Immutable Multi-Gateway Webhook Idempotency Ledger (public.payment_webhook_events)
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  external_event_id text,
  event_type text NOT NULL,
  reference text,
  signature_valid boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_webhook_events_provider_external_id
  ON public.payment_webhook_events (provider, external_event_id)
  WHERE external_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_reference
  ON public.payment_webhook_events (reference)
  WHERE reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_status_created_at
  ON public.payment_webhook_events (status, created_at DESC);

REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.payment_webhook_events TO authenticated;
GRANT ALL ON TABLE public.payment_webhook_events TO service_role;

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_webhook_events_staff_select ON public.payment_webhook_events;
CREATE POLICY payment_webhook_events_staff_select
  ON public.payment_webhook_events
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('audit.view'))
    OR (SELECT private.has_permission('settings.view'))
  );

-- ============================================================================
-- 4. EVENTS REVENUE & ENGAGEMENT TABLES:
--    event_waitlist, promo_codes, event_feedback_surveys + event/reg columns
-- ============================================================================

-- 4a. Sold-Out Event Waitlist (public.event_waitlist)
CREATE TABLE IF NOT EXISTS public.event_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  organization text,
  seats_requested integer NOT NULL DEFAULT 1 CHECK (seats_requested > 0),
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'promoted', 'registered', 'expired', 'cancelled')),
  promoted_at timestamptz,
  expires_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_waitlist_event_id
  ON public.event_waitlist (event_id);

CREATE INDEX IF NOT EXISTS idx_event_waitlist_event_status_created
  ON public.event_waitlist (event_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_event_waitlist_email_lower
  ON public.event_waitlist (lower(email));

REVOKE ALL ON TABLE public.event_waitlist FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.event_waitlist TO authenticated, service_role;

ALTER TABLE public.event_waitlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_waitlist_staff_select ON public.event_waitlist;
CREATE POLICY event_waitlist_staff_select
  ON public.event_waitlist
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS event_waitlist_staff_insert ON public.event_waitlist;
CREATE POLICY event_waitlist_staff_insert
  ON public.event_waitlist
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS event_waitlist_staff_update ON public.event_waitlist;
CREATE POLICY event_waitlist_staff_update
  ON public.event_waitlist
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_permission('events.manage')))
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS event_waitlist_staff_delete ON public.event_waitlist;
CREATE POLICY event_waitlist_staff_delete
  ON public.event_waitlist
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_permission('events.manage')));

-- 4b. Partner & Institutional Promo / Voucher Codes (public.promo_codes)
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text,
  discount_type text NOT NULL DEFAULT 'percent'
    CHECK (discount_type IN ('percent', 'fixed')),
  discount_value numeric(12,2) NOT NULL CHECK (discount_value > 0),
  event_id uuid REFERENCES public.events(id) ON DELETE CASCADE,
  partner_id uuid REFERENCES public.partners_sponsors(id) ON DELETE SET NULL,
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  uses_count integer NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  min_delegates integer NOT NULL DEFAULT 1 CHECK (min_delegates >= 1),
  valid_from timestamptz,
  valid_until timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT promo_codes_percent_max_check CHECK (discount_type <> 'percent' OR discount_value <= 100)
);

CREATE INDEX IF NOT EXISTS idx_promo_codes_event_id
  ON public.promo_codes (event_id);

CREATE INDEX IF NOT EXISTS idx_promo_codes_partner_id
  ON public.promo_codes (partner_id);

CREATE INDEX IF NOT EXISTS idx_promo_codes_created_by
  ON public.promo_codes (created_by);

CREATE INDEX IF NOT EXISTS idx_promo_codes_upper_code
  ON public.promo_codes (upper(code));

DROP TRIGGER IF EXISTS trg_promo_codes_updated_at ON public.promo_codes;
CREATE TRIGGER trg_promo_codes_updated_at
  BEFORE UPDATE ON public.promo_codes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.promo_codes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.promo_codes TO authenticated, service_role;

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS promo_codes_staff_select ON public.promo_codes;
CREATE POLICY promo_codes_staff_select
  ON public.promo_codes
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('marketing.view'))
  );

DROP POLICY IF EXISTS promo_codes_staff_insert ON public.promo_codes;
CREATE POLICY promo_codes_staff_insert
  ON public.promo_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.manage'))
  );

DROP POLICY IF EXISTS promo_codes_staff_update ON public.promo_codes;
CREATE POLICY promo_codes_staff_update
  ON public.promo_codes
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.manage'))
  )
  WITH CHECK (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.manage'))
  );

DROP POLICY IF EXISTS promo_codes_staff_delete ON public.promo_codes;
CREATE POLICY promo_codes_staff_delete
  ON public.promo_codes
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('finance.manage'))
  );

-- 4c. Extend event_registrations & events for promo codes & feedback gating
ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS promo_code text,
  ADD COLUMN IF NOT EXISTS promo_discount_amount numeric(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS require_feedback_for_certificate boolean NOT NULL DEFAULT false;

-- 4d. Post-Event Feedback & NPS Surveys (public.event_feedback_surveys)
CREATE TABLE IF NOT EXISTS public.event_feedback_surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  attendee_id uuid REFERENCES public.registration_attendees(id) ON DELETE SET NULL,
  respondent_name text NOT NULL,
  respondent_email text NOT NULL,
  nps_score integer NOT NULL CHECK (nps_score BETWEEN 0 AND 10),
  content_rating integer NOT NULL CHECK (content_rating BETWEEN 1 AND 5),
  facilitator_rating integer NOT NULL CHECK (facilitator_rating BETWEEN 1 AND 5),
  logistics_rating integer NOT NULL CHECK (logistics_rating BETWEEN 1 AND 5),
  key_takeaways text,
  improvement_suggestions text,
  allow_testimonial_quote boolean NOT NULL DEFAULT false,
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_feedback_surveys_event_id
  ON public.event_feedback_surveys (event_id);

CREATE INDEX IF NOT EXISTS idx_event_feedback_surveys_registration_id
  ON public.event_feedback_surveys (registration_id);

CREATE INDEX IF NOT EXISTS idx_event_feedback_surveys_attendee_id
  ON public.event_feedback_surveys (attendee_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_event_feedback_surveys_event_email_unique
  ON public.event_feedback_surveys (event_id, lower(respondent_email));

REVOKE ALL ON TABLE public.event_feedback_surveys FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.event_feedback_surveys TO authenticated, service_role;

ALTER TABLE public.event_feedback_surveys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_feedback_surveys_staff_select ON public.event_feedback_surveys;
CREATE POLICY event_feedback_surveys_staff_select
  ON public.event_feedback_surveys
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('certificates.manage'))
    OR (SELECT private.has_permission('marketing.view'))
  );

DROP POLICY IF EXISTS event_feedback_surveys_staff_insert ON public.event_feedback_surveys;
CREATE POLICY event_feedback_surveys_staff_insert
  ON public.event_feedback_surveys
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS event_feedback_surveys_staff_update ON public.event_feedback_surveys;
CREATE POLICY event_feedback_surveys_staff_update
  ON public.event_feedback_surveys
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_permission('events.manage')))
  WITH CHECK ((SELECT private.has_permission('events.manage')));

DROP POLICY IF EXISTS event_feedback_surveys_staff_delete ON public.event_feedback_surveys;
CREATE POLICY event_feedback_surveys_staff_delete
  ON public.event_feedback_surveys
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_permission('events.manage')));

-- ============================================================================
-- 5. NORMALIZED TEAM DIRECTORY, SCHEDULED NOTIFICATION LEDGER & RESUME CURSOR
-- ============================================================================

-- 5a. Normalized public.team_members (Realtime CMS-Managed Leadership & Faculty)
CREATE TABLE IF NOT EXISTS public.team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  slug text NOT NULL UNIQUE,
  role_title text NOT NULL,
  department text,
  bio text,
  photo_url text,
  email text,
  linkedin_url text,
  credentials text,
  is_executive boolean NOT NULL DEFAULT true,
  is_faculty boolean NOT NULL DEFAULT false,
  is_signatory boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 10,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_team_members_published_order
  ON public.team_members (is_published, display_order, full_name);

DROP TRIGGER IF EXISTS trg_team_members_updated_at ON public.team_members;
CREATE TRIGGER trg_team_members_updated_at
  BEFORE UPDATE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.team_members FROM PUBLIC;
GRANT SELECT ON TABLE public.team_members TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_members TO authenticated, service_role;

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS team_members_public_select ON public.team_members;
CREATE POLICY team_members_public_select
  ON public.team_members
  FOR SELECT
  TO anon
  USING (is_published = true);

DROP POLICY IF EXISTS team_members_authenticated_select ON public.team_members;
CREATE POLICY team_members_authenticated_select
  ON public.team_members
  FOR SELECT
  TO authenticated
  USING (
    is_published = true
    OR (SELECT private.has_permission('cms.view'))
    OR (SELECT private.has_permission('cms.edit'))
  );

DROP POLICY IF EXISTS team_members_staff_insert ON public.team_members;
CREATE POLICY team_members_staff_insert
  ON public.team_members
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.has_permission('cms.edit')));

DROP POLICY IF EXISTS team_members_staff_update ON public.team_members;
CREATE POLICY team_members_staff_update
  ON public.team_members
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_permission('cms.edit')))
  WITH CHECK ((SELECT private.has_permission('cms.edit')));

DROP POLICY IF EXISTS team_members_staff_delete ON public.team_members;
CREATE POLICY team_members_staff_delete
  ON public.team_members
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_permission('cms.edit')));

-- Publish public.team_members to Supabase Realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'team_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.team_members;
  END IF;
END $$;

-- Idempotently seed the EXACT 8 official profile members from about/team
-- (preserving staff-uploaded photo_url, email, linkedin_url & credentials on re-runs)
INSERT INTO public.team_members (
  full_name,
  slug,
  role_title,
  department,
  bio,
  photo_url,
  email,
  linkedin_url,
  credentials,
  is_executive,
  is_faculty,
  is_signatory,
  display_order,
  is_published
)
VALUES
  (
    'Dr. Ing. Shelter Lotsu',
    'dr-ing-shelter-lotsu',
    'Founder & CEO, TSL Sustainability Ltd.',
    'Executive Leadership',
    'Founder and Chief Executive Officer of TSL Sustainability Ltd. Leads the firm''s pan-African ESG consulting practice, corporate capacity building through TSL Academy, and strategic partnerships blending global sustainability standards with indigenous insights.',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp',
    NULL,
    NULL,
    'Founder & Lead ISSB Faculty',
    true,
    true,
    true,
    10,
    true
  ),
  (
    'Mr. Henry Lotsu',
    'mr-henry-lotsu',
    'Chief Financial Officer',
    'Executive Leadership',
    'Leads financial stewardship, treasury governance, commercial controls, and institutional financial planning across TSL Sustainability''s advisory mandates, executive training programmes, and strategic partnerships.',
    NULL,
    NULL,
    NULL,
    'Treasury & Financial Governance',
    true,
    false,
    false,
    20,
    true
  ),
  (
    'Mr. Dyson Jumpah',
    'mr-dyson-jumpah',
    'Chief Compliance Officer',
    'Executive Leadership',
    'Oversees regulatory compliance, governance integrity frameworks, ethical standards, and institutional risk alignment across TSL Sustainability''s operations and client engagements.',
    NULL,
    NULL,
    NULL,
    'Regulatory Compliance & Governance',
    true,
    false,
    false,
    30,
    true
  ),
  (
    'Dr. Alemu H. Girmisso',
    'dr-alemu-h-girmisso',
    '(Fractional) Chief Operating Officer',
    'Executive Leadership',
    'Guides operational strategy, delivery governance, and cross-functional execution across TSL Sustainability''s consulting mandates, learning platforms, and pan-African sustainability initiatives.',
    NULL,
    NULL,
    NULL,
    'Operations & Strategy',
    true,
    true,
    false,
    40,
    true
  ),
  (
    'Mr. Paul K. Ocran',
    'mr-paul-k-ocran',
    'ESG Specialist',
    'ESG Advisory & Practice',
    'Advises corporate and institutional clients on ESG strategy design, sustainability reporting diagnostics, environmental and social performance assessments, and stakeholder alignment.',
    NULL,
    NULL,
    NULL,
    'ESG Strategy & Diagnostics',
    false,
    true,
    false,
    50,
    true
  ),
  (
    'Mr. Emmanuel Zinsu',
    'mr-emmanuel-zinsu',
    'ESG & Sustainability Expert',
    'ESG Advisory & Practice',
    'Provides specialist ESG and sustainability advisory across corporate climate disclosure readiness, environmental management, and sustainable business transformation engagements.',
    NULL,
    NULL,
    NULL,
    'Climate Disclosure & Environmental Management',
    false,
    true,
    false,
    60,
    true
  ),
  (
    'Angel Mgawe',
    'angel-mgawe',
    'ESG & Sustainability Expert',
    'ESG Advisory & Practice',
    'Delivers technical ESG and sustainability guidance supporting organizations in embedding environmental, social, and governance discipline into corporate strategy, reporting, and operations.',
    NULL,
    NULL,
    NULL,
    'ESG & Sustainability Advisory',
    false,
    true,
    false,
    70,
    true
  ),
  (
    'Ms. Abiba Umar',
    'ms-abiba-umar',
    'Executive Assistant',
    'Executive Office & Academy Coordination',
    'Coordinates executive office operations, advisory correspondence, TSL Academy workshop nominations, and stakeholder scheduling from TSL Sustainability''s Accra office.',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/abiba.webp',
    'u.abiba@tslsustainability.com',
    NULL,
    'TSL Academy Coordination Desk',
    false,
    false,
    true,
    80,
    true
  )
ON CONFLICT (slug) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  role_title = EXCLUDED.role_title,
  department = COALESCE(NULLIF(btrim(public.team_members.department), ''), EXCLUDED.department),
  bio = COALESCE(NULLIF(btrim(public.team_members.bio), ''), EXCLUDED.bio),
  photo_url = COALESCE(NULLIF(btrim(public.team_members.photo_url), ''), EXCLUDED.photo_url),
  email = COALESCE(NULLIF(btrim(public.team_members.email), ''), EXCLUDED.email),
  credentials = COALESCE(NULLIF(btrim(public.team_members.credentials), ''), EXCLUDED.credentials),
  display_order = EXCLUDED.display_order;

-- 5b. Scheduled Notification & Cron Job Idempotency Ledger
CREATE TABLE IF NOT EXISTS public.scheduled_notification_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_key text NOT NULL UNIQUE,
  job_type text NOT NULL,
  entity_id uuid,
  status text NOT NULL DEFAULT 'sent',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  executed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_notification_runs_job_type_executed
  ON public.scheduled_notification_runs (job_type, executed_at DESC);

CREATE INDEX IF NOT EXISTS idx_scheduled_notification_runs_entity_id
  ON public.scheduled_notification_runs (entity_id)
  WHERE entity_id IS NOT NULL;

REVOKE ALL ON TABLE public.scheduled_notification_runs FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.scheduled_notification_runs TO authenticated;
GRANT ALL ON TABLE public.scheduled_notification_runs TO service_role;

ALTER TABLE public.scheduled_notification_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scheduled_notification_runs_staff_select ON public.scheduled_notification_runs;
CREATE POLICY scheduled_notification_runs_staff_select
  ON public.scheduled_notification_runs
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('settings.view'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('marketing.view'))
    OR (SELECT private.has_permission('audit.view'))
  );

-- 5c. Chunked Marketing Campaign Resume Cursor
ALTER TABLE public.marketing_campaigns
  ADD COLUMN IF NOT EXISTS resume_cursor text;

-- ============================================================================
-- 6. UPGRADED STORAGE REFERENCE CHECKER & ORPHANED OBJECT AUDIT RPCs
-- ============================================================================

-- 6a. Replace public.check_media_references(p_urls text[]) across all 15 media-bearing tables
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
  -- 1. Global Site Settings (logos, company profile PDF & default OpenGraph card)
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

  -- 9. Certificate Templates (incl. background_image_url)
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
    ON split_part(split_part(COALESCE(up.avatar_url, ''), '?', 1), '#', 1) = tu.norm_url

  UNION ALL

  -- 13. Partners, Clients & Sponsors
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
    ON split_part(split_part(COALESCE(pc.evidence_url, ''), '?', 1), '#', 1) = tu.norm_url;
END;
$$;

REVOKE ALL ON FUNCTION public.check_media_references(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_media_references(text[]) TO authenticated, service_role;

-- 6b. Storage Hygiene & Orphan Detection RPC (public.admin_find_orphaned_storage_objects)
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

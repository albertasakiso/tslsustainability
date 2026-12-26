-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 023: Official Payment Receipts Registry (public.payment_receipts),
--                Real-Time Admin Notification Feed (public.admin_notifications),
--                Auto-Notification Triggers, Live Backfill & Full Operational
--                Supabase Realtime Publication
-- Target: PostgreSQL 17 (Supabase) — 100% Idempotent
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Official Payment Receipts Registry (public.payment_receipts)
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.payment_receipt_seq
  START WITH 100001
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

CREATE OR REPLACE FUNCTION public.generate_payment_receipt_number()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  SELECT 'TSL-RCP-' || pg_catalog.to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD')
         || '-' || pg_catalog.lpad(pg_catalog.nextval('public.payment_receipt_seq')::text, 6, '0');
$$;

REVOKE ALL ON FUNCTION public.generate_payment_receipt_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_payment_receipt_number() TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text UNIQUE NOT NULL,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  invoice_payment_id uuid REFERENCES public.invoice_payments(id) ON DELETE SET NULL,
  receipt_source text NOT NULL DEFAULT 'gateway'
    CHECK (receipt_source IN ('gateway', 'bank_transfer', 'mobile_money', 'manual_support', 'cash', 'cheque', 'waived')),
  payer_name text NOT NULL,
  payer_email text,
  payer_phone text,
  payer_organization text,
  payer_tin text,
  currency text NOT NULL DEFAULT 'GHS',
  amount_paid numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  tax_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  tax_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  payment_method text NOT NULL DEFAULT 'paystack',
  gateway_provider text,
  gateway_reference text,
  payment_date timestamptz NOT NULL DEFAULT now(),
  issued_at timestamptz NOT NULL DEFAULT now(),
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_by_name text,
  support_reason text,
  reprint_count integer NOT NULL DEFAULT 0 CHECK (reprint_count >= 0),
  last_downloaded_at timestamptz,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'void')),
  void_reason text,
  voided_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Auto-generate TSL-RCP-YYYYMMDD-XXXXXX when receipt_number is NULL or blank
CREATE OR REPLACE FUNCTION private.payment_receipts_assign_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.receipt_number IS NULL OR pg_catalog.btrim(NEW.receipt_number) = '' THEN
    NEW.receipt_number := public.generate_payment_receipt_number();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.payment_receipts_assign_number() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_payment_receipts_assign_number ON public.payment_receipts;
CREATE TRIGGER trg_payment_receipts_assign_number
  BEFORE INSERT ON public.payment_receipts
  FOR EACH ROW
  EXECUTE FUNCTION private.payment_receipts_assign_number();

DROP TRIGGER IF EXISTS trg_payment_receipts_updated_at ON public.payment_receipts;
CREATE TRIGGER trg_payment_receipts_updated_at
  BEFORE UPDATE ON public.payment_receipts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Indexes (100% FK coverage + fast lookup by gateway reference, email, status)
CREATE INDEX IF NOT EXISTS idx_payment_receipts_registration_id
  ON public.payment_receipts (registration_id)
  WHERE registration_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_receipts_invoice_id
  ON public.payment_receipts (invoice_id)
  WHERE invoice_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_receipts_event_id
  ON public.payment_receipts (event_id)
  WHERE event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_receipts_invoice_payment_id
  ON public.payment_receipts (invoice_payment_id)
  WHERE invoice_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_receipts_issued_by
  ON public.payment_receipts (issued_by)
  WHERE issued_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_receipts_gateway_reference
  ON public.payment_receipts (gateway_reference)
  WHERE gateway_reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_receipts_payer_email_lower
  ON public.payment_receipts (lower(payer_email))
  WHERE payer_email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_receipts_status_issued_at
  ON public.payment_receipts (status, issued_at DESC);

-- RLS & Least-Privilege Grants (ZERO anon direct access)
ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.payment_receipts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_receipts TO authenticated, service_role;

DROP POLICY IF EXISTS payment_receipts_staff_select ON public.payment_receipts;
CREATE POLICY payment_receipts_staff_select
  ON public.payment_receipts
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
  );

DROP POLICY IF EXISTS payment_receipts_staff_insert ON public.payment_receipts;
CREATE POLICY payment_receipts_staff_insert
  ON public.payment_receipts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
  );

DROP POLICY IF EXISTS payment_receipts_staff_update ON public.payment_receipts;
CREATE POLICY payment_receipts_staff_update
  ON public.payment_receipts
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
  )
  WITH CHECK (
    (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_any_role(ARRAY['super_admin', 'admin']))
  );

DROP POLICY IF EXISTS payment_receipts_staff_delete ON public.payment_receipts;
CREATE POLICY payment_receipts_staff_delete
  ON public.payment_receipts
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin'])));

-- ----------------------------------------------------------------------------
-- 2. Real-Time Operational Notification Feed (public.admin_notifications)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL
    CHECK (category IN ('registration', 'payment', 'dispute', 'inquiry', 'career', 'attendance', 'receipt', 'compliance', 'system')),
  severity text NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'success', 'warning', 'urgent')),
  title text NOT NULL,
  body text NOT NULL,
  target_route text NOT NULL DEFAULT '/admin',
  entity_type text,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  read_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes (100% FK coverage + unread/category feed sorting + entity lookup)
CREATE INDEX IF NOT EXISTS idx_admin_notifications_is_read_created_at
  ON public.admin_notifications (is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_category_created_at
  ON public.admin_notifications (category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_read_by
  ON public.admin_notifications (read_by)
  WHERE read_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_admin_notifications_entity
  ON public.admin_notifications (entity_type, entity_id)
  WHERE entity_id IS NOT NULL;

-- RLS & Least-Privilege Grants (Active staff SELECT/UPDATE only; ZERO anon access)
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_notifications FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON TABLE public.admin_notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_notifications TO service_role;

DROP POLICY IF EXISTS admin_notifications_staff_select ON public.admin_notifications;
CREATE POLICY admin_notifications_staff_select
  ON public.admin_notifications
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_any_role(ARRAY[
      'super_admin',
      'admin',
      'content_manager',
      'event_coordinator',
      'finance_officer',
      'marketing_officer',
      'viewer'
    ]))
  );

DROP POLICY IF EXISTS admin_notifications_staff_update ON public.admin_notifications;
CREATE POLICY admin_notifications_staff_update
  ON public.admin_notifications
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_any_role(ARRAY[
      'super_admin',
      'admin',
      'content_manager',
      'event_coordinator',
      'finance_officer',
      'marketing_officer',
      'viewer'
    ]))
  )
  WITH CHECK (
    (SELECT private.has_any_role(ARRAY[
      'super_admin',
      'admin',
      'content_manager',
      'event_coordinator',
      'finance_officer',
      'marketing_officer',
      'viewer'
    ]))
  );

-- ----------------------------------------------------------------------------
-- 3. Idempotent Live Backfill of Official Receipts for Existing Paid/Waived
--    Event Registrations (runs before notification triggers to avoid noise)
-- ----------------------------------------------------------------------------
INSERT INTO public.payment_receipts (
  receipt_number,
  invoice_id,
  registration_id,
  event_id,
  invoice_payment_id,
  receipt_source,
  payer_name,
  payer_email,
  payer_phone,
  payer_organization,
  payer_tin,
  currency,
  amount_paid,
  tax_amount,
  tax_breakdown,
  line_items,
  payment_method,
  gateway_provider,
  gateway_reference,
  payment_date,
  issued_at,
  issued_by_name,
  support_reason,
  status,
  notes
)
SELECT
  '',
  inv.id,
  r.id,
  r.event_id,
  ip.id,
  CASE
    WHEN r.payment_status = 'waived' THEN 'waived'
    WHEN lower(coalesce(ip.payment_method, inv.payment_method, r.payment_provider, '')) IN ('bank_transfer', 'bank') THEN 'bank_transfer'
    WHEN lower(coalesce(ip.payment_method, inv.payment_method, r.payment_provider, '')) IN ('mobile_money', 'momo') THEN 'mobile_money'
    WHEN lower(coalesce(ip.payment_method, inv.payment_method, r.payment_provider, '')) = 'cash' THEN 'cash'
    WHEN lower(coalesce(ip.payment_method, inv.payment_method, r.payment_provider, '')) = 'cheque' THEN 'cheque'
    WHEN lower(coalesce(r.payment_provider, inv.payment_method, '')) IN ('paystack', 'stripe', 'hubtel', 'flutterwave') THEN 'gateway'
    ELSE 'manual_support'
  END,
  coalesce(nullif(btrim(inv.bill_to_name), ''), nullif(btrim(r.primary_contact_name), ''), 'Delegate'),
  coalesce(nullif(btrim(inv.bill_to_email), ''), r.primary_contact_email),
  coalesce(nullif(btrim(inv.bill_to_phone), ''), r.primary_contact_phone),
  coalesce(nullif(btrim(inv.bill_to_organization), ''), r.organization),
  inv.bill_to_tin,
  coalesce(nullif(btrim(inv.currency), ''), nullif(btrim(r.currency), ''), 'GHS'),
  CASE
    WHEN r.payment_status = 'waived' THEN 0::numeric(12,2)
    ELSE greatest(0::numeric, coalesce(nullif(inv.amount_paid, 0), inv.total_amount, r.total_amount, 0))::numeric(12,2)
  END,
  greatest(0::numeric, coalesce(inv.tax_amount, 0))::numeric(12,2),
  coalesce(inv.tax_breakdown, '{}'::jsonb),
  CASE
    WHEN inv.line_items IS NOT NULL
         AND jsonb_typeof(inv.line_items) = 'array'
         AND jsonb_array_length(inv.line_items) > 0
      THEN inv.line_items
    ELSE jsonb_build_array(
      jsonb_build_object(
        'description', coalesce(e.title, 'TSL Event Registration') || ' (' || r.registration_code || ')',
        'quantity', greatest(1, coalesce(r.participant_count, 1)),
        'unit_price', coalesce(r.unit_price, r.total_amount, 0),
        'amount', coalesce(r.total_amount, 0)
      )
    )
  END,
  coalesce(
    nullif(btrim(ip.payment_method), ''),
    nullif(btrim(inv.payment_method), ''),
    nullif(btrim(r.payment_provider), ''),
    CASE WHEN r.payment_status = 'waived' THEN 'waived' ELSE 'manual_confirmation' END
  ),
  nullif(btrim(r.payment_provider), ''),
  coalesce(
    nullif(btrim(ip.reference), ''),
    nullif(btrim(inv.payment_reference), ''),
    nullif(btrim(r.payment_reference), '')
  ),
  coalesce(ip.received_at, inv.paid_at, r.updated_at, r.created_at, now()),
  coalesce(inv.paid_at, r.updated_at, now()),
  'TSL Sustainability Automated Reconciliation',
  'Backfilled from settled event registration record',
  'issued',
  'Automatically issued for settled registration ' || r.registration_code
FROM public.event_registrations r
LEFT JOIN public.events e ON e.id = r.event_id
LEFT JOIN LATERAL (
  SELECT i.*
  FROM public.invoices i
  WHERE i.registration_id = r.id
  ORDER BY i.created_at DESC
  LIMIT 1
) inv ON true
LEFT JOIN LATERAL (
  SELECT p.*
  FROM public.invoice_payments p
  WHERE p.registration_id = r.id
     OR (inv.id IS NOT NULL AND p.invoice_id = inv.id)
  ORDER BY p.received_at DESC
  LIMIT 1
) ip ON true
WHERE r.payment_status IN ('paid', 'waived')
  AND NOT EXISTS (
    SELECT 1
    FROM public.payment_receipts pr
    WHERE pr.registration_id = r.id
      AND pr.status = 'issued'
  );

-- ----------------------------------------------------------------------------
-- 4. Safe Auto-Notification Trigger Functions (SECURITY DEFINER,
--    SET search_path = public, wrapped in EXCEPTION WHEN OTHERS THEN NULL
--    so a notification issue can NEVER block operational transactions)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.notify_event_registration_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_title text;
  v_org_suffix text;
BEGIN
  BEGIN
    SELECT title INTO v_event_title FROM public.events WHERE id = NEW.event_id;
    v_org_suffix := CASE
      WHEN coalesce(btrim(NEW.organization), '') <> '' THEN ' (' || btrim(NEW.organization) || ')'
      ELSE ''
    END;

    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'registration',
      'info',
      'New Event Registration',
      coalesce(nullif(btrim(NEW.primary_contact_name), ''), 'Delegate') || v_org_suffix
        || ' registered ' || greatest(1, coalesce(NEW.participant_count, 1))::text
        || CASE WHEN greatest(1, coalesce(NEW.participant_count, 1)) = 1 THEN ' seat' ELSE ' seats' END
        || ' for ' || coalesce(v_event_title, 'TSL Event')
        || ' (' || NEW.registration_code || ').',
      '/admin/events?tab=registrations',
      'event_registration',
      NEW.id,
      jsonb_build_object(
        'registration_code', NEW.registration_code,
        'event_id', NEW.event_id,
        'payment_status', NEW.payment_status,
        'participant_count', NEW.participant_count
      )
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_event_registration_paid()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_title text;
BEGIN
  BEGIN
    IF OLD.payment_status IS DISTINCT FROM NEW.payment_status
       AND NEW.payment_status = 'paid' THEN
      SELECT title INTO v_event_title FROM public.events WHERE id = NEW.event_id;

      INSERT INTO public.admin_notifications (
        category, severity, title, body, target_route, entity_type, entity_id, metadata
      ) VALUES (
        'payment',
        'success',
        'Payment Confirmed',
        coalesce(nullif(btrim(NEW.currency), ''), 'GHS') || ' '
          || to_char(coalesce(NEW.total_amount, 0), 'FM999,999,990.00')
          || ' confirmed for ' || coalesce(nullif(btrim(NEW.primary_contact_name), ''), 'Delegate')
          || ' (' || NEW.registration_code || ')'
          || CASE WHEN v_event_title IS NOT NULL THEN ' — ' || v_event_title ELSE '' END || '.',
        '/admin/events?tab=registrations',
        'event_registration_payment',
        NEW.id,
        jsonb_build_object(
          'registration_code', NEW.registration_code,
          'event_id', NEW.event_id,
          'currency', NEW.currency,
          'total_amount', NEW.total_amount,
          'payment_provider', NEW.payment_provider
        )
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_payment_challenge_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'dispute',
      'urgent',
      'New Payment Challenge',
      NEW.case_number || ' filed by ' || coalesce(nullif(btrim(NEW.reporter_name), ''), 'Delegate')
        || ' (' || replace(coalesce(NEW.challenge_type, 'dispute'), '_', ' ') || ', '
        || coalesce(nullif(btrim(NEW.currency), ''), 'GHS') || ' '
        || to_char(coalesce(NEW.amount_claimed, 0), 'FM999,999,990.00') || ').',
      '/admin/finance?tab=challenges',
      'payment_challenge',
      NEW.id,
      jsonb_build_object(
        'case_number', NEW.case_number,
        'challenge_type', NEW.challenge_type,
        'priority', NEW.priority,
        'amount_claimed', NEW.amount_claimed
      )
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_inquiry_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'inquiry',
      'info',
      'New Inquiry Received',
      coalesce(nullif(btrim(NEW.full_name), ''), 'Visitor')
        || CASE WHEN coalesce(btrim(NEW.organization), '') <> '' THEN ' (' || btrim(NEW.organization) || ')' ELSE '' END
        || ' sent a ' || replace(coalesce(NEW.inquiry_type, 'general'), '_', ' ')
        || CASE WHEN coalesce(btrim(NEW.subject), '') <> '' THEN ' inquiry: ' || left(btrim(NEW.subject), 90) ELSE ' inquiry.' END,
      '/admin/content?tab=inquiries',
      'inquiry',
      NEW.id,
      jsonb_build_object(
        'inquiry_type', NEW.inquiry_type,
        'email', NEW.email
      )
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_accessibility_feedback_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'compliance',
      'warning',
      'Accessibility Feedback',
      'Report submitted for ' || coalesce(nullif(btrim(NEW.page_url), ''), 'site page')
        || ': ' || left(coalesce(btrim(NEW.message), 'Accessibility report received.'), 110),
      '/admin/compliance',
      'accessibility_feedback',
      NEW.id,
      jsonb_build_object('page_url', NEW.page_url)
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_career_application_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role_title text;
BEGIN
  BEGIN
    SELECT title INTO v_role_title FROM public.career_openings WHERE id = NEW.career_id;

    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'career',
      'info',
      'New Career Application',
      coalesce(nullif(btrim(NEW.full_name), ''), 'Applicant')
        || ' applied for ' || coalesce(v_role_title, 'an open role') || '.',
      '/admin/content?tab=careers',
      'career_application',
      NEW.id,
      jsonb_build_object('career_id', NEW.career_id, 'email', NEW.email)
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_event_waitlist_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_title text;
BEGIN
  BEGIN
    SELECT title INTO v_event_title FROM public.events WHERE id = NEW.event_id;

    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'registration',
      'info',
      'New Waitlist Request',
      coalesce(nullif(btrim(NEW.full_name), ''), 'Delegate')
        || ' requested ' || greatest(1, coalesce(NEW.seats_requested, 1))::text
        || CASE WHEN greatest(1, coalesce(NEW.seats_requested, 1)) = 1 THEN ' seat' ELSE ' seats' END
        || ' on the waitlist for ' || coalesce(v_event_title, 'TSL Event') || '.',
      '/admin/events?tab=waitlist',
      'event_waitlist',
      NEW.id,
      jsonb_build_object('event_id', NEW.event_id, 'seats_requested', NEW.seats_requested)
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_event_feedback_survey_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_title text;
BEGIN
  BEGIN
    SELECT title INTO v_event_title FROM public.events WHERE id = NEW.event_id;

    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'attendance',
      'info',
      'Course Evaluation Submitted',
      coalesce(nullif(btrim(NEW.respondent_name), ''), 'Participant')
        || ' submitted feedback (NPS ' || coalesce(NEW.nps_score, 0)::text || '/10) for '
        || coalesce(v_event_title, 'TSL Event') || '.',
      '/admin/events?tab=surveys',
      'event_feedback_survey',
      NEW.id,
      jsonb_build_object('event_id', NEW.event_id, 'nps_score', NEW.nps_score)
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_payment_receipt_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.admin_notifications (
      category, severity, title, body, target_route, entity_type, entity_id, metadata
    ) VALUES (
      'receipt',
      'success',
      'Official Receipt Issued',
      NEW.receipt_number || ' issued to ' || coalesce(nullif(btrim(NEW.payer_name), ''), 'Payer')
        || ' for ' || coalesce(nullif(btrim(NEW.currency), ''), 'GHS') || ' '
        || to_char(coalesce(NEW.amount_paid, 0), 'FM999,999,990.00') || '.',
      '/admin/finance?tab=receipts',
      'payment_receipt',
      NEW.id,
      jsonb_build_object(
        'receipt_number', NEW.receipt_number,
        'receipt_source', NEW.receipt_source,
        'currency', NEW.currency,
        'amount_paid', NEW.amount_paid
      )
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

-- Lock down all notification trigger functions from direct client invocation
REVOKE ALL ON FUNCTION private.notify_event_registration_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_event_registration_paid() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_payment_challenge_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_inquiry_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_accessibility_feedback_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_career_application_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_event_waitlist_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_event_feedback_survey_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_payment_receipt_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_event_registration_insert ON public.event_registrations;
CREATE TRIGGER trg_notify_event_registration_insert
  AFTER INSERT ON public.event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_event_registration_insert();

DROP TRIGGER IF EXISTS trg_notify_event_registration_paid ON public.event_registrations;
CREATE TRIGGER trg_notify_event_registration_paid
  AFTER UPDATE OF payment_status ON public.event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_event_registration_paid();

DROP TRIGGER IF EXISTS trg_notify_payment_challenge_insert ON public.payment_challenges;
CREATE TRIGGER trg_notify_payment_challenge_insert
  AFTER INSERT ON public.payment_challenges
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_payment_challenge_insert();

DROP TRIGGER IF EXISTS trg_notify_inquiry_insert ON public.inquiries;
CREATE TRIGGER trg_notify_inquiry_insert
  AFTER INSERT ON public.inquiries
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_inquiry_insert();

DROP TRIGGER IF EXISTS trg_notify_accessibility_feedback_insert ON public.accessibility_feedback;
CREATE TRIGGER trg_notify_accessibility_feedback_insert
  AFTER INSERT ON public.accessibility_feedback
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_accessibility_feedback_insert();

DROP TRIGGER IF EXISTS trg_notify_career_application_insert ON public.career_applications;
CREATE TRIGGER trg_notify_career_application_insert
  AFTER INSERT ON public.career_applications
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_career_application_insert();

DROP TRIGGER IF EXISTS trg_notify_event_waitlist_insert ON public.event_waitlist;
CREATE TRIGGER trg_notify_event_waitlist_insert
  AFTER INSERT ON public.event_waitlist
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_event_waitlist_insert();

DROP TRIGGER IF EXISTS trg_notify_event_feedback_survey_insert ON public.event_feedback_surveys;
CREATE TRIGGER trg_notify_event_feedback_survey_insert
  AFTER INSERT ON public.event_feedback_surveys
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_event_feedback_survey_insert();

DROP TRIGGER IF EXISTS trg_notify_payment_receipt_insert ON public.payment_receipts;
CREATE TRIGGER trg_notify_payment_receipt_insert
  AFTER INSERT ON public.payment_receipts
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_payment_receipt_insert();

-- ----------------------------------------------------------------------------
-- 5. Idempotent Seed of Recent Unread Notifications for Existing Live Records
-- ----------------------------------------------------------------------------
-- 5a. Open inquiries (status = 'new')
INSERT INTO public.admin_notifications (
  category, severity, title, body, target_route, entity_type, entity_id, metadata, created_at
)
SELECT
  'inquiry',
  'info',
  'New Inquiry Received',
  coalesce(nullif(btrim(i.full_name), ''), 'Visitor')
    || CASE WHEN coalesce(btrim(i.organization), '') <> '' THEN ' (' || btrim(i.organization) || ')' ELSE '' END
    || ' sent a ' || replace(coalesce(i.inquiry_type, 'general'), '_', ' ')
    || CASE WHEN coalesce(btrim(i.subject), '') <> '' THEN ' inquiry: ' || left(btrim(i.subject), 90) ELSE ' inquiry.' END,
  '/admin/content?tab=inquiries',
  'inquiry',
  i.id,
  jsonb_build_object('inquiry_type', i.inquiry_type, 'email', i.email),
  i.created_at
FROM (
  SELECT * FROM public.inquiries
  WHERE status = 'new'
  ORDER BY created_at DESC
  LIMIT 15
) i
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_notifications an
  WHERE an.entity_type = 'inquiry' AND an.entity_id = i.id
);

-- 5b. Recent event registrations
INSERT INTO public.admin_notifications (
  category, severity, title, body, target_route, entity_type, entity_id, metadata, created_at
)
SELECT
  'registration',
  CASE WHEN r.payment_status = 'paid' THEN 'success' ELSE 'info' END,
  'New Event Registration',
  coalesce(nullif(btrim(r.primary_contact_name), ''), 'Delegate')
    || CASE WHEN coalesce(btrim(r.organization), '') <> '' THEN ' (' || btrim(r.organization) || ')' ELSE '' END
    || ' registered ' || greatest(1, coalesce(r.participant_count, 1))::text
    || CASE WHEN greatest(1, coalesce(r.participant_count, 1)) = 1 THEN ' seat' ELSE ' seats' END
    || ' for ' || coalesce(e.title, 'TSL Event')
    || ' (' || r.registration_code || ').',
  '/admin/events?tab=registrations',
  'event_registration',
  r.id,
  jsonb_build_object(
    'registration_code', r.registration_code,
    'event_id', r.event_id,
    'payment_status', r.payment_status
  ),
  r.created_at
FROM (
  SELECT * FROM public.event_registrations
  ORDER BY created_at DESC
  LIMIT 15
) r
LEFT JOIN public.events e ON e.id = r.event_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_notifications an
  WHERE an.entity_type = 'event_registration' AND an.entity_id = r.id
);

-- 5c. Open payment challenges
INSERT INTO public.admin_notifications (
  category, severity, title, body, target_route, entity_type, entity_id, metadata, created_at
)
SELECT
  'dispute',
  'urgent',
  'New Payment Challenge',
  pc.case_number || ' filed by ' || coalesce(nullif(btrim(pc.reporter_name), ''), 'Delegate')
    || ' (' || replace(coalesce(pc.challenge_type, 'dispute'), '_', ' ') || ', '
    || coalesce(nullif(btrim(pc.currency), ''), 'GHS') || ' '
    || to_char(coalesce(pc.amount_claimed, 0), 'FM999,999,990.00') || ').',
  '/admin/finance?tab=challenges',
  'payment_challenge',
  pc.id,
  jsonb_build_object('case_number', pc.case_number, 'priority', pc.priority),
  pc.created_at
FROM (
  SELECT * FROM public.payment_challenges
  WHERE status IN ('open', 'investigating', 'awaiting_gateway')
  ORDER BY created_at DESC
  LIMIT 15
) pc
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_notifications an
  WHERE an.entity_type = 'payment_challenge' AND an.entity_id = pc.id
);

-- 5d. Recently issued official receipts
INSERT INTO public.admin_notifications (
  category, severity, title, body, target_route, entity_type, entity_id, metadata, created_at
)
SELECT
  'receipt',
  'success',
  'Official Receipt Issued',
  pr.receipt_number || ' issued to ' || coalesce(nullif(btrim(pr.payer_name), ''), 'Payer')
    || ' for ' || coalesce(nullif(btrim(pr.currency), ''), 'GHS') || ' '
    || to_char(coalesce(pr.amount_paid, 0), 'FM999,999,990.00') || '.',
  '/admin/finance?tab=receipts',
  'payment_receipt',
  pr.id,
  jsonb_build_object(
    'receipt_number', pr.receipt_number,
    'receipt_source', pr.receipt_source,
    'amount_paid', pr.amount_paid
  ),
  pr.issued_at
FROM (
  SELECT * FROM public.payment_receipts
  WHERE status = 'issued'
  ORDER BY issued_at DESC
  LIMIT 10
) pr
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_notifications an
  WHERE an.entity_type = 'payment_receipt' AND an.entity_id = pr.id
);

-- ----------------------------------------------------------------------------
-- 6. Enable supabase_realtime Publication Across All Operational & Public Tables
--    Guards both pg_tables existence and pg_publication_tables membership so
--    re-runs are 100% idempotent.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'event_registrations',
    'registration_attendees',
    'attendance_logs',
    'events',
    'event_waitlist',
    'event_feedback_surveys',
    'invoices',
    'invoice_payments',
    'credit_notes',
    'payment_challenges',
    'payment_webhook_events',
    'payment_receipts',
    'inquiries',
    'accessibility_feedback',
    'career_applications',
    'newsletter_subscribers',
    'contacts',
    'issued_certificates',
    'certificate_templates',
    'badge_templates',
    'registration_qr_links',
    'notification_templates',
    'admin_notifications',
    'site_settings',
    'cms_sections',
    'ad_campaigns',
    'services',
    'academy_programs',
    'news_articles',
    'gallery_albums',
    'gallery_media',
    'career_openings',
    'partners_sponsors',
    'team_members',
    'newsletter_issues',
    'course_materials'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename = v_tbl
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END;
$$;

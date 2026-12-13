-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 011: Notification Templates, Invoices, Partners & Sponsors,
--                International Badge & Multi-Signatory Certificate Standards,
--                System Backups, First-Party Telemetry & DB/Storage Metrics RPC
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: Safe to re-run without duplicates or destructive changes.
-- ============================================================================

-- ============================================================================
-- 1. NOTIFICATION TEMPLATES (Custom Email & SMS Studio)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notification_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  trigger_key text NOT NULL,
  subject text,
  preheader text,
  body_html text,
  body_text text NOT NULL,
  merge_variables jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_templates_channel_trigger
  ON public.notification_templates (channel, trigger_key);

CREATE INDEX IF NOT EXISTS idx_notification_templates_active_default
  ON public.notification_templates (channel, trigger_key)
  WHERE is_active = true AND is_default = true;

DROP TRIGGER IF EXISTS trg_notification_templates_updated_at ON public.notification_templates;
CREATE TRIGGER trg_notification_templates_updated_at
  BEFORE UPDATE ON public.notification_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.notification_templates FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notification_templates TO authenticated, service_role;

ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notification_templates_staff_select ON public.notification_templates;
CREATE POLICY notification_templates_staff_select
  ON public.notification_templates
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('marketing.view'))
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.view'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS notification_templates_staff_insert ON public.notification_templates;
CREATE POLICY notification_templates_staff_insert
  ON public.notification_templates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS notification_templates_staff_update ON public.notification_templates;
CREATE POLICY notification_templates_staff_update
  ON public.notification_templates
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('events.manage'))
  )
  WITH CHECK (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS notification_templates_staff_delete ON public.notification_templates;
CREATE POLICY notification_templates_staff_delete
  ON public.notification_templates
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
    OR (SELECT private.has_permission('events.manage'))
  );

-- Seed 8 authentic, formal TSL Email (5) & SMS (3) templates (idempotent)
INSERT INTO public.notification_templates (
  slug,
  name,
  channel,
  trigger_key,
  subject,
  preheader,
  body_html,
  body_text,
  merge_variables,
  is_active,
  is_default
)
VALUES
  (
    'event_registration_confirmed',
    'Event Registration Confirmation (Email)',
    'email',
    'event_registration_confirmed',
    'Registration Confirmed: {{event_title}} ({{registration_code}})',
    'Your seat reservation, check-in PIN, and registration details from TSL Sustainability.',
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:620px;margin:0 auto;line-height:1.6;"><div style="background:#024526;color:#ffffff;padding:24px 28px;border-radius:10px 10px 0 0;"><p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0;">TSL Sustainability &amp; TSL Academy</p><h1 style="margin:8px 0 0;font-size:22px;font-weight:700;">Event Registration Confirmed</h1></div><div style="border:1px solid #e2e8f0;border-top:0;padding:24px 28px;border-radius:0 0 10px 10px;background:#ffffff;"><p>Dear {{participant_name}},</p><p>Thank you for registering for <strong>{{event_title}}</strong>. Your registration has been recorded with the Accra coordination desk.</p><table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;"><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:40%;">Registration Code</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">{{registration_code}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Event Date</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">{{event_date}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Venue / Format</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">{{event_location}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Express Check-In PIN</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#024526;">{{checkin_pin}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Invoice Reference</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">{{invoice_number}}</td></tr></table><p>Present your registration code or 6-digit check-in PIN at the accreditation desk on arrival. For enquiries, email <a href="mailto:info@tslsustainability.com" style="color:#0C6460;">info@tslsustainability.com</a>.</p><hr style="border:0;border-top:1px solid #e2e8f0;margin:20px 0;"/><p style="font-size:12px;color:#64748b;">TSL Sustainability Ltd, HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana.<br/><a href="{{unsubscribe_url}}" style="color:#0C6460;">Manage communication preferences or unsubscribe</a></p></div></div>',
    E'Dear {{participant_name}},\n\nYour registration for {{event_title}} is confirmed.\n\nRegistration Code: {{registration_code}}\nEvent Date: {{event_date}}\nVenue / Format: {{event_location}}\nCheck-In PIN: {{checkin_pin}}\nInvoice Reference: {{invoice_number}}\n\nPresent your registration code or 6-digit check-in PIN at the accreditation desk. For assistance, contact info@tslsustainability.com or +233 (0) 535 065 476.\n\nManage communication preferences: {{unsubscribe_url}}',
    '["participant_name","event_title","event_date","event_location","registration_code","checkin_pin","invoice_number","unsubscribe_url"]'::jsonb,
    true,
    true
  ),
  (
    'payment_invoice_receipt',
    'Payment Receipt & Official Invoice Notice (Email)',
    'email',
    'payment_invoice_receipt',
    'Official Receipt & Invoice {{invoice_number}} — {{event_title}}',
    'Confirmation of payment recorded by TSL Sustainability Finance Desk.',
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:620px;margin:0 auto;line-height:1.6;"><div style="background:#024526;color:#ffffff;padding:24px 28px;border-radius:10px 10px 0 0;"><p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0;">TSL Sustainability Finance Desk</p><h1 style="margin:8px 0 0;font-size:22px;font-weight:700;">Payment Receipt Confirmed</h1></div><div style="border:1px solid #e2e8f0;border-top:0;padding:24px 28px;border-radius:0 0 10px 10px;background:#ffffff;"><p>Dear {{participant_name}},</p><p>We acknowledge receipt of payment for <strong>{{event_title}}</strong>. Please retain this confirmation for your institutional accounting records.</p><table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;"><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:40%;">Invoice Number</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">{{invoice_number}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Registration Code</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">{{registration_code}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Amount Paid</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:700;color:#024526;">{{amount_paid}}</td></tr></table><p>If your finance office requires a signed corporate tax invoice copy, reply to <a href="mailto:info@tslsustainability.com" style="color:#0C6460;">info@tslsustainability.com</a> quoting <strong>{{invoice_number}}</strong>.</p><hr style="border:0;border-top:1px solid #e2e8f0;margin:20px 0;"/><p style="font-size:12px;color:#64748b;">TSL Sustainability Ltd, Accra, Ghana.<br/><a href="{{unsubscribe_url}}" style="color:#0C6460;">Manage communication preferences or unsubscribe</a></p></div></div>',
    E'Dear {{participant_name}},\n\nPayment has been confirmed for {{event_title}}.\n\nInvoice Number: {{invoice_number}}\nRegistration Code: {{registration_code}}\nAmount Paid: {{amount_paid}}\n\nPlease retain this confirmation for your accounting records. For billing enquiries, email info@tslsustainability.com quoting {{invoice_number}}.\n\nManage communication preferences: {{unsubscribe_url}}',
    '["participant_name","event_title","registration_code","invoice_number","amount_paid","unsubscribe_url"]'::jsonb,
    true,
    true
  ),
  (
    'training_enrollment_confirmed',
    'TSL Academy Cohort Enrollment Confirmed (Email)',
    'email',
    'training_enrollment_confirmed',
    'TSL Academy Enrollment Confirmed: {{event_title}}',
    'Your executive cohort schedule, preparation notes, and delegate credentials.',
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:620px;margin:0 auto;line-height:1.6;"><div style="background:#0C6460;color:#ffffff;padding:24px 28px;border-radius:10px 10px 0 0;"><p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#ccfbf1;">TSL Academy — ISSB Training Partner</p><h1 style="margin:8px 0 0;font-size:22px;font-weight:700;">Cohort Enrollment Confirmed</h1></div><div style="border:1px solid #e2e8f0;border-top:0;padding:24px 28px;border-radius:0 0 10px 10px;background:#ffffff;"><p>Dear {{participant_name}},</p><p>Your enrollment in <strong>{{event_title}}</strong> with TSL Academy is confirmed. Workbook templates and IFRS S1/S2 reference packs will be provided prior to session opening.</p><table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;"><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:40%;">Cohort Dates</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">{{event_date}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Location / Classroom</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">{{event_location}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Enrollment Code</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">{{registration_code}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Attendance PIN</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;">{{checkin_pin}}</td></tr></table><p>Upon completing all modules, your verifiable TSL Academy credential will be recorded in the public certificate registry.</p><hr style="border:0;border-top:1px solid #e2e8f0;margin:20px 0;"/><p style="font-size:12px;color:#64748b;">TSL Academy Coordination Desk — u.abiba@tslsustainability.com<br/><a href="{{unsubscribe_url}}" style="color:#0C6460;">Manage communication preferences or unsubscribe</a></p></div></div>',
    E'Dear {{participant_name}},\n\nYour enrollment in {{event_title}} with TSL Academy (ISSB Training Partner) is confirmed.\n\nCohort Dates: {{event_date}}\nLocation / Classroom: {{event_location}}\nEnrollment Code: {{registration_code}}\nAttendance PIN: {{checkin_pin}}\n\nFor cohort logistics or corporate delegate substitutions, email u.abiba@tslsustainability.com.\n\nManage communication preferences: {{unsubscribe_url}}',
    '["participant_name","event_title","event_date","event_location","registration_code","checkin_pin","unsubscribe_url"]'::jsonb,
    true,
    true
  ),
  (
    'certificate_issued',
    'Official Certificate Issued Notification (Email)',
    'email',
    'certificate_issued',
    'Certificate Issued: {{event_title}} ({{certificate_code}})',
    'Your official TSL Academy credential is ready for verification and printing.',
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:620px;margin:0 auto;line-height:1.6;"><div style="background:#024526;color:#ffffff;padding:24px 28px;border-radius:10px 10px 0 0;"><p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#fde68a;">TSL Academy Credential Registry</p><h1 style="margin:8px 0 0;font-size:22px;font-weight:700;">Official Certificate Issued</h1></div><div style="border:1px solid #e2e8f0;border-top:0;padding:24px 28px;border-radius:0 0 10px 10px;background:#ffffff;"><p>Dear {{participant_name}},</p><p>Congratulations on completing <strong>{{event_title}}</strong>. Your official TSL Academy certificate has been issued and registered for public verification.</p><table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;"><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:40%;">Certificate Code</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#024526;">{{certificate_code}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Verification Portal</td><td style="padding:8px 10px;border:1px solid #e2e8f0;"><a href="{{verify_url}}" style="color:#0C6460;">{{verify_url}}</a></td></tr></table><p>Employers, audit committees, and regulators may authenticate your certificate directly via the verification URL above or by scanning the QR seal printed on your credential.</p><hr style="border:0;border-top:1px solid #e2e8f0;margin:20px 0;"/><p style="font-size:12px;color:#64748b;">TSL Sustainability &amp; TSL Academy, Accra, Ghana.<br/><a href="{{unsubscribe_url}}" style="color:#0C6460;">Manage communication preferences or unsubscribe</a></p></div></div>',
    E'Dear {{participant_name}},\n\nYour official TSL Academy certificate for {{event_title}} has been issued.\n\nCertificate Code: {{certificate_code}}\nVerify & Print Online: {{verify_url}}\n\nShare this verification link with employers, boards, or regulators to confirm your credential standing.\n\nManage communication preferences: {{unsubscribe_url}}',
    '["participant_name","event_title","certificate_code","verify_url","unsubscribe_url"]'::jsonb,
    true,
    true
  ),
  (
    'event_reminder',
    'Pre-Event Logistics & Check-In Reminder (Email)',
    'email',
    'event_reminder',
    'Reminder: {{event_title}} on {{event_date}}',
    'Arrival instructions, venue details, and your express check-in PIN.',
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:620px;margin:0 auto;line-height:1.6;"><div style="background:#024526;color:#ffffff;padding:24px 28px;border-radius:10px 10px 0 0;"><p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0;">Upcoming TSL Convening</p><h1 style="margin:8px 0 0;font-size:22px;font-weight:700;">Event &amp; Check-In Reminder</h1></div><div style="border:1px solid #e2e8f0;border-top:0;padding:24px 28px;border-radius:0 0 10px 10px;background:#ffffff;"><p>Dear {{participant_name}},</p><p>We look forward to welcoming you to <strong>{{event_title}}</strong>. Please review your session logistics below:</p><table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;"><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:40%;">Date &amp; Time</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">{{event_date}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Venue / Link</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">{{event_location}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Registration Code</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">{{registration_code}}</td></tr><tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Express Check-In PIN</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#024526;">{{checkin_pin}}</td></tr></table><p>Accreditation opens 30 minutes prior to the opening session. Quote your 6-digit PIN or present your QR pass at registration.</p><hr style="border:0;border-top:1px solid #e2e8f0;margin:20px 0;"/><p style="font-size:12px;color:#64748b;">TSL Sustainability Desk: +233 (0) 535 065 476 | info@tslsustainability.com<br/><a href="{{unsubscribe_url}}" style="color:#0C6460;">Manage communication preferences or unsubscribe</a></p></div></div>',
    E'Dear {{participant_name}},\n\nReminder: {{event_title}} takes place on {{event_date}} at {{event_location}}.\n\nRegistration Code: {{registration_code}}\nCheck-In PIN: {{checkin_pin}}\n\nAccreditation opens 30 minutes before the start. For assistance call +233 (0) 535 065 476.\n\nManage communication preferences: {{unsubscribe_url}}',
    '["participant_name","event_title","event_date","event_location","registration_code","checkin_pin","unsubscribe_url"]'::jsonb,
    true,
    true
  ),
  (
    'event_pass_pin_sms',
    'Delegate Check-In Pass & 6-Digit PIN (SMS)',
    'sms',
    'event_pass_pin',
    NULL,
    NULL,
    NULL,
    'TSL Sustainability: Hi {{participant_name}}, your pass for {{event_title}} is ready. Ref: {{registration_code}} | PIN: {{checkin_pin}}. Reply STOP or visit {{unsubscribe_url}} to opt out.',
    '["participant_name","event_title","registration_code","checkin_pin","unsubscribe_url"]'::jsonb,
    true,
    true
  ),
  (
    'payment_confirmed_sms',
    'Payment Confirmed Notice (SMS)',
    'sms',
    'payment_confirmed',
    NULL,
    NULL,
    NULL,
    'TSL Sustainability: Hi {{participant_name}}, payment of {{amount_paid}} received for Invoice {{invoice_number}} (Ref {{registration_code}}). Reply STOP or visit {{unsubscribe_url}} to opt out.',
    '["participant_name","amount_paid","invoice_number","registration_code","unsubscribe_url"]'::jsonb,
    true,
    true
  ),
  (
    'event_broadcast_sms',
    'Event Update & Logistics Broadcast (SMS)',
    'sms',
    'event_broadcast',
    NULL,
    NULL,
    NULL,
    'TSL Sustainability: Hi {{participant_name}}, update for {{event_title}} ({{event_date}}, {{event_location}}). Check email for details. Reply STOP or visit {{unsubscribe_url}} to opt out.',
    '["participant_name","event_title","event_date","event_location","unsubscribe_url"]'::jsonb,
    true,
    true
  )
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- 2. OFFICIAL INVOICES & SEQUENCE (INV-TSL-YYYY-NNNN)
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.tsl_invoice_seq
  START WITH 1001
  INCREMENT BY 1
  MINVALUE 1;

CREATE OR REPLACE FUNCTION public.generate_invoice_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := nextval('public.tsl_invoice_seq');
  v_year := to_char(now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'INV-TSL-' || v_year || '-' || lpad(v_seq::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_invoice_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_invoice_number() TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE DEFAULT public.generate_invoice_number(),
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  bill_to_name text NOT NULL,
  bill_to_email text,
  bill_to_phone text,
  bill_to_organization text,
  bill_to_address text,
  bill_to_tin text,
  currency text NOT NULL DEFAULT 'GHS',
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  discount_total numeric(12,2) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  amount_paid numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('draft', 'issued', 'paid', 'partially_paid', 'overdue', 'void')),
  payment_method text,
  payment_reference text,
  due_date date,
  issued_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  notes text,
  bank_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Index EVERY FK and query filter path
CREATE INDEX IF NOT EXISTS idx_invoices_registration_id
  ON public.invoices (registration_id);

CREATE INDEX IF NOT EXISTS idx_invoices_event_id
  ON public.invoices (event_id);

CREATE INDEX IF NOT EXISTS idx_invoices_status_issued_at
  ON public.invoices (status, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_invoices_bill_to_email_lower
  ON public.invoices (lower(bill_to_email));

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON public.invoices;
CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.invoices FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invoices TO authenticated, service_role;

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS invoices_staff_select ON public.invoices;
CREATE POLICY invoices_staff_select
  ON public.invoices
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS invoices_staff_insert ON public.invoices;
CREATE POLICY invoices_staff_insert
  ON public.invoices
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('finance.manage'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS invoices_staff_update ON public.invoices;
CREATE POLICY invoices_staff_update
  ON public.invoices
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

DROP POLICY IF EXISTS invoices_staff_delete ON public.invoices;
CREATE POLICY invoices_staff_delete
  ON public.invoices
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.has_permission('finance.manage'))
  );

-- Idempotent backfill of invoices for any existing event_registrations
INSERT INTO public.invoices (
  invoice_number,
  registration_id,
  event_id,
  bill_to_name,
  bill_to_email,
  bill_to_phone,
  bill_to_organization,
  currency,
  line_items,
  subtotal,
  discount_total,
  tax_rate,
  tax_amount,
  total_amount,
  amount_paid,
  status,
  payment_method,
  payment_reference,
  due_date,
  issued_at,
  paid_at,
  notes,
  bank_details
)
SELECT
  COALESCE(
    NULLIF(btrim(er.invoice_number), ''),
    public.generate_invoice_number()
  ),
  er.id,
  er.event_id,
  er.primary_contact_name,
  er.primary_contact_email,
  er.primary_contact_phone,
  er.organization,
  COALESCE(er.currency, 'GHS'),
  jsonb_build_array(
    jsonb_build_object(
      'description', COALESCE(ev.title, 'TSL Sustainability Event Registration') || ' (' || er.registration_code || ')',
      'quantity', GREATEST(COALESCE(er.participant_count, 1), 1),
      'unit_price', COALESCE(er.unit_price, 0),
      'discount', COALESCE(er.discount_amount, 0),
      'line_total', COALESCE(er.total_amount, 0)
    )
  ),
  ROUND((COALESCE(er.unit_price, 0) * GREATEST(COALESCE(er.participant_count, 1), 1))::numeric, 2),
  COALESCE(er.discount_amount, 0),
  0,
  0,
  COALESCE(er.total_amount, 0),
  CASE WHEN er.payment_status IN ('paid', 'waived') THEN COALESCE(er.total_amount, 0) ELSE 0 END,
  CASE
    WHEN er.payment_status IN ('paid', 'waived') THEN 'paid'
    WHEN er.payment_status = 'partially_paid' THEN 'partially_paid'
    WHEN er.payment_status = 'refunded' THEN 'void'
    ELSE 'issued'
  END,
  er.payment_provider,
  er.payment_reference,
  (er.created_at + interval '7 days')::date,
  er.created_at,
  CASE WHEN er.payment_status IN ('paid', 'waived') THEN er.updated_at ELSE NULL END,
  er.notes,
  COALESCE(
    (SELECT pp.public_config FROM public.payment_providers pp WHERE pp.provider_key = 'bank_transfer' LIMIT 1),
    '{}'::jsonb
  )
FROM public.event_registrations er
LEFT JOIN public.events ev ON ev.id = er.event_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.invoices inv WHERE inv.registration_id = er.id
)
ON CONFLICT (invoice_number) DO NOTHING;

-- ============================================================================
-- 3. PARTNERS & SPONSORS (Realtime CMS-Managed Ecosystem Directory)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.partners_sponsors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  category text NOT NULL DEFAULT 'strategic_partner'
    CHECK (category IN (
      'strategic_partner',
      'regulatory_partner',
      'training_partner',
      'platinum_sponsor',
      'gold_sponsor',
      'silver_sponsor',
      'institutional_sponsor',
      'media_partner'
    )),
  logo_url text,
  website_url text,
  description text,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  featured_on_home boolean NOT NULL DEFAULT true,
  is_published boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partners_sponsors_event_id
  ON public.partners_sponsors (event_id);

CREATE INDEX IF NOT EXISTS idx_partners_sponsors_published_order
  ON public.partners_sponsors (is_published, display_order, name);

DROP TRIGGER IF EXISTS trg_partners_sponsors_updated_at ON public.partners_sponsors;
CREATE TRIGGER trg_partners_sponsors_updated_at
  BEFORE UPDATE ON public.partners_sponsors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.partners_sponsors FROM PUBLIC;
GRANT SELECT ON TABLE public.partners_sponsors TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.partners_sponsors TO authenticated, service_role;

ALTER TABLE public.partners_sponsors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS partners_sponsors_public_select ON public.partners_sponsors;
CREATE POLICY partners_sponsors_public_select
  ON public.partners_sponsors
  FOR SELECT
  TO anon
  USING (is_published = true);

DROP POLICY IF EXISTS partners_sponsors_authenticated_select ON public.partners_sponsors;
CREATE POLICY partners_sponsors_authenticated_select
  ON public.partners_sponsors
  FOR SELECT
  TO authenticated
  USING (
    is_published = true
    OR (SELECT private.has_permission('cms.view'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS partners_sponsors_staff_insert ON public.partners_sponsors;
CREATE POLICY partners_sponsors_staff_insert
  ON public.partners_sponsors
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS partners_sponsors_staff_update ON public.partners_sponsors;
CREATE POLICY partners_sponsors_staff_update
  ON public.partners_sponsors
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('events.manage'))
  )
  WITH CHECK (
    (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('events.manage'))
  );

DROP POLICY IF EXISTS partners_sponsors_staff_delete ON public.partners_sponsors;
CREATE POLICY partners_sponsors_staff_delete
  ON public.partners_sponsors
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('events.manage'))
  );

-- Publish public.partners_sponsors to Supabase Realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'partners_sponsors'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.partners_sponsors;
  END IF;
END $$;

-- Seed ONLY authentic verified TSL ecosystem partners (zero fabricated logos/sponsors)
INSERT INTO public.partners_sponsors (
  name,
  slug,
  category,
  logo_url,
  website_url,
  description,
  event_id,
  featured_on_home,
  is_published,
  display_order
)
VALUES
  (
    'IFRS Sustainability Alliance (ISSB Training Partner)',
    'ifrs-sustainability-alliance-issb',
    'training_partner',
    NULL,
    'https://www.ifrs.org/groups/international-sustainability-standards-board/',
    'TSL Academy operates as an ISSB Training Partner delivering technical IFRS S1 and IFRS S2 preparation curricula across Ghana and West Africa.',
    NULL,
    true,
    true,
    10
  ),
  (
    'Institute of Chartered Accountants, Ghana (ICAG)',
    'institute-of-chartered-accountants-ghana-icag',
    'regulatory_partner',
    NULL,
    'https://icagh.org',
    'Ghana''s statutory accountancy regulator overseeing the phased 2027–2028 adoption roadmap for IFRS S1, IFRS S2, and ISSA 5000 limited assurance.',
    NULL,
    true,
    true,
    20
  ),
  (
    'BlueRock Holdings (BRH)',
    'bluerock-holdings-brh',
    'strategic_partner',
    NULL,
    NULL,
    'Strategic institutional partner supporting enterprise governance and sustainable corporate transformation initiatives in Ghana.',
    NULL,
    true,
    true,
    30
  ),
  (
    'SLB Consulting Limited',
    'slb-consulting-limited',
    'strategic_partner',
    NULL,
    NULL,
    'Technical advisory contributor and Africa Global ESG & Sustainability Reporting Summit partner.',
    NULL,
    true,
    true,
    40
  ),
  (
    'TAHAT Global Ltd',
    'tahat-global-ltd',
    'institutional_sponsor',
    NULL,
    NULL,
    'Institutional summit sponsor supporting ESG capacity building and cross-sector sustainability dialogue in Accra.',
    NULL,
    true,
    true,
    50
  )
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- 4. UPGRADE BADGE TEMPLATES (International High-Profile Print Standards)
-- ============================================================================

ALTER TABLE public.badge_templates
  ADD COLUMN IF NOT EXISTS preset_standard text NOT NULL DEFAULT 'conference_90x125',
  ADD COLUMN IF NOT EXISTS print_mode text NOT NULL DEFAULT 'thermal_single',
  ADD COLUMN IF NOT EXISTS show_role_band boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_checkin_pin boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_sponsors_strip boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_lanyard_slot boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS role_colors jsonb NOT NULL DEFAULT '{"delegate":"#0C6460","speaker":"#024526","vip":"#B45309","sponsor":"#1E3A8A","faculty":"#4338CA","staff":"#334155","media":"#7C2D12"}'::jsonb,
  ADD COLUMN IF NOT EXISTS event_type text;

-- Seed 5 international high-profile badge standards idempotently (by name)
INSERT INTO public.badge_templates (
  name,
  description,
  orientation,
  width_mm,
  height_mm,
  primary_color,
  accent_color,
  background_color,
  logo_url,
  show_qr,
  show_photo,
  show_organization,
  show_role_ribbon,
  preset_standard,
  print_mode,
  show_role_band,
  show_checkin_pin,
  show_sponsors_strip,
  show_lanyard_slot,
  event_type,
  is_default
)
SELECT
  v.name,
  v.description,
  v.orientation,
  v.width_mm,
  v.height_mm,
  v.primary_color,
  v.accent_color,
  v.background_color,
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp',
  true,
  false,
  true,
  true,
  v.preset_standard,
  v.print_mode,
  true,
  true,
  v.show_sponsors_strip,
  v.show_lanyard_slot,
  v.event_type,
  false
FROM (
  VALUES
    (
      'ISO 7810 CR80 PVC Card (85.6 x 53.98 mm)',
      'International ID-1 direct-to-card PVC credential sized for Evolis, Zebra, and Fargo card printers.',
      'landscape',
      85.6::numeric,
      54.0::numeric,
      '#024526',
      '#B45309',
      '#FFFFFF',
      'cr80_pvc_landscape',
      'pvc_direct',
      false,
      false,
      'executive'
    ),
    (
      'ISO A6 High-Profile Summit Credential (105 x 148 mm)',
      'International UN/COP/ISSB executive summit hanging credential with role band, QR verification, and partner strip.',
      'portrait',
      105.0::numeric,
      148.0::numeric,
      '#024526',
      '#B45309',
      '#FFFFFF',
      'iso_a6_summit',
      'thermal_single',
      true,
      true,
      'summit'
    ),
    (
      '4 x 6 Inch Thermal Conference Badge (101.6 x 152.4 mm)',
      'Standard 4x6 inch direct thermal fanfold badge stock for Brother, Zebra, and Star on-site accreditation printers.',
      'portrait',
      102.0::numeric,
      152.0::numeric,
      '#0C6460',
      '#B45309',
      '#FFFFFF',
      'thermal_4x6',
      'thermal_single',
      true,
      true,
      'conference'
    ),
    (
      '4 x 3 Inch Executive Lanyard Insert (101.6 x 76.2 mm)',
      'Horizontal 4x3 inch workshop lanyard insert tiled cleanly on A4 sheets with precision corner crop marks.',
      'landscape',
      102.0::numeric,
      76.0::numeric,
      '#024526',
      '#0C6460',
      '#FFFFFF',
      'conference_4x3',
      'a4_sheet_cropmarks',
      false,
      true,
      'workshop'
    ),
    (
      'Thermal Adhesive Name Tag Label (62 x 100 mm)',
      'Compact 62x100 mm direct thermal adhesive label printed individually to affix onto pre-printed physical lanyards.',
      'portrait',
      62.0::numeric,
      100.0::numeric,
      '#024526',
      '#0C6460',
      '#FFFFFF',
      'thermal_label_62x100',
      'thermal_single',
      false,
      false,
      'workshop'
    )
) AS v(
  name,
  description,
  orientation,
  width_mm,
  height_mm,
  primary_color,
  accent_color,
  background_color,
  preset_standard,
  print_mode,
  show_sponsors_strip,
  show_lanyard_slot,
  event_type
)
WHERE NOT EXISTS (
  SELECT 1 FROM public.badge_templates bt WHERE bt.name = v.name
);

-- ============================================================================
-- 5. UPGRADE CERTIFICATE TEMPLATES (Multi-Event & Digital/Manual Signatories)
-- ============================================================================

ALTER TABLE public.certificate_templates
  ADD COLUMN IF NOT EXISTS event_type text NOT NULL DEFAULT 'workshop',
  ADD COLUMN IF NOT EXISTS layout_style text NOT NULL DEFAULT 'classic_institutional',
  ADD COLUMN IF NOT EXISTS orientation text NOT NULL DEFAULT 'landscape',
  ADD COLUMN IF NOT EXISTS subtitle_text text,
  ADD COLUMN IF NOT EXISTS body_template text,
  ADD COLUMN IF NOT EXISTS footer_note text,
  ADD COLUMN IF NOT EXISTS cpd_hours_label text,
  ADD COLUMN IF NOT EXISTS show_seal boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_qr boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_border boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enable_digital_signatures boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS signatories jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS background_image_url text,
  ADD COLUMN IF NOT EXISTS seal_text text;

-- Populate metadata defaults on existing default template if missing
UPDATE public.certificate_templates
SET
  footer_note = COALESCE(footer_note, 'Verify authenticity online via the TSL Sustainability public certificate registry.'),
  cpd_hours_label = COALESCE(cpd_hours_label, '16 Executive CPD Hours'),
  seal_text = COALESCE(seal_text, 'TSL ACADEMY · ISSB TRAINING PARTNER')
WHERE footer_note IS NULL OR cpd_hours_label IS NULL OR seal_text IS NULL;

-- Seed 3 distinct event-type templates idempotently (by name) with 2 authentic TSL signatory slots
INSERT INTO public.certificate_templates (
  name,
  program_type,
  event_type,
  layout_style,
  description,
  orientation,
  primary_color,
  secondary_color,
  accent_color,
  border_style,
  background_pattern,
  logo_url,
  title_text,
  subtitle_text,
  body_template,
  footer_note,
  cpd_hours_label,
  show_seal,
  show_qr,
  show_qr_verification,
  show_border,
  enable_digital_signatures,
  signatories,
  seal_text,
  is_default
)
SELECT
  v.name,
  v.program_type,
  v.event_type,
  v.layout_style,
  v.description,
  'landscape',
  v.primary_color,
  v.secondary_color,
  v.accent_color,
  v.border_style,
  'guilloche_subtle',
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp',
  v.title_text,
  v.subtitle_text,
  v.body_template,
  'Issued in Accra, Ghana. Verify credential standing via the TSL Sustainability public verification portal or QR seal.',
  v.cpd_hours_label,
  true,
  true,
  true,
  true,
  true,
  '[
    {
      "name": "Dr.-Ing. Shelter Lotsu",
      "title": "Founder & CEO",
      "role": "Founder & CEO, TSL Sustainability",
      "organization": "TSL Sustainability",
      "signing_mode": "manual",
      "signature_url": null
    },
    {
      "name": "Ms. Abiba Nibalanaa Umar",
      "title": "Executive Coordinator",
      "role": "Executive Coordinator, TSL Academy",
      "organization": "TSL Academy",
      "signing_mode": "manual",
      "signature_url": null
    }
  ]'::jsonb,
  v.seal_text,
  false
FROM (
  VALUES
    (
      'IFRS & ESG Executive Workshop Certificate',
      'academy_workshop',
      'workshop',
      'classic_institutional',
      'Classic double-bordered institutional credential for IFRS S1/S2 preparer workshops and technical clinics.',
      '#024526',
      '#0C6460',
      '#B45309',
      'classic_double',
      'Certificate of Completion',
      'TSL Academy — ISSB Training Partner',
      'This certifies that {{recipient_name}} of {{organization}} has successfully completed the executive workshop {{program_title}} on {{completion_date}}.',
      '16 Executive CPD Hours',
      'TSL ACADEMY · ISSB TRAINING PARTNER'
    ),
    (
      'Africa ESG Summit Participation Credential',
      'flagship_summit',
      'summit',
      'gold_seal_summit',
      'High-profile gold-seal summit credential for delegates, panelists, and institutional speakers.',
      '#024526',
      '#14532D',
      '#B45309',
      'gold_ornate',
      'Certificate of Executive Participation',
      'Africa Global ESG & Sustainability Reporting Summit',
      'Presented to {{recipient_name}} of {{organization}} in recognition of active executive participation in {{program_title}} held on {{completion_date}}.',
      '12 Executive Summit Hours',
      'AFRICA GLOBAL ESG SUMMIT · ACCRA'
    ),
    (
      'TSL Academy Executive Masterclass CPD Certificate',
      'executive_masterclass',
      'masterclass',
      'modern_executive',
      'Modern architectural credential designed for board briefings, Scope 1 & 2 GHG labs, and ISSA 5000 assurance masterclasses.',
      '#0C6460',
      '#024526',
      '#B45309',
      'modern_minimal',
      'Executive Masterclass CPD Credential',
      'TSL Sustainability & TSL Academy',
      'This confirms that {{recipient_name}} of {{organization}} completed the executive masterclass {{program_title}} on {{completion_date}}, fulfilling institutional continuing professional development criteria.',
      '8 Executive Masterclass CPD Hours',
      'TSL ACADEMY · ACCRA, GHANA'
    )
) AS v(
  name,
  program_type,
  event_type,
  layout_style,
  description,
  primary_color,
  secondary_color,
  accent_color,
  border_style,
  title_text,
  subtitle_text,
  body_template,
  cpd_hours_label,
  seal_text
)
WHERE NOT EXISTS (
  SELECT 1 FROM public.certificate_templates ct WHERE ct.name = v.name
);

-- Ensure seeded 011 certificate template signatories carry title + organization alongside role
UPDATE public.certificate_templates
SET signatories = '[
  {
    "name": "Dr.-Ing. Shelter Lotsu",
    "title": "Founder & CEO",
    "role": "Founder & CEO, TSL Sustainability",
    "organization": "TSL Sustainability",
    "signing_mode": "manual",
    "signature_url": null
  },
  {
    "name": "Ms. Abiba Nibalanaa Umar",
    "title": "Executive Coordinator",
    "role": "Executive Coordinator, TSL Academy",
    "organization": "TSL Academy",
    "signing_mode": "manual",
    "signature_url": null
  }
]'::jsonb
WHERE name IN (
  'IFRS & ESG Executive Workshop Certificate',
  'Africa ESG Summit Participation Credential',
  'TSL Academy Executive Masterclass CPD Certificate'
)
AND jsonb_typeof(signatories) = 'array'
AND jsonb_array_length(signatories) = 2
AND NOT (signatories->0 ? 'title');

-- Enhance verify_certificate() so valid verifications include the safe linked template layout inside rendered_metadata
-- (preserves exact return signature and NEVER exposes recipient_email)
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
    COALESCE(ic.rendered_metadata, '{}'::jsonb) ||
      CASE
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
            'signatories', ct.signatories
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
-- 6. SYSTEM BACKUPS AUDIT LEDGER
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.system_backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  backup_type text NOT NULL DEFAULT 'full_snapshot',
  schema_version text NOT NULL DEFAULT '011',
  table_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_rows integer NOT NULL DEFAULT 0,
  byte_size bigint NOT NULL DEFAULT 0,
  sha256_hash text NOT NULL,
  status text NOT NULL DEFAULT 'completed',
  notes text,
  restored_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_system_backups_created_at
  ON public.system_backups (created_at DESC);

REVOKE ALL ON TABLE public.system_backups FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.system_backups TO authenticated, service_role;

ALTER TABLE public.system_backups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS system_backups_staff_select ON public.system_backups;
CREATE POLICY system_backups_staff_select
  ON public.system_backups
  FOR SELECT
  TO authenticated
  USING ((SELECT private.has_permission('settings.manage')));

DROP POLICY IF EXISTS system_backups_staff_insert ON public.system_backups;
CREATE POLICY system_backups_staff_insert
  ON public.system_backups
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.has_permission('settings.manage')));

DROP POLICY IF EXISTS system_backups_staff_update ON public.system_backups;
CREATE POLICY system_backups_staff_update
  ON public.system_backups
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_permission('settings.manage')))
  WITH CHECK ((SELECT private.has_permission('settings.manage')));

DROP POLICY IF EXISTS system_backups_staff_delete ON public.system_backups;
CREATE POLICY system_backups_staff_delete
  ON public.system_backups
  FOR DELETE
  TO authenticated
  USING ((SELECT private.has_permission('settings.manage')));

-- ============================================================================
-- 7. FIRST-PARTY ANALYTICS EVENTS (SEO, AI Discovery & CTA Conversion Funnels)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.analytics_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  event_type text NOT NULL
    CHECK (event_type IN (
      'page_view',
      'cta_click',
      'form_open',
      'form_submit',
      'registration_started',
      'registration_completed',
      'payment_completed',
      'search',
      'outbound_click'
    )),
  path text NOT NULL,
  cta_id text,
  cta_label text,
  referrer_host text,
  traffic_source text NOT NULL DEFAULT 'direct'
    CHECK (traffic_source IN (
      'organic_search',
      'ai_search',
      'direct',
      'social',
      'referral',
      'campaign'
    )),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  device_type text NOT NULL DEFAULT 'desktop',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at
  ON public.analytics_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_type_created
  ON public.analytics_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_source_created
  ON public.analytics_events (traffic_source, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_path
  ON public.analytics_events (path);

REVOKE ALL ON TABLE public.analytics_events FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.analytics_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.analytics_events TO service_role;

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_events_staff_select ON public.analytics_events;
CREATE POLICY analytics_events_staff_select
  ON public.analytics_events
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('settings.view'))
    OR (SELECT private.has_permission('marketing.view'))
  );

-- ============================================================================
-- 8. CORE WEB VITALS TELEMETRY (LCP, INP, CLS, FCP, TTFB)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.web_vitals_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path text NOT NULL,
  metric_name text NOT NULL
    CHECK (metric_name IN ('LCP', 'INP', 'CLS', 'FCP', 'TTFB')),
  metric_value numeric(10,3) NOT NULL,
  rating text NOT NULL
    CHECK (rating IN ('good', 'needs-improvement', 'poor')),
  device_type text NOT NULL DEFAULT 'desktop',
  navigation_type text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_web_vitals_metric_created
  ON public.web_vitals_metrics (metric_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_web_vitals_path
  ON public.web_vitals_metrics (path);

REVOKE ALL ON TABLE public.web_vitals_metrics FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.web_vitals_metrics TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.web_vitals_metrics TO service_role;

ALTER TABLE public.web_vitals_metrics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS web_vitals_metrics_staff_select ON public.web_vitals_metrics;
CREATE POLICY web_vitals_metrics_staff_select
  ON public.web_vitals_metrics
  FOR SELECT
  TO authenticated
  USING ((SELECT private.has_permission('settings.view')));

-- ============================================================================
-- 9. HARDENED DB & STORAGE OBSERVABILITY RPC (admin_get_db_storage_metrics)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_get_db_storage_metrics()
RETURNS jsonb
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
  v_db_size bigint;
  v_db_size_pretty text;
  v_active_conns integer;
  v_max_conns integer;
  v_pg_version text;
  v_total_tables integer;
  v_rls_tables integer;
  v_tables jsonb;
  v_storage_count integer;
  v_storage_bytes bigint;
  v_mime_breakdown jsonb;
  v_largest_files jsonb;
BEGIN
  IF NOT v_is_service_or_superuser
     AND NOT private.has_permission('settings.view') THEN
    RAISE EXCEPTION 'Access denied: settings.view permission required.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT
    pg_catalog.pg_database_size(pg_catalog.current_database()),
    pg_catalog.pg_size_pretty(pg_catalog.pg_database_size(pg_catalog.current_database()))
  INTO v_db_size, v_db_size_pretty;

  SELECT pg_catalog.count(*)::integer
  INTO v_active_conns
  FROM pg_catalog.pg_stat_activity
  WHERE datname = pg_catalog.current_database();

  SELECT COALESCE(NULLIF(pg_catalog.current_setting('max_connections', true), ''), '0')::integer
  INTO v_max_conns;

  SELECT pg_catalog.version() INTO v_pg_version;

  SELECT
    pg_catalog.count(*)::integer,
    pg_catalog.count(*) FILTER (WHERE c.relrowsecurity)::integer
  INTO v_total_tables, v_rls_tables
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r';

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'table_name', t.table_name,
        'row_estimate', t.row_estimate,
        'total_bytes', t.total_bytes,
        'table_bytes', t.table_bytes,
        'index_bytes', t.index_bytes,
        'dead_tuples', t.dead_tuples,
        'last_autovacuum', t.last_autovacuum
      )
      ORDER BY t.total_bytes DESC, t.table_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_tables
  FROM (
    SELECT
      c.relname AS table_name,
      GREATEST(COALESCE(s.n_live_tup, GREATEST(c.reltuples::bigint, 0)), 0) AS row_estimate,
      pg_catalog.pg_total_relation_size(c.oid) AS total_bytes,
      pg_catalog.pg_table_size(c.oid) AS table_bytes,
      pg_catalog.pg_indexes_size(c.oid) AS index_bytes,
      COALESCE(s.n_dead_tup, 0) AS dead_tuples,
      s.last_autovacuum
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_catalog.pg_stat_user_tables s ON s.relid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
  ) t;

  SELECT
    pg_catalog.count(*)::integer,
    COALESCE(
      pg_catalog.sum(
        CASE
          WHEN (o.metadata ->> 'size') ~ '^[0-9]+$' THEN (o.metadata ->> 'size')::bigint
          ELSE 0
        END
      ),
      0
    )::bigint
  INTO v_storage_count, v_storage_bytes
  FROM storage.objects o
  WHERE o.bucket_id = 'tsl-media';

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'mimetype', m.mimetype,
        'count', m.file_count,
        'bytes', m.total_bytes
      )
      ORDER BY m.total_bytes DESC, m.mimetype ASC
    ),
    '[]'::jsonb
  )
  INTO v_mime_breakdown
  FROM (
    SELECT
      COALESCE(NULLIF(o.metadata ->> 'mimetype', ''), 'application/octet-stream') AS mimetype,
      pg_catalog.count(*)::integer AS file_count,
      COALESCE(
        pg_catalog.sum(
          CASE
            WHEN (o.metadata ->> 'size') ~ '^[0-9]+$' THEN (o.metadata ->> 'size')::bigint
            ELSE 0
          END
        ),
        0
      )::bigint AS total_bytes
    FROM storage.objects o
    WHERE o.bucket_id = 'tsl-media'
    GROUP BY 1
  ) m;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'name', f.name,
        'size_bytes', f.size_bytes,
        'mimetype', f.mimetype,
        'updated_at', f.updated_at
      )
      ORDER BY f.size_bytes DESC, f.name ASC
    ),
    '[]'::jsonb
  )
  INTO v_largest_files
  FROM (
    SELECT
      o.name,
      CASE
        WHEN (o.metadata ->> 'size') ~ '^[0-9]+$' THEN (o.metadata ->> 'size')::bigint
        ELSE 0
      END AS size_bytes,
      COALESCE(NULLIF(o.metadata ->> 'mimetype', ''), 'application/octet-stream') AS mimetype,
      o.updated_at
    FROM storage.objects o
    WHERE o.bucket_id = 'tsl-media'
    ORDER BY 2 DESC, o.name ASC
    LIMIT 10
  ) f;

  RETURN pg_catalog.jsonb_build_object(
    'database_size_bytes', COALESCE(v_db_size, 0),
    'database_size_pretty', COALESCE(v_db_size_pretty, '0 bytes'),
    'active_connections', COALESCE(v_active_conns, 0),
    'max_connections', COALESCE(v_max_conns, 0),
    'postgres_version', COALESCE(v_pg_version, ''),
    'total_public_tables', COALESCE(v_total_tables, 0),
    'rls_enabled_tables', COALESCE(v_rls_tables, 0),
    'tables', COALESCE(v_tables, '[]'::jsonb),
    'storage', pg_catalog.jsonb_build_object(
      'bucket_id', 'tsl-media',
      'object_count', COALESCE(v_storage_count, 0),
      'total_bytes', COALESCE(v_storage_bytes, 0),
      'mime_breakdown', COALESCE(v_mime_breakdown, '[]'::jsonb),
      'largest_files', COALESCE(v_largest_files, '[]'::jsonb)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_db_storage_metrics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_db_storage_metrics() TO authenticated, service_role;

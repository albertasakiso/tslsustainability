-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 012: Venue Entrance Self-Check-In QR & Live Badge Print Queue
-- ============================================================================
-- Idempotent migration supporting:
--   1. Public venue entrance QR self-check-in methods ('self_qr', 'self_qr_walkin')
--   2. Real-time front-desk badge print queue columns on registration_attendees
--   3. Supabase Realtime publication for attendance_logs & registration_attendees
-- ============================================================================

-- 1. Widen public.attendance_logs.method CHECK constraint safely
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT c.conname
    INTO v_constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
   WHERE n.nspname = 'public'
     AND t.relname = 'attendance_logs'
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) ILIKE '%method%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.attendance_logs DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  ALTER TABLE public.attendance_logs
    ADD CONSTRAINT attendance_logs_method_check
    CHECK (method IN ('qr_scan', 'manual', 'self_qr', 'self_qr_walkin'));
END $$;

-- 2. Add badge print queue & venue role metadata on public.registration_attendees
ALTER TABLE public.registration_attendees
  ADD COLUMN IF NOT EXISTS badge_print_requested boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS badge_print_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS attendee_role text NOT NULL DEFAULT 'delegate',
  ADD COLUMN IF NOT EXISTS checkin_source text NOT NULL DEFAULT 'staff';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'registration_attendees'
       AND c.conname = 'registration_attendees_role_check'
  ) THEN
    ALTER TABLE public.registration_attendees
      ADD CONSTRAINT registration_attendees_role_check
      CHECK (attendee_role IN ('delegate', 'speaker', 'vip', 'sponsor', 'faculty', 'staff', 'media'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'registration_attendees'
       AND c.conname = 'registration_attendees_checkin_source_check'
  ) THEN
    ALTER TABLE public.registration_attendees
      ADD CONSTRAINT registration_attendees_checkin_source_check
      CHECK (checkin_source IN ('staff', 'self_qr', 'self_qr_walkin', 'feature_phone'));
  END IF;
END $$;

-- Helpful partial index for instant live Kiosk Badge Print Queue queries
CREATE INDEX IF NOT EXISTS idx_registration_attendees_badge_queue
  ON public.registration_attendees (event_id, badge_print_requested_at DESC)
  WHERE checked_in = true AND badge_printed = false;

-- 3. Enable Supabase Realtime on attendance_logs and registration_attendees so Admin Kiosk
--    receives immediate arrival push notifications when participants scan the Venue Entrance QR
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['attendance_logs', 'registration_attendees']
  LOOP
    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;

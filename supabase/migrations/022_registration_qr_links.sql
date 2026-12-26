-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 022: Expiring Registration QR Links for Events, Activities,
--                Academy Programmes & Courses (public.registration_qr_links)
-- Target: PostgreSQL 17 (Supabase) — 100% Idempotent
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Core Table: public.registration_qr_links
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.registration_qr_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  short_code text NOT NULL UNIQUE
    CHECK (short_code ~ '^[A-Za-z0-9_-]{4,32}$'),
  target_type text NOT NULL
    CHECK (target_type IN ('event', 'academy_program')),
  event_id uuid REFERENCES public.events(id) ON DELETE CASCADE,
  program_id uuid REFERENCES public.academy_programs(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Primary Registration Flyer QR',
  auto_expire_with_event boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  is_revoked boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  scan_count integer NOT NULL DEFAULT 0 CHECK (scan_count >= 0),
  last_scanned_at timestamptz,
  utm_source text NOT NULL DEFAULT 'flyer_qr',
  utm_medium text NOT NULL DEFAULT 'qr_code',
  utm_campaign text,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registration_qr_links_target_ref_check CHECK (
    (target_type = 'event' AND event_id IS NOT NULL AND program_id IS NULL)
    OR (target_type = 'academy_program' AND program_id IS NOT NULL AND event_id IS NULL)
  )
);

-- Ensure constraint exists even if table was pre-created in an earlier draft
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.registration_qr_links'::regclass
      AND conname = 'registration_qr_links_target_ref_check'
  ) THEN
    ALTER TABLE public.registration_qr_links
      ADD CONSTRAINT registration_qr_links_target_ref_check CHECK (
        (target_type = 'event' AND event_id IS NOT NULL AND program_id IS NULL)
        OR (target_type = 'academy_program' AND program_id IS NOT NULL AND event_id IS NULL)
      );
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Updated-At Trigger
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_registration_qr_links_updated_at ON public.registration_qr_links;
CREATE TRIGGER trg_registration_qr_links_updated_at
  BEFORE UPDATE ON public.registration_qr_links
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Performance & Integrity Indexes (100% FK Coverage + Case-Insensitive Code)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_registration_qr_links_event_id
  ON public.registration_qr_links (event_id, created_at DESC)
  WHERE event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_registration_qr_links_program_id
  ON public.registration_qr_links (program_id, created_at DESC)
  WHERE program_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_registration_qr_links_created_by
  ON public.registration_qr_links (created_by)
  WHERE created_by IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_qr_links_active_code
  ON public.registration_qr_links (lower(short_code));

-- ----------------------------------------------------------------------------
-- 4. Least-Privilege Grants & Row-Level Security
--    Public /q/:code scans resolve exclusively through GET /api/qr-links
--    (service_role + rate limits + authoritative expiry enforcement), so anon
--    receives ZERO direct table access.
-- ----------------------------------------------------------------------------
ALTER TABLE public.registration_qr_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.registration_qr_links FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.registration_qr_links TO authenticated, service_role;

DROP POLICY IF EXISTS registration_qr_links_staff_select ON public.registration_qr_links;
CREATE POLICY registration_qr_links_staff_select
  ON public.registration_qr_links
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_permission('events.view'))
    OR (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.view'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('cms.manage'))
    OR (SELECT private.has_permission('marketing.view'))
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.view'))
    OR (SELECT private.has_permission('settings.manage'))
  );

DROP POLICY IF EXISTS registration_qr_links_staff_manage ON public.registration_qr_links;
DROP POLICY IF EXISTS registration_qr_links_staff_insert ON public.registration_qr_links;
CREATE POLICY registration_qr_links_staff_insert
  ON public.registration_qr_links
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('cms.manage'))
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
  );

DROP POLICY IF EXISTS registration_qr_links_staff_update ON public.registration_qr_links;
CREATE POLICY registration_qr_links_staff_update
  ON public.registration_qr_links
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('cms.manage'))
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
  )
  WITH CHECK (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('cms.manage'))
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
  );

DROP POLICY IF EXISTS registration_qr_links_staff_delete ON public.registration_qr_links;
CREATE POLICY registration_qr_links_staff_delete
  ON public.registration_qr_links
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.has_permission('events.manage'))
    OR (SELECT private.has_permission('cms.edit'))
    OR (SELECT private.has_permission('cms.manage'))
    OR (SELECT private.has_permission('marketing.manage'))
    OR (SELECT private.has_permission('settings.manage'))
  );

-- ----------------------------------------------------------------------------
-- 5. Atomic Scan Counter RPC (strictly service_role executable)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.increment_qr_link_scan(p_link_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_link_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.registration_qr_links
  SET
    scan_count = scan_count + 1,
    last_scanned_at = now()
  WHERE id = p_link_id;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_qr_link_scan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_qr_link_scan(uuid) TO service_role;

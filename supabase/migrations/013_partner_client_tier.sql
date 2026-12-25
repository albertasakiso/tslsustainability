-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 013: Corporate / Institutional Client Tier & Event Badge Flag
--                on public.partners_sponsors
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: Safe to re-run without altering or overwriting existing rows.
-- ============================================================================

-- 1. Safely widen public.partners_sponsors.category CHECK constraint to add 'client'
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
     AND t.relname = 'partners_sponsors'
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) ILIKE '%category%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.partners_sponsors DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  ALTER TABLE public.partners_sponsors
    ADD CONSTRAINT partners_sponsors_category_check
    CHECK (category IN (
      'strategic_partner',
      'regulatory_partner',
      'training_partner',
      'client',
      'platinum_sponsor',
      'gold_sponsor',
      'silver_sponsor',
      'institutional_sponsor',
      'media_partner'
    ));
END $$;

-- 2. Add show_on_event_badges flag for badge sponsor strips (non-destructive)
ALTER TABLE public.partners_sponsors
  ADD COLUMN IF NOT EXISTS show_on_event_badges boolean NOT NULL DEFAULT false;

-- 3. Partial index optimizing published badge sponsor strip lookups per event
CREATE INDEX IF NOT EXISTS idx_partners_sponsors_event_badges
  ON public.partners_sponsors (event_id, display_order, name)
  WHERE is_published = true AND show_on_event_badges = true;

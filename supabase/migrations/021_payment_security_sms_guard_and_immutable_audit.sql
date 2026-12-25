-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 021: Payment Fraud Prevention & Idempotency, SMS Anti-Pumping Guard,
--                Cloudflare Turnstile Staging, and Tamper-Evident SHA-256
--                Hash-Chained Immutable Audit & Forensic Event Ledgers
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: 100% safe to re-run (--force) without duplicates or data loss.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ============================================================================
-- A. TAMPER-EVIDENT SHA-256 HASH-CHAINED public.audit_logs
--    + FORENSIC NO-DELETE GUARD ON public.payment_webhook_events
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.audit_logs_seq_id_seq
  START WITH 1
  INCREMENT BY 1
  MINVALUE 1;

-- Drop cascading FK on audit_logs.actor_id so hard-deleting a user NEVER
-- triggers ON DELETE SET NULL mutations that would corrupt the SHA-256 chain.
ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_actor_id_fkey;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS seq_id bigint,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS ip_hash text,
  ADD COLUMN IF NOT EXISTS user_agent text,
  ADD COLUMN IF NOT EXISTS request_id text,
  ADD COLUMN IF NOT EXISTS prev_hash text,
  ADD COLUMN IF NOT EXISTS entry_hash text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'audit_logs'
      AND c.conname = 'audit_logs_category_check'
  ) THEN
    ALTER TABLE public.audit_logs
      ADD CONSTRAINT audit_logs_category_check
      CHECK (category IN (
        'auth', 'payment', 'sms', 'email', 'fraud', 'security',
        'config', 'admin', 'cms', 'events', 'compliance', 'system'
      ));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'audit_logs'
      AND c.conname = 'audit_logs_severity_check'
  ) THEN
    ALTER TABLE public.audit_logs
      ADD CONSTRAINT audit_logs_severity_check
      CHECK (severity IN ('info', 'warning', 'high', 'critical'));
  END IF;
END $$;

-- Deterministic SHA-256 canonical digest helper (IMMUTABLE, empty search_path)
CREATE OR REPLACE FUNCTION private.compute_audit_entry_hash(
  p_seq_id bigint,
  p_prev_hash text,
  p_actor_id uuid,
  p_actor_email text,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_summary text,
  p_category text,
  p_severity text,
  p_ip_hash text,
  p_metadata jsonb,
  p_created_at timestamptz
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT encode(
    extensions.digest(
      convert_to(
        concat_ws(
          '|',
          COALESCE(p_seq_id::text, ''),
          COALESCE(p_prev_hash, 'GENESIS'),
          COALESCE(p_actor_id::text, ''),
          COALESCE(p_actor_email, ''),
          COALESCE(p_action, ''),
          COALESCE(p_entity_type, ''),
          COALESCE(p_entity_id, ''),
          COALESCE(p_summary, ''),
          COALESCE(p_category, 'system'),
          COALESCE(p_severity, 'info'),
          COALESCE(p_ip_hash, ''),
          COALESCE(p_metadata::text, '{}'),
          COALESCE(to_char(p_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), '')
        ),
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );
$$;

REVOKE ALL ON FUNCTION private.compute_audit_entry_hash(
  bigint, text, uuid, text, text, text, text, text, text, text, text, jsonb, timestamptz
) FROM PUBLIC, anon, authenticated;

-- Temporarily drop immutability trigger so idempotent --force backfill can run cleanly
DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;

-- Backfill any audit_logs rows missing seq_id, prev_hash, or entry_hash in chronological order
DO $$
DECLARE
  v_prev_hash text := 'GENESIS';
  v_max_seq bigint := 0;
  v_next_seq bigint;
  v_entry_hash text;
  v_row record;
BEGIN
  PERFORM pg_advisory_xact_lock(7283910421);

  SELECT al.seq_id, al.entry_hash
  INTO v_max_seq, v_prev_hash
  FROM public.audit_logs al
  WHERE al.seq_id IS NOT NULL
    AND al.entry_hash IS NOT NULL
    AND al.prev_hash IS NOT NULL
  ORDER BY al.seq_id DESC
  LIMIT 1;

  v_max_seq := COALESCE(v_max_seq, 0);
  v_prev_hash := COALESCE(v_prev_hash, 'GENESIS');

  IF v_max_seq > 0 THEN
    PERFORM setval('public.audit_logs_seq_id_seq', v_max_seq, true);
  END IF;

  FOR v_row IN
    SELECT
      id,
      seq_id,
      actor_id,
      actor_email,
      action,
      entity_type,
      entity_id,
      summary,
      COALESCE(category, 'system') AS category,
      COALESCE(severity, 'info') AS severity,
      ip_hash,
      COALESCE(metadata, '{}'::jsonb) AS metadata,
      created_at
    FROM public.audit_logs
    WHERE seq_id IS NULL
       OR prev_hash IS NULL
       OR entry_hash IS NULL
    ORDER BY created_at ASC, id ASC
  LOOP
    v_next_seq := COALESCE(v_row.seq_id, nextval('public.audit_logs_seq_id_seq'));
    v_entry_hash := private.compute_audit_entry_hash(
      v_next_seq,
      v_prev_hash,
      v_row.actor_id,
      v_row.actor_email,
      v_row.action,
      v_row.entity_type,
      v_row.entity_id,
      v_row.summary,
      v_row.category,
      v_row.severity,
      v_row.ip_hash,
      v_row.metadata,
      v_row.created_at
    );

    UPDATE public.audit_logs
    SET
      seq_id = v_next_seq,
      prev_hash = v_prev_hash,
      entry_hash = v_entry_hash
    WHERE id = v_row.id;

    v_prev_hash := v_entry_hash;
  END LOOP;

  SELECT COALESCE(max(seq_id), 0) INTO v_max_seq FROM public.audit_logs;
  IF v_max_seq > 0 THEN
    PERFORM setval('public.audit_logs_seq_id_seq', v_max_seq, true);
  END IF;
END $$;

ALTER TABLE public.audit_logs
  ALTER COLUMN seq_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_audit_logs_seq_id
  ON public.audit_logs (seq_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_category_created
  ON public.audit_logs (category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_severity_created
  ON public.audit_logs (severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_ip_hash
  ON public.audit_logs (ip_hash)
  WHERE ip_hash IS NOT NULL;

-- Hash-chaining BEFORE INSERT trigger serialized via transaction-scoped advisory lock
CREATE OR REPLACE FUNCTION private.audit_logs_hash_chain_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prev_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(7283910421);

  NEW.created_at := COALESCE(NEW.created_at, now());
  NEW.category := COALESCE(NULLIF(btrim(NEW.category), ''), 'system');
  NEW.severity := COALESCE(NULLIF(btrim(NEW.severity), ''), 'info');
  NEW.metadata := COALESCE(NEW.metadata, '{}'::jsonb);

  IF NEW.seq_id IS NULL THEN
    NEW.seq_id := nextval('public.audit_logs_seq_id_seq');
  END IF;

  SELECT al.entry_hash
  INTO v_prev_hash
  FROM public.audit_logs al
  ORDER BY al.seq_id DESC
  LIMIT 1;

  NEW.prev_hash := COALESCE(v_prev_hash, 'GENESIS');
  NEW.entry_hash := private.compute_audit_entry_hash(
    NEW.seq_id,
    NEW.prev_hash,
    NEW.actor_id,
    NEW.actor_email,
    NEW.action,
    NEW.entity_type,
    NEW.entity_id,
    NEW.summary,
    NEW.category,
    NEW.severity,
    NEW.ip_hash,
    NEW.metadata,
    NEW.created_at
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.audit_logs_hash_chain_trigger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_logs_hash_chain ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_hash_chain
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.audit_logs_hash_chain_trigger();

-- Strict append-only immutability trigger on public.audit_logs
CREATE OR REPLACE FUNCTION private.audit_logs_immutable_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Audit log records are strictly append-only and cannot be modified or deleted.'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE ALL ON FUNCTION private.audit_logs_immutable_trigger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.audit_logs_immutable_trigger();

-- Prevent deletion of forensic payment webhook logs (allow status UPDATE during processing)
CREATE OR REPLACE FUNCTION private.payment_webhook_events_no_delete_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Payment webhook event records are forensic logs and cannot be deleted.'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE ALL ON FUNCTION private.payment_webhook_events_no_delete_trigger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_payment_webhook_events_no_delete ON public.payment_webhook_events;
CREATE TRIGGER trg_payment_webhook_events_no_delete
  BEFORE DELETE ON public.payment_webhook_events
  FOR EACH ROW
  EXECUTE FUNCTION private.payment_webhook_events_no_delete_trigger();

-- Cryptographic Chain Integrity Verification RPC
CREATE OR REPLACE FUNCTION public.verify_audit_log_chain(p_limit integer DEFAULT 5000)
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
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 5000), 1), 100000);
  v_total_rows bigint := 0;
  v_start_seq bigint := 0;
  v_expected_prev text := 'GENESIS';
  v_checked integer := 0;
  v_first_seq bigint := NULL;
  v_last_seq bigint := NULL;
  v_recomputed text;
  v_row record;
BEGIN
  IF NOT v_is_service_or_superuser
     AND NOT private.has_permission('audit.view')
     AND NOT private.has_permission('settings.manage') THEN
    RAISE EXCEPTION 'Access denied: audit.view or settings.manage permission required.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT pg_catalog.count(*) INTO v_total_rows FROM public.audit_logs;

  IF v_total_rows = 0 THEN
    RETURN pg_catalog.jsonb_build_object(
      'intact', true,
      'total_checked', 0,
      'first_seq', NULL,
      'last_seq', NULL,
      'broken_seq', NULL,
      'broken_id', NULL,
      'reason', NULL,
      'checked_at', now()
    );
  END IF;

  IF v_total_rows > v_limit THEN
    -- Anchor on the hash immediately preceding the most recent p_limit rows
    SELECT sub.seq_id
    INTO v_start_seq
    FROM (
      SELECT al.seq_id
      FROM public.audit_logs al
      ORDER BY al.seq_id DESC
      LIMIT v_limit
    ) sub
    ORDER BY sub.seq_id ASC
    LIMIT 1;

    SELECT al.entry_hash
    INTO v_expected_prev
    FROM public.audit_logs al
    WHERE al.seq_id < v_start_seq
    ORDER BY al.seq_id DESC
    LIMIT 1;

    v_expected_prev := COALESCE(v_expected_prev, 'GENESIS');
  END IF;

  FOR v_row IN
    SELECT
      al.id,
      al.seq_id,
      al.prev_hash,
      al.entry_hash,
      al.actor_id,
      al.actor_email,
      al.action,
      al.entity_type,
      al.entity_id,
      al.summary,
      al.category,
      al.severity,
      al.ip_hash,
      al.metadata,
      al.created_at
    FROM public.audit_logs al
    WHERE (v_total_rows <= v_limit OR al.seq_id >= v_start_seq)
    ORDER BY al.seq_id ASC
    LIMIT v_limit
  LOOP
    IF v_first_seq IS NULL THEN
      v_first_seq := v_row.seq_id;
    END IF;

    IF v_row.prev_hash IS DISTINCT FROM v_expected_prev THEN
      RETURN pg_catalog.jsonb_build_object(
        'intact', false,
        'total_checked', v_checked,
        'first_seq', v_first_seq,
        'last_seq', v_last_seq,
        'broken_seq', v_row.seq_id,
        'broken_id', v_row.id,
        'reason', 'Previous hash link mismatch at sequence #' || v_row.seq_id::text,
        'checked_at', now()
      );
    END IF;

    v_recomputed := private.compute_audit_entry_hash(
      v_row.seq_id,
      v_row.prev_hash,
      v_row.actor_id,
      v_row.actor_email,
      v_row.action,
      v_row.entity_type,
      v_row.entity_id,
      v_row.summary,
      v_row.category,
      v_row.severity,
      v_row.ip_hash,
      v_row.metadata,
      v_row.created_at
    );

    IF v_row.entry_hash IS DISTINCT FROM v_recomputed THEN
      RETURN pg_catalog.jsonb_build_object(
        'intact', false,
        'total_checked', v_checked,
        'first_seq', v_first_seq,
        'last_seq', v_last_seq,
        'broken_seq', v_row.seq_id,
        'broken_id', v_row.id,
        'reason', 'Entry digest mismatch at sequence #' || v_row.seq_id::text,
        'checked_at', now()
      );
    END IF;

    v_expected_prev := v_row.entry_hash;
    v_last_seq := v_row.seq_id;
    v_checked := v_checked + 1;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'intact', true,
    'total_checked', v_checked,
    'first_seq', v_first_seq,
    'last_seq', v_last_seq,
    'broken_seq', NULL,
    'broken_id', NULL,
    'reason', NULL,
    'checked_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_audit_log_chain(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_audit_log_chain(integer) TO authenticated, service_role;

-- ============================================================================
-- B. PAYMENT FRAUD PREVENTION & IDEMPOTENCY ON public.payment_transactions
-- ============================================================================

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS gateway_transaction_id text,
  ADD COLUMN IF NOT EXISTS gateway_mode text,
  ADD COLUMN IF NOT EXISTS client_ip_hash text,
  ADD COLUMN IF NOT EXISTS risk_score integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS risk_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS fraud_status text NOT NULL DEFAULT 'clear',
  ADD COLUMN IF NOT EXISTS reconciled_by text,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'payment_transactions'
      AND c.conname = 'payment_transactions_gateway_mode_check'
  ) THEN
    ALTER TABLE public.payment_transactions
      ADD CONSTRAINT payment_transactions_gateway_mode_check
      CHECK (gateway_mode IS NULL OR gateway_mode IN ('sandbox', 'live'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'payment_transactions'
      AND c.conname = 'payment_transactions_risk_score_check'
  ) THEN
    ALTER TABLE public.payment_transactions
      ADD CONSTRAINT payment_transactions_risk_score_check
      CHECK (risk_score >= 0 AND risk_score <= 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'payment_transactions'
      AND c.conname = 'payment_transactions_fraud_status_check'
  ) THEN
    ALTER TABLE public.payment_transactions
      ADD CONSTRAINT payment_transactions_fraud_status_check
      CHECK (fraud_status IN ('clear', 'flagged', 'blocked', 'reviewed'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_transactions_provider_gateway_tx
  ON public.payment_transactions (provider_key, gateway_transaction_id)
  WHERE gateway_transaction_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_transactions_idempotency_key
  ON public.payment_transactions (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_transactions_ip_created
  ON public.payment_transactions (client_ip_hash, created_at DESC)
  WHERE client_ip_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_transactions_reg_provider_status
  ON public.payment_transactions (registration_id, provider_key, status);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_fraud_status
  ON public.payment_transactions (fraud_status, created_at DESC)
  WHERE fraud_status <> 'clear';

-- ============================================================================
-- C. SINGLETON payment_sms_security_settings (id = 1),
--    IMMUTABLE sms_dispatch_logs & IMMUTABLE payment_fraud_events
-- ============================================================================

-- C1. Singleton Payment, SMS Anti-Pumping & Turnstile Security Settings
CREATE TABLE IF NOT EXISTS public.payment_sms_security_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  payments_kill_switch boolean NOT NULL DEFAULT false,
  enforce_key_mode_parity boolean NOT NULL DEFAULT true,
  require_webhook_secret_for_live boolean NOT NULL DEFAULT true,
  paystack_verify_source_ip boolean NOT NULL DEFAULT false,
  paystack_double_verify_webhook boolean NOT NULL DEFAULT true,
  max_initiations_per_ip_15m integer NOT NULL DEFAULT 10
    CHECK (max_initiations_per_ip_15m BETWEEN 1 AND 500),
  max_initiations_per_registration_hour integer NOT NULL DEFAULT 5
    CHECK (max_initiations_per_registration_hour BETWEEN 1 AND 100),
  max_verify_attempts_per_ip_15m integer NOT NULL DEFAULT 30
    CHECK (max_verify_attempts_per_ip_15m BETWEEN 1 AND 1000),
  high_value_alert_threshold_ghs numeric(12,2) NOT NULL DEFAULT 25000.00
    CHECK (high_value_alert_threshold_ghs >= 0),
  high_value_alert_threshold_usd numeric(12,2) NOT NULL DEFAULT 2000.00
    CHECK (high_value_alert_threshold_usd >= 0),
  blocked_ip_hashes text[] NOT NULL DEFAULT ARRAY[]::text[],
  blocked_email_domains text[] NOT NULL DEFAULT ARRAY[]::text[],
  outbound_sms_enabled boolean NOT NULL DEFAULT true,
  daily_outbound_sms_cap integer NOT NULL DEFAULT 200
    CHECK (daily_outbound_sms_cap BETWEEN 1 AND 100000),
  sms_max_per_recipient_hour integer NOT NULL DEFAULT 3
    CHECK (sms_max_per_recipient_hour BETWEEN 1 AND 50),
  sms_allowed_country_prefixes text[] NOT NULL DEFAULT ARRAY['233']::text[],
  sms_block_unpaid_external boolean NOT NULL DEFAULT true,
  sms_max_segments_per_message integer NOT NULL DEFAULT 3
    CHECK (sms_max_segments_per_message BETWEEN 1 AND 10),
  turnstile_enforcement_mode text NOT NULL DEFAULT 'auto_when_configured'
    CHECK (turnstile_enforcement_mode IN ('deferred_svg_only', 'auto_when_configured')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.payment_sms_security_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_payment_sms_security_settings_updated_at ON public.payment_sms_security_settings;
CREATE TRIGGER trg_payment_sms_security_settings_updated_at
  BEFORE UPDATE ON public.payment_sms_security_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.payment_sms_security_settings FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON TABLE public.payment_sms_security_settings TO authenticated;
GRANT ALL ON TABLE public.payment_sms_security_settings TO service_role;

ALTER TABLE public.payment_sms_security_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_sms_security_settings_admin_select ON public.payment_sms_security_settings;
CREATE POLICY payment_sms_security_settings_admin_select
  ON public.payment_sms_security_settings
  FOR SELECT
  TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

DROP POLICY IF EXISTS payment_sms_security_settings_admin_update ON public.payment_sms_security_settings;
CREATE POLICY payment_sms_security_settings_admin_update
  ON public.payment_sms_security_settings
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])))
  WITH CHECK ((SELECT private.has_any_role(ARRAY['super_admin', 'admin'])));

-- C2. Immutable SMS Dispatch & Anti-Pumping Ledger (public.sms_dispatch_logs)
CREATE TABLE IF NOT EXISTS public.sms_dispatch_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_key text NOT NULL,
  recipient_phone_masked text NOT NULL,
  recipient_phone_hash text NOT NULL,
  country_prefix text,
  context text NOT NULL DEFAULT 'general',
  status text NOT NULL CHECK (status IN ('sent', 'blocked', 'failed', 'test')),
  block_code text,
  segments integer NOT NULL DEFAULT 1,
  encoding text NOT NULL DEFAULT 'GSM-7',
  provider_message_id text,
  error_message text,
  actor_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_email text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sms_dispatch_logs_created_at
  ON public.sms_dispatch_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sms_dispatch_logs_phone_hash_created
  ON public.sms_dispatch_logs (recipient_phone_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sms_dispatch_logs_status_created
  ON public.sms_dispatch_logs (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sms_dispatch_logs_actor_id
  ON public.sms_dispatch_logs (actor_id)
  WHERE actor_id IS NOT NULL;

CREATE OR REPLACE FUNCTION private.sms_dispatch_logs_immutable_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Permit only PostgreSQL internal FK ON DELETE SET NULL clearing actor_id when a staff profile is deleted
  IF TG_OP = 'UPDATE'
     AND pg_trigger_depth() > 0
     AND OLD.actor_id IS NOT NULL
     AND NEW.actor_id IS NULL
     AND (to_jsonb(OLD) - 'actor_id') = (to_jsonb(NEW) - 'actor_id') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'SMS dispatch logs are strictly append-only and cannot be modified or deleted.'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE ALL ON FUNCTION private.sms_dispatch_logs_immutable_trigger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sms_dispatch_logs_immutable ON public.sms_dispatch_logs;
CREATE TRIGGER trg_sms_dispatch_logs_immutable
  BEFORE UPDATE OR DELETE ON public.sms_dispatch_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.sms_dispatch_logs_immutable_trigger();

REVOKE ALL ON TABLE public.sms_dispatch_logs FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.sms_dispatch_logs TO authenticated;
GRANT ALL ON TABLE public.sms_dispatch_logs TO service_role;

ALTER TABLE public.sms_dispatch_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sms_dispatch_logs_staff_select ON public.sms_dispatch_logs;
CREATE POLICY sms_dispatch_logs_staff_select
  ON public.sms_dispatch_logs
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'marketing_officer', 'finance_officer']))
    OR (SELECT private.has_permission('audit.view'))
    OR (SELECT private.has_permission('settings.view'))
  );

-- C3. Immutable Payment Fraud & Anomaly Ledger (public.payment_fraud_events)
CREATE TABLE IF NOT EXISTS public.payment_fraud_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  severity text NOT NULL DEFAULT 'warning'
    CHECK (severity IN ('info', 'warning', 'high', 'critical')),
  provider_key text,
  reference text,
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  ip_hash text,
  risk_score integer NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_fraud_events_created_at
  ON public.payment_fraud_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_fraud_events_severity_created
  ON public.payment_fraud_events (severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_fraud_events_provider_created
  ON public.payment_fraud_events (provider_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_fraud_events_ip_hash_created
  ON public.payment_fraud_events (ip_hash, created_at DESC)
  WHERE ip_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_fraud_events_registration_id
  ON public.payment_fraud_events (registration_id)
  WHERE registration_id IS NOT NULL;

CREATE OR REPLACE FUNCTION private.payment_fraud_events_immutable_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Permit only PostgreSQL internal FK ON DELETE SET NULL clearing registration_id when a registration is deleted
  IF TG_OP = 'UPDATE'
     AND pg_trigger_depth() > 0
     AND OLD.registration_id IS NOT NULL
     AND NEW.registration_id IS NULL
     AND (to_jsonb(OLD) - 'registration_id') = (to_jsonb(NEW) - 'registration_id') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Payment fraud event records are strictly append-only and cannot be modified or deleted.'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE ALL ON FUNCTION private.payment_fraud_events_immutable_trigger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_payment_fraud_events_immutable ON public.payment_fraud_events;
CREATE TRIGGER trg_payment_fraud_events_immutable
  BEFORE UPDATE OR DELETE ON public.payment_fraud_events
  FOR EACH ROW
  EXECUTE FUNCTION private.payment_fraud_events_immutable_trigger();

REVOKE ALL ON TABLE public.payment_fraud_events FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.payment_fraud_events TO authenticated;
GRANT ALL ON TABLE public.payment_fraud_events TO service_role;

ALTER TABLE public.payment_fraud_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_fraud_events_staff_select ON public.payment_fraud_events;
CREATE POLICY payment_fraud_events_staff_select
  ON public.payment_fraud_events
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.has_any_role(ARRAY['super_admin', 'admin', 'finance_officer']))
    OR (SELECT private.has_permission('finance.view'))
    OR (SELECT private.has_permission('audit.view'))
    OR (SELECT private.has_permission('settings.view'))
  );

-- ============================================================================
-- D. UPDATE public.admin_get_provider_secret_status()
--    Preserves exact signature; cleanly separates internal security/ops vault
--    keys ('backup_s3', 'ops_alerts', 'turnstile_security') into 'security' group.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_get_provider_secret_status()
RETURNS TABLE(provider_group text, provider_key text, configured_keys text[])
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (
    private.has_permission('finance.manage')
    OR private.has_permission('marketing.manage')
    OR private.has_permission('settings.manage')
  ) THEN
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
  WHERE private.has_permission('finance.manage') OR private.has_permission('settings.manage')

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
  WHERE np.provider_key NOT IN ('backup_s3', 'ops_alerts', 'turnstile_security')
    AND (private.has_permission('marketing.manage') OR private.has_permission('settings.manage'))

  UNION ALL

  SELECT
    'security'::text AS provider_group,
    np.provider_key,
    COALESCE((
      SELECT array_agg(k ORDER BY k)
      FROM jsonb_each_text(np.secret_config) AS kv(k, v)
      WHERE btrim(COALESCE(v, '')) <> ''
    ), ARRAY[]::text[]) AS configured_keys
  FROM public.notification_providers np
  WHERE np.provider_key IN ('backup_s3', 'ops_alerts', 'turnstile_security')
    AND private.has_permission('settings.manage');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_provider_secret_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_provider_secret_status() TO authenticated, service_role;

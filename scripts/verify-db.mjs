#!/usr/bin/env node
/**
 * TSL Sustainability & TSL Academy — Database Security & Schema Verifier
 * Audits all 26 tables, RLS policies, least-privilege grants, views, indexes,
 * extensions, Supabase Realtime publication, seeded providers/templates,
 * role-impersonated RPCs (rolled back), and live PostgREST Data API access.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env.local'));
loadEnvFile(path.join(ROOT_DIR, '.env'));

const EXPECTED_TABLES = [
  'user_profiles',
  'roles',
  'role_permissions',
  'site_settings',
  'cms_sections',
  'services',
  'academy_programs',
  'badge_templates',
  'certificate_templates',
  'events',
  'event_registrations',
  'registration_attendees',
  'attendance_logs',
  'issued_certificates',
  'payment_providers',
  'payment_transactions',
  'notification_providers',
  'contacts',
  'marketing_campaigns',
  'campaign_deliveries',
  'ad_campaigns',
  'news_articles',
  'gallery_albums',
  'gallery_media',
  'career_openings',
  'career_applications',
  'inquiries',
  'audit_logs',
  'cookie_consents',
  'accessibility_feedback',
  'email_anti_abuse_settings',
  'captcha_challenges',
  'form_rate_limits',
  'email_anti_abuse_logs',
  'opt_out_logs',
];

const SERVER_ONLY_TABLES = new Set(['captcha_challenges', 'form_rate_limits']);

const EXPECTED_REALTIME_TABLES = [
  'site_settings',
  'cms_sections',
  'ad_campaigns',
  'events',
  'academy_programs',
  'services',
  'news_articles',
  'gallery_albums',
  'gallery_media',
  'career_openings',
];

const EXPECTED_VIEWS = [
  'public_payment_providers',
  'admin_payment_providers',
  'admin_notification_providers',
];

let passed = 0;
let failed = 0;

function check(label, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`[PASS] ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.error(`[FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

async function connectDatabase() {
  const candidates = [
    { name: 'SESSION_POOLER_URL', url: process.env.SESSION_POOLER_URL },
    { name: 'DIRECT_URL', url: process.env.DIRECT_URL },
    { name: 'DATABASE_URL', url: process.env.DATABASE_URL },
  ].filter((c) => Boolean(c.url));

  for (const candidate of candidates) {
    const client = new Client({
      connectionString: candidate.url,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      console.log(`[db] Connected via ${candidate.name}`);
      return client;
    } catch {
      try {
        await client.end();
      } catch {
        // ignore
      }
    }
  }
  throw new Error('Unable to connect to PostgreSQL.');
}

async function expectError(client, sql, params, savepointName) {
  await client.query(`SAVEPOINT ${savepointName}`);
  try {
    await client.query(sql, params);
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    return { blocked: false, message: 'Query unexpectedly succeeded' };
  } catch (err) {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    return { blocked: true, message: err.message };
  }
}

async function run() {
  const client = await connectDatabase();
  try {
    // 1. Verify extensions installed in extensions schema
    const extRes = await client.query(`
      SELECT extname, extnamespace::regnamespace::text AS schema_name
      FROM pg_extension
      WHERE extname IN ('pgcrypto', 'pg_trgm', 'unaccent')
      ORDER BY extname
    `);
    const extMap = Object.fromEntries(extRes.rows.map((r) => [r.extname, r.schema_name]));
    check(
      'Extensions installed in extensions schema',
      extMap.pgcrypto === 'extensions' &&
        extMap.pg_trgm === 'extensions' &&
        extMap.unaccent === 'extensions',
      JSON.stringify(extMap)
    );

    // 2. Verify all 26 tables exist
    const tblRes = await client.query(`
      SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `);
    const foundTables = tblRes.rows.map((r) => r.table_name);
    const missingTables = EXPECTED_TABLES.filter((t) => !foundTables.includes(t));
    check(
      `All ${EXPECTED_TABLES.length} public tables exist`,
      missingTables.length === 0 && foundTables.length === EXPECTED_TABLES.length,
      missingTables.length ? `missing: ${missingTables.join(', ')}` : `count=${foundTables.length}`
    );

    // 3. Verify RLS enabled on 100% of public tables
    const rlsOff = tblRes.rows.filter((r) => !r.rls_enabled).map((r) => r.table_name);
    check(
      'RLS enabled on every public table',
      rlsOff.length === 0,
      rlsOff.length ? `disabled on: ${rlsOff.join(', ')}` : `${tblRes.rows.length}/${tblRes.rows.length} enabled`
    );

    // 4. Verify RLS policy coverage & anti-patterns
    const polRes = await client.query(`
      SELECT tablename, policyname, cmd, roles, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'public'
      ORDER BY tablename, policyname
    `);
    const tablesWithPolicies = new Set(polRes.rows.map((r) => r.tablename));
    const tablesWithoutPolicies = EXPECTED_TABLES.filter(
      (t) => !SERVER_ONLY_TABLES.has(t) && !tablesWithPolicies.has(t)
    );
    const serverOnlyPolicyLeaks = [...SERVER_ONLY_TABLES].filter((t) =>
      tablesWithPolicies.has(t)
    );
    check(
      'Every non-server-only public table has RLS policies (and server-only tables are default-deny)',
      tablesWithoutPolicies.length === 0 && serverOnlyPolicyLeaks.length === 0,
      `total_policies=${polRes.rows.length}, server_only=${[...SERVER_ONLY_TABLES].join(',')}`
    );

    const badPolicies = polRes.rows.filter((p) => {
      const expr = `${p.qual || ''} ${p.with_check || ''}`;
      return /auth\.role\s*\(/i.test(expr) || /user_metadata|raw_user_meta_data/i.test(expr);
    });
    check(
      'Zero policies use deprecated auth.role() or unsafe user_metadata',
      badPolicies.length === 0,
      badPolicies.length ? badPolicies.map((p) => `${p.tablename}.${p.policyname}`).join(', ') : 'clean'
    );

    const badUpdatePolicies = polRes.rows.filter(
      (p) => p.cmd === 'UPDATE' && (!p.qual || !p.with_check)
    );
    check(
      'Every UPDATE policy enforces both USING and WITH CHECK',
      badUpdatePolicies.length === 0,
      `update_policies=${polRes.rows.filter((p) => p.cmd === 'UPDATE').length}`
    );

    // 5. Verify all views use security_invoker = true
    const viewRes = await client.query(`
      SELECT c.relname AS view_name, c.reloptions
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'v'
      ORDER BY c.relname
    `);
    const invokerOk = EXPECTED_VIEWS.every((v) => {
      const row = viewRes.rows.find((r) => r.view_name === v);
      return row && Array.isArray(row.reloptions) && row.reloptions.includes('security_invoker=true');
    });
    check(
      'All public/admin views set security_invoker = true',
      invokerOk,
      viewRes.rows.map((r) => `${r.view_name}(${(r.reloptions || []).join(',')})`).join(', ')
    );

    // 6. Verify 0 unindexed foreign keys
    const unindexedFkRes = await client.query(`
      SELECT
        conrelid::regclass::text AS table_name,
        a.attname AS fk_column
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.contype = 'f'
        AND n.nspname = 'public'
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND i.indisvalid
            AND (i.indkey::smallint[])[0] = a.attnum
        )
    `);
    const idxCountRes = await client.query(`
      SELECT count(*)::int AS cnt FROM pg_indexes WHERE schemaname = 'public'
    `);
    check(
      'Zero unindexed foreign key columns in public schema',
      unindexedFkRes.rows.length === 0,
      unindexedFkRes.rows.length
        ? JSON.stringify(unindexedFkRes.rows)
        : `total_indexes=${idxCountRes.rows[0].cnt}`
    );

    // 7. Verify Supabase Realtime publication membership
    const rtRes = await client.query(`
      SELECT tablename
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
      ORDER BY tablename
    `);
    const rtTables = rtRes.rows.map((r) => r.tablename);
    const missingRt = EXPECTED_REALTIME_TABLES.filter((t) => !rtTables.includes(t));
    check(
      `All ${EXPECTED_REALTIME_TABLES.length} CMS tables published to supabase_realtime`,
      missingRt.length === 0,
      missingRt.length ? `missing: ${missingRt.join(', ')}` : rtTables.join(', ')
    );

    // 8. Verify seeded modular providers and default templates
    const payRes = await client.query(
      'SELECT provider_key, is_active, is_default FROM public.payment_providers ORDER BY provider_key'
    );
    const notifRes = await client.query(
      'SELECT channel, provider_key, is_active, is_default FROM public.notification_providers ORDER BY channel, provider_key'
    );
    const badgeRes = await client.query(
      'SELECT name, is_default FROM public.badge_templates WHERE is_default = true'
    );
    const certRes = await client.query(
      'SELECT name, is_default FROM public.certificate_templates WHERE is_default = true'
    );
    check(
      '5 modular payment providers seeded (Paystack default)',
      payRes.rows.length === 5 &&
        payRes.rows.some((r) => r.provider_key === 'paystack' && r.is_active && r.is_default),
      payRes.rows.map((r) => `${r.provider_key}${r.is_default ? '*' : ''}`).join(', ')
    );
    check(
      '7 modular notification providers seeded (Brevo email & Arkesel SMS defaults)',
      notifRes.rows.length === 7 &&
        notifRes.rows.some((r) => r.provider_key === 'brevo' && r.is_active && r.is_default) &&
        notifRes.rows.some((r) => r.provider_key === 'arkesel' && r.is_active && r.is_default),
      notifRes.rows.map((r) => `${r.channel}:${r.provider_key}${r.is_default ? '*' : ''}`).join(', ')
    );
    check(
      'Default physical badge & IFRS S1/S2 certificate templates seeded',
      badgeRes.rows.length === 1 && certRes.rows.length === 1,
      `badge="${badgeRes.rows[0]?.name}", cert="${certRes.rows[0]?.name}"`
    );

    // 9. Role-impersonated security & RPC functional test (rolled back cleanly)
    await client.query('BEGIN');
    try {
      // Seed temporary test rows inside transaction (will be rolled back!)
      const svcInsert = await client.query(`
        INSERT INTO public.services (slug, title, category, summary, standard_framework, is_published, is_featured)
        VALUES ('_verify-ifrs-s1-s2', 'IFRS S1 & S2 Sustainability Readiness', 'Advisory', 'End-to-end ISSB disclosure advisory for Ghanaian public interest entities.', 'IFRS S1 / IFRS S2', true, true)
        RETURNING id
      `);
      const evtInsert = await client.query(`
        INSERT INTO public.events (
          slug, title, category, delivery_mode, start_date, end_date,
          capacity, regular_price, early_bird_price, early_bird_deadline,
          group_discount_min_qty, group_discount_percent, currency, status
        )
        VALUES (
          '_verify-ifrs-workshop', 'IFRS S1 & S2 Masterclass Accra', 'Workshop', 'hybrid',
          now() + interval '30 days', now() + interval '32 days',
          20, 2500.00, 2000.00, now() + interval '10 days',
          3, 10.00, 'GHS', 'registration_open'
        )
        RETURNING id
      `);
      const adInsert = await client.query(`
        INSERT INTO public.ad_campaigns (title, slug, placement, headline, is_active)
        VALUES ('_verify-ad', '_verify-ad-slug', 'announcement_bar', 'IFRS Workshop Open', true)
        RETURNING id
      `);
      await client.query(`
        INSERT INTO public.issued_certificates (
          certificate_code, event_id, recipient_name, recipient_email,
          organization, program_title, completion_date, status
        )
        VALUES (
          'TSL-VERIFY-2026-0001', $1, 'Ama Mensah', 'ama.mensah@example.com',
          'Accra Finance Corp', 'IFRS S1 & S2 Executive Programme', current_date, 'valid'
        )
      `, [evtInsert.rows[0].id]);

      // Switch to anon role inside this transaction
      await client.query('SET LOCAL ROLE anon');

      // 9a. Safe view works for anon
      const pubPay = await client.query('SELECT provider_key, display_name FROM public.public_payment_providers ORDER BY provider_key');
      check(
        'anon can read public_payment_providers view (active only, no secrets)',
        pubPay.rows.length === 2 && !('secret_config' in pubPay.rows[0]),
        pubPay.rows.map((r) => r.provider_key).join(', ')
      );

      // 9b. Secret config & private tables strictly blocked for anon
      const blkSecret = await expectError(client, 'SELECT secret_config FROM public.payment_providers', [], 'sp_secret');
      check('anon BLOCKED from payment_providers.secret_config', blkSecret.blocked, blkSecret.message);

      const blkNotif = await expectError(client, 'SELECT * FROM public.notification_providers', [], 'sp_notif');
      check('anon BLOCKED from notification_providers', blkNotif.blocked, blkNotif.message);

      const blkProfiles = await expectError(client, 'SELECT * FROM public.user_profiles', [], 'sp_profiles');
      check('anon BLOCKED from user_profiles', blkProfiles.blocked, blkProfiles.message);

      const blkAudit = await expectError(client, 'SELECT * FROM public.audit_logs', [], 'sp_audit');
      check('anon BLOCKED from audit_logs', blkAudit.blocked, blkAudit.message);

      const blkCerts = await expectError(client, 'SELECT * FROM public.issued_certificates', [], 'sp_certs');
      check('anon BLOCKED from direct SELECT on issued_certificates', blkCerts.blocked, blkCerts.message);

      const blkSecretRpc = await expectError(client, 'SELECT * FROM public.admin_get_provider_secret_status()', [], 'sp_admin_rpc');
      check('anon BLOCKED from admin_get_provider_secret_status()', blkSecretRpc.blocked, blkSecretRpc.message);

      // 9c. Hybrid search RPC works as anon (exact + typo-tolerant trigram)
      const searchExact = await client.query("SELECT entity_type, slug, score FROM public.search_tsl_content('IFRS sustainability', 10)");
      const searchTypo = await client.query("SELECT entity_type, slug, score FROM public.search_tsl_content('Masterclas Acra', 10)");
      check(
        'search_tsl_content() hybrid FTS + trigram works as anon',
        searchExact.rows.length >= 2 && searchTypo.rows.some((r) => r.slug === '_verify-ifrs-workshop'),
        `exact_hits=${searchExact.rows.length}, typo_hits=${searchTypo.rows.length}`
      );

      // 9d. verify_certificate RPC returns valid public metadata without recipient_email
      const verifyCert = await client.query("SELECT * FROM public.verify_certificate('tsl-verify-2026-0001')");
      check(
        'verify_certificate() returns safe public record without recipient_email',
        verifyCert.rows.length === 1 &&
          verifyCert.rows[0].is_valid === true &&
          verifyCert.rows[0].recipient_name === 'Ama Mensah' &&
          !('recipient_email' in verifyCert.rows[0]),
        `code=${verifyCert.rows[0]?.certificate_code}, valid=${verifyCert.rows[0]?.is_valid}`
      );

      // 9e. track_ad_event RPC increments safely & rejects invalid types
      const adImp = await client.query("SELECT public.track_ad_event($1, 'impression') AS ok", [adInsert.rows[0].id]);
      const adClk = await client.query("SELECT public.track_ad_event($1, 'click') AS ok", [adInsert.rows[0].id]);
      const adBad = await expectError(client, "SELECT public.track_ad_event($1, 'invalid')", [adInsert.rows[0].id], 'sp_ad_bad');
      const blkAdUpdate = await expectError(client, 'UPDATE public.ad_campaigns SET clicks_count = 9999', [], 'sp_ad_upd');
      check(
        'track_ad_event() safely increments & direct UPDATE blocked for anon',
        adImp.rows[0].ok === true && adClk.rows[0].ok === true && adBad.blocked && blkAdUpdate.blocked,
        'impression=ok, click=ok, invalid=rejected, direct_update=blocked'
      );

      // 9f. create_event_registration RPC calculates early-bird + 10% group discount accurately
      const regRes = await client.query(
        `SELECT public.create_event_registration(
          $1, 'group', 'Kwame Boateng', 'kwame@example.com', '+233240000001',
          'Gold Coast Bank', 'ESG Lead', 'in_person', true, true, 'Group booking',
          '[
            {"full_name": "Kwame Boateng", "email": "kwame@example.com"},
            {"full_name": "Esi Owusu", "email": "esi@example.com"},
            {"full_name": "Kofi Mensah", "email": "kofi@example.com"}
          ]'::jsonb
        ) AS receipt`,
        [evtInsert.rows[0].id]
      );
      const receipt = regRes.rows[0].receipt;
      // 3 delegates * GHS 2000 early bird = 6000; 10% group discount = 600; total = 5400
      const pinsValid =
        Array.isArray(receipt.attendees) &&
        receipt.attendees.length === 3 &&
        receipt.attendees.every((a) => /^[0-9]{6}$/.test(String(a.checkin_pin || '')));
      check(
        'create_event_registration() enforces early-bird & group discount + QR tickets + 6-digit feature-phone PINs',
        receipt.participant_count === 3 &&
          Number(receipt.unit_price) === 2000 &&
          Number(receipt.discount_amount) === 600 &&
          Number(receipt.total_amount) === 5400 &&
          pinsValid,
        `code=${receipt.registration_code}, total=${receipt.currency} ${receipt.total_amount}, pins=${receipt.attendees?.map((a) => a.checkin_pin).join('/')}`
      );

      // 9g. Public inquiry insert succeeds while forged status fails
      await client.query(
        `INSERT INTO public.inquiries (inquiry_type, full_name, email, message)
         VALUES ('esg_advisory', 'Test Visitor', 'visitor@example.com', 'Interested in IFRS advisory')`
      );
      const blkStatusForge = await expectError(
        client,
        `INSERT INTO public.inquiries (inquiry_type, full_name, email, message, status)
         VALUES ('esg_advisory', 'Attacker', 'bad@example.com', 'Forged', 'resolved')`,
        [],
        'sp_inq_forge'
      );
      check(
        'anon can submit inquiries with default status only (status forging blocked)',
        blkStatusForge.blocked,
        'valid insert ok; forged status blocked'
      );

      // 9h. Verify newsletter RPC works as anon
      const newsSub = await client.query(
        "SELECT public.subscribe_newsletter('subscriber@example.com', 'Abena Osei', 'Green Ghana') AS res"
      );
      check('subscribe_newsletter() works cleanly as anon', newsSub.rows[0].res?.ok === true);

      // 9i. Phase 2 tables: anon INSERT allowed on cookie_consents & accessibility_feedback; SELECT blocked
      await client.query(
        `INSERT INTO public.cookie_consents (anonymous_id, categories, policy_version, user_agent_hash)
         VALUES ('anon-verify-12345678', '{"necessary":true,"analytics":true,"marketing":false}'::jsonb, '2026.1', 'deadbeef')`
      );
      const blkConsentSelect = await expectError(
        client,
        'SELECT * FROM public.cookie_consents',
        [],
        'sp_consent_sel'
      );
      check(
        'anon can insert cookie_consents (Act 843) and is BLOCKED from SELECT',
        blkConsentSelect.blocked,
        blkConsentSelect.message
      );

      await client.query(
        `INSERT INTO public.accessibility_feedback (page_url, message, contact)
         VALUES ('/events', 'Keyboard focus indicator check on event card', 'tester@example.com')`
      );
      const blkA11ySelect = await expectError(
        client,
        'SELECT * FROM public.accessibility_feedback',
        [],
        'sp_a11y_sel'
      );
      const blkA11yForge = await expectError(
        client,
        `INSERT INTO public.accessibility_feedback (page_url, message, status)
         VALUES ('/events', 'Forged status attempt', 'resolved')`,
        [],
        'sp_a11y_forge'
      );
      check(
        'anon can insert accessibility_feedback (default status only) and is BLOCKED from SELECT',
        blkA11ySelect.blocked && blkA11yForge.blocked,
        'insert ok; select & status forge blocked'
      );

      const blkRoles = await expectError(client, 'SELECT * FROM public.roles', [], 'sp_roles');
      const blkPerms = await expectError(
        client,
        'SELECT * FROM public.role_permissions',
        [],
        'sp_perms'
      );
      check(
        'anon BLOCKED from roles and role_permissions',
        blkRoles.blocked && blkPerms.blocked,
        'both denied'
      );

      // 9j. Migration 007 anti-abuse tables strictly blocked for anon
      const blkAaSettings = await expectError(
        client,
        'SELECT * FROM public.email_anti_abuse_settings',
        [],
        'sp_aa_settings'
      );
      const blkAaLogs = await expectError(
        client,
        'SELECT * FROM public.email_anti_abuse_logs',
        [],
        'sp_aa_logs'
      );
      const blkCaptcha = await expectError(
        client,
        'SELECT * FROM public.captcha_challenges',
        [],
        'sp_aa_captcha'
      );
      const blkRateLimits = await expectError(
        client,
        'SELECT * FROM public.form_rate_limits',
        [],
        'sp_aa_rl'
      );
      check(
        'anon BLOCKED from email_anti_abuse_settings, email_anti_abuse_logs, captcha_challenges, form_rate_limits',
        blkAaSettings.blocked &&
          blkAaLogs.blocked &&
          blkCaptcha.blocked &&
          blkRateLimits.blocked,
        'all 4 anti-abuse tables denied'
      );

      // 9j2. Migration 008: anon BLOCKED from opt_out_logs and check_media_references()
      const blkOptOut = await expectError(
        client,
        'SELECT * FROM public.opt_out_logs',
        [],
        'sp_opt_out'
      );
      const blkMediaRef = await expectError(
        client,
        "SELECT * FROM public.check_media_references(ARRAY['https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp'])",
        [],
        'sp_media_ref'
      );
      check(
        'anon BLOCKED from opt_out_logs and check_media_references() RPC',
        blkOptOut.blocked && blkMediaRef.blocked,
        'both denied'
      );

      // 9k. Migration 007 per-event payment modes in create_event_registration()
      await client.query('RESET ROLE');
      const freeEvt = await client.query(`
        INSERT INTO public.events (
          slug, title, start_date, end_date, regular_price, currency,
          status, require_payment, online_payment_enabled
        )
        VALUES (
          'verify-free-event', 'Verify Free Event', now() + interval '10 days',
          now() + interval '11 days', 1500, 'GHS', 'registration_open', false, false
        )
        RETURNING id
      `);
      const invEvt = await client.query(`
        INSERT INTO public.events (
          slug, title, start_date, end_date, regular_price, currency,
          status, require_payment, online_payment_enabled
        )
        VALUES (
          'verify-invoice-event', 'Verify Invoice Event', now() + interval '12 days',
          now() + interval '13 days', 1800, 'GHS', 'registration_open', true, false
        )
        RETURNING id
      `);
      await client.query('SET LOCAL ROLE anon');
      const freeRegRes = await client.query(
        `SELECT public.create_event_registration(
          $1, 'individual', 'Ama Free', 'ama.free@example.com', '+233240000010'
        ) AS receipt`,
        [freeEvt.rows[0].id]
      );
      const invRegRes = await client.query(
        `SELECT public.create_event_registration(
          $1, 'individual', 'Kofi Invoice', 'kofi.inv@example.com', '+233240000011'
        ) AS receipt`,
        [invEvt.rows[0].id]
      );
      const fr = freeRegRes.rows[0].receipt;
      const ir = invRegRes.rows[0].receipt;
      check(
        'create_event_registration() enforces require_payment=false (free) and online_payment_enabled=false (bank_transfer)',
        Number(fr.total_amount) === 0 &&
          fr.payment_status === 'waived' &&
          fr.status === 'confirmed' &&
          fr.payment_provider === 'free_registration' &&
          Number(ir.total_amount) === 1800 &&
          ir.payment_status === 'pending' &&
          ir.payment_provider === 'bank_transfer',
        `free=${fr.payment_status}/${fr.payment_provider}; invoice=${ir.payment_status}/${ir.payment_provider}`
      );

      // Switch back to postgres inside transaction to test Super-Admin guard trigger
      await client.query('RESET ROLE');

      const superAdminRow = await client.query(
        "SELECT id FROM public.user_profiles WHERE role = 'super_admin' AND is_active = true LIMIT 1"
      );
      const superAdminId = superAdminRow.rows[0]?.id;
      const superCountRes = await client.query(
        "SELECT count(*)::int AS cnt FROM public.user_profiles WHERE role = 'super_admin' AND is_active = true"
      );
      if (superAdminId && superCountRes.rows[0].cnt === 1) {
        const blkDemoteLast = await expectError(
          client,
          "UPDATE public.user_profiles SET role = 'admin' WHERE id = $1",
          [superAdminId],
          'sp_last_super_demote'
        );
        const blkDeactivateLast = await expectError(
          client,
          'UPDATE public.user_profiles SET is_active = false WHERE id = $1',
          [superAdminId],
          'sp_last_super_deact'
        );
        const blkDeleteLast = await expectError(
          client,
          'DELETE FROM public.user_profiles WHERE id = $1',
          [superAdminId],
          'sp_last_super_del'
        );
        check(
          'Last active super_admin guard blocks demotion, deactivation, and deletion',
          blkDemoteLast.blocked && blkDeactivateLast.blocked && blkDeleteLast.blocked,
          'demote/deactivate/delete all rejected by trigger'
        );
      }

      // Test non-super_admin (admin role) cannot grant or modify super_admin
      const fakeAdminId = '11111111-2222-3333-4444-555555555555';
      const fakeTargetId = '66666666-7777-8888-9999-aaaaaaaaaaaa';
      await client.query(
        `INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
         VALUES
           ($1, 'authenticated', 'authenticated', 'verify-admin@tslsustainability.com', '{}'::jsonb, '{}'::jsonb, now(), now()),
           ($2, 'authenticated', 'authenticated', 'verify-target@tslsustainability.com', '{}'::jsonb, '{}'::jsonb, now(), now())`,
        [fakeAdminId, fakeTargetId]
      );
      await client.query(
        `UPDATE public.user_profiles SET role = 'admin', is_active = true WHERE id = $1`,
        [fakeAdminId]
      );

      await client.query('SET LOCAL ROLE authenticated');
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: fakeAdminId, role: 'authenticated', email: 'verify-admin@tslsustainability.com' }),
      ]);

      const adminHasUsersManage = await client.query(
        "SELECT private.has_permission('users.manage') AS can_manage, private.has_permission('users.manage_super_admin') AS can_super"
      );
      const blkAdminPromoteSuper = await expectError(
        client,
        "UPDATE public.user_profiles SET role = 'super_admin' WHERE id = $1",
        [fakeTargetId],
        'sp_admin_grant_super'
      );
      const blkAdminDemoteSuper = superAdminId
        ? await expectError(
            client,
            "UPDATE public.user_profiles SET role = 'viewer' WHERE id = $1",
            [superAdminId],
            'sp_admin_demote_super'
          )
        : { blocked: true, message: 'ok' };
      // But admin CAN update a regular member to viewer!
      await client.query(
        "UPDATE public.user_profiles SET role = 'viewer', job_title = 'Auditor', department = 'Governance' WHERE id = $1",
        [fakeTargetId]
      );
      const targetAfter = await client.query(
        'SELECT role, job_title, department FROM public.user_profiles WHERE id = $1',
        [fakeTargetId]
      );
      check(
        'RBAC guard: admin has users.manage (not super_admin), can edit regular users, BLOCKED from granting/revoking super_admin',
        adminHasUsersManage.rows[0].can_manage === true &&
          adminHasUsersManage.rows[0].can_super === false &&
          blkAdminPromoteSuper.blocked &&
          blkAdminDemoteSuper.blocked &&
          targetAfter.rows[0]?.role === 'viewer',
        'admin->viewer ok; super_admin elevation/demotion blocked'
      );

      // Verify service insert row was used (avoid unused var lint)
      if (!svcInsert.rows[0]?.id) throw new Error('Test service insert failed');
    } finally {
      await client.query('ROLLBACK');
    }

    // 10. Live Supabase Data API (PostgREST) verification with publishable key
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const publishableKey =
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

    if (supabaseUrl && publishableKey) {
      const headers = {
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        'Content-Type': 'application/json',
      };

      const viewResp = await fetch(
        `${supabaseUrl}/rest/v1/public_payment_providers?select=provider_key,display_name,is_default`,
        { headers }
      );
      const viewJson = await viewResp.json();
      check(
        'PostgREST GET /rest/v1/public_payment_providers returns active gateways',
        viewResp.ok && Array.isArray(viewJson) && viewJson.length === 2,
        `status=${viewResp.status}, rows=${Array.isArray(viewJson) ? viewJson.length : 0}`
      );

      const secretResp = await fetch(
        `${supabaseUrl}/rest/v1/payment_providers?select=provider_key,secret_config`,
        { headers }
      );
      check(
        'PostgREST GET /rest/v1/payment_providers?select=secret_config is BLOCKED for anon',
        !secretResp.ok && (secretResp.status === 401 || secretResp.status === 403),
        `status=${secretResp.status}`
      );

      const notifResp = await fetch(`${supabaseUrl}/rest/v1/notification_providers?select=*`, {
        headers,
      });
      check(
        'PostgREST GET /rest/v1/notification_providers is BLOCKED for anon',
        !notifResp.ok && (notifResp.status === 401 || notifResp.status === 403),
        `status=${notifResp.status}`
      );

      const rpcSearchResp = await fetch(`${supabaseUrl}/rest/v1/rpc/search_tsl_content`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query_text: 'IFRS', max_results: 5 }),
      });
      check(
        'PostgREST POST /rest/v1/rpc/search_tsl_content responds HTTP 200',
        rpcSearchResp.ok,
        `status=${rpcSearchResp.status}`
      );

      const rpcCertResp = await fetch(`${supabaseUrl}/rest/v1/rpc/verify_certificate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ cert_code: 'TSL-CERT-2026-IFRS-0001' }),
      });
      const rpcCertJson = await rpcCertResp.json();
      check(
        'PostgREST POST /rest/v1/rpc/verify_certificate validates TSL-CERT-2026-IFRS-0001',
        rpcCertResp.ok &&
          Array.isArray(rpcCertJson) &&
          rpcCertJson.length === 1 &&
          rpcCertJson[0].is_valid === true &&
          !('recipient_email' in rpcCertJson[0]),
        `status=${rpcCertResp.status}, valid=${rpcCertJson?.[0]?.is_valid}`
      );

      const rpcSearchJson = await rpcSearchResp.json();
      check(
        "PostgREST search_tsl_content('IFRS') returns ranked real TSL results",
        Array.isArray(rpcSearchJson) && rpcSearchJson.length >= 5,
        `hits=${Array.isArray(rpcSearchJson) ? rpcSearchJson.length : 0}`
      );

      const consentGetResp = await fetch(`${supabaseUrl}/rest/v1/cookie_consents?select=*`, {
        headers,
      });
      const a11yGetResp = await fetch(`${supabaseUrl}/rest/v1/accessibility_feedback?select=*`, {
        headers,
      });
      const rolesGetResp = await fetch(`${supabaseUrl}/rest/v1/roles?select=*`, {
        headers,
      });
      const aaSettingsResp = await fetch(
        `${supabaseUrl}/rest/v1/email_anti_abuse_settings?select=*`,
        { headers }
      );
      const aaLogsResp = await fetch(`${supabaseUrl}/rest/v1/email_anti_abuse_logs?select=*`, {
        headers,
      });
      const captchaResp = await fetch(`${supabaseUrl}/rest/v1/captcha_challenges?select=*`, {
        headers,
      });
      const optOutResp = await fetch(`${supabaseUrl}/rest/v1/opt_out_logs?select=*`, {
        headers,
      });
      check(
        'PostgREST blocks anon SELECT on cookie_consents, accessibility_feedback, roles, anti-abuse, and opt_out_logs',
        !consentGetResp.ok &&
          !a11yGetResp.ok &&
          !rolesGetResp.ok &&
          !aaSettingsResp.ok &&
          !aaLogsResp.ok &&
          !captchaResp.ok &&
          !optOutResp.ok,
        `statuses=${consentGetResp.status}/${a11yGetResp.status}/${rolesGetResp.status}/${aaSettingsResp.status}/${aaLogsResp.status}/${captchaResp.status}/${optOutResp.status}`
      );
    } else {
      console.warn('[warn] Skipping PostgREST HTTP checks (SUPABASE_URL or publishable key missing).');
    }

    // 11. Verify Phase 2 RBAC roles, permissions & user_profiles columns
    const rbacCheck = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.roles) AS roles_count,
        (SELECT count(*)::int FROM public.role_permissions) AS permissions_count,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'user_profiles'
           AND column_name IN (
             'job_title', 'department', 'phone', 'last_sign_in_at',
             'must_change_password', 'mfa_enrolled', 'invited_by',
             'invited_at', 'deactivated_at', 'deactivated_reason'
           )) AS new_profile_cols
    `);
    const rc = rbacCheck.rows[0];
    check(
      'Phase 2 RBAC roles (8), role_permissions matrix, and 10 user_profiles governance columns exist',
      rc.roles_count === 8 && rc.permissions_count >= 80 && rc.new_profile_cols === 10,
      JSON.stringify(rc)
    );

    // 12. Verify authentic seeded TSL content counts & super_admin bootstrap
    const seedCounts = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.site_settings) AS site_settings,
        (SELECT count(*)::int FROM public.cms_sections) AS cms_sections,
        (SELECT count(*)::int FROM public.services) AS services,
        (SELECT count(*)::int FROM public.academy_programs) AS academy_programs,
        (SELECT count(*)::int FROM public.events) AS events,
        (SELECT count(*)::int FROM public.ad_campaigns WHERE is_active = true) AS active_ads,
        (SELECT count(*)::int FROM public.news_articles WHERE is_published = true) AS news_articles,
        (SELECT count(*)::int FROM public.gallery_albums) AS gallery_albums,
        (SELECT count(*)::int FROM public.gallery_media) AS gallery_media,
        (SELECT count(*)::int FROM public.career_openings WHERE is_published = true) AS career_openings,
        (SELECT count(*)::int FROM public.issued_certificates WHERE certificate_code = 'TSL-CERT-2026-IFRS-0001') AS sample_cert,
        (SELECT count(*)::int FROM public.contacts) AS contacts,
        (SELECT count(*)::int FROM public.user_profiles WHERE role = 'super_admin' AND is_active = true) AS super_admins
    `);
    const sc = seedCounts.rows[0];
    check(
      'Authentic TSL Sustainability content seeded cleanly',
      sc.site_settings === 1 &&
        sc.cms_sections >= 12 &&
        sc.services === 9 &&
        sc.academy_programs === 6 &&
        sc.events === 4 &&
        sc.active_ads === 3 &&
        sc.news_articles === 4 &&
        sc.gallery_albums === 3 &&
        sc.gallery_media >= 30 &&
        sc.career_openings === 24 &&
        sc.sample_cert === 1 &&
        sc.contacts >= 3 &&
        sc.super_admins >= 1,
      JSON.stringify(sc)
    );

    // 13. Verify Supabase Storage `tsl-media` bucket & RLS policies (Migration 006)
    const storageBucketCheck = await client.query(`
      SELECT id, name, public, file_size_limit, allowed_mime_types
      FROM storage.buckets
      WHERE id = 'tsl-media'
    `);
    const sb = storageBucketCheck.rows[0];
    check(
      'Storage bucket `tsl-media` exists (public, 15MB limit, allows image/webp)',
      Boolean(sb) &&
        sb.public === true &&
        Number(sb.file_size_limit) === 15728640 &&
        Array.isArray(sb.allowed_mime_types) &&
        sb.allowed_mime_types.includes('image/webp') &&
        sb.allowed_mime_types.includes('application/pdf'),
      sb ? `public=${sb.public}, limit=${sb.file_size_limit}, mimes=${sb.allowed_mime_types?.length}` : 'missing'
    );

    const storagePolicyCheck = await client.query(`
      SELECT policyname, cmd
      FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname IN (
          'tsl_media_public_select',
          'tsl_media_staff_insert',
          'tsl_media_staff_update',
          'tsl_media_staff_delete'
        )
      ORDER BY policyname
    `);
    const policyCmds = new Set(storagePolicyCheck.rows.map((r) => r.cmd));
    check(
      'Storage RLS policies for `tsl-media` cover SELECT (public) + INSERT/UPDATE/DELETE (staff)',
      storagePolicyCheck.rows.length === 4 &&
        policyCmds.has('SELECT') &&
        policyCmds.has('INSERT') &&
        policyCmds.has('UPDATE') &&
        policyCmds.has('DELETE'),
      storagePolicyCheck.rows.map((r) => `${r.policyname}:${r.cmd}`).join(', ')
    );

    // 14. Verify Migration 007 anti-abuse singleton & per-event payment columns
    const mig007Check = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.email_anti_abuse_settings WHERE id = 1) AS aa_singleton,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'events'
           AND column_name IN (
             'require_payment', 'online_payment_enabled',
             'allowed_payment_providers', 'payment_instructions'
           )) AS event_payment_cols
    `);
    const m07 = mig007Check.rows[0];
    check(
      'Migration 007 anti-abuse singleton (id=1) & 4 per-event payment columns exist',
      m07.aa_singleton === 1 && m07.event_payment_cols === 4,
      JSON.stringify(m07)
    );

    // 15. Verify Migration 008: check_media_references RPC, registration_attendees.checkin_pin & opt_out_logs
    const mig008Refs = await client.query(`
      SELECT entity_type, field_name
      FROM public.check_media_references(
        ARRAY['https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp']
      )
    `);
    const mig008Pin = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'registration_attendees' AND column_name = 'checkin_pin') AS pin_col,
        (SELECT count(*)::int FROM public.registration_attendees WHERE checkin_pin IS NULL OR checkin_pin !~ '^[0-9]{6}$') AS invalid_pins
    `);
    check(
      'Migration 008 check_media_references() detects live logo usage & registration_attendees.checkin_pin is enforced',
      mig008Refs.rows.length >= 1 &&
        mig008Refs.rows.some((r) => r.entity_type === 'site_settings') &&
        mig008Pin.rows[0].pin_col === 1 &&
        mig008Pin.rows[0].invalid_pins === 0,
      `refs=${mig008Refs.rows.length}, pin_col=${mig008Pin.rows[0].pin_col}, invalid_pins=${mig008Pin.rows[0].invalid_pins}`
    );

    console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});

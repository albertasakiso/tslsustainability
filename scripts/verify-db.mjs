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
  'notification_templates',
  'invoices',
  'partners_sponsors',
  'system_backups',
  'analytics_events',
  'web_vitals_metrics',
  'invoice_payments',
  'credit_notes',
  'payment_challenges',
  'payment_webhook_events',
  'event_waitlist',
  'promo_codes',
  'event_feedback_surveys',
  'team_members',
  'scheduled_notification_runs',
  'newsletter_issues',
  'alumni_otp_sessions',
  'course_materials',
  'payment_sms_security_settings',
  'sms_dispatch_logs',
  'payment_fraud_events',
  'registration_qr_links',
  'payment_receipts',
  'admin_notifications',
];

const SERVER_ONLY_TABLES = new Set([
  'captcha_challenges',
  'form_rate_limits',
  'alumni_otp_sessions',
]);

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
  'partners_sponsors',
  'team_members',
  'newsletter_issues',
  'course_materials',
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
    const notifRes = await client.query(`
      SELECT channel, provider_key, is_active, is_default
      FROM public.notification_providers
      WHERE provider_key NOT IN ('backup_s3', 'ops_alerts', 'turnstile_security')
      ORDER BY channel, provider_key
    `);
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

      // 9c. Hybrid search RPC works as anon (exact + typo-tolerant trigram + wildcard escaping)
      const searchExact = await client.query("SELECT entity_type, slug, score FROM public.search_tsl_content('IFRS sustainability', 10)");
      const searchTypo = await client.query("SELECT entity_type, slug, score FROM public.search_tsl_content('Masterclas Acra', 10)");
      const searchWildcard = await client.query("SELECT entity_type, slug, score FROM public.search_tsl_content('%', 10)");
      check(
        'search_tsl_content() hybrid FTS + trigram works as anon & escapes LIKE wildcards',
        searchExact.rows.length >= 2 &&
          searchTypo.rows.some((r) => r.slug === '_verify-ifrs-workshop') &&
          !searchWildcard.rows.some((r) => r.slug === '_verify-ifrs-workshop'),
        `exact_hits=${searchExact.rows.length}, typo_hits=${searchTypo.rows.length}, wildcard_hits=${searchWildcard.rows.length}`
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

      // 9f. Migration 009 (H9): Direct anon writes & anti-abuse-bypassing RPCs are strictly BLOCKED
      const blkAnonReg = await expectError(
        client,
        `SELECT public.create_event_registration($1, 'individual', 'Bypass Bot', 'bot@example.com', '+233240000099')`,
        [evtInsert.rows[0].id],
        'sp_anon_reg'
      );
      const blkAnonInq = await expectError(
        client,
        `INSERT INTO public.inquiries (inquiry_type, full_name, email, message)
         VALUES ('esg_advisory', 'Bypass Bot', 'bot@example.com', 'Direct PostgREST bypass attempt')`,
        [],
        'sp_anon_inq'
      );
      const blkAnonCareer = await expectError(
        client,
        `INSERT INTO public.career_applications (full_name, email, cover_note)
         VALUES ('Bypass Bot', 'bot@example.com', 'Direct PostgREST bypass attempt')`,
        [],
        'sp_anon_career'
      );
      const blkAnonContacts = await expectError(
        client,
        `INSERT INTO public.contacts (full_name, email, source)
         VALUES ('Bypass Bot', 'bot@example.com', 'newsletter')`,
        [],
        'sp_anon_contacts'
      );
      const blkAnonA11y = await expectError(
        client,
        `INSERT INTO public.accessibility_feedback (page_url, message, contact)
         VALUES ('/events', 'Direct PostgREST bypass attempt', 'bot@example.com')`,
        [],
        'sp_anon_a11y'
      );
      const blkAnonNews = await expectError(
        client,
        `SELECT public.subscribe_newsletter('bot@example.com', 'Bypass Bot', 'Bot Org')`,
        [],
        'sp_anon_news'
      );
      const blkAnonRolePerms = await expectError(
        client,
        `SELECT public.admin_set_role_permissions('viewer', ARRAY['cms.view'])`,
        [],
        'sp_anon_role_perms'
      );
      check(
        'Migration 009 (H9): anon BLOCKED from direct writes (inquiries/careers/contacts/a11y) & RPCs (registration/newsletter/role_perms)',
        blkAnonReg.blocked &&
          blkAnonInq.blocked &&
          blkAnonCareer.blocked &&
          blkAnonContacts.blocked &&
          blkAnonA11y.blocked &&
          blkAnonNews.blocked &&
          blkAnonRolePerms.blocked,
        'all 7 anon bypass vectors denied'
      );

      // 9i. Act 843 cookie_consents: anon INSERT allowed; SELECT blocked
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
      const blkA11ySelect = await expectError(
        client,
        'SELECT * FROM public.accessibility_feedback',
        [],
        'sp_a11y_sel'
      );
      check(
        'anon can insert cookie_consents (Act 843) and is BLOCKED from SELECT on cookie_consents & accessibility_feedback',
        blkConsentSelect.blocked && blkA11ySelect.blocked,
        'consent insert ok; selects blocked'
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

      // 9j3. Migration 011: anon allowed SELECT on published partners_sponsors, BLOCKED from private tables & admin RPCs
      const anonPartners = await client.query('SELECT slug FROM public.partners_sponsors');
      const blkAnonPartnerIns = await expectError(
        client,
        "INSERT INTO public.partners_sponsors (name, slug) VALUES ('Fake Sponsor', 'fake-sponsor-verify')",
        [],
        'sp_anon_partner_ins'
      );
      const blkAnonNotifTpl = await expectError(
        client,
        'SELECT * FROM public.notification_templates',
        [],
        'sp_anon_notif_tpl'
      );
      const blkAnonInvoices = await expectError(
        client,
        'SELECT * FROM public.invoices',
        [],
        'sp_anon_invoices'
      );
      const blkAnonBackups = await expectError(
        client,
        'SELECT * FROM public.system_backups',
        [],
        'sp_anon_backups'
      );
      const blkAnonAnalytics = await expectError(
        client,
        'SELECT * FROM public.analytics_events',
        [],
        'sp_anon_analytics'
      );
      const blkAnonAnalyticsIns = await expectError(
        client,
        "INSERT INTO public.analytics_events (session_id, event_type, path) VALUES ('sess-1', 'page_view', '/')",
        [],
        'sp_anon_analytics_ins'
      );
      const blkAnonVitals = await expectError(
        client,
        'SELECT * FROM public.web_vitals_metrics',
        [],
        'sp_anon_vitals'
      );
      const blkAnonMetricsRpc = await expectError(
        client,
        'SELECT public.admin_get_db_storage_metrics()',
        [],
        'sp_anon_metrics_rpc'
      );
      const blkAnonInvNumRpc = await expectError(
        client,
        'SELECT public.generate_invoice_number()',
        [],
        'sp_anon_inv_rpc'
      );
      check(
        'Migration 011: anon reads published partners_sponsors (write blocked) & BLOCKED from 5 private tables + 2 admin RPCs',
        anonPartners.rows.length >= 5 &&
          blkAnonPartnerIns.blocked &&
          blkAnonNotifTpl.blocked &&
          blkAnonInvoices.blocked &&
          blkAnonBackups.blocked &&
          blkAnonAnalytics.blocked &&
          blkAnonAnalyticsIns.blocked &&
          blkAnonVitals.blocked &&
          blkAnonMetricsRpc.blocked &&
          blkAnonInvNumRpc.blocked,
        `public_partners=${anonPartners.rows.length}; all 9 private vectors denied`
      );

      // 9k. Authenticated staff RPC paths: create_event_registration (group + free + invoice) & subscribe_newsletter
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
      await client.query('SET LOCAL ROLE authenticated');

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
      const pinsValid =
        Array.isArray(receipt.attendees) &&
        receipt.attendees.length === 3 &&
        receipt.attendees.every((a) => /^[0-9]{6}$/.test(String(a.checkin_pin || '')));
      check(
        'create_event_registration() enforces early-bird & group discount + QR tickets + 6-digit PINs (authenticated/service path)',
        receipt.participant_count === 3 &&
          Number(receipt.unit_price) === 2000 &&
          Number(receipt.discount_amount) === 600 &&
          Number(receipt.total_amount) === 5400 &&
          pinsValid,
        `code=${receipt.registration_code}, total=${receipt.currency} ${receipt.total_amount}, pins=${receipt.attendees?.map((a) => a.checkin_pin).join('/')}`
      );

      const newsSub = await client.query(
        "SELECT public.subscribe_newsletter('subscriber@example.com', 'Abena Osei', 'Green Ghana') AS res"
      );
      check('subscribe_newsletter() works cleanly for authenticated/service callers', newsSub.rows[0].res?.ok === true);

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

      // Switch back to postgres inside transaction to test Migration 009 triggers, atomic RPCs & Super-Admin guard
      await client.query('RESET ROLE');

      // 9l. Migration 009 (M17): attendance_logs check_out & DELETE sync + issued_certificates DELETE sync
      const attLookup = await client.query(
        'SELECT id FROM public.registration_attendees WHERE registration_id = $1 ORDER BY created_at ASC LIMIT 1',
        [receipt.registration_id]
      );
      const firstAttendeeId = attLookup.rows[0]?.id;
      const attIn1 = await client.query(
        `INSERT INTO public.attendance_logs (event_id, attendee_id, action, method, recorded_at)
         VALUES ($1, $2, 'check_in', 'qr_scan', now()) RETURNING id`,
        [evtInsert.rows[0].id, firstAttendeeId]
      );
      const stAfterIn1 = await client.query(
        'SELECT checked_in FROM public.registration_attendees WHERE id = $1',
        [firstAttendeeId]
      );
      await client.query(
        `INSERT INTO public.attendance_logs (event_id, attendee_id, action, method, recorded_at)
         VALUES ($1, $2, 'check_out', 'manual', now() + interval '1 minute')`,
        [evtInsert.rows[0].id, firstAttendeeId]
      );
      const stAfterOut = await client.query(
        'SELECT checked_in FROM public.registration_attendees WHERE id = $1',
        [firstAttendeeId]
      );
      const attIn2 = await client.query(
        `INSERT INTO public.attendance_logs (event_id, attendee_id, action, method, recorded_at)
         VALUES ($1, $2, 'check_in', 'qr_scan', now() + interval '2 minutes') RETURNING id`,
        [evtInsert.rows[0].id, firstAttendeeId]
      );
      await client.query('DELETE FROM public.attendance_logs WHERE id = $1', [attIn2.rows[0].id]);
      const stAfterDel = await client.query(
        'SELECT checked_in FROM public.registration_attendees WHERE id = $1',
        [firstAttendeeId]
      );
      check(
        'Migration 009 (M17): attendance_logs check_in/check_out/DELETE trigger keeps checked_in in sync',
        stAfterIn1.rows[0].checked_in === true &&
          stAfterOut.rows[0].checked_in === false &&
          stAfterDel.rows[0].checked_in === false,
        `in=${stAfterIn1.rows[0].checked_in}, out=${stAfterOut.rows[0].checked_in}, after_del=${stAfterDel.rows[0].checked_in}`
      );

      const syncCert = await client.query(
        `INSERT INTO public.issued_certificates (
           certificate_code, event_id, attendee_id, recipient_name, recipient_email,
           organization, program_title, completion_date, status
         )
         VALUES (
           'TSL-VERIFY-2026-SYNC', $1, $2, 'Kwame Boateng', 'kwame@example.com',
           'Gold Coast Bank', 'IFRS S1 & S2 Masterclass', current_date, 'valid'
         )
         RETURNING id`,
        [evtInsert.rows[0].id, firstAttendeeId]
      );
      const certBeforeDel = await client.query(
        'SELECT certificate_issued, certificate_code FROM public.registration_attendees WHERE id = $1',
        [firstAttendeeId]
      );
      await client.query('DELETE FROM public.issued_certificates WHERE id = $1', [syncCert.rows[0].id]);
      const certAfterDel = await client.query(
        'SELECT certificate_issued, certificate_code FROM public.registration_attendees WHERE id = $1',
        [firstAttendeeId]
      );
      check(
        'Migration 009 (M17): issued_certificates INSERT/DELETE trigger syncs & clears attendee certificate_issued',
        certBeforeDel.rows[0].certificate_issued === true &&
          certBeforeDel.rows[0].certificate_code === 'TSL-VERIFY-2026-SYNC' &&
          certAfterDel.rows[0].certificate_issued === false &&
          certAfterDel.rows[0].certificate_code === null,
        `before=${certBeforeDel.rows[0].certificate_code}, after=${certAfterDel.rows[0].certificate_issued}/${certAfterDel.rows[0].certificate_code}`
      );

      // 9m. Migration 009 (M17): Case-insensitive contacts.email normalization & uniqueness
      const normContact = await client.query(
        `INSERT INTO public.contacts (full_name, email, source)
         VALUES ('Case Test', 'Mixed.Case.QA@Example.COM', 'newsletter')
         RETURNING email`
      );
      const dupContact = await expectError(
        client,
        `INSERT INTO public.contacts (full_name, email, source)
         VALUES ('Case Dup', 'MIXED.CASE.QA@example.com', 'newsletter')`,
        [],
        'sp_contacts_case_dup'
      );
      check(
        'Migration 009 (M17): contacts.email lowercased by trigger & case-insensitive unique index enforced',
        normContact.rows[0]?.email === 'mixed.case.qa@example.com' && dupContact.blocked,
        `stored=${normContact.rows[0]?.email}; dup_blocked=${dupContact.blocked}`
      );

      // 9n. Migration 009 (M15): admin_set_role_permissions locks super_admin & updates viewer atomically
      const blkSetSuperPerms = await expectError(
        client,
        `SELECT public.admin_set_role_permissions('super_admin', ARRAY['cms.view'])`,
        [],
        'sp_set_super_perms'
      );
      const curViewerPermsRes = await client.query(
        "SELECT COALESCE(array_agg(permission ORDER BY permission), ARRAY[]::text[]) AS perms FROM public.role_permissions WHERE role = 'viewer'"
      );
      const curViewerPerms = curViewerPermsRes.rows[0].perms;
      const toggledViewerPerms = curViewerPerms.includes('ads.manage')
        ? curViewerPerms.filter((p) => p !== 'ads.manage')
        : [...curViewerPerms, 'ads.manage'];
      const atomicSetRes = await client.query(
        `SELECT public.admin_set_role_permissions('viewer', $1::text[]) AS res`,
        [toggledViewerPerms]
      );
      const atomicOut = atomicSetRes.rows[0].res;
      check(
        'Migration 009 (M15): admin_set_role_permissions() locks super_admin & performs atomic diff on viewer',
        blkSetSuperPerms.blocked &&
          atomicOut?.role === 'viewer' &&
          (atomicOut.added.length + atomicOut.removed.length) === 1,
        `super_locked=${blkSetSuperPerms.blocked}, added=${atomicOut?.added?.length}, removed=${atomicOut?.removed?.length}`
      );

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
      const blkAdminEditSuperName = superAdminId
        ? await expectError(
            client,
            "UPDATE public.user_profiles SET full_name = 'Hijacked Name', must_change_password = true WHERE id = $1",
            [superAdminId],
            'sp_admin_edit_super_name'
          )
        : { blocked: true, message: 'ok' };
      const blkAdminSetRolePerms = await expectError(
        client,
        `SELECT public.admin_set_role_permissions('viewer', ARRAY['cms.view'])`,
        [],
        'sp_admin_set_role_perms'
      );
      // Admin has events.checkin -> can DELETE attendance_logs (Migration 009 H11 dynamic RBAC alignment)
      const adminDelAtt = await client.query(
        'DELETE FROM public.attendance_logs WHERE id = $1 RETURNING id',
        [attIn1.rows[0].id]
      );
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
        'RBAC guard (H11): admin edits regular users & deletes attendance_logs, BLOCKED from modifying ANY super_admin column or role_permissions',
        adminHasUsersManage.rows[0].can_manage === true &&
          adminHasUsersManage.rows[0].can_super === false &&
          blkAdminPromoteSuper.blocked &&
          blkAdminDemoteSuper.blocked &&
          blkAdminEditSuperName.blocked &&
          blkAdminSetRolePerms.blocked &&
          adminDelAtt.rowCount === 1 &&
          targetAfter.rows[0]?.role === 'viewer',
        'admin->viewer & attendance DELETE ok; super_admin column/role edits & admin_set_role_permissions blocked'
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

      // Migration 009 (H9): PostgREST blocks direct anon POST writes & RPCs (must use /api/public-submit or /api/consent)
      const [inqPostResp, contactPostResp, a11yPostResp, subRpcResp, regRpcResp] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/inquiries`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            inquiry_type: 'esg_advisory',
            full_name: 'Bypass Bot',
            email: 'bot@example.com',
            message: 'PostgREST bypass test',
          }),
        }),
        fetch(`${supabaseUrl}/rest/v1/contacts`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            full_name: 'Bypass Bot',
            email: 'bot@example.com',
            source: 'newsletter',
          }),
        }),
        fetch(`${supabaseUrl}/rest/v1/accessibility_feedback`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            page_url: '/events',
            message: 'PostgREST bypass test',
          }),
        }),
        fetch(`${supabaseUrl}/rest/v1/rpc/subscribe_newsletter`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ p_email: 'bot@example.com' }),
        }),
        fetch(`${supabaseUrl}/rest/v1/rpc/create_event_registration`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            p_event_id: '00000000-0000-0000-0000-000000000000',
            p_booking_type: 'individual',
            p_primary_contact_name: 'Bypass Bot',
            p_primary_contact_email: 'bot@example.com',
          }),
        }),
      ]);
      check(
        'PostgREST (H9) blocks direct anon POST on inquiries/contacts/accessibility_feedback & subscribe_newsletter/create_event_registration RPCs',
        !inqPostResp.ok &&
          !contactPostResp.ok &&
          !a11yPostResp.ok &&
          !subRpcResp.ok &&
          !regRpcResp.ok,
        `statuses=${inqPostResp.status}/${contactPostResp.status}/${a11yPostResp.status}/${subRpcResp.status}/${regRpcResp.status}`
      );

      // Migration 011 PostgREST live checks
      const [
        partnersPubResp,
        notifTplResp,
        invoicesResp,
        backupsResp,
        analyticsResp,
        vitalsResp,
        metricsRpcResp,
        invNumRpcResp,
      ] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/partners_sponsors?select=slug,name,category`, { headers }),
        fetch(`${supabaseUrl}/rest/v1/notification_templates?select=*`, { headers }),
        fetch(`${supabaseUrl}/rest/v1/invoices?select=*`, { headers }),
        fetch(`${supabaseUrl}/rest/v1/system_backups?select=*`, { headers }),
        fetch(`${supabaseUrl}/rest/v1/analytics_events?select=*`, { headers }),
        fetch(`${supabaseUrl}/rest/v1/web_vitals_metrics?select=*`, { headers }),
        fetch(`${supabaseUrl}/rest/v1/rpc/admin_get_db_storage_metrics`, {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        }),
        fetch(`${supabaseUrl}/rest/v1/rpc/generate_invoice_number`, {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        }),
      ]);
      const partnersPubJson = await partnersPubResp.json();
      check(
        'PostgREST (011): partners_sponsors public GET succeeds & 5 private tables + 2 admin RPCs BLOCKED for anon',
        partnersPubResp.ok &&
          Array.isArray(partnersPubJson) &&
          partnersPubJson.length >= 5 &&
          !notifTplResp.ok &&
          !invoicesResp.ok &&
          !backupsResp.ok &&
          !analyticsResp.ok &&
          !vitalsResp.ok &&
          !metricsRpcResp.ok &&
          !invNumRpcResp.ok,
        `partners=${Array.isArray(partnersPubJson) ? partnersPubJson.length : 0}, blocked=${notifTplResp.status}/${invoicesResp.status}/${backupsResp.status}/${analyticsResp.status}/${vitalsResp.status}/${metricsRpcResp.status}/${invNumRpcResp.status}`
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
        (SELECT count(*)::int FROM public.career_openings) AS career_openings,
        (SELECT count(*)::int FROM public.issued_certificates WHERE certificate_code = 'TSL-CERT-2026-IFRS-0001') AS sample_cert,
        (SELECT count(*)::int FROM public.contacts) AS contacts,
        (SELECT count(*)::int FROM public.user_profiles WHERE role = 'super_admin' AND is_active = true) AS super_admins
    `);
    const sc = seedCounts.rows[0];
    check(
      'Authentic TSL Sustainability content seeded cleanly',
      sc.site_settings === 1 &&
        sc.cms_sections >= 14 &&
        sc.services >= 13 &&
        sc.academy_programs >= 9 &&
        sc.events === 4 &&
        sc.active_ads >= 1 &&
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

    // 15. Verify Migration 008 & 009: check_media_references (query-stripping + album context), checkin_pin & case-insensitive contacts unique index
    const sampleGalleryMedia = await client.query(
      "SELECT image_url FROM public.gallery_media WHERE image_url IS NOT NULL AND image_url <> '' LIMIT 1"
    );
    const sampleGalleryUrl = sampleGalleryMedia.rows[0]?.image_url || '';
    const mig008Refs = await client.query(
      `SELECT entity_type, entity_label, page_or_location, field_name
       FROM public.check_media_references($1::text[])`,
      [[
        'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp?v=99#top',
        ...(sampleGalleryUrl ? [`${sampleGalleryUrl}?cache=1`] : []),
      ]]
    );
    const mig008Pin = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'registration_attendees' AND column_name = 'checkin_pin') AS pin_col,
        (SELECT count(*)::int FROM public.registration_attendees WHERE checkin_pin IS NULL OR checkin_pin !~ '^[0-9]{6}$') AS invalid_pins,
        (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_contacts_email_lower_unique') AS contacts_unique_idx
    `);
    const galleryHit = mig008Refs.rows.find((r) => r.entity_type === 'gallery_media');
    check(
      'Migration 008/009 check_media_references() strips ?query/#hash + reports album context, checkin_pin & contacts unique index exist',
      mig008Refs.rows.some((r) => r.entity_type === 'site_settings') &&
        (!sampleGalleryUrl || Boolean(galleryHit && String(galleryHit.page_or_location || '').includes('Album:'))) &&
        mig008Pin.rows[0].pin_col === 1 &&
        mig008Pin.rows[0].invalid_pins === 0 &&
        mig008Pin.rows[0].contacts_unique_idx === 1,
      `refs=${mig008Refs.rows.length}, gallery_loc=${galleryHit?.page_or_location || 'n/a'}, unique_idx=${mig008Pin.rows[0].contacts_unique_idx}`
    );

    // 16. Verify Migration 011: seeded templates, partners, international badges, multi-signatory certs, invoice number format & DB/storage metrics RPC
    const mig011Seeds = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.notification_templates WHERE channel = 'email') AS email_tpls,
        (SELECT count(*)::int FROM public.notification_templates WHERE channel = 'sms') AS sms_tpls,
        (SELECT count(*)::int FROM public.partners_sponsors WHERE is_published = true) AS partners,
        (SELECT count(*)::int FROM public.badge_templates) AS badge_tpls,
        (SELECT count(*)::int FROM public.certificate_templates) AS cert_tpls,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'badge_templates'
           AND column_name IN ('preset_standard','print_mode','show_role_band','show_checkin_pin','show_sponsors_strip','show_lanyard_slot','role_colors','event_type')) AS badge_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'certificate_templates'
           AND column_name IN ('event_type','layout_style','footer_note','cpd_hours_label','show_seal','show_qr','show_border','enable_digital_signatures','background_image_url','seal_text')) AS cert_cols
    `);
    const m11 = mig011Seeds.rows[0];
    check(
      'Migration 011: 8 notification templates (5 email + 3 SMS), 5 verified partners, 6 badge standards & 4 cert templates seeded',
      m11.email_tpls >= 5 &&
        m11.sms_tpls >= 3 &&
        m11.partners >= 5 &&
        m11.badge_tpls >= 6 &&
        m11.cert_tpls >= 4 &&
        m11.badge_cols === 8 &&
        m11.cert_cols === 10,
      JSON.stringify(m11)
    );

    const dbMetricsRes = await client.query('SELECT public.admin_get_db_storage_metrics() AS m');
    const dm = dbMetricsRes.rows[0]?.m;
    const vcRes = await client.query(
      "SELECT is_valid, rendered_metadata->'template'->>'name' AS tpl_name FROM public.verify_certificate('TSL-CERT-2026-IFRS-0001')"
    );
    // Test member (unprivileged authenticated) blocked from admin_get_db_storage_metrics() + verify invoice number format without leaking sequence drift
    await client.query('BEGIN');
    let unprivMetricsBlocked = false;
    let sampleInvNum = '';
    try {
      const seqBefore = await client.query('SELECT last_value, is_called FROM public.tsl_invoice_seq');
      const invGen = await client.query('SELECT public.generate_invoice_number() AS num');
      sampleInvNum = String(invGen.rows[0]?.num || '');
      await client.query('SELECT setval($1, $2, $3)', [
        'public.tsl_invoice_seq',
        Number(seqBefore.rows[0].last_value),
        Boolean(seqBefore.rows[0].is_called),
      ]);

      await client.query('SET LOCAL ROLE authenticated');
      await client.query("SELECT set_config('request.jwt.claim.role', 'authenticated', true)");
      await client.query(
        "SELECT set_config('request.jwt.claims', $1, true)",
        [JSON.stringify({ sub: '00000000-0000-4000-8000-000000000099', role: 'authenticated' })]
      );
      const blkUnpriv = await expectError(
        client,
        'SELECT public.admin_get_db_storage_metrics()',
        [],
        'sp_unpriv_metrics'
      );
      unprivMetricsBlocked = blkUnpriv.blocked;
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 011: admin_get_db_storage_metrics() (41/41 RLS + tsl-media), unprivileged caller blocked, generate_invoice_number() & verify_certificate() template embed',
      Boolean(dm) &&
        Number(dm.database_size_bytes) > 0 &&
        Number(dm.total_public_tables) === EXPECTED_TABLES.length &&
        Number(dm.rls_enabled_tables) === EXPECTED_TABLES.length &&
        Array.isArray(dm.tables) &&
        dm.tables.length === EXPECTED_TABLES.length &&
        dm.storage?.bucket_id === 'tsl-media' &&
        Number(dm.storage?.object_count) > 0 &&
        unprivMetricsBlocked &&
        /^INV-TSL-[0-9]{4}-[0-9]{4}$/.test(sampleInvNum) &&
        vcRes.rows[0]?.is_valid === true &&
        Boolean(vcRes.rows[0]?.tpl_name),
      `db=${dm?.database_size_pretty}, tables=${dm?.total_public_tables}, storage_objs=${dm?.storage?.object_count}, inv=${sampleInvNum}, unpriv_blocked=${unprivMetricsBlocked}`
    );

    // 17. Verify Migration 013: partners_sponsors 'client' tier, show_on_event_badges column & partial index
    const mig013Schema = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'partners_sponsors'
           AND column_name = 'show_on_event_badges') AS badge_flag_col,
        (SELECT count(*)::int FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
         WHERE n.nspname = 'public' AND t.relname = 'partners_sponsors'
           AND c.contype = 'c'
           AND pg_get_constraintdef(c.oid) LIKE '%client%') AS client_check_present,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'partners_sponsors'
           AND indexname = 'idx_partners_sponsors_event_badges') AS badge_partial_idx
    `);
    let clientInsertOk = false;
    let invalidTierBlocked = false;
    await client.query('BEGIN');
    try {
      const insClient = await client.query(`
        INSERT INTO public.partners_sponsors (name, slug, category, show_on_event_badges, is_published)
        VALUES ('_Verify Corporate Client', '_verify-corporate-client-013', 'client', true, false)
        RETURNING category, show_on_event_badges
      `);
      clientInsertOk =
        insClient.rows[0]?.category === 'client' &&
        insClient.rows[0]?.show_on_event_badges === true;

      const blkBadTier = await expectError(
        client,
        `INSERT INTO public.partners_sponsors (name, slug, category)
         VALUES ('_Verify Bad Tier', '_verify-bad-tier-013', 'invalid_tier_013')`,
        [],
        'sp_partner_bad_tier'
      );
      invalidTierBlocked = blkBadTier.blocked;
    } finally {
      await client.query('ROLLBACK');
    }
    const m13 = mig013Schema.rows[0];
    check(
      'Migration 013: partners_sponsors supports client tier, show_on_event_badges column, partial index & rejects invalid tiers',
      m13.badge_flag_col === 1 &&
        m13.client_check_present >= 1 &&
        m13.badge_partial_idx === 1 &&
        clientInsertOk &&
        invalidTierBlocked,
      `col=${m13.badge_flag_col}, check=${m13.client_check_present}, idx=${m13.badge_partial_idx}, client_ok=${clientInsertOk}, invalid_blocked=${invalidTierBlocked}`
    );

    // 18. Verify Migration 014: Full 24-Page Company Profile Alignment
    const mig014SiteRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'site_settings'
           AND column_name IN ('tertiary_phone', 'ghana_post_gps', 'contact_display_config')) AS site_cols,
        (SELECT count(*)::int FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
         WHERE n.nspname = 'public' AND t.relname = 'site_settings'
           AND c.conname = 'site_settings_ghana_post_gps_format_check') AS gps_check,
        (SELECT row_to_json(s) FROM (
           SELECT address, support_phone, secondary_phone, tertiary_phone, primary_email, tagline, ghana_post_gps, contact_display_config
           FROM public.site_settings WHERE singleton_key = 'default' LIMIT 1
         ) s) AS settings_row
    `);
    const m14Site = mig014SiteRes.rows[0];
    const sr = m14Site.settings_row || {};
    const cfg = sr.contact_display_config || {};
    const cfgKeys = [
      'show_email',
      'show_support_phone',
      'show_secondary_phone',
      'show_tertiary_phone',
      'show_address',
      'show_ghana_post_gps',
    ];
    const cfgValid = cfgKeys.every((k) => typeof cfg[k] === 'boolean');

    let gpsValidAccepted = false;
    let gpsInvalidBlocked = false;
    await client.query('BEGIN');
    try {
      await client.query(
        "UPDATE public.site_settings SET ghana_post_gps = 'GA-183-8164' WHERE singleton_key = 'default'"
      );
      await client.query(
        "UPDATE public.site_settings SET ghana_post_gps = 'GZ-0123-4567' WHERE singleton_key = 'default'"
      );
      await client.query(
        "UPDATE public.site_settings SET ghana_post_gps = NULL WHERE singleton_key = 'default'"
      );
      gpsValidAccepted = true;

      const blkBadGps1 = await expectError(
        client,
        "UPDATE public.site_settings SET ghana_post_gps = 'INVALID-123' WHERE singleton_key = 'default'",
        [],
        'sp_bad_gps_1'
      );
      const blkBadGps2 = await expectError(
        client,
        "UPDATE public.site_settings SET ghana_post_gps = 'ga-183-8164' WHERE singleton_key = 'default'",
        [],
        'sp_bad_gps_2'
      );
      gpsInvalidBlocked = blkBadGps1.blocked && blkBadGps2.blocked;
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 014 (18a): site_settings has 3 official phones, GhanaPostGPS column + CHECK guard & contact_display_config',
      m14Site.site_cols === 3 &&
        m14Site.gps_check === 1 &&
        sr.address === 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana' &&
        sr.support_phone === '+233 244 641 447' &&
        sr.secondary_phone === '+233 (0) 302 720 629' &&
        sr.tertiary_phone === '+233 (0) 53 506 5476' &&
        sr.primary_email === 'info@tslsustainability.com' &&
        cfgValid &&
        gpsValidAccepted &&
        gpsInvalidBlocked,
      `cols=${m14Site.site_cols}/3, gps_check=${m14Site.gps_check}, valid_ok=${gpsValidAccepted}, invalid_blocked=${gpsInvalidBlocked}`
    );

    const mig014CmsRes = await client.query(`
      SELECT
        (SELECT items FROM public.cms_sections WHERE page_slug = 'about' AND section_key = 'team' LIMIT 1) AS team_items,
        (SELECT jsonb_build_object('published', is_published, 'media_url', media_url, 'len', length(COALESCE(body, '')))
           FROM public.cms_sections WHERE page_slug = 'about' AND section_key = 'founder_message' LIMIT 1) AS founder_msg,
        (SELECT items FROM public.cms_sections WHERE page_slug = 'about' AND section_key = 'mission_approach' LIMIT 1) AS mission_items,
        (SELECT items FROM public.cms_sections WHERE page_slug = 'home' AND section_key = 'partner_reasons' LIMIT 1) AS reasons_items,
        (SELECT items FROM public.cms_sections WHERE page_slug = 'home' AND section_key = 'impact_platforms' AND is_published = true LIMIT 1) AS impact_items,
        (SELECT count(*)::int FROM public.cms_sections
          WHERE COALESCE(title, '') ILIKE '%MESTI%' OR COALESCE(subtitle, '') ILIKE '%MESTI%'
             OR COALESCE(body, '') ILIKE '%MESTI%' OR items::text ILIKE '%MESTI%') AS cms_mesti,
        (SELECT count(*)::int FROM public.events
          WHERE COALESCE(summary, '') ILIKE '%MESTI%' OR COALESCE(description, '') ILIKE '%MESTI%'
             OR partner_logos::text ILIKE '%MESTI%') AS events_mesti,
        (SELECT count(*)::int FROM public.news_articles
          WHERE COALESCE(excerpt, '') ILIKE '%MESTI%' OR COALESCE(body, '') ILIKE '%MESTI%') AS news_mesti,
        (SELECT count(*)::int FROM public.events WHERE contact_phones::text LIKE '%555 551 917%') AS events_legacy_phone,
        (SELECT count(*)::int FROM public.notification_templates
          WHERE COALESCE(body_html, '') LIKE '%535 065 476%' OR body_text LIKE '%535 065 476%' OR body_text LIKE '%HSE No.2%') AS tpl_legacy_contact
    `);
    const m14Cms = mig014CmsRes.rows[0];
    const teamItems = Array.isArray(m14Cms.team_items) ? m14Cms.team_items : [];
    const expectedTeamNames = [
      'Dr. Ing. Shelter Lotsu',
      'Mr. Henry Lotsu',
      'Mr. Dyson Jumpah',
      'Dr. Alemu H. Girmisso',
      'Mr. Paul K. Ocran',
      'Mr. Emmanuel Zinsu',
      'Angel Mgawe',
      'Ms. Abiba Umar',
    ];
    const teamNames = teamItems.map((m) => m?.name);
    const teamExactMatch =
      teamItems.length === 8 &&
      expectedTeamNames.every((n, i) => teamNames[i] === n) &&
      !JSON.stringify(teamItems).match(/Hilda|Bubuama/i);
    const missionItems = Array.isArray(m14Cms.mission_items) ? m14Cms.mission_items : [];
    const reasonsItems = Array.isArray(m14Cms.reasons_items) ? m14Cms.reasons_items : [];
    const impactItems = Array.isArray(m14Cms.impact_items) ? m14Cms.impact_items : [];

    check(
      'Migration 014 (18b): strictly 8 official team members, Founder Message, Vision/Mission/Commitment, 5 Why Choose Us, 3 Impact Platforms & 0 MESTI/legacy leaks',
      teamExactMatch &&
        m14Cms.founder_msg?.published === true &&
        String(m14Cms.founder_msg?.media_url || '').includes('team/dr-lotsu.webp') &&
        Number(m14Cms.founder_msg?.len || 0) >= 200 &&
        missionItems.filter((i) => i?.category === 'commitment').length === 4 &&
        reasonsItems.length === 5 &&
        impactItems.length === 3 &&
        m14Cms.cms_mesti === 0 &&
        m14Cms.events_mesti === 0 &&
        m14Cms.news_mesti === 0 &&
        m14Cms.events_legacy_phone === 0 &&
        m14Cms.tpl_legacy_contact === 0,
      `team=${teamItems.length}, commitments=${missionItems.filter((i) => i?.category === 'commitment').length}, reasons=${reasonsItems.length}, impact=${impactItems.length}, mesti=${m14Cms.cms_mesti}/${m14Cms.events_mesti}/${m14Cms.news_mesti}`
    );

    const mig014CatalogRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.services WHERE is_published = true) AS total_services,
        (SELECT count(*)::int FROM public.services
          WHERE is_published = true
            AND slug IN (
              'electricity-power-sector-esg',
              'agriculture-sector-sustainability',
              'governance-ethics-compliance',
              'climate-action-projects-impact-financing'
            )) AS new_services,
        (SELECT count(*)::int FROM public.academy_programs WHERE is_published = true) AS total_programs,
        (SELECT count(*)::int FROM public.academy_programs
          WHERE is_published = true
            AND (slug, code) IN (
              ('water-waste-biodiversity-management', 'TSL-ENV-205'),
              ('hse-management-sustainability', 'TSL-HSE-206'),
              ('energy-efficiency-renewable-transitions', 'TSL-ENR-207')
            )) AS new_programs,
        (SELECT count(*)::int FROM public.partners_sponsors WHERE is_published = true) AS total_partners,
        (SELECT count(*)::int FROM public.partners_sponsors WHERE is_published = true AND category = 'client') AS client_partners,
        (SELECT logo_url FROM public.partners_sponsors WHERE slug = 'sector-fusion-enterprise' LIMIT 1) AS sf_logo_url,
        (SELECT website_url FROM public.partners_sponsors WHERE slug = 'sector-fusion-enterprise' LIMIT 1) AS sf_website_url
    `);
    const m14Cat = mig014CatalogRes.rows[0];
    let sfLogoHttpOk = true;
    if (m14Cat.sf_logo_url) {
      const sfResp = await fetch(m14Cat.sf_logo_url, { method: 'HEAD' });
      sfLogoHttpOk =
        sfResp.ok && String(sfResp.headers.get('content-type') || '').toLowerCase().includes('image/webp');
    } else {
      sfLogoHttpOk = false;
    }

    check(
      'Migration 014 (18c): 13 published services (+4 new), 9 published academy programs (+3 new), 32+ partners/clients & SectorFusion WebP logo + legal URL live',
      m14Cat.total_services >= 13 &&
        m14Cat.new_services === 4 &&
        m14Cat.total_programs >= 9 &&
        m14Cat.new_programs === 3 &&
        m14Cat.total_partners >= 32 &&
        m14Cat.client_partners >= 13 &&
        String(m14Cat.sf_logo_url || '').includes('/tsl-media/partners/') &&
        String(m14Cat.sf_logo_url || '').endsWith('.webp') &&
        String(m14Cat.sf_website_url || '').replace(/\/+$/, '') === 'https://www.sectorfusionenterprise.com' &&
        sfLogoHttpOk,
      `services=${m14Cat.total_services} (new=${m14Cat.new_services}), programs=${m14Cat.total_programs} (new=${m14Cat.new_programs}), partners=${m14Cat.total_partners} (clients=${m14Cat.client_partners}), sf_logo_webp=${sfLogoHttpOk}, sf_url=${m14Cat.sf_website_url}`
    );

    // 19. Verify Migration 015: Enterprise Upgrades A–C, Finance Challenges & Refund Policy, Team Directory & Storage Hygiene
    const mig015ColsRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'site_settings'
           AND column_name IN ('org_tin','tax_config','fx_usd_rate','company_profile_pdf_url','mfa_required_roles','refund_policy_config')) AS site_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'invoices'
           AND column_name = 'tax_breakdown') AS inv_tax_col,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'events'
           AND column_name = 'require_feedback_for_certificate') AS evt_fb_col,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'event_registrations'
           AND column_name IN ('promo_code','promo_discount_amount')) AS reg_promo_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'marketing_campaigns'
           AND column_name = 'resume_cursor') AS camp_cursor_col,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'attendance_logs'
           AND indexname = 'idx_attendance_logs_attendee_session_action') AS att_session_idx,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'payment_webhook_events'
           AND indexname = 'idx_payment_webhook_events_provider_external_id') AS webhook_uniq_idx,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'event_feedback_surveys'
           AND indexname = 'idx_event_feedback_surveys_event_email_unique') AS survey_uniq_idx,
        (SELECT count(*)::int FROM public.role_permissions
         WHERE permission = 'finance.view'
           AND role IN ('super_admin','admin','finance_officer','viewer')) AS finance_view_roles
    `);
    const m15c = mig015ColsRes.rows[0];
    check(
      'Migration 015 (19a): site_settings (6 cols), invoices.tax_breakdown, promo/feedback/cursor cols, multi-day attendance & unique indexes + finance.view RBAC',
      m15c.site_cols === 6 &&
        m15c.inv_tax_col === 1 &&
        m15c.evt_fb_col === 1 &&
        m15c.reg_promo_cols === 2 &&
        m15c.camp_cursor_col === 1 &&
        m15c.att_session_idx === 1 &&
        m15c.webhook_uniq_idx === 1 &&
        m15c.survey_uniq_idx === 1 &&
        m15c.finance_view_roles === 4,
      JSON.stringify(m15c)
    );

    // 19b. Team Members seeded (exact 8 official members with portraits preserved)
    const team015Res = await client.query(`
      SELECT full_name, slug, role_title, photo_url, email, is_published
      FROM public.team_members
      ORDER BY display_order ASC, full_name ASC
    `);
    const expectedTeam015 = [
      'Dr. Ing. Shelter Lotsu',
      'Mr. Henry Lotsu',
      'Mr. Dyson Jumpah',
      'Dr. Alemu H. Girmisso',
      'Mr. Paul K. Ocran',
      'Mr. Emmanuel Zinsu',
      'Angel Mgawe',
      'Ms. Abiba Umar',
    ];
    const team015Names = team015Res.rows.map((r) => r.full_name);
    const drLotsuRow = team015Res.rows.find((r) => r.slug === 'dr-ing-shelter-lotsu');
    const abibaRow = team015Res.rows.find((r) => r.slug === 'ms-abiba-umar');
    check(
      'Migration 015 (19b): public.team_members seeded with exact 8 official profiles & preserved portraits for Dr. Lotsu + Ms. Abiba Umar',
      team015Res.rows.length === 8 &&
        expectedTeam015.every((n, i) => team015Names[i] === n) &&
        String(drLotsuRow?.photo_url || '').endsWith('/tsl-media/team/dr-lotsu.webp') &&
        String(abibaRow?.photo_url || '').endsWith('/tsl-media/team/abiba.webp') &&
        abibaRow?.email === 'u.abiba@tslsustainability.com',
      `count=${team015Res.rows.length}, dr_photo=${Boolean(drLotsuRow?.photo_url)}, abiba_photo=${Boolean(abibaRow?.photo_url)}`
    );

    // 19c. Sequences & Generators (CN-TSL-YYYY-NNNN & PC-TSL-YYYY-NNNN) + Anon RLS & RPC isolation
    let sampleCnNum = '';
    let samplePcNum = '';
    let m15AnonTeamCount = 0;
    let m15AnonBlockedAll = false;
    let m15UnprivOrphanBlocked = false;
    await client.query('BEGIN');
    try {
      const cnSeqBefore = await client.query('SELECT last_value, is_called FROM public.tsl_credit_note_seq');
      const cnGen = await client.query('SELECT public.generate_credit_note_number() AS num');
      sampleCnNum = String(cnGen.rows[0]?.num || '');
      await client.query('SELECT setval($1, $2, $3)', [
        'public.tsl_credit_note_seq',
        Number(cnSeqBefore.rows[0].last_value),
        Boolean(cnSeqBefore.rows[0].is_called),
      ]);

      const pcSeqBefore = await client.query('SELECT last_value, is_called FROM public.tsl_payment_challenge_seq');
      const pcGen = await client.query('SELECT public.generate_payment_challenge_number() AS num');
      samplePcNum = String(pcGen.rows[0]?.num || '');
      await client.query('SELECT setval($1, $2, $3)', [
        'public.tsl_payment_challenge_seq',
        Number(pcSeqBefore.rows[0].last_value),
        Boolean(pcSeqBefore.rows[0].is_called),
      ]);

      await client.query('SET LOCAL ROLE anon');
      const anonTeam = await client.query('SELECT slug FROM public.team_members');
      m15AnonTeamCount = anonTeam.rows.length;

      const anonVectors = [
        ["INSERT INTO public.team_members (full_name, slug, role_title) VALUES ('Bot', 'bot-015', 'Bot')", 'sp_m15_tm_ins'],
        ['SELECT * FROM public.invoice_payments', 'sp_m15_ip'],
        ['SELECT * FROM public.credit_notes', 'sp_m15_cn'],
        ['SELECT * FROM public.payment_challenges', 'sp_m15_pc'],
        ['SELECT * FROM public.payment_webhook_events', 'sp_m15_pwe'],
        ['SELECT * FROM public.event_waitlist', 'sp_m15_wl'],
        ['SELECT * FROM public.promo_codes', 'sp_m15_promo'],
        ['SELECT * FROM public.event_feedback_surveys', 'sp_m15_fb'],
        ['SELECT * FROM public.scheduled_notification_runs', 'sp_m15_sched'],
        ['SELECT public.generate_credit_note_number()', 'sp_m15_cn_rpc'],
        ['SELECT public.generate_payment_challenge_number()', 'sp_m15_pc_rpc'],
        ['SELECT * FROM public.admin_find_orphaned_storage_objects()', 'sp_m15_orphan_rpc'],
      ];
      const blkResults = [];
      for (const [sql, sp] of anonVectors) {
        blkResults.push(await expectError(client, sql, [], sp));
      }
      m15AnonBlockedAll = blkResults.every((r) => r.blocked);

      await client.query('RESET ROLE');
      await client.query('SET LOCAL ROLE authenticated');
      await client.query("SELECT set_config('request.jwt.claim.role', 'authenticated', true)");
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: '00000000-0000-4000-8000-000000000099', role: 'authenticated' }),
      ]);
      const blkUnprivOrphan = await expectError(
        client,
        'SELECT * FROM public.admin_find_orphaned_storage_objects()',
        [],
        'sp_m15_unpriv_orphan'
      );
      m15UnprivOrphanBlocked = blkUnprivOrphan.blocked;
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 015 (19c): CN/PC number generators, anon public team_members SELECT (8), anon BLOCKED on 8 private tables + 3 RPCs & unprivileged orphan RPC blocked',
      /^CN-TSL-[0-9]{4}-[0-9]{4}$/.test(sampleCnNum) &&
        /^PC-TSL-[0-9]{4}-[0-9]{4}$/.test(samplePcNum) &&
        m15AnonTeamCount === 8 &&
        m15AnonBlockedAll &&
        m15UnprivOrphanBlocked,
      `cn=${sampleCnNum}, pc=${samplePcNum}, anon_team=${m15AnonTeamCount}, anon_blocked=${m15AnonBlockedAll}, unpriv_orphan_blocked=${m15UnprivOrphanBlocked}`
    );

    // 19d. Upgraded check_media_references() (partners_sponsors + team_members) & admin_find_orphaned_storage_objects()
    const liveSfLogoUrl = String(
      m14Cat.sf_logo_url ||
        'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/sectorfusion-enterprise.webp'
    );
    const liveSfStorageName = liveSfLogoUrl.includes('/tsl-media/')
      ? liveSfLogoUrl.split('/tsl-media/')[1].split('?')[0]
      : 'partners/sectorfusion-enterprise.webp';
    const m15MediaRefs = await client.query(
      `SELECT entity_type, field_name, admin_route
       FROM public.check_media_references($1::text[])`,
      [[
        liveSfLogoUrl,
        'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp',
      ]]
    );
    const hasPartnerRef = m15MediaRefs.rows.some(
      (r) => r.entity_type === 'partner_sponsor' && r.field_name === 'logo_url'
    );
    const hasTeamRef = m15MediaRefs.rows.some(
      (r) => r.entity_type === 'team_member' && r.field_name === 'photo_url'
    );
    const orphanRes = await client.query('SELECT * FROM public.admin_find_orphaned_storage_objects()');
    const orphanSchemaOk =
      orphanRes.rows.length === 0 ||
      orphanRes.rows.every(
        (r) =>
          typeof r.name === 'string' &&
          r.bucket_id === 'tsl-media' &&
          typeof r.public_url === 'string' &&
          r.public_url.includes('/tsl-media/')
      );
    const drLotsuFlaggedAsOrphan = orphanRes.rows.some((r) => r.name === 'team/dr-lotsu.webp');
    const sfLogoFlaggedAsOrphan = orphanRes.rows.some((r) => r.name === liveSfStorageName);
    check(
      'Migration 015 (19d): check_media_references() covers partners_sponsors & team_members; admin_find_orphaned_storage_objects() runs cleanly with 0 false positives on referenced assets',
      hasPartnerRef &&
        hasTeamRef &&
        orphanSchemaOk &&
        !drLotsuFlaggedAsOrphan &&
        !sfLogoFlaggedAsOrphan,
      `partner_ref=${hasPartnerRef}, team_ref=${hasTeamRef}, orphans_found=${orphanRes.rows.length}`
    );

    // 19e. Live PostgREST checks for Migration 015 tables & RPCs
    if (supabaseUrl && publishableKey) {
      const m15Headers = {
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        'Content-Type': 'application/json',
      };
      const [
        tmPubResp,
        ipResp,
        cnResp,
        pcResp,
        pweResp,
        wlResp,
        promoResp,
        fbResp,
        schedResp,
        orphanRpcResp,
      ] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/team_members?select=slug,full_name,role_title`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/invoice_payments?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/credit_notes?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/payment_challenges?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/payment_webhook_events?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/event_waitlist?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/promo_codes?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/event_feedback_surveys?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/scheduled_notification_runs?select=*`, { headers: m15Headers }),
        fetch(`${supabaseUrl}/rest/v1/rpc/admin_find_orphaned_storage_objects`, {
          method: 'POST',
          headers: m15Headers,
          body: JSON.stringify({}),
        }),
      ]);
      const tmPubJson = await tmPubResp.json();
      check(
        'Migration 015 (19e) PostgREST: team_members public GET returns 8 profiles & all 8 private tables + orphan RPC BLOCKED for anon',
        tmPubResp.ok &&
          Array.isArray(tmPubJson) &&
          tmPubJson.length === 8 &&
          !ipResp.ok &&
          !cnResp.ok &&
          !pcResp.ok &&
          !pweResp.ok &&
          !wlResp.ok &&
          !promoResp.ok &&
          !fbResp.ok &&
          !schedResp.ok &&
          !orphanRpcResp.ok,
        `team=${Array.isArray(tmPubJson) ? tmPubJson.length : 0}, blocked=${ipResp.status}/${cnResp.status}/${pcResp.status}/${pweResp.status}/${wlResp.status}/${promoResp.status}/${fbResp.status}/${schedResp.status}/${orphanRpcResp.status}`
      );
    }

    // 20. Verify Migration 018: 6 Media Partners (38/38 Logos), Lapsed Event/Ad Auto-Expiry,
    //     Company Newsletter Schema (newsletter_issues) & 10-Scope Hybrid Search RPC
    const m18PartnersRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'partners_sponsors'
           AND column_name = 'media_channel') AS media_channel_col,
        (SELECT count(*)::int FROM public.partners_sponsors WHERE is_published = true) AS total_published,
        (SELECT count(*)::int FROM public.partners_sponsors
         WHERE is_published = true AND logo_url LIKE '%/tsl-media/partners/%') AS storage_logos,
        (SELECT count(*)::int FROM public.partners_sponsors
         WHERE is_published = true AND category = 'media_partner'
           AND NULLIF(btrim(COALESCE(media_channel, '')), '') IS NOT NULL) AS media_partners,
        (SELECT array_agg(logo_url ORDER BY display_order) FROM public.partners_sponsors
         WHERE is_published = true AND category = 'media_partner') AS media_logo_urls
    `);
    const m18p = m18PartnersRes.rows[0];
    let mediaLogosHttpOk = false;
    if (Array.isArray(m18p.media_logo_urls) && m18p.media_logo_urls.length === 6) {
      const headRes = await Promise.all(
        m18p.media_logo_urls.map(async (u) => {
          const r = await fetch(u, { method: 'HEAD' });
          return r.ok && String(r.headers.get('content-type') || '').toLowerCase().includes('image/webp');
        })
      );
      mediaLogosHttpOk = headRes.every(Boolean);
    }
    check(
      'Migration 018 (20a): partners_sponsors.media_channel + 38/38 Storage logos (incl. 6 Ghanaian media partners verified HTTP 200 WebP)',
      m18p.media_channel_col === 1 &&
        m18p.total_published >= 38 &&
        m18p.storage_logos === m18p.total_published &&
        m18p.media_partners === 6 &&
        mediaLogosHttpOk,
      `total=${m18p.total_published}, storage_logos=${m18p.storage_logos}/${m18p.total_published}, media_partners=${m18p.media_partners}, media_webp_http_ok=${mediaLogosHttpOk}`
    );

    const m18ExpiryRes = await client.query(`
      SELECT
        (SELECT status FROM public.events WHERE slug = 'ifrs-s1-s2-preparers-workshop-dec-2026' LIMIT 1) AS dec_event_status,
        (SELECT status FROM public.events WHERE slug = 'ifrs-scope-1-2-virtual-clinic-jan-2027' LIMIT 1) AS jan_event_status,
        (SELECT count(*)::int FROM public.ad_campaigns WHERE is_active = true AND ends_at IS NOT NULL AND ends_at < now()) AS active_expired_ads,
        (SELECT is_active FROM public.ad_campaigns WHERE slug = 'spie-2027-assurance-advisory-banner' LIMIT 1) AS spie_banner_active,
        (SELECT cta_primary_url FROM public.cms_sections WHERE page_slug = 'home' AND section_key = 'workshop_spotlight' LIMIT 1) AS spotlight_cta
    `);
    const m18e = m18ExpiryRes.rows[0];
    check(
      'Migration 018 (20b): lapsed Dec 2026 event marked completed, Q1 2027 virtual clinic open, expired ads deactivated & home spotlight refreshed',
      m18e.dec_event_status === 'completed' &&
        m18e.jan_event_status === 'registration_open' &&
        m18e.active_expired_ads === 0 &&
        m18e.spie_banner_active === true &&
        m18e.spotlight_cta === '/events/ifrs-scope-1-2-virtual-clinic-jan-2027',
      JSON.stringify(m18e)
    );

    let sampleNlNum = '';
    let m18AnonNlCount = 0;
    let m18AnonNlBlocked = false;
    let m18SearchHits = {};
    await client.query('BEGIN');
    try {
      const nlSeqBefore = await client.query('SELECT last_value, is_called FROM public.newsletter_issue_seq');
      const nlGen = await client.query('SELECT public.generate_newsletter_issue_number() AS num');
      sampleNlNum = String(nlGen.rows[0]?.num || '');
      await client.query('SELECT setval($1, $2, $3)', [
        'public.newsletter_issue_seq',
        Number(nlSeqBefore.rows[0].last_value),
        Boolean(nlSeqBefore.rows[0].is_called),
      ]);

      await client.query('SET LOCAL ROLE anon');
      const anonNl = await client.query('SELECT slug, status, published_publicly FROM public.newsletter_issues');
      m18AnonNlCount = anonNl.rows.length;
      const blkAnonNlIns = await expectError(
        client,
        `INSERT INTO public.newsletter_issues (slug, title) VALUES ('bot-nl-018', 'Bot Newsletter')`,
        [],
        'sp_m18_nl_ins'
      );
      const blkAnonNlRpc = await expectError(
        client,
        'SELECT public.generate_newsletter_issue_number()',
        [],
        'sp_m18_nl_rpc'
      );
      m18AnonNlBlocked =
        blkAnonNlIns.blocked &&
        blkAnonNlRpc.blocked &&
        anonNl.rows.every((r) => r.published_publicly === true && ['sent', 'archived'].includes(r.status));

      const searchQueries = [
        ['PwC', 'partner'],
        ['Joy News', 'partner'],
        ['Shelter', 'team_member'],
        ['SectorFusion', 'partner'],
        ['MEST', 'partner'],
        ['KPMG', 'partner'],
        ['newsletter', 'newsletter'],
        ['GPS', 'page_section'],
      ];
      for (const [term, expectedType] of searchQueries) {
        const sr = await client.query('SELECT entity_type, slug, title FROM public.search_tsl_content($1, 25)', [term]);
        m18SearchHits[term] = sr.rows.some((r) => r.entity_type === expectedType);
      }
      const pctRes = await client.query("SELECT entity_type, slug FROM public.search_tsl_content('%', 25)");
      m18SearchHits['wildcard_safe'] = !pctRes.rows.some((r) =>
        ['pwc-ghana', 'kpmg-ghana', 'dr-ing-shelter-lotsu', 'joy-news-ghana'].includes(r.slug)
      );
    } finally {
      await client.query('ROLLBACK');
    }

    const m18BucketRes = await client.query(`
      SELECT
        ('application/pdf' = ANY(allowed_mime_types)) AS allows_pdf
      FROM storage.buckets
      WHERE id = 'tsl-media'
    `);
    const m18NlRefs = await client.query(
      `SELECT entity_type, field_name
       FROM public.check_media_references($1::text[])
       WHERE entity_type = 'newsletter_issue'`,
      [['https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-virtual-executive-clinic.webp']]
    );
    const m18MediaOrphans = await client.query(
      `SELECT name FROM public.admin_find_orphaned_storage_objects()
       WHERE name = ANY($1::text[])`,
      [[
        'partners/daily-graphic.webp',
        'partners/gbc-news.webp',
        'partners/metro-tv-ghana.webp',
        'partners/joy-news-ghana.webp',
        'partners/ghanaweb.webp',
        'partners/citi-fm-newsroom.webp',
      ]]
    );
    check(
      'Migration 018 (20c): newsletter_issues RLS/seq/seed, PDF bucket MIME, check_media_references() newsletter coverage & 0 media-logo orphans',
      /^TSL-NL-[0-9]{4}-[0-9]{2,}$/.test(sampleNlNum) &&
        m18AnonNlCount === 1 &&
        m18AnonNlBlocked &&
        m18BucketRes.rows[0]?.allows_pdf === true &&
        m18NlRefs.rows.length >= 1 &&
        m18MediaOrphans.rows.length === 0,
      `nl_num=${sampleNlNum}, anon_public_issues=${m18AnonNlCount}, pdf_mime=${m18BucketRes.rows[0]?.allows_pdf}, nl_refs=${m18NlRefs.rows.length}, media_orphans=${m18MediaOrphans.rows.length}`
    );

    const allSearchHitsOk = Object.values(m18SearchHits).every(Boolean);
    check(
      'Migration 018 (20d): 10-scope search_tsl_content() matches PwC, Joy News, Shelter, SectorFusion, MEST, KPMG, newsletter, GPS & escapes %',
      allSearchHitsOk,
      JSON.stringify(m18SearchHits)
    );

    if (supabaseUrl && publishableKey) {
      const m18Headers = {
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        'Content-Type': 'application/json',
      };
      const [nlPubResp, partnersAllResp] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/newsletter_issues?select=issue_number,slug,status,published_publicly`, {
          headers: m18Headers,
        }),
        fetch(`${supabaseUrl}/rest/v1/partners_sponsors?select=slug,category,media_channel,logo_url`, {
          headers: m18Headers,
        }),
      ]);
      const nlPubJson = await nlPubResp.json();
      const partnersAllJson = await partnersAllResp.json();
      check(
        'Migration 018 (20e) PostgREST: anon reads 1 public newsletter issue (draft hidden) & 38 published partner/media rows',
        nlPubResp.ok &&
          Array.isArray(nlPubJson) &&
          nlPubJson.length === 1 &&
          nlPubJson[0]?.slug === 'tsl-ghana-ifrs-s1-s2-q1-2027-readiness-briefing' &&
          partnersAllResp.ok &&
          Array.isArray(partnersAllJson) &&
          partnersAllJson.length >= 38 &&
          partnersAllJson.filter((p) => p.category === 'media_partner').length === 6,
        `public_newsletters=${Array.isArray(nlPubJson) ? nlPubJson.length : 0}, partners=${Array.isArray(partnersAllJson) ? partnersAllJson.length : 0}`
      );
    }

    // 21. Verify Migration 019: FX Auto-Sync / Alert Webhooks / Offsite Backups, Corporate PO & Net-15/30,
    //     Alumni OTP Sessions, Private Course Materials Vault & `tsl-course-materials` Private Storage Bucket
    const m19SchemaRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'site_settings'
           AND column_name IN ('fx_auto_sync_enabled','fx_locked_manual','fx_last_synced_at','fx_source_label','alert_webhook_config','offsite_backup_config')) AS site_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'invoices'
           AND column_name IN ('po_number','po_document_url','payment_terms','po_approval_status','po_reviewed_by','po_reviewed_at','po_review_notes')) AS inv_po_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'event_registrations'
           AND column_name IN ('po_number','po_document_url','payment_terms')) AS reg_po_cols,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'invoices'
           AND indexname IN ('idx_invoices_po_approval_status','idx_invoices_po_reviewed_by')) AS inv_po_indexes,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'alumni_otp_sessions'
           AND indexname IN ('idx_alumni_otp_sessions_email','idx_alumni_otp_sessions_session_token_hash','idx_alumni_otp_sessions_otp_expires_at')) AS otp_indexes,
        (SELECT count(*)::int FROM public.course_materials WHERE is_published = true) AS seeded_materials
    `);
    const m19s = m19SchemaRes.rows[0];
    check(
      'Migration 019 (21a): site_settings (6 cols), invoices PO/terms (7 cols + 2 indexes), event_registrations PO/terms (3 cols), alumni_otp_sessions indexes & 2 seeded course_materials',
      m19s.site_cols === 6 &&
        m19s.inv_po_cols === 7 &&
        m19s.reg_po_cols === 3 &&
        m19s.inv_po_indexes === 2 &&
        m19s.otp_indexes === 3 &&
        m19s.seeded_materials >= 2,
      JSON.stringify(m19s)
    );

    const m19BucketRes = await client.query(`
      SELECT id, public, file_size_limit, allowed_mime_types
      FROM storage.buckets
      WHERE id = 'tsl-course-materials'
    `);
    const m19b = m19BucketRes.rows[0];
    const m19StoragePolicies = await client.query(`
      SELECT policyname, cmd, roles
      FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname LIKE 'tsl_course_materials_%'
      ORDER BY policyname
    `);
    const m19PolicyCmds = new Set(m19StoragePolicies.rows.map((r) => r.cmd));
    const m19HasAnonStoragePolicy = m19StoragePolicies.rows.some(
      (r) => Array.isArray(r.roles) && r.roles.includes('anon')
    );
    check(
      'Migration 019 (21b): private storage bucket `tsl-course-materials` (public=false, 25MB, 9 MIMEs) & 4 staff-only RLS policies (0 anon)',
      Boolean(m19b) &&
        m19b.public === false &&
        Number(m19b.file_size_limit) === 26214400 &&
        Array.isArray(m19b.allowed_mime_types) &&
        m19b.allowed_mime_types.includes('application/pdf') &&
        m19b.allowed_mime_types.includes('application/vnd.openxmlformats-officedocument.presentationml.presentation') &&
        m19b.allowed_mime_types.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') &&
        m19StoragePolicies.rows.length === 4 &&
        m19PolicyCmds.has('SELECT') &&
        m19PolicyCmds.has('INSERT') &&
        m19PolicyCmds.has('UPDATE') &&
        m19PolicyCmds.has('DELETE') &&
        !m19HasAnonStoragePolicy,
      m19b
        ? `public=${m19b.public}, limit=${m19b.file_size_limit}, mimes=${m19b.allowed_mime_types?.length}, policies=${m19StoragePolicies.rows.length}, anon_leak=${m19HasAnonStoragePolicy}`
        : 'bucket missing'
    );

    // 21c. Role-impersonated RLS & CHECK constraint + check_media_references PO URL coverage (rolled back)
    let m19PoChecksOk = false;
    let m19AnonBlocked = false;
    let m19MemberBlocked = false;
    let m19MediaRefPoOk = false;
    await client.query('BEGIN');
    try {
      const testPoUrl = 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/po/qa-verify-019.pdf';
      const anyEvt = await client.query('SELECT id FROM public.events LIMIT 1');
      const testEvtId = anyEvt.rows[0]?.id;

      const blkBadTerms = await expectError(
        client,
        `INSERT INTO public.invoices (invoice_number, bill_to_name, payment_terms) VALUES ('INV-QA-019-BAD1', 'QA Bad Terms', 'net_90')`,
        [],
        'sp_m19_bad_terms'
      );
      const blkBadPoStatus = await expectError(
        client,
        `INSERT INTO public.invoices (invoice_number, bill_to_name, po_approval_status) VALUES ('INV-QA-019-BAD2', 'QA Bad PO Status', 'invalid_status')`,
        [],
        'sp_m19_bad_po_status'
      );
      m19PoChecksOk = blkBadTerms.blocked && blkBadPoStatus.blocked;

      const insInv = await client.query(
        `INSERT INTO public.invoices (invoice_number, bill_to_name, po_number, po_document_url, payment_terms, po_approval_status)
         VALUES ('INV-QA-019-OK', 'QA Corporate PO', 'PO-QA-2026-019', $1, 'net_30', 'pending_review')
         RETURNING id`,
        [testPoUrl]
      );
      const insReg = await client.query(
        `INSERT INTO public.event_registrations (registration_code, event_id, primary_contact_name, primary_contact_email, primary_contact_phone, po_number, po_document_url, payment_terms)
         VALUES ('TSL-REG-QA-019', $1, 'QA Corporate PO', 'qa-po-019@example.com', '+233240000019', 'PO-QA-2026-019', $2, 'net_15')
         RETURNING id`,
        [testEvtId, testPoUrl]
      );
      const poRefs = await client.query(
        'SELECT entity_type, field_name FROM public.check_media_references($1::text[])',
        [[testPoUrl]]
      );
      m19MediaRefPoOk =
        Boolean(insInv.rows[0]?.id) &&
        Boolean(insReg.rows[0]?.id) &&
        poRefs.rows.some((r) => r.entity_type === 'invoice' && r.field_name === 'po_document_url') &&
        poRefs.rows.some((r) => r.entity_type === 'event_registration' && r.field_name === 'po_document_url');

      await client.query('SET LOCAL ROLE anon');
      const blkAnonOtp = await expectError(client, 'SELECT * FROM public.alumni_otp_sessions', [], 'sp_m19_anon_otp');
      const blkAnonMat = await expectError(client, 'SELECT * FROM public.course_materials', [], 'sp_m19_anon_mat');
      m19AnonBlocked = blkAnonOtp.blocked && blkAnonMat.blocked;

      await client.query('RESET ROLE');
      await client.query('SET LOCAL ROLE authenticated');
      await client.query("SELECT set_config('request.jwt.claim.role', 'authenticated', true)");
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: '00000000-0000-4000-8000-000000000099', role: 'authenticated' }),
      ]);
      const blkAuthOtp = await expectError(client, 'SELECT * FROM public.alumni_otp_sessions', [], 'sp_m19_auth_otp');
      const memberMatRes = await client.query('SELECT id FROM public.course_materials');
      m19MemberBlocked = blkAuthOtp.blocked && memberMatRes.rows.length === 0;
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 019 (21c): PO CHECK guards, check_media_references() PO URLs (invoices + registrations), anon & unprivileged member blocked on alumni_otp_sessions + course_materials',
      m19PoChecksOk && m19MediaRefPoOk && m19AnonBlocked && m19MemberBlocked,
      `po_checks=${m19PoChecksOk}, po_media_refs=${m19MediaRefPoOk}, anon_blocked=${m19AnonBlocked}, member_blocked=${m19MemberBlocked}`
    );

    if (supabaseUrl && publishableKey) {
      const m19Headers = {
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        'Content-Type': 'application/json',
      };
      const [otpResp, matResp] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/alumni_otp_sessions?select=*`, { headers: m19Headers }),
        fetch(`${supabaseUrl}/rest/v1/course_materials?select=*`, { headers: m19Headers }),
      ]);
      check(
        'Migration 019 (21d) PostgREST: anon strictly BLOCKED from alumni_otp_sessions & course_materials',
        !otpResp.ok && !matResp.ok,
        `statuses=${otpResp.status}/${matResp.status}`
      );
    }

    // 22. Verify Migration 020: Institutional Certificate Co-Branding, 5-Surface Partner Matrix,
    //     Multi-Currency Settlement Accounts, Badge Role Themes, Newsletter Sponsor Spotlight & Historical Media Protection
    const m20SchemaRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'partners_sponsors'
           AND column_name IN ('show_on_certificates','show_on_newsletters','show_on_event_detail')) AS partner_cols,
        (SELECT count(*)::int FROM public.partners_sponsors
         WHERE slug IN ('ifrs-sustainability-alliance-issb','institute-of-chartered-accountants-ghana-icag')
           AND show_on_certificates = true) AS cert_seeded_partners,
        (SELECT count(*)::int FROM public.partners_sponsors
         WHERE category IN ('platinum_sponsor','gold_sponsor','institutional_sponsor')
           AND show_on_newsletters = true) AS nl_seeded_sponsors,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'certificate_templates'
           AND column_name IN (
             'serial_prefix','accreditation_code','validity_years','font_pairing',
             'stamp_mode','stamp_image_url','watermark_enabled','watermark_image_url',
             'watermark_opacity','partner_branding_config'
           )) AS cert_tpl_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'issued_certificates'
           AND column_name IN ('valid_until','template_snapshot')) AS issued_cert_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'site_settings'
           AND column_name IN ('settlement_accounts_config','badge_branding_config')) AS site_branding_cols,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'newsletter_issues'
           AND column_name IN ('sponsor_partner_id','sponsor_snapshot')) AS nl_sponsor_cols,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'newsletter_issues'
           AND indexname = 'idx_newsletter_issues_sponsor_partner_id') AS nl_sponsor_idx,
        (SELECT jsonb_array_length(settlement_accounts_config->'accounts')
         FROM public.site_settings WHERE singleton_key = 'default' LIMIT 1) AS default_accounts_count,
        (SELECT count(*)::int FROM jsonb_object_keys(
           (SELECT badge_branding_config->'roles' FROM public.site_settings WHERE singleton_key = 'default' LIMIT 1)
         )) AS default_badge_roles_count
    `);
    const m20s = m20SchemaRes.rows[0];
    check(
      'Migration 020 (22a): partner 5-surface cols/seeds, certificate_templates (10 cols), issued_certificates (valid_until + template_snapshot), site_settings branding JSONs & newsletter sponsor FK+index',
      m20s.partner_cols === 3 &&
        m20s.cert_seeded_partners === 2 &&
        m20s.nl_seeded_sponsors >= 3 &&
        m20s.cert_tpl_cols === 10 &&
        m20s.issued_cert_cols === 2 &&
        m20s.site_branding_cols === 2 &&
        m20s.nl_sponsor_cols === 2 &&
        m20s.nl_sponsor_idx === 1 &&
        Number(m20s.default_accounts_count) >= 2 &&
        m20s.default_badge_roles_count === 6,
      JSON.stringify(m20s)
    );

    // 22b. CHECK constraints + Historical Immutability protection in check_media_references() & verify_certificate()
    let m20ChecksOk = false;
    let m20SnapshotProtected = false;
    let m20VerifySnapshotOk = false;
    await client.query('BEGIN');
    try {
      const blkBadFont = await expectError(
        client,
        `INSERT INTO public.certificate_templates (name, font_pairing) VALUES ('_QA Bad Font 020', 'comic_sans')`,
        [],
        'sp_m20_bad_font'
      );
      const blkBadStamp = await expectError(
        client,
        `INSERT INTO public.certificate_templates (name, stamp_mode) VALUES ('_QA Bad Stamp 020', 'invalid_stamp')`,
        [],
        'sp_m20_bad_stamp'
      );
      const blkBadOpacity = await expectError(
        client,
        `INSERT INTO public.certificate_templates (name, watermark_opacity) VALUES ('_QA Bad Opacity 020', 0.50)`,
        [],
        'sp_m20_bad_opacity'
      );
      const blkBadValidity = await expectError(
        client,
        `INSERT INTO public.certificate_templates (name, validity_years) VALUES ('_QA Bad Validity 020', 25)`,
        [],
        'sp_m20_bad_validity'
      );
      m20ChecksOk =
        blkBadFont.blocked &&
        blkBadStamp.blocked &&
        blkBadOpacity.blocked &&
        blkBadValidity.blocked;

      const histLogoUrl = 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/qa-historical-cert-020.webp';
      const histSponsorUrl = 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/qa-newsletter-sponsor-020.webp';
      const histStampUrl = 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/qa-stamp-020.webp';

      await client.query(
        `INSERT INTO public.certificate_templates (name, stamp_mode, stamp_image_url, watermark_enabled, watermark_opacity)
         VALUES ('_QA Stamp Tpl 020', 'uploaded_stamp', $1, true, 0.06)`,
        [histStampUrl]
      );
      await client.query(
        `INSERT INTO public.issued_certificates (
           certificate_code, recipient_name, program_title, completion_date, issue_date, valid_until, status, template_snapshot
         )
         VALUES (
           'TSL-VERIFY-020-HIST', 'Kofi Annan QA', 'IFRS S1 & S2 Assurance', current_date, current_date,
           (current_date + interval '3 years')::date, 'valid',
           jsonb_build_object(
             'name', 'Frozen 2026 Institutional Template',
             'font_pairing', 'institutional_serif',
             'partner_branding_config', jsonb_build_object(
               'header_co_issuers', jsonb_build_array(jsonb_build_object('name', 'QA Co-Issuer', 'logo_url', $1::text))
             )
           )
         )`,
        [histLogoUrl]
      );
      await client.query(
        `INSERT INTO public.newsletter_issues (
           issue_number, slug, title, sponsor_snapshot
         )
         VALUES (
           'TSL-NL-QA-020', 'qa-sponsor-snapshot-020', 'QA Sponsor Newsletter 020',
           jsonb_build_object('name', 'QA Sponsor', 'logo_url', $1::text)
         )`,
        [histSponsorUrl]
      );

      const m20Refs = await client.query(
        'SELECT entity_type, field_name FROM public.check_media_references($1::text[])',
        [[histLogoUrl, histSponsorUrl, histStampUrl]]
      );
      m20SnapshotProtected =
        m20Refs.rows.some((r) => r.entity_type === 'issued_certificate' && r.field_name === 'template_snapshot') &&
        m20Refs.rows.some((r) => r.entity_type === 'newsletter_issue' && r.field_name === 'sponsor_snapshot (JSON)') &&
        m20Refs.rows.some((r) => r.entity_type === 'certificate_template' && r.field_name === 'stamp_image_url');

      const vcHist = await client.query("SELECT * FROM public.verify_certificate('TSL-VERIFY-020-HIST')");
      const rm = vcHist.rows[0]?.rendered_metadata;
      m20VerifySnapshotOk =
        vcHist.rows.length === 1 &&
        vcHist.rows[0].is_valid === true &&
        rm?.template?.name === 'Frozen 2026 Institutional Template' &&
        Boolean(rm?.valid_until);
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 020 (22b): certificate_templates CHECK guards, check_media_references() protects issued_certificates.template_snapshot + newsletter sponsor_snapshot + stamp_image_url & verify_certificate() honors frozen snapshot',
      m20ChecksOk && m20SnapshotProtected && m20VerifySnapshotOk,
      `checks=${m20ChecksOk}, snapshot_protected=${m20SnapshotProtected}, verify_snapshot=${m20VerifySnapshotOk}`
    );

    // 23. Verify Migration 021: Payment Security, SMS Anti-Pumping Guard, Turnstile Staging & Cryptographic Tamper-Evident Audit Chain
    const m21SchemaRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'audit_logs'
           AND column_name IN ('seq_id','category','severity','ip_hash','user_agent','request_id','prev_hash','entry_hash')) AS audit_cols,
        (SELECT count(*)::int FROM public.audit_logs
         WHERE seq_id IS NULL OR prev_hash IS NULL OR entry_hash IS NULL) AS audit_unhashed,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'payment_transactions'
           AND column_name IN ('idempotency_key','gateway_transaction_id','gateway_mode','client_ip_hash','risk_score','risk_flags','fraud_status','reconciled_by','expires_at')) AS pay_tx_cols,
        (SELECT count(*)::int FROM public.payment_sms_security_settings WHERE id = 1) AS sec_singleton,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'payment_transactions'
           AND indexname IN (
             'idx_payment_transactions_provider_gateway_tx',
             'idx_payment_transactions_idempotency_key',
             'idx_payment_transactions_ip_created',
             'idx_payment_transactions_reg_provider_status',
             'idx_payment_transactions_fraud_status'
           )) AS pay_tx_indexes,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'audit_logs'
           AND indexname IN (
             'idx_audit_logs_seq_id',
             'idx_audit_logs_category_created',
             'idx_audit_logs_severity_created',
             'idx_audit_logs_ip_hash'
           )) AS audit_indexes
    `);
    const m21s = m21SchemaRes.rows[0];
    const m21ChainRes = await client.query('SELECT public.verify_audit_log_chain(5000) AS res');
    const chain = m21ChainRes.rows[0]?.res || {};
    check(
      'Migration 021 (23a): audit_logs hash-chain cols/backfill/indexes, payment_transactions fraud/idempotency cols/indexes, singleton security settings & verify_audit_log_chain() intact',
      m21s.audit_cols === 8 &&
        m21s.audit_unhashed === 0 &&
        m21s.pay_tx_cols === 9 &&
        m21s.sec_singleton === 1 &&
        m21s.pay_tx_indexes === 5 &&
        m21s.audit_indexes === 4 &&
        chain.intact === true &&
        Number(chain.total_checked) >= 1,
      `unhashed=${m21s.audit_unhashed}, chain_intact=${chain.intact}, checked=${chain.total_checked}, seq=${chain.first_seq}..${chain.last_seq}`
    );

    // 23b. Immutability triggers (audit_logs, sms_dispatch_logs, payment_fraud_events, payment_webhook_events),
    //      unique (provider_key, gateway_transaction_id), and anon/unprivileged access blocks (rolled back cleanly)
    let m21AuditImmutOk = false;
    let m21SmsImmutOk = false;
    let m21FraudImmutOk = false;
    let m21WebhookNoDelOk = false;
    let m21UniqueGatewayTxOk = false;
    let m21AnonBlockedAll = false;
    await client.query('BEGIN');
    try {
      const seqAuditBefore = await client.query('SELECT last_value, is_called FROM public.audit_logs_seq_id_seq');

      const insAudit = await client.query(`
        INSERT INTO public.audit_logs (action, entity_type, summary, category, severity)
        VALUES ('qa_chain_verify_021', 'security', 'Migration 021 hash-chain smoke check', 'security', 'info')
        RETURNING id, seq_id, prev_hash, entry_hash
      `);
      const insAuditRow = insAudit.rows[0];
      const chainAfterIns = await client.query('SELECT public.verify_audit_log_chain(5000) AS res');
      const blkAuditUpd = await expectError(
        client,
        "UPDATE public.audit_logs SET summary = 'TAMPERED' WHERE id = $1",
        [insAuditRow.id],
        'sp_m21_audit_upd'
      );
      const blkAuditDel = await expectError(
        client,
        'DELETE FROM public.audit_logs WHERE id = $1',
        [insAuditRow.id],
        'sp_m21_audit_del'
      );
      m21AuditImmutOk =
        Boolean(insAuditRow.entry_hash && insAuditRow.entry_hash.length === 64) &&
        chainAfterIns.rows[0]?.res?.intact === true &&
        blkAuditUpd.blocked &&
        blkAuditDel.blocked;

      // Restore audit_logs_seq_id_seq so rolled-back QA row leaves zero sequence gap
      await client.query('SELECT setval($1, $2, $3)', [
        'public.audit_logs_seq_id_seq',
        Number(seqAuditBefore.rows[0].last_value),
        Boolean(seqAuditBefore.rows[0].is_called),
      ]);

      const insSms = await client.query(`
        INSERT INTO public.sms_dispatch_logs (provider_key, recipient_phone_masked, recipient_phone_hash, country_prefix, status)
        VALUES ('arkesel', '+233••••447', 'qa-hash-021', '233', 'test')
        RETURNING id
      `);
      const blkSmsUpd = await expectError(
        client,
        "UPDATE public.sms_dispatch_logs SET status = 'sent' WHERE id = $1",
        [insSms.rows[0].id],
        'sp_m21_sms_upd'
      );
      const blkSmsDel = await expectError(
        client,
        'DELETE FROM public.sms_dispatch_logs WHERE id = $1',
        [insSms.rows[0].id],
        'sp_m21_sms_del'
      );
      m21SmsImmutOk = blkSmsUpd.blocked && blkSmsDel.blocked;

      const insFraud = await client.query(`
        INSERT INTO public.payment_fraud_events (event_type, severity, provider_key, risk_score)
        VALUES ('qa_velocity_test_021', 'high', 'paystack', 85)
        RETURNING id
      `);
      const blkFraudUpd = await expectError(
        client,
        'UPDATE public.payment_fraud_events SET risk_score = 0 WHERE id = $1',
        [insFraud.rows[0].id],
        'sp_m21_fraud_upd'
      );
      const blkFraudDel = await expectError(
        client,
        'DELETE FROM public.payment_fraud_events WHERE id = $1',
        [insFraud.rows[0].id],
        'sp_m21_fraud_del'
      );
      m21FraudImmutOk = blkFraudUpd.blocked && blkFraudDel.blocked;

      const insWh = await client.query(`
        INSERT INTO public.payment_webhook_events (provider, external_event_id, event_type, status)
        VALUES ('paystack', 'qa-wh-021-immut', 'charge.success', 'received')
        RETURNING id
      `);
      // UPDATE status must still work; DELETE must be blocked!
      await client.query(
        "UPDATE public.payment_webhook_events SET status = 'processed' WHERE id = $1",
        [insWh.rows[0].id]
      );
      const blkWhDel = await expectError(
        client,
        'DELETE FROM public.payment_webhook_events WHERE id = $1',
        [insWh.rows[0].id],
        'sp_m21_wh_del'
      );
      m21WebhookNoDelOk = blkWhDel.blocked;

      // Unique (provider_key, gateway_transaction_id) blocks duplicate gateway replay
      await client.query(`
        INSERT INTO public.payment_transactions (provider_key, amount, currency, gateway_transaction_id, idempotency_key)
        VALUES ('paystack', 500, 'GHS', 'QA-GW-TX-021', 'qa-idem-021-a')
      `);
      const blkDupGwTx = await expectError(
        client,
        `INSERT INTO public.payment_transactions (provider_key, amount, currency, gateway_transaction_id, idempotency_key)
         VALUES ('paystack', 500, 'GHS', 'QA-GW-TX-021', 'qa-idem-021-b')`,
        [],
        'sp_m21_dup_gw_tx'
      );
      const blkDupIdem = await expectError(
        client,
        `INSERT INTO public.payment_transactions (provider_key, amount, currency, gateway_transaction_id, idempotency_key)
         VALUES ('paystack', 500, 'GHS', 'QA-GW-TX-021-OTHER', 'qa-idem-021-a')`,
        [],
        'sp_m21_dup_idem'
      );
      m21UniqueGatewayTxOk = blkDupGwTx.blocked && blkDupIdem.blocked;

      await client.query('SET LOCAL ROLE anon');
      const anonChecks = [
        ['SELECT * FROM public.payment_sms_security_settings', 'sp_m21_anon_sec'],
        ['SELECT * FROM public.sms_dispatch_logs', 'sp_m21_anon_sms'],
        ['SELECT * FROM public.payment_fraud_events', 'sp_m21_anon_fraud'],
        ['SELECT public.verify_audit_log_chain(100)', 'sp_m21_anon_chain'],
      ];
      const anonRes = [];
      for (const [sql, sp] of anonChecks) {
        anonRes.push(await expectError(client, sql, [], sp));
      }
      m21AnonBlockedAll = anonRes.every((r) => r.blocked);
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 021 (23b): append-only immutability (audit/sms/fraud/webhooks), unique (provider_key, gateway_transaction_id) & idempotency_key, and anon fully blocked',
      m21AuditImmutOk &&
        m21SmsImmutOk &&
        m21FraudImmutOk &&
        m21WebhookNoDelOk &&
        m21UniqueGatewayTxOk &&
        m21AnonBlockedAll,
      `audit=${m21AuditImmutOk}, sms=${m21SmsImmutOk}, fraud=${m21FraudImmutOk}, webhook_nodel=${m21WebhookNoDelOk}, uniq_tx=${m21UniqueGatewayTxOk}, anon_blocked=${m21AnonBlockedAll}`
    );

    if (supabaseUrl && publishableKey) {
      const m21Headers = {
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        'Content-Type': 'application/json',
      };
      const [secResp, smsResp, fraudResp, chainRpcResp] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/payment_sms_security_settings?select=*`, { headers: m21Headers }),
        fetch(`${supabaseUrl}/rest/v1/sms_dispatch_logs?select=*`, { headers: m21Headers }),
        fetch(`${supabaseUrl}/rest/v1/payment_fraud_events?select=*`, { headers: m21Headers }),
        fetch(`${supabaseUrl}/rest/v1/rpc/verify_audit_log_chain`, {
          method: 'POST',
          headers: m21Headers,
          body: JSON.stringify({ p_limit: 50 }),
        }),
      ]);
      check(
        'Migration 021 (23c) PostgREST: anon strictly BLOCKED from payment_sms_security_settings, sms_dispatch_logs, payment_fraud_events & verify_audit_log_chain()',
        !secResp.ok && !smsResp.ok && !fraudResp.ok && !chainRpcResp.ok,
        `statuses=${secResp.status}/${smsResp.status}/${fraudResp.status}/${chainRpcResp.status}`
      );
    }

    // 24. Migration 022: Expiring Registration QR Links (public.registration_qr_links)
    const m22MetaRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'registration_qr_links'
           AND column_name IN (
             'id','short_code','target_type','event_id','program_id','label',
             'auto_expire_with_event','expires_at','is_revoked','revoked_at',
             'scan_count','last_scanned_at','utm_source','utm_medium','utm_campaign',
             'created_by','created_at','updated_at'
           )) AS qr_cols,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'registration_qr_links'
           AND indexname IN (
             'idx_registration_qr_links_event_id',
             'idx_registration_qr_links_program_id',
             'idx_registration_qr_links_created_by',
             'idx_registration_qr_links_active_code'
           )) AS qr_indexes,
        (SELECT count(*)::int FROM pg_constraint
         WHERE conrelid = 'public.registration_qr_links'::regclass
           AND conname = 'registration_qr_links_target_ref_check') AS target_chk,
        (SELECT count(*)::int FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'increment_qr_link_scan') AS scan_rpc
    `);
    const m22m = m22MetaRes.rows[0];
    check(
      'Migration 022 (24a): registration_qr_links schema (18 cols), 4 indexes (incl. lower(short_code) unique), target CHECK & increment_qr_link_scan() RPC',
      m22m.qr_cols === 18 &&
        m22m.qr_indexes === 4 &&
        m22m.target_chk === 1 &&
        m22m.scan_rpc === 1,
      JSON.stringify(m22m)
    );

    let m22TargetCheckOk = false;
    let m22CiUniqueOk = false;
    let m22ScanRpcOk = false;
    let m22AnonSqlBlocked = false;
    await client.query('BEGIN');
    try {
      const evtRes = await client.query('SELECT id FROM public.events LIMIT 1');
      const progRes = await client.query('SELECT id FROM public.academy_programs LIMIT 1');
      const sampleEvtId = evtRes.rows[0]?.id;
      const sampleProgId = progRes.rows[0]?.id;

      // Target integrity CHECK rejects missing/conflicting FK references
      const blkMissingRef = await expectError(
        client,
        `INSERT INTO public.registration_qr_links (short_code, target_type)
         VALUES ('QA22MISS', 'event')`,
        [],
        'sp_m22_missing_ref'
      );
      const blkBothRefs =
        sampleEvtId && sampleProgId
          ? await expectError(
              client,
              `INSERT INTO public.registration_qr_links (short_code, target_type, event_id, program_id)
               VALUES ('QA22BOTH', 'event', $1, $2)`,
              [sampleEvtId, sampleProgId],
              'sp_m22_both_refs'
            )
          : { blocked: true };
      const blkBadCode = sampleEvtId
        ? await expectError(
            client,
            `INSERT INTO public.registration_qr_links (short_code, target_type, event_id)
             VALUES ('ab', 'event', $1)`,
            [sampleEvtId],
            'sp_m22_short_code'
          )
        : { blocked: true };
      m22TargetCheckOk = blkMissingRef.blocked && blkBothRefs.blocked && blkBadCode.blocked;

      // Valid insert + case-insensitive unique short_code + atomic increment_qr_link_scan RPC
      if (sampleEvtId) {
        const insQr = await client.query(
          `INSERT INTO public.registration_qr_links (short_code, target_type, event_id, label)
           VALUES ('QA22TEST', 'event', $1, 'QA Flyer QR')
           RETURNING id, scan_count`,
          [sampleEvtId]
        );
        const qrId = insQr.rows[0].id;
        const blkCiDup = await expectError(
          client,
          `INSERT INTO public.registration_qr_links (short_code, target_type, event_id)
           VALUES ('qa22test', 'event', $1)`,
          [sampleEvtId],
          'sp_m22_ci_dup'
        );
        m22CiUniqueOk = blkCiDup.blocked;

        await client.query('SELECT public.increment_qr_link_scan($1)', [qrId]);
        await client.query('SELECT public.increment_qr_link_scan($1)', [qrId]);
        const afterScan = await client.query(
          'SELECT scan_count, last_scanned_at FROM public.registration_qr_links WHERE id = $1',
          [qrId]
        );
        m22ScanRpcOk =
          Number(afterScan.rows[0]?.scan_count) === 2 &&
          Boolean(afterScan.rows[0]?.last_scanned_at);
      }

      // Anon blocked from both table and scan RPC
      await client.query('SET LOCAL ROLE anon');
      const blkAnonTbl = await expectError(
        client,
        'SELECT * FROM public.registration_qr_links',
        [],
        'sp_m22_anon_tbl'
      );
      const blkAnonRpc = await expectError(
        client,
        "SELECT public.increment_qr_link_scan('00000000-0000-0000-0000-000000000000'::uuid)",
        [],
        'sp_m22_anon_rpc'
      );
      m22AnonSqlBlocked = blkAnonTbl.blocked && blkAnonRpc.blocked;
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 022 (24b): target CHECK constraint, case-insensitive unique short_code, atomic increment_qr_link_scan() & anon SQL blocked',
      m22TargetCheckOk && m22CiUniqueOk && m22ScanRpcOk && m22AnonSqlBlocked,
      `target_chk=${m22TargetCheckOk}, ci_unique=${m22CiUniqueOk}, scan_rpc=${m22ScanRpcOk}, anon_blocked=${m22AnonSqlBlocked}`
    );

    if (supabaseUrl && publishableKey) {
      const m22Headers = {
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        'Content-Type': 'application/json',
      };
      const [qrTblResp, qrRpcResp] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/registration_qr_links?select=*`, { headers: m22Headers }),
        fetch(`${supabaseUrl}/rest/v1/rpc/increment_qr_link_scan`, {
          method: 'POST',
          headers: m22Headers,
          body: JSON.stringify({ p_link_id: '00000000-0000-0000-0000-000000000000' }),
        }),
      ]);
      check(
        'Migration 022 (24c) PostgREST: anon strictly BLOCKED from registration_qr_links & increment_qr_link_scan()',
        !qrTblResp.ok && !qrRpcResp.ok,
        `statuses=${qrTblResp.status}/${qrRpcResp.status}`
      );
    }

    // 25. Migration 023: Official Payment Receipts, Real-Time Admin Notifications & Operational Realtime Publication
    const m23MetaRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'payment_receipts') AS rcp_cols,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'payment_receipts'
           AND indexname IN (
             'idx_payment_receipts_registration_id',
             'idx_payment_receipts_invoice_id',
             'idx_payment_receipts_event_id',
             'idx_payment_receipts_invoice_payment_id',
             'idx_payment_receipts_issued_by',
             'idx_payment_receipts_gateway_reference',
             'idx_payment_receipts_payer_email_lower',
             'idx_payment_receipts_status_issued_at'
           )) AS rcp_indexes,
        (SELECT count(*)::int FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'admin_notifications') AS notif_cols,
        (SELECT count(*)::int FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'admin_notifications'
           AND indexname IN (
             'idx_admin_notifications_is_read_created_at',
             'idx_admin_notifications_category_created_at',
             'idx_admin_notifications_read_by',
             'idx_admin_notifications_entity'
           )) AS notif_indexes,
        (SELECT count(*)::int FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND NOT t.tgisinternal
           AND t.tgname IN (
             'trg_notify_event_registration_insert',
             'trg_notify_event_registration_paid',
             'trg_notify_payment_challenge_insert',
             'trg_notify_inquiry_insert',
             'trg_notify_accessibility_feedback_insert',
             'trg_notify_career_application_insert',
             'trg_notify_event_waitlist_insert',
             'trg_notify_event_feedback_survey_insert',
             'trg_notify_payment_receipt_insert'
           )) AS notif_triggers,
        (SELECT count(*)::int FROM pg_publication_tables
         WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
           AND tablename = ANY(ARRAY[
             'event_registrations','registration_attendees','attendance_logs','events',
             'event_waitlist','event_feedback_surveys','invoices','invoice_payments',
             'credit_notes','payment_challenges','payment_webhook_events','payment_receipts',
             'inquiries','accessibility_feedback','career_applications','contacts',
             'issued_certificates','certificate_templates','badge_templates',
             'registration_qr_links','notification_templates','admin_notifications',
             'site_settings','cms_sections','ad_campaigns','services','academy_programs',
             'news_articles','gallery_albums','gallery_media','career_openings',
             'partners_sponsors','team_members','newsletter_issues','course_materials'
           ])) AS realtime_tables,
        (SELECT count(*)::int FROM public.event_registrations r
         WHERE r.payment_status IN ('paid', 'waived')
           AND NOT EXISTS (
             SELECT 1 FROM public.payment_receipts pr
             WHERE pr.registration_id = r.id AND pr.status = 'issued'
           )) AS settled_missing_receipt
    `);
    const m23m = m23MetaRes.rows[0];
    check(
      'Migration 023 (25a): payment_receipts (33 cols, 8 idx), admin_notifications (13 cols, 4 idx), 9 notify triggers, 35 realtime tables & 0 settled registrations missing receipt',
      m23m.rcp_cols === 33 &&
        m23m.rcp_indexes === 8 &&
        m23m.notif_cols === 13 &&
        m23m.notif_indexes === 4 &&
        m23m.notif_triggers === 9 &&
        m23m.realtime_tables === 35 &&
        m23m.settled_missing_receipt === 0,
      JSON.stringify(m23m)
    );

    let m23AutoNumOk = false;
    let m23ChecksOk = false;
    let m23TriggersOk = false;
    let m23AnonSqlBlocked = false;
    await client.query('BEGIN');
    try {
      const seqBefore = await client.query('SELECT last_value, is_called FROM public.payment_receipt_seq');
      const insRcp = await client.query(`
        INSERT INTO public.payment_receipts (
          receipt_number, receipt_source, payer_name, payer_email, currency, amount_paid, payment_method
        )
        VALUES ('', 'manual_support', 'QA Official Payer', 'qa.receipt@example.com', 'GHS', 2800, 'bank_transfer')
        RETURNING id, receipt_number
      `);
      const rcpRow = insRcp.rows[0];
      m23AutoNumOk = /^TSL-RCP-\d{8}-\d{6}$/.test(rcpRow?.receipt_number || '');

      const rcpNotif = await client.query(
        "SELECT category, severity FROM public.admin_notifications WHERE entity_type = 'payment_receipt' AND entity_id = $1",
        [rcpRow.id]
      );
      const insInq = await client.query(`
        INSERT INTO public.inquiries (inquiry_type, full_name, email, subject, message)
        VALUES ('esg_advisory', 'QA Realtime Inquiry', 'qa.inq@example.com', 'Realtime check', 'Testing trigger')
        RETURNING id
      `);
      const inqNotif = await client.query(
        "SELECT category, severity FROM public.admin_notifications WHERE entity_type = 'inquiry' AND entity_id = $1",
        [insInq.rows[0].id]
      );
      const insChal = await client.query(`
        INSERT INTO public.payment_challenges (challenge_type, reporter_name, reporter_email, amount_claimed, description)
        VALUES ('deducted_not_reflected', 'QA Realtime Dispute', 'qa.chal@example.com', 1200, 'Testing dispute trigger')
        RETURNING id
      `);
      const chalNotif = await client.query(
        "SELECT category, severity FROM public.admin_notifications WHERE entity_type = 'payment_challenge' AND entity_id = $1",
        [insChal.rows[0].id]
      );
      m23TriggersOk =
        rcpNotif.rows[0]?.category === 'receipt' &&
        rcpNotif.rows[0]?.severity === 'success' &&
        inqNotif.rows[0]?.category === 'inquiry' &&
        chalNotif.rows[0]?.category === 'dispute' &&
        chalNotif.rows[0]?.severity === 'urgent';

      // Restore payment_receipt_seq so rolled-back QA row leaves zero sequence gap
      await client.query('SELECT setval($1, $2, $3)', [
        'public.payment_receipt_seq',
        Number(seqBefore.rows[0].last_value),
        Boolean(seqBefore.rows[0].is_called),
      ]);

      const blkBadSource = await expectError(
        client,
        `INSERT INTO public.payment_receipts (receipt_number, receipt_source, payer_name, amount_paid)
         VALUES ('', 'crypto_invalid', 'Bad Source', 100)`,
        [],
        'sp_m23_bad_source'
      );
      const blkBadCat = await expectError(
        client,
        `INSERT INTO public.admin_notifications (category, title, body)
         VALUES ('invalid_cat', 'Bad', 'Bad')`,
        [],
        'sp_m23_bad_cat'
      );
      m23ChecksOk = blkBadSource.blocked && blkBadCat.blocked;

      await client.query('SET LOCAL ROLE anon');
      const blkAnonRcp = await expectError(
        client,
        'SELECT * FROM public.payment_receipts',
        [],
        'sp_m23_anon_rcp'
      );
      const blkAnonNotif = await expectError(
        client,
        'SELECT * FROM public.admin_notifications',
        [],
        'sp_m23_anon_notif'
      );
      const blkAnonGen = await expectError(
        client,
        'SELECT public.generate_payment_receipt_number()',
        [],
        'sp_m23_anon_gen'
      );
      m23AnonSqlBlocked = blkAnonRcp.blocked && blkAnonNotif.blocked && blkAnonGen.blocked;
    } finally {
      await client.query('ROLLBACK');
    }

    check(
      'Migration 023 (25b): auto TSL-RCP number, CHECK guards, auto-notification triggers & anon SQL blocked',
      m23AutoNumOk && m23ChecksOk && m23TriggersOk && m23AnonSqlBlocked,
      `auto_num=${m23AutoNumOk}, checks=${m23ChecksOk}, triggers=${m23TriggersOk}, anon_blocked=${m23AnonSqlBlocked}`
    );

    if (supabaseUrl && publishableKey) {
      const m23Headers = {
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        'Content-Type': 'application/json',
      };
      const [rcpResp, notifResp, genResp] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/payment_receipts?select=*`, { headers: m23Headers }),
        fetch(`${supabaseUrl}/rest/v1/admin_notifications?select=*`, { headers: m23Headers }),
        fetch(`${supabaseUrl}/rest/v1/rpc/generate_payment_receipt_number`, {
          method: 'POST',
          headers: m23Headers,
          body: '{}',
        }),
      ]);
      check(
        'Migration 023 (25c) PostgREST: anon strictly BLOCKED from payment_receipts, admin_notifications & generate_payment_receipt_number()',
        !rcpResp.ok && !notifResp.ok && !genResp.ok,
        `statuses=${rcpResp.status}/${notifResp.status}/${genResp.status}`
      );
    }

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

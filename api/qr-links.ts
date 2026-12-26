import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { Database, QrLinkTargetType } from '../src/lib/database.types';
import {
  buildShortQrUrl,
  evaluateQrLinkStatus,
  isValidShortCode,
  sanitizeCustomShortCode,
  type QrLinkEventTarget,
  type QrLinkProgramTarget,
  type QrLinkTargetSummary,
} from '../src/lib/qrLinks';
import {
  applyCors,
  checkRateLimit,
  escapeLikeExact,
  getAdminSupabase,
  getClientIp,
  getQueryParam,
  getSiteUrl,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAnyPermissionRequest,
} from './_lib/supabase';

type QrLinkRow = Database['public']['Tables']['registration_qr_links']['Row'];

interface EventTargetRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  category: string | null;
  start_date: string;
  end_date: string;
  registration_deadline: string | null;
  location_name: string | null;
  delivery_mode: string;
  status: string;
  capacity: number | null;
  registered_count: number;
}

interface ProgramTargetRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  category: string | null;
  duration_label: string | null;
  delivery_mode: string | null;
  cpd_credits: string | null;
  is_published: boolean;
}

const SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MANAGE_PERMS = [
  'events.manage',
  'cms.edit',
  'cms.manage',
  'marketing.manage',
  'settings.manage',
] as const;

const VIEW_PERMS = [
  'events.view',
  'events.manage',
  'cms.view',
  'cms.edit',
  'cms.manage',
  'marketing.view',
  'marketing.manage',
  'settings.view',
  'settings.manage',
] as const;

const DELETE_PERMS = [
  'events.manage',
  'cms.manage',
  'marketing.manage',
  'settings.manage',
] as const;

const targetTypeSchema = z.enum(['event', 'academy_program']);

const getOrCreateSchema = z
  .object({
    action: z.literal('get_or_create'),
    target_type: targetTypeSchema,
    event_id: z.string().uuid().optional().nullable(),
    program_id: z.string().uuid().optional().nullable(),
    label: z.string().trim().min(1).max(120).optional(),
    custom_code: z.string().trim().max(40).optional().nullable(),
    expires_at: z.string().trim().max(64).optional().nullable(),
    auto_expire_with_event: z.boolean().optional().default(true),
    utm_campaign: z.string().trim().max(120).optional().nullable(),
    force_create_new: z.boolean().optional().default(false),
  })
  .refine(
    (v) =>
      (v.target_type === 'event' && Boolean(v.event_id)) ||
      (v.target_type === 'academy_program' && Boolean(v.program_id)),
    {
      message:
        'Provide event_id when target_type is "event", or program_id when target_type is "academy_program".',
    }
  );

const listForTargetSchema = z.object({
  action: z.literal('list_for_target'),
  target_type: targetTypeSchema.optional(),
  event_id: z.string().uuid().optional(),
  program_id: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(200).optional().default(100),
});

const updateQrLinkSchema = z.object({
  action: z.literal('update'),
  id: z.string().uuid(),
  label: z.string().trim().min(1).max(120).optional(),
  short_code: z.string().trim().max(40).optional(),
  expires_at: z.string().trim().max(64).optional().nullable(),
  auto_expire_with_event: z.boolean().optional(),
  is_revoked: z.boolean().optional(),
  utm_campaign: z.string().trim().max(120).optional().nullable(),
});

const deleteQrLinkSchema = z.object({
  action: z.literal('delete'),
  id: z.string().uuid(),
});

const qrLinksPostSchema = z.discriminatedUnion('action', [
  getOrCreateSchema,
  listForTargetSchema,
  updateQrLinkSchema,
  deleteQrLinkSchema,
]);

function generateRandomShortCode(): string {
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += SHORT_CODE_ALPHABET[crypto.randomInt(0, SHORT_CODE_ALPHABET.length)];
  }
  return `TSL-${suffix}`;
}

function parseOptionalIsoDate(
  raw: string | null | undefined
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) {
    return { ok: false, error: 'Invalid expires_at timestamp format.' };
  }
  return { ok: true, value: new Date(ms).toISOString() };
}

async function loadFallbackSuggestions() {
  const supabase = getAdminSupabase();
  const nowIso = new Date().toISOString();

  const [evRes, progRes] = await Promise.all([
    supabase
      .from('events')
      .select(
        'id, slug, title, subtitle, category, start_date, end_date, registration_deadline, location_name, delivery_mode, status, capacity, registered_count'
      )
      .in('status', ['published', 'registration_open'])
      .gt('end_date', nowIso)
      .order('start_date', { ascending: true })
      .limit(3),
    supabase
      .from('academy_programs')
      .select(
        'id, slug, title, subtitle, category, duration_label, delivery_mode, cpd_credits, is_featured'
      )
      .eq('is_published', true)
      .order('is_featured', { ascending: false })
      .order('sort_order', { ascending: true })
      .limit(3),
  ]);

  const upcoming_events = (evRes.data ?? []).map((e) => ({
    id: e.id,
    slug: e.slug,
    title: e.title,
    subtitle: e.subtitle,
    category: e.category,
    start_date: e.start_date,
    end_date: e.end_date,
    registration_deadline: e.registration_deadline,
    location_name: e.location_name,
    delivery_mode: e.delivery_mode,
    status: e.status,
    is_sold_out: e.capacity !== null && (e.registered_count ?? 0) >= e.capacity,
  }));

  const featured_programs = (progRes.data ?? []).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    subtitle: p.subtitle,
    category: p.category,
    duration_label: p.duration_label,
    delivery_mode: p.delivery_mode,
    cpd_credits: p.cpd_credits,
  }));

  return { upcoming_events, featured_programs };
}

async function loadTargetRecord(
  targetType: QrLinkTargetType,
  eventId: string | null,
  programId: string | null
): Promise<{
  eventRow: EventTargetRow | null;
  programRow: ProgramTargetRow | null;
  targetSummary: QrLinkTargetSummary | null;
}> {
  const supabase = getAdminSupabase();

  if (targetType === 'event' && eventId) {
    const { data } = await supabase
      .from('events')
      .select(
        'id, slug, title, subtitle, category, start_date, end_date, registration_deadline, location_name, delivery_mode, status, capacity, registered_count'
      )
      .eq('id', eventId)
      .maybeSingle();

    if (!data) return { eventRow: null, programRow: null, targetSummary: null };
    const ev = data as EventTargetRow;
    const summary: QrLinkEventTarget = {
      id: ev.id,
      slug: ev.slug,
      title: ev.title,
      status: ev.status,
      start_date: ev.start_date,
      end_date: ev.end_date,
      registration_deadline: ev.registration_deadline,
    };
    return { eventRow: ev, programRow: null, targetSummary: summary };
  }

  if (targetType === 'academy_program' && programId) {
    const { data } = await supabase
      .from('academy_programs')
      .select(
        'id, slug, title, subtitle, category, duration_label, delivery_mode, cpd_credits, is_published'
      )
      .eq('id', programId)
      .maybeSingle();

    if (!data) return { eventRow: null, programRow: null, targetSummary: null };
    const prog = data as ProgramTargetRow;
    const summary: QrLinkProgramTarget = {
      id: prog.id,
      slug: prog.slug,
      title: prog.title,
      is_published: prog.is_published,
    };
    return { eventRow: null, programRow: prog, targetSummary: summary };
  }

  return { eventRow: null, programRow: null, targetSummary: null };
}

function hydrateLink(
  row: QrLinkRow,
  targetSummary: QrLinkTargetSummary | null,
  siteUrl: string
) {
  return {
    ...row,
    short_url: buildShortQrUrl(row.short_code, siteUrl),
    evaluation: evaluateQrLinkStatus(row, targetSummary),
  };
}

function buildPublicTarget(
  eventRow: EventTargetRow | null,
  programRow: ProgramTargetRow | null,
  includeFullFields: boolean
) {
  if (eventRow) {
    const isSoldOut =
      eventRow.capacity !== null && (eventRow.registered_count ?? 0) >= eventRow.capacity;
    return {
      id: eventRow.id,
      slug: eventRow.slug,
      title: eventRow.title,
      ...(includeFullFields ? { subtitle: eventRow.subtitle } : {}),
      start_date: eventRow.start_date,
      end_date: eventRow.end_date,
      ...(includeFullFields ? { registration_deadline: eventRow.registration_deadline } : {}),
      location_name: eventRow.location_name,
      delivery_mode: eventRow.delivery_mode,
      category: eventRow.category,
      ...(includeFullFields ? { status: eventRow.status, is_sold_out: isSoldOut } : {}),
    };
  }
  if (programRow) {
    return {
      id: programRow.id,
      slug: programRow.slug,
      title: programRow.title,
      ...(includeFullFields ? { subtitle: programRow.subtitle } : {}),
      start_date: null,
      end_date: null,
      ...(includeFullFields ? { registration_deadline: null } : {}),
      location_name: null,
      delivery_mode: programRow.delivery_mode,
      category: programRow.category,
      ...(includeFullFields
        ? {
            status: programRow.is_published ? 'published' : 'draft',
            is_sold_out: false,
          }
        : {}),
    };
  }
  return null;
}

async function handlePublicResolve(req: VercelRequest, res: VercelResponse): Promise<void> {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`qr_resolve:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSeconds));
    sendJson(
      res,
      429,
      {
        ok: false,
        state: 'rate_limited',
        error: 'Too many QR scan requests from this network. Please retry shortly.',
        retry_after_seconds: rl.retryAfterSeconds,
      },
      'no-store'
    );
    return;
  }

  const rawCode = getQueryParam(req, 'code');
  if (!rawCode || !isValidShortCode(rawCode)) {
    sendJson(
      res,
      400,
      {
        ok: false,
        state: 'invalid_code',
        error: 'Invalid registration QR code format.',
      },
      'no-store'
    );
    return;
  }

  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  const { data: link, error } = await supabase
    .from('registration_qr_links')
    .select('*')
    .ilike('short_code', escapeLikeExact(rawCode.trim()))
    .limit(1)
    .maybeSingle();

  if (error || !link) {
    const suggestions = await loadFallbackSuggestions();
    sendJson(
      res,
      404,
      {
        ok: false,
        state: 'not_found',
        code: rawCode.trim().toUpperCase(),
        error: 'This registration QR link was not found.',
        ...suggestions,
      },
      'no-store'
    );
    return;
  }

  const { eventRow, programRow, targetSummary } = await loadTargetRecord(
    link.target_type,
    link.event_id,
    link.program_id
  );

  // Best-effort atomic scan counter increment
  try {
    await supabase.rpc('increment_qr_link_scan', { p_link_id: link.id });
  } catch {
    // Non-fatal
  }

  const evaluation = evaluateQrLinkStatus(link, targetSummary);
  const shortUrl = buildShortQrUrl(link.short_code, siteUrl);

  if (evaluation.isActive && (eventRow || programRow)) {
    const slug = eventRow ? eventRow.slug : programRow!.slug;
    const baseQuery =
      link.target_type === 'event'
        ? `/events/${encodeURIComponent(slug)}?register=1`
        : `/academy/${encodeURIComponent(slug)}?enroll=1`;
    const utmParts = [
      `qr=${encodeURIComponent(link.short_code)}`,
      `utm_source=${encodeURIComponent(link.utm_source || 'flyer_qr')}`,
      `utm_medium=${encodeURIComponent(link.utm_medium || 'qr_code')}`,
      ...(link.utm_campaign ? [`utm_campaign=${encodeURIComponent(link.utm_campaign)}`] : []),
    ];
    const redirectPath = `${baseQuery}&${utmParts.join('&')}`;

    sendJson(
      res,
      200,
      {
        ok: true,
        state: 'active',
        short_code: link.short_code,
        short_url: shortUrl,
        target_type: link.target_type,
        redirect_path: redirectPath,
        effective_expires_at: evaluation.effectiveExpiresAt,
        label: link.label,
        scan_count: (link.scan_count ?? 0) + 1,
        target: buildPublicTarget(eventRow, programRow, true),
      },
      'no-store'
    );
    return;
  }

  const suggestions = await loadFallbackSuggestions();
  sendJson(
    res,
    200,
    {
      ok: true,
      state: evaluation.status,
      reason: evaluation.reason,
      short_code: link.short_code,
      short_url: shortUrl,
      target_type: link.target_type,
      effective_expires_at: evaluation.effectiveExpiresAt,
      label: link.label,
      target: buildPublicTarget(eventRow, programRow, false),
      ...suggestions,
    },
    'no-store'
  );
}

async function handleGetOrCreate(
  req: VercelRequest,
  payload: z.infer<typeof getOrCreateSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, MANAGE_PERMS);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const eventId = payload.target_type === 'event' ? (payload.event_id ?? null) : null;
  const programId = payload.target_type === 'academy_program' ? (payload.program_id ?? null) : null;

  const { eventRow, programRow, targetSummary } = await loadTargetRecord(
    payload.target_type,
    eventId,
    programId
  );

  if (!targetSummary) {
    sendJson(res, 404, {
      ok: false,
      error:
        payload.target_type === 'event'
          ? 'Target event not found.'
          : 'Target academy programme not found.',
    });
    return;
  }

  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();
  const targetPayload = buildPublicTarget(eventRow, programRow, true);

  if (!payload.force_create_new) {
    let existingQuery = supabase
      .from('registration_qr_links')
      .select('*')
      .eq('target_type', payload.target_type)
      .order('created_at', { ascending: true })
      .limit(1);

    existingQuery = eventId
      ? existingQuery.eq('event_id', eventId)
      : existingQuery.eq('program_id', programId!);

    const { data: existing } = await existingQuery.maybeSingle();
    if (existing) {
      sendJson(res, 200, {
        ok: true,
        created: false,
        link: hydrateLink(existing, targetSummary, siteUrl),
        target: targetPayload,
      });
      return;
    }
  }

  const parsedExpiry = parseOptionalIsoDate(payload.expires_at);
  if (!parsedExpiry.ok) {
    sendJson(res, 400, { ok: false, error: parsedExpiry.error });
    return;
  }

  let shortCode = '';
  if (payload.custom_code && payload.custom_code.trim()) {
    shortCode = sanitizeCustomShortCode(payload.custom_code);
    if (!isValidShortCode(shortCode)) {
      sendJson(res, 400, {
        ok: false,
        error:
          'Custom short code must be 4 to 32 characters containing only letters, digits, hyphens, or underscores.',
      });
      return;
    }
    const { data: clash } = await supabase
      .from('registration_qr_links')
      .select('id')
      .ilike('short_code', escapeLikeExact(shortCode))
      .limit(1)
      .maybeSingle();
    if (clash) {
      sendJson(res, 409, {
        ok: false,
        error: `Short code "${shortCode}" is already in use. Choose another code.`,
      });
      return;
    }
  } else {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate = generateRandomShortCode();
      const { data: clash } = await supabase
        .from('registration_qr_links')
        .select('id')
        .ilike('short_code', escapeLikeExact(candidate))
        .limit(1)
        .maybeSingle();
      if (!clash) {
        shortCode = candidate;
        break;
      }
    }
    if (!shortCode) {
      shortCode = `TSL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    }
  }

  const defaultCampaign = (eventRow?.slug || programRow?.slug || shortCode).slice(0, 120);
  const { data: created, error: insErr } = await supabase
    .from('registration_qr_links')
    .insert({
      short_code: shortCode,
      target_type: payload.target_type,
      event_id: eventId,
      program_id: programId,
      label: payload.label?.trim() || 'Primary Registration Flyer QR',
      auto_expire_with_event: payload.auto_expire_with_event,
      expires_at: parsedExpiry.value,
      utm_source: 'flyer_qr',
      utm_medium: 'qr_code',
      utm_campaign: payload.utm_campaign?.trim() || defaultCampaign,
      created_by: auth.user.id,
    })
    .select('*')
    .single();

  if (insErr || !created) {
    sendJson(res, insErr?.code === '23505' ? 409 : 500, {
      ok: false,
      error:
        insErr?.code === '23505'
          ? 'That short code is already in use.'
          : insErr?.message || 'Unable to create registration QR link.',
    });
    return;
  }

  const hydrated = hydrateLink(created, targetSummary, siteUrl);

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'qr_link.create',
    entityType: 'registration_qr_links',
    entityId: created.id,
    category: 'events',
    severity: 'info',
    summary: `Created registration QR link ${created.short_code} for ${eventRow?.title || programRow?.title || payload.target_type}`,
    metadata: {
      short_code: created.short_code,
      target_type: created.target_type,
      event_id: created.event_id,
      program_id: created.program_id,
      expires_at: created.expires_at,
      auto_expire_with_event: created.auto_expire_with_event,
    },
  });

  sendJson(res, 201, {
    ok: true,
    created: true,
    link: hydrated,
    target: targetPayload,
  });
}

async function handleListForTarget(
  req: VercelRequest,
  payload: z.infer<typeof listForTargetSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, VIEW_PERMS);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  let query = supabase
    .from('registration_qr_links')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(payload.limit);

  if (payload.target_type) query = query.eq('target_type', payload.target_type);
  if (payload.event_id) query = query.eq('event_id', payload.event_id);
  if (payload.program_id) query = query.eq('program_id', payload.program_id);

  const { data: rows, error } = await query;
  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  const linkRows = rows ?? [];
  const eventIds = Array.from(
    new Set(linkRows.map((r) => r.event_id).filter((id): id is string => Boolean(id)))
  );
  const programIds = Array.from(
    new Set(linkRows.map((r) => r.program_id).filter((id): id is string => Boolean(id)))
  );

  const [evMapRes, progMapRes] = await Promise.all([
    eventIds.length > 0
      ? supabase
          .from('events')
          .select('id, slug, title, status, start_date, end_date, registration_deadline')
          .in('id', eventIds)
      : Promise.resolve({ data: [] as QrLinkEventTarget[] }),
    programIds.length > 0
      ? supabase
          .from('academy_programs')
          .select('id, slug, title, is_published')
          .in('id', programIds)
      : Promise.resolve({ data: [] as QrLinkProgramTarget[] }),
  ]);

  const eventMap = new Map<string, QrLinkEventTarget>();
  for (const ev of (evMapRes.data ?? []) as QrLinkEventTarget[]) {
    if (ev.id) eventMap.set(ev.id, ev);
  }
  const programMap = new Map<string, QrLinkProgramTarget>();
  for (const p of (progMapRes.data ?? []) as QrLinkProgramTarget[]) {
    if (p.id) programMap.set(p.id, p);
  }

  const links = linkRows.map((row) => {
    const summary: QrLinkTargetSummary | null =
      row.target_type === 'event' && row.event_id
        ? (eventMap.get(row.event_id) ?? null)
        : row.target_type === 'academy_program' && row.program_id
          ? (programMap.get(row.program_id) ?? null)
          : null;
    return hydrateLink(row, summary, siteUrl);
  });

  sendJson(res, 200, {
    ok: true,
    links,
    items: links,
  });
}

async function handleUpdate(
  req: VercelRequest,
  payload: z.infer<typeof updateQrLinkSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, MANAGE_PERMS);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: existing, error: loadErr } = await supabase
    .from('registration_qr_links')
    .select('*')
    .eq('id', payload.id)
    .maybeSingle();

  if (loadErr || !existing) {
    sendJson(res, 404, { ok: false, error: 'Registration QR link not found.' });
    return;
  }

  const patch: Database['public']['Tables']['registration_qr_links']['Update'] = {};

  if (payload.label !== undefined) {
    patch.label = payload.label.trim();
  }
  if (payload.auto_expire_with_event !== undefined) {
    patch.auto_expire_with_event = payload.auto_expire_with_event;
  }
  if (payload.utm_campaign !== undefined) {
    patch.utm_campaign = payload.utm_campaign?.trim() || null;
  }
  if (payload.expires_at !== undefined) {
    const parsedExpiry = parseOptionalIsoDate(payload.expires_at);
    if (!parsedExpiry.ok) {
      sendJson(res, 400, { ok: false, error: parsedExpiry.error });
      return;
    }
    patch.expires_at = parsedExpiry.value;
  }
  if (payload.is_revoked !== undefined) {
    patch.is_revoked = payload.is_revoked;
    patch.revoked_at = payload.is_revoked ? new Date().toISOString() : null;
  }
  if (payload.short_code !== undefined) {
    const cleanCode = sanitizeCustomShortCode(payload.short_code);
    if (!isValidShortCode(cleanCode)) {
      sendJson(res, 400, {
        ok: false,
        error:
          'Short code must be 4 to 32 characters containing only letters, digits, hyphens, or underscores.',
      });
      return;
    }
    if (cleanCode.toLowerCase() !== existing.short_code.toLowerCase()) {
      const { data: clash } = await supabase
        .from('registration_qr_links')
        .select('id')
        .ilike('short_code', escapeLikeExact(cleanCode))
        .neq('id', existing.id)
        .limit(1)
        .maybeSingle();
      if (clash) {
        sendJson(res, 409, {
          ok: false,
          error: `Short code "${cleanCode}" is already assigned to another link.`,
        });
        return;
      }
    }
    patch.short_code = cleanCode;
  }

  if (Object.keys(patch).length === 0) {
    sendJson(res, 400, { ok: false, error: 'No fields supplied to update.' });
    return;
  }

  const { data: updated, error: updErr } = await supabase
    .from('registration_qr_links')
    .update(patch)
    .eq('id', existing.id)
    .select('*')
    .single();

  if (updErr || !updated) {
    sendJson(res, updErr?.code === '23505' ? 409 : 500, {
      ok: false,
      error:
        updErr?.code === '23505'
          ? 'Short code conflicts with an existing QR link.'
          : updErr?.message || 'Unable to update registration QR link.',
    });
    return;
  }

  const { targetSummary } = await loadTargetRecord(
    updated.target_type,
    updated.event_id,
    updated.program_id
  );
  const hydrated = hydrateLink(updated, targetSummary, getSiteUrl());

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'qr_link.update',
    entityType: 'registration_qr_links',
    entityId: updated.id,
    category: 'events',
    severity: payload.is_revoked !== undefined ? 'warning' : 'info',
    summary: `Updated registration QR link ${updated.short_code} (${Object.keys(patch).join(', ')})`,
    beforeState: {
      short_code: existing.short_code,
      label: existing.label,
      expires_at: existing.expires_at,
      auto_expire_with_event: existing.auto_expire_with_event,
      is_revoked: existing.is_revoked,
    },
    afterState: {
      short_code: updated.short_code,
      label: updated.label,
      expires_at: updated.expires_at,
      auto_expire_with_event: updated.auto_expire_with_event,
      is_revoked: updated.is_revoked,
    },
  });

  sendJson(res, 200, {
    ok: true,
    link: hydrated,
  });
}

async function handleDelete(
  req: VercelRequest,
  payload: z.infer<typeof deleteQrLinkSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, DELETE_PERMS);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: existing } = await supabase
    .from('registration_qr_links')
    .select('id, short_code, label, target_type')
    .eq('id', payload.id)
    .maybeSingle();

  if (!existing) {
    sendJson(res, 404, { ok: false, error: 'Registration QR link not found.' });
    return;
  }

  const { error } = await supabase
    .from('registration_qr_links')
    .delete()
    .eq('id', payload.id);

  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'qr_link.delete',
    entityType: 'registration_qr_links',
    entityId: existing.id,
    category: 'events',
    severity: 'warning',
    summary: `Deleted registration QR link ${existing.short_code} (${existing.label})`,
    metadata: { short_code: existing.short_code, target_type: existing.target_type },
  });

  sendJson(res, 200, {
    ok: true,
    deleted_id: existing.id,
  });
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  try {
    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'resolve';
      if (action !== 'resolve') {
        sendJson(res, 400, { ok: false, error: `Unsupported GET action: ${action}` });
        return;
      }
      await handlePublicResolve(req, res);
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
      return;
    }

    const parsed = parseBody(req, qrLinksPostSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, {
        ok: false,
        error: parsed.error,
        issues: parsed.issues,
      });
      return;
    }

    switch (parsed.data.action) {
      case 'get_or_create':
        await handleGetOrCreate(req, parsed.data, res);
        return;
      case 'list_for_target':
        await handleListForTarget(req, parsed.data, res);
        return;
      case 'update':
        await handleUpdate(req, parsed.data, res);
        return;
      case 'delete':
        await handleDelete(req, parsed.data, res);
        return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Registration QR link service error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

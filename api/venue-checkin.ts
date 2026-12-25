import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  applyCors,
  assertBodyWithinLimit,
  getAdminSupabase,
  verifyAdminRequest,
} from './_lib/supabase';
import type { Database } from '../src/lib/database.types';

type AttendeeRole = Database['public']['Tables']['registration_attendees']['Row']['attendee_role'];

const CHECKIN_STAFF_ROLES = ['super_admin', 'admin', 'event_coordinator'] as const;

const ROLE_ENUM = z.enum([
  'delegate',
  'speaker',
  'vip',
  'sponsor',
  'faculty',
  'staff',
  'media',
]);

const RegisteredCheckInSchema = z.object({
  action: z.literal('registered_checkin'),
  event_id: z.string().uuid('Select a valid event.'),
  lookup: z.string().trim().min(3, 'Enter your ticket code, 6-digit PIN, email, or phone number.').max(160).optional(),
  attendee_id: z.string().uuid().optional(),
  session_label: z.string().trim().min(1).max(80).default('Main Plenary'),
  company_website_url: z.string().max(200).optional(),
});

const WalkInSignInSchema = z.object({
  action: z.literal('walkin_signin'),
  event_id: z.string().uuid('Select a valid event.'),
  full_name: z.string().trim().min(2, 'Enter your full name.').max(140),
  phone: z.string().trim().min(7, 'Enter a valid mobile phone number.').max(32),
  email: z.string().trim().email('Enter a valid email address.').max(160).optional().or(z.literal('')),
  organization: z.string().trim().max(160).optional().default(''),
  job_title: z.string().trim().max(120).optional().default(''),
  attendee_role: ROLE_ENUM.optional().default('delegate'),
  session_label: z.string().trim().min(1).max(80).default('Main Plenary'),
  dietary_requirements: z.string().trim().max(240).optional().default(''),
  company_website_url: z.string().max(200).optional(),
});

const ManualDeskWalkInSchema = z.object({
  action: z.literal('manual_desk_walkin'),
  event_id: z.string().uuid('Select a valid event.'),
  full_name: z.string().trim().min(2, 'Enter participant full name.').max(140),
  phone: z.string().trim().min(6, 'Enter participant phone number.').max(32),
  email: z.string().trim().email('Enter a valid email address.').max(160).optional().or(z.literal('')),
  organization: z.string().trim().max(160).optional().default(''),
  job_title: z.string().trim().max(120).optional().default(''),
  attendee_role: ROLE_ENUM.optional().default('delegate'),
  session_label: z.string().trim().min(1).max(80).default('Main Plenary'),
  notes: z.string().trim().max(240).optional().default(''),
});

// Lightweight in-memory sliding-window guard for shared venue Wi-Fi (60 req / 15 min / IP)
const RATE_BUCKETS = new Map<string, { count: number; resetAt: number }>();

function checkVenueRateLimit(req: VercelRequest): boolean {
  const rawIp =
    (typeof req.headers['x-nf-client-connection-ip'] === 'string'
      ? req.headers['x-nf-client-connection-ip']
      : '') ||
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]?.trim() || ''
      : '') ||
    req.socket?.remoteAddress ||
    'unknown';
  const key = crypto.createHash('sha256').update(`venue:${rawIp}`).digest('hex').slice(0, 16);
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = RATE_BUCKETS.get(key);
  if (!entry || entry.resetAt <= now) {
    RATE_BUCKETS.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= 60) {
    return false;
  }
  entry.count += 1;
  return true;
}

function normalizeDigits(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\D+/g, '');
}

function generateTicketCode(): string {
  return `TSL-TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function generateRegCode(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `TSL-WLK-${datePart}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function generateSixDigitPin(): string {
  return String(crypto.randomInt(100000, 999999));
}

function extractSessions(agenda: unknown): string[] {
  const defaults = ['Main Plenary', 'Day 1 Morning', 'Day 1 Afternoon', 'Day 2 Morning'];
  if (!Array.isArray(agenda)) return defaults;
  const parsed: string[] = [];
  for (const item of agenda) {
    if (typeof item === 'string' && item.trim()) {
      parsed.push(item.trim().slice(0, 72));
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const title =
        typeof rec.title === 'string'
          ? rec.title.trim()
          : typeof rec.session === 'string'
            ? rec.session.trim()
            : '';
      if (title) parsed.push(title.slice(0, 72));
    }
    if (parsed.length >= 8) break;
  }
  return parsed.length > 0 ? ['Main Plenary', ...parsed.filter((s) => s !== 'Main Plenary')] : defaults;
}

function computeIsLiveToday(startIso: string, endIso: string, status: string): boolean {
  const now = Date.now();
  const start = new Date(startIso).getTime();
  const end = new Date(endIso || startIso).getTime();
  if (!Number.isFinite(start)) return false;
  // Treat event as live from 48 hours before start through 24 hours after end
  const dayMs = 24 * 60 * 60 * 1000;
  return (
    (status === 'registration_open' || status === 'sold_out' || status === 'published') &&
    now >= start - 2 * dayMs &&
    now <= (Number.isFinite(end) ? end : start) + dayMs
  );
}

async function getQueuePosition(
  supabase: ReturnType<typeof getAdminSupabase>,
  eventId: string
): Promise<number> {
  const { count } = await supabase
    .from('registration_attendees')
    .select('id', { count: 'exact', head: true })
    .eq('event_id', eventId)
    .eq('checked_in', true)
    .eq('badge_printed', false);
  return Math.max(1, count ?? 1);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  const supabase = getAdminSupabase();

  // GET /api/venue-checkin -> List active/live events open for venue attendance check-in
  if (req.method === 'GET') {
    try {
      const slugParam =
        typeof req.query.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';

      const { data: rows, error } = await supabase
        .from('events')
        .select(
          'id, slug, title, subtitle, category, delivery_mode, start_date, end_date, location_name, location_address, cover_image_url, status, require_payment, agenda'
        )
        .in('status', ['published', 'registration_open', 'sold_out'])
        .order('start_date', { ascending: true })
        .limit(40);

      if (error) {
        return res.status(500).json({ ok: false, error: 'Unable to load active events.' });
      }

      const events = (rows ?? [])
        .map((ev) => ({
          id: ev.id,
          slug: ev.slug,
          title: ev.title,
          subtitle: ev.subtitle,
          category: ev.category,
          delivery_mode: ev.delivery_mode,
          start_date: ev.start_date,
          end_date: ev.end_date,
          location_name: ev.location_name,
          location_address: ev.location_address,
          banner_image_url: ev.cover_image_url,
          status: ev.status,
          require_payment: ev.require_payment,
          is_live_today: computeIsLiveToday(ev.start_date, ev.end_date, ev.status),
          sessions: extractSessions(ev.agenda),
        }))
        .sort((a, b) => {
          if (a.is_live_today !== b.is_live_today) return a.is_live_today ? -1 : 1;
          return new Date(a.start_date).getTime() - new Date(b.start_date).getTime();
        });

      const matchedEvent = slugParam
        ? events.find((e) => e.slug.toLowerCase() === slugParam) ?? null
        : null;

      return res.status(200).json({
        ok: true,
        events,
        selected_event_id: matchedEvent?.id ?? (events.length === 1 ? events[0].id : null),
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to load venue check-in events.',
      });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const sizeCheck = assertBodyWithinLimit(req);
  if (!sizeCheck.ok) {
    return res.status(413).json({ ok: false, error: sizeCheck.error });
  }

  const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<
    string,
    unknown
  >;
  const action = typeof body.action === 'string' ? body.action : '';

  // -------------------------------------------------------------------------
  // ACTION 1: Registered Participant Self-Check-In via Venue Entrance QR
  // -------------------------------------------------------------------------
  if (action === 'registered_checkin') {
    if (!checkVenueRateLimit(req)) {
      return res.status(429).json({
        ok: false,
        error: 'Too many check-in attempts from this network. Please ask the front desk for assistance.',
      });
    }

    const parsed = RegisteredCheckInSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid check-in details.',
      });
    }

    if (parsed.data.company_website_url && parsed.data.company_website_url.trim().length > 0) {
      return res.status(400).json({ ok: false, error: 'Submission rejected.' });
    }

    const { event_id, lookup, attendee_id, session_label } = parsed.data;
    if (!attendee_id && !lookup) {
      return res.status(400).json({
        ok: false,
        error: 'Enter your registration code, 6-digit PIN, email, or phone number.',
      });
    }

    const { data: ev } = await supabase
      .from('events')
      .select('id, title, slug, start_date, location_name, status')
      .eq('id', event_id)
      .in('status', ['published', 'registration_open', 'sold_out'])
      .maybeSingle();

    if (!ev) {
      return res.status(404).json({ ok: false, error: 'Selected event is not open for check-in.' });
    }

    const { data: eventAttendees, error: attErr } = await supabase
      .from('registration_attendees')
      .select(
        'id, registration_id, event_id, full_name, email, phone, organization, job_title, ticket_qr_code, checkin_pin, badge_printed, checked_in, checked_in_at, attendee_role'
      )
      .eq('event_id', event_id);

    if (attErr) {
      return res.status(500).json({ ok: false, error: 'Unable to verify registration record.' });
    }

    const { data: eventRegs } = await supabase
      .from('event_registrations')
      .select('id, registration_code, status, primary_contact_email, primary_contact_phone')
      .eq('event_id', event_id)
      .neq('status', 'cancelled');

    const activeRegMap = new Map((eventRegs ?? []).map((r) => [r.id, r]));
    const activeAttendees = (eventAttendees ?? []).filter((a) => activeRegMap.has(a.registration_id));

    let matches = activeAttendees;
    if (attendee_id) {
      matches = activeAttendees.filter((a) => a.id === attendee_id);
    } else if (lookup) {
      const clean = lookup.trim();
      const lower = clean.toLowerCase();
      const upper = clean.toUpperCase();
      const digits = normalizeDigits(clean);
      const tail9 = digits.length >= 9 ? digits.slice(-9) : digits;

      matches = activeAttendees.filter((a) => {
        const reg = activeRegMap.get(a.registration_id);
        if (a.ticket_qr_code.toUpperCase() === upper) return true;
        if (digits.length === 6 && a.checkin_pin === digits) return true;
        if (reg && reg.registration_code.toUpperCase() === upper) return true;
        if (a.email && a.email.trim().toLowerCase() === lower) return true;
        if (reg?.primary_contact_email && reg.primary_contact_email.trim().toLowerCase() === lower) {
          return true;
        }
        if (tail9.length >= 7) {
          const attDigits = normalizeDigits(a.phone);
          const regDigits = normalizeDigits(reg?.primary_contact_phone);
          if (attDigits.endsWith(tail9) || regDigits.endsWith(tail9)) return true;
        }
        return false;
      });
    }

    if (matches.length === 0) {
      return res.status(404).json({
        ok: false,
        error:
          'No pre-registration matched that code, PIN, email, or phone for this event. Use the "Sign Attendance Sheet (Walk-In)" tab to check in immediately.',
      });
    }

    if (matches.length > 1) {
      return res.status(200).json({
        ok: true,
        needs_disambiguation: true,
        matches: matches.map((m) => ({
          id: m.id,
          full_name: m.full_name,
          organization: m.organization,
          job_title: m.job_title,
          checked_in: m.checked_in,
        })),
      });
    }

    const attendee = matches[0];
    const reg = activeRegMap.get(attendee.registration_id);
    const nowIso = new Date().toISOString();

    // Deduplicate check-in per (attendee_id, session_label) to support multi-day sessions
    const { data: sessionLogs } = await supabase
      .from('attendance_logs')
      .select('id, session_label, recorded_at')
      .eq('attendee_id', attendee.id)
      .eq('action', 'check_in')
      .order('recorded_at', { ascending: true });

    const existingSessions = Array.from(
      new Set((sessionLogs ?? []).map((row) => row.session_label).filter(Boolean))
    );
    const alreadyCheckedInSession = existingSessions.some(
      (label) => label.trim().toLowerCase() === session_label.trim().toLowerCase()
    );

    if (!alreadyCheckedInSession) {
      const { error: logErr } = await supabase.from('attendance_logs').insert({
        event_id,
        attendee_id: attendee.id,
        session_label,
        action: 'check_in',
        method: 'self_qr',
        notes: `Self-checked in via Venue Entrance QR (${session_label})`,
      });
      if (logErr) {
        return res.status(500).json({ ok: false, error: 'Could not record attendance check-in.' });
      }
      existingSessions.push(session_label);
    }

    await supabase
      .from('registration_attendees')
      .update({
        checked_in: true,
        checked_in_at: attendee.checked_in_at || nowIso,
        badge_print_requested: !attendee.badge_printed,
        badge_print_requested_at: attendee.badge_printed ? null : nowIso,
        checkin_source: 'self_qr',
      })
      .eq('id', attendee.id);

    const queuePosition = attendee.badge_printed ? 0 : await getQueuePosition(supabase, event_id);

    return res.status(200).json({
      ok: true,
      already_checked_in: alreadyCheckedInSession,
      already_checked_in_session: alreadyCheckedInSession,
      checked_in_sessions: existingSessions,
      queue_position: queuePosition,
      pass: {
        attendee_id: attendee.id,
        full_name: attendee.full_name,
        organization: attendee.organization,
        job_title: attendee.job_title,
        attendee_role: attendee.attendee_role,
        ticket_qr_code: attendee.ticket_qr_code,
        checkin_pin: attendee.checkin_pin,
        registration_code: reg?.registration_code ?? '',
        event_id: ev.id,
        event_title: ev.title,
        location_name: ev.location_name,
        session_label,
        checked_in_sessions: existingSessions,
        badge_printed: attendee.badge_printed,
        checked_in_at: attendee.checked_in_at || nowIso,
      },
    });
  }

  // -------------------------------------------------------------------------
  // ACTION 2: Walk-In Self-Sign-In via Venue Entrance QR (Phone Attendance Sheet)
  // -------------------------------------------------------------------------
  if (action === 'walkin_signin') {
    if (!checkVenueRateLimit(req)) {
      return res.status(429).json({
        ok: false,
        error: 'Too many sign-in attempts from this network. Please ask the front desk for assistance.',
      });
    }

    const parsed = WalkInSignInSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Complete all required attendance fields.',
      });
    }

    if (parsed.data.company_website_url && parsed.data.company_website_url.trim().length > 0) {
      return res.status(400).json({ ok: false, error: 'Submission rejected.' });
    }

    const {
      event_id,
      full_name,
      phone,
      email,
      organization,
      job_title,
      attendee_role,
      session_label,
      dietary_requirements,
    } = parsed.data;

    const { data: ev } = await supabase
      .from('events')
      .select(
        'id, title, slug, location_name, status, require_payment, currency, regular_price, early_bird_price, registered_count'
      )
      .eq('id', event_id)
      .in('status', ['published', 'registration_open', 'sold_out'])
      .maybeSingle();

    if (!ev) {
      return res.status(404).json({ ok: false, error: 'Selected event is not open for attendance sign-in.' });
    }

    const normalizedEmail = (email ?? '').trim().toLowerCase();
    const digits = normalizeDigits(phone);
    const tail9 = digits.length >= 9 ? digits.slice(-9) : digits;
    const nowIso = new Date().toISOString();

    // Check if this participant already exists in this event (prevent duplicates!)
    const { data: existingAttendees } = await supabase
      .from('registration_attendees')
      .select(
        'id, registration_id, full_name, email, phone, organization, job_title, ticket_qr_code, checkin_pin, badge_printed, checked_in, checked_in_at, attendee_role'
      )
      .eq('event_id', event_id);

    const existingMatch = (existingAttendees ?? []).find((a) => {
      if (normalizedEmail && a.email && a.email.trim().toLowerCase() === normalizedEmail) return true;
      if (tail9.length >= 8 && normalizeDigits(a.phone).endsWith(tail9)) return true;
      return false;
    });

    if (existingMatch) {
      const { data: sessionLogs } = await supabase
        .from('attendance_logs')
        .select('id, session_label')
        .eq('attendee_id', existingMatch.id)
        .eq('action', 'check_in')
        .order('recorded_at', { ascending: true });

      const existingSessions = Array.from(
        new Set((sessionLogs ?? []).map((row) => row.session_label).filter(Boolean))
      );
      const alreadyCheckedInSession = existingSessions.some(
        (label) => label.trim().toLowerCase() === session_label.trim().toLowerCase()
      );

      if (!alreadyCheckedInSession) {
        await supabase.from('attendance_logs').insert({
          event_id,
          attendee_id: existingMatch.id,
          session_label,
          action: 'check_in',
          method: 'self_qr',
          notes: `Matched existing registration via Venue Entrance QR walk-in form (${session_label})`,
        });
        existingSessions.push(session_label);
      }
      await supabase
        .from('registration_attendees')
        .update({
          checked_in: true,
          checked_in_at: existingMatch.checked_in_at || nowIso,
          badge_print_requested: !existingMatch.badge_printed,
          badge_print_requested_at: existingMatch.badge_printed ? null : nowIso,
          checkin_source: 'self_qr',
        })
        .eq('id', existingMatch.id);

      const { data: existingReg } = await supabase
        .from('event_registrations')
        .select('registration_code')
        .eq('id', existingMatch.registration_id)
        .maybeSingle();

      const queuePosition = existingMatch.badge_printed
        ? 0
        : await getQueuePosition(supabase, event_id);

      return res.status(200).json({
        ok: true,
        already_checked_in: alreadyCheckedInSession,
        already_checked_in_session: alreadyCheckedInSession,
        checked_in_sessions: existingSessions,
        queue_position: queuePosition,
        pass: {
          attendee_id: existingMatch.id,
          full_name: existingMatch.full_name,
          organization: existingMatch.organization,
          job_title: existingMatch.job_title,
          attendee_role: existingMatch.attendee_role,
          ticket_qr_code: existingMatch.ticket_qr_code,
          checkin_pin: existingMatch.checkin_pin,
          registration_code: existingReg?.registration_code ?? '',
          event_id: ev.id,
          event_title: ev.title,
          location_name: ev.location_name,
          session_label,
          checked_in_sessions: existingSessions,
          badge_printed: existingMatch.badge_printed,
          checked_in_at: existingMatch.checked_in_at || nowIso,
        },
      });
    }

    // Create fresh Walk-In Registration + Attendee + Attendance Log atomically
    const regCode = generateRegCode();
    const ticketCode = generateTicketCode();
    const checkinPin = generateSixDigitPin();
    const effectiveFee = ev.require_payment ? Number(ev.early_bird_price ?? ev.regular_price ?? 0) : 0;

    const { data: newReg, error: regErr } = await supabase
      .from('event_registrations')
      .insert({
        registration_code: regCode,
        event_id,
        booking_type: 'individual',
        organization: organization || null,
        job_title: job_title || null,
        attendance_mode: 'in_person',
        primary_contact_name: full_name,
        primary_contact_email: normalizedEmail || `${checkinPin}@walkin.tslsustainability.local`,
        primary_contact_phone: phone.trim(),
        participant_count: 1,
        currency: ev.currency || 'GHS',
        unit_price: effectiveFee,
        discount_amount: 0,
        total_amount: effectiveFee,
        payment_status: ev.require_payment ? 'pending' : 'waived',
        payment_provider: ev.require_payment ? 'bank_transfer' : 'free_registration',
        status: 'confirmed',
        notes: `Venue Entrance QR Self-Sign-In (${session_label})`,
      })
      .select('id, registration_code')
      .single();

    if (regErr || !newReg) {
      return res.status(500).json({ ok: false, error: 'Could not register walk-in attendance.' });
    }

    const { data: newAtt, error: attErr } = await supabase
      .from('registration_attendees')
      .insert({
        registration_id: newReg.id,
        event_id,
        full_name,
        email: normalizedEmail || null,
        phone: phone.trim(),
        organization: organization || null,
        job_title: job_title || null,
        dietary_requirements: dietary_requirements || null,
        ticket_qr_code: ticketCode,
        checkin_pin: checkinPin,
        attendee_role: attendee_role as AttendeeRole,
        badge_printed: false,
        badge_print_requested: true,
        badge_print_requested_at: nowIso,
        checkin_source: 'self_qr_walkin',
        checked_in: true,
        checked_in_at: nowIso,
      })
      .select('*')
      .single();

    if (attErr || !newAtt) {
      await supabase.from('event_registrations').delete().eq('id', newReg.id);
      return res.status(500).json({ ok: false, error: 'Could not create attendee pass.' });
    }

    await supabase.from('attendance_logs').insert({
      event_id,
      attendee_id: newAtt.id,
      session_label,
      action: 'check_in',
      method: 'self_qr_walkin',
      notes: 'Walk-in attendance signed in via Venue Entrance QR',
    });

    await supabase
      .from('events')
      .update({ registered_count: (ev.registered_count ?? 0) + 1 })
      .eq('id', event_id);

    const queuePosition = await getQueuePosition(supabase, event_id);

    return res.status(201).json({
      ok: true,
      already_checked_in: false,
      queue_position: queuePosition,
      pass: {
        attendee_id: newAtt.id,
        full_name: newAtt.full_name,
        organization: newAtt.organization,
        job_title: newAtt.job_title,
        attendee_role: newAtt.attendee_role,
        ticket_qr_code: newAtt.ticket_qr_code,
        checkin_pin: newAtt.checkin_pin,
        registration_code: newReg.registration_code,
        event_id: ev.id,
        event_title: ev.title,
        location_name: ev.location_name,
        session_label,
        badge_printed: false,
        checked_in_at: nowIso,
      },
    });
  }

  // -------------------------------------------------------------------------
  // ACTION 3: Staff Feature-Phone / Walk-In Desk Entry (Authenticated Staff Only)
  // -------------------------------------------------------------------------
  if (action === 'manual_desk_walkin') {
    const auth = await verifyAdminRequest(req, CHECKIN_STAFF_ROLES);
    if (!auth.ok) {
      return res.status(auth.status).json({ ok: false, error: auth.error });
    }

    const parsed = ManualDeskWalkInSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Complete participant details.',
      });
    }

    const {
      event_id,
      full_name,
      phone,
      email,
      organization,
      job_title,
      attendee_role,
      session_label,
      notes,
    } = parsed.data;

    const { data: ev } = await supabase
      .from('events')
      .select('id, title, currency, require_payment, regular_price, early_bird_price, registered_count')
      .eq('id', event_id)
      .maybeSingle();

    if (!ev) {
      return res.status(404).json({ ok: false, error: 'Event not found.' });
    }

    const regCode = generateRegCode();
    const ticketCode = generateTicketCode();
    const checkinPin = generateSixDigitPin();
    const normalizedEmail = (email ?? '').trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const effectiveFee = ev.require_payment ? Number(ev.early_bird_price ?? ev.regular_price ?? 0) : 0;

    const { data: newReg, error: regErr } = await supabase
      .from('event_registrations')
      .insert({
        registration_code: regCode,
        event_id,
        booking_type: 'individual',
        organization: organization || null,
        job_title: job_title || null,
        attendance_mode: 'in_person',
        primary_contact_name: full_name,
        primary_contact_email: normalizedEmail || `${checkinPin}@walkin.tslsustainability.local`,
        primary_contact_phone: phone.trim(),
        participant_count: 1,
        currency: ev.currency || 'GHS',
        unit_price: effectiveFee,
        discount_amount: 0,
        total_amount: effectiveFee,
        payment_status: ev.require_payment ? 'pending' : 'waived',
        payment_provider: ev.require_payment ? 'bank_transfer' : 'free_registration',
        status: 'confirmed',
        notes: notes || `Front-Desk Feature-Phone / Walk-In Entry by ${auth.user.full_name}`,
      })
      .select('id, registration_code, payment_status, status')
      .single();

    if (regErr || !newReg) {
      return res.status(500).json({ ok: false, error: 'Could not create desk walk-in registration.' });
    }

    const { data: newAtt, error: attErr } = await supabase
      .from('registration_attendees')
      .insert({
        registration_id: newReg.id,
        event_id,
        full_name,
        email: normalizedEmail || null,
        phone: phone.trim(),
        organization: organization || null,
        job_title: job_title || null,
        ticket_qr_code: ticketCode,
        checkin_pin: checkinPin,
        attendee_role: attendee_role as AttendeeRole,
        badge_printed: false,
        badge_print_requested: true,
        badge_print_requested_at: nowIso,
        checkin_source: 'feature_phone',
        checked_in: true,
        checked_in_at: nowIso,
      })
      .select('*')
      .single();

    if (attErr || !newAtt) {
      await supabase.from('event_registrations').delete().eq('id', newReg.id);
      return res.status(500).json({ ok: false, error: 'Could not create desk attendee record.' });
    }

    await supabase.from('attendance_logs').insert({
      event_id,
      attendee_id: newAtt.id,
      session_label,
      action: 'check_in',
      method: 'manual',
      scanned_by: auth.user.id,
      notes: notes || 'Feature-phone / walk-in manual check-in at desk',
    });

    await supabase
      .from('events')
      .update({ registered_count: (ev.registered_count ?? 0) + 1 })
      .eq('id', event_id);

    await supabase.from('audit_logs').insert({
      actor_id: auth.user.id,
      actor_email: auth.user.email,
      action: 'venue_desk_walkin_checkin',
      entity_type: 'registration_attendees',
      entity_id: newAtt.id,
      summary: `Desk walk-in check-in for ${full_name} at ${ev.title}`,
      metadata: {
        event_id,
        registration_code: newReg.registration_code,
        attendee_role,
        checkin_source: 'feature_phone',
      },
    });

    return res.status(201).json({
      ok: true,
      attendee: {
        ...newAtt,
        event_title: ev.title,
        registration_code: newReg.registration_code,
        payment_status: newReg.payment_status,
        registration_status: newReg.status,
      },
    });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported action.' });
}

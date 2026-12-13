import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { InquiryType, Json } from '../src/lib/database.types';
import {
  extractGuardPayload,
  hashClientIp,
  logAntiAbuseEvent,
  verifyPublicFormGuard,
} from './_lib/antiAbuse';
import {
  applyCors,
  assertBodyWithinLimit,
  getAdminSupabase,
  getClientIp,
  sendJson,
} from './_lib/supabase';

const FORM_TYPES = [
  'contact_inquiry',
  'academy_inquiry',
  'callback_request',
  'career_application',
  'newsletter_subscribe',
  'accessibility_feedback',
  'event_registration',
] as const;

type PublicFormType = (typeof FORM_TYPES)[number];

const contactInquirySchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required.').max(160),
  email: z.string().trim().email('Please provide a valid email address.').max(200),
  phone: z.string().trim().max(40).optional().nullable(),
  organization: z.string().trim().max(180).optional().nullable(),
  inquiry_type: z
    .enum([
      'general',
      'academy_training',
      'esg_advisory',
      'assurance',
      'event_sponsorship',
      'callback',
    ])
    .optional(),
  subject: z.string().trim().max(240).optional().nullable(),
  message: z.string().trim().min(5, 'Please include a brief message.').max(5000),
  source_page: z.string().trim().max(240).optional().nullable(),
  ad_campaign_id: z.string().uuid().optional().nullable(),
});

const callbackRequestSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required.').max(160),
  email: z.string().trim().email('Please provide a valid email address.').max(200),
  phone: z.string().trim().min(6, 'Phone number is required for a callback.').max(40),
  organization: z.string().trim().max(180).optional().nullable(),
  subject: z.string().trim().max(240).optional().nullable(),
  message: z.string().trim().max(3000).optional().nullable(),
  source_page: z.string().trim().max(240).optional().nullable(),
  ad_campaign_id: z.string().uuid().optional().nullable(),
});

const careerApplicationSchema = z.object({
  career_id: z.string().uuid('Valid career opening ID is required.'),
  full_name: z.string().trim().min(2, 'Full name is required.').max(160),
  email: z.string().trim().email('Please provide a valid email address.').max(200),
  phone: z.string().trim().max(40).optional().nullable(),
  linkedin_url: z.string().trim().url('Invalid LinkedIn URL.').max(400).optional().nullable().or(z.literal('')),
  portfolio_url: z.string().trim().url('Invalid portfolio/CV URL.').max(400).optional().nullable().or(z.literal('')),
  cover_letter: z.string().trim().min(10, 'Please include a brief cover note.').max(6000),
});

const newsletterSubscribeSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(200),
  full_name: z.string().trim().max(160).optional().nullable(),
  organization: z.string().trim().max(180).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
});

const accessibilityFeedbackSchema = z.object({
  page_url: z.string().trim().min(1, 'Page URL is required.').max(500),
  message: z.string().trim().min(5, 'Please describe the accessibility issue.').max(3000),
  contact: z.string().trim().max(200).optional().nullable(),
  assistive_tech: z.string().trim().max(200).optional().nullable(),
});

const attendeeSchema = z.object({
  full_name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional().nullable(),
  organization: z.string().trim().max(180).optional().nullable(),
  job_title: z.string().trim().max(160).optional().nullable(),
  dietary_requirements: z.string().trim().max(240).optional().nullable(),
});

const eventRegistrationSchema = z.object({
  event_id: z.string().uuid('Valid event_id is required.'),
  booking_type: z.enum(['individual', 'group']).default('individual'),
  primary_contact_name: z.string().trim().min(2, 'Primary contact name is required.').max(160),
  primary_contact_email: z.string().trim().email('Valid email is required.').max(200),
  primary_contact_phone: z.string().trim().min(6, 'Phone number is required.').max(40),
  organization: z.string().trim().max(180).optional().nullable(),
  job_title: z.string().trim().max(160).optional().nullable(),
  attendance_mode: z.enum(['in_person', 'virtual']).default('in_person'),
  marketing_opt_in: z.boolean().default(true),
  sms_opt_in: z.boolean().default(true),
  notes: z.string().trim().max(3000).optional().nullable(),
  attendees: z.array(attendeeSchema).max(100).optional().default([]),
});

function parseRawBody(req: VercelRequest): Record<string, unknown> | null {
  let raw: unknown = req.body;
  if (typeof raw === 'string') {
    try {
      raw = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

/**
 * Hardened server-side public submission endpoint for ALL 7 TSL public forms.
 *
 * Security invariants:
 *  - Every submission passes `verifyPublicFormGuard` (honeypot, minimum fill time,
 *    persistent PostgreSQL rate limit, mandatory Turnstile or single-use SVG CAPTCHA).
 *  - NEVER fires automated external reply emails to unverified form submitters.
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'POST, OPTIONS' })) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const sizeCheck = assertBodyWithinLimit(req);
  if (!sizeCheck.ok) {
    sendJson(res, 413, { ok: false, error: sizeCheck.error });
    return;
  }

  const body = parseRawBody(req);
  if (!body) {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON request body.' });
    return;
  }

  const formTypeRaw = typeof body.form_type === 'string' ? body.form_type.trim() : '';
  if (!(FORM_TYPES as readonly string[]).includes(formTypeRaw)) {
    sendJson(res, 400, {
      ok: false,
      error: `Unsupported form_type. Expected one of: ${FORM_TYPES.join(', ')}.`,
    });
    return;
  }
  const formType = formTypeRaw as PublicFormType;

  // Support both flat fields and `{ form_type, data: {...}, guard: {...} }`
  const formPayload: Record<string, unknown> =
    body.data && typeof body.data === 'object' && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : body;

  // 1. Check honeypot trap BEFORE schema validation (zero DB quota consumption)
  const guardInput = extractGuardPayload(formType, body);
  if (typeof guardInput.honeypot === 'string' && guardInput.honeypot.trim().length > 0) {
    await logAntiAbuseEvent({
      eventType: 'honeypot_triggered',
      formType,
      ipHash: hashClientIp(getClientIp(req)),
      details: { honeypot_length: guardInput.honeypot.trim().length },
    });
    sendJson(res, 400, {
      ok: false,
      code: 'honeypot_triggered',
      error: 'Submission blocked by automated anti-spam verification.',
    });
    return;
  }

  // 2. Validate form schema BEFORE verifyPublicFormGuard so human field typos
  //    return HTTP 400 without consuming single-use CAPTCHA or rate-limit quota.
  const schemaMap: Record<PublicFormType, z.ZodTypeAny> = {
    contact_inquiry: contactInquirySchema,
    academy_inquiry: contactInquirySchema,
    callback_request: callbackRequestSchema,
    career_application: careerApplicationSchema,
    newsletter_subscribe: newsletterSubscribeSchema,
    accessibility_feedback: accessibilityFeedbackSchema,
    event_registration: eventRegistrationSchema,
  };
  const preParsed = schemaMap[formType].safeParse(formPayload);
  if (!preParsed.success) {
    sendJson(res, 400, {
      ok: false,
      code: 'validation_failed',
      error: preParsed.error.issues[0]?.message || 'Please check your form details and try again.',
      issues: preParsed.error.issues,
    });
    return;
  }

  // 3. Run full anti-abuse guard (timing -> persistent rate limit -> single-use CAPTCHA)
  const guard = await verifyPublicFormGuard(req, guardInput);
  if (!guard.ok) {
    if (guard.retryAfterSeconds) {
      res.setHeader('Retry-After', String(guard.retryAfterSeconds));
    }
    sendJson(res, guard.status, {
      ok: false,
      code: guard.code,
      error: guard.error,
      ...(guard.retryAfterSeconds ? { retry_after_seconds: guard.retryAfterSeconds } : {}),
    });
    return;
  }

  const supabase = getAdminSupabase();

  try {
    // 1 & 2. Contact / Academy Inquiry
    if (formType === 'contact_inquiry' || formType === 'academy_inquiry') {
      const d = preParsed.data as z.infer<typeof contactInquirySchema>;
      const inquiryType: InquiryType =
        formType === 'academy_inquiry'
          ? 'academy_training'
          : d.inquiry_type ?? 'general';

      const { data: inserted, error } = await supabase
        .from('inquiries')
        .insert({
          inquiry_type: inquiryType,
          full_name: d.full_name,
          email: d.email.toLowerCase(),
          phone: d.phone?.trim() || null,
          organization: d.organization?.trim() || null,
          subject: d.subject?.trim() || null,
          message: d.message,
          source_page: d.source_page?.trim() || null,
          ad_campaign_id: d.ad_campaign_id || null,
          status: 'new',
        })
        .select('id, inquiry_type, created_at')
        .single();

      if (error) {
        const status = error.code === '23503' ? 400 : 500;
        sendJson(res, status, {
          ok: false,
          error:
            error.code === '23503'
              ? 'Referenced campaign or record was not found.'
              : error.message,
        });
        return;
      }

      // Best-effort CRM contact upsert (never sends external email)
      try {
        await supabase.from('contacts').upsert(
          {
            full_name: d.full_name,
            email: d.email.toLowerCase(),
            phone: d.phone?.trim() || null,
            organization: d.organization?.trim() || null,
            source: formType === 'academy_inquiry' ? 'academy_inquiry' : 'contact_form',
            tags: [inquiryType],
            last_engaged_at: new Date().toISOString(),
          },
          { onConflict: 'email', ignoreDuplicates: true }
        );
      } catch {
        // non-fatal
      }

      sendJson(res, 201, {
        ok: true,
        form_type: formType,
        id: inserted?.id,
        created_at: inserted?.created_at,
        automated_external_email_sent: false,
        message:
          'Your enquiry has been recorded cleanly. Our team in Accra will review and respond directly.',
      });
      return;
    }

    // 3. Callback Request
    if (formType === 'callback_request') {
      const d = preParsed.data as z.infer<typeof callbackRequestSchema>;
      const { data: inserted, error } = await supabase
        .from('inquiries')
        .insert({
          inquiry_type: 'callback',
          full_name: d.full_name,
          email: d.email.toLowerCase(),
          phone: d.phone.trim(),
          organization: d.organization?.trim() || null,
          subject: d.subject?.trim() || 'Callback Request',
          message:
            d.message?.trim() ||
            `Callback requested by ${d.full_name} (${d.phone.trim()}).`,
          source_page: d.source_page?.trim() || null,
          ad_campaign_id: d.ad_campaign_id || null,
          status: 'new',
        })
        .select('id, created_at')
        .single();

      if (error) {
        const status = error.code === '23503' ? 400 : 500;
        sendJson(res, status, {
          ok: false,
          error:
            error.code === '23503'
              ? 'Referenced campaign was not found.'
              : error.message,
        });
        return;
      }

      sendJson(res, 201, {
        ok: true,
        form_type: formType,
        id: inserted?.id,
        created_at: inserted?.created_at,
        automated_external_email_sent: false,
        message:
          'Your callback request has been received. A TSL coordinator will reach out by telephone during business hours.',
      });
      return;
    }

    // 4. Career Application
    if (formType === 'career_application') {
      const d = preParsed.data as z.infer<typeof careerApplicationSchema>;
      const { data: inserted, error } = await supabase
        .from('career_applications')
        .insert({
          career_id: d.career_id,
          full_name: d.full_name,
          email: d.email.toLowerCase(),
          phone: d.phone?.trim() || null,
          linkedin_url: d.linkedin_url?.trim() || null,
          portfolio_url: d.portfolio_url?.trim() || null,
          cover_letter: d.cover_letter,
          status: 'new',
        })
        .select('id, created_at')
        .single();

      if (error) {
        const status = error.code === '23503' ? 400 : 500;
        sendJson(res, status, {
          ok: false,
          error:
            error.code === '23503'
              ? 'Selected career opening was not found or is no longer active.'
              : error.message,
        });
        return;
      }

      sendJson(res, 201, {
        ok: true,
        form_type: formType,
        id: inserted?.id,
        created_at: inserted?.created_at,
        automated_external_email_sent: false,
        message:
          'Your application has been recorded cleanly. Shortlisted candidates will be contacted directly by TSL People & Operations.',
      });
      return;
    }

    // 5. Newsletter / Technical Briefings Subscription
    if (formType === 'newsletter_subscribe') {
      const d = preParsed.data as z.infer<typeof newsletterSubscribeSchema>;
      const { error } = await supabase.rpc('subscribe_newsletter', {
        p_email: d.email.toLowerCase(),
        p_full_name: d.full_name?.trim() || '',
        p_organization: d.organization?.trim() || null,
        p_phone: d.phone?.trim() || null,
      });

      if (error) {
        sendJson(res, 400, { ok: false, error: error.message });
        return;
      }

      sendJson(res, 201, {
        ok: true,
        form_type: formType,
        automated_external_email_sent: false,
        message: 'You are subscribed to TSL Sustainability technical briefings and event alerts.',
      });
      return;
    }

    // 6. Accessibility Feedback
    if (formType === 'accessibility_feedback') {
      const d = preParsed.data as z.infer<typeof accessibilityFeedbackSchema>;
      const { data: inserted, error } = await supabase
        .from('accessibility_feedback')
        .insert({
          page_url: d.page_url,
          message: d.message,
          contact: d.contact?.trim() || null,
          assistive_tech: d.assistive_tech?.trim() || null,
          status: 'new',
        })
        .select('id, created_at')
        .single();

      if (error) {
        sendJson(res, 500, { ok: false, error: error.message });
        return;
      }

      sendJson(res, 201, {
        ok: true,
        form_type: formType,
        id: inserted?.id,
        created_at: inserted?.created_at,
        automated_external_email_sent: false,
        message: 'Accessibility feedback recorded. Thank you for helping us improve access.',
      });
      return;
    }

    // 7. Event Registration (respects per-event payment configuration via RPC)
    if (formType === 'event_registration') {
      const d = preParsed.data as z.infer<typeof eventRegistrationSchema>;
      const { data: regData, error } = await supabase.rpc('create_event_registration', {
        p_event_id: d.event_id,
        p_booking_type: d.booking_type,
        p_primary_contact_name: d.primary_contact_name,
        p_primary_contact_email: d.primary_contact_email.toLowerCase(),
        p_primary_contact_phone: d.primary_contact_phone,
        p_organization: d.organization?.trim() || null,
        p_job_title: d.job_title?.trim() || null,
        p_attendance_mode: d.attendance_mode,
        p_marketing_opt_in: d.marketing_opt_in,
        p_sms_opt_in: d.sms_opt_in,
        p_notes: d.notes?.trim() || null,
        p_attendees: (d.attendees ?? []) as unknown as Json,
      });

      if (error || !regData) {
        sendJson(res, 400, {
          ok: false,
          error: error?.message || 'Unable to complete event registration.',
        });
        return;
      }

      sendJson(res, 201, {
        ok: true,
        form_type: formType,
        registration: regData,
        automated_external_email_sent: false,
      });
      return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to process submission.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

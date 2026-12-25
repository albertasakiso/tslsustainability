import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database.types';

export interface PublicStaffProfile {
  name: string;
  role: string;
  department: string | null;
  bio: string | null;
  photo_url: string | null;
  public_email: string | null;
  source: 'leadership_cms' | 'staff_profile';
}

const PUBLIC_STAFF_ROLES = [
  'super_admin',
  'admin',
  'content_manager',
  'event_coordinator',
  'finance_officer',
  'marketing_officer',
] as const;

const PUBLIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_PHOTO_URL_RE = /^(https?:\/\/|\/)/i;

function normalizeKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(dr|ing|prof|mr|mrs|ms|miss)\.?\s*/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function firstLastKey(normalized: string): string | null {
  const parts = normalized.split(' ').filter(Boolean);
  if (parts.length < 2) return null;
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

function sanitizePublicPhotoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_PHOTO_URL_RE.test(trimmed)) return null;
  return trimmed;
}

function sanitizePublicEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^mailto:/i, '').trim();
  return PUBLIC_EMAIL_RE.test(cleaned) ? cleaned : null;
}

/**
 * Loads the live public Leadership & Staff Directory from:
 *  1. Published `cms_sections` (`page_slug = 'about'`, `section_key = 'team'`)
 *  2. Active staff `user_profiles` with a public `job_title` (strictly omitting
 *     private emails, phones, user IDs, and internal RBAC roles).
 */
export async function loadPublicStaffDirectory(
  supabase: SupabaseClient<Database>
): Promise<PublicStaffProfile[]> {
  const [teamRes, staffRes] = await Promise.all([
    supabase
      .from('cms_sections')
      .select('items')
      .eq('page_slug', 'about')
      .eq('section_key', 'team')
      .eq('is_published', true)
      .maybeSingle(),
    supabase
      .from('user_profiles')
      .select('full_name, job_title, department, avatar_url')
      .eq('is_active', true)
      .in('role', [...PUBLIC_STAFF_ROLES])
      .not('job_title', 'is', null)
      .order('full_name', { ascending: true })
      .limit(50),
  ]);

  const directory: PublicStaffProfile[] = [];
  const seen = new Set<string>();

  const registerSeen = (key: string): boolean => {
    const shortKey = firstLastKey(key);
    if (seen.has(key) || (shortKey && seen.has(shortKey))) {
      return false;
    }
    seen.add(key);
    if (shortKey) seen.add(shortKey);
    return true;
  };

  const rawItems = Array.isArray(teamRes.data?.items) ? teamRes.data.items : [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const name =
      typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim()
        : typeof rec.title === 'string'
          ? rec.title.trim()
          : '';
    const role =
      typeof rec.role === 'string' && rec.role.trim()
        ? rec.role.trim()
        : typeof rec.subtitle === 'string'
          ? rec.subtitle.trim()
          : '';
    if (!name || !role) continue;

    const key = normalizeKey(name);
    if (!key || !registerSeen(key)) continue;

    const rawBio =
      typeof rec.bio === 'string' && rec.bio.trim()
        ? rec.bio.trim()
        : typeof rec.description === 'string' && rec.description.trim()
          ? rec.description.trim()
          : null;

    directory.push({
      name,
      role,
      department:
        typeof rec.department === 'string' && rec.department.trim() ? rec.department.trim() : null,
      bio: rawBio,
      photo_url: sanitizePublicPhotoUrl(rec.photo_url),
      // Only include an email explicitly published on the public CMS About Team card
      public_email: sanitizePublicEmail(rec.email),
      source: 'leadership_cms',
    });
  }

  for (const staff of staffRes.data ?? []) {
    const name = (staff.full_name || '').trim();
    const role = (staff.job_title || '').trim();
    if (!name || !role) continue;
    // Skip generic bootstrap placeholder accounts if they have no personal name
    if (/platform administrator|system administrator|tsl admin/i.test(name)) continue;

    const key = normalizeKey(name);
    if (!key || !registerSeen(key)) continue;

    directory.push({
      name,
      role,
      department: staff.department?.trim() || null,
      bio: null,
      photo_url: sanitizePublicPhotoUrl(staff.avatar_url),
      public_email: null, // NEVER leak private staff auth emails
      source: 'staff_profile',
    });
  }

  return directory;
}

import type { GalleryMediaRow } from '../../../context/CmsContext';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_RESUME_EXTENSIONS = ['.pdf', '.doc', '.docx'] as const;
export const ALLOWED_RESUME_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export const VERIFIED_INDUSTRY_VERTICALS = [
  'Banking',
  'Electricity & Power',
  'Agriculture & Agribusiness',
  'Extractive (Mining / Oil & Gas)',
  'Manufacturing',
  'Construction & Infrastructure',
  'Energy',
  'Waste & Circular Economy',
  'Insurance',
  'Retail & Apparel',
  'Medical / Healthcare',
  'Food Service',
  'Travel & Tourism',
  'Communications',
] as const;

/**
 * Distinguishes flyers/posters (which must use object-contain so printed text is never cropped)
 * from editorial photography (which uses object-cover).
 */
export function isPosterMedia(
  photo: Pick<GalleryMediaRow, 'image_url' | 'tags' | 'title'>
): boolean {
  const tags = (photo.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes('flyer') || tags.includes('poster')) return true;
  const url = (photo.image_url ?? '').toLowerCase();
  return url.includes('flyer') || url.includes('poster') || url.includes('esg_roundtable');
}

const TAG_OVERRIDES: Record<string, string> = {
  'ifrs-s1-s2': 'IFRS S1 & S2',
  ifrs: 'IFRS',
  issb: 'ISSB',
  ghg: 'GHG',
  epa: 'EPA',
  sec: 'SEC',
  sbti: 'SBTi',
  ungc: 'UNGC',
  pwc: 'PwC',
  qa: 'Q&A',
  esg: 'ESG',
  icag: 'ICAG',
  gri: 'GRI',
  tcfd: 'TCFD',
  sasb: 'SASB',
  sdg: 'SDG',
  sdgs: 'SDGs',
  mest: 'MEST',
  esia: 'ESIA',
  hse: 'HSE',
  dei: 'DEI',
};

export function formatTagLabel(tag: string): string {
  const clean = tag.trim().toLowerCase();
  if (TAG_OVERRIDES[clean]) return TAG_OVERRIDES[clean];
  return clean
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Extracts and normalizes a certificate verification code from manual input
 * or a pasted verification URL (never blocks paste).
 */
export function extractCertificateCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Support pasting full verification URLs like https://tslsustainability.com/verify/TSL-CERT-...
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/verify')) {
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(trimmed) ? trimmed : `https://tslsustainability.com${trimmed.startsWith('/') ? '' : '/'}${trimmed}`
      );
      const queryCode = parsed.searchParams.get('code');
      if (queryCode) {
        return normalizeCodeChars(queryCode);
      }
      const match = parsed.pathname.match(/\/verify\/([^/?#]+)/i);
      if (match?.[1]) {
        return normalizeCodeChars(decodeURIComponent(match[1]));
      }
    } catch {
      // Fall through to raw normalization
    }
  }

  return normalizeCodeChars(trimmed);
}

function normalizeCodeChars(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Formats certificate code while typing without aggressively stripping a trailing hyphen
 * the user is mid-keystroke on.
 */
export function formatCertificateInput(raw: string): string {
  if (/^https?:\/\//i.test(raw.trim())) {
    return extractCertificateCode(raw);
  }
  return raw
    .toUpperCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-{2,}/g, '-');
}

export function generateReferenceCode(prefix: 'ENQ' | 'ACD' | 'RFP' | 'APP'): string {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      suffix += alphabet[b % alphabet.length];
    }
  } else {
    for (let i = 0; i < 4; i += 1) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }

  return `TSL-${prefix}-${yyyy}${mm}${dd}-${suffix}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${new Intl.NumberFormat('en-GB').format(bytes)}\u00A0B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(kb)}\u00A0KB`;
  }
  const mb = kb / 1024;
  return `${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(mb)}\u00A0MB`;
}

export function validateResumeFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_RESUME_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = !file.type || ALLOWED_RESUME_MIME_TYPES.has(file.type);

  if (!hasAllowedExt || !hasAllowedMime) {
    return 'Select a PDF, DOC, or DOCX file for your curriculum vitae.';
  }
  if (file.size === 0) {
    return 'The selected file is empty. Choose a valid PDF, DOC, or DOCX document.';
  }
  if (file.size > MAX_RESUME_BYTES) {
    return `The selected file (${formatFileSize(file.size)}) exceeds the 5\u00A0MB limit. Compress the document or provide a shareable link instead.`;
  }
  return null;
}

export interface ConfiguredSocialLink {
  key: 'youtube' | 'linkedin' | 'x' | 'facebook' | 'instagram' | 'whatsapp';
  label: string;
  href: string;
}

export function parseConfiguredSocialLinks(raw: unknown): ConfiguredSocialLink[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const obj = raw as Record<string, unknown>;
  const results: ConfiguredSocialLink[] = [];

  const entries: {
    keys: string[];
    canonical: ConfiguredSocialLink['key'];
    label: string;
    isWhatsApp?: boolean;
  }[] = [
    { keys: ['whatsapp'], canonical: 'whatsapp', label: 'WhatsApp', isWhatsApp: true },
    { keys: ['linkedin'], canonical: 'linkedin', label: 'LinkedIn' },
    { keys: ['youtube'], canonical: 'youtube', label: 'YouTube' },
    { keys: ['x', 'twitter'], canonical: 'x', label: 'X' },
    { keys: ['facebook'], canonical: 'facebook', label: 'Facebook' },
    { keys: ['instagram'], canonical: 'instagram', label: 'Instagram' },
  ];

  for (const spec of entries) {
    const rawVal = spec.keys
      .map((k) => obj[k])
      .find((v): v is string => typeof v === 'string' && v.trim().length > 0);
    if (!rawVal) continue;

    const trimmed = rawVal.trim();
    if (spec.isWhatsApp) {
      if (/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(trimmed)) {
        results.push({ key: 'whatsapp', label: spec.label, href: trimmed });
      } else {
        const digits = trimmed.replace(/[^\d]/g, '');
        if (digits.length >= 9) {
          results.push({ key: 'whatsapp', label: spec.label, href: `https://wa.me/${digits}` });
        }
      }
      continue;
    }

    if (/^https?:\/\//i.test(trimmed)) {
      results.push({ key: spec.canonical, label: spec.label, href: trimmed });
    }
  }

  return results;
}

export function getAcademyContactEmail(socialLinks: unknown): string | null {
  if (!socialLinks || typeof socialLinks !== 'object' || Array.isArray(socialLinks)) return null;
  const val = (socialLinks as Record<string, unknown>).academy_contact_email;
  if (typeof val === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val.trim())) {
    return val.trim();
  }
  return null;
}

export function getOfficeHoursFromCms(
  sectionItems: unknown,
  socialLinks: unknown
): string | null {
  if (Array.isArray(sectionItems)) {
    for (const item of sectionItems) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const label = String(rec.label ?? rec.title ?? '').toLowerCase();
        const value = String(rec.value ?? rec.description ?? '').trim();
        if (label.includes('hour') && value) return value;
      }
    }
  }
  if (socialLinks && typeof socialLinks === 'object' && !Array.isArray(socialLinks)) {
    const val = (socialLinks as Record<string, unknown>).office_hours;
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

export function mapEmploymentTypeToSchema(employmentType: string | null | undefined): string {
  const lower = (employmentType ?? '').toLowerCase();
  if (lower.includes('intern')) return 'INTERN';
  if (lower.includes('part')) return 'PART_TIME';
  if (lower.includes('contract') || lower.includes('consult')) return 'CONTRACTOR';
  if (lower.includes('temp')) return 'TEMPORARY';
  return 'FULL_TIME';
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

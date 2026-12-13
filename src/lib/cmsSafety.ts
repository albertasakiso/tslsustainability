/**
 * Defensive CMS sanitization and CTA resolution utilities.
 * Ensures arbitrary admin edits (blank values, missing leading slashes,
 * dangerous URL schemes, or long strings) never break frontend UI or routing.
 */

const BLOCKED_PROTOCOL_RE = /^(?:javascript|vbscript|data|file):/i;
const ALLOWED_EXTERNAL_RE = /^(?:https?:|mailto:|tel:)/i;

/**
 * Sanitizes a CMS-supplied URL or route path.
 * - Blocks `javascript:`, `vbscript:`, `data:`, and `file:` protocols.
 * - Preserves safe external URLs (`https://`, `http://`, `mailto:`, `tel:`) and hash links (`#...`).
 * - Normalizes relative internal paths without a leading slash (`events` -> `/events`).
 * - Returns `null` when both raw value and fallback are blank or unsafe.
 */
export function safeCmsHref(
  rawUrl: unknown,
  fallback: string | null = null
): string | null {
  const sanitizeOne = (val: unknown): string | null => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (!trimmed) return null;

    // Strip ASCII control chars & whitespace when testing protocol schemes
    const compact = trimmed.replace(/[\u0000-\u0020\u007f]+/g, '');
    if (BLOCKED_PROTOCOL_RE.test(compact)) {
      return null;
    }

    if (trimmed.startsWith('#') || trimmed.startsWith('?')) {
      return trimmed;
    }

    if (ALLOWED_EXTERNAL_RE.test(trimmed)) {
      // Reject protocol-only or malformed http(s) links without a host
      if (/^https?:$/i.test(compact) || /^https?:\/\/$/i.test(compact)) {
        return null;
      }
      return trimmed;
    }

    // Protocol-relative URLs (`//evil.example`) are unsafe for internal routing
    if (trimmed.startsWith('//')) {
      return null;
    }

    // Reject unknown schemes like `ftp:` or `blob:`
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(compact)) {
      return null;
    }

    // Internal app route: ensure leading slash
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  };

  const primary = sanitizeOne(rawUrl);
  if (primary) return primary;
  return fallback ? sanitizeOne(fallback) : null;
}

/**
 * Returns true when a sanitized href should open via an `<a>` tag rather than React Router `<Link>`.
 */
export function isExternalCmsHref(href: string): boolean {
  return ALLOWED_EXTERNAL_RE.test(href);
}

/**
 * Safely coerces a CMS text field into a trimmed string, falling back when empty.
 */
export function safeCmsText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return fallback;
}

export interface ResolvedCmsCta {
  label: string;
  url: string;
  external: boolean;
}

interface CmsCtaFields {
  cta_primary_label?: string | null;
  cta_primary_url?: string | null;
  cta_secondary_label?: string | null;
  cta_secondary_url?: string | null;
}

/**
 * Resolves a CMS section CTA button cleanly:
 * - When a live CMS section row is present, clearing EITHER label or URL hides the CTA (`null`)
 *   so empty or broken buttons never render.
 * - Before live CMS loads (or when a structural hero fallback is needed), uses `fallback` if given.
 */
export function resolveCmsCta(
  section: CmsCtaFields | undefined,
  slot: 'primary' | 'secondary',
  fallback: { label: string; url: string } | null = null
): ResolvedCmsCta | null {
  if (section) {
    const rawLabel =
      slot === 'primary' ? section.cta_primary_label : section.cta_secondary_label;
    const rawUrl =
      slot === 'primary' ? section.cta_primary_url : section.cta_secondary_url;

    const label = safeCmsText(rawLabel);
    const url = safeCmsHref(rawUrl, null);
    if (!label || !url) return null;
    return { label, url, external: isExternalCmsHref(url) };
  }

  if (!fallback) return null;
  const label = safeCmsText(fallback.label);
  const url = safeCmsHref(fallback.url, null);
  if (!label || !url) return null;
  return { label, url, external: isExternalCmsHref(url) };
}

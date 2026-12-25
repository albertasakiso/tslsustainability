/**
 * Standardized GhanaPostGPS Digital Address & Configurable Contact Display Utilities
 *
 * Official GhanaPostGPS format:
 *   <2-letter Region/District Code>-<3-or-4-digit Area Code>-<4-digit Unique Address>
 *   Examples: GA-183-8164, GZ-0123-4567
 */

export const GHANA_POST_GPS_REGEX = /^[A-Z]{2}-\d{3,4}-\d{4}$/;

export interface ContactDisplayConfig {
  show_email: boolean;
  show_support_phone: boolean;
  show_secondary_phone: boolean;
  show_tertiary_phone: boolean;
  show_address: boolean;
  show_ghana_post_gps: boolean;
}

export const DEFAULT_CONTACT_DISPLAY_CONFIG: ContactDisplayConfig = {
  show_email: true,
  show_support_phone: true,
  show_secondary_phone: true,
  show_tertiary_phone: true,
  show_address: true,
  show_ghana_post_gps: false,
};

/**
 * Normalizes a GhanaPostGPS string:
 * - Trims whitespace and uppercases letters
 * - Strips invalid characters
 * - Formats compact codes `XX0000000` -> `XX-000-0000` and `XX00000000` -> `XX-0000-0000`
 * - Returns `''` for null, undefined, or blank input
 */
export function normalizeGhanaPostGps(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const upper = trimmed.toUpperCase();
  const compact = upper.replace(/[^A-Z0-9]/g, '');

  if (/^[A-Z]{2}\d{7}$/.test(compact)) {
    return `${compact.slice(0, 2)}-${compact.slice(2, 5)}-${compact.slice(5, 9)}`;
  }

  if (/^[A-Z]{2}\d{8}$/.test(compact)) {
    return `${compact.slice(0, 2)}-${compact.slice(2, 6)}-${compact.slice(6, 10)}`;
  }

  return upper
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .trim();
}

/**
 * Validates whether a raw or normalized GhanaPostGPS value matches the
 * standardized `XX-000-0000` or `XX-0000-0000` format.
 */
export function isValidGhanaPostGps(raw: string | null | undefined): boolean {
  const normalized = normalizeGhanaPostGps(raw);
  return normalized.length > 0 && GHANA_POST_GPS_REGEX.test(normalized);
}

/**
 * Safely parses `site_settings.contact_display_config` JSON into a complete
 * `ContactDisplayConfig` object by merging boolean overrides onto
 * `DEFAULT_CONTACT_DISPLAY_CONFIG`.
 */
export function parseContactDisplayConfig(raw: unknown): ContactDisplayConfig {
  let candidate: unknown = raw;

  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return { ...DEFAULT_CONTACT_DISPLAY_CONFIG };
    }
  }

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ...DEFAULT_CONTACT_DISPLAY_CONFIG };
  }

  const record = candidate as Record<string, unknown>;

  return {
    show_email:
      typeof record.show_email === 'boolean'
        ? record.show_email
        : DEFAULT_CONTACT_DISPLAY_CONFIG.show_email,
    show_support_phone:
      typeof record.show_support_phone === 'boolean'
        ? record.show_support_phone
        : DEFAULT_CONTACT_DISPLAY_CONFIG.show_support_phone,
    show_secondary_phone:
      typeof record.show_secondary_phone === 'boolean'
        ? record.show_secondary_phone
        : DEFAULT_CONTACT_DISPLAY_CONFIG.show_secondary_phone,
    show_tertiary_phone:
      typeof record.show_tertiary_phone === 'boolean'
        ? record.show_tertiary_phone
        : DEFAULT_CONTACT_DISPLAY_CONFIG.show_tertiary_phone,
    show_address:
      typeof record.show_address === 'boolean'
        ? record.show_address
        : DEFAULT_CONTACT_DISPLAY_CONFIG.show_address,
    show_ghana_post_gps:
      typeof record.show_ghana_post_gps === 'boolean'
        ? record.show_ghana_post_gps
        : DEFAULT_CONTACT_DISPLAY_CONFIG.show_ghana_post_gps,
  };
}

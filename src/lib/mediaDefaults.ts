export const TSL_STORAGE_BUCKET = 'tsl-media';

const rawSupabaseUrl =
  (typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined' &&
    (import.meta.env.VITE_SUPABASE_URL as string | undefined)) ||
  'https://wkrgdrzqiwspcmsaodcm.supabase.co';

export const TSL_STORAGE_PUBLIC_BASE = `${rawSupabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${TSL_STORAGE_BUCKET}`;

export const TSL_DEFAULT_LOGO_URL = `${TSL_STORAGE_PUBLIC_BASE}/brand/tsl-logo.webp`;

export const TSL_DEFAULT_OG_IMAGE_URL = `${TSL_STORAGE_PUBLIC_BASE}/brand/tsl-og-default.webp`;

function normalizeImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) {
    return `${TSL_STORAGE_PUBLIC_BASE}${trimmed}`;
  }
  return null;
}

/**
 * Resolves the best absolute OpenGraph / social share image URL for a page or entity:
 * 1. Entity-specific cover/article/event image (`primaryUrl`)
 * 2. Branded default OpenGraph card or configured fallback (`logoUrl` / `seo_defaults.og_image`)
 * 3. Guaranteed 1200x630 `brand/tsl-og-default.webp` on Supabase Storage
 */
export function resolveShareImage(
  primaryUrl?: string | null,
  logoUrl?: string | null
): string {
  return (
    normalizeImageUrl(primaryUrl) ??
    normalizeImageUrl(logoUrl) ??
    TSL_DEFAULT_OG_IMAGE_URL
  );
}

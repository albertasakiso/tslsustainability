import { supabase } from './supabase';

export const TSL_MEDIA_BUCKET = 'tsl-media';
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB matching storage bucket limit

export interface ConvertWebpOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
}

export interface ConvertedWebpResult {
  blob: Blob;
  fileName: string;
  contentType: string;
  width: number;
  height: number;
  originalBytes: number;
  webpBytes: number;
  skippedConversion: boolean;
}

export interface UploadedMediaItem {
  url: string;
  path: string;
  fileName: string;
  originalName: string;
  contentType: string;
  originalBytes: number;
  webpBytes: number;
  width: number;
  height: number;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

function slugifyFileBase(name: string): string {
  const withoutExt = name.replace(/\.[^/.]+$/, '');
  const slug = withoutExt
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'image';
}

function sanitizeFolder(folder: string): string {
  const cleaned = folder
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-zA-Z0-9/_-]+/g, '-')
    .replace(/\/{2,}/g, '/');
  return cleaned || 'uploads';
}

function generateShortId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2, 10);
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to decode image file. Verify that it is a valid image.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Converts a browser File into an optimized WebP Blob using createImageBitmap
 * (with HTMLImageElement fallback) and an offscreen HTMLCanvasElement.
 * Preserves aspect ratio without upscaling and skips re-encoding SVGs.
 */
export async function convertFileToWebp(
  file: File,
  options: ConvertWebpOptions = {}
): Promise<ConvertedWebpResult> {
  const lowerName = file.name.toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');

  if (!isSvg && !file.type.startsWith('image/')) {
    throw new Error('Only image files (WebP, JPEG, PNG, AVIF, GIF, or SVG) can be uploaded.');
  }

  const baseName = slugifyFileBase(file.name);

  if (isSvg) {
    return {
      blob: file,
      fileName: `${baseName}.svg`,
      contentType: 'image/svg+xml',
      width: 0,
      height: 0,
      originalBytes: file.size,
      webpBytes: file.size,
      skippedConversion: true,
    };
  }

  const maxWidth = options.maxWidth ?? 1920;
  const maxHeight = options.maxHeight ?? 1920;
  const quality = Math.min(1, Math.max(0.4, options.quality ?? 0.85));

  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;
  let srcWidth = 0;
  let srcHeight = 0;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file);
        srcWidth = bitmap.width;
        srcHeight = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      fallbackImg = await loadImageElement(file);
      srcWidth = fallbackImg.naturalWidth || fallbackImg.width;
      srcHeight = fallbackImg.naturalHeight || fallbackImg.height;
    }

    if (srcWidth <= 0 || srcHeight <= 0) {
      throw new Error('Image dimensions could not be determined.');
    }

    const scale = Math.min(1, maxWidth / srcWidth, maxHeight / srcHeight);
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas context is unavailable for WebP conversion.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    } else if (fallbackImg) {
      ctx.drawImage(fallbackImg, 0, 0, targetWidth, targetHeight);
    }

    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    if (!webpBlob) {
      throw new Error('This browser could not encode the image to WebP.');
    }

    // If the source was already WebP, unresized, and smaller than re-encoding, keep original bytes
    const useOriginalWebp =
      file.type === 'image/webp' && scale === 1 && file.size > 0 && file.size < webpBlob.size;

    const finalBlob = useOriginalWebp ? file : webpBlob;

    return {
      blob: finalBlob,
      fileName: `${baseName}.webp`,
      contentType: 'image/webp',
      width: targetWidth,
      height: targetHeight,
      originalBytes: file.size,
      webpBytes: finalBlob.size,
      skippedConversion: useOriginalWebp,
    };
  } finally {
    if (bitmap) {
      bitmap.close();
    }
  }
}

/**
 * Converts an image File to WebP in the browser and uploads it directly
 * to the public Supabase Storage bucket `tsl-media`.
 */
export async function uploadImageAsWebp(
  file: File,
  folder: string,
  options: ConvertWebpOptions & { maxSizeBytes?: number } = {}
): Promise<UploadedMediaItem> {
  const maxBytes = options.maxSizeBytes ?? MAX_UPLOAD_BYTES;
  if (file.size > maxBytes) {
    throw new Error(
      `File "${file.name}" (${formatFileSize(file.size)}) exceeds the ${formatFileSize(maxBytes)} upload limit.`
    );
  }

  const converted = await convertFileToWebp(file, options);
  if (converted.blob.size > maxBytes) {
    throw new Error(
      `Converted image (${formatFileSize(converted.blob.size)}) still exceeds the ${formatFileSize(maxBytes)} limit.`
    );
  }

  const cleanFolder = sanitizeFolder(folder);
  const path = `${cleanFolder}/${Date.now()}-${generateShortId()}-${converted.fileName}`;

  const { error: uploadError } = await supabase.storage
    .from(TSL_MEDIA_BUCKET)
    .upload(path, converted.blob, {
      contentType: converted.contentType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
  }

  const { data: publicUrlData } = supabase.storage.from(TSL_MEDIA_BUCKET).getPublicUrl(path);
  const url = publicUrlData?.publicUrl;
  if (!url) {
    throw new Error('Uploaded to storage, but could not resolve public URL.');
  }

  return {
    url,
    path,
    fileName: converted.fileName,
    originalName: file.name,
    contentType: converted.contentType,
    originalBytes: converted.originalBytes,
    webpBytes: converted.webpBytes,
    width: converted.width,
    height: converted.height,
  };
}

/**
 * Extracts the bucket-relative object path from a Supabase Storage public URL
 * or passes through a clean relative path, returning null for non-storage URLs.
 */
export function extractStoragePath(urlOrPath: string): string | null {
  const trimmed = urlOrPath.trim();
  if (!trimmed) return null;

  const publicMarker = `/storage/v1/object/public/${TSL_MEDIA_BUCKET}/`;
  const idx = trimmed.indexOf(publicMarker);
  if (idx !== -1) {
    const raw = trimmed.slice(idx + publicMarker.length).split('?')[0];
    return decodeURIComponent(raw);
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  return trimmed.replace(/^\/+/, '');
}

/**
 * Deletes an uploaded object from the `tsl-media` Supabase Storage bucket.
 * Non-storage external URLs are ignored gracefully.
 */
export async function deleteStorageMedia(
  urlOrPath: string
): Promise<{ ok: boolean; error?: string }> {
  const storagePath = extractStoragePath(urlOrPath);
  if (!storagePath) {
    return { ok: true };
  }

  const { error } = await supabase.storage.from(TSL_MEDIA_BUCKET).remove([storagePath]);
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

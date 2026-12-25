import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { formatDate } from './format';
import { TSL_DEFAULT_LOGO_URL } from './mediaDefaults';
import {
  CERTIFICATE_LAYOUT_PRESETS,
  normalizeSignatories,
  renderCertificateBody,
  type CertificateData,
  type CertificateLayoutStyle,
  type CertificateSignatory,
  type CertificateTemplateConfig,
} from '../components/shared/CertificateRenderer';

/**
 * Exact 300 DPI pixel dimensions for ISO 216 A4 (297mm x 210mm / 210mm x 297mm).
 * 297mm / 25.4 * 300 = 3507.87 -> 3508 px
 * 210mm / 25.4 * 300 = 2480.31 -> 2480 px
 */
export const A4_300DPI_LANDSCAPE = { width: 3508, height: 2480, mmWidth: 297, mmHeight: 210 } as const;
export const A4_300DPI_PORTRAIT = { width: 2480, height: 3508, mmWidth: 210, mmHeight: 297 } as const;

export interface CertificateExportOptions {
  orgName?: string;
  orgLogoUrl?: string | null;
  filenameBase?: string;
}

/* ----------------------------------------------------------------------------
 * PNG 300 DPI `pHYs` Chunk Stamper (11,811 pixels per meter = exact 300 DPI)
 * ---------------------------------------------------------------------------- */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Injects or replaces the PNG `pHYs` chunk so Photoshop, print shops, and OS file viewers
 * read the exact physical print density (300 DPI = 11811 px/meter).
 */
export function injectPngDpi(pngBytes: Uint8Array, dpi = 300): Uint8Array {
  // Verify PNG signature (89 50 4E 47 0D 0A 1A 0A)
  if (pngBytes.length < 33 || pngBytes[0] !== 0x89 || pngBytes[1] !== 0x50) {
    return pngBytes;
  }

  const ppm = Math.round(dpi / 0.0254); // 300 DPI -> 11811 px/m
  const physChunk = new Uint8Array(21);
  const view = new DataView(physChunk.buffer);
  view.setUint32(0, 9, false); // data length
  physChunk[4] = 0x70; // 'p'
  physChunk[5] = 0x48; // 'H'
  physChunk[6] = 0x59; // 'Y'
  physChunk[7] = 0x73; // 's'
  view.setUint32(8, ppm, false); // X pixels per meter
  view.setUint32(12, ppm, false); // Y pixels per meter
  physChunk[16] = 1; // unit specifier: meters
  const crc = crc32(physChunk.subarray(4, 17));
  view.setUint32(17, crc, false);

  // Strip any existing pHYs chunk and insert immediately after IHDR (byte offset 33)
  const chunks: Uint8Array[] = [];
  chunks.push(pngBytes.subarray(0, 8)); // PNG signature

  let offset = 8;
  let inserted = false;
  while (offset + 12 <= pngBytes.length) {
    const chunkView = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset, 8);
    const length = chunkView.getUint32(0, false);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const totalLen = 12 + length;
    if (offset + totalLen > pngBytes.length) break;

    if (type !== 'pHYs') {
      chunks.push(pngBytes.subarray(offset, offset + totalLen));
    }
    if (type === 'IHDR' && !inserted) {
      chunks.push(physChunk);
      inserted = true;
    }
    offset += totalLen;
  }

  const totalSize = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of chunks) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

/* ----------------------------------------------------------------------------
 * CORS-safe Image Loader (prevents canvas tainting for Supabase Storage WebP/PNG)
 * ---------------------------------------------------------------------------- */
async function loadSafeImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();

  const decodeFromSrc = (src: string, crossOrigin?: 'anonymous' | 'use-credentials' | null) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = crossOrigin;
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = src;
    });

  if (trimmed.startsWith('data:')) {
    try {
      return await decodeFromSrc(trimmed);
    } catch {
      return null;
    }
  }

  // Prefer fetch -> Blob -> ObjectURL so the decoded image is always same-origin & untainted
  try {
    const res = await fetch(trimmed, { mode: 'cors', credentials: 'omit' });
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      try {
        return await decodeFromSrc(objUrl);
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }
  } catch {
    // Fallback to anonymous CORS image load
  }

  try {
    return await decodeFromSrc(trimmed, 'anonymous');
  } catch {
    return null;
  }
}

/* ----------------------------------------------------------------------------
 * Canvas Typography & Drawing Helpers
 * ---------------------------------------------------------------------------- */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing: number,
  align: 'left' | 'center' | 'right' = 'left'
): void {
  if (!text) return;
  if (letterSpacing <= 0.5) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    return;
  }

  const chars = Array.from(text);
  let totalWidth = 0;
  const widths: number[] = [];
  for (let i = 0; i < chars.length; i++) {
    const w = ctx.measureText(chars[i]).width;
    widths.push(w);
    totalWidth += w + (i < chars.length - 1 ? letterSpacing : 0);
  }

  let cursorX = x;
  if (align === 'center') cursorX = x - totalWidth / 2;
  else if (align === 'right') cursorX = x - totalWidth;

  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursorX, y);
    cursorX += widths[i] + letterSpacing;
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines?: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (maxLines && lines.length >= maxLines) {
        return lines;
      }
    }
  }
  if (!maxLines || lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function fitSingleLineFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  fontBuilder: (size: number) => string
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = fontBuilder(size);
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return Math.max(size, minSize);
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  alignY: 'center' | 'bottom' = 'center'
): void {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = alignY === 'bottom' ? boxY + (boxH - drawH) : boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): void {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const scale = Math.max(boxW / img.naturalWidth, boxH / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

/* ----------------------------------------------------------------------------
 * Core 300 DPI WYSIWYG Canvas Certificate Renderer
 * Matches CertificateRenderer.tsx live preview 1-to-1 across all 4 presets.
 * ---------------------------------------------------------------------------- */
export async function renderCertificateTo300DpiCanvas(
  template: CertificateTemplateConfig,
  data: CertificateData,
  options: CertificateExportOptions = {}
): Promise<{ canvas: HTMLCanvasElement; orientation: 'landscape' | 'portrait'; width: number; height: number }> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue with fallback fonts if font loading throws
    }
  }

  const layoutKey = (
    template.layout_style && template.layout_style in CERTIFICATE_LAYOUT_PRESETS
      ? template.layout_style
      : 'classic_institutional'
  ) as CertificateLayoutStyle;
  const preset = CERTIFICATE_LAYOUT_PRESETS[layoutKey];

  const orientation: 'landscape' | 'portrait' =
    template.orientation === 'portrait' ? 'portrait' : 'landscape';
  const dims = orientation === 'portrait' ? A4_300DPI_PORTRAIT : A4_300DPI_LANDSCAPE;
  const W = dims.width;
  const H = dims.height;
  // Proportional scale factor matching a 1000px reference container -> 3508px / 2480px
  const U = W / 1000;

  const primary = template.primary_color || preset.defaultPrimary;
  const secondary = template.secondary_color || preset.defaultSecondary;
  const accent = template.accent_color || preset.defaultAccent;
  const showBorder = template.show_border !== false;
  const showSeal = template.show_seal !== false;
  const showQr = (template.show_qr ?? template.show_qr_verification) !== false;
  const enableDigitalSigs = Boolean(template.enable_digital_signatures);
  const orgName = (options.orgName || 'TSL Sustainability & TSL Academy').trim();
  const logoSrc = template.logo_url || options.orgLogoUrl || TSL_DEFAULT_LOGO_URL;

  const isModern = layoutKey === 'modern_executive';
  const isGoldSummit = layoutKey === 'gold_seal_summit';
  const isMinimal = layoutKey === 'minimal_academic';
  const isSerifTitle = layoutKey === 'classic_institutional' || layoutKey === 'gold_seal_summit';

  const sansFont = "'Inter', 'Space Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif";
  const serifFont = "Georgia, 'Times New Roman', serif";
  const monoFont = "ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace";

  const signatories = normalizeSignatories(template.signatories);
  const effectiveSignatories: CertificateSignatory[] =
    signatories.length > 0
      ? signatories
      : [
          {
            name: 'Director, ESG Advisory & Academy',
            title: 'TSL Sustainability Ltd',
            signing_mode: 'manual',
          },
          {
            name: 'Lead Technical Faculty',
            title: 'ISSB & IFRS S1/S2 Practice',
            signing_mode: 'manual',
          },
        ];

  const verifyUrl =
    data.verify_url ||
    `https://tslsustainability.com/verify/${encodeURIComponent(data.certificate_code)}`;

  // Preload all visual assets concurrently before painting
  const [logoImg, partnerImg, bgImg, qrDataUrl, ...sigImgs] = await Promise.all([
    loadSafeImage(logoSrc),
    loadSafeImage(template.partner_logo_url),
    loadSafeImage(template.background_image_url),
    showQr && data.certificate_code
      ? QRCode.toDataURL(verifyUrl, {
          width: 600,
          margin: 1,
          errorCorrectionLevel: 'H',
          color: { dark: '#022c22', light: '#ffffff' },
        }).catch(() => '')
      : Promise.resolve(''),
    ...effectiveSignatories.map((sig) =>
      enableDigitalSigs && sig.signing_mode === 'digital' && sig.signature_url
        ? loadSafeImage(sig.signature_url)
        : Promise.resolve(null)
    ),
  ]);
  const qrImg = qrDataUrl ? await loadSafeImage(qrDataUrl) : null;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas 2D context is unavailable for certificate rendering.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Base white institutional sheet
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Optional subtle background texture with translucent white veil
  if (bgImg) {
    ctx.save();
    drawImageCover(ctx, bgImg, 0, 0, W, H);
    const veil = ctx.createLinearGradient(0, 0, 0, H);
    veil.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    veil.addColorStop(1, 'rgba(255, 255, 255, 0.94)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 2. Left Vertical Heraldry Rail (Modern Executive Preset)
  const railW = isModern ? Math.round(W * 0.065) : 0;
  if (isModern) {
    ctx.save();
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, railW, H);

    // Top & bottom gold accent pills
    const pillW = Math.max(8, Math.round(6 * U));
    const pillH = Math.round(48 * U);
    const pillX = (railW - pillW) / 2;
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, pillX, Math.round(28 * U), pillW, pillH, pillW / 2);
    ctx.fill();
    drawRoundedRect(ctx, pillX, H - Math.round(28 * U) - pillH, pillW, pillH, pillW / 2);
    ctx.fill();

    // Vertical rail brand inscription
    ctx.save();
    ctx.translate(railW / 2, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = `700 ${Math.round(10.5 * U)}px ${sansFont}`;
    ctx.textBaseline = 'middle';
    drawSpacedText(ctx, 'TSL ACADEMY · ACCRA', 0, 0, 3.2 * U, 'center');
    ctx.restore();
    ctx.restore();
  }

  // Inner workspace coordinates
  const contentBoxX = railW;
  const contentBoxW = W - railW;
  const padX = Math.round(contentBoxW * (orientation === 'portrait' ? 0.058 : 0.048));
  const padY = Math.round(H * (orientation === 'portrait' ? 0.052 : 0.055));

  // 3. Engraved Outer & Inner Institutional Borders (non-Modern presets)
  if (showBorder && !isModern) {
    const outerInsetX = Math.round(contentBoxW * 0.024);
    const outerInsetY = Math.round(H * 0.026);
    ctx.save();
    ctx.strokeStyle = isGoldSummit ? accent : primary;
    ctx.lineWidth = isMinimal ? Math.max(3, Math.round(1.2 * U)) : Math.max(7, Math.round(2.6 * U));
    drawRoundedRect(
      ctx,
      contentBoxX + outerInsetX,
      outerInsetY,
      contentBoxW - outerInsetX * 2,
      H - outerInsetY * 2,
      Math.round(4 * U)
    );
    ctx.stroke();

    if (!isMinimal) {
      const innerInsetX = Math.round(contentBoxW * 0.034);
      const innerInsetY = Math.round(H * 0.038);
      ctx.strokeStyle = withAlpha(isGoldSummit ? primary : accent, 0.78);
      ctx.lineWidth = Math.max(3, Math.round(1.1 * U));
      ctx.strokeRect(
        contentBoxX + innerInsetX,
        innerInsetY,
        contentBoxW - innerInsetX * 2,
        H - innerInsetY * 2
      );
    }
    ctx.restore();
  }

  const innerLeft = contentBoxX + padX;
  const innerRight = contentBoxX + contentBoxW - padX;
  const innerWidth = innerRight - innerLeft;

  // 4. Header Band (Logo, Org Name, Registry Subline, Optional Partner Logo, CPD Hours Pill)
  let headerTop = padY;
  const headerH = Math.round(isGoldSummit ? (orientation === 'portrait' ? 92 * U : 80 * U) : 68 * U);
  if (isGoldSummit) {
    ctx.save();
    ctx.fillStyle = primary;
    drawRoundedRect(ctx, innerLeft, headerTop, innerWidth, headerH, Math.round(10 * U));
    ctx.fill();
    ctx.restore();
  }

  const headerPadX = isGoldSummit ? Math.round(24 * U) : Math.round(8 * U);
  const headerCenterY = headerTop + headerH / 2;

  // Circular TSL Logo Badge
  const logoSize = Math.round(orientation === 'portrait' ? 60 * U : 54 * U);
  const logoX = innerLeft + headerPadX;
  const logoY = headerCenterY - logoSize / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = Math.max(2, Math.round(1 * U));
  ctx.stroke();
  ctx.clip();
  if (logoImg) {
    const padLogo = Math.round(logoSize * 0.1);
    drawImageContain(
      ctx,
      logoImg,
      logoX + padLogo,
      logoY + padLogo,
      logoSize - padLogo * 2,
      logoSize - padLogo * 2
    );
  } else {
    ctx.fillStyle = primary;
    ctx.font = `800 ${Math.round(logoSize * 0.36)}px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TSL', logoX + logoSize / 2, logoY + logoSize / 2);
  }
  ctx.restore();

  // Org Title + Registry Subline
  const textStartX = logoX + logoSize + Math.round(14 * U);
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isGoldSummit ? '#FFFFFF' : primary;
  ctx.font = `800 ${Math.round(14.5 * U)}px ${sansFont}`;
  drawSpacedText(ctx, orgName.toUpperCase(), textStartX, headerCenterY - Math.round(10 * U), 1.6 * U, 'left');

  ctx.fillStyle = isGoldSummit ? '#FDE68A' : '#475569';
  ctx.font = `600 ${Math.round(9.5 * U)}px ${sansFont}`;
  drawSpacedText(
    ctx,
    'ISSB & ESG EXECUTIVE TRAINING REGISTRY · ACCRA, GHANA',
    textStartX,
    headerCenterY + Math.round(11 * U),
    1.1 * U,
    'left'
  );
  ctx.restore();

  // Right Side of Header: CPD Pill + Optional Partner Logo
  let rightCursorX = innerRight - headerPadX;
  const cpdLabel = (data.cpd_credits || template.cpd_hours_label || '').trim();
  if (cpdLabel) {
    ctx.save();
    const pillFontSize = Math.round(9.8 * U);
    ctx.font = `700 ${pillFontSize}px ${sansFont}`;
    const labelUpper = cpdLabel.toUpperCase();
    const textW = ctx.measureText(labelUpper).width + labelUpper.length * (0.9 * U);
    const pillPadX = Math.round(14 * U);
    const pillH = Math.round(28 * U);
    const pillW = textW + pillPadX * 2;
    const pillX = rightCursorX - pillW;
    const pillY = headerCenterY - pillH / 2;

    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.strokeStyle = isGoldSummit ? '#FDE68A' : accent;
    ctx.lineWidth = Math.max(2, Math.round(1.2 * U));
    ctx.stroke();

    ctx.fillStyle = isGoldSummit ? '#FEF3C7' : primary;
    ctx.textBaseline = 'middle';
    drawSpacedText(ctx, labelUpper, pillX + pillW / 2, headerCenterY + Math.round(0.5 * U), 0.9 * U, 'center');
    ctx.restore();
    rightCursorX = pillX - Math.round(14 * U);
  }

  if (partnerImg) {
    const pBoxH = Math.round(42 * U);
    const pBoxW = Math.round(108 * U);
    const pBoxX = rightCursorX - pBoxW;
    const pBoxY = headerCenterY - pBoxH / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    drawRoundedRect(ctx, pBoxX, pBoxY, pBoxW, pBoxH, Math.round(6 * U));
    ctx.fill();
    drawImageContain(ctx, partnerImg, pBoxX + 6 * U, pBoxY + 4 * U, pBoxW - 12 * U, pBoxH - 8 * U);
    ctx.restore();
  }

  // 5. Footer Zone Coordinates (reserved at bottom so center award body always balances vertically)
  const footerNoteText = (template.footer_note || '').trim();
  const footerNoteH = footerNoteText ? Math.round(22 * U) : 0;
  const footerZoneH = Math.round(orientation === 'portrait' ? 148 * U : 122 * U);
  const footerBottom = H - padY - footerNoteH;
  const footerTop = footerBottom - footerZoneH;

  // Footer top hairline rule
  ctx.save();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.9)';
  ctx.lineWidth = Math.max(2, Math.round(1 * U));
  ctx.beginPath();
  ctx.moveTo(innerLeft, footerTop);
  ctx.lineTo(innerRight, footerTop);
  ctx.stroke();
  ctx.restore();

  // 6. Center Award Body (vertically centered between header and footer)
  const bodyTop = headerTop + headerH + Math.round(16 * U);
  const bodyBottom = footerTop - Math.round(16 * U);
  const bodyAvailH = bodyBottom - bodyTop;
  const anchorX = isModern ? innerLeft + Math.round(8 * U) : innerLeft + innerWidth / 2;
  const textAlign: 'left' | 'center' = isModern ? 'left' : 'center';

  const titleText = template.title_text?.trim() || 'Certificate of Completion';
  const subtitleText = template.subtitle_text?.trim() || 'This official credential is awarded to';
  const bodyText = renderCertificateBody(template.body_template, data);
  const issueDateFormatted = formatDate(data.issue_date);
  const completionDateFormatted = data.completion_date ? formatDate(data.completion_date) : null;
  const dateLine = completionDateFormatted
    ? `Completed ${completionDateFormatted} · Issued ${issueDateFormatted}`
    : `Issued ${issueDateFormatted}`;

  const titleFontFamily = isSerifTitle ? serifFont : sansFont;

  // Compute dynamic font sizes & wrapped lines to center the entire block harmoniously
  const eyebrowSize = Math.round(10.8 * U);
  const titleSize = fitSingleLineFontSize(
    ctx,
    titleText,
    innerWidth * 0.92,
    Math.round(orientation === 'portrait' ? 42 * U : 39 * U),
    Math.round(24 * U),
    (s) => `700 ${s}px ${titleFontFamily}`
  );
  const subtitleSize = Math.round(12.2 * U);
  const recipientSize = fitSingleLineFontSize(
    ctx,
    data.recipient_name,
    innerWidth * 0.84,
    Math.round(orientation === 'portrait' ? 38 * U : 35 * U),
    Math.round(22 * U),
    (s) => `800 ${s}px ${titleFontFamily}`
  );
  const orgSize = Math.round(13.2 * U);
  const bodySize = Math.round(12.8 * U);
  const programSize = Math.round(18.5 * U);
  const dateSize = Math.round(11.2 * U);

  ctx.font = `400 ${bodySize}px ${sansFont}`;
  const bodyMaxW = innerWidth * (isModern ? 0.9 : 0.8);
  const bodyLines = wrapTextLines(ctx, bodyText, bodyMaxW, 4);

  ctx.font = `700 ${programSize}px ${sansFont}`;
  const programLines = wrapTextLines(ctx, data.program_title, innerWidth * 0.86, 2);

  // Measure total height of center stack
  const gapEyebrow = Math.round(14 * U);
  const gapTitle = Math.round(20 * U);
  const gapSubtitle = Math.round(18 * U);
  const underlinePad = Math.round(10 * U);
  const gapOrg = data.organization ? Math.round(14 * U) + orgSize : 0;
  const bodyLineH = Math.round(bodySize * 1.52);
  const programLineH = Math.round(programSize * 1.32);

  const stackH =
    eyebrowSize +
    gapEyebrow +
    titleSize +
    gapTitle +
    subtitleSize +
    gapSubtitle +
    recipientSize +
    underlinePad +
    gapOrg +
    Math.round(20 * U) +
    bodyLines.length * bodyLineH +
    Math.round(18 * U) +
    programLines.length * programLineH +
    Math.round(14 * U) +
    dateSize;

  let curY = bodyTop + Math.max(0, (bodyAvailH - stackH) / 2);

  ctx.save();
  ctx.textBaseline = 'top';

  // Eyebrow
  ctx.fillStyle = secondary;
  ctx.font = `700 ${eyebrowSize}px ${sansFont}`;
  drawSpacedText(ctx, 'OFFICIAL INSTITUTIONAL CREDENTIAL', anchorX, curY, 2.8 * U, textAlign);
  curY += eyebrowSize + gapEyebrow;

  // Main Title
  ctx.fillStyle = primary;
  ctx.font = `700 ${titleSize}px ${titleFontFamily}`;
  ctx.textAlign = textAlign;
  ctx.fillText(titleText, anchorX, curY);
  curY += titleSize + gapTitle;

  // Subtitle
  ctx.fillStyle = '#475569';
  ctx.font = `500 ${subtitleSize}px ${sansFont}`;
  ctx.textAlign = textAlign;
  ctx.fillText(subtitleText, anchorX, curY);
  curY += subtitleSize + gapSubtitle;

  // Recipient Name + Accent Rule
  ctx.fillStyle = '#020617';
  ctx.font = `800 ${recipientSize}px ${titleFontFamily}`;
  ctx.textAlign = textAlign;
  const recipientWidth = ctx.measureText(data.recipient_name).width;
  ctx.fillText(data.recipient_name, anchorX, curY);
  curY += recipientSize + underlinePad;

  const rulePad = Math.round(32 * U);
  const ruleW = Math.min(innerWidth * 0.85, recipientWidth + (isModern ? rulePad : rulePad * 2));
  const ruleStartX = isModern ? anchorX : anchorX - ruleW / 2;
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(4, Math.round(2.2 * U));
  ctx.beginPath();
  ctx.moveTo(ruleStartX, curY);
  ctx.lineTo(ruleStartX + ruleW, curY);
  ctx.stroke();

  // Organization
  if (data.organization) {
    curY += Math.round(14 * U);
    ctx.fillStyle = '#334155';
    ctx.font = `600 ${orgSize}px ${sansFont}`;
    ctx.textAlign = textAlign;
    ctx.fillText(data.organization, anchorX, curY);
    curY += orgSize;
  }

  // Body Narrative
  curY += Math.round(20 * U);
  ctx.fillStyle = '#334155';
  ctx.font = `400 ${bodySize}px ${sansFont}`;
  ctx.textAlign = textAlign;
  for (const line of bodyLines) {
    ctx.fillText(line, anchorX, curY);
    curY += bodyLineH;
  }

  // Programme Title
  curY += Math.round(14 * U);
  ctx.fillStyle = primary;
  ctx.font = `700 ${programSize}px ${sansFont}`;
  ctx.textAlign = textAlign;
  for (const line of programLines) {
    ctx.fillText(line, anchorX, curY);
    curY += programLineH;
  }

  // Completion & Issue Date
  curY += Math.round(12 * U);
  ctx.fillStyle = '#475569';
  ctx.font = `500 ${dateSize}px ${sansFont}`;
  ctx.textAlign = textAlign;
  ctx.fillText(dateLine, anchorX, curY);
  ctx.restore();

  // 7. Footer Right: Embossed Circular Seal + Crisp 300 DPI Verification QR
  const sealSize = showSeal ? Math.round(orientation === 'portrait' ? 88 * U : 80 * U) : 0;
  const qrBoxSize = showQr ? Math.round(orientation === 'portrait' ? 82 * U : 74 * U) : 0;
  const badgeGap = showSeal && showQr ? Math.round(16 * U) : 0;
  const qrCaptionExtra = showQr ? Math.round(22 * U) : 0;
  const rightBadgesW = sealSize + qrBoxSize + badgeGap + (showQr ? Math.round(12 * U) : 0);

  let badgeCursorRight = innerRight;
  const footerContentBottom = footerBottom - Math.round(6 * U);

  // Verification QR Block
  if (showQr) {
    const qrColW = Math.max(qrBoxSize, Math.round(92 * U));
    const qrColCenterX = badgeCursorRight - qrColW / 2;
    const qrY = footerContentBottom - qrCaptionExtra - qrBoxSize;
    const qrX = qrColCenterX - qrBoxSize / 2;

    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(2, Math.round(1 * U));
    drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, Math.round(4 * U));
    ctx.fill();
    ctx.stroke();

    if (qrImg) {
      const qrPad = Math.round(3 * U);
      ctx.drawImage(qrImg, qrX + qrPad, qrY + qrPad, qrBoxSize - qrPad * 2, qrBoxSize - qrPad * 2);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#1E293B';
    ctx.font = `700 ${Math.round(8.2 * U)}px ${monoFont}`;
    ctx.fillText(data.certificate_code, qrColCenterX, qrY + qrBoxSize + Math.round(4 * U));

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${Math.round(7.4 * U)}px ${sansFont}`;
    ctx.fillText('tslsustainability.com/verify', qrColCenterX, qrY + qrBoxSize + Math.round(14 * U));
    ctx.restore();

    badgeCursorRight -= qrColW + badgeGap;
  }

  // Embossed Circular Seal
  if (showSeal) {
    const sealR = sealSize / 2;
    const sealCx = badgeCursorRight - sealR;
    const sealCy = footerContentBottom - sealR - Math.round(4 * U);
    const sealText = (template.seal_text?.trim() || 'OFFICIAL REGISTRY SEAL').toUpperCase();

    ctx.save();
    // Soft warm parchment tint
    ctx.beginPath();
    ctx.arc(sealCx, sealCy, sealR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 251, 235, 0.72)';
    ctx.fill();

    // Dashed outer gold ring
    ctx.setLineDash([Math.round(5 * U), Math.round(3.5 * U)]);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(4, Math.round(2 * U));
    ctx.stroke();

    // Solid inner primary ring
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(sealCx, sealCy, sealR - Math.round(6 * U), 0, Math.PI * 2);
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(2, Math.round(1.1 * U));
    ctx.stroke();

    // Seal wrapped label + TSL ACADEMY footer
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sealFont = Math.round(7.6 * U);
    ctx.font = `800 ${sealFont}px ${sansFont}`;
    const sealLines = wrapTextLines(ctx, sealText, sealSize * 0.72, 3);
    const sealLineH = Math.round(sealFont * 1.25);
    const totalSealTextH = sealLines.length * sealLineH + Math.round(10 * U);
    let sy = sealCy - totalSealTextH / 2 + sealLineH / 2;
    ctx.fillStyle = accent;
    for (const line of sealLines) {
      ctx.fillText(line, sealCx, sy);
      sy += sealLineH;
    }
    ctx.fillStyle = '#334155';
    ctx.font = `700 ${Math.round(7.2 * U)}px ${sansFont}`;
    ctx.fillText('TSL ACADEMY', sealCx, sy + Math.round(2 * U));
    ctx.restore();
  }

  // 8. Footer Left: 1–3 Signatories (Digital Uploaded Signatures OR Clean Wet-Ink Space)
  const sigAreaRight = innerRight - rightBadgesW - Math.round(24 * U);
  const sigAreaW = Math.max(Math.round(260 * U), sigAreaRight - innerLeft);
  const sigCount = effectiveSignatories.length;
  const sigGap = Math.round(26 * U);
  const maxSingleW = sigCount === 1 ? Math.min(sigAreaW, Math.round(290 * U)) : sigAreaW;
  const sigStartX =
    sigCount === 1 && !isModern ? innerLeft + (sigAreaW - maxSingleW) / 2 : innerLeft;
  const colW = (maxSingleW - sigGap * (sigCount - 1)) / sigCount;

  const sigRuleY = footerContentBottom - Math.round(42 * U);
  const sigImgBoxH = Math.round(48 * U);
  const sigImgBoxY = sigRuleY - sigImgBoxH - Math.round(4 * U);

  effectiveSignatories.forEach((sig, idx) => {
    const colX = sigStartX + idx * (colW + sigGap);
    const colAnchorX = isModern ? colX : colX + colW / 2;
    const colAlign: 'left' | 'center' = isModern ? 'left' : 'center';
    const sigImg = sigImgs[idx];

    if (sigImg && enableDigitalSigs && sig.signing_mode === 'digital') {
      ctx.save();
      drawImageContain(
        ctx,
        sigImg,
        colX + Math.round(8 * U),
        sigImgBoxY,
        colW - Math.round(16 * U),
        sigImgBoxH,
        'bottom'
      );
      ctx.restore();
    }

    // Crisp horizontal signature line
    ctx.save();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(2, Math.round(1.1 * U));
    ctx.beginPath();
    ctx.moveTo(colX, sigRuleY);
    ctx.lineTo(colX + colW, sigRuleY);
    ctx.stroke();

    ctx.textAlign = colAlign;
    ctx.textBaseline = 'top';

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 ${Math.round(11.4 * U)}px ${sansFont}`;
    ctx.fillText(sig.name, colAnchorX, sigRuleY + Math.round(6 * U), colW);

    ctx.fillStyle = '#475569';
    ctx.font = `500 ${Math.round(9.8 * U)}px ${sansFont}`;
    ctx.fillText(sig.title, colAnchorX, sigRuleY + Math.round(21 * U), colW);

    if (sig.organization) {
      ctx.fillStyle = '#64748B';
      ctx.font = `400 ${Math.round(8.8 * U)}px ${sansFont}`;
      ctx.fillText(sig.organization, colAnchorX, sigRuleY + Math.round(34 * U), colW);
    }
    ctx.restore();
  });

  // 9. Optional Footer Registry Note (positioned cleanly inside the inner border)
  if (footerNoteText) {
    ctx.save();
    ctx.fillStyle = '#64748B';
    ctx.font = `400 ${Math.round(8.4 * U)}px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const noteBaselineY = H - Math.round(H * (orientation === 'portrait' ? 0.043 : 0.045));
    ctx.fillText(footerNoteText, innerLeft + innerWidth / 2, noteBaselineY, innerWidth);
    ctx.restore();
  }

  return { canvas, orientation, width: W, height: H };
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'TSL-Certificate'
  );
}

async function canvasTo300DpiPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode certificate PNG image.'));
      },
      'image/png',
      1.0
    );
  });
  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const stampedBytes = injectPngDpi(rawBytes, 300);
  return new Blob([stampedBytes as unknown as BlobPart], { type: 'image/png' });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Option 1: Print Certificate — 100% pixel-identical to the live preview at 300 DPI.
 * Renders a top-level print portal directly under `document.body` (bypassing `.no-print`
 * wrappers, scroll containers, and browser background-graphics print settings).
 */
export async function printCertificateExact(
  template: CertificateTemplateConfig,
  data: CertificateData,
  options: CertificateExportOptions = {}
): Promise<void> {
  const { canvas, orientation } = await renderCertificateTo300DpiCanvas(template, data, options);
  const dataUrl = canvas.toDataURL('image/png', 1.0);

  const dims = orientation === 'portrait' ? A4_300DPI_PORTRAIT : A4_300DPI_LANDSCAPE;
  // Sub-millimeter tolerance (0.4mm) prevents Chrome Blink's 96-DPI float rounding from spawning a blank 2nd page
  const safeW = `${(dims.mmWidth - 0.4).toFixed(1)}mm`;
  const safeH = `${(dims.mmHeight - 0.4).toFixed(1)}mm`;
  const portalId = 'tsl-cert-exact-print-portal';
  const styleId = 'tsl-cert-exact-print-style';

  document.getElementById(portalId)?.remove();
  document.getElementById(styleId)?.remove();

  const portal = document.createElement('div');
  portal.id = portalId;
  portal.setAttribute('aria-hidden', 'true');

  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = `${data.recipient_name} — ${data.certificate_code}`;
  img.style.width = safeW;
  img.style.height = safeH;
  img.style.display = 'block';
  img.style.objectFit = 'contain';
  portal.appendChild(img);

  await new Promise<void>((resolve) => {
    if (img.complete) {
      resolve();
      return;
    }
    img.onload = () => resolve();
    img.onerror = () => resolve();
  });

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    #${portalId} {
      display: none;
    }
    @media print {
      @page {
        size: A4 ${orientation};
        margin: 0;
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        width: ${safeW} !important;
        height: ${safeH} !important;
        max-height: ${safeH} !important;
        overflow: hidden !important;
        background: #FFFFFF !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body > *:not(#${portalId}) {
        display: none !important;
      }
      #${portalId} {
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        width: ${safeW} !important;
        height: ${safeH} !important;
        max-height: ${safeH} !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow: hidden !important;
        background: #FFFFFF !important;
        page-break-before: avoid !important;
        page-break-after: avoid !important;
        break-inside: avoid !important;
      }
      #${portalId} img {
        display: block !important;
        width: ${safeW} !important;
        height: ${safeH} !important;
        max-width: 100% !important;
        max-height: 100% !important;
        object-fit: contain !important;
      }
    }
  `;

  document.head.appendChild(style);
  document.body.appendChild(portal);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    portal.remove();
    style.remove();
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  window.setTimeout(() => {
    window.print();
  }, 50);
  // Fallback cleanup in case browser does not fire afterprint
  window.setTimeout(cleanup, 60_000);
}

/**
 * Option 2: Automatic High-Resolution PDF Download (exact 300 DPI A4 sheet embedded in jsPDF).
 */
export async function downloadCertificatePdf(
  template: CertificateTemplateConfig,
  data: CertificateData,
  options: CertificateExportOptions = {}
): Promise<string> {
  const { canvas, orientation } = await renderCertificateTo300DpiCanvas(template, data, options);
  const dims = orientation === 'portrait' ? A4_300DPI_PORTRAIT : A4_300DPI_LANDSCAPE;
  const dataUrl = canvas.toDataURL('image/png', 1.0);

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  doc.addImage(dataUrl, 'PNG', 0, 0, dims.mmWidth, dims.mmHeight, undefined, 'FAST');

  const filename = `${sanitizeFilename(
    options.filenameBase || `TSL-Certificate-${data.certificate_code}`
  )}.pdf`;
  doc.save(filename);
  return filename;
}

/**
 * Option 3: Automatic HD 300 DPI PNG Image Download (3508x2480 landscape or 2480x3508 portrait
 * with embedded PNG `pHYs` 300 DPI metadata chunk).
 */
export async function downloadCertificateImage300Dpi(
  template: CertificateTemplateConfig,
  data: CertificateData,
  options: CertificateExportOptions = {}
): Promise<{ filename: string; width: number; height: number; dpi: number }> {
  const { canvas, width, height } = await renderCertificateTo300DpiCanvas(template, data, options);
  const blob = await canvasTo300DpiPngBlob(canvas);
  const filename = `${sanitizeFilename(
    options.filenameBase || `TSL-Certificate-${data.certificate_code}`
  )}-300dpi.png`;
  triggerBlobDownload(blob, filename);
  return { filename, width, height, dpi: 300 };
}

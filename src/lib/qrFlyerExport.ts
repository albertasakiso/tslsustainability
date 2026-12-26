/**
 * TSL Sustainability & TSL Academy — 300 DPI Print-Ready Flyer QR PNG Engine
 *
 * Generates integer-aligned ISO 18004 Level-H QR codes (with optional centered
 * TSL emblem safely inside the 30% error-correction budget), transparent & white
 * safe-zone 1200x1200 PNGs, and 1200x1500 publication-grade shareable flyer cards,
 * all stamped with exact 300 DPI `pHYs` print metadata.
 */

import QRCode from 'qrcode';
import { injectPngDpi } from './certificateExport';
import { sanitizeTrustedStorageUrl } from './documentBranding';
import { TSL_DEFAULT_LOGO_URL } from './mediaDefaults';

export type QrColorPreset = 'forest' | 'black' | 'teal';

export const QR_COLOR_PRESET_HEX: Record<QrColorPreset, string> = {
  forest: '#022C22',
  black: '#000000',
  teal: '#0C6460',
};

export interface QrFlyerExportConfig {
  url: string;
  title: string;
  subtitle?: string | null;
  dateLine?: string | null;
  locationLine?: string | null;
  ctaLabel?: string;
  expiryNote?: string | null;
  shortUrlDisplay?: string;
  orgName?: string;
  orgLogoUrl?: string | null;
  includeCenterLogo?: boolean;
  colorPreset?: QrColorPreset;
  filenameBase?: string;
}

export interface QrPngDownloadResult {
  filename: string;
  width: number;
  height: number;
  dpi: number;
}

const SANS_FONT = "'Inter', 'Space Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif";
const MONO_FONT = "ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace";

function sanitizeFilenameBase(raw: string | undefined, fallback: string): string {
  const clean = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return clean || fallback;
}

/**
 * Loads a trusted Storage or same-origin logo via CORS-safe fetch -> Blob -> ObjectURL
 * so the 2D canvas is never tainted prior to `toBlob()` / `toDataURL()`.
 */
async function loadTrustedLogoImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  const safeUrl = sanitizeTrustedStorageUrl(url) || TSL_DEFAULT_LOGO_URL;
  if (!safeUrl) return null;

  const decode = (src: string, crossOrigin?: 'anonymous' | null) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = crossOrigin;
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image decode failed'));
      img.src = src;
    });

  try {
    const res = await fetch(safeUrl, { mode: 'cors', credentials: 'omit' });
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      try {
        return await decode(objUrl);
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }
  } catch {
    // Fall through to anonymous CORS decode
  }

  try {
    return await decode(safeUrl, 'anonymous');
  } catch {
    return null;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): void {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        let clipped = rest;
        while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        lines.push(clipped === rest ? rest : `${clipped}…`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawCenterCrest(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  diameter: number,
  darkColor: string,
  logoImg: HTMLImageElement | null
): void {
  const radius = diameter / 2;
  ctx.save();
  // Clean solid white circular halo separates logo from surrounding QR modules
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = Math.max(2, Math.round(diameter * 0.04));
  ctx.strokeStyle = darkColor;
  ctx.stroke();

  const innerRadius = radius - Math.max(4, Math.round(diameter * 0.09));
  ctx.beginPath();
  ctx.arc(centerX, centerY, innerRadius, 0, Math.PI * 2);
  ctx.clip();

  if (logoImg) {
    const pad = Math.round(innerRadius * 0.14);
    drawImageContain(
      ctx,
      logoImg,
      centerX - innerRadius + pad,
      centerY - innerRadius + pad,
      (innerRadius - pad) * 2,
      (innerRadius - pad) * 2
    );
  } else {
    ctx.fillStyle = darkColor;
    ctx.font = `800 ${Math.round(diameter * 0.28)}px ${SANS_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TSL', centerX, centerY + 1);
  }
  ctx.restore();
}

/**
 * Renders an exact integer-aligned ISO 18004 Level-H QR matrix with a strict
 * 4-module quiet zone onto a target rectangular region of a 2D canvas.
 */
function paintQrMatrix(
  ctx: CanvasRenderingContext2D,
  url: string,
  boxX: number,
  boxY: number,
  boxSize: number,
  options: {
    colorPreset: QrColorPreset;
    transparent: boolean;
    includeCenterLogo: boolean;
    logoImg: HTMLImageElement | null;
  }
): void {
  const qr = QRCode.create(url.trim() || 'https://tslsustainability.com', {
    errorCorrectionLevel: 'H',
  });
  const moduleCount = qr.modules.size;
  const quietModules = 4;
  const totalModules = moduleCount + quietModules * 2;

  // Use integer module sizing centered precisely inside boxSize for crisp non-blurry print edges
  const cellPx = Math.max(1, Math.floor(boxSize / totalModules));
  const renderedSize = cellPx * totalModules;
  const offsetX = Math.round(boxX + (boxSize - renderedSize) / 2);
  const offsetY = Math.round(boxY + (boxSize - renderedSize) / 2);

  if (!options.transparent) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(boxX, boxY, boxSize, boxSize);
  }

  const darkColor = QR_COLOR_PRESET_HEX[options.colorPreset] ?? QR_COLOR_PRESET_HEX.forest;
  const matrixOriginX = offsetX + quietModules * cellPx;
  const matrixOriginY = offsetY + quietModules * cellPx;
  const matrixPx = moduleCount * cellPx;
  const centerX = matrixOriginX + matrixPx / 2;
  const centerY = matrixOriginY + matrixPx / 2;

  // Safe center knockout (~19.5% of matrix width -> < 4% area, well within Level-H 30% ECC)
  const logoDiameter = options.includeCenterLogo ? Math.round(matrixPx * 0.2) : 0;
  const knockoutRadius = logoDiameter > 0 ? logoDiameter / 2 + cellPx * 0.85 : 0;

  ctx.fillStyle = darkColor;
  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.modules.get(row, col)) continue;
      const mx = matrixOriginX + col * cellPx;
      const my = matrixOriginY + row * cellPx;
      if (knockoutRadius > 0) {
        const dx = mx + cellPx / 2 - centerX;
        const dy = my + cellPx / 2 - centerY;
        if (Math.hypot(dx, dy) < knockoutRadius) continue;
      }
      ctx.fillRect(mx, my, cellPx, cellPx);
    }
  }

  if (options.includeCenterLogo && logoDiameter > 0) {
    drawCenterCrest(ctx, centerX, centerY, logoDiameter, darkColor, options.logoImg);
  }
}

async function canvasTo300DpiPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode QR PNG image.'))),
      'image/png'
    );
  });
  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const stampedBytes = injectPngDpi(rawBytes, 300);
  const copyBuffer = new ArrayBuffer(stampedBytes.byteLength);
  new Uint8Array(copyBuffer).set(stampedBytes);
  return new Blob([copyBuffer], { type: 'image/png' });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Generates a crisp high-ECC QR PNG data URL for live preview in Admin studios.
 */
export async function generateQrPreviewDataUrl(
  config: Pick<QrFlyerExportConfig, 'url' | 'orgLogoUrl' | 'includeCenterLogo' | 'colorPreset'> & {
    transparent?: boolean;
    sizePx?: number;
  }
): Promise<string> {
  const sizePx = Math.max(240, Math.min(2000, Math.round(config.sizePx ?? 560)));
  const includeCenterLogo = config.includeCenterLogo !== false;
  const colorPreset: QrColorPreset = config.colorPreset ?? 'forest';
  const transparent = Boolean(config.transparent);

  const logoImg = includeCenterLogo ? await loadTrustedLogoImage(config.orgLogoUrl) : null;

  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas is unavailable for QR preview rendering.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  paintQrMatrix(ctx, config.url, 0, 0, sizePx, {
    colorPreset,
    transparent,
    includeCenterLogo,
    logoImg,
  });

  return canvas.toDataURL('image/png');
}

/**
 * Generates and downloads a 300 DPI print-ready square QR PNG (`1200×1200 px` default),
 * either with a fully transparent background (`transparent: true`) or a crisp white
 * rounded safe-zone frame (`transparent: false`).
 */
export async function downloadQrCleanPng(
  config: QrFlyerExportConfig,
  options: { transparent?: boolean; sizePx?: number } = {}
): Promise<QrPngDownloadResult> {
  const sizePx = Math.max(600, Math.min(2400, Math.round(options.sizePx ?? 1200)));
  const transparent = Boolean(options.transparent);
  const includeCenterLogo = config.includeCenterLogo !== false;
  const colorPreset: QrColorPreset = config.colorPreset ?? 'forest';

  const logoImg = includeCenterLogo ? await loadTrustedLogoImage(config.orgLogoUrl) : null;

  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas is unavailable for QR export.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (transparent) {
    ctx.clearRect(0, 0, sizePx, sizePx);
    paintQrMatrix(ctx, config.url, 0, 0, sizePx, {
      colorPreset,
      transparent: true,
      includeCenterLogo,
      logoImg,
    });
  } else {
    // Crisp white rounded safe-zone square with subtle institutional border
    const borderRadius = Math.round(sizePx * 0.045);
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, 0, 0, sizePx, sizePx, borderRadius);
    ctx.fill();

    const inset = Math.round(sizePx * 0.025);
    paintQrMatrix(ctx, config.url, inset, inset, sizePx - inset * 2, {
      colorPreset,
      transparent: false,
      includeCenterLogo,
      logoImg,
    });

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(2, Math.round(sizePx * 0.004));
    drawRoundedRectPath(
      ctx,
      ctx.lineWidth / 2,
      ctx.lineWidth / 2,
      sizePx - ctx.lineWidth,
      sizePx - ctx.lineWidth,
      borderRadius
    );
    ctx.stroke();
  }

  const blob = await canvasTo300DpiPngBlob(canvas);
  const base = sanitizeFilenameBase(config.filenameBase || config.title, 'tsl-registration');
  const filename = transparent
    ? `${base}-qr-transparent-300dpi.png`
    : `${base}-qr-300dpi.png`;

  triggerBlobDownload(blob, filename);
  return { filename, width: sizePx, height: sizePx, dpi: 300 };
}

/**
 * Generates and downloads a publication-grade `1200×1500 px` (300 DPI) shareable
 * institutional flyer card PNG featuring TSL header branding, wrapped title, dates &
 * venue, framed high-ECC QR code, bold CTA pill, short URL, and validity notice.
 */
export async function downloadQrBrandedCardPng(
  config: QrFlyerExportConfig
): Promise<QrPngDownloadResult> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts
    }
  }

  const W = 1200;
  const H = 1500;
  const includeCenterLogo = config.includeCenterLogo !== false;
  const colorPreset: QrColorPreset = config.colorPreset ?? 'forest';
  const orgName = (config.orgName || 'TSL Sustainability & TSL Academy').trim();
  const ctaLabel = (config.ctaLabel || 'SCAN TO REGISTER').trim().toUpperCase();
  const shortDisplay = (
    config.shortUrlDisplay ||
    config.url.replace(/^https?:\/\/(www\.)?/i, '')
  ).trim();

  const logoImg = await loadTrustedLogoImage(config.orgLogoUrl);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas is unavailable for branded flyer card export.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. White institutional card backdrop
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Subtle inset perimeter frame
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 4;
  drawRoundedRectPath(ctx, 18, 18, W - 36, H - 36, 36);
  ctx.stroke();

  // Clip interior to rounded frame
  ctx.save();
  drawRoundedRectPath(ctx, 20, 20, W - 40, H - 40, 34);
  ctx.clip();

  // 2. Deep Forest Top Institutional Header Band
  const headerH = 192;
  ctx.fillStyle = '#024526';
  ctx.fillRect(20, 20, W - 40, headerH);

  // Gold accent hairline directly below header
  ctx.fillStyle = '#B45309';
  ctx.fillRect(20, 20 + headerH, W - 40, 8);

  // Circular TSL Emblem inside header
  const emblemD = 104;
  const emblemX = 76;
  const emblemY = 20 + Math.round((headerH - emblemD) / 2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(emblemX + emblemD / 2, emblemY + emblemD / 2, emblemD / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#D97706';
  ctx.stroke();
  ctx.clip();
  if (logoImg) {
    drawImageContain(ctx, logoImg, emblemX + 10, emblemY + 10, emblemD - 20, emblemD - 20);
  } else {
    ctx.fillStyle = '#024526';
    ctx.font = `800 32px ${SANS_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TSL', emblemX + emblemD / 2, emblemY + emblemD / 2);
  }
  ctx.restore();

  // Org name & subline in header
  const textLeftX = emblemX + emblemD + 28;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${SANS_FONT}`;
  const headerTitleLines = wrapLines(ctx, orgName.toUpperCase(), W - textLeftX - 72, 1);
  ctx.fillText(headerTitleLines[0] || 'TSL SUSTAINABILITY', textLeftX, 94);

  ctx.fillStyle = '#FDE68A';
  ctx.font = `700 18px ${SANS_FONT}`;
  ctx.fillText('OFFICIAL REGISTRATION & ENROLMENT PASS · ACCRA, GHANA', textLeftX, 142);

  // 3. Title, Subtitle & Event Metadata Block
  let cursorY = 266;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#022C22';
  ctx.font = `800 42px ${SANS_FONT}`;
  const titleLines = wrapLines(ctx, config.title || 'TSL Academy Executive Programme', W - 160, 2);
  for (const line of titleLines) {
    ctx.fillText(line, W / 2, cursorY);
    cursorY += 54;
  }

  const metaParts = [config.dateLine?.trim(), config.locationLine?.trim()].filter(Boolean);
  const secondaryLine =
    metaParts.length > 0 ? metaParts.join('  ·  ') : config.subtitle?.trim() || '';
  if (secondaryLine) {
    cursorY += 6;
    ctx.fillStyle = '#0C6460';
    ctx.font = `600 24px ${SANS_FONT}`;
    const metaLines = wrapLines(ctx, secondaryLine, W - 180, 2);
    for (const line of metaLines) {
      ctx.fillText(line, W / 2, cursorY);
      cursorY += 32;
    }
  }

  // Subtle gold divider
  const dividerY = Math.max(cursorY + 12, 424);
  ctx.fillStyle = '#D97706';
  ctx.fillRect(W / 2 - 70, dividerY, 140, 4);

  // 4. Framed High-Contrast QR Code Stage
  const qrFrameSize = 668;
  const qrFrameX = Math.round((W - qrFrameSize) / 2);
  const qrFrameY = Math.max(dividerY + 32, 466);

  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, qrFrameX - 18, qrFrameY - 18, qrFrameSize + 36, qrFrameSize + 36, 36);
  ctx.fill();
  ctx.strokeStyle = '#0C6460';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 24);
  ctx.fill();

  const qrInnerPad = 24;
  paintQrMatrix(
    ctx,
    config.url,
    qrFrameX + qrInnerPad,
    qrFrameY + qrInnerPad,
    qrFrameSize - qrInnerPad * 2,
    {
      colorPreset,
      transparent: false,
      includeCenterLogo,
      logoImg,
    }
  );

  // 5. Bold Teal CTA Pill
  const ctaY = qrFrameY + qrFrameSize + 44;
  const ctaH = 74;
  ctx.font = `800 30px ${SANS_FONT}`;
  const ctaW = Math.min(W - 180, Math.max(460, Math.round(ctx.measureText(ctaLabel).width + 110)));
  const ctaX = Math.round((W - ctaW) / 2);

  ctx.fillStyle = '#0C6460';
  drawRoundedRectPath(ctx, ctaX, ctaY, ctaW, ctaH, ctaH / 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ctaLabel, W / 2, ctaY + ctaH / 2 + 1);

  // 6. Crisp Monospace Short URL
  const urlY = ctaY + ctaH + 34;
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 25px ${MONO_FONT}`;
  const urlLines = wrapLines(ctx, shortDisplay, W - 160, 1);
  ctx.fillText(urlLines[0] || shortDisplay, W / 2, urlY);

  // 7. Bottom Validity / Expiry Footer Strip
  const footerStripH = 78;
  const footerStripY = H - 20 - footerStripH;
  ctx.fillStyle = '#EFFDFC';
  ctx.fillRect(20, footerStripY, W - 40, footerStripH);
  ctx.fillStyle = '#0C6460';
  ctx.fillRect(20, footerStripY, W - 40, 2);

  const expiryText =
    config.expiryNote?.trim() || 'Point your smartphone camera at the QR code to register online';
  ctx.fillStyle = '#024526';
  ctx.font = `700 22px ${SANS_FONT}`;
  const expiryLines = wrapLines(ctx, expiryText, W - 140, 1);
  ctx.fillText(expiryLines[0] || expiryText, W / 2, footerStripY + footerStripH / 2 + 1);

  ctx.restore();

  const blob = await canvasTo300DpiPngBlob(canvas);
  const base = sanitizeFilenameBase(config.filenameBase || config.title, 'tsl-registration');
  const filename = `${base}-flyer-card-300dpi.png`;

  triggerBlobDownload(blob, filename);
  return { filename, width: W, height: H, dpi: 300 };
}

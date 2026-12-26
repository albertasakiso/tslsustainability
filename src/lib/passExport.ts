/**
 * TSL Sustainability & TSL Academy — 300 DPI Delegate Check-In Pass & Lanyard Badge PNG Engine
 *
 * Renders crisp 300 DPI `pHYs`-stamped PNG images for:
 *  - Official Check-In Pass (`1200×680 px`, landscape digital/print wallet pass)
 *  - Physical Lanyard Name Badge (`1050×1500 px`, portrait hanging credential)
 * plus safe PNG-to-clipboard copying with automatic plain-text fallback.
 */

import QRCode from 'qrcode';
import { injectPngDpi } from './certificateExport';
import { sanitizeTrustedStorageUrl } from './documentBranding';
import { TSL_DEFAULT_LOGO_URL } from './mediaDefaults';

export interface DelegatePassExportData {
  fullName: string;
  organization?: string | null;
  jobTitle?: string | null;
  attendeeRole?: string | null;
  ticketQrCode: string;
  checkinPin?: string | null;
  registrationCode?: string | null;
  eventTitle: string;
  eventDateLine?: string | null;
  eventLocation?: string | null;
  orgName?: string;
  orgLogoUrl?: string | null;
}

const SANS_FONT = "'Inter', 'Space Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif";
const MONO_FONT = "ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace";

function sanitizeFilenamePart(raw: string | null | undefined, fallback: string): string {
  const clean = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return clean || fallback;
}

async function loadTrustedLogo(url: string | null | undefined): Promise<HTMLImageElement | null> {
  const safeUrl = sanitizeTrustedStorageUrl(url) || TSL_DEFAULT_LOGO_URL;
  if (!safeUrl) return null;

  const decode = (src: string, crossOrigin?: 'anonymous' | null) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = crossOrigin;
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Logo decode failed'));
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

function paintLevelHQr(
  ctx: CanvasRenderingContext2D,
  qrText: string,
  boxX: number,
  boxY: number,
  boxSize: number,
  darkColor = '#022C22'
): void {
  const qr = QRCode.create(qrText.trim() || 'TSL-PASS', {
    errorCorrectionLevel: 'H',
  });
  const moduleCount = qr.modules.size;
  const quietModules = 4;
  const totalModules = moduleCount + quietModules * 2;
  const cellPx = Math.max(1, Math.floor(boxSize / totalModules));
  const renderedSize = cellPx * totalModules;
  const offsetX = Math.round(boxX + (boxSize - renderedSize) / 2);
  const offsetY = Math.round(boxY + (boxSize - renderedSize) / 2);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(boxX, boxY, boxSize, boxSize);

  const originX = offsetX + quietModules * cellPx;
  const originY = offsetY + quietModules * cellPx;
  ctx.fillStyle = darkColor;

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (qr.modules.get(row, col)) {
        ctx.fillRect(originX + col * cellPx, originY + row * cellPx, cellPx, cellPx);
      }
    }
  }
}

async function canvasTo300DpiPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode PNG blob.'))),
      'image/png'
    );
  });
  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const stamped = injectPngDpi(rawBytes, 300);
  const ab = new ArrayBuffer(stamped.byteLength);
  new Uint8Array(ab).set(stamped);
  return new Blob([ab], { type: 'image/png' });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Renders a crisp `1200×680 px` (300 DPI `pHYs`-stamped) Official Check-In Pass PNG
 * matching the TSL Sustainability delegate pass card with Level-H scannable QR code.
 */
export async function renderCheckInPassPngBlob(data: DelegatePassExportData): Promise<Blob> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const W = 1200;
  const H = 680;
  const logoImg = await loadTrustedLogo(data.orgLogoUrl);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas is unavailable for check-in pass rendering.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // White card backdrop
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Outer card frame + rounded clip
  ctx.save();
  drawRoundedRectPath(ctx, 14, 14, W - 28, H - 28, 30);
  ctx.clip();

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(14, 14, W - 28, H - 28);

  // Deep-forest to teal top accent stripe
  const grad = ctx.createLinearGradient(14, 14, W - 14, 14);
  grad.addColorStop(0, '#024526');
  grad.addColorStop(0.65, '#0C6460');
  grad.addColorStop(1, '#B45309');
  ctx.fillStyle = grad;
  ctx.fillRect(14, 14, W - 28, 18);

  // Subtle right column surface panel for QR
  const qrColX = 744;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(qrColX, 32, W - 14 - qrColX, H - 46);

  // Vertical dashed ticket perforation rule
  ctx.save();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(qrColX, 46);
  ctx.lineTo(qrColX, H - 32);
  ctx.stroke();
  ctx.restore();

  // Left Column Content (x = 56..706)
  const leftX = 56;
  const leftMaxW = 656;

  // TSL Crest + Official Check-In Pass header
  const emblemD = 62;
  const emblemY = 60;
  ctx.save();
  ctx.beginPath();
  ctx.arc(leftX + emblemD / 2, emblemY + emblemD / 2, emblemD / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();
  ctx.clip();
  if (logoImg) {
    drawImageContain(ctx, logoImg, leftX + 6, emblemY + 6, emblemD - 12, emblemD - 12);
  } else {
    ctx.fillStyle = '#024526';
    ctx.font = `800 20px ${SANS_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TSL', leftX + emblemD / 2, emblemY + emblemD / 2);
  }
  ctx.restore();

  const headerTextX = leftX + emblemD + 18;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0C6460';
  ctx.font = `800 18px ${SANS_FONT}`;
  ctx.fillText('OFFICIAL CHECK-IN PASS', headerTextX, 66);

  ctx.fillStyle = '#475569';
  ctx.font = `600 16px ${SANS_FONT}`;
  ctx.fillText(
    (data.orgName || 'TSL Sustainability & TSL Academy').toUpperCase(),
    headerTextX,
    92
  );

  // Event Title
  let curY = 148;
  ctx.fillStyle = '#024526';
  ctx.font = `700 25px ${SANS_FONT}`;
  const eventLines = wrapLines(ctx, data.eventTitle || 'TSL Academy Executive Event', leftMaxW, 2);
  for (const line of eventLines) {
    ctx.fillText(line, leftX, curY);
    curY += 32;
  }

  // Subtle separator line
  curY += 10;
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(leftX, curY, leftMaxW, 2);
  curY += 20;

  // Delegate Full Name
  const nameLen = data.fullName.trim().length;
  const nameFontPx = nameLen > 34 ? 30 : nameLen > 24 ? 36 : 42;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 ${nameFontPx}px ${SANS_FONT}`;
  const nameLines = wrapLines(ctx, data.fullName || 'Delegate', leftMaxW, 2);
  for (const line of nameLines) {
    ctx.fillText(line, leftX, curY);
    curY += nameFontPx + 8;
  }

  // Job Title & Organization
  const roleOrgLine = [data.jobTitle?.trim(), data.organization?.trim()].filter(Boolean).join(' · ');
  if (roleOrgLine) {
    ctx.fillStyle = '#334155';
    ctx.font = `600 21px ${SANS_FONT}`;
    const orgLines = wrapLines(ctx, roleOrgLine, leftMaxW, 1);
    ctx.fillText(orgLines[0] || roleOrgLine, leftX, curY + 2);
    curY += 34;
  }

  // Ticket Code + Highlighted 6-Digit Check-In PIN Pill
  const codeBlockY = Math.max(curY + 18, 424);
  ctx.fillStyle = '#64748B';
  ctx.font = `700 14px ${SANS_FONT}`;
  ctx.fillText('TICKET CODE', leftX, codeBlockY);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 24px ${MONO_FONT}`;
  ctx.fillText(data.ticketQrCode, leftX, codeBlockY + 22);

  if (data.checkinPin?.trim()) {
    const pinLabel = `CHECK-IN PIN: ${data.checkinPin.trim()}`;
    ctx.font = `800 23px ${MONO_FONT}`;
    const pinTextW = ctx.measureText(pinLabel).width;
    const pillW = Math.min(leftMaxW, Math.round(pinTextW + 44));
    const pillH = 52;
    const pillY = codeBlockY + 62;

    ctx.fillStyle = '#EFFDFC';
    drawRoundedRectPath(ctx, leftX, pillY, pillW, pillH, 14);
    ctx.fill();
    ctx.strokeStyle = '#0C6460';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#024526';
    ctx.textBaseline = 'middle';
    ctx.fillText(pinLabel, leftX + 22, pillY + pillH / 2 + 1);
    ctx.textBaseline = 'top';
  }

  // Bottom Event Date, Location & Registration Ref
  const footerMetaY = H - 72;
  const metaItems = [
    data.registrationCode ? `Reg: ${data.registrationCode}` : null,
    data.eventDateLine?.trim() || null,
    data.eventLocation?.trim() || null,
  ].filter(Boolean);
  if (metaItems.length > 0) {
    ctx.fillStyle = '#475569';
    ctx.font = `600 17px ${SANS_FONT}`;
    const metaWrapped = wrapLines(ctx, metaItems.join('  ·  '), leftMaxW, 2);
    metaWrapped.forEach((line, idx) => {
      ctx.fillText(line, leftX, footerMetaY + idx * 22);
    });
  }

  // Right Column: Crisp Framed 380×380 Level-H QR Code
  const qrSize = 380;
  const qrFramePad = 14;
  const qrFrameSize = qrSize + qrFramePad * 2;
  const qrFrameX = qrColX + Math.round((W - 14 - qrColX - qrFrameSize) / 2);
  const qrFrameY = 104;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 22);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.stroke();

  paintLevelHQr(ctx, data.ticketQrCode, qrFrameX + qrFramePad, qrFrameY + qrFramePad, qrSize);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const qrCenterX = qrFrameX + qrFrameSize / 2;
  ctx.fillStyle = '#024526';
  ctx.font = `800 19px ${SANS_FONT}`;
  ctx.fillText('SCAN AT VENUE ENTRANCE', qrCenterX, qrFrameY + qrFrameSize + 24);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 16px ${SANS_FONT}`;
  ctx.fillText('Present QR or 6-digit PIN for rapid check-in', qrCenterX, qrFrameY + qrFrameSize + 52);

  ctx.restore();

  // Outer rounded border stroke
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 4;
  drawRoundedRectPath(ctx, 14, 14, W - 28, H - 28, 30);
  ctx.stroke();

  return canvasTo300DpiPngBlob(canvas);
}

/**
 * Renders a crisp `1050×1500 px` (300 DPI `pHYs`-stamped) Lanyard Name Badge PNG
 * matching the physical TSL Academy hanging credential card.
 */
export async function renderLanyardBadgePngBlob(data: DelegatePassExportData): Promise<Blob> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const W = 1050;
  const H = 1500;
  const logoImg = await loadTrustedLogo(data.orgLogoUrl);
  const roleLabel = (data.attendeeRole || 'DELEGATE').trim().toUpperCase();

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas is unavailable for lanyard badge rendering.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Rounded badge interior clip
  ctx.save();
  drawRoundedRectPath(ctx, 18, 18, W - 36, H - 36, 40);
  ctx.clip();

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(18, 18, W - 36, H - 36);

  // 1. Deep Forest Green Header Band
  const headerH = 382;
  ctx.fillStyle = '#024526';
  ctx.fillRect(18, 18, W - 36, headerH);

  // Top Lanyard Punch Slot Graphic
  const slotW = 176;
  const slotH = 30;
  const slotX = Math.round((W - slotW) / 2);
  const slotY = 58;
  ctx.fillStyle = '#022C22';
  drawRoundedRectPath(ctx, slotX, slotY, slotW, slotH, slotH / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Centered TSL Crest + TSL ACADEMY Identity Row
  const emblemD = 96;
  const brandBlockW = 470;
  const brandStartX = Math.round((W - brandBlockW) / 2);
  const emblemY = 122;

  ctx.save();
  ctx.beginPath();
  ctx.arc(brandStartX + emblemD / 2, emblemY + emblemD / 2, emblemD / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.stroke();
  ctx.clip();
  if (logoImg) {
    drawImageContain(ctx, logoImg, brandStartX + 8, emblemY + 8, emblemD - 16, emblemD - 16);
  } else {
    ctx.fillStyle = '#024526';
    ctx.font = `800 30px ${SANS_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TSL', brandStartX + emblemD / 2, emblemY + emblemD / 2);
  }
  ctx.restore();

  const brandTextX = brandStartX + emblemD + 24;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${SANS_FONT}`;
  ctx.fillText('TSL ACADEMY', brandTextX, emblemY + 14);

  ctx.fillStyle = '#A7F3D0';
  ctx.font = `600 22px ${SANS_FONT}`;
  ctx.fillText('ISSB Training Partner', brandTextX, emblemY + 58);

  // Gold Event Title inside Header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FDE68A';
  ctx.font = `700 28px ${SANS_FONT}`;
  const titleLines = wrapLines(ctx, data.eventTitle || 'TSL Academy Executive Event', W - 140, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, 260 + idx * 38);
  });

  // Gold hairline accent under header
  ctx.fillStyle = '#D97706';
  ctx.fillRect(18, 18 + headerH, W - 36, 6);

  // 2. Clean White Identity Body
  let curY = 456;
  const bodyMaxW = W - 130;
  const nameLen = data.fullName.trim().length;
  const namePx = nameLen > 32 ? 38 : nameLen > 22 ? 46 : 54;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 ${namePx}px ${SANS_FONT}`;
  const nameLines = wrapLines(ctx, data.fullName || 'Delegate', bodyMaxW, 2);
  for (const line of nameLines) {
    ctx.fillText(line, W / 2, curY);
    curY += namePx + 12;
  }

  if (data.jobTitle?.trim()) {
    ctx.fillStyle = '#0C6460';
    ctx.font = `700 28px ${SANS_FONT}`;
    const jobLines = wrapLines(ctx, data.jobTitle.trim(), bodyMaxW, 2);
    for (const line of jobLines) {
      ctx.fillText(line, W / 2, curY + 4);
      curY += 36;
    }
  }

  if (data.organization?.trim()) {
    ctx.fillStyle = '#475569';
    ctx.font = `600 26px ${SANS_FONT}`;
    const orgLines = wrapLines(ctx, data.organization.trim(), bodyMaxW, 2);
    for (const line of orgLines) {
      ctx.fillText(line, W / 2, curY + 6);
      curY += 34;
    }
  }

  const subMeta = [data.eventDateLine?.trim(), data.eventLocation?.trim()].filter(Boolean).join(' · ');
  if (subMeta) {
    ctx.fillStyle = '#64748B';
    ctx.font = `500 20px ${SANS_FONT}`;
    const metaLines = wrapLines(ctx, subMeta, bodyMaxW, 1);
    ctx.fillText(metaLines[0] || subMeta, W / 2, curY + 12);
    curY += 38;
  }

  // 3. Centered Framed 420×420 Level-H QR Code
  const qrSize = 420;
  const qrPad = 16;
  const qrFrameSize = qrSize + qrPad * 2;
  const qrFrameX = Math.round((W - qrFrameSize) / 2);
  const qrFrameY = Math.max(curY + 24, 728);

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 24);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.stroke();

  paintLevelHQr(ctx, data.ticketQrCode, qrFrameX + qrPad, qrFrameY + qrPad, qrSize);

  // Ticket Code below QR
  const codeY = qrFrameY + qrFrameSize + 24;
  ctx.fillStyle = '#475569';
  ctx.font = `700 24px ${MONO_FONT}`;
  ctx.fillText(data.ticketQrCode, W / 2, codeY);

  // Soft Mint PIN Pill
  if (data.checkinPin?.trim()) {
    const pinText = `PIN: ${data.checkinPin.trim()}`;
    ctx.font = `800 28px ${MONO_FONT}`;
    const pillW = Math.max(290, Math.round(ctx.measureText(pinText).width + 64));
    const pillH = 58;
    const pillX = Math.round((W - pillW) / 2);
    const pillY = codeY + 42;

    ctx.fillStyle = '#EFFDFC';
    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 16);
    ctx.fill();
    ctx.strokeStyle = '#0C6460';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#024526';
    ctx.textBaseline = 'middle';
    ctx.fillText(pinText, W / 2, pillY + pillH / 2 + 1);
    ctx.textBaseline = 'top';
  }

  // 4. Deep Teal Bottom Role Ribbon
  const ribbonH = 114;
  const ribbonY = H - 18 - ribbonH;
  ctx.fillStyle = '#0C6460';
  ctx.fillRect(18, ribbonY, W - 36, ribbonH);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${SANS_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roleLabel, W / 2, ribbonY + ribbonH / 2 + 2);

  ctx.restore();

  // Outer Forest Green Border Frame
  ctx.strokeStyle = '#024526';
  ctx.lineWidth = 8;
  drawRoundedRectPath(ctx, 18, 18, W - 36, H - 36, 40);
  ctx.stroke();

  return canvasTo300DpiPngBlob(canvas);
}

export async function downloadCheckInPassPng(data: DelegatePassExportData): Promise<string> {
  const blob = await renderCheckInPassPngBlob(data);
  const safeName = sanitizeFilenamePart(data.fullName, 'Delegate');
  const safeCode = sanitizeFilenamePart(data.ticketQrCode, 'PASS');
  const filename = `TSL-CheckIn-Pass-${safeName}-${safeCode}.png`;
  triggerDownload(blob, filename);
  return filename;
}

export async function downloadLanyardBadgePng(data: DelegatePassExportData): Promise<string> {
  const blob = await renderLanyardBadgePngBlob(data);
  const safeName = sanitizeFilenamePart(data.fullName, 'Delegate');
  const safeCode = sanitizeFilenamePart(data.ticketQrCode, 'BADGE');
  const filename = `TSL-Name-Badge-${safeName}-${safeCode}.png`;
  triggerDownload(blob, filename);
  return filename;
}

export function formatPassShareText(data: DelegatePassExportData): string {
  const lines = [
    `TSL Sustainability — Official Delegate Check-In Pass`,
    `Delegate: ${data.fullName}`,
    ...(data.organization ? [`Organization: ${data.organization}`] : []),
    `Event: ${data.eventTitle}`,
    ...(data.eventDateLine ? [`Dates: ${data.eventDateLine}`] : []),
    ...(data.eventLocation ? [`Location: ${data.eventLocation}`] : []),
    `Ticket Code: ${data.ticketQrCode}`,
    ...(data.checkinPin ? [`6-Digit Check-In PIN: ${data.checkinPin}`] : []),
    ...(data.registrationCode ? [`Registration Code: ${data.registrationCode}`] : []),
  ];
  return lines.join('\n');
}

/**
 * Copies the generated PNG Blob directly onto the system clipboard when supported,
 * gracefully falling back to plain-text pass details when the browser blocks image writes.
 */
export async function copyPngImageToClipboard(
  blob: Blob,
  fallbackText: string
): Promise<'image' | 'text'> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'image';
    } catch {
      // Fall through to text clipboard fallback
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    await navigator.clipboard.writeText(fallbackText);
  }
  return 'text';
}

/**
 * TSL Sustainability & TSL Academy — 300 DPI Official Payment Receipt PNG Exporter
 *
 * Pure HTML5 Canvas renderer generating institutional A4-aspect (`1240×1754 px`)
 * Official Payment Receipt PNGs stamped with exact 300 DPI `pHYs` print metadata,
 * plus clean currency-to-words conversion (`GHS`, `USD`, `EUR`, `GBP`) and share text.
 */

import QRCode from 'qrcode';
import { injectPngDpi } from './certificateExport';
import { sanitizeTrustedStorageUrl } from './documentBranding';
import { formatCurrency, formatDate } from './format';
import { TSL_DEFAULT_LOGO_URL } from './mediaDefaults';

export interface OfficialReceiptLineItem {
  description: string;
  quantity: number;
  unit_price: number;
  total?: number;
  note?: string | null;
}

export interface OfficialReceiptExportData {
  receipt_number: string;
  invoice_number?: string | null;
  registration_code?: string | null;
  event_title?: string | null;
  event_dates?: string | null;
  event_location?: string | null;
  receipt_source?: string | null;
  payer_name: string;
  payer_email?: string | null;
  payer_phone?: string | null;
  payer_organization?: string | null;
  payer_tin?: string | null;
  currency: string;
  amount_paid: number;
  tax_amount?: number | null;
  tax_breakdown?: Record<string, unknown> | null;
  line_items?: OfficialReceiptLineItem[] | null;
  payment_method?: string | null;
  gateway_provider?: string | null;
  gateway_reference?: string | null;
  payment_date?: string | null;
  issued_at?: string | null;
  issued_by_name?: string | null;
  support_reason?: string | null;
  status?: string | null;
  void_reason?: string | null;
  notes?: string | null;
  org_name?: string;
  org_address?: string | null;
  org_ghana_post_gps?: string | null;
  org_email?: string | null;
  org_phone?: string | null;
  org_tin?: string | null;
  org_logo_url?: string | null;
  site_url?: string;
}

const SANS_FONT = "'Inter', 'Space Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif";
const MONO_FONT = "ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace";

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
] as const;

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
] as const;

const SCALES = ['', 'Thousand', 'Million', 'Billion'] as const;

function integerToWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  let remaining = Math.floor(Math.abs(n));
  let scaleIdx = 0;

  while (remaining > 0 && scaleIdx < SCALES.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const chunkWords: string[] = [];
      const hundreds = Math.floor(chunk / 100);
      const rest = chunk % 100;
      if (hundreds > 0) {
        chunkWords.push(`${ONES[hundreds]} Hundred`);
      }
      if (rest > 0) {
        if (rest < 20) {
          chunkWords.push(ONES[rest]);
        } else {
          const t = Math.floor(rest / 10);
          const o = rest % 10;
          chunkWords.push(o > 0 ? `${TENS[t]}-${ONES[o]}` : TENS[t]);
        }
      }
      if (SCALES[scaleIdx]) {
        chunkWords.push(SCALES[scaleIdx]);
      }
      parts.unshift(chunkWords.join(' '));
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }

  return parts.join(' ');
}

const CURRENCY_UNITS: Record<string, { majorSingular: string; majorPlural: string; minorSingular: string; minorPlural: string }> = {
  GHS: {
    majorSingular: 'Ghana Cedi',
    majorPlural: 'Ghana Cedis',
    minorSingular: 'Pesewa',
    minorPlural: 'Pesewas',
  },
  USD: {
    majorSingular: 'US Dollar',
    majorPlural: 'US Dollars',
    minorSingular: 'Cent',
    minorPlural: 'Cents',
  },
  EUR: {
    majorSingular: 'Euro',
    majorPlural: 'Euros',
    minorSingular: 'Cent',
    minorPlural: 'Cents',
  },
  GBP: {
    majorSingular: 'Pound Sterling',
    majorPlural: 'Pounds Sterling',
    minorSingular: 'Penny',
    minorPlural: 'Pence',
  },
};

/**
 * Converts a monetary figure into formal accounting words for institutional payment receipts.
 */
export function amountToWords(amount: number, currency = 'GHS'): string {
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const code = (currency || 'GHS').trim().toUpperCase();
  const units = CURRENCY_UNITS[code] ?? {
    majorSingular: code,
    majorPlural: code,
    minorSingular: 'Cent',
    minorPlural: 'Cents',
  };

  const roundedCents = Math.round(safeAmount * 100);
  const whole = Math.floor(roundedCents / 100);
  const minor = roundedCents % 100;

  if (whole === 0 && minor === 0) {
    return `Zero ${units.majorPlural} Only`;
  }

  const wholePart = `${integerToWords(whole)} ${whole === 1 ? units.majorSingular : units.majorPlural}`;
  if (minor === 0) {
    return `${wholePart} Only`;
  }
  const minorPart = `${integerToWords(minor)} ${minor === 1 ? units.minorSingular : units.minorPlural}`;
  return `${wholePart} and ${minorPart} Only`;
}

export function formatReceiptPaymentChannel(
  method?: string | null,
  provider?: string | null
): string {
  const raw = (provider || method || 'paystack').trim().toLowerCase();
  if (raw === 'paystack') return 'Paystack Ghana (MoMo / Card)';
  if (raw === 'stripe') return 'Stripe International Card';
  if (raw === 'hubtel') return 'Hubtel Online Checkout';
  if (raw === 'flutterwave') return 'Flutterwave Checkout';
  if (raw === 'bank_transfer') return 'Corporate Bank Transfer / EFT';
  if (raw === 'mobile_money') return 'Mobile Money Transfer';
  if (raw === 'manual_support') return 'Finance Support Settlement';
  if (raw === 'cash') return 'Cash Settlement (Accra Office)';
  if (raw === 'cheque') return 'Corporate Cheque';
  if (raw === 'waived' || raw === 'free') return 'Complimentary / Fee Waived';
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatReceiptShareText(data: OfficialReceiptExportData): string {
  const currency = (data.currency || 'GHS').toUpperCase();
  const amountText = formatCurrency(Number(data.amount_paid || 0), currency);
  const lines = [
    `TSL Sustainability Ltd — Official Payment Receipt`,
    `Receipt Number: ${data.receipt_number}`,
    ...(data.invoice_number ? [`Invoice Number: ${data.invoice_number}`] : []),
    ...(data.registration_code ? [`Registration Code: ${data.registration_code}`] : []),
    `Received From: ${data.payer_name}${data.payer_organization ? ` (${data.payer_organization})` : ''}`,
    ...(data.event_title ? [`Programme / Event: ${data.event_title}`] : []),
    `Amount Paid: ${amountText} (${amountToWords(Number(data.amount_paid || 0), currency)})`,
    `Payment Method: ${formatReceiptPaymentChannel(data.payment_method, data.gateway_provider)}`,
    ...(data.gateway_reference ? [`Transaction Reference: ${data.gateway_reference}`] : []),
    `Payment Date: ${formatDate(data.payment_date || data.issued_at || new Date().toISOString())}`,
    ...(data.issued_by_name ? [`Issued By: ${data.issued_by_name}`] : []),
  ];
  return lines.join('\n');
}

function sanitizeFilename(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

async function loadTrustedLogo(url?: string | null): Promise<HTMLImageElement | null> {
  const safeUrl = sanitizeTrustedStorageUrl(url) || TSL_DEFAULT_LOGO_URL;
  if (!safeUrl) return null;

  const decode = (src: string, crossOrigin?: 'anonymous' | null) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = crossOrigin;
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load error'));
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
    // Fallback to anonymous CORS load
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
  ctx.drawImage(img, boxX + (boxW - drawW) / 2, boxY + (boxH - drawH) / 2, drawW, drawH);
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
  boxSize: number
): void {
  const qr = QRCode.create(qrText, { errorCorrectionLevel: 'H' });
  const count = qr.modules.size;
  const quiet = 3;
  const total = count + quiet * 2;
  const cell = Math.max(1, Math.floor(boxSize / total));
  const drawn = cell * total;
  const ox = Math.round(boxX + (boxSize - drawn) / 2) + quiet * cell;
  const oy = Math.round(boxY + (boxSize - drawn) / 2) + quiet * cell;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(boxX, boxY, boxSize, boxSize);
  ctx.fillStyle = '#024526';

  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (qr.modules.get(r, c)) {
        ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
  }
}

/**
 * Renders an institutional A4-aspect (`1240×1754 px`) Official Payment Receipt PNG
 * stamped with exact 300 DPI `pHYs` print metadata (`11811 px/m`).
 */
export async function renderOfficialReceiptPngBlob(
  data: OfficialReceiptExportData
): Promise<Blob> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const W = 1240;
  const H = 1754;
  const padX = 68;
  const contentW = W - padX * 2;
  const currency = (data.currency || 'GHS').toUpperCase();
  const amountPaid = Math.max(0, Number(data.amount_paid || 0));
  const normalizedStatus = (data.status || 'issued').trim().toLowerCase();
  const isVoid = normalizedStatus === 'void';
  const isWaived = (data.receipt_source || '').toLowerCase() === 'waived' || amountPaid === 0;
  const stampLabel = isVoid ? 'VOID' : isWaived ? 'FEE WAIVED' : 'PAID IN FULL';
  const orgName = (data.org_name || 'TSL Sustainability Ltd').trim();
  const siteUrl = (
    data.site_url ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://tslsustainability.com')
  ).replace(/\/+$/, '');

  const logoImg = await loadTrustedLogo(data.org_logo_url);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas is unavailable for receipt export.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // White A4 backdrop
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // 1. Deep Forest Header Banner
  const headerH = 236;
  ctx.fillStyle = '#024526';
  ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = '#B45309';
  ctx.fillRect(0, headerH, W, 8);

  // Circular TSL Crest
  const logoD = 104;
  const logoX = padX;
  const logoY = 44;
  ctx.save();
  ctx.beginPath();
  ctx.arc(logoX + logoD / 2, logoY + logoD / 2, logoD / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#D97706';
  ctx.stroke();
  ctx.clip();
  if (logoImg) {
    drawImageContain(ctx, logoImg, logoX + 10, logoY + 10, logoD - 20, logoD - 20);
  } else {
    ctx.fillStyle = '#024526';
    ctx.font = `800 30px ${SANS_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TSL', logoX + logoD / 2, logoY + logoD / 2);
  }
  ctx.restore();

  // Org Details (Left side of header)
  const orgTextX = logoX + logoD + 24;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 32px ${SANS_FONT}`;
  ctx.fillText(orgName, orgTextX, 42);

  ctx.fillStyle = '#FDE68A';
  ctx.font = `700 15px ${SANS_FONT}`;
  ctx.fillText('TSL ACADEMY · ISSB TRAINING & ESG ADVISORY', orgTextX, 84);

  const orgMetaLines: string[] = [];
  if (data.org_address?.trim()) orgMetaLines.push(data.org_address.trim());
  const contactRow = [
    data.org_ghana_post_gps?.trim() ? `GPS: ${data.org_ghana_post_gps.trim()}` : null,
    data.org_email?.trim() || 'info@tslsustainability.com',
    data.org_phone?.trim() || null,
  ]
    .filter(Boolean)
    .join(' · ');
  if (contactRow) orgMetaLines.push(contactRow);
  if (data.org_tin?.trim()) orgMetaLines.push(`GRA TIN: ${data.org_tin.trim()}`);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = `500 15px ${SANS_FONT}`;
  orgMetaLines.slice(0, 3).forEach((line, idx) => {
    const wrapped = wrapLines(ctx, line, 560, 1);
    ctx.fillText(wrapped[0] || line, orgTextX, 114 + idx * 24);
  });

  // Right Side of Header: OFFICIAL PAYMENT RECEIPT + Receipt No + Status Stamp
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FDE68A';
  ctx.font = `800 16px ${SANS_FONT}`;
  ctx.fillText('OFFICIAL PAYMENT RECEIPT', W - padX, 44);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 24px ${MONO_FONT}`;
  ctx.fillText(data.receipt_number, W - padX, 74);

  // Prominent Stamp Badge
  ctx.font = `800 18px ${SANS_FONT}`;
  const stampW = Math.max(196, Math.round(ctx.measureText(stampLabel).width + 52));
  const stampH = 44;
  const stampX = W - padX - stampW;
  const stampY = 122;

  ctx.fillStyle = isVoid ? '#FEE2E2' : isWaived ? '#EFFDFC' : '#DCFCE7';
  drawRoundedRectPath(ctx, stampX, stampY, stampW, stampH, 10);
  ctx.fill();
  ctx.strokeStyle = isVoid ? '#B91C1C' : isWaived ? '#0C6460' : '#047857';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = isVoid ? '#991B1B' : isWaived ? '#024526' : '#065F46';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stampLabel, stampX + stampW / 2, stampY + stampH / 2 + 1);

  // 2. Two-Column Details Card: Received From + Payment Metadata
  let curY = headerH + 40;
  const cardH = 264;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, padX, curY, contentW, cardH, 18);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Vertical divider inside card
  const midX = padX + Math.round(contentW * 0.48);
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(midX, curY + 24);
  ctx.lineTo(midX, curY + cardH - 24);
  ctx.stroke();

  // Left half: Received From
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0C6460';
  ctx.font = `800 14px ${SANS_FONT}`;
  ctx.fillText('RECEIVED FROM', padX + 26, curY + 24);

  let leftY = curY + 52;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 24px ${SANS_FONT}`;
  const payerLines = wrapLines(ctx, data.payer_name || 'Valued Client', midX - padX - 48, 2);
  for (const line of payerLines) {
    ctx.fillText(line, padX + 26, leftY);
    leftY += 30;
  }

  if (data.payer_organization?.trim()) {
    ctx.fillStyle = '#1E293B';
    ctx.font = `600 18px ${SANS_FONT}`;
    const orgLines = wrapLines(ctx, data.payer_organization.trim(), midX - padX - 48, 2);
    for (const line of orgLines) {
      ctx.fillText(line, padX + 26, leftY + 4);
      leftY += 24;
    }
  }

  ctx.fillStyle = '#475569';
  ctx.font = `500 16px ${SANS_FONT}`;
  if (data.payer_email?.trim()) {
    ctx.fillText(data.payer_email.trim(), padX + 26, leftY + 10);
    leftY += 24;
  }
  if (data.payer_phone?.trim()) {
    ctx.fillText(data.payer_phone.trim(), padX + 26, leftY + 10);
    leftY += 24;
  }
  if (data.payer_tin?.trim()) {
    ctx.fillStyle = '#334155';
    ctx.font = `700 15px ${MONO_FONT}`;
    ctx.fillText(`Client TIN: ${data.payer_tin.trim()}`, padX + 26, leftY + 12);
  }

  // Right half: Payment Metadata
  const rightX = midX + 26;
  const rightCol2X = midX + Math.round((contentW * 0.52) / 2) + 12;
  const metaPairs: [string, string, boolean][] = [
    ['PAYMENT DATE', formatDate(data.payment_date || data.issued_at || new Date().toISOString()), false],
    ['PAYMENT CHANNEL', formatReceiptPaymentChannel(data.payment_method, data.gateway_provider), false],
    ['INVOICE REFERENCE', data.invoice_number || 'Direct Settlement', true],
    ['REGISTRATION CODE', data.registration_code || 'N/A', true],
    ['TRANSACTION REF', data.gateway_reference || 'Recorded by TSL Finance', true],
    ['ISSUED BY', data.issued_by_name || 'TSL Finance & Registry Desk', false],
  ];

  metaPairs.forEach(([label, val, mono], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = col === 0 ? rightX : rightCol2X;
    const y = curY + 24 + row * 76;
    const colW = col === 0 ? rightCol2X - rightX - 16 : W - padX - 24 - rightCol2X;

    ctx.fillStyle = '#64748B';
    ctx.font = `700 13px ${SANS_FONT}`;
    ctx.fillText(label, x, y);

    ctx.fillStyle = '#0F172A';
    ctx.font = `${mono ? '700 15px ' + MONO_FONT : '700 16px ' + SANS_FONT}`;
    const vLines = wrapLines(ctx, val, colW, 2);
    vLines.forEach((l, li) => {
      ctx.fillText(l, x, y + 20 + li * 20);
    });
  });

  curY += cardH + 28;

  // Optional Programme / Convening Banner
  if (data.event_title?.trim()) {
    ctx.fillStyle = '#EFFDFC';
    drawRoundedRectPath(ctx, padX, curY, contentW, 78, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(12, 100, 96, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0C6460';
    ctx.font = `800 13px ${SANS_FONT}`;
    ctx.fillText('PROGRAMME / CONVENING', padX + 22, curY + 14);

    ctx.fillStyle = '#024526';
    ctx.font = `700 20px ${SANS_FONT}`;
    const evTitle = wrapLines(ctx, data.event_title.trim(), contentW - 44, 1);
    ctx.fillText(evTitle[0] || data.event_title.trim(), padX + 22, curY + 36);

    curY += 98;
  }

  // 3. Itemized Fee Table
  const items: OfficialReceiptLineItem[] =
    Array.isArray(data.line_items) && data.line_items.length > 0
      ? data.line_items
      : [
          {
            description: data.event_title || 'TSL Sustainability / TSL Academy Programme Settlement',
            quantity: 1,
            unit_price: amountPaid,
            total: amountPaid,
          },
        ];

  const tableHeaderH = 48;
  ctx.fillStyle = '#024526';
  drawRoundedRectPath(ctx, padX, curY, contentW, tableHeaderH, 10);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 15px ${SANS_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('DESCRIPTION', padX + 22, curY + tableHeaderH / 2);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', padX + contentW - 350, curY + tableHeaderH / 2);
  ctx.fillText('UNIT FEE', padX + contentW - 190, curY + tableHeaderH / 2);
  ctx.fillText('AMOUNT', padX + contentW - 22, curY + tableHeaderH / 2);

  curY += tableHeaderH;
  ctx.textBaseline = 'top';

  const visibleItems = items.slice(0, 6);
  visibleItems.forEach((item, idx) => {
    const qty = Math.max(1, Number(item.quantity || 1));
    const unit = Number(item.unit_price || 0);
    const total = item.total !== undefined && item.total !== null ? Number(item.total) : qty * unit;
    const rowH = item.note ? 76 : 58;

    ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(padX, curY, contentW, rowH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, curY + rowH);
    ctx.lineTo(padX + contentW, curY + rowH);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 18px ${SANS_FONT}`;
    const descLines = wrapLines(ctx, item.description || 'Programme Settlement', contentW - 430, 1);
    ctx.fillText(descLines[0] || item.description, padX + 22, curY + 14);
    if (item.note) {
      ctx.fillStyle = '#475569';
      ctx.font = `500 14px ${SANS_FONT}`;
      const noteLines = wrapLines(ctx, item.note, contentW - 430, 1);
      ctx.fillText(noteLines[0] || item.note, padX + 22, curY + 42);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = `600 18px ${SANS_FONT}`;
    ctx.fillText(String(qty), padX + contentW - 350, curY + 16);
    ctx.fillText(formatCurrency(unit, currency), padX + contentW - 190, curY + 16);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 18px ${SANS_FONT}`;
    ctx.fillText(formatCurrency(total, currency), padX + contentW - 22, curY + 16);

    curY += rowH;
  });

  // 4. Total Paid Highlight Box + Optional GRA Tax Breakdown
  curY += 28;
  const taxAmt = Math.max(0, Number(data.tax_amount || 0));
  const summaryBoxW = 460;
  const summaryBoxX = W - padX - summaryBoxW;
  const summaryBoxH = taxAmt > 0 ? 132 : 96;

  ctx.fillStyle = '#EFFDFC';
  drawRoundedRectPath(ctx, summaryBoxX, curY, summaryBoxW, summaryBoxH, 16);
  ctx.fill();
  ctx.strokeStyle = '#0C6460';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  let sumY = curY + 20;
  if (taxAmt > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = `600 16px ${SANS_FONT}`;
    ctx.fillText('Included GRA VAT & Statutory Levies', summaryBoxX + 22, sumY);
    ctx.textAlign = 'right';
    ctx.fillText(formatCurrency(taxAmt, currency), summaryBoxX + summaryBoxW - 22, sumY);
    sumY += 34;
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#024526';
  ctx.font = `800 20px ${SANS_FONT}`;
  ctx.fillText(`TOTAL PAID (${currency})`, summaryBoxX + 22, sumY + 6);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#024526';
  ctx.font = `800 30px ${SANS_FONT}`;
  ctx.fillText(formatCurrency(amountPaid, currency), summaryBoxX + summaryBoxW - 22, sumY);

  // Support note / attribution on left beside total box
  if (data.support_reason?.trim() || data.notes?.trim() || (isVoid && data.void_reason?.trim())) {
    const noteBoxW = summaryBoxX - padX - 28;
    ctx.fillStyle = isVoid ? '#FEF2F2' : '#F8FAFC';
    drawRoundedRectPath(ctx, padX, curY, noteBoxW, summaryBoxH, 14);
    ctx.fill();
    ctx.strokeStyle = isVoid ? '#FECACA' : '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = isVoid ? '#991B1B' : '#0C6460';
    ctx.font = `800 13px ${SANS_FONT}`;
    ctx.fillText(isVoid ? 'VOID NOTICE' : 'SETTLEMENT NOTE', padX + 20, curY + 18);

    const noteCopy = isVoid
      ? data.void_reason?.trim() || 'This receipt has been voided.'
      : [data.support_reason?.trim(), data.notes?.trim()].filter(Boolean).join(' · ');
    ctx.fillStyle = '#334155';
    ctx.font = `500 15px ${SANS_FONT}`;
    const wrappedNote = wrapLines(ctx, noteCopy, noteBoxW - 40, 4);
    wrappedNote.forEach((l, idx) => {
      ctx.fillText(l, padX + 20, curY + 42 + idx * 20);
    });
  }

  curY += summaryBoxH + 28;

  // 5. Amount in Words Formal Accounting Strip
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, padX, curY, contentW, 88, 14);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `700 13px ${SANS_FONT}`;
  ctx.fillText('AMOUNT IN WORDS', padX + 24, curY + 16);

  const wordsText = `Received with thanks the sum of ${amountToWords(amountPaid, currency)}.`;
  ctx.fillStyle = '#024526';
  ctx.font = `700 19px ${SANS_FONT}`;
  const wordsLines = wrapLines(ctx, wordsText, contentW - 48, 2);
  wordsLines.forEach((l, idx) => {
    ctx.fillText(l, padX + 24, curY + 38 + idx * 22);
  });

  // 6. Footer Authentication Strip & Live QR Code
  const footerY = H - 230;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, footerY);
  ctx.lineTo(W - padX, footerY);
  ctx.stroke();

  const qrSize = 152;
  const qrX = W - padX - qrSize;
  const qrY = footerY + 26;
  const verifyTarget = `${siteUrl}/my-pass?code=${encodeURIComponent(data.receipt_number)}`;

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, qrX - 8, qrY - 8, qrSize + 16, qrSize + 16, 12);
  ctx.stroke();
  paintLevelHQr(ctx, verifyTarget, qrX, qrY, qrSize);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#024526';
  ctx.font = `800 18px ${SANS_FONT}`;
  ctx.fillText(`Official Institutional Payment Receipt — ${orgName}`, padX, footerY + 32);

  ctx.fillStyle = '#475569';
  ctx.font = `500 15px ${SANS_FONT}`;
  const authText = `This computer-generated payment receipt confirms funds received by ${orgName} and is valid without a wet signature. Retain for corporate audit, procurement reconciliation, and CPD reimbursement.`;
  const authLines = wrapLines(ctx, authText, qrX - padX - 48, 3);
  authLines.forEach((l, idx) => {
    ctx.fillText(l, padX, footerY + 64 + idx * 22);
  });

  ctx.fillStyle = '#0C6460';
  ctx.font = `700 14px ${MONO_FONT}`;
  ctx.fillText(
    `Receipt: ${data.receipt_number}  ·  Issued: ${formatDate(data.issued_at || new Date().toISOString())}`,
    padX,
    footerY + 146
  );

  // Stamp exact 300 DPI pHYs metadata
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to generate receipt PNG.'))),
      'image/png'
    );
  });
  const bytes = new Uint8Array(await rawBlob.arrayBuffer());
  const stamped = injectPngDpi(bytes, 300);
  const ab = new ArrayBuffer(stamped.byteLength);
  new Uint8Array(ab).set(stamped);
  return new Blob([ab], { type: 'image/png' });
}

export async function downloadOfficialReceiptPng(
  data: OfficialReceiptExportData
): Promise<string> {
  const blob = await renderOfficialReceiptPngBlob(data);
  const filename = `TSL-Official-Receipt-${sanitizeFilename(data.receipt_number || 'RECEIPT')}.png`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return filename;
}

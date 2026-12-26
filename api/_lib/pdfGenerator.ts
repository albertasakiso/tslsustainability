/// <reference types="vite/client" />
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import {
  isTrustedTslStorageUrl,
  normalizeCertificateFontPairing,
  normalizeCertificateStampMode,
  normalizePartnerBrandingConfig,
  normalizeSettlementAccountsConfig,
  normalizeWatermarkOpacity,
  resolveSettlementAccountForCurrency,
  sanitizeTrustedStorageUrl,
  type CertificatePartnerLogoItem,
  type SettlementAccountsConfig,
} from '../../src/lib/documentBranding';
import type { GhanaTaxBreakdown } from '../../src/lib/financePolicy';
import {
  amountToWords,
  formatReceiptEventDates,
  type InvoiceCreditNoteRecord,
  type InvoiceEventSummary,
  type InvoicePaymentRecord,
  type InvoiceRecord,
  type InvoiceSiteSummary,
  type PaymentReceiptRecord,
} from './invoiceHelpers';
import { formatMoney, getSiteUrl } from './supabase';

const COLOR_FOREST = rgb(2 / 255, 69 / 255, 38 / 255); // #024526
const COLOR_TEAL = rgb(12 / 255, 100 / 255, 96 / 255); // #0C6460
const COLOR_GOLD = rgb(201 / 255, 162 / 255, 39 / 255); // #C9A227
const COLOR_INK = rgb(15 / 255, 23 / 255, 42 / 255); // #0F172A
const COLOR_SLATE = rgb(71 / 255, 85 / 255, 105 / 255); // #475569
const COLOR_MUTED = rgb(100 / 255, 116 / 255, 139 / 255); // #64748B
const COLOR_BORDER = rgb(203 / 255, 213 / 255, 225 / 255); // #CBD5E1
const COLOR_SURFACE = rgb(248 / 255, 250 / 255, 252 / 255); // #F8FAFC
const COLOR_WHITE = rgb(1, 1, 1);
const COLOR_MINT_TEXT = rgb(209 / 255, 250 / 255, 229 / 255);
const COLOR_EMERALD_BG = rgb(236 / 255, 253 / 255, 245 / 255);
const COLOR_EMERALD_TXT = rgb(6 / 255, 95 / 255, 70 / 255);
const COLOR_AMBER_BG = rgb(255 / 255, 251 / 255, 235 / 255);
const COLOR_AMBER_TXT = rgb(146 / 255, 64 / 255, 14 / 255);
const COLOR_RED_BG = rgb(254 / 255, 242 / 255, 242 / 255);
const COLOR_RED_TXT = rgb(153 / 255, 27 / 255, 27 / 255);
const COLOR_TEAL_BG = rgb(239 / 255, 253 / 255, 252 / 255);

/**
 * Converts arbitrary UTF-8 strings into WinAnsi-safe ASCII/Latin-1 text so
 * pdf-lib StandardFonts never throw encoding exceptions on symbols or em-dashes.
 */
function safePdfText(input: unknown): string {
  const raw = String(input ?? '')
    .replace(/[\u2014\u2013\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u00B7]/g, '-')
    .replace(/\u20B5/g, 'GHS ')
    .replace(/\u00A0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();

  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += raw[i];
    }
  }
  return out;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = safePdfText(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(slice + ch, size) <= maxWidth) {
            slice += ch;
          } else {
            if (slice) lines.push(slice);
            slice = ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return safePdfText(iso);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Accra',
  });
}

function drawRightAligned(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color = COLOR_INK
): void {
  const clean = safePdfText(text);
  const width = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: rightX - width, y, size, font, color });
}

function drawCentered(
  page: PDFPage,
  text: string,
  centerX: number,
  y: number,
  font: PDFFont,
  size: number,
  color = COLOR_INK
): void {
  const clean = safePdfText(text);
  const width = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: centerX - width / 2, y, size, font, color });
}

/**
 * Fetches and embeds a PNG or JPEG image strictly from TSL's trusted Supabase Storage
 * (`isTrustedTslStorageUrl()`). Never fetches arbitrary external URLs; gracefully returns
 * `null` for WebP or non-PNG/JPEG bytes so callers render crisp vector/text emblems instead.
 */
async function tryEmbedTrustedImage(
  pdfDoc: PDFDocument,
  rawUrl: string | null | undefined
): Promise<PDFImage | null> {
  const trusted = sanitizeTrustedStorageUrl(rawUrl);
  if (!trusted || !trusted.startsWith('https://')) return null;
  if (!isTrustedTslStorageUrl(trusted)) return null;

  try {
    const resp = await fetch(trusted, { signal: AbortSignal.timeout(4000) });
    if (!resp.ok) return null;
    const len = Number(resp.headers.get('content-length') || 0);
    if (len > 4 * 1024 * 1024) return null;

    const bytes = new Uint8Array(await resp.arrayBuffer());
    if (bytes.byteLength < 12 || bytes.byteLength > 4 * 1024 * 1024) return null;

    // PNG magic: 89 50 4E 47
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return await pdfDoc.embedPng(bytes);
    }
    // JPEG magic: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return await pdfDoc.embedJpg(bytes);
    }
    // WebP or other format: return null cleanly so crisp institutional badge renders
    return null;
  } catch {
    return null;
  }
}

export interface OfficialInvoicePdfInput {
  invoice: InvoiceRecord;
  event?: InvoiceEventSummary | null;
  site: InvoiceSiteSummary;
  settlementAccountsConfig?: SettlementAccountsConfig | unknown;
  payments?: InvoicePaymentRecord[];
  creditNotes?: InvoiceCreditNoteRecord[];
  siteUrl?: string;
}

/**
 * Generates an archival A4 Portrait Official Invoice / Tax Receipt PDF via `pdf-lib`
 * with multi-currency settlement account resolution, configurable status stamps, and
 * per-invoice-type custom footer terms.
 */
export async function generateOfficialInvoicePdf(
  input: OfficialInvoicePdfInput
): Promise<Uint8Array> {
  const { invoice, event, site, payments = [], creditNotes = [] } = input;
  const siteUrl = input.siteUrl || getSiteUrl();
  const settlementCfg = normalizeSettlementAccountsConfig(
    input.settlementAccountsConfig ?? site.settlement_accounts_config
  );
  const resolvedAcct = resolveSettlementAccountForCurrency(settlementCfg, invoice.currency);
  const stampsCfg = settlementCfg.stamps;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Official Invoice ${safePdfText(invoice.invoice_number)}`);
  pdfDoc.setAuthor(safePdfText(site.org_name));
  pdfDoc.setSubject(
    `Invoice ${safePdfText(invoice.invoice_number)} - ${safePdfText(invoice.bill_to_name)}`
  );
  pdfDoc.setCreator('TSL Sustainability Platform PDF Engine');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4 portrait
  const pageHeight = 841.89;
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  const rightX = pageWidth - margin;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight;

  const ensureSpace = (needed: number) => {
    if (y - needed < 66) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  // 1. Header Banner
  const headerHeight = 92;
  page.drawRectangle({
    x: 0,
    y: pageHeight - headerHeight,
    width: pageWidth,
    height: headerHeight,
    color: COLOR_FOREST,
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - headerHeight,
    width: pageWidth,
    height: 4,
    color: COLOR_GOLD,
  });

  page.drawText(safePdfText(site.org_name || 'TSL Sustainability & TSL Academy'), {
    x: margin,
    y: pageHeight - 36,
    size: 16,
    font: fontBold,
    color: COLOR_WHITE,
  });
  const orgSubline = [
    site.org_tin ? `GRA TIN: ${site.org_tin}` : '',
    site.email || '',
    site.phone || '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (orgSubline) {
    page.drawText(safePdfText(orgSubline).slice(0, 90), {
      x: margin,
      y: pageHeight - 54,
      size: 8.5,
      font: fontRegular,
      color: COLOR_MINT_TEXT,
    });
  }
  const addressLine = [
    site.address || '',
    site.ghana_post_gps ? `GhanaPostGPS: ${site.ghana_post_gps}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  if (addressLine) {
    page.drawText(safePdfText(addressLine).slice(0, 96), {
      x: margin,
      y: pageHeight - 68,
      size: 8,
      font: fontRegular,
      color: COLOR_MINT_TEXT,
    });
  }

  const isApprovedPo = invoice.po_approval_status === 'approved';
  const docTitle =
    invoice.status === 'paid'
      ? 'OFFICIAL TAX INVOICE'
      : isApprovedPo
        ? 'CORPORATE PO INVOICE'
        : 'OFFICIAL INVOICE';
  drawRightAligned(page, docTitle, rightX, pageHeight - 34, fontBold, 9.5, COLOR_MINT_TEXT);
  drawRightAligned(page, invoice.invoice_number, rightX, pageHeight - 54, fontBold, 15, COLOR_WHITE);

  const statusMeta: Record<
    InvoiceRecord['status'],
    { label: string; bg: ReturnType<typeof rgb>; txt: ReturnType<typeof rgb> }
  > = {
    paid: {
      label: safePdfText(stampsCfg.paid_label || 'PAID').toUpperCase(),
      bg: COLOR_EMERALD_BG,
      txt: COLOR_EMERALD_TXT,
    },
    issued: {
      label: isApprovedPo
        ? safePdfText(stampsCfg.approved_po_label || 'APPROVED CORPORATE PO').toUpperCase()
        : safePdfText(stampsCfg.proforma_label || 'PROFORMA INVOICE').toUpperCase(),
      bg: isApprovedPo ? COLOR_TEAL_BG : COLOR_AMBER_BG,
      txt: isApprovedPo ? COLOR_TEAL : COLOR_AMBER_TXT,
    },
    partially_paid: { label: 'PARTIALLY PAID', bg: COLOR_AMBER_BG, txt: COLOR_AMBER_TXT },
    overdue: { label: 'OVERDUE', bg: COLOR_RED_BG, txt: COLOR_RED_TXT },
    void: { label: 'VOID / REFUNDED', bg: COLOR_SURFACE, txt: COLOR_SLATE },
    draft: { label: 'DRAFT', bg: COLOR_SURFACE, txt: COLOR_SLATE },
  };
  const badge = statusMeta[invoice.status] || statusMeta.issued;
  if (stampsCfg.show_status_stamp) {
    const badgeW = fontBold.widthOfTextAtSize(badge.label, 7.5) + 14;
    page.drawRectangle({
      x: rightX - badgeW,
      y: pageHeight - 77,
      width: badgeW,
      height: 15,
      color: badge.bg,
      borderColor: badge.txt,
      borderWidth: 0.75,
    });
    page.drawText(badge.label, {
      x: rightX - badgeW + 7,
      y: pageHeight - 72.5,
      size: 7.5,
      font: fontBold,
      color: badge.txt,
    });
  }

  y = pageHeight - headerHeight - 22;

  // 2. Bill-To & Invoice Metadata Row
  const leftStartY = y;
  page.drawText('BILLED TO', { x: margin, y, size: 8, font: fontBold, color: COLOR_TEAL });
  y -= 14;
  page.drawText(safePdfText(invoice.bill_to_name), {
    x: margin,
    y,
    size: 11.5,
    font: fontBold,
    color: COLOR_INK,
  });
  y -= 13;
  const billToLines = [
    invoice.bill_to_organization,
    invoice.bill_to_email,
    invoice.bill_to_phone,
    invoice.bill_to_address,
    invoice.bill_to_tin ? `Client TIN: ${invoice.bill_to_tin}` : null,
  ].filter(Boolean) as string[];
  for (const line of billToLines) {
    for (const wrapped of wrapText(line, fontRegular, 9, 260)) {
      page.drawText(wrapped, { x: margin, y, size: 9, font: fontRegular, color: COLOR_SLATE });
      y -= 12;
    }
  }

  let rightY = leftStartY;
  const termsLabelMap: Record<string, string> = {
    immediate: 'Immediate Settlement',
    net_15: 'Net-15 Corporate Terms',
    net_30: 'Net-30 Corporate Terms',
  };
  const poStatusLabelMap: Record<string, string> = {
    not_required: '',
    pending_review: 'Pending Finance Review',
    approved: 'Approved',
    rejected: 'Rejected',
  };

  const metaRows: [string, string][] = [
    ['Issued Date:', formatDateShort(invoice.issued_at)],
    ...(invoice.due_date ? [['Due Date:', formatDateShort(invoice.due_date)] as [string, string]] : []),
    ...(invoice.paid_at ? [['Paid Date:', formatDateShort(invoice.paid_at)] as [string, string]] : []),
    ...(invoice.payment_reference
      ? [['Payment Ref:', invoice.payment_reference] as [string, string]]
      : []),
    ...(invoice.payment_terms && invoice.payment_terms !== 'immediate'
      ? [
          [
            'Payment Terms:',
            termsLabelMap[invoice.payment_terms] || invoice.payment_terms,
          ] as [string, string],
        ]
      : []),
    ...(invoice.po_number ? [['Purchase Order:', invoice.po_number] as [string, string]] : []),
    ...(invoice.po_approval_status && invoice.po_approval_status !== 'not_required'
      ? [
          [
            'PO Status:',
            poStatusLabelMap[invoice.po_approval_status] || invoice.po_approval_status,
          ] as [string, string],
        ]
      : []),
  ];

  for (const [label, val] of metaRows) {
    drawRightAligned(page, `${label} ${val}`, rightX, rightY, fontRegular, 9, COLOR_SLATE);
    rightY -= 13;
  }

  y = Math.min(y, rightY) - 10;

  // 3. Programme / Event Callout
  if (event?.title) {
    ensureSpace(34);
    page.drawRectangle({
      x: margin,
      y: y - 24,
      width: contentWidth,
      height: 26,
      color: COLOR_SURFACE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    });
    page.drawRectangle({
      x: margin,
      y: y - 24,
      width: 3.5,
      height: 26,
      color: COLOR_TEAL,
    });
    const evLine = `Programme / Event: ${event.title}${event.location_name ? ` - ${event.location_name}` : ''}`;
    page.drawText(safePdfText(evLine).slice(0, 96), {
      x: margin + 10,
      y: y - 14.5,
      size: 9,
      font: fontBold,
      color: COLOR_INK,
    });
    y -= 36;
  }

  // 4. Line Items Table
  ensureSpace(60);
  const colDescX = margin + 8;
  const colQtyRight = margin + contentWidth - 180;
  const colUnitRight = margin + contentWidth - 92;
  const colTotalRight = rightX - 8;

  page.drawRectangle({
    x: margin,
    y: y - 20,
    width: contentWidth,
    height: 22,
    color: COLOR_TEAL,
  });
  page.drawText('DESCRIPTION', { x: colDescX, y: y - 13, size: 8, font: fontBold, color: COLOR_WHITE });
  drawRightAligned(page, 'QTY', colQtyRight, y - 13, fontBold, 8, COLOR_WHITE);
  drawRightAligned(page, 'UNIT PRICE', colUnitRight, y - 13, fontBold, 8, COLOR_WHITE);
  drawRightAligned(page, 'AMOUNT', colTotalRight, y - 13, fontBold, 8, COLOR_WHITE);
  y -= 22;

  for (let i = 0; i < invoice.line_items.length; i += 1) {
    const item = invoice.line_items[i];
    const descLines = wrapText(item.description, fontRegular, 9, contentWidth - 210);
    if (item.ticket_code) {
      descLines.push(`Ticket Ref: ${safePdfText(item.ticket_code)}`);
    }
    const rowHeight = Math.max(22, descLines.length * 12 + 8);
    ensureSpace(rowHeight + 10);

    if (i % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: y - rowHeight,
        width: contentWidth,
        height: rowHeight,
        color: COLOR_SURFACE,
      });
    }
    page.drawLine({
      start: { x: margin, y: y - rowHeight },
      end: { x: rightX, y: y - rowHeight },
      thickness: 0.5,
      color: COLOR_BORDER,
    });

    let lineY = y - 13;
    for (let li = 0; li < descLines.length; li += 1) {
      const isTicket = item.ticket_code && li === descLines.length - 1;
      page.drawText(descLines[li], {
        x: colDescX,
        y: lineY,
        size: isTicket ? 7.8 : 9,
        font: li === 0 ? fontBold : fontRegular,
        color: isTicket ? COLOR_MUTED : COLOR_INK,
      });
      lineY -= 11.5;
    }

    drawRightAligned(page, String(item.quantity), colQtyRight, y - 13, fontRegular, 9, COLOR_SLATE);
    drawRightAligned(
      page,
      formatMoney(item.unit_price, invoice.currency),
      colUnitRight,
      y - 13,
      fontRegular,
      9,
      COLOR_SLATE
    );
    drawRightAligned(
      page,
      formatMoney(item.total, invoice.currency),
      colTotalRight,
      y - 13,
      fontBold,
      9,
      COLOR_INK
    );
    y -= rowHeight;
  }

  y -= 14;

  // 5. Totals & Ghana GRA Statutory Tax Breakdown
  const tb = invoice.tax_breakdown as Partial<GhanaTaxBreakdown>;
  const summaryRows: { label: string; value: string; bold?: boolean; accent?: boolean }[] = [
    { label: 'Subtotal', value: formatMoney(invoice.subtotal, invoice.currency) },
  ];
  if (invoice.discount_total > 0) {
    summaryRows.push({
      label: 'Group / Early-Bird / Voucher Discount',
      value: `-${formatMoney(invoice.discount_total, invoice.currency)}`,
    });
  }
  if (tb && tb.enabled && Number(tb.total_tax ?? 0) > 0) {
    if (Number(tb.nhil_amount ?? 0) > 0) {
      summaryRows.push({
        label: `NHIL (${Number(tb.nhil_rate ?? 2.5)}%)`,
        value: formatMoney(tb.nhil_amount, invoice.currency),
      });
    }
    if (Number(tb.getfund_amount ?? 0) > 0) {
      summaryRows.push({
        label: `GETFund Levy (${Number(tb.getfund_rate ?? 2.5)}%)`,
        value: formatMoney(tb.getfund_amount, invoice.currency),
      });
    }
    if (Number(tb.covid_levy_amount ?? 0) > 0) {
      summaryRows.push({
        label: `COVID-19 Health Levy (${Number(tb.covid_levy_rate ?? 1)}%)`,
        value: formatMoney(tb.covid_levy_amount, invoice.currency),
      });
    }
    if (Number(tb.vat_amount ?? 0) > 0) {
      summaryRows.push({
        label: `VAT (${Number(tb.vat_rate ?? 15)}%)`,
        value: formatMoney(tb.vat_amount, invoice.currency),
      });
    }
  } else if (invoice.tax_amount > 0) {
    summaryRows.push({
      label: `Statutory Tax (${invoice.tax_rate}%)`,
      value: formatMoney(invoice.tax_amount, invoice.currency),
    });
  }

  const balanceDue = Math.max(0, invoice.total_amount - invoice.amount_paid);
  summaryRows.push({
    label: 'TOTAL AMOUNT',
    value: formatMoney(invoice.total_amount, invoice.currency),
    bold: true,
    accent: true,
  });
  summaryRows.push({
    label: 'Amount Paid',
    value: formatMoney(invoice.amount_paid, invoice.currency),
  });
  summaryRows.push({
    label: 'Balance Due',
    value: formatMoney(balanceDue, invoice.currency),
    bold: true,
  });

  ensureSpace(summaryRows.length * 16 + 20);
  const summaryLabelX = margin + contentWidth * 0.46;

  // Optional crisp Status Stamp box positioned on the left opposite the totals block
  if (stampsCfg.show_status_stamp && (invoice.status === 'paid' || isApprovedPo || invoice.status === 'issued')) {
    const stampText = badge.label;
    const stampW = Math.min(200, Math.max(120, fontBold.widthOfTextAtSize(stampText, 11) + 26));
    const stampY = y - 34;
    page.drawRectangle({
      x: margin,
      y: stampY,
      width: stampW,
      height: 34,
      color: badge.bg,
      borderColor: badge.txt,
      borderWidth: 1.8,
    });
    drawCentered(page, stampText, margin + stampW / 2, stampY + 13, fontBold, 11, badge.txt);
    drawCentered(
      page,
      invoice.status === 'paid'
        ? formatDateShort(invoice.paid_at || invoice.issued_at)
        : invoice.invoice_number,
      margin + stampW / 2,
      stampY + 4,
      fontRegular,
      7,
      badge.txt
    );
  }

  for (const row of summaryRows) {
    if (row.accent) {
      page.drawLine({
        start: { x: summaryLabelX, y: y + 10 },
        end: { x: rightX, y: y + 10 },
        thickness: 1.25,
        color: COLOR_TEAL,
      });
      y -= 4;
    }
    page.drawText(safePdfText(row.label), {
      x: summaryLabelX,
      y,
      size: row.accent ? 10.5 : 9,
      font: row.bold ? fontBold : fontRegular,
      color: row.accent ? COLOR_FOREST : COLOR_SLATE,
    });
    drawRightAligned(
      page,
      row.value,
      rightX,
      y,
      row.bold ? fontBold : fontRegular,
      row.accent ? 11 : 9,
      row.accent ? COLOR_TEAL : COLOR_INK
    );
    y -= row.accent ? 17 : 14;
  }

  // 6. Installment Payment History
  if (payments.length > 0) {
    y -= 10;
    ensureSpace(34 + payments.length * 14);
    page.drawText('RECORDED INSTALLMENTS & PAYMENTS', {
      x: margin,
      y,
      size: 8.5,
      font: fontBold,
      color: COLOR_TEAL,
    });
    y -= 14;
    for (const p of payments) {
      const line = `${formatDateShort(p.received_at)}  |  ${p.payment_method.replace(/_/g, ' ').toUpperCase()}${p.reference ? `  |  Ref: ${p.reference}` : ''}`;
      page.drawText(safePdfText(line).slice(0, 76), {
        x: margin,
        y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_SLATE,
      });
      drawRightAligned(
        page,
        formatMoney(p.amount, p.currency),
        rightX,
        y,
        fontBold,
        8.5,
        COLOR_EMERALD_TXT
      );
      y -= 13;
    }
  }

  // 7. Credit Notes / Refund Adjustments
  if (creditNotes.length > 0) {
    y -= 8;
    ensureSpace(34 + creditNotes.length * 14);
    page.drawText('CREDIT NOTES & REFUND ADJUSTMENTS', {
      x: margin,
      y,
      size: 8.5,
      font: fontBold,
      color: COLOR_RED_TXT,
    });
    y -= 14;
    for (const cn of creditNotes) {
      const line = `${cn.credit_note_number} (${cn.status.toUpperCase()}) - ${cn.reason}`;
      page.drawText(safePdfText(line).slice(0, 76), {
        x: margin,
        y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_SLATE,
      });
      drawRightAligned(
        page,
        `-${formatMoney(cn.amount, cn.currency)}`,
        rightX,
        y,
        fontBold,
        8.5,
        COLOR_RED_TXT
      );
      y -= 13;
    }
  }

  // 8. Multi-Currency Bank & Mobile Money Settlement Details
  const bank = invoice.bank_details || {};
  const bankName = resolvedAcct.bank_name || bank.bank_name || '';
  const accountName = resolvedAcct.account_name || bank.account_name || '';
  const accountNumber = resolvedAcct.account_number || bank.account_number || '';
  const branch = resolvedAcct.branch || bank.branch || '';
  const swiftCode = resolvedAcct.swift_code || bank.swift_code || '';
  const momoParts = [
    resolvedAcct.momo_network ? resolvedAcct.momo_network : '',
    resolvedAcct.momo_number || bank.momo_number || '',
    resolvedAcct.momo_merchant_id ? `Merchant ID: ${resolvedAcct.momo_merchant_id}` : '',
  ].filter(Boolean);

  const bankLines = [
    bankName ? `Bank: ${bankName}` : '',
    branch ? `Branch: ${branch}` : '',
    accountName ? `Account Name: ${accountName}` : '',
    accountNumber ? `Account No.: ${accountNumber}` : '',
    swiftCode ? `SWIFT / BIC: ${swiftCode}` : '',
    momoParts.length > 0 ? `Mobile Money: ${momoParts.join(' - ')}` : '',
    `Payment Reference: ${invoice.invoice_number}`,
  ].filter(Boolean);

  if (invoice.status !== 'paid' && bankLines.length > 1) {
    y -= 10;
    const boxH = bankLines.length * 12 + 24;
    ensureSpace(boxH + 10);
    page.drawRectangle({
      x: margin,
      y: y - boxH,
      width: contentWidth,
      height: boxH,
      color: COLOR_SURFACE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    });
    const acctHeader = `${resolvedAcct.label || 'SETTLEMENT ACCOUNT'} (${resolvedAcct.currency || invoice.currency})`.toUpperCase();
    page.drawText(safePdfText(acctHeader).slice(0, 80), {
      x: margin + 10,
      y: y - 14,
      size: 8,
      font: fontBold,
      color: COLOR_TEAL,
    });
    let by = y - 27;
    for (const bl of bankLines) {
      page.drawText(safePdfText(bl), {
        x: margin + 10,
        y: by,
        size: 8.5,
        font: bl.startsWith('Payment Reference:') ? fontBold : fontRegular,
        color: COLOR_INK,
      });
      by -= 12;
    }
    y -= boxH + 10;
  }

  // 9. Per-Invoice-Type Custom Terms + Refund & Dispute Policy Footer
  const customFooterTerms =
    invoice.status === 'paid'
      ? stampsCfg.footer_terms_tax
      : isApprovedPo || invoice.po_number
        ? stampsCfg.footer_terms_po
        : stampsCfg.footer_terms_proforma;
  const termsLines = wrapText(customFooterTerms, fontRegular, 7.8, contentWidth - 16).slice(0, 3);
  const policyText =
    site.refund_policy?.policy_summary ||
    'Refunds and billing disputes follow the published TSL Sustainability Refund & Payment Dispute Policy.';
  const policyLines = wrapText(policyText, fontRegular, 7.8, contentWidth - 16).slice(0, 3);

  ensureSpace((termsLines.length + policyLines.length) * 10 + 56);

  page.drawLine({
    start: { x: margin, y },
    end: { x: rightX, y },
    thickness: 0.75,
    color: COLOR_BORDER,
  });
  y -= 13;

  if (termsLines.length > 0) {
    page.drawText('INVOICE SETTLEMENT TERMS', {
      x: margin,
      y,
      size: 7.8,
      font: fontBold,
      color: COLOR_TEAL,
    });
    y -= 10;
    for (const tl of termsLines) {
      page.drawText(tl, { x: margin, y, size: 7.8, font: fontRegular, color: COLOR_SLATE });
      y -= 10;
    }
    y -= 4;
  }

  page.drawText('REFUND & PAYMENT DISPUTE POLICY', {
    x: margin,
    y,
    size: 7.8,
    font: fontBold,
    color: COLOR_SLATE,
  });
  y -= 10;
  for (const pl of policyLines) {
    page.drawText(pl, { x: margin, y, size: 7.8, font: fontRegular, color: COLOR_MUTED });
    y -= 10;
  }
  page.drawText(
    safePdfText(
      `Pass & Payment Support Portal: ${siteUrl}/my-pass  |  Generated electronically by ${site.org_name}`
    ),
    {
      x: margin,
      y: Math.max(24, y - 6),
      size: 7.5,
      font: fontRegular,
      color: COLOR_MUTED,
    }
  );

  return pdfDoc.save();
}

export interface OfficialCertificateTemplateLike {
  orientation?: 'landscape' | 'portrait' | null;
  title_text?: string | null;
  subtitle_text?: string | null;
  body_template?: string | null;
  footer_note?: string | null;
  cpd_hours_label?: string | null;
  seal_text?: string | null;
  signatories?: unknown;
  serial_prefix?: string | null;
  accreditation_code?: string | null;
  validity_years?: number | null;
  font_pairing?: string | null;
  stamp_mode?: string | null;
  stamp_image_url?: string | null;
  watermark_enabled?: boolean | null;
  watermark_image_url?: string | null;
  watermark_opacity?: number | null;
  partner_branding_config?: unknown;
}

export interface OfficialCertificatePdfInput {
  certificate: {
    certificate_code: string;
    recipient_name: string;
    organization?: string | null;
    program_title: string;
    completion_date?: string | null;
    issue_date?: string | null;
    valid_until?: string | null;
    template_snapshot?: unknown;
    rendered_metadata?: unknown;
  };
  template?: OfficialCertificateTemplateLike | null;
  site?: {
    org_name?: string | null;
    address?: string | null;
  } | null;
  siteUrl?: string;
}

function resolveFrozenTemplate(
  snapshotRaw: unknown,
  liveTemplate?: OfficialCertificateTemplateLike | null
): OfficialCertificateTemplateLike {
  const snap =
    snapshotRaw && typeof snapshotRaw === 'object' && !Array.isArray(snapshotRaw)
      ? (snapshotRaw as OfficialCertificateTemplateLike)
      : null;
  if (!snap) return liveTemplate ?? {};
  // Frozen snapshot strictly takes precedence over live template edits
  return {
    ...(liveTemplate ?? {}),
    ...snap,
  };
}

function drawPartnerCrestBox(params: {
  page: PDFPage;
  x: number;
  y: number;
  width: number;
  height: number;
  item: CertificatePartnerLogoItem;
  embeddedImage: PDFImage | null;
  fontBold: PDFFont;
  fontRegular: PDFFont;
  monochrome?: boolean;
  darkSurface?: boolean;
}): void {
  const { page, x, y, width, height, item, embeddedImage, fontBold, fontRegular, monochrome, darkSurface } =
    params;

  const bg = darkSurface ? COLOR_WHITE : COLOR_SURFACE;
  const borderCol = monochrome ? COLOR_BORDER : darkSurface ? COLOR_GOLD : COLOR_BORDER;
  const textCol = monochrome ? COLOR_SLATE : COLOR_FOREST;

  page.drawRectangle({
    x,
    y,
    width,
    height,
    color: bg,
    borderColor: borderCol,
    borderWidth: 0.75,
  });

  if (embeddedImage) {
    const dims = embeddedImage.scaleToFit(width - 10, height - 8);
    page.drawImage(embeddedImage, {
      x: x + (width - dims.width) / 2,
      y: y + (height - dims.height) / 2,
      width: dims.width,
      height: dims.height,
    });
    return;
  }

  // Crisp institutional typographic crest pill fallback when logo is WebP
  const nameClean = safePdfText(item.name);
  const roleClean = item.role_label ? safePdfText(item.role_label) : '';
  const maxLines = roleClean ? 1 : 2;
  const lines = wrapText(nameClean, fontBold, 7.2, width - 10).slice(0, maxLines);

  if (roleClean) {
    drawCentered(
      page,
      lines[0] || nameClean.slice(0, 22),
      x + width / 2,
      y + height / 2 + 1,
      fontBold,
      7.2,
      textCol
    );
    drawCentered(
      page,
      roleClean.slice(0, 24),
      x + width / 2,
      y + height / 2 - 8,
      fontRegular,
      6.2,
      COLOR_MUTED
    );
  } else if (lines.length === 2) {
    drawCentered(page, lines[0], x + width / 2, y + height / 2 + 1.5, fontBold, 7, textCol);
    drawCentered(page, lines[1], x + width / 2, y + height / 2 - 7.5, fontBold, 7, textCol);
  } else {
    drawCentered(
      page,
      lines[0] || nameClean.slice(0, 24),
      x + width / 2,
      y + height / 2 - 2.5,
      fontBold,
      7.2,
      textCol
    );
  }
}

/**
 * Generates an executive archival single-page A4 Certificate PDF via `pdf-lib` with full
 * institutional parity: frozen `template_snapshot` precedence, Header Co-Issuers (max 2),
 * Client Co-Brand banner (max 1), Footer Sponsor Strip (max 6), Accreditation Code,
 * Valid Until date, Font Pairing, Stamp/Seal Mode, Subtle Watermark, and embedded QR PNG.
 */
export async function generateOfficialCertificatePdf(
  input: OfficialCertificatePdfInput
): Promise<Uint8Array> {
  const { certificate, site } = input;
  const template = resolveFrozenTemplate(certificate.template_snapshot, input.template);
  const partnerCfg = normalizePartnerBrandingConfig(template.partner_branding_config);
  const fontPairing = normalizeCertificateFontPairing(template.font_pairing);
  const stampMode = normalizeCertificateStampMode(template.stamp_mode);
  const watermarkEnabled = Boolean(template.watermark_enabled);
  const watermarkOpacity = normalizeWatermarkOpacity(template.watermark_opacity);

  const siteUrl = input.siteUrl || getSiteUrl();
  const verifyUrl = `${siteUrl}/verify/${encodeURIComponent(certificate.certificate_code)}`;
  const isPortrait = template.orientation === 'portrait';
  const pageWidth = isPortrait ? 595.28 : 841.89;
  const pageHeight = isPortrait ? 841.89 : 595.28;
  const centerX = pageWidth / 2;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`TSL Certificate ${safePdfText(certificate.certificate_code)}`);
  pdfDoc.setAuthor(safePdfText(site?.org_name || 'TSL Sustainability & TSL Academy'));
  pdfDoc.setSubject(
    `${safePdfText(certificate.program_title)} - ${safePdfText(certificate.recipient_name)}`
  );
  pdfDoc.setCreator('TSL Academy Credential Registry');

  // Font pairing resolution
  const fontHelvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontHelveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontHelveticaOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const fontTimes = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const fontTimesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  const fontHeading =
    fontPairing === 'executive_sans' ? fontHelveticaBold : fontTimesBold;
  const fontSubtitleItalic =
    fontPairing === 'executive_sans' ? fontHelveticaOblique : fontTimesItalic;
  const fontBody =
    fontPairing === 'academic_classic' ? fontTimes : fontHelvetica;
  const fontBodyBold =
    fontPairing === 'academic_classic' ? fontTimesBold : fontHelveticaBold;

  const page = pdfDoc.addPage([pageWidth, pageHeight]);

  // 1. Parchment Background & Subtle Centered Watermark
  page.drawRectangle({
    x: 0,
    y: 0,
    width: pageWidth,
    height: pageHeight,
    color: rgb(252 / 255, 253 / 255, 251 / 255),
  });

  if (watermarkEnabled) {
    const wmImg = await tryEmbedTrustedImage(pdfDoc, template.watermark_image_url);
    if (wmImg) {
      const wmDims = wmImg.scaleToFit(isPortrait ? 240 : 280, isPortrait ? 240 : 280);
      page.drawImage(wmImg, {
        x: centerX - wmDims.width / 2,
        y: pageHeight / 2 - wmDims.height / 2,
        width: wmDims.width,
        height: wmDims.height,
        opacity: watermarkOpacity,
      });
    } else {
      // Subtle vector institutional crest watermark at configured opacity (0.02..0.12)
      const wmRadius = isPortrait ? 110 : 120;
      page.drawCircle({
        x: centerX,
        y: pageHeight / 2,
        size: wmRadius,
        borderColor: COLOR_FOREST,
        borderWidth: 2,
        borderOpacity: watermarkOpacity,
      });
      page.drawCircle({
        x: centerX,
        y: pageHeight / 2,
        size: wmRadius - 14,
        borderColor: COLOR_GOLD,
        borderWidth: 1.2,
        borderOpacity: watermarkOpacity,
      });
      const wmText = 'TSL ACADEMY';
      const wmWidth = fontHeading.widthOfTextAtSize(wmText, 24);
      page.drawText(wmText, {
        x: centerX - wmWidth / 2,
        y: pageHeight / 2 - 8,
        size: 24,
        font: fontHeading,
        color: COLOR_FOREST,
        opacity: watermarkOpacity,
      });
    }
  }

  // Double executive border frame
  const outerPad = 24;
  page.drawRectangle({
    x: outerPad,
    y: outerPad,
    width: pageWidth - outerPad * 2,
    height: pageHeight - outerPad * 2,
    borderColor: COLOR_FOREST,
    borderWidth: 3,
  });
  page.drawRectangle({
    x: outerPad + 8,
    y: outerPad + 8,
    width: pageWidth - (outerPad + 8) * 2,
    height: pageHeight - (outerPad + 8) * 2,
    borderColor: COLOR_GOLD,
    borderWidth: 1.25,
  });

  // Pre-fetch trusted PNG/JPG images concurrently (strictly Storage-hosted only!)
  const [headerImgs, clientImg, footerImgs, stampImg] = await Promise.all([
    Promise.all(partnerCfg.header_co_issuers.map((p) => tryEmbedTrustedImage(pdfDoc, p.logo_url))),
    partnerCfg.client_co_brand
      ? tryEmbedTrustedImage(pdfDoc, partnerCfg.client_co_brand.logo_url)
      : Promise.resolve(null),
    Promise.all(partnerCfg.footer_sponsors.map((p) => tryEmbedTrustedImage(pdfDoc, p.logo_url))),
    stampMode === 'uploaded_stamp'
      ? tryEmbedTrustedImage(pdfDoc, template.stamp_image_url)
      : Promise.resolve(null),
  ]);

  // 2. Top Institutional Header + Header Co-Issuers (max 2)
  const hasHeaderCoIssuers = partnerCfg.header_co_issuers.length > 0;
  const topY = pageHeight - 74;
  const ribbonW = hasHeaderCoIssuers
    ? Math.min(340, pageWidth - 360)
    : Math.min(460, pageWidth - 140);

  page.drawRectangle({
    x: centerX - ribbonW / 2,
    y: topY,
    width: ribbonW,
    height: 26,
    color: COLOR_FOREST,
  });
  drawCentered(
    page,
    (site?.org_name || 'TSL SUSTAINABILITY & TSL ACADEMY').toUpperCase(),
    centerX,
    topY + 9,
    fontHelveticaBold,
    hasHeaderCoIssuers ? 9.2 : 10.5,
    COLOR_WHITE
  );

  if (hasHeaderCoIssuers) {
    const coW = isPortrait ? 92 : 118;
    const coH = 30;
    const coY = topY - 2;
    const first = partnerCfg.header_co_issuers[0];
    drawPartnerCrestBox({
      page,
      x: outerPad + 22,
      y: coY,
      width: coW,
      height: coH,
      item: first,
      embeddedImage: headerImgs[0],
      fontBold: fontHelveticaBold,
      fontRegular: fontHelvetica,
      darkSurface: true,
    });
    if (partnerCfg.header_co_issuers.length > 1) {
      const second = partnerCfg.header_co_issuers[1];
      drawPartnerCrestBox({
        page,
        x: pageWidth - outerPad - 22 - coW,
        y: coY,
        width: coW,
        height: coH,
        item: second,
        embeddedImage: headerImgs[1],
        fontBold: fontHelveticaBold,
        fontRegular: fontHelvetica,
        darkSurface: true,
      });
    }
  }

  // 3. Title, Subtitle & Gold Divider
  const hasFooterSponsors = partnerCfg.footer_sponsors.length > 0;
  const hasClientBanner = Boolean(partnerCfg.client_co_brand);
  const compactFactor = (hasFooterSponsors ? 1 : 0) + (hasClientBanner ? 1 : 0);

  const titleText = template.title_text || 'Certificate of Executive Completion';
  const subtitleText =
    template.subtitle_text || 'ISSB & SUSTAINABILITY CAPACITY BUILDING CREDENTIAL';
  const titleY = topY - (compactFactor >= 2 ? 32 : 38);
  drawCentered(
    page,
    titleText,
    centerX,
    titleY,
    fontHeading,
    isPortrait ? 24 : compactFactor >= 2 ? 26 : 29,
    COLOR_FOREST
  );
  drawCentered(
    page,
    subtitleText.toUpperCase(),
    centerX,
    titleY - 18,
    fontHelveticaBold,
    8.5,
    COLOR_TEAL
  );

  const dividerY = titleY - 29;
  page.drawLine({
    start: { x: centerX - 110, y: dividerY },
    end: { x: centerX + 110, y: dividerY },
    thickness: 1.5,
    color: COLOR_GOLD,
  });

  // 4. Optional Client Co-Brand Banner (max 1)
  let cursorY = dividerY - 18;
  if (partnerCfg.client_co_brand) {
    const client = partnerCfg.client_co_brand;
    const prefix = client.role_label || 'Executive Programme Delivered For';
    const bannerText = `${prefix}: ${client.name}`;
    const bannerW = Math.min(pageWidth - 150, Math.max(250, fontBodyBold.widthOfTextAtSize(safePdfText(bannerText), 8.8) + (clientImg ? 56 : 32)));
    const bannerH = 22;
    const bx = centerX - bannerW / 2;
    const by = cursorY - 10;

    page.drawRectangle({
      x: bx,
      y: by,
      width: bannerW,
      height: bannerH,
      color: COLOR_TEAL_BG,
      borderColor: COLOR_TEAL,
      borderWidth: 0.75,
    });
    if (clientImg) {
      const dims = clientImg.scaleToFit(24, 16);
      page.drawImage(clientImg, {
        x: bx + 8,
        y: by + (bannerH - dims.height) / 2,
        width: dims.width,
        height: dims.height,
      });
      page.drawText(safePdfText(bannerText).slice(0, 74), {
        x: bx + 14 + dims.width,
        y: by + 7.5,
        size: 8.6,
        font: fontBodyBold,
        color: COLOR_FOREST,
      });
    } else {
      drawCentered(page, bannerText.slice(0, 80), centerX, by + 7.5, fontBodyBold, 8.6, COLOR_FOREST);
    }
    cursorY = by - 16;
  }

  // 5. Recipient & Programme Block
  drawCentered(page, 'THIS IS TO CERTIFY THAT', centerX, cursorY, fontBody, 9, COLOR_MUTED);
  cursorY -= compactFactor >= 2 ? 30 : 34;
  drawCentered(
    page,
    certificate.recipient_name,
    centerX,
    cursorY,
    fontHeading,
    isPortrait ? 24 : 30,
    COLOR_INK
  );
  if (certificate.organization) {
    cursorY -= 19;
    drawCentered(page, certificate.organization, centerX, cursorY, fontSubtitleItalic, 12.5, COLOR_SLATE);
  }

  cursorY -= compactFactor >= 2 ? 20 : 24;
  drawCentered(
    page,
    'has successfully completed the executive training programme',
    centerX,
    cursorY,
    fontBody,
    10.5,
    COLOR_SLATE
  );

  const progSize = isPortrait ? 17 : 20;
  const progLines = wrapText(certificate.program_title, fontHeading, progSize, pageWidth - 150);
  cursorY -= 25;
  for (const pl of progLines.slice(0, 2)) {
    drawCentered(page, pl, centerX, cursorY, fontHeading, progSize, COLOR_TEAL);
    cursorY -= 23;
  }

  // 6. Dates, CPD Credits, Accreditation Code & Valid Until
  const metaObj =
    certificate.rendered_metadata &&
    typeof certificate.rendered_metadata === 'object' &&
    !Array.isArray(certificate.rendered_metadata)
      ? (certificate.rendered_metadata as Record<string, unknown>)
      : {};
  const cpdLabel =
    (typeof metaObj.cpd_hours === 'string' && metaObj.cpd_hours.trim()) ||
    template.cpd_hours_label ||
    '';
  const accreditationCode = (template.accreditation_code || '').trim();
  const validUntil = (certificate.valid_until || '').trim();

  const dateParts = [
    `Completed: ${formatDateShort(certificate.completion_date || certificate.issue_date)}`,
    `Issued: ${formatDateShort(certificate.issue_date)}`,
    validUntil ? `Valid Until: ${formatDateShort(validUntil)}` : '',
  ].filter(Boolean);
  drawCentered(page, dateParts.join('   |   '), centerX, cursorY - 4, fontBody, 9.5, COLOR_SLATE);

  const badgeParts = [
    cpdLabel ? `CPD Credit: ${cpdLabel}` : '',
    accreditationCode ? `Accreditation: ${accreditationCode}` : '',
  ].filter(Boolean);
  if (badgeParts.length > 0) {
    drawCentered(
      page,
      badgeParts.join('   |   '),
      centerX,
      cursorY - 19,
      fontBodyBold,
      9.2,
      COLOR_FOREST
    );
  }

  // 7. Signatories + Corporate Stamp/Seal + Live QR PNG
  const rawSigs = Array.isArray(template.signatories) ? template.signatories : [];
  const parsedSigs: { name: string; title: string }[] = rawSigs
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const name = typeof rec.name === 'string' ? rec.name.trim() : '';
      const title = typeof rec.title === 'string' ? rec.title.trim() : '';
      return name ? { name, title } : null;
    })
    .filter((s): s is { name: string; title: string } => Boolean(s))
    .slice(0, 2);

  const signatories =
    parsedSigs.length > 0
      ? parsedSigs
      : [
          { name: 'Dr. Ing. Shelter Lotsu', title: 'Chief Executive Officer, TSL Sustainability' },
          { name: 'Executive Education Board', title: 'TSL Academy, Accra, Ghana' },
        ];

  const sigLineY = hasFooterSponsors ? 156 : 126;
  const qrSize = hasFooterSponsors ? 68 : 76;
  const qrX = pageWidth - outerPad - 22 - qrSize;
  const qrY = sigLineY - 38;

  const hasSeal = stampMode !== 'none';
  const sealReserve = hasSeal ? 86 : 12;
  const sigAreaRight = qrX - sealReserve - 16;
  const sigLeftX = outerPad + 36;
  const sigWidth = Math.min(
    190,
    Math.max(120, (sigAreaRight - sigLeftX - 24) / Math.max(1, signatories.length))
  );

  signatories.forEach((sig, idx) => {
    const sx = sigLeftX + idx * (sigWidth + 24);
    page.drawLine({
      start: { x: sx, y: sigLineY },
      end: { x: sx + sigWidth, y: sigLineY },
      thickness: 0.9,
      color: COLOR_SLATE,
    });
    drawCentered(page, sig.name, sx + sigWidth / 2, sigLineY - 14, fontHelveticaBold, 9, COLOR_INK);
    if (sig.title) {
      drawCentered(
        page,
        sig.title,
        sx + sigWidth / 2,
        sigLineY - 26,
        fontHelvetica,
        7.6,
        COLOR_MUTED
      );
    }
  });

  // Corporate Stamp / Seal
  if (hasSeal) {
    const sealCenterX = qrX - 48;
    const sealCenterY = sigLineY - 6;
    if (stampMode === 'uploaded_stamp' && stampImg) {
      const dims = stampImg.scaleToFit(64, 64);
      page.drawImage(stampImg, {
        x: sealCenterX - dims.width / 2,
        y: sealCenterY - dims.height / 2,
        width: dims.width,
        height: dims.height,
      });
    } else {
      // Crisp vector institutional crest seal
      page.drawCircle({
        x: sealCenterX,
        y: sealCenterY,
        size: 30,
        color: COLOR_EMERALD_BG,
        borderColor: COLOR_GOLD,
        borderWidth: 2,
      });
      page.drawCircle({
        x: sealCenterX,
        y: sealCenterY,
        size: 24,
        borderColor: COLOR_FOREST,
        borderWidth: 0.9,
      });
      const sealWords = wrapText(template.seal_text || 'TSL ACADEMY', fontHelveticaBold, 6.2, 42).slice(
        0,
        2
      );
      if (sealWords.length === 2) {
        drawCentered(page, sealWords[0], sealCenterX, sealCenterY + 2, fontHelveticaBold, 6.2, COLOR_FOREST);
        drawCentered(page, sealWords[1], sealCenterX, sealCenterY - 6, fontHelveticaBold, 6.2, COLOR_FOREST);
      } else {
        drawCentered(
          page,
          sealWords[0] || 'OFFICIAL',
          sealCenterX,
          sealCenterY - 2,
          fontHelveticaBold,
          6.4,
          COLOR_FOREST
        );
      }
    }
  }

  // Live QR PNG embedding
  try {
    const qrBuf = await QRCode.toBuffer(verifyUrl, {
      type: 'png',
      width: 240,
      margin: 1,
      color: { dark: '#024526', light: '#FFFFFF' },
    });
    const qrImage = await pdfDoc.embedPng(qrBuf);
    page.drawRectangle({
      x: qrX - 4,
      y: qrY - 4,
      width: qrSize + 8,
      height: qrSize + 8,
      color: COLOR_WHITE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    });
    page.drawImage(qrImage, { x: qrX, y: qrY, width: qrSize, height: qrSize });
    drawCentered(
      page,
      'SCAN REGISTRY',
      qrX + qrSize / 2,
      qrY - 12,
      fontHelveticaBold,
      6.4,
      COLOR_TEAL
    );
  } catch {
    // Non-fatal fallback if QR rendering fails
  }

  // 8. Footer Endorsement / Sponsor Strip (max 6)
  if (hasFooterSponsors) {
    const sponsors = partnerCfg.footer_sponsors;
    const stripY = outerPad + 36;
    const stripMaxW = pageWidth - (outerPad + 28) * 2;
    const gap = 8;
    const sizeHeightMap = { compact: 22, standard: 26, prominent: 30 };
    const boxH =
      sponsors.length >= 5
        ? Math.min(24, sizeHeightMap[partnerCfg.logo_size])
        : sizeHeightMap[partnerCfg.logo_size];
    const boxW = Math.min(
      118,
      Math.floor((stripMaxW - gap * Math.max(0, sponsors.length - 1)) / sponsors.length)
    );
    const totalRowW = sponsors.length * boxW + Math.max(0, sponsors.length - 1) * gap;
    const startX = centerX - totalRowW / 2;

    drawCentered(
      page,
      (partnerCfg.footer_label || 'In Partnership With').toUpperCase(),
      centerX,
      stripY + boxH + 6,
      fontHelveticaBold,
      7,
      COLOR_MUTED
    );

    sponsors.forEach((sp, idx) => {
      drawPartnerCrestBox({
        page,
        x: startX + idx * (boxW + gap),
        y: stripY,
        width: boxW,
        height: boxH,
        item: sp,
        embeddedImage: footerImgs[idx],
        fontBold: fontHelveticaBold,
        fontRegular: fontHelvetica,
        monochrome: partnerCfg.monochrome_sponsors,
      });
    });
  }

  // 9. Serial Number & Online Registry Footer
  const footerText = `Certificate Serial: ${certificate.certificate_code}   |   Online Registry: ${verifyUrl}`;
  page.drawText(safePdfText(footerText), {
    x: outerPad + 20,
    y: outerPad + 16,
    size: 7.8,
    font: fontHelvetica,
    color: COLOR_MUTED,
  });

  return pdfDoc.save();
}

export interface OfficialReceiptPdfInput {
  receipt: PaymentReceiptRecord;
  invoiceNumber?: string | null;
  registrationCode?: string | null;
  event?: InvoiceEventSummary | null;
  site: InvoiceSiteSummary;
  siteUrl?: string;
}

function formatDateTimeAccra(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return safePdfText(iso);
  return `${d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Accra',
  })} GMT`;
}

function formatReceiptChannelLabel(method: string): string {
  const m = (method || '').trim().toLowerCase();
  const labels: Record<string, string> = {
    paystack: 'Paystack (Card / Mobile Money)',
    stripe: 'Stripe Card',
    flutterwave: 'Flutterwave',
    hubtel: 'Hubtel',
    bank_transfer: 'Bank Transfer',
    mobile_money: 'Mobile Money',
    manual_support: 'Manual Support Settlement',
    cash: 'Cash',
    cheque: 'Cheque',
    free_registration: 'Fee Waived',
    waived: 'Fee Waived',
  };
  return labels[m] || safePdfText(method.replace(/_/g, ' '));
}

function formatReceiptSourceLabel(source: PaymentReceiptRecord['receipt_source']): string {
  const map: Record<PaymentReceiptRecord['receipt_source'], string> = {
    gateway: 'Online Payment Gateway',
    bank_transfer: 'Bank Transfer',
    mobile_money: 'Direct Mobile Money',
    manual_support: 'TSL Support Issuance',
    cash: 'Cash Counter',
    cheque: 'Corporate Cheque',
    waived: 'Complimentary / Waived',
  };
  return map[source] || 'Official Settlement';
}

/**
 * Generates a crisp, archival single-page A4 Portrait Official Payment Receipt PDF
 * (`595.28 x 841.89 pt`) with TSL forest/gold institutional header, payment seal,
 * GRA tax breakdown (when applicable), amount in words, and embedded QR code.
 */
export async function generateOfficialReceiptPdf(
  input: OfficialReceiptPdfInput
): Promise<Uint8Array> {
  const { receipt, invoiceNumber, registrationCode, event, site } = input;
  const siteUrl = (input.siteUrl || getSiteUrl()).replace(/\/+$/, '');

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Official Payment Receipt ${safePdfText(receipt.receipt_number)}`);
  pdfDoc.setAuthor(safePdfText(site.org_name));
  pdfDoc.setSubject(
    `Official Payment Receipt ${safePdfText(receipt.receipt_number)} - ${safePdfText(receipt.payer_name)}`
  );
  pdfDoc.setCreator('TSL Sustainability Platform PDF Engine');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const pageWidth = 595.28; // A4 Portrait
  const pageHeight = 841.89;
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  const rightX = pageWidth - margin;

  const page = pdfDoc.addPage([pageWidth, pageHeight]);

  const isVoid = receipt.status === 'void';
  const isWaived = !isVoid && receipt.receipt_source === 'waived' && receipt.amount_paid <= 0;
  const statusLabel = isVoid ? 'VOID' : isWaived ? 'FEE WAIVED' : 'PAID IN FULL';
  const badgeStyle = isVoid
    ? { bg: COLOR_RED_BG, txt: COLOR_RED_TXT }
    : isWaived
      ? { bg: COLOR_TEAL_BG, txt: COLOR_TEAL }
      : { bg: COLOR_EMERALD_BG, txt: COLOR_EMERALD_TXT };

  // 1. Header Banner (88pt tall)
  const headerH = 88;
  page.drawRectangle({
    x: 0,
    y: pageHeight - headerH,
    width: pageWidth,
    height: headerH,
    color: COLOR_FOREST,
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - headerH,
    width: pageWidth,
    height: 4,
    color: COLOR_GOLD,
  });

  page.drawText(safePdfText(site.org_name || 'TSL Sustainability & TSL Academy'), {
    x: margin,
    y: pageHeight - 33,
    size: 15.5,
    font: fontBold,
    color: COLOR_WHITE,
  });

  const orgLine1 = [
    site.org_tin ? `GRA TIN: ${site.org_tin}` : '',
    site.email || '',
    site.phone || '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (orgLine1) {
    page.drawText(safePdfText(orgLine1).slice(0, 86), {
      x: margin,
      y: pageHeight - 50,
      size: 8.2,
      font: fontRegular,
      color: COLOR_MINT_TEXT,
    });
  }

  const orgLine2 = [
    site.address || '',
    site.ghana_post_gps ? `GhanaPostGPS: ${site.ghana_post_gps}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  if (orgLine2) {
    page.drawText(safePdfText(orgLine2).slice(0, 92), {
      x: margin,
      y: pageHeight - 64,
      size: 7.8,
      font: fontRegular,
      color: COLOR_MINT_TEXT,
    });
  }

  drawRightAligned(
    page,
    'OFFICIAL PAYMENT RECEIPT',
    rightX,
    pageHeight - 30,
    fontBold,
    9,
    COLOR_MINT_TEXT
  );
  drawRightAligned(
    page,
    receipt.receipt_number || 'TSL-RCP',
    rightX,
    pageHeight - 48,
    fontBold,
    13.5,
    COLOR_WHITE
  );

  // Header status badge pill
  const pillTextW = fontBold.widthOfTextAtSize(statusLabel, 8.2);
  const pillW = pillTextW + 18;
  const pillX = rightX - pillW;
  const pillY = pageHeight - 72;
  page.drawRectangle({
    x: pillX,
    y: pillY,
    width: pillW,
    height: 17,
    color: badgeStyle.bg,
    borderColor: COLOR_GOLD,
    borderWidth: 0.6,
  });
  drawCentered(page, statusLabel, pillX + pillW / 2, pillY + 5, fontBold, 8.2, badgeStyle.txt);

  let y = pageHeight - headerH - 14;

  // 2. Reference Metadata Strip
  const stripH = 22;
  page.drawRectangle({
    x: margin,
    y: y - stripH,
    width: contentWidth,
    height: stripH,
    color: COLOR_SURFACE,
    borderColor: COLOR_BORDER,
    borderWidth: 0.6,
  });

  const stripParts = [
    invoiceNumber ? `Invoice: ${invoiceNumber}` : '',
    registrationCode ? `Registration: ${registrationCode}` : '',
    `Issued: ${formatDateTimeAccra(receipt.issued_at)}`,
  ].filter(Boolean);
  page.drawText(safePdfText(stripParts.join('    |    ')).slice(0, 108), {
    x: margin + 10,
    y: y - 14,
    size: 8.2,
    font: fontBold,
    color: COLOR_SLATE,
  });
  y -= stripH + 14;

  // 3. Two-Column Info Cards: Received From (Left) & Payment Details (Right)
  const colGap = 14;
  const leftColW = Math.floor((contentWidth - colGap) * 0.48);
  const rightColW = contentWidth - colGap - leftColW;
  const cardH = 114;
  const cardBottomY = y - cardH;

  // Left card: Received From
  page.drawRectangle({
    x: margin,
    y: cardBottomY,
    width: leftColW,
    height: cardH,
    color: COLOR_WHITE,
    borderColor: COLOR_BORDER,
    borderWidth: 0.7,
  });
  page.drawText('RECEIVED FROM', {
    x: margin + 12,
    y: y - 16,
    size: 7.8,
    font: fontBold,
    color: COLOR_TEAL,
  });
  let ly = y - 32;
  for (const nameLine of wrapText(receipt.payer_name || 'Valued Client', fontBold, 11, leftColW - 24).slice(0, 2)) {
    page.drawText(nameLine, { x: margin + 12, y: ly, size: 11, font: fontBold, color: COLOR_INK });
    ly -= 14;
  }
  const payerDetails = [
    receipt.payer_organization || '',
    receipt.payer_email || '',
    receipt.payer_phone || '',
    receipt.payer_tin ? `Client TIN: ${receipt.payer_tin}` : '',
  ].filter(Boolean);
  for (const line of payerDetails.slice(0, 4)) {
    const trimmed = wrapText(line, fontRegular, 8.6, leftColW - 24)[0] || '';
    if (trimmed && ly > cardBottomY + 8) {
      page.drawText(trimmed, { x: margin + 12, y: ly, size: 8.6, font: fontRegular, color: COLOR_SLATE });
      ly -= 13;
    }
  }

  // Right card: Payment Details
  const rightCardX = margin + leftColW + colGap;
  page.drawRectangle({
    x: rightCardX,
    y: cardBottomY,
    width: rightColW,
    height: cardH,
    color: COLOR_SURFACE,
    borderColor: COLOR_BORDER,
    borderWidth: 0.7,
  });
  page.drawText('PAYMENT DETAILS', {
    x: rightCardX + 12,
    y: y - 16,
    size: 7.8,
    font: fontBold,
    color: COLOR_TEAL,
  });

  const detailRows: [string, string][] = [
    ['Payment Date:', formatDateTimeAccra(receipt.payment_date || receipt.issued_at)],
    ['Channel:', formatReceiptChannelLabel(receipt.payment_method)],
    ['Reference:', receipt.gateway_reference || invoiceNumber || registrationCode || '-'],
    ['Source:', formatReceiptSourceLabel(receipt.receipt_source)],
    ['Issued By:', receipt.issued_by_name || 'TSL Automated Settlement'],
  ];
  let ry = y - 32;
  const labelW = 74;
  const valMaxW = rightColW - labelW - 22;
  for (const [label, val] of detailRows) {
    if (ry <= cardBottomY + 8) break;
    page.drawText(safePdfText(label), {
      x: rightCardX + 12,
      y: ry,
      size: 8.2,
      font: fontBold,
      color: COLOR_MUTED,
    });
    const valLine = wrapText(val, fontRegular, 8.4, valMaxW)[0] || '-';
    page.drawText(valLine, {
      x: rightCardX + 12 + labelW,
      y: ry,
      size: 8.4,
      font: label === 'Reference:' ? fontBold : fontRegular,
      color: label === 'Reference:' ? COLOR_FOREST : COLOR_INK,
    });
    ry -= 15;
  }

  y = cardBottomY - 12;

  // 4. Programme / Event Callout Banner
  if (event) {
    const evDates = formatReceiptEventDates(event);
    const evLoc = event.location_name || (event.delivery_mode === 'virtual' ? 'Online' : '');
    const evMeta = [evDates, evLoc].filter(Boolean).join('  |  ');
    const bannerH = evMeta ? 36 : 26;
    page.drawRectangle({
      x: margin,
      y: y - bannerH,
      width: contentWidth,
      height: bannerH,
      color: COLOR_TEAL_BG,
      borderColor: COLOR_TEAL,
      borderWidth: 0.6,
    });
    page.drawRectangle({
      x: margin,
      y: y - bannerH,
      width: 3.5,
      height: bannerH,
      color: COLOR_FOREST,
    });
    const evTitleLine = wrapText(`Programme / Event: ${event.title}`, fontBold, 9.2, contentWidth - 22)[0] || '';
    page.drawText(evTitleLine, {
      x: margin + 12,
      y: y - 14,
      size: 9.2,
      font: fontBold,
      color: COLOR_FOREST,
    });
    if (evMeta) {
      page.drawText(safePdfText(evMeta).slice(0, 96), {
        x: margin + 12,
        y: y - 27,
        size: 8.1,
        font: fontRegular,
        color: COLOR_SLATE,
      });
    }
    y -= bannerH + 12;
  }

  // 5. Itemized Payment Table (compact for single-page A4 certainty)
  const tblHeaderH = 22;
  const descColW = contentWidth - 40 - 82 - 88;
  const qtyColX = margin + descColW;
  const unitColX = qtyColX + 40;
  const amtColX = unitColX + 82;

  page.drawRectangle({
    x: margin,
    y: y - tblHeaderH,
    width: contentWidth,
    height: tblHeaderH,
    color: COLOR_FOREST,
  });
  page.drawText('DESCRIPTION', { x: margin + 10, y: y - 14.5, size: 8, font: fontBold, color: COLOR_WHITE });
  drawCentered(page, 'QTY', qtyColX + 20, y - 14.5, fontBold, 8, COLOR_WHITE);
  drawRightAligned(page, 'UNIT PRICE', amtColX - 8, y - 14.5, fontBold, 8, COLOR_WHITE);
  drawRightAligned(page, 'AMOUNT', rightX - 10, y - 14.5, fontBold, 8, COLOR_WHITE);
  y -= tblHeaderH;

  const rawItems =
    receipt.line_items.length > 0
      ? receipt.line_items
      : [
          {
            description: event?.title || 'TSL Sustainability / Academy Payment',
            quantity: 1,
            unit_price: receipt.amount_paid,
            total: receipt.amount_paid,
          },
        ];

  const maxVisibleRows = 6;
  const visibleItems =
    rawItems.length <= maxVisibleRows
      ? rawItems
      : [
          ...rawItems.slice(0, maxVisibleRows - 1),
          {
            description: `+ ${rawItems.length - (maxVisibleRows - 1)} additional delegate / line items`,
            quantity: rawItems.slice(maxVisibleRows - 1).reduce((a, b) => a + b.quantity, 0),
            unit_price: 0,
            total: rawItems.slice(maxVisibleRows - 1).reduce((a, b) => a + b.total, 0),
          },
        ];

  visibleItems.forEach((item, idx) => {
    const subLabel = item.attendee_name
      ? `Delegate: ${item.attendee_name}${item.ticket_code ? ` (${item.ticket_code})` : ''}`
      : '';
    const descLines = wrapText(item.description, fontBold, 8.8, descColW - 18).slice(0, 2);
    const rowH = Math.max(22, descLines.length * 11 + (subLabel ? 11 : 0) + 8);
    const rowBottomY = y - rowH;

    page.drawRectangle({
      x: margin,
      y: rowBottomY,
      width: contentWidth,
      height: rowH,
      color: idx % 2 === 0 ? COLOR_WHITE : COLOR_SURFACE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.4,
    });

    let ty = y - 13;
    for (const dLine of descLines) {
      page.drawText(dLine, { x: margin + 10, y: ty, size: 8.8, font: fontBold, color: COLOR_INK });
      ty -= 11;
    }
    if (subLabel) {
      page.drawText(safePdfText(subLabel).slice(0, 68), {
        x: margin + 10,
        y: ty,
        size: 7.6,
        font: fontRegular,
        color: COLOR_MUTED,
      });
    }

    const midY = rowBottomY + rowH / 2 - 3;
    drawCentered(page, String(item.quantity), qtyColX + 20, midY, fontRegular, 8.6, COLOR_SLATE);
    drawRightAligned(
      page,
      item.unit_price > 0 || rawItems.length <= maxVisibleRows
        ? formatMoney(item.unit_price, receipt.currency)
        : '-',
      amtColX - 8,
      midY,
      fontRegular,
      8.6,
      COLOR_SLATE
    );
    drawRightAligned(
      page,
      formatMoney(item.total, receipt.currency),
      rightX - 10,
      midY,
      fontBold,
      8.8,
      COLOR_INK
    );

    y = rowBottomY;
  });

  y -= 16;

  // 6. Totals & GRA Tax Breakdown (Right) + Seal & Amount in Words (Left)
  const totalsW = 220;
  const totalsX = rightX - totalsW;
  const leftSummaryW = contentWidth - totalsW - 18;
  const sectionTopY = y;

  // Left: Amount in Words Box + Seal
  const wordsText = amountToWords(receipt.amount_paid, receipt.currency);
  const wordsLines = wrapText(wordsText, fontBold, 9.2, leftSummaryW - 20).slice(0, 3);
  const wordsBoxH = Math.max(46, 24 + wordsLines.length * 12);

  page.drawRectangle({
    x: margin,
    y: sectionTopY - wordsBoxH,
    width: leftSummaryW,
    height: wordsBoxH,
    color: isVoid ? COLOR_RED_BG : COLOR_EMERALD_BG,
    borderColor: isVoid ? COLOR_RED_TXT : COLOR_FOREST,
    borderWidth: 0.7,
  });
  page.drawText(isVoid ? 'RECEIPT VOIDED:' : 'RECEIVED WITH THANKS THE SUM OF:', {
    x: margin + 10,
    y: sectionTopY - 14,
    size: 7.4,
    font: fontBold,
    color: isVoid ? COLOR_RED_TXT : COLOR_TEAL,
  });
  let wy = sectionTopY - 28;
  for (const wLine of wordsLines) {
    page.drawText(wLine, {
      x: margin + 10,
      y: wy,
      size: 9.2,
      font: fontBold,
      color: isVoid ? COLOR_RED_TXT : COLOR_FOREST,
    });
    wy -= 12;
  }

  let leftCursorY = sectionTopY - wordsBoxH - 10;

  if (isVoid && receipt.void_reason) {
    const voidLines = wrapText(`Void Reason: ${receipt.void_reason}`, fontRegular, 8, leftSummaryW).slice(0, 2);
    for (const vl of voidLines) {
      page.drawText(vl, { x: margin, y: leftCursorY, size: 8, font: fontBold, color: COLOR_RED_TXT });
      leftCursorY -= 11;
    }
  }
  if (receipt.support_reason) {
    const srLines = wrapText(`Support Note: ${receipt.support_reason}`, fontRegular, 8, leftSummaryW).slice(0, 2);
    for (const sl of srLines) {
      page.drawText(sl, { x: margin, y: leftCursorY, size: 8, font: fontRegular, color: COLOR_SLATE });
      leftCursorY -= 11;
    }
  }
  if (receipt.notes) {
    const nLines = wrapText(`Notes: ${receipt.notes}`, fontItalic, 8, leftSummaryW).slice(0, 2);
    for (const nl of nLines) {
      page.drawText(nl, { x: margin, y: leftCursorY, size: 8, font: fontItalic, color: COLOR_MUTED });
      leftCursorY -= 11;
    }
  }

  // Right: Tax breakdown (if applicable) + Highlighted Total Amount Received Box
  let rightCursorY = sectionTopY;
  const tb = receipt.tax_breakdown as Partial<GhanaTaxBreakdown>;
  const taxLines: [string, string][] = [];
  if (tb && tb.enabled && Number(tb.total_tax ?? 0) > 0) {
    if (Number(tb.nhil_amount ?? 0) > 0) {
      taxLines.push([
        `NHIL (${Number(tb.nhil_rate ?? 2.5)}%)`,
        formatMoney(Number(tb.nhil_amount), receipt.currency),
      ]);
    }
    if (Number(tb.getfund_amount ?? 0) > 0) {
      taxLines.push([
        `GETFund (${Number(tb.getfund_rate ?? 2.5)}%)`,
        formatMoney(Number(tb.getfund_amount), receipt.currency),
      ]);
    }
    if (Number(tb.covid_levy_amount ?? 0) > 0) {
      taxLines.push([
        `COVID-19 Levy (${Number(tb.covid_levy_rate ?? 1)}%)`,
        formatMoney(Number(tb.covid_levy_amount), receipt.currency),
      ]);
    }
    if (Number(tb.vat_amount ?? 0) > 0) {
      taxLines.push([
        `VAT (${Number(tb.vat_rate ?? 15)}%)`,
        formatMoney(Number(tb.vat_amount), receipt.currency),
      ]);
    }
  } else if (receipt.tax_amount > 0) {
    taxLines.push(['Statutory Tax', formatMoney(receipt.tax_amount, receipt.currency)]);
  }

  for (const [lbl, amtStr] of taxLines) {
    page.drawText(safePdfText(lbl), {
      x: totalsX + 6,
      y: rightCursorY - 10,
      size: 8.3,
      font: fontRegular,
      color: COLOR_SLATE,
    });
    drawRightAligned(page, amtStr, rightX - 6, rightCursorY - 10, fontRegular, 8.3, COLOR_INK);
    rightCursorY -= 14;
  }

  const totalBoxH = 44;
  page.drawRectangle({
    x: totalsX,
    y: rightCursorY - totalBoxH,
    width: totalsW,
    height: totalBoxH,
    color: isVoid ? COLOR_RED_TXT : COLOR_FOREST,
  });
  page.drawRectangle({
    x: totalsX,
    y: rightCursorY - totalBoxH,
    width: totalsW,
    height: 3,
    color: COLOR_GOLD,
  });
  page.drawText('TOTAL AMOUNT RECEIVED', {
    x: totalsX + 12,
    y: rightCursorY - 15,
    size: 7.5,
    font: fontBold,
    color: COLOR_MINT_TEXT,
  });
  drawRightAligned(
    page,
    formatMoney(receipt.amount_paid, receipt.currency),
    rightX - 12,
    rightCursorY - 33,
    fontBold,
    14,
    COLOR_WHITE
  );
  rightCursorY -= totalBoxH + 14;

  // Institutional Official Seal Stamp below totals box (only when space permits above footer)
  const sealCenterX = totalsX + totalsW / 2;
  const sealCenterY = Math.max(158, rightCursorY - 26);
  if (sealCenterY >= 148) {
    page.drawCircle({
      x: sealCenterX,
      y: sealCenterY,
      size: 32,
      color: badgeStyle.bg,
      borderColor: isVoid ? COLOR_RED_TXT : COLOR_GOLD,
      borderWidth: 2,
    });
    page.drawCircle({
      x: sealCenterX,
      y: sealCenterY,
      size: 26,
      borderColor: isVoid ? COLOR_RED_TXT : COLOR_FOREST,
      borderWidth: 0.9,
    });
    drawCentered(
      page,
      'TSL OFFICIAL',
      sealCenterX,
      sealCenterY + 6,
      fontBold,
      5.8,
      isVoid ? COLOR_RED_TXT : COLOR_TEAL
    );
    drawCentered(
      page,
      statusLabel,
      sealCenterX,
      sealCenterY - 4,
      fontBold,
      6.8,
      badgeStyle.txt
    );
    drawCentered(
      page,
      formatDateShort(receipt.issued_at),
      sealCenterX,
      sealCenterY - 13,
      fontRegular,
      5.4,
      COLOR_MUTED
    );
  }

  // 7. Footer Authentication Strip + Live QR PNG (anchored cleanly at bottom of page)
  const footerRuleY = 114;
  page.drawLine({
    start: { x: margin, y: footerRuleY },
    end: { x: rightX, y: footerRuleY },
    thickness: 0.8,
    color: COLOR_BORDER,
  });

  const qrSize = 64;
  const qrX = rightX - qrSize - 2;
  const qrY = 38;
  const qrUrl = `${siteUrl}/my-pass?code=${encodeURIComponent(receipt.receipt_number)}`;

  try {
    const qrBuf = await QRCode.toBuffer(qrUrl, {
      type: 'png',
      width: 220,
      margin: 1,
      color: { dark: '#024526', light: '#FFFFFF' },
    });
    const qrImage = await pdfDoc.embedPng(qrBuf);
    page.drawRectangle({
      x: qrX - 3,
      y: qrY - 3,
      width: qrSize + 6,
      height: qrSize + 6,
      color: COLOR_WHITE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.6,
    });
    page.drawImage(qrImage, { x: qrX, y: qrY, width: qrSize, height: qrSize });
    drawCentered(page, 'SCAN PASS PORTAL', qrX + qrSize / 2, qrY - 11, fontBold, 5.8, COLOR_TEAL);
  } catch {
    // Non-fatal fallback if QR rendering fails
  }

  const footerTextMaxW = contentWidth - qrSize - 24;
  page.drawText('OFFICIAL ELECTRONIC RECEIPT', {
    x: margin,
    y: footerRuleY - 16,
    size: 8,
    font: fontBold,
    color: COLOR_FOREST,
  });

  const authNotice = `This computer-generated receipt is issued by ${site.org_name} and confirms settlement of the amount stated above. Scan the QR code or visit ${siteUrl}/my-pass with receipt number ${receipt.receipt_number} and the payer email to retrieve a fresh copy.`;
  let fy = footerRuleY - 29;
  for (const line of wrapText(authNotice, fontRegular, 7.6, footerTextMaxW).slice(0, 4)) {
    page.drawText(line, { x: margin, y: fy, size: 7.6, font: fontRegular, color: COLOR_SLATE });
    fy -= 10.5;
  }

  const footerOrgLine = [
    site.org_name,
    site.org_tin ? `TIN: ${site.org_tin}` : '',
    site.email || '',
    site.phone || '',
    siteUrl,
  ]
    .filter(Boolean)
    .join('  |  ');
  page.drawText(safePdfText(footerOrgLine).slice(0, 102), {
    x: margin,
    y: 26,
    size: 7.2,
    font: fontRegular,
    color: COLOR_MUTED,
  });

  return pdfDoc.save();
}

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import type { GhanaTaxBreakdown } from '../../src/lib/financePolicy';
import type {
  InvoiceCreditNoteRecord,
  InvoiceEventSummary,
  InvoicePaymentRecord,
  InvoiceRecord,
  InvoiceSiteSummary,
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

export interface OfficialInvoicePdfInput {
  invoice: InvoiceRecord;
  event?: InvoiceEventSummary | null;
  site: InvoiceSiteSummary;
  payments?: InvoicePaymentRecord[];
  creditNotes?: InvoiceCreditNoteRecord[];
  siteUrl?: string;
}

/**
 * Generates an archival A4 Portrait Official Invoice / Tax Receipt PDF via `pdf-lib`.
 */
export async function generateOfficialInvoicePdf(
  input: OfficialInvoicePdfInput
): Promise<Uint8Array> {
  const { invoice, event, site, payments = [], creditNotes = [] } = input;
  const siteUrl = input.siteUrl || getSiteUrl();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Official Invoice ${safePdfText(invoice.invoice_number)}`);
  pdfDoc.setAuthor(safePdfText(site.org_name));
  pdfDoc.setSubject(`Invoice ${safePdfText(invoice.invoice_number)} - ${safePdfText(invoice.bill_to_name)}`);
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

  const docTitle = invoice.status === 'paid' ? 'OFFICIAL TAX RECEIPT' : 'OFFICIAL INVOICE';
  drawRightAligned(page, docTitle, rightX, pageHeight - 34, fontBold, 9.5, COLOR_MINT_TEXT);
  drawRightAligned(page, invoice.invoice_number, rightX, pageHeight - 54, fontBold, 15, COLOR_WHITE);

  const statusMeta: Record<InvoiceRecord['status'], { label: string; bg: ReturnType<typeof rgb>; txt: ReturnType<typeof rgb> }> = {
    paid: { label: 'PAID', bg: COLOR_EMERALD_BG, txt: COLOR_EMERALD_TXT },
    issued: { label: 'ISSUED - PAYMENT DUE', bg: COLOR_AMBER_BG, txt: COLOR_AMBER_TXT },
    partially_paid: { label: 'PARTIALLY PAID', bg: COLOR_AMBER_BG, txt: COLOR_AMBER_TXT },
    overdue: { label: 'OVERDUE', bg: COLOR_RED_BG, txt: COLOR_RED_TXT },
    void: { label: 'VOID / REFUNDED', bg: COLOR_SURFACE, txt: COLOR_SLATE },
    draft: { label: 'DRAFT', bg: COLOR_SURFACE, txt: COLOR_SLATE },
  };
  const badge = statusMeta[invoice.status] || statusMeta.issued;
  const badgeW = fontBold.widthOfTextAtSize(badge.label, 7.5) + 14;
  page.drawRectangle({
    x: rightX - badgeW,
    y: pageHeight - 77,
    width: badgeW,
    height: 15,
    color: badge.bg,
  });
  page.drawText(badge.label, {
    x: rightX - badgeW + 7,
    y: pageHeight - 72.5,
    size: 7.5,
    font: fontBold,
    color: badge.txt,
  });

  y = pageHeight - headerHeight - 22;

  // 2. Bill-To & Invoice Metadata Row
  const leftStartY = y;
  page.drawText('BILLED TO', { x: margin, y, size: 8, font: fontBold, color: COLOR_TEAL });
  y -= 14;
  page.drawText(safePdfText(invoice.bill_to_name), { x: margin, y, size: 11.5, font: fontBold, color: COLOR_INK });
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
      ? [['Payment Terms:', termsLabelMap[invoice.payment_terms] || invoice.payment_terms] as [string, string]]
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

  // 8. Bank Settlement Details (when balance remains due)
  const bank = invoice.bank_details || {};
  const bankLines = [
    bank.bank_name ? `Bank: ${bank.bank_name}` : '',
    bank.account_name ? `Account Name: ${bank.account_name}` : '',
    bank.account_number ? `Account No.: ${bank.account_number}` : '',
    bank.branch ? `Branch: ${bank.branch}` : '',
    bank.swift_code ? `SWIFT / BIC: ${bank.swift_code}` : '',
    bank.momo_number ? `Mobile Money: ${bank.momo_number}` : '',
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
    page.drawText('BANK TRANSFER & SETTLEMENT DETAILS', {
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

  // 9. Refund & Payment Dispute Policy Footer
  const policyText =
    site.refund_policy?.policy_summary ||
    'Refunds and billing disputes follow the published TSL Sustainability Refund & Payment Dispute Policy.';
  const policyLines = wrapText(policyText, fontRegular, 7.8, contentWidth - 16).slice(0, 4);
  ensureSpace(policyLines.length * 10 + 46);

  page.drawLine({
    start: { x: margin, y },
    end: { x: rightX, y },
    thickness: 0.75,
    color: COLOR_BORDER,
  });
  y -= 13;
  page.drawText('REFUND & PAYMENT DISPUTE POLICY', {
    x: margin,
    y,
    size: 7.8,
    font: fontBold,
    color: COLOR_SLATE,
  });
  y -= 11;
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

export interface OfficialCertificatePdfInput {
  certificate: {
    certificate_code: string;
    recipient_name: string;
    organization?: string | null;
    program_title: string;
    completion_date?: string | null;
    issue_date?: string | null;
    rendered_metadata?: unknown;
  };
  template?: {
    orientation?: 'landscape' | 'portrait' | null;
    title_text?: string | null;
    subtitle_text?: string | null;
    body_template?: string | null;
    footer_note?: string | null;
    cpd_hours_label?: string | null;
    seal_text?: string | null;
    signatories?: unknown;
  } | null;
  site?: {
    org_name?: string | null;
    address?: string | null;
  } | null;
  siteUrl?: string;
}

/**
 * Generates an executive archival A4 Certificate PDF via `pdf-lib` with an embedded
 * live QR PNG (`qrcode.toBuffer`) pointing to the public verification registry.
 */
export async function generateOfficialCertificatePdf(
  input: OfficialCertificatePdfInput
): Promise<Uint8Array> {
  const { certificate, template, site } = input;
  const siteUrl = input.siteUrl || getSiteUrl();
  const verifyUrl = `${siteUrl}/verify/${encodeURIComponent(certificate.certificate_code)}`;
  const isPortrait = template?.orientation === 'portrait';
  const pageWidth = isPortrait ? 595.28 : 841.89;
  const pageHeight = isPortrait ? 841.89 : 595.28;
  const centerX = pageWidth / 2;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`TSL Certificate ${safePdfText(certificate.certificate_code)}`);
  pdfDoc.setAuthor(safePdfText(site?.org_name || 'TSL Sustainability & TSL Academy'));
  pdfDoc.setSubject(`${safePdfText(certificate.program_title)} - ${safePdfText(certificate.recipient_name)}`);
  pdfDoc.setCreator('TSL Academy Credential Registry');

  const fontSerifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontSerifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const page = pdfDoc.addPage([pageWidth, pageHeight]);

  // Subtle parchment background & double executive border frame
  page.drawRectangle({
    x: 0,
    y: 0,
    width: pageWidth,
    height: pageHeight,
    color: rgb(252 / 255, 253 / 255, 251 / 255),
  });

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

  // Top header ribbon
  const ribbonW = Math.min(460, pageWidth - 140);
  const topY = pageHeight - 78;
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
    fontSansBold,
    10.5,
    COLOR_WHITE
  );

  // Title & Subtitle
  const titleText = template?.title_text || 'Certificate of Executive Completion';
  const subtitleText =
    template?.subtitle_text || 'ISSB & SUSTAINABILITY CAPACITY BUILDING CREDENTIAL';
  drawCentered(page, titleText, centerX, topY - 40, fontSerifBold, isPortrait ? 26 : 30, COLOR_FOREST);
  drawCentered(page, subtitleText.toUpperCase(), centerX, topY - 60, fontSansBold, 9, COLOR_TEAL);

  // Decorative gold divider
  page.drawLine({
    start: { x: centerX - 110, y: topY - 72 },
    end: { x: centerX + 110, y: topY - 72 },
    thickness: 1.5,
    color: COLOR_GOLD,
  });

  // Recipient section
  drawCentered(page, 'THIS IS TO CERTIFY THAT', centerX, topY - 102, fontSans, 9.5, COLOR_MUTED);
  drawCentered(
    page,
    certificate.recipient_name,
    centerX,
    topY - 138,
    fontSerifBold,
    isPortrait ? 26 : 32,
    COLOR_INK
  );
  if (certificate.organization) {
    drawCentered(
      page,
      certificate.organization,
      centerX,
      topY - 160,
      fontSerifItalic,
      13,
      COLOR_SLATE
    );
  }

  // Programme attainment text
  const attainmentY = certificate.organization ? topY - 190 : topY - 172;
  drawCentered(
    page,
    'has successfully completed the executive training programme',
    centerX,
    attainmentY,
    fontSans,
    11,
    COLOR_SLATE
  );

  const progLines = wrapText(certificate.program_title, fontSerifBold, isPortrait ? 18 : 21, pageWidth - 150);
  let progY = attainmentY - 30;
  for (const pl of progLines.slice(0, 3)) {
    drawCentered(page, pl, centerX, progY, fontSerifBold, isPortrait ? 18 : 21, COLOR_TEAL);
    progY -= 25;
  }

  // Completion date & CPD label
  const metaObj =
    certificate.rendered_metadata &&
    typeof certificate.rendered_metadata === 'object' &&
    !Array.isArray(certificate.rendered_metadata)
      ? (certificate.rendered_metadata as Record<string, unknown>)
      : {};
  const cpdLabel =
    (typeof metaObj.cpd_hours === 'string' && metaObj.cpd_hours.trim()) ||
    template?.cpd_hours_label ||
    '';
  const dateLabel = `Completed: ${formatDateShort(certificate.completion_date || certificate.issue_date)}   |   Issued: ${formatDateShort(certificate.issue_date)}`;
  drawCentered(page, dateLabel, centerX, progY - 10, fontSans, 10, COLOR_SLATE);
  if (cpdLabel) {
    drawCentered(page, `CPD Credit: ${cpdLabel}`, centerX, progY - 26, fontSansBold, 10, COLOR_FOREST);
  }

  // Signatories block
  const rawSigs = Array.isArray(template?.signatories) ? template.signatories : [];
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

  const sigLineY = 128;
  const sigAreaRight = pageWidth - 170;
  const sigLeftX = 76;
  const sigWidth = Math.min(200, (sigAreaRight - sigLeftX - 30) / Math.max(1, signatories.length));

  signatories.forEach((sig, idx) => {
    const sx = sigLeftX + idx * (sigWidth + 32);
    page.drawLine({
      start: { x: sx, y: sigLineY },
      end: { x: sx + sigWidth, y: sigLineY },
      thickness: 0.9,
      color: COLOR_SLATE,
    });
    drawCentered(page, sig.name, sx + sigWidth / 2, sigLineY - 15, fontSansBold, 9.5, COLOR_INK);
    if (sig.title) {
      drawCentered(page, sig.title, sx + sigWidth / 2, sigLineY - 28, fontSans, 8, COLOR_MUTED);
    }
  });

  // Live QR PNG embedding
  try {
    const qrBuf = await QRCode.toBuffer(verifyUrl, {
      type: 'png',
      width: 240,
      margin: 1,
      color: { dark: '#024526', light: '#FFFFFF' },
    });
    const qrImage = await pdfDoc.embedPng(qrBuf);
    const qrSize = 78;
    const qrX = pageWidth - outerPad - 22 - qrSize;
    const qrY = 76;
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
    drawCentered(page, 'SCAN TO CHECK', qrX + qrSize / 2, qrY - 14, fontSansBold, 6.8, COLOR_TEAL);
  } catch {
    // Non-fatal fallback if QR rendering fails
  }

  // Serial number & verification URL footer
  const footerText = `Certificate Serial: ${certificate.certificate_code}   |   Online Registry: ${verifyUrl}`;
  page.drawText(safePdfText(footerText), {
    x: outerPad + 20,
    y: outerPad + 18,
    size: 8,
    font: fontSans,
    color: COLOR_MUTED,
  });

  return pdfDoc.save();
}

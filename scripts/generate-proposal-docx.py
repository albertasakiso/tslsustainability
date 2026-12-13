"""
Generate the formal executive DOCX Technical & Financial Proposal for TSL Sustainability
and TSL Academy (Ref: SFE-TSL-2026-001, Version 2.0 — Production-Delivered Specification).

Styling Architecture:
- Modeled on SectorFusion Enterprise's TAHAT Global OOXML baseline (SFE-THT-2026-001-R2):
  US Letter (8.5" x 11.0"), 0.95"/1.0" margins, Calibri 10pt body (#1F2937), horizontal-only
  clean table rules (#CBD5E1 inside/top, primary bottom accent), zebra row shading,
  shaded executive callout panels, different_first_page headers and dynamic PAGE/NUMPAGES
  footers, and embedded SectorFusion Enterprise logo.
- Adapted to TSL Sustainability's corporate ESG visual palette:
  Primary Deep Teal (#0C6460), Secondary Forest Green (#024526), Soft Mint Zebra (#F0F9F8),
  Summary Row (#DCEFED), Slate Muted (#475569), Callout Fill (#F0FAF9).
"""

import os
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

BASE_DIR = r"d:\SECTOR FUSION PROJECTS\TSL Sustainability"
DOCS_DIR = os.path.join(BASE_DIR, "docs")
LOGO_PATH = os.path.join(DOCS_DIR, "sectorfusion-logo.png")
OUTPUT_PATH = os.path.join(DOCS_DIR, "TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.docx")

# TSL Corporate ESG Palette + SFE Neutral Typography
HEX_PRIMARY = "0C6460"      # TSL Deep Teal
HEX_FOREST = "024526"       # TSL Forest Green
HEX_SFE_NAVY = "153D63"     # SectorFusion Navy (agency attribution)
HEX_TEXT = "1F2937"         # Charcoal body text
HEX_MUTED = "475569"        # Slate secondary text
HEX_BORDER = "CBD5E1"       # Subtle horizontal table divider
HEX_ZEBRA = "F0F9F8"        # Soft mint alternating row fill
HEX_TOTAL = "DCEFED"        # Total / summary row highlight
HEX_CALLOUT_BG = "F0FAF9"   # Callout box background
HEX_WHITE = "FFFFFF"

RGB_PRIMARY = RGBColor(0x0C, 0x64, 0x60)
RGB_FOREST = RGBColor(0x02, 0x45, 0x26)
RGB_SFE_NAVY = RGBColor(0x15, 0x3D, 0x63)
RGB_TEXT = RGBColor(0x1F, 0x29, 0x37)
RGB_MUTED = RGBColor(0x47, 0x55, 0x69)
RGB_WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def set_cell_shading(cell, hex_color):
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shd)


def set_cell_margins(cell, top=85, bottom=85, left=120, right=120):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for side, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def set_table_horizontal_borders(table, border_hex=HEX_BORDER, bottom_hex=HEX_PRIMARY):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'  <w:bottom w:val="single" w:sz="10" w:space="0" w:color="{bottom_hex}"/>'
        f'  <w:insideH w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'  <w:left w:val="none"/>'
        f'  <w:right w:val="none"/>'
        f'  <w:insideV w:val="none"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def set_paragraph_bottom_border(paragraph, color_hex=HEX_PRIMARY, sz="12"):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="4" w:color="{color_hex}"/>'
        f'</w:pBdr>'
    )
    pPr.append(pBdr)


def add_field(paragraph, field_name, font_size=8.5, color=RGB_MUTED):
    run_begin = paragraph.add_run()
    run_begin.font.name = "Calibri"
    run_begin.font.size = Pt(font_size)
    run_begin.font.color.rgb = color
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    run_begin._r.append(fld_begin)

    run_instr = paragraph.add_run()
    run_instr.font.name = "Calibri"
    run_instr.font.size = Pt(font_size)
    run_instr.font.color.rgb = color
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {field_name} "
    run_instr._r.append(instr)

    run_sep = paragraph.add_run()
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    run_sep._r.append(fld_sep)

    run_end = paragraph.add_run()
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run_end._r.append(fld_end)


def prevent_row_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def repeat_header_row(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def add_h1(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    r.font.name = "Calibri"
    r.font.size = Pt(14.5)
    r.font.bold = True
    r.font.color.rgb = RGB_PRIMARY
    set_paragraph_bottom_border(p, HEX_PRIMARY, sz="10")
    return p


def add_h2(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    r.font.name = "Calibri"
    r.font.size = Pt(11.5)
    r.font.bold = True
    r.font.color.rgb = RGB_FOREST
    return p


def add_body(doc, text, bold=False, italic=False, color=RGB_TEXT, space_after=5, size=10):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.15
    r = p.add_run(text)
    r.font.name = "Calibri"
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.italic = italic
    r.font.color.rgb = color
    return p


def add_numbered_item(doc, number_label, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.25)
    p.paragraph_format.first_line_indent = Inches(-0.25)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.15
    r_num = p.add_run(f"{number_label} ")
    r_num.font.name = "Calibri"
    r_num.font.size = Pt(10)
    r_num.font.bold = True
    r_num.font.color.rgb = RGB_PRIMARY
    r_txt = p.add_run(text)
    r_txt.font.name = "Calibri"
    r_txt.font.size = Pt(10)
    r_txt.font.color.rgb = RGB_TEXT
    return p


def add_callout(doc, title, body_text):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    tbl.columns[0].width = Inches(6.5)
    cell = tbl.cell(0, 0)
    cell.width = Inches(6.5)
    set_cell_shading(cell, HEX_CALLOUT_BG)
    set_cell_margins(cell, top=105, bottom=105, left=155, right=140)
    tcPr = cell._tc.get_or_add_tcPr()
    tcBorders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'  <w:left w:val="single" w:sz="24" w:space="0" w:color="{HEX_FOREST}"/>'
        f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
        f'  <w:right w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
        f'  <w:bottom w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
        f'</w:tcBorders>'
    )
    tcPr.append(tcBorders)
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.line_spacing = 1.15
    rt = p.add_run(title)
    rt.font.name = "Calibri"
    rt.font.size = Pt(10)
    rt.font.bold = True
    rt.font.color.rgb = RGB_FOREST

    p2 = cell.add_paragraph()
    p2.paragraph_format.space_before = Pt(0)
    p2.paragraph_format.space_after = Pt(0)
    p2.paragraph_format.line_spacing = 1.15
    rb = p2.add_run(body_text)
    rb.font.name = "Calibri"
    rb.font.size = Pt(9.3)
    rb.font.color.rgb = RGB_TEXT

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(0)
    spacer.paragraph_format.space_after = Pt(4)
    return tbl


def add_styled_table(
    doc,
    headers,
    rows,
    col_widths,
    total_row_indices=None,
    right_align_cols=None,
    header_hex=HEX_PRIMARY,
    font_size=8.8,
):
    total_row_indices = set(total_row_indices or [])
    right_align_cols = set(right_align_cols or [])

    tbl = doc.add_table(rows=len(rows) + 1, cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    set_table_horizontal_borders(tbl, HEX_BORDER, header_hex)

    # Header Row
    hdr_row = tbl.rows[0]
    repeat_header_row(hdr_row)
    prevent_row_split(hdr_row)
    for c_idx, h_text in enumerate(headers):
        cell = hdr_row.cells[c_idx]
        cell.width = Inches(col_widths[c_idx])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, header_hex)
        set_cell_margins(cell, top=90, bottom=90, left=105, right=105)
        p = cell.paragraphs[0]
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        if c_idx in right_align_cols:
            p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        r = p.add_run(h_text)
        r.font.name = "Calibri"
        r.font.size = Pt(font_size)
        r.font.bold = True
        r.font.color.rgb = RGB_WHITE

    # Body Rows
    for r_idx, row_vals in enumerate(rows):
        row = tbl.rows[r_idx + 1]
        prevent_row_split(row)
        is_total = r_idx in total_row_indices
        bg_hex = HEX_TOTAL if is_total else (HEX_ZEBRA if r_idx % 2 == 1 else HEX_WHITE)
        for c_idx, val in enumerate(row_vals):
            cell = row.cells[c_idx]
            cell.width = Inches(col_widths[c_idx])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            if bg_hex != HEX_WHITE:
                set_cell_shading(cell, bg_hex)
            set_cell_margins(cell, top=75, bottom=75, left=105, right=105)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.12
            if c_idx in right_align_cols:
                p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
            r = p.add_run(str(val))
            r.font.name = "Calibri"
            r.font.size = Pt(font_size)
            r.font.bold = is_total or (c_idx == 0 and len(headers) == 2)
            r.font.color.rgb = RGB_FOREST if is_total else RGB_TEXT

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(0)
    spacer.paragraph_format.space_after = Pt(4)
    return tbl


def configure_document():
    doc = Document()
    doc.core_properties.title = (
        "Technical and Financial Proposal — TSL Sustainability and TSL Academy (SFE-TSL-2026-001)"
    )
    doc.core_properties.author = "SectorFusion Enterprise"
    doc.core_properties.subject = (
        "Production-Delivered Enterprise Platform Redevelopment Proposal for TSL Sustainability Ltd and TSL Academy"
    )

    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10)
    normal.font.color.rgb = RGB_TEXT

    sec = doc.sections[0]
    sec.page_width = Inches(8.5)
    sec.page_height = Inches(11.0)
    sec.top_margin = Inches(0.95)
    sec.bottom_margin = Inches(0.95)
    sec.left_margin = Inches(1.0)
    sec.right_margin = Inches(1.0)
    sec.different_first_page_header_footer = True

    # Running Header (Pages 2+)
    hdr = sec.header
    hp = hdr.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hr = hp.add_run(
        "SectorFusion Enterprise  |  Technical and Financial Proposal — TSL Sustainability and TSL Academy"
    )
    hr.font.name = "Calibri"
    hr.font.size = Pt(8.5)
    hr.font.color.rgb = RGB_MUTED
    set_paragraph_bottom_border(hp, HEX_BORDER, sz="4")

    # Running Footer (Pages 2+) — Two-column borderless table with dynamic Page X of Y
    ftr = sec.footer
    ftbl = ftr.add_table(rows=1, cols=2, width=Inches(6.5))
    ftbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    ftbl.autofit = False
    ftbl.columns[0].width = Inches(4.9)
    ftbl.columns[1].width = Inches(1.6)
    ftblPr = ftbl._tbl.tblPr
    ftblPr.append(
        parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
            f'  <w:left w:val="none"/><w:right w:val="none"/><w:bottom w:val="none"/>'
            f'  <w:insideH w:val="none"/><w:insideV w:val="none"/>'
            f'</w:tblBorders>'
        )
    )
    c0, c1 = ftbl.rows[0].cells[0], ftbl.rows[0].cells[1]
    c0.width, c1.width = Inches(4.9), Inches(1.6)
    p0 = c0.paragraphs[0]
    p0.paragraph_format.space_before = Pt(4)
    p0.paragraph_format.space_after = Pt(0)
    r0 = p0.add_run(
        "Confidential — Ref: SFE-TSL-2026-001 (v2.0)  |  TSL Sustainability Ltd and TSL Academy"
    )
    r0.font.name = "Calibri"
    r0.font.size = Pt(8.5)
    r0.font.color.rgb = RGB_MUTED

    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p1.paragraph_format.space_before = Pt(4)
    p1.paragraph_format.space_after = Pt(0)
    r_lbl = p1.add_run("Page ")
    r_lbl.font.name = "Calibri"
    r_lbl.font.size = Pt(8.5)
    r_lbl.font.color.rgb = RGB_MUTED
    add_field(p1, "PAGE")
    r_of = p1.add_run(" of ")
    r_of.font.name = "Calibri"
    r_of.font.size = Pt(8.5)
    r_of.font.color.rgb = RGB_MUTED
    add_field(p1, "NUMPAGES")

    return doc


def build_cover_page(doc):
    if os.path.exists(LOGO_PATH):
        p_logo = doc.add_paragraph()
        p_logo.paragraph_format.space_before = Pt(0)
        p_logo.paragraph_format.space_after = Pt(8)
        run_img = p_logo.add_run()
        run_img.add_picture(LOGO_PATH, width=Inches(1.85))

    p_prep = doc.add_paragraph()
    p_prep.paragraph_format.space_before = Pt(4)
    p_prep.paragraph_format.space_after = Pt(2)
    r_prep = p_prep.add_run("PREPARED BY SECTORFUSION ENTERPRISE")
    r_prep.font.name = "Calibri"
    r_prep.font.size = Pt(10)
    r_prep.font.bold = True
    r_prep.font.color.rgb = RGB_MUTED

    p_tag = doc.add_paragraph()
    p_tag.paragraph_format.space_before = Pt(0)
    p_tag.paragraph_format.space_after = Pt(12)
    r_tag = p_tag.add_run(
        "Enterprise Software  |  Cloud Systems  |  Cybersecurity  |  Accra, Ghana (REG: BN555610525 / GRA TIN: P0062456873)"
    )
    r_tag.font.name = "Calibri"
    r_tag.font.size = Pt(9.2)
    r_tag.font.color.rgb = RGB_SFE_NAVY

    p_title = doc.add_paragraph()
    p_title.paragraph_format.space_before = Pt(4)
    p_title.paragraph_format.space_after = Pt(6)
    r_t1 = p_title.add_run("TECHNICAL AND FINANCIAL PROPOSAL\n")
    r_t1.font.name = "Calibri"
    r_t1.font.size = Pt(22)
    r_t1.font.bold = True
    r_t1.font.color.rgb = RGB_PRIMARY
    r_t2 = p_title.add_run("AND PRODUCTION PLATFORM SPECIFICATION")
    r_t2.font.name = "Calibri"
    r_t2.font.size = Pt(18.5)
    r_t2.font.bold = True
    r_t2.font.color.rgb = RGB_FOREST

    p_sub = doc.add_paragraph()
    p_sub.paragraph_format.space_before = Pt(0)
    p_sub.paragraph_format.space_after = Pt(12)
    r_sub = p_sub.add_run(
        "100% Real-Time CMS & WebP Storage  |  Per-Event Academy Commerce & RFC 5545 Calendar  |  Fail-Closed Email Anti-Abuse  |  Interactive 8-Role RBAC  |  Dynamic SEO & MCP"
    )
    r_sub.font.name = "Calibri"
    r_sub.font.size = Pt(9.8)
    r_sub.font.color.rgb = RGB_TEXT
    set_paragraph_bottom_border(p_sub, HEX_PRIMARY, sz="12")

    p_client = doc.add_paragraph()
    p_client.paragraph_format.space_before = Pt(8)
    p_client.paragraph_format.space_after = Pt(2)
    r_c1 = p_client.add_run("TSL SUSTAINABILITY LTD AND TSL ACADEMY\n")
    r_c1.font.name = "Calibri"
    r_c1.font.size = Pt(16.5)
    r_c1.font.bold = True
    r_c1.font.color.rgb = RGB_PRIMARY
    r_c2 = p_client.add_run(
        "ESG Advisory, IFRS S1 & S2 Sustainability Reporting, and ISSB Training Partner — Accra, Ghana (tslsustainability.com)"
    )
    r_c2.font.name = "Calibri"
    r_c2.font.size = Pt(10)
    r_c2.font.color.rgb = RGB_MUTED

    doc.add_paragraph().paragraph_format.space_after = Pt(4)

    meta_rows = [
        ["Document Reference", "SFE-TSL-2026-001 (Version 2.0 — Production-Delivered Technical and Financial Proposal)"],
        ["Companion Technical Baseline", "SFE-TSL-2026-001-TRD (Website Audit and Technical Requirements Document v2.0)"],
        ["Issue and Revision Dates", "12 December 2026 (Original Issue)  |  13 December 2026 (Production Specification Update)"],
        ["Proposal Validity", "Valid for 30 Calendar Days from Original Issue (through 11 January 2027)"],
        ["Prepared For", "TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder & CEO"],
        ["Prepared By", "SectorFusion Enterprise — Apiligu Asakiso, Chief Executive Officer (GRA TIN: P0062456873)"],
        ["Proposed Development Fee", "GHS 34,500.00 (Indicative Ref: USD 2,300.00 at GHS 15.00/USD planning basis; billed in GHS)"],
        ["Milestone Payment Schedule", "40% Commencement (GHS 13,800) / 30% Staging UAT (GHS 10,350) / 30% Handover (GHS 10,350)"],
        ["Delivery Timeline", "6 Weeks (Phased Execution from Commencement Sign-Off)"],
        ["Optional Annual Maintenance", "Standard: GHS 2,400/yr  |  Professional: GHS 4,800/yr  |  Enterprise: GHS 8,400/yr"],
        ["Classification", "Confidential — For Client Executive Review and Approval Only"],
    ]
    add_styled_table(
        doc,
        ["Field", "Detail"],
        meta_rows,
        [2.05, 4.45],
        header_hex=HEX_PRIMARY,
        font_size=8.9,
    )

    doc.add_page_break()


def build_toc_page(doc):
    add_h1(doc, "TABLE OF CONTENTS")
    toc_rows = [
        ["1.", "Executive Summary and Strategic Mandate"],
        ["2.", "Ghana Industry and Regulatory Context (ICAG IFRS S1/S2 Roadmap and ISSA 5000)"],
        ["3.", "Forensic Audit of Existing Platform, Registration Workflow and DNS Posture"],
        ["4.", "Target Architecture, Real-Time CMS, Public Security Hygiene and WebP Media Pipeline"],
        ["5.", "End-to-End TSL Academy, Per-Event Payment Modes, QR Operations and Calendar Sync"],
        ["6.", "Outbound Email Anti-Abuse and Provider Protection Architecture"],
        ["7.", "Enterprise Admin Console, Interactive 8-Role RBAC, Self-Service Passwords and Governance"],
        ["8.", "Dynamic Admin-Driven SEO, AI Discovery, Social OG Sharing and Staff Directory"],
        ["9.", "Configurable Payment, SMS and Email Providers (with Brevo SMTP Relay and DNS Remediation)"],
        ["10.", "Database Architecture, Security, WCAG 2.2 AA Accessibility and Ghana Act 843 Compliance"],
        ["11.", "SectorFusion Enterprise Profile, Verified Delivery Team and Institutional Case Studies"],
        ["12.", "Phased 6-Week Implementation Schedule and Acceptance Gates"],
        ["13.", "Financial Proposal, Payment Milestones, Tax Clause and Optional Annual Maintenance"],
        ["14.", "Explicit Out-of-Scope and Client-Supplied Responsibilities Matrix"],
        ["15.", "Assumptions, Commercial Terms, Intellectual Property and Formal Proposal Acceptance"],
    ]
    add_styled_table(
        doc,
        ["Section", "Title"],
        toc_rows,
        [0.80, 5.70],
        header_hex=HEX_FOREST,
        font_size=9.2,
    )
    add_callout(
        doc,
        "Group Engineering Continuity",
        "SectorFusion Enterprise previously architected and proposed digital platforms across the BlueRock Holdings BRH group—including BlueRock Holdings BRH (SFE-BRH-2026-001), SLB Consulting Limited (SFE-SLB-2026-002-R5), and TAHAT Global Ltd (SFE-THT-2026-001-R2). This proposal extends that institutional architecture to cover TSL Sustainability's ESG advisory mandate, TSL Academy's configurable paid/invoice/complimentary training lifecycle, fail-closed email anti-abuse protection, Supabase WebP storage, interactive 8-role RBAC, and dynamic AI discovery.",
    )
    doc.add_page_break()


def build_document():
    doc = configure_document()
    build_cover_page(doc)
    build_toc_page(doc)

    # SECTION 1
    add_h1(doc, "1. EXECUTIVE SUMMARY AND STRATEGIC MANDATE")
    add_body(
        doc,
        "SectorFusion Enterprise submits this formal Technical and Financial Proposal for the end-to-end redevelopment and production delivery of the digital platform for TSL Sustainability Ltd and its executive capacity-building division, TSL Academy (https://tslsustainability.com). Building on our established group engineering continuity across BlueRock Holdings BRH (SFE-BRH-2026-001), SLB Consulting Limited (SFE-SLB-2026-002-R5), and TAHAT Global Ltd (SFE-THT-2026-001-R2), this engagement replaces TSL Sustainability's legacy PHP template and fragmented third-party event workflow with a single, self-managed institutional platform engineered specifically for ESG advisory and executive education in Ghana.",
    )
    add_body(
        doc,
        "Direct forensic inspection of tslsustainability.com, preregistration.online/1128, live December 2026 email campaigns, and authoritative Name.com DNS records confirmed severe operational failures: every page exposes unmodified Renovix placeholder contacts (info@renovix.biz, +14888444999) and declares <html lang=\"zxx\">; all 8 service links and /payment return HTTP 404; /events exceeds 36 seconds load time; /esg contains no body copy; /register displays a via.placeholder.com banner and colliding expired events; external workshop bookings lack online payment, valid Ghana phone/email checks, and group discounts; and campaign emails fall back to SMARTTAG SYSTEMS <contact@10440301.brevosend.com>.",
    )
    add_styled_table(
        doc,
        ["Platform Pillar", "Delivered Institutional Capabilities"],
        [
            [
                "1. Real-Time CMS, Public Hygiene & WebP Media",
                "Zero hardcoded public copy across all public routes; 10 Realtime CMS tables; zero visible Admin Portal links on public chrome (direct /admin URL access); 56 verified WebP assets in Supabase Storage bucket tsl-media (49 migrated assets, 1200x630 OG card, 6 bespoke realistic Accra ESG editorial photographs); live browser-side WebP conversion across all single-image and batch Gallery Admin uploaders.",
            ],
            [
                "2. TSL Academy Commerce, Per-Event Payments & Calendar Sync",
                "Five-placement real-time Ad Engine wired to individual, corporate group, and walk-in registration (early-bird + 3+ 10% group discounts), per-event configurable payment modes (Online + Invoice, Invoice-Only, Complimentary/Free), Paystack/Hubtel/Flutterwave/Stripe and Bank Transfer settlement, RFC 5545 /calendar.ics feed & .ics attachments, QR tickets, physical lanyard badge sheets, camera QR check-in with undo logs, verifiable certificates (/verify/:code), and opt-in CRM broadcasts.",
            ],
            [
                "3. Outbound Email Anti-Abuse & Provider Protection",
                "Prevents SMTP/Private Email/Brevo provider suspension from bot form-bombing. Disables automated outgoing replies to unverified external form submitters (disable_unverified_external_replies = true default; external emails fire strictly after verified online payment or authenticated staff action), enforces dual-mode CAPTCHA across all 7 public forms (auto Cloudflare Turnstile with server-issued single-use cryptographic SVG arithmetic fallback), honeypots, timing checks, Postgres rate limits, fail-closed outbound mail guard, Admin Master Kill Switch, daily cap, and security audit log.",
            ],
            [
                "4. Admin Console & Interactive 8-Role RBAC",
                "Direct-URL 13-module console enforcing 8 database-backed RBAC roles and 25 granular permissions; Interactive Role Editor, Batch User Assignment, live toggleable Permission Matrix with permanent super_admin and last-super-admin database guards; self-service Forgot/Reset/Accept-Invite/Change Password flows; standardized paginated tables with bulk actions; structured Navigation/Footer editors; universal accessible ConfirmDialog modals; Maintenance Mode.",
            ],
            [
                "5. Dynamic SEO, AI Discovery, Social OG & Staff Directory",
                "Live database-backed /robots.txt (with Admin AI-bot and disallow controls), /sitemap.xml, /llms.txt, /llms-full.txt, 9-tool Streamable-HTTP MCP server (/api/mcp including list_leadership_and_staff), A2A Agent Card, UCP catalog, Edge Renderer emitting Person JSON-LD on /about and item-specific og:image tags falling back to brand/tsl-og-default.webp, WebMCP, and hybrid FTS + pg_trgm search.",
            ],
            [
                "6. Ghana Act 843 & WCAG 2.2 AA Compliance",
                "Persistent Act 843 cookie consent ledger (cookie_consents + /admin/compliance), dedicated /privacy, /cookies, /terms, and /accessibility pages, floating WCAG 2.2 AA AccessibilityPanel display controls, public accessibility reporting and Admin triage inbox (accessibility_feedback), and verified contrast across desktop and mobile viewports.",
            ],
        ],
        [1.90, 4.60],
        font_size=8.4,
    )
    add_styled_table(
        doc,
        ["Architectural Layer", "Production Technology and Commercial Baseline"],
        [
            ["Frontend and Accessibility", "React 19  |  TypeScript 5.9 (Strict)  |  Vite 6  |  Tailwind CSS v4  |  WCAG 2.1/2.2 AA  |  Browser WebP Conversion"],
            ["Database, Storage & Realtime", "Supabase PostgreSQL 17 (34 Public Tables, 100% RLS, Zero Unindexed FKs, 3 security_invoker Views, 10 Realtime Tables, tsl-media Bucket)"],
            ["Serverless Security & AI", "TypeScript Serverless APIs (Fail-Closed Email Anti-Abuse, Dual-Mode CAPTCHA, Payments, Brevo API/SMTP Relay, RFC 5545 .ics, Dynamic /robots.txt, Sitemap, LLMs, 9-Tool MCP, UCP, Edge OG/Markdown Renderer)"],
            ["Commercial Baseline", "GHS 34,500.00  |  6-Week Phased Schedule  |  40% / 30% / 30% Milestones  |  30-Day Post-Launch Engineering Warranty"],
        ],
        [1.85, 4.65],
        font_size=8.6,
    )

    # SECTION 2
    add_h1(doc, "2. GHANA INDUSTRY AND REGULATORY CONTEXT")
    add_body(
        doc,
        "Under the Companies Act, 2019 (Act 992) and the Institute of Chartered Accountants, Ghana Act, 2020 (Act 1058), ICAG formally approved Ghana's phased adoption roadmap for the International Sustainability Standards Board (ISSB) standards—IFRS S1 (General Requirements for Disclosure of Sustainability-related Financial Information) and IFRS S2 (Climate-related Disclosures). Both standards structure corporate disclosures across Governance, Strategy, Risk Management, and Metrics and Targets.",
    )
    add_styled_table(
        doc,
        ["ICAG Adoption Phase", "Mandatory Effective Date", "Covered Entities in Ghana", "Statutory Reporting and Assurance Rules"],
        [
            [
                "Phase 1: Voluntary Adoption",
                "1 January 2024 – 2026",
                "Early-adopting companies and regulated financial institutions",
                "Voluntary adoption aligned with ISSB effective dates and Bank of Ghana climate-risk directives.",
            ],
            [
                "Phase 2 (Group 1): Significant Public Interest Entities (SPIEs)",
                "1 January 2027",
                "GSE-listed firms, regulated banks, insurers, corporate trustees, pension schemes, public limited companies, mining, upstream oil and gas, refineries, cement, automobile manufacturing, non-renewable power",
                "Mandatory inclusion in the Annual Report positioned after the Directors' Report and before the Independent Auditor's Report, signed by two directors and the Chief Sustainability Officer (or designated executive).",
            ],
            [
                "Phase 2/3 (Group 2): Other Mandatory Adopters (OMAs)",
                "1 January 2028",
                "Remaining companies incorporated under Act 992 outside statutory exemptions",
                "Full mandatory adoption across private-sector corporate preparers using IFRS S1/S2 transition reliefs where applicable.",
            ],
            [
                "GHG Accounting & Assurance (ISSA 5000)",
                "Voluntary Year 1; Mandatory Year 2+",
                "All adopting entities under ICAG guidelines",
                "GHG Protocol Scope 1 (direct) and Scope 2 (purchased electricity/energy) inventories required under IFRS S2; external assurance under ISSA 5000 progresses from limited to reasonable assurance via ICAG-licensed practitioners.",
            ],
        ],
        [1.30, 1.00, 2.05, 2.15],
        font_size=8.4,
    )
    add_body(
        doc,
        "As an ISSB Training Partner convening regional decision-makers through the Africa Global ESG and Sustainability Reporting Summit and executing intensive preparer cohorts (including the 16–17 December 2026 IFRS S1 and S2 Sustainability Reporting for Preparers workshop priced at GHS 7,500 regular / GHS 5,000 seasonal / GHS 4,500 group rate for 3+ delegates), TSL Sustainability requires institutional digital infrastructure capable of converting statutory demand directly into enrolled cohorts and advisory mandates without external vendor friction.",
    )

    # SECTION 3
    add_h1(doc, "3. FORENSIC AUDIT OF EXISTING PLATFORM, REGISTRATION AND DNS")
    add_body(
        doc,
        "Full line-by-line technical evidence is recorded in the companion TRD (SFE-TSL-2026-001-TRD). The table below contrasts every verified live defect recorded on 12 December 2026 across tslsustainability.com, preregistration.online/1128, and Name.com DNS against the production-delivered architecture.",
    )
    add_styled_table(
        doc,
        ["Audit Dimension", "Verified Legacy State (12 December 2026)", "Delivered Production Platform (SFE-TSL-2026-001)"],
        [
            [
                "Core Technology & Caching",
                "Apache/PHP CodeIgniter on unmodified Renovix HTML template; Cache-Control: no-store breaks browser bfcache; unused DataTables, pdfmake, and JSZip loaded.",
                "React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, Supabase PostgreSQL 17, and edge serverless APIs with immutable asset caching and route code splitting.",
            ],
            [
                "SEO, Language & AI Discovery",
                "<html lang=\"zxx\">, duplicate <title>TSL - Welcome</title>, empty meta descriptions, HTTP 404 on /robots.txt, /sitemap.xml, /llms.txt; Desktop Lighthouse SEO 60/100.",
                "<html lang=\"en\">, unique per-route metadata, dynamic database-backed /robots.txt, /sitemap.xml, /llms.txt, /llms-full.txt, 9-tool MCP, UCP catalog, and Edge Renderer with item-specific og:image.",
            ],
            [
                "Brand Integrity, Chrome & Navigation",
                "Header displays Renovix mailto:info@renovix.biz and tel:+14888444999; /home has typo info@tslsustainability.co; relative links 404 on /blog/*; malformed footer hides 5 links.",
                "Single-source site_settings syncing verified Accra contacts globally; structured CMS navigation/footer editors; non-overlapping search across 1024px–1536px; zero visible Admin links on public chrome.",
            ],
            [
                "Services & ESG Content",
                "8 of 8 /services cards link to missing .html files (HTTP 404); /esg has zero body content below the hero.",
                "9 complete advisory detail pages (/services/:slug) with bespoke Storage WebP imagery and an authoritative /esg Knowledge Hub covering ICAG 2027/2028 rules, Scope 1/2 GHG, and ISSA 5000.",
            ],
            [
                "Events Performance, Media & Checkout",
                "/events exceeded 36 seconds load time loading 43+ unoptimized JPGs including a 21.7MP poster; /payment returns HTTP 404; /register shows via.placeholder.com/1500x500 and expired 2025/2026 events.",
                "Sub-2.5s LCP events hub backed by tsl-media WebP storage, per-event configurable payment modes (Online + Invoice, Invoice-Only, Free), early-bird and 3+ 10% group pricing, and RFC 5545 .ics calendar sync.",
            ],
            [
                "TSL Academy & External Form",
                "/academy omits ISSB Training Partner status and has no catalogue; external preregistration.online/1128 traps copy in one JPEG, breaks Ghana phone entry (type=\"number\"), disables email checks (noValidate), clips submit button, and has no checkout.",
                "Native TSL Academy portal across In-Person, Virtual, and Hybrid programmes, CAPTCHA-protected booking, QR tickets, physical lanyard badge print sheets, camera QR check-in with undo logs, and /verify/:code certificates.",
            ],
            [
                "Email Auth, SMS & Anti-Abuse Risk",
                "Campaign emails sent from SMARTTAG SYSTEMS <contact@10440301.brevosend.com>; tslsustainability.com SPF and DKIM omit Brevo/Resend; DMARC p=none lacks rua; open forms risk provider suspension from bot abuse.",
                "Authenticated @tslsustainability.com delivery via Brevo REST/SMTP relay, Resend, or Custom SMTP with SPF/DKIM/DMARC remediation, Ghana SMS gateways, disabled unverified external form replies, dual-mode CAPTCHA, rate limits, and Admin Master Kill Switch.",
            ],
            [
                "Careers, Contrast & Accessibility",
                "24 roles hidden inside a JS <select> (uncrawlable); JS console errors on /blog, /careers, /request; Lighthouse Accessibility 88/100; #FF6D00 (2.82:1) and black-on-teal (3.0:1) fail WCAG AA.",
                "All 24 Accra Hybrid roles indexed with JobPosting JSON-LD; zero console errors; WCAG 2.2 AA contrast tokens (>=4.5:1); floating AccessibilityPanel, Act 843 cookie consent ledger, and accessibility feedback inbox.",
            ],
        ],
        [1.35, 2.65, 2.50],
        font_size=8.2,
    )

    # SECTION 4
    add_h1(doc, "4. REAL-TIME CMS, PUBLIC SECURITY HYGIENE AND WEBP MEDIA PIPELINE")
    add_h2(doc, "4.1 100% Real-Time CMS Public Website and Security Separation")
    add_body(
        doc,
        "Every public route reads directly from Supabase PostgreSQL (site_settings, cms_sections, and domain tables) with zero hardcoded marketing copy. Ten public CMS tables publish to Supabase Realtime so edits saved in /admin propagate immediately to connected browser sessions without redeployment or manual refresh. To preserve strict administrative separation, public website chrome (Navbar, Footer, NotFoundPage, MaintenanceGate, and mobile drawers) exposes zero visible Admin Portal links or /admin anchors; authorized TSL personnel access /admin directly by URL.",
    )
    add_styled_table(
        doc,
        ["Public Route Group", "Dynamic Content Scope and Authentic TSL Coverage"],
        [
            ["Home (/)", "CMS hero, five-placement interactive ad engine, flagship December 2026 IFRS S1/S2 workshop spotlight, TSL Academy overview, 9 advisory services showcase, summit highlights, latest insights, and CAPTCHA-guarded newsletter sign-up."],
            ["About & Leadership (/about)", "Firm profile, BlueRock Holdings group context, verified 4-member leadership team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama) projected into Person JSON-LD and AI discovery feeds, institutional partners, and sponsors."],
            ["Advisory Services (/services, /:slug)", "9 dedicated service pages: ESG Strategy Crafting, IFRS S1 & S2 Reporting, Scope 1 & 2 GHG Accounting, Limited Assurance & ISSA 5000 Readiness, Stakeholder Governance, Supply Chain Sustainability, ESG Metrics, Green Finance Counsel, and Corporate Training."],
            ["ESG Knowledge Hub (/esg)", "Environmental, Social, and Governance pillar guides, ICAG Ghana 2027/2028 mandatory compliance matrix, Scope 1/2 GHG boundaries, and ISSA 5000 limited assurance checklists."],
            ["TSL Academy (/academy, /:slug)", "Prominent ISSB Training Partner positioning across 6 structured In-Person, Virtual, and Hybrid courses with curricula, learning outcomes, faculty metadata, technical memos, and CAPTCHA-guarded programme inquiries."],
            ["Events & Galleries (/events, /gallery)", "WebP lazy-loaded directory for upcoming workshops and completed flagships, per-event payment indicators, RFC 5545 CalendarSyncMenu, and tagged photo albums with native <dialog> lightbox."],
            ["Insights, Careers, Verify & Governance", "Editorial memos and summit media (YouTube 95aEOvN9smM), all 24 authentic Accra Hybrid openings with JobPosting JSON-LD, CAPTCHA-guarded /contact desk, QR/manual /verify/:code portal, and statutory /privacy, /cookies, /terms, and /accessibility routes."],
        ],
        [1.90, 4.60],
        font_size=8.6,
    )

    add_h2(doc, "4.2 Supabase Storage WebP Media Pipeline and Live Client-Side Conversion")
    add_body(
        doc,
        "Migration 006_storage_buckets.sql provisions the dedicated public Supabase Storage bucket tsl-media (15 MB file limit, strict MIME allowlist) governed by four explicit Row-Level Security policies on storage.objects: public read (SELECT) and authenticated staff-only write (INSERT, UPDATE for upsert replacements, and DELETE).",
    )
    add_body(
        doc,
        "All 49 legacy external images previously hotlinked from tslsustainability.com and eventregistration.online, the generated 1200x630 branded OpenGraph card (brand/tsl-og-default.webp), and 6 bespoke realistic Accra ESG editorial photographs (Scope 1 & 2 GHG industrial accounting, ISSA 5000 boardroom assurance, Accra green finance, supply chain ESG assessment, IFRS virtual clinic, and the ICAG 2027/2028 roadmap briefing)—56 verified image/webp assets in total—are served cleanly from tsl-media with zero external legacy image hotlinks anywhere in PostgreSQL or source code.",
    )
    add_body(
        doc,
        "For ongoing publishing, every image field in the Admin Console embeds AdminImageUploader (backed by src/lib/mediaUpload.ts), converting uploaded JPEG, PNG, AVIF, and GIF files into aspect-preserved WebP directly in the administrator's browser before uploading to tsl-media and reporting byte savings. Gallery administration additionally includes AdminMultiImageUploader for concurrent multi-photo batch WebP uploads directly into gallery_media with full audit logging.",
    )

    # SECTION 5
    add_h1(doc, "5. TSL ACADEMY, PER-EVENT PAYMENT MODES, QR OPS AND CALENDAR SYNC")
    add_body(
        doc,
        "Extending our TAHAT Global conversion architecture (SFE-THT-2026-001-R2), the platform manages the complete executive training and summit lifecycle from promotional launch through verifiable credentials:",
    )
    add_styled_table(
        doc,
        ["Lifecycle Stage", "Operational Modules and Engineering Controls"],
        [
            [
                "1. Real-Time Ad & Campaign Engine (ad_campaigns)",
                "Supports urgent 8–9 day workshop campaigns across five non-intrusive placements (announcement_bar, hero_spotlight, slide_in_card, modal_offer, inline_banner) with four themes (emerald, gold, slate, urgent), countdown timers, page targeting, active windows, direct registration or CAPTCHA-guarded callback CTAs, and impression/click analytics via track_ad_event.",
            ],
            [
                "2. Individual, Corporate Group & Walk-In Registration",
                "Row-locked PostgreSQL booking (create_event_registration) enforces seat capacity, accessible Ghanaian telephone (+233) and email validation, single or multi-delegate corporate rosters, automatic early-bird rates (GHS 5,000 vs. GHS 7,500 regular) and 3+ delegate 10% group discounts (GHS 4,500 each), and unique attendee QR tokens. Event coordinators can also enter walk-in or telephone delegates directly inside /admin/events?tab=registrations.",
            ],
            [
                "3. Per-Event Configurable Payment Modes",
                "Migration 007_anti_abuse_and_event_payments.sql adds per-event controls (require_payment, online_payment_enabled, allowed_payment_providers, payment_instructions) configured inside EventsOperationsManager (with payment-mode badges and filtering) and enforced across create_event_registration, api/payments.ts, EventDetailPage, and EventRegistrationModal.",
            ],
            [
                "4. Multi-Provider Checkout & Proforma Reconciliation",
                "Routes online checkout through allowed active gateways (Paystack sandbox/live, Hubtel, Flutterwave, or Stripe) with mandatory server-side webhook verification, alongside Bank Transfer / Corporate Proforma Invoice reconciliation by Finance Officers.",
            ],
            [
                "5. RFC 5545 Calendar Sync & .ics Email Attachments",
                "Publishes a live subscribable /calendar.ics feed (Africa/Accra timezone) and single-event/registration .ics downloads via CalendarSyncMenu (Google Calendar, Outlook, Apple Calendar), while verified confirmation and calendar-invite emails automatically attach RFC 5545 .ics files.",
            ],
            [
                "6. Badges, Camera QR Check-In, Certificates & CRM",
                "Configurable 90mm x 125mm lanyard badge print sheets (default-delete protected), browser-camera QR scanning (html5-qrcode) into attendance_logs with searchable Attendance Logs History and ConfirmDialog undo support, configurable A4 PDF certificate templates, public QR/manual verification at /verify/:code, and opt-in former-participant CRM broadcasts.",
            ],
        ],
        [1.90, 4.60],
        font_size=8.4,
    )

    add_h2(doc, "5.1 Per-Event Configurable Registration and Payment Matrix")
    add_styled_table(
        doc,
        ["Configured Event Mode", "Event Database Flags", "Public Checkout and Backend Enforcement"],
        [
            [
                "Online Payment & Proforma Invoice",
                "require_payment = true, online_payment_enabled = true",
                "Displays active online gateways (filtered to allowed_payment_providers if set) alongside Bank Transfer / Proforma Invoice and custom payment_instructions. Verified online payment triggers receipt and .ics email dispatch.",
            ],
            [
                "Invoice / Bank Transfer Only",
                "require_payment = true, online_payment_enabled = false",
                "Hides online checkout gateways in the registration modal and coerces payment_provider = 'bank_transfer' server-side; displays custom corporate invoicing instructions for Finance Officer verification.",
            ],
            [
                "Complimentary / Free Registration",
                "require_payment = false",
                "Switches registration into a streamlined 2-step flow (Details + CAPTCHA directly to Confirmed QR Pass, Badge code, and Calendar Sync), skipping checkout and recording total_amount = 0, payment_status = 'waived', status = 'confirmed', and payment_provider = 'free_registration'.",
            ],
        ],
        [1.45, 1.85, 3.20],
        font_size=8.4,
    )

    # SECTION 6
    add_h1(doc, "6. OUTBOUND EMAIL ANTI-ABUSE AND PROVIDER PROTECTION ARCHITECTURE")
    add_body(
        doc,
        "Websites that automatically dispatch email replies to unverified addresses submitted on public forms are routinely targeted by botnets performing form-bombing and backscatter attacks. Because unsolicited replies generate rapid bounce spikes and spam complaints against third-party mailboxes, email providers (hosted SMTP, Private Email, and Brevo) suspend offending domains or accounts—disrupting legitimate corporate communications across @tslsustainability.com.",
    )
    add_styled_table(
        doc,
        ["Protection Layer", "Engineered Control and Runtime Guarantee"],
        [
            [
                "Disabled Unverified External Auto-Replies",
                "email_anti_abuse_settings.disable_unverified_external_replies defaults to true. All 7 public forms (Contact/RFP, Academy Inquiry, Ad Callback, Career Application, Newsletter, Accessibility Feedback, and Event Registration) persist submissions through POST /api/public-submit without firing automated emails to unverified external addresses. External confirmations dispatch strictly after cryptographically verified online payment (payment_status = 'paid') or an explicit authenticated staff action in /admin.",
            ],
            [
                "Mandatory Auto-Selecting Dual-Mode CAPTCHA",
                "Every public form embeds PublicFormGuard backed by GET /api/captcha. When TURNSTILE_SECRET_KEY and a Turnstile site key (TURNSTILE_SITE_KEY, VITE_TURNSTILE_SITE_KEY, or Admin-configured turnstile_site_key) are configured, Cloudflare Turnstile activates automatically. When Turnstile credentials are absent, the server automatically issues a single-use cryptographic SVG arithmetic challenge stored in public.captcha_challenges (5-minute TTL, HMAC-SHA256 hashed tokens and answers, atomic used_at claim, zero anon/authenticated access).",
            ],
            [
                "Honeypot, Timing & Persistent Rate Limits",
                "Rejects automated scripts via off-screen honeypot trapping (company_website_url), minimum form-fill timing (min_form_fill_ms, default 2,500 ms), and persistent PostgreSQL sliding-window IP-hash rate limits (form_rate_limits, default 5 submissions per 15 minutes per form type, returning HTTP 429).",
            ],
            [
                "Fail-Closed Guard & Master Kill Switch",
                "assertOutboundEmailAllowed() wraps every email dispatch in api/notifications.ts. If settings cannot be queried from PostgreSQL, outbound mail fails closed and halts. Administrators control an immediate Master Outbound Email On/Off Kill Switch (outbound_email_enabled, protected by ConfirmDialog and a prominent operational/paused banner) plus a configurable daily_outbound_email_cap (default 250/day, shown with a live daily sent meter) inside /admin/system?tab=anti-abuse.",
            ],
            [
                "Security Forensics Audit Log (email_anti_abuse_logs)",
                "Records every blocked and permitted anti-abuse event (master_switch_blocked, daily_cap_blocked, unverified_reply_blocked, captcha_failed, honeypot_triggered, timing_too_fast, rate_limited, allowed) inside /admin/system?tab=anti-abuse with event-type, form-type, and date-range filters plus CSV export.",
            ],
        ],
        [1.90, 4.60],
        font_size=8.4,
    )
    add_callout(
        doc,
        "Fail-Closed Provider Protection Guarantee",
        "Even under database connectivity degradation or credential misconfiguration, the outbound mail dispatcher fails closed rather than failing open. Combined with zero automated replies to unverified external form submitters, mandatory CAPTCHA on all 7 public forms, persistent PostgreSQL rate limiting, and a one-click Master Kill Switch, TSL Sustainability's Private Email/SMTP and Brevo accounts remain insulated against bot-triggered provider suspension.",
    )

    # SECTION 7
    add_h1(doc, "7. ENTERPRISE ADMIN CONSOLE, INTERACTIVE 8-ROLE RBAC AND GOVERNANCE")
    add_body(
        doc,
        "The direct-URL Admin Console (/admin) spans 13 lazy-loaded operational modules enforcing server-verified JWT authentication, 8 database-backed RBAC roles (super_admin, admin, content_manager, event_coordinator, finance_officer, marketing_officer, viewer, member), and 25 granular permissions stored in public.roles and public.role_permissions and evaluated via private.has_permission().",
    )
    add_styled_table(
        doc,
        ["Governance Module", "Delivered Operational Capabilities"],
        [
            [
                "Interactive Role Management & Permission Matrix",
                "Inside /admin/users?tab=roles, super administrators operate an Interactive Role Editor (update_role display names and descriptions), Batch User Assignment (assign_role_members with search and membership filters), and a live toggleable 8-role x 25-permission matrix (set_role_permissions) with sticky unsaved-changes review. UI and PostgreSQL trigger private.guard_super_admin_changes() permanently lock super_admin permissions and block any caller from demoting, deactivating, or deleting the last active super_admin account.",
            ],
            [
                "Self-Service Authentication & Account Security",
                "Session-independent password recovery and invite onboarding routes (/admin/forgot-password, /admin/reset-password, /admin/accept-invite), /admin/account (MyAccountManager) for profile editing and self-service password change, must_change_password enforcement, and log_auth_event audit logging.",
            ],
            [
                "Standardized Enterprise Tables & Bulk Actions",
                "Uniform pagination (10 / 25 / 50 / 100), visible range indicators, multi-field filters, aria-sort column sorting, tabular numeric formatting, filtered CSV export, and multi-select bulk actions (including bulk role changes, user activation/deactivation, bulk Move to Album on gallery_media, and batch status/delete operations).",
            ],
            [
                "Universal ConfirmDialog & Structured CMS",
                "Zero browser window.confirm, window.alert, or window.prompt calls across all 13 Admin modules; every destructive action requires an accessible native ConfirmDialog modal. /admin/cms?tab=navigation provides structured Header Navigation and Footer Column editors with Up/Down ordering (zero raw JSON editing).",
            ],
            [
                "System Configuration, Maintenance & Audit Logs",
                "Unified panels for Payment, Email, SMS, Email Security & Anti-Abuse (?tab=anti-abuse), live test_provider diagnostics, chronological audit_logs, and one-toggle Scheduled Downtime Banner and Full Maintenance Mode preserving direct /admin access.",
            ],
        ],
        [1.95, 4.55],
        font_size=8.4,
    )

    # SECTION 8
    add_h1(doc, "8. DYNAMIC ADMIN-DRIVEN SEO, AI DISCOVERY, SOCIAL OG AND STAFF DIRECTORY")
    add_body(
        doc,
        "Every search directive, sitemap entry, social preview card, and AI discovery catalog queries live Supabase PostgreSQL records dynamically—propagating Admin-published News, Events, TSL Academy programmes, Services, Galleries, Careers, and Leadership/Staff profiles immediately without code deployments.",
    )
    add_styled_table(
        doc,
        ["Endpoint / Protocol", "Live Database Specification"],
        [
            [
                "Dynamic /robots.txt (api/robots.ts)",
                "Replaces static public/robots.txt; reads Admin-configured site_settings.seo_defaults.robots_allow_ai_bots and robots_extra_disallow (editable in /admin/cms?tab=settings), publishes /sitemap.xml, /llms.txt, and /llms-full.txt directives, and permanently disallows /admin/ and /api/admin-*.",
            ],
            [
                "Dynamic /sitemap.xml (api/sitemap.ts)",
                "Indexes core routes, CMS sections, 9 advisory services, 6 TSL Academy programmes, published events, news articles, gallery albums, and 24 career openings with live lastmod timestamps.",
            ],
            [
                "/llms.txt & /llms-full.txt (api/llms.ts)",
                "Generates structured Markdown summaries and expanded catalogues covering ESG services, ICAG IFRS S1/S2 alignment, Leadership and Staff Directory (excluding private emails and auth PII), TSL Academy courses, event pricing and payment modes, and careers.",
            ],
            [
                "/.well-known/mcp.json, agent.json & POST /api/mcp",
                "Streamable-HTTP JSON-RPC 2.0 public MCP server exposing 9 live tools: get_organization_profile, list_leadership_and_staff, list_services, list_academy_programs, list_events, get_event_details, search_tsl_content, verify_certificate, and Zod-validated submit_inquiry.",
            ],
            [
                "/.well-known/ucp.json & /api/ucp/catalog",
                "Universal Commerce Protocol discovery and live structured catalogue publishing active academy courses, upcoming events, pricing/group tiers, per-event payment modes, and active checkout methods.",
            ],
            [
                "Edge Bot, Social Crawler & Markdown Renderer (api/render.ts)",
                "Serves clean Markdown on Accept: text/markdown and lightweight semantic HTML with JSON-LD (Organization, EducationalOrganization, Person for Leadership/Staff on /about, Service, Course, Event, Article, JobPosting) plus item-specific social share og:image / twitter:image (summary_large_image) falling back cleanly to brand/tsl-og-default.webp (1200x630) or brand/tsl-logo.webp.",
            ],
            [
                "Browser WebMCP & Hybrid Search",
                "Feature-detected navigator.modelContext tool registration (src/lib/webmcp.ts) paired with PostgreSQL weighted full-text (ts_rank_cd) plus trigram (pg_trgm) search across all published collections.",
            ],
        ],
        [2.05, 4.45],
        font_size=8.4,
    )

    # SECTION 9
    add_h1(doc, "9. CONFIGURABLE PROVIDERS, BREVO SMTP RELAY AND DNS REMEDIATION")
    add_body(
        doc,
        "All third-party payment, SMS, and email services execute behind modular server-side adapters with strict secret_config column revocation so TSL Sustainability retains vendor independence and direct ownership of all merchant accounts and usage commissions.",
    )
    add_styled_table(
        doc,
        ["Provider", "Category", "Verified Rate Baseline (Client Out-of-Scope)", "Architectural Integration Role"],
        [
            ["Paystack Ghana", "Payment", "1.95% flat (MTN/Telecel/AT MoMo + Cards); GHS 0 monthly; T+1 settlement; GHS 1 MoMo / GHS 8 Bank payout.", "Default primary online checkout (sandbox & live; HMAC-SHA512 webhooks)."],
            ["Hubtel Ghana", "Payment", "~1.95% standard (1.5%–2.0% by tier); Bank of Ghana Enhanced PSP; supports GHQR and USSD.", "Configurable Ghanaian alternative."],
            ["Flutterwave Ghana", "Payment", "MoMo ~1.85%–2.0% (Telecel up to 2.2%); Local Cards ~2.3%–2.6%; Intl Cards 4.8%; 1.5% MoMo / GHS 10 Bank payout.", "Pan-African multi-currency summit option."],
            ["Stripe", "Payment", "US standard 2.9% + $0.30 (+1.5% intl + FX); Ghana is on Extended Network (no direct Ghana accounts).", "Optional adapter for eligible foreign USD/EUR subsidiary only."],
            ["Bank Transfer / Proforma", "Payment", "0% gateway commission; automated invoice code reconciled by Finance Officers.", "Active companion for corporate group bookings and sole mode on Invoice-Only events."],
            ["Arkesel", "SMS", "Expiring ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035.", "Default primary Ghana SMS gateway (free sandbox, DLR webhooks)."],
            ["Hubtel SMS / mNotify", "SMS", "Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS (non-expiring prepaid credits).", "Switchable domestic Ghana SMS alternatives."],
            ["Twilio", "SMS", "~$0.3741 USD/segment outbound to Ghana (>10x local gateway cost).", "Optional fallback solely for non-Ghana international delegates."],
            ["Brevo (API v3 + SMTP Relay)", "Email", "Free: 300 emails/day (~9,000/mo); Starter from ~$9/mo; Standard ~$18/mo (unbranded).", "Default primary supporting Brevo REST API v3 and Brevo SMTP relay (smtp-relay.brevo.com:587) with .ics attachments, shielded by the fail-closed anti-abuse guard and daily cap."],
            ["Resend / Custom SMTP", "Email", "Resend: Free 3,000/mo (100/day), Pro $20/mo (50k/mo); Custom SMTP: existing hosted mail.", "Switchable transactional API or TLS domain SMTP failover."],
        ],
        [1.35, 0.72, 2.48, 1.95],
        font_size=8.1,
    )
    add_callout(
        doc,
        "Mandatory Email DNS Authentication Remediation (tslsustainability.com)",
        "Live DNS inspection on Name.com confirmed that tslsustainability.com currently lacks Brevo/Resend SPF authorization, lacks Brevo/Resend DKIM selectors, and publishes DMARC as p=none without an aggregate reporting address—causing December 2026 Brevo broadcasts to fall back to SMARTTAG SYSTEMS <contact@10440301.brevosend.com>. During cutover, SectorFusion Enterprise merges Brevo/Resend DNS records cleanly within RFC 7208 SPF lookup limits, publishes 2048-bit DKIM keys, enables DMARC aggregate reporting (rua=mailto:dmarc@tslsustainability.com), preserves existing MX and Google Search Console verification records, and stages progression to p=quarantine and p=reject compliant with Google and Yahoo 2024+ sender rules.",
    )

    # SECTION 10
    add_h1(doc, "10. DATABASE, SECURITY, WCAG 2.2 AA AND ACT 843 COMPLIANCE")
    add_body(
        doc,
        "The platform runs on 34 normalized PostgreSQL 17 tables across migrations 001 through 007 with Row-Level Security enabled on 100% of public tables (34/34), zero unindexed foreign keys, 3 security_invoker = true views, 10 Realtime-published CMS tables, and 4 explicit Storage RLS policies protecting the tsl-media bucket. Administrative authorization never relies on client-modifiable raw_user_meta_data; all policies verify active database role and permission membership via hardened private schema helpers (private.has_permission() and private.guard_super_admin_changes()). Provider secret_config columns are revoked at the PostgreSQL column level from anon and authenticated roles and accessed strictly inside serverless functions; anti-abuse tables (captcha_challenges, form_rate_limits) are strictly server-only.",
    )
    add_body(
        doc,
        "Frontend engineering satisfies WCAG 2.1 / 2.2 Level AA and Modern Web Guidance standards: minimum 4.5:1 body contrast (replacing legacy #FF6D00 and black-on-teal defects), native <dialog> modals with Safari light-dismiss pointer fallbacks, :user-invalid accessible validation with synced ARIA states, container-query responsive tables, prefers-reduced-motion discipline with pause/play controls on auto-advancing spotlights, floating AccessibilityPanel display preferences (text scaling, high contrast, link underlines, reduced motion, readable spacing), and a public accessibility_feedback reporting and Admin triage inbox.",
    )
    add_body(
        doc,
        "Alignment with the Ghana Data Protection Act, 2012 (Act 843) includes a persistent CookieConsent preference manager logged to public.cookie_consents (reviewable read-only in /admin/compliance), dedicated /privacy, /cookies, and /terms routes, explicit Email/SMS opt-in tracking, zero private staff email exposure in public discovery/MCP feeds, and minimal public PII on /verify/:code.",
    )

    # SECTION 11
    add_h1(doc, "11. SECTORFUSION ENTERPRISE PROFILE, DELIVERY TEAM AND CASE STUDIES")
    add_body(
        doc,
        "SectorFusion Enterprise (RGD Ghana Registration: BN555610525; GRA TIN: P0062456873) is a Ghanaian software engineering, enterprise systems, and cybersecurity firm based at Adjringanor, East Legon, Accra (with operations in Accra and Tamale and remote global delivery; Contact: +233 246 904 618 | info@sectorfusionenterprise.com | www.sectorfusionenterprise.com). Operating in IT and software engineering since 2013 and expanding into enterprise institutional platforms, SectorFusion Enterprise aligns every delivery with the Ghana Data Protection Act (Act 843) and WCAG 2.1/2.2 AA standards.",
    )
    add_h2(doc, "11.1 Assigned Verified Delivery Team")
    add_styled_table(
        doc,
        ["Name", "Verified Role and Credentials", "TSL Sustainability Engagement Ownership"],
        [
            ["Apiligu Asakiso", "Founder, CEO & Principal Solutions Architect (BSc CS, UDS; ISC2 CC; Meta Advanced React; 8+ yrs architecture & payments)", "Executive sponsor, overall platform architecture, payment/notification/anti-abuse design, and client governance."],
            ["Ahmed Abdul Karim", "Chief Technology Officer (BSc CS, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ yrs enterprise systems & AI/LLM)", "Serverless API layer, Remote MCP/UCP endpoints, dynamic /robots.txt and Edge Renderer, and deployment reliability."],
            ["Hermas Songtaa Wasaal", "Chief Information Security & Cloud Officer (BSc CSE, UMaT; ex-AITI-KACE Researcher; Cisco CyberOps, AWS CP, CCNA)", "Supabase 34-table RLS audit, fail-closed email anti-abuse hardening, secret isolation, Cloudflare WAF/HSTS, and SPF/DKIM/DMARC DNS cutover."],
            ["Fadlu Mohammed Haruna", "Senior Solutions Architect & Systems Integration Lead", "TSL Academy per-event payment flows, QR badge/ticket pipelines, camera attendance scanner, RFC 5545 calendar sync, and certificate verification."],
            ["Bernard Bitian Jabituk", "Creative Director & Content Strategist", "TSL ESG visual identity system, WCAG AA contrast tokens, bespoke Accra ESG editorial direction, badge/certificate layouts, and ad slot UX."],
            ["Abdul Basid Yakubu Kpaachi", "Operations & Executive Administration Lead", "Authentic content and WebP media migration coordination, UAT scheduling, 2-hour recorded admin training, and handover docs."],
            ["Basiru Habib", "Electrical Systems & Field Infrastructure Specialist", "Optional on-site summit/workshop check-in desk hardware and venue network readiness support if requested."],
        ],
        [1.45, 2.45, 2.60],
        font_size=8.3,
    )
    add_h2(doc, "11.2 Relevant Verified Institutional Case Studies")
    add_styled_table(
        doc,
        ["Institutional Client / Platform", "Verified Technical Scope and Relevance to TSL Sustainability"],
        [
            ["Ghana Highway Authority — QR Attendance & Boardroom Suite", "React, TypeScript, Supabase, html5-qrcode, jsPDF (43 tables, 44 RPCs, 18 Edge Functions); processed 500+ concurrent workshop/symposium QR check-ins atomically. Endorsed by Ing. Pual Y.A.P. Duah, DCE (Admin), GHA."],
            ["SLB Consulting Limited — Corporate CMS Platform", "React, TypeScript, Vite, Supabase RLS, 45+ pages, 35-block CMS builder, 27-module admin console, 10-template SMTP/Brevo email system, WCAG 2.1 AA. Endorsed by Dr.-Ing. Shelter Lotsu, MD & Founder."],
            ["Ghana Highway Authority — GHABMIS v4.1", "42-tenant nationwide executive scheduling, secretariat, and QR visitor kiosk suite deployed across Headquarters and 16 regions."],
            ["AxonPass & BlueRock Holdings BRH", "React 19 + Supabase offline-first certification engine (AxonPass) and BlueRock Holdings group corporate platform uniting SLB Consulting, TSL Sustainability, and TAHAT Global."],
        ],
        [2.05, 4.45],
        font_size=8.5,
    )

    # SECTION 12
    add_h1(doc, "12. PHASED 6-WEEK IMPLEMENTATION SCHEDULE AND ACCEPTANCE GATES")
    add_body(
        doc,
        "Development executes across six structured one-week phases commencing within 3 business days of signed acceptance and receipt of Milestone 1 deposit.",
    )
    add_styled_table(
        doc,
        ["Phase", "Window", "Core Engineering Activities and Deliverables", "Milestone Gate"],
        [
            ["Phase 1", "Week 1 (Days 1–5)", "Kickoff, TSL ESG WCAG AA design tokens, 34-table Supabase PostgreSQL deployment (001–007), tsl-media WebP storage bucket + RLS, 8-role/25-permission RBAC triggers, Paystack KYC & Ghana SMS Sender ID checklists.", "Approved UI system, live DB & Storage baseline."],
            ["Phase 2", "Week 2 (Days 6–10)", "Zero-hardcoding public website (Home, About/Leadership, 9 Services, ESG Hub, Academy, Events, Galleries, Insights, 24 Careers, Legal/Accessibility, Contact), 10 Realtime CMS tables, zero public Admin chrome links, 5-placement Ad Engine, live WebP Admin uploaders (single + batch Gallery).", "Staging preview of public site, WebP & CMS."],
            ["Phase 3", "Week 3 (Days 11–15)", "Individual/group/walk-in booking (early-bird + 3+ 10% group discounts), per-event payment modes (Online + Invoice, Invoice-Only, Free), RFC 5545 /calendar.ics & .ics attachments, physical lanyard badge print sheets, camera QR check-in with undo logs, certificate designer & /verify/:code.", "End-to-end event lifecycle staging build."],
            ["Phase 4", "Week 4 (Days 16–20)", "Outbound email anti-abuse architecture (disabled unverified replies, dual-mode Turnstile/SVG CAPTCHA on all 7 forms, honeypot, timing, Postgres rate limits, fail-closed Master Kill Switch, daily cap, audit logs), Paystack/Brevo SMTP relay/SMS adapters, Interactive Role Editor/Assignment/Matrix, self-service passwords, bulk actions, universal ConfirmDialog, Act 843 cookie consent & Maintenance Mode.", "Milestone 2: Full Staging UAT Readiness."],
            ["Phase 5", "Week 5 (Days 21–25)", "Dynamic /robots.txt (Admin-governed), /sitemap.xml, /llms.txt, /llms-full.txt, 9-tool /api/mcp (incl. list_leadership_and_staff), UCP catalog, Edge Renderer (Person JSON-LD + item-specific og:image), WebMCP, hybrid search, WCAG 2.2 AA & multi-viewport QA.", "Signed UAT & verified QA report."],
            ["Phase 6", "Week 6 (Days 26–30)", "Complete 56-asset WebP media & authentic content seeding; tslsustainability.com SPF/DKIM/DMARC authentication cutover; live production verification; 2-hour recorded admin training & complete handover documentation.", "Milestone 3: Live Launch & Handover."],
        ],
        [0.65, 0.90, 3.45, 1.50],
        font_size=8.2,
    )

    # SECTION 13
    add_h1(doc, "13. FINANCIAL PROPOSAL, PAYMENT MILESTONES AND MAINTENANCE")
    add_h2(doc, "13.1 Workstream Investment Breakdown")
    add_body(
        doc,
        "Binding contract currency is Ghana Cedis (GHS). Indicative USD equivalents are provided strictly for executive planning at GHS 15.00 = USD 1.00; optional USD invoicing applies the prevailing Bank of Ghana interbank mid-rate on invoice date.",
    )
    add_styled_table(
        doc,
        ["#", "Engineering Workstream", "Included Deliverables", "GHS", "Ref. USD"],
        [
            ["1", "Forensic Audit, Regulatory IA & Design System", "Live-site & external-form remediation plan, ICAG IFRS S1/S2 ESG Hub IA, WCAG 2.2 AA tokens, bespoke Accra ESG editorial direction & print stylesheets.", "4,200.00", "280.00"],
            ["2", "Public Platform, Real-Time CMS, WebP Pipeline & Ad Engine", "Zero-hardcoding public site, 10 Realtime CMS tables, zero public Admin chrome links, tsl-media WebP bucket + 56 WebP assets + live browser WebP single/batch Admin uploaders, 24 crawlable careers, galleries & 5-slot Ad Engine.", "6,800.00", "453.00"],
            ["3", "TSL Academy Commerce, Per-Event Payments, QR Ops, Calendar & Certificates", "Individual/group/walk-in checkout, early-bird & 3+ 10% group discounts, per-event configurable payment modes (Online + Invoice, Invoice-Only, Free), RFC 5545 /calendar.ics & .ics attachments, QR tickets, badge sheets, camera check-in + undo logs & /verify/:code.", "7,500.00", "500.00"],
            ["4", "Outbound Email Anti-Abuse, Providers, CRM & DNS Auth", "Fail-closed outbound email anti-abuse architecture (disabled unverified replies, dual-mode Turnstile/SVG CAPTCHA on 7 forms, Postgres rate limits, Master Kill Switch, daily cap, audit logs), 5 payment adapters, 4 SMS gateways, 3 email providers (incl. Brevo SMTP relay), CRM & SPF/DKIM/DMARC fix.", "5,500.00", "367.00"],
            ["5", "Admin Console, 34-Table DB, Interactive 8-Role RBAC & Compliance", "34-table PostgreSQL schema (100% RLS), 8-role/25-permission Interactive Role Editor, Batch Assignment, Permission Matrix & last-super-admin guards, self-service passwords, bulk actions, universal ConfirmDialog, Act 843 cookie consent ledger, AccessibilityPanel, audit logs & Maintenance Mode.", "4,800.00", "320.00"],
            ["6", "Dynamic Admin-Driven SEO, MCP, Social OG & AI Discovery", "Dynamic /robots.txt (api/robots.ts), /sitemap.xml, /llms.txt, /llms-full.txt, 9-tool Remote MCP (/api/mcp incl. list_leadership_and_staff), UCP catalog, Edge Renderer (Person JSON-LD + item-specific og:image with default fallback), WebMCP & hybrid search.", "3,200.00", "213.00"],
            ["7", "QA, Content Migration, Cutover & Training", "Cross-browser/mobile WCAG 2.2 AA & Lighthouse verification, authentic content/media seeding, production launch, 2-hour recorded training & handover docs.", "2,500.00", "167.00"],
            ["", "TOTAL DEVELOPMENT INVESTMENT", "Complete Turnkey Platform Redevelopment (Ref: SFE-TSL-2026-001)", "34,500.00", "2,300.00"],
        ],
        [0.30, 1.70, 2.75, 0.90, 0.85],
        total_row_indices=[7],
        right_align_cols=[3, 4],
        font_size=8.1,
    )

    add_h2(doc, "13.2 Milestone Payment Schedule and GRA Withholding Tax Clause")
    add_styled_table(
        doc,
        ["Milestone", "Share", "Amount (GHS)", "Payment Trigger and Commercial Terms"],
        [
            ["Milestone 1 — Commencement Deposit", "40%", "13,800.00", "Due upon signed proposal acceptance to commence Phase 1 engineering."],
            ["Milestone 2 — Staging & UAT Readiness", "30%", "10,350.00", "Due upon Staging Platform delivery covering Real-Time CMS, Academy payment modes, Anti-Abuse controls, QR ops, and Admin Console."],
            ["Milestone 3 — Production Cutover & Handover", "30%", "10,350.00", "Coterminous with production launch on tslsustainability.com, DNS auth cutover, 2-hour recorded training & handover docs."],
            ["TOTAL CONTRACT INVESTMENT", "100%", "34,500.00", "Bank Transfer or Corporate Mobile Money (MTN / Telecel)."],
        ],
        [1.85, 0.55, 1.00, 3.10],
        total_row_indices=[3],
        right_align_cols=[1, 2],
        font_size=8.6,
    )
    add_body(
        doc,
        "GRA 2026 Withholding Tax Provision: Quoted development fees are exclusive of applicable statutory levies where required. Where TSL Sustainability Ltd deducts 7.5% Withholding Tax (WHT) on technical services under Ghana Revenue Authority rules, TSL Sustainability Ltd shall issue the official GRA Withholding Tax Credit Certificate in favour of SectorFusion Enterprise (GRA TIN: P0062456873) within 30 calendar days of remittance.",
        size=9.4,
    )

    add_h2(doc, "13.3 Optional Annual Maintenance and Support Plans")
    add_body(
        doc,
        "A 30-day post-launch engineering warranty is included at no extra cost. Optional post-warranty annual SLA tiers are offered below:",
    )
    add_styled_table(
        doc,
        ["Annual SLA Tier", "Annual Fee (GHS)", "Included Support, Security and Operational Coverage"],
        [
            ["Standard SLA", "2,400.00 / yr", "Up to 10 routine content/event updates/mo; 5-business-day bug SLA; monthly security patches; Cloudflare/SSL/DNS and anti-abuse health monitoring; monthly uptime/backup report; 48-hour email/WhatsApp support."],
            ["Professional SLA", "4,800.00 / yr", "Up to 25 routine updates/mo; 2-business-day bug SLA; payment/SMS/email API version maintenance; quarterly SEO, Search Console & AI-discoverability audit; 2 new template enhancements/yr; 24-hour priority support; bi-annual review."],
            ["Enterprise SLA", "8,400.00 / yr", "Unlimited routine updates; same-day critical response SLA during flagship TSL summits/workshops; up to 40 hrs/yr custom feature engineering; weekly security/uptime reports; dedicated Principal Solutions Architect; monthly call."],
        ],
        [1.30, 1.15, 4.05],
        right_align_cols=[1],
        font_size=8.5,
    )

    # SECTION 14
    add_h1(doc, "14. EXPLICIT OUT-OF-SCOPE AND CLIENT-SUPPLIED RESPONSIBILITIES")
    add_body(
        doc,
        "All ongoing third-party accounts, regulatory merchant registrations, usage fees, and physical event consumables listed below remain client-owned and excluded from SectorFusion Enterprise's development fee:",
    )
    add_styled_table(
        doc,
        ["Out-of-Scope Category", "Client Responsibility and Scope Boundary", "Indicative External Cost"],
        [
            ["Domain & DNS Ownership", "Continued renewal of tslsustainability.com (Name.com) and timely DNS access for SPF/DKIM/DMARC and hosting cutover.", "Existing client asset (~GHS 200–350/yr)."],
            ["Domain Email / SMTP", "Dedicated @tslsustainability.com corporate mailboxes (info@, u.abiba@, dmarc@) and hosted mailbox SMTP credentials.", "Existing client hosted mail plan."],
            ["Payment Gateways & Fees", "Merchant onboarding, Bank of Ghana KYC, corporate bank settlement accounts, per-transaction fees, and payout/FX charges across Paystack, Hubtel, Flutterwave, or Stripe.", "Paystack 1.95%/txn; Hubtel ~1.95%; Flutterwave 1.85%–4.8%; Bank Transfer 0%."],
            ["SMS Credits & Sender ID", "Prepaid SMS credit top-ups and Ghana carrier alphanumeric Sender ID whitelisting (MTN/Telecel/AT, 3–14 business days).", "Arkesel ~GHS 0.0219–0.031/SMS; Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS."],
            ["Email & Optional Turnstile Plans", "Direct Brevo or Resend subscriptions when monthly volumes exceed free tiers; optional Cloudflare account if TSL activates Turnstile keys (built-in server cryptographic SVG CAPTCHA incurs GHS 0 external cost).", "Brevo Free (300/day) to ~$9–$18+/mo; Resend Free (3,000/mo) to $20+/mo; Turnstile Free tier available."],
            ["Cloud Hosting Upgrades", "Vercel/Netlify, Cloudflare, Supabase, Sentry, and Better Uptime Pro upgrades as traffic, Storage, or backups scale beyond free tiers.", "Free tiers at launch; optional $20–$25/mo per service when scaling."],
            ["Physical Badge Hardware", "Colour badge printers, PVC/cardstock blanks, lanyard clips, venue check-in tablets, and conference hall Wi-Fi.", "Procured directly by TSL event ops."],
            ["Commercial Media & Legal Review", "On-site event photography/videography, paid stock licenses, original editorial authoring beyond site migration, and independent legal counsel review of Act 843 Privacy/Cookie/Terms templates.", "Client-supplied assets and legal counsel."],
            ["Phase 2 / Future Expansions", "Native iOS/Android mobile apps, external ERP/accounting synchronization, or separate platforms for sister BlueRock Holdings subsidiaries.", "Available under separate Change Request or Phase 2 proposal."],
        ],
        [1.55, 3.15, 1.80],
        font_size=8.2,
    )

    # SECTION 15
    add_h1(doc, "15. ASSUMPTIONS, COMMERCIAL TERMS AND PROPOSAL ACCEPTANCE")
    add_h2(doc, "15.1 Operational Assumptions")
    add_numbered_item(doc, "1.", "TSL Sustainability Ltd provides high-resolution brand assets (TSL Sustainability, TSL Academy, ISSB Training Partner, and partner logos), approved leadership biographies, and active cohort calendars within 5 business days of kickoff.")
    add_numbered_item(doc, "2.", "Client supplies @tslsustainability.com SMTP credentials and sandbox/live gateway API keys (plus optional Cloudflare Turnstile keys if desired) by Week 3, and Name.com/Cloudflare DNS access prior to Week 6 production cutover.")
    add_numbered_item(doc, "3.", "Client completes UI/UX and staging sign-off reviews within 48 business hours (one consolidated revision round per milestone) to protect the 6-week launch schedule.")
    add_numbered_item(doc, "4.", "Phase 1 content is published in English; database schema and frontend structures remain clean for future localization if required.")

    add_h2(doc, "15.2 Contractual Terms and Governance")
    add_body(
        doc,
        "Intellectual Property: Upon receipt of Milestone 3 final payment, 100% of custom source code, PostgreSQL schemas, migration scripts, design tokens, badge/certificate templates, and documentation transfer unconditionally to TSL Sustainability Ltd. SectorFusion Enterprise retains the right to reference the completed platform in its portfolio unless excluded in writing.",
    )
    add_body(
        doc,
        "Confidentiality, Warranty and Change Control: All attendee records, financial transactions, provider credentials, anti-abuse logs, and unpublished regulatory advisory materials remain strictly confidential. SectorFusion Enterprise provides a 30-day post-launch defect warranty covering delivered engineering code (excluding third-party outages or client-introduced edits). Material scope expansions require a written Change Request approved prior to work. Milestone payments are non-refundable once the corresponding engineering phase is delivered.",
    )
    add_body(
        doc,
        "Governing Law: This proposal and any ensuing contract are governed by the laws of the Republic of Ghana. Disputes shall be resolved first through executive negotiation and thereafter by arbitration under the Ghana Arbitration Centre rules.",
    )

    add_h2(doc, "15.3 Formal Proposal Acceptance")
    add_body(
        doc,
        "By signing below, both parties confirm agreement to the technical requirements (SFE-TSL-2026-001-TRD), scope of work, 6-week timeline, out-of-scope boundaries, and total development investment of GHS 34,500.00 specified in this proposal (Ref: SFE-TSL-2026-001).",
    )
    add_styled_table(
        doc,
        ["Signatory Field", "SectorFusion Enterprise", "TSL Sustainability Ltd"],
        [
            ["Authorized Representative", "APILIGU ASAKISO", "DR.-ING. SHELTER LOTSU"],
            ["Title", "Chief Executive Officer", "Founder and Chief Executive Officer"],
            ["Registration / Domain", "REG: BN555610525  |  GRA TIN: P0062456873", "tslsustainability.com  |  Accra, Ghana"],
            ["Signature", "\n___________________________________", "\n___________________________________"],
            ["Date", "12 December 2026", "___________________________________"],
        ],
        [1.50, 2.50, 2.50],
        header_hex=HEX_FOREST,
        font_size=9.0,
    )

    p_val = doc.add_paragraph()
    p_val.paragraph_format.space_before = Pt(4)
    p_val.paragraph_format.space_after = Pt(6)
    rv = p_val.add_run(
        "Validity Notice: This proposal is valid for 30 calendar days from 12 December 2026 (through 11 January 2027). Work commences within 3 business days of signed acceptance and Milestone 1 Commencement Deposit receipt."
    )
    rv.font.name = "Calibri"
    rv.font.size = Pt(8.8)
    rv.font.italic = True
    rv.font.color.rgb = RGB_MUTED

    p_end = doc.add_paragraph()
    p_end.paragraph_format.space_before = Pt(4)
    re1 = p_end.add_run("SectorFusion Enterprise\n")
    re1.font.name = "Calibri"
    re1.font.size = Pt(10)
    re1.font.bold = True
    re1.font.color.rgb = RGB_SFE_NAVY
    re2 = p_end.add_run(
        "Adjringanor, East Legon, Accra, Ghana  |  +233 246 904 618  |  info@sectorfusionenterprise.com  |  www.sectorfusionenterprise.com"
    )
    re2.font.name = "Calibri"
    re2.font.size = Pt(8.5)
    re2.font.color.rgb = RGB_MUTED

    doc.save(OUTPUT_PATH)
    print(f"Generated: {OUTPUT_PATH} ({os.path.getsize(OUTPUT_PATH):,} bytes)")


if __name__ == "__main__":
    build_document()

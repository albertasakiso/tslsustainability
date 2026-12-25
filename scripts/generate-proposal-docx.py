"""
Generate the formal executive DOCX Technical & Financial Proposal for TSL Sustainability
and TSL Academy (Ref: SFE-TSL-2026-001, Version 3.0 — Complete Enterprise Production Edition).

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
        "Version 3.0 Complete Enterprise Production Edition Proposal for TSL Sustainability Ltd and TSL Academy"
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
        "Confidential — Ref: SFE-TSL-2026-001 (v3.0)  |  TSL Sustainability Ltd and TSL Academy"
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
    r_t2 = p_title.add_run("COMPLETE ENTERPRISE PRODUCTION EDITION (v3.0)")
    r_t2.font.name = "Calibri"
    r_t2.font.size = Pt(17.5)
    r_t2.font.bold = True
    r_t2.font.color.rgb = RGB_FOREST

    p_sub = doc.add_paragraph()
    p_sub.paragraph_format.space_before = Pt(0)
    p_sub.paragraph_format.space_after = Pt(12)
    r_sub = p_sub.add_run(
        "51 PostgreSQL Tables & 25 Serverless APIs  |  22 Keep-Alive Admin Modules  |  Finance & Payment Challenges  |  Newsletter Studio  |  TOTP 2FA  |  300 DPI Certificates & 37-Table Backups"
    )
    r_sub.font.name = "Calibri"
    r_sub.font.size = Pt(9.3)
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
        ["Document Reference", "SFE-TSL-2026-001 (Version 3.0 — Complete Enterprise Production Edition)"],
        ["Companion Technical Baseline", "SFE-TSL-2026-001-TRD  |  TSL Sustainability Platform Training Manual v2.0 (SFE-TSL-2026-TM)"],
        ["Issue and Revision Dates", "12 December 2026 (Original Issue)  |  25 December 2026 (Version 3.0 — Complete Enterprise Production Edition)"],
        ["Proposal Validity", "Valid for 30 Calendar Days from Original Issue (through 11 January 2027)"],
        ["Prepared For", "TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder & CEO"],
        ["Prepared By", "SectorFusion Enterprise — Apiligu Asakiso, Chief Executive Officer (GRA TIN: P0062456873)"],
        ["Proposed Development Fee", "GHS 37,087.50 (Indicative Ref: USD 2,472.50 at GHS 15.00/USD planning basis; billed in GHS)"],
        ["Uniform 3-Installment Schedule", "3 Equal Installments of GHS 12,362.50 (33.33% each: Commencement / Staging UAT / Go-Live Handover) with binding due dates & delay ceilings"],
        ["Delivery Timeline", "6 Weeks (Phased Execution from Commencement Sign-Off)"],
        ["Optional Annual Maintenance SLA", "Option A — Single Unified Annual Maintenance and Technical Support SLA: GHS 4,800.00 / year (Post-Warranty)"],
        ["Classification", "Confidential — For Client Executive Review and Approval Only"],
    ]
    add_styled_table(
        doc,
        ["Field", "Detail"],
        meta_rows,
        [2.05, 4.45],
        header_hex=HEX_PRIMARY,
        font_size=8.8,
    )

    doc.add_page_break()


def build_toc_page(doc):
    add_h1(doc, "TABLE OF CONTENTS")
    toc_rows = [
        ["1.", "Executive Summary and Strategic Mandate"],
        ["2.", "Ghana Industry and Regulatory Context (ICAG IFRS S1/S2 Roadmap and ISSA 5000)"],
        ["3.", "Forensic Audit of Existing Platform, Registration Workflow and DNS Posture"],
        ["4.", "Target Architecture, Real-Time CMS, 38-Logo Partners & Media Directory and WebP Pipeline"],
        ["5.", "End-to-End TSL Academy, Finance & Payment Challenges Suite, Badges, Attendance and 300 DPI Certificates"],
        ["6.", "Company Newsletter Studio, Custom Email/SMS Templates, Cron Automation and Outbound Anti-Abuse"],
        ["7.", "Enterprise Keep-Alive Admin Console (22 Modules), TOTP 2FA, RBAC and 37-Table Backup/Restore"],
        ["8.", "Supabase DB/Storage Monitoring, Orphan Hygiene, Dynamic SEO, Core Web Vitals and Funnels"],
        ["9.", "Configurable Payment, SMS and Email Providers (with Brevo SMTP Relay and DNS Remediation)"],
        ["10.", "Database Architecture (51 Tables), Security, WCAG 2.2 AA and Ghana Act 843 Compliance"],
        ["11.", "SectorFusion Enterprise Profile, Assigned Delivery Team and Live Institutional Portfolio"],
        ["12.", "Phased 6-Week Implementation Schedule and Acceptance Gates"],
        ["13.", "Financial Proposal, Uniform 3-Installment Schedule and Option A Annual Maintenance SLA"],
        ["14.", "Explicit Out-of-Scope and Client-Supplied Responsibilities Matrix"],
        ["15.", "Assumptions, Commercial Terms, Intellectual Property and Formal Proposal Acceptance"],
    ]
    add_styled_table(
        doc,
        ["Section", "Title"],
        toc_rows,
        [0.80, 5.70],
        header_hex=HEX_FOREST,
        font_size=9.0,
    )
    add_callout(
        doc,
        "Group Engineering Continuity",
        "SectorFusion Enterprise previously architected and delivered digital platforms across the BlueRock Holdings BRH group—including BlueRock Holdings BRH (SFE-BRH-2026-001), SLB Consulting Limited (SFE-SLB-2026-002-R5), and TAHAT Global Ltd (SFE-THT-2026-001-R2). Version 3.0 extends that architecture across TSL Sustainability's 13 advisory practices, 9 TSL Academy programmes, 8 official leadership profiles, 38 live partner/client/sponsor/media logos, Finance & Payment Challenges desk, Company Newsletter Studio, Admin TOTP 2FA, Cron Automation, 37-table SHA-256 Backup & Restore, and live DB/Storage/SEO/CWV observability.",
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
        "SectorFusion Enterprise submits this formal Technical and Financial Proposal (Version 3.0 — Complete Enterprise Production Edition) for the end-to-end redevelopment and production delivery of the digital platform for TSL Sustainability Ltd and its executive capacity-building division, TSL Academy (https://tslsustainability.com). Building on our established group engineering continuity across BlueRock Holdings BRH (SFE-BRH-2026-001), SLB Consulting Limited (SFE-SLB-2026-002-R5), and TAHAT Global Ltd (SFE-THT-2026-001-R2), this engagement replaces TSL Sustainability's legacy PHP template and fragmented third-party event workflow with a unified, self-managed institutional platform engineered specifically for ESG advisory, financial governance, and executive education in Ghana.",
    )
    add_body(
        doc,
        "Direct forensic review of tslsustainability.com, preregistration.online/1128, live December 2026 email campaigns, and authoritative Name.com DNS records documented severe operational failures: every page exposed unmodified Renovix placeholder contacts (info@renovix.biz, +14888444999) and declared <html lang=\"zxx\">; all 8 service links and /payment returned HTTP 404; /events exceeded 36 seconds load time; /esg contained no body copy; /register displayed a via.placeholder.com banner and colliding expired events; external workshop bookings lacked online payment, valid Ghana phone/email checks, and group discounts; and campaign emails fell back to SMARTTAG SYSTEMS <contact@10440301.brevosend.com>.",
    )
    add_styled_table(
        doc,
        ["Platform Pillar", "Delivered Institutional Capabilities (Version 3.0 Production Scope)"],
        [
            [
                "1. Real-Time CMS, 38 Partner/Media Logos & WebP Media",
                "Zero hardcoded public copy across 24 public views: 13 Advisory Practice Areas, 9 TSL Academy programmes, 8 official Leadership & Core Specialist profiles (per TSL Company Profile), 38 live Partners, Clients, Corporate Sponsors & Press/Broadcast Media outlets (38/38 official WebP logos in tsl-media/partners/ with 0 external hotlinks), 24 crawlable Careers, /newsletters archive, and /my-pass portal. Includes auto-hiding lapsed events on Home, light-surface Ghana ICAG IFRS S1/S2 Roadmap stepper, 6-question IFRS S1/S2 Readiness Checker (/esg#readiness-checker), infinite Partner/Media carousel + native light-dismiss Spotlight Logo Zoom Modal, 10-scope Global Search, GhanaPostGPS configurable contact visibility, universal pagination across all 8 public directories, PWA, zero-flash Maintenance Mode, live WebP conversion, and Media Reference Protection.",
            ],
            [
                "2. Academy Commerce, Finance & Payment Challenges, Badges & 300 DPI Certificates",
                "Five-placement Ad Engine wired to individual, corporate group (early-bird + 3+ 10% group discounts), waitlist, promo code, and walk-in registration across 3 per-event payment modes; Module 20 Finance, Invoicing, Payment Challenges & Refund Policies (/admin/finance) with sequential A4 invoices (INV-TSL-YYYY-NNNN), partial installments, Payment Challenges Desk (PC-TSL-YYYY-NNNN, 48h SLA, 1-click Reconcile, 1-click Refund & Credit Note CN-TSL-YYYY-NNNN with Paystack Refund API trigger, printable A4 Case Dossier), Refund & Ghana GRA Tax Policy Editor (GRA TIN + itemized VAT/NHIL/GETFund/COVID + GHS/USD FX rate), and Multi-Gateway Webhook Audit; Delegate /my-pass Portal; 8-standard Thermal/PVC/A4 Crop-Mark Badges; Venue QR (/checkin) + Multi-Day Session Attendance Matrix & ICAG/CPD A4/CSV sheets; and 300 DPI WYSIWYG multi-signatory certificates with automated emailing & event batch .zip archive.",
            ],
            [
                "3. Company Newsletter Studio, Templates, Cron Automation & Anti-Abuse",
                "Module 22 Company Newsletter Studio (/admin/newsletters + /newsletters archive) with Issue Composer (TSL-NL-YYYY-NN), Cover WebP, PDF upload/A4 export, Markdown editor, audience segments, live Desktop/Mobile Branded HTML Email Preview, Test Email, cursor-resumable chunked email distribution with Ghana Act 843 1-click unsubscribe, scheduled cron delivery, and paginated Subscribers. Paired with Custom Email/SMS Templates (/admin/templates), Scheduled Automation Engine (/api/cron-jobs), and fail-closed Outbound Email Anti-Abuse (blocking external auto-replies to unconfirmed forms, dual-mode Turnstile + cryptographic SVG CAPTCHA on all 7 forms, honeypots, Postgres rate limits, Master Kill Switch, daily cap, and RFC 8058 Opt-Out).",
            ],
            [
                "4. Keep-Alive Admin Console (22 Modules), TOTP 2FA, RBAC & 37-Table Backups",
                "Direct-URL 22-module keep-alive Admin Console displaying the official TSL WebP logo across all surfaces with decoupled sidebar/main scroll, silent tab-focus session stability, universal pagination (10/25/50/100) & advanced search/filters across every module, Admin TOTP 2FA (MFA) enrollment & role-based AAL2 enforcement (mfa_required_roles), Module 21 Team & Faculty Directory (/admin/team, 8 profiles + batch portrait dropzone + live about/team CMS sync), 8 RBAC roles with atomic Permission Matrix & last-super-admin triggers, universal ConfirmDialog modals, zero-flash Maintenance Mode, and super_admin 37-Table SHA-256 Backup & Restore (SCHEMA_VERSION = '018').",
            ],
            [
                "5. DB/Storage Monitoring, Orphan Hygiene, Dynamic SEO & Funnels",
                "Unified /admin/analytics console combining live PostgreSQL 17 (51 tables, 100% RLS) and tsl-media Storage metrics, Storage Orphan Hygiene (admin_find_orphaned_storage_objects), live SEO/AI-discovery audit, real p50/p75 Core Web Vitals (LCP, INP, CLS, FCP, TTFB), 6-source SEO/AI Discovery Funnels, and 7-stage CTA-to-Attendance Funnels. Paired with dynamic /robots.txt, /sitemap.xml, /llms.txt, /llms-full.txt, 9-tool /api/mcp, UCP catalog, Edge Bot SSR Renderer, and browser WebMCP.",
            ],
            [
                "6. Ghana Act 843 & WCAG 2.2 AA Governance",
                "Persistent Act 843 cookie consent ledger honoring Global Privacy Control and Do Not Track, RFC 8058 /unsubscribe opt-out ledger (opt_out_logs), dedicated /privacy, /cookies, /terms, and /accessibility pages, floating WCAG 2.2 AA AccessibilityPanel display controls, public accessibility reporting and Admin triage inbox, and tested contrast across desktop and mobile viewports.",
            ],
        ],
        [1.85, 4.65],
        font_size=8.1,
    )
    add_styled_table(
        doc,
        ["Architectural Layer", "Production Technology and Commercial Baseline"],
        [
            ["Frontend and PWA Layer", "React 19  |  TypeScript 5.9 (Strict)  |  Vite 6  |  Tailwind CSS v4  |  WCAG 2.1/2.2 AA  |  PWA (manifest + sw.js)  |  300 DPI Canvas/PDF/ZIP Export  |  CWV Telemetry"],
            ["Database, Storage & Realtime", "Supabase PostgreSQL 17 (51 Public Tables across 18 Migrations 001–018, 100% RLS, 177 Policies, 229 Indexes, 0 Unindexed FKs, 3 security_invoker Views, Realtime Sync, tsl-media Storage: 38/38 Official Partner/Media WebP Logos, 0 External Hotlinks)"],
            ["Serverless Security, Ops & AI", "25 Serverless API Endpoints (24 Vercel Node APIs + Netlify Functions v2 Catch-All Adapter; 68/68 Automated DB Checks Pass; 78/78 Live API Checks Pass): Finance & Payment Challenges, Newsletters, Delegate /my-pass, Cron Automation, Venue QR, Invoices, 37-Table Backup/Restore, Monitoring, Telemetry, Templates & Anti-Abuse, Payments, .ics, Opt-Out, Robots, Sitemap, LLMs, 9-Tool MCP, UCP, Edge SSR"],
            ["Commercial Baseline", "GHS 37,087.50 (Ref: USD 2,472.50)  |  6-Week Phased Schedule  |  3 Uniform Installments (GHS 12,362.50 each) + Clauses 13.2.1–13.2.4  |  Training Manual v2.0  |  30-Day Warranty  |  Option A Single Annual SLA (GHS 4,800.00/yr)"],
        ],
        [1.85, 4.65],
        font_size=8.3,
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
        "As an ISSB Training Partner convening regional decision-makers through the Africa Global ESG and Sustainability Reporting Summit and executing intensive preparer cohorts across Ghana, TSL Sustainability requires institutional digital infrastructure capable of converting statutory demand directly into enrolled cohorts, reconciled invoices and credit notes, multi-day CPD sign-in sheets, physical conference badges, and 300 DPI certificates without external vendor friction.",
    )

    # SECTION 3
    add_h1(doc, "3. FORENSIC AUDIT OF EXISTING PLATFORM, REGISTRATION AND DNS")
    add_body(
        doc,
        "Full line-by-line technical evidence is recorded in the companion TRD (SFE-TSL-2026-001-TRD). The table below contrasts every documented legacy defect recorded on 12 December 2026 across tslsustainability.com, preregistration.online/1128, and Name.com DNS against the delivered Version 3.0 production platform.",
    )
    add_styled_table(
        doc,
        ["Audit Dimension", "Documented Legacy State (12 December 2026)", "Delivered Production Platform (SFE-TSL-2026-001 v3.0)"],
        [
            [
                "Core Technology, Caching & PWA",
                "Apache/PHP CodeIgniter on unmodified Renovix HTML template; Cache-Control: no-store broke browser bfcache; unused DataTables, pdfmake, and JSZip loaded.",
                "React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, PWA (manifest + sw.js), Supabase PostgreSQL 17 (51 tables), and 25 serverless endpoints with immutable caching, self-hosted WOFF2 fonts, and code splitting.",
            ],
            [
                "SEO, Language & AI Discovery",
                "<html lang=\"zxx\">, duplicate <title>TSL - Welcome</title>, empty meta descriptions, HTTP 404 on /robots.txt, /sitemap.xml, /llms.txt; Desktop Lighthouse SEO 60/100.",
                "<html lang=\"en\">, unique per-route metadata, dynamic /robots.txt, /sitemap.xml, /llms.txt, /llms-full.txt, 9-tool MCP, UCP catalog, Edge Bot SSR Renderer, and live SEO/CWV monitoring in /admin/analytics.",
            ],
            [
                "Brand Integrity, Contacts & Partners",
                "Header displayed Renovix mailto:info@renovix.biz and tel:+14888444999; /home had typo info@tslsustainability.co; relative links 404'd on /blog/*; malformed footer hid 5 links.",
                "Single-source site_settings syncing official Accra contacts & configurable GhanaPostGPS globally; structured CMS navigation editors; 38 live Partners, Clients, Sponsors & Media outlets (38/38 official WebP logos in tsl-media/partners/, infinite carousel + Spotlight Logo Zoom Modal); zero public Admin links.",
            ],
            [
                "Services, Leadership & ESG Hub",
                "8 of 8 /services cards returned HTTP 404; /esg had zero body content below the hero; incomplete leadership records.",
                "13 complete Advisory Practice Areas (/services/:slug), 8 official Leadership & Core Specialist profiles managed in /admin/team, light-surface ICAG IFRS S1/S2 Roadmap stepper, and interactive 6-question Ghana ICAG Readiness Checker (/esg#readiness-checker).",
            ],
            [
                "Events, Billing & Payment Disputes",
                "/events exceeded 36 seconds load time loading 43+ unoptimized JPGs including a 21.7MP poster; /payment returned HTTP 404; /register showed via.placeholder.com/1500x500 and expired events.",
                "Auto-hiding lapsed events on Home; WebP lazy-loaded events hub; promo codes, waitlists, early-bird & 3+ 10% group pricing; sequential A4 Invoices (INV-TSL-YYYY-NNNN), partial installments, Payment Challenges Desk (PC-TSL-YYYY-NNNN), Credit Notes (CN-TSL-YYYY-NNNN) with Paystack Refund API, and RFC 5545 .ics sync.",
            ],
            [
                "TSL Academy, Delegate Portal & Attendance",
                "/academy omitted ISSB Training Partner status and had no catalogue; external preregistration.online/1128 trapped copy in one JPEG, broke Ghana phone entry, disabled email checks, and offered no checkout.",
                "Native TSL Academy across 9 programmes, Delegate /my-pass Portal (QR pass, 6-digit PIN, session badges, offline cache, NPS evaluation, Payment Challenge tracker), Venue QR (/checkin), 8-standard Thermal/PVC badges, Multi-Day ICAG/CPD Attendance Matrix, and 300 DPI Certificates with email & batch .zip archive.",
            ],
            [
                "Email Auth, Newsletters & Anti-Abuse",
                "Campaign emails fell back to SMARTTAG SYSTEMS <contact@10440301.brevosend.com>; tslsustainability.com SPF/DKIM omitted Brevo/Resend; DMARC p=none lacked rua; open forms risked provider suspension.",
                "Authenticated @tslsustainability.com delivery (Brevo REST/SMTP relay, Resend, Custom SMTP) with SPF/DKIM/DMARC remediation, Company Newsletter Studio (/admin/newsletters + /newsletters), Custom Templates, Cron Automation (/api/cron-jobs), RFC 8058 Opt-Out, blocked external form auto-replies, dual-mode CAPTCHA, and Master Kill Switch.",
            ],
            [
                "Search, Careers, Contrast & Accessibility",
                "24 roles hidden inside a JS <select> (uncrawlable); JS console errors on /blog, /careers, /request; Lighthouse Accessibility 88/100; #FF6D00 (2.82:1) and black-on-teal (3.0:1) failed WCAG AA.",
                "Full 10-scope Global Search (SearchModal + search_tsl_content), 24 crawlable Accra Hybrid roles with JobPosting JSON-LD, universal pagination across all 8 public directories, zero console errors, WCAG 2.2 AA contrast tokens, AccessibilityPanel, and Act 843 compliance governance.",
            ],
        ],
        [1.35, 2.55, 2.60],
        font_size=8.0,
    )

    # SECTION 4
    add_h1(doc, "4. REAL-TIME CMS, 38-LOGO PARTNERS & MEDIA DIRECTORY AND WEBP PIPELINE")
    add_h2(doc, "4.1 100% Real-Time CMS Public Website and Company Profile Alignment")
    add_body(
        doc,
        "Every public route reads directly from Supabase PostgreSQL (site_settings, cms_sections, team_members, partners_sponsors, newsletter_issues, and domain tables) with zero hardcoded marketing copy. Live Supabase Realtime channels synchronize public CMS content, partner directories, team updates, newsletter editions, and venue check-in/badge print queues without code redeployment.",
    )
    add_body(
        doc,
        "Migrations 013 through 018 align the platform completely with TSL Sustainability's official 24-page Company Profile: 13 Advisory Practice Areas, 9 TSL Academy programmes, 8 official Leadership & Core Specialist profiles managed inside Module 21 (/admin/team), configurable GhanaPostGPS digital address visibility in site_settings, and 38 live Partners, Clients, Corporate Sponsors, and Press/Broadcast Media outlets (38/38 official WebP logos hosted in tsl-media/partners/ with 0 external hotlinks and media_channel controls for Ghanaian print, online, and broadcast media outlets). Public website chrome exposes zero visible Admin Portal links; staff navigate directly to /admin.",
    )
    add_styled_table(
        doc,
        ["Public Route Group (24 Views)", "Dynamic Content Scope and Authentic TSL Coverage"],
        [
            ["Home (/)", "CMS hero, five-placement ad engine, auto-hiding lapsed events (moving upcoming sections up cleanly), 13 advisory services overview, TSL Academy spotlight, light-surface Ghana ICAG IFRS S1/S2 Adoption Roadmap stepper, summit highlights, latest insights, continuous infinite Partner/Client/Sponsor/Media carousel with hover pop-up and native light-dismiss Spotlight Logo Zoom Modal, and CAPTCHA-guarded newsletter sign-up."],
            ["About, Leadership & Media (/about)", "Firm profile, Founder's Message, Vision/Mission/4 Commitments, BlueRock Holdings group context, 8 official Leadership & Core Specialist profiles synced live from /admin/team into Person JSON-LD and AI feeds, searchable/paginated 38-logo Partners, Clients & Sponsors directory with Spotlight Logo Zoom Modal, admin-backed Press & Broadcast Media Coverage (#in-the-media), and configurable GhanaPostGPS office details."],
            ["Advisory Services (/services, /:slug)", "13 complete practice area pages with deliverables, standards framework tags, Storage WebP imagery, universal pagination/filtering, and pre-filled advisory inquiry links."],
            ["ESG Hub & Readiness Checker (/esg)", "Environmental, Social, and Governance pillar guides, Ghana ICAG 2027/2028 mandatory compliance matrix, Scope 1/2 GHG boundaries, ISSA 5000 assurance checklists, and the interactive 6-question Ghana ICAG IFRS S1/S2 Readiness Checker (/esg#readiness-checker) generating instant scorecards."],
            ["TSL Academy (/academy, /:slug)", "Prominent ISSB Training Partner positioning across 9 structured In-Person, Virtual, and Hybrid courses with GHS/USD indicative FX toggling, Corporate Quote Estimator, printable syllabi, curricula, faculty metadata, and CAPTCHA-guarded programme inquiries."],
            ["Events, Delegate Portal & Check-In (/events, /my-pass, /checkin)", "Paginated WebP events hub with promo codes, waitlists, per-event payment modes, RFC 5545 CalendarSyncMenu, and Refund Policy disclosure; Delegate Self-Service Portal (/my-pass with QR pass, 6-digit PIN, multi-day session badges, offline pass cache, NPS evaluation, Payment Challenge tracker); and mobile Venue Entrance Self-Check-In (/checkin)."],
            ["Insights, Newsletters, Galleries, Careers & Governance", "Paginated Insights (/news), Public Company Newsletters Archive (/newsletters) with issue reader modal and A4 PDF print/download, Photo Galleries (/gallery), 24 crawlable Accra Hybrid Careers (/careers with JobPosting JSON-LD), full 10-Scope Global Search (Ctrl+K), CAPTCHA-guarded /contact, /verify/:code with 300 DPI certificate export, RFC 8058 /unsubscribe, and legal/accessibility routes."],
        ],
        [1.90, 4.60],
        font_size=8.2,
    )

    add_h2(doc, "4.2 Supabase Storage WebP Media Pipeline, Reference Protection and Orphan Hygiene")
    add_body(
        doc,
        "The dedicated public Supabase Storage bucket tsl-media (15 MB limit, strict MIME allowlist, four explicit Storage RLS policies) hosts all brand, team, service, academy, event, news, gallery, newsletter, and partner assets—including 38/38 official partner, client, sponsor, and media WebP logos in tsl-media/partners/ with 0 external hotlinks. Every Admin image uploader converts JPEG, PNG, AVIF, and GIF files client-side into aspect-preserved WebP, complemented by multi-photo batch uploads in Gallery and the Team Batch Portrait Dropzone. Staff-only RPC public.check_media_references() blocks deletion of any asset still referenced across content, template, team, partner, or newsletter tables, while public.admin_find_orphaned_storage_objects() inside /admin/analytics safely identifies unreferenced bucket objects for storage hygiene cleanup.",
    )

    # SECTION 5
    add_h1(doc, "5. ACADEMY, FINANCE & PAYMENT CHALLENGES, BADGES & 300 DPI CERTIFICATES")
    add_body(
        doc,
        "Extending our TAHAT Global conversion architecture (SFE-THT-2026-001-R2), Version 3.0 unifies the full executive education, commercial billing, dispute resolution, physical credentialing, multi-day attendance, and 300 DPI certification lifecycle:",
    )
    add_styled_table(
        doc,
        ["Lifecycle Stage", "Operational Modules and Engineering Controls"],
        [
            [
                "1. Real-Time Ad & Campaign Engine (ad_campaigns)",
                "Supports urgent workshop and summit pushes across five non-intrusive placements (announcement_bar, hero_spotlight, slide_in_card, modal_offer, inline_banner) with countdown timers, page targeting, automatic cron expiry of lapsed campaigns, CAPTCHA-guarded callback CTAs, and impression/click analytics via track_ad_event.",
            ],
            [
                "2. Individual, Corporate Group, Waitlist, Promo & Walk-In Booking",
                "Row-locked PostgreSQL booking (create_event_registration) enforces seat capacity, Ghanaian telephone (+233) and email validation, multi-delegate rosters, automatic early-bird rates and 3+ delegate 10% group discounts, promo codes (promo_codes), automated capacity waitlists (event_waitlist), unique QR tokens, and 6-digit feature-phone checkin_pin codes.",
            ],
            [
                "3. Per-Event Payment Modes & Multi-Provider Checkout",
                "Per-event controls (require_payment, online_payment_enabled, allowed_payment_providers, payment_instructions) enforce Online + Invoice, Invoice-Only, or Complimentary/Free registration across Paystack, Hubtel, Flutterwave, Stripe, and Bank Transfer settlement.",
            ],
            [
                "4. Module 20 — Finance, Invoicing, Payment Challenges & Refund Policies (/admin/finance)",
                "Complete institutional financial suite: (a) Invoices & partial installment ledger (public.invoices, public.invoice_payments, sequential INV-TSL-YYYY-NNNN A4 print/PDF invoices); (b) Payment Challenges & Disputes Desk (PC-TSL-YYYY-NNNN covering deducted-not-reflected 48h SLA, duplicate charges, refund requests, chargebacks; 1-click Reconcile & Mark Paid, 1-click Approve Refund & Credit Note CN-TSL-YYYY-NNNN with Paystack Refund API trigger, printable A4 Case Dossier); (c) Refund & Ghana GRA Tax Policy Editor (GRA TIN + itemized VAT/NHIL/GETFund/COVID + indicative GHS/USD FX rate); (d) Multi-Gateway Webhook Audit (Paystack, Stripe, Flutterwave, Hubtel); and (e) financial CSV reports.",
            ],
            [
                "5. Delegate Self-Service Portal (/my-pass, api/my-pass.ts)",
                "Enables delegates to retrieve their scannable QR pass, 6-digit PIN, multi-day session attendance badges, offline cached pass view, printable INV-TSL-YYYY-NNNN receipt/invoice, post-course NPS evaluation (event_feedback_surveys), Refund Policy, and Payment Challenge & Refund submission/case tracker.",
            ],
            [
                "6. International Physical/Thermal Name Tag Printing (8 Standards)",
                "BadgePrintEngine supports ISO 7810 CR80 PVC Landscape/Portrait, ISO A6 High-Profile Summit Credential, 4\"x6\" Fanfold Thermal Badge, 4\"x3\" Executive Lanyard Insert, 90x125mm Pouch, 62x100mm Adhesive Thermal Stick-On Label, and Custom mm—outputting Single Thermal / Direct-to-Card PVC or Multi-Up A4 Cut-Sheets with hairline crop marks, 7 WCAG-AA role bands, lanyard slot guides, optional sponsor strip, QR code, and 6-digit PIN.",
            ],
            [
                "7. Venue Entrance Self-Check-In QR, Multi-Day Attendance Matrix & ICAG/CPD Sheets",
                "Combines printable A4 Venue Entrance QR Standee (/checkin mobile self-check-in feeding the live Realtime Front-Desk Badge Print Queue), Front-Desk Walk-In entry for feature-phone delegates, full-screen QR + manual PIN Check-In Kiosk (/admin/kiosk), and a Multi-Day Session Attendance Matrix exporting printable A4 and CSV ICAG/CPD sign-in sheets.",
            ],
            [
                "8. Unlimited Multi-Signatory 300 DPI Certificates, Automated Email & Event Batch .zip",
                "Unlimited custom event-type templates (4 layout presets, 1–3 signatories with transparent digital signature upload and Digital vs. Manual Wet-Ink toggle) powered by a True 300 DPI WYSIWYG Canvas 2D Export Engine (3508x2480 / 2480x3508, PNG pHYs 300 DPI metadata) guaranteeing exact single-page Print, Download PDF, and HD 300 DPI PNG on /admin/certificates and /verify/:code, plus Automated 300 DPI Certificate Emailing and one-click Event Batch .zip archives.",
            ],
        ],
        [1.95, 4.55],
        font_size=8.1,
    )

    add_h2(doc, "5.1 Per-Event Configurable Registration and Payment Matrix")
    add_styled_table(
        doc,
        ["Configured Event Mode", "Event Database Flags", "Public Checkout and Backend Enforcement"],
        [
            [
                "Online Payment & Proforma Invoice",
                "require_payment = true, online_payment_enabled = true",
                "Displays active online gateways (filtered to allowed_payment_providers if set) alongside Bank Transfer / Proforma Invoice, Refund Policy notice, custom payment_instructions, and instant INV-TSL-YYYY-NNNN invoice viewing/printing. Confirmed online payment triggers receipt and .ics email dispatch.",
            ],
            [
                "Invoice / Bank Transfer Only",
                "require_payment = true, online_payment_enabled = false",
                "Hides online checkout gateways in the registration modal and coerces payment_provider = 'bank_transfer' server-side; issues a tracked INV-TSL-YYYY-NNNN proforma invoice for Finance Officer verification and partial/full installment recording.",
            ],
            [
                "Complimentary / Free Registration",
                "require_payment = false",
                "Switches registration into a streamlined 2-step flow (Details + CAPTCHA directly to Confirmed QR Pass, 6-digit PIN, Badge code, and Calendar Sync), skipping checkout and recording total_amount = 0, payment_status = 'waived', status = 'confirmed', and payment_provider = 'free_registration'.",
            ],
        ],
        [1.45, 1.85, 3.20],
        font_size=8.3,
    )

    # SECTION 6
    add_h1(doc, "6. NEWSLETTER STUDIO, TEMPLATES, CRON AUTOMATION & ANTI-ABUSE")
    add_h2(doc, "6.1 Module 22 — Company Newsletter Studio (/admin/newsletters & /newsletters)")
    add_body(
        doc,
        "TSL Sustainability authors, previews, distributes, and archives official company newsletters and ESG regulatory briefings directly inside Module 22 — Company Newsletter Studio (public.newsletter_issues, api/newsletters.ts). Key capabilities include structured Issue Composer numbering (TSL-NL-YYYY-NN), Cover WebP upload, PDF upload/attachment plus A4 PDF print/export, Markdown authoring, audience segmentation, live Desktop and Mobile Branded HTML Email Preview, Test Email dispatch, cursor-resumable chunked email distribution embedding Ghana Act 843 1-click unsubscribe links, scheduled cron delivery, a paginated Subscribers ledger, and the public Company Newsletters Archive (/newsletters) with an interactive Issue Reader Modal.",
    )
    add_h2(doc, "6.2 Custom Email/SMS Templates (/admin/templates) and Scheduled Automation (/api/cron-jobs)")
    add_body(
        doc,
        "Eight formal TSL transactional and campaign templates ship pre-seeded in public.notification_templates (5 Email + 3 GSM-7 SMS) with clickable {{merge_tag}} insertion chips, sandboxed HTML preview, live GSM-7/UCS-2 segment counting, per-trigger defaults, and staff test sends. The Scheduled Automation Engine (/api/cron-jobs, public.scheduled_notification_runs) automates background operational hygiene—expiring lapsed events and ad campaigns, dispatching 7-day and 24-hour event reminders, flagging overdue invoices, and sending scheduled newsletters and campaigns—with execution history and manual trigger support inside /admin/system.",
    )
    add_h2(doc, "6.3 Outbound Email Anti-Abuse and Provider Protection Architecture")
    add_body(
        doc,
        "Websites that automatically send email replies to unconfirmed addresses submitted on public forms face severe bot form-bombing and backscatter risks that trigger hosted SMTP, Private Email, or Brevo suspension across @tslsustainability.com.",
    )
    add_styled_table(
        doc,
        ["Protection Layer", "Engineered Control and Runtime Guarantee"],
        [
            [
                "Blocked External Auto-Replies to Unconfirmed Forms",
                "All 7 public forms route through POST /api/public-submit (direct anon PostgREST writes revoked) without firing automated emails to unconfirmed external addresses. External confirmations dispatch strictly after cryptographically confirmed online payment (payment_status = 'paid') or an explicit authenticated staff action in /admin.",
            ],
            [
                "Mandatory Auto-Selecting Dual-Mode CAPTCHA",
                "Every public form embeds PublicFormGuard backed by GET /api/captcha. When Cloudflare Turnstile credentials are configured, Turnstile activates automatically; otherwise the server issues a single-use cryptographic SVG arithmetic challenge stored in public.captcha_challenges (5-minute TTL, HMAC-SHA256 hashed tokens and answers, atomic used_at claim, zero anon/authenticated access).",
            ],
            [
                "Honeypot, Timing & Persistent Rate Limits",
                "Rejects automated scripts via off-screen honeypot trapping (company_website_url), minimum form-fill timing (min_form_fill_ms, default 2,500 ms), and persistent PostgreSQL sliding-window IP-hash rate limits (form_rate_limits, default 5 submissions per 15 minutes per form type, returning HTTP 429).",
            ],
            [
                "Fail-Closed Guard & Master Kill Switch",
                "assertOutboundEmailAllowed() wraps every email send across api/notifications.ts and api/newsletters.ts. If settings cannot be queried from PostgreSQL, outbound mail fails closed and halts. Administrators control an immediate Master Outbound Email On/Off Kill Switch (outbound_email_enabled, protected by ConfirmDialog) plus a configurable daily_outbound_email_cap (default 250/day) inside /admin/system?tab=anti-abuse.",
            ],
            [
                "RFC 8058 Opt-Out & Security Audit Log",
                "Campaign and newsletter emails carry RFC 8058 List-Unsubscribe / List-Unsubscribe-Post headers and signed /unsubscribe links; marketing SMS includes an opt-out URL, logging opt-outs to public.opt_out_logs. Every blocked or permitted anti-abuse event logs to public.email_anti_abuse_logs with filter controls and CSV export.",
            ],
        ],
        [1.90, 4.60],
        font_size=8.2,
    )

    # SECTION 7
    add_h1(doc, "7. KEEP-ALIVE ADMIN CONSOLE (22 MODULES), TOTP 2FA & 37-TABLE BACKUPS")
    add_body(
        doc,
        "The direct-URL Admin Console (/admin) spans 22 lazy-loaded keep-alive operational modules plus 3 authentication screens (AdminLogin, AdminForgotPassword, AdminResetPassword). Every Admin view displays the official TSL WebP logo, decouples sidebar navigation scrolling from main workspace scrolling, preserves unsaved form drafts/modals/sub-tabs/scroll positions across page switches via keep-alive caching, processes background session refreshes silently on tab focus, and enforces Universal Pagination + Range Selection (10/25/50/100) and Advanced Search/Filters across every module.",
    )
    add_h2(doc, "7.1 Complete 22-Module Admin Console Inventory")
    add_styled_table(
        doc,
        ["#", "Route & Module", "Operational Scope"],
        [
            ["1", "/admin — DashboardOverview", "Executive KPIs, revenue, registration & dispute summaries, quick navigation, recent audit trail."],
            ["2", "/admin/cms — CmsManager", "Live editing of all CMS sections, structured Header/Footer editors, Global Settings (GhanaPostGPS toggles, Company Profile PDF, FX rate, /robots.txt)."],
            ["3", "/admin/services — ServicesManager", "13 ESG & Sustainability Advisory Practice Areas with WebP imagery, framework tags, and deliverables."],
            ["4", "/admin/academy — AcademyManager", "9 TSL Academy executive programmes (in_person, virtual, hybrid), curricula, outcomes, and faculty."],
            ["5", "/admin/events — EventsOperationsManager", "Event catalog, per-event payment modes, registrations, waitlists, promo codes, NPS surveys, and 8-standard Badge Studio (?tab=badges)."],
            ["6", "/admin/attendance — AttendancePassManager", "Pass search (Name/Phone/Reg Code/QR/6-digit PIN), Venue Entrance QR Standee, Walk-In entry, live badge print queue, Multi-Day Session Attendance Matrix & ICAG/CPD A4/CSV sign-in sheets."],
            ["7", "/admin/kiosk — AttendanceKioskPage", "Distraction-free full-screen front-desk check-in station (QR scan + touch PIN + Walk-In entry + instant badge print)."],
            ["8", "/admin/certificates — CertificatesManager", "Unlimited event-type templates (4 presets, 1–3 signatories, Digital/Wet-Ink toggle), True 300 DPI WYSIWYG Print/PDF/PNG, Automated 300 DPI Emailing, and Event Batch .zip archive."],
            ["9", "/admin/marketing — MarketingCrmManager", "Segmented participant CRM, opt-in Email/SMS broadcast campaigns, and delivery logs."],
            ["10", "/admin/templates — NotificationTemplatesManager", "Custom Email (5 seeded) and GSM-7 SMS (3 seeded) Template Studio, merge chips, HTML preview, GSM-7/UCS-2 segment counter, and test sends."],
            ["11", "/admin/partners — PartnersSponsorsManager", "38 Partners, Clients, Corporate Sponsors & Press/Broadcast Media outlets (38/38 WebP logos in tsl-media/partners/), media_channel controls, tier filters, and paginated grid/table views."],
            ["12", "/admin/ads — AdCampaignsManager", "Five-placement real-time Ad Engine with countdown timers, targeting, auto-expiry, and impression/click metrics."],
            ["13", "/admin/content — ContentMediaManager", "Insights articles, Media Library & Gallery albums with batch WebP upload and check_media_references() protected deletion, 24 Careers, and Inquiries."],
            ["14", "/admin/compliance — ComplianceManager", "Read-only Ghana Act 843 cookie_consents ledger, RFC 8058 opt_out_logs, and accessibility_feedback triage inbox."],
            ["15", "/admin/users — UsersManagementManager", "Staff lifecycle, Interactive Role Editor, Batch User Assignment, atomic 8-role Permission Matrix (super_admin locks), 2FA status badges, and Role-Based TOTP 2FA (mfa_required_roles) enforcement toggles."],
            ["16", "/admin/account — MyAccountManager", "Self-service profile, audited password updates, and TOTP 2FA (MFA) Authenticator QR Enrollment & Recovery Management."],
            ["17", "/admin/analytics — MonitoringFunnelsManager", "Live PostgreSQL 17 (51 tables) & tsl-media Storage metrics, Storage Orphan Hygiene, SEO & AI Discovery audit, Core Web Vitals (LCP/INP/CLS/FCP/TTFB), and SEO/CTA Funnels."],
            ["18", "/admin/backups — BackupRestoreManager", "super_admin-only 37-Table SHA-256 Backup & Restore Console (SCHEMA_VERSION = '018'), canonical snapshot export, dry-run validation diff, and paginated snapshot ledger."],
            ["19", "/admin/system — SystemConfigManager", "Payment/Email/SMS gateways (test_provider), Outbound Email Anti-Abuse (?tab=anti-abuse Kill Switch, daily cap, logs), Zero-Flash Maintenance Mode, Scheduled Cron Runner, and Audit Logs."],
            ["20", "/admin/finance — FinanceManager", "Finance, Invoicing, Payment Challenges & Refund Policies: Invoices & partial installments, Payment Challenges Desk (PC-TSL-YYYY-NNNN, 48h SLA, 1-click Reconcile, 1-click Refund & Credit Note CN-TSL-YYYY-NNNN + Paystack Refund API, printable A4 Case Dossier), Refund & Ghana GRA Tax Policy Editor, Multi-Gateway Webhook Audit, and CSV reports."],
            ["21", "/admin/team — TeamFacultyManager", "Team & Faculty Directory: 8 official Leadership & Core Specialist profiles (per TSL Company Profile) with Batch Portrait WebP Dropzone, ordering, pagination, and live about/team CMS sync."],
            ["22", "/admin/newsletters — NewsletterManager", "Company Newsletter Studio: Issue Composer (TSL-NL-YYYY-NN), Cover WebP, PDF upload/A4 export, Markdown editor, audience segments, live Desktop/Mobile HTML Email Preview, Test Email, cursor-resumable chunked delivery with Act 843 unsubscribe, scheduled cron delivery, and paginated Subscribers table."],
        ],
        [0.34, 2.06, 4.10],
        font_size=7.7,
    )

    add_h2(doc, "7.2 Admin TOTP 2FA (MFA), Interactive 8-Role RBAC and 37-Table Backup/Restore")
    add_body(
        doc,
        "Authorization enforces server-checked JWT sessions, Admin TOTP 2FA (MFA) enrollment in /admin/account with role-based AAL2 enforcement configured in /admin/users (mfa_required_roles), 8 database-backed RBAC roles (super_admin, admin, content_manager, event_coordinator, finance_officer, marketing_officer, viewer, member), and granular permissions evaluated via private.has_permission(). PostgreSQL trigger private.guard_super_admin_changes() permanently locks super_admin permissions and prevents any caller from demoting, deactivating, or deleting the last active super_admin.",
    )
    add_body(
        doc,
        "The Enterprise Backup & Restore Console (/admin/backups, api/backup-restore.ts) is strictly restricted to super_admin JWT callers. It exports a canonical deterministic JSON snapshot across an explicit FK-ordered 37-table allowlist (SCHEMA_VERSION = '018', excluding auth.*, user_profiles, roles, role_permissions, provider secret_config, captcha_challenges, and form_rate_limits), computes a SHA-256 checksum, logs metadata to public.system_backups, runs server-side dry-run validation diffs against live row counts, and executes ConfirmDialog-gated (confirm_restore: true) chunked FK-ordered upserts without locking out administrators.",
    )

    # SECTION 8
    add_h1(doc, "8. DB/STORAGE MONITORING, ORPHAN HYGIENE, SEO, CWV AND FUNNELS")
    add_h2(doc, "8.1 Unified Observability, Storage Hygiene, Performance and Funnel Console (/admin/analytics)")
    add_body(
        doc,
        "Backed by GET /api/monitoring?range=7d|30d|90d, POST /api/telemetry, public.admin_get_db_storage_metrics(), public.admin_find_orphaned_storage_objects(), public.analytics_events, and public.web_vitals_metrics, administrators review four live operational dashboards inside /admin/analytics:",
    )
    add_numbered_item(doc, "1.", "Supabase Database, Storage Monitoring & Orphan Hygiene: Live PostgreSQL 17 database size, active vs. max connections, 100% RLS coverage (51/51 tables, 177 policies, 229 indexes), sortable per-table row estimates, table/index bytes, dead tuples, and autovacuum timestamps, alongside tsl-media Storage utilization, MIME breakdown, largest files, and Storage Orphan Cleanup flagging unreferenced bucket objects for safe deletion.")
    add_numbered_item(doc, "2.", "SEO & AI Discovery Audit: Live meta title/description completeness gauges across 13 services, 9 academy programmes, events, insights, newsletters, galleries, 24 careers, and 38 partners/media, WebP OG image coverage, live /sitemap.xml URL counts, /robots.txt AI-bot toggle status, /llms.txt and 9-tool /api/mcp health cards, and actionable SEO checks.")
    add_numbered_item(doc, "3.", "Performance & Core Web Vitals: Zero-PII Real User Monitoring via native browser PerformanceObserver aggregating p50 and p75 LCP, INP, CLS, FCP, and TTFB against Google CWV thresholds (Good / Needs Improvement / Poor), device split, and per-route p75 tables.")
    add_numbered_item(doc, "4.", "SEO / AI Discovery & CTA Funnels: Consent-aware behavioral funnel tracking (respecting tsl_consent, Global Privacy Control, and Do Not Track) classifying referrals and UTMs across 6 buckets (organic_search, ai_search [ChatGPT/Perplexity/Claude/Gemini/Copilot], direct, social, referral, campaign) to power both the SEO & AI Discovery Funnel and the 7-Stage CTA-to-Attendance Funnel (Page View -> CTA Click -> Form Open -> Form Submit -> Registered -> Paid -> Checked In).")

    add_h2(doc, "8.2 Dynamic Search, Social OG and AI Discovery Endpoints")
    add_styled_table(
        doc,
        ["Endpoint / Protocol", "Live Database Specification"],
        [
            ["Dynamic /robots.txt (api/robots.ts)", "Live database-backed crawler policy governed in /admin/cms?tab=settings (robots_allow_ai_bots, robots_extra_disallow), publishing /sitemap.xml, /llms.txt, and /llms-full.txt directives and permanently disallowing /admin/ and private /api/* endpoints."],
            ["Dynamic /sitemap.xml (api/sitemap.ts)", "Indexes live URLs across core routes, 13 advisory services, 9 TSL Academy programmes, published events, news articles, newsletters, gallery albums, and 24 career openings with live lastmod timestamps."],
            ["/llms.txt & /llms-full.txt (api/llms.ts)", "Generates structured Markdown summaries and expanded catalogues covering 13 ESG services, ICAG IFRS S1/S2 alignment, 8 official Leadership & Staff profiles (excluding private emails and auth PII), 9 TSL Academy courses, upcoming events, newsletters, and careers."],
            ["/.well-known/mcp.json, agent.json & POST /api/mcp", "Streamable-HTTP JSON-RPC 2.0 public MCP server exposing 9 live tools: get_organization_profile, list_leadership_and_staff, list_services, list_academy_programs, list_events, get_event_details, search_tsl_content, verify_certificate, and Zod-validated submit_inquiry."],
            ["/.well-known/ucp.json & /api/ucp/catalog", "Universal Commerce Protocol discovery and live structured catalogue publishing active academy courses, upcoming events, pricing/group tiers, per-event payment modes, and active checkout methods."],
            ["Edge Bot SSR, Social Crawler & Markdown Renderer (api/render.ts)", "Serves clean Markdown on Accept: text/markdown and lightweight semantic HTML with JSON-LD (Organization, EducationalOrganization, Person for Leadership/Staff on /about, Service, Course, Event, Article, JobPosting) plus item-specific social share og:image / twitter:image falling back cleanly to brand/tsl-og-default.webp."],
            ["Browser WebMCP & 10-Scope Hybrid Search", "Feature-detected navigator.modelContext tool registration (src/lib/webmcp.ts) paired with PostgreSQL weighted full-text (ts_rank_cd) plus trigram (pg_trgm) search across 10 content scopes (services, academy_programs, events, news_articles, newsletter_issues, partners_sponsors, team_members, gallery_albums, career_openings, cms_sections)."],
        ],
        [2.05, 4.45],
        font_size=8.2,
    )

    # SECTION 9
    add_h1(doc, "9. CONFIGURABLE PROVIDERS, BREVO SMTP RELAY AND DNS REMEDIATION")
    add_body(
        doc,
        "All third-party payment, SMS, and email services execute behind modular server-side adapters with strict secret_config column revocation so TSL Sustainability retains vendor independence and direct ownership of all merchant accounts and usage commissions.",
    )
    add_styled_table(
        doc,
        ["Provider", "Category", "Published Rate Baseline (Client Out-of-Scope)", "Architectural Integration Role"],
        [
            ["Paystack Ghana", "Payment", "1.95% flat (MTN/Telecel/AT MoMo + Cards); GHS 0 monthly; T+1 settlement; GHS 1 MoMo / GHS 8 Bank payout.", "Default primary online checkout (sandbox & live; HMAC-SHA512 webhooks; integrated Paystack Refund API trigger in /admin/finance)."],
            ["Hubtel Ghana", "Payment", "~1.95% standard (1.5%–2.0% by tier); Bank of Ghana Enhanced PSP; supports GHQR and USSD.", "Configurable Ghanaian alternative with webhook audit trail."],
            ["Flutterwave Ghana", "Payment", "MoMo ~1.85%–2.0% (Telecel up to 2.2%); Local Cards ~2.3%–2.6%; Intl Cards 4.8%; 1.5% MoMo / GHS 10 Bank payout.", "Pan-African multi-currency summit option with webhook audit trail."],
            ["Stripe", "Payment", "US standard 2.9% + $0.30 (+1.5% intl + FX); Ghana is on Extended Network (no direct Ghana accounts).", "Optional adapter for eligible foreign USD/EUR subsidiary only."],
            ["Bank Transfer / Proforma", "Payment", "0% gateway commission; automated INV-TSL-YYYY-NNNN invoice and partial installment tracking in /admin/finance.", "Active companion for corporate group bookings and sole mode on Invoice-Only events."],
            ["Arkesel", "SMS", "Expiring ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035.", "Default primary Ghana SMS gateway (free sandbox, DLR webhooks, feature-phone PIN passes)."],
            ["Hubtel SMS / mNotify", "SMS", "Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS (non-expiring prepaid credits).", "Switchable domestic Ghana SMS alternatives."],
            ["Twilio", "SMS", "~$0.3741 USD/segment outbound to Ghana (>10x local gateway cost).", "Optional fallback solely for non-Ghana international delegates."],
            ["Brevo (API v3 + SMTP Relay)", "Email", "Free: 300 emails/day (~9,000/mo); Starter from ~$9/mo; Standard ~$18/mo (unbranded).", "Default primary supporting Brevo REST API v3 and Brevo SMTP relay (smtp-relay.brevo.com:587) for Newsletters, 300 DPI Certificate Emails, Invoices, .ics invites, and Custom Templates under the fail-closed anti-abuse guard."],
            ["Resend / Custom SMTP", "Email", "Resend: Free 3,000/mo (100/day), Pro $20/mo (50k/mo); Custom SMTP: existing hosted mail.", "Switchable transactional API or TLS domain SMTP failover."],
        ],
        [1.35, 0.72, 2.48, 1.95],
        font_size=8.1,
    )
    add_callout(
        doc,
        "Mandatory Email DNS Authentication Remediation (tslsustainability.com)",
        "Live DNS review on Name.com confirmed that tslsustainability.com lacks Brevo/Resend SPF authorization, lacks Brevo/Resend DKIM selectors, and publishes DMARC as p=none without an aggregate reporting address—causing December 2026 Brevo broadcasts to fall back to SMARTTAG SYSTEMS <contact@10440301.brevosend.com>. During cutover, SectorFusion Enterprise merges Brevo/Resend DNS records cleanly within RFC 7208 SPF lookup limits, publishes 2048-bit DKIM keys, enables DMARC aggregate reporting (rua=mailto:dmarc@tslsustainability.com), preserves existing MX and Google Search Console records, and stages progression to p=quarantine and p=reject compliant with Google and Yahoo 2024+ sender rules.",
    )

    # SECTION 10
    add_h1(doc, "10. DATABASE (51 TABLES), SECURITY, WCAG 2.2 AA AND ACT 843 COMPLIANCE")
    add_body(
        doc,
        "The platform runs on 51 normalized PostgreSQL 17 tables across 18 checksum-tracked idempotent migrations (001 through 018) with Row-Level Security enabled on 100% of public tables (51/51), 177 active RLS policies, 229 indexes with 0 unindexed foreign keys, 3 security_invoker = true views, live Supabase Realtime channels, and 4 explicit Storage RLS policies protecting tsl-media (hosting 38/38 official partner/client/sponsor/media WebP logos with 0 external hotlinks). Automated validation passes 68 / 68 database checks and 78 / 78 live API checks.",
    )
    add_body(
        doc,
        "Administrative authorization enforces Admin TOTP 2FA (AAL2 for mfa_required_roles) and never relies on client-modifiable raw_user_meta_data; all policies evaluate active database role and permission membership via hardened private schema helpers (private.has_permission() and private.guard_super_admin_changes()). Provider secret_config columns are revoked at the PostgreSQL column level from anon and authenticated roles; anti-abuse tables, webhook audit logs, telemetry write paths, and system_backups remain isolated from public access.",
    )
    add_body(
        doc,
        "Frontend engineering satisfies WCAG 2.1 / 2.2 Level AA standards: minimum 4.5:1 body contrast, native <dialog> modals (including Spotlight Logo Zoom and ConfirmDialog) with Safari light-dismiss pointer fallbacks, :user-invalid accessible validation with synced ARIA states, container-query responsive tables, prefers-reduced-motion discipline, floating AccessibilityPanel display preferences, and a public accessibility_feedback reporting and Admin triage inbox. Alignment with the Ghana Data Protection Act, 2012 (Act 843) includes persistent CookieConsent receipts honoring GPC and DNT, RFC 8058 one-click email and SMS opt-out governance (/unsubscribe, public.opt_out_logs), dedicated /privacy, /cookies, and /terms routes, zero private staff email exposure in public discovery/MCP feeds, and minimal public PII on /verify/:code.",
    )

    # SECTION 11
    add_h1(doc, "11. SECTORFUSION ENTERPRISE PROFILE, DELIVERY TEAM AND LIVE PORTFOLIO")
    add_body(
        doc,
        "SectorFusion Enterprise (RGD Ghana Registration: BN555610525; GRA TIN: P0062456873) is a Ghanaian software engineering, enterprise systems, and cybersecurity firm based at Adjringanor, East Legon, Accra (with operations in Accra and Tamale and remote global delivery; Contact: +233 246 904 618 | info@sectorfusionenterprise.com | https://www.sectorfusionenterprise.com). Operating in IT and software engineering since 2013 and expanding into enterprise institutional platforms, SectorFusion Enterprise aligns every delivery with the Ghana Data Protection Act (Act 843) and WCAG 2.1/2.2 AA standards.",
    )
    add_h2(doc, "11.1 Assigned Delivery Team")
    add_styled_table(
        doc,
        ["Name", "Official Role and Credentials", "TSL Sustainability Engagement Ownership"],
        [
            ["Apiligu Asakiso", "Founder, CEO & Principal Solutions Architect (BSc CS, UDS; ISC2 CC; Meta Advanced React; 8+ yrs architecture & payments)", "Executive sponsor, overall platform architecture, Finance/Payment Challenges/Refund & anti-abuse design, and client governance."],
            ["Ahmed Abdul Karim", "Chief Technology Officer (BSc CS, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ yrs enterprise systems & AI/LLM)", "Serverless API layer (25 endpoints), Cron Automation, Newsletter Studio, 37-table Backup/Restore, Remote MCP/UCP, and deployment reliability."],
            ["Hermas Songtaa Wasaal", "Chief Information Security & Cloud Officer (BSc CSE, UMaT; ex-AITI-KACE Researcher; Cisco CyberOps, AWS CP, CCNA)", "Supabase 51-table RLS audit (177 policies), Admin TOTP 2FA (AAL2), fail-closed email anti-abuse hardening, secret isolation, Cloudflare WAF/HSTS, and SPF/DKIM/DMARC DNS cutover."],
            ["Fadlu Mohammed Haruna", "Senior Solutions Architect & Systems Integration Lead", "TSL Academy commerce, /my-pass Delegate Portal, international thermal/PVC badge print engine, Venue QR/Multi-Day ICAG/CPD attendance, and 300 DPI certificate batch .zip pipelines."],
            ["Bernard Bitian Jabituk", "Creative Director & Content Strategist", "TSL ESG visual identity system, WCAG AA contrast tokens, light-surface ICAG roadmap UX, original Accra ESG editorial direction, badge/invoice/certificate/newsletter layouts, and Partner Spotlight UX."],
            ["Abdul Basid Yakubu Kpaachi", "Operations & Executive Administration Lead", "Company Profile alignment, 38-logo partner/media migration coordination, UAT scheduling, 2-hour recorded admin training, and Training Manual v2.0 handover."],
            ["Basiru Habib", "Electrical Systems & Field Infrastructure Specialist", "Optional on-site summit/workshop thermal badge printer, check-in kiosk hardware, and venue network readiness support if requested."],
        ],
        [1.45, 2.45, 2.60],
        font_size=8.2,
    )
    add_h2(doc, "11.2 SectorFusion Enterprise Institutional Portfolio (sectorfusionenterprise.com/projects)")
    add_body(
        doc,
        "All ten institutional portfolio systems below (eleven published deployments, including both Ghana Highway Authority suites) are live and published at https://www.sectorfusionenterprise.com/projects:",
        size=9.3,
    )
    add_styled_table(
        doc,
        ["#", "Platform / Client & Live URL", "Confirmed Technical Scope, Scale and Institutional Relevance"],
        [
            ["1", "KSJI Financial Secretary Management System (FSMS v4.0) — St. Monica Adjringanor Commandery No. 1003, Accra (ksji1003.sectorfusionenterprise.com, July 2026)", "Forensic double-entry fraternal ERP & treasury governance platform over 70 PostgreSQL tables, 49 pages, and 12 officer roles; 3-column Cash/MoMo/Bank cashbook, DB-triggered ring-fenced Welfare Sub-Wallet, Two-Tier Board of Trustees audits (<60s quarterly compilation), GHS 0.00 variance across 185+ receipts & 33+ vouchers, and client-side WASM Tesseract.js OCR. Endorsed by Commander Vincent Bonney."],
            ["2", "AxonPass — Neural Certification Mastery & Edge Psychometrics — SectorFusion Labs, Accra (axonpass.sectorfusionenterprise.com, Oct 2026)", "Offline-first React 19 + Supabase + Dexie.js IndexedDB PWA across 15 enterprise certification tracks (CISA, CISSP, AWS SAA-C03, NIST CSF 2.0, CISM, CRISC), 75,000 practice questions, 0ms local Edge Cognitive Reasoning Matrix, 4-parameter BKT + IRT 2PL/3PL psychometrics, Pearson VUE-style simulations, 99.98% offline availability, and 94.2% pilot first-time pass rate across 48 candidates."],
            ["3", "SARI FC Digital Platform & Sports Management Ecosystem — SARI FC, Tamale (sarifc.netlify.app, March 2025)", "React 18 + Supabase sports governance, fan engagement, and commerce ecosystem with 70+ admin sub-systems, hierarchical RBAC + TOTP 2FA, offline-capable PWA, automated matchday QR ticketing (1,000+ simultaneous ticket bookings with zero collisions), 80% faster contract/tribunal turnaround, and 92+ Mobile Lighthouse performance. Endorsed by Godwin A. Apullah, Board Member."],
            ["4", "ARKADIA Commercial Operating System (Arkadia FOS) — SectorFusion Enterprise, Accra (arkadiafos.sectorfusionenterprise.com, March 2025)", "Five-pillar financial & civil infrastructure contract operating system on PostgreSQL 16 (70+ tables, strict RLS, <100ms Realtime sync) covering multi-currency double-entry ledger, solvency/wealth analytics, civil contract tracking & B2B invoicing, asset depreciation, 2026 GRA PAYE/SSNIT compliance, 5-tier RBAC, cryptographic backup/restore wizards, and immutable forensic audit logs."],
            ["5", "Yish Materials Website — Ybur Yeteye, Kumasi (yishmaterials.netlify.app, April 2025)", "Custom corporate web application engineered with React, Next.js, PostgreSQL, and Supabase."],
            ["6", "Free Mobile View for All Devices — Open-Source Browser Extension (github.com/albertasakiso/free-mobile-view, MIT License, Oct 2026, v4.22.1)", "Privacy-first Manifest V3 extension (Chrome, Edge, Brave, Opera, Vivaldi, Arc, Firefox) simulating 82+ smartphones, tablets, foldables, and TVs with zero cloud backend ($0/mo operating cost), OffscreenCanvas lossless PNG/WebP device-framed captures, client-side WebM/MP4/LZW GIF89a recording, WAI-ARIA inert compliance, and 52-language localization."],
            ["7", "BlueRock Holdings Website Redesign — BlueRock Holdings BRH, Greater Accra (bluerockholdingsbrh.com, March 2026)", "Responsive corporate web platform (React 18, TypeScript, Vite, Supabase RLS, Deno Edge Functions, Puppeteer SSG, JSON-LD) uniting group subsidiaries SLB Consulting, TSL Sustainability, and TAHAT Global. Endorsed by Dr. Shelter Lotsu, Group President."],
            ["8", "TAHAT Global Ltd. — Multi-Sector ISS Platform, B2B Procurement Hub & AI/MCP Server (tahatglobal.netlify.app, Accra, Dec 2026)", "Enterprise B2B platform across 6 industrial sectors on React 18 + Vite 5 + Supabase PostgreSQL 17 (47 tables, 192 RLS policies, 26 serverless APIs), 15-SKU Quote Basket, sequential RFQ/Training/Repair portals, Safety Training Academy, 37-route RBAC Admin Console (57 permissions), 35-block visual builder, SMTP/Brevo failover (12 templates), and full AI/MCP/UCP/WebMCP discovery (Desktop Lighthouse 100/100/100/100; Security Grade A+ 98/100)."],
            ["9", "SLB Consulting Limited — Corporate Website & Custom CMS Platform (slbbconsulting.com, Accra, June 2026)", "Full-stack institutional web platform (45+ pages, 18 engineering disciplines, Leaflet GPS portfolio map, 35-block no-code visual builder, 27-module admin console with 40-node RBAC, 10-template SMTP/Brevo email system, Cloudflare WAF, WCAG 2.1 AA). Endorsed by Dr.-Ing. Shelter Lotsu, Ph.D., DBA, Managing Director & Founder."],
            ["10a", "GHA Executive Appointment, Secretariat & Visitor Security System (GHABMIS v4.1) — Ghana Highway Authority (gha-ceo-booking.sectorfusionenterprise.com, May 2026)", "42-tenant nationwide executive scheduling, secretariat routing, and lobby security platform across Accra & 16 Regions (72 roles, 34 permissions, TOTP MFA, HMAC-SHA256 GHAHRMIS sync, QR lobby kiosks, physical badge slot accountability, Emergency Evacuation Rosters, 8 pg_cron jobs, 158 automated Vitest tests, Ghana Act 843/1038/535/RTI 989 alignment). Endorsed by Surv. Mallam Issah Ishak, Chief Executive, GHA."],
            ["10b", "GHA Enterprise Boardroom Governance & Contactless QR Attendance Suite — Ghana Highway Authority (gha-boardrooms.netlify.app, Dec 2026)", "Multi-hall boardroom governance & QR attendance suite across 43 PostgreSQL tables, 44 PL/pgSQL RPCs, 42 triggers, and 18 Edge Functions supporting executive preemption, 500+ concurrent atomic QR symposium check-ins, anti-passback room transfers, touchscreen signatures, and civil-service protocol Crystal Reports registers. Endorsed by Ing. Pual Y.A.P. Duah, Deputy Chief Executive (Administration), GHA."],
        ],
        [0.36, 2.14, 4.00],
        font_size=7.9,
    )

    # SECTION 12
    add_h1(doc, "12. PHASED 6-WEEK IMPLEMENTATION SCHEDULE AND ACCEPTANCE GATES")
    add_body(
        doc,
        "Development executes across six structured one-week phases commencing within 3 business days of signed acceptance and cleared receipt of Installment 1 (GHS 12,362.50).",
    )
    add_styled_table(
        doc,
        ["Phase", "Window", "Core Engineering Activities and Deliverables", "Milestone Gate"],
        [
            ["Phase 1", "Week 1 (Days 1–5)", "Kickoff, TSL ESG WCAG AA design tokens, 51-table Supabase PostgreSQL deployment (001–018), tsl-media WebP bucket + 4 Storage RLS policies, 8-role RBAC & TOTP 2FA foundations, Paystack KYC & Ghana SMS Sender ID checklists.", "Approved UI system, live DB & Storage baseline."],
            ["Phase 2", "Week 2 (Days 6–10)", "Zero-hardcoding 24-view public platform (13 Services, 9 Academy programmes, 8 Team profiles, 38/38 Partner/Client/Sponsor/Media WebP logos, infinite carousel & Spotlight Modal), auto-hiding lapsed events, light-surface ICAG roadmap, 6-question IFRS Readiness Checker, 10-scope search, GhanaPostGPS config, universal pagination, PWA & Media Reference Guard.", "Staging preview of public site, WebP & CMS."],
            ["Phase 3", "Week 3 (Days 11–15)", "Individual/group/waitlist/promo/walk-in booking, Module 20 Finance & Payment Challenges Desk (INV-TSL-YYYY-NNNN, PC-TSL-YYYY-NNNN, CN-TSL-YYYY-NNNN, Paystack Refund API, GRA Tax Policy, Webhook Audit), Delegate /my-pass Portal, Venue QR (/checkin), 8-standard badge engine, Multi-Day ICAG/CPD Attendance Matrix & 300 DPI Certificates with email & batch .zip.", "End-to-end academy, finance & credential build."],
            ["Phase 4", "Week 4 (Days 16–20)", "Module 22 Company Newsletter Studio (/admin/newsletters + /newsletters), Module 21 Team & Faculty Directory, Custom Templates, Cron Automation (/api/cron-jobs), fail-closed email anti-abuse (dual-mode CAPTCHA on 7 forms, Postgres rate limits, Master Kill Switch), Admin TOTP 2FA, 37-table SHA-256 Backup/Restore (SCHEMA_VERSION = '018'), keep-alive 22-module Admin Console & Zero-Flash Maintenance Mode.", "Installment 2: Full Staging UAT Readiness."],
            ["Phase 5", "Week 5 (Days 21–25)", "Unified /admin/analytics console (Postgres 17 & tsl-media metrics, Storage Orphan Hygiene, SEO audit, real Core Web Vitals, SEO/AI Discovery & 7-stage CTA Funnels), dynamic /robots.txt, /sitemap.xml, /llms.txt, 9-tool /api/mcp, UCP catalog, Edge Bot SSR Renderer, WebMCP & WCAG 2.2 AA QA.", "Signed UAT & QA report (68/68 DB, 78/78 API)."],
            ["Phase 6", "Week 6 (Days 26–30)", "Complete WebP media & Company Profile content alignment; tslsustainability.com SPF/DKIM/DMARC authentication cutover; live production launch validation; 2-hour recorded admin training, illustrated TSL Sustainability Platform Training Manual v2.0 (SFE-TSL-2026-TM) & handover docs.", "Installment 3: Live Go-Live & Handover."],
        ],
        [0.65, 0.90, 3.45, 1.50],
        font_size=8.0,
    )

    # SECTION 13
    add_h1(doc, "13. FINANCIAL PROPOSAL, UNIFORM INSTALLMENTS AND OPTION A SLA")
    add_h2(doc, "13.1 Workstream Investment Breakdown")
    add_body(
        doc,
        "Binding contract currency is Ghana Cedis (GHS). Indicative USD equivalents are provided strictly for executive planning at GHS 15.00 = USD 1.00; optional USD invoicing applies the prevailing Bank of Ghana interbank mid-rate on invoice date.",
    )
    add_styled_table(
        doc,
        ["#", "Engineering Workstream", "Included Deliverables", "GHS", "Ref. USD"],
        [
            ["1", "Forensic Audit, Regulatory IA & Design System", "Live-site & external-form remediation plan, Company Profile alignment, light-surface ICAG IFRS S1/S2 roadmap & interactive 6-question Readiness Checker IA, WCAG 2.2 AA tokens, original Accra ESG editorial direction, PWA & print stylesheets.", "4,200.00", "280.00"],
            ["2", "Public Platform, Real-Time CMS, 38 Partner/Media Logos, Team Directory & Ad Engine", "Zero-hardcoding 24-view public site (13 Services, 9 Academy programmes, 8 official Team profiles in /admin/team, 38/38 Partner/Client/Sponsor/Media WebP logos in tsl-media/partners/ with infinite carousel & Spotlight Modal), auto-hiding lapsed events, 10-scope global search, GhanaPostGPS controls, universal pagination across 8 public directories, Media Reference Guard, 24 careers, galleries & 5-slot Ad Engine.", "7,350.00", "490.00"],
            ["3", "Academy Commerce, Finance & Payment Challenges, Badges, Attendance & 300 DPI Certificates", "Individual/group/waitlist/promo/walk-in booking, per-event payment modes, Module 20 Finance & Payment Challenges Desk (INV-TSL-YYYY-NNNN, partial installments, PC-TSL-YYYY-NNNN 48h SLA disputes, CN-TSL-YYYY-NNNN credit notes + Paystack Refund API, GRA Tax/FX Policy, Webhook Audit), Delegate /my-pass Portal, Venue QR (/checkin), 8-standard badges, Multi-Day ICAG/CPD Attendance Matrix & 300 DPI multi-signatory certificates with email & batch .zip.", "8,387.50", "559.16"],
            ["4", "Company Newsletter Studio, Custom Templates, Cron Automation, Anti-Abuse & DNS Auth", "Module 22 Company Newsletter Studio (/admin/newsletters + /newsletters, TSL-NL-YYYY-NN, Desktop/Mobile HTML preview, A4 PDF export, cursor-resumable chunked delivery), Custom Templates (8 seeded, GSM-7 math), Cron Automation (/api/cron-jobs), fail-closed email anti-abuse (dual-mode CAPTCHA on 7 forms, Postgres rate limits, Master Kill Switch), RFC 8058 opt-out, payment/SMS/email adapters, CRM & SPF/DKIM/DMARC cutover.", "6,100.00", "406.67"],
            ["5", "Keep-Alive Admin Console (22 Modules), 51-Table DB, TOTP 2FA, RBAC & 37-Table Backups", "51-table PostgreSQL 17 schema (18 migrations 001–018, 100% RLS, 177 policies, 229 indexes, 0 unindexed FKs), Admin TOTP 2FA (MFA) with role-based AAL2 enforcement, 8-role Interactive Role Editor & atomic Permission Matrix, 22 keep-alive Admin modules with universal pagination/filters & official TSL logo, super_admin 37-table SHA-256 Backup & Restore (SCHEMA_VERSION = '018'), Act 843 compliance, AccessibilityPanel, ConfirmDialog & Zero-Flash Maintenance Mode.", "5,350.00", "356.67"],
            ["6", "DB/Storage Monitoring, Orphan Hygiene, Dynamic SEO, MCP, CWV & Funnels", "Live /admin/analytics console (Postgres 17 & tsl-media Storage metrics, Storage Orphan Hygiene, live SEO completeness, real p50/p75 Core Web Vitals, 6-source SEO/AI Discovery Funnel & 7-stage CTA-to-Attendance Funnel), dynamic /robots.txt, /sitemap.xml, /llms.txt, 9-tool /api/mcp, UCP catalog, Edge Bot SSR Renderer & WebMCP.", "3,200.00", "213.33"],
            ["7", "QA, Content Migration, Cutover & Illustrated Training Manual v2.0", "Cross-browser/mobile WCAG 2.2 AA & Lighthouse validation, automated DB (68/68) & live API (78/78) suites, single-page print & zero-flash maintenance QA, authentic content/logo seeding, production launch, 2-hour recorded training & illustrated TSL Sustainability Platform Training Manual v2.0 (SFE-TSL-2026-TM).", "2,500.00", "166.67"],
            ["", "TOTAL DEVELOPMENT INVESTMENT", "Complete Turnkey Platform Redevelopment (Ref: SFE-TSL-2026-001 v3.0)", "37,087.50", "2,472.50"],
        ],
        [0.30, 1.70, 2.75, 0.90, 0.85],
        total_row_indices=[7],
        right_align_cols=[3, 4],
        font_size=7.9,
    )

    add_h2(doc, "13.2 Uniform Three-Installment Payment Schedule and Delay Governance")
    add_body(
        doc,
        "To ensure balanced, predictable cash-flow planning for TSL Sustainability Ltd, the total development investment of GHS 37,087.50 is distributed evenly across three uniform installments of GHS 12,362.50 (33.33% each), governed by binding settlement timelines and maximum permitted delay ceilings:",
    )
    add_styled_table(
        doc,
        ["Installment", "Share", "Amount (GHS)", "Invoicing Trigger & Window", "Due Window & Max Delay Ceiling"],
        [
            [
                "Installment 1 — Commencement & Mobilization",
                "33.33%",
                "12,362.50",
                "Signed proposal acceptance (Day 0 / Kickoff).",
                "Due within 5 business days of invoice date. Maximum permitted delay: 7 calendar days from invoice date.",
            ],
            [
                "Installment 2 — Staging Platform & UAT Sign-Off",
                "33.33%",
                "12,362.50",
                "Full Staging Platform & 22-Module Admin Console UAT handover (End of Week 4 / Phase 4).",
                "Due within 7 business days of invoice date. Maximum permitted delay: 10 calendar days past due date.",
            ],
            [
                "Installment 3 — Production Go-Live & Handover",
                "33.33%",
                "12,362.50",
                "Live cutover on tslsustainability.com, DNS auth, staff training & Training Manual v2.0 handover (End of Week 6 / Phase 6).",
                "Due within 7 business days of invoice date. Maximum permitted delay: 14 calendar days past due date.",
            ],
            [
                "TOTAL CONTRACT INVESTMENT",
                "100.00%",
                "37,087.50",
                "Bank Transfer or Corporate Mobile Money (MTN / Telecel).",
                "Subject to Clauses 13.2.1–13.2.4 below (Ref: USD 2,472.50).",
            ],
        ],
        [1.50, 0.52, 0.88, 1.80, 1.80],
        total_row_indices=[3],
        right_align_cols=[1, 2],
        font_size=8.0,
    )
    add_numbered_item(
        doc,
        "13.2.1",
        "Installment 1 Commencement & Schedule Activation: Engineering mobilization begins within 3 business days of cleared receipt of Installment 1 (GHS 12,362.50). Any settlement delay beyond the 7-calendar-day ceiling automatically shifts the 6-week delivery schedule day-for-day. Delays exceeding 21 calendar days from invoice issuance suspend resource allocation and require written reconfirmation of start dates and pricing.",
    )
    add_numbered_item(
        doc,
        "13.2.2",
        "Client Review SLA & Deemed Acceptance for Invoicing: Upon formal Staging UAT handover (Installment 2) and Production Cutover submission (Installment 3), TSL Sustainability Ltd has 3 business days to issue consolidated written acceptance or report material functional defects. Absent written material defect notice within 3 business days, the deliverable is deemed accepted for invoicing so installment schedules remain uninterrupted.",
    )
    add_numbered_item(
        doc,
        "13.2.3",
        "Installment 2 Delay Ceiling & Work-Pause Protection: If Installment 2 (GHS 12,362.50) remains unpaid past its 10-calendar-day maximum delay ceiling after the due date, SectorFusion Enterprise reserves the right, upon 48 hours written notice, to pause Phase 5–6 engineering, suspend staging deployment access, and shift the target go-live date day-for-day without penalty until arrears are cleared in full.",
    )
    add_numbered_item(
        doc,
        "13.2.4",
        "Installment 3 Final Settlement, IP Release & Late-Payment Charge: Unconditional transfer of Intellectual Property (source repository, migration scripts, full super-admin infrastructure handover) and activation of the 30-calendar-day warranty and optional Annual Maintenance SLA take effect strictly upon cleared receipt of Installment 3 (GHS 12,362.50). Any balance overdue past the 14-calendar-day maximum delay ceiling accrues a 2.0% per month commercial late-payment administrative charge (pro-rated daily) and pauses non-critical support requests until settled in full.",
    )

    add_h2(doc, "13.3 Optional Annual Maintenance and Technical Support SLA (Option A — Post-Warranty)")
    add_body(
        doc,
        "A 30-calendar-day post-launch engineering warranty is included at no extra cost. Following the warranty period, SectorFusion Enterprise offers one unified annual maintenance and technical support plan (Option A):",
    )
    add_styled_table(
        doc,
        ["Service Plan", "Annual Fee (GHS)", "Included Support, Security, Observability and Operational Coverage"],
        [
            [
                "Option A — Annual Maintenance and Technical Support SLA",
                "4,800.00 / year",
                "Up to 25 routine CMS, event, newsletter, partner, template, or media updates per month; 2-business-day standard defect resolution SLA and same-day critical response during flagship TSL workshops and summits; monthly dependency, security, TOTP 2FA, and Supabase PostgreSQL 17 RLS/index health maintenance; Cloudflare, SSL, SPF/DKIM/DMARC, cron job, and outbound email anti-abuse monitoring; quarterly 37-table Backup & Restore integrity testing, Storage Orphan Hygiene review, and Supabase DB & Storage capacity review; payment, refund API, SMS, and email gateway version maintenance; quarterly SEO, Core Web Vitals, Search Console, and AI-discoverability (MCP/LLMs) audit; up to 2 minor badge, invoice, newsletter, or certificate template enhancements per year; 24-hour priority email/WhatsApp support; and bi-annual executive review call.",
            ],
        ],
        [1.55, 1.15, 3.80],
        right_align_cols=[1],
        font_size=8.3,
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
            ["Physical Badge Hardware", "Direct-to-card PVC printers (Evolis/Zebra), thermal badge/label printers (Brother/Zebra/Star), PVC/thermal/cardstock blanks, lanyard clips, venue check-in tablets, and conference hall Wi-Fi.", "Procured directly by TSL event ops."],
            ["Commercial Media & Legal Review", "On-site event photography/videography, paid stock licenses, original editorial authoring beyond site migration, and independent legal counsel review of Act 843 Privacy/Cookie/Terms and Refund Policy templates.", "Client-supplied assets and legal counsel."],
            ["Phase 2 / Future Expansions", "Native iOS/Android mobile apps, external ERP/accounting synchronization, or separate platforms for sister BlueRock Holdings subsidiaries.", "Available under separate Change Request or Phase 2 proposal."],
        ],
        [1.55, 3.15, 1.80],
        font_size=8.2,
    )

    # SECTION 15
    add_h1(doc, "15. ASSUMPTIONS, COMMERCIAL TERMS AND PROPOSAL ACCEPTANCE")
    add_h2(doc, "15.1 Operational Assumptions")
    add_numbered_item(doc, "1.", "TSL Sustainability Ltd provides high-resolution brand assets (TSL Sustainability, TSL Academy, ISSB Training Partner, and official partner logos), approved leadership biographies, transparent signatory signatures (where digital certificate signing is desired), and active cohort calendars within 5 business days of kickoff.")
    add_numbered_item(doc, "2.", "Client supplies @tslsustainability.com SMTP credentials and sandbox/live gateway API keys (plus optional Cloudflare Turnstile keys if desired) by Week 3, and Name.com/Cloudflare DNS access prior to Week 6 production cutover.")
    add_numbered_item(doc, "3.", "Client completes UI/UX and staging sign-off reviews within 48 business hours (one consolidated revision round per milestone) to protect the 6-week launch schedule.")
    add_numbered_item(doc, "4.", "Phase 1 content is published in English; database schema and frontend structures remain clean for future localization if required.")

    add_h2(doc, "15.2 Contractual Terms and Governance")
    add_body(
        doc,
        "Intellectual Property: Upon cleared receipt of Installment 3 final payment (GHS 12,362.50), 100% of custom source code, PostgreSQL schemas (001–018), migration scripts, design tokens, invoice/credit-note/badge/certificate/newsletter/notification templates, the Training Manual v2.0 (SFE-TSL-2026-TM), and documentation transfer unconditionally to TSL Sustainability Ltd. SectorFusion Enterprise retains the right to reference the completed platform in its portfolio unless excluded in writing.",
    )
    add_body(
        doc,
        "Confidentiality, Warranty and Change Control: All attendee records, financial transactions, invoice and dispute records, provider credentials, anti-abuse logs, backup snapshots, and unpublished regulatory advisory materials remain strictly confidential. SectorFusion Enterprise provides a 30-calendar-day post-launch defect warranty covering delivered engineering code (excluding third-party outages or client-introduced edits). Material scope expansions require a written Change Request approved prior to work. Milestone payments are non-refundable once the corresponding engineering phase is delivered.",
    )
    add_body(
        doc,
        "Governing Law: This proposal and any ensuing contract are governed by the laws of the Republic of Ghana. Disputes shall be resolved first through executive negotiation and thereafter by arbitration under the Ghana Arbitration Centre rules.",
    )

    add_h2(doc, "15.3 Formal Proposal Acceptance")
    add_body(
        doc,
        "By signing below, both parties confirm agreement to the technical requirements (SFE-TSL-2026-001-TRD), Version 3.0 scope of work, 6-week timeline, out-of-scope boundaries, uniform three-installment payment schedule (GHS 12,362.50 x 3) with maximum delay governance clauses (Section 13.2), and total development investment of GHS 37,087.50 specified in this proposal (Ref: SFE-TSL-2026-001).",
    )
    add_styled_table(
        doc,
        ["Signatory Field", "SectorFusion Enterprise", "TSL Sustainability Ltd"],
        [
            ["Authorized Representative", "APILIGU ASAKISO", "DR.-ING. SHELTER LOTSU"],
            ["Title", "Chief Executive Officer", "Founder and Chief Executive Officer"],
            ["Registration / Domain", "REG: BN555610525  |  GRA TIN: P0062456873", "tslsustainability.com  |  Accra, Ghana"],
            ["Signature", "\n___________________________________", "\n___________________________________"],
            ["Date", "25 December 2026", "___________________________________"],
        ],
        [1.50, 2.50, 2.50],
        header_hex=HEX_FOREST,
        font_size=9.0,
    )

    p_val = doc.add_paragraph()
    p_val.paragraph_format.space_before = Pt(4)
    p_val.paragraph_format.space_after = Pt(6)
    rv = p_val.add_run(
        "Validity Notice: This proposal is valid for 30 calendar days from 12 December 2026 (through 11 January 2027). Work commences within 3 business days of signed acceptance and cleared receipt of Installment 1 (GHS 12,362.50)."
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
        "Adjringanor, East Legon, Accra, Ghana  |  +233 246 904 618  |  info@sectorfusionenterprise.com  |  https://www.sectorfusionenterprise.com"
    )
    re2.font.name = "Calibri"
    re2.font.size = Pt(8.5)
    re2.font.color.rgb = RGB_MUTED

    doc.save(OUTPUT_PATH)
    print(f"Generated: {OUTPUT_PATH} ({os.path.getsize(OUTPUT_PATH):,} bytes)")


if __name__ == "__main__":
    build_document()

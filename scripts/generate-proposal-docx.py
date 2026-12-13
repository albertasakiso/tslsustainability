"""
Generate the formal executive DOCX Technical & Financial Proposal for TSL Sustainability
and TSL Academy (Ref: SFE-TSL-2026-001, Version 2.2 — Final Production-Delivered Specification).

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
        "Final Production-Delivered Enterprise Platform Redevelopment Proposal for TSL Sustainability Ltd and TSL Academy"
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
        "Confidential — Ref: SFE-TSL-2026-001 (v2.2)  |  TSL Sustainability Ltd and TSL Academy"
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
        "Real-Time CMS & Partners  |  Premium Invoices & 8-Standard Thermal Badges  |  Multi-Signatory Certificates  |  Custom Templates & Anti-Abuse  |  Backup/Restore & Live DB/SEO/CWV Funnels"
    )
    r_sub.font.name = "Calibri"
    r_sub.font.size = Pt(9.5)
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
        ["Document Reference", "SFE-TSL-2026-001 (Version 2.2 — Final Production-Delivered Technical and Financial Proposal)"],
        ["Companion Technical Baseline", "SFE-TSL-2026-001-TRD (v2.2)  |  TSL Sustainability Platform Training Manual (SFE-TSL-2026-TM)"],
        ["Issue and Revision Dates", "12 December 2026 (Original Issue)  |  13 December 2026 (Version 2.2 — Uniform Installment Schedule & Final Production Spec)"],
        ["Proposal Validity", "Valid for 30 Calendar Days from Original Issue (through 11 January 2027)"],
        ["Prepared For", "TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder & CEO"],
        ["Prepared By", "SectorFusion Enterprise — Apiligu Asakiso, Chief Executive Officer (GRA TIN: P0062456873)"],
        ["Proposed Development Fee", "GHS 37,087.50 (Indicative Ref: USD 2,472.50 at GHS 15.00/USD planning basis; billed in GHS)"],
        ["Uniform 3-Installment Schedule", "3 Equal Installments of GHS 12,362.50 (33.33% each: Commencement / Staging UAT / Production Handover) with binding due dates & delay ceilings"],
        ["Delivery Timeline", "6 Weeks (Phased Execution from Commencement Sign-Off)"],
        ["Optional Annual Maintenance SLA", "Single Unified Annual Maintenance and Support SLA: GHS 4,800.00 / year (Post-Warranty)"],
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
        ["4.", "Target Architecture, Real-Time CMS, Partners & Sponsors and WebP Media Pipeline"],
        ["5.", "End-to-End TSL Academy, Premium Invoices, International Badges, Kiosk and Certificates"],
        ["6.", "Custom Email/SMS Templates, Outbound Email Anti-Abuse and Provider Protection"],
        ["7.", "Enterprise Admin Console (19 Modules), Interactive 8-Role RBAC and Backup/Restore"],
        ["8.", "Supabase DB/Storage Monitoring, Dynamic SEO, AI Discovery, Core Web Vitals and Funnels"],
        ["9.", "Configurable Payment, SMS and Email Providers (with Brevo SMTP Relay and DNS Remediation)"],
        ["10.", "Database Architecture (41 Tables), Security, WCAG 2.2 AA and Ghana Act 843 Compliance"],
        ["11.", "SectorFusion Enterprise Profile, Verified Delivery Team and Verified Live Portfolio"],
        ["12.", "Phased 6-Week Implementation Schedule and Acceptance Gates"],
        ["13.", "Financial Proposal, Payment Milestones and Annual Maintenance SLA"],
        ["14.", "Explicit Out-of-Scope and Client-Supplied Responsibilities Matrix"],
        ["15.", "Assumptions, Commercial Terms, Intellectual Property and Formal Proposal Acceptance"],
    ]
    add_styled_table(
        doc,
        ["Section", "Title"],
        toc_rows,
        [0.80, 5.70],
        header_hex=HEX_FOREST,
        font_size=9.1,
    )
    add_callout(
        doc,
        "Group Engineering Continuity",
        "SectorFusion Enterprise previously architected and delivered digital platforms across the BlueRock Holdings BRH group—including BlueRock Holdings BRH (SFE-BRH-2026-001), SLB Consulting Limited (SFE-SLB-2026-002-R5), and TAHAT Global Ltd (SFE-THT-2026-001-R2). This proposal extends that institutional architecture across TSL Sustainability's ESG advisory mandate, TSL Academy invoicing and international badge/certificate operations, Custom Email/SMS Templates, fail-closed email anti-abuse protection, 29-table SHA-256 Backup & Restore, and live Supabase DB/Storage/SEO/CWV/Funnel monitoring.",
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
                "1. Real-Time CMS, Partners, Zero-Flash Maintenance & WebP Media",
                "Zero hardcoded public copy across 23 public routes (38 seeded CMS sections); 13 Realtime tables including Partners & Sponsors (8 institutional tiers) and live check-in/badge print queues; zero-flash Maintenance Mode (eager settings check + cross-tab sync); zero visible Admin links on public chrome; 56 verified WebP assets (12.24 MB) in Supabase Storage tsl-media; live WebP uploaders; protected Media Reference Dependency Inspector (check_media_references).",
            ],
            [
                "2. TSL Academy, Invoices, Badges, Venue QR & 300 DPI Certificates",
                "Five-placement real-time Ad Engine wired to individual, corporate group, and walk-in registration (early-bird + 3+ 10% group discounts), per-event payment modes, A4 Premium Invoices (INV-TSL-YYYY-NNNN with GRA header, QR seal, single-page delegate print, Finance reconciliation & email dispatch), RFC 5545 /calendar.ics, 8-standard International Thermal/PVC/A4 Crop-Mark Badge Printing, Venue Entrance Self-Check-In QR (/checkin + printable A4 standee + Walk-In feature-phone desk + Kiosk /admin/kiosk), and unlimited custom event-type certificates (4 presets, 1–3 signatories, Digital vs. Manual Wet-Ink toggle) with True 300 DPI WYSIWYG Canvas 2D Print, Download PDF, and HD 300 DPI PNG on /admin/certificates & /verify/:code.",
            ],
            [
                "3. Custom Email/SMS Templates & Fail-Closed Anti-Abuse",
                "Admin Custom Email & SMS Template Studio (/admin/templates, 8 seeded TSL templates: 5 Email + 3 GSM-7 SMS) with merge tags, HTML preview, GSM-7/UCS-2 segment counter, and test sends. Protects SMTP/Private Email/Brevo accounts by disabling automated replies to unverified external form submitters, enforcing dual-mode CAPTCHA across all 7 forms (auto Turnstile + cryptographic SVG math), honeypots, fill timing, Postgres rate limits, revoked anon PostgREST writes, fail-closed Master Kill Switch, daily cap, RFC 8058 One-Click Unsubscribe, and audit logging.",
            ],
            [
                "4. Admin Console (19 Modules), Keep-Alive State, RBAC & Backups",
                "Direct-URL 19-module console displaying the official TSL WebP logo across all surfaces with decoupled sidebar/main scroll, silent tab-focus session stability, and keep-alive visited module caching (preserving unsaved drafts, modals, sub-tabs, and scroll across route/tab switches). Enforces 8 RBAC roles (94 permission grants across 25 permissions), Interactive Role Editor, Batch Assignment, atomic Permission Matrix with last-super-admin triggers, self-service password flows, universal ConfirmDialog modals, zero-flash Maintenance Mode, and super_admin 29-table SHA-256 Backup & Restore Console (/admin/backups).",
            ],
            [
                "5. DB/Storage Monitoring, Dynamic SEO, Core Web Vitals & Funnels",
                "Unified /admin/analytics console combining live Supabase PostgreSQL 17.12 (19 MB, 41/41 RLS) and tsl-media Storage metrics, live SEO/AI-discovery completeness audit, real p50/p75 Core Web Vitals (LCP, INP, CLS, FCP, TTFB), 6-source SEO/AI Discovery Funnels, and 7-stage CTA-to-Attendance Funnels. Paired with dynamic /robots.txt, /sitemap.xml (66 URLs), /llms.txt, 9-tool /api/mcp, UCP catalog, Edge Renderer, WebMCP, and hybrid search.",
            ],
            [
                "6. Ghana Act 843 & WCAG 2.2 AA Governance",
                "Persistent Act 843 cookie consent ledger honoring Global Privacy Control and Do Not Track, RFC 8058 /unsubscribe opt-out ledger (opt_out_logs), dedicated /privacy, /cookies, /terms, and /accessibility pages, floating WCAG 2.2 AA AccessibilityPanel display controls, public accessibility reporting and Admin triage inbox, and verified contrast across viewports.",
            ],
        ],
        [1.90, 4.60],
        font_size=8.3,
    )
    add_styled_table(
        doc,
        ["Architectural Layer", "Production Technology and Commercial Baseline"],
        [
            ["Frontend and Accessibility", "React 19  |  TypeScript 5.9 (Strict)  |  Vite 6 (2,631 Modules)  |  Tailwind CSS v4  |  WCAG 2.1/2.2 AA  |  300 DPI Canvas/PDF Export  |  Native CWV Telemetry"],
            ["Database, Storage & Realtime", "Supabase PostgreSQL 17.12 (41 Public Tables across Migrations 001–012, 41/41 100% RLS, 141 Policies, 172+ Indexes, 0 Unindexed FKs, 3 security_invoker Views, 13 Realtime Tables, tsl-media Bucket: 56 WebP / 12.24 MB)"],
            ["Serverless Security, Ops & AI", "19 TypeScript Serverless APIs + Netlify Functions v2 Catch-All Adapter (68/68 Live API Tests Pass; 54/54 DB Checks Pass): Venue Self-Check-In QR, Invoices, Backup/Restore, Monitoring, Telemetry, Templates & Anti-Abuse, CAPTCHA, Payments, .ics, Opt-Out, Robots, Sitemap, LLMs, 9-Tool MCP, UCP, Edge Renderer"],
            ["Commercial Baseline", "GHS 37,087.50 (Ref: USD 2,472.50)  |  6-Week Phased Schedule  |  3 Uniform Installments (GHS 12,362.50 each) + Delay Governance  |  Illustrated Training Manual  |  30-Day Warranty  |  Single Annual SLA (GHS 4,800.00/yr)"],
        ],
        [1.85, 4.65],
        font_size=8.4,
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
        "As an ISSB Training Partner convening regional decision-makers through the Africa Global ESG and Sustainability Reporting Summit and executing intensive preparer cohorts (including the 16–17 December 2026 IFRS S1 and S2 Sustainability Reporting for Preparers workshop priced at GHS 7,500 regular / GHS 5,000 seasonal / GHS 4,500 group rate for 3+ delegates), TSL Sustainability requires institutional digital infrastructure capable of converting statutory demand directly into enrolled cohorts, reconciled invoices, physical conference badges, and verifiable certificates without external vendor friction.",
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
                "React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, Supabase PostgreSQL 17.12, and 18 edge serverless APIs with immutable caching, self-hosted WOFF2 fonts, and route code splitting.",
            ],
            [
                "SEO, Language & AI Discovery",
                "<html lang=\"zxx\">, duplicate <title>TSL - Welcome</title>, empty meta descriptions, HTTP 404 on /robots.txt, /sitemap.xml, /llms.txt; Desktop Lighthouse SEO 60/100.",
                "<html lang=\"en\">, unique per-route metadata, dynamic database-backed /robots.txt, /sitemap.xml (66 URLs), /llms.txt, /llms-full.txt, 9-tool MCP, UCP catalog, Edge Renderer, and live SEO/CWV monitoring in /admin/analytics.",
            ],
            [
                "Brand Integrity, Chrome & Navigation",
                "Header displays Renovix mailto:info@renovix.biz and tel:+14888444999; /home has typo info@tslsustainability.co; relative links 404 on /blog/*; malformed footer hides 5 links.",
                "Single-source site_settings syncing verified Accra contacts globally; structured CMS navigation/footer editors; overflow-safe navigation across 1024px–1536px; zero visible Admin links on public chrome; live Partners & Sponsors directory.",
            ],
            [
                "Services & ESG Content",
                "8 of 8 /services cards link to missing .html files (HTTP 404); /esg has zero body content below the hero.",
                "9 complete advisory detail pages (/services/:slug) with Storage WebP imagery and an authoritative /esg Knowledge Hub covering ICAG 2027/2028 rules, Scope 1/2 GHG, and ISSA 5000.",
            ],
            [
                "Events Performance, Media & Checkout",
                "/events exceeded 36 seconds load time loading 43+ unoptimized JPGs including a 21.7MP poster; /payment returns HTTP 404; /register shows via.placeholder.com/1500x500 and expired 2025/2026 events.",
                "Sub-2.5s LCP events hub backed by tsl-media WebP storage (56 WebP files), per-event payment modes (Online + Invoice, Invoice-Only, Free), early-bird and 3+ 10% group pricing, institutional A4 Invoices (INV-TSL-YYYY-NNNN), and RFC 5545 .ics calendar sync.",
            ],
            [
                "TSL Academy, Badges & External Form",
                "/academy omits ISSB Training Partner status and has no catalogue; external preregistration.online/1128 traps copy in one JPEG, breaks Ghana phone entry (type=\"number\"), disables email checks (noValidate), clips submit button, and has no checkout.",
                "Native TSL Academy portal across In-Person, Virtual, and Hybrid programmes, CAPTCHA-protected booking, QR tickets + 6-digit feature-phone PINs, 8-standard physical/thermal name tag printing, full-screen Check-In Kiosk, and unlimited multi-signatory PDF certificates at /verify/:code.",
            ],
            [
                "Email Auth, Templates & Anti-Abuse",
                "Campaign emails sent from SMARTTAG SYSTEMS <contact@10440301.brevosend.com>; tslsustainability.com SPF and DKIM omit Brevo/Resend; DMARC p=none lacks rua; open forms risk provider suspension from bot abuse.",
                "Authenticated @tslsustainability.com delivery via Brevo REST/SMTP relay, Resend, or Custom SMTP with SPF/DKIM/DMARC remediation, Custom Email & SMS Template Studio (8 seeded templates), RFC 8058 One-Click Unsubscribe, disabled unverified external replies, dual-mode CAPTCHA, rate limits, and Master Kill Switch.",
            ],
            [
                "Careers, Contrast & Accessibility",
                "24 roles hidden inside a JS <select> (uncrawlable); JS console errors on /blog, /careers, /request; Lighthouse Accessibility 88/100; #FF6D00 (2.82:1) and black-on-teal (3.0:1) fail WCAG AA.",
                "All 24 Accra Hybrid roles indexed with JobPosting JSON-LD; zero console errors; WCAG 2.2 AA contrast tokens (>=4.5:1); floating AccessibilityPanel, Act 843 cookie consent & opt-out ledger, and accessibility feedback inbox.",
            ],
        ],
        [1.35, 2.65, 2.50],
        font_size=8.1,
    )

    # SECTION 4
    add_h1(doc, "4. REAL-TIME CMS, PARTNERS & SPONSORS AND WEBP MEDIA PIPELINE")
    add_h2(doc, "4.1 100% Real-Time CMS Public Website, Partners & Security Separation")
    add_body(
        doc,
        "Every public route reads directly from Supabase PostgreSQL (site_settings, 38 seeded cms_sections rows across migrations 004 and 010, partners_sponsors, and domain tables) with zero hardcoded marketing copy. Eleven public CMS tables—including partners_sponsors—publish to Supabase Realtime so edits saved in /admin propagate immediately to connected browser sessions without redeployment or manual refresh. Public chrome (Navbar, Footer, NotFoundPage, MaintenanceGate, and mobile drawers) exposes zero visible Admin Portal links or /admin anchors; authorized TSL personnel access /admin directly by URL.",
    )
    add_body(
        doc,
        "Partners & Sponsors Management (/admin/partners, public.partners_sponsors) organizes institutional partners and event sponsors across eight tiers (Strategic Partner, Regulatory Partner, Training Partner, Platinum/Gold/Silver/Institutional Sponsor, and Media Partner) with WebP logo uploaders, display ordering, and event associations. Five verified TSL ecosystem partners (IFRS Sustainability Alliance / ISSB Training Partner, BlueRock Holdings BRH, SLB Consulting Limited, TAHAT Global Ltd, and ICAG) are pre-seeded with zero fabricated corporate logos and rendered across Home, About, Events, and Event Detail views.",
    )
    add_styled_table(
        doc,
        ["Public Route Group", "Dynamic Content Scope and Authentic TSL Coverage"],
        [
            ["Home (/)", "CMS hero, five-placement interactive ad engine, flagship December 2026 IFRS S1/S2 workshop spotlight, TSL Academy overview, 9 advisory services showcase, verified Partners & Sponsors showcase, summit highlights, latest insights, and CAPTCHA-guarded newsletter sign-up."],
            ["About & Leadership (/about)", "Firm profile, BlueRock Holdings group context, verified 4-member leadership team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama) projected into Person JSON-LD and AI discovery feeds, and live tier-grouped Partners & Sponsors."],
            ["Advisory Services (/services, /:slug)", "9 dedicated service pages: ESG Strategy Crafting, IFRS S1 & S2 Reporting, Scope 1 & 2 GHG Accounting, Limited Assurance & ISSA 5000 Readiness, Stakeholder Governance, Supply Chain Sustainability, ESG Metrics, Green Finance Counsel, and Corporate Training."],
            ["ESG Knowledge Hub (/esg)", "Environmental, Social, and Governance pillar guides, ICAG Ghana 2027/2028 mandatory compliance matrix, Scope 1/2 GHG boundaries, and ISSA 5000 limited assurance checklists."],
            ["TSL Academy (/academy, /:slug)", "Prominent ISSB Training Partner positioning across 6 structured In-Person, Virtual, and Hybrid courses with curricula, learning outcomes, faculty metadata, technical memos, and CAPTCHA-guarded programme inquiries."],
            ["Events & Galleries (/events, /gallery)", "Paginated, filterable WebP lazy-loaded events directory, per-event payment indicators, event sponsors, RFC 5545 CalendarSyncMenu, and tagged photo albums (3 albums, 34 items) with native <dialog> lightbox."],
            ["Insights, Careers, Verify, Unsubscribe & Legal", "Editorial memos and summit media (YouTube 95aEOvN9smM), all 24 authentic Accra Hybrid openings with JobPosting JSON-LD, CAPTCHA-guarded /contact desk, QR/manual /verify/:code portal with official certificate preview/print, RFC 8058 /unsubscribe page, and statutory /privacy, /cookies, /terms, and /accessibility routes."],
        ],
        [1.90, 4.60],
        font_size=8.4,
    )

    add_h2(doc, "4.2 Supabase Storage WebP Media Pipeline and Media Reference Protection")
    add_body(
        doc,
        "Migration 006_storage_buckets.sql provisions the dedicated public Supabase Storage bucket tsl-media (15 MB file limit, strict MIME allowlist) governed by four explicit Row-Level Security policies on storage.objects: public read (SELECT) and authenticated staff-only write (INSERT, UPDATE, and DELETE). All 49 legacy external images, the generated 1200x630 branded OpenGraph card (brand/tsl-og-default.webp), and 6 original realistic Accra ESG editorial photographs—56 verified image/webp assets (12.24 MB) in total—reside in tsl-media with zero external legacy image hotlinks anywhere in PostgreSQL or source code.",
    )
    add_body(
        doc,
        "Every image field in the Admin Console embeds AdminImageUploader (src/lib/mediaUpload.ts) for browser-side WebP conversion, while AdminMultiImageUploader supports concurrent multi-photo Gallery uploads. To eliminate broken media links, staff-only RPC public.check_media_references(p_urls text[]) scans all content, template, profile, and settings tables before Gallery deletions, displaying live In Use badges with editor jump links and blocking unsafe deletion (with an audited super_admin override).",
    )

    # SECTION 5
    add_h1(doc, "5. TSL ACADEMY, PREMIUM INVOICES, INTERNATIONAL BADGES & CERTIFICATES")
    add_body(
        doc,
        "Extending our TAHAT Global conversion architecture (SFE-THT-2026-001-R2), the platform manages the complete executive training, invoicing, physical name tag printing, check-in kiosk, and multi-signatory certification lifecycle:",
    )
    add_styled_table(
        doc,
        ["Lifecycle Stage", "Operational Modules and Engineering Controls"],
        [
            [
                "1. Real-Time Ad & Campaign Engine (ad_campaigns)",
                "Supports urgent workshop and summit campaigns across five non-intrusive placements (announcement_bar, hero_spotlight, slide_in_card, modal_offer, inline_banner) with four themes, countdown timers, page targeting, schedule windows, direct registration or CAPTCHA-guarded callback CTAs, and impression/click analytics via track_ad_event.",
            ],
            [
                "2. Individual, Corporate Group & Walk-In Registration",
                "Row-locked PostgreSQL booking (create_event_registration) enforces seat capacity, Ghanaian telephone (+233) and email validation, single or multi-delegate corporate rosters, automatic early-bird rates (GHS 5,000 vs. GHS 7,500) and 3+ delegate 10% group discounts (GHS 4,500 each), unique QR tokens, and 6-digit feature-phone check-in PINs (checkin_pin). Coordinators can also register walk-in delegates directly inside /admin/events?tab=registrations.",
            ],
            [
                "3. Per-Event Payment Modes & Multi-Provider Checkout",
                "Per-event controls (require_payment, online_payment_enabled, allowed_payment_providers, payment_instructions) enforce Online + Invoice, Invoice-Only, or Complimentary/Free registration across Paystack, Hubtel, Flutterwave, Stripe, and Bank Transfer settlement.",
            ],
            [
                "4. Premium Institutional Invoices & Payment Receipts",
                "Sequential INV-TSL-YYYY-NNNN invoices (public.invoices, api/invoices.ts, InvoiceModal) render print-ready A4 Invoices and Receipts with the official TSL WebP logo, corporate header, Bill-To block, itemized delegate & early-bird/10% group discount math, status seal (PAID / PROFORMA — PAYMENT DUE / PARTIALLY PAID / WAIVED), Ghana bank settlement details, and QR verification seal. Delegates view/print immediately upon registration (public_get); Finance Officers reconcile statuses and email HTML invoices (send_invoice_email).",
            ],
            [
                "5. RFC 5545 Calendar Sync & .ics Email Attachments",
                "Publishes a live subscribable /calendar.ics feed (Africa/Accra timezone) and single-event/registration .ics downloads via CalendarSyncMenu (Google Calendar, Outlook, Apple Calendar), while verified confirmation emails automatically attach RFC 5545 .ics files.",
            ],
            [
                "6. International Physical/Thermal Name Tag Printing (8 Standards)",
                "BadgePrintEngine (6 seeded templates + custom mm) supports ISO 7810 CR80 PVC Landscape/Portrait (85.6 x 53.98 mm), ISO A6 High-Profile Summit Credential (105 x 148 mm), 4\"x6\" Thermal Fanfold Badge, 4\"x3\" Executive Lanyard Insert, 90x125mm Pouch, 62x100mm Adhesive Thermal Stick-On Label, and Custom mm. Dynamic @page print CSS outputs Single Thermal / Direct-to-Card PVC or Multi-Up A4 Cut-Sheets with hairline crop marks, 7 WCAG-AA role bands, lanyard slot guides, optional sponsor strip, QR code, and 6-digit PIN.",
            ],
            [
                "7. Pass Desk & Full-Screen Check-In Kiosk (/admin/attendance, /admin/kiosk)",
                "Pass search by Name, Phone, Registration Code, QR, or 6-digit PIN; feature-phone pass SMS dispatch; batch badge printing; and a distraction-free full-screen Check-In Kiosk combining browser/handheld QR scanning (html5-qrcode) with manual PIN check-in, instant badge printing, and undoable attendance_logs history.",
            ],
            [
                "8. Unlimited Multi-Signatory Certificates & Verification (/verify/:code)",
                "Unlimited event-type templates (workshop, summit, masterclass, webinar, clinic, conference, training) across 4 layout presets (Classic Institutional, Modern Executive, Gold Seal Summit, Minimal Academic) with 1–3 signatories, transparent PNG/WebP digital signature upload, per-signatory Digital vs. Manual Wet-Ink mode, and a master Digital Signatures / Manual Wet-Ink Signing switch. Public /verify/:code allows recipients and employers to validate status and preview/print the official certificate.",
            ],
        ],
        [1.95, 4.55],
        font_size=8.2,
    )

    add_h2(doc, "5.1 Per-Event Configurable Registration and Payment Matrix")
    add_styled_table(
        doc,
        ["Configured Event Mode", "Event Database Flags", "Public Checkout and Backend Enforcement"],
        [
            [
                "Online Payment & Proforma Invoice",
                "require_payment = true, online_payment_enabled = true",
                "Displays active online gateways (filtered to allowed_payment_providers if set) alongside Bank Transfer / Proforma Invoice, custom payment_instructions, and instant INV-TSL-YYYY-NNNN invoice viewing/printing. Verified online payment triggers receipt and .ics email dispatch.",
            ],
            [
                "Invoice / Bank Transfer Only",
                "require_payment = true, online_payment_enabled = false",
                "Hides online checkout gateways in the registration modal and coerces payment_provider = 'bank_transfer' server-side; issues a tracked INV-TSL-YYYY-NNNN proforma invoice with corporate settlement instructions for Finance Officer verification.",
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
    add_h1(doc, "6. CUSTOM TEMPLATES, OUTBOUND EMAIL ANTI-ABUSE AND PROVIDER PROTECTION")
    add_h2(doc, "6.1 Custom Email and SMS Template Studio (/admin/templates)")
    add_body(
        doc,
        "TSL administrators manage branded transactional and campaign messaging directly in /admin/templates (public.notification_templates) without developer intervention. Eight formal TSL templates ship pre-seeded—five Email templates (event_registration_confirmed, payment_invoice_receipt, training_enrollment_confirmed, certificate_issued, event_reminder) and three GSM-7 SMS templates (event_pass_pin_sms, payment_confirmed_sms, event_broadcast_sms). Staff insert merge variables ({{participant_name}}, {{event_title}}, {{registration_code}}, {{checkin_pin}}, {{invoice_number}}, {{amount_paid}}, {{certificate_code}}, {{verify_url}}, {{unsubscribe_url}}) via clickable chips, inspect sandboxed HTML previews (preview_template) or real-time GSM-7 vs. UCS-2 SMS segment counts, toggle active defaults per trigger, and send test messages strictly governed by the anti-abuse guard.",
    )
    add_h2(doc, "6.2 Outbound Email Anti-Abuse and Provider Protection Architecture")
    add_body(
        doc,
        "Websites that automatically dispatch email replies to unverified addresses submitted on public forms are routinely targeted by botnets performing form-bombing and backscatter attacks—causing hosted SMTP, Private Email, or Brevo providers to suspend legitimate corporate mail across @tslsustainability.com.",
    )
    add_styled_table(
        doc,
        ["Protection Layer", "Engineered Control and Runtime Guarantee"],
        [
            [
                "Disabled Unverified External Auto-Replies",
                "email_anti_abuse_settings.disable_unverified_external_replies defaults to true, and direct anon PostgREST writes are revoked (Migration 009). All 7 public forms route through POST /api/public-submit without firing automated emails to unverified external addresses. External confirmations dispatch strictly after cryptographically verified online payment (payment_status = 'paid') or an explicit authenticated staff action in /admin.",
            ],
            [
                "Mandatory Auto-Selecting Dual-Mode CAPTCHA",
                "Every public form embeds PublicFormGuard backed by GET /api/captcha. When TURNSTILE_SECRET_KEY and a Turnstile site key are configured, Cloudflare Turnstile activates automatically. When Turnstile credentials are absent, the server automatically issues a single-use cryptographic SVG arithmetic challenge stored in public.captcha_challenges (5-minute TTL, HMAC-SHA256 hashed tokens and answers, atomic used_at claim, zero anon/authenticated access).",
            ],
            [
                "Honeypot, Timing & Persistent Rate Limits",
                "Rejects automated scripts via off-screen honeypot trapping (company_website_url), minimum form-fill timing (min_form_fill_ms, default 2,500 ms), and persistent PostgreSQL sliding-window IP-hash rate limits (form_rate_limits, default 5 submissions per 15 minutes per form type, returning HTTP 429).",
            ],
            [
                "Fail-Closed Guard & Master Kill Switch",
                "assertOutboundEmailAllowed() wraps every email send in api/notifications.ts (including template tests and invoice emails). If settings cannot be queried from PostgreSQL, outbound mail fails closed and halts. Administrators control an immediate Master Outbound Email On/Off Kill Switch (outbound_email_enabled, protected by ConfirmDialog) plus a configurable daily_outbound_email_cap (default 250/day) inside /admin/system?tab=anti-abuse.",
            ],
            [
                "RFC 8058 Opt-Out & Security Audit Log",
                "Campaign emails carry RFC 8058 List-Unsubscribe / List-Unsubscribe-Post headers and signed /unsubscribe links; marketing SMS includes an opt-out URL, logging opt-outs to public.opt_out_logs. Every blocked or permitted anti-abuse event logs to public.email_anti_abuse_logs with filter controls and CSV export.",
            ],
        ],
        [1.90, 4.60],
        font_size=8.3,
    )

    # SECTION 7
    add_h1(doc, "7. ENTERPRISE ADMIN CONSOLE (19 MODULES), RBAC AND BACKUP/RESTORE")
    add_body(
        doc,
        "The direct-URL Admin Console (/admin) spans 19 lazy-loaded operational modules plus 3 auth screens (AdminLogin, AdminForgotPassword, AdminResetPassword). Every Admin view renders the official TSL WebP logo (brand/tsl-logo.webp), decouples sidebar navigation scrolling from main workspace scrolling, preserves unsaved form drafts/modals/sub-tabs/scroll positions across page switches via keep-alive module caching, and processes background session refreshes silently so returning from another browser tab never reloads or clears in-progress staff work. Authorization enforces server-verified JWT authentication, 8 database-backed RBAC roles (super_admin, admin, content_manager, event_coordinator, finance_officer, marketing_officer, viewer, member), and 25 granular permissions (94 role permission grants evaluated via private.has_permission()).",
    )
    add_styled_table(
        doc,
        ["Governance Module", "Delivered Operational Capabilities"],
        [
            [
                "Interactive Role Management & Atomic Permission Matrix",
                "Inside /admin/users?tab=roles, super administrators operate an Interactive Role Editor (update_role), Batch User Assignment (assign_role_members), and a live toggleable 8-role x 25-permission matrix backed by the atomic public.admin_set_role_permissions() RPC. UI and PostgreSQL trigger private.guard_super_admin_changes() permanently lock super_admin permissions and block any caller from demoting, deactivating, or deleting the last active super_admin account.",
            ],
            [
                "Enterprise Backup & Restore Console (/admin/backups)",
                "Strictly gated to super_admin JWT verification (api/backup-restore.ts). Exports a canonical deterministic JSON snapshot across an explicit FK-ordered 29-table allowlist (excluding auth.*, user_profiles, roles, role_permissions, provider secret_config, captcha_challenges, and form_rate_limits), computes a SHA-256 checksum, logs metadata to public.system_backups and audit_logs, and provides Safe Restore with dry-run SHA-256 verification and live vs. snapshot 29-table row diff gated behind ConfirmDialog (confirm_restore: true) before chunked FK-ordered upsert restore.",
            ],
            [
                "Self-Service Auth, Tables & Universal ConfirmDialog",
                "Session-independent /admin/forgot-password, /admin/reset-password, /admin/accept-invite, and /admin/account flows; standardized paginated AdminDataTable controls (10/25/50/100) with CSV export and bulk actions; structured Header/Footer editors; zero browser window.confirm or window.alert calls across all 19 modules (universal ConfirmDialog).",
            ],
            [
                "System Configuration, Zero-Flash Maintenance & Audit Logs",
                "Unified panels for Payment, Email, SMS, Email Security & Anti-Abuse (?tab=anti-abuse), live test_provider diagnostics, chronological audit_logs, and one-toggle Scheduled Downtime Banner and Zero-Flash Maintenance Mode (eager pre-mount settings check and same-tab/cross-tab sync preventing brief public flashes while preserving direct /admin access).",
            ],
        ],
        [1.95, 4.55],
        font_size=8.3,
    )

    # SECTION 8
    add_h1(doc, "8. DB/STORAGE MONITORING, DYNAMIC SEO, CORE WEB VITALS AND FUNNELS")
    add_h2(doc, "8.1 Unified Observability, Performance and Funnel Console (/admin/analytics)")
    add_body(
        doc,
        "Backed by GET /api/monitoring?range=7d|30d|90d, POST /api/telemetry, public.admin_get_db_storage_metrics(), public.analytics_events, and public.web_vitals_metrics, administrators inspect four real-time operational dashboards directly inside /admin/analytics:",
    )
    add_numbered_item(doc, "1.", "Supabase Database & Storage Monitoring: Live PostgreSQL 17.12 database footprint (19 MB baseline), active vs. max connections, 100% RLS coverage (41/41 tables), sortable per-table row estimates, table/index bytes, dead tuples, and autovacuum timestamps, alongside tsl-media Storage count (56 WebP files, 12.24 MB), quota progress bar, MIME breakdown, and top 10 largest objects.")
    add_numbered_item(doc, "2.", "SEO & AI Discovery Audit: Live meta title/description completeness gauges, WebP OG image coverage, live /sitemap.xml URL count (66), /robots.txt AI-bot toggle status, /llms.txt and 9-tool /api/mcp health cards, and specific actionable SEO gap checks.")
    add_numbered_item(doc, "3.", "Performance & Core Web Vitals: Consent-independent, zero-PII Real User Monitoring via native browser PerformanceObserver aggregating p50 and p75 LCP, INP, CLS, FCP, and TTFB against Google CWV thresholds (Good / Needs Improvement / Poor), device split, and per-route p75 tables.")
    add_numbered_item(doc, "4.", "SEO / AI Discovery & CTA Funnels: Consent-aware behavioral funnel tracking (respecting tsl_consent, Global Privacy Control, and Do Not Track) classifying incoming referrals and UTMs across 6 buckets (organic_search, ai_search [ChatGPT/Perplexity/Claude/Gemini/Copilot], direct, social, referral, campaign) to power both the SEO & AI Discovery Funnel and the 7-Stage CTA-to-Attendance Funnel (Page View -> CTA Click -> Form Open -> Form Submit -> Registered -> Paid -> Checked In), plus Top CTAs and Top SEO Landing Pages.")

    add_h2(doc, "8.2 Dynamic Search, Social OG and AI Discovery Endpoints")
    add_styled_table(
        doc,
        ["Endpoint / Protocol", "Live Database Specification"],
        [
            ["Dynamic /robots.txt (api/robots.ts)", "Live database-backed crawler policy governed in /admin/cms?tab=settings (robots_allow_ai_bots, robots_extra_disallow), publishing /sitemap.xml, /llms.txt, and /llms-full.txt directives and permanently disallowing /admin/ and private /api/* endpoints."],
            ["Dynamic /sitemap.xml (api/sitemap.ts)", "Indexes 66 live URLs across core routes, CMS sections, 9 advisory services, 6 TSL Academy programmes, published events, news articles, gallery albums, and 24 career openings with live lastmod timestamps."],
            ["/llms.txt & /llms-full.txt (api/llms.ts)", "Generates structured Markdown summaries and expanded catalogues covering ESG services, ICAG IFRS S1/S2 alignment, Leadership and Staff Directory (excluding private emails and auth PII), TSL Academy courses, event pricing and payment modes, and careers."],
            ["/.well-known/mcp.json, agent.json & POST /api/mcp", "Streamable-HTTP JSON-RPC 2.0 public MCP server exposing 9 live tools: get_organization_profile, list_leadership_and_staff, list_services, list_academy_programs, list_events, get_event_details, search_tsl_content, verify_certificate, and Zod-validated submit_inquiry."],
            ["/.well-known/ucp.json & /api/ucp/catalog", "Universal Commerce Protocol discovery and live structured catalogue publishing active academy courses, upcoming events, pricing/group tiers, per-event payment modes, and active checkout methods."],
            ["Edge Bot, Social Crawler & Markdown Renderer (api/render.ts)", "Serves clean Markdown on Accept: text/markdown and lightweight semantic HTML with JSON-LD (Organization, EducationalOrganization, Person for Leadership/Staff on /about, Service, Course, Event, Article, JobPosting) plus item-specific social share og:image / twitter:image falling back cleanly to brand/tsl-og-default.webp (1200x630)."],
            ["Browser WebMCP & Hybrid Search", "Feature-detected navigator.modelContext tool registration (src/lib/webmcp.ts) paired with PostgreSQL weighted full-text (ts_rank_cd) plus trigram (pg_trgm) search with escaped LIKE wildcards."],
        ],
        [2.05, 4.45],
        font_size=8.3,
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
            ["Bank Transfer / Proforma", "Payment", "0% gateway commission; automated INV-TSL-YYYY-NNNN invoice reconciled by Finance Officers.", "Active companion for corporate group bookings and sole mode on Invoice-Only events."],
            ["Arkesel", "SMS", "Expiring ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035.", "Default primary Ghana SMS gateway (free sandbox, DLR webhooks, feature-phone PIN passes)."],
            ["Hubtel SMS / mNotify", "SMS", "Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS (non-expiring prepaid credits).", "Switchable domestic Ghana SMS alternatives."],
            ["Twilio", "SMS", "~$0.3741 USD/segment outbound to Ghana (>10x local gateway cost).", "Optional fallback solely for non-Ghana international delegates."],
            ["Brevo (API v3 + SMTP Relay)", "Email", "Free: 300 emails/day (~9,000/mo); Starter from ~$9/mo; Standard ~$18/mo (unbranded).", "Default primary supporting Brevo REST API v3 and Brevo SMTP relay (smtp-relay.brevo.com:587) with .ics attachments and Custom Templates, shielded by the fail-closed anti-abuse guard."],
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
    add_h1(doc, "10. DATABASE (41 TABLES), SECURITY, WCAG 2.2 AA AND ACT 843 COMPLIANCE")
    add_body(
        doc,
        "The platform runs on 41 normalized PostgreSQL 17.12 tables across checksum-tracked idempotent migrations 001 through 012 with Row-Level Security enabled on 100% of public tables (41/41), 141 active RLS policies, 172+ indexes with zero unindexed foreign keys, 3 security_invoker = true views, 13 Realtime-published tables (11 CMS + live attendance/pass print queues), and 4 explicit Storage RLS policies protecting the tsl-media bucket (56 WebP assets, 12.24 MB). Administrative authorization never relies on client-modifiable raw_user_meta_data; all policies verify active database role and permission membership via hardened private schema helpers (private.has_permission() and private.guard_super_admin_changes()). Provider secret_config columns are revoked at the PostgreSQL column level from anon and authenticated roles; anti-abuse tables, telemetry ingestion, and system_backups remain isolated from public access.",
    )
    add_body(
        doc,
        "Frontend engineering satisfies WCAG 2.1 / 2.2 Level AA and Modern Web Guidance standards: minimum 4.5:1 body contrast, native <dialog> modals with Safari light-dismiss pointer fallbacks, :user-invalid accessible validation with synced ARIA states, container-query responsive tables, prefers-reduced-motion discipline, floating AccessibilityPanel display preferences, and a public accessibility_feedback reporting and Admin triage inbox.",
    )
    add_body(
        doc,
        "Alignment with the Ghana Data Protection Act, 2012 (Act 843) includes a persistent CookieConsent preference manager honoring Global Privacy Control (GPC) and Do Not Track and logged with UUID consent receipts to public.cookie_consents, RFC 8058 one-click email and SMS opt-out governance (/unsubscribe, public.opt_out_logs), dedicated /privacy, /cookies, and /terms routes, zero private staff email exposure in public discovery/MCP feeds, and minimal public PII on /verify/:code.",
    )

    # SECTION 11
    add_h1(doc, "11. SECTORFUSION ENTERPRISE PROFILE, DELIVERY TEAM AND LIVE PORTFOLIO")
    add_body(
        doc,
        "SectorFusion Enterprise (RGD Ghana Registration: BN555610525; GRA TIN: P0062456873) is a Ghanaian software engineering, enterprise systems, and cybersecurity firm based at Adjringanor, East Legon, Accra (with operations in Accra and Tamale and remote global delivery; Contact: +233 246 904 618 | info@sectorfusionenterprise.com | https://www.sectorfusionenterprise.com). Operating in IT and software engineering since 2013 and expanding into enterprise institutional platforms, SectorFusion Enterprise aligns every delivery with the Ghana Data Protection Act (Act 843) and WCAG 2.1/2.2 AA standards.",
    )
    add_h2(doc, "11.1 Assigned Verified Delivery Team")
    add_styled_table(
        doc,
        ["Name", "Verified Role and Credentials", "TSL Sustainability Engagement Ownership"],
        [
            ["Apiligu Asakiso", "Founder, CEO & Principal Solutions Architect (BSc CS, UDS; ISC2 CC; Meta Advanced React; 8+ yrs architecture & payments)", "Executive sponsor, overall platform architecture, payment/invoice/notification/anti-abuse design, and client governance."],
            ["Ahmed Abdul Karim", "Chief Technology Officer (BSc CS, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ yrs enterprise systems & AI/LLM)", "Serverless API layer (18 endpoints), Remote MCP/UCP endpoints, Backup/Restore, Observability/Funnels, and deployment reliability."],
            ["Hermas Songtaa Wasaal", "Chief Information Security & Cloud Officer (BSc CSE, UMaT; ex-AITI-KACE Researcher; Cisco CyberOps, AWS CP, CCNA)", "Supabase 41-table RLS audit (141 policies), fail-closed email anti-abuse hardening, secret isolation, Cloudflare WAF/HSTS, and SPF/DKIM/DMARC DNS cutover."],
            ["Fadlu Mohammed Haruna", "Senior Solutions Architect & Systems Integration Lead", "TSL Academy per-event payment flows, international thermal/PVC badge print engine, QR/PIN Check-In Kiosk, RFC 5545 calendar sync, and multi-signatory certificate verification."],
            ["Bernard Bitian Jabituk", "Creative Director & Content Strategist", "TSL ESG visual identity system, WCAG AA contrast tokens, original Accra ESG editorial direction, badge/invoice/certificate layouts, and ad slot UX."],
            ["Abdul Basid Yakubu Kpaachi", "Operations & Executive Administration Lead", "Authentic content and WebP media migration coordination, UAT scheduling, 2-hour recorded admin training, and handover docs."],
            ["Basiru Habib", "Electrical Systems & Field Infrastructure Specialist", "Optional on-site summit/workshop thermal badge printer, check-in kiosk hardware, and venue network readiness support if requested."],
        ],
        [1.45, 2.45, 2.60],
        font_size=8.3,
    )
    add_h2(doc, "11.2 Verified SectorFusion Enterprise Institutional Portfolio (sectorfusionenterprise.com/projects)")
    add_body(
        doc,
        "All ten institutional portfolio systems below (eleven published deployments, including both Ghana Highway Authority suites) are published and verified live at https://www.sectorfusionenterprise.com/projects:",
        size=9.3,
    )
    add_styled_table(
        doc,
        ["#", "Platform / Client & Live URL", "Verified Technical Scope, Scale and Institutional Relevance"],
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
        "Development executes across six structured one-week phases commencing within 3 business days of signed acceptance and receipt of Milestone 1 deposit.",
    )
    add_styled_table(
        doc,
        ["Phase", "Window", "Core Engineering Activities and Deliverables", "Milestone Gate"],
        [
            ["Phase 1", "Week 1 (Days 1–5)", "Kickoff, TSL ESG WCAG AA design tokens, 41-table Supabase PostgreSQL deployment (001–011), tsl-media WebP bucket + 4 Storage RLS policies, 8-role/25-permission RBAC triggers, Paystack KYC & Ghana SMS Sender ID checklists.", "Approved UI system, live DB & Storage baseline."],
            ["Phase 2", "Week 2 (Days 6–10)", "Zero-hardcoding 21-route public website (38 CMS sections), 11 Realtime tables including live Partners & Sponsors, zero public Admin chrome links, 5-placement Ad Engine, live WebP Admin uploaders (single + batch Gallery), and Media Reference Guard.", "Staging preview of public site, WebP & CMS."],
            ["Phase 3", "Week 3 (Days 11–15)", "Individual/group/walk-in booking (early-bird + 3+ 10% group discounts), per-event payment modes, A4 Premium Invoices (INV-TSL-YYYY-NNNN), RFC 5545 /calendar.ics & .ics attachments, 8-standard physical/thermal badge print engine, QR + 6-digit PIN Check-In Kiosk, and unlimited multi-signatory custom certificates at /verify/:code.", "End-to-end event lifecycle staging build."],
            ["Phase 4", "Week 4 (Days 16–20)", "Custom Email & SMS Template Studio (8 seeded templates), fail-closed outbound email anti-abuse architecture (disabled unverified replies, dual-mode CAPTCHA on 7 forms, Postgres rate limits, Master Kill Switch, daily cap), Paystack/Brevo/SMS adapters, Interactive Role Editor/Matrix, 29-table SHA-256 Backup & Restore Console, Act 843 cookie/RFC 8058 opt-out ledger, keep-alive Admin state & Zero-Flash Maintenance Mode.", "Installment 2: Full Staging UAT Readiness."],
            ["Phase 5", "Week 5 (Days 21–25)", "Unified /admin/analytics console (Supabase DB & Storage metrics, SEO audit, real Core Web Vitals, SEO/AI Discovery & 7-stage CTA Funnels), dynamic /robots.txt, /sitemap.xml (66 URLs), /llms.txt, 9-tool /api/mcp, UCP catalog, Edge Renderer, WebMCP, hybrid search & WCAG 2.2 AA QA.", "Signed UAT & verified QA (54/54 DB, 68/68 API)."],
            ["Phase 6", "Week 6 (Days 26–30)", "Complete 56-asset WebP media & authentic content seeding; tslsustainability.com SPF/DKIM/DMARC authentication cutover; live production verification; 2-hour recorded admin training, illustrated TSL Sustainability Platform Training Manual (SFE-TSL-2026-TM) & complete handover docs.", "Installment 3: Live Launch & Handover."],
        ],
        [0.65, 0.90, 3.45, 1.50],
        font_size=8.1,
    )

    # SECTION 13
    add_h1(doc, "13. FINANCIAL PROPOSAL, PAYMENT MILESTONES AND ANNUAL MAINTENANCE SLA")
    add_h2(doc, "13.1 Workstream Investment Breakdown")
    add_body(
        doc,
        "Binding contract currency is Ghana Cedis (GHS). Indicative USD equivalents are provided strictly for executive planning at GHS 15.00 = USD 1.00; optional USD invoicing applies the prevailing Bank of Ghana interbank mid-rate on invoice date.",
    )
    add_styled_table(
        doc,
        ["#", "Engineering Workstream", "Included Deliverables", "GHS", "Ref. USD"],
        [
            ["1", "Forensic Audit, Regulatory IA & Design System", "Live-site & external-form remediation plan, ICAG IFRS S1/S2 ESG Hub IA, WCAG 2.2 AA tokens, original Accra ESG editorial direction & print stylesheets.", "4,200.00", "280.00"],
            ["2", "Public Platform, Real-Time CMS, Partners & Sponsors, WebP Pipeline & Ad Engine", "Zero-hardcoding 21-route public site (38 CMS sections), 11 Realtime tables including live Partners & Sponsors (/admin/partners), zero public Admin chrome links, tsl-media WebP bucket (56 WebP / 12.24 MB), browser WebP uploaders, Media Reference Guard, 24 crawlable careers, galleries & 5-slot Ad Engine.", "7,350.00", "490.00"],
            ["3", "TSL Academy Commerce, Premium Invoices, International Badges, Kiosk & Multi-Signatory Certificates", "Individual/group/walk-in checkout, early-bird & 3+ 10% group discounts, per-event payment modes, A4 Premium Invoices (INV-TSL-YYYY-NNNN + print/email), RFC 5545 /calendar.ics, 8-standard thermal/PVC/A4 crop-mark badge printing, QR + 6-digit PIN Check-In Kiosk, and unlimited multi-signatory custom certificates with Digital/Manual Wet-Ink signing & /verify/:code.", "8,387.50", "559.16"],
            ["4", "Custom Email/SMS Templates, Anti-Abuse, Modular Providers, CRM & DNS Auth", "Custom Email & SMS Template Studio (8 seeded templates, merge tags, GSM-7 segment math), fail-closed outbound email anti-abuse architecture (disabled unverified replies, dual-mode CAPTCHA on 7 forms, Postgres rate limits, Master Kill Switch, daily cap, audit logs), RFC 8058 opt-out, 5 payment adapters, 4 SMS gateways, 3 email providers, CRM & SPF/DKIM/DMARC fix.", "6,100.00", "406.67"],
            ["5", "Admin Console (19 Modules), 41-Table DB, Interactive RBAC, Backup/Restore & Compliance", "41-table PostgreSQL 17.12 schema (100% RLS, 141 policies, 172 indexes), 8-role/25-permission Interactive Role Editor, Batch Assignment, atomic Permission Matrix & last-super-admin triggers, official TSL Admin logo + decoupled sidebar scroll, 29-table SHA-256 Backup & Restore Console, Act 843 cookie/opt-out ledger, AccessibilityPanel, universal ConfirmDialog & Maintenance Mode.", "5,350.00", "356.67"],
            ["6", "DB/Storage Monitoring, Dynamic SEO, MCP, Core Web Vitals & CTA/SEO Funnels", "Live /admin/analytics console (Postgres 17.12 & tsl-media Storage metrics, live SEO completeness, real p50/p75 Core Web Vitals, 6-source SEO/AI Discovery Funnel & 7-stage CTA-to-Attendance Funnel), dynamic /robots.txt, /sitemap.xml (66 URLs), /llms.txt, 9-tool /api/mcp, UCP catalog, Edge Renderer, WebMCP & hybrid search.", "3,200.00", "213.33"],
            ["7", "QA, Content Migration, Cutover & Illustrated Training Manual", "Cross-browser/mobile WCAG 2.2 AA & Lighthouse verification, automated DB (54/54) & API (68/68) verification, single-page print & zero-flash maintenance QA, authentic content/media seeding, production launch, 2-hour recorded training & illustrated TSL Sustainability Platform Training Manual (SFE-TSL-2026-TM).", "2,500.00", "166.67"],
            ["", "TOTAL DEVELOPMENT INVESTMENT", "Complete Turnkey Platform Redevelopment (Ref: SFE-TSL-2026-001)", "37,087.50", "2,472.50"],
        ],
        [0.30, 1.70, 2.75, 0.90, 0.85],
        total_row_indices=[7],
        right_align_cols=[3, 4],
        font_size=8.0,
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
                "Installment 2 — Staging & UAT Delivery",
                "33.33%",
                "12,362.50",
                "Full Staging Platform & Admin Console UAT handover (End of Week 4 / Phase 4).",
                "Due within 7 business days of invoice date. Maximum permitted delay: 10 calendar days past due date.",
            ],
            [
                "Installment 3 — Production Cutover & Handover",
                "33.33%",
                "12,362.50",
                "Live cutover on tslsustainability.com, DNS auth, staff training & Training Manual handover (End of Week 6 / Phase 6).",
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

    add_h2(doc, "13.3 Optional Annual Maintenance and Support SLA (Post-Warranty)")
    add_body(
        doc,
        "A 30-calendar-day post-launch engineering warranty is included at no extra cost. Following the warranty period, SectorFusion Enterprise offers one unified annual maintenance and support plan:",
    )
    add_styled_table(
        doc,
        ["Service Plan", "Annual Fee (GHS)", "Included Support, Security, Observability and Operational Coverage"],
        [
            [
                "Annual Maintenance and Support SLA",
                "4,800.00 / year",
                "Up to 25 routine CMS, event, template, or media updates per month; 2-business-day standard defect resolution SLA and same-day critical response during flagship TSL workshops and summits; monthly dependency, security, and Supabase PostgreSQL RLS/index health maintenance; Cloudflare, SSL, SPF/DKIM/DMARC, and outbound email anti-abuse monitoring; quarterly Backup & Restore integrity verification and Supabase DB & Storage capacity review; payment, SMS, and email gateway API version maintenance; quarterly SEO, Core Web Vitals, Search Console, and AI-discoverability (MCP/LLMs) audit; up to 2 minor badge, invoice, or certificate template enhancements per year; 24-hour priority email/WhatsApp support; and bi-annual executive review call.",
            ],
        ],
        [1.55, 1.15, 3.80],
        right_align_cols=[1],
        font_size=8.4,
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
            ["Commercial Media & Legal Review", "On-site event photography/videography, paid stock licenses, original editorial authoring beyond site migration, and independent legal counsel review of Act 843 Privacy/Cookie/Terms templates.", "Client-supplied assets and legal counsel."],
            ["Phase 2 / Future Expansions", "Native iOS/Android mobile apps, external ERP/accounting synchronization, or separate platforms for sister BlueRock Holdings subsidiaries.", "Available under separate Change Request or Phase 2 proposal."],
        ],
        [1.55, 3.15, 1.80],
        font_size=8.2,
    )

    # SECTION 15
    add_h1(doc, "15. ASSUMPTIONS, COMMERCIAL TERMS AND PROPOSAL ACCEPTANCE")
    add_h2(doc, "15.1 Operational Assumptions")
    add_numbered_item(doc, "1.", "TSL Sustainability Ltd provides high-resolution brand assets (TSL Sustainability, TSL Academy, ISSB Training Partner, and verified partner logos), approved leadership biographies, transparent signatory signatures (where digital certificate signing is desired), and active cohort calendars within 5 business days of kickoff.")
    add_numbered_item(doc, "2.", "Client supplies @tslsustainability.com SMTP credentials and sandbox/live gateway API keys (plus optional Cloudflare Turnstile keys if desired) by Week 3, and Name.com/Cloudflare DNS access prior to Week 6 production cutover.")
    add_numbered_item(doc, "3.", "Client completes UI/UX and staging sign-off reviews within 48 business hours (one consolidated revision round per milestone) to protect the 6-week launch schedule.")
    add_numbered_item(doc, "4.", "Phase 1 content is published in English; database schema and frontend structures remain clean for future localization if required.")

    add_h2(doc, "15.2 Contractual Terms and Governance")
    add_body(
        doc,
        "Intellectual Property: Upon cleared receipt of Installment 3 final payment (GHS 12,362.50), 100% of custom source code, PostgreSQL schemas, migration scripts, design tokens, invoice/badge/certificate/notification templates, the Training Manual (SFE-TSL-2026-TM), and documentation transfer unconditionally to TSL Sustainability Ltd. SectorFusion Enterprise retains the right to reference the completed platform in its portfolio unless excluded in writing.",
    )
    add_body(
        doc,
        "Confidentiality, Warranty and Change Control: All attendee records, financial transactions, invoice records, provider credentials, anti-abuse logs, backup snapshots, and unpublished regulatory advisory materials remain strictly confidential. SectorFusion Enterprise provides a 30-calendar-day post-launch defect warranty covering delivered engineering code (excluding third-party outages or client-introduced edits). Material scope expansions require a written Change Request approved prior to work. Milestone payments are non-refundable once the corresponding engineering phase is delivered.",
    )
    add_body(
        doc,
        "Governing Law: This proposal and any ensuing contract are governed by the laws of the Republic of Ghana. Disputes shall be resolved first through executive negotiation and thereafter by arbitration under the Ghana Arbitration Centre rules.",
    )

    add_h2(doc, "15.3 Formal Proposal Acceptance")
    add_body(
        doc,
        "By signing below, both parties confirm agreement to the technical requirements (SFE-TSL-2026-001-TRD), scope of work, 6-week timeline, out-of-scope boundaries, uniform three-installment payment schedule (GHS 12,362.50 x 3) with maximum delay governance clauses (Section 13.2), and total development investment of GHS 37,087.50 specified in this proposal (Ref: SFE-TSL-2026-001).",
    )
    add_styled_table(
        doc,
        ["Signatory Field", "SectorFusion Enterprise", "TSL Sustainability Ltd"],
        [
            ["Authorized Representative", "APILIGU ASAKISO", "DR.-ING. SHELTER LOTSU"],
            ["Title", "Chief Executive Officer", "Founder and Chief Executive Officer"],
            ["Registration / Domain", "REG: BN555610525  |  GRA TIN: P0062456873", "tslsustainability.com  |  Accra, Ghana"],
            ["Signature", "\n___________________________________", "\n___________________________________"],
            ["Date", "13 December 2026", "___________________________________"],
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

"""
Generate the formal executive DOCX Technical & Financial Proposal for TSL Sustainability
and TSL Academy (Ref: SFE-TSL-2026-001).

Styling Architecture:
- Modeled on SectorFusion Enterprise's TAHAT Global OOXML baseline (SFE-THT-2026-001-R2):
  US Letter (8.5" x 11.0"), 1.0" margins, Calibri 10pt body (#1F2937), horizontal-only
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


def set_cell_margins(cell, top=90, bottom=90, left=130, right=130):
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
    r.font.size = Pt(12)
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
    set_cell_margins(cell, top=110, bottom=110, left=160, right=140)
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
    rb.font.size = Pt(9.5)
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
    font_size=9.0,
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
        set_cell_margins(cell, top=95, bottom=95, left=110, right=110)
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
            set_cell_margins(cell, top=80, bottom=80, left=110, right=110)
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
    doc.core_properties.title = "Technical and Financial Proposal — TSL Sustainability and TSL Academy (SFE-TSL-2026-001)"
    doc.core_properties.author = "SectorFusion Enterprise"
    doc.core_properties.subject = "Enterprise Platform Redevelopment Proposal for TSL Sustainability Ltd and TSL Academy"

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
    r0 = p0.add_run("Confidential — Ref: SFE-TSL-2026-001  |  TSL Sustainability Ltd and TSL Academy")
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
    p_tag.paragraph_format.space_after = Pt(14)
    r_tag = p_tag.add_run(
        "Enterprise Software  |  Cloud Systems  |  Cybersecurity  |  Accra, Ghana (REG: BN555610525)"
    )
    r_tag.font.name = "Calibri"
    r_tag.font.size = Pt(9.5)
    r_tag.font.color.rgb = RGB_SFE_NAVY

    p_title = doc.add_paragraph()
    p_title.paragraph_format.space_before = Pt(4)
    p_title.paragraph_format.space_after = Pt(6)
    r_t1 = p_title.add_run("TECHNICAL AND FINANCIAL PROPOSAL\n")
    r_t1.font.name = "Calibri"
    r_t1.font.size = Pt(22)
    r_t1.font.bold = True
    r_t1.font.color.rgb = RGB_PRIMARY
    r_t2 = p_title.add_run("AND REQUIREMENTS SPECIFICATION")
    r_t2.font.name = "Calibri"
    r_t2.font.size = Pt(20)
    r_t2.font.bold = True
    r_t2.font.color.rgb = RGB_FOREST

    p_sub = doc.add_paragraph()
    p_sub.paragraph_format.space_before = Pt(0)
    p_sub.paragraph_format.space_after = Pt(14)
    r_sub = p_sub.add_run(
        "100% Real-Time CMS Platform  |  TSL Academy Event Commerce, QR Check-In & Certificates  |  2026 MCP & AI-Discoverable Architecture"
    )
    r_sub.font.name = "Calibri"
    r_sub.font.size = Pt(10.5)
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

    doc.add_paragraph().paragraph_format.space_after = Pt(6)

    meta_rows = [
        ["Document Reference", "SFE-TSL-2026-001 (Version 1.0 — Formal Technical and Financial Proposal)"],
        ["Companion Technical Baseline", "SFE-TSL-2026-001-TRD (Website Audit and Technical Requirements Document)"],
        ["Issue Date & Validity", "12 December 2026  |  Valid for 30 Calendar Days (through 11 January 2027)"],
        ["Prepared For", "TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder & CEO"],
        ["Prepared By", "SectorFusion Enterprise — Apiligu Asakiso, Chief Executive Officer (TIN: P0062456873)"],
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
        font_size=9.2,
    )

    doc.add_page_break()


def build_toc_page(doc):
    add_h1(doc, "TABLE OF CONTENTS")
    toc_rows = [
        ["1.", "Executive Summary and Strategic Mandate"],
        ["2.", "Ghana Industry and Regulatory Context (ICAG IFRS S1/S2 Roadmap & ISSA 5000)"],
        ["3.", "Forensic Audit of tslsustainability.com, External Registration & DNS Posture"],
        ["4.", "Target Architecture, 100% Real-Time CMS and Public Platform Specification"],
        ["5.", "End-to-End TSL Academy, Event Commerce, QR Operations & Ad Campaign Engine"],
        ["6.", "Enterprise Admin Dashboard, RBAC, Data Tables & System Configuration Center"],
        ["7.", "2026 Technical SEO, MCP-Ready and AI-Discoverable Architecture"],
        ["8.", "Configurable Payment, SMS and Email Providers (with DNS Remediation Plan)"],
        ["9.", "Database Architecture, Security, WCAG 2.1/2.2 AA and Act 843 Compliance"],
        ["10.", "SectorFusion Enterprise Profile, Verified Delivery Team and Case Studies"],
        ["11.", "Phased 6-Week Implementation Schedule and Acceptance Gates"],
        ["12.", "Financial Proposal, Payment Milestones, Tax Clause and Annual Maintenance"],
        ["13.", "Explicit Out-of-Scope and Client-Supplied Responsibilities Matrix"],
        ["14.", "Assumptions, Commercial Terms, Intellectual Property and Proposal Acceptance"],
    ]
    add_styled_table(
        doc,
        ["Section", "Title"],
        toc_rows,
        [0.85, 5.65],
        header_hex=HEX_FOREST,
        font_size=9.5,
    )
    add_callout(
        doc,
        "Group Engineering Continuity",
        "SectorFusion Enterprise previously architected and proposed digital platforms across the BlueRock Holdings BRH group—including BlueRock Holdings BRH (SFE-BRH-2026-001), SLB Consulting Limited (SFE-SLB-2026-002-R5), and TAHAT Global Ltd (SFE-THT-2026-001-R2). This proposal extends our proven enterprise architecture to address TSL Sustainability's ESG advisory mandate and TSL Academy's paid executive training lifecycle.",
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
        "SectorFusion Enterprise submits this formal Technical and Financial Proposal to redevelop the digital platform of TSL Sustainability Ltd and its executive capacity-building arm, TSL Academy (https://tslsustainability.com). Following a direct forensic audit of the live website, external workshop registration portal (preregistration.online/1128), December 2026 campaign emails, and authoritative DNS records on Name.com, this proposal defines an authoritative, self-managed institutional platform ready for Ghana's mandatory 2027–2028 sustainability reporting cycle.",
    )
    add_body(
        doc,
        "The redeveloped platform consolidates four interdependent systems under one unified PostgreSQL and serverless architecture:",
    )
    add_numbered_item(
        doc,
        "1.1",
        "100% Real-Time CMS Public Website: Every page section, navigation menu, footer link, service, ESG guide, academy programme, event, gallery album, news memo, and all 24 crawlable career listings are managed dynamically in PostgreSQL with Supabase Realtime live propagation—eliminating code dependencies and broken static templates.",
    )
    add_numbered_item(
        doc,
        "1.2",
        "End-to-End TSL Academy and Event Commerce Pipeline: Adapts our TAHAT Global conversion architecture into a five-placement real-time Advertising and Campaign Engine wired directly to individual and corporate group registration (supporting early-bird rates and automatic 3+ delegate 10% group discounts), configurable online payment checkout, automated Email and SMS alerts, QR tickets, print-ready physical name badge and lanyard sheets, camera QR attendance check-in, verifiable digital certificates (/verify/:code), and opt-in CRM follow-up campaigns.",
    )
    add_numbered_item(
        doc,
        "1.3",
        "Enterprise Admin Console and System Configuration Center: Role-based administration across 6 operational roles featuring standardized enterprise data tables (pagination, range controls, multi-field filters, sorting, CSV export), immutable audit logging, one-click Maintenance and Scheduled Downtime controls, and server-isolated test/switch configuration for Payment, SMS, and Email providers.",
    )
    add_numbered_item(
        doc,
        "1.4",
        "2026 Technical SEO, MCP-Ready and AI-Discoverable Layer: Dynamic /sitemap.xml, /llms.txt, /llms-full.txt, /.well-known/mcp.json, /.well-known/agent.json, /.well-known/ucp.json, a public Streamable-HTTP Remote MCP server (/api/mcp), Edge Bot and Markdown Rendering (AEO/GEO), browser WebMCP registration, and PostgreSQL hybrid full-text plus trigram search.",
    )

    add_styled_table(
        doc,
        ["Architectural Layer", "Selected Technologies and Commercial Summary"],
        [
            ["Frontend & UI Standards", "React 19  |  TypeScript 5.9 (Strict)  |  Vite 6  |  Tailwind CSS v4  |  WCAG 2.1/2.2 AA  |  Modern Web Guidance"],
            ["Database & Real-Time", "Supabase PostgreSQL 17 (26 Tables, 108 RLS Policies, 117 Indexes, 10 Realtime Tables, Hybrid FTS + pg_trgm)"],
            ["Serverless & AI Layer", "TypeScript Edge/Serverless APIs (Payments, Email/SMS, Sitemap, LLMs, Remote MCP, UCP, AEO/GEO Renderer)"],
            ["Commercial Baseline", "GHS 34,500.00  |  6-Week Phased Schedule  |  40% / 30% / 30% Milestones  |  30-Day Post-Launch Warranty"],
        ],
        [1.85, 4.65],
        font_size=9.0,
    )

    # SECTION 2
    add_h1(doc, "2. GHANA INDUSTRY AND REGULATORY CONTEXT")
    add_body(
        doc,
        "Under the Companies Act, 2019 (Act 992) and the Institute of Chartered Accountants, Ghana Act, 2020 (Act 1058), ICAG formally approved Ghana's phased adoption roadmap for the International Sustainability Standards Board (ISSB) standards—IFRS S1 (General Requirements for Disclosure of Sustainability-related Financial Information) and IFRS S2 (Climate-related Disclosures). Both standards structure corporate disclosures across four core pillars: Governance, Strategy, Risk Management, and Metrics and Targets.",
    )
    add_styled_table(
        doc,
        ["ICAG Adoption Phase", "Effective Date", "Covered Entities in Ghana", "Statutory Reporting & Assurance Rules"],
        [
            [
                "Phase 1: Voluntary Adoption",
                "1 Jan 2024 – 2026",
                "Early-adopting companies and financial institutions",
                "Voluntary adoption aligned with ISSB global effective date and Bank of Ghana climate risk directives.",
            ],
            [
                "Phase 2 (Group 1): Mandatory SPIEs",
                "1 January 2027",
                "GSE-listed firms, regulated banks, insurers, corporate trustees, pension schemes, public limited companies, mining, upstream oil & gas, refineries, cement, auto manufacturing, non-renewable power",
                "Mandatory Annual Report inclusion placed after the Directors' Report and before the Independent Auditor's Report; signed by two directors and the Chief Sustainability Officer (or designated executive).",
            ],
            [
                "Phase 2/3 (Group 2): Mandatory OMAs",
                "1 January 2028",
                "Remaining companies incorporated under Act 992 outside statutory exemptions",
                "Broad corporate preparer compliance across Ghana's private sector using IFRS S1/S2 transition reliefs where applicable.",
            ],
            [
                "GHG & Independent Assurance (ISSA 5000)",
                "Voluntary Year 1; Mandatory Year 2+",
                "All adopting entities under ICAG guidelines",
                "GHG Protocol Scope 1 (direct) and Scope 2 (purchased electricity/energy) inventories required under IFRS S2; external assurance under ISSA 5000 progresses from limited to reasonable assurance via ICAG-licensed practitioners.",
            ],
        ],
        [1.3, 1.0, 2.05, 2.15],
        font_size=8.6,
    )
    add_body(
        doc,
        "As an ISSB Training Partner convening regional stakeholders through the Africa Global ESG and Sustainability Reporting Summit and executing intensive preparer cohorts (including the 16–17 December 2026 IFRS S1 and S2 Sustainability Reporting for Preparers Workshop at GHS 7,500 regular / GHS 5,000 seasonal / GHS 4,500 group rate for 3+ delegates), TSL Sustainability requires institutional digital infrastructure capable of converting rising regulatory demand directly into enrolled cohorts and advisory mandates.",
    )

    # SECTION 3
    add_h1(doc, "3. FORENSIC AUDIT OF EXISTING PLATFORM, REGISTRATION AND DNS")
    add_body(
        doc,
        "On 12 December 2026, SectorFusion Enterprise performed a direct browser, source-code, performance, and DNS inspection of https://tslsustainability.com, https://preregistration.online/1128, and live December 2026 TSL Academy email broadcasts. The audit documented severe technical, editorial, conversion, and deliverability failures requiring ground-up redevelopment rather than incremental patching.",
    )
    add_styled_table(
        doc,
        ["Audit Dimension", "Verified Live Defect (12 December 2026)", "Target Platform Resolution"],
        [
            [
                "Platform & Caching",
                "Apache/PHP CodeIgniter running unmodified Renovix template; Cache-Control: no-store breaks browser bfcache; unused DataTables, pdfmake, and JSZip loaded.",
                "React 19 + Vite 6 + TypeScript 5.9 + Supabase PostgreSQL 17 with edge CDN caching and route code splitting.",
            ],
            [
                "SEO & Language",
                "<html lang=\"zxx\"> on every page; identical <title>TSL - Welcome</title>; blank meta descriptions; 404 on /robots.txt, /sitemap.xml, /llms.txt; Desktop Lighthouse SEO 60/100.",
                "<html lang=\"en\">, unique per-route metadata, 6 JSON-LD schema types, dynamic /sitemap.xml, /llms.txt, MCP, and AEO/GEO Edge Renderer.",
            ],
            [
                "Template Contact Leakage",
                "Top header on every page links to Renovix placeholders mailto:info@renovix.biz and tel:+14888444999; /home body contains typo mailto:info@tslsustainability.co.",
                "Single-source site_settings table syncing verified Accra contacts (+233 (0) 535 065 476, +233 (0) 555 551 917, info@tslsustainability.com, u.abiba@tslsustainability.com).",
            ],
            [
                "Broken Services & Navigation",
                "8 of 8 /services cards link to non-existent Renovix .html pages (HTTP 404). Relative href links 404 on /blog/*; all 10 nav items marked active; malformed footer HTML hides 5 links.",
                "9 complete service detail pages (/services/:slug), clean root-relative routing, semantic navigation landmarks, and verified footer columns.",
            ],
            [
                "Events Timeout & Payment 404",
                "/events exceeded 36 seconds load time (navigation timeout) loading 43+ unoptimized JPGs including a 21.7MP (3854x5628) poster; style.css sets height: 200%; /payment returns HTTP 404.",
                "Sub-2.5s LCP events hub with lazy-loaded responsive images and integrated multi-provider checkout + bank transfer proforma workflow.",
            ],
            [
                "Blank /esg & Broken /register",
                "/esg has zero body content below the hero. /register displays https://via.placeholder.com/1500x500, broken Visa graphic, and colliding expired 2025/2026 event details.",
                "Authoritative /esg Knowledge Hub (ICAG 2027/2028 roadmap, Scope 1/2 GHG, ISSA 5000) and unified event registration per active cohort.",
            ],
            [
                "External Form (preregistration.online/1128)",
                "Smarttag Systems form traps copy/contacts inside one JPEG, omits venue/times/agenda, uses broken phone type=\"number\" min=\"10\" (blocks +233), disables email checks via noValidate, clips Submit button, and lacks payment/group tiers.",
                "Native TSL Academy booking with accessible tel/email validation, individual & group rosters, early-bird/group discounts, online payment, QR passes, and badge/certificate pipeline.",
            ],
            [
                "Email Auth & Name.com DNS",
                "Campaign emails sent from SMARTTAG SYSTEMS <contact@10440301.brevosend.com>. Live DNS (Name.com) shows SPF lacks Brevo/Resend, no Brevo/Resend DKIM, and DMARC p=none lacks rua reporting.",
                "Full SPF/DKIM/DMARC remediation on tslsustainability.com so all confirmations and campaigns send cleanly from @tslsustainability.com.",
            ],
            [
                "Careers, Console Errors & Mobile Contrast",
                "24 roles hidden in JS <select> (uncrawlable); JS console errors on /blog, /careers, /request; Desktop Lighthouse Accessibility 88/100; mobile hero clips text; #FF6D00 (2.82:1) & black-on-teal (3.0:1) fail WCAG AA.",
                "24 crawlable career listings with JobPosting JSON-LD; zero console errors; WCAG 2.1/2.2 AA contrast tokens (>=4.5:1) verified across 375px–1920px.",
            ],
        ],
        [1.35, 2.75, 2.40],
        font_size=8.4,
    )

    # SECTION 4
    add_h1(doc, "4. TARGET ARCHITECTURE, REAL-TIME CMS AND PUBLIC PLATFORM")
    add_body(
        doc,
        "Every public route reads directly from Supabase PostgreSQL (site_settings, cms_sections, and domain tables) with zero hardcoded copy. Ten public CMS tables publish to Supabase Realtime so updates saved in the Admin Console propagate immediately to active visitors without redeployment or manual browser refresh.",
    )
    add_styled_table(
        doc,
        ["Public Module / Route", "Functional Scope and Authentic TSL Content Coverage"],
        [
            ["Home (/)", "Real-time CMS hero, active interactive ad placements, flagship December 2026 IFRS S1/S2 workshop spotlight, TSL Academy overview, 9 advisory services showcase, 1st Africa Global ESG Summit highlights, and latest insights."],
            ["About & Leadership (/about)", "Firm profile, BlueRock Holdings group affiliation, verified 4-member team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama), institutional partners, and sponsors."],
            ["Advisory Services (/services, /:slug)", "9 dedicated service pages: ESG Strategy Crafting, IFRS S1 & S2 Reporting, Scope 1 & 2 GHG Accounting, Limited Assurance & ISSA 5000 Readiness, Stakeholder Governance, Supply Chain Sustainability, ESG Metrics, Green Finance Counsel, and Corporate Training."],
            ["ESG Knowledge Hub (/esg)", "Authoritative guidance across Environmental, Social, and Governance pillars, ICAG Ghana IFRS S1/S2 2027/2028 mandatory compliance matrix, Scope 1/2 GHG boundaries, and ISSA 5000 assurance checklists."],
            ["TSL Academy (/academy, /:slug)", "Prominent ISSB Training Partner positioning; In-Person, Virtual, and Hybrid programme catalogue across 6 structured courses with curricula, learning outcomes, faculty metadata, technical memos, and cohort registration."],
            ["Events & Galleries (/events, /gallery)", "Fast lazy-loaded directory for upcoming workshops (Dec 2026 IFRS S1/S2 Intensive, Jan 2027 Scope 1/2 Virtual Clinic) and completed flagships (March 2026 Roundtable, Sept 2025 Summit) plus tagged photo albums with native <dialog> lightbox."],
            ["Insights, Careers & Contact", "Editorial articles and summit media (YouTube 95aEOvN9smM); all 24 authentic Accra Hybrid career openings indexed with JobPosting JSON-LD; structured advisory/RFP/sponsorship contact desk and public /verify/:code certificate portal."],
        ],
        [1.95, 4.55],
        font_size=8.8,
    )

    # SECTION 5
    add_h1(doc, "5. END-TO-END TSL ACADEMY, EVENT COMMERCE AND AD ENGINE")
    add_body(
        doc,
        "Extending the commercial training enrolment and inquiry architecture developed for TAHAT Global (SFE-THT-2026-001-R2), the TSL platform automates the complete executive event lifecycle from urgent campaign promotion through verifiable certificate issuance and repeat participant marketing:",
    )
    add_numbered_item(
        doc,
        "5.1",
        "Interactive Real-Time Advertising and Campaign Engine (ad_campaigns): Purpose-built for high-urgency 8–9 day workshop campaigns. Marketing officers manage five non-intrusive placements (announcement_bar, hero_spotlight, slide_in_card, modal_offer, inline_banner) with theme variants (emerald, gold, slate, urgent), countdown timers, page targeting, active windows, direct registration/callback CTAs, and impression/click tracking via the track_ad_event RPC.",
    )
    add_numbered_item(
        doc,
        "5.2",
        "Dynamic Individual and Corporate Group Registration: Atomic PostgreSQL booking (create_event_registration) locks event seat capacity, enforces accessible Ghanaian telephone (+233) and email validation, supports single and multi-delegate corporate group rosters, automatically computes active early-bird offers (e.g., GHS 5,000 vs. GHS 7,500 regular) and 3+ participant 10% group discounts (GHS 4,500 each), and generates unique attendee QR tokens.",
    )
    add_numbered_item(
        doc,
        "5.3",
        "Multi-Provider Online Payment Checkout and Proforma Invoicing: Routes online payments through the configured active gateway (Paystack, Hubtel, Flutterwave, or Stripe) with mandatory server-side webhook verification, alongside an automated Bank Transfer / Corporate Proforma Invoice flow reconciled by Finance Officers.",
    )
    add_numbered_item(
        doc,
        "5.4",
        "Automated Multi-Channel Confirmations: Immediately triggers branded HTML confirmation emails from @tslsustainability.com and Ghanaian SMS confirmations containing registration codes, payment receipts, venue/virtual instructions, and digital QR passes.",
    )
    add_numbered_item(
        doc,
        "5.5",
        "Physical Name Badge and Lanyard Print Sheets (badge_templates): Configurable badge designer (default 90mm x 125mm portrait/landscape) incorporating TSL Academy and partner logos, role ribbons, organization labels, and embedded QR check-in codes—exported as print-ready sheets directly matched to TSL's conference lanyards.",
    )
    add_numbered_item(
        doc,
        "5.6",
        "Camera QR Code Attendance Check-In (attendance_logs): Browser-camera QR scanning (html5-qrcode) and instant attendee lookup inside the Admin Console recording multi-day and multi-session attendance logs with operator timestamps.",
    )
    add_numbered_item(
        doc,
        "5.7",
        "Configurable Certificate Designer and Public Verification Portal (certificate_templates, issued_certificates): Designs landscape/portrait certificates with custom borders, ISSB Training Partner and co-host logos, executive signatories, and QR verification links. Public verification at /verify/:code validates authenticity in real time without exposing private contact fields.",
    )
    add_numbered_item(
        doc,
        "5.8",
        "Former-Participant CRM and Opt-In Marketing Engine (contacts, marketing_campaigns, campaign_deliveries): Consolidates past workshop delegates, advisory inquiries, and subscribers into filterable cohorts for targeted Email and SMS promotions strictly honouring Ghana DPA email_opt_in and sms_opt_in preferences.",
    )

    # SECTION 6
    add_h1(doc, "6. ENTERPRISE ADMIN DASHBOARD, RBAC AND CONFIGURATION CENTER")
    add_body(
        doc,
        "The protected Admin Console (/admin) enforces server-verified JWT authentication and 6-role RBAC (super_admin, content_manager, event_coordinator, finance_officer, marketing_officer, member). Every administrative listing implements one standardized Enterprise Data Table pattern featuring configurable pagination (10 / 25 / 50 / 100 rows), visible range counts, multi-field filtering, column sorting, debounced search, tabular numeric formatting, and filtered CSV export.",
    )
    add_styled_table(
        doc,
        ["Admin Capability", "Operational Scope and Governance Controls"],
        [
            ["Modular System Configuration Center", "Unified control panels for Payment, SMS, and Email providers supporting Active/Inactive toggles, Default Primary switching, Sandbox/Live mode, server-side secret isolation, and one-click live Test Provider diagnostics."],
            ["Real-Time CMS & Media Manager", "Edit all public page sections, navigation, footer, services, ESG guides, academy programmes, events, news, gallery albums, and career openings with immediate Realtime propagation."],
            ["Event Desk, Finance & Credentials", "Manage attendee rosters, verify corporate bank transfers, export badge print sheets, run live QR check-in sessions, bulk-issue certificates, and revoke credentials if required."],
            ["Audit Logs & Maintenance Mode", "Chronological audit_logs capturing every admin mutation, plus one-toggle Scheduled Downtime Banner and Full Maintenance Mode shielding public routes while preserving admin console access."],
        ],
        [2.05, 4.45],
        font_size=8.8,
    )

    # SECTION 7
    add_h1(doc, "7. 2026 TECHNICAL SEO, MCP-READY AND AI-DISCOVERABLE ARCHITECTURE")
    add_body(
        doc,
        "Beyond fixing legacy search defects, the platform implements 2026 machine-readability standards so enterprise decision-makers and AI assistants (ChatGPT Search, Perplexity, Claude, Gemini) accurately cite TSL Sustainability's services, ICAG IFRS S1/S2 programmes, upcoming event pricing, and certificate authenticity.",
    )
    add_styled_table(
        doc,
        ["Endpoint / Protocol", "Specification and Live Supabase Integration"],
        [
            ["/sitemap.xml & /robots.txt", "Dynamically generated XML sitemap indexing all published services, academy courses, events, articles, albums, and 24 career openings with live lastmod metadata."],
            ["/llms.txt & /llms-full.txt", "Structured text/markdown summaries and complete catalogues of TSL Sustainability, TSL Academy courses, active pricing tiers, and API discovery links."],
            ["/.well-known/mcp.json, agent.json & POST /api/mcp", "Public Remote MCP Server (JSON-RPC 2.0 over Streamable HTTP) exposing live tools: get_organization_profile, list_services, list_academy_programs, list_events, get_event_details, search_tsl_content, verify_certificate, and Zod-validated submit_inquiry."],
            ["/.well-known/ucp.json & /api/ucp/catalog", "Universal Commerce Protocol discovery and live structured catalogue publishing active academy cohorts, early-bird/group pricing rules, and supported payment methods."],
            ["Edge Bot & Markdown Renderer (/api/render)", "Serves clean Markdown on Accept: text/markdown requests and lightweight semantic HTML with JSON-LD (Organization, EducationalOrganization, Course, Event, Article, JobPosting) to search and social crawlers."],
            ["WebMCP & PostgreSQL Hybrid Search", "Browser-side navigator.modelContext tool registration with graceful fallback, paired with PostgreSQL weighted full-text (ts_rank_cd) + trigram (pg_trgm) search across all public collections."],
        ],
        [2.15, 4.35],
        font_size=8.7,
    )

    # SECTION 8
    add_h1(doc, "8. CONFIGURABLE PROVIDERS AND DNS DELIVERABILITY REMEDIATION")
    add_body(
        doc,
        "All third-party payment, SMS, and email providers are integrated behind modular server-side adapters so TSL Sustainability retains vendor independence. Client-owned accounts and usage commissions remain directly under TSL's control.",
    )
    add_styled_table(
        doc,
        ["Provider", "Category", "Verified Rate Baseline (Client Out-of-Scope)", "Integration Role"],
        [
            ["Paystack Ghana", "Payment", "1.95% flat (MTN/Telecel/AT MoMo + Cards); GHS 0 monthly; T+1 settlement; GHS 1 MoMo / GHS 8 Bank payout.", "Default primary online checkout (HMAC-SHA512 webhooks)."],
            ["Hubtel Ghana", "Payment", "~1.95% standard (1.5%–2.0% by tier); Bank of Ghana Enhanced PSP; supports GHQR and USSD.", "Configurable Ghanaian alternative."],
            ["Flutterwave Ghana", "Payment", "MoMo ~1.85%–2.0% (Telecel up to 2.2%); Local Cards ~2.3%–2.6%; Intl Cards 4.8%; 1.5% MoMo / GHS 10 Bank payout.", "Pan-African multi-currency summit option."],
            ["Stripe", "Payment", "US standard 2.9% + $0.30 (+1.5% intl + FX); Ghana is on Extended Network (no direct Ghana accounts).", "Optional adapter for foreign USD/EUR subsidiary only."],
            ["Bank Transfer / Proforma", "Payment", "0% gateway commission; automated invoice code with Finance Officer approval.", "Active companion for large corporate group bookings."],
            ["Arkesel", "SMS", "Expiring ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035.", "Default primary Ghana SMS gateway (free sandbox, DLR webhooks)."],
            ["Hubtel SMS / mNotify", "SMS", "Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS (non-expiring prepaid credits).", "Switchable domestic Ghana SMS alternatives."],
            ["Twilio", "SMS", "~$0.3741 USD/segment outbound to Ghana (>10x local gateway cost).", "Optional fallback solely for non-Ghana international delegates."],
            ["Brevo", "Email", "Free: 300 emails/day (~9,000/mo); Starter from ~$9/mo; Standard ~$18/mo (unbranded).", "Default primary (aligns with existing TSL account; API + SMTP)."],
            ["Resend / Custom SMTP", "Email", "Resend: Free 3,000/mo (100/day), Pro $20/mo (50k/mo); Custom SMTP: existing hosted mail.", "Switchable transactional API or domain SMTP failover."],
        ],
        [1.35, 0.72, 2.58, 1.85],
        font_size=8.3,
    )
    add_callout(
        doc,
        "Mandatory Email DNS Authentication Remediation (tslsustainability.com)",
        "Live DNS inspection on Name.com confirmed that tslsustainability.com currently lacks Brevo/Resend SPF authorization, lacks Brevo/Resend DKIM selectors, and publishes DMARC as p=none without an aggregate reporting address—causing December 2026 Brevo broadcasts to fall back to SMARTTAG SYSTEMS <contact@10440301.brevosend.com>. During deployment, SectorFusion Enterprise will merge Brevo/Resend DNS records cleanly within RFC 7208 SPF lookup limits, publish 2048-bit DKIM keys, enable DMARC aggregate reporting (rua=mailto:dmarc@tslsustainability.com), preserve existing MX and Google Search Console verification records, and establish a staged progression to p=quarantine and p=reject compliant with Google and Yahoo 2024+ sender rules.",
    )

    # SECTION 9
    add_h1(doc, "9. DATABASE, SECURITY, ACCESSIBILITY AND COMPLIANCE")
    add_body(
        doc,
        "The platform runs on 26 normalized PostgreSQL 17 tables protected by 108 Row-Level Security policies and 117 performance indexes (zero unindexed foreign keys). Administrative authorization never relies on client-modifiable raw_user_meta_data; all policies verify authenticated role membership via hardened private schema helpers. Provider secret_config columns are revoked at the column privilege level from anon and authenticated roles and exposed strictly inside server-side API functions.",
    )
    add_body(
        doc,
        "Frontend engineering adheres to WCAG 2.1/2.2 Level AA and Modern Web Guidance standards: minimum 4.5:1 text contrast (replacing contrast-failing #FF6D00 and black-on-teal legacy elements), native <dialog> modals with Safari light-dismiss pointer fallbacks, :user-invalid accessible validation with synchronized ARIA states, container-query responsive tables, prefers-reduced-motion compliance with pause/play controls on auto-advancing spotlights, and Ghana Data Protection Act, 2012 (Act 843) consent and privacy controls.",
    )

    # SECTION 10
    add_h1(doc, "10. SECTORFUSION ENTERPRISE PROFILE, DELIVERY TEAM AND CASE STUDIES")
    add_body(
        doc,
        "SectorFusion Enterprise (RGD Ghana Registration: BN555610525; GRA TIN: P0062456873) is a Ghanaian software engineering, enterprise systems, and cybersecurity firm based at Adjringanor, East Legon, Accra (with operations in Accra and Tamale and remote global delivery; Contact: +233 246 904 618 | info@sectorfusionenterprise.com | www.sectorfusionenterprise.com). Originating in hands-on technical engineering in 2013 and expanding into enterprise institutional platforms, SectorFusion Enterprise aligns every delivery with the Ghana Data Protection Act (Act 843) and WCAG 2.1 AA standards.",
    )
    add_h2(doc, "10.1 Assigned Verified Delivery Team")
    add_styled_table(
        doc,
        ["Name", "Verified Role & Credentials", "TSL Sustainability Engagement Ownership"],
        [
            ["Apiligu Asakiso", "Founder, CEO & Principal Solutions Architect (BSc CS, UDS; ISC2 CC; Meta Advanced React; 8+ yrs architecture & payments)", "Executive sponsor, overall platform architecture, payment/notification design, and client governance."],
            ["Ahmed Abdul Karim", "Chief Technology Officer (BSc CS, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ yrs enterprise systems & AI/LLM)", "Serverless API layer, Remote MCP/UCP endpoints, AEO/GEO Edge Renderer, and deployment reliability."],
            ["Hermas Songtaa Wasaal", "Chief Information Security & Cloud Officer (BSc CSE, UMaT; ex-AITI-KACE Researcher; Cisco CyberOps, AWS CP, CCNA)", "Supabase RLS audit, secret isolation, Cloudflare WAF/HSTS hardening, and SPF/DKIM/DMARC DNS cutover."],
            ["Fadlu Mohammed Haruna", "Senior Solutions Architect & Systems Integration Lead", "TSL Academy booking flows, QR badge/ticket pipelines, camera attendance scanner, and certificate portal."],
            ["Bernard Bitian Jabituk", "Creative Director & Content Strategist", "TSL ESG visual identity system, WCAG AA contrast tokens, badge/certificate layouts, and ad slot UX."],
            ["Abdul Basid Yakubu Kpaachi", "Operations & Executive Administration Lead", "Authentic content migration coordination, UAT management, 2-hour admin training, and handover docs."],
            ["Basiru Habib", "Electrical Systems & Field Infrastructure Specialist", "Optional on-site summit/workshop check-in desk hardware and venue network readiness support if requested."],
        ],
        [1.45, 2.50, 2.55],
        font_size=8.4,
    )
    add_h2(doc, "10.2 Relevant Verified Institutional Case Studies")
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
        font_size=8.6,
    )

    # SECTION 11
    add_h1(doc, "11. PHASED 6-WEEK IMPLEMENTATION SCHEDULE")
    add_body(
        doc,
        "Development executes across six structured one-week phases beginning within 3 business days of signed acceptance and Milestone 1 deposit receipt.",
    )
    add_styled_table(
        doc,
        ["Phase", "Window", "Core Engineering Activities", "Milestone Gate"],
        [
            ["Phase 1", "Week 1 (Days 1–5)", "Kickoff, TSL ESG design system, 26-table Supabase PostgreSQL + 108 RLS policies + Realtime deployment, Paystack KYC & Ghana SMS Sender ID checklists.", "Approved UI system & live DB baseline."],
            ["Phase 2", "Week 2 (Days 6–10)", "Build 100% Real-Time CMS public website (Home, About, 9 Services, ESG Hub, Academy, Events, Galleries, Insights, 24 Careers, Contact) & 5-slot Interactive Ad Engine.", "Core public frontend & live CMS preview."],
            ["Phase 3", "Week 3 (Days 11–15)", "Build individual/group registration (early-bird + 3+ 10% group discount), QR passes, physical badge designer/print sheets, camera QR check-in, certificate designer & /verify/:code.", "End-to-end event lifecycle staging build."],
            ["Phase 4", "Week 4 (Days 16–20)", "Build server-side Payment, SMS & Email adapters with live Test Provider diagnostics, standardized Admin Data Tables, 6-role RBAC, Audit Logs, CRM broadcasts & Maintenance Mode.", "Milestone 2: Full Staging UAT Readiness."],
            ["Phase 5", "Week 5 (Days 21–25)", "Deploy /sitemap.xml, /llms.txt, Remote MCP (/api/mcp), UCP catalog, AEO/GEO Edge Renderer, WebMCP & hybrid search; complete WCAG AA, mobile/browser & Lighthouse QA.", "Signed UAT & verified QA report."],
            ["Phase 6", "Week 6 (Days 26–30)", "Seed verified authentic TSL content/media; execute SPF/DKIM/DMARC DNS remediation on tslsustainability.com; production cutover; 2-hour recorded admin training & handover docs.", "Milestone 3: Live Launch & Handover."],
        ],
        [0.70, 0.95, 3.25, 1.60],
        font_size=8.5,
    )

    # SECTION 12
    add_h1(doc, "12. FINANCIAL PROPOSAL, PAYMENT MILESTONES AND MAINTENANCE")
    add_h2(doc, "12.1 Workstream Investment Breakdown")
    add_body(
        doc,
        "Binding contract currency is Ghana Cedis (GHS). Indicative USD equivalents are provided strictly for executive planning at GHS 15.00 = USD 1.00; optional USD invoicing applies the prevailing Bank of Ghana interbank mid-rate on invoice date.",
    )
    add_styled_table(
        doc,
        ["#", "Engineering Workstream", "Included Deliverables", "GHS", "Ref. USD"],
        [
            ["1", "Forensic Audit, Regulatory IA & Design System", "Live-site remediation architecture, ICAG IFRS S1/S2 ESG Hub structure, WCAG AA tokens & print stylesheets.", "4,200.00", "280.00"],
            ["2", "Public Platform, Real-Time CMS & Ad Engine", "Zero-hardcoding public site, 10 Realtime CMS tables, 24 crawlable careers, galleries & 5-placement Ad Campaign Engine.", "6,800.00", "453.00"],
            ["3", "TSL Academy Commerce, QR Ops & Certificates", "Individual/group checkout, early-bird & 3+ 10% group discounts, QR passes, badge sheets, camera check-in & /verify/:code.", "7,500.00", "500.00"],
            ["4", "Modular Payment, SMS, Email, CRM & DNS Auth", "5 payment adapters, 4 SMS gateways, 3 email providers, Test Mode diagnostics, CRM campaigns & SPF/DKIM/DMARC fix.", "5,500.00", "367.00"],
            ["5", "Admin Console, 26-Table DB, RBAC & Maintenance", "26 tables, 108 RLS policies, 6-role RBAC, standardized enterprise data tables with CSV export, audit logs & Maintenance Mode.", "4,800.00", "320.00"],
            ["6", "2026 Technical SEO, MCP & AI Discovery", "/sitemap.xml, /llms.txt, Remote MCP (/api/mcp), UCP catalog, AEO/GEO Edge Renderer, WebMCP & hybrid search.", "3,200.00", "213.00"],
            ["7", "QA, Content Migration, Cutover & Training", "WCAG AA & Lighthouse verification, authentic content seeding, production launch, 2-hour recorded training & handover docs.", "2,500.00", "167.00"],
            ["", "TOTAL DEVELOPMENT INVESTMENT", "Complete Turnkey Platform Redevelopment (Ref: SFE-TSL-2026-001)", "34,500.00", "2,300.00"],
        ],
        [0.32, 1.75, 2.63, 0.95, 0.85],
        total_row_indices=[7],
        right_align_cols=[3, 4],
        font_size=8.4,
    )

    add_h2(doc, "12.2 Milestone Payment Schedule and GRA Withholding Tax Clause")
    add_styled_table(
        doc,
        ["Milestone", "Share", "Amount (GHS)", "Payment Trigger and Commercial Terms"],
        [
            ["Milestone 1 — Commencement Deposit", "40%", "13,800.00", "Due upon signed proposal acceptance to commence Phase 1 engineering."],
            ["Milestone 2 — Staging & UAT Readiness", "30%", "10,350.00", "Due upon Staging Platform delivery covering CMS, Academy sandbox, QR ops, and Admin Console."],
            ["Milestone 3 — Production Cutover & Handover", "30%", "10,350.00", "Coterminous with production launch on tslsustainability.com, DNS auth cutover, training & docs."],
            ["TOTAL CONTRACT INVESTMENT", "100%", "34,500.00", "Bank Transfer or Corporate Mobile Money (MTN / Telecel)."],
        ],
        [1.85, 0.55, 1.00, 3.10],
        total_row_indices=[3],
        right_align_cols=[1, 2],
        font_size=8.7,
    )
    add_body(
        doc,
        "GRA 2026 Withholding Tax Provision: Quoted development fees are exclusive of applicable statutory levies where required. Where TSL Sustainability Ltd deducts 7.5% Withholding Tax (WHT) on technical services under Ghana Revenue Authority rules, TSL Sustainability Ltd shall issue the official GRA Withholding Tax Credit Certificate in favour of SectorFusion Enterprise (TIN: P0062456873) within 30 calendar days of remittance.",
        size=9.5,
    )

    add_h2(doc, "12.3 Optional Annual Maintenance and Support Plans")
    add_body(
        doc,
        "A 30-day post-launch engineering warranty is included at no extra cost. Optional post-warranty annual SLA tiers are offered below:",
    )
    add_styled_table(
        doc,
        ["Annual SLA Tier", "Annual Fee (GHS)", "Included Support, Security and Operational Coverage"],
        [
            ["Standard SLA", "2,400.00 / yr", "Up to 10 routine content/event updates/mo; 5-business-day bug SLA; monthly security patches; Cloudflare/SSL/DNS monitoring; monthly uptime/backup report; 48-hour email/WhatsApp support."],
            ["Professional SLA", "4,800.00 / yr", "Up to 25 routine updates/mo; 2-business-day bug SLA; payment/SMS/email API version maintenance; quarterly SEO & AI-discoverability audit; 2 new template enhancements/yr; 24-hour priority support; bi-annual review."],
            ["Enterprise SLA", "8,400.00 / yr", "Unlimited routine updates; same-day critical response SLA during flagship TSL summits/workshops; up to 40 hrs/yr custom feature engineering; weekly security/uptime reports; dedicated Principal Solutions Architect; monthly call."],
        ],
        [1.30, 1.15, 4.05],
        right_align_cols=[1],
        font_size=8.6,
    )

    # SECTION 13
    add_h1(doc, "13. EXPLICIT OUT-OF-SCOPE AND CLIENT-SUPPLIED RESPONSIBILITIES")
    add_body(
        doc,
        "All ongoing third-party accounts, regulatory merchant registrations, usage fees, and physical event consumables listed below remain client-owned and excluded from SectorFusion Enterprise's development fee:",
    )
    add_styled_table(
        doc,
        ["Out-of-Scope Category", "Client Responsibility and Scope Boundary", "Indicative External Cost"],
        [
            ["Domain & DNS Ownership", "Continued renewal of tslsustainability.com (Name.com) and timely DNS access for SPF/DKIM/DMARC and hosting cutover.", "Existing client asset (~GHS 200–350/yr)."],
            ["Domain Email / SMTP", "Dedicated @tslsustainability.com corporate mailboxes (info@, u.abiba@, dmarc@) and SMTP login credentials.", "Existing client hosted mail plan."],
            ["Payment Gateways & Fees", "Merchant onboarding, Bank of Ghana KYC, corporate bank settlement accounts, per-transaction fees, and payout/FX charges across Paystack, Hubtel, Flutterwave, or Stripe.", "Paystack 1.95%/txn; Hubtel ~1.95%; Flutterwave 1.85%–4.8%; Bank Transfer 0%."],
            ["SMS Credits & Sender ID", "Prepaid SMS credit top-ups and Ghana carrier alphanumeric Sender ID whitelisting (MTN/Telecel/AT, 3–14 business days).", "Arkesel ~GHS 0.0219–0.031/SMS; Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS."],
            ["Transactional Email Plans", "Direct Brevo or Resend subscriptions when monthly sending volumes exceed free tiers.", "Brevo Free (300/day) to ~$9–$18+/mo; Resend Free (3,000/mo) to $20+/mo."],
            ["Cloud Hosting Upgrades", "Vercel/Netlify, Cloudflare, Supabase, Sentry, and Better Uptime Pro upgrades as traffic or database backups scale beyond free tiers.", "Free tiers at launch; optional $20–$25/mo per service when scaling."],
            ["Physical Badge Hardware", "Colour badge printers, PVC/cardstock blanks, lanyard clips, venue check-in tablets, and conference hall Wi-Fi.", "Procured directly by TSL event ops."],
            ["Stock Media & Legal Review", "Commercial photography/videography, paid stock licenses, original copywriting beyond site migration, and independent legal counsel review of Act 843 Privacy/Terms templates.", "Client-supplied assets and legal counsel."],
        ],
        [1.55, 3.15, 1.80],
        font_size=8.4,
    )

    # SECTION 14
    add_h1(doc, "14. ASSUMPTIONS, COMMERCIAL TERMS AND ACCEPTANCE")
    add_h2(doc, "14.1 Operational Assumptions")
    add_numbered_item(doc, "1.", "TSL Sustainability Ltd provides high-resolution brand assets (TSL Sustainability, TSL Academy, ISSB Training Partner, and partner logos), approved bios, and active cohort calendars within 5 business days of kickoff.")
    add_numbered_item(doc, "2.", "Client supplies @tslsustainability.com SMTP credentials and sandbox/live gateway API keys by Week 3, and Name.com/Cloudflare DNS access prior to Week 6 production cutover.")
    add_numbered_item(doc, "3.", "Client completes UI/UX and staging sign-off reviews within 48 business hours (one consolidated revision round per milestone) to protect the 6-week launch schedule.")
    add_numbered_item(doc, "4.", "Phase 1 content is published in English; schema and frontend architecture support future localization if required.")

    add_h2(doc, "14.2 Contractual Terms and Governance")
    add_body(
        doc,
        "Intellectual Property: Upon receipt of Milestone 3 final payment, 100% of custom source code, PostgreSQL schemas, migration scripts, design tokens, badge/certificate templates, and documentation transfer unconditionally to TSL Sustainability Ltd. SectorFusion Enterprise retains the right to reference the completed platform in its portfolio unless excluded in writing.",
    )
    add_body(
        doc,
        "Confidentiality, Warranty and Change Control: All attendee records, financial transactions, and gateway credentials remain strictly confidential. SectorFusion Enterprise provides a 30-day post-launch defect warranty covering delivered engineering code (excluding third-party outages or client-introduced edits). Material scope expansions require a written Change Request approved prior to work. Milestone payments are non-refundable once the corresponding engineering phase is delivered.",
    )
    add_body(
        doc,
        "Governing Law: This proposal and any ensuing contract are governed by the laws of the Republic of Ghana. Disputes shall be resolved first through executive negotiation and thereafter by arbitration under the Ghana Arbitration Centre rules.",
    )

    add_h2(doc, "14.3 Formal Proposal Acceptance")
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
            ["Registration / Domain", "REG: BN555610525  |  TIN: P0062456873", "tslsustainability.com  |  Accra, Ghana"],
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

"""
Generate the official illustrated TSL Sustainability & TSL Academy Platform Training Manual
(Ref: SFE-TSL-2026-TM, Version 2.0 — Complete Enterprise Production Edition) as both a
publication-grade Word document (.docx) and synchronized Markdown companion (.md).

Branding & Visual Architecture:
- Authored by SectorFusion Enterprise (REG: BN555610525 / GRA TIN: P0062456873) for
  TSL Sustainability Ltd and TSL Academy (https://tslsustainability.com).
- Dual official logos (SectorFusion Enterprise + TSL Sustainability) on the cover page
  and running document header, dynamic Page X of Y footer, TSL Corporate ESG palette
  (#0C6460 Deep Teal, #024526 Forest Green, #B45309 Warm Amber, #153D63 SFE Navy).
- Embeds 78 live application screenshots captured directly from every public frontend
  section, modal, attendee portal, and all 22 Admin Console operational modules.
"""

import io
import os
from PIL import Image
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

BASE_DIR = r"d:\SECTOR FUSION PROJECTS\TSL Sustainability"
DOCS_DIR = os.path.join(BASE_DIR, "docs")
SHOTS_DIR = os.path.join(DOCS_DIR, "training-screenshots")
SFE_LOGO = os.path.join(DOCS_DIR, "sectorfusion-logo.png")
TSL_LOGO = os.path.join(DOCS_DIR, "tsl-logo.png")
OUT_DOCX = os.path.join(DOCS_DIR, "TSL_Sustainability_Training_Manual.docx")
OUT_MD = os.path.join(DOCS_DIR, "TSL_Sustainability_Training_Manual.md")

# Corporate ESG + SectorFusion Palette
HEX_PRIMARY = "0C6460"      # TSL Deep Teal
HEX_FOREST = "024526"       # TSL Forest Green
HEX_SFE_NAVY = "153D63"     # SectorFusion Navy
HEX_AMBER = "B45309"        # Advisory Warning / Tip Accent
HEX_TEXT = "1F2937"         # Charcoal Body
HEX_MUTED = "475569"        # Slate Secondary
HEX_BORDER = "CBD5E1"       # Subtle Border
HEX_ZEBRA = "F0F9F8"        # Soft Mint Table Zebra
HEX_TOTAL = "DCEFED"        # Highlight / Summary Row
HEX_CALLOUT_BG = "F0FAF9"   # Teal Callout Fill
HEX_WARN_BG = "FFFBEB"      # Amber Callout Fill
HEX_WHITE = "FFFFFF"

RGB_PRIMARY = RGBColor(0x0C, 0x64, 0x60)
RGB_FOREST = RGBColor(0x02, 0x45, 0x26)
RGB_SFE_NAVY = RGBColor(0x15, 0x3D, 0x63)
RGB_AMBER = RGBColor(0xB4, 0x53, 0x09)
RGB_TEXT = RGBColor(0x1F, 0x29, 0x37)
RGB_MUTED = RGBColor(0x47, 0x55, 0x69)
RGB_WHITE = RGBColor(0xFF, 0xFF, 0xFF)


# ---------------------------------------------------------------------------
# OOXML Helpers
# ---------------------------------------------------------------------------

def set_cell_shading(cell, hex_color):
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shd)


def set_cell_margins(cell, top=80, bottom=80, left=110, right=110):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for side, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def set_table_borders_none(table):
    tblPr = table._tbl.tblPr
    tblPr.append(
        parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            f'  <w:top w:val="none"/><w:bottom w:val="none"/>'
            f'  <w:left w:val="none"/><w:right w:val="none"/>'
            f'  <w:insideH w:val="none"/><w:insideV w:val="none"/>'
            f'</w:tblBorders>'
        )
    )


def set_table_horizontal_borders(table, border_hex=HEX_BORDER, bottom_hex=HEX_PRIMARY):
    tblPr = table._tbl.tblPr
    tblPr.append(
        parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
            f'  <w:bottom w:val="single" w:sz="10" w:space="0" w:color="{bottom_hex}"/>'
            f'  <w:insideH w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
            f'  <w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>'
            f'</w:tblBorders>'
        )
    )


def set_paragraph_bottom_border(paragraph, color_hex=HEX_PRIMARY, sz="10"):
    pPr = paragraph._p.get_or_add_pPr()
    pPr.append(
        parse_xml(
            f'<w:pBdr {nsdecls("w")}>'
            f'  <w:bottom w:val="single" w:sz="{sz}" w:space="4" w:color="{color_hex}"/>'
            f'</w:pBdr>'
        )
    )


def prevent_row_split(row):
    row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))


def repeat_header_row(row):
    row._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))


def add_field(paragraph, field_name, font_size=8.5, color=RGB_MUTED):
    for kind, text in (("begin", None), ("instr", f" {field_name} "), ("separate", None), ("end", None)):
        run = paragraph.add_run()
        run.font.name = "Calibri"
        run.font.size = Pt(font_size)
        run.font.color.rgb = color
        if kind == "instr":
            instr = OxmlElement("w:instrText")
            instr.set(qn("xml:space"), "preserve")
            instr.text = text
            run._r.append(instr)
        else:
            fld = OxmlElement("w:fldChar")
            fld.set(qn("w:fldCharType"), kind)
            run._r.append(fld)


def prepare_image_stream(path, max_width_px=1360):
    """Resize large screenshots cleanly to crisp print-grade JPEG bytes for fast Word opening."""
    with Image.open(path) as img:
        img = img.convert("RGB")
        if img.width > max_width_px:
            ratio = max_width_px / float(img.width)
            new_h = int(round(img.height * ratio))
            img = img.resize((max_width_px, new_h), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=88, optimize=True)
        buf.seek(0)
        return buf, img.width, img.height


# ---------------------------------------------------------------------------
# Dual-Output Builder (DOCX + synchronized Markdown)
# ---------------------------------------------------------------------------

class ManualBuilder:
    def __init__(self):
        self.doc = Document()
        self.md = []
        self.figure_num = 0
        self._configure_doc()

    def _configure_doc(self):
        self.doc.core_properties.title = (
            "TSL Sustainability & TSL Academy — Platform Operations and Administrator Training Manual (v2.0)"
        )
        self.doc.core_properties.author = "SectorFusion Enterprise"
        self.doc.core_properties.subject = (
            "Complete Enterprise Frontend and 22-Module Admin Console Training Manual (Ref: SFE-TSL-2026-TM v2.0)"
        )

        normal = self.doc.styles["Normal"]
        normal.font.name = "Calibri"
        normal.font.size = Pt(10)
        normal.font.color.rgb = RGB_TEXT

        sec = self.doc.sections[0]
        sec.page_width = Inches(8.5)
        sec.page_height = Inches(11.0)
        sec.top_margin = Inches(0.85)
        sec.bottom_margin = Inches(0.85)
        sec.left_margin = Inches(0.9)
        sec.right_margin = Inches(0.9)
        sec.different_first_page_header_footer = True

        # Running Header (Pages 2+) with dual SectorFusion + TSL official logos
        hdr = sec.header
        htbl = hdr.add_table(rows=1, cols=3, width=Inches(6.7))
        htbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        htbl.autofit = False
        htbl.columns[0].width = Inches(1.05)
        htbl.columns[1].width = Inches(4.85)
        htbl.columns[2].width = Inches(0.80)
        htbl._tbl.tblPr.append(
            parse_xml(
                f'<w:tblBorders {nsdecls("w")}>'
                f'  <w:bottom w:val="single" w:sz="6" w:space="0" w:color="{HEX_BORDER}"/>'
                f'  <w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/>'
                f'  <w:insideH w:val="none"/><w:insideV w:val="none"/>'
                f'</w:tblBorders>'
            )
        )
        hc0, hc1, hc2 = htbl.rows[0].cells
        hc0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        hc1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        hc2.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_margins(hc0, top=20, bottom=55, left=0, right=40)
        set_cell_margins(hc1, top=20, bottom=55, left=40, right=40)
        set_cell_margins(hc2, top=20, bottom=55, left=40, right=0)

        hp0 = hc0.paragraphs[0]
        hp0.paragraph_format.space_before = Pt(0)
        hp0.paragraph_format.space_after = Pt(0)
        if os.path.exists(SFE_LOGO):
            hp0.add_run().add_picture(SFE_LOGO, height=Inches(0.32))

        hp1 = hc1.paragraphs[0]
        hp1.alignment = WD_ALIGN_PARAGRAPH.CENTER
        hp1.paragraph_format.space_before = Pt(0)
        hp1.paragraph_format.space_after = Pt(0)
        r_h = hp1.add_run(
            "SectorFusion Enterprise  |  TSL Sustainability & TSL Academy Training Manual (SFE-TSL-2026-TM v2.0)"
        )
        r_h.font.name = "Calibri"
        r_h.font.size = Pt(8.2)
        r_h.font.color.rgb = RGB_MUTED

        hp2 = hc2.paragraphs[0]
        hp2.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        hp2.paragraph_format.space_before = Pt(0)
        hp2.paragraph_format.space_after = Pt(0)
        if os.path.exists(TSL_LOGO):
            hp2.add_run().add_picture(TSL_LOGO, height=Inches(0.32))

        # Running Footer (Pages 2+)
        ftr = sec.footer
        ftbl = ftr.add_table(rows=1, cols=2, width=Inches(6.7))
        ftbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        ftbl.autofit = False
        ftbl.columns[0].width = Inches(5.1)
        ftbl.columns[1].width = Inches(1.6)
        ftbl._tbl.tblPr.append(
            parse_xml(
                f'<w:tblBorders {nsdecls("w")}>'
                f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
                f'  <w:bottom w:val="none"/><w:left w:val="none"/><w:right w:val="none"/>'
                f'  <w:insideH w:val="none"/><w:insideV w:val="none"/>'
                f'</w:tblBorders>'
            )
        )
        fc0, fc1 = ftbl.rows[0].cells
        fp0 = fc0.paragraphs[0]
        fp0.paragraph_format.space_before = Pt(4)
        fp0.paragraph_format.space_after = Pt(0)
        rf0 = fp0.add_run(
            "Prepared by SectorFusion Enterprise for TSL Sustainability Ltd & TSL Academy  |  Enterprise Edition v2.0"
        )
        rf0.font.name = "Calibri"
        rf0.font.size = Pt(8.2)
        rf0.font.color.rgb = RGB_MUTED

        fp1 = fc1.paragraphs[0]
        fp1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        fp1.paragraph_format.space_before = Pt(4)
        fp1.paragraph_format.space_after = Pt(0)
        for chunk in ("Page ", None, " of ", "NUM"):
            if chunk is None:
                add_field(fp1, "PAGE", 8.2)
            elif chunk == "NUM":
                add_field(fp1, "NUMPAGES", 8.2)
            else:
                r = fp1.add_run(chunk)
                r.font.name = "Calibri"
                r.font.size = Pt(8.2)
                r.font.color.rgb = RGB_MUTED

    def part_banner(self, part_label, title, subtitle):
        self.doc.add_page_break()
        tbl = self.doc.add_table(rows=1, cols=1)
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl.autofit = False
        tbl.columns[0].width = Inches(6.7)
        cell = tbl.cell(0, 0)
        cell.width = Inches(6.7)
        set_cell_shading(cell, HEX_FOREST)
        set_cell_margins(cell, top=160, bottom=160, left=180, right=180)
        set_table_borders_none(tbl)

        p1 = cell.paragraphs[0]
        p1.paragraph_format.space_before = Pt(0)
        p1.paragraph_format.space_after = Pt(3)
        r1 = p1.add_run(part_label.upper())
        r1.font.name = "Calibri"
        r1.font.size = Pt(9.5)
        r1.font.bold = True
        r1.font.color.rgb = RGBColor(0xA7, 0xF3, 0xD0)

        p2 = cell.add_paragraph()
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(4)
        r2 = p2.add_run(title)
        r2.font.name = "Calibri"
        r2.font.size = Pt(16.5)
        r2.font.bold = True
        r2.font.color.rgb = RGB_WHITE

        p3 = cell.add_paragraph()
        p3.paragraph_format.space_before = Pt(0)
        p3.paragraph_format.space_after = Pt(0)
        r3 = p3.add_run(subtitle)
        r3.font.name = "Calibri"
        r3.font.size = Pt(9.5)
        r3.font.color.rgb = RGBColor(0xE2, 0xE8, 0xF0)

        sp = self.doc.add_paragraph()
        sp.paragraph_format.space_after = Pt(4)

        self.md.append(f"\n---\n\n# {part_label}: {title}\n\n_{subtitle}_\n")

    def h1(self, text, page_break=False):
        if page_break:
            self.doc.add_page_break()
        p = self.doc.add_paragraph()
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(5)
        p.paragraph_format.keep_with_next = True
        r = p.add_run(text)
        r.font.name = "Calibri"
        r.font.size = Pt(13.5)
        r.font.bold = True
        r.font.color.rgb = RGB_PRIMARY
        set_paragraph_bottom_border(p, HEX_PRIMARY, sz="10")
        self.md.append(f"\n## {text}\n")

    def h2(self, text):
        p = self.doc.add_paragraph()
        p.paragraph_format.space_before = Pt(9)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.keep_with_next = True
        r = p.add_run(text)
        r.font.name = "Calibri"
        r.font.size = Pt(11)
        r.font.bold = True
        r.font.color.rgb = RGB_FOREST
        self.md.append(f"\n### {text}\n")

    def body(self, text, bold=False, italic=False, space_after=4.5, size=9.8):
        p = self.doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(space_after)
        p.paragraph_format.line_spacing = 1.15
        r = p.add_run(text)
        r.font.name = "Calibri"
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.italic = italic
        r.font.color.rgb = RGB_TEXT
        self.md.append(f"{text}\n")

    def steps(self, items):
        for idx, (lead, detail) in enumerate(items, start=1):
            p = self.doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.28)
            p.paragraph_format.first_line_indent = Inches(-0.28)
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(3.5)
            p.paragraph_format.line_spacing = 1.14
            rn = p.add_run(f"{idx}. ")
            rn.font.name = "Calibri"
            rn.font.size = Pt(9.6)
            rn.font.bold = True
            rn.font.color.rgb = RGB_PRIMARY
            rl = p.add_run(f"{lead}: ")
            rl.font.name = "Calibri"
            rl.font.size = Pt(9.6)
            rl.font.bold = True
            rl.font.color.rgb = RGB_FOREST
            rd = p.add_run(detail)
            rd.font.name = "Calibri"
            rd.font.size = Pt(9.6)
            rd.font.color.rgb = RGB_TEXT
            self.md.append(f"{idx}. **{lead}:** {detail}")
        self.md.append("")

    def callout(self, title, body_text, warning=False):
        tbl = self.doc.add_table(rows=1, cols=1)
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl.autofit = False
        tbl.columns[0].width = Inches(6.7)
        cell = tbl.cell(0, 0)
        cell.width = Inches(6.7)
        prevent_row_split(tbl.rows[0])
        bg = HEX_WARN_BG if warning else HEX_CALLOUT_BG
        accent = HEX_AMBER if warning else HEX_FOREST
        set_cell_shading(cell, bg)
        set_cell_margins(cell, top=90, bottom=90, left=145, right=135)
        cell._tc.get_or_add_tcPr().append(
            parse_xml(
                f'<w:tcBorders {nsdecls("w")}>'
                f'  <w:left w:val="single" w:sz="24" w:space="0" w:color="{accent}"/>'
                f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
                f'  <w:right w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
                f'  <w:bottom w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
                f'</w:tcBorders>'
            )
        )
        p1 = cell.paragraphs[0]
        p1.paragraph_format.space_before = Pt(0)
        p1.paragraph_format.space_after = Pt(2)
        rt = p1.add_run(title)
        rt.font.name = "Calibri"
        rt.font.size = Pt(9.6)
        rt.font.bold = True
        rt.font.color.rgb = RGB_AMBER if warning else RGB_FOREST

        p2 = cell.add_paragraph()
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(0)
        p2.paragraph_format.line_spacing = 1.14
        rb = p2.add_run(body_text)
        rb.font.name = "Calibri"
        rb.font.size = Pt(9.1)
        rb.font.color.rgb = RGB_TEXT

        sp = self.doc.add_paragraph()
        sp.paragraph_format.space_after = Pt(3)
        self.md.append(f"> **{title}:** {body_text}\n")

    def table(self, headers, rows, col_widths, header_hex=HEX_PRIMARY, font_size=8.6):
        tbl = self.doc.add_table(rows=len(rows) + 1, cols=len(headers))
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl.autofit = False
        set_table_horizontal_borders(tbl, HEX_BORDER, header_hex)

        hdr_row = tbl.rows[0]
        repeat_header_row(hdr_row)
        prevent_row_split(hdr_row)
        for ci, h in enumerate(headers):
            c = hdr_row.cells[ci]
            c.width = Inches(col_widths[ci])
            c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            set_cell_shading(c, header_hex)
            set_cell_margins(c, top=75, bottom=75, left=95, right=95)
            p = c.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(h)
            r.font.name = "Calibri"
            r.font.size = Pt(font_size)
            r.font.bold = True
            r.font.color.rgb = RGB_WHITE

        for ri, rvals in enumerate(rows):
            row = tbl.rows[ri + 1]
            prevent_row_split(row)
            bg = HEX_ZEBRA if ri % 2 == 1 else HEX_WHITE
            for ci, val in enumerate(rvals):
                c = row.cells[ci]
                c.width = Inches(col_widths[ci])
                c.vertical_alignment = WD_ALIGN_VERTICAL.TOP
                if bg != HEX_WHITE:
                    set_cell_shading(c, bg)
                set_cell_margins(c, top=65, bottom=65, left=95, right=95)
                p = c.paragraphs[0]
                p.paragraph_format.space_before = Pt(0)
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.line_spacing = 1.12
                r = p.add_run(str(val))
                r.font.name = "Calibri"
                r.font.size = Pt(font_size)
                r.font.bold = ci == 0
                r.font.color.rgb = RGB_TEXT

        sp = self.doc.add_paragraph()
        sp.paragraph_format.space_after = Pt(4)

        self.md.append("| " + " | ".join(headers) + " |")
        self.md.append("| " + " | ".join([":---"] * len(headers)) + " |")
        for rvals in rows:
            self.md.append("| " + " | ".join(str(v).replace("\n", " ") for v in rvals) + " |")
        self.md.append("")

    def screenshot(self, filename, caption, width_inches=6.2):
        img_path = os.path.join(SHOTS_DIR, filename)
        if not os.path.exists(img_path):
            raise FileNotFoundError(f"Missing live training screenshot: {img_path}")
        self.figure_num += 1
        fig_label = f"Figure {self.figure_num}: {caption}"

        tbl = self.doc.add_table(rows=1, cols=1)
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl.autofit = False
        box_w = min(6.7, width_inches + 0.16)
        tbl.columns[0].width = Inches(box_w)
        cell = tbl.cell(0, 0)
        cell.width = Inches(box_w)
        prevent_row_split(tbl.rows[0])
        set_cell_shading(cell, HEX_WHITE)
        set_cell_margins(cell, top=60, bottom=60, left=60, right=60)
        cell._tc.get_or_add_tcPr().append(
            parse_xml(
                f'<w:tcBorders {nsdecls("w")}>'
                f'  <w:top w:val="single" w:sz="6" w:space="0" w:color="{HEX_BORDER}"/>'
                f'  <w:bottom w:val="single" w:sz="6" w:space="0" w:color="{HEX_BORDER}"/>'
                f'  <w:left w:val="single" w:sz="6" w:space="0" w:color="{HEX_BORDER}"/>'
                f'  <w:right w:val="single" w:sz="6" w:space="0" w:color="{HEX_BORDER}"/>'
                f'</w:tcBorders>'
            )
        )
        p_img = cell.paragraphs[0]
        p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_img.paragraph_format.space_before = Pt(0)
        p_img.paragraph_format.space_after = Pt(0)
        p_img.paragraph_format.keep_with_next = True
        stream, _, _ = prepare_image_stream(img_path, max_width_px=1440 if width_inches > 4 else 880)
        p_img.add_run().add_picture(stream, width=Inches(width_inches))

        p_cap = self.doc.add_paragraph()
        p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_cap.paragraph_format.space_before = Pt(3)
        p_cap.paragraph_format.space_after = Pt(8)
        rc = p_cap.add_run(fig_label)
        rc.font.name = "Calibri"
        rc.font.size = Pt(8.6)
        rc.font.italic = True
        rc.font.color.rgb = RGB_MUTED

        self.md.append(f"![{fig_label}](training-screenshots/{filename})\n")
        self.md.append(f"*{fig_label}*\n")

    def build_cover(self):
        # Dual-Logo Header Banner (SectorFusion Enterprise left + TSL Sustainability right)
        ltbl = self.doc.add_table(rows=1, cols=3)
        ltbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        ltbl.autofit = False
        ltbl.columns[0].width = Inches(2.2)
        ltbl.columns[1].width = Inches(2.3)
        ltbl.columns[2].width = Inches(2.2)
        set_table_borders_none(ltbl)
        c0, c1, c2 = ltbl.rows[0].cells
        c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        c2.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

        p0 = c0.paragraphs[0]
        p0.alignment = WD_ALIGN_PARAGRAPH.LEFT
        if os.path.exists(SFE_LOGO):
            p0.add_run().add_picture(SFE_LOGO, height=Inches(1.15))

        p1 = c1.paragraphs[0]
        p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
        rm1 = p1.add_run("AUTHORED & DELIVERED BY\n")
        rm1.font.name = "Calibri"
        rm1.font.size = Pt(7.8)
        rm1.font.bold = True
        rm1.font.color.rgb = RGB_MUTED
        rm2 = p1.add_run("SECTORFUSION ENTERPRISE\n")
        rm2.font.name = "Calibri"
        rm2.font.size = Pt(9.5)
        rm2.font.bold = True
        rm2.font.color.rgb = RGB_SFE_NAVY
        rm3 = p1.add_run("FOR\n")
        rm3.font.name = "Calibri"
        rm3.font.size = Pt(7.8)
        rm3.font.bold = True
        rm3.font.color.rgb = RGB_MUTED
        rm4 = p1.add_run("TSL SUSTAINABILITY LTD")
        rm4.font.name = "Calibri"
        rm4.font.size = Pt(9.5)
        rm4.font.bold = True
        rm4.font.color.rgb = RGB_FOREST

        p2 = c2.paragraphs[0]
        p2.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        if os.path.exists(TSL_LOGO):
            p2.add_run().add_picture(TSL_LOGO, height=Inches(1.05))

        p_div = self.doc.add_paragraph()
        p_div.paragraph_format.space_before = Pt(4)
        p_div.paragraph_format.space_after = Pt(14)
        set_paragraph_bottom_border(p_div, HEX_PRIMARY, sz="16")

        p_kicker = self.doc.add_paragraph()
        p_kicker.paragraph_format.space_after = Pt(4)
        rk = p_kicker.add_run("OFFICIAL ENTERPRISE USER & ADMINISTRATOR HANDBOOK")
        rk.font.name = "Calibri"
        rk.font.size = Pt(10)
        rk.font.bold = True
        rk.font.color.rgb = RGB_SFE_NAVY

        p_t = self.doc.add_paragraph()
        p_t.paragraph_format.space_after = Pt(6)
        rt1 = p_t.add_run("TSL SUSTAINABILITY & TSL ACADEMY\n")
        rt1.font.name = "Calibri"
        rt1.font.size = Pt(22)
        rt1.font.bold = True
        rt1.font.color.rgb = RGB_FOREST
        rt2 = p_t.add_run("PLATFORM TRAINING MANUAL")
        rt2.font.name = "Calibri"
        rt2.font.size = Pt(19)
        rt2.font.bold = True
        rt2.font.color.rgb = RGB_PRIMARY

        p_sub = self.doc.add_paragraph()
        p_sub.paragraph_format.space_after = Pt(14)
        rs = p_sub.add_run(
            "Complete End-to-End Operational Guide Covering Every Public Website Section, Attendee Self-Service Portal, and All 22 Admin Console Modules — Illustrated Exclusively with Live Production Application Screenshots"
        )
        rs.font.name = "Calibri"
        rs.font.size = Pt(10.2)
        rs.font.color.rgb = RGB_TEXT

        meta = [
            ["Document Reference", "SFE-TSL-2026-TM (Version 2.0 — Complete Enterprise Production Edition)"],
            ["Prepared By", "SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873 | https://www.sectorfusionenterprise.com)"],
            ["Prepared For", "TSL Sustainability Ltd and TSL Academy — Accra, Ghana (https://tslsustainability.com)"],
            ["Target Audience", "Super Administrators, Administrators, Content Managers, Event Coordinators, Finance Officers, Marketing Officers, and Read-Only Reviewers"],
            ["Platform Footprint", "51 PostgreSQL Tables (100% RLS) | 25 Serverless APIs | 24 Public Views & Portals | 22 Keep-Alive Admin Modules | 38 Official Partner & Media Logos"],
            ["Visual Coverage", "78 Full-Scroll Live Application Screenshots Captured Directly from the Running TSL Platform"],
            ["Issue Date", "25 December 2026"],
            ["Support Escalation", "SectorFusion Enterprise Support Desk — +233 246 904 618 | info@sectorfusionenterprise.com"],
        ]
        self.table(["Document Control Field", "Specification"], meta, [2.05, 4.65], header_hex=HEX_FOREST, font_size=8.8)

        p_foot = self.doc.add_paragraph()
        p_foot.paragraph_format.space_before = Pt(8)
        rf1 = p_foot.add_run("SectorFusion Enterprise  ")
        rf1.font.name = "Calibri"
        rf1.font.size = Pt(9.5)
        rf1.font.bold = True
        rf1.font.color.rgb = RGB_SFE_NAVY
        rf2 = p_foot.add_run(
            "|  Adjringanor, East Legon, Accra, Ghana  |  +233 246 904 618  |  info@sectorfusionenterprise.com"
        )
        rf2.font.name = "Calibri"
        rf2.font.size = Pt(8.5)
        rf2.font.color.rgb = RGB_MUTED

        self.md.insert(
            0,
            "# TSL Sustainability & TSL Academy — Platform Training Manual (`SFE-TSL-2026-TM`)\n\n"
            "**Authored and Delivered by:** SectorFusion Enterprise (`REG: BN555610525` | `GRA TIN: P0062456873` | `https://www.sectorfusionenterprise.com`)  \n"
            "**Prepared For:** TSL Sustainability Ltd and TSL Academy (`https://tslsustainability.com`)  \n"
            "**Version:** 2.0 — Complete Enterprise Production Edition (`25 December 2026`)  \n"
            "**Platform Scope:** 51 PostgreSQL 17 tables (`100%` RLS, 18 migrations), 25 serverless APIs, 24 public views & attendee portals, 22 Keep-Alive Admin Console modules, and 38 live partner/client/sponsor/media WebP logos.  \n"
            "**Visual Coverage:** 78 full-scroll live application screenshots captured directly from the running public frontend and all 22 Admin Console modules.\n\n",
        )

    def save(self):
        self.doc.save(OUT_DOCX)
        with open(OUT_MD, "w", encoding="utf-8") as f:
            f.write("\n".join(self.md))
        print(f"Generated DOCX: {OUT_DOCX} ({os.path.getsize(OUT_DOCX):,} bytes)")
        print(f"Generated MD:   {OUT_MD} ({os.path.getsize(OUT_MD):,} bytes)")
        print(f"Total embedded live screenshots: {self.figure_num}")


# ---------------------------------------------------------------------------
# Manual Content Assembly (Version 2.0 — Complete Enterprise Production Edition)
# ---------------------------------------------------------------------------

def build_manual():
    m = ManualBuilder()
    m.build_cover()

    # TABLE OF CONTENTS & ROLE-BASED QUICK START
    m.h1("TABLE OF CONTENTS AND ROLE-BASED TRAINING MAP", page_break=True)
    m.body(
        "This Version 2.0 Enterprise Production Training Manual is organized into three operational parts. Part I documents every public page, scrolled section, modal workflow, and attendee self-service portal on tslsustainability.com. Part II delivers step-by-step operating instructions across all 22 Keep-Alive Admin Console modules, including Finance & Payment Challenges, Company Newsletter Studio, Team & Faculty Directory, TOTP Two-Factor Authentication, Multi-Day ICAG/CPD Attendance Matrix, 300 DPI Certificate Batch ZIP Export, Storage Orphan Cleanup, and 37-Table SHA-256 Backup & Restore. Part III supplies end-to-end standard operating playbooks and rapid troubleshooting tables."
    )
    m.table(
        ["Chapter", "Section Title", "Primary Staff Audience"],
        [
            ["Part I — Ch. 1", "Platform Architecture, Security Separation, Search & Universal Pagination", "All Staff"],
            ["Part I — Ch. 2", "Complete Public Website, Readiness Checker, /my-pass, /newsletters & /checkin", "All Staff & Management"],
            ["Part II — Ch. 3", "Admin Sign-In, Self-Service Passwords, TOTP 2FA & Keep-Alive Workspace", "All Admin Users"],
            ["Part II — Ch. 4", "Module 01: Operations Overview Dashboard (/admin)", "Management & All Staff"],
            ["Part II — Ch. 5", "Module 02: Real-Time Site & Page CMS + Global Settings (/admin/cms)", "Content Manager, Admin"],
            ["Part II — Ch. 6", "Modules 03 & 04: Advisory Services & TSL Academy (/admin/services, /academy)", "Content Manager, Academy Lead"],
            ["Part II — Ch. 7", "Module 05: Events, Registrations, Invoices, Badges, Waitlist & Promos (/admin/events)", "Event Coordinator, Finance Officer"],
            ["Part II — Ch. 8", "Modules 06 & 07: Attendance Desk, Venue QR, ICAG/CPD Matrix & Kiosk (/attendance, /kiosk)", "Event Coordinator, Front Desk"],
            ["Part II — Ch. 9", "Module 08: Certificates Studio, 300 DPI Export, Emailing & Batch ZIP (/admin/certificates)", "Event Coordinator, Academy Lead"],
            ["Part II — Ch. 10", "Modules 09, 10 & 11: CRM, Company Newsletter Studio & Templates (/marketing, /newsletters, /templates)", "Marketing Officer, Admin"],
            ["Part II — Ch. 11", "Modules 12 & 13: Partners & Media Directory + Team & Faculty (/admin/partners, /team)", "Marketing Officer, Content Manager"],
            ["Part II — Ch. 12", "Module 14: Finance, Payment Challenges, Refund Policies & Webhooks (/admin/finance)", "Finance Officer, Super Admin"],
            ["Part II — Ch. 13", "Modules 15, 16 & 17: Ads, Content & Media Library, and Compliance (/ads, /content, /compliance)", "Content Manager, Compliance"],
            ["Part II — Ch. 14", "Modules 18 & 19: Users, 8-Role RBAC + 2FA Policies & My Account (/admin/users, /account)", "Super Admin, All Staff"],
            ["Part II — Ch. 15", "Modules 20 & 21: Analytics, SEO, Storage Orphan Cleanup & SHA-256 Backups (/analytics, /backups)", "Super Admin, IT & Marketing"],
            ["Part II — Ch. 16", "Module 22: System Configuration, Anti-Abuse, Maintenance & Cron Runner (/admin/system)", "Super Admin, Finance Officer"],
            ["Part III — Ch. 17", "Standard Operating Playbooks (Events, Finance Disputes, Newsletters & 2FA)", "Event, Finance, Marketing & Academy"],
            ["Part III — Ch. 18", "Troubleshooting Guide, Security Rules & SectorFusion Support Desk", "All Staff & IT Leads"],
        ],
        [1.15, 3.90, 1.65],
        header_hex=HEX_FOREST,
        font_size=8.2,
    )

    m.h2("Role-Based Access Control (RBAC) Responsibility Summary")
    m.table(
        ["Assigned Role", "Modules Accessible by Default", "Typical Staff Assignment"],
        [
            ["Super Admin", "All 22 modules including 37-table SHA-256 Backup & Restore, Role 2FA Enforcement, System Config, Cron Runner & Anti-Abuse Kill Switch (locked by DB trigger).", "CEO / Managing Partner / Technical Lead"],
            ["Admin", "Full operational access across CMS, Team, Services, Academy, Events, Attendance, Certificates, Finance, CRM, Newsletters, Templates, Partners, Ads, Media, Compliance & Users.", "Operations Director / Executive Assistant"],
            ["Content Manager", "Site & Page CMS, Team & Faculty Directory, Advisory Services, TSL Academy, Partners & Media, Interactive Ads, Newsletters, and Content/Media/Careers/Inquiries.", "Communications / Editorial Lead"],
            ["Event Coordinator", "Events, Badges, Waitlist & Promos, Event Passes, Venue Entrance QR, Per-Session ICAG/CPD Matrix, Front-Desk Kiosk, Walk-In Registration, Certificates & Templates.", "Academy & Summit Coordinator"],
            ["Finance Officer", "Finance & Disputes Suite (Invoices, Installments, Payment Challenges PC-TSL, Credit Notes CN-TSL, Refund & GRA Tax Policies, Multi-Gateway Webhooks), Registrations & Payment Providers.", "Accounts & Finance Officer"],
            ["Marketing Officer", "Participant CRM & Campaigns, Company Newsletter Studio, Email & SMS Templates, Interactive Ads, Partners & Media, and SEO/Conversion Funnels.", "Marketing & Outreach Lead"],
            ["Viewer", "Read-only dashboard, CMS, events, finance summaries, compliance ledgers, and monitoring analytics without write or delete privileges.", "Executive Board / Internal Auditor"],
        ],
        [1.20, 3.90, 1.60],
        font_size=8.2,
    )

    # =========================================================================
    # PART I — PUBLIC FRONTEND & ATTENDEE PORTALS
    # =========================================================================
    m.part_banner(
        "Part I",
        "Public Website and Attendee Portals (Frontend Guide)",
        "Complete scrolled walkthrough of every public route, interactive tool, and attendee self-service portal on tslsustainability.com.",
    )

    # CHAPTER 1
    m.h1("1. PLATFORM ARCHITECTURE, SECURITY SEPARATION AND NAVIGATION")
    m.body(
        "The TSL Sustainability and TSL Academy enterprise platform runs on PostgreSQL 17 (51 tables, 100% Row-Level Security, 177 policies, 229 indexes, 18 SQL migrations) paired with Supabase Storage (tsl-media bucket holding 100% WebP logos and imagery plus official PDF documents) and 25 serverless API endpoints. Every page headline, advisory practice, Academy syllabus, partner and media logo, team profile, newsletter issue, event fee, badge format, and certificate template is controlled directly from the 22-module Admin Console."
    )
    m.steps([
        ("Real-Time Live Updates Across 13 Tables", "Edits saved in the Admin Console synchronize immediately to open public sessions via Supabase Realtime with zero manual redeployment."),
        ("Strict Public / Admin Isolation", "No 'Admin Login' or /admin link appears anywhere in the public header, footer, sitemap, or 404 screen. Staff access https://tslsustainability.com/admin directly via browser bookmark."),
        ("Universal Pagination, Range Selection & Advanced Filtering", "All eight public directories (Services, Academy, Events, Insights, Newsletters, Gallery, Careers, and the 38-entry Partners/Clients/Sponsors/Media Directory) provide live search, category/tier filtering, sorting, per-page range selectors, and keyboard-accessible pagination."),
        ("Full 10-Scope Global Frontend Search (Ctrl + K)", "Clicking the navigation search icon or pressing Ctrl+K (Cmd+K on Mac) runs live hybrid PostgreSQL full-text and trigram search across all 10 scopes: Services, Academy, Events, Insights, Newsletters, Careers, Partners & Media, Team, Gallery, and Page Sections."),
        ("Ghana Act 843 Privacy, WCAG 2.2 AA & PWA Readiness", "Every public page renders the floating Accessibility Controls (text zoom, high contrast, readable font, reduced motion), the Act 843 Cookie Preference banner, and Progressive Web App support (manifest.webmanifest + sw.js) for fast repeat loads and offline pass caching."),
    ])

    # CHAPTER 2
    m.h1("2. COMPLETE PUBLIC WEBSITE AND ATTENDEE PORTAL WALKTHROUGH", page_break=True)

    m.h2("2.1 Homepage Full Scroll Tour (/)")
    m.body(
        "The Homepage is organized into six high-clarity vertical bands managed dynamically from /admin/cms, /admin/services, /admin/academy, /admin/events, /admin/partners, and /admin/content. Lapsed workshops and expired promotional banners automatically hide from the Homepage so subsequent sections flow cleanly upward without leaving stale dates on screen."
    )
    m.screenshot("01a-frontend-home-hero-services.png", "Homepage Top Band (/) — Institutional Hero, Overflow-Proof Navigation Bar, ISSB Training Partner Highlights, and Core ESG Advisory Services.")
    m.screenshot("01b-frontend-home-impact-academy.png", "Homepage Scrolled Band 2 (/) — Institutional Impact Platforms and TSL Academy Executive Programmes Showcase.")
    m.screenshot("01c-frontend-home-events-summit.png", "Homepage Scrolled Band 3 (/) — Active Upcoming Events (auto-hiding lapsed dates) and Summit Photo Gallery Preview.")
    m.screenshot("01d-frontend-home-roadmap-why-tsl.png", "Homepage Scrolled Band 4 (/) — Redesigned Light-Surface Ghana ICAG IFRS S1 & S2 Regulatory Compliance Timeline (01 to 04 Stepper) and Why Choose TSL.")
    m.screenshot("01e-frontend-home-insights-cta.png", "Homepage Scrolled Band 5 (/) — Latest Technical Insights, Thought Leadership, and Executive Consultation Request CTA.")
    m.screenshot("01f-frontend-home-carousel-footer.png", "Homepage Lower Band (/) — Continuous Infinite Partners, Clients, Corporate Sponsors & Media Carousel (with Pause Control & Filter Chips) and Dark Forest Footer.")

    m.h2("2.2 Full 10-Scope Global Search Modal (Ctrl + K)")
    m.body(
        "Typing any keyword — such as an institutional partner ('PwC'), media house ('Joy News'), executive name ('Shelter'), newsletter issue ('TSL-NL-2026-01'), or IFRS topic — executes public.search_tsl_content() and displays deduplicated matches grouped with clickable scope chips and official logo thumbnails. Selecting a partner result navigates directly to /about?partner=<slug>#live-partners and opens its Spotlight Logo Zoom Modal."
    )
    m.screenshot("01g-frontend-global-search-modal.png", "10-Scope Global Search Modal (Ctrl + K) displaying live deduplicated results for 'PwC' across Partners, Gallery, Insights, Events, and Page Sections.")

    m.h2("2.3 About TSL Sustainability, Leadership Team, 38-Logo Directory & Media Coverage (/about)")
    m.body(
        "The About page combines TSL Sustainability's institutional heritage, Founder's Message, Vision, Mission, Four Commitments, all eight official Leadership & Core Specialist profiles (synced from /admin/team), the full 38-logo Partners, Clients & Corporate Sponsors directory with Search, Classification pills, Tier filter, Sort, Per-Page controls, and a native light-dismiss Spotlight Logo Zoom dialog, followed by the live Admin-backed Press & Broadcast Media Coverage strip (#in-the-media) featuring Ghana's six leading outlets and TSL's Accra office GhanaPostGPS card."
    )
    m.screenshot("02a-frontend-about-story-founder.png", "About Page Top (/about) — Institutional Overview, Corporate Story, and Founder's Message.")
    m.screenshot("02b-frontend-about-vision-team.png", "About Page Scrolled (/about#team) — Guiding Commitments and Eight Official Executive Leadership & Specialist Profiles.")
    m.screenshot("02c-frontend-about-partners-directory.png", "About Page Scrolled (/about#live-partners) — 38-Entry Partners, Clients & Sponsors Directory with Search, Classification Filters, Sort, and Pagination.")
    m.screenshot("02d-frontend-about-partner-spotlight-modal.png", "About Page Interactive Dialog — Native Light-Dismiss Partner Logo Zoom Spotlight Modal displaying high-resolution logo, tier details, and official website link.")
    m.screenshot("02e-frontend-about-media-office.png", "About Page Lower Section (/about#in-the-media) — Admin-Backed Ghanaian Press & Broadcast Media Coverage (6 Official Media Logos + Channel Tags) and Accra Office Details.")

    m.h2("2.4 Advisory Services Directory (/services) and Practice Detail (/services/:slug)")
    m.body(
        "Visitors browse all 13 TSL Sustainability ESG and Assurance advisory practice areas with category filtering and pagination. Clicking any practice card opens its dedicated landing page (/services/:slug) displaying scope deliverables, methodology phases, regulatory alignment, and a direct Request Proposal button."
    )
    m.screenshot("03a-frontend-services-directory.png", "Advisory Services Directory (/services) dynamically populated from /admin/services across all 13 ESG & Assurance practices.")
    m.screenshot("03b-frontend-service-detail.png", "Advisory Service Detail Page (/services/:slug) detailing technical deliverables, stakeholder outcomes, and RFP engagement CTA.")

    m.h2("2.5 ESG Knowledge Hub & 6-Question Ghana ICAG IFRS S1/S2 Readiness Checker (/esg)")
    m.body(
        "The ESG Knowledge Hub provides TSL's authoritative Ghanaian regulatory guide covering the 2024–2026 Voluntary phase, 1 January 2027 Mandatory SPIE adoption, 1 January 2028 OMA adoption, Scope 1 & 2 GHG boundaries, and ISSA 5000 limited assurance. Scrolling to #readiness-checker launches the interactive 6-Question Ghana ICAG IFRS S1 & S2 Readiness Checker: executives select their regulated entity category, fiscal year-end, and maturity level across four governance/data pillars to receive an instant mandatory filing deadline, readiness score, prioritized gap roadmap, and tailored TSL advisory & Academy recommendations."
    )
    m.screenshot("04a-frontend-esg-hub-roadmap.png", "ESG Knowledge Hub (/esg) — Three ESG Pillars, Ghana ICAG Mandatory IFRS S1/S2 Adoption Roadmap, and ISSA 5000 Assurance Overview.")
    m.screenshot("04b-frontend-esg-readiness-scorecard.png", "ESG Hub Scrolled (/esg#readiness-checker) — Completed 6-Question Ghana ICAG IFRS S1/S2 Readiness Checker Scorecard with live maturity rating and action plan.")

    m.h2("2.6 TSL Academy Executive Programmes (/academy) and Syllabus Detail (/academy/:slug)")
    m.body(
        "TSL Academy showcases all 9 executive training programmes across In-Person, Virtual, and Hybrid formats with an interactive GHS/USD currency toggle (powered by the Admin FX Rate), built-in Corporate Group Quote Estimator, delivery-mode filters, and pagination. Individual programme pages (/academy/:slug) present full curriculum modules, CPD credit hours, faculty profiles, a Print Syllabus button, and a CAPTCHA-guarded corporate training inquiry modal."
    )
    m.screenshot("05a-frontend-academy-directory.png", "TSL Academy Portal (/academy) displaying all 9 executive programmes, delivery filters, GHS/USD currency switcher, and group quote estimator.")
    m.screenshot("05b-frontend-academy-program-detail.png", "TSL Academy Programme Detail (/academy/:slug) showing full syllabus, learning outcomes, Print Syllabus action, and corporate nomination dialog.")

    m.h2("2.7 Events Directory, Detail Page and Multi-Delegate Registration Modal (/events)")
    m.body(
        "The Events Hub separates active Upcoming Events from the Past Events Archive with pagination, category filters, and one-click RFC 5545 Calendar Sync (Google Calendar, Outlook, Apple Calendar, .ics download). On any open Event Detail page (/events/:slug), clicking 'Register Individual or Group' opens the guided Registration Modal featuring single or multi-delegate corporate rosters, automatic early-bird and 10% group discounts (3+ delegates), promo code redemption, explicit Refund & Cancellation Policy acceptance, and the event's configured payment mode (Online Checkout + Invoice, Invoice / Bank Transfer Only, or Complimentary)."
    )
    m.screenshot("06a-frontend-events-directory.png", "Workshops, Summits & Events Directory (/events) displaying open cohorts, past archive toggle, filters, and pagination.")
    m.screenshot("06b-frontend-event-detail.png", "Event Detail Page (/events/:slug) showcasing cohort schedule, fee structure, sponsor strip, calendar sync, and Register CTA.")
    m.screenshot("07a-frontend-event-registration-modal.png", "Event Registration & Payment Modal showing delegate roster inputs, promo code redemption, refund policy notice, and payment selection.")

    m.callout(
        "Instant Sequential Invoices, QR Passes & 6-Digit PINs",
        "Upon completing a registration, delegates immediately receive their sequential invoice number (INV-TSL-YYYY-NNNN), registration code, scannable QR pass, and 6-digit feature-phone check-in PIN, and can print an official A4 Invoice or Receipt directly from the confirmation screen or later via /my-pass.",
    )

    m.h2("2.8 Technical Insights (/news) and Public Company Newsletters Archive (/newsletters)")
    m.body(
        "TSL's editorial technical memos live at /news (/insights), while periodic institutional Company Newsletters live in the dedicated Public Newsletters Archive at /newsletters. Visitors search and filter sent public editions by Edition Type (Quarterly Briefing, Regulatory Alert, Academy Digest, Special Report) with full pagination. Clicking 'Read Edition' opens a printable A4 Reader Modal with Print / Save A4 PDF, PDF Attachment Download (when uploaded), and Copy Link controls."
    )
    m.screenshot("08a-frontend-insights-news.png", "Technical Insights & News (/news) featuring category filtering, search, pagination, and OpenGraph article sharing.")
    m.screenshot("08b-frontend-newsletters-archive.png", "Public Company Newsletters Archive (/newsletters) displaying published institutional editions (TSL-NL-2026-01), filters, and per-page range selector.")
    m.screenshot("08c-frontend-newsletter-reader-modal.png", "Public Newsletter Reader Modal showing formatted edition content, Print / Save A4 PDF action, and shareable link.")

    m.h2("2.9 Photo Gallery (/gallery), Careers (/careers) and Contact / RFP Desk (/contact)")
    m.body(
        "WebP summit and workshop photo albums (/gallery), all 24 Accra Hybrid career roles with structured JobPosting metadata (/careers), and the Contact & Request for Proposal Desk (/contact) are administered live from /admin/content and /admin/cms. Every public form is protected by PublicFormGuard (Cloudflare Turnstile or built-in cryptographic SVG arithmetic CAPTCHA, hidden honeypot, submission timing check, and persistent IP rate limits). The Contact page also honors Admin GhanaPostGPS visibility settings."
    )
    m.screenshot("09a-frontend-gallery.png", "Photo Gallery (/gallery) rendering WebP event photography albums from Supabase Storage with lightbox viewing and pagination.")
    m.screenshot("10a-frontend-careers.png", "Careers Portal (/careers) indexing all 24 Accra Hybrid roles with department filters, pagination, and online application dialogs.")
    m.screenshot("11a-frontend-contact-rfp.png", "Contact & Request for Proposal Desk (/contact) protected by dual-mode CAPTCHA and anti-abuse rate limiting.")
    m.screenshot("11b-frontend-contact-office-gps.png", "Contact Page Scrolled (/contact) displaying Accra office location, configurable GhanaPostGPS digital address, and direct telephone/email links.")

    m.h2("2.10 Delegate Self-Service Portal (/my-pass — 3 Dedicated Tabs)")
    m.body(
        "The Delegate Self-Service Portal (/my-pass) eliminates routine support emails by letting attendees manage their entire event journey across three tabs: (1) Pass & Receipt Lookup — retrieve registration QR pass, 6-digit PIN, multi-day session check-in badges, printable A4 Invoice/Receipt, issued Certificate link, and offline localStorage pass caching for low-signal venues; (2) Course Evaluation — submit post-training NPS ratings and faculty feedback; and (3) Payment Challenges & Refund Policy — review TSL's official cancellation/refund tiers, submit a formal payment dispute (e.g., debited but not reflected with 48-hour SLA, duplicate charge, or refund request generating case ID PC-TSL-YYYY-NNNN), and track real-time finance team resolution status."
    )
    m.screenshot("12a-frontend-mypass-lookup.png", "Delegate Self-Service Portal (/my-pass) — Tab 1: Pass, Multi-Day Session Badges, Offline Cache & Official Receipt Lookup.")
    m.screenshot("12b-frontend-mypass-evaluation.png", "Delegate Self-Service Portal (/my-pass?tab=survey) — Tab 2: Post-Workshop Course Evaluation & Net Promoter Score (NPS) Submission.")
    m.screenshot("12c-frontend-mypass-dispute-refund.png", "Delegate Self-Service Portal (/my-pass?tab=dispute) — Tab 3: Payment Challenge & Refund Request Intake, Refund Tier Policy, and Live Case Tracker.")

    m.h2("2.11 Public Certificate Check (/verify), Opt-Out (/unsubscribe), Mobile Check-In (/checkin) & Maintenance Mode")
    m.body(
        "Employers and regulators confirm any TSL Academy credential at /verify/:code with instant Print, 300 DPI PDF, and 300 DPI PNG export. Email and SMS recipients exercise Ghana Act 843 / RFC 8058 opt-out rights at /unsubscribe. Arriving venue delegates scan the printed entrance QR standee to check in on any smartphone at /checkin (390x844 mobile-first layout). Whenever Full Maintenance Mode is activated from /admin/system, visitors see the zero-flash Maintenance Screen with direct Accra office contacts while /admin remains open to staff."
    )
    m.screenshot("13a-frontend-verify-certificate.png", "Public Certificate Confirmation Portal (/verify/TSL-CERT-2026-IFRS-0001) displaying the full multi-signatory credential and 300 DPI export actions.")
    m.screenshot("14a-frontend-unsubscribe.png", "RFC 8058 One-Click Email & SMS Opt-Out Portal (/unsubscribe) recording Ghana Act 843 consent updates to opt_out_logs.")
    m.screenshot("15a-frontend-venue-checkin-mobile.png", "Mobile-First Venue Entrance Self-Check-In Portal (/checkin at 390x844) with active event selector, session picker, and instant check-in.", width_inches=2.65)
    m.screenshot("15b-frontend-maintenance-mode.png", "Zero-Flash Maintenance Mode Public Screen showing scheduled maintenance window and clickable Accra office contacts.")

    # =========================================================================
    # PART II — ADMIN CONSOLE OPERATIONS MANUAL (ALL 22 MODULES)
    # =========================================================================
    m.part_banner(
        "Part II",
        "Admin Console Operations Manual (All 22 Modules)",
        "Complete screen-by-screen Standard Operating Procedures for all 22 Keep-Alive Admin Console modules, security controls, and export engines.",
    )

    # CHAPTER 3
    m.h1("3. ADMIN SIGN-IN, TOTP 2FA AND KEEP-ALIVE WORKSPACE")
    m.body(
        "Navigate directly to https://tslsustainability.com/admin in Chrome, Edge, Safari, or Firefox. Enter your official TSL staff email and password, then click 'Sign In to Admin Console'. If your assigned role enforces Two-Factor Authentication (AAL2), you will be prompted for your 6-digit Authenticator app code immediately after password sign-in."
    )
    m.screenshot("16a-admin-login.png", "Direct-URL Admin Console Sign-In Screen (/admin) with TSL branding and self-service Forgot Password workflow.")
    m.steps([
        ("First-Time Invite & Self-Service Password Recovery", "New staff onboard via /admin/accept-invite. Forgotten passwords recover cleanly via /admin/forgot-password and /admin/reset-password with strong complexity enforcement."),
        ("Keep-Alive Workspace & Draft Safety", "All 22 Admin modules stay mounted in memory once visited. Switching browser tabs or navigating to another Admin screen to look up an invoice or delegate record preserves unsaved drafts and open dialogs intact."),
        ("Universal Pagination, Search & Range Controls", "Every tabular and grid module across the Admin Console offers consistent search, structured filters, per-page range selectors (10/25/50/100 for tables; 12/24/48/96 for card grids), and CSV export."),
        ("Quick Command Palette (Ctrl + K) & Density Toggle", "Press Ctrl+K from any module to jump straight to any of the 22 modules, launch the Full-Screen Kiosk, or toggle Comfortable/Compact row density."),
        ("Explicit Confirmation Gates", "Every high-impact action (deletions, refunds, certificate revocations, Maintenance Mode, Email Kill Switch, Storage Orphan Purge, and Backup Restore) requires explicit confirmation in an accessible modal dialog."),
    ])

    # CHAPTER 4
    m.h1("4. MODULE 01: OPERATIONS OVERVIEW DASHBOARD (/admin)", page_break=True)
    m.body(
        "Module 01 is TSL's live executive command center summarizing collected fee revenue (GHS), open events, registered and checked-in delegates, active ad CTR, CRM subscribers, pending inquiries, valid certificates, open payment challenges, seat utilization progress bars, and real-time Paystack/Brevo/SMS provider health."
    )
    m.screenshot("17a-admin-dashboard-top.png", "Module 01a — Operations Overview Dashboard (/admin) top section showing real-time executive KPIs and header operational status indicators.")
    m.screenshot("17b-admin-dashboard-lower.png", "Module 01b — Operations Overview Dashboard (/admin) scrolled lower section displaying cohort seat utilization, recent operational activity, and provider health.")
    m.steps([
        ("Monitor Header Status Pills", "The top bar displays live Operational vs. Maintenance status plus an amber Inbox count whenever unread Contact/RFP inquiries or accessibility reports await triage."),
        ("Review Provider Health Before Event Launches", "Confirm Paystack, Brevo SMTP/API, and SMS gateways show healthy check statuses prior to opening registration or sending newsletter broadcasts."),
        ("Click Any KPI Card to Drill Down", "Use quick links or Ctrl+K to jump straight into Finance, Events, Attendance, or Compliance ledgers."),
    ])

    # CHAPTER 5
    m.h1("5. MODULE 02: REAL-TIME SITE & PAGE CMS (/admin/cms)", page_break=True)
    m.body(
        "Module 02 controls all seeded page sections across the public website, Header & Footer navigation menus, Global Organization Settings, Brand Logos, Social Media links, SEO defaults, GhanaPostGPS visibility toggles, downloadable Company Profile PDF, indicative GHS/USD Exchange Rate, and dynamic /robots.txt AI-crawler directives."
    )
    m.screenshot("18a-admin-cms-sections.png", "Module 02a — Site & Page CMS (/admin/cms) listing page-filterable content sections with live publish badges and section editors.")
    m.screenshot("19a-admin-cms-settings.png", "Module 02b — Brand & Global Settings (/admin/cms?tab=settings) scrolled to GhanaPostGPS contact visibility controls, Company Profile PDF upload, and FX Rate configuration.")
    m.steps([
        ("Edit Page Copy & Media Live", "Filter by Page (Home, About, Services, ESG, Academy, Events, Contact), click 'Edit', update text or upload WebP photography, and click 'Save Section' to publish immediately via Realtime."),
        ("Toggle GhanaPostGPS Contact Visibility", "In Brand & Global Settings, enter TSL's Accra GhanaPostGPS digital address and toggle whether it renders in the site footer and Contact page."),
        ("Upload Company Profile PDF & Set Indicative FX Rate", "Upload the latest TSL Corporate Profile PDF (served on public download links) and update the indicative GHS-to-USD exchange rate used by the Academy currency switcher and Finance policy."),
    ])

    # CHAPTER 6
    m.h1("6. MODULES 03 & 04: ADVISORY SERVICES AND TSL ACADEMY", page_break=True)
    m.h2("6.1 Module 03: Advisory Services Manager (/admin/services)")
    m.body(
        "Manage all 13 ESG, GHG Accounting, IFRS S1/S2 Readiness, Green Finance, and ISSA 5000 Assurance practices. Records published here automatically synchronize to /services, /services/:slug, /sitemap.xml, 10-scope Global Search, and the public AI MCP server."
    )
    m.screenshot("20a-admin-services.png", "Module 03 — Advisory Services Manager (/admin/services) managing all 13 ESG consulting practices with search, sort order, and featured toggles.")

    m.h2("6.2 Module 04: TSL Academy Manager (/admin/academy)")
    m.body(
        "Administer all 9 executive training programmes across In-Person, Virtual, and Hybrid delivery modes, including structured syllabus modules, CPD hours, pricing tiers, target audiences, faculty leads, and WebP cover photography."
    )
    m.screenshot("21a-admin-academy.png", "Module 04 — TSL Academy Manager (/admin/academy) governing executive training curricula, delivery formats, and pricing guidance.")
    m.steps([
        ("Add or Update a Practice or Programme", "Click '+ New Service' or '+ New Programme', complete title, URL slug, summary, deliverables or curriculum modules, upload a WebP cover image, and enable 'Published'."),
        ("Control Ordering & Homepage Promotion", "Adjust numeric 'Sort Order' (ascending priority) and toggle 'Featured' to highlight flagship IFRS S1/S2 cohorts on the Homepage."),
    ])

    # CHAPTER 7
    m.h1("7. MODULE 05: EVENTS, REGISTRATIONS, BADGES, WAITLIST & PROMOS (/admin/events)", page_break=True)
    m.body(
        "Module 05 orchestrates the complete event lifecycle across six tabs: Events Catalogue, Registrations & Invoices, Check-In & Physical Badge Studio, Waitlist Management, Promo Codes, and Post-Event Feedback Surveys."
    )
    m.screenshot("22a-admin-events-overview.png", "Module 05a — Events Operations Catalogue (/admin/events) managing cohorts, seat caps, early-bird/group pricing, and per-event payment modes.")
    m.screenshot("23a-admin-events-registrations.png", "Module 05b — Registrations & Invoices Tab (/admin/events?tab=registrations) with walk-in booking, A4 Invoice modal trigger, email dispatch, and payment reconciliation.")
    m.screenshot("24a-admin-events-badges.png", "Module 05c — International Physical Name Badge & Lanyard Tag Studio (/admin/events?tab=badges) supporting 8 print standards, role bands, and sponsor strips.")
    m.screenshot("24b-admin-events-waitlist-promos.png", "Module 05d — Promo Codes, Discount Rules, Waitlist & Post-Event Surveys Tab (/admin/events?tab=promos) managing institutional discount vouchers and redemption caps.")
    m.steps([
        ("Configure Per-Event Payment Modes & Group Pricing", "Choose Online Checkout + Invoice, Invoice / Bank Transfer Only, or Complimentary/Free registration, alongside Early-Bird cutoffs and automatic 10% group discounts (3+ delegates)."),
        ("Issue, Print & Email Sequential Invoices", "Click the Invoice button on any registration to preview INV-TSL-YYYY-NNNN, print exact 1-page A4 output, email it directly to the corporate billing contact, or reconcile payment status."),
        ("Design & Print International Physical Badges", "Choose from 8 standards (90x125mm TSL Pouch, ISO 7810 CR80 PVC Landscape/Portrait, ISO A6 Summit, 4x6 Thermal Fanfold, 4x3 Lanyard, 62x100mm Adhesive Thermal Label, or Custom mm) and select Single Thermal/PVC or Multi-Up A4 Sheet with hairline crop marks."),
        ("Manage Promo Codes, Waitlists & Surveys", "Create percentage or fixed-amount institutional promo codes with expiry dates and usage caps, promote waitlisted delegates when seats open, and review post-workshop NPS feedback."),
    ])

    # CHAPTER 8
    m.h1("8. MODULES 06 & 07: ATTENDANCE DESK, VENUE QR, ICAG/CPD MATRIX & KIOSK", page_break=True)
    m.body(
        "Module 06 (/admin/attendance) and Module 07 (/admin/kiosk) run venue arrival desks across smartphones, basic feature phones, walk-in registrations, and multi-day executive workshops requiring formal ICAG/CPD regulator sign-in evidence."
    )
    m.screenshot("25a-admin-attendance-passes.png", "Module 06a — Event Passes & Attendance Desk (/admin/attendance) showing pass search, live Badge Print Queue, Venue Entrance QR, and Walk-In Desk actions.")
    m.screenshot("26a-admin-attendance-venue-qr.png", "Module 06b — Venue Entrance Self-Check-In QR Modal with All-Live or Single-Event mode, printable A4 standee, and mobile /checkin preview link.")
    m.screenshot("26b-admin-attendance-session-matrix.png", "Module 06c — Per-Session Attendance Matrix & ICAG/CPD Regulator Sign-In Sheet (/admin/attendance?tab=register) supporting multi-day tracking, official A4 sign-in printing, and CSV export.")
    m.screenshot("27a-admin-kiosk.png", "Module 07 — Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) built for rapid lobby QR/barcode scanning, 6-digit PIN lookup, and instant thermal/PVC badge printing.")
    m.steps([
        ("Print the A4 Venue Entrance QR Standee", "Before doors open, click 'Venue Entrance QR', choose Single Event or All Live Events, and print the A4 standee. Delegates scanning it at /checkin appear immediately in the live Badge Print Queue."),
        ("Run Multi-Day Session Attendance Tracking", "Switch the active session label (e.g., Day 1 Morning, Day 1 Afternoon, Day 2 Practical Lab) before scanning so every check-in stamps the exact session in attendance_logs."),
        ("Export Official ICAG / CPD Regulator Sign-In Sheets", "Open the Attendance Register tab (?tab=register) to view the Per-Session Attendance Matrix across all workshop days. Click 'Print Official A4 ICAG/CPD Sign-In Sheet' for stamped signature sheets or 'Export ICAG/CPD CSV' for regulator submission."),
        ("Check In Feature-Phone & Walk-In Guests", "Click '+ Walk-In / Feature Phone' or enter a delegate's 6-digit SMS PIN in /admin/kiosk to log arrival and trigger instant lanyard badge printing."),
    ])

    # CHAPTER 9
    m.h1("9. MODULE 08: CERTIFICATES STUDIO, 300 DPI EXPORT & BATCH ZIP (/admin/certificates)", page_break=True)
    m.body(
        "Module 08 designs unlimited custom certificate templates per event type (Executive Workshop, Summit, Masterclass, Webinar, Clinic, Conference, Training), switches cleanly between Digital Signatures and Manual Wet-Ink Signing, bulk-issues credentials to checked-in attendees, emails 300 DPI PDF certificates directly to graduates, and generates single-click Event Batch .zip archives."
    )
    m.screenshot("28a-admin-certificates-designer.png", "Module 08a — Multi-Event Certificates Library (/admin/certificates) displaying event-type filter pills, layout templates, and Bulk Issue controls.")
    m.screenshot("28b-admin-certificates-preview.png", "Module 08b — Live 300 DPI WYSIWYG Certificate Preview & 1-to-3 Signatory Builder showing Digital vs. Manual Wet-Ink signing controls.")
    m.screenshot("29a-admin-certificates-issued.png", "Module 08c — Issued Certificates Registry (/admin/certificates?tab=issued) featuring paginated graduate search, Email 300 DPI PDF button, Event Batch ZIP download, and revocation controls.")
    m.steps([
        ("Configure Layout Preset & Signatory Mode", "Choose Classic Institutional, Modern Executive, Gold Seal Summit, or Minimal Academic in A4 Landscape or Portrait. Add 1–3 signatories with transparent PNG/WebP signatures and toggle the master 'Digital Signatures / Manual Wet-Ink Signing' switch as needed."),
        ("Bulk Issue Credentials to Checked-In Delegates", "After a cohort closes, click 'Bulk Issue Checked-In', select the event and template, and issue unique verifiable codes (TSL-CERT-YYYY-XXXX) with QR verification URLs to every attended participant."),
        ("Email 300 DPI PDFs & Download Event Batch .zip", "From the Issued Registry (?tab=issued), click 'Email 300 DPI PDF' on any row (or batch-send to all recipients) to dispatch crisp press-grade PDF credentials via Brevo, or click 'Download Event Batch (.zip)' to archive every 300 DPI certificate PDF in one structured zip file for print houses or corporate HR."),
    ])

    # CHAPTER 10
    m.h1("10. MODULES 09, 10 & 11: CRM, COMPANY NEWSLETTER STUDIO & TEMPLATES", page_break=True)
    m.h2("10.1 Module 09: Participant CRM & Campaigns (/admin/marketing)")
    m.body(
        "Deduplicated participant contacts captured from registrations, Academy inquiries, and newsletter sign-ups live in /admin/marketing with explicit email/SMS opt-in tracking, tagging, pagination, CSV export, and targeted Email & SMS campaign broadcasts."
    )
    m.screenshot("30a-admin-marketing-crm.png", "Module 09 — Participant CRM & Campaigns (/admin/marketing) showing deduplicated contacts, opt-in flags, filters, and broadcast tools.")

    m.h2("10.2 Module 10: Company Newsletter Studio (/admin/newsletters)")
    m.body(
        "Module 10 provides a complete institutional publishing studio for TSL Sustainability periodic briefings and digests (sequential issue numbers TSL-NL-YYYY-NN). Staff author issues in Markdown with WebP cover photography and optional PDF attachments, preview responsive Desktop and Mobile branded HTML email layouts via /api/newsletters, send authenticated Test Emails, publish directly to the public /newsletters archive, schedule automated cron delivery, or trigger cursor-resumable chunked broadcasts with Ghana Act 843 one-click unsubscribe links."
    )
    m.screenshot("30b-admin-newsletters-editions.png", "Module 10a — Company Newsletter Studio (/admin/newsletters) displaying KPI summary cards, sequential issues (TSL-NL-2026-01, TSL-NL-2027-01), search, filters, and pagination.")
    m.screenshot("30c-admin-newsletters-preview.png", "Module 10b — Live Branded HTML Email Preview Dialog rendered via /api/newsletters with Desktop/Mobile viewport toggle and Send Test Email control.")
    m.screenshot("30d-admin-newsletters-subscribers.png", "Module 10c — Newsletter Subscribers Tab (/admin/newsletters?tab=subscribers) managing opted-in recipients, segmentation tags, quick subscriber addition, and pagination.")
    m.steps([
        ("Compose a New Institutional Edition", "Click '+ New Edition', enter headline, Edition Type, Markdown content, upload a WebP cover image and optional PDF report attachment, and select target audience (All Opted-In Subscribers, Event Alumni, Advisory Leads, or Tagged Segment)."),
        ("Review Desktop/Mobile HTML Preview & Send Test", "Click the 'Preview Email HTML' action on any draft edition to confirm typography, logo header, and Act 843 footer in both Desktop and Mobile frames, then send a Test Email to your own inbox."),
        ("Broadcast or Schedule Automated Delivery", "Either click 'Send Now' (chunked cursor-resumable delivery with live progress) or set a future Scheduled Date/Time so /api/cron-jobs dispatches the edition automatically and publishes it to /newsletters."),
    ])

    m.h2("10.3 Module 11: Custom Email & SMS Template Studio (/admin/templates)")
    m.body(
        "Manage all transactional Email and GSM-7 SMS templates with clickable {{merge_tag}} insertion chips, sandboxed HTML preview, live GSM-7 vs. UCS-2 SMS segment counter, active/default trigger assignment, and authenticated Test Send."
    )
    m.screenshot("31a-admin-templates.png", "Module 11 — Custom Email & SMS Template Studio (/admin/templates) with paginated template list, channel/trigger filters, merge tags, and GSM-7 counter.")
    m.callout(
        "Keeping Ghana SMS Spend Efficient with GSM-7 Encoding",
        "Keep SMS templates strictly in plain GSM-7 text without emojis or special symbols (160 characters per single SMS segment). Unicode characters cut segment capacity to 70 characters and double gateway credit usage. Always check the live GSM-7 badge before saving.",
        warning=True,
    )

    # CHAPTER 11
    m.h1("11. MODULES 12 & 13: PARTNERS & MEDIA DIRECTORY AND TEAM & FACULTY", page_break=True)
    m.h2("11.1 Module 12: Partners, Clients, Sponsors & Media Manager (/admin/partners)")
    m.body(
        "Module 12 governs all 38 live institutional Partners, Clients, Corporate Sponsors, and Press & Broadcast Media outlets (38/38 official WebP logos stored in tsl-media/partners/ with zero external hotlinks). Staff toggle between Visual Card Grid (with 12/24/48/96 pagination) and Data Table views, assign one of 9 tiers, set Media Channel badges (TV, Radio, Print & Digital, Digital, TV & Radio) for media partners, reorder display priority, and control Homepage carousel visibility."
    )
    m.screenshot("32a-admin-partners-grid.png", "Module 12a — Partners, Clients, Sponsors & Media Manager (/admin/partners) Card Grid displaying live WebP logos and 12/24/48/96 pagination bar.")
    m.screenshot("32b-admin-partners-media-channel.png", "Module 12b — Partners Manager filtered to Media Partners displaying all 6 official Ghanaian press & broadcast WebP logos with Media Channel badges.")

    m.h2("11.2 Module 13: Team & Faculty Directory (/admin/team)")
    m.body(
        "Module 13 administers all eight official TSL Leadership & Core Specialist profiles with biographies, credentials, executive roles, certificate signatory alignment, pagination, and a Batch Portrait Dropzone that converts uploaded executive headshots to crisp WebP and synchronizes directly to /about#team."
    )
    m.screenshot("32c-admin-team-faculty.png", "Module 13 — Team & Faculty Directory (/admin/team) managing all 8 official executive/specialist profiles, Batch Portrait Upload, and live About page sync.")

    # CHAPTER 12
    m.h1("12. MODULE 14: FINANCE, INVOICING, PAYMENT CHALLENGES & REFUND POLICIES (/admin/finance)", page_break=True)
    m.body(
        "Module 14 is TSL's dedicated financial operations and dispute resolution console structured across five tabs: Invoices & Partial Installments, Payment Challenges & Disputes Desk, Credit Notes, Refund & Ghana GRA Tax Policies, and Multi-Gateway Webhooks Audit."
    )
    m.screenshot("33a-admin-finance-invoices.png", "Module 14a — Finance & Billing Console (/admin/finance) showing revenue KPIs, sequential invoices (INV-TSL-YYYY-NNNN), partial installment tracking, and CSV export.")
    m.screenshot("33b-admin-finance-challenges.png", "Module 14b — Payment Challenges & Disputes Desk (/admin/finance?tab=challenges) managing PC-TSL-YYYY-NNNN cases, 48-hour SLA alerts, 1-click Reconcile, Refund Approval, and A4 Case Dossier print.")
    m.screenshot("33c-admin-finance-policies.png", "Module 14c — Refund Policy & Ghana GRA Tax Configuration (/admin/finance?tab=policies) setting cancellation refund tiers, GRA TIN, itemized VAT/NHIL/GETFund/COVID rates, and indicative GHS/USD FX rate.")
    m.screenshot("33d-admin-finance-credit-webhooks.png", "Module 14d — Credit Notes (CN-TSL-YYYY-NNNN) & Multi-Gateway Webhook Audit (/admin/finance?tab=webhooks) tracing Paystack, Stripe, Flutterwave, and Hubtel settlement events.")
    m.steps([
        ("Track Full & Partial Corporate Installments", "Open the Invoices tab to log corporate bank deposits or partial installments against any INV-TSL-YYYY-NNNN invoice; remaining balances recalculate automatically and transition to Paid once settled."),
        ("Resolve Payment Challenges Within the 48-Hour SLA", "In the Payment Challenges tab (?tab=challenges), filter open PC-TSL-YYYY-NNNN cases (Deducted Not Reflected, Duplicate Charge, Refund Request, Bank Transfer Uncredited). Use 'Reconcile & Mark Paid' when bank/Paystack settlement is confirmed, or 'Approve Refund & Issue Credit Note' to generate CN-TSL-YYYY-NNNN and trigger the Paystack Refund API automatically."),
        ("Print Formal A4 Case Dossiers & Financial CSVs", "Open any payment challenge row and click 'Print A4 Case Dossier' for audit committee or bank chargeback documentation, and export filtered invoice or credit-note registers to CSV."),
        ("Maintain Refund Tiers & Ghana GRA Tax Policy", "In the Policies tab (?tab=policies), configure TSL's official cancellation notice windows (e.g., 14+ days full refund, 7–13 days 50% refund or credit transfer, under 7 days delegate substitution), GRA TIN, tax lines, and invoice bank account details."),
    ])

    # CHAPTER 13
    m.h1("13. MODULES 15, 16 & 17: ADS, CONTENT & MEDIA LIBRARY, AND COMPLIANCE", page_break=True)
    m.h2("13.1 Module 15: Interactive Ad Campaigns (/admin/ads)")
    m.body(
        "Schedule Announcement Bars, Hero Spotlights, Inline Banners, Slide-In Cards, and Modal Offers with automatic start/end expiry (enforced live and via /api/cron-jobs), countdown timers, target route rules, and real-time impression/click CTR tracking."
    )
    m.screenshot("34a-admin-ads.png", "Module 15 — Interactive Ad Campaigns Manager (/admin/ads) showing active placements, scheduling dates, auto-expired campaign status, and CTR metrics.")

    m.h2("13.2 Module 16: Content, Media Library, Careers & Inquiries (/admin/content)")
    m.body(
        "Manage Insights articles, paginated WebP Photo Gallery albums, 24 Accra Hybrid Career postings, and Contact/RFP/Academy Inquiries across four unified tabs with protected check_media_references() deletion checks across all 16 referencing tables."
    )
    m.screenshot("35a-admin-content-news.png", "Module 16a — Content & Media Library (/admin/content) managing Technical Insights, editorial status, and SEO slugs.")
    m.screenshot("35b-admin-content-gallery-grid.png", "Module 16b — Paginated Media Gallery Grid (/admin/content?tab=gallery) with batch WebP upload and protected 'In Use' reference badges.")

    m.h2("13.3 Module 17: Compliance & Accessibility (/admin/compliance)")
    m.body(
        "Audit persistent Ghana Data Protection Act, 2012 (Act 843) cookie consent receipts, Global Privacy Control signals, RFC 8058 Email/SMS opt-out logs, and WCAG 2.2 AA Accessibility Feedback tickets."
    )
    m.screenshot("36a-admin-compliance.png", "Module 17 — Compliance & Governance Console (/admin/compliance) tracking Act 843 consent records, opt-outs, and accessibility tickets.")

    # CHAPTER 14
    m.h1("14. MODULES 18 & 19: USERS, RBAC + 2FA POLICIES AND MY ACCOUNT", page_break=True)
    m.h2("14.1 Module 18: Users, 8-Role RBAC & Role 2FA Enforcement (/admin/users)")
    m.body(
        "Onboard staff via secure email invites, assign or rotate roles, review each user's live TOTP 2FA enrollment badge, edit the 8-role x 25-permission matrix atomically, and toggle role-level mandatory Two-Factor Authentication (mfa_required_roles) so privileged roles such as Super Admin and Finance Officer always require AAL2 authenticator codes."
    )
    m.screenshot("37a-admin-users-rbac.png", "Module 18 — Users & RBAC (/admin/users?tab=roles) displaying the Interactive 8-Role x 25-Permission Matrix and Role-Based Mandatory 2FA Enforcement toggles.")
    m.callout(
        "Permanent Super Admin Database Safeguards",
        "PostgreSQL triggers permanently protect all 25 permissions on super_admin and block any request attempting to demote, deactivate, or delete the last active Super Administrator, preventing administrative lockout.",
    )

    m.h2("14.2 Module 19: My Account & TOTP Two-Factor Authentication (/admin/account)")
    m.body(
        "Every staff member updates their profile details, portrait, and password independently in /admin/account, and enrolls or rotates their TOTP Two-Factor Authenticator (compatible with Google Authenticator, Microsoft Authenticator, Authy, or 1Password) by scanning the generated QR code and confirming a 6-digit code."
    )
    m.screenshot("38a-admin-account-2fa.png", "Module 19 — My Account & Security (/admin/account) scrolled to the Two-Factor Authentication (TOTP 2FA) enrollment and factor management panel.")

    # CHAPTER 15
    m.h1("15. MODULES 20 & 21: ANALYTICS, STORAGE HYGIENE & SHA-256 BACKUPS", page_break=True)
    m.h2("15.1 Module 20: Analytics, SEO, Core Web Vitals, Funnels & Storage Hygiene (/admin/analytics)")
    m.body(
        "Module 20 consolidates four observability tabs backed by /api/monitoring: Supabase DB & Storage (51/51 RLS coverage, PostgreSQL size, per-table metrics, Storage Orphan Hygiene scanner & safe purge), SEO & AI Discovery (/sitemap.xml, /robots.txt, /llms.txt, /api/mcp health), Performance & Core Web Vitals (p50/p75 LCP, INP, CLS, FCP, TTFB), and Conversion Funnels (Organic/AI Discovery + 7-stage CTA-to-Attendance funnel)."
    )
    m.screenshot("39a-admin-analytics-top.png", "Module 20a — Analytics & Monitoring (/admin/analytics) displaying live Supabase PostgreSQL 17 metrics, 100% RLS coverage, and tsl-media storage usage.")
    m.screenshot("39b-admin-analytics-orphans.png", "Module 20b — Storage Hygiene & Orphan Cleanup Panel (/admin/analytics scrolled) scanning tsl-media across all 16 database tables for unreferenced files with selective purge.")
    m.screenshot("39c-admin-analytics-funnels.png", "Module 20c — SEO, AI Discovery & CTA-to-Attendance Conversion Funnels (/admin/analytics?tab=funnels) tracking Organic, AI Search, and registration conversion rates.")
    m.steps([
        ("Run Monthly Storage Orphan Hygiene Scans", "Scroll to the Storage Hygiene card on the Database & Storage tab and click 'Scan for Orphaned Files'. Review thumbnails, MIME filters, and byte sizes; select truly obsolete uploads and purge cleanly behind a confirmation modal."),
        ("Monitor Core Web Vitals & AI Discovery", "Review p75 LCP/INP/CLS ratings and SEO checklists after publishing major landing page updates or new campaigns."),
    ])

    m.h2("15.2 Module 21: Enterprise 37-Table SHA-256 Backup & Restore (/admin/backups)")
    m.body(
        "Restricted to Super Administrators, /admin/backups exports canonical JSON snapshots covering all 37 application tables (SCHEMA_VERSION = '018', including newsletters, finance/invoices/payment challenges/credit notes, team profiles, partners, events, certificates, and CMS) sealed with a SHA-256 checksum and logged in the paginated system_backups ledger. Restoring any snapshot requires mandatory Dry-Run Validation (confirming SHA-256 integrity and displaying a side-by-side table row diff) followed by an explicit typed confirmation gate."
    )
    m.screenshot("40a-admin-backups.png", "Module 21 — Enterprise Backup & Restore Console (/admin/backups) for 37-table Schema 018 SHA-256 JSON snapshots, Dry-Run Validation, and paginated history.")

    # CHAPTER 16
    m.h1("16. MODULE 22: SYSTEM CONFIGURATION, ANTI-ABUSE, MAINTENANCE & CRON (/admin/system)", page_break=True)
    m.body(
        "Module 22 centralizes Payment, Email, and SMS provider credentials, Outbound Email Anti-Abuse protection, Zero-Flash Maintenance Mode, Scheduled Automation & Cron Runner (/api/cron-jobs), and chronological Audit Logs."
    )
    m.screenshot("41a-admin-system-providers.png", "Module 22a — System Configuration (/admin/system) managing modular Payment, Email, and SMS providers with encrypted storage and live Test Provider diagnostics.")
    m.screenshot("41b-admin-system-antiabuse.png", "Module 22b — Email Security & Anti-Abuse Controls (/admin/system?tab=anti-abuse) displaying Master Outbound Email Kill Switch, CAPTCHA mode, daily cap, and blocked-attempt audit log.")
    m.screenshot("41c-admin-system-maintenance-cron.png", "Module 22c — Maintenance Mode & Scheduled Automation Cron Runner (/admin/system?tab=maintenance) controlling zero-flash downtime windows and on-demand /api/cron-jobs execution.")
    m.steps([
        ("Test Providers Before Switching Sandbox to Live", "After entering live Paystack, Brevo, or Ghana SMS credentials, always click 'Test Provider' to confirm connectivity before opening paid cohort registrations."),
        ("Operate Outbound Email Anti-Abuse Safely", "Keep 'Disable Automated Replies to External Public Submitters' enabled so automated bots cannot trigger outgoing email from @tslsustainability.com. If abuse is ever detected, flip the Master Outbound Email Kill Switch OFF to fail closed instantaneously."),
        ("Trigger or Monitor Scheduled Automation (/api/cron-jobs)", "Vercel Cron automatically runs /api/cron-jobs on schedule to transition lapsed events to Completed, deactivate expired ad campaigns, dispatch 7-day and 24-hour workshop reminders, flag overdue invoices, and send scheduled newsletters. Super Admins can also trigger an idempotent manual run from the Maintenance & Automation tab."),
        ("Use Downtime Banner vs. Full Maintenance Mode", "Enable the non-blocking Scheduled Downtime Banner 12–24 hours ahead of planned upgrades, and activate Zero-Flash Full Maintenance Mode only during active cutover windows (always switching it back OFF immediately upon completion)."),
    ])

    # =========================================================================
    # PART III — OPERATIONAL PLAYBOOKS & TROUBLESHOOTING
    # =========================================================================
    m.part_banner(
        "Part III",
        "Operational Playbooks, Finance SOPs and Support Escalation",
        "Repeatable Standard Operating Procedures for TSL events, finance dispute handling, newsletters, 2FA security, and rapid incident resolution.",
    )

    # CHAPTER 17
    m.h1("17. STANDARD OPERATING PLAYBOOKS")
    m.table(
        ["Operational Workflow", "Step-by-Step Action Checklist", "Primary Admin Modules"],
        [
            ["1. Pre-Event Launch (2–4 Weeks Out)", "Create event with early-bird/group pricing, payment mode & promo codes; link sponsors; run Paystack/Brevo/SMS 'Test Provider'; configure Badge & Certificate templates; publish Interactive Ad spotlight; broadcast Email & GSM-7 SMS invite.", "/events, /partners, /ads, /templates, /marketing"],
            ["2. Registration, Installments & Billing", "Track seat fill on Dashboard; issue and email INV-TSL-YYYY-NNNN invoices; log partial corporate bank installments or mark Paid in Finance; export catering & venue rosters.", "/admin, /events?tab=registrations, /finance"],
            ["3. Payment Challenge & Refund SOP (48h SLA)", "Review incoming PC-TSL-YYYY-NNNN tickets in /admin/finance?tab=challenges; cross-check Paystack/Bank webhook logs (?tab=webhooks); click 'Reconcile & Mark Paid' if settled, or 'Approve Refund & Issue Credit Note' (CN-TSL-YYYY-NNNN) + print A4 Case Dossier.", "/finance?tab=challenges, /finance?tab=webhooks"],
            ["4. Multi-Day Event Desk & ICAG/CPD Export", "Print A4 Venue Entrance QR Standee; run /admin/kiosk for live QR/PIN check-in and badge printing; update session labels each half-day; export official A4 ICAG/CPD Sign-In Sheet & CSV at close.", "/attendance, /kiosk, /checkin"],
            ["5. Post-Event 300 DPI Certificates & Archive", "Click 'Bulk Issue Checked-In' in /admin/certificates; email 300 DPI PDFs to graduates; download Event Batch .zip archive; upload WebP event photos to Gallery; run a 37-table SHA-256 Backup.", "/certificates, /content?tab=gallery, /backups"],
            ["6. Monthly Newsletter Publishing Cycle", "Draft TSL-NL-YYYY-NN in /admin/newsletters with WebP cover & PDF attachment; review Desktop/Mobile HTML preview; dispatch Test Email; send or schedule delivery; confirm public archive at /newsletters.", "/newsletters, /marketing"],
            ["7. Staff Security & Storage Hygiene (Monthly)", "Confirm all Super Admin & Finance accounts hold active TOTP 2FA badges in /admin/users; scan & purge orphaned uploads in /admin/analytics; verify latest SHA-256 backup in /admin/backups.", "/users, /account, /analytics, /backups"],
        ],
        [1.40, 3.85, 1.45],
        header_hex=HEX_FOREST,
        font_size=8.1,
    )

    # CHAPTER 18
    m.h1("18. TROUBLESHOOTING GUIDE AND SUPPORT ESCALATION", page_break=True)
    m.table(
        ["Observed Symptom", "Most Likely Cause", "Immediate Staff Resolution"],
        [
            ["Outbound email fails or logs 'Blocked by Anti-Abuse'", "Master Outbound Email Kill Switch is OFF, daily cap reached, or Brevo credentials expired.", "Open /admin/system?tab=anti-abuse to confirm Outbound Email is ON and review recent logs; test connectivity under /admin/system?tab=email."],
            ["Delegate reports debit not reflected on registration", "Mobile Money or card settlement webhook delayed or bank transfer awaiting reconciliation.", "Open /admin/finance?tab=challenges and ?tab=webhooks to confirm the Paystack/bank reference; click 'Reconcile & Mark Paid' to settle within the 48-hour SLA."],
            ["Staff member locked out after replacing phone (2FA)", "Previous TOTP authenticator device is no longer available.", "A Super Administrator resets the user's MFA enrollment securely and the staff member scans a fresh QR code in /admin/account."],
            ["Certificate exports without digital signatures", "Master switch is set to 'Manual Wet-Ink Signing' or signatory has no transparent PNG/WebP uploaded.", "Open /admin/certificates, switch the master toggle to 'Digital Signatures', upload transparent signature artwork per signatory, and save."],
            ["Thermal or PVC badge clips edges or feeds blank page", "Browser print margins/scale overridden or printer stock size mismatch.", "Set Print Dialog Margins to 'None', Scale to '100%', enable 'Background graphics', and align printer stock to the selected Badge Studio preset."],
            ["Lapsed workshop still visible or newsletter not sent", "Scheduled cron window has not fired yet after an urgent manual date change.", "Super Admins can open /admin/system?tab=maintenance and click 'Run Scheduled Automation Now' to execute /api/cron-jobs immediately."],
            ["Gallery photo cannot be deleted ('In Use' badge)", "The WebP file is still referenced in one of the 16 linked CMS, partner, team, event, or newsletter tables.", "Review the reference list inside the confirmation modal, swap the image in that module first, then delete or clean up via Storage Orphan Hygiene."],
            ["Public site displays Maintenance Screen unexpectedly", "Full Maintenance Mode remained ON after an update window.", "Sign in directly at /admin, click the amber 'Maintenance Mode' header pill, toggle Full Maintenance Mode OFF, and save."],
        ],
        [1.70, 1.85, 3.15],
        font_size=8.1,
    )

    m.callout(
        "Official SectorFusion Enterprise Technical Support & Escalation",
        "For platform support, DNS/email authentication changes, SLA maintenance requests, or emergency incident escalation, contact SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873) — Adjringanor, East Legon, Accra, Ghana | Telephone / WhatsApp: +233 246 904 618 | Email: info@sectorfusionenterprise.com | Web: https://www.sectorfusionenterprise.com. During flagship TSL Sustainability summits and IFRS S1/S2 cohorts covered under the Annual Maintenance SLA, critical technical requests receive same-day priority response.",
    )

    m.save()


if __name__ == "__main__":
    build_manual()

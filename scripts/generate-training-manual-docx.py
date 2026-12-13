"""
Generate the official illustrated TSL Sustainability & TSL Academy Platform Training Manual
(Ref: SFE-TSL-2026-TM, Version 1.0 — Production Edition) as both a publication-grade
Word document (.docx) and synchronized Markdown companion (.md).

Branding & Visual Architecture:
- Authored by SectorFusion Enterprise (REG: BN555610525 / GRA TIN: P0062456873) for
  TSL Sustainability Ltd and TSL Academy (https://tslsustainability.com).
- Dual official logos (SectorFusion Enterprise + TSL Sustainability) on the cover page
  and running document header, dynamic Page X of Y footer, TSL Corporate ESG palette
  (#0C6460 Deep Teal, #024526 Forest Green, #B45309 Warm Amber, #153D63 SFE Navy).
- Embeds 42 verified live screenshots captured directly from the running frontend and
  all 19 Admin Console operational modules (docs/training-screenshots/).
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
            "TSL Sustainability & TSL Academy — Platform Operations and Administrator Training Manual"
        )
        self.doc.core_properties.author = "SectorFusion Enterprise"
        self.doc.core_properties.subject = (
            "Comprehensive Frontend and Admin Console Training Manual (Ref: SFE-TSL-2026-TM)"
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

        # Running Header (Pages 2+) with compact dual SectorFusion + TSL logos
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
            "SectorFusion Enterprise  |  TSL Sustainability & TSL Academy Training Manual (SFE-TSL-2026-TM)"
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
            "Prepared by SectorFusion Enterprise for TSL Sustainability Ltd & TSL Academy  |  Production Edition v1.0"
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

    def screenshot(self, filename, caption, width_inches=6.35):
        img_path = os.path.join(SHOTS_DIR, filename)
        if not os.path.exists(img_path):
            raise FileNotFoundError(f"Missing live training screenshot: {img_path}")
        self.figure_num += 1
        fig_label = f"Figure {self.figure_num}: {caption}"

        # Framed 1x1 table keeps screenshot + border crisp and prevents orphan caption splits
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
        stream, _, _ = prepare_image_stream(img_path, max_width_px=1500 if width_inches > 4 else 900)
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
            "Complete End-to-End Operational Guide Covering All 23 Public Frontend Portals and All 19 Admin Console Modules — Illustrated Exclusively with Live Production Application Screenshots"
        )
        rs.font.name = "Calibri"
        rs.font.size = Pt(10.2)
        rs.font.color.rgb = RGB_TEXT

        meta = [
            ["Document Reference", "SFE-TSL-2026-TM (Version 1.0 — Production Edition)"],
            ["Prepared By", "SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873 | https://www.sectorfusionenterprise.com)"],
            ["Prepared For", "TSL Sustainability Ltd and TSL Academy — Accra, Ghana (https://tslsustainability.com)"],
            ["Target Audience", "Super Administrators, Administrators, Content Managers, Event Coordinators, Finance Officers, Marketing Officers, and Read-Only Reviewers"],
            ["Platform Coverage", "23 Public Frontend Routes (including Mobile Venue Self-Check-In /checkin & /verify) + 19 Admin Console Modules + 3 Auth Flows"],
            ["Visual Evidence", "42 Authentic Live Application Screenshots Captured Directly from the Running TSL Platform"],
            ["Issue Date", "13 December 2026"],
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
            "**Version:** 1.0 — Production Edition (`13 December 2026`)  \n"
            "**Visual Coverage:** 42 live application screenshots captured directly from the running public frontend and all 19 Admin Console modules.\n\n",
        )

    def save(self):
        self.doc.save(OUT_DOCX)
        with open(OUT_MD, "w", encoding="utf-8") as f:
            f.write("\n".join(self.md))
        print(f"Generated DOCX: {OUT_DOCX} ({os.path.getsize(OUT_DOCX):,} bytes)")
        print(f"Generated MD:   {OUT_MD} ({os.path.getsize(OUT_MD):,} bytes)")
        print(f"Total embedded live screenshots: {self.figure_num}")


# ---------------------------------------------------------------------------
# Manual Content Assembly
# ---------------------------------------------------------------------------

def build_manual():
    m = ManualBuilder()
    m.build_cover()

    # TABLE OF CONTENTS & ROLE-BASED QUICK START
    m.h1("TABLE OF CONTENTS AND ROLE-BASED TRAINING MAP", page_break=True)
    m.body(
        "This training manual is structured into three practical parts. Part I explains how visitors, corporate clients, regulators, employers, and arriving event delegates experience the public TSL Sustainability website and attendee portals. Part II walks TSL staff step by step through every single one of the 19 Admin Console modules. Part III provides ready-to-use pre-event, venue check-in, and post-event operational checklists alongside a troubleshooting guide."
    )
    m.table(
        ["Chapter", "Section Title", "Primary Staff Audience"],
        [
            ["Part I — Ch. 1", "Platform Architecture, Security Separation & Quick Navigation", "All Staff"],
            ["Part I — Ch. 2", "Public Frontend, Certificate Verification, Venue Self-Check-In & Maintenance", "All Staff & Management"],
            ["Part II — Ch. 3", "Admin Sign-In, Self-Service Passwords & Draft-Safe Workspace", "All Admin Users"],
            ["Part II — Ch. 4", "Module 1: Operations Overview Dashboard (/admin)", "Management & All Staff"],
            ["Part II — Ch. 5", "Module 2: Real-Time Site & Page CMS (/admin/cms)", "Content Manager, Admin"],
            ["Part II — Ch. 6", "Modules 3 & 4: Advisory Services & TSL Academy (/admin/services, /academy)", "Content Manager, Academy Lead"],
            ["Part II — Ch. 7", "Module 5: Events, Registrations, Premium Invoices & Badge Studio (/admin/events)", "Event Coordinator, Finance Officer"],
            ["Part II — Ch. 8", "Modules 6 & 7: Event Passes, Venue Entrance QR, Walk-Ins & Kiosk (/attendance, /kiosk)", "Event Coordinator, Front Desk"],
            ["Part II — Ch. 9", "Module 8: Multi-Event Certificates Studio & 300 DPI Export (/admin/certificates)", "Event Coordinator, Academy Lead"],
            ["Part II — Ch. 10", "Modules 9 & 10: Participant CRM, Campaigns & Email/SMS Templates (/marketing, /templates)", "Marketing Officer, Admin"],
            ["Part II — Ch. 11", "Modules 11 & 12: Partners & Sponsors & Interactive Ads (/partners, /ads)", "Marketing Officer, Content Manager"],
            ["Part II — Ch. 12", "Modules 13 & 14: Media, Careers, Inquiries & Act 843 Compliance (/content, /compliance)", "Content Manager, Compliance"],
            ["Part II — Ch. 13", "Modules 15 & 16: Users, 8-Role RBAC Matrix & My Account (/users, /account)", "Super Admin, All Staff"],
            ["Part II — Ch. 14", "Modules 17 & 18: SEO/Vitals/DB Monitoring & SHA-256 Backup/Restore (/analytics, /backups)", "Super Admin, IT / Marketing"],
            ["Part II — Ch. 15", "Module 19: System Configuration, Gateways, Email Anti-Abuse & Maintenance (/system)", "Super Admin, Finance Officer"],
            ["Part III — Ch. 16", "End-to-End Event & Training Standard Operating Playbooks", "Event, Finance & Academy Teams"],
            ["Part III — Ch. 17", "Troubleshooting Guide, Security Rules & SectorFusion Support Desk", "All Staff & IT Leads"],
        ],
        [1.15, 3.85, 1.70],
        header_hex=HEX_FOREST,
        font_size=8.4,
    )

    m.h2("Role-Based Access Control (RBAC) Responsibility Summary")
    m.table(
        ["Assigned Role", "Modules Accessible by Default", "Typical Staff Assignment"],
        [
            ["Super Admin", "All 19 modules including 29-table Backup & Restore, Role Matrix, System Config & Anti-Abuse Kill Switch (locked by DB trigger).", "CEO / Managing Partner / Technical Lead"],
            ["Admin", "Full operational access across CMS, Services, Academy, Events, Attendance, Certificates, CRM, Templates, Partners, Ads, Media, Compliance & Users.", "Operations Director / Executive Assistant"],
            ["Content Manager", "Site & Page CMS, Advisory Services, TSL Academy, Partners & Sponsors, Interactive Ads, Media/News/Gallery/Careers/Inquiries.", "Communications / Editorial Lead"],
            ["Event Coordinator", "Events & Badge Studio, Event Passes & Attendance, Front-Desk Kiosk, Venue Entrance QR, Walk-In Registration, Certificates & Templates.", "Academy & Summit Coordinator"],
            ["Finance Officer", "Events & Registrations view, Premium Invoices (INV-TSL-YYYY-NNNN), Bank Transfer Reconciliation, Payment Gateway settings & Audit view.", "Accounts & Finance Officer"],
            ["Marketing Officer", "Participant CRM & Campaigns, Custom Email & SMS Templates, Interactive Ads, Partners & Sponsors, SEO & Conversion Funnels.", "Marketing & Outreach Lead"],
            ["Viewer", "Read-only dashboard, CMS, events, compliance, and monitoring inspection without destructive edit permissions.", "Executive Board / Internal Auditor"],
        ],
        [1.25, 3.85, 1.60],
        font_size=8.3,
    )

    # =========================================================================
    # PART I — PUBLIC FRONTEND & ATTENDEE PORTALS
    # =========================================================================
    m.part_banner(
        "Part I",
        "Public Website and Attendee Portals (Frontend Guide)",
        "How visitors, corporate clients, regulators, employers, and arriving venue delegates interact with every public route on tslsustainability.com.",
    )

    # CHAPTER 1
    m.h1("1. PLATFORM OVERVIEW, SECURITY SEPARATION AND NAVIGATION")
    m.body(
        "The TSL Sustainability and TSL Academy platform runs on a real-time PostgreSQL database (41 tables, 100% Row-Level Security) paired with Supabase Storage (tsl-media WebP bucket) and 19 serverless API endpoints. Every headline, navigation item, partner logo, service description, Academy syllabus, event price, certificate design, and media file on the public website is controlled from the Admin Console without touching source code."
    )
    m.steps([
        ("Real-Time Live Updates", "Changes published in the Admin Console propagate immediately to open browser sessions across 13 Realtime tables without requiring site redeployment."),
        ("Strict Public / Admin Separation", "For institutional security, no 'Admin Portal' button or /admin link appears anywhere in the public website header, footer, or 404 screen. Staff always open https://tslsustainability.com/admin directly or via a saved browser bookmark."),
        ("Built-In Accessibility & Act 843 Privacy", "Every public page includes the floating Accessibility panel (font scaling, high contrast, reduced motion, readable typography) and the Ghana Data Protection Act (Act 843) Cookie Preference banner."),
        ("Global Public Search (Ctrl + K)", "Visitors can click the search icon in the navigation bar or press Ctrl+K (Cmd+K on Mac) to run instant hybrid full-text search across services, Academy courses, events, insights, and careers."),
    ])

    # CHAPTER 2
    m.h1("2. PUBLIC WEBSITE AND ATTENDEE EXPERIENCE WALKTHROUGH", page_break=True)

    m.h2("2.1 Homepage, Navigation Bar and Act 843 Cookie Consent (/)")
    m.body(
        "The Homepage presents TSL Sustainability's institutional hero, ISSB Training Partner credentials, upcoming flagship IFRS S1 & S2 workshop spotlight, advisory services overview, live Partners & Sponsors bar, summit highlights, latest technical memos, and newsletter sign-up. Desktop navigation automatically adapts across screen sizes using an overflow-proof 'More' dropdown so navigation items never collide with the search or Request Proposal buttons."
    )
    m.screenshot("01-frontend-home.png", "Public Homepage (/) featuring CMS hero, overflow-proof navigation bar, Accessibility launcher, and Ghana Act 843 Cookie Consent bar.")

    m.h2("2.2 About TSL Sustainability, Leadership and Partners (/about)")
    m.body(
        "The About page displays TSL Sustainability's corporate mandate, BlueRock Holdings group context, verified executive leadership biographies, and live tier-grouped Partners & Sponsors managed from /admin/partners. Leadership records also automatically populate structured Person JSON-LD and AI discovery feeds without exposing private email addresses."
    )
    m.screenshot("02-frontend-about-partners.png", "About TSL Sustainability (/about) presenting corporate profile, leadership, and partner ecosystem.")

    m.h2("2.3 ESG Advisory Services (/services) and ESG Knowledge Hub (/esg)")
    m.body(
        "Visitors browse all nine ESG and sustainability advisory practices (/services and individual /services/:slug pages) with scope deliverables and direct RFP inquiry links. The ESG Knowledge Hub (/esg) serves as TSL's authoritative Ghanaian regulatory reference covering the ICAG 2027 SPIE and 2028 OMA mandatory IFRS S1 & S2 adoption timeline, Scope 1 & 2 GHG boundaries, and ISSA 5000 assurance readiness."
    )
    m.screenshot("03-frontend-services.png", "Advisory Services Directory (/services) dynamically driven by the Advisory Services Admin module.")
    m.screenshot("04-frontend-esg-hub.png", "ESG & ICAG IFRS S1/S2 Knowledge Hub (/esg) detailing Ghana's mandatory sustainability reporting phases.")

    m.h2("2.4 TSL Academy Executive Programmes (/academy)")
    m.body(
        "TSL Academy showcases structured executive programmes across In-Person, Virtual, and Hybrid delivery formats. Each programme card opens a dedicated syllabus page (/academy/:slug) with learning outcomes, target audience, duration, faculty details, and a CAPTCHA-protected corporate training inquiry dialog."
    )
    m.screenshot("05-frontend-academy.png", "TSL Academy Portal (/academy) with delivery-mode filtering, ISSB alignment, and programme catalogue.")

    m.h2("2.5 Events Directory, Calendar Sync and Registration Modal (/events)")
    m.body(
        "The Events Hub (/events) lists upcoming workshops, executive clinics, and completed summits with pagination, category/status filters, one-click RFC 5545 Calendar Sync (Google Calendar, Outlook, Apple Calendar, and .ics download), and event sponsor strips. Clicking 'Register Now' opens the guided Registration Modal supporting individual bookings, multi-delegate corporate rosters (automatically applying early-bird rates and 10% group discounts for 3+ delegates), and the event's configured payment mode (Online Checkout + Proforma Invoice, Bank Transfer / Invoice-Only, or Complimentary/Free)."
    )
    m.screenshot("06-frontend-events.png", "Workshops, Summits & Events Directory (/events) with filtering, seat status, and calendar sync.")
    m.screenshot("07-frontend-event-registration-modal.png", "Interactive Event Registration & Payment Modal showing pricing tiers, delegate roster inputs, and payment options.")

    m.callout(
        "Self-Service Institutional Invoices on Confirmation",
        "Immediately upon completing a paid or invoice-based registration, delegates receive their sequential invoice number (INV-TSL-YYYY-NNNN), registration code, QR pass, and 6-digit feature-phone check-in PIN, and can print or save an official A4 Invoice/Receipt directly from the confirmation screen.",
    )

    m.h2("2.6 Insights, Photo Gallery, Careers and Contact / RFP Desk")
    m.body(
        "Editorial publications (/insights), WebP photo albums with full-screen lightbox (/gallery), all 24 Accra Hybrid career openings with structured JobPosting SEO (/careers), and the Contact & RFP desk (/contact) are all dynamically administered from /admin/content. Every public submission form embeds the mandatory PublicFormGuard (automatic Cloudflare Turnstile or server cryptographic SVG arithmetic challenge, hidden honeypot, fill-timing guard, and persistent IP rate limits) and never fires unverified auto-reply emails that could jeopardize TSL's mail reputation."
    )
    m.screenshot("08-frontend-insights.png", "Insights, Technical Memos & News (/insights) with pagination, category filters, and OpenGraph article sharing.")
    m.screenshot("09-frontend-gallery.png", "Summit & Workshop Photo Gallery (/gallery) backed by Supabase Storage tsl-media WebP albums.")
    m.screenshot("10-frontend-careers.png", "Careers Portal (/careers) indexing all 24 crawlable Accra Hybrid positions with direct application modals.")
    m.screenshot("11-frontend-contact-rfp.png", "Contact & Request for Proposal Desk (/contact) protected by dual-mode CAPTCHA and rate limiting.")

    m.h2("2.7 Public Certificate Verification (/verify) and One-Click Opt-Out (/unsubscribe)")
    m.body(
        "Employers, regulators, and graduates verify any TSL Academy certificate at /verify or by scanning the QR code printed on the credential (/verify/:code). Valid credentials display the exact official multi-signatory certificate layout alongside three high-resolution output buttons: Print (exact 1-page A4), Download PDF (300 DPI), and HD 300 DPI Image (PNG). Marketing email and SMS recipients manage opt-outs effortlessly via /unsubscribe (RFC 8058 compliant)."
    )
    m.screenshot("12-frontend-verify-certificate.png", "Public Certificate Verification Portal (/verify) allowing manual code lookup, QR scan, and official 300 DPI credential export.")
    m.screenshot("13-frontend-unsubscribe.png", "RFC 8058 One-Click Email & SMS Opt-Out Portal (/unsubscribe) logging preferences to public.opt_out_logs.")

    m.h2("2.8 Mobile Venue Entrance Self-Check-In Portal (/checkin)")
    m.body(
        "At physical workshops and summits, TSL places a printed A4 Venue Entrance QR Standee at the hall entrance. Arriving delegates scan the QR code with any smartphone camera to open the mobile-first /checkin portal. They select the active event/session taking place, enter their attendance details (or tap 'Already Registered' to enter their registration code/PIN), and submit. Their attendance is logged immediately and their lanyard name tag appears live in the front-desk Badge Print Queue inside /admin/attendance and /admin/kiosk."
    )
    m.screenshot("14-frontend-venue-checkin-mobile.png", "Mobile-first Venue Entrance Self-Check-In Portal (/checkin) showing live active events, session picker, and attendee sign-in tabs.", width_inches=2.65)

    m.h2("2.9 Zero-Flash Maintenance Mode Public Screen")
    m.body(
        "Whenever an Administrator enables Full Maintenance Mode in /admin/system?tab=maintenance, every public route displays the branded Maintenance Screen immediately with zero flash of the underlying live website. Direct office email and phone links remain clickable for urgent corporate inquiries, while authorized TSL staff retain uninterrupted access to /admin."
    )
    m.screenshot("15-frontend-maintenance-mode.png", "Active Zero-Flash Maintenance Mode screen displaying scheduled window and direct Accra office contacts.")

    # =========================================================================
    # PART II — ADMIN CONSOLE OPERATIONS MANUAL (ALL 19 MODULES)
    # =========================================================================
    m.part_banner(
        "Part II",
        "Admin Console Operations Manual (All 19 Modules)",
        "Complete, screen-by-screen operational instructions for every administrative module, role permission, print engine, and governance control.",
    )

    # CHAPTER 3
    m.h1("3. ADMIN SIGN-IN, SECURITY AND DRAFT-SAFE WORKSPACE")
    m.body(
        "To access the Admin Console, navigate directly to https://tslsustainability.com/admin in any modern desktop or tablet browser (Chrome, Edge, Safari, or Firefox). Enter your TSL staff email address and password, then click 'Sign In to Admin Console'."
    )
    m.screenshot("16-admin-login.png", "Direct-URL Admin Console Sign-In screen (/admin) featuring the official TSL logo and self-service Forgot Password link.")
    m.steps([
        ("First-Time Invite or Password Reset", "New staff receive an invitation link (/admin/accept-invite). Staff who forget their password click 'Forgot Password' (/admin/forgot-password) to receive a secure reset link (/admin/reset-password) enforcing strong password rules."),
        ("Independent Sidebar & Main Workspace Scroll", "On desktop screens, the dark left navigation sidebar and the light right workspace scroll independently, so navigation links remain pinned while you work through long forms."),
        ("Keep-Alive Workspace & Tab-Switch Draft Safety", "You can switch to another browser tab (such as Live Site or Preview Phone Form) or jump to another Admin sidebar module to check a date or partner name without losing unsaved text. Visited modules stay mounted in memory, open dialogs pause cleanly and reopen intact upon return, and background session refreshes never reload the console."),
        ("Quick Jump (Ctrl + K) & Table Density", "Press Ctrl+K from any module to search and jump directly to any Admin screen, switch between Comfortable and Compact table rows, or open the Live Site in a new tab."),
        ("Safe Confirmations (Zero Accidental Deletes)", "Every destructive action (deleting records, revoking certificates, enabling Maintenance Mode, toggling the Master Email Kill Switch, or restoring backups) requires explicit confirmation in an accessible modal dialog."),
    ])

    # CHAPTER 4
    m.h1("4. MODULE 1: OPERATIONS OVERVIEW DASHBOARD (/admin)", page_break=True)
    m.body(
        "The Operations Overview is your real-time executive command center. It aggregates paid revenue (GHS), active events and workshops, registered and checked-in delegates, active ad campaign clicks, opt-in CRM contacts, pending inquiries, valid certificates, and open accessibility reports, alongside seat utilization bars and live payment/email/SMS integration health."
    )
    m.screenshot("17-admin-dashboard.png", "Module 1 — Operations Overview Dashboard (/admin) showing live KPIs, seat utilization, and provider integration health.")
    m.steps([
        ("Monitor Top Header Indicators", "The green 'Operational' pill turns amber ('Maintenance Mode') whenever maintenance is active. A numeric amber inbox badge appears automatically whenever unread Contact/RFP inquiries or accessibility reports require attention."),
        ("Verify Provider Health Before Campaigns", "Check the 'Integration Health' card on the right before launching a paid workshop or email broadcast to confirm Paystack, Brevo, and SMS gateways show 'passed'."),
        ("Refresh Live Figures", "Click 'Refresh Metrics' at the top right at any time to pull the latest counts from PostgreSQL."),
    ])

    # CHAPTER 5
    m.h1("5. MODULE 2: REAL-TIME SITE & PAGE CMS (/admin/cms)", page_break=True)
    m.body(
        "The Site & Page CMS controls all 38 seeded content sections across every public page, plus the structured Header Navigation, Footer Columns, Global Organization Settings, Brand Logos, Social Media links, SEO Defaults, and Dynamic /robots.txt AI-crawler directives."
    )
    m.screenshot("18-admin-cms-sections.png", "Module 2a — Site & Page CMS (/admin/cms) showing page filters, published status badges, and live section editors.")
    m.screenshot("19-admin-cms-settings.png", "Module 2b — Brand & Global Settings tab (/admin/cms?tab=settings) governing contacts, logos, social links, SEO defaults, and crawler rules.")
    m.steps([
        ("Edit Any Page Section Live", "Filter by Page (Home, About, Services, ESG, Academy, Events, etc.), click 'Edit' on any section row, update headings, body copy, CTA labels/links, or upload a new WebP image, and click 'Save Section'. Changes appear immediately on the public site via Supabase Realtime."),
        ("Control Section Visibility Without Losing Copy", "Toggle 'Published' off to hide an optional section cleanly on the public page without deleting its draft content."),
        ("Manage Navigation & Footer Safely", "Open the 'Header & Footer Navigation' tab to add, rename, reorder, or nest menu links. Built-in guardrails prevent malformed URLs or accidental exposure of /admin links in public chrome."),
        ("Update Brand Contacts, Logos & AI Crawler Policy", "In 'Brand & Global Settings', update Accra phone numbers, emails, office address, YouTube/LinkedIn/X links, TSL logos (auto-converted to WebP), default OpenGraph share image, and the 'Allow AI Search Bots (/robots.txt)' toggle."),
    ])

    # CHAPTER 6
    m.h1("6. MODULES 3 & 4: ADVISORY SERVICES AND TSL ACADEMY", page_break=True)
    m.h2("6.1 Module 3: Advisory Services Manager (/admin/services)")
    m.body(
        "Use Advisory Services to manage TSL Sustainability's nine core consulting practices (ESG Strategy, IFRS S1 & S2 Readiness, Scope 1 & 2 GHG Accounting, Limited Assurance / ISSA 5000, Green Finance, etc.). Each service record dynamically powers both the /services directory card, the dedicated /services/:slug landing page, /sitemap.xml, and the public AI MCP service catalog."
    )
    m.screenshot("20-admin-services.png", "Module 3 — Advisory Services Manager (/admin/services) with sortable service catalog, featured flags, and edit dialogs.")

    m.h2("6.2 Module 4: TSL Academy Manager (/admin/academy)")
    m.body(
        "TSL Academy manages all executive training programmes across In-Person, Virtual, and Hybrid delivery modes. Staff configure programme codes, duration, target audiences, structured curriculum modules, learning outcomes, CPD hours, faculty leads, pricing guidance, and featured WebP cover photography."
    )
    m.screenshot("21-admin-academy.png", "Module 4 — TSL Academy Manager (/admin/academy) managing In-Person, Virtual, and Hybrid training curricula.")
    m.steps([
        ("Create or Update a Service / Academy Course", "Click '+ New Service' or '+ New Programme', complete the title, clean URL slug, delivery mode, summary, and deliverables/curriculum items, upload an image (automatically converted to WebP in-browser), and set 'Published' to active."),
        ("Control Display Priority", "Adjust the numeric 'Sort Order' field (lower numbers appear first) and toggle 'Featured' to promote flagship IFRS S1/S2 programmes on the Homepage."),
    ])

    # CHAPTER 7
    m.h1("7. MODULE 5: EVENTS, REGISTRATIONS, INVOICES AND BADGE STUDIO (/admin/events)", page_break=True)
    m.body(
        "Events, Calendar & Badges is the operational backbone for running TSL Sustainability workshops, clinics, and summits. It is organized into dedicated tabs for Events Management, Registrations & Invoices, On-Site Check-In, and the International Physical Badge Studio."
    )
    m.screenshot("22-admin-events-overview.png", "Module 5a — Events Directory (/admin/events) managing event schedules, seat capacity, pricing tiers, and per-event payment modes.")

    m.h2("7.1 Configuring Per-Event Payment Modes and Pricing")
    m.steps([
        ("Set Standard, Early-Bird & Group Rates", "When creating or editing an event, set the regular ticket fee (e.g., GHS 7,500), optional Early-Bird rate and cutoff date (e.g., GHS 5,000), and automatic Group Discount threshold/percentage (default 10% off for 3+ delegates)."),
        ("Choose the Per-Event Payment Mode", "Toggle 'Require Payment' and 'Enable Online Payment' to select one of three modes: (1) Online Checkout + Proforma Invoice (Paystack/Hubtel/Flutterwave/Stripe plus Bank Transfer), (2) Invoice / Bank Transfer Only (hides online gateways and generates formal proforma invoices), or (3) Complimentary / Free Registration (streamlined 2-step pass issuance with zero checkout step)."),
        ("Restrict Specific Payment Gateways (Optional)", "Optionally select specific allowed providers per event and enter custom bank settlement instructions printed directly on the delegate's invoice."),
    ])

    m.h2("7.2 Registrations, Walk-Ins and Premium Institutional Invoices (?tab=registrations)")
    m.screenshot("23-admin-events-registrations.png", "Module 5b — Event Registrations & Invoices tab (/admin/events?tab=registrations) with payment filters, walk-in entry, and invoice controls.")
    m.steps([
        ("View, Print or Email an Institutional Invoice", "Click the 'Invoice' button on any registration row to open the A4 Premium Invoice & Payment Receipt modal (sequential INV-TSL-YYYY-NNNN). From there, click 'Print / Save PDF' (guaranteed exact 1-page output) or 'Email Invoice to Contact' to dispatch a branded HTML invoice via the configured email provider."),
        ("Reconcile Bank Transfers", "Once corporate transfer funds clear TSL's bank account, click 'Mark Paid' (or update invoice status to Paid). This updates registration status to Confirmed, refreshes revenue KPIs, stamps the receipt seal as 'PAID', and records an immutable audit trail entry."),
        ("Add Telephone or Walk-In Corporate Bookings", "Click '+ Register Walk-In' to book delegates directly from the Admin desk, automatically generating their registration code, QR pass, 6-digit PIN, and invoice."),
    ])

    m.h2("7.3 International Physical & Thermal Name Badge Studio (?tab=badges)")
    m.body(
        "The Badge Print Studio allows TSL to print executive conference credentials on thermal badge printers, direct-to-card PVC printers (Evolis, Zebra), adhesive name-tag labelers (Brother, Star), or standard office A4 colour printers with guillotine crop marks."
    )
    m.screenshot("24-admin-events-badges.png", "Module 5c — Physical Name Badge & Lanyard Tag Studio (/admin/events?tab=badges) displaying 8 international print standards and live role-band preview.")
    m.steps([
        ("Select an International Standard", "Pick from 6 pre-seeded templates covering 8 standards: 90x125mm TSL Conference Pouch (Default), ISO 7810 CR80 PVC Landscape/Portrait (85.6 x 53.98 mm), ISO A6 Summit Credential (105 x 148 mm), 4\"x6\" Thermal Fanfold Badge, 4\"x3\" Executive Lanyard Insert, 62x100mm Adhesive Thermal Label, or Custom millimeters."),
        ("Choose Print Output Mode", "Select 'Single Thermal / Direct-to-Card PVC' (prints 1 exact-size page per attendee with zero margins) or 'Multi-Up A4 Sheet with Crop Marks' (tiles multiple badges per A4 sheet with hairline cutting guides for pouch insertion or lamination)."),
        ("Customize Role Bands & Sponsor Strip", "Preview all 7 role colours (Delegate, Speaker, VIP Guest, Sponsor, Faculty, Organizer, Media/Press) and toggle the 6-digit Check-In PIN, lanyard slot guide, and event sponsor logo strip."),
    ])

    # CHAPTER 8
    m.h1("8. MODULES 6 & 7: EVENT PASSES, VENUE QR AND ATTENDANCE KIOSK", page_break=True)
    m.body(
        "Event Passes & Attendance (/admin/attendance) and the Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) replace paper sign-in sheets and third-party check-in vendors with an integrated real-time arrival desk supporting smartphones, feature phones, and walk-in guests."
    )
    m.screenshot("25-admin-attendance-passes.png", "Module 6a — Event Passes & Attendance Console (/admin/attendance) featuring pass search, live badge print queue, Venue Entrance QR, and Walk-In Desk buttons.")
    m.screenshot("26-admin-attendance-venue-qr.png", "Module 6b — Venue Entrance Self-Check-In QR Modal allowing staff to print an A4 entrance standee, copy the check-in URL, or preview the attendee mobile form.")
    m.screenshot("27-admin-kiosk.png", "Module 7 — Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) engineered for high-contrast venue lobby check-in and instant lanyard tag printing.")

    m.h2("8.1 Operating the Three Venue Arrival Channels")
    m.steps([
        ("Channel 1 — Venue Entrance Self-Check-In QR Standee", "Before doors open, click 'Venue Entrance QR' in /admin/attendance or /admin/kiosk. Choose 'All Live Events QR' (if multiple workshops run concurrently) or 'Single Event Entrance QR' (locks to one event), then click 'Print A4 Venue Entrance Standee' and display it at the entrance. As delegates scan the QR on their phones and sign in at /checkin, their names appear instantaneously in your live 'Badge Print Queue' via Supabase Realtime. Click 'Print Badge' to send their card straight to the badge printer and mark the tag printed."),
        ("Channel 2 — Feature-Phone & Walk-In Front-Desk Entry", "When an attendee arrives with a basic feature phone or without prior registration, click '+ Walk-In / Feature Phone' at the desk. Enter their Name, Organization, Role, Phone, and Email; check 'Print Badge Immediately' to log their attendance and print their physical name tag in one step."),
        ("Channel 3 — Pre-Registered Pass QR Scan or 6-Digit PIN Lookup", "In the 'QR Scanner & PIN Check-In' tab or Full-Screen Kiosk (/admin/kiosk), either start the device camera / connect a USB handheld barcode scanner to scan attendee QR passes, or type their 6-digit PIN / phone number / name to check them in instantly. Use 'Send Pass SMS' beforehand so feature-phone delegates arrive with their 6-digit PIN in SMS."),
        ("Undoing an Accidental Check-In", "Open the 'Attendance Register' tab and click 'Undo' on any log entry if a delegate was checked in by mistake; the system appends an audited undo record cleanly."),
    ])

    # CHAPTER 9
    m.h1("9. MODULE 8: MULTI-EVENT CERTIFICATES STUDIO AND 300 DPI EXPORT (/admin/certificates)", page_break=True)
    m.body(
        "The Certificates & Verification module lets TSL Academy design unlimited certificate templates tailored to each event type (Executive Workshop, Summit/Forum, Masterclass, Webinar, Clinic, Conference, Training), configure digital or manual wet-ink signatures, bulk-issue credentials to checked-in attendees, and export true 300 DPI print-grade certificates with exact WYSIWYG parity."
    )
    m.screenshot("28-admin-certificates-designer.png", "Module 8a — Multi-Event Certificates Library (/admin/certificates) displaying template filter pills, active default selector, and Bulk Issue Checked-In button.")
    m.screenshot("28b-admin-certificates-preview.png", "Module 8b — Live Certificate Designer & True 300 DPI WYSIWYG Preview showing the 4 layout presets, colour pickers, and Print / Download PDF / HD 300 DPI Image actions.")
    m.screenshot("29-admin-certificates-issued.png", "Module 8c — Issued Certificates Registry (/admin/certificates?tab=issued) supporting search, single/bulk issuance, verification links, 300 DPI export, and revocation.")

    m.steps([
        ("Create or Duplicate a Template per Event Type", "Filter templates by event type or click '+ New Template' (or 'Duplicate' on an existing baseline). Choose an Event Type, A4 Orientation (Landscape 297x210mm or Portrait 210x297mm), and one of four presets: Classic Institutional, Modern Executive, Gold Seal Summit, or Minimal Academic."),
        ("Configure Signatories (Digital vs. Manual Wet-Ink Signing)", "Add 1 to 3 signatories with full name and title. For digital signing, upload a transparent PNG/WebP signature per signatory and keep the master switch on 'Digital Signatures'. For ceremonial physical signing with pen ink, toggle the master switch to 'Manual Wet-Ink Signing' — the layout automatically hides uploaded signature images and leaves crisp ruled white space above each signatory's name."),
        ("Print, Download PDF, or Export HD 300 DPI PNG", "Every certificate preview (both in Admin and at public /verify/:code) uses the unified 300 DPI Canvas 2D engine (3508x2480 px landscape / 2480x3508 px portrait with embedded 300 DPI pHYs metadata). Click 'Print' for exact single-page output (zero multi-page overflow), 'Download PDF' for an instant 1-page print-ready PDF, or 'HD 300 DPI Image' for press-ready PNG artwork."),
        ("Bulk Issue to All Checked-In Delegates", "At the close of a training workshop, click 'Bulk Issue Checked-In', choose the completed event and certificate template, and issue verifiable credentials with unique codes and QR URLs to every checked-in attendee in a single operation. Revoke or reinstate any credential later from the Issued Certificates Registry if corrections are required."),
    ])

    # CHAPTER 10
    m.h1("10. MODULES 9 & 10: PARTICIPANT CRM, CAMPAIGNS AND TEMPLATES", page_break=True)
    m.h2("10.1 Module 9: Participant CRM & Campaigns (/admin/marketing)")
    m.body(
        "Every participant who registers for a TSL workshop, submits an Academy inquiry, or subscribes to updates is retained cleanly in the Participant CRM (with deduplicated email/phone records and explicit email/SMS marketing opt-in flags). Use this module to invite past attendees to new upcoming IFRS S1/S2 cohorts and summits via targeted Email and SMS campaigns."
    )
    m.screenshot("30-admin-marketing-crm.png", "Module 9 — Participant CRM & Campaigns (/admin/marketing) showing past participant contacts, opt-in status, and campaign broadcast tools.")

    m.h2("10.2 Module 10: Custom Email & SMS Template Studio (/admin/templates)")
    m.body(
        "The Template Studio houses 8 pre-seeded formal TSL templates (5 Email + 3 GSM-7 SMS) plus unlimited custom templates you create. Staff insert dynamic placeholders using clickable merge chips ({{participant_name}}, {{event_title}}, {{event_date}}, {{registration_code}}, {{checkin_pin}}, {{invoice_number}}, {{verify_url}}, {{unsubscribe_url}}), inspect live sandboxed HTML previews, monitor real-time GSM-7 vs. UCS-2 SMS character/segment counts to minimize Ghana SMS gateway costs, assign trigger defaults, and dispatch authenticated test messages."
    )
    m.screenshot("31-admin-templates.png", "Module 10 — Custom Email & SMS Template Studio (/admin/templates) with merge tag chips, HTML preview, and GSM-7 SMS segment counter.")
    m.callout(
        "Controlling Ghana SMS Spend with GSM-7 Encoding",
        "Keep SMS templates free of emojis or decorative Unicode characters so they stay in GSM-7 encoding (160 characters per single SMS segment). Switching to Unicode (UCS-2) reduces capacity to 70 characters per segment and more than doubles SMS credit consumption. The live segment badge warns you automatically before saving.",
        warning=True,
    )

    # CHAPTER 11
    m.h1("11. MODULES 11 & 12: PARTNERS & SPONSORS AND INTERACTIVE ADS", page_break=True)
    m.h2("11.1 Module 11: Partners & Sponsors Manager (/admin/partners)")
    m.body(
        "Manage all strategic partners, regulatory bodies, training alliances, and event sponsors across eight formal tiers (Strategic Partner, Regulatory Partner, Training Partner, Platinum Sponsor, Gold Sponsor, Silver Sponsor, Institutional Sponsor, Media Partner). Logos uploaded here are converted automatically to WebP in tsl-media and synchronize live across Home, About, Events, Event Details, and optional Badge Sponsor Strips."
    )
    m.screenshot("32-admin-partners.png", "Module 11 — Partners & Sponsors Manager (/admin/partners) governing institutional tiers, display ordering, and homepage visibility.")

    m.h2("11.2 Module 12: Interactive Ads Campaign Engine (/admin/ads)")
    m.body(
        "Launch urgent promotional campaigns (for example, an 8-day countdown ahead of an IFRS S1 & S2 cohort) across five non-intrusive site placements: Announcement Bar, Hero Spotlight, Inline Banner, Slide-In Card, and Modal Offer. Set active start/end timestamps, countdown clocks, target pages, visual themes (Emerald, Gold, Slate, Urgent), and direct Registration or Callback CTAs, while tracking live server-recorded impressions, clicks, and click-through rate (CTR)."
    )
    m.screenshot("33-admin-ads.png", "Module 12 — Interactive Ads Manager (/admin/ads) showing active placements, scheduling windows, themes, and click/impression analytics.")

    # CHAPTER 12
    m.h1("12. MODULES 13 & 14: MEDIA, CAREERS, INQUIRIES AND COMPLIANCE", page_break=True)
    m.h2("12.1 Module 13: Media, Careers & Inquiries (/admin/content)")
    m.body(
        "This unified content hub organizes four operational tabs: Insights / News Articles, Photo Gallery Albums & Media Library, Career Openings (24 Accra Hybrid roles), and Contact / RFP / Academy Inquiries."
    )
    m.screenshot("34-admin-content-media.png", "Module 13 — Media, Careers & Inquiries (/admin/content) featuring multi-tab editorial publishing, WebP Gallery uploads, and inquiry triage.")
    m.steps([
        ("Batch Upload Event Photos with Live WebP Conversion", "Open the Gallery tab, select or create an album, and drag-and-drop multiple JPEG/PNG event photos. Every photo converts automatically to compressed WebP inside the browser before uploading to Supabase Storage tsl-media."),
        ("Protected Media Reference Deletion Check", "Before deleting any Gallery photo or album, the system runs check_media_references() across all CMS sections, services, events, articles, partners, badges, and certificates. Assets currently displayed on the live website carry an 'In Use' badge with exact reference details so staff cannot accidentally create broken images."),
        ("Triage Inquiries & Career Applications", "Review incoming Contact, RFP, and Academy inquiries, update status (New -> In Progress -> Resolved), record internal follow-up notes, and export filtered CSV registers."),
    ])

    m.h2("12.2 Module 14: Compliance & Accessibility (/admin/compliance)")
    m.body(
        "Maintain auditable evidence of Ghana Data Protection Act, 2012 (Act 843) and WCAG 2.2 AA compliance across three ledgers: persistent Cookie Consent receipts (recording category choices and Global Privacy Control signals), RFC 8058 Email/SMS Opt-Out logs, and public Accessibility Feedback reports with resolution tracking."
    )
    m.screenshot("35-admin-compliance.png", "Module 14 — Compliance & Accessibility (/admin/compliance) auditing Act 843 cookie consent receipts, opt-outs, and WCAG feedback.")

    # CHAPTER 13
    m.h1("13. MODULES 15 & 16: USERS, INTERACTIVE RBAC AND MY ACCOUNT", page_break=True)
    m.h2("13.1 Module 15: Users & Interactive 8-Role RBAC (/admin/users)")
    m.body(
        "Super Administrators and authorized Admins manage staff onboarding, role assignment, account deactivation, password resets, and fine-grained permissions inside /admin/users. Switch to the 'Roles & Permissions' tab to edit role descriptions, batch-assign staff members to a role, or toggle any of the 25 granular permissions across the 8-role matrix atomically."
    )
    m.screenshot("36-admin-users-rbac.png", "Module 15 — Users & RBAC (/admin/users?tab=roles) displaying the Interactive Role Editor, Batch Assignment, and 8-role x 25-permission matrix.")
    m.callout(
        "Permanent Super Admin Database Safeguards",
        "Database triggers permanently lock all 25 permissions on the super_admin role and block any request that would demote, deactivate, or delete the last remaining active Super Administrator. This guarantees TSL can never lock itself out of the platform.",
    )

    m.h2("13.2 Module 16: My Account & Security (/admin/account)")
    m.body(
        "Every staff member updates their own display name, phone number, job title, department, avatar photo, and password in My Account & Security without needing Super Admin assistance. Password rotations enforce complexity checks and log audited security events."
    )
    m.screenshot("37-admin-account.png", "Module 16 — My Account & Security (/admin/account) for self-service staff profile updates and audited password rotation.")

    # CHAPTER 14
    m.h1("14. MODULES 17 & 18: MONITORING, FUNNELS AND BACKUP/RESTORE", page_break=True)
    m.h2("14.1 Module 17: SEO, Vitals, Funnels & Supabase Monitoring (/admin/analytics)")
    m.body(
        "The Observability & Funnels Console gives TSL leadership and marketing teams four live dashboards backed by /api/monitoring and privacy-preserving telemetry:"
    )
    m.screenshot("38-admin-analytics.png", "Module 17 — SEO, Vitals & Monitoring Console (/admin/analytics) showing live Supabase PostgreSQL & Storage metrics, SEO audits, CWV, and conversion funnels.")
    m.steps([
        ("Database & Storage Tab", "Inspect live PostgreSQL 17.12 database size, active connections, 100% RLS compliance (41/41 tables), per-table row counts and sizes, plus tsl-media Storage usage, MIME compliance (100% WebP), and top largest files."),
        ("SEO & AI Discovery Tab", "Check live metadata completeness gauges across all pages, /sitemap.xml URL coverage, /robots.txt AI-bot policy, /llms.txt, and 9-tool /api/mcp health, plus actionable checklists for any missing titles or descriptions."),
        ("Performance & Core Web Vitals Tab", "Review real visitor p50 and p75 LCP, INP, CLS, FCP, and TTFB metrics color-coded against Google thresholds across desktop and mobile."),
        ("SEO & CTA Funnels Tab", "Track incoming traffic across Organic Search, AI Search (ChatGPT, Perplexity, Claude, Gemini, Copilot), Direct, Social, Referral, and Campaigns alongside the 7-stage CTA-to-Attendance funnel (Page View -> CTA Click -> Form Open -> Form Submit -> Registered -> Paid -> Checked In)."),
    ])

    m.h2("14.2 Module 18: Enterprise Backup & Restore Console (/admin/backups)")
    m.body(
        "Strictly restricted to Super Administrators, /admin/backups exports complete canonical JSON snapshots across all 29 application tables with a cryptographic SHA-256 integrity hash and logs every backup to system_backups. Before any restore executes, the server runs a mandatory Dry-Run Validation verifying the SHA-256 hash and displaying a side-by-side table row diff, followed by a confirmation gate. Authentication accounts, RBAC tables, and encrypted provider secrets are safely excluded so restores never lock out staff."
    )
    m.screenshot("39-admin-backups.png", "Module 18 — Super-Admin Backup & Restore Console (/admin/backups) for 29-table SHA-256 JSON snapshots and dry-run-validated disaster recovery.")

    # CHAPTER 15
    m.h1("15. MODULE 19: SYSTEM CONFIGURATION, ANTI-ABUSE AND MAINTENANCE (/admin/system)", page_break=True)
    m.body(
        "System Configuration centralizes all external integrations, outbound email anti-abuse defenses, zero-flash Maintenance Mode controls, and chronological system audit logs across six tabs: Payments, Email, SMS, Email Security & Anti-Abuse, Maintenance & Downtime, and Audit Logs."
    )
    m.screenshot("40-admin-system-config.png", "Module 19a — System Configuration (/admin/system) managing modular Payment, Email, and SMS providers with live Test Provider diagnostics.")
    m.screenshot("41-admin-system-antiabuse-maint.png", "Module 19b — Maintenance Mode & Downtime Controls (/admin/system?tab=maintenance) featuring Scheduled Downtime Banner and Zero-Flash Full Maintenance Mode.")

    m.h2("15.1 Managing Payment, Email and SMS Providers")
    m.steps([
        ("Switch Sandbox to Live Safely", "Open the Payments, Email, or SMS tab, select your desired provider (Paystack, Hubtel, Flutterwave, Stripe; Brevo API/SMTP, Resend, Custom SMTP; Arkesel, Hubtel SMS, mNotify, Twilio), enter live credentials, toggle 'Active' and 'Default', and click 'Save Provider'."),
        ("Always Run 'Test Provider' Before Going Live", "Click 'Test Provider' to verify live API/SMTP connectivity before opening workshop registrations. Secret keys are stored server-side and never returned to the browser."),
    ])

    m.h2("15.2 Operating Email Anti-Abuse & Outbound Master Kill Switch (?tab=anti-abuse)")
    m.steps([
        ("Keep Unverified Auto-Replies Disabled", "Leave 'Disable Automated Replies to Unverified External Form Submitters' ON so bots submitting public forms can never trigger outgoing mail from @tslsustainability.com."),
        ("Adjust Daily Cap & Rate Limits", "Review the daily outbound email cap (default 250/day), public form rate limits (default 5 per 15 min per IP), and optional Cloudflare Turnstile keys (when absent, the built-in server cryptographic SVG arithmetic CAPTCHA operates automatically at GHS 0 cost)."),
        ("Emergency Master Outbound Email Kill Switch", "If suspicious mail traffic is ever noticed, toggle 'Master Outbound Email' OFF and confirm. All server email dispatches immediately fail closed until re-enabled."),
    ])

    m.h2("15.3 Operating Downtime Banner and Zero-Flash Maintenance Mode (?tab=maintenance)")
    m.steps([
        ("Scheduled Downtime Banner (Advance Warning)", "Before major site updates, enable 'Downtime Banner Active' and enter a concise notice (e.g., 'Scheduled maintenance tonight 22:00–23:00 GMT'). A non-blocking amber banner appears at the top of public pages while keeping registration open."),
        ("Zero-Flash Full Maintenance Mode", "Toggle 'Enable Full Maintenance Mode', verify the headline, message, and scheduled start/end timestamps, click 'Save Maintenance Settings', and confirm. Public routes switch immediately to the branded Maintenance screen with zero flash of the underlying website, while /admin stays 100% accessible to staff."),
    ])

    # =========================================================================
    # PART III — OPERATIONAL PLAYBOOKS & TROUBLESHOOTING
    # =========================================================================
    m.part_banner(
        "Part III",
        "Operational Playbooks, Checklists and Support Escalation",
        "Repeatable standard operating procedures for running TSL Academy cohorts and summits smoothly, plus rapid troubleshooting references.",
    )

    # CHAPTER 16
    m.h1("16. STANDARD OPERATING PLAYBOOKS (EVENT & ACADEMY LIFECYCLE)")
    m.table(
        ["Stage", "Operational Action Checklist", "Admin Module"],
        [
            ["1. Pre-Event Setup (2–4 Weeks Out)", "Create event with early-bird/group pricing & payment mode; link event sponsors; verify Paystack/Brevo/SMS 'Test Provider'; configure Badge Template & Certificate Template; publish Interactive Ad spotlight; broadcast Email & GSM-7 SMS invitation to CRM contacts.", "/events, /partners, /ads, /templates, /marketing"],
            ["2. Registration & Billing (Ongoing)", "Monitor seat utilization on Dashboard; issue and email INV-TSL-YYYY-NNNN proforma invoices for corporate cohorts; reconcile incoming bank transfers ('Mark Paid'); export attendee roster for catering/venue headcount.", "/admin, /events?tab=registrations"],
            ["3. Day Before Event", "Send reminder Email + feature-phone 6-digit PIN Pass SMS to all confirmed attendees; print 2 copies of the A4 Venue Entrance Self-Check-In QR Standee; run 1 test badge print on your thermal/PVC/A4 printer to confirm margins.", "/attendance, /events?tab=badges"],
            ["4. Event-Day Entrance Desk", "Display printed A4 Venue Entrance QR Standee at hall entry; open /admin/kiosk (or /admin/attendance) on front-desk laptop/tablet; print incoming self-check-in badges live from the Badge Print Queue; register feature-phone or walk-in guests via '+ Walk-In / Feature Phone'.", "/attendance, /kiosk, /checkin"],
            ["5. Post-Event Credentialing & Archive", "Click 'Bulk Issue Checked-In' in Certificates to issue verifiable credentials (Digital or Manual Wet-Ink mode); download 300 DPI PDFs/PNGs if printing framed copies; upload compressed WebP summit photos to Gallery; take a fresh 29-table SHA-256 Backup snapshot.", "/certificates, /content, /backups"],
        ],
        [1.35, 3.85, 1.50],
        header_hex=HEX_FOREST,
        font_size=8.4,
    )

    # CHAPTER 17
    m.h1("17. TROUBLESHOOTING GUIDE AND SUPPORT ESCALATION", page_break=True)
    m.table(
        ["Observed Symptom", "Most Likely Cause", "Immediate Staff Resolution"],
        [
            ["Outbound test email fails or says 'Blocked by Anti-Abuse Guard'", "Master Outbound Email Kill Switch is OFF, daily cap reached, or Brevo/SMTP credentials expired.", "Open /admin/system?tab=anti-abuse to confirm Outbound Email is ON and review the Anti-Abuse Audit Log; run 'Test Provider' under /admin/system?tab=email."],
            ["SMS messages do not arrive on Ghanaian networks", "Insufficient prepaid SMS credits, unapproved Alphanumeric Sender ID, or missing +233 phone formatting.", "Check prepaid balance in Arkesel/Hubtel/mNotify portal, confirm Sender ID is whitelisted across MTN/Telecel/AT, and test via /admin/system?tab=sms."],
            ["Certificate prints without digital signatures", "Master toggle is set to 'Manual Wet-Ink Signing' or signatory has no transparent signature uploaded.", "Open /admin/certificates, verify the master toggle is set to 'Digital Signatures', upload a transparent PNG/WebP signature for each signatory, and save."],
            ["Badge thermal printer clips text or prints blank second page", "Browser print dialog scale/margins overridden or wrong paper size selected in printer driver.", "In the print dialog, set Margins to 'None', Scale to '100%' (Default), enable 'Background graphics', and match printer stock size to the chosen Badge Studio standard (e.g., 90x125mm or 4x6 in)."],
            ["Gallery photo cannot be deleted ('In Use' warning)", "The image is still referenced by a published CMS section, service, event, partner, or article.", "Click the reference list in the confirmation modal, replace the image in that module first, then delete the unused media asset cleanly."],
            ["Paystack checkout shows 'Test Mode' banner", "Paystack provider is still configured with sandbox test keys.", "Open /admin/system?tab=payments, replace sandbox credentials with TSL's approved Paystack live keys after KYC verification, save, and click 'Test Provider'."],
            ["Public website shows Maintenance Screen unexpectedly", "Full Maintenance Mode toggle is still ON after an update window.", "Sign in directly at /admin, click the amber 'Maintenance Mode' pill in the top header, toggle Maintenance Mode OFF, and save. Public pages recover instantaneously."],
        ],
        [1.70, 1.85, 3.15],
        font_size=8.3,
    )

    m.callout(
        "Official SectorFusion Enterprise Technical Support & Escalation",
        "For platform support, DNS/email authentication changes, SLA maintenance requests, or emergency incident escalation, contact SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873) — Adjringanor, East Legon, Accra, Ghana | Telephone / WhatsApp: +233 246 904 618 | Email: info@sectorfusionenterprise.com | Web: https://www.sectorfusionenterprise.com. During flagship TSL Sustainability summits and IFRS S1/S2 cohorts covered under the Annual Maintenance SLA, critical technical requests receive same-day priority response.",
    )

    m.save()


if __name__ == "__main__":
    build_manual()

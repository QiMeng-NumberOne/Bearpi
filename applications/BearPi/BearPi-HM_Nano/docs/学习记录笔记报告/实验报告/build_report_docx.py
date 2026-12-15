# -*- coding: utf-8 -*-
"""Build the final Word report from the Markdown source and the provided .doc cover."""
from pathlib import Path
import re
import sys

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.style import WD_STYLE_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")

BASE = Path(r"D:\MyProject\bearpi\bearpi-hm_nano\applications\BearPi\BearPi-HM_nano\docs\学习记录笔记报告\实验报告")
MD = BASE / "实验报告.md"
TEMPLATE = BASE / "template_inspect.docx"
OUT_DOCX = BASE / "222023501210260-黄道帅-Project-1-完成版.docx"
OUT_DOC_DIR = BASE / "提交"
OUT_DOC_DIR.mkdir(exist_ok=True)
OUT_DOC = OUT_DOC_DIR / "222023501210260-黄道帅-Project-1.doc"

CN_BODY = "宋体"
CN_HEAD = "黑体"
EN_BODY = "Times New Roman"
EN_CODE = "Consolas"


def set_run_font(run, cn=CN_BODY, en=EN_BODY, size=10.5, bold=None, color=None):
    run.font.name = en
    run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if color:
        run.font.color.rgb = RGBColor(*color)
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:eastAsia"), cn)
    rfonts.set(qn("w:ascii"), en)
    rfonts.set(qn("w:hAnsi"), en)


def set_style_font(style, cn, en, size, bold=False, color=(0, 0, 0)):
    style.font.name = en
    style.font.size = Pt(size)
    style.font.bold = bold
    style.font.color.rgb = RGBColor(*color)
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    for key in ("w:eastAsia", "w:ascii", "w:hAnsi"):
        rfonts.set(qn(key), cn if key == "w:eastAsia" else en)


def shade_paragraph(p, fill="F2F2F2"):
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    pPr.append(shd)


def shade_cell(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tcPr.append(shd)


def set_table_borders(table):
    tblPr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), "4")
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), "8EA9C1")
        borders.append(node)
    tblPr.append(borders)


def set_cell_margins(table, top=40, start=60, bottom=40, end=60):
    tblPr = table._tbl.tblPr
    mar = OxmlElement("w:tblCellMar")
    for side, val in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        mar.append(node)
    tblPr.append(mar)


def set_repeat_table_header(row):
    trPr = row._tr.get_or_add_trPr()
    tblHeader = OxmlElement("w:tblHeader")
    tblHeader.set(qn("w:val"), "true")
    trPr.append(tblHeader)
    cantSplit = OxmlElement("w:cantSplit")
    cantSplit.set(qn("w:val"), "true")
    trPr.append(cantSplit)


def add_page_number(paragraph):
    run = paragraph.add_run()
    fldChar = OxmlElement("w:fldChar")
    fldChar.set(qn("w:fldCharType"), "begin")
    instrText = OxmlElement("w:instrText")
    instrText.set(qn("xml:space"), "preserve")
    instrText.text = "PAGE"
    fldChar2 = OxmlElement("w:fldChar")
    fldChar2.set(qn("w:fldCharType"), "end")
    run._r.append(fldChar)
    run._r.append(instrText)
    run._r.append(fldChar2)
    set_run_font(run, size=9, color=(120, 120, 120))


def add_header_footer(doc):
    section = doc.sections[0]
    section.different_first_page_header_footer = True
    header = section.header
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = hp.add_run("HarmonyOS 全栈开发例程学习总结报告")
    set_run_font(r, size=9, color=(120, 120, 120))
    # bottom border on header
    pPr = hp._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "4")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), "BFBFBF")
    pBdr.append(bottom)
    pPr.append(pBdr)

    footer = section.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = fp.add_run("第 ")
    set_run_font(r, size=9, color=(120, 120, 120))
    add_page_number(fp)
    r = fp.add_run(" 页")
    set_run_font(r, size=9, color=(120, 120, 120))


def fill_cover(doc):
    values = [
        "姓名：黄道帅",
        "学号：222023501210260",
        "年级：2024",
        "时间：2026年9月1日—11月1日",
    ]
    for idx, text in zip(range(9, 13), values):
        p = doc.paragraphs[idx]
        for r in list(p.runs):
            r._element.getparent().remove(r._element)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(text)
        set_run_font(r, cn=CN_HEAD, en=CN_HEAD, size=16, bold=False)
        p.paragraph_format.space_before = Pt(4)
        p.paragraph_format.space_after = Pt(4)
    # tighten the blank area between title and name, and between time and college
    for p in list(doc.paragraphs[4:9]):
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        for r in p.runs:
            r.font.size = Pt(6)
    for p in list(doc.paragraphs[13:20]):
        p._element.getparent().remove(p._element)
    college_idx = None
    for idx, p in enumerate(doc.paragraphs):
        if "计算机与信息科学学院" in p.text:
            p.paragraph_format.space_before = Pt(10)
            p.paragraph_format.space_after = Pt(0)
            college_idx = idx
            break
    # remove every paragraph after the college line (template instructions)
    if college_idx is not None:
        for p in list(doc.paragraphs[college_idx + 1:]):
            p._element.getparent().remove(p._element)


def add_inline(paragraph, text, base_size=10.5, color=None, bold=False):
    """Parse **bold** and `code` inline markers."""
    token_re = re.compile(r"(\*\*.+?\*\*|`[^`]+`)")
    pos = 0
    for m in token_re.finditer(text):
        if m.start() > pos:
            r = paragraph.add_run(text[pos:m.start()])
            set_run_font(r, size=base_size, bold=bold, color=color)
        token = m.group(0)
        if token.startswith("**"):
            r = paragraph.add_run(token[2:-2])
            set_run_font(r, size=base_size, bold=True, color=color)
        else:
            r = paragraph.add_run(token[1:-1])
            set_run_font(r, cn=CN_BODY, en=EN_CODE, size=base_size - 0.5, color=(64, 64, 64))
            # subtle code shading
            rPr = r._element.get_or_add_rPr()
            shd = OxmlElement("w:shd")
            shd.set(qn("w:val"), "clear")
            shd.set(qn("w:color"), "auto")
            shd.set(qn("w:fill"), "EFEFEF")
            rPr.append(shd)
        pos = m.end()
    if pos < len(text):
        r = paragraph.add_run(text[pos:])
        set_run_font(r, size=base_size, bold=bold, color=color)


def add_body_paragraph(doc, text, indent=True, align=WD_ALIGN_PARAGRAPH.JUSTIFY):
    p = doc.add_paragraph()
    p.paragraph_format.line_spacing = 1.5
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.alignment = align
    if indent:
        p.paragraph_format.first_line_indent = Pt(21)
    add_inline(p, text)
    return p


def add_heading(doc, text, level):
    p = doc.add_paragraph(style=f"RptHeading{level}")
    p.paragraph_format.keep_with_next = True
    add_inline(p, text, base_size={1: 16, 2: 14, 3: 12, 4: 10.5}[level])
    # Heading styles already set; force run font/size for Chinese
    for r in p.runs:
        set_run_font(r, cn=CN_HEAD, en=CN_HEAD, size={1: 16, 2: 14, 3: 12, 4: 10.5}[level], bold=True)
    return p


def add_code_block(doc, code):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.3)
    p.paragraph_format.right_indent = Cm(0.2)
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.first_line_indent = Pt(0)
    p.paragraph_format.keep_together = True
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    shade_paragraph(p, "F7F7F7")
    for i, line in enumerate(code.splitlines()):
        if i:
            p.add_run().add_break()
        r = p.add_run(line if line else " ")
        set_run_font(r, cn=CN_BODY, en=EN_CODE, size=8.5, color=(40, 40, 40))
    return p


def add_flow_block(doc, lines):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.5)
    p.paragraph_format.space_before = Pt(1)
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.line_spacing = 1.15
    p.paragraph_format.first_line_indent = Pt(0)
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    for i, line in enumerate(lines):
        if i:
            p.add_run().add_break()
        r = p.add_run(line)
        set_run_font(r, cn=CN_BODY, en=EN_CODE, size=9.5, color=(50, 50, 50))
    return p


def add_quote(doc, lines):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.8)
    p.paragraph_format.right_indent = Cm(0.3)
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.3
    p.paragraph_format.first_line_indent = Pt(0)
    shade_paragraph(p, "F2F2F2")
    for i, line in enumerate(lines):
        if i:
            p.add_run().add_break()
        add_inline(p, line, base_size=9.5, color=(80, 80, 80))
    return p


def add_bullet(doc, text, numbered=False):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.85)
    p.paragraph_format.first_line_indent = Cm(-0.35)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.35
    prefix = "• " if not numbered else "• "
    add_inline(p, prefix + text)
    return p


def add_image(doc, path, alt):
    path = (BASE / path).resolve()
    if not path.exists():
        return None
    try:
        with Image.open(path) as im:
            w, h = im.size
        width = min(Cm(14.6), Cm(15.8))
        # keep very tall screenshots within page height
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(4)
        p.paragraph_format.space_after = Pt(2)
        p.add_run().add_picture(str(path), width=width)
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.paragraph_format.space_before = Pt(0)
        cap.paragraph_format.space_after = Pt(6)
        r = cap.add_run(alt)
        set_run_font(r, size=9, color=(90, 90, 90))
        return p
    except Exception as exc:
        print("image failed", path, exc)
        return None


def split_table_row(line):
    parts = line.strip().strip("|").split("|")
    return [p.strip() for p in parts]


def is_separator_row(line):
    cells = split_table_row(line)
    return bool(cells) and all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c)


def add_table(doc, rows):
    if not rows:
        return
    header = split_table_row(rows[0])
    ncols = len(header)
    body = [split_table_row(r) for r in rows[1:] if not is_separator_row(r)]
    t = doc.add_table(rows=1, cols=ncols)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(t)
    set_cell_margins(t)
    # fixed widths for the 29-case checklist and extension table
    if ncols == 6 and "运行现象" in header and "备注" in header:
        widths = [Cm(1.0), Cm(1.5), Cm(3.2), Cm(2.0), Cm(6.4), Cm(2.9)]
        t.autofit = False
        tblPr = t._tbl.tblPr
        layout = OxmlElement("w:tblLayout")
        layout.set(qn("w:type"), "fixed")
        tblPr.append(layout)
        for i, w in enumerate(widths):
            t.columns[i].width = w
            for row in t.rows:
                row.cells[i].width = w
    else:
        t.autofit = True
    hdr = t.rows[0]
    set_repeat_table_header(hdr)
    for i, text in enumerate(header):
        cell = hdr.cells[i]
        cell.text = ""
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(1)
        p.paragraph_format.space_after = Pt(1)
        add_inline(p, text, base_size=8.5, bold=True)
        for r in p.runs:
            set_run_font(r, size=8.5, bold=True, color=(20, 20, 20))
        shade_cell(cell, "D9EAF7")
    for row in body:
        cells = t.add_row().cells
        trPr = t.rows[-1]._tr.get_or_add_trPr()
        cantSplit = OxmlElement("w:cantSplit")
        cantSplit.set(qn("w:val"), "true")
        trPr.append(cantSplit)
        for i in range(ncols):
            text = row[i] if i < len(row) else ""
            cell = cells[i]
            cell.text = ""
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(1)
            p.paragraph_format.space_after = Pt(1)
            p.paragraph_format.line_spacing = 1.0
            add_inline(p, text, base_size=8.5)
            for r in p.runs:
                set_run_font(r, size=8.5)
    if ncols == 6 and "运行现象" in header and "备注" in header:
        for i, w in enumerate(widths):
            t.columns[i].width = w
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = w
    spacer = doc.add_paragraph()
    spacer.paragraph_format.first_line_indent = Pt(0)
    spacer.paragraph_format.space_before = Pt(0)
    spacer.paragraph_format.space_after = Pt(2)
    return t


def is_flow_line(line):
    s = line.lstrip()
    return bool(re.match(r"^[①-⑳]", s) or re.match(r"^(→|├|└|│)", s) or line.startswith("  "))


def normalize_emoji(text):
    return text.replace("✅", "✓").replace("⬜", "□")


def build():
    doc = Document(TEMPLATE)
    fill_cover(doc)

    # base styles
    normal = doc.styles["Normal"]
    set_style_font(normal, CN_BODY, EN_BODY, 10.5)
    normal.paragraph_format.line_spacing = 1.5
    normal.paragraph_format.space_after = Pt(0)
    for level, size in ((1, 16), (2, 14), (3, 12), (4, 10.5)):
        style_name = f"RptHeading{level}"
        st = doc.styles.add_style(style_name, WD_STYLE_TYPE.PARAGRAPH)
        st.base_style = doc.styles["Normal"]
        set_style_font(st, CN_HEAD, CN_HEAD, size, bold=True)
        st.paragraph_format.space_before = Pt({1: 14, 2: 10, 3: 8, 4: 6}[level])
        st.paragraph_format.space_after = Pt({1: 8, 2: 6, 3: 4, 4: 3}[level])
        st.paragraph_format.keep_with_next = True
        st.paragraph_format.first_line_indent = Pt(0)
        if level == 1:
            st.paragraph_format.page_break_before = False

    add_header_footer(doc)

    lines = MD.read_text(encoding="utf-8").splitlines()
    start = next(i for i, l in enumerate(lines) if l.startswith("## 1. 学习概述"))
    i = start
    n = len(lines)
    first_h1 = True
    while i < n:
        line = lines[i]
        s = line.strip()
        if not s:
            i += 1
            continue
        if s == "---":
            i += 1
            continue
        # fenced code
        if s.startswith("```"):
            i += 1
            block = []
            while i < n and not lines[i].strip().startswith("```"):
                block.append(lines[i])
                i += 1
            i += 1
            add_code_block(doc, "\n".join(block))
            continue
        # image
        m = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)$", s)
        if m:
            add_image(doc, m.group(2), normalize_emoji(m.group(1)))
            i += 1
            continue
        # table
        if s.startswith("|") and i + 1 < n and is_separator_row(lines[i + 1]):
            rows = [line]
            i += 1
            while i < n and lines[i].strip().startswith("|"):
                rows.append(lines[i])
                i += 1
            add_table(doc, rows)
            continue
        # heading
        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            # Markdown uses ## for report-level 1, ### for level 2, #### for level 3.
            level = max(1, len(m.group(1)) - 1)
            text = m.group(2).strip()
            if level == 1:
                if first_h1:
                    first_h1 = False
                else:
                    doc.add_page_break()
            if text.startswith("3.3.3 "):
                doc.add_page_break()
            # Markdown note bold headings
            add_heading(doc, text, min(level, 4))
            i += 1
            continue
        # standalone bold line -> heading 4
        m = re.match(r"^\*\*(.+?)\*\*$", s)
        if m and len(m.group(1)) <= 40:
            add_heading(doc, m.group(1), 4)
            i += 1
            continue
        # blockquote
        if s.startswith(">"):
            q = []
            while i < n and lines[i].strip().startswith(">"):
                q.append(lines[i].strip()[1:].strip())
                i += 1
            add_quote(doc, q)
            continue
        # list
        if re.match(r"^[-*]\s+", s) or re.match(r"^\d+\.\s+", s):
            ordered = bool(re.match(r"^\d+\.\s+", s))
            text = re.sub(r"^([-*]|\d+\.)\s+", "", s)
            text = text.replace("[x]", "☑").replace("[ ]", "☐")
            add_bullet(doc, text, numbered=ordered)
            i += 1
            continue
        # flow/preformatted consecutive lines
        if is_flow_line(line):
            flow = []
            while i < n and is_flow_line(lines[i]):
                flow.append(lines[i].rstrip())
                i += 1
            add_flow_block(doc, flow)
            continue
        # paragraph: gather until blank/special
        para = [s]
        i += 1
        while i < n:
            nxt = lines[i]
            ns = nxt.strip()
            if not ns or ns == "---" or ns.startswith("```") or ns.startswith("|") or ns.startswith("!["):
                break
            if re.match(r"^(#{1,4})\s+", nxt) or re.match(r"^[-*]\s+", ns) or re.match(r"^\d+\.\s+", ns) or ns.startswith(">"):
                break
            if is_flow_line(nxt):
                break
            para.append(ns)
            i += 1
        add_body_paragraph(doc, "".join(para))

    # document properties
    doc.core_properties.title = "HarmonyOS全栈开发例程学习总结报告"
    doc.core_properties.author = "黄道帅"
    doc.core_properties.subject = "第一阶段例程学习总结"

    doc.save(OUT_DOCX)
    print("saved", OUT_DOCX, OUT_DOCX.stat().st_size)


if __name__ == "__main__":
    build()

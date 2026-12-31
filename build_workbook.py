"""Susun file Excel laporan Google Review dari data ulasan (JSON).

Isi file:
  - Dashboard : pilih outlet + pilih periode -> angka ringkas, tabel 12 periode, grafik,
                10 keluhan terbaru, dan perbandingan semua outlet.
  - 1 sheet per outlet : laporan outlet di atas (pilih periode sendiri), data ulasan di bawah.

Data ulasan tiap outlet mulai baris DATA_FIRST (header di DATA_HEADER). Apps Script
menyisipkan ulasan baru tepat di bawah header sehingga urutan tetap terbaru di atas.

Pakai:
  python build_workbook.py                                  # data contoh
  python build_workbook.py data/reviews.json laporan.xlsx --config config/outlets.json
"""
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

from openpyxl import Workbook
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.chart.shapes import GraphicalProperties
from openpyxl.chart.text import RichText
from openpyxl.drawing.line import LineProperties
from openpyxl.drawing.text import CharacterProperties, Paragraph, ParagraphProperties
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.formula import ArrayFormula

WIB = timezone(timedelta(hours=7))
ROOT = Path(__file__).resolve().parent
OPEN_DAYS = 30             # keluhan lebih lama dari ini tidak ditandai Open
DATA_HEADER = 25           # baris judul tabel data di sheet outlet
DATA_FIRST = DATA_HEADER + 1
LAST = 20000               # batas bawah rentang rumus
N_PERIODS = 12
TARGET = 4.5               # garis target di grafik rating
PERIOD_TYPES = ["Mingguan", "Bulanan", "3 Bulanan", "6 Bulanan", "Tahunan"]

# Kolom data (kiri = yang dilihat user, kanan = teknis & disembunyikan)
DATA_COLS = [
    ("Tanggal Ulasan", 20), ("Nama Pelanggan", 22), ("Rating", 10), ("Isi Ulasan", 55),
    ("Balasan Pemilik", 34), ("Kategori Keluhan", 16), ("PIC", 13), ("Tindak Lanjut", 28),
    ("Status", 11), ("Sumber", 13), ("Link", 12),
    ("Tanggal Balasan", 17), ("Makanan", 9), ("Layanan", 9), ("Suasana", 9), ("ID Ulasan", 14),
]
HIDDEN_FROM = 12  # kolom L dst disembunyikan
KATEGORI = ["Rasa", "Porsi", "Pelayanan", "Waktu Tunggu", "Kebersihan", "Harga", "Suasana", "Pesanan Salah", "Lainnya"]
STATUS = ["Open", "Proses", "Selesai"]
SUMBER = ["Google Maps", "Instagram", "WhatsApp"]

KEYWORDS = [
    ("Waktu Tunggu", r"\b(lama|lambat|lelet|nunggu|menunggu|antri|antre|waiting|slow|kelamaan)\b"),
    ("Kebersihan", r"\b(kotor|jorok|bau|lalat|kecoa|rambut|dirty|tidak bersih|ga bersih|gak bersih)\b"),
    ("Pelayanan", r"\b(pelayan|pelayanan|jutek|judes|ketus|kasar|cuek|tidak ramah|ga ramah|gak ramah|staff|karyawan|kasir|waiter|service|rude)\b"),
    ("Pesanan Salah", r"\b(salah pesan|pesanan salah|salah order|kurang item|tidak sesuai pesanan|ketinggalan|missing)\b"),
    ("Porsi", r"\b(porsi|sedikit|kecil banget|portion)\b"),
    ("Harga", r"\b(mahal|harga|pricey|expensive|overprice)\b"),
    ("Rasa", r"\b(rasa|hambar|asin|keasinan|manis|amis|dingin|anyep|alot|keras|basi|enak|kuah|mie|mi|taste|bland|salty)\b"),
    ("Suasana", r"\b(panas|gerah|sempit|berisik|ac|parkir|tempat)\b"),
]

NAVY = "1F3A5F"
THIN = Side(style="thin", color="D0D7DE")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
HEAD_FILL = PatternFill("solid", fgColor=NAVY)
HEAD_FONT = Font(bold=True, color="FFFFFF")
PICK_FILL = PatternFill("solid", fgColor="FFF2CC")
CARD_FILL = PatternFill("solid", fgColor="EEF3F9")
# Warna format bersyarat: isi fg & bg sekaligus (Excel memakai bgColor, Google Sheets fgColor)
RED = PatternFill("solid", fgColor="F8D7DA", bgColor="F8D7DA")
YELLOW = PatternFill("solid", fgColor="FFF3CD", bgColor="FFF3CD")
GREY = Font(italic=True, color="777777")
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)


# ---------------------------------------------------------------- util
def to_dt(us):
    if not us:
        return None
    return datetime.fromtimestamp(us / 1_000_000, tz=WIB).replace(tzinfo=None, second=0, microsecond=0)


def guess_kategori(text, rating, food, service, atmos):
    if rating is None or rating > 3:
        return ""
    t = (text or "").lower()
    found = [k for k, pat in KEYWORDS if re.search(pat, t)]
    if not found:
        if service is not None and service <= 3:
            found.append("Pelayanan")
        if food is not None and food <= 3:
            found.append("Rasa")
        if atmos is not None and atmos <= 3:
            found.append("Suasana")
    return found[0] if found else ("Lainnya" if t.strip() else "")


def q(sheet):
    return "'" + sheet.replace("'", "''") + "'"


def head(ws, row, c1, c2):
    for c in range(c1, c2 + 1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HEAD_FILL
        cell.font = HEAD_FONT
        cell.alignment = CENTER
        cell.border = BORDER


def section_title(ws, row, text):
    ws.cell(row=row, column=1, value=text).font = Font(bold=True, size=12, color=NAVY)


def boxed(ws, r1, r2, c1, c2):
    for r in range(r1, r2 + 1):
        for c in range(c1, c2 + 1):
            ws.cell(row=r, column=c).border = BORDER


# ------------------------------------------------- rumus laporan per periode
def period_formulas(rng, idx, first, k, qc, rc, row):
    """rng(col) -> string rentang kolom data. idx/first = sel indeks periode & tanggal ulasan pertama.
    qc/rc = huruf kolom bantu mulai/akhir."""
    Q, R = f"${qc}{row}", f"${rc}{row}"
    start = (
        f"=IF({idx}=1,TODAY()-WEEKDAY(TODAY(),3)-7*{k},"
        f"EDATE(DATE(YEAR(TODAY()),CHOOSE({idx},1,MONTH(TODAY()),INT((MONTH(TODAY())-1)/3)*3+1,IF(MONTH(TODAY())<7,1,7),1),1),"
        f"-{k}*CHOOSE({idx},1,1,3,6,12)))"
    )
    end = f"=IF({idx}=1,{Q}+7,EDATE({Q},CHOOSE({idx},1,1,3,6,12)))"
    label = (
        f'=IF({R}<={first},"",IF({idx}=1,TEXT({Q},"dd/mm")&" - "&TEXT({R}-1,"dd/mm/yyyy"),'
        f'IF({idx}=2,TEXT({Q},"mmmm yyyy"),IF({idx}=3,"Kuartal "&(INT((MONTH({Q})-1)/3)+1)&" "&YEAR({Q}),'
        f'IF({idx}=4,"Semester "&IF(MONTH({Q})<7,1,2)&" "&YEAR({Q}),"Tahun "&YEAR({Q}))))))'
    )
    A, C, E = rng("A"), rng("C"), rng("E")
    inr = f'{A},">="&{Q},{A},"<"&{R}'
    lab = f"$A{row}"
    stars = "&\"   \"&".join(f'"★{s}: "&COUNTIFS({inr},{C},{s})' for s in (5, 4, 3, 2, 1))
    return {
        "start": start,
        "end": end,
        "label": label,
        "count": f'=IF({lab}="","",COUNTIFS({inr}))',
        "avg": f'=IF({lab}="","",IFERROR(AVERAGEIFS({C},{inr}),"-"))',
        "stars": f'=IF({lab}="","",{stars})',
        "neg": f'=IF({lab}="","",COUNTIFS({inr},{C},"<=3"))',
        "noreply": f'=IF({lab}="","",COUNTIFS({inr},{C},"<=3",{E},""))',
    }


def kpi_formulas(rng):
    A, C, E, I = rng("A"), rng("C"), rng("E"), rng("I")
    last30 = f'{A},">="&(TODAY()-30)'
    return [
        ("Total Ulasan", f'=COUNTIFS({A},">0")', "0"),
        ("Rata-rata Rating", f'=IFERROR(AVERAGEIFS({C},{A},">0"),"-")', "0.00"),
        ("Ulasan Bintang 1-3", f'=COUNTIFS({A},">0",{C},"<=3")', "0"),
        ("Bintang 1-3 Belum Dibalas", f'=COUNTIFS({A},">0",{C},"<=3",{E},"")', "0"),
        ("Keluhan Status Open", f'=COUNTIFS({I},"Open")', "0"),
        ("Ulasan 30 Hari Terakhir", f"=COUNTIFS({last30})", "0"),
        ("Rata-rata 30 Hari", f'=IFERROR(AVERAGEIFS({C},{last30}),"-")', "0.00"),
    ]


def write_kpis(ws, row, kpis, ncols):
    for i, (label, f, fmt) in enumerate(kpis[:ncols], start=1):
        a = ws.cell(row=row, column=i, value=label)
        a.font = Font(bold=True, color="555555", size=9)
        a.fill = CARD_FILL
        a.alignment = CENTER
        b = ws.cell(row=row + 1, column=i, value=f)
        b.font = Font(bold=True, size=16, color=NAVY)
        b.fill = CARD_FILL
        b.alignment = CENTER
        b.number_format = fmt
    ws.row_dimensions[row].height = 30
    ws.row_dimensions[row + 1].height = 30
    boxed(ws, row, row + 1, 1, ncols)


def write_period_table(ws, hdr_row, rng, idx_cell, first_cell, qc, rc):
    heads = ["Periode", "Jumlah Ulasan", "Rata-rata", "Sebaran Bintang", "Bintang 1-3", "Belum Dibalas"]
    for i, h in enumerate(heads, start=1):
        ws.cell(row=hdr_row, column=i, value=h)
    head(ws, hdr_row, 1, len(heads))
    for k in range(N_PERIODS):
        r = hdr_row + 1 + k
        f = period_formulas(rng, idx_cell, first_cell, k, qc, rc, r)
        ws[f"{qc}{r}"] = f["start"]
        ws[f"{qc}{r}"].number_format = "dd/mm/yyyy"
        ws[f"{rc}{r}"] = f["end"]
        ws[f"{rc}{r}"].number_format = "dd/mm/yyyy"
        vals = [f["label"], f["count"], f["avg"], f["stars"], f["neg"], f["noreply"]]
        for i, v in enumerate(vals, start=1):
            c = ws.cell(row=r, column=i, value=v)
            c.border = BORDER
            c.alignment = Alignment(horizontal="left" if i in (1, 4) else "center")
        ws.cell(row=r, column=3).number_format = "0.00"
    last = hdr_row + N_PERIODS
    ws.conditional_formatting.add(f"C{hdr_row+1}:C{last}", CellIsRule(operator="between", formula=["0.01", "4.2"], fill=RED))
    ws.conditional_formatting.add(f"F{hdr_row+1}:F{last}", CellIsRule(operator="greaterThan", formula=["0"], fill=YELLOW))
    return last


def period_picker(ws, row, label_col, pick_col, idx_cell):
    ws.cell(row=row, column=label_col, value="Pilih Periode ▸").font = Font(bold=True)
    c = ws.cell(row=row, column=pick_col, value="Bulanan")
    c.fill = PICK_FILL
    c.font = Font(bold=True, size=12)
    c.border = BORDER
    c.alignment = CENTER
    dv = DataValidation(type="list", formula1='"' + ",".join(PERIOD_TYPES) + '"', allow_blank=False)
    ws.add_data_validation(dv)
    dv.add(c.coordinate)
    p = c.coordinate.replace(get_column_letter(pick_col), "$" + get_column_letter(pick_col) + "$")
    ws[idx_cell] = f'=IF({p}="Mingguan",1,IF({p}="Bulanan",2,IF({p}="3 Bulanan",3,IF({p}="6 Bulanan",4,5))))'


# ---------------------------------------------------------------- sheet outlet
def write_outlet_sheet(wb, sheet, city, rows, as_of):
    open_since = as_of - timedelta(days=OPEN_DAYS)
    ws = wb.create_sheet(sheet)
    for i, (h, w) in enumerate(DATA_COLS, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.column_dimensions["Q"].width = 12
    ws.column_dimensions["R"].width = 12

    ws["A1"] = sheet
    ws["A1"].font = Font(bold=True, size=16, color=NAVY)
    ws["A2"] = f"Kota: {city}"
    ws["A2"].font = GREY
    ws["D1"] = "← Kembali ke Dashboard"
    ws["D1"].hyperlink = "#'Dashboard'!A1"
    ws["D1"].font = Font(color="1155CC", underline="single")

    rng = lambda col: f"${col}${DATA_HEADER}:${col}${LAST}"
    # sel bantu (disembunyikan bersama kolom Q:R)
    ws["Q3"] = "indeks periode"
    ws["R3"] = "ulasan pertama"
    period_picker(ws, 4, 1, 2, "Q4")
    ws["R4"] = f'=IF(COUNT({rng("A")})=0,TODAY(),MIN({rng("A")}))'
    ws["R4"].number_format = "dd/mm/yyyy"
    ws["C4"] = "← ganti untuk melihat laporan Mingguan / Bulanan / 3 Bulanan / 6 Bulanan / Tahunan"
    ws["C4"].font = GREY

    write_kpis(ws, 6, kpi_formulas(rng), 6)
    section_title(ws, 9, "Laporan per Periode (12 periode terakhir, terbaru di atas)")
    write_period_table(ws, 10, rng, "$Q$4", "$R$4", "Q", "R")

    section_title(ws, DATA_HEADER - 1, "Data Ulasan (terbaru di atas): kolom Kategori, PIC, Tindak Lanjut, Status diisi tim")
    for i, (h, _) in enumerate(DATA_COLS, start=1):
        ws.cell(row=DATA_HEADER, column=i, value=h)
    head(ws, DATA_HEADER, 1, len(DATA_COLS))
    ws.row_dimensions[DATA_HEADER].height = 30

    rows = sorted(rows, key=lambda r: r[0] or 0, reverse=True)
    for r_i, r in enumerate(rows, start=DATA_FIRST):
        created, name, rating, text, food, service, atmos, reply, reply_us, link, rid = r
        dt = to_dt(created)
        status = "Open" if (rating is not None and rating <= 3 and dt and dt >= open_since) else ""
        values = [dt, name, rating, text, reply, guess_kategori(text, rating, food, service, atmos), "", "",
                  status, "Google Maps", None, to_dt(reply_us), food, service, atmos, rid]
        for c_i, v in enumerate(values, start=1):
            cell = ws.cell(row=r_i, column=c_i, value=v)
            cell.alignment = Alignment(vertical="top", wrap_text=c_i in (4, 5, 8), horizontal="center" if c_i == 3 else None)
        ws.cell(row=r_i, column=1).number_format = "dd/mm/yyyy hh:mm"
        ws.cell(row=r_i, column=12).number_format = "dd/mm/yyyy hh:mm"
        if link:
            c = ws.cell(row=r_i, column=11, value="Buka")
            c.hyperlink = link
            c.font = Font(color="1155CC", underline="single")
    last_row = max(DATA_FIRST, DATA_FIRST + len(rows) - 1)
    for r_i in range(last_row + 1, last_row + 300):  # format untuk input manual
        ws.cell(row=r_i, column=1).number_format = "dd/mm/yyyy hh:mm"

    ws.auto_filter.ref = f"A{DATA_HEADER}:K{last_row}"
    for col in [get_column_letter(c) for c in range(HIDDEN_FROM, 19)]:  # L..R
        ws.column_dimensions[col].hidden = True

    for opts, col in ((KATEGORI, "F"), (STATUS, "I"), (SUMBER, "J")):
        dv = DataValidation(type="list", formula1='"' + ",".join(opts) + '"', allow_blank=True)
        ws.add_data_validation(dv)
        dv.add(f"{col}{DATA_FIRST}:{col}{LAST}")
    ws.conditional_formatting.add(f"C{DATA_FIRST}:C{LAST}", CellIsRule(operator="between", formula=["1", "2"], fill=RED))
    ws.conditional_formatting.add(f"C{DATA_FIRST}:C{LAST}", CellIsRule(operator="equal", formula=["3"], fill=YELLOW))
    ws.conditional_formatting.add(f"I{DATA_FIRST}:I{LAST}", CellIsRule(operator="equal", formula=['"Open"'], fill=RED))
    ws.sheet_view.zoomScale = 90
    return len(rows)


# ---------------------------------------------------------------- grafik
def _labels(series, fmt, pos, color="333333"):
    dl = DataLabelList()
    dl.showVal = True
    for attr in ("showSerName", "showCatName", "showLegendKey", "showPercent", "showLeaderLines"):
        setattr(dl, attr, False)
    dl.numFmt = fmt
    dl.position = pos
    dl.txPr = RichText(
        p=[Paragraph(pPr=ParagraphProperties(defRPr=CharacterProperties(sz=900, b=True, solidFill=color)), endParaRPr=CharacterProperties())]
    )
    series.dLbls = dl


def _axes(chart, y_fmt):
    chart.x_axis.delete = False
    chart.y_axis.delete = False
    chart.x_axis.tickLblPos = "low"
    chart.y_axis.number_format = y_fmt
    chart.y_axis.majorGridlines.spPr = GraphicalProperties(ln=LineProperties(solidFill="E5E5E5"))
    chart.title.overlay = False
    chart.legend.position = "t"
    chart.legend.overlay = False


def rating_chart(ws, cats):
    lc = LineChart()
    lc.title = f"Rata-rata Rating per Periode (target ≥ {TARGET:.1f})".replace(".", ",")
    lc.height, lc.width = 8.2, 15.5
    lc.varyColors = False
    lc.add_data(Reference(ws, min_col=22, min_row=11, max_row=11 + N_PERIODS), titles_from_data=True)
    lc.add_data(Reference(ws, min_col=25, min_row=11, max_row=11 + N_PERIODS), titles_from_data=True)
    lc.set_categories(cats)
    lc.y_axis.scaling.min = 1
    lc.y_axis.scaling.max = 5
    lc.y_axis.majorUnit = 1
    _axes(lc, "0")
    s, t = lc.series
    s.smooth = False
    s.graphicalProperties.line.solidFill = NAVY
    s.graphicalProperties.line.width = 28575
    s.marker.symbol = "circle"
    s.marker.size = 7
    s.marker.graphicalProperties = GraphicalProperties(solidFill=NAVY, ln=LineProperties(solidFill=NAVY))
    _labels(s, "0.00", "t", NAVY)
    t.smooth = False
    t.marker.symbol = "none"
    t.graphicalProperties.line.solidFill = "2E7D32"
    t.graphicalProperties.line.dashStyle = "dash"
    t.graphicalProperties.line.width = 19050
    return lc


def volume_chart(ws, cats):
    bc = BarChart()
    bc.type = "col"
    bc.title = "Jumlah Ulasan vs Keluhan (bintang 1-3)"
    bc.height, bc.width = 8.2, 15.5
    bc.varyColors = False
    bc.gapWidth = 60
    bc.overlap = -10
    bc.add_data(Reference(ws, min_col=23, max_col=24, min_row=11, max_row=11 + N_PERIODS), titles_from_data=True)
    bc.set_categories(cats)
    _axes(bc, "0")
    for s, color in zip(bc.series, ("5B8DEF", "D9534F")):
        s.graphicalProperties.solidFill = color
        s.graphicalProperties.line.solidFill = color
        _labels(s, "0", "outEnd", color)
    return bc


# ---------------------------------------------------------------- dashboard
def write_dashboard(wb, outlets, company, as_of):
    ws = wb.create_sheet("Dashboard", 0)
    # B muat nama outlet panjang di kotak pilihan; D muat "Sebaran Bintang" dan menjaga
    # grafik kiri tidak tertutup grafik kanan (mulai kolom E)
    widths = {"A": 24, "B": 29, "C": 16, "D": 42, "E": 13, "F": 13, "G": 62}
    for k, v in widths.items():
        ws.column_dimensions[k].width = v

    ws["A1"] = f"Dashboard Google Review: {company}"
    ws["A1"].font = Font(bold=True, size=18, color=NAVY)
    ws["A2"] = "Pilih outlet dan periode di kotak kuning. Semua angka ikut berubah otomatis."
    ws["A2"].font = GREY
    ws["A3"] = f"Data terakhir diperbarui: {as_of:%d/%m/%Y}"
    ws["A3"].font = GREY

    # daftar outlet (tabel perbandingan), juga sumber pilihan dropdown
    cmp_title = 58
    cmp_head = cmp_title + 1
    first_o = cmp_head + 1
    last_o = first_o + len(outlets) - 1

    ws["A4"] = "Pilih Outlet ▸"
    ws["A4"].font = Font(bold=True)
    pick = ws["B4"]
    pick.value = outlets[0]["sheet"]
    pick.fill = PICK_FILL
    pick.font = Font(bold=True, size=12)
    pick.border = BORDER
    pick.alignment = CENTER
    dv = DataValidation(type="list", formula1=f"$A${first_o}:$A${last_o}", allow_blank=False)
    ws.add_data_validation(dv)
    dv.add("B4")
    ws["C4"] = "← pilih outlet dari daftar"
    ws["C4"].font = GREY
    period_picker(ws, 5, 1, 2, "Q4")
    ws["C5"] = "← Mingguan / Bulanan / 3 Bulanan / 6 Bulanan / Tahunan"
    ws["C5"].font = GREY

    # sel bantu (kolom Q:R disembunyikan)
    ws["Q3"] = "indeks periode"
    ws["R3"] = "ulasan pertama"
    ws["S3"] = "awalan sheet"
    ws["S4"] = "=\"'\"&SUBSTITUTE($B$4,\"'\",\"''\")&\"'!\""
    rng = lambda col: f'INDIRECT($S$4&"{col}{DATA_HEADER}:{col}{LAST}")'
    ws["R4"] = f'=IF(COUNT({rng("A")})=0,TODAY(),MIN({rng("A")}))'
    ws["R4"].number_format = "dd/mm/yyyy"

    write_kpis(ws, 7, kpi_formulas(rng), 7)

    section_title(ws, 10, "Laporan per Periode (12 periode terakhir, terbaru di atas)")
    last_p = write_period_table(ws, 11, rng, "$Q$4", "$R$4", "Q", "R")

    # data grafik (urut lama -> baru), kolom U:Y
    ws["U10"] = "data grafik (otomatis)"
    ws["U10"].font = GREY
    ws["U11"], ws["V11"], ws["W11"], ws["X11"], ws["Y11"] = (
        "Periode", "Rata-rata", "Jumlah Ulasan", "Keluhan (bintang 1-3)", f"Target {TARGET:.1f}".replace(".", ","))
    for k in range(N_PERIODS):
        src = last_p - k
        r = 12 + k
        Qs = f"$Q{src}"
        ws[f"U{r}"] = (  # label pendek untuk sumbu grafik
            f'=IF($A{src}="","",IF($Q$4=1,TEXT({Qs},"dd/mm"),IF($Q$4=2,TEXT({Qs},"mmm yy"),'
            f'IF($Q$4=3,"Q"&(INT((MONTH({Qs})-1)/3)+1)&" "&YEAR({Qs}),'
            f'IF($Q$4=4,"S"&IF(MONTH({Qs})<7,1,2)&" "&YEAR({Qs}),YEAR({Qs})&"")))))'
        )
        ws[f"V{r}"] = f"=IF(ISNUMBER(C{src}),ROUND(C{src},2),NA())"
        ws[f"W{r}"] = f"=IF(ISNUMBER(B{src}),B{src},NA())"
        ws[f"X{r}"] = f"=IF(ISNUMBER(E{src}),E{src},NA())"
        ws[f"Y{r}"] = f'=IF($A{src}="",NA(),{TARGET})'

    cats = Reference(ws, min_col=21, min_row=12, max_row=11 + N_PERIODS)
    ws.add_chart(rating_chart(ws, cats), "A25")
    ws.add_chart(volume_chart(ws, cats), "E25")

    # 10 keluhan terbaru
    section_title(ws, 41, "10 Keluhan Terbaru (bintang 1-3) di outlet terpilih")
    # Kolom T (tersembunyi): nomor baris keluhan ke-k. Data urut terbaru di atas, jadi
    # baris terkecil = keluhan terbaru. Rumus array biasa -> jalan di Excel & Google Sheets.
    rating_rng = f'INDIRECT($S$4&"C{DATA_FIRST}:C{LAST}")'
    whole = f'INDIRECT($S$4&"A1:K{LAST}")'
    for i, h in enumerate(["Tanggal", "Nama", "Rating", "Kategori", "Status", "Sumber", "Isi Ulasan"], start=1):
        ws.cell(row=42, column=i, value=h)
    head(ws, 42, 1, 7)
    src_cols = [1, 2, 3, 6, 9, 10, 4]  # kolom di sheet outlet
    for k in range(1, 11):
        r = 42 + k
        ws[f"T{r}"] = ArrayFormula(
            f"T{r}", f'=IFERROR(SMALL(IF(ISNUMBER({rating_rng})*({rating_rng}<=3),ROW({rating_rng})),{k}),"")'
        )
        for c, sc in enumerate(src_cols, start=1):
            idx = f"INDEX({whole},$T{r},{sc})"
            if c == 1:
                # teks tanggal agar tampilannya sama di Excel & Google Sheets
                f = f'=IF($T{r}="",IF({k}=1,"Belum ada keluhan",""),TEXT({idx},"dd/mm/yyyy hh:mm"))'
            elif c == 3:
                f = f'=IF($T{r}="","",{idx})'
            else:
                f = f'=IF($T{r}="","",{idx}&"")'
            cell = ws.cell(row=r, column=c, value=f)
            cell.border = BORDER
            cell.alignment = Alignment(vertical="top", wrap_text=(c == 7), horizontal="center" if c in (3, 5) else None)
        ws.cell(row=r, column=1).number_format = "dd/mm/yyyy hh:mm"
        ws.conditional_formatting.add(f"C{r}", CellIsRule(operator="between", formula=["1", "2"], fill=RED))
        ws.conditional_formatting.add(f"C{r}", CellIsRule(operator="equal", formula=["3"], fill=YELLOW))

    # perbandingan semua outlet
    section_title(ws, cmp_title, "Perbandingan Semua Outlet (klik nama untuk membuka sheet outlet)")
    heads = ["Outlet", "Kota", "Total Ulasan", "Rata-rata", "Bintang 1-3", "Belum Dibalas", "30 Hari Terakhir"]
    for i, h in enumerate(heads, start=1):
        ws.cell(row=cmp_head, column=i, value=h)
    head(ws, cmp_head, 1, 7)
    for i, o in enumerate(outlets):
        r = first_o + i
        s = q(o["sheet"])
        A = f"{s}!$A${DATA_HEADER}:$A${LAST}"
        C = f"{s}!$C${DATA_HEADER}:$C${LAST}"
        E = f"{s}!$E${DATA_HEADER}:$E${LAST}"
        I = f"{s}!$I${DATA_HEADER}:$I${LAST}"
        c = ws.cell(row=r, column=1, value=o["sheet"])
        c.hyperlink = f"#{s}!A1"
        c.font = Font(color="1155CC", underline="single")
        ws.cell(row=r, column=2, value=o["city"])
        ws.cell(row=r, column=3, value=f'=COUNTIFS({A},">0")')
        ws.cell(row=r, column=4, value=f'=IFERROR(AVERAGEIFS({C},{A},">0"),"-")').number_format = "0.00"
        ws.cell(row=r, column=5, value=f'=COUNTIFS({A},">0",{C},"<=3")')
        ws.cell(row=r, column=6, value=f'=COUNTIFS({A},">0",{C},"<=3",{E},"")')
        l30 = f'{A},">="&(TODAY()-30)'
        ws.cell(row=r, column=7, value=(
            f'=COUNTIFS({l30})&" ulasan · rata-rata "&IFERROR(FIXED(AVERAGEIFS({C},{l30}),2),"-")'
            f'&" · "&COUNTIFS({l30},{C},"<=3")&" bintang 1-3 · Open: "&COUNTIFS({I},"Open")'
        ))
        for cc in range(1, 8):
            ws.cell(row=r, column=cc).border = BORDER
            if cc in (3, 4, 5, 6):
                ws.cell(row=r, column=cc).alignment = Alignment(horizontal="center")
    tr = last_o + 1
    ws.cell(row=tr, column=1, value="TOTAL").font = Font(bold=True)
    for cc in (3, 5, 6):
        L = get_column_letter(cc)
        ws.cell(row=tr, column=cc, value=f"=SUM({L}{first_o}:{L}{last_o})").font = Font(bold=True)
    ws.cell(row=tr, column=4, value=f'=IFERROR(SUMPRODUCT(C{first_o}:C{last_o},D{first_o}:D{last_o})/C{tr},"-")').number_format = "0.00"
    for cc in range(1, 8):
        ws.cell(row=tr, column=cc).fill = CARD_FILL
        ws.cell(row=tr, column=cc).border = BORDER
        if cc in (3, 4, 5, 6):
            ws.cell(row=tr, column=cc).alignment = Alignment(horizontal="center")
    ws.conditional_formatting.add(f"D{first_o}:D{last_o}", CellIsRule(operator="lessThan", formula=["4.5"], fill=RED))
    ws.conditional_formatting.add(f"F{first_o}:F{last_o}", CellIsRule(operator="greaterThan", formula=["50"], fill=YELLOW))

    for col in ("Q", "R", "S", "T"):
        ws.column_dimensions[col].hidden = True
    ws.sheet_view.showGridLines = False
    ws.sheet_view.zoomScale = 90


def build(data, config, as_of):
    """Susun workbook. data = isi JSON ulasan, config = isi outlets.json."""
    by_name = {d["name"]: d for d in data}
    missing = [o["name"] for o in config["outlets"] if o["name"] not in by_name]
    if missing:
        print("PERINGATAN: outlet belum ada datanya:", ", ".join(missing))
    unknown = sorted(set(by_name) - {o["name"] for o in config["outlets"]})
    if unknown:
        print("PERINGATAN: tidak ada di konfigurasi, dilewati:", ", ".join(unknown))

    wb = Workbook()
    wb.remove(wb.active)
    total = 0
    for o in config["outlets"]:
        d = by_name.get(o["name"], {"rows": []})
        n = write_outlet_sheet(wb, o["sheet"], o["city"], d["rows"], as_of)
        total += n
        print(f"{o['sheet']:28s} {n:5d} / {d.get('expected', 0)}")
    write_dashboard(wb, config["outlets"], config["company"], as_of)
    wb.active = 0
    print("Total:", total)
    return wb


def main():
    p = argparse.ArgumentParser(description="Susun laporan Google Review (.xlsx) dari JSON.")
    p.add_argument("reviews", nargs="?", type=Path, default=ROOT / "sample_data" / "reviews.sample.json")
    p.add_argument("output", nargs="?", type=Path, default=ROOT / "output" / "laporan-google-review.xlsx")
    p.add_argument("--config", type=Path, default=ROOT / "config" / "outlets.json")
    p.add_argument("--as-of", help="tanggal pengambilan data, YYYY-MM-DD (bawaan: hari ini)")
    a = p.parse_args()
    as_of = datetime.strptime(a.as_of, "%Y-%m-%d") if a.as_of else datetime.now(WIB).replace(tzinfo=None)
    data = json.loads(a.reviews.read_text(encoding="utf-8"))
    config = json.loads(a.config.read_text(encoding="utf-8"))
    wb = build(data, config, as_of)
    a.output.parent.mkdir(parents=True, exist_ok=True)
    wb.save(a.output)
    print("Tersimpan:", a.output)


if __name__ == "__main__":
    main()

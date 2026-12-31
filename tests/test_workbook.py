"""Jalankan dari folder utama: python -m unittest discover tests"""
import contextlib
import io
import json
import re
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "sample_data")]

import build_workbook as bw  # noqa: E402
import generate_sample_data as gen  # noqa: E402

AS_OF = datetime(2026, 12, 31)
CONFIG = json.loads((ROOT / "config" / "outlets.json").read_text(encoding="utf-8"))
SHEETS = [o["sheet"] for o in CONFIG["outlets"]]


def susun(data, config=CONFIG):
    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        wb = bw.build(data, config, AS_OF)
    return wb, log.getvalue()


class KategoriTest(unittest.TestCase):
    def test_dari_teks(self):
        for teks, harapan in [
            ("Nunggu satu jam", "Waktu Tunggu"),
            ("Meja kotor", "Kebersihan"),
            ("Kasir jutek", "Pelayanan"),
            ("Pesanan salah", "Pesanan Salah"),
            ("Porsi mengecewakan", "Porsi"),
            ("Terlalu mahal", "Harga"),
            ("Kuahnya hambar", "Rasa"),
            ("Ruangannya sempit", "Suasana"),
            ("Hmm.", "Lainnya"),
        ]:
            with self.subTest(teks=teks):
                self.assertEqual(bw.guess_kategori(teks, 2, None, None, None), harapan)

    def test_bintang_4_dan_5_tidak_dikategorikan(self):
        self.assertEqual(bw.guess_kategori("Nunggu lama", 4, None, None, None), "")

    def test_tanpa_teks_memakai_nilai_rinci(self):
        self.assertEqual(bw.guess_kategori(None, 2, 5, 1, 5), "Pelayanan")
        self.assertEqual(bw.guess_kategori(None, 2, None, None, None), "")

    def test_teks_contoh_sesuai_kategorinya(self):
        for kategori, daftar in gen.KELUHAN.items():
            for teks in daftar:
                with self.subTest(teks=teks):
                    self.assertEqual(bw.guess_kategori(teks, 2, None, None, None), kategori)


class WorkbookTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = gen.buat_data(AS_OF.replace(tzinfo=gen.WIB), seed=7)
        cls.wb, _ = susun(cls.data)

    def baris(self, sheet):
        return [r for r in self.wb[sheet].iter_rows(min_row=bw.DATA_FIRST, max_col=16, values_only=True) if r[0]]

    def test_susunan_sheet(self):
        self.assertEqual(self.wb.sheetnames, ["Dashboard"] + SHEETS)

    def test_semua_ulasan_masuk_dan_terbaru_di_atas(self):
        for d, sheet in zip(self.data, SHEETS):
            baris = self.baris(sheet)
            self.assertEqual({r[15] for r in baris}, {r[10] for r in d["rows"]}, sheet)
            self.assertEqual(len(baris), len(d["rows"]), sheet)
            tanggal = [r[0] for r in baris]
            self.assertEqual(tanggal, sorted(tanggal, reverse=True), sheet)

    def test_status_open_hanya_keluhan_30_hari_terakhir(self):
        batas = AS_OF - timedelta(days=bw.OPEN_DAYS)
        jumlah_open = 0
        for sheet in SHEETS:
            for r in self.baris(sheet):
                harus_open = r[2] <= 3 and r[0] >= batas
                self.assertEqual(r[8] == "Open", harus_open, (sheet, r[15]))
                jumlah_open += harus_open
        self.assertGreater(jumlah_open, 0)

    def test_kolom_teknis_disembunyikan(self):
        ws = self.wb[SHEETS[0]]
        self.assertFalse(ws.column_dimensions["K"].hidden)
        for kolom in "LMNOPQR":
            self.assertTrue(ws.column_dimensions[kolom].hidden, kolom)

    def test_outlet_tanpa_data_tetap_dibuat_dan_diperingatkan(self):
        wb, log = susun(self.data[1:] + [{"name": "Outlet Asing", "rows": []}])
        self.assertEqual(wb.sheetnames, ["Dashboard"] + SHEETS)
        self.assertIn("belum ada datanya: Ramen Contoh Dago", log)
        self.assertIn("dilewati: Outlet Asing", log)


class SelarasTest(unittest.TestCase):
    """Python dan Apps Script memakai aturan yang sama, jadi keduanya tidak boleh berbeda."""

    def setUp(self):
        self.code = (ROOT / "apps-script" / "Code.gs").read_text(encoding="utf-8")
        self.config = (ROOT / "apps-script" / "Config.gs").read_text(encoding="utf-8")

    def test_kata_kunci_kategori(self):
        blok = self.code[self.code.index("const KEYWORDS"):]
        js = re.findall(r"\['([^']+)', /(.+)/\],", blok[:blok.index("];")])
        self.assertEqual(js, bw.KEYWORDS)

    def test_daftar_outlet(self):
        blok = self.config[self.config.index("OUTLET_CID"):]
        self.assertEqual(re.findall(r"'([^']+)': '\d+'", blok), SHEETS)

    def test_baris_judul_data(self):
        self.assertEqual(int(re.search(r"DATA_HEADER: (\d+)", self.config)[1]), bw.DATA_HEADER)


if __name__ == "__main__":
    unittest.main()

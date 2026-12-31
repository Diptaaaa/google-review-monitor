# Google Review Monitor

Laporan ulasan Google untuk usaha dengan banyak outlet, di Google Sheets. Ulasan baru masuk sendiri dari email notifikasi Google, keluhan ditandai otomatis, dan semua outlet bisa dibandingkan di satu dashboard.

*A Google Sheets dashboard for multi-outlet Google reviews. Python builds the workbook; Apps Script keeps it up to date from Gmail notifications or the Business Profile API.*

> **Semua data di repo ini fiktif.** Nama usaha, outlet, pelanggan, isi ulasan, dan angkanya dibuat oleh [`generate_sample_data.py`](sample_data/generate_sample_data.py).

![Dashboard dengan data contoh](docs/dashboard.png)

## Yang bisa dilakukan

- **Dashboard**: pilih outlet dan periode (mingguan sampai tahunan). Angka ringkas, tabel 12 periode, grafik, dan 10 keluhan terbaru ikut berubah. Semuanya rumus, jadi tetap hidup setelah ulasan baru masuk.
- **Satu sheet per outlet**: laporan di atas, data ulasan di bawah. Tim mengisi PIC, tindak lanjut, dan status.
- **Ulasan baru masuk tiap jam** dari email notifikasi Google Business Profile, tanpa perlu akses API.
- **Sinkron lewat Business Profile API** kalau aksesnya sudah disetujui Google. Baris dari email dilengkapi dengan teks penuh dan balasan pemilik, sedangkan isian tim tidak disentuh.
- **Kategori keluhan** (waktu tunggu, kebersihan, rasa, dan lainnya) ditebak dari kata kunci untuk bintang 1-3.
- **Prototipe draf balasan** untuk ulasan bintang 5. Ulasan yang mengandung keluhan, pertanyaan, atau link dialihkan ke pengecekan manual.

## Coba dengan data contoh

Perlu Python 3.10 atau lebih baru.

```
pip install -r requirements.txt
python sample_data/generate_sample_data.py
python build_workbook.py
```

Hasilnya `output/laporan-google-review.xlsx`. Buka di Excel, atau impor ke Google Sheets.

Laporan dihitung dari tanggal hari ini, jadi langkah kedua membuat ulang data contoh sampai hari ini.

## Pakai untuk outlet sendiri

1. Ubah nama usaha dan daftar outlet di [`config/outlets.json`](config/outlets.json).
2. Simpan ulasan di folder `data/` (sudah diabaikan git) dengan format di bawah.
3. Jalankan `python build_workbook.py data/reviews.json output/laporan.xlsx`, lalu impor hasilnya ke Google Sheets.
4. Isi [`apps-script/Config.gs`](apps-script/Config.gs) dan pasang Apps Script. Langkahnya ada di [panduan](docs/PANDUAN.md).

Format JSON ulasan:

```json
[
  {
    "name": "Ramen Contoh Dago",
    "expected": 1,
    "rows": [
      [1767243600000000, "Adi P.", 5, "Enak banget", 5, 4, null, "Terima kasih, Kak", 1767330000000000, "https://example.com/ulasan/1", "id-ulasan-1"]
    ]
  }
]
```

Urutan kolom: waktu ulasan (mikrodetik Unix), nama, rating, teks, nilai makanan, nilai layanan, nilai suasana, balasan pemilik, waktu balasan, link, ID ulasan. Nilai yang tidak ada diisi `null`.

Repo ini tidak menyertakan alat untuk mengambil riwayat ulasan lama dari Google.

## Isi repo

| Lokasi | Isi |
|---|---|
| `build_workbook.py` | Menyusun file Excel dari JSON ulasan |
| `config/outlets.json` | Nama usaha dan daftar outlet |
| `sample_data/` | Pembuat data fiktif dan hasilnya |
| `apps-script/Config.gs` | Pengaturan Apps Script |
| `apps-script/Code.gs` | Menu, baca email, sinkron API, jadwal |
| `apps-script/Balasan.gs` | Prototipe draf balasan, belum tersambung ke menu |
| `docs/PANDUAN.md` | Cara pasang dan pakai di Google Sheets |
| `tests/` | Tes untuk Python dan Apps Script |

## Tes

```
python -m unittest discover tests
node --test tests/apps_script.test.mjs
```

Tes Apps Script memuat file `.gs` apa adanya di Node 20+, dengan layanan Google diganti tiruan. Ada juga tes yang memastikan daftar outlet dan kata kunci di Python sama dengan di Apps Script.

## Batasan

- Email notifikasi kadang memotong teks ulasan, dan email ringkasan tidak selalu memuat semua ulasan. Script menandai keduanya.
- Kategori dari kata kunci hanya tebakan awal, jadi tim tetap perlu mengoreksinya.
- Pembacaan email bergantung pada format email Google berbahasa Indonesia.

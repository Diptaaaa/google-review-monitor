<p align="center">
  <img src="docs/banner.svg" width="100%" alt="Google Review Monitor: ulasan semua outlet, tercatat rapi di satu Google Sheets">
</p>

Outlet makin banyak, ulasan Google makin tersebar. Proyek ini mengumpulkannya ke satu Google Sheets: ulasan baru masuk sendiri, keluhan langsung ditandai, dan performa semua outlet bisa dibandingkan dalam satu layar.

*A Google Sheets dashboard for multi-outlet Google reviews. Python builds the workbook; Apps Script keeps it up to date from Gmail notifications or the Business Profile API.*

**[Coba sendiri](#coba-sendiri)** · **[Cara kerja](#cara-kerja)** · **[Di balik layar](#di-balik-layar)** · **[Panduan pasang](docs/PANDUAN.md)**

<p align="center">
  <img src="docs/demo.gif" width="100%" alt="Demo dashboard: outlet dan periode diganti, lalu angka, tabel, dan grafik ikut berubah">
</p>
<p align="center"><sub>Ganti outlet atau periode, semua angka dan grafik ikut berubah. Seluruh data di repo ini fiktif.</sub></p>

## Yang berubah

| Biasanya | Dengan ini |
|---|---|
| Buka Google Maps satu per satu untuk tiap outlet | Semua outlet di satu dashboard, lengkap dengan perbandingannya |
| Keluhan baru ketahuan berhari-hari kemudian | Email notifikasi dibaca tiap jam, bintang 1-3 langsung berstatus **Open** |
| Tidak jelas siapa yang menangani | Tiap ulasan punya PIC, tindak lanjut, dan status |
| Keluhan dibaca satu-satu untuk mencari polanya | Kategori ditebak otomatis: waktu tunggu, rasa, kebersihan, dan lainnya |
| Balasan ulasan bagus ditulis dari nol | Ada prototipe draf balasan yang mengikuti isi ulasannya |

## Cara kerja

```mermaid
flowchart TB
    A["Riwayat ulasan (JSON)"] -->|build_workbook.py| B[Laporan Excel]
    B -->|impor sekali| C[("Google Sheets:<br>dashboard dan sheet outlet")]
    D[Email notifikasi Google] -->|tiap jam| C
    E["Business Profile API<br>(opsional)"] -->|tiap pagi| C
```

Apps Script menjalankan dua jalur otomatisnya: email tiap jam dan API tiap pagi. Jalur email langsung bisa dipakai tanpa menunggu persetujuan API. Kalau akses API sudah disetujui Google, baris dari email dilengkapi dengan teks penuh dan balasan pemilik.

## Coba sendiri

Perlu Python 3.10 atau lebih baru.

```
pip install -r requirements.txt
python sample_data/generate_sample_data.py
python build_workbook.py
```

Buka `output/laporan-google-review.xlsx` di Excel, atau impor ke Google Sheets. Laporan dihitung dari tanggal hari ini, jadi langkah kedua membuat ulang data contoh sampai hari ini.

<details>
<summary><b>Lihat dashboard lengkapnya</b></summary>
<br>

![Dashboard lengkap dengan data contoh](docs/dashboard.png)

</details>

## Di balik layar

Beberapa keputusan yang membuat datanya bisa dipercaya:

- **Tidak menebak rating.** Bintang di email dibaca dari gambarnya. Kalau jumlahnya tidak cocok dengan jumlah ulasan, rating dikosongkan dan diberi catatan.
- **Tidak ada ulasan dobel.** Ulasan dicocokkan lewat ID. Saat data API masuk, baris dari email dicari lagi lewat nama dan selisih waktu, lalu dilengkapi, bukan ditambah.
- **Isian tim aman.** Sinkron tidak pernah menimpa kategori, PIC, dan tindak lanjut.
- **Email yang tidak lengkap dilaporkan.** Email ringkasan kadang hanya memuat sebagian ulasan. Script menampilkannya sekali supaya bisa dicek manual.
- **Laporannya rumus, bukan angka mati.** Ulasan baru yang masuk langsung ikut terhitung.

## Sesuaikan untuk outlet lain

1. Ubah nama usaha dan daftar outlet di [`config/outlets.json`](config/outlets.json).
2. Simpan ulasan di folder `data/`, yang sudah diabaikan git.
3. Jalankan `python build_workbook.py data/reviews.json output/laporan.xlsx`, lalu impor hasilnya ke Google Sheets.
4. Isi [`apps-script/Config.gs`](apps-script/Config.gs) dan pasang Apps Script sesuai [panduan](docs/PANDUAN.md).

<details>
<summary><b>Format JSON ulasan</b></summary>
<br>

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

</details>

<details>
<summary><b>Isi repo</b></summary>
<br>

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

</details>

## Tes

```
python -m unittest discover tests
node --test tests/apps_script.test.mjs
```

Tes Apps Script memuat file `.gs` apa adanya di Node 20+, dengan layanan Google diganti tiruan. Ada juga tes yang menjaga daftar outlet dan kata kunci di Python tetap sama dengan di Apps Script.

## Batasan

- Teks ulasan dari email bisa terpotong. Barisnya diberi catatan dan link ke ulasan aslinya.
- Kategori dari kata kunci hanya tebakan awal, jadi tim tetap perlu mengoreksinya.
- Pembacaan email bergantung pada format email Google berbahasa Indonesia.

## Lisensi

Repo ini dibagikan sebagai portofolio dan belum memakai lisensi terbuka. Silakan hubungi saya dulu kalau ingin memakai kodenya.

# Panduan pasang dan pakai

Nama outlet di panduan ini hanya contoh.

## A. Impor laporan ke Google Sheets

1. Buat spreadsheet baru di Google Sheets.
2. **File → Impor → Upload**, lalu pilih file `.xlsx` hasil `build_workbook.py`.
3. Lokasi impor: **Ganti spreadsheet → Impor data**.

| Sheet | Isi |
|---|---|
| **Dashboard** | Pilih outlet dan periode di kotak kuning. Isinya angka ringkas, tabel 12 periode, grafik, 10 keluhan terbaru, dan perbandingan semua outlet |
| **Satu sheet per outlet** | Atas: laporan outlet. Bawah: data ulasan, terbaru di atas |

Kolom yang diisi tim: **Kategori Keluhan, PIC, Tindak Lanjut, Status**.
Untuk keluhan dari Instagram atau WhatsApp, sisipkan baris di bawah judul tabel data, lalu isi Tanggal, Nama, Isi Ulasan, dan Sumber.

## B. Pasang Apps Script

1. Isi `apps-script/Config.gs`:
   - `OUTLET_CID`: nama sheet dan nomor CID Google Maps tiap outlet (angka di link `maps.google.com/?cid=...`).
   - `OUTLET_BELUM`: outlet yang listing Google-nya belum bisa diakses akun Anda. Kosongkan (`[]`) kalau tidak ada.
2. Di spreadsheet: **Ekstensi → Apps Script**.
3. **Setelan Project** → centang **Tampilkan file manifes "appsscript.json" di editor**.
4. Di **Editor**, salin isi `appsscript.json`, `Code.gs`, dan `Config.gs` ke file dengan nama yang sama. `Balasan.gs` tidak wajib.
5. **Simpan**, lalu muat ulang spreadsheet. Menu **Review Google** akan muncul.

## C. Ulasan baru dari email

Bagian ini langsung jalan tanpa API. Script membaca email dari `businessprofile-noreply@google.com` di Gmail akun yang memasangnya. Script hanya membaca: tidak menghapus, menandai, atau mengirim email. Izin yang diminta Google tetap tertulis akses Gmail penuh, karena layanan Gmail di Apps Script memang memintanya.

1. **Review Google → Ambil ulasan baru sekarang**, lalu izinkan akses. Pertama kali jalan, email 30 hari terakhir ikut dibaca.
2. **Review Google → Jadwal otomatis (email) → Aktifkan otomatis tiap jam**.

| Kolom | Keterangan |
|---|---|
| Tanggal Ulasan | Waktu email masuk, bukan waktu ulasan persis |
| Nama, Rating, Link | Diambil dari email. Link hanya bisa dibuka pemilik atau pengelola outlet |
| Isi Ulasan | Bisa terpotong, atau hanya terjemahan Google. Baca lengkapnya lewat Link |
| Status | Otomatis **Open** untuk bintang 1-3 |

Yang perlu diketahui:

- Email hanya dikirim untuk outlet yang dikelola akun tersebut dan notifikasi ulasannya aktif.
- Email ringkasan kadang tidak memuat semua ulasan. Email seperti ini ditampilkan satu kali di jendela hasil supaya bisa dicek manual.
- Outlet di `OUTLET_BELUM` diberi peringatan di baris 3 sheet-nya. Peringatannya hilang sendiri setelah ada ulasan outlet itu yang masuk.
- Ulasan yang sudah ada tidak dobel, karena dicocokkan lewat ID ulasan.

## D. Data lengkap lewat Business Profile API

Bagian ini perlu persetujuan Google dan cukup dilakukan sekali, dengan akun yang mengelola listing outlet.

1. Buat project di [Google Cloud Console](https://console.cloud.google.com), lalu catat **Nomor project**.
2. Di **API & Layanan → Library**, aktifkan *My Business Account Management API*, *My Business Business Information API*, dan *Google My Business API*.
3. Isi **Layar persetujuan OAuth**. Pilih **Internal** untuk akun Google Workspace, atau **Eksternal** dengan email Anda sebagai pengguna uji.
4. Ajukan **Application for Basic API Access** di [formulir Google](https://support.google.com/business/contact/api_default).
5. Cek kuotanya di halaman *My Business Account Management API*. Kalau masih **0**, akses belum disetujui.
6. Setelah disetujui, buka Apps Script → **Setelan Project → Ganti project**, lalu masukkan nomor project tadi.
7. **Review Google → API → 1. Cek koneksi API**. Kalau berhasil, menu API terbuka.
8. Jalankan **2. Ambil ulasan lengkap (API)**, lalu **3. Aktifkan otomatis harian**.

Baris yang tadinya masuk dari email akan dilengkapi dengan tanggal asli, teks penuh, dan balasan pemilik. Kategori, PIC, dan Tindak Lanjut tidak diubah. Status hanya diisi **Open** kalau masih kosong dan ratingnya 1-3.

API tidak memberi nilai Makanan, Layanan, dan Suasana, jadi kolom itu kosong untuk ulasan baru.

## E. Draf balasan (prototipe)

`Balasan.gs` berisi fungsi `buatDrafBalasan_` yang menyusun draf balasan untuk ulasan bintang 5. Fungsi ini belum tersambung ke menu dan tidak mengirim apa pun ke Google.

| Kondisi ulasan | Hasil |
|---|---|
| Bukan bintang 5, atau lebih dari 14 hari | Dilewati |
| Sudah ada balasan pemilik | Sudah dibalas |
| Ada kata keluhan, pertanyaan, link, atau nomor panjang | Cek manual, disertai alasannya |
| Selain itu | Siap dibalas, dengan draf sesuai isi ulasan |

Nama outlet dan sebutan menunya diatur lewat `NAMA_OUTLET` dan `KATA_MENU` di `Config.gs`.

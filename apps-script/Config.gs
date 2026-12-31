/**
 * Semua pengaturan yang perlu disesuaikan ada di file ini.
 * Outlet dan nomor CID di bawah hanya CONTOH. Ganti dengan milik Anda.
 */

const CONFIG = {
  TZ: 'Asia/Jakarta',
  DATA_HEADER: 25,          // baris judul tabel data di sheet outlet (sama dengan build_workbook.py)
  NCOLS: 16,                // A..P
  JAM_JADWAL: 6,            // jam sinkron harian (WIB)
  MUNDUR_HARI: 3,           // cek ulang ulasan sampai N hari sebelum ulasan terakhir di sheet
  EMAIL_HARI_AWAL: 30,      // saat pertama kali jalan: baca email notifikasi N hari ke belakang
  EMAIL_PENGIRIM: 'businessprofile-noreply@google.com',
  // Outlet yang belum bisa diambil otomatis (akun ini belum jadi Pengelola listing Google-nya).
  // Pengingatnya hilang sendiri begitu ada email ulasan outlet itu atau "Cek koneksi API" menemukannya.
  OUTLET_BELUM: ['Dapur Contoh Renon'],
  // Nama sheet -> CID Google Maps (dari link maps.google.com/?cid=...)
  OUTLET_CID: {
    'RC Dago': '1000000000000000001',
    'RC Braga': '1000000000000000002',
    'RC Simpang Lima': '1000000000000000003',
    'RC Pajajaran': '1000000000000000004',
    'Mie Contoh Tembalang': '1000000000000000005',
    'Mie Contoh Margonda': '1000000000000000006',
    'Mie Contoh Panakkukang': '1000000000000000007',
    'Dapur Contoh Renon': '1000000000000000008',
  },
};

// ---- Dipakai Balasan.gs ----

// Nama sheet -> nama outlet yang ditulis di balasan (nama listing di Google Maps)
const NAMA_OUTLET = {
  'RC Dago': 'Ramen Contoh Dago',
  'RC Braga': 'Ramen Contoh Braga',
  'RC Simpang Lima': 'Ramen Contoh Simpang Lima',
  'RC Pajajaran': 'Ramen Contoh Pajajaran',
};

// Nama sheet -> kata untuk menyebut menunya. Yang tidak ada di daftar disebut "hidangan".
const KATA_MENU = {
  'RC Dago': 'ramen',
  'RC Braga': 'ramen',
  'RC Simpang Lima': 'ramen',
  'RC Pajajaran': 'ramen',
  'Mie Contoh Tembalang': 'mie',
  'Mie Contoh Margonda': 'mie',
  'Mie Contoh Panakkukang': 'mie',
};

/**
 * PROTOTIPE (belum tersambung ke menu): draf balasan apresiasi otomatis untuk ulasan bintang 5.
 * Tahap 1 (tanpa API): draf ditulis ke sheet, tim menempel & mengirim lewat link "Buka".
 * Tahap 2 (API disetujui): draf yang lolos dikirim otomatis lewat reviews.updateReply.
 * NAMA_OUTLET dan KATA_MENU ada di Config.gs.
 */

const BALAS = {
  RATING: 5,
  MAKS_UMUR_HARI: 14,     // ulasan lebih lama dari ini tidak dibalas otomatis
  JAM_KIRIM: [8, 21],     // tahap API: hanya kirim 08.00–20.59 WIB
  TUNDA_MENIT: 60,        // tahap API: jeda minimal setelah ulasan masuk
  MAKS_PER_JALAN: 20,     // tahap API: batas kiriman per outlet per jalan
};

// ---------- Kata-kata ----------
const T_ID = {
  sapa: ['Halo Kak {n},', 'Hai Kak {n},'],
  buka: [
    'terima kasih banyak atas ulasan bintang 5-nya untuk {o}.',
    'terima kasih sudah mampir ke {o} dan memberikan bintang 5.',
    'senang sekali membaca ulasan Kakak untuk {o}, terima kasih banyak.',
    'terima kasih atas apresiasinya untuk {o}, kami senang sekali membacanya.',
    'bintang 5 dari Kakak jadi penyemangat untuk tim {o}. Terima kasih banyak!',
  ],
  topik: {
    pertama: ['Senang kunjungan pertama Kakak berkesan.', 'Senang pengalaman pertama Kakak di sini menyenangkan.'],
    favorit: ['Terima kasih sudah menjadikan kami salah satu tempat favorit Kakak.', 'Terima kasih sudah setia makan bersama kami.'],
    rasa: ['Senang sekali {m} kami cocok di lidah Kakak.', 'Kami ikut senang rasanya pas dengan selera Kakak.'],
    layanan: ['Pujian untuk pelayanannya akan kami sampaikan ke tim yang bertugas.', 'Terima kasih sudah mengapresiasi pelayanan tim kami, akan kami sampaikan ke kru outlet.'],
    tempat: ['Kami senang Kakak merasa nyaman selama di outlet kami.', 'Senang mendengar suasana outlet kami bikin betah.'],
    harga: ['Senang juga harganya terasa pas di kantong.', 'Kami senang Kakak merasa harganya sepadan.'],
    promo: ['Pantau terus promo kami berikutnya ya, Kak.', 'Senang promonya bisa dinikmati.'],
    rekomendasi: ['Terima kasih juga sudah merekomendasikan kami.', 'Terima kasih sudah ikut merekomendasikan kami ke yang lain.'],
  },
  ajak: [
    'Ditunggu kedatangannya kembali ya, Kak!',
    'Sampai jumpa di kunjungan berikutnya!',
    'Semoga bisa segera mampir lagi, Kak.',
    'Kami tunggu kunjungan Kakak berikutnya ya!',
  ],
  ttd: 'Salam hangat,\nTim {o}',
};

const T_EN = {
  sapa: ['Hi {n},', 'Hello {n},'],
  buka: ['thank you so much for the 5-star review of {o}!', 'thank you for visiting {o} and leaving 5 stars!'],
  topik: {
    rasa: ['We are glad you enjoyed the food.'],
    layanan: ['We will pass your kind words on to our team.'],
    tempat: ['Glad you felt comfortable with us.'],
    harga: ['Happy to hear it felt like good value.'],
  },
  ajak: ['We look forward to seeing you again soon.', 'Hope to see you again soon!'],
  ttd: 'Warm regards,\nTeam {o}',
};

// ---------- Aturan ----------
const KATA_TOPIK = {  // dicocokkan sebagai awalan kata (enak = enakk, enaknya)
  pertama: ['pertama', 'first'],
  favorit: ['favorit', 'favourite', 'favorite', 'langganan', 'setia'],
  rasa: ['enak', 'enk', 'mantap', 'mantab', 'muantap', 'mntav', 'josjis', 'juara', 'lezat', 'nikmat', 'gurih', 'rasa', 'delicious', 'tasty', 'taste', 'yummy', 'food'],
  layanan: ['pelayanan', 'layanan', 'ramah', 'pegawai', 'karyawan', 'staff', 'staf', 'kru', 'cepat', 'cepet', 'service', 'friendly', 'responsif'],
  tempat: ['tempat', 'nyaman', 'cozy', 'cosi', 'comfy', 'comfort', 'bersih', 'adem', 'ambience', 'ambiance', 'suasana', 'nuansa', 'atmosphere', 'place', 'aesthetic', 'estetik', 'instagramable', 'luas', 'clean', 'betah'],
  harga: ['harga', 'murah', 'murmer', 'terjangkau', 'kantong', 'worth', 'affordable', 'bersahabat', 'price'],
  promo: ['promo'],
  rekomendasi: ['rekomen', 'recommended', 'recomen', 'recommend', 'wajib', 'must'],
};
const URUTAN_TOPIK = ['pertama', 'favorit', 'rasa', 'layanan', 'tempat', 'harga', 'promo', 'rekomendasi'];

const KATA_NEGATIF = ['tapi', 'tp', 'tpi', 'namun', 'sayang', 'sayangnya', 'kurang', 'lama', 'lamaa', 'lambat', 'lelet',
  'mahal', 'kotor', 'asin', 'hambar', 'kecewa', 'mengecewakan', 'bingung', 'tolong', 'nyamuk', 'alot', 'basi', 'mentah',
  'jutek', 'judes', 'antri', 'antre', 'but', 'however', 'slow', 'salty', 'disappointed', 'disappointing', 'unfortunately',
  'dirty', 'expensive', 'rude', 'bland', 'overpriced'];
const FRASA_NEGATIF = ['tidak enak', 'gak enak', 'ga enak', 'nggak enak', 'kurang enak', 'tukang parkir', 'tidak ramah',
  'kurang ramah', 'hanya saja', 'not good', 'not great'];
const KATA_ID = ['dan', 'yang', 'di', 'nya', 'enak', 'banget', 'bgt', 'tempat', 'sini', 'kak', 'juga', 'buat', 'sama', 'makan', 'sangat'];
const KATA_EN = ['the', 'and', 'good', 'great', 'nice', 'place', 'food', 'service', 'atmosphere', 'to', 'very', 'is', 'was', 'mood', 'comfort', 'dinner', 'best', 'love'];
const NAMA_BUKAN_ORANG = ['pacarnya', 'yayasan', 'studio', 'official', 'toko', 'pt', 'cv', 'cafe', 'channel', 'tv', 'shop', 'store'];

/**
 * @param {Object} u  {id, sheet, nama, rating, teks, balasan, tanggal(Date)}
 * @return {{status:string, alasan:string, draf:string}}
 */
function buatDrafBalasan_(u, sekarang) {
  sekarang = sekarang || new Date();
  if (Number(u.rating) !== BALAS.RATING) return { status: '', alasan: 'bukan bintang 5', draf: '' };
  if (u.balasan) return { status: 'Sudah dibalas', alasan: 'sudah ada balasan pemilik', draf: '' };
  if (u.tanggal && (sekarang - u.tanggal) / 864e5 > BALAS.MAKS_UMUR_HARI)
    return { status: '', alasan: 'ulasan lebih dari ' + BALAS.MAKS_UMUR_HARI + ' hari', draf: '' };

  const terjemahan = /^\[Terjemahan Google\]/.test(u.teks || '');
  const teks = String(u.teks || '').replace(/^\[Terjemahan Google\]\s*/, '');
  const kata = pecahKata_(teks);
  const gabung = ' ' + kata.join(' ') + ' ';

  const neg = KATA_NEGATIF.filter(k => kata.indexOf(k) >= 0)
    .concat(FRASA_NEGATIF.filter(f => gabung.indexOf(' ' + f + ' ') >= 0));
  if (neg.length) return { status: 'Cek manual', alasan: 'ada kata keluhan: ' + neg.slice(0, 3).join(', '), draf: '' };
  if (teks.indexOf('?') >= 0) return { status: 'Cek manual', alasan: 'ada pertanyaan', draf: '' };
  if (/https?:\/\/|www\.|\d{9,}/.test(teks)) return { status: 'Cek manual', alasan: 'ada link / nomor', draf: '' };

  const inggris = !terjemahan && kata.length >= 3 &&
    kata.filter(k => KATA_EN.indexOf(k) >= 0).length >= 2 &&
    !kata.some(k => KATA_ID.indexOf(k) >= 0);
  const T = inggris ? T_EN : T_ID;
  const o = NAMA_OUTLET[u.sheet] || u.sheet;
  const m = KATA_MENU[u.sheet] || 'hidangan';
  const n = namaPanggilan_(u.nama);
  const h = hash_(u.id || (u.nama + u.teks));
  const pilih = (arr, s) => arr[(h + (s || 0)) % arr.length];

  const topik = URUTAN_TOPIK.filter(t => T.topik[t] &&
    KATA_TOPIK[t].some(k => kata.some(w => w.indexOf(k) === 0))).slice(0, 2);

  let sapa = pilih(T.sapa).replace('{n}', n);
  if (!n) sapa = inggris ? 'Hi there,' : 'Halo Kak,';
  let buka = pilih(T.buka, 1).replace('{o}', o);
  const isi = topik.map((t, i) => pilih(T.topik[t], 2 + i).replace('{m}', m));
  const draf = sapa + ' ' + buka + (isi.length ? ' ' + isi.join(' ') : '') + ' ' + pilih(T.ajak, 3) +
    '\n\n' + T.ttd.replace('{o}', o);
  return { status: 'Siap dibalas', alasan: (inggris ? 'bahasa Inggris; ' : '') + (topik.join(', ') || 'umum'), draf };
}

function pecahKata_(s) {
  return String(s).toLowerCase()
    .replace(/(.)\1{2,}/g, '$1$1')           // enakkk -> enakk, bangettt -> bangett
    .split(/[^a-z0-9']+/).map(w => w.replace(/'s$/, '')).filter(Boolean);
}

function namaPanggilan_(nama) {
  const t = String(nama || '').trim().split(/\s+/).filter(w => w && !/^\d+$/.test(w));
  if (!t.length) return '';
  if (t.some(w => NAMA_BUKAN_ORANG.indexOf(w.toLowerCase().replace(/[^\p{L}]/gu, '')) >= 0)) return '';
  let w = t[0].replace(/'s$/i, '');
  if (!/^\p{L}{3,12}$/u.test(w)) return '';   // AB12X, xy, emoji -> cukup "Kak"
  if (w === w.toLowerCase() || w === w.toUpperCase()) w = w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  return w;
}

function hash_(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

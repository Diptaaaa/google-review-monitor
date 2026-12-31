/**
 * Sinkron Google Review -> Google Sheet "Laporan Google Review"
 * Sumber data:
 *   A. Email notifikasi Google Business Profile di Gmail (langsung jalan, tanpa API).
 *      Rating, nama, link & ID ulasan lengkap; teks ulasan bisa terpotong / hanya terjemahan.
 *   B. Google Business Profile API (resmi, gratis, perlu akses API disetujui Google).
 *      Teks lengkap. Baris dari email otomatis dilengkapi saat sinkron API.
 *
 * Menu "Review Google" muncul di spreadsheet:
 *   Ambil ulasan baru sekarang           -> baca email notifikasi, tambah ulasan baru
 *   Cek status otomatis                  -> jadwal aktif/mati, terakhir ambil email, status API
 *   Jadwal otomatis (email) >            -> aktifkan / matikan (dengan konfirmasi) tiap jam
 *   API: BELUM AKTIF / AKTIF >           -> terkunci sampai "1. Cek koneksi API" berhasil
 *     1. Cek koneksi API                 -> memastikan API aktif dan semua outlet ditemukan
 *     2. Ambil ulasan lengkap (API)      -> menambah / melengkapi ulasan di tiap sheet outlet
 *     3. Aktifkan otomatis harian (API)  -> otomatis tiap hari jam 06.00 WIB
 *
 * Ulasan baru disisipkan tepat di bawah judul tabel data (baris 26) sehingga
 * urutan tetap "terbaru di atas" dan semua rumus laporan ikut menghitung.
 *
 * Pengaturan (daftar outlet, jam jadwal, dst.) ada di Config.gs.
 */

const STAR = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
const TANDA_EMAIL = 'Dari email notifikasi';
const PESAN_BELUM = '⚠️ Data outlet ini BELUM masuk otomatis: akun pengelola review belum jadi Pengelola ' +
  'listing Google outlet ini. Ulasan baru perlu dicek dan diisi manual.';

const KEYWORDS = [
  ['Waktu Tunggu', /\b(lama|lambat|lelet|nunggu|menunggu|antri|antre|waiting|slow|kelamaan)\b/],
  ['Kebersihan', /\b(kotor|jorok|bau|lalat|kecoa|rambut|dirty|tidak bersih|ga bersih|gak bersih)\b/],
  ['Pelayanan', /\b(pelayan|pelayanan|jutek|judes|ketus|kasar|cuek|tidak ramah|ga ramah|gak ramah|staff|karyawan|kasir|waiter|service|rude)\b/],
  ['Pesanan Salah', /\b(salah pesan|pesanan salah|salah order|kurang item|tidak sesuai pesanan|ketinggalan|missing)\b/],
  ['Porsi', /\b(porsi|sedikit|kecil banget|portion)\b/],
  ['Harga', /\b(mahal|harga|pricey|expensive|overprice)\b/],
  ['Rasa', /\b(rasa|hambar|asin|keasinan|manis|amis|dingin|anyep|alot|keras|basi|enak|kuah|mie|mi|taste|bland|salty)\b/],
  ['Suasana', /\b(panas|gerah|sempit|berisik|ac|parkir|tempat)\b/],
];

// ------------------------------------------------------------------ menu
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  let apiAktif = false;
  try { apiAktif = apiAktif_(); } catch (e) { /* tetap tampilkan menu terkunci */ }
  ui.createMenu('Review Google')
    .addItem('📥 Ambil ulasan baru sekarang', 'ambilDariEmailMenu')
    .addItem('ℹ️ Cek status otomatis', 'cekStatus')
    .addSeparator()
    .addSubMenu(ui.createMenu('⚙️ Jadwal otomatis (email)')
      .addItem('▶️ Aktifkan otomatis tiap jam', 'pasangJadwalEmail')
      .addItem('⛔ Matikan otomatis tiap jam', 'matikanJadwalEmailMenu'))
    .addSubMenu(ui.createMenu(apiAktif ? '✅ API: AKTIF' : '🔒 API: BELUM AKTIF (tunggu persetujuan Google)')
      .addItem('1. Cek koneksi API', 'cekLokasi')
      .addItem('2. Ambil ulasan lengkap (API)', 'ambilUlasanBaruMenu')
      .addItem('3. Aktifkan otomatis harian 06.00 (API)', 'pasangJadwalHarianMenu')
      .addItem('⛔ Matikan otomatis harian (API)', 'matikanJadwalHarianMenu'))
    .addToUi();
}

// ------------------------------------------------------------------ pengaman menu
function apiAktif_() {
  return PropertiesService.getDocumentProperties().getProperty('API_AKTIF') === '1';
}

function konfirmasi_(judul, pesan) {
  const ui = SpreadsheetApp.getUi();
  return ui.alert(judul, pesan, ui.ButtonSet.YES_NO) === ui.Button.YES;
}

/** true jika menu API boleh jalan; jika belum, beri tahu dan tidak mengubah apa pun. */
function apiSiap_() {
  if (apiAktif_()) return true;
  const ui = SpreadsheetApp.getUi();
  ui.alert('API belum aktif',
    'Akses API belum disetujui Google, jadi menu ini belum bisa dipakai. Tidak ada yang diubah.\n\n' +
    'Setelah Google mengirim persetujuan, jalankan "1. Cek koneksi API". Jika berhasil, menu API terbuka otomatis.',
    ui.ButtonSet.OK);
  return false;
}

/** Jadwal email dianggap berjalan jika email terakhir dibaca < 2 jam lalu (oleh akun mana pun). */
function emailBaruSaja_() {
  const t = Number(PropertiesService.getDocumentProperties().getProperty('EMAIL_TERAKHIR'));
  return t && Date.now() - t < 2 * 3600 * 1000;
}

function punyaJadwal_(fungsi) {
  return ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === fungsi);
}

function cekStatus() {
  const props = PropertiesService.getDocumentProperties();
  const terakhir = Number(props.getProperty('EMAIL_TERAKHIR'));
  const milikSaya = punyaJadwal_('ambilDariEmail');
  const email = milikSaya ? 'AKTIF ✅'
    : emailBaruSaja_() ? 'AKTIF ✅ (dipasang dari akun lain)'
    : 'MATI ⛔  → aktifkan lewat ⚙️ Jadwal otomatis (email)';
  const baris = [
    'Otomatis tiap jam (email): ' + email,
    'Terakhir ambil email: ' + (terakhir ? Utilities.formatDate(new Date(terakhir), CONFIG.TZ, 'dd/MM/yyyy HH.mm') + ' WIB' : 'belum pernah'),
    'Otomatis harian (API): ' + (punyaJadwal_('ambilUlasanBaru') ? 'AKTIF ✅ (±06.00 WIB)' : 'belum dipasang'),
    'Akses API: ' + (apiAktif_() ? 'AKTIF ✅' : 'BELUM disetujui Google'),
    'Cabang belum otomatis: ' + (outletBelum_().join(', ') || 'tidak ada ✅'),
  ];
  SpreadsheetApp.getUi().alert('Status otomatis', baris.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

function matikanJadwalEmailMenu() {
  if (!konfirmasi_('Matikan otomatis tiap jam?',
    'Ulasan baru dari email TIDAK akan masuk otomatis sampai diaktifkan lagi lewat ' +
    '⚙️ Jadwal otomatis (email) → ▶️ Aktifkan otomatis tiap jam.\n\nYakin matikan?')) return;
  hapusJadwalEmail();
}

function ambilUlasanBaruMenu() {
  if (!apiSiap_()) return;
  const hasil = ambilUlasanBaru();
  const ui = SpreadsheetApp.getUi();
  ui.alert('Ulasan dari API',
    !hasil ? 'Proses lain sedang berjalan, coba lagi sebentar.' : (hasil.join('\n') || 'Tidak ada ulasan baru.'),
    ui.ButtonSet.OK);
}

function pasangJadwalHarianMenu() {
  if (!apiSiap_()) return;
  pasangJadwalHarian();
}

function matikanJadwalHarianMenu() {
  if (!konfirmasi_('Matikan otomatis harian (API)?',
    'Ulasan lengkap dari API TIDAK akan diambil otomatis tiap pagi sampai diaktifkan lagi.\n\nYakin matikan?')) return;
  hapusJadwal();
}

// ------------------------------------------------------------------ email notifikasi
/** Dijalankan dari menu: ambil lalu tampilkan ringkasan. */
function ambilDariEmailMenu() {
  const hasil = ambilDariEmail_(true);
  SpreadsheetApp.getUi().alert('Ulasan dari email', hasil.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Dijalankan jadwal tiap jam (nama fungsi ini dipakai pemicu, jangan diganti). */
function ambilDariEmail() {
  return ambilDariEmail_(false);
}

/**
 * Baca email notifikasi Business Profile, masukkan ulasan yang belum ada ke sheet outlet.
 * @param {boolean} dariMenu  true = hasil ditampilkan ke pengguna; email ringkasan yang
 *   dilaporkan ditandai "sudah dilihat" supaya tidak muncul lagi di klik berikutnya.
 */
function ambilDariEmail_(dariMenu) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30 * 1000)) return ['Proses lain sedang berjalan, coba lagi sebentar.'];
  const ss = SpreadsheetApp.getActive();
  const props = PropertiesService.getDocumentProperties();
  const mulai = Date.now();
  const terakhir = Number(props.getProperty('EMAIL_TERAKHIR')) || (mulai - CONFIG.EMAIL_HARI_AWAL * 86400000);
  const sejak = new Date(terakhir - 2 * 86400000); // tumpang tindih 2 hari; dobel dicegah lewat ID ulasan
  const cidKeSheet = {};
  Object.keys(CONFIG.OUTLET_CID).forEach(s => { cidKeSheet[CONFIG.OUTLET_CID[s]] = s; });

  const perSheet = {}, asing = {}, kurang = {};
  const ringkas = [];
  let total = 0;
  try {
    const q = 'from:' + CONFIG.EMAIL_PENGIRIM + ' after:' + Utilities.formatDate(sejak, CONFIG.TZ, 'yyyy/MM/dd');
    for (let start = 0; ; start += 100) {
      const threads = GmailApp.search(q, start, 100);
      threads.forEach(th => th.getMessages().forEach(msg => {
        if (msg.getDate() < sejak || !/ulasan/i.test(msg.getSubject())) return;
        const daftar = uraiEmail_(msg.getPlainBody(), msg.getBody());
        const n = (msg.getSubject().match(/mendapatkan (\d+) ulasan baru/) || [])[1];
        if (n && Number(n) > daftar.length) {
          kurang[msg.getId()] = msg.getSubject() + ' (hanya ' + daftar.length + ' tercantum di email, ' +
            Utilities.formatDate(msg.getDate(), CONFIG.TZ, 'dd/MM HH.mm') + ' WIB)';
        }
        daftar.forEach(rv => {
          const s = cidKeSheet[rv.cid];
          if (!s) { asing[rv.cid] = 1; return; }
          rv.waktu = msg.getDate();
          (perSheet[s] = perSheet[s] || []).push(rv);
        });
      }));
      if (threads.length < 100) break;
    }
    Object.keys(perSheet).forEach(s => {
      const sh = ss.getSheetByName(s);
      if (!sh) { ringkas.push(s + ': sheet tidak ada, dilewati'); return; }
      const n = simpanDariEmail_(sh, perSheet[s]);
      total += n;
      if (n) ringkas.push(s + ': +' + n + ' ulasan');
    });
    props.setProperty('EMAIL_TERAKHIR', String(mulai));
    tandaiTerhubung_(Object.keys(perSheet));
    perbaruiPengingat_(ss);
    tulisStatus_(ss, 'Data terakhir diperbarui: ' + Utilities.formatDate(new Date(), CONFIG.TZ, 'dd/MM/yyyy HH.mm') +
      ' WIB (email notifikasi) · +' + total + ' ulasan baru');
  } catch (e) {
    tulisStatus_(ss, 'GAGAL membaca email ' + Utilities.formatDate(new Date(), CONFIG.TZ, 'dd/MM/yyyy HH.mm') + ': ' + (e.message || e));
    throw e;
  } finally {
    lock.releaseLock();
  }
  const belumDilihat = catatRingkasan_(kurang, dariMenu);
  const out = [total ? 'Ditambahkan ' + total + ' ulasan baru:' : 'Tidak ada ulasan baru dari email.'].concat(ringkas);
  if (belumDilihat.length) out.push('', 'Email ringkasan yang tidak mencantumkan semua ulasan (cek manual di Business Profile):', '- ' + belumDilihat.join('\n- '));
  const belum = outletBelum_();
  if (belum.length) out.push('',
    '⚠️ Cabang yang BELUM bisa diambil otomatis (akun ini belum jadi Pengelola listing Google-nya), ulasannya tidak ikut masuk:',
    '- ' + belum.join('\n- '),
    'Cek ulasannya manual di Google Maps, atau minta akses Pengelola dari pemilik listing.');
  if (Object.keys(asing).length) out.push('', 'Outlet belum terdaftar di CONFIG.OUTLET_CID (fid): ' + Object.keys(asing).join(', '));
  Logger.log(out.join('\n'));
  return out;
}

/**
 * Email ringkasan yang tidak lengkap hanya dilaporkan sekali.
 * Jadwal tiap jam menyimpannya sebagai "belum dilihat"; klik menu menampilkan lalu menandainya "sudah dilihat".
 * @return {string[]} daftar yang perlu ditampilkan
 */
function catatRingkasan_(kurang, dariMenu) {
  const props = PropertiesService.getDocumentProperties();
  const sudah = JSON.parse(props.getProperty('RINGKASAN_SUDAH') || '[]');
  const belum = JSON.parse(props.getProperty('RINGKASAN_BELUM') || '{}');
  Object.keys(kurang).forEach(id => { if (sudah.indexOf(id) < 0) belum[id] = kurang[id]; });
  const ids = Object.keys(belum).slice(-30);
  const daftar = ids.map(id => belum[id]);
  if (dariMenu) {
    props.setProperty('RINGKASAN_SUDAH', JSON.stringify(sudah.concat(ids).slice(-300)));
    props.deleteProperty('RINGKASAN_BELUM');
  } else {
    const simpan = {};
    ids.forEach(id => { simpan[id] = belum[id]; });
    props.setProperty('RINGKASAN_BELUM', JSON.stringify(simpan));
  }
  return daftar;
}

// ------------------------------------------------------------------ pengingat outlet belum otomatis
function outletBelum_() {
  const sudah = JSON.parse(PropertiesService.getDocumentProperties().getProperty('OUTLET_TERHUBUNG') || '[]');
  return CONFIG.OUTLET_BELUM.filter(s => sudah.indexOf(s) < 0);
}

/** Outlet yang sudah terbukti bisa diambil (ada email ulasannya / ditemukan API) tidak diingatkan lagi. */
function tandaiTerhubung_(sheets) {
  const props = PropertiesService.getDocumentProperties();
  const sudah = JSON.parse(props.getProperty('OUTLET_TERHUBUNG') || '[]');
  const baru = sheets.filter(s => CONFIG.OUTLET_BELUM.indexOf(s) >= 0 && sudah.indexOf(s) < 0);
  if (baru.length) props.setProperty('OUTLET_TERHUBUNG', JSON.stringify(sudah.concat(baru)));
}

/** Baris 3 sheet outlet: tampilkan / hapus peringatan "belum otomatis". */
function perbaruiPengingat_(ss) {
  const belum = outletBelum_();
  CONFIG.OUTLET_BELUM.forEach(s => {
    const sh = ss.getSheetByName(s);
    if (!sh) return;
    const sel = sh.getRange('A3');
    const isi = String(sel.getValue());
    if (belum.indexOf(s) >= 0) {
      if (isi !== PESAN_BELUM) {
        sel.setValue(PESAN_BELUM).setFontWeight('bold').setFontColor('#9C5700');
        sh.getRange('A3:K3').setBackground('#FFF2CC');
      }
    } else if (isi === PESAN_BELUM) {
      sel.clearContent().setFontWeight(null).setFontColor(null);
      sh.getRange('A3:K3').setBackground(null);
    }
  });
}

/**
 * Urai satu email notifikasi. Dua bentuk email didukung:
 *  - "<Nama> memberikan ulasan untuk <Outlet>"    (1 ulasan)
 *  - "<Outlet>, Anda mendapatkan N ulasan baru"   (ringkasan, beberapa ulasan)
 * Tiap ulasan ditandai tombol "Balas ulasan" berisi link .../reviews/<ID>?fid=<CID outlet>.
 */
function uraiEmail_(plain, html) {
  const p = String(plain || '').replace(/\r\n?/g, '\n');
  const re = /Balas ulasan\s*<(https:\/\/business\.google\.com\/n\/(\d+)\/reviews\/([A-Za-z0-9_-]+)\?fid=(\d+))[^>]*>/g;
  const hasil = [];
  let m;
  while ((m = re.exec(p))) {
    const sebelum = p.slice(0, m.index);
    const a = sebelum.lastIndexOf('<https://');
    const awal = a >= 0 ? sebelum.indexOf('>', a) + 1 : 0;
    const blok = sebelum.slice(awal).trim().split(/\n{3,}/).pop().trim();
    const par = blok.split(/\n{2,}/);
    const nama = (par.shift() || '').replace(/\s+/g, ' ').trim();
    const isi = par.join('\n\n').replace(/ +\n/g, ' ').trim();
    const t = teksEmail_(isi);
    hasil.push({
      id: m[3], cid: m[4], nama: nama || 'Pengguna Google', teks: t.teks, catatan: t.catatan,
      link: 'https://business.google.com/n/' + m[2] + '/reviews/' + m[3] + '?fid=' + m[4],
    });
  }
  // Bintang per ulasan: gambar ".../gmb-<N>-star-filled-transparent-w288..." berurutan sesuai ulasan.
  const bintang = (String(html || '').match(/gmb-\d-star-filled-transparent-w288/g) || [])
    .map(s => Number(s.charAt(4)));
  const tunggal = p.match(/ulasan bintang (\d)/);
  hasil.forEach((r, i) => {
    r.rating = bintang.length === hasil.length ? bintang[i]
      : (hasil.length === 1 && tunggal ? Number(tunggal[1]) : '');
  });
  return hasil;
}

/** Pisahkan teks asli dari terjemahan Google di cuplikan email. */
function teksEmail_(isi) {
  if (/^Pengguna ini hanya memberikan rating\.?$/i.test(isi) || /^This user only left a rating\.?$/i.test(isi)) {
    return { teks: '', catatan: '' };
  }
  let asli = isi, terj = '';
  const o = isi.indexOf('(Original)');
  const t = isi.indexOf('(Translated by Google)');
  if (o >= 0) {
    asli = isi.slice(o + '(Original)'.length).trim();
    if (t >= 0 && t < o) terj = isi.slice(t + '(Translated by Google)'.length, o).trim();
  } else if (t >= 0) {
    terj = isi.slice(t + '(Translated by Google)'.length).trim();
    asli = isi.slice(0, t).trim();
  }
  if (/^[.…]*$/.test(asli) && terj) {
    return { teks: '[Terjemahan Google] ' + terj,
      catatan: 'Teks asli tidak ada di email (hanya terjemahan Google). Buka Link untuk membaca aslinya.' };
  }
  return { teks: asli,
    catatan: /(\.\.\.|…)$/.test(asli) ? 'Teks terpotong di email. Buka Link untuk membaca lengkap.' : '' };
}

function simpanDariEmail_(sh, list) {
  const first = CONFIG.DATA_HEADER + 1;
  const n = Math.max(0, sh.getLastRow() - CONFIG.DATA_HEADER);
  const ada = {};
  if (n) sh.getRange(first, 16, n, 1).getValues().forEach(r => { if (r[0]) ada[String(r[0])] = 1; });
  const items = [];
  list.sort((a, b) => a.waktu - b.waktu).forEach(rv => { // email paling awal = waktu paling dekat ke ulasan
    if (ada[rv.id]) return;
    ada[rv.id] = 1;
    const rating = rv.rating;
    items.push({
      row: [rv.waktu, rv.nama, rating, rv.teks, '', tebakKategori_(rv.teks, rating), '', '',
        rating !== '' && rating <= 3 ? 'Open' : '', 'Google Maps', '', '', '', '', '', rv.id],
      link: rv.link,
      note: TANDA_EMAIL + ': tanggal = waktu email masuk.' +
        (rating === '' ? ' Rating tidak terbaca, cek Link.' : '') +
        (rv.catatan ? '\n' + rv.catatan : '') +
        '\nAkan dilengkapi otomatis saat sinkron API aktif.',
    });
  });
  sisipkanBaris_(sh, items);
  return items.length;
}

function pasangJadwalEmail() {
  if (!punyaJadwal_('ambilDariEmail') && emailBaruSaja_() &&
    !konfirmasi_('Otomatis tiap jam sudah berjalan',
      'Jadwal tiap jam sudah aktif dari akun lain (email terakhir dibaca kurang dari 2 jam lalu).\n' +
      'Memasang lagi dari akun ini akan membaca Gmail akun ini juga.\n\nTetap pasang?')) return;
  hapusJadwalEmail(true);
  ScriptApp.newTrigger('ambilDariEmail').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert('Jadwal terpasang: email notifikasi dibaca otomatis setiap jam.');
}

function hapusJadwalEmail(diam) {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'ambilDariEmail')
    .forEach(t => ScriptApp.deleteTrigger(t));
  if (diam !== true) SpreadsheetApp.getUi().alert('Jadwal email dihapus.');
}

// ------------------------------------------------------------------ API
function api_(url) {
  const res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  const body = res.getContentText();
  if (code !== 200) {
    let msg = body;
    try { msg = JSON.parse(body).error.message; } catch (e) {}
    if (code === 403 || code === 429) {
      throw new Error('Akses API ditolak (' + code + '): ' + msg +
        '\nKemungkinan akses Business Profile API belum disetujui Google, atau API belum diaktifkan di Google Cloud.');
    }
    throw new Error('Gagal memanggil API (' + code + '): ' + msg);
  }
  return JSON.parse(body);
}

/** Semua lokasi Business Profile yang bisa diakses akun ini -> {cid: {account, location, title}} */
function semuaLokasi_() {
  const out = {};
  const accounts = [];
  let token = '';
  do {
    const r = api_('https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20' + (token ? '&pageToken=' + token : ''));
    (r.accounts || []).forEach(a => accounts.push(a.name));
    token = r.nextPageToken || '';
  } while (token);

  accounts.forEach(acc => {
    let t = '';
    do {
      const r = api_('https://mybusinessbusinessinformation.googleapis.com/v1/' + acc +
        '/locations?readMask=name,title,metadata&pageSize=100' + (t ? '&pageToken=' + t : ''));
      (r.locations || []).forEach(loc => {
        const uri = (loc.metadata && loc.metadata.mapsUri) || '';
        const m = uri.match(/cid=(\d+)/);
        if (m) out[m[1]] = { account: acc, location: loc.name, title: loc.title };
      });
      t = r.nextPageToken || '';
    } while (t);
  });
  return out;
}

// ------------------------------------------------------------------ cek lokasi
function cekLokasi() {
  const ui = SpreadsheetApp.getUi();
  let lok;
  try {
    lok = semuaLokasi_();
  } catch (e) {
    PropertiesService.getDocumentProperties().deleteProperty('API_AKTIF');
    ui.alert('Koneksi API gagal',
      'Kemungkinan besar akses API belum disetujui Google. Menu API tetap terkunci.\n\nDetail: ' + String(e.message || e),
      ui.ButtonSet.OK);
    return;
  }
  const ok = [], hilang = [];
  Object.keys(CONFIG.OUTLET_CID).forEach(sheet => {
    const l = lok[CONFIG.OUTLET_CID[sheet]];
    if (l) ok.push(sheet + '  ←  ' + l.title); else hilang.push(sheet);
  });
  if (ok.length) PropertiesService.getDocumentProperties().setProperty('API_AKTIF', '1');
  tandaiTerhubung_(Object.keys(CONFIG.OUTLET_CID).filter(s => lok[CONFIG.OUTLET_CID[s]]));
  perbaruiPengingat_(SpreadsheetApp.getActive());
  ui.alert('Hasil cek lokasi',
    (ok.length ? 'Akses API AKTIF. Menu API sudah terbuka (muat ulang spreadsheet untuk melihat label ✅ API: AKTIF).\n\n' : '') +
    'Ditemukan ' + ok.length + ' dari ' + Object.keys(CONFIG.OUTLET_CID).length + ' outlet.\n\n' +
    (hilang.length ? 'TIDAK ditemukan di akun ini (minta akses pemilik/pengelola listing):\n- ' + hilang.join('\n- ') + '\n\n' : '') +
    'Cocok:\n' + ok.join('\n'),
    ui.ButtonSet.OK);
}

// ------------------------------------------------------------------ sinkron
function ambilUlasanBaru() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30 * 1000)) return;
  const ss = SpreadsheetApp.getActive();
  const ringkas = [];
  let totalBaru = 0, totalBalasan = 0;
  try {
    const lok = semuaLokasi_();
    Object.keys(CONFIG.OUTLET_CID).forEach(sheetName => {
      const sh = ss.getSheetByName(sheetName);
      const l = lok[CONFIG.OUTLET_CID[sheetName]];
      if (!sh || !l) { ringkas.push(sheetName + ': dilewati (' + (!sh ? 'sheet' : 'lokasi') + ' tidak ada)'); return; }
      const hasil = sinkronOutlet_(sh, l);
      totalBaru += hasil.baru; totalBalasan += hasil.balasan;
      if (hasil.baru || hasil.balasan) ringkas.push(sheetName + ': +' + hasil.baru + ' ulasan, ' + hasil.balasan + ' balasan diperbarui');
    });
    tulisStatus_(ss, 'Data terakhir diperbarui: ' + Utilities.formatDate(new Date(), CONFIG.TZ, 'dd/MM/yyyy HH.mm') +
      ' WIB (otomatis) · +' + totalBaru + ' ulasan baru');
  } catch (e) {
    tulisStatus_(ss, 'GAGAL memperbarui ' + Utilities.formatDate(new Date(), CONFIG.TZ, 'dd/MM/yyyy HH.mm') + ': ' + (e.message || e));
    throw e;
  } finally {
    lock.releaseLock();
  }
  Logger.log(ringkas.join('\n') || 'Tidak ada ulasan baru.');
  return ringkas;
}

function sinkronOutlet_(sh, l) {
  const first = CONFIG.DATA_HEADER + 1;
  const last = sh.getLastRow();
  const n = Math.max(0, last - CONFIG.DATA_HEADER);
  const data = n ? sh.getRange(first, 1, n, CONFIG.NCOLS).getValues() : [];
  const catatan = n ? sh.getRange(first, 1, n, 1).getNotes() : [];

  // indeks data lama: ID ulasan & kunci tanggal+nama; baris dari email (teks belum lengkap)
  const byId = {}, byKey = {}, dariEmail = {};
  let terbaru = 0;
  data.forEach((row, i) => {
    if (row[15]) byId[String(row[15])] = i;
    if (String(catatan[i][0]).indexOf(TANDA_EMAIL) === 0) dariEmail[i] = true;
    if (row[0] instanceof Date) {
      kunci_(row[0], row[1]).forEach(k => { byKey[k] = i; });
      // tanggal baris email = waktu email, jadi jangan dipakai sebagai patokan "ulasan terbaru"
      if (!dariEmail[i]) terbaru = Math.max(terbaru, row[0].getTime());
    }
  });
  const batas = terbaru ? terbaru - CONFIG.MUNDUR_HARI * 86400000 : 0;

  const baru = [];
  let balasan = 0, token = '', berhenti = false;
  const base = 'https://mybusiness.googleapis.com/v4/' + l.account + '/' + l.location + '/reviews?pageSize=50&orderBy=updateTime%20desc';
  do {
    const r = api_(base + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    (r.reviews || []).forEach(rv => {
      const updated = new Date(rv.updateTime).getTime();
      if (batas && updated < batas) { berhenti = true; return; }
      const created = new Date(rv.createTime);
      const nama = rv.reviewer && !rv.reviewer.isAnonymous ? rv.reviewer.displayName : 'Pengguna Google';
      let idx = byId[rv.reviewId];
      if (idx === undefined) idx = kunci_(created, nama).map(k => byKey[k]).find(x => x !== undefined);
      if (idx === undefined) idx = cariBarisEmail_(data, dariEmail, nama, created);
      const reply = rv.reviewReply ? teksAsli_(rv.reviewReply.comment) : '';
      if (idx !== undefined && idx >= 0 && dariEmail[idx]) {
        // lengkapi baris dari email dengan data API (kolom isian tim F–K tidak disentuh)
        const row = first + idx;
        const rating = STAR[rv.starRating] || '';
        sh.getRange(row, 1).setValue(created).setNote('');
        sh.getRange(row, 2, 1, 4).setValues([[nama, rating, teksAsli_(rv.comment || ''), reply]]);
        if (reply) sh.getRange(row, 12).setValue(new Date(rv.reviewReply.updateTime));
        sh.getRange(row, 16).setValue(rv.reviewId);
        if (rating !== '' && rating <= 3 && !data[idx][8]) sh.getRange(row, 9).setValue('Open');
        delete dariEmail[idx];
        byId[rv.reviewId] = idx;
        balasan++;
        return;
      }
      if (idx !== undefined) {
        // ulasan sudah ada (idx -1 = baru saja ditambahkan di putaran ini)
        if (idx >= 0 && reply && !data[idx][4]) {
          const row = first + idx; // baris belum bergeser: penyisipan dilakukan setelah loop
          sh.getRange(row, 5).setValue(reply);
          sh.getRange(row, 12).setValue(new Date(rv.reviewReply.updateTime));
          balasan++;
        }
        return;
      }
      const rating = STAR[rv.starRating] || '';
      const teks = teksAsli_(rv.comment || '');
      baru.push({ row: [
        created, nama, rating, teks, reply,
        tebakKategori_(teks, rating), '', '',
        rating !== '' && rating <= 3 ? 'Open' : '', 'Google Maps', '',
        reply ? new Date(rv.reviewReply.updateTime) : '', '', '', '', rv.reviewId,
      ] });
      byId[rv.reviewId] = -1;
    });
    token = r.nextPageToken || '';
  } while (token && !berhenti);

  sisipkanBaris_(sh, baru);
  return { baru: baru.length, balasan: balasan };
}

// ------------------------------------------------------------------ bantu
/** Sisipkan baris baru di bawah judul tabel data. items: [{row, link?, note?}] */
function sisipkanBaris_(sh, items) {
  if (!items.length) return;
  const first = CONFIG.DATA_HEADER + 1;
  items.sort((a, b) => b.row[0] - a.row[0]);
  sh.insertRowsBefore(first, items.length);
  const target = sh.getRange(first, 1, items.length, CONFIG.NCOLS);
  // salin format, dropdown, dan warna dari baris data lama
  const contoh = sh.getRange(first + items.length, 1, 1, CONFIG.NCOLS);
  contoh.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  contoh.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  target.setValues(items.map(x => x.row));
  const kolA = sh.getRange(first, 1, items.length, 1);
  kolA.setNumberFormat('dd/mm/yyyy hh"."mm "WIB"');
  kolA.setNotes(items.map(x => [x.note || '']));
  if (items.some(x => x.link)) {
    sh.getRange(first, 11, items.length, 1).setRichTextValues(items.map(x => [
      SpreadsheetApp.newRichTextValue().setText(x.link ? 'Buka' : '').setLinkUrl(x.link || null).build(),
    ]));
  }
}

/** Cari baris dari email: nama sama, ulasan dibuat <= 3 hari sebelum email masuk. */
function cariBarisEmail_(data, dariEmail, nama, created) {
  const n = String(nama || '').trim().toLowerCase();
  const t = created.getTime();
  return Object.keys(dariEmail).map(Number).find(i => {
    const row = data[i];
    if (!(row[0] instanceof Date) || String(row[1]).trim().toLowerCase() !== n) return false;
    const selisih = row[0].getTime() - t;
    return selisih >= -3600000 && selisih <= 3 * 86400000;
  });
}
function kunci_(date, nama) {
  const n = String(nama || '').trim().toLowerCase();
  const t = date.getTime();
  return [-60000, 0, 60000].map(d => Utilities.formatDate(new Date(t + d), CONFIG.TZ, 'yyyy-MM-dd HH:mm') + '|' + n);
}

/** Ambil teks asli bila Google menambahkan terjemahan otomatis. */
function teksAsli_(s) {
  if (!s) return '';
  const o = s.indexOf('(Original)');
  if (o >= 0) return s.slice(o + '(Original)'.length).trim();
  const t = s.indexOf('(Translated by Google)');
  if (t > 0) return s.slice(0, t).trim();
  return s.trim();
}

function tebakKategori_(teks, rating) {
  if (rating === '' || rating > 3) return '';
  const t = String(teks || '').toLowerCase();
  for (const [kat, re] of KEYWORDS) if (re.test(t)) return kat;
  return t.trim() ? 'Lainnya' : '';
}

function tulisStatus_(ss, teks) {
  const d = ss.getSheetByName('Dashboard');
  if (d) d.getRange('A3').setValue(teks);
}

// ------------------------------------------------------------------ jadwal
function pasangJadwalHarian() {
  hapusJadwal(true);
  ScriptApp.newTrigger('ambilUlasanBaru').timeBased().everyDays(1)
    .atHour(CONFIG.JAM_JADWAL).inTimezone(CONFIG.TZ).create();
  SpreadsheetApp.getUi().alert('Jadwal terpasang: ulasan baru diambil otomatis setiap hari sekitar jam ' +
    CONFIG.JAM_JADWAL + '.00 WIB.');
}

function hapusJadwal(diam) {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'ambilUlasanBaru')
    .forEach(t => ScriptApp.deleteTrigger(t));
  if (diam !== true) SpreadsheetApp.getUi().alert('Jadwal harian dihapus.');
}

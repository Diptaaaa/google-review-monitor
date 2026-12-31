// Jalankan dari folder utama: node --test tests/apps_script.test.mjs   (Node 20+, tanpa paket tambahan)
// Kode .gs dimuat apa adanya ke dalam vm; layanan Google diganti tiruan kecil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const baca = nama => readFileSync(new URL(`../apps-script/${nama}`, import.meta.url), 'utf8');

function muat() {
  const props = {};
  const ctx = vm.createContext({
    Date,
    Logger: { log() {} },
    PropertiesService: { getDocumentProperties: () => ({
      getProperty: k => props[k] ?? null,
      setProperty: (k, v) => { props[k] = v; },
      deleteProperty: k => { delete props[k]; },
    }) },
    Utilities: { formatDate: d => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') },
  });
  for (const f of ['Config.gs', 'Code.gs', 'Balasan.gs']) vm.runInContext(baca(f), ctx, { filename: f });
  return ctx;
}

/** Sheet tiruan: baris data mulai baris 26, 16 kolom. */
function sheetTiruan(baris, catatan = []) {
  const data = baris.map(r => [...r]);
  const note = data.map((_, i) => catatan[i] || '');
  return {
    data, note,
    getLastRow: () => 25 + data.length,
    getRange(r, c, nr = 1, nc = 1) {
      const y = r - 26, x = c - 1;
      const sel = {
        getValues: () => data.slice(y, y + nr).map(b => b.slice(x, x + nc)),
        getNotes: () => note.slice(y, y + nr).map(n => [n]),
        setValue(v) { data[y][x] = v; return sel; },
        setValues(v) { v.forEach((b, i) => b.forEach((s, j) => { data[y + i][x + j] = s; })); return sel; },
        setNote(v) { note[y] = v; return sel; },
      };
      return sel;
    },
  };
}

const baris = o => Object.assign(Array(16).fill(''), o);
const polos = x => JSON.parse(JSON.stringify(x));
const link = (id, cid) => `https://business.google.com/n/111/reviews/${id}?fid=${cid}`;
const ulasan = (nama, isi, id, cid) => `${nama}\n\n${isi}\n\nBalas ulasan <${link(id, cid)}&utm=x>`;
const bintang = (...n) => n.map(x => `<img src="gmb-${x}-star-filled-transparent-w288">`).join('');

test('email satu ulasan terbaca lengkap', () => {
  const g = muat();
  const r = g.uraiEmail_('<https://example.com/logo>\n\n\n' + ulasan('Adi P.', 'Kuahnya enak.', 'ID_1', '1001'), bintang(5));
  assert.deepEqual(polos(r), [{
    id: 'ID_1', cid: '1001', nama: 'Adi P.', teks: 'Kuahnya enak.', catatan: '', link: link('ID_1', '1001'), rating: 5,
  }]);
});

test('email ringkasan: tiap ulasan mendapat bintangnya sendiri', () => {
  const g = muat();
  const isi = ['Adi P.|Enak.|A|5', 'Bella R.|Nunggu lama.|B|2', 'Citra S.|Pengguna ini hanya memberikan rating.|C|4']
    .map(s => s.split('|'));
  const r = g.uraiEmail_('<https://example.com/logo>\r\n\r\n\r\n' +
    isi.map(([n, t, id]) => ulasan(n, t, id, '1001')).join('\n\n\n').replace(/\n/g, '\r\n'), bintang(5, 2, 4));
  assert.deepEqual(polos(r.map(x => [x.nama, x.teks, x.rating])), [['Adi P.', 'Enak.', 5], ['Bella R.', 'Nunggu lama.', 2], ['Citra S.', '', 4]]);
});

test('jumlah gambar bintang tidak cocok: rating dikosongkan, tidak ditebak', () => {
  const g = muat();
  const dua = [ulasan('Adi P.', 'Enak.', 'A', '1'), ulasan('Bella R.', 'Biasa.', 'B', '1')].join('\n\n\n');
  assert.deepEqual(polos(g.uraiEmail_(dua, bintang(5)).map(x => x.rating)), ['', '']);
});

test('teks email: asli diutamakan, terjemahan dan potongan diberi catatan', () => {
  const g = muat();
  assert.equal(g.teksEmail_('(Translated by Google) Great (Original) Mantap').teks, 'Mantap');
  const terjemahan = g.teksEmail_('(Translated by Google) Great food');
  assert.equal(terjemahan.teks, '[Terjemahan Google] Great food');
  assert.match(terjemahan.catatan, /hanya terjemahan/);
  assert.match(g.teksEmail_('Tempatnya enak dan...').catatan, /terpotong/);
});

test('ulasan yang sudah ada tidak dobel, keluhan otomatis Open', () => {
  const g = muat();
  let masuk;
  g.sisipkanBaris_ = (_, items) => { masuk = items; };
  const sh = sheetTiruan([baris({ 0: new Date('2026-12-01T05:00Z'), 15: 'LAMA' })]);
  const waktu = new Date('2026-12-02T05:00Z');
  const n = g.simpanDariEmail_(sh, [
    { id: 'LAMA', nama: 'Adi P.', rating: 5, teks: '', catatan: '', link: '', waktu },
    { id: 'BARU', nama: 'Bella R.', rating: 2, teks: 'Meja kotor', catatan: '', link: 'x', waktu },
    { id: 'BARU', nama: 'Bella R.', rating: 2, teks: 'Meja kotor', catatan: '', link: 'x', waktu },
  ]);
  assert.equal(n, 1);
  assert.equal(masuk[0].row[15], 'BARU');
  assert.equal(masuk[0].row[5], 'Kebersihan');
  assert.equal(masuk[0].row[8], 'Open');
});

test('sinkron API melengkapi baris email tanpa menyentuh isian tim', () => {
  const g = muat();
  let masuk;
  g.sisipkanBaris_ = (_, items) => { masuk = items; };
  const sh = sheetTiruan(
    [baris({ 0: new Date('2026-12-02T06:00Z'), 1: 'Bella R.', 2: 2, 3: 'Meja...', 5: 'Kebersihan', 6: 'SPV', 7: 'Sudah ditelepon', 8: 'Proses', 15: 'EMAIL_ID' })],
    ['Dari email notifikasi: tanggal = waktu email masuk.']);
  g.api_ = () => ({ reviews: [
    { reviewId: 'API_ID', starRating: 'TWO', comment: 'Meja kotor dan lengket', reviewer: { displayName: 'Bella R.' },
      createTime: '2026-12-02T05:00:00Z', updateTime: '2026-12-03T05:00:00Z',
      reviewReply: { comment: 'Mohon maaf', updateTime: '2026-12-03T05:00:00Z' } },
    { reviewId: 'API_2', starRating: 'FIVE', comment: 'Enak', reviewer: { displayName: 'Citra S.' },
      createTime: '2026-12-02T08:00:00Z', updateTime: '2026-12-02T08:00:00Z' },
  ] });
  assert.deepEqual(polos(g.sinkronOutlet_(sh, { account: 'a', location: 'l' })), { baru: 1, balasan: 1 });
  const b = sh.data[0];
  assert.deepEqual([b[3], b[4], b[15]], ['Meja kotor dan lengket', 'Mohon maaf', 'API_ID']);
  assert.deepEqual(b.slice(5, 9), ['Kebersihan', 'SPV', 'Sudah ditelepon', 'Proses']);
  assert.equal(masuk[0].row[15], 'API_2');
});

test('email ringkasan yang tidak lengkap hanya dilaporkan sekali', () => {
  const g = muat();
  g.catatRingkasan_({ m1: 'Email 1' }, false);                                  // jadwal tiap jam
  assert.deepEqual(polos(g.catatRingkasan_({ m1: 'Email 1' }, true)), ['Email 1']); // klik menu pertama
  assert.deepEqual(polos(g.catatRingkasan_({ m1: 'Email 1' }, true)), []);          // klik berikutnya
});

test('pengingat outlet hilang setelah ada ulasan masuk', () => {
  const g = muat();
  assert.deepEqual(polos(g.outletBelum_()), ['Dapur Contoh Renon']);
  g.tandaiTerhubung_(['Dapur Contoh Renon', 'RC Dago']);
  assert.deepEqual(polos(g.outletBelum_()), []);
});

test('draf balasan: hanya bintang 5 tanpa keluhan yang siap dibalas', () => {
  const g = muat();
  const kini = new Date('2026-12-31T05:00Z');
  const u = o => ({ id: 'x1', sheet: 'RC Dago', nama: 'Adi P.', rating: 5, teks: 'Enak banget', tanggal: new Date('2026-12-30T05:00Z'), ...o });
  const siap = g.buatDrafBalasan_(u({}), kini);
  assert.equal(siap.status, 'Siap dibalas');
  assert.match(siap.draf, /Kak Adi/);
  assert.match(siap.draf, /Ramen Contoh Dago/);
  assert.doesNotMatch(siap.draf, /[{}]/);
  assert.equal(g.buatDrafBalasan_(u({ teks: 'Enak tapi nunggunya lama' }), kini).status, 'Cek manual');
  assert.equal(g.buatDrafBalasan_(u({ teks: 'Enak. Buka sampai jam berapa?' }), kini).status, 'Cek manual');
  assert.equal(g.buatDrafBalasan_(u({ balasan: 'Terima kasih' }), kini).status, 'Sudah dibalas');
  assert.equal(g.buatDrafBalasan_(u({ rating: 4 }), kini).draf, '');
  assert.equal(g.buatDrafBalasan_(u({ tanggal: new Date('2026-11-30T05:00Z') }), kini).draf, '');
  assert.match(g.buatDrafBalasan_(u({ teks: 'Good food and great service' }), kini).draf, /^H(i|ello) Adi/);
  assert.match(g.buatDrafBalasan_(u({ nama: 'AB12X' }), kini).draf, /^Halo Kak,/);
});

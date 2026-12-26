// S-18 Import Rekod Bayaran Lama (admin). Semak -> import ikut kelompok -> semak jumlah per tahun.
import { h, mount, alertBox, busy, toast, badge, downloadCsv } from '../ui.js';
import { api } from '../api.js';
import { parseSheet, cellIc } from './import-guru.js';
import { rmText } from './kadar-yuran.js';

const CHUNK = 25; // setiap baris 3-4 kenyataan DB
/** Baris ahli + tahun yang sama mesti dalam satu kumpulan supaya kelompok tidak memecahkan ansuran. */
function kumpul(rows) {
  const by = new Map(); for (const r of rows) { const k = r.ic ? `${r.ic}|${r.tahun}` : `baris ${r.baris}`; (by.get(k) || by.set(k, []).get(k)).push(r); }
  const out = []; let c = [];
  for (const g of by.values()) { if (c.length && c.length + g.length > CHUNK) { out.push(c); c = []; } c.push(...g); }
  if (c.length) out.push(c);
  return out;
}
const raw = (v) => v;
/** Nama digunakan untuk paparan dalam pelayar sahaja; tidak dihantar ke server. */
const tanpaNama = (rows) => rows.map(({ nama, ...r }) => r);
const COLS = [
  { key: 'ic', label: 'No. IC', names: ['noic', 'ic', 'nokp'], conv: cellIc },
  { key: 'tahun', label: 'Tahun', names: ['tahun'], conv: raw },
  { key: 'bulan', label: 'Bulan', names: ['bulan'], conv: raw },
  { key: 'jumlah', label: 'Jumlah (RM)', names: ['jumlahrm', 'jumlah', 'amaun', 'amaunrm'], conv: raw },
  { key: 'tarikh_bayar', label: 'Tarikh Bayar', names: ['tarikhbayar', 'tarikh'], conv: raw },
  { key: 'kaedah', label: 'Kaedah', names: ['kaedah', 'carabayar'], optional: true },
  { key: 'rujukan', label: 'Rujukan', names: ['rujukan', 'noresit', 'resit'], optional: true },
  { key: 'status', label: 'Status Bayaran', names: ['statusbayaran', 'status'], optional: true },
];

COLS.push({ key: 'nama', label: 'Nama', names: ['nama', 'namapenuh', 'namaguru'], optional: true });

export async function renderImportBayaran(main) {
  const alert = alertBox();
  const input = h('input', { type: 'file', class: 'input', accept: '.xlsx,.xls,.csv', 'aria-label': 'Pilih fail rekod bayaran' });
  const semak = h('button', { class: 'btn btn-primary', disabled: true }, 'Semak fail');
  const result = h('div');
  let rows = []; let fileName = ''; let asal = new Map(); // baris Excel -> data asal
  input.addEventListener('change', () => { semak.disabled = !input.files[0]; result.replaceChildren(); alert.show(''); });

  semak.addEventListener('click', () => busy(semak, async () => {
    alert.show(''); result.replaceChildren();
    try {
      const f = input.files[0]; fileName = f.name;
      rows = await parseSheet(f, COLS);
      asal = new Map(rows.map((r) => [r.baris, r]));
      if (!rows.length) throw new Error('Tiada baris data.');
      if (rows.length > 20000) throw new Error('Terlalu banyak baris (maks 20000).');
      if (rows.every((r) => !r.ic)) throw new Error('Lajur No. IC kosong. Isi No. IC dalam helaian Ahli, buka helaian Bayaran untuk pastikan IC terisi, simpan dalam Excel, kemudian cuba lagi.');
      const h1 = { sah: 0, separa: 0, jumlah: 0, per: {}, ralat: [], amaran: [] };
      for (const c of kumpul(rows)) {
        const d = await api('/payments/import', { method: 'POST', body: { rows: tanpaNama(c), dry_run: true } });
        h1.sah += d.sah; h1.separa += d.bil_separa; h1.jumlah += d.jumlah_sah_sen; h1.ralat.push(...d.ralat); h1.amaran.push(...d.amaran);
        for (const [y, v] of Object.entries(d.per_tahun)) h1.per[y] = (h1.per[y] || 0) + v;
      }
      h1.ralat.sort((a, b) => a.baris - b.baris); h1.amaran.sort((a, b) => a.baris - b.baris);
      const bad = new Set(h1.ralat.map((e) => e.baris));
      show(h1, rows.filter((r) => !bad.has(r.baris)));
    } catch (e) { alert.show(e.message); }
  }));

  const sebab = (e) => { const r = asal.get(e.baris); return r && !r.ic ? 'Tiada No. IC' : e.ralat; };
  const errCsv = (ralat) => h('button', { class: 'btn btn-secondary btn-sm', onclick: () => downloadCsv('belum-masuk.csv', [['Baris', 'Nama', 'IC', 'Tahun', 'Jumlah', 'Status', 'Sebab'],
    ...ralat.map((e) => { const r = asal.get(e.baris) || {}; return [e.baris, r.nama || '', e.ic, r.tahun ?? '', r.jumlah ?? '', r.status || '', sebab(e)]; })]) }, 'Muat turun senarai belum masuk (CSV)');

  /** Satu baris bagi setiap ahli dan sebab, dengan tahun yang terlibat. */
  function ikutAhli(ralat) {
    const by = new Map();
    for (const e of ralat) {
      const r = asal.get(e.baris) || {}; const s = sebab(e); const k = `${r.nama || r.ic || 'baris ' + e.baris}|${s}`;
      const x = by.get(k) || by.set(k, { nama: r.nama || '-', ic: e.ic, sebab: s, tahun: new Set(), baris: [] }).get(k);
      x.tahun.add(String(r.tahun ?? '')); x.baris.push(e.baris);
    }
    return [...by.values()].sort((a, b) => a.nama.localeCompare(b.nama));
  }

  function show({ sah, separa, jumlah, per, ralat: semua, amaran }, good) {
    const ada = semua.filter((e) => e.sudah); const ralat = semua.filter((e) => !e.sudah);
    const ack = h('input', { type: 'checkbox', id: 'ack' });
    const go = h('button', { class: 'btn btn-primary btn-main', disabled: sah === 0 || ralat.length > 0 }, `Import ${sah} rekod (${rmText(jumlah)})`);
    ack.addEventListener('change', () => { go.disabled = sah === 0 || (ralat.length > 0 && !ack.checked); });
    go.addEventListener('click', () => busy(go, () => doImport(good, per).catch((e) => alert.show(e.message))));
    const ahli = ikutAhli(ralat);
    mount(result, h('section', { class: 'card mt' }, h('h2', {}, 'Keputusan semakan'),
      h('p', {}, `${rows.length} baris: `, ada.length ? [badge(`${ada.length} sudah ada dalam sistem`, 'info'), ' '] : null, badge(`${sah} sedia diimport`, 'success'), ' ', ralat.length ? badge(`${ralat.length} belum boleh masuk`, 'danger') : null, ' ', amaran.length ? badge(`${amaran.length} amaran`, 'warning') : null, ` · jumlah sedia diimport ${rmText(jumlah)}`, separa ? ` · ${separa} bayaran sebahagian` : ''),
      ada.length ? h('p', { class: 'caption' }, `${ada.length} baris dilangkau kerana bayaran itu sudah direkod atau tahun itu sudah jelas. Tiada tindakan perlu.`) : null,
      !sah && !ralat.length ? h('div', { class: 'alert alert-success' }, 'Semua baris dalam fail ini sudah ada dalam sistem.') : null,
      ralat.length ? [h('h3', {}, `Belum masuk: ${ralat.length} baris, ${ahli.length} rekod ahli`), errCsv(ralat), h('div', { class: 'table-wrap mt' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Nama', 'IC', 'Tahun', 'Sebab', 'Baris Excel'].map((x) => h('th', {}, x)))),
        h('tbody', {}, ahli.slice(0, 300).map((a) => h('tr', {}, h('td', { 'data-label': 'Nama' }, a.nama), h('td', { 'data-label': 'IC' }, a.ic || '-'), h('td', { 'data-label': 'Tahun' }, [...a.tahun].sort().join(', ')), h('td', { 'data-label': 'Sebab' }, a.sebab), h('td', { 'data-label': 'Baris Excel' }, a.baris.join(', ')))))))] : null,
      amaran.length ? h('details', { class: 'mt' }, h('summary', {}, `${amaran.length} amaran (jumlah tidak sama dengan kadar; semak sebelum import)`), h('ul', {}, amaran.slice(0, 100).map((a) => h('li', {}, `Baris ${a.baris}${asal.get(a.baris)?.nama ? ' · ' + asal.get(a.baris).nama : ''}: ${a.amaran}`)))) : null,
      ralat.length && sah ? h('label', { class: 'mt', for: 'ack', style: 'display:flex;gap:8px;align-items:center' }, ack, `Saya faham ${ralat.length} baris belum boleh masuk akan dilangkau. Import ${sah} baris yang sedia sahaja.`) : null,
      sah ? h('div', { class: 'actions' }, go) : null));
  }

  async function doImport(good, per) {
    let batch_id = null; let berjaya = 0; const ralat = [];
    const prog = h('progress', { max: good.length, value: 0, class: 'progress' });
    result.prepend(prog);
    const kump = kumpul(good); let siap = 0;
    for (const [i, c] of kump.entries()) {
      const d = await api('/payments/import', { method: 'POST', body: { rows: tanpaNama(c), batch_id, nama_fail: fileName, selesai: i === kump.length - 1 } });
      batch_id = d.batch_id; berjaya += d.berjaya; ralat.push(...d.ralat); siap += c.length; prog.value = siap;
    }
    const t = await api('/payments/import-totals?batch_id=' + encodeURIComponent(batch_id));
    toast(`${berjaya} rekod diimport.`);
    result.replaceChildren(h('section', { class: 'card mt' }, h('h2', {}, 'Import selesai: semakan jumlah'),
      h('p', {}, `${berjaya} rekod diimport. ${ralat.length} dilangkau.`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Tahun', 'Jumlah semasa semakan', 'Jumlah dalam sistem', 'Bil. guru', 'Sepadan'].map((x) => h('th', {}, x)))),
        h('tbody', {}, t.items.map((x) => h('tr', {}, h('td', { 'data-label': 'Tahun' }, x.tahun), h('td', { 'data-label': 'Semakan', class: 'num' }, rmText(per[x.tahun] || 0)),
          h('td', { 'data-label': 'Sistem', class: 'num' }, rmText(x.jumlah_sen)), h('td', { 'data-label': 'Guru', class: 'num' }, x.bil_guru),
          h('td', { 'data-label': 'Sepadan' }, (per[x.tahun] || 0) === x.jumlah_sen ? badge('Ya', 'success') : badge('Tidak', 'danger'))))))),
      h('p', { class: 'mt' }, h('a', { href: '#/jadual-yuran' }, 'Lihat Jadual Yuran'))));
  }

  const template = h('button', { class: 'btn btn-ghost btn-sm' }, 'Muat turun templat (CSV)');
  template.addEventListener('click', () => downloadCsv('templat-bayaran-lama.csv', [['No. IC', 'Tahun', 'Bulan', 'Jumlah (RM)', 'Tarikh Bayar', 'Kaedah', 'Rujukan', 'Status Bayaran'], ['800101045001', '2021', '', '60.00', '15/03/2021', 'Tunai', 'R123', 'Jelas'], ['800101045001', '2022', '', '30.00', '10/01/2022', 'Potongan elaun', '', 'Separa'], ['800101045001', '2023', '', '', '', '', '', 'Jelas']]));
  mount(main, h('h1', {}, 'Import Rekod Bayaran Lama'),
    h('section', { class: 'card' },
      h('p', {}, 'Lajur: No. IC, Tahun, Bulan (kosong = yuran setahun), Jumlah (RM) dan Tarikh Bayar (DD/MM/YYYY). Pilihan: Kaedah, Rujukan dan Status Bayaran.'),
      h('ul', { class: 'caption' }, h('li', {}, 'Status Jelas: tahun itu selesai. Jumlah boleh dikosongkan; sistem guna kadar tahun itu.'),
        h('li', {}, 'Status Separa: bayaran sebahagian. Jumlah wajib.'), h('li', {}, 'Status kosong: sistem tentukan sendiri. Jumlah kurang daripada kadar direkod sebagai sebahagian.'),
        h('li', {}, 'Tarikh kosong dibenarkan jika Status diisi. Ia direkod sebagai baki pembukaan dan tidak masuk kutipan mana-mana bulan.')),
      h('p', { class: 'caption' }, 'Pastikan jadual yuran tahun berkenaan sudah dijana di Kadar Yuran. Resit tidak dijana untuk rekod lama. Import tidak boleh dibuat asal, jadi semak dahulu.'),
      h('p', { class: 'caption' }, 'Tidak pasti apa yang sudah masuk? Pilih fail yang sama dan tekan Semak fail. Semakan tidak menyimpan apa-apa; bayaran yang sudah ada diasingkan daripada yang belum masuk.'),
      template, alert, h('div', { class: 'toolbar mt' }, input, semak)),
    result);
}

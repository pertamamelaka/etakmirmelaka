// S-08 Import Guru (F-04): Excel/CSV -> semak (dry run) -> import ikut kelompok 100 baris.
import { h, mount, alertBox, busy, toast, badge, fmtDate, downloadCsv } from '../ui.js';
import { api } from '../api.js';
import { loadXlsx } from '../files.js';

const CHUNK = 100;

/** IC dari sel Excel: nombor kehilangan sifar di depan (cth lahir 2000-an), pad semula ke 12 digit. */
export function cellIc(v) {
  if (typeof v === 'number') {
    const s = String(Math.round(v));
    // Hanya pulihkan sifar hadapan bagi IC lahir 2000-2009 (9-11 digit); nombor lain dibiar supaya ditolak.
    return s.length >= 9 && s.length <= 11 ? s.padStart(12, '0') : s;
  }
  return String(v ?? '').replace(/[\s-]/g, '');
}

function findCol(header, names) {
  const norm = header.map((x) => String(x ?? '').trim().toLowerCase().replace(/[^a-z]/g, ''));
  for (const n of names) { const i = norm.indexOf(n); if (i >= 0) return i; }
  return -1;
}

/** Baca fail -> [{baris, nama, ic, daerah}] ; baris = nombor baris dalam Excel. */
export async function parseSheet(file, cols) {
  await loadXlsx();
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const wajib = cols.filter((c) => !c.optional);
  // Templat ada beberapa helaian (Panduan, Ahli, Bayaran...): guna helaian pertama yang ada semua lajur wajib.
  let rows = []; let hi = -1;
  for (const nama of wb.SheetNames) {
    rows = window.XLSX.utils.sheet_to_json(wb.Sheets[nama], { header: 1, raw: true, blankrows: true, defval: '' });
    hi = rows.findIndex((r) => wajib.every((c) => findCol(r, c.names) >= 0));
    if (hi >= 0) break;
  }
  if (hi < 0) throw new Error(`Lajur wajib tidak dijumpai. Pastikan baris tajuk mengandungi: ${wajib.map((c) => c.label).join(', ')}.`);
  const idx = cols.map((c) => findCol(rows[hi], c.names));
  const out = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((x) => String(x).trim() === '')) continue;
    const o = { baris: i + 1 };
    cols.forEach((c, j) => { o[c.key] = c.conv ? c.conv(r[idx[j]]) : String(r[idx[j]] ?? '').trim(); });
    out.push(o);
  }
  return out;
}

const COLS = [
  { key: 'nama', label: 'Nama', names: ['nama', 'namapenuh', 'namaguru'] },
  { key: 'ic', label: 'No. IC', names: ['noic', 'ic', 'nokp', 'nokadpengenalan', 'nombokp'], conv: cellIc },
  { key: 'daerah', label: 'Daerah', names: ['daerah'] },
  { key: 'emel', label: 'Emel (pilihan)', names: ['emel', 'email', 'emailguru', 'alamatemel'], optional: true },
  { key: 'telefon', label: 'Telefon', names: ['telefon', 'notelefon', 'notel', 'nohp'], optional: true },
  { key: 'alamat', label: 'Alamat', names: ['alamat', 'alamatrumah'], optional: true },
  { key: 'status', label: 'Status', names: ['status', 'statusahli'], optional: true },
  { key: 'tahun_mula', label: 'Tahun Mula', names: ['tahunmula'], optional: true },
  { key: 'tahun_tamat', label: 'Tahun Tamat', names: ['tahuntamat'], optional: true },
];

export async function renderImportGuru(main) {
  const alert = alertBox();
  const input = h('input', { type: 'file', class: 'input', accept: '.xlsx,.xls,.csv', 'aria-label': 'Pilih fail Excel atau CSV' });
  const semak = h('button', { class: 'btn btn-primary', disabled: true }, 'Semak fail');
  const result = h('div');
  const history = h('div', { class: 'mt' });
  let rows = [];
  let fileName = '';

  input.addEventListener('change', () => { semak.disabled = !input.files[0]; result.replaceChildren(); alert.show(''); });

  semak.addEventListener('click', () => busy(semak, async () => {
    alert.show(''); result.replaceChildren();
    try {
      const f = input.files[0];
      fileName = f.name;
      rows = await parseSheet(f, COLS);
      if (!rows.length) throw new Error('Tiada baris data dalam fail.');
      if (rows.every((r) => !r.ic)) throw new Error('Lajur No. IC kosong. Isi nombor IC, simpan fail, kemudian cuba lagi.');
      if (rows.length > 5000) throw new Error('Terlalu banyak baris (maks 5000 setiap fail).');
      let sah = 0; const ralat = []; let pratonton = null;
      for (let i = 0; i < rows.length; i += CHUNK) {
        const d = await api('/members/import', { method: 'POST', body: { rows: rows.slice(i, i + CHUNK), dry_run: true } });
        sah += d.sah; ralat.push(...d.ralat); if (!pratonton) pratonton = d.pratonton;
      }
      // Pendua merentas kelompok (server menyemak dalam kelompok dan DB).
      const seen = new Map();
      for (const r of rows) { if (seen.has(r.ic) && /^\d{12}$/.test(r.ic)) { ralat.push({ baris: r.baris, nama: r.nama, ic: '******-**-' + r.ic.slice(-4), ralat: `IC pendua dalam fail (baris ${seen.get(r.ic)})` }); sah--; } else seen.set(r.ic, r.baris); }
      showPreview(sah, ralat, pratonton);
    } catch (e) { alert.show(e.message); }
  }));

  function errTable(ralat) {
    return h('div', { class: 'table-wrap mt' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Baris', 'Nama', 'IC', 'Ralat'].map((x) => h('th', {}, x)))),
      h('tbody', {}, ralat.slice(0, 200).map((r) => h('tr', {}, h('td', { 'data-label': 'Baris', class: 'num' }, r.baris), h('td', { 'data-label': 'Nama' }, r.nama || '-'), h('td', { 'data-label': 'IC', class: 'num' }, r.ic || '-'), h('td', { 'data-label': 'Ralat' }, r.ralat))))));
  }
  const errCsv = (ralat) => h('button', { class: 'btn btn-secondary btn-sm', onclick: () => downloadCsv('ralat-import-guru.csv', [['Baris', 'Nama', 'IC', 'Ralat'], ...ralat.map((r) => [r.baris, r.nama, r.ic, r.ralat])]) }, 'Muat turun senarai ralat (CSV)');

  function showPreview(sah, ralat, pratonton) {
    const go = h('button', { class: 'btn btn-primary btn-main', disabled: sah <= 0 }, `Import ${sah} guru`);
    go.addEventListener('click', () => busy(go, () => doImport(go)));
    result.replaceChildren(h('section', { class: 'card mt' },
      h('h2', {}, 'Keputusan semakan'),
      h('p', {}, `${rows.length} baris dibaca: `, badge(`${sah} sah`, 'success'), ' ', ralat.length ? badge(`${ralat.length} ralat`, 'danger') : null),
      h('p', { class: 'caption' }, 'Baris yang ada ralat akan dilangkau. Betulkan dalam Excel dan import semula kemudian (rekod yang sudah wujud tidak akan diduakan).'),
      pratonton && pratonton.length ? h('details', {}, h('summary', {}, 'Pratonton 20 baris pertama'),
        h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Baris', 'Nama', 'IC', 'OK'].map((x) => h('th', {}, x)))),
          h('tbody', {}, pratonton.map((p) => h('tr', {}, h('td', { 'data-label': 'Baris' }, p.baris), h('td', { 'data-label': 'Nama' }, p.nama), h('td', { 'data-label': 'IC', class: 'num' }, p.ic), h('td', { 'data-label': 'OK' }, p.ok ? badge('Ya', 'success') : badge('Tidak', 'danger')))))))) : null,
      ralat.length ? [errCsv(ralat), errTable(ralat)] : null,
      h('div', { class: 'actions mt' }, go)));
  }

  async function doImport(btn) {
    let batch_id = null; let berjaya = 0; const ralat = [];
    const prog = h('progress', { max: rows.length, value: 0, class: 'progress' });
    result.prepend(prog);
    for (let i = 0; i < rows.length; i += CHUNK) {
      const last = i + CHUNK >= rows.length;
      const d = await api('/members/import', { method: 'POST', body: { rows: rows.slice(i, i + CHUNK), batch_id, nama_fail: fileName, selesai: last } });
      batch_id = d.batch_id; berjaya += d.berjaya; ralat.push(...d.ralat);
      prog.value = Math.min(rows.length, i + CHUNK);
    }
    toast(`${berjaya} guru diimport.`);
    btn.remove();
    result.replaceChildren(h('section', { class: 'card mt' }, h('h2', {}, 'Import selesai'),
      h('p', {}, `${berjaya} guru ditambah. ${ralat.length} baris dilangkau.`),
      h('p', {}, h('a', { href: '#/guru' }, 'Lihat senarai guru'), ' · ', h('a', { href: '#/pengguna' }, 'Jana kod aktivasi')),
      h('div', { class: 'alert alert-info' }, 'Langkah seterusnya: minta Admin tekan Jana semula bagi setiap tahun di Kadar Yuran supaya ahli baharu mendapat jadual yuran.'),
      ralat.length ? [errCsv(ralat), errTable(ralat)] : null));
    loadHistory();
  }

  async function loadHistory() {
    try {
      const d = await api('/import-batches?jenis=guru');
      history.replaceChildren(h('h2', {}, 'Sejarah import'), d.items.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, ['Masa', 'Fail', 'Baris', 'Berjaya', 'Ralat', 'Oleh'].map((x) => h('th', {}, x)))),
        h('tbody', {}, d.items.map((b) => h('tr', {}, h('td', { 'data-label': 'Masa' }, fmtDate(b.masa, true)), h('td', { 'data-label': 'Fail' }, b.nama_fail || '-'),
          h('td', { 'data-label': 'Baris', class: 'num' }, b.bil_baris), h('td', { 'data-label': 'Berjaya', class: 'num' }, b.bil_berjaya), h('td', { 'data-label': 'Ralat', class: 'num' }, b.bil_ralat), h('td', { 'data-label': 'Oleh' }, b.oleh || '-')))))) : h('p', { class: 'muted' }, 'Belum ada import.'));
    } catch { history.replaceChildren(); }
  }

  const template = h('button', { class: 'btn btn-ghost btn-sm' }, 'Muat turun templat (CSV)');
  template.addEventListener('click', () => downloadCsv('templat-guru.csv', [['Nama', 'No. IC', 'Daerah', 'Telefon', 'Emel', 'Status', 'Tahun Mula', 'Tahun Tamat'], ['AHMAD BIN ALI', '800101045001', 'Melaka Tengah', '0123456789', 'ahmad@contoh.my', 'Aktif', '2020', '']]));

  mount(main,
    h('h1', {}, 'Import Guru'),
    h('section', { class: 'card' },
      h('p', {}, 'Fail Excel (.xlsx) atau CSV dengan lajur ', h('strong', {}, 'Nama'), ', ', h('strong', {}, 'No. IC'), ' dan ', h('strong', {}, 'Daerah'), ' (Melaka Tengah, Alor Gajah, Jasin). Lajur ', h('strong', {}, 'Emel'), ' pilihan tetapi disyorkan: guru yang ada emel boleh dijemput dan menetapkan semula kata laluan sendiri.'),
      h('p', { class: 'caption' }, 'Langkah 1: semak (tiada data disimpan). Langkah 2: import. Lajur pilihan lain: Telefon, Alamat (dengan poskod), Status (Aktif, Berhenti, Pencen, Meninggal Dunia), Tahun Mula dan Tahun Tamat. Tahun Tamat wajib bagi ahli yang tidak aktif; tunggakan mereka sehingga tahun itu kekal dalam rekod.'),
      template, alert,
      h('div', { class: 'toolbar mt' }, input, semak)),
    result, history);
  loadHistory();
}

// S-18 Import Rekod Bayaran Lama (admin). Semak -> import kelompok 50 baris -> semak jumlah per tahun.
import { h, mount, alertBox, busy, toast, badge, fmtDate, downloadCsv } from '../ui.js';
import { api } from '../api.js';
import { parseSheet, cellIc } from './import-guru.js';
import { rmText } from './kadar-yuran.js';

const CHUNK = 50;
const raw = (v) => v;
const COLS = [
  { key: 'ic', label: 'No. IC', names: ['noic', 'ic', 'nokp'], conv: cellIc },
  { key: 'tahun', label: 'Tahun', names: ['tahun'], conv: raw },
  { key: 'bulan', label: 'Bulan', names: ['bulan'], conv: raw },
  { key: 'jumlah', label: 'Jumlah (RM)', names: ['jumlahrm', 'jumlah', 'amaun', 'amaunrm'], conv: raw },
  { key: 'tarikh_bayar', label: 'Tarikh Bayar', names: ['tarikhbayar', 'tarikh'], conv: raw },
];
const OPTIONAL = [
  { key: 'kaedah', names: ['kaedah', 'carabayar'] },
  { key: 'rujukan', names: ['rujukan', 'noresit', 'resit'] },
];

const toSenClient = (v) => { if (typeof v === 'number') return Math.round(v * 100); const s = String(v ?? '').replace(/rm/i, '').replace(/[,\s]/g, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : 0; };

export async function renderImportBayaran(main) {
  const alert = alertBox();
  const input = h('input', { type: 'file', class: 'input', accept: '.xlsx,.xls,.csv', 'aria-label': 'Pilih fail rekod bayaran' });
  const semak = h('button', { class: 'btn btn-primary', disabled: true }, 'Semak fail');
  const result = h('div');
  let rows = []; let fileName = '';
  input.addEventListener('change', () => { semak.disabled = !input.files[0]; result.replaceChildren(); alert.show(''); });

  semak.addEventListener('click', () => busy(semak, async () => {
    alert.show(''); result.replaceChildren();
    try {
      const f = input.files[0]; fileName = f.name;
      rows = await parseSheet(f, COLS);
      // Lajur pilihan (kaedah, rujukan) dibaca berasingan.
      const extra = await parseSheet(f, [COLS[0], ...OPTIONAL.map((o) => ({ ...o, label: o.key }))]).catch(() => null);
      if (extra) rows.forEach((r, i) => { r.kaedah = extra[i]?.kaedah || ''; r.rujukan = extra[i]?.rujukan || ''; });
      if (!rows.length) throw new Error('Tiada baris data.');
      if (rows.length > 20000) throw new Error('Terlalu banyak baris (maks 20000).');
      const local = localDupes(rows);
      let sah = 0, jumlah = 0; const ralat = [...local]; const amaran = [];
      const bad = new Set(local.map((x) => x.baris));
      const send = rows.filter((r) => !bad.has(r.baris));
      for (let i = 0; i < send.length; i += CHUNK) {
        const d = await api('/payments/import', { method: 'POST', body: { rows: send.slice(i, i + CHUNK), dry_run: true } });
        sah += d.sah; jumlah += d.jumlah_sah_sen; ralat.push(...d.ralat); amaran.push(...d.amaran);
      }
      ralat.sort((a, b) => a.baris - b.baris);
      show(sah, jumlah, ralat, amaran, send.filter((r) => !ralat.some((e) => e.baris === r.baris)));
    } catch (e) { alert.show(e.message); }
  }));

  function localDupes(list) {
    const month = new Map(), annual = new Map(), anyMonth = new Map(); const out = [];
    for (const r of list) {
      const b = String(r.bulan ?? '').trim();
      const y = `${r.ic}|${r.tahun}`;
      const conflict = b === '' ? annual.get(y) || anyMonth.get(y) : month.get(`${y}|${Number(b)}`) || annual.get(y);
      if (conflict) { out.push({ baris: r.baris, ic: '******-**-' + String(r.ic).slice(-4), ralat: `Bertindih dengan baris ${conflict}` }); continue; }
      if (b === '') annual.set(y, r.baris); else { month.set(`${y}|${Number(b)}`, r.baris); if (!anyMonth.has(y)) anyMonth.set(y, r.baris); }
    }
    return out;
  }
  const errCsv = (ralat) => h('button', { class: 'btn btn-secondary btn-sm', onclick: () => downloadCsv('ralat-import-bayaran.csv', [['Baris', 'IC', 'Ralat'], ...ralat.map((r) => [r.baris, r.ic, r.ralat])]) }, 'Muat turun senarai ralat (CSV)');

  function show(sah, jumlah, ralat, amaran, good) {
    const ack = h('input', { type: 'checkbox', id: 'ack' });
    const go = h('button', { class: 'btn btn-primary btn-main', disabled: sah === 0 || ralat.length > 0 }, `Import ${sah} rekod (${rmText(jumlah)})`);
    ack.addEventListener('change', () => { go.disabled = sah === 0 || (ralat.length > 0 && !ack.checked); });
    go.addEventListener('click', () => busy(go, () => doImport(good)));
    mount(result, h('section', { class: 'card mt' }, h('h2', {}, 'Keputusan semakan'),
      h('p', {}, `${rows.length} baris: `, badge(`${sah} sah`, 'success'), ' ', ralat.length ? badge(`${ralat.length} ralat`, 'danger') : null, ' ', amaran.length ? badge(`${amaran.length} amaran`, 'warning') : null, ` · jumlah sah ${rmText(jumlah)}`),
      ralat.length ? [errCsv(ralat), h('div', { class: 'table-wrap mt' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Baris', 'IC', 'Ralat'].map((x) => h('th', {}, x)))),
        h('tbody', {}, ralat.slice(0, 200).map((r) => h('tr', {}, h('td', { 'data-label': 'Baris' }, r.baris), h('td', { 'data-label': 'IC' }, r.ic), h('td', { 'data-label': 'Ralat' }, r.ralat))))))] : null,
      amaran.length ? h('details', { class: 'mt' }, h('summary', {}, `${amaran.length} amaran (jumlah tidak sama dengan kadar; tetap diimport ikut fail)`), h('ul', {}, amaran.slice(0, 100).map((a) => h('li', {}, `Baris ${a.baris}: ${a.amaran}`)))) : null,
      ralat.length ? h('label', { class: 'mt', for: 'ack', style: 'display:flex;gap:8px;align-items:center' }, ack, `Saya faham ${ralat.length} baris ralat akan dilangkau. Import baris sah sahaja.`) : null,
      h('div', { class: 'actions' }, go)));
  }

  async function doImport(good) {
    let batch_id = null; let berjaya = 0; const ralat = [];
    const fileTotals = {};
    const prog = h('progress', { max: good.length, value: 0, class: 'progress' });
    result.prepend(prog);
    for (let i = 0; i < good.length; i += CHUNK) {
      const chunk = good.slice(i, i + CHUNK);
      const d = await api('/payments/import', { method: 'POST', body: { rows: chunk, batch_id, nama_fail: fileName, selesai: i + CHUNK >= good.length } });
      batch_id = d.batch_id; berjaya += d.berjaya; ralat.push(...d.ralat);
      const badRows = new Set(d.ralat.map((x) => x.baris));
      for (const r of chunk) if (!badRows.has(r.baris)) { const y = Number(r.tahun); fileTotals[y] = (fileTotals[y] || 0) + toSenClient(r.jumlah); }
      prog.value = Math.min(good.length, i + CHUNK);
    }
    const t = await api('/payments/import-totals?batch_id=' + encodeURIComponent(batch_id));
    toast(`${berjaya} rekod diimport.`);
    result.replaceChildren(h('section', { class: 'card mt' }, h('h2', {}, 'Import selesai: semakan jumlah'),
      h('p', {}, `${berjaya} rekod diimport. ${ralat.length} dilangkau.`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Tahun', 'Jumlah dalam fail', 'Jumlah dalam sistem', 'Bil. guru', 'Sepadan'].map((x) => h('th', {}, x)))),
        h('tbody', {}, t.items.map((x) => h('tr', {}, h('td', { 'data-label': 'Tahun' }, x.tahun), h('td', { 'data-label': 'Fail', class: 'num' }, rmText(fileTotals[x.tahun] || 0)),
          h('td', { 'data-label': 'Sistem', class: 'num' }, rmText(x.jumlah_sen)), h('td', { 'data-label': 'Guru', class: 'num' }, x.bil_guru),
          h('td', { 'data-label': 'Sepadan' }, (fileTotals[x.tahun] || 0) === x.jumlah_sen ? badge('Ya', 'success') : badge('Tidak', 'danger'))))))),
      h('p', { class: 'mt' }, h('a', { href: '#/jadual-yuran' }, 'Lihat Jadual Yuran'))));
  }

  const template = h('button', { class: 'btn btn-ghost btn-sm' }, 'Muat turun templat (CSV)');
  template.addEventListener('click', () => downloadCsv('templat-bayaran-lama.csv', [['No. IC', 'Tahun', 'Bulan', 'Jumlah (RM)', 'Tarikh Bayar', 'Kaedah', 'Rujukan'], ['800101045001', '2021', '', '60.00', '15/03/2021', 'Tunai', 'R123'], ['800101045001', '2022', '1', '5.00', '10/01/2022', 'Online', '']]));
  mount(main, h('h1', {}, 'Import Rekod Bayaran Lama'),
    h('section', { class: 'card' },
      h('p', {}, 'Lajur: No. IC, Tahun, Bulan (kosong = bayaran tahunan), Jumlah (RM), Tarikh Bayar (DD/MM/YYYY), Kaedah dan Rujukan (pilihan).'),
      h('p', { class: 'caption' }, 'Pastikan jadual yuran tahun berkenaan sudah dijana di Kadar Yuran. Rekod import ditanda Dibayar dengan kaedah Import. Resit tidak dijana untuk rekod lama.'),
      template, alert, h('div', { class: 'toolbar mt' }, input, semak)),
    result);
}

// S-25 Laporan & Export: pilih laporan, tapis, pratonton, eksport Excel (SheetJS) dan PDF (jsPDF).
import { h, mount, alertBox, busy, toast, fmtDate } from '../ui.js';
import { api } from '../api.js';
import { loadXlsx, loadPdf } from '../files.js';
import { getDaerah } from './guru.js';
import { waButton } from './wa.js';

const PREVIEW = 200;
const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const thisYear = () => Number(today().slice(0, 4));
const rmFmt = (v) => (v == null ? '' : Number(v).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const cellText = (v, jenis) => (v == null ? '' : jenis === 'rm' ? rmFmt(v) : jenis === 'tarikh' ? (v ? fmtDate(v) : '') : String(v));
/** Neutralkan formula (CSV/Excel injection): sel teks bermula = + - @ diberi awalan '. */
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);

function sel(label, id, opts, val = '') {
  const s = h('select', { class: 'input', id }, opts.map(([v, t]) => h('option', { value: v, selected: String(v) === String(val) }, t)));
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), s), get: () => s.value };
}
function inp(label, id, type, val = '') {
  const i = h('input', { class: 'input', id, type, value: val });
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), i), get: () => i.value };
}
const years = () => Array.from({ length: thisYear() - 2019 + 1 }, (_, i) => 2020 + i).reverse();

async function filtersFor(jenis, q) {
  const daerah = (await getDaerah()).map((d) => [d.id, d.nama]);
  const f = {};
  if (jenis === 'guru') {
    f.daerah = sel('Daerah', 'r-daerah', [['', 'Semua daerah'], ...daerah], q.get('daerah'));
    f.status = sel('Status', 'r-status', [['', 'Semua'], ...['Aktif', 'Berhenti', 'Pencen', 'Meninggal Dunia'].map((x) => [x, x])], q.get('status'));
  }
  if (jenis === 'tunggakan') {
    f.tahun = sel('Tahun', 'r-tahun', [['', 'Semua tahun (sehingga kini)'], ...years().map((y) => [y, y])], q.get('tahun'));
    f.daerah = sel('Daerah', 'r-daerah', [['', 'Semua daerah'], ...daerah], q.get('daerah'));
  }
  if (jenis === 'tahunan') f.daerah = sel('Daerah', 'r-daerah', [['', 'Semua daerah'], ...daerah], q.get('daerah'));
  if (['kutipan', 'resit', 'belanja'].includes(jenis)) {
    f.dari = inp('Dari', 'r-dari', 'date', q.get('dari') || `${thisYear()}-01-01`);
    f.hingga = inp('Hingga', 'r-hingga', 'date', q.get('hingga') || today());
    if (jenis === 'kutipan') f.kaedah = sel('Kaedah', 'r-kaedah', [['', 'Semua kaedah'], ['Bayarcash', 'Online (Bayarcash)'], ['Manual', 'Slip (Manual)'], ['Import', 'Import rekod lama']], q.get('kaedah'));
  }
  if (jenis === 'tuntutan' || jenis === 'aduan') {
    f.tahun = sel('Tahun', 'r-tahun', years().map((y) => [y, y]), q.get('tahun') || thisYear());
    const st = jenis === 'tuntutan' ? ['Dihantar', 'Disemak', 'Disahkan', 'Diluluskan', 'Ditolak', 'Dibayar'] : ['Baharu', 'Dalam Semakan', 'Selesai'];
    f.status = sel('Status', 'r-status', [['', 'Semua status'], ...st.map((x) => [x, x])], q.get('status'));
  }
  if (jenis === 'penyata') {
    let chosen = q.get('member_id') || '';
    const label = h('div', { class: 'caption' }, chosen ? 'Guru dipilih.' : 'Belum pilih guru.');
    const s = h('input', { class: 'input', type: 'search', id: 'r-guru', placeholder: 'Taip nama atau IC (min 3 aksara)' });
    const list = h('div', { class: 'pick-list' });
    let t;
    s.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => {
      if (s.value.trim().length < 3) return list.replaceChildren();
      const d = await api('/members?q=' + encodeURIComponent(s.value.trim()));
      list.replaceChildren(...d.items.slice(0, 8).map((m) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { chosen = m.id; label.textContent = `Dipilih: ${m.nama} (${m.daerah})`; list.replaceChildren(); s.value = ''; } }, `${m.nama} · ${m.daerah}`)));
    }, 300); });
    f.member_id = { el: h('div', { class: 'field' }, h('label', { for: 'r-guru' }, 'Guru'), s, list, label), get: () => chosen };
  }
  return f;
}

export async function renderLaporan(main, ctx) {
  const q = new URLSearchParams((location.hash.split('?')[1]) || '');
  const senarai = (await api('/reports')).items;
  let jenis = senarai.some((x) => x.kunci === q.get('jenis')) ? q.get('jenis') : senarai[0].kunci;
  const alert = alertBox();
  const pilih = h('select', { class: 'input', id: 'r-jenis' }, senarai.map((x) => h('option', { value: x.kunci, selected: x.kunci === jenis }, x.nama)));
  const fbox = h('div', { class: 'filter-grid' });
  const out = h('div');
  let filters = {}; let data = null;
  const jana = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Jana laporan');
  const bXls = h('button', { class: 'btn btn-secondary', type: 'button', disabled: true }, 'Excel');
  const bPdf = h('button', { class: 'btn btn-secondary', type: 'button', disabled: true }, 'PDF');
  async function setJenis(j, qq) { jenis = j; filters = await filtersFor(j, qq); fbox.replaceChildren(...Object.values(filters).map((f) => f.el)); out.replaceChildren(); data = null; bXls.disabled = bPdf.disabled = true; }
  const params = (extra = {}) => { const p = new URLSearchParams(); for (const [k, f] of Object.entries(filters)) if (f.get()) p.set(k, f.get()); for (const [k, v] of Object.entries(extra)) p.set(k, v); return p; };
  async function run(eksport) {
    alert.show('');
    const d = await api(`/reports/${jenis}?` + params(eksport ? { eksport } : {}));
    return d;
  }
  async function generate() {
    try {
      data = await run();
      history.replaceState(null, '', '#/laporan?' + params({ jenis }));
      show(data);
      bXls.disabled = bPdf.disabled = false;
    } catch (e) { alert.show(e.message); }
  }
  function show(d) {
    const wa = jenis === 'tunggakan' && ['admin', 'bendahari'].includes(ctx.state.user.role) && ctx.config.whatsapp !== false;
    const cols = d.kolum.filter((k) => d.baris.length === 0 || d.baris[0][k[0]] !== undefined);
    out.replaceChildren(
      h('section', { class: 'card mt' }, h('h2', {}, d.tajuk), d.subtajuk ? h('p', { class: 'caption' }, d.subtajuk) : null,
        h('div', { class: 'cards' }, d.ringkasan.map(([l, v, j]) => h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, l), h('div', { class: 'stat-value num' }, j === 'rm' ? 'RM' + rmFmt(v) : String(v)))))),
      h('div', { class: 'table-wrap mt' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, cols.map((k) => h('th', { class: k[2] === 'rm' ? 'num' : null }, k[1])), wa ? h('th', {}, 'Peringatan') : null)),
        h('tbody', {}, d.baris.length ? d.baris.slice(0, PREVIEW).map((b) => h('tr', {}, cols.map((k) => h('td', { 'data-label': k[1], class: k[2] === 'rm' ? 'num' : null }, cellText(b[k[0]], k[2]))),
          wa ? h('td', { 'data-label': 'Peringatan' }, waButton(b)) : null))
          : h('tr', {}, h('td', { colspan: cols.length, class: 'muted' }, 'Tiada rekod.'))))),
      d.baris.length > PREVIEW ? h('p', { class: 'caption' }, `Pratonton ${PREVIEW} daripada ${d.baris.length} baris. Eksport untuk senarai penuh.`) : null);
  }
  bXls.addEventListener('click', () => busy(bXls, async () => {
    try { const d = await run('xlsx'); await exportXlsx(d); } catch (e) { toast(e.message, 'error'); }
  }));
  bPdf.addEventListener('click', () => busy(bPdf, async () => {
    try { const d = await run('pdf'); await exportPdf(d); } catch (e) { toast(e.message, 'error'); }
  }));
  pilih.addEventListener('change', () => setJenis(pilih.value, new URLSearchParams()));
  const form = h('form', { class: 'card' }, alert, h('div', { class: 'field' }, h('label', { for: 'r-jenis' }, 'Laporan'), pilih), fbox, h('div', { class: 'actions' }, jana, bXls, bPdf));
  form.addEventListener('submit', (e) => { e.preventDefault(); busy(jana, generate); });
  mount(main, h('h1', {}, 'Laporan'), h('p', { class: 'caption' }, 'Laporan mengandungi data peribadi. Setiap jana dan eksport direkod dalam audit log. Simpan fail di tempat selamat.'), form, out);
  await setJenis(jenis, q);
  if (q.get('jenis')) generate();
}

function fname(d, ext) {
  return `${d.jenis}_${d.dijana_pada.slice(0, 10)}.${ext}`;
}
const cols = (d) => d.kolum.filter((k) => d.baris.length === 0 || d.baris[0][k[0]] !== undefined);
const dijana = (d) => new Date(d.dijana_pada).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour12: false }).replace(',', '');

async function exportXlsx(d) {
  await loadXlsx();
  const X = window.XLSX;
  const k = cols(d);
  const aoa = [[safe(d.persatuan.nama_persatuan || '')], [safe(d.tajuk)], [safe(d.subtajuk || '')], [`Dijana: ${dijana(d)}`], [],
    k.map((c) => c[1]),
    ...d.baris.map((b) => k.map((c) => { const v = b[c[0]]; return c[2] === 'tarikh' ? (v ? fmtDate(v) : '') : c[2] === 'rm' || c[2] === 'bil' ? v : safe(v == null ? '' : String(v)); })),
    [], ...d.ringkasan.map(([l, v]) => [safe(l), v])];
  const ws = X.utils.aoa_to_sheet(aoa);
  const rmIdx = k.map((c, i) => (c[2] === 'rm' ? i : -1)).filter((i) => i >= 0);
  for (let r = 6; r < 6 + d.baris.length; r++) for (const c of rmIdx) { const cell = ws[X.utils.encode_cell({ r, c })]; if (cell && typeof cell.v === 'number') cell.z = '#,##0.00'; }
  ws['!cols'] = k.map((c) => ({ wch: Math.min(40, Math.max(c[1].length + 2, ...d.baris.slice(0, 200).map((b) => String(b[c[0]] ?? '').length + 1))) }));
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, d.tajuk.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  X.writeFile(wb, fname(d, 'xlsx'));
}

async function exportPdf(d) {
  const jsPDF = await loadPdf();
  const k = cols(d);
  const doc = new jsPDF({ orientation: k.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(d.persatuan.nama_persatuan || '', W / 2, 14, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  if (d.persatuan.no_pendaftaran) doc.text(`No. pendaftaran: ${d.persatuan.no_pendaftaran}`, W / 2, 19, { align: 'center' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(d.tajuk, 14, 28);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text([d.subtajuk || '', `Dijana: ${dijana(d)}`].filter(Boolean), 14, 33);
  doc.autoTable({
    startY: 42, head: [k.map((c) => c[1])], body: d.baris.map((b) => k.map((c) => cellText(b[c[0]], c[2]))),
    styles: { fontSize: 8, cellPadding: 1.5 }, headStyles: { fillColor: [27, 94, 69] },
    columnStyles: Object.fromEntries(k.map((c, i) => [i, c[2] === 'rm' || c[2] === 'bil' ? { halign: 'right' } : {}])),
    didDrawPage: () => { const p = doc.internal.getNumberOfPages(); doc.setFontSize(8); doc.text(`Halaman ${p}`, W - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' }); },
  });
  doc.autoTable({ startY: doc.lastAutoTable.finalY + 6, head: [['Ringkasan', '']], body: d.ringkasan.map(([l, v, j]) => [l, j === 'rm' ? 'RM' + rmFmt(v) : String(v)]),
    styles: { fontSize: 9 }, headStyles: { fillColor: [27, 94, 69] }, columnStyles: { 1: { halign: 'right' } }, tableWidth: 110 });
  doc.save(fname(d, 'pdf'));
}

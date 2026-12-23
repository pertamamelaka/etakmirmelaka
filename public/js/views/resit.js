// S-16 Resit: susun atur ikut contoh persatuan (kepala, keterangan, jumlah, transaksi). Paparan, cetak A4 dan PDF (jsPDF self-host).
import { h, mount, busy, toast } from '../ui.js';
import { api } from '../api.js';
import { loadPdf } from '../files.js';
import { BULAN } from './yuran.js';
import { caraText } from './bayaran.js';

const NAMA_LALAI = "Persatuan Guru Ta'amir Masjid & Madrasah Negeri Melaka (PERTAMA)";
const besar = (s) => String(s || '').toUpperCase();
const rm = (sen) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tarikh = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : '-');

/** [1,2,3,6] -> "JAN - MAC, JUN" */
function julatBulan(ms) {
  const kumpulan = [];
  for (const m of ms) { const k = kumpulan[kumpulan.length - 1]; if (k && k[1] === m - 1) k[1] = m; else kumpulan.push([m, m]); }
  return kumpulan.map(([a, b]) => (a === b ? BULAN[a - 1] : `${BULAN[a - 1]} - ${BULAN[b - 1]}`)).join(', ');
}

/** Satu baris bagi setiap tahun yuran; jumlah semua baris = jumlah resit. */
export function barisResit(r) {
  const by = new Map();
  for (const i of r.items) { const t = by.get(i.tahun) || { bulan: [], sen: 0 }; t.bulan.push(i.bulan); t.sen += i.jumlah_sen; by.set(i.tahun, t); }
  return [...by].map(([tahun, t]) => [besar(`Yuran keahlian ${tahun}${t.bulan.length === 12 ? '' : ` (${julatBulan(t.bulan)})`}${r.separa ? ' - bayaran sebahagian' : ''}`), rm(t.sen)]);
}

/** Pecahkan alamat (satu baris dalam Tetapan) kepada baris pendek pada tanda koma. */
function barisAlamat(alamat) {
  const out = [];
  for (const b of besar(alamat).split(/\s*[,\n]\s*/).filter(Boolean)) {
    const akhir = out[out.length - 1];
    if (akhir && (akhir + ', ' + b).length <= 34) out[out.length - 1] = akhir + ', ' + b; else out.push(b);
  }
  return out.map((b, i) => (i < out.length - 1 ? b + ',' : b));
}

function dataResit(r, ctx) {
  const ps = r.persatuan || {};
  const sistem = r.kaedah === 'Bayarcash';
  return {
    nama: besar(ps.nama_persatuan || NAMA_LALAI).replace(/ (?=MASJID |\()/g, '\n').split('\n'),
    pendaftaran: ps.no_pendaftaran ? `NO. PENDAFTARAN: ${besar(ps.no_pendaftaran)}` : '',
    alamat: barisAlamat(ps.alamat),
    baris: barisResit(r),
    ringkas: [
      `Cara Bayaran: ${sistem ? 'PEMBAYARAN ONLINE' : besar(caraText(r))}`,
      `Tarikh Bayaran: ${tarikh(r.tarikh_bayar)}`,
      `Dikeluarkan Oleh: ${sistem ? 'E-TAKMIR MELAKA' : besar(r.dikeluarkan_oleh || 'E-TAKMIR MELAKA')} (Cetakan Komputer)`,
      `Catatan: Kod Semakan = ${r.kod_semakan}`,
    ],
    nota: ps.nota_resit || 'Resit ini dijana oleh sistem dan tidak memerlukan tandatangan.',
    semak: ctx.config.semak_resit !== false ? `${location.origin}/#/semak-resit` : '',
  };
}

export async function renderResit(main, ctx, params = []) {
  const id = params[0];
  const r = (await api(`/payments/${id}/resit`)).resit;
  const d = dataResit(r, ctx);
  const garis = (els) => els.flatMap((x, i) => (i ? [h('br'), x] : [x]));
  const th = (t, kanan) => h('th', { scope: 'col', class: kanan ? 'kanan' : null }, t);
  const td = (t, kanan) => h('td', { class: kanan ? 'kanan' : null }, t);

  const box = h('section', { class: 'card receipt-box', id: 'resit' }, h('div', { class: 'resit' },
    h('div', { class: 'resit-atas' },
      h('img', { class: 'resit-logo', src: '/icons/logo-penuh.png', alt: 'Logo persatuan', width: 520, height: 545 }),
      h('div', { class: 'kanan' }, h('h2', { class: 'resit-tajuk' }, 'RESIT'),
        h('div', {}, `No. Resit: ${r.no_resit}`), h('div', {}, `Tarikh Resit: ${tarikh(r.tarikh_resit)}`))),
    h('div', { class: 'resit-pihak' },
      h('div', {}, h('strong', {}, garis(d.nama)), d.pendaftaran ? h('div', { class: 'resit-kecil' }, d.pendaftaran) : null, d.alamat.map((x) => h('div', {}, x))),
      h('div', { class: 'kanan resit-kepada' }, h('div', {}, 'Terima Daripada:'), h('div', {}, besar(r.nama)), h('div', { class: 'resit-kecil' }, `No. IC: ${r.ic_no}`), h('div', { class: 'resit-kecil' }, besar(r.daerah)))),
    h('table', { class: 'resit-jadual' }, h('thead', {}, h('tr', {}, th('Keterangan'), th('Jumlah (RM)', 1))),
      h('tbody', {}, d.baris.map(([k, j]) => h('tr', {}, td(k), td(j, 1))))),
    h('div', { class: 'kanan resit-jumlah' }, h('strong', {}, `JUMLAH BAYARAN DITERIMA: ${rm(r.jumlah_sen)}`), d.ringkas.map((x) => h('div', {}, x))),
    h('h3', {}, 'Transaksi'),
    h('table', { class: 'resit-jadual' }, h('thead', {}, h('tr', {}, th('No. Rujukan'), th('Tarikh', 1), th('Jumlah (RM)', 1))),
      h('tbody', {}, h('tr', {}, td(h('a', { href: `#/bayaran/${id}` }, r.rujukan)), td(tarikh(r.tarikh_bayar), 1), td(rm(r.jumlah_sen), 1)))),
    h('div', { class: 'resit-kaki' }, h('div', {}, d.nota), d.semak ? h('div', {}, `Semak kesahihan resit: ${d.semak}`) : null)));

  const print = h('button', { class: 'btn btn-secondary' }, 'Cetak');
  print.addEventListener('click', () => window.print());
  const pdf = h('button', { class: 'btn btn-primary' }, 'Muat turun PDF');
  pdf.addEventListener('click', () => busy(pdf, async () => {
    try { (await binaPdf(r, d)).save(`${r.no_resit}.pdf`); } catch (e) { toast(e.message, 'error'); }
  }));
  mount(main, h('a', { href: `#/bayaran/${id}`, class: 'back no-print' }, '‹ Butiran bayaran'), h('h1', { class: 'no-print' }, 'Resit'),
    h('div', { class: 'actions no-print', style: 'margin:0 0 16px' }, pdf, print), box);
}

async function binaPdf(r, d) {
  const JsPDF = await loadPdf();
  const doc = new JsPDF({ format: 'a4', unit: 'mm' });
  const L = 14; const R = 196; const pad = 1.4;
  const tulis = (t, x, y, { saiz = 11, tebal = false, kanan = false } = {}) => { doc.setFont('helvetica', tebal ? 'bold' : 'normal'); doc.setFontSize(saiz); doc.text(t, x, y, kanan ? { align: 'right' } : undefined); };
  doc.setTextColor(34);
  try { // logo (jika gagal dimuat, resit tetap dijana tanpa logo)
    const blob = await (await fetch('/icons/logo-penuh.png')).blob();
    const url = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(blob); });
    doc.addImage(url, 'PNG', L + 3, 11, 50, 52.4);
  } catch { /* tanpa logo */ }
  tulis('RESIT', R, 23, { saiz: 34, kanan: true });
  tulis(`No. Resit: ${r.no_resit}`, R, 31, { kanan: true });
  tulis(`Tarikh Resit: ${tarikh(r.tarikh_resit)}`, R, 37, { kanan: true });

  let y = 71; const yKepada = y + 4;
  for (const x of d.nama.flatMap((n) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); return doc.splitTextToSize(n, 100); })) { tulis(x, L + pad, y, { saiz: 12, tebal: true }); y += 5.2; }
  if (d.pendaftaran) { tulis(d.pendaftaran, L + pad, y, { saiz: 9 }); y += 5.4; }
  for (const x of d.alamat) { tulis(x, L + pad, y); y += 5.8; }
  let k = yKepada;
  tulis('Terima Daripada:', R - pad, k, { kanan: true }); k += 6;
  for (const x of doc.splitTextToSize(besar(r.nama), 72)) { tulis(x, R - pad, k, { kanan: true }); k += 5.6; }
  tulis(`No. IC: ${r.ic_no}`, R - pad, k, { saiz: 9, kanan: true }); k += 4.6;
  tulis(besar(r.daerah), R - pad, k, { saiz: 9, kanan: true }); k += 4.6;

  const jadual = (startY, head, body, columnStyles) => {
    doc.autoTable({ startY, margin: { left: L, right: 210 - R }, theme: 'plain', head: [head], body, columnStyles,
      styles: { font: 'helvetica', fontSize: 11, textColor: 34, cellPadding: { top: 2, bottom: 2, left: pad, right: pad }, lineColor: 215 },
      headStyles: { fillColor: 234, fontStyle: 'bold' }, bodyStyles: { lineWidth: { bottom: 0.2 } },
      didParseCell: (c) => { if (c.section === 'head' && c.column.index > 0) c.cell.styles.halign = 'right'; } });
    return doc.lastAutoTable.finalY;
  };
  y = jadual(Math.max(y, k) + 5, ['Keterangan', 'Jumlah (RM)'], d.baris, { 1: { halign: 'right', cellWidth: 40 } });
  if (y + 75 > 290) { doc.addPage(); y = 10; }
  y += 11; tulis(`JUMLAH BAYARAN DITERIMA: ${rm(r.jumlah_sen)}`, R - pad, y, { tebal: true, kanan: true });
  for (const x of d.ringkas) { y += 6; tulis(x, R - pad, y, { kanan: true }); }
  y += 13; tulis('Transaksi', L, y, { tebal: true });
  y = jadual(y + 3, ['No. Rujukan', 'Tarikh', 'Jumlah (RM)'], [[r.rujukan, tarikh(r.tarikh_bayar), rm(r.jumlah_sen)]], { 0: { textColor: [21, 101, 216] }, 1: { halign: 'right', cellWidth: 45 }, 2: { halign: 'right', cellWidth: 68 } });
  y += 9; doc.setTextColor(100); doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  for (const x of doc.splitTextToSize(d.nota, R - L)) { doc.text(x, L, y); y += 4.4; }
  if (d.semak) doc.textWithLink(`Semak kesahihan resit: ${d.semak}`, L, y, { url: `${d.semak}?kod=${r.kod_semakan}` });
  return doc;
}

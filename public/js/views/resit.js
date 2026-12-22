// S-16 Resit: paparan A5, cetak (window.print) dan PDF (jsPDF self-host).
import { h, mount, busy, toast, fmtDate } from '../ui.js';
import { api } from '../api.js';
import { loadPdf } from '../files.js';
import { rmText } from './kadar-yuran.js';
import { monthsText } from './bayaran.js';

export async function renderResit(main, ctx, params = []) {
  const id = params[0];
  const r = (await api(`/payments/${id}/resit`)).resit;
  const ps = r.persatuan || {};
  const rows = [
    ['No. resit', r.no_resit], ['Tarikh', fmtDate(r.tarikh_resit)], ['Diterima daripada', r.nama], ['No. IC', r.ic_no], ['Daerah', r.daerah],
    ['Bayaran untuk', `Yuran keahlian ${monthsText(r.items)}`], ['Kaedah', r.kaedah === 'Bayarcash' ? 'Online (FPX)' : r.kaedah === 'Manual' ? 'Pindahan / bank-in' : r.kaedah],
    ['Rujukan', r.rujukan], ['Tarikh bayar', fmtDate(r.tarikh_bayar)], ['Dikeluarkan oleh', r.dikeluarkan_oleh || '-'],
  ];
  const box = h('section', { class: 'card receipt-box', id: 'resit' },
    h('div', { class: 'receipt-head' }, h('div', { class: 'brand-badge sm' }, h('img', { class: 'brand-logo', src: '/icons/logo.png', alt: 'Logo persatuan', width: 36, height: 36 })),
      h('div', {}, h('strong', {}, ps.nama_persatuan || "Persatuan Guru Ta'amir Masjid & Madrasah Negeri Melaka (PERTAMA)"),
        ps.no_pendaftaran ? h('div', { class: 'caption' }, `No. Pendaftaran: ${ps.no_pendaftaran}`) : null,
        ps.alamat ? h('div', { class: 'caption' }, ps.alamat) : null)),
    h('h2', { class: 'receipt-title' }, 'RESIT RASMI'),
    h('dl', { class: 'dl' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    h('div', { class: 'receipt-total' }, h('span', {}, 'Jumlah'), h('strong', {}, rmText(r.jumlah_sen))),
    h('p', { class: 'caption' }, `Kod semakan: ${r.kod_semakan}`, ctx.config.semak_resit !== false ? ` · Semak di ${location.origin}/#/semak-resit` : ''),
    h('p', { class: 'caption' }, ps.nota_resit || 'Resit ini dijana oleh sistem dan tidak memerlukan tandatangan.'));

  const print = h('button', { class: 'btn btn-secondary' }, 'Cetak');
  print.addEventListener('click', () => window.print());
  const pdf = h('button', { class: 'btn btn-primary' }, 'Muat turun PDF');
  pdf.addEventListener('click', () => busy(pdf, async () => {
    try {
      const JsPDF = await loadPdf();
      const doc = new JsPDF({ format: 'a5', unit: 'mm' });
      let y = 16;
      try { // logo (jika gagal dimuat, resit tetap dijana tanpa logo)
        const blob = await (await fetch('/icons/logo-penuh.png')).blob();
        const url = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(blob); });
        doc.addImage(url, 'PNG', 61, 6, 26, 27.2); y = 39;
      } catch { /* tanpa logo */ }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
      doc.splitTextToSize(ps.nama_persatuan || "Persatuan Guru Ta'amir Masjid & Madrasah Negeri Melaka (PERTAMA)", 120).forEach((l) => { doc.text(l, 74, y, { align: 'center' }); y += 5; });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      if (ps.no_pendaftaran) { doc.text(`No. Pendaftaran: ${ps.no_pendaftaran}`, 74, y, { align: 'center' }); y += 4; }
      if (ps.alamat) { doc.splitTextToSize(ps.alamat, 120).forEach((l) => { doc.text(l, 74, y, { align: 'center' }); y += 4; }); }
      y += 3; doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('RESIT RASMI', 74, y, { align: 'center' }); y += 4;
      doc.autoTable({ startY: y, theme: 'plain', styles: { fontSize: 9, cellPadding: 1.5 }, columnStyles: { 0: { cellWidth: 38, textColor: 90 } },
        body: rows.map(([k, v]) => [k, String(v)]) });
      y = doc.lastAutoTable.finalY + 4;
      doc.setDrawColor(27, 94, 32); doc.line(12, y, 136, y); y += 7;
      doc.setFontSize(12); doc.text('Jumlah', 14, y); doc.text(rmText(r.jumlah_sen), 134, y, { align: 'right' }); y += 8;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      doc.text(`Kod semakan: ${r.kod_semakan}`, 14, y); y += 4;
      if (ctx.config.semak_resit !== false) { doc.text(`Semak kesahihan: ${location.origin}/#/semak-resit?kod=${r.kod_semakan}`, 14, y); y += 4; }
      doc.splitTextToSize(ps.nota_resit || 'Resit ini dijana oleh sistem.', 120).forEach((l) => { doc.text(l, 14, y); y += 4; });
      doc.save(`${r.no_resit}.pdf`);
    } catch (e) { toast(e.message, 'error'); }
  }));
  mount(main, h('a', { href: `#/bayaran/${id}`, class: 'back no-print' }, '‹ Butiran bayaran'), h('h1', { class: 'no-print' }, 'Resit'),
    h('div', { class: 'actions no-print', style: 'margin:0 0 16px' }, pdf, print), box);
}

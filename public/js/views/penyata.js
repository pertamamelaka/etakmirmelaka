// Penyata Kewangan: ahli melihat penyata yang diterbitkan; pengurusan melihat draf; Bendahari menerbitkan. PDF dan Excel dijana dalam pelayar.
import { h, mount, alertBox, busy, toast, fmtDate, modal, field } from '../ui.js';
import { api } from '../api.js';
import { loadPdf, loadXlsx } from '../files.js';
import { BULAN, barisBulan, ringkasan, julat, TANDATANGAN } from '../penyata-excel.js';
import { rmText } from './kadar-yuran.js';

/** Ganti isi elemen (mount hanya menambah). */
const ganti = (el, ...isi) => { el.replaceChildren(); mount(el, ...isi); };
const wang = (n) => (typeof n === 'number' ? n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n);
const tanda = (sen) => (sen < 0 ? '-' + rmText(-sen) : rmText(sen));

export async function renderPenyata(main, ctx) {
  const alert = alertBox(); const isi = h('div'); const d = await api('/penyata');
  const Y = new Date(Date.now() + 8 * 3600e3).getUTCFullYear();
  const muatSemula = () => { main.replaceChildren(); return renderPenyata(main, ctx); };
  let mod = d.items.length || !d.boleh_draf ? 'terbit' : 'draf'; let tahun = null; let pilih = 'tahun';

  const tab = d.boleh_draf ? h('div', { class: 'chip-row' }) : null;
  const lukisTab = () => tab && tab.replaceChildren(...[['terbit', 'Diterbitkan'], ['draf', 'Draf semasa']].map(([k, t]) => h('button', { class: 'chip-btn' + (mod === k ? ' active' : ''), 'aria-pressed': String(mod === k), onclick: () => { mod = k; tahun = null; pilih = 'tahun'; lukis(); } }, t)));

  async function lukis() {
    lukisTab(); alert.show('');
    if (mod === 'terbit') {
      const p = d.items.find((x) => x.tahun === tahun) || d.items[0];
      if (!p) return isi.replaceChildren(h('p', { class: 'muted' }, 'Belum ada penyata diterbitkan.'));
      const thn = d.items.length > 1 ? h('select', { class: 'input', 'aria-label': 'Tahun', onchange: (e) => { tahun = Number(e.target.value); pilih = 'tahun'; lukis(); } }, d.items.map((x) => h('option', { value: x.tahun, selected: x === p }, x.tahun))) : null;
      ganti(isi, papar(p, thn), h('p', { class: 'caption mt' }, `Diterbitkan oleh Bendahari pada ${fmtDate(p.diterbit_pada, true)}.`),
        d.boleh_terbit ? h('div', { class: 'actions' }, h('button', { class: 'btn btn-ghost', onclick: () => tarik(p.tahun) }, 'Tarik balik penyata')) : null);
      return;
    }
    const t = tahun || Y; const thn = h('select', { class: 'input', 'aria-label': 'Tahun', onchange: (e) => { tahun = Number(e.target.value); pilih = 'tahun'; lukis(); } }, Array.from({ length: Y - 2025 }, (_, i) => h('option', { value: Y - i, selected: Y - i === t }, Y - i)));
    isi.replaceChildren(h('p', { class: 'muted' }, 'Memuatkan...'));
    try {
      const r = await api(`/penyata/${t}/draf`); if (mod !== 'draf') return;
      if (!r.data) return ganti(isi, h('div', { class: 'toolbar' }, thn), h('div', { class: 'alert alert-info' }, 'Tiada baki awal bagi tahun ini. ', h('a', { href: '#/buku' }, 'Buka Buku Bank')));
      const p = { ...r.data, tandatangan: r.tandatangan };
      ganti(isi, h('div', { class: 'alert alert-info' }, 'Draf ini angka terkini. Ahli hanya nampak penyata yang sudah diterbitkan.'),
        r.nota.map((n) => h('div', { class: `alert alert-${n.jenis}` }, `${BULAN[n.bulan - 1]}: ${n.mesej}`)),
        r.diterbit && r.diterbit.berubah ? h('div', { class: 'alert alert-warning' }, `Rekod sudah berubah sejak penyata diterbitkan (hingga ${BULAN[r.diterbit.hingga_bulan - 1]}). Terbitkan semula supaya ahli nampak angka terkini.`) : null,
        papar(p, thn, true), d.boleh_terbit ? kadTerbit(r, p) : null, r.semakan ? kadSemakan(r.semakan) : null);
    } catch (e) { isi.replaceChildren(); alert.show(e.message); }
  }

  function papar(p, thn, draf) {
    const kand = h('div');
    const sel = h('select', { class: 'input', 'aria-label': 'Bulan', onchange: (e) => { pilih = e.target.value; tunjuk(); } }, h('option', { value: 'tahun' }, `Ringkasan ${p.tahun}`), p.bulan.map((b) => h('option', { value: b.bulan }, BULAN[b.bulan - 1])));
    sel.value = pilih; if (!sel.value) { pilih = 'tahun'; sel.value = pilih; }
    const eksport = (teks, fn) => { const b = h('button', { class: 'btn btn-secondary' }, teks); b.addEventListener('click', () => busy(b, async () => { try { await fn(p, pilih === 'tahun' ? null : Number(pilih), !!draf, ctx.config.nama_persatuan || ''); } catch (e) { toast(e.message, 'error'); } })); return b; };
    function tunjuk() { kand.replaceChildren(pilih === 'tahun' ? setahun(p) : sebulan(p, p.bulan.find((b) => b.bulan === Number(pilih)))); }
    tunjuk();
    return [h('div', { class: 'toolbar' }, thn, sel, eksport('Muat turun PDF', keluarPdf), eksport('Muat turun Excel', keluarExcel)), kand];
  }

  function setahun(p) {
    const jum = (x) => x.Bank + x.Tunai;
    return h('div', {}, h('div', { class: 'cards kad-penyata' }, [['Baki awal', jum(p.baki_awal)], ['Wang masuk', p.jumlah_terimaan], ['Wang keluar', p.jumlah_belanja], ['Baki akhir', jum(p.baki_akhir)]].map(([l, v]) => h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, l), h('div', { class: 'stat-value num' }, tanda(v))))),
      h('section', { class: 'card mt' }, h('h2', {}, `Penyata ${julat(p)}`), h('table', { class: 'table penyata-ringkas' }, h('tbody', {}, ringkasan(p).map(([l, v, j]) => (j === 'tajuk' ? h('tr', { class: 'pr-tajuk' }, h('th', { colspan: 2 }, l)) : h('tr', { class: j ? 'pr-' + j : null }, h('td', {}, l), h('td', { class: 'num' }, tanda(v)))))))),
      h('section', { class: 'mt' }, h('h2', {}, 'Semua perbelanjaan'), senaraiBelanja(p)));
  }
  function senaraiBelanja(p) {
    const s = p.bulan.flatMap((b) => b.keluar).filter((x) => !/^Pindahan (ke|daripada) /.test(x.perkara));
    return s.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Tarikh', 'Perkara', 'Jumlah'].map((t) => h('th', {}, t)))), h('tbody', {}, s.map((x) => h('tr', {}, h('td', { 'data-label': 'Tarikh' }, fmtDate(x.tarikh)), h('td', { 'data-label': 'Perkara' }, x.perkara), h('td', { 'data-label': 'Jumlah', class: 'num' }, rmText(x.sen))))))) : h('p', { class: 'muted' }, 'Tiada perbelanjaan.');
  }
  function sebulan(p, b) {
    const J = (tajuk, rows, akhir) => h('section', { class: 'card' }, h('h2', {}, tajuk), h('table', { class: 'table penyata-ringkas' }, h('tbody', {}, rows, akhir)));
    const baris = (t, l, a, sen, c) => h('tr', { class: c || null }, h('td', {}, l, h('div', { class: 'caption' }, [t, a].filter(Boolean).join(' · '))), h('td', { class: 'num' }, tanda(sen)));
    const S = (x) => x.Bank + x.Tunai; const jm = b.masuk.reduce((t, x) => t + x.sen, 0); const jk = b.keluar.reduce((t, x) => t + x.sen, 0); const nama = (a) => (a === 'Tunai' ? 'Tunai' : 'Bank');
    const pecah = (x) => (x.Tunai ? `Bank ${rmText(x.Bank)}, tunai ${rmText(x.Tunai)}` : 'Bank');
    return h('div', { class: 'dua-lajur' }, J('Penerimaan', [baris('', 'Baki bawa ke hadapan', pecah(b.baki_awal), S(b.baki_awal), 'pr-baki'), b.masuk.map((x) => baris(fmtDate(x.tarikh), x.perkara, nama(x.akaun), x.sen))], baris('', 'Jumlah', '', S(b.baki_awal) + jm, 'pr-jumlah')),
      J('Perbelanjaan', b.keluar.length ? b.keluar.map((x) => baris(fmtDate(x.tarikh), x.perkara, nama(x.akaun), x.sen)) : h('tr', {}, h('td', { colspan: 2, class: 'muted' }, 'Tiada perbelanjaan bulan ini.')), [baris('', 'Baki akhir', pecah(b.baki_akhir), S(b.baki_akhir), 'pr-baki'), baris('', 'Jumlah', '', jk + S(b.baki_akhir), 'pr-jumlah')]));
  }

  function kadTerbit(r, p) {
    const al = alertBox(); const N = Object.fromEntries(TANDATANGAN.map(([k, , jaw]) => [k, field({ label: `Nama ${jaw}`, name: 'tt-' + k, required: true, attrs: { maxlength: 100, value: r.tandatangan[k] } })]));
    for (const [k, f] of Object.entries(N)) f.input.addEventListener('input', () => { p.tandatangan = { ...p.tandatangan, [k]: f.input.value }; });
    const kini = Y === p.tahun ? new Date(Date.now() + 8 * 3600e3).getUTCMonth() + 1 : 0;
    const sel = h('select', { class: 'input', id: 'pt-hingga' }, p.bulan.map((b) => h('option', { value: b.bulan }, BULAN[b.bulan - 1] + (b.bulan === kini ? ' (bulan ini, mungkin belum lengkap)' : ''))));
    const lalai = p.bulan.filter((b) => b.bulan !== kini).at(-1) || p.bulan.at(-1); sel.value = lalai.bulan;
    const btn = h('button', { class: 'btn btn-primary btn-main' }, 'Terbitkan kepada ahli');
    btn.addEventListener('click', () => { const b = p.bulan.find((x) => x.bulan === Number(sel.value)); if (!confirm(`Terbitkan penyata ${p.tahun} hingga ${BULAN[b.bulan - 1]}? Semua ahli akan nampak tarikh, perkara dan jumlah.`)) return;
      busy(btn, async () => { al.show(''); try { await api('/penyata/' + p.tahun, { method: 'POST', body: { hingga_bulan: b.bulan, baki_bank_sen: b.baki_akhir.Bank, baki_tunai_sen: b.baki_akhir.Tunai, tandatangan: Object.fromEntries(Object.entries(N).map(([k, f]) => [k, f.input.value])) } }); toast('Penyata diterbitkan.'); muatSemula(); } catch (e) { al.show(e.message); } }); });
    return h('section', { class: 'card mt' }, h('h2', {}, 'Terbitkan'), h('p', {}, 'Ahli akan nampak setiap perkara di atas, tetapi bukan nama penerima, nombor cek atau nombor rekod. Semak dahulu supaya tiada nama orang tertulis dalam ruangan perkara.'), al,
      h('div', { class: 'field' }, h('label', { for: 'pt-hingga' }, 'Hingga bulan'), sel), Object.values(N), btn);
  }
  function kadSemakan(s) {
    const jb = s.reduce((t, x) => t + x.bank, 0); const jr = s.reduce((t, x) => t + x.rekod, 0);
    const B = (l, b, r, c) => h('tr', { class: c || null }, h('td', { 'data-label': 'Bulan' }, l), h('td', { 'data-label': 'Masuk bank', class: 'num' }, rmText(b)), h('td', { 'data-label': 'Rekod bayaran ahli', class: 'num' }, rmText(r)), h('td', { 'data-label': 'Beza', class: 'num' }, b === r ? '✓ Sama' : tanda(b - r)));
    return h('section', { class: 'mt' }, h('h2', {}, 'Semakan yuran (Bendahari sahaja)'), h('p', { class: 'caption' }, 'Banding yuran dalam Buku Bank dengan bayaran ahli yang diluluskan, ikut tarikh bayar. Tolak bermakna rekod ahli lebih tinggi daripada wang yang masuk.'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Bulan', 'Masuk bank', 'Rekod bayaran ahli', 'Beza'].map((t) => h('th', {}, t)))), h('tbody', {}, s.map((x) => B(BULAN[x.bulan - 1], x.bank, x.rekod)), B('Jumlah', jb, jr, 'pr-jumlah')))));
  }
  function tarik(t) {
    modal({ title: `Tarik balik penyata ${t}?`, body: h('p', {}, 'Ahli tidak akan nampak penyata tahun ini sehingga anda menerbitkannya semula.'), actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Tarik balik', class: 'btn-danger', onClick: (c, b) => busy(b, async () => { try { await api('/penyata/' + t, { method: 'DELETE', body: {} }); c(); toast('Penyata ditarik balik.'); muatSemula(); } catch (e) { toast(e.message, 'error'); } }) }] });
  }
  mount(main, h('h1', {}, 'Penyata Kewangan'), h('p', { class: 'muted' }, 'Wang masuk, wang keluar dan baki persatuan ikut bulan.'), tab, alert, isi);
  await lukis();
}

// ---------- Eksport ----------
const namaFail = (p, m, ext) => `penyata-kewangan-${m ? `${p.tahun}-${String(m).padStart(2, '0')}` : p.tahun}.${ext}`;

async function keluarPdf(p, m, draf, persatuan) {
  const jsPDF = await loadPdf(); const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight(); const G = [27, 94, 69];
  const kepala = (sub) => { doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(`PENYATA KEWANGAN ${persatuan.toUpperCase()}`, W / 2, 15, { align: 'center', maxWidth: W - 28 }); doc.setFontSize(11); doc.text(`(${sub.toUpperCase()})`, W / 2, 27, { align: 'center' }); if (draf) { doc.setTextColor(180, 30, 30); doc.setFontSize(10); doc.text('DRAF, BELUM DITERBITKAN', W - 14, 27, { align: 'right' }); doc.setTextColor(0); } };
  const tandatangan = () => {
    let y = doc.lastAutoTable.finalY + 12; if (y + 32 > H - 10) { doc.addPage(); y = 25; }
    TANDATANGAN.forEach(([k, l, jaw], i) => { const x = 14 + i * ((W - 28) / 3); const w = (W - 28) / 3 - 10; doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(l, x, y); doc.line(x, y + 17, x + w, y + 17); doc.setFont('helvetica', 'bold'); const n = doc.splitTextToSize((p.tandatangan?.[k] || '').toUpperCase(), w); doc.text(n, x, y + 22); doc.setFont('helvetica', 'normal'); doc.text(jaw, x, y + 22 + n.length * 4); });
  };
  let pertama = true; const halaman = () => { if (!pertama) doc.addPage(); pertama = false; };
  if (!m) {
    halaman(); kepala(julat(p));
    doc.autoTable({ startY: 33, margin: { left: 60, right: 60 }, theme: 'grid', styles: { fontSize: 9.5, cellPadding: 1.8, textColor: 20 }, columnStyles: { 1: { halign: 'right', cellWidth: 45 } }, head: [['Perkara', 'RM']], headStyles: { fillColor: G, textColor: 255 },
      body: ringkasan(p).map(([l, v, j]) => (j === 'tajuk' ? [{ content: l, colSpan: 2, styles: { fontStyle: 'bold', fillColor: [232, 241, 236] } }] : [{ content: l, styles: { fontStyle: j ? 'bold' : 'normal' } }, { content: wang(v / 100), styles: { fontStyle: j ? 'bold' : 'normal' } }])) });
    tandatangan();
  }
  for (const b of p.bulan.filter((x) => !m || x.bulan === m)) {
    halaman(); kepala(`Bulan ${BULAN[b.bulan - 1]} ${p.tahun}`); const t = barisBulan(p, b);
    doc.autoTable({ startY: 33, margin: { left: 14, right: 14, bottom: 14 }, theme: 'grid', styles: { fontSize: 8.5, cellPadding: 1.6, textColor: 20, valign: 'top' }, headStyles: { fillColor: G, textColor: 255, halign: 'center' }, footStyles: { fillColor: [232, 241, 236], textColor: 20 }, showFoot: 'lastPage',
      head: [[{ content: 'Tarikh', rowSpan: 2 }, { content: 'Penerimaan', rowSpan: 2 }, { content: 'RM', colSpan: 2 }, { content: 'Tarikh', rowSpan: 2 }, { content: 'Perbelanjaan', rowSpan: 2 }, { content: 'RM', colSpan: 2 }], ['Tunai', 'Bank', 'Tunai', 'Bank']],
      body: t.baris.map((r) => r.map(wang)), foot: [t.jumlah.map((x) => (typeof x === 'number' ? { content: x ? wang(x) : '', styles: { halign: 'right' } } : x))],
      columnStyles: { 0: { cellWidth: 21 }, 2: { cellWidth: 22, halign: 'right' }, 3: { cellWidth: 25, halign: 'right' }, 4: { cellWidth: 21 }, 6: { cellWidth: 22, halign: 'right' }, 7: { cellWidth: 25, halign: 'right' } } });
    tandatangan();
  }
  const n = doc.internal.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(110); doc.text(`Halaman ${i} daripada ${n}`, W - 14, H - 6, { align: 'right' }); }
  doc.save(namaFail(p, m, 'pdf'));
}

async function keluarExcel(p, m, draf, persatuan) {
  await loadXlsx(); const X = window.XLSX; const wb = X.utils.book_new(); const selamat = (v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v);
  const tajuk = `PENYATA KEWANGAN ${persatuan.toUpperCase()}`; const T = (k) => p.tandatangan?.[k]?.toUpperCase() || '';
  const helaian = (aoa, lebar, nama, cantum) => { const ws = X.utils.aoa_to_sheet(aoa.map((r) => r.map(selamat))); for (const k of Object.keys(ws)) if (k[0] !== '!' && ws[k].t === 'n') ws[k].z = '#,##0.00'; ws['!cols'] = lebar.map((wch) => ({ wch })); ws['!merges'] = cantum.map((c) => X.utils.decode_range(c)); X.utils.book_append_sheet(wb, ws, nama); };
  const D = draf ? [['DRAF, BELUM DITERBITKAN']] : [[]];
  if (!m) helaian([[tajuk], [`(${julat(p).toUpperCase()})`], ...D, ['Perkara', 'RM'], ...ringkasan(p).map(([l, v]) => (v === null ? [l] : [l, v / 100])), [], ...TANDATANGAN.flatMap(([k, l, jaw]) => [[], [l], [], [], ['..................................................'], [T(k)], [jaw]])], [70, 18], `Ringkasan ${p.tahun}`, ['A1:B1', 'A2:B2']);
  for (const b of p.bulan.filter((x) => !m || x.bulan === m)) {
    const t = barisBulan(p, b);
    helaian([[tajuk], [`(BULAN ${BULAN[b.bulan - 1].toUpperCase()} ${p.tahun})`], ...D, ['Tarikh', 'Penerimaan', 'RM', '', 'Tarikh', 'Perbelanjaan', 'RM', ''], ['', '', 'Tunai', 'Bank', '', '', 'Tunai', 'Bank'], ...t.baris, t.jumlah, [],
      ['Disediakan oleh', '', 'Disemak oleh', '', '', 'Disahkan oleh'], [], [], ['..............................', '', '..............................', '', '', '..............................'], [T('bendahari'), '', T('su'), '', '', T('ydp')], ['Bendahari', '', 'Setiausaha', '', '', 'Yang Dipertua']],
    [12, 34, 11, 13, 12, 60, 11, 13], `${BULAN[b.bulan - 1].slice(0, 3).toUpperCase()} ${p.tahun}`, ['A1:H1', 'A2:H2', 'C4:D4', 'G4:H4']);
  }
  X.writeFile(wb, namaFail(p, m, 'xlsx'));
}

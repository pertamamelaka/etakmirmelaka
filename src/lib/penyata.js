// Penyata kewangan: dikira daripada Buku Bank (terimaan, pindahan), Perbelanjaan dan tuntutan yang dibayar.
// Fungsi tulen supaya boleh diuji. Semua amaun dalam sen.
const AKAUN = ['Bank', 'Tunai'];
const LAIN = { Bank: 'Tunai', Tunai: 'Bank' };
const NAMA = { Bank: 'bank', Tunai: 'tunai di tangan' };
export const NAMA_TUNTUTAN = 'Kebajikan ahli dan bayaran lain'; // jumlah sebulan sahaja: satu tuntutan boleh mendedahkan seorang ahli
const kosong = () => ({ Bank: 0, Tunai: 0 });
export const hujungBulan = (y, m) => `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;

/**
 * buku: [{tarikh, jenis, akaun, perkara, jumlah_sen}], belanja: [{tarikh, akaun, perihal, kategori, jumlah_sen}], tuntutan: [{tarikh, akaun, jumlah_sen}] (semua yang sah).
 * Pulangkan null jika baki awal belum diisi atau tahun sebelum baki awal.
 */
export function kiraPenyata({ buku, belanja, tuntutan }, tahun, hinggaBulan) {
  const awal = buku.filter((x) => x.jenis === 'Baki awal');
  if (!awal.length) return null;
  const mula = awal.map((x) => x.tarikh).sort()[0];
  if (Number(mula.slice(0, 4)) > tahun) return null;
  // Setiap pergerakan: tanda + masuk, - keluar
  const gerak = [];
  for (const x of buku) {
    if (x.jenis === 'Baki awal') continue;
    if (x.jenis === 'Pindahan') {
      const nota = x.perkara ? ` (${x.perkara})` : '';
      gerak.push({ tarikh: x.tarikh, akaun: x.akaun, sen: -x.jumlah_sen, perkara: `Pindahan ke ${NAMA[LAIN[x.akaun]]}${nota}`, pindah: true });
      gerak.push({ tarikh: x.tarikh, akaun: LAIN[x.akaun], sen: x.jumlah_sen, perkara: `Pindahan daripada ${NAMA[x.akaun]}${nota}`, pindah: true });
    } else gerak.push({ tarikh: x.tarikh, akaun: x.akaun, sen: x.jumlah_sen, perkara: x.perkara, kumpulan: x.jenis === 'Yuran' ? 'Yuran ahli' : x.jenis });
  }
  for (const x of belanja) gerak.push({ tarikh: x.tarikh, akaun: x.akaun, sen: -x.jumlah_sen, perkara: x.perihal, kumpulan: x.kategori });
  const t = new Map();
  for (const x of tuntutan) { const k = `${x.tarikh.slice(0, 7)}|${x.akaun}`; t.set(k, (t.get(k) || 0) + x.jumlah_sen); }
  for (const [k, sen] of t) { const [ym, akaun] = k.split('|'); if (sen) gerak.push({ tarikh: hujungBulan(Number(ym.slice(0, 4)), Number(ym.slice(5))), akaun, sen: -sen, perkara: NAMA_TUNTUTAN, kumpulan: NAMA_TUNTUTAN }); }
  const sah = gerak.filter((x) => x.tarikh >= mula).sort((a, b) => (a.tarikh < b.tarikh ? -1 : a.tarikh > b.tarikh ? 1 : 0));

  const baki = kosong(); for (const x of awal) baki[x.akaun] += x.jumlah_sen;
  const awalTahun = `${tahun}-01-01`;
  for (const x of sah) if (x.tarikh < awalTahun) baki[x.akaun] += x.sen;
  const m0 = mula > awalTahun ? Number(mula.slice(5, 7)) : 1;
  const bakiAwal = { ...baki }; const bulan = []; const terima = new Map(); const guna = new Map();
  for (let m = m0; m <= hinggaBulan; m++) {
    const ym = `${tahun}-${String(m).padStart(2, '0')}`; const b = { bulan: m, baki_awal: { ...baki }, masuk: [], keluar: [] };
    for (const x of sah) {
      if (x.tarikh.slice(0, 7) !== ym) continue;
      baki[x.akaun] += x.sen;
      (x.sen < 0 ? b.keluar : b.masuk).push({ tarikh: x.tarikh, perkara: x.perkara, akaun: x.akaun, sen: Math.abs(x.sen) });
      if (!x.pindah) { const g = x.sen < 0 ? guna : terima; g.set(x.kumpulan, (g.get(x.kumpulan) || 0) + Math.abs(x.sen)); }
    }
    b.baki_akhir = { ...baki }; bulan.push(b);
  }
  if (!bulan.length) return null;
  const susun = (g) => [...g].map(([nama, sen]) => ({ nama, sen })).sort((a, b) => b.sen - a.sen);
  const jum = (g) => [...g.values()].reduce((a, v) => a + v, 0);
  return { tahun, mula_bulan: m0, hingga_bulan: hinggaBulan, baki_awal: bakiAwal, terimaan: susun(terima), jumlah_terimaan: jum(terima), belanja: susun(guna), jumlah_belanja: jum(guna), baki_akhir: { ...baki }, bulan };
}

/** Amaran untuk pengurusan: tunai di tangan negatif atau melebihi had. */
export function semakBaki(p, hadTunai = 100000) {
  const nota = [];
  for (const b of p.bulan) for (const a of AKAUN) if (b.baki_akhir[a] < 0) nota.push({ jenis: 'error', bulan: b.bulan, mesej: `Baki ${NAMA[a]} negatif. Semak rekod yang tertinggal atau salah akaun.` });
  if (p.baki_akhir.Tunai > hadTunai) nota.push({ jenis: 'warning', bulan: p.hingga_bulan, mesej: 'Tunai di tangan melebihi RM1,000. Masukkan lebihan ke bank.' });
  return nota;
}

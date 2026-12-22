// Peruntukan bayaran kepada bulan yuran (fungsi tulen, tiada DB).
// Peraturan:
//  - Wang diperuntukkan kepada bulan paling lama dahulu.
//  - Tahun "bersih" (12 bulan, semua Belum Bayar, belum ada wang) yang dibayar secara ansuran dikira pada KADAR TAHUNAN,
//    dibahagi tepat kepada 12 bulan. Jadi dua ansuran RM30 menyelesaikan kadar tahunan RM60.
//  - Tahun lain dikira pada baki sebenar setiap bulan.

/** Bahagian bulan ke-k (1..n) daripada jumlah; hasil tambah semua bahagian = jumlah, tepat hingga sen. */
export const bahagian = (jumlah, k, n) => Math.floor((jumlah * k) / n) - Math.floor((jumlah * (k - 1)) / n);

export const bakiBulan = (d) => (d.status === 'Belum Bayar' ? Math.max(0, d.jumlah_sen - d.dibayar_sen) : 0);

export function tahunBersih(rows, kadarTahunan) {
  return rows.length === 12 && kadarTahunan > 0 && rows.every((d) => d.status === 'Belum Bayar' && d.dibayar_sen === 0);
}

/** Baki setahun jika dibayar secara ansuran. */
export function bakiTahun(rows, kadarTahunan) {
  return tahunBersih(rows, kadarTahunan) ? kadarTahunan : rows.reduce((a, d) => a + bakiBulan(d), 0);
}

/** Status setahun ikut istilah persatuan. */
export function statusTahun(rows) {
  const r = rows.filter((d) => d.status !== 'Dikecualikan');
  if (!r.length) return 'Tiada';
  if (r.every((d) => d.status === 'Dibayar')) return 'Jelas';
  if (r.some((d) => d.status === 'Dibayar' || d.dibayar_sen > 0)) return 'Sebahagian';
  if (r.some((d) => d.status === 'Menunggu Pengesahan')) return 'Menunggu';
  return 'Belum';
}

/**
 * Peruntukkan `sen` kepada dues seorang ahli. dues: [{id, tahun, bulan, status, jumlah_sen, dibayar_sen}], kadar: { tahun: kadar_tahunan_sen }.
 * Pulangkan { items: [[due_id, sen]], tahun_ansuran: [tahun], pecahan: [{tahun, jumlah_sen, baki_sen}], jumlah_baki, lebih }.
 */
export function peruntuk(dues, kadar, sen) {
  const by = new Map();
  for (const d of dues) (by.get(d.tahun) || by.set(d.tahun, []).get(d.tahun)).push(d);
  const items = []; const tahun_ansuran = []; const pecahan = [];
  let baki = sen; let jumlah_baki = 0;
  for (const tahun of [...by.keys()].sort((a, b) => a - b)) {
    const rows = by.get(tahun).slice().sort((a, b) => a.bulan - b.bulan);
    const bersih = tahunBersih(rows, kadar[tahun]);
    const bt = bakiTahun(rows, kadar[tahun]);
    jumlah_baki += bt;
    if (baki <= 0 || bt <= 0) continue;
    if (bersih) tahun_ansuran.push(tahun);
    let guna = 0;
    for (const d of rows) {
      const b = bersih ? bahagian(kadar[tahun], d.bulan, 12) : bakiBulan(d);
      const x = Math.min(b, baki);
      if (x <= 0) continue;
      items.push([d.id, x]); baki -= x; guna += x;
    }
    pecahan.push({ tahun, jumlah_sen: guna, baki_sen: bt - guna });
  }
  return { items, tahun_ansuran, pecahan, jumlah_baki, lebih: baki };
}

/** Bahagi `sen` kepada bulan yang diselesaikan penuh, berkadar dengan baki setiap bulan (tepat hingga sen). */
export function bahagiPenuh(dues, sen) {
  const w = dues.map(bakiBulan); const tot = w.reduce((a, x) => a + x, 0);
  let kum = 0; let lepas = 0;
  return dues.map((d, i) => {
    kum += tot ? w[i] : 1;
    const kini = Math.floor((sen * kum) / (tot || dues.length));
    const x = kini - lepas; lepas = kini;
    return [d.id, x];
  });
}

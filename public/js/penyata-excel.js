// Baca fail Excel "Penyata Kewangan" bulanan (format Bendahari: Penerimaan di kiri, Perbelanjaan di kanan, lajur Tunai dan Bank)
// dan bina helaian Excel dalam format yang sama. Fungsi tulen; tiada DOM.
export const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const AKAUN = [['Tunai', 1], ['Bank', 2]];
const teks = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

export function keTarikh(v) {
  if (typeof v === 'number' && v > 36000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  if (v instanceof Date && !isNaN(v)) return new Date(v.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(teks(v));
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; const d = new Date(iso + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
export function keSen(v) {
  if (v === null || v === undefined || teks(v) === '' || teks(v) === '-') return null;
  const n = typeof v === 'number' ? v : Number(teks(v).replace(/rm|[,\s]/gi, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
export function tekaKategori(p) {
  if (/elaun/i.test(p)) return 'Elaun jawatankuasa';
  if (/\bfee\b|\bcaj\b|proses cek/i.test(p)) return 'Caj bank';
  if (/mesyuarat/i.test(p)) return 'Mesyuarat';
  if (/program|majlis|kursus|multaqa/i.test(p)) return 'Program & aktiviti';
  return 'Lain-lain';
}

/** helaian: [{ nama, baris: [[sel, ...], ...] }] -> { entri, belanja, amaran, akhir } */
export function bacaPenyata(helaian) {
  const entri = []; const belanja = []; const amaran = []; const baki = { Bank: 0, Tunai: 0 }; let mula = false; let dibaca = 0;  let lamaBank = 0;
  for (const { nama, baris } of helaian) {
    const hi = baris.findIndex((r) => r.some((c) => /^penerimaan$/i.test(teks(c))) && r.some((c) => /^perbelanjaan$/i.test(teks(c))));
    if (hi < 0) { if (baris.some((r) => r.some((c) => teks(c)))) amaran.push(`${nama}: bukan format penyata, dilangkau.`); continue; }
    dibaca++;
    const kP = baris[hi].findIndex((c) => /^penerimaan$/i.test(teks(c))); const kB = baris[hi].findIndex((c) => /^perbelanjaan$/i.test(teks(c)));
    const L = teks(nama); let tA = null; let tB = null; const semakBuka = {}; const semakTutup = {};
    const tarikh = (v, lama, perkara) => { const t = keTarikh(v); if (t) return t; amaran.push(`${L}: "${perkara}" ${teks(v) ? `bertarikh "${teks(v)}" yang tidak dapat dibaca` : 'tiada tarikh'}${lama ? `; tarikh di atasnya digunakan (${lama.slice(8)}/${lama.slice(5, 7)}/${lama.slice(0, 4)})` : '; dilangkau'}.`); return lama; };
    for (const r of baris.slice(hi + 1)) {
      const p = teks(r[kP]); const q = teks(r[kB]);
      if (/^jumlah/i.test(p) || /^jumlah/i.test(q)) break;
      if (p) {
        const sen = AKAUN.map(([a, d]) => [a, keSen(r[kP + d])]).filter(([, s]) => s !== null);
        if (/^baki\b/i.test(p)) { for (const [a, s] of sen) semakBuka[a] = s; if (!mula) { const t = tarikh(r[kP - 1], null, p); if (t) { mula = true; for (const [a, s] of sen) { baki[a] = s; entri.push({ jenis: 'Baki awal', akaun: a, tarikh: t.slice(0, 8) + '01', perkara: 'Baki dibawa ke hadapan', jumlah_sen: s }); } } } tA = keTarikh(r[kP - 1]) || tA; }
        else if (!sen.length) amaran.push(`${L}: "${p}" tiada jumlah, tidak dimasukkan.`);
        else { tA = tarikh(r[kP - 1], tA, p); for (const [a, s] of sen) { if (!(s > 0)) { amaran.push(`${L}: jumlah "${p}" tidak dapat dibaca.`); continue; } if (!tA) continue; baki[a] += s; entri.push({ jenis: /yuran/i.test(p) ? 'Yuran' : /div[ie]den/i.test(p) ? 'Dividen' : 'Terimaan lain', akaun: a, tarikh: tA, perkara: p, jumlah_sen: s }); } }
      }
      if (q) {
        const sen = AKAUN.map(([a, d]) => [a, keSen(r[kB + d])]).filter(([, s]) => s !== null);
        if (/^baki\b/i.test(q)) { for (const [a, s] of sen) semakTutup[a] = s; if (!sen.length) amaran.push(`${L}: baki akhir belum diisi dalam fail.`); }
        else if (!sen.length) amaran.push(`${L}: "${q}" tiada jumlah, tidak dimasukkan.`);
        else {
          tB = tarikh(r[kB - 1], tB, q);
          for (const [a, s] of sen) {
            if (!(s > 0)) { amaran.push(`${L}: jumlah "${q}" tidak dapat dibaca.`); continue; } if (!tB) continue;
            baki[a] -= s;
            if (/petty\s*cash|tunai runcit/i.test(q) && a === 'Bank') { baki.Tunai += s; entri.push({ jenis: 'Pindahan', akaun: 'Bank', tarikh: tB, perkara: 'Petty cash', jumlah_sen: s }); continue; }
            // No. cek ialah rujukan dalaman: diasingkan supaya tidak dipapar kepada ahli.
            const cek = /\(?\s*no\.?\s*cek\s*:?\s*([\w-]+)\s*\)?/i.exec(q); const perihal = teks(cek ? q.replace(cek[0], ' ') : q);
            belanja.push({ tarikh: tB, akaun: a, perihal, rujukan: cek ? `Cek ${cek[1]}` : '', kategori: tekaKategori(perihal), jumlah_sen: s });
          }
        }
      }
    }
    if (semakBuka.Bank !== undefined && dibaca > 1 && lamaBank !== semakBuka.Bank) amaran.push(`${L}: baki bawa ke hadapan dalam fail tidak sama dengan baki akhir bulan sebelumnya.`);
    if (semakTutup.Bank !== undefined && semakTutup.Bank !== baki.Bank) amaran.push(`${L}: baki di bank dalam fail RM${(semakTutup.Bank / 100).toFixed(2)}, tetapi kiraan RM${(baki.Bank / 100).toFixed(2)}.`);
    lamaBank = baki.Bank;
  }
  return { entri, belanja, amaran, akhir: { ...baki }, dibaca };
}

const rm = (s) => s / 100;
const tar = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const hujung = (y, m) => `${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;

/** Baris penyata sebulan: 8 lajur ikut format Bendahari. Amaun = nombor RM atau ''. Digunakan oleh paparan, PDF dan Excel. */
export function barisBulan(p, b) {
  const kiri = [[`01/${String(b.bulan).padStart(2, '0')}/${p.tahun}`, 'Baki bawa ke hadapan', b.baki_awal.Tunai ? rm(b.baki_awal.Tunai) : '', rm(b.baki_awal.Bank)], ...b.masuk.map((x) => [tar(x.tarikh), x.perkara, x.akaun === 'Tunai' ? rm(x.sen) : '', x.akaun === 'Bank' ? rm(x.sen) : ''])];
  const kanan = [...b.keluar.map((x) => [tar(x.tarikh), x.perkara, x.akaun === 'Tunai' ? rm(x.sen) : '', x.akaun === 'Bank' ? rm(x.sen) : '']), [hujung(p.tahun, b.bulan), 'Baki akhir', b.baki_akhir.Tunai || b.baki_awal.Tunai ? rm(b.baki_akhir.Tunai) : '', rm(b.baki_akhir.Bank)]];
  const n = Math.max(kiri.length, kanan.length); const kosong = ['', '', '', ''];
  // Baki akhir sentiasa pada baris terakhir, seperti penyata asal.
  while (kanan.length < n) kanan.splice(-1, 0, kosong);
  while (kiri.length < n) kiri.push(kosong);
  const jum = (a, i) => { const s = a.reduce((t, r) => t + (typeof r[i] === 'number' ? Math.round(r[i] * 100) : 0), 0); return s / 100; };
  return { baris: kiri.map((k, i) => [...k, ...kanan[i]]), jumlah: ['', 'Jumlah', jum(kiri, 2), jum(kiri, 3), '', 'Jumlah', jum(kanan, 2), jum(kanan, 3)] };
}

/** Ringkasan setahun: [[label, sen, jenis]] */
export function ringkasan(p) {
  const S = (x) => x.Bank + x.Tunai;
  return [['Baki dibawa ke hadapan', S(p.baki_awal), 'baki'], ['TERIMAAN', null, 'tajuk'], ...p.terimaan.map((x) => [x.nama, x.sen]), ['Jumlah terimaan', p.jumlah_terimaan, 'jumlah'],
    ['PERBELANJAAN', null, 'tajuk'], ...p.belanja.map((x) => [x.nama, x.sen]), ['Jumlah perbelanjaan', p.jumlah_belanja, 'jumlah'],
    ['BAKI AKHIR', null, 'tajuk'], ['Di bank', p.baki_akhir.Bank], ['Tunai di tangan', p.baki_akhir.Tunai], ['Jumlah baki', S(p.baki_akhir), 'jumlah']];
}
export const TANDATANGAN = [['bendahari', 'Disediakan oleh', 'Bendahari'], ['su', 'Disemak oleh', 'Setiausaha'], ['ydp', 'Disahkan oleh', 'Yang Dipertua']];
export const julat = (p) => (p.mula_bulan === p.hingga_bulan ? `${BULAN[p.hingga_bulan - 1]} ${p.tahun}` : `${BULAN[p.mula_bulan - 1]} hingga ${BULAN[p.hingga_bulan - 1]} ${p.tahun}`);

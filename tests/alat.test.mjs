// Ujian unit penukar PDF yuran lama (alat/penukar-yuran): bacaan sel, pemetaan warna -> rekod, dan Excel.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
let n = 0; const ok = (t) => { n++; console.log('  ✓', t); };
(0, eval)(readFileSync('alat/penukar-yuran/sumber/teras.js', 'utf8'));
const { baca, tukar, warna, bukuKerja, TAHUN, CONTOH } = globalThis.PenukarYuran;
const mod = { exports: {} }; new Function('module', 'exports', readFileSync('public/vendor/xlsx.full.min.js', 'utf8'))(mod, mod.exports); const XLSX = mod.exports;

assert.deepEqual([[35, 255, 35], [255, 255, 0], [255, 0, 0], [0, 51, 102], [0, 0, 0], [183, 183, 183], [255, 255, 255]].map((c) => warna(...c)), ['HIJAU', 'KUNING', 'MERAH', 'BIRU', 'HITAM', 'KELABU', 'PUTIH']); ok('warna petunjuk PDF dikenali');
const r1 = (t) => baca(t, 2024);
assert.deepEqual(r1('18.4.2026 (Elaun)'), { rekod: [{ rm: null, tarikh: '18/04/2026' }], elaun: true, isu: [] }); ok('tarikh penuh + Elaun');
assert.equal(r1('30.11').rekod[0].tarikh, '30/11/2024'); assert.equal(r1('30.11').isu.length, 1); assert.equal(baca('30.11', 2023).rekod[0].tarikh, '30/11/2023'); ok('tarikh tanpa tahun guna tahun pilihan dan ditanda');
assert.equal(r1('9.11.24').rekod[0].tarikh, '09/11/2024'); assert.equal(r1('30.11.202 4').rekod[0].tarikh, '30/11/2024'); assert.equal(r1('18.4.20 26').rekod[0].tarikh, '18/04/2026'); ok('tahun 2 digit dan tahun terpotong dua baris');
assert.deepEqual(r1('RM80 21.9.2026 RM20 19.10.26').rekod, [{ rm: 80, tarikh: '21/09/2026' }, { rm: 20, tarikh: '19/10/2026' }]); ok('dua ansuran dalam satu sel');
assert.deepEqual(r1('6.2.2025 (RM60)').rekod, [{ rm: 60, tarikh: '06/02/2025' }]); ok('jumlah selepas tarikh');
assert.deepEqual(r1('120').rekod, []); assert.match(r1('120').isu[0], /gabungan/); assert.match(r1('RESIT').isu[0], /RESIT/); assert.match(r1('31.2.2025').isu[0], /tidak sah/); assert.match(r1('abc').isu[0], /tidak difahami/); ok('kes meragukan ditanda, bukan diteka');

const S = (w, t = {}) => Object.fromEntries(TAHUN.map((y, i) => [y, { warna: { H: 'HIJAU', K: 'KUNING', M: 'MERAH', B: 'BIRU', X: 'HITAM' }[w[i]], teks: t[y] || '' }]));
const d = tukar([
  { bil: 1, nama: 'AHLI SATU', sel: S('HHHHHHHM', { 2026: '18.4.2026 (Elaun)' }) },
  { bil: 2, nama: 'AHLI DUA', sel: S('BBHKMMMM', { 2022: 'RM80 1.2.2024 RM20 3.4.2024', 2023: 'RM60', 2027: 'AMARAN' }) },
  { bil: 3, nama: 'AHLI TIGA', sel: S('HHBBBBBX', { 2027: 'Berhenti' }) },
  { bil: 4, nama: 'AHLI EMPAT', sel: S('HHHHHHMX', { 2027: 'Meninggal Dunia' }) },
  { bil: 5, nama: 'AHLI LIMA', sel: S('BBBBBBBX', { 2027: 'Berhenti' }) },
], { daerah: 'Jasin' });
assert.deepEqual(d.ahli.map((a) => [a.status, a.mula, a.tamat]), [['Aktif', 2020, null], ['Aktif', 2022, null], ['Berhenti', 2020, 2021], ['Meninggal Dunia', 2020, 2026], ['Berhenti', null, null]]); ok('tempoh keahlian daripada sel biru dan hitam');
assert.equal(d.bayaran.filter((b) => b.bil === 1).length, 7); assert.equal(d.bayaran.find((b) => b.bil === 1 && b.tahun === 2026).kaedah, 'Potongan elaun'); ok('satu rekod setiap tahun hijau');
assert.deepEqual(d.bayaran.filter((b) => b.bil === 2).map((b) => [b.tahun, b.jumlah, b.status]), [[2022, 80, 'Separa'], [2022, 20, 'Jelas'], [2023, 60, 'Separa']]); ok('ansuran: baris akhir Jelas; kuning: Separa; merah: tiada rekod');
const wb = XLSX.read(XLSX.write(bukuKerja(XLSX, d), { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellNF: true });
assert.deepEqual(wb.SheetNames, ['Panduan', 'Ahli', 'Bayaran', 'Semakan', 'Ringkasan']); assert.match(wb.Sheets.Bayaran.C2.f, /VLOOKUP\(A2,Ahli!/); assert.ok(bukuKerja(XLSX, CONTOH)); ok('Excel: helaian lengkap, IC dipaut dengan formula');
console.log(`\nLULUS ${n} ujian alat penukar`);

// Buku Bank (terimaan dan pindahan) dan Penyata Kewangan. Bendahari menulis dan menerbitkan; pengurusan membaca draf;
// ahli hanya membaca penyata yang DITERBITKAN (salinan tetap, tanpa nama penerima, rujukan atau nombor rekod).
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, myToday, myYear, isDate, noFormula, rm, URUS } from '../lib/util.js';
import { reserveRefs } from '../lib/counters.js';
import { kiraPenyata, semakBaki } from '../lib/penyata.js';

const JENIS = ['Baki awal', 'Yuran', 'Dividen', 'Terimaan lain', 'Pindahan'];
const LALAI = { 'Baki awal': 'Baki dibawa ke hadapan', Yuran: 'Yuran Guru Takmir', Dividen: 'Dividen', Pindahan: '' };
const AKAUN = ['Bank', 'Tunai'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_IMPORT = 400;

const tarikhOk = (t) => isDate(t) && t >= '2020-01-01' && t <= myToday();
const senOk = (n, min) => Number.isInteger(n) && n >= min && n <= 1000000000;

function tahunSah(v) {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2020 || y > myYear()) throw bad('Tahun tidak sah.');
  return y;
}

/** Semak satu entri buku. Pulangkan { ralat } atau { d }. */
function entri(b) {
  const jenis = String(b.jenis || ''); const akaun = String(b.akaun || 'Bank'); const tarikh = String(b.tarikh || ''); const sen = b.jumlah_sen;
  if (!JENIS.includes(jenis)) return { ralat: 'Pilih jenis rekod.' };
  if (!AKAUN.includes(akaun)) return { ralat: 'Pilih Bank atau Tunai.' };
  if (!tarikhOk(tarikh)) return { ralat: 'Tarikh tidak sah (tidak boleh tarikh akan datang).' };
  if (jenis === 'Baki awal' && tarikh.slice(8) !== '01') return { ralat: 'Baki awal mesti pada 1 hari bulan.' };
  if (!senOk(sen, jenis === 'Baki awal' ? 0 : 1)) return { ralat: 'Jumlah tidak sah.' };
  const perkara = noFormula(b.perkara).replace(/\s+/g, ' ').slice(0, 200) || LALAI[jenis] || '';
  if (jenis === 'Terimaan lain' && perkara.length < 3) return { ralat: 'Perkara wajib diisi.' };
  return { d: { tarikh, jenis, akaun, perkara, jumlah_sen: sen } };
}

const bakiAwal = async (env) => (await env.DB.prepare("SELECT akaun, tarikh FROM buku_akaun WHERE jenis = 'Baki awal' AND status = 'Sah'").all()).results;

/** Semakan yang bergantung pada baki awal sedia ada. */
async function semakMula(env, d) {
  const awal = await bakiAwal(env);
  if (d.jenis === 'Baki awal') {
    if (awal.some((x) => x.akaun === d.akaun)) throw new HttpError(409, 'SUDAH_WUJUD', `Baki awal ${d.akaun} sudah ada. Batalkan yang lama dahulu.`);
    if (awal.length && awal[0].tarikh !== d.tarikh) throw bad(`Tarikh baki awal Bank dan Tunai mesti sama (${awal[0].tarikh}).`);
    if (await env.DB.prepare("SELECT 1 AS x FROM buku_akaun WHERE status = 'Sah' AND jenis != 'Baki awal' AND tarikh < ? LIMIT 1").bind(d.tarikh).first()) throw bad('Ada rekod Buku Bank yang lebih awal daripada tarikh ini.');
  } else {
    if (!awal.length) throw bad('Isi baki awal dahulu.');
    if (d.tarikh < awal[0].tarikh) throw bad(`Tarikh sebelum baki awal (${awal[0].tarikh}).`);
  }
}

export async function listBuku(request, env) {
  const s = await requireAuth(request, env, URUS);
  const tahun = tahunSah(new URL(request.url).searchParams.get('tahun') || myYear());
  const r = await env.DB.prepare(`SELECT b.id, b.tarikh, b.jenis, b.akaun, b.perkara, b.jumlah_sen, b.status, b.sebab_batal, u.nama_paparan AS oleh FROM buku_akaun b LEFT JOIN users u ON u.id = b.created_by
    WHERE b.tarikh >= ? AND b.tarikh <= ? ORDER BY b.tarikh DESC, b.created_at DESC, b.id`).bind(`${tahun}-01-01`, `${tahun}-12-31`).all();
  const awal = await bakiAwal(env);
  const p = kiraPenyata(await sumber(env, myYear()), myYear(), Number(myToday().slice(5, 7)));
  return json({ ok: true, tahun, mula: awal.length ? awal[0].tarikh : null, ada_awal: awal.map((x) => x.akaun), baki: p ? p.baki_akhir : null, nota: p ? semakBaki(p) : [], boleh_urus: s.role === 'bendahari', items: r.results });
}

export async function createBuku(request, env) {
  const s = await requireAuth(request, env, ['bendahari']);
  const b = await readJson(request, 8 * 1024);
  const id = String(b.id || ''); if (!UUID.test(id)) throw bad('ID rekod tidak sah.');
  const { ralat, d } = entri(b); if (ralat) throw bad(ralat);
  if (await env.DB.prepare('SELECT 1 AS x FROM buku_akaun WHERE id = ?').bind(id).first()) return json({ ok: true, id, sudah: true });
  await semakMula(env, d);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO buku_akaun (id, tarikh, jenis, akaun, perkara, jumlah_sen, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)').bind(id, d.tarikh, d.jenis, d.akaun, d.perkara, d.jumlah_sen, s.user_id, nowIso()),
    auditStmt(env, { user_id: s.user_id, tindakan: 'REKOD_BUKU_BANK', entiti: 'buku_akaun', entiti_id: id, ringkasan: `${d.jenis} ${d.akaun} ${d.tarikh} ${rm(d.jumlah_sen)}`, ip: s.ip }),
  ]);
  return json({ ok: true, id }, 201);
}

export async function batalBuku(request, env, id) {
  const s = await requireAuth(request, env, ['bendahari']);
  const sebab = noFormula((await readJson(request)).sebab).slice(0, 200);
  if (sebab.length < 5) throw bad('Sebab pembatalan wajib diisi (sekurang-kurangnya 5 aksara).');
  const r = await env.DB.prepare("UPDATE buku_akaun SET status = 'Dibatalkan', sebab_batal = ?, dibatal_oleh = ?, dibatal_pada = ? WHERE id = ? AND status = 'Sah' RETURNING jenis, tarikh, jumlah_sen").bind(sebab, s.user_id, nowIso(), id).first();
  if (!r) throw new HttpError(409, 'SUDAH_DIPROSES', 'Rekod tidak dijumpai atau sudah dibatalkan.');
  await auditStmt(env, { user_id: s.user_id, tindakan: 'BATAL_BUKU_BANK', entiti: 'buku_akaun', entiti_id: id, ringkasan: `${r.jenis} ${r.tarikh} ${rm(r.jumlah_sen)}: ${sebab}`, ip: s.ip }).run();
  return json({ ok: true });
}

/**
 * POST /api/buku/import { entri: [{jenis, akaun, tarikh, perkara, jumlah_sen}], belanja: [{tarikh, akaun, perihal, kategori_id, rujukan, jumlah_sen}], dry_run }
 * Rekod yang sudah ada (tarikh, jumlah dan jenis sama) dilangkau, jadi fail yang sama boleh diimport semula selepas ditambah.
 */
export async function importBuku(request, env) {
  const s = await requireAuth(request, env, ['bendahari']);
  const b = await readJson(request, 256 * 1024);
  const E = Array.isArray(b.entri) ? b.entri : []; const L = Array.isArray(b.belanja) ? b.belanja : [];
  if (!E.length && !L.length) throw bad('Tiada rekod untuk diimport.');
  if (E.length + L.length > MAX_IMPORT) throw bad(`Maksimum ${MAX_IMPORT} rekod setiap kali.`);
  const [adaE, adaL, kat] = await env.DB.batch([
    env.DB.prepare("SELECT tarikh, jenis, akaun, jumlah_sen FROM buku_akaun WHERE status = 'Sah'"),
    env.DB.prepare("SELECT tarikh, jumlah_sen FROM expenses WHERE status = 'Sah'"),
    env.DB.prepare('SELECT id FROM expense_categories WHERE aktif = 1'),
  ]);
  const kira = (rows, kunci) => { const m = new Map(); for (const x of rows) m.set(kunci(x), (m.get(kunci(x)) || 0) + 1); return m; };
  const kE = (x) => (x.jenis === 'Baki awal' ? `awal|${x.akaun}` : `${x.tarikh}|${x.jenis}|${x.akaun}|${x.jumlah_sen}`); const kL = (x) => `${x.tarikh}|${x.jumlah_sen}`;
  const mE = kira(adaE.results, kE); const mL = kira(adaL.results, kL); const katId = new Set(kat.results.map((x) => x.id));
  const sudah = (m, k) => { const n = m.get(k) || 0; if (n) m.set(k, n - 1); return n > 0; };
  const ralat = []; const hasil = { entri: [], belanja: [] }; const baruE = []; const baruL = [];
  E.forEach((x, i) => { const { ralat: r, d } = entri(x || {}); if (r) { ralat.push({ jenis: 'entri', i, mesej: r }); hasil.entri.push('ralat'); return; } const ada = sudah(mE, kE(d)); hasil.entri.push(ada ? 'ada' : 'baru'); if (!ada) baruE.push(d); });
  L.forEach((x, i) => {
    const d = { tarikh: String(x?.tarikh || ''), akaun: x?.akaun === 'Tunai' ? 'Tunai' : 'Bank', perihal: noFormula(x?.perihal).replace(/\s+/g, ' ').slice(0, 200), kategori_id: Number(x?.kategori_id) || 0, rujukan: noFormula(x?.rujukan).slice(0, 60) || null, jumlah_sen: x?.jumlah_sen };
    const r = !tarikhOk(d.tarikh) ? 'Tarikh tidak sah.' : !senOk(d.jumlah_sen, 1) ? 'Jumlah tidak sah.' : d.perihal.length < 3 ? 'Perkara kosong.' : null;
    if (r) { ralat.push({ jenis: 'belanja', i, mesej: r }); hasil.belanja.push('ralat'); return; }
    const ada = sudah(mL, kL(d)); hasil.belanja.push(ada ? 'ada' : 'baru'); if (ada) return;
    if (!katId.has(d.kategori_id)) { ralat.push({ jenis: 'belanja', i, mesej: 'Pilih kategori.' }); return; }
    baruL.push(d);
  });
  const awalAda = adaE.results.filter((x) => x.jenis === 'Baki awal'); const awal = [...awalAda, ...baruE.filter((x) => x.jenis === 'Baki awal')];
  const mula = awal.length ? awal.map((x) => x.tarikh).sort()[0] : null;
  if (!mula) ralat.push({ jenis: 'umum', mesej: 'Fail ini tiada baki awal dan Buku Bank belum ada baki awal.' });
  else if (awal.some((x) => x.tarikh !== mula) || [...baruE, ...baruL, ...adaE.results].some((x) => x.tarikh < mula)) ralat.push({ jenis: 'umum', mesej: `Ada rekod sebelum tarikh baki awal (${mula}).` });
  // Petty cash yang pernah direkod sebagai belanja akan ditolak dua kali jika dipindahkan juga.
  for (const x of baruE) if (x.jenis === 'Pindahan' && (mL.get(kL(x)) || 0) > 0) ralat.push({ jenis: 'umum', mesej: `${rm(x.jumlah_sen)} pada ${x.tarikh} sudah direkod dalam Perbelanjaan. Batalkan rekod itu dahulu, kerana petty cash ialah pindahan dan bukan belanja.` });
  if (b.dry_run === true) return json({ ok: true, dry_run: true, hasil, ralat, baru: baruE.length + baruL.length });
  if (ralat.length) throw new HttpError(400, 'VALIDASI', ralat[0].mesej, { ralat });
  if (!baruE.length && !baruL.length) return json({ ok: true, entri: 0, belanja: 0 });
  const now = nowIso(); const stmts = [];
  const J = (k) => `json_extract(value, '$.${k}')`;
  if (baruE.length) stmts.push(env.DB.prepare(`INSERT INTO buku_akaun (id, tarikh, jenis, akaun, perkara, jumlah_sen, created_by, created_at) SELECT ${['id', 'tarikh', 'jenis', 'akaun', 'perkara', 'jumlah_sen'].map(J).join(', ')}, ?, ? FROM json_each(?)`)
    .bind(s.user_id, now, JSON.stringify(baruE.map((x) => ({ id: crypto.randomUUID(), ...x })))));
  if (baruL.length) {
    const no = await reserveRefs(env, 'belanja', 'BL', 6, baruL.length);
    stmts.push(env.DB.prepare(`INSERT INTO expenses (id, no_belanja, tarikh, kategori_id, perihal, jumlah_sen, rujukan, akaun, created_by, created_at) SELECT ${['id', 'no', 'tarikh', 'kategori_id', 'perihal', 'jumlah_sen', 'rujukan', 'akaun'].map(J).join(', ')}, ?, ? FROM json_each(?)`)
      .bind(s.user_id, now, JSON.stringify(baruL.map((x, i) => ({ id: crypto.randomUUID(), no: no(i), ...x })))));
  }
  stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'IMPORT_BUKU_BANK', entiti: 'buku_akaun', ringkasan: `${baruE.length} rekod buku, ${baruL.length} belanja`, ip: s.ip }));
  await env.DB.batch(stmts);
  return json({ ok: true, entri: baruE.length, belanja: baruL.length }, 201);
}

// ---------- Penyata ----------
async function sumber(env, tahun) {
  const akhir = `${tahun}-12-31`;
  const [a, b, c] = await env.DB.batch([
    env.DB.prepare("SELECT tarikh, jenis, akaun, perkara, jumlah_sen FROM buku_akaun WHERE status = 'Sah' AND tarikh <= ? ORDER BY tarikh, created_at, id").bind(akhir),
    env.DB.prepare("SELECT e.tarikh, e.akaun, e.perihal, k.nama AS kategori, e.jumlah_sen FROM expenses e JOIN expense_categories k ON k.id = e.kategori_id WHERE e.status = 'Sah' AND e.tarikh <= ? ORDER BY e.tarikh, e.no_belanja").bind(akhir),
    env.DB.prepare("SELECT bayar_tarikh AS tarikh, bayar_akaun AS akaun, jumlah_diluluskan_sen AS jumlah_sen FROM claims WHERE status = 'Dibayar' AND bayar_tarikh <= ?").bind(akhir),
  ]);
  return { buku: a.results, belanja: b.results, tuntutan: c.results };
}
const hingga = (tahun) => (tahun === myYear() ? Number(myToday().slice(5, 7)) : 12);

export async function listPenyata(request, env) {
  const s = await requireAuth(request, env);
  const r = await env.DB.prepare('SELECT data_json, diterbit_pada FROM penyata ORDER BY tahun DESC').all();
  return json({ ok: true, boleh_draf: URUS.includes(s.role), boleh_terbit: s.role === 'bendahari', items: r.results.map((x) => ({ ...JSON.parse(x.data_json), diterbit_pada: x.diterbit_pada })) });
}

export async function drafPenyata(request, env, thn) {
  const s = await requireAuth(request, env, URUS);
  const tahun = tahunSah(thn);
  const data = kiraPenyata(await sumber(env, tahun), tahun, hingga(tahun));
  const [lama, pegawai, kutipan] = await env.DB.batch([
    env.DB.prepare('SELECT data_json, diterbit_pada FROM penyata WHERE tahun = ?').bind(tahun),
    env.DB.prepare("SELECT role, nama_paparan FROM users WHERE aktif = 1 AND role IN ('bendahari','su','ydp') ORDER BY created_at DESC"),
    env.DB.prepare("SELECT CAST(substr(tarikh_bayar, 6, 2) AS INTEGER) AS b, SUM(jumlah_sen) AS sen FROM payments WHERE status = 'Diluluskan' AND substr(tarikh_bayar, 1, 4) = ? GROUP BY b").bind(String(tahun)),
  ]);
  const terbit = lama.results[0] ? JSON.parse(lama.results[0].data_json) : null;
  const akhir = (await env.DB.prepare('SELECT data_json FROM penyata ORDER BY tahun DESC LIMIT 1').first())?.data_json;
  const tandatangan = terbit?.tandatangan || (akhir && JSON.parse(akhir).tandatangan) || Object.fromEntries(pegawai.results.map((x) => [x.role, x.nama_paparan]));
  const keluar = { ok: true, tahun, data, nota: data ? semakBaki(data) : [], tandatangan: { bendahari: '', su: '', ydp: '', ...tandatangan }, diterbit: terbit ? { hingga_bulan: terbit.hingga_bulan, pada: lama.results[0].diterbit_pada, berubah: berubah(terbit, data) } : null };
  if (s.role === 'bendahari' && data) {
    // Banding yuran masuk (Buku Bank) dengan rekod bayaran ahli yang diluluskan. Untuk semakan Bendahari sahaja.
    const yuran = await env.DB.prepare("SELECT CAST(substr(tarikh, 6, 2) AS INTEGER) AS b, SUM(jumlah_sen) AS sen FROM buku_akaun WHERE status = 'Sah' AND jenis = 'Yuran' AND substr(tarikh, 1, 4) = ? GROUP BY b").bind(String(tahun)).all();
    const cari = (r, m) => r.results.find((x) => x.b === m)?.sen || 0;
    keluar.semakan = data.bulan.map((x) => ({ bulan: x.bulan, bank: cari(yuran, x.bulan), rekod: cari(kutipan, x.bulan) }));
  }
  return json(keluar);
}

/** Adakah angka bagi bulan yang diterbitkan sudah berubah? */
function berubah(terbit, data) {
  if (!data) return true;
  return JSON.stringify(terbit.bulan) !== JSON.stringify(data.bulan.filter((x) => x.bulan <= terbit.hingga_bulan));
}

/** POST /api/penyata/:tahun { hingga_bulan, baki_bank_sen, baki_tunai_sen, tandatangan: {bendahari, su, ydp} } */
export async function terbitPenyata(request, env, thn) {
  const s = await requireAuth(request, env, ['bendahari']);
  const tahun = tahunSah(thn); const b = await readJson(request, 8 * 1024);
  const h = Number(b.hingga_bulan);
  if (!Number.isInteger(h) || h < 1 || h > hingga(tahun)) throw bad('Bulan tidak sah.');
  const data = kiraPenyata(await sumber(env, tahun), tahun, h);
  if (!data) throw bad('Isi baki awal di Buku Bank dahulu.');
  if (b.baki_bank_sen !== data.baki_akhir.Bank || b.baki_tunai_sen !== data.baki_akhir.Tunai) throw bad('Angka sudah berubah sejak draf dibuka. Semak semula draf sebelum terbit.');
  if (data.bulan.some((x) => x.baki_akhir.Bank < 0 || x.baki_akhir.Tunai < 0)) throw bad('Ada baki negatif. Betulkan rekod dahulu.');
  data.tandatangan = Object.fromEntries(['bendahari', 'su', 'ydp'].map((k) => [k, noFormula(b.tandatangan?.[k]).replace(/\s+/g, ' ').slice(0, 100)]));
  if (Object.values(data.tandatangan).some((x) => x.length < 3)) throw bad('Isi nama ketiga-tiga penandatangan.');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO penyata (tahun, data_json, diterbit_oleh, diterbit_pada) VALUES (?,?,?,?) ON CONFLICT(tahun) DO UPDATE SET data_json = excluded.data_json, diterbit_oleh = excluded.diterbit_oleh, diterbit_pada = excluded.diterbit_pada')
      .bind(tahun, JSON.stringify(data), s.user_id, nowIso()),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TERBIT_PENYATA', entiti: 'penyata', entiti_id: String(tahun), ringkasan: `hingga bulan ${h}, bank ${rm(data.baki_akhir.Bank)}, tunai ${rm(data.baki_akhir.Tunai)}`, ip: s.ip }),
  ]);
  return json({ ok: true });
}

export async function tarikPenyata(request, env, thn) {
  const s = await requireAuth(request, env, ['bendahari']);
  await readJson(request);
  const r = await env.DB.prepare('DELETE FROM penyata WHERE tahun = ?').bind(Number(thn)).run();
  if (!r.meta.changes) throw notFound('Penyata tidak dijumpai.');
  await auditStmt(env, { user_id: s.user_id, tindakan: 'TARIK_PENYATA', entiti: 'penyata', entiti_id: String(thn), ip: s.ip }).run();
  return json({ ok: true });
}

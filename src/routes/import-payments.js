// S-18 Import Rekod Bayaran Lama (F-10, BSD s.7). Admin sahaja. Tiada resit dijana.
import { json, readJson, bad, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { normalizeIc, isValidIc, maskIc, nowIso, myToday, isDate, noFormula, placeholders } from '../lib/util.js';
import { reserveRefs } from '../lib/counters.js';
import { guardStmt, isGuardError, ansuranStmt, itemsStmt, terapStmt } from '../lib/payments.js';
import { peruntuk, bakiBulan, bakiTahun, tahunBersih, bahagiPenuh, bahagian } from '../lib/peruntukan.js';

/** "60", "60.00", "RM 60.50", 60 -> sen. */
export function parseRm(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : NaN;
  const s = String(v ?? '').replace(/rm/i, '').replace(/[,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}

/** Tarikh dari Excel: YYYY-MM-DD, DD/MM/YYYY atau nombor siri Excel. */
export function parseTarikh(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  if (isDate(s)) return s;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) { const d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (isDate(d)) return d; }
  return null;
}

const STATUS_IMPORT = { '': '', jelas: 'Jelas', penuh: 'Jelas', selesai: 'Jelas', separa: 'Separa', sebahagian: 'Separa' };
const teks = (sen) => 'RM' + (sen / 100).toFixed(2);

/**
 * POST /api/payments/import { rows:[{baris, ic, tahun, bulan, jumlah, tarikh_bayar, kaedah, rujukan, status}], dry_run, batch_id, nama_fail, selesai }
 * Bulan kosong = bayaran bagi tahun itu. Status Jelas = tahun dianggap selesai (jumlah kosong = baki ikut kadar);
 * Separa = sebahagian; kosong = automatik (cukup baki = jelas, kurang = sebahagian).
 * Tarikh kosong hanya dengan Status: direkod sebagai baki pembukaan (tidak masuk kutipan bertarikh).
 * Setiap ralat ada `sudah`: true jika bayaran itu sudah ada dalam sistem (bukan masalah), supaya fail penuh boleh disemak semula.
 * Beberapa baris bagi ahli dan tahun yang sama diproses ikut susunan; pelayar menghantarnya dalam satu kumpulan.
 */
export async function importPayments(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  const b = await readJson(request, 256 * 1024);
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (!rows.length || rows.length > 50) throw bad('Hantar 1 hingga 50 baris setiap kali.');

  const clean = rows.map((r, i) => {
    const ralat = [];
    const ic = normalizeIc(noFormula(r.ic));
    const tahun = Number(r.tahun);
    const bulanRaw = String(r.bulan ?? '').trim();
    const bulan = bulanRaw === '' ? null : Number(bulanRaw);
    const sen = parseRm(r.jumlah);
    const tarikh = parseTarikh(r.tarikh_bayar);
    if (!isValidIc(ic)) ralat.push('IC tidak sah');
    if (!Number.isInteger(tahun) || tahun < 2020 || tahun > 2100) ralat.push('Tahun tidak sah');
    if (bulan !== null && (!Number.isInteger(bulan) || bulan < 1 || bulan > 12)) ralat.push('Bulan mesti 1-12 atau kosong (tahunan)');
    const status = STATUS_IMPORT[String(r.status ?? '').trim().toLowerCase()];
    if (status === undefined) ralat.push('Status bayaran mesti Jelas, Separa atau kosong');
    const tiadaJumlah = String(r.jumlah ?? '').trim() === '';
    if (tiadaJumlah ? status !== 'Jelas' : !Number.isFinite(sen) || sen <= 0) ralat.push(status === 'Separa' && tiadaJumlah ? 'Jumlah wajib bagi bayaran Separa' : 'Jumlah tidak sah');
    const tiadaTarikh = String(r.tarikh_bayar ?? '').trim() === '';
    if (!tarikh && !(tiadaTarikh && status)) ralat.push('Tarikh bayar tidak sah (DD/MM/YYYY)');
    else if (tarikh && (tarikh > myToday() || tarikh < '2015-01-01')) ralat.push('Tarikh bayar akan datang atau terlalu lama');
    return { baris: Number(r.baris) || i + 1, ic, tahun, bulan, status, sen: tiadaJumlah ? null : sen, tarikh, kaedah: noFormula(r.kaedah).slice(0, 40), rujukan: noFormula(r.rujukan).slice(0, 60), ralat };
  });

  // Padankan IC -> member
  const ics = [...new Set(clean.filter((c) => isValidIc(c.ic)).map((c) => c.ic))];
  const memByIc = new Map();
  if (ics.length) {
    const r = await env.DB.prepare(`SELECT id, ic_no FROM members WHERE ic_no IN (${placeholders(ics.length)})`).bind(...ics).all();
    for (const m of r.results) memByIc.set(m.ic_no, m.id);
  }
  // Due Belum Bayar bagi setiap (member, tahun)
  const pairs = [...new Set(clean.filter((c) => memByIc.has(c.ic) && !c.ralat.length).map((c) => `${memByIc.get(c.ic)}|${c.tahun}`))];
  const dueMap = new Map(); // key -> [{id, bulan, status, jumlah_sen, dibayar_sen}]
  const sudah = new Set(); // bayaran separa yang pernah diimport: elak kiraan dua kali jika fail dimuat naik semula
  const dibayar = new Set(); // bulan yang sudah Dibayar dalam sistem SEBELUM fail ini (bukan oleh baris lain dalam fail)
  const kunci = (mid, c, sen) => [mid, c.tahun, sen, c.tarikh || '', c.ekor].join('|');
  for (let i = 0; i < pairs.length; i += 40) {
    const chunk = pairs.slice(i, i + 40);
    const cond = chunk.map(() => '(member_id = ? AND tahun = ?)').join(' OR ');
    const binds = chunk.flatMap((p) => { const [m, y] = p.split('|'); return [m, Number(y)]; });
    const [r, lama] = await env.DB.batch([
      env.DB.prepare(`SELECT id, member_id, tahun, bulan, status, jumlah_sen, dibayar_sen FROM fee_dues WHERE ${cond}`).bind(...binds),
      env.DB.prepare(`SELECT member_id, tahun, jumlah_sen, tarikh_bayar, catatan_guru FROM payments WHERE kaedah = 'Import' AND separa = 1 AND status = 'Diluluskan' AND (${cond})`).bind(...binds),
    ]);
    for (const d of r.results) { if (d.status === 'Dibayar') dibayar.add(d.id); const k = `${d.member_id}|${d.tahun}`; (dueMap.get(k) || dueMap.set(k, []).get(k)).push(d); }
    for (const p of lama.results) sudah.add(kunci(p.member_id, { tahun: p.tahun, tarikh: p.tarikh_bayar, ekor: String(p.catatan_guru || '').replace(/^Import [0-9a-f]{8}/, '') }, p.jumlah_sen));
  }
  const kadar = Object.fromEntries((await env.DB.prepare('SELECT tahun, kadar_tahunan_sen FROM fee_rates WHERE aktif = 1').all()).results.map((x) => [x.tahun, x.kadar_tahunan_sen]));
  const claimed = new Set(); const nampak = new Set();
  const asal = new Map(); // keadaan dues sebelum import, untuk guard
  for (const c of clean) {
    if (c.ralat.length) continue;
    const mid = memByIc.get(c.ic);
    if (!mid) { c.ralat.push('IC tiada dalam senarai guru'); continue; }
    c.member_id = mid;
    c.ekor = `${c.bulan === null ? '' : ' · bulan ' + c.bulan}${c.kaedah ? ' · ' + c.kaedah : ''}${c.rujukan ? ' · ' + c.rujukan : ''}`;
    const dues = dueMap.get(`${mid}|${c.tahun}`) || [];
    if (!dues.length) { c.ralat.push(`Jadual yuran ${c.tahun} belum dijana untuk guru ini`); continue; }
    if (c.sen !== null && (nampak.has(kunci(mid, c, c.sen)) || sudah.has(kunci(mid, c, c.sen)))) { c.sudah = sudah.has(kunci(mid, c, c.sen)); c.ralat.push('Baris sama sudah ada (bertindih atau pernah diimport)'); continue; }
    const target = c.bulan === null ? dues.filter((d) => d.status === 'Belum Bayar') : dues.filter((d) => d.bulan === c.bulan);
    if (!target.length) { c.sudah = c.bulan === null && dues.some((d) => dibayar.has(d.id)) && dues.every((d) => dibayar.has(d.id) || d.status === 'Dikecualikan'); c.ralat.push(c.bulan === null ? 'Tiada bulan Belum Bayar dalam tahun ini' : 'Bulan di luar tempoh keahlian'); continue; }
    if (target.some((d) => claimed.has(d.id))) { c.ralat.push('Bertindih dengan baris lain dalam fail'); continue; }
    if (target.some((d) => d.status !== 'Belum Bayar')) { c.sudah = dibayar.has(target[0].id); c.ralat.push(`Bulan ${c.bulan} sudah ${target[0].status}`); continue; }
    const bersih = c.bulan === null && tahunBersih(dues, kadar[c.tahun]);
    const baki = c.bulan === null ? bakiTahun(dues, kadar[c.tahun]) : bakiBulan(target[0]);
    if (c.sen === null) { c.sen = baki; if (baki <= 0) { c.ralat.push('Tiada baki untuk dijelaskan'); continue; } }
    if (c.sen !== baki) c.amaran = c.sen > baki ? `Jumlah berbeza dengan kadar (baki ${teks(baki)})` : c.status === 'Jelas' ? `Ditanda Jelas walaupun kurang ${teks(baki - c.sen)} daripada kadar` : `Direkod sebahagian, baki ${teks(baki - c.sen)}`;
    nampak.add(kunci(mid, c, c.sen));
    c.separa = c.sen < baki && c.status !== 'Jelas';
    for (const d of target) if (!asal.has(d.id)) asal.set(d.id, d.dibayar_sen);
    if (c.separa) {
      c.items = c.bulan === null ? peruntuk(dues, kadar, c.sen).items : [[target[0].id, c.sen]];
      c.ansuran = bersih;
      if (bersih) for (const d of dues) d.jumlah_sen = bahagian(kadar[c.tahun], d.bulan, 12);
      for (const [id, x] of c.items) { const d = dues.find((y) => y.id === id); d.dibayar_sen += x; if (d.dibayar_sen >= d.jumlah_sen) d.status = 'Dibayar'; }
    } else {
      c.items = bahagiPenuh(target, c.sen);
      for (const d of target) { d.status = 'Dibayar'; claimed.add(d.id); }
    }
  }
  const valid = clean.filter((c) => !c.ralat.length);
  const errs = clean.filter((c) => c.ralat.length).map((c) => ({ baris: c.baris, ic: isValidIc(c.ic) ? maskIc(c.ic) : String(c.ic).slice(0, 14), ralat: c.ralat.join('; '), sudah: !!c.sudah }));
  const amaran = valid.filter((c) => c.amaran).map((c) => ({ baris: c.baris, amaran: c.amaran }));
  const jumlahSah = valid.reduce((a, c) => a + c.sen, 0);
  const per_tahun = {}; for (const c of valid) per_tahun[c.tahun] = (per_tahun[c.tahun] || 0) + c.sen;
  if (b.dry_run) return json({ ok: true, sah: valid.length, bil_separa: valid.filter((c) => c.separa).length, jumlah_sah_sen: jumlahSah, per_tahun, ralat: errs, amaran });

  const now = nowIso();
  let batchId = String(b.batch_id || '');
  const stmts = [];
  if (!batchId) {
    batchId = crypto.randomUUID();
    stmts.push(env.DB.prepare("INSERT INTO import_batches (id, jenis, nama_fail, bil_baris, bil_berjaya, bil_ralat, ralat_json, oleh_user_id, masa) VALUES (?, 'bayaran', ?, 0, 0, 0, '[]', ?, ?)")
      .bind(batchId, noFormula(b.nama_fail).slice(0, 150) || null, s.user_id, now));
  } else {
    const ib = await env.DB.prepare("SELECT oleh_user_id FROM import_batches WHERE id = ? AND jenis = 'bayaran'").bind(batchId).first();
    if (!ib || ib.oleh_user_id !== s.user_id) throw bad('Kelompok import tidak sah.');
  }
  const ref = valid.length ? await reserveRefs(env, 'import', 'IM', 6, valid.length) : null;
  // Data mesti masih sama seperti semasa disemak (cth tiada bayaran online masuk di antaranya).
  if (asal.size) {
    const j = JSON.stringify([...asal]);
    stmts.push(guardStmt(env, `(SELECT COUNT(*) FROM fee_dues d JOIN json_each(?) j ON d.id = json_extract(j.value, '$[0]')
      WHERE +d.status = 'Belum Bayar' AND d.dibayar_sen = json_extract(j.value, '$[1]')) != ?`, [j, asal.size]));
  }
  valid.forEach((c, i) => {
    const pid = crypto.randomUUID();
    if (c.ansuran) stmts.push(ansuranStmt(env, c.member_id, c.tahun));
    stmts.push(env.DB.prepare(
      `INSERT INTO payments (id, rujukan, member_id, kaedah, skop, tahun, jumlah_sen, status, tarikh_bayar, catatan_guru, disemak_oleh, disemak_pada, created_at, separa, cara)
       VALUES (?,?,?,'Import',?,?,?,'Diluluskan',?,?,?,?,?,?,?)`
    ).bind(pid, ref(i), c.member_id, c.bulan === null && !c.separa ? 'Tahunan' : 'Bulanan', c.tahun, c.sen, c.tarikh, `Import ${batchId.slice(0, 8)}${c.ekor}`, s.user_id, now, now, c.separa ? 1 : 0, c.kaedah || null));
    stmts.push(itemsStmt(env, pid, c.items));
    stmts.push(terapStmt(env, { paymentId: pid, cara: 'Import', tarikh: c.tarikh, dariStatus: 'Belum Bayar' }));
  });
  stmts.push(env.DB.prepare(
    `UPDATE import_batches SET bil_baris = bil_baris + ?, bil_berjaya = bil_berjaya + ?, bil_ralat = bil_ralat + ?,
       ralat_json = CASE WHEN length(ralat_json) > 60000 THEN ralat_json ELSE json_insert(ralat_json, '$[#]', json(?)) END WHERE id = ?`
  ).bind(rows.length, valid.length, errs.length, JSON.stringify(errs), batchId));
  if (b.selesai) stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'IMPORT_BAYARAN', entiti: 'import_batches', entiti_id: batchId, ringkasan: `fail ${noFormula(b.nama_fail).slice(0, 80)}`, ip: s.ip }));
  try { await env.DB.batch(stmts); } catch (e) {
    if (isGuardError(e)) throw new HttpError(409, 'DATA_BERUBAH', 'Rekod yuran berubah semasa import. Semak semula fail dan cuba lagi.');
    throw e;
  }
  return json({ ok: true, batch_id: batchId, berjaya: valid.length, jumlah_sen: jumlahSah, per_tahun, ralat: errs, amaran });
}

/** Jumlah import per tahun untuk semakan selepas import (dibandingkan dengan jumlah dalam fail). */
export async function importTotals(request, env) {
  await requireAuth(request, env, ['admin']);
  const id = new URL(request.url).searchParams.get('batch_id') || '';
  const r = await env.DB.prepare(
    `SELECT tahun, COUNT(*) AS bil, SUM(jumlah_sen) AS jumlah_sen, SUM(separa) AS bil_separa, SUM(tarikh_bayar IS NULL) AS bil_tanpa_tarikh, COUNT(DISTINCT member_id) AS bil_guru
       FROM payments WHERE kaedah = 'Import' AND catatan_guru LIKE ? GROUP BY tahun ORDER BY tahun`
  ).bind(`Import ${id.slice(0, 8)}%`).all();
  return json({ ok: true, items: r.results });
}

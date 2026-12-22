// S-18 Import Rekod Bayaran Lama (F-10, BSD s.7). Admin sahaja. Tiada resit dijana.
import { json, readJson, bad } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { normalizeIc, isValidIc, maskIc, nowIso, isDate, noFormula, placeholders } from '../lib/util.js';
import { reserveRefs } from '../lib/counters.js';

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

/**
 * POST /api/payments/import { rows:[{baris, ic, tahun, bulan, jumlah, tarikh_bayar, kaedah, rujukan}], dry_run, batch_id, nama_fail, selesai }
 * Bulan kosong = bayaran tahunan (semua bulan Belum Bayar dalam tahun itu).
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
    if (!Number.isFinite(sen) || sen <= 0) ralat.push('Jumlah tidak sah');
    if (!tarikh) ralat.push('Tarikh bayar tidak sah (DD/MM/YYYY)');
    return { baris: Number(r.baris) || i + 1, ic, tahun, bulan, sen, tarikh, kaedah: noFormula(r.kaedah).slice(0, 40), rujukan: noFormula(r.rujukan).slice(0, 60), ralat };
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
  const dueMap = new Map(); // key -> [{id, bulan, status, jumlah_sen}]
  for (let i = 0; i < pairs.length; i += 40) {
    const chunk = pairs.slice(i, i + 40);
    const cond = chunk.map(() => '(member_id = ? AND tahun = ?)').join(' OR ');
    const binds = chunk.flatMap((p) => { const [m, y] = p.split('|'); return [m, Number(y)]; });
    const r = await env.DB.prepare(`SELECT id, member_id, tahun, bulan, status, jumlah_sen FROM fee_dues WHERE ${cond}`).bind(...binds).all();
    for (const d of r.results) { const k = `${d.member_id}|${d.tahun}`; (dueMap.get(k) || dueMap.set(k, []).get(k)).push(d); }
  }
  const claimed = new Set();
  for (const c of clean) {
    if (c.ralat.length) continue;
    const mid = memByIc.get(c.ic);
    if (!mid) { c.ralat.push('IC tiada dalam senarai guru'); continue; }
    c.member_id = mid;
    const dues = dueMap.get(`${mid}|${c.tahun}`) || [];
    if (!dues.length) { c.ralat.push(`Jadual yuran ${c.tahun} belum dijana untuk guru ini`); continue; }
    const target = c.bulan === null ? dues.filter((d) => d.status === 'Belum Bayar') : dues.filter((d) => d.bulan === c.bulan);
    if (!target.length) { c.ralat.push(c.bulan === null ? 'Tiada bulan Belum Bayar dalam tahun ini' : 'Bulan di luar tempoh keahlian'); continue; }
    if (target.some((d) => d.status !== 'Belum Bayar')) { c.ralat.push(`Bulan ${c.bulan} sudah ${target[0].status}`); continue; }
    if (target.some((d) => claimed.has(d.id))) { c.ralat.push('Bertindih dengan baris lain dalam fail'); continue; }
    target.forEach((d) => claimed.add(d.id));
    c.due_ids = target.map((d) => d.id);
    const jangka = target.reduce((a, d) => a + d.jumlah_sen, 0);
    if (c.bulan !== null && c.sen !== jangka) c.amaran = `Jumlah berbeza dengan kadar (${(jangka / 100).toFixed(2)})`;
  }
  const valid = clean.filter((c) => !c.ralat.length);
  const errs = clean.filter((c) => c.ralat.length).map((c) => ({ baris: c.baris, ic: isValidIc(c.ic) ? maskIc(c.ic) : String(c.ic).slice(0, 14), ralat: c.ralat.join('; ') }));
  const amaran = valid.filter((c) => c.amaran).map((c) => ({ baris: c.baris, amaran: c.amaran }));
  const jumlahSah = valid.reduce((a, c) => a + c.sen, 0);
  if (b.dry_run) return json({ ok: true, sah: valid.length, jumlah_sah_sen: jumlahSah, ralat: errs, amaran });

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
  valid.forEach((c, i) => {
    const pid = crypto.randomUUID();
    const ph = placeholders(c.due_ids.length);
    const nota = `Import ${batchId.slice(0, 8)}${c.kaedah ? ' · ' + c.kaedah : ''}${c.rujukan ? ' · ' + c.rujukan : ''}`;
    stmts.push(env.DB.prepare(
      `INSERT INTO payments (id, rujukan, member_id, kaedah, skop, tahun, jumlah_sen, status, tarikh_bayar, catatan_guru, disemak_oleh, disemak_pada, created_at)
       VALUES (?,?,?,'Import',?,?,?,'Diluluskan',?,?,?,?,?)`
    ).bind(pid, ref(i), c.member_id, c.bulan === null ? 'Tahunan' : 'Bulanan', c.tahun, c.sen, c.tarikh, nota, s.user_id, now, now));
    stmts.push(env.DB.prepare(`INSERT INTO payment_items (payment_id, due_id) SELECT ?, id FROM fee_dues WHERE status = 'Belum Bayar' AND id IN (${ph})`).bind(pid, ...c.due_ids));
    stmts.push(env.DB.prepare(`UPDATE fee_dues SET status = 'Dibayar', cara_bayar = 'Import', payment_id = ?, tarikh_bayar = ? WHERE status = 'Belum Bayar' AND id IN (${ph})`).bind(pid, c.tarikh, ...c.due_ids));
  });
  stmts.push(env.DB.prepare(
    `UPDATE import_batches SET bil_baris = bil_baris + ?, bil_berjaya = bil_berjaya + ?, bil_ralat = bil_ralat + ?,
       ralat_json = CASE WHEN length(ralat_json) > 60000 THEN ralat_json ELSE json_insert(ralat_json, '$[#]', json(?)) END WHERE id = ?`
  ).bind(rows.length, valid.length, errs.length, JSON.stringify(errs), batchId));
  if (b.selesai) stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'IMPORT_BAYARAN', entiti: 'import_batches', entiti_id: batchId, ringkasan: `fail ${noFormula(b.nama_fail).slice(0, 80)}`, ip: s.ip }));
  await env.DB.batch(stmts);
  return json({ ok: true, batch_id: batchId, berjaya: valid.length, jumlah_sen: jumlahSah, ralat: errs, amaran });
}

/** Jumlah import per tahun untuk semakan selepas import (dibandingkan dengan jumlah dalam fail). */
export async function importTotals(request, env) {
  await requireAuth(request, env, ['admin']);
  const id = new URL(request.url).searchParams.get('batch_id') || '';
  const r = await env.DB.prepare(
    `SELECT tahun, COUNT(*) AS bil, SUM(jumlah_sen) AS jumlah_sen, COUNT(DISTINCT member_id) AS bil_guru
       FROM payments WHERE kaedah = 'Import' AND catatan_guru LIKE ? GROUP BY tahun ORDER BY tahun`
  ).bind(`Import ${id.slice(0, 8)}%`).all();
  return json({ ok: true, items: r.results });
}

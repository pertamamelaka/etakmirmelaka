// Fasa 3: kadar yuran (S-17), jana jadual (F-05), jadual yuran (S-09), Yuran Saya (S-10), kecualikan.
import { json, readJson, bad, forbidden, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, myYm, myYear, URUS, noFormula, placeholders, rm, pageNum } from '../lib/util.js';
import { generateStmt, autoExemptStmts } from '../lib/dues.js';

const MAX_SEN = 10_000_000; // RM100,000: had kewarasan

function intSen(v, name) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > MAX_SEN) throw bad(`${name} tidak sah.`);
  return n;
}
function tahunParam(v) {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2020 || y > 2100) throw bad('Tahun tidak sah.');
  return y;
}

// ---------- S-17 ----------
export async function listRates(request, env) {
  await requireAuth(request, env, ['admin', 'bendahari', 'ydp', 'su']);
  const r = await env.DB.prepare(
    `SELECT f.*, (SELECT COUNT(*) FROM fee_dues d WHERE d.tahun = f.tahun) AS bil_baris,
            (SELECT COUNT(DISTINCT member_id) FROM fee_dues d WHERE d.tahun = f.tahun) AS bil_guru
       FROM fee_rates f ORDER BY f.tahun`
  ).all();
  return json({ ok: true, items: r.results });
}

export async function putRate(request, env, tahunStr) {
  const s = await requireAuth(request, env, ['admin']);
  const tahun = tahunParam(tahunStr);
  const b = await readJson(request);
  const tahunan = intSen(b.kadar_tahunan_sen, 'Kadar tahunan');
  const bulanan = intSen(b.kadar_bulanan_sen, 'Kadar bulanan');
  const now = nowIso();
  const stmts = [
    env.DB.prepare(
      `INSERT INTO fee_rates (tahun, kadar_tahunan_sen, kadar_bulanan_sen, aktif, updated_by, updated_at) VALUES (?,?,?,0,?,?)
       ON CONFLICT(tahun) DO UPDATE SET kadar_tahunan_sen = excluded.kadar_tahunan_sen, kadar_bulanan_sen = excluded.kadar_bulanan_sen,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    ).bind(tahun, tahunan, bulanan, s.user_id, now),
  ];
  // Jika jadual sudah dijana: kemas kini jumlah bulan yang belum dibayar (tidak sentuh yang dibayar/menunggu).
  if (bulanan !== null) {
    stmts.push(env.DB.prepare("UPDATE fee_dues SET jumlah_sen = ? WHERE tahun = ? AND status = 'Belum Bayar'").bind(bulanan, tahun));
  }
  stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_KADAR', entiti: 'fee_rates', entiti_id: String(tahun),
    ringkasan: `${tahun}: tahunan ${tahunan === null ? '-' : rm(tahunan)}, bulanan ${bulanan === null ? '-' : rm(bulanan)}`, ip: s.ip }));
  await env.DB.batch(stmts);
  return json({ ok: true });
}

export async function generateYear(request, env, tahunStr) {
  const s = await requireAuth(request, env, ['admin']);
  const tahun = tahunParam(tahunStr);
  const rate = await env.DB.prepare('SELECT * FROM fee_rates WHERE tahun = ?').bind(tahun).first();
  if (!rate || rate.kadar_bulanan_sen === null || rate.kadar_tahunan_sen === null) {
    throw bad('Tetapkan kadar tahunan dan bulanan dahulu sebelum jana jadual.');
  }
  const before = await env.DB.prepare('SELECT COUNT(*) AS n FROM fee_dues WHERE tahun = ?').bind(tahun).first();
  // Satu kenyataan per daerah (kelompok kecil), kemudian selaras pengecualian AUTO. Idempotent.
  const daerah = await env.DB.prepare('SELECT id FROM daerah ORDER BY id').all();
  const stmts = [];
  for (const d of daerah.results) {
    stmts.push(generateStmt(env, tahun, rate.kadar_bulanan_sen, null, d.id));
  }
  stmts.push(...autoExemptStmts(env));
  stmts.push(env.DB.prepare('UPDATE fee_rates SET aktif = 1, updated_by = ?, updated_at = ? WHERE tahun = ?').bind(s.user_id, nowIso(), tahun));
  await env.DB.batch(stmts);
  const after = await env.DB.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT member_id) AS g FROM fee_dues WHERE tahun = ?').bind(tahun).first();
  await env.DB.batch([auditStmt(env, { user_id: s.user_id, tindakan: 'JANA_JADUAL', entiti: 'fee_rates', entiti_id: String(tahun), ringkasan: `${tahun}: +${after.n - before.n} baris`, ip: s.ip })]);
  return json({ ok: true, tahun, baris_baharu: after.n - before.n, jumlah_baris: after.n, bil_guru: after.g });
}

// ---------- S-09 matriks ----------
const PER = 50;
export async function duesMatrix(request, env) {
  await requireAuth(request, env, ['admin', 'ydp', 'su', 'bendahari']);
  const p = new URL(request.url).searchParams;
  const tahun = tahunParam(p.get('tahun') || myYear());
  const daerah = Number(p.get('daerah_id') || 0);
  const q = (p.get('q') || '').trim().slice(0, 100);
  const tapis = p.get('tapis') || ''; // tunggakan | lunas | menunggu
  const page = pageNum(p.get('page'), 1000);
  const ymNow = myYm();

  const where = ['EXISTS (SELECT 1 FROM fee_dues x WHERE x.member_id = m.id AND x.tahun = ?)'];
  const binds = [tahun];
  if (daerah) { where.push('m.daerah_id = ?'); binds.push(daerah); }
  if (q) {
    const digits = q.replace(/[\s-]/g, '');
    if (/^\d{3,12}$/.test(digits)) { where.push('m.ic_no LIKE ?'); binds.push(digits + '%'); }
    else { where.push("m.nama LIKE ? ESCAPE '\\'"); binds.push('%' + q.toUpperCase().replace(/[\\%_]/g, (c) => '\\' + c) + '%'); }
  }
  if (tapis === 'tunggakan') { where.push("EXISTS (SELECT 1 FROM fee_dues x WHERE x.member_id = m.id AND x.tahun = ? AND x.status = 'Belum Bayar' AND x.tahun * 100 + x.bulan <= ?)"); binds.push(tahun, ymNow); }
  if (tapis === 'lunas') { where.push("NOT EXISTS (SELECT 1 FROM fee_dues x WHERE x.member_id = m.id AND x.tahun = ? AND x.status IN ('Belum Bayar','Menunggu Pengesahan'))"); binds.push(tahun); }
  if (tapis === 'menunggu') { where.push("EXISTS (SELECT 1 FROM fee_dues x WHERE x.member_id = m.id AND x.tahun = ? AND x.status = 'Menunggu Pengesahan')"); binds.push(tahun); }
  const w = where.join(' AND ');

  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM members m WHERE ${w}`).bind(...binds).first();
  const mem = await env.DB.prepare(
    `SELECT m.id, m.nama, m.ic_no, m.status, d.nama AS daerah FROM members m JOIN daerah d ON d.id = m.daerah_id
      WHERE ${w} ORDER BY d.id, m.nama LIMIT ${PER} OFFSET ${(page - 1) * PER}`
  ).bind(...binds).all();
  const ids = mem.results.map((m) => m.id);
  const byMember = {};
  if (ids.length) {
    const dues = await env.DB.prepare(
      `SELECT member_id, bulan, status, jumlah_sen FROM fee_dues WHERE tahun = ? AND member_id IN (${placeholders(ids.length)})`
    ).bind(tahun, ...ids).all();
    for (const d of dues.results) (byMember[d.member_id] ||= Array(12).fill(null))[d.bulan - 1] = d.status;
  }
  // Ringkasan untuk keseluruhan tapisan (bukan halaman sahaja); konsisten dengan laporan Fasa 8.
  const sum = await env.DB.prepare(
    `SELECT d.status, COUNT(*) AS n, SUM(d.jumlah_sen) AS sen,
            SUM(CASE WHEN d.status = 'Belum Bayar' AND d.tahun * 100 + d.bulan <= ? THEN d.jumlah_sen ELSE 0 END) AS tertunggak_sen
       FROM fee_dues d JOIN members m ON m.id = d.member_id WHERE d.tahun = ? AND ${w} GROUP BY d.status`
  ).bind(ymNow, tahun, ...binds).all();
  return json({
    ok: true, tahun, page, per_page: PER, total: total.n,
    items: mem.results.map((m) => ({ ...m, ic_no: '******-**-' + m.ic_no.slice(-4), bulan: byMember[m.id] || Array(12).fill(null) })),
    ringkasan: sum.results,
  });
}

// ---------- S-10 / butiran yuran seorang guru ----------
async function memberDues(env, memberId) {
  const m = await env.DB.prepare('SELECT m.id, m.nama, m.status, m.tarikh_status, m.tarikh_mula_yuran, d.nama AS daerah FROM members m JOIN daerah d ON d.id = m.daerah_id WHERE m.id = ?').bind(memberId).first();
  if (!m) throw notFound('Rekod guru tidak dijumpai.');
  const [dues, rates] = await env.DB.batch([
    env.DB.prepare(
      `SELECT d.id, d.tahun, d.bulan, d.jumlah_sen, d.status, d.cara_bayar, d.tarikh_bayar, d.catatan, d.payment_id, p.rujukan, p.kaedah
         FROM fee_dues d LEFT JOIN payments p ON p.id = d.payment_id WHERE d.member_id = ? ORDER BY d.tahun, d.bulan`
    ).bind(memberId),
    env.DB.prepare('SELECT tahun, kadar_tahunan_sen, kadar_bulanan_sen, aktif FROM fee_rates WHERE aktif = 1 ORDER BY tahun'),
  ]);
  const ymNow = myYm();
  const years = {};
  for (const d of dues.results) (years[d.tahun] ||= []).push(d);
  const rateBy = Object.fromEntries(rates.results.map((r) => [r.tahun, r]));
  let tunggakan = 0; let bilTunggak = 0;
  const tahun = Object.keys(years).map(Number).sort((a, b) => a - b).map((y) => {
    const rows = years[y];
    const belum = rows.filter((d) => d.status === 'Belum Bayar');
    for (const d of belum) if (y * 100 + d.bulan <= ymNow) { tunggakan += d.jumlah_sen; bilTunggak++; }
    const r = rateBy[y];
    const bolehTahunan = rows.length === 12 && belum.length === 12 && r && r.kadar_tahunan_sen > 0;
    return {
      tahun: y, bulan: rows, kadar_tahunan_sen: r ? r.kadar_tahunan_sen : null, kadar_bulanan_sen: r ? r.kadar_bulanan_sen : null,
      boleh_tahunan: !!bolehTahunan, baki_sen: belum.reduce((a, d) => a + d.jumlah_sen, 0),
    };
  });
  return { member: m, tahun, tunggakan_sen: tunggakan, bil_bulan_tertunggak: bilTunggak };
}

export async function myDues(request, env) {
  const s = await requireAuth(request, env);
  if (!s.member_id) throw bad('Akaun anda tidak dipautkan dengan rekod guru.');
  return json({ ok: true, ...(await memberDues(env, s.member_id)) });
}

export async function memberDuesApi(request, env, id) {
  const s = await requireAuth(request, env);
  if (!['admin', 'ydp', 'su', 'bendahari'].includes(s.role) && s.member_id !== id) throw forbidden();
  return json({ ok: true, ...(await memberDues(env, id)), boleh_kecuali: s.role === 'admin' });
}

// ---------- Kecualikan (admin) ----------
export async function exemptDues(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  const b = await readJson(request);
  const ids = Array.isArray(b.due_ids) ? [...new Set(b.due_ids.map(String))] : [];
  if (!ids.length || ids.length > 96) throw bad('Pilih 1 hingga 96 bulan.');
  const kecuali = b.kecuali !== false;
  const catatan = noFormula(b.catatan).slice(0, 300);
  if (kecuali && catatan.length < 3) throw bad('Catatan sebab pengecualian wajib diisi.');
  if (/^AUTO:/i.test(catatan)) throw bad('Catatan tidak boleh bermula dengan AUTO:.');
  const st = kecuali
    ? env.DB.prepare(`UPDATE fee_dues SET status = 'Dikecualikan', catatan = ? WHERE status = 'Belum Bayar' AND id IN (${placeholders(ids.length)}) RETURNING id, member_id`).bind(catatan, ...ids)
    : env.DB.prepare(`UPDATE fee_dues SET status = 'Belum Bayar', catatan = NULL WHERE status = 'Dikecualikan' AND id IN (${placeholders(ids.length)}) RETURNING id, member_id`).bind(...ids);
  const res = await st.all();
  const changed = res.results.length;
  const members = [...new Set(res.results.map((r) => r.member_id))];
  await env.DB.batch([auditStmt(env, { user_id: s.user_id, tindakan: kecuali ? 'KECUALI_YURAN' : 'BATAL_KECUALI_YURAN', entiti: 'fee_dues', entiti_id: members.join(',').slice(0, 200),
    ringkasan: `${changed} bulan${kecuali ? ': ' + catatan : ''}`, ip: s.ip })]);
  return json({ ok: true, berubah: changed, dilangkau: ids.length - changed });
}

// ---------- Sebut harga (dipakai Fasa 4 dan 5) ----------
/**
 * Kira jumlah di server. Pulangkan { skop, tahun, due_ids, jumlah_sen }.
 * Tahunan: 12 bulan wujud dan semua Belum Bayar; jumlah = kadar tahunan.
 * Bulanan: senarai due milik guru dan Belum Bayar; jumlah = hasil tambah.
 */
export async function quoteDues(env, memberId, b) {
  const skop = b.skop === 'Tahunan' ? 'Tahunan' : b.skop === 'Bulanan' ? 'Bulanan' : null;
  if (!skop) throw bad('Skop bayaran tidak sah.');
  if (skop === 'Tahunan') {
    const tahun = tahunParam(b.tahun);
    const [rate, rows] = await env.DB.batch([
      env.DB.prepare('SELECT kadar_tahunan_sen FROM fee_rates WHERE tahun = ? AND aktif = 1').bind(tahun),
      env.DB.prepare('SELECT id, status FROM fee_dues WHERE member_id = ? AND tahun = ?').bind(memberId, tahun),
    ]);
    const r = rate.results[0];
    const d = rows.results;
    if (!r || !r.kadar_tahunan_sen) throw bad('Kadar tahunan bagi tahun ini belum ditetapkan.');
    if (d.length !== 12 || d.some((x) => x.status !== 'Belum Bayar')) {
      throw new HttpError(409, 'TAHUNAN_TIDAK_DIBENARKAN', 'Bayaran tahunan hanya dibenarkan jika semua 12 bulan belum dibayar. Sila pilih bulan baki.');
    }
    return { skop, tahun, due_ids: d.map((x) => x.id), jumlah_sen: r.kadar_tahunan_sen };
  }
  const ids = Array.isArray(b.due_ids) ? [...new Set(b.due_ids.map(String))] : [];
  if (!ids.length) throw bad('Pilih sekurang-kurangnya satu bulan.');
  if (ids.length > 96) throw bad('Maksimum 96 bulan bagi satu bayaran.');
  const rows = await env.DB.prepare(`SELECT id, member_id, status, jumlah_sen, tahun FROM fee_dues WHERE id IN (${placeholders(ids.length)})`).bind(...ids).all();
  if (rows.results.length !== ids.length || rows.results.some((x) => x.member_id !== memberId)) throw bad('Bulan dipilih tidak sah.');
  if (rows.results.some((x) => x.status !== 'Belum Bayar')) throw new HttpError(409, 'SUDAH_DIPROSES', 'Sebahagian bulan dipilih sudah dibayar atau sedang menunggu pengesahan. Muat semula halaman.');
  const jumlah = rows.results.reduce((a, x) => a + x.jumlah_sen, 0);
  if (jumlah <= 0) throw bad('Jumlah bayaran mesti lebih daripada RM0.');
  const years = [...new Set(rows.results.map((x) => x.tahun))];
  return { skop, tahun: years.length === 1 ? years[0] : null, due_ids: ids, jumlah_sen: jumlah };
}

export async function quoteApi(request, env) {
  const s = await requireAuth(request, env);
  const b = await readJson(request);
  const memberId = b.member_id && URUS.includes(s.role) ? String(b.member_id) : s.member_id;
  if (!memberId) throw bad('Akaun anda tidak dipautkan dengan rekod guru.');
  const q = await quoteDues(env, memberId, b);
  return json({ ok: true, skop: q.skop, tahun: q.tahun, bil_bulan: q.due_ids.length, jumlah_sen: q.jumlah_sen });
}

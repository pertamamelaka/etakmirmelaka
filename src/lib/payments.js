// Logik bayaran dikongsi: tuntut bulan yuran secara atomik, muktamadkan (Diluluskan + resit), lepaskan.
import { myToday, myYear } from './util.js';
import { randomCode } from './crypto.js';
import { auditStmt } from './audit.js';

// Kenyataan "guard": gagal (CHECK bulan BETWEEN 1 AND 12) jika syarat dipenuhi -> seluruh batch D1 dibatalkan.
export function guardStmt(env, conditionSql, binds) {
  return env.DB.prepare(
    `INSERT INTO fee_dues (id, member_id, tahun, bulan, jumlah_sen) SELECT 'GUARD', 'GUARD', 2020, 99, 0 WHERE ${conditionSql}`
  ).bind(...binds);
}
export function isGuardError(e) {
  return /CHECK constraint failed/i.test(String(e && (e.message || e)));
}

// Tahun ahli yang belum disentuh: 12 bulan, semua Belum Bayar, tiada wang diterima.
const BERSIH = `(SELECT COUNT(*) FROM fee_dues x WHERE x.member_id = fee_dues.member_id AND x.tahun = fee_dues.tahun
   AND x.status = 'Belum Bayar' AND x.dibayar_sen = 0) = 12`;

/** Tahun bersih yang mula dibayar secara ansuran: caj 12 bulan = kadar tahunan, tepat hingga sen (lib/peruntukan.js). */
export function ansuranStmt(env, memberId, tahun) {
  return env.DB.prepare(
    `UPDATE fee_dues SET jumlah_sen = (SELECT r.kadar_tahunan_sen * fee_dues.bulan / 12 - r.kadar_tahunan_sen * (fee_dues.bulan - 1) / 12 FROM fee_rates r WHERE r.tahun = fee_dues.tahun)
      WHERE member_id = ? AND tahun = ? AND EXISTS (SELECT 1 FROM fee_rates r WHERE r.tahun = fee_dues.tahun AND r.kadar_tahunan_sen > 0) AND ${BERSIH}`
  ).bind(memberId, tahun);
}

export function itemsStmt(env, paymentId, items) {
  return env.DB.prepare("INSERT INTO payment_items (payment_id, due_id, jumlah_sen) SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)")
    .bind(paymentId, JSON.stringify(items));
}

/** Guard: tiada bahagian bayaran melebihi baki bulan. */
const guardBaki = (env, paymentId) => guardStmt(env,
  'EXISTS (SELECT 1 FROM payment_items i JOIN fee_dues d ON d.id = i.due_id WHERE i.payment_id = ? AND i.jumlah_sen > d.jumlah_sen - d.dibayar_sen)', [paymentId]);

// "+status": halang SQLite memilih idx_dues_status, yang mengimbas semua bulan Belum Bayar bagi setiap bayaran.
const TUNTUT = `UPDATE fee_dues SET status = 'Menunggu Pengesahan', payment_id = ?
  WHERE id IN (SELECT due_id FROM payment_items WHERE payment_id = ?) AND +status = 'Belum Bayar' AND member_id = (SELECT member_id FROM payments WHERE id = ?)`;

/** Tuntut semua bulan bagi bayaran; batch gagal jika ada bulan yang bukan lagi Belum Bayar atau bakinya tidak cukup. */
function tuntutStmts(env, p, bil) {
  return [
    env.DB.prepare(TUNTUT).bind(p.id, p.id, p.id),
    guardStmt(env, "(SELECT COUNT(*) FROM fee_dues WHERE payment_id = ? AND status = 'Menunggu Pengesahan') != ?", [p.id, bil]),
    // Tahunan: kadar tahunan boleh berbeza daripada hasil tambah 12 bulan, jadi semakan baki tidak terpakai.
    ...(p.skop === 'Tahunan' ? [] : [guardBaki(env, p.id)]),
  ];
}

/** Kenyataan untuk cipta bayaran dan tuntut bulan. q daripada quoteDues: { items: [[due_id, sen]], tahun_ansuran }. */
export function createPaymentStmts(env, p, q) {
  return [
    ...(q.tahun_ansuran || []).map((y) => ansuranStmt(env, p.member_id, y)),
    env.DB.prepare(
      `INSERT INTO payments (id, rujukan, member_id, kaedah, skop, tahun, jumlah_sen, status, gateway_order_no, slip_file_id, tarikh_bayar,
         catatan_guru, payer_email, payer_telefon, created_at, separa, cara) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(p.id, p.rujukan, p.member_id, p.kaedah, p.skop, p.tahun ?? null, p.jumlah_sen, p.status, p.gateway_order_no ?? null, p.slip_file_id ?? null,
      p.tarikh_bayar ?? null, p.catatan_guru ?? null, p.payer_email ?? null, p.payer_telefon ?? null, p.created_at, q.separa ? 1 : 0, p.cara ?? null),
    itemsStmt(env, p.id, q.items),
    ...tuntutStmts(env, p, q.items.length),
  ];
}

/** Bayaran berjaya selepas ditanda gagal/batal: tuntut semula bulan yang sama jika masih kosong. */
export async function reclaimStmts(env, p) {
  const r = await env.DB.prepare('SELECT d.tahun FROM payment_items i JOIN fee_dues d ON d.id = i.due_id WHERE i.payment_id = ?').bind(p.id).all();
  const tahun = p.separa ? [...new Set(r.results.map((x) => x.tahun))] : [];
  return [...tahun.map((y) => ansuranStmt(env, p.member_id, y)), ...tuntutStmts(env, p, r.results.length)];
}

/**
 * Masukkan wang bayaran ke dalam bulan. Bayaran separa: bulan jadi Dibayar hanya bila bakinya habis; jika tidak, kembali Belum Bayar
 * dengan dibayar_sen bertambah. binds: [paymentId x4, cara, tarikh, paymentId, dariStatus].
 */
const BHG = '(SELECT i.jumlah_sen FROM payment_items i WHERE i.payment_id = ? AND i.due_id = fee_dues.id)';
const PENUH = `((SELECT separa FROM payments WHERE id = ?) = 0 OR dibayar_sen + ${BHG} >= jumlah_sen)`;
export function terapStmt(env, { paymentId, cara, tarikh, dariStatus, syarat = '1 = 1', binds = [] }) {
  return env.DB.prepare(
    `UPDATE fee_dues SET dibayar_sen = dibayar_sen + ${BHG}, status = CASE WHEN ${PENUH} THEN 'Dibayar' ELSE 'Belum Bayar' END,
       payment_id = CASE WHEN ${PENUH} THEN ? ELSE NULL END, cara_bayar = ?, tarikh_bayar = ?
     WHERE id IN (SELECT due_id FROM payment_items WHERE payment_id = ?) AND +status = ? AND ${syarat}`
  ).bind(paymentId, paymentId, paymentId, paymentId, paymentId, paymentId, cara, tarikh, paymentId, dariStatus, ...binds);
}

/**
 * Muktamadkan bayaran: status -> Diluluskan, due -> Dibayar, jana resit (no. siri atomik + kod semakan).
 * Hanya berkesan jika status semasa = fromStatus (panggilan berulang tidak buat apa-apa).
 * Kenyataan terakhir (audit) mengubah 1 baris hanya jika panggilan ini yang memuktamadkan bayaran.
 */
export function finalizeStmts(env, { paymentId, fromStatus, byUserId, ip, tindakan = 'LULUS_BAYARAN', tarikhBayar = null }) {
  const tahun = myYear();
  const today = myToday();
  const kod = randomCode(10);
  const pending = 'EXISTS (SELECT 1 FROM payments WHERE id = ? AND status = ?)';
  return [
    env.DB.prepare('INSERT OR IGNORE INTO counters (nama, tahun, nilai) VALUES (?, ?, 0)').bind('resit', tahun),
    env.DB.prepare(`UPDATE counters SET nilai = nilai + 1 WHERE nama = 'resit' AND tahun = ? AND ${pending}`).bind(tahun, paymentId, fromStatus),
    env.DB.prepare(
      `INSERT INTO receipts (id, no_resit, payment_id, jumlah_sen, tarikh_resit, kod_semakan, dikeluarkan_oleh)
       SELECT ?, 'RS-' || ? || '-' || printf('%06d', (SELECT nilai FROM counters WHERE nama = 'resit' AND tahun = ?)), p.id, p.jumlah_sen, ?, ?, ?
         FROM payments p WHERE p.id = ? AND p.status = ?`
    ).bind(crypto.randomUUID(), String(tahun), tahun, today, kod, byUserId, paymentId, fromStatus),
    env.DB.prepare(
      `UPDATE fee_dues SET dibayar_sen = dibayar_sen + ${BHG}, status = CASE WHEN ${PENUH} THEN 'Dibayar' ELSE 'Belum Bayar' END,
         payment_id = CASE WHEN ${PENUH} THEN payment_id ELSE NULL END, cara_bayar = (SELECT skop FROM payments WHERE id = ?),
         tarikh_bayar = COALESCE(?, (SELECT tarikh_bayar FROM payments WHERE id = ?), ?)
       WHERE payment_id = ? AND status = 'Menunggu Pengesahan' AND ${pending}`
    ).bind(paymentId, paymentId, paymentId, paymentId, paymentId, paymentId, tarikhBayar, paymentId, today, paymentId, paymentId, fromStatus),
    env.DB.prepare(
      `UPDATE payments SET status = 'Diluluskan', disemak_oleh = ?, disemak_pada = strftime('%Y-%m-%dT%H:%M:%SZ','now'),
         tarikh_bayar = COALESCE(tarikh_bayar, ?, ?) WHERE id = ? AND status = ?`
    ).bind(byUserId, tarikhBayar, today, paymentId, fromStatus),
    auditStmt(env, { user_id: byUserId === 'SISTEM' ? null : byUserId, tindakan, entiti: 'payments', entiti_id: paymentId, ringkasan: `dari ${fromStatus}`, ip, jikaBerubah: true }),
  ];
}

/** Lepaskan bulan kembali ke Belum Bayar dan tetapkan status akhir (Ditolak/Gagal/Dibatalkan). */
export function releaseStmts(env, { paymentId, fromStatus, toStatus, byUserId = null, sebab = null }) {
  return [
    env.DB.prepare(
      `UPDATE fee_dues SET status = 'Belum Bayar', payment_id = NULL
        WHERE payment_id = ? AND status = 'Menunggu Pengesahan' AND EXISTS (SELECT 1 FROM payments WHERE id = ? AND status = ?)`
    ).bind(paymentId, paymentId, fromStatus),
    env.DB.prepare(
      `UPDATE payments SET status = ?, sebab_tolak = COALESCE(?, sebab_tolak), disemak_oleh = COALESCE(?, disemak_oleh),
         disemak_pada = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND status = ?`
    ).bind(toStatus, sebab, byUserId, paymentId, fromStatus),
    // Ansuran pertama tidak jadi: tahun yang masih bersih kembali kepada kadar bulanan biasa.
    env.DB.prepare(
      `UPDATE fee_dues SET jumlah_sen = (SELECT r.kadar_bulanan_sen FROM fee_rates r WHERE r.tahun = fee_dues.tahun)
        WHERE EXISTS (SELECT 1 FROM payments p WHERE p.id = ? AND p.separa = 1 AND p.member_id = fee_dues.member_id)
          AND tahun IN (SELECT d.tahun FROM payment_items i JOIN fee_dues d ON d.id = i.due_id WHERE i.payment_id = ?)
          AND EXISTS (SELECT 1 FROM fee_rates r WHERE r.tahun = fee_dues.tahun AND r.kadar_bulanan_sen IS NOT NULL) AND ${BERSIH}`
    ).bind(paymentId, paymentId),
  ];
}

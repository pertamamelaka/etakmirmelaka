// Logik bayaran dikongsi: tuntut bulan yuran secara atomik, muktamadkan (Diluluskan + resit), lepaskan.
import { placeholders, myToday, myYear } from './util.js';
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

/**
 * Kenyataan untuk cipta bayaran dan tuntut bulan (status awal + status due).
 * Jika mana-mana due bukan lagi 'Belum Bayar', guard menggagalkan batch (tiada separa).
 */
export function createPaymentStmts(env, p, dueIds) {
  const ph = placeholders(dueIds.length);
  return [
    env.DB.prepare(
      `INSERT INTO payments (id, rujukan, member_id, kaedah, skop, tahun, jumlah_sen, status, gateway_order_no, slip_file_id, tarikh_bayar,
         catatan_guru, payer_email, payer_telefon, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(p.id, p.rujukan, p.member_id, p.kaedah, p.skop, p.tahun ?? null, p.jumlah_sen, p.status, p.gateway_order_no ?? null, p.slip_file_id ?? null,
      p.tarikh_bayar ?? null, p.catatan_guru ?? null, p.payer_email ?? null, p.payer_telefon ?? null, p.created_at),
    env.DB.prepare(`INSERT INTO payment_items (payment_id, due_id) SELECT ?, id FROM fee_dues WHERE id IN (${ph}) AND status = 'Belum Bayar' AND member_id = ?`)
      .bind(p.id, ...dueIds, p.member_id),
    env.DB.prepare(`UPDATE fee_dues SET status = 'Menunggu Pengesahan', payment_id = ? WHERE id IN (${ph}) AND status = 'Belum Bayar' AND member_id = ?`)
      .bind(p.id, ...dueIds, p.member_id),
    guardStmt(env, '(SELECT COUNT(*) FROM fee_dues WHERE payment_id = ?) != ?', [p.id, dueIds.length]),
  ];
}

/**
 * Muktamadkan bayaran: status -> Diluluskan, due -> Dibayar, jana resit (no. siri atomik + kod semakan).
 * Hanya berkesan jika status semasa = fromStatus (panggilan berulang tidak buat apa-apa).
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
      `UPDATE fee_dues SET status = 'Dibayar', cara_bayar = (SELECT skop FROM payments WHERE id = ?),
         tarikh_bayar = COALESCE(?, (SELECT tarikh_bayar FROM payments WHERE id = ?), ?)
       WHERE payment_id = ? AND status = 'Menunggu Pengesahan' AND ${pending}`
    ).bind(paymentId, tarikhBayar, paymentId, today, paymentId, paymentId, fromStatus),
    env.DB.prepare(
      `UPDATE payments SET status = 'Diluluskan', disemak_oleh = ?, disemak_pada = strftime('%Y-%m-%dT%H:%M:%SZ','now'),
         tarikh_bayar = COALESCE(tarikh_bayar, ?, ?) WHERE id = ? AND status = ?`
    ).bind(byUserId, tarikhBayar, today, paymentId, fromStatus),
    auditStmt(env, { user_id: byUserId === 'SISTEM' ? null : byUserId, tindakan, entiti: 'payments', entiti_id: paymentId, ringkasan: `dari ${fromStatus}`, ip }),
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
  ];
}

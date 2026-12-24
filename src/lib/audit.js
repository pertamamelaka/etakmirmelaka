// Audit log (F-15). Jangan simpan kata laluan, token atau IC penuh dalam ringkasan.
import { nowIso } from './util.js';

/** jikaBerubah: dalam batch, catat hanya jika kenyataan sejurus sebelumnya mengubah baris. */
export function auditStmt(env, { user_id = null, tindakan, entiti = null, entiti_id = null, ringkasan = null, ip = null, jikaBerubah = false }) {
  return env.DB.prepare(
    `INSERT INTO audit_log (user_id, tindakan, entiti, entiti_id, ringkasan, ip, masa) ${jikaBerubah ? 'SELECT ?,?,?,?,?,?,? WHERE changes() > 0' : 'VALUES (?,?,?,?,?,?,?)'}`
  ).bind(user_id, tindakan, entiti, entiti_id, ringkasan ? String(ringkasan).slice(0, 500) : null, ip, nowIso());
}

export async function audit(env, entry) {
  await auditStmt(env, entry).run();
}

// Rekod Kutipan: Bendahari merekod wang yang diterima di luar sistem (tunai, potongan elaun, pindahan), untuk ramai ahli sekaligus.
import { json, readJson, bad, forbidden, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, myToday, isDate, noFormula, rm } from '../lib/util.js';
import { nextRef } from '../lib/counters.js';
import { quoteSepara } from './fees.js';
import { createPaymentStmts, finalizeStmts, isGuardError } from '../lib/payments.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * POST /api/payments/rekod { cara, tarikh, rujukan, tahun|null, items: [{ id, member_id, jumlah_sen }] }
 * id dijana pelayar: hantar semula permintaan yang sama tidak merekod dua kali. Setiap ahli satu batch atomik + resit.
 */
export async function rekodKutipan(request, env) {
  const s = await requireAuth(request, env, ['bendahari']);
  const b = await readJson(request);
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length || items.length > 10) throw bad('Hantar 1 hingga 10 rekod setiap kali.');
  const tarikh = String(b.tarikh || '');
  if (!isDate(tarikh) || tarikh > myToday() || tarikh < '2020-01-01') throw bad('Tarikh terimaan tidak sah (tidak boleh tarikh akan datang).');
  const tahun = b.tahun === null || b.tahun === undefined || b.tahun === '' ? null : Number(b.tahun);
  if (tahun !== null && (!Number.isInteger(tahun) || tahun < 2020 || tahun > 2100)) throw bad('Tahun tidak sah.');
  const cara = await env.DB.prepare('SELECT nama FROM payment_methods WHERE nama = ? AND aktif = 1').bind(String(b.cara || '')).first();
  if (!cara) throw bad('Pilih cara bayaran.');
  const nota = noFormula(b.rujukan).slice(0, 100) || null;

  const hasil = [];
  for (const it of items) {
    const id = String(it.id || ''); const mid = String(it.member_id || ''); const sen = Number(it.jumlah_sen);
    try {
      if (!UUID.test(id)) throw bad('ID rekod tidak sah.');
      if (mid === s.member_id) throw forbidden('Anda tidak boleh merekod bayaran sendiri. Minta Bendahari lain.', 'PENGASINGAN_TUGAS');
      const ada = await env.DB.prepare('SELECT p.member_id, p.jumlah_sen, p.rujukan, r.no_resit FROM payments p LEFT JOIN receipts r ON r.payment_id = p.id WHERE p.id = ?').bind(id).first();
      if (ada) {
        if (ada.member_id !== mid || ada.jumlah_sen !== sen) throw bad('ID rekod sudah digunakan.');
        hasil.push({ id, member_id: mid, ok: true, rujukan: ada.rujukan, no_resit: ada.no_resit, sudah: true }); continue;
      }
      const q = await quoteSepara(env, mid, sen, { tahun, tanpaMin: true });
      const rujukan = await nextRef(env, 'bayaran', 'PY', 6);
      const p = { id, rujukan, member_id: mid, kaedah: 'Manual', cara: cara.nama, skop: q.skop, tahun: q.tahun, jumlah_sen: sen, status: 'Menunggu Kelulusan',
        tarikh_bayar: tarikh, catatan_guru: nota, created_at: nowIso() };
      await env.DB.batch([
        ...createPaymentStmts(env, p, q),
        ...finalizeStmts(env, { paymentId: id, fromStatus: 'Menunggu Kelulusan', byUserId: s.user_id, ip: s.ip, tindakan: 'REKOD_KUTIPAN' }),
        auditStmt(env, { user_id: s.user_id, tindakan: 'REKOD_KUTIPAN_BUTIR', entiti: 'payments', entiti_id: id, ringkasan: `${rujukan} ${rm(sen)} ${cara.nama}`, ip: s.ip }),
      ]);
      const r = await env.DB.prepare('SELECT no_resit FROM receipts WHERE payment_id = ?').bind(id).first();
      hasil.push({ id, member_id: mid, ok: true, rujukan, no_resit: r && r.no_resit });
    } catch (e) {
      if (isGuardError(e)) hasil.push({ id, member_id: mid, ok: false, mesej: 'Yuran ahli ini baru berubah. Muat semula dan cuba lagi.' });
      else if (e instanceof HttpError) hasil.push({ id, member_id: mid, ok: false, mesej: e.message });
      else { console.error('Rekod kutipan gagal', e); hasil.push({ id, member_id: mid, ok: false, mesej: 'Ralat sistem. Cuba lagi.' }); }
    }
  }
  return json({ ok: true, hasil });
}

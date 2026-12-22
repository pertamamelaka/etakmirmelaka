// Fasa 9 (add-on): F-18 Semak Resit Awam (S-30), F-19 peringatan tunggakan melalui pautan wa.me.
import { json, readJson, notFound, HttpError } from '../lib/http.js';
import { clientIp, myYm } from '../lib/util.js';
import { assertNotBlocked, recordFailure } from '../lib/ratelimit.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';

/** Suis add-on dalam settings: '0' = dimatikan; tiada nilai = aktif. */
export async function addonOn(env, kunci) {
  const r = await env.DB.prepare('SELECT nilai FROM settings WHERE kunci = ?').bind(kunci).first();
  return !r || r.nilai !== '0';
}

/** "AHMAD BIN ALI" -> "AHMAD B** A**": perkataan pertama penuh, selebihnya huruf pertama sahaja. */
export function maskName(nama) {
  return String(nama || '').trim().split(/\s+/).map((w, i) => (i === 0 ? w : w[0] + '*'.repeat(Math.min(5, Math.max(2, w.length - 1))))).join(' ');
}

const MAX_SEMAK = 15; // permintaan per 5 minit per IP

export async function semakResit(request, env) {
  if (!(await addonOn(env, 'addon_semak_resit'))) throw notFound('Perkhidmatan tidak tersedia.');
  const ip = clientIp(request);
  const key = `semak:${ip}`;
  await assertNotBlocked(env, [key]);
  await recordFailure(env, key, MAX_SEMAK); // setiap permintaan dikira (elak teka kod secara pukal)
  const b = await readJson(request, 1024);
  const kod = String(b.kod || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (kod.length !== 10) throw new HttpError(400, 'KOD_TIDAK_SAH', 'Kod semakan mesti 10 aksara.');
  const r = await env.DB.prepare(
    `SELECT r.no_resit, r.tarikh_resit, r.jumlah_sen, p.status, p.skop, p.tahun, m.nama,
            (SELECT nilai FROM settings WHERE kunci = 'nama_persatuan') AS persatuan
       FROM receipts r JOIN payments p ON p.id = r.payment_id JOIN members m ON m.id = p.member_id WHERE r.kod_semakan = ?`
  ).bind(kod).first();
  if (!r) return json({ ok: true, sah: false, mesej: 'Tiada resit dengan kod ini. Pastikan kod ditaip dengan betul.' });
  return json({ ok: true, sah: r.status === 'Diluluskan', resit: {
    no_resit: r.no_resit, tarikh_resit: r.tarikh_resit, jumlah_sen: r.jumlah_sen, nama: maskName(r.nama), skop: r.skop, persatuan: r.persatuan,
  } });
}

/** Data untuk mesej peringatan (admin, bendahari). Telefon dan jumlah diambil di server; klik direkod. */
export async function waReminder(request, env, memberId) {
  const s = await requireAuth(request, env, ['admin', 'bendahari']);
  if (!(await addonOn(env, 'addon_whatsapp'))) throw notFound('Perkhidmatan tidak tersedia.');
  const m = await env.DB.prepare(
    `SELECT m.nama, m.no_telefon, COUNT(d.id) AS bulan, COALESCE(SUM(d.jumlah_sen - d.dibayar_sen), 0) AS jumlah_sen
       FROM members m LEFT JOIN fee_dues d ON d.member_id = m.id AND d.status = 'Belum Bayar' AND (d.tahun * 100 + d.bulan) <= ?
      WHERE m.id = ? GROUP BY m.id`
  ).bind(myYm(), memberId).first();
  if (!m) throw notFound('Guru tidak dijumpai.');
  const persatuan = (await env.DB.prepare("SELECT nilai FROM settings WHERE kunci = 'nama_persatuan'").first())?.nilai || '';
  let tel = String(m.no_telefon || '').replace(/\D/g, '');
  if (tel.startsWith('0')) tel = '6' + tel;
  const ada = /^601\d{8,9}$/.test(tel);
  const origin = new URL(request.url).origin;
  const teks = `Assalamualaikum ${m.nama}. Ini peringatan mesra daripada ${persatuan}. Rekod kami menunjukkan yuran keahlian belum dijelaskan sebanyak ${m.bulan} bulan (RM${(m.jumlah_sen / 100).toFixed(2)}). Semakan dan bayaran boleh dibuat di ${origin} (menu Yuran Saya). Abaikan mesej ini jika bayaran telah dibuat. Terima kasih.`;
  await auditStmt(env, { user_id: s.user_id, tindakan: 'PERINGATAN_WHATSAPP', entiti: 'members', entiti_id: memberId, ringkasan: `${m.bulan} bulan`, ip: s.ip }).run();
  return json({ ok: true, ada_telefon: ada, url: ada ? `https://wa.me/${tel}?text=${encodeURIComponent(teks)}` : null, teks, bulan: m.bulan });
}

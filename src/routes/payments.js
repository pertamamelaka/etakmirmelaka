// Fasa 4: bayaran manual + slip (S-11/S-12), kelulusan (S-14), senarai (S-15), resit (S-16).
import { json, readJson, bad, forbidden, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, myToday, isDate, noFormula, maskIc, URUS, pageNum } from '../lib/util.js';
import { nextRef } from '../lib/counters.js';
import { quoteDues } from './fees.js';
import { uploadToDrive, fileInsertStmt, discardDrive } from '../lib/storage.js';
import { bayarcashReady } from '../lib/bayarcash.js';
import { createPaymentStmts, finalizeStmts, releaseStmts, isGuardError } from '../lib/payments.js';

const conflict = () => new HttpError(409, 'SUDAH_DIPROSES', 'Sebahagian bulan dipilih sudah dibayar atau sedang diproses. Muat semula halaman.');

/** POST /api/payments/manual { skop, tahun | due_ids, tarikh_bayar, catatan, slip: { nama_asal, data_base64 } } */
export async function createManual(request, env) {
  const s = await requireAuth(request, env);
  if (!s.member_id) throw bad('Akaun anda tidak dipautkan dengan rekod guru.');
  const b = await readJson(request, 3 * 1024 * 1024);
  const tarikh = String(b.tarikh_bayar || '');
  if (!isDate(tarikh) || tarikh > myToday() || tarikh < '2020-01-01') throw bad('Tarikh bayar tidak sah (tidak boleh tarikh akan datang).');
  if (!b.slip || !b.slip.data_base64) throw bad('Slip bayaran wajib dimuat naik.');
  const q = await quoteDues(env, s.member_id, b);
  const f = await uploadToDrive(env, 'slip', b.slip);
  const id = crypto.randomUUID();
  const rujukan = await nextRef(env, 'bayaran', 'PY', 6);
  const p = { id, rujukan, member_id: s.member_id, kaedah: 'Manual', cara: 'Pindahan bank', skop: q.skop, tahun: q.tahun, jumlah_sen: q.jumlah_sen, status: 'Menunggu Kelulusan',
    slip_file_id: f.id, tarikh_bayar: tarikh, catatan_guru: noFormula(b.catatan).slice(0, 300) || null, created_at: nowIso() };
  try {
    await env.DB.batch([
      ...createPaymentStmts(env, p, q),
      fileInsertStmt(env, f, id, s.user_id),
      auditStmt(env, { user_id: s.user_id, tindakan: 'HANTAR_SLIP', entiti: 'payments', entiti_id: id, ringkasan: `${rujukan} ${q.separa ? 'Sebahagian' : q.skop} ${q.items.length} bulan RM${(q.jumlah_sen / 100).toFixed(2)}`, ip: s.ip }),
    ]);
  } catch (e) {
    await discardDrive(env, f);
    if (isGuardError(e)) throw conflict();
    throw e;
  }
  return json({ ok: true, id, rujukan, jumlah_sen: q.jumlah_sen }, 201);
}

const LIST_SELECT = `SELECT p.id, p.rujukan, p.member_id, p.kaedah, p.cara, p.separa, p.skop, p.tahun, p.jumlah_sen, p.status, p.tarikh_bayar, p.created_at,
    p.sebab_tolak, p.disemak_pada, m.nama, m.ic_no, d.nama AS daerah, r.no_resit,
    (SELECT COUNT(*) FROM payment_items i WHERE i.payment_id = p.id) AS bil_bulan
  FROM payments p JOIN members m ON m.id = p.member_id JOIN daerah d ON d.id = m.daerah_id LEFT JOIN receipts r ON r.payment_id = p.id`;
const STATUSES = ['Menunggu Bayaran', 'Menunggu Kelulusan', 'Diluluskan', 'Ditolak', 'Gagal', 'Dibatalkan'];

export async function listPayments(request, env) {
  const s = await requireAuth(request, env);
  const p = new URL(request.url).searchParams;
  const where = []; const binds = [];
  if (!URUS.includes(s.role)) {
    if (!s.member_id) return json({ ok: true, items: [], total: 0, page: 1, per_page: 25 });
    where.push('p.member_id = ?'); binds.push(s.member_id);
  }
  const status = p.get('status');
  if (STATUSES.includes(status)) { where.push('p.status = ?'); binds.push(status); }
  const kaedah = p.get('kaedah');
  if (['Bayarcash', 'BCL', 'Manual', 'Import'].includes(kaedah)) { where.push('p.kaedah = ?'); binds.push(kaedah); }
  else if (p.get('termasuk_import') !== '1') where.push("p.kaedah != 'Import'");
  const q = (p.get('q') || '').trim().slice(0, 60);
  if (q && URUS.includes(s.role)) {
    where.push("(m.nama LIKE ? ESCAPE '\\' OR p.rujukan LIKE ? OR r.no_resit LIKE ?)");
    const like = '%' + q.toUpperCase().replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    binds.push(like, like, like);
  }
  const page = pageNum(p.get('page'), 1000);
  const w = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const order = status === 'Menunggu Kelulusan' ? 'p.created_at ASC' : 'p.created_at DESC';
  const [total, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM payments p JOIN members m ON m.id = p.member_id LEFT JOIN receipts r ON r.payment_id = p.id${w}`).bind(...binds),
    env.DB.prepare(`${LIST_SELECT}${w} ORDER BY ${order} LIMIT 25 OFFSET ${(page - 1) * 25}`).bind(...binds),
  ]);
  return json({ ok: true, page, per_page: 25, total: total.results[0].n,
    items: rows.results.map((x) => ({ ...x, ic_no: maskIc(x.ic_no), boleh_lulus: s.role === 'bendahari' && x.status === 'Menunggu Kelulusan' && x.member_id !== s.member_id })) });
}

async function loadPayment(env, s, id) {
  const p = await env.DB.prepare(`${LIST_SELECT} WHERE p.id = ?`).bind(id).first();
  if (!p) throw notFound('Bayaran tidak dijumpai.');
  if (!URUS.includes(s.role) && p.member_id !== s.member_id) throw notFound('Bayaran tidak dijumpai.');
  return p;
}

export async function getPayment(request, env, id) {
  const s = await requireAuth(request, env);
  const p = await loadPayment(env, s, id);
  const [items, extra] = await env.DB.batch([
    env.DB.prepare('SELECT d.tahun, d.bulan, i.jumlah_sen, d.status FROM payment_items i JOIN fee_dues d ON d.id = i.due_id WHERE i.payment_id = ? ORDER BY d.tahun, d.bulan').bind(id),
    env.DB.prepare(`SELECT p.slip_file_id, p.catatan_guru, p.payer_email, p.gateway_order_no, u.nama_paparan AS disemak_oleh_nama, r.tarikh_resit, r.kod_semakan
       FROM payments p LEFT JOIN users u ON u.id = p.disemak_oleh LEFT JOIN receipts r ON r.payment_id = p.id WHERE p.id = ?`).bind(id),
  ]);
  const x = extra.results[0];
  return json({ ok: true, payment: { ...p, ic_no: maskIc(p.ic_no), ...x, kod_semakan: undefined,
    boleh_lulus: s.role === 'bendahari' && p.status === 'Menunggu Kelulusan' && p.member_id !== s.member_id,
    sendiri: p.member_id === s.member_id }, items: items.results });
}

export async function approvePayment(request, env, id) {
  const s = await requireAuth(request, env, ['bendahari']);
  await readJson(request);
  const p = await env.DB.prepare('SELECT member_id, status, kaedah FROM payments WHERE id = ?').bind(id).first();
  if (!p) throw notFound('Bayaran tidak dijumpai.');
  if (p.member_id === s.member_id) throw forbidden('Anda tidak boleh meluluskan bayaran sendiri. Minta Bendahari lain.', 'PENGASINGAN_TUGAS');
  if (p.status !== 'Menunggu Kelulusan') throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah diproses.');
  const res = await env.DB.batch(finalizeStmts(env, { paymentId: id, fromStatus: 'Menunggu Kelulusan', byUserId: s.user_id, ip: s.ip }));
  // Dua permintaan serentak (termasuk tekan dua kali oleh orang yang sama): hanya satu yang memuktamadkan.
  if (res[res.length - 1].meta.changes !== 1) throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah diproses.');
  const r = await env.DB.prepare('SELECT no_resit FROM receipts WHERE payment_id = ?').bind(id).first();
  return json({ ok: true, no_resit: r.no_resit });
}

export async function rejectPayment(request, env, id) {
  const s = await requireAuth(request, env, ['bendahari']);
  const b = await readJson(request);
  const sebab = noFormula(b.sebab).slice(0, 300);
  if (sebab.length < 5) throw bad('Sebab penolakan wajib diisi (sekurang-kurangnya 5 aksara).');
  const p = await env.DB.prepare('SELECT member_id, status FROM payments WHERE id = ?').bind(id).first();
  if (!p) throw notFound('Bayaran tidak dijumpai.');
  if (p.member_id === s.member_id) throw forbidden('Anda tidak boleh memproses bayaran sendiri.', 'PENGASINGAN_TUGAS');
  if (p.status !== 'Menunggu Kelulusan') throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah diproses.');
  const res = await env.DB.batch([
    ...releaseStmts(env, { paymentId: id, fromStatus: 'Menunggu Kelulusan', toStatus: 'Ditolak', byUserId: s.user_id, sebab }),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TOLAK_BAYARAN', entiti: 'payments', entiti_id: id, ringkasan: sebab, ip: s.ip }),
  ]);
  if (res[1].meta.changes !== 1) throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah diproses.');
  return json({ ok: true });
}

/** GET /api/payments/:id/resit: data untuk cetak/PDF (S-16). Direkod dalam audit. */
export async function getReceipt(request, env, id) {
  const s = await requireAuth(request, env);
  const p = await loadPayment(env, s, id);
  const [rc, items, settings] = await env.DB.batch([
    env.DB.prepare('SELECT r.*, u.nama_paparan AS pengeluar FROM receipts r LEFT JOIN users u ON u.id = r.dikeluarkan_oleh WHERE r.payment_id = ?').bind(id),
    env.DB.prepare('SELECT d.tahun, d.bulan, i.jumlah_sen FROM payment_items i JOIN fee_dues d ON d.id = i.due_id WHERE i.payment_id = ? ORDER BY d.tahun, d.bulan').bind(id),
    env.DB.prepare("SELECT kunci, nilai FROM settings WHERE kunci IN ('nama_persatuan','no_pendaftaran','alamat','nota_resit')"),
  ]);
  const r = rc.results[0];
  if (!r) throw notFound('Resit belum dijana untuk bayaran ini.');
  await auditStmt(env, { user_id: s.user_id, tindakan: 'CETAK_RESIT', entiti: 'receipts', entiti_id: r.id, ringkasan: r.no_resit, ip: s.ip }).run();
  return json({ ok: true, resit: {
    no_resit: r.no_resit, tarikh_resit: r.tarikh_resit, jumlah_sen: r.jumlah_sen, kod_semakan: r.kod_semakan,
    dikeluarkan_oleh: r.dikeluarkan_oleh === 'SISTEM' ? 'Sistem (bayaran online)' : r.pengeluar,
    rujukan: p.rujukan, kaedah: p.kaedah, cara: p.cara, separa: p.separa, skop: p.skop, tarikh_bayar: p.tarikh_bayar, nama: p.nama, ic_no: maskIc(p.ic_no), daerah: p.daerah,
    items: items.results, persatuan: Object.fromEntries(settings.results.map((x) => [x.kunci, x.nilai])),
  } });
}

/** Tetapan umum untuk paparan (nama persatuan, maklumat bank untuk pindahan manual). */
export async function publicSettings(request, env) {
  await requireAuth(request, env);
  const r = await env.DB.prepare("SELECT kunci, nilai FROM settings WHERE kunci IN ('nama_persatuan','no_pendaftaran','alamat','maklumat_bank','gateway','min_separa_sen')").all();
  const st = Object.fromEntries(r.results.map((x) => [x.kunci, x.nilai]));
  st.online_tersedia = bayarcashReady(env);
  return json({ ok: true, settings: st });
}

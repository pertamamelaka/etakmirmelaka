// Fasa 5: bayaran online Bayarcash (F-07): cipta intent, callback, return, semak status, batal, S-31 proses semula.
import { json, readJson, bad, forbidden, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, normPhone, normEmail, placeholders, pageNum } from '../lib/util.js';
import { nextRef } from '../lib/counters.js';
import { quoteDues } from './fees.js';
import { createPaymentStmts, finalizeStmts, releaseStmts, guardStmt, isGuardError } from '../lib/payments.js';
import { createPaymentIntent, getTransactionsByOrderNumber, verifyTransactionCallback, verifyReturnUrl, senToAmount, txStatus, bayarcashReady } from '../lib/bayarcash.js';

const MIN_SEN = 100;          // RM1.00 (had minimum Bayarcash)
const MAX_SEN = 3_000_000;    // RM30,000.00
const FINAL_EVENT = ['Berjaya', 'Gagal', 'Dibatalkan'];

function eventUpsert(env, order, { sumber, payload, status, paymentId = null, ralat = null }) {
  // Status akhir tidak ditimpa oleh peristiwa kemudian (callback berulang, checksum palsu).
  return env.DB.prepare(
    `INSERT INTO gateway_events (order_no, sumber_terakhir, payload_json, status_sahih, payment_id, diproses_pada, ralat, created_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(order_no) DO UPDATE SET
       sumber_terakhir = excluded.sumber_terakhir,
       payload_json = CASE WHEN excluded.status_sahih = 'Checksum Tidak Sah' THEN gateway_events.payload_json ELSE COALESCE(excluded.payload_json, gateway_events.payload_json) END,
       status_sahih = CASE WHEN gateway_events.status_sahih IN ('Berjaya','Gagal','Dibatalkan') AND excluded.status_sahih NOT IN ('Berjaya','Tidak Sepadan') THEN gateway_events.status_sahih ELSE excluded.status_sahih END,
       payment_id = COALESCE(gateway_events.payment_id, excluded.payment_id),
       diproses_pada = excluded.diproses_pada, ralat = excluded.ralat`
  ).bind(order, sumber, payload ? JSON.stringify(payload).slice(0, 4000) : null, status, paymentId, nowIso(), ralat, nowIso());
}

/** POST /api/payments/online { skop, tahun | due_ids, payer_email, payer_telefon } */
export async function createOnline(request, env) {
  const s = await requireAuth(request, env);
  if (!s.member_id) throw bad('Akaun anda tidak dipautkan dengan rekod guru.');
  if (!bayarcashReady(env)) throw new HttpError(503, 'GATEWAY_TIADA', 'Bayaran online belum diaktifkan. Sila guna bayaran manual.');
  const b = await readJson(request);
  const ralat = {};
  const em = normEmail(b.payer_email); if (em.error || !em.value) ralat.payer_email = em.error || 'Email wajib diisi.';
  const tel = normPhone(b.payer_telefon); if (tel.error || !tel.value) ralat.payer_telefon = tel.error || 'No. telefon wajib diisi.';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila lengkapkan maklumat pembayar.', { ralat });
  const q = await quoteDues(env, s.member_id, b);
  if (q.jumlah_sen < MIN_SEN) throw bad('Jumlah minimum bayaran online ialah RM1.00. Pilih lebih banyak bulan atau guna bayaran manual.');
  if (q.jumlah_sen > MAX_SEN) throw bad('Jumlah melebihi had satu transaksi (RM30,000).');
  const m = await env.DB.prepare('SELECT nama FROM members WHERE id = ?').bind(s.member_id).first();
  const id = crypto.randomUUID();
  const rujukan = await nextRef(env, 'bayaran', 'PY', 6);
  const p = { id, rujukan, member_id: s.member_id, kaedah: 'Bayarcash', skop: q.skop, tahun: q.tahun, jumlah_sen: q.jumlah_sen, status: 'Menunggu Bayaran',
    gateway_order_no: rujukan, payer_email: em.value, payer_telefon: tel.value, created_at: nowIso() };
  try {
    await env.DB.batch([
      ...createPaymentStmts(env, p, q.due_ids),
      eventUpsert(env, rujukan, { sumber: null, payload: null, status: 'Belum Disahkan', paymentId: id }),
      auditStmt(env, { user_id: s.user_id, tindakan: 'MULA_BAYARAN_ONLINE', entiti: 'payments', entiti_id: id, ringkasan: `${rujukan} RM${senToAmount(q.jumlah_sen)}`, ip: s.ip }),
    ]);
  } catch (e) {
    if (isGuardError(e)) throw new HttpError(409, 'SUDAH_DIPROSES', 'Sebahagian bulan dipilih sudah dibayar atau sedang diproses. Muat semula halaman.');
    throw e;
  }
  const origin = new URL(request.url).origin;
  let r;
  try {
    r = await createPaymentIntent(env, {
      order_number: rujukan, amount: senToAmount(q.jumlah_sen), payer_name: m.nama.slice(0, 100), payer_email: em.value, payer_telephone_number: tel.value,
      return_url: `${origin}/api/gateway/return`, callback_url: `${origin}/api/gateway/callback`,
    }, crypto.randomUUID());
  } catch (e) { r = { status: 0, body: { ralat: String(e && e.message) } }; }
  if (r.status >= 300 || !r.body || !r.body.url) {
    await env.DB.batch([...releaseStmts(env, { paymentId: id, fromStatus: 'Menunggu Bayaran', toStatus: 'Gagal', sebab: 'Payment intent gagal dicipta' }),
      eventUpsert(env, rujukan, { sumber: null, payload: { intent_status: r.status, body: r.body }, status: 'Gagal', paymentId: id, ralat: 'Payment intent gagal' })]);
    console.error('Bayarcash payment intent gagal', r.status, JSON.stringify(r.body).slice(0, 300));
    throw new HttpError(502, 'GATEWAY_GAGAL', 'Bayarcash tidak dapat dihubungi. Cuba lagi sebentar atau guna bayaran manual.');
  }
  return json({ ok: true, id, rujukan, url: r.body.url }, 201);
}

/**
 * Sahkan dengan API Bayarcash dan kemas kini. Idempotent. Pulangkan status bayaran terkini.
 * Tidak percaya callback/return: hanya hasil API (status 3 + order + jumlah sepadan) menandakan berjaya.
 */
export async function processOrder(env, orderNo, sumber, { userId = null, ip = null } = {}) {
  const p = await env.DB.prepare('SELECT id, status, jumlah_sen FROM payments WHERE gateway_order_no = ?').bind(orderNo).first();
  if (!p) {
    await eventUpsert(env, orderNo, { sumber, payload: null, status: 'Tidak Sepadan', ralat: 'Order tidak dikenali' }).run();
    return { status: null, ralat: 'order tidak dikenali' };
  }
  if (p.status === 'Diluluskan') return { status: p.status, id: p.id };
  let r;
  try { r = await getTransactionsByOrderNumber(env, orderNo); } catch (e) { r = { status: 0, body: { ralat: String(e && e.message) } }; }
  if (r.status >= 300 || !r.body) {
    await eventUpsert(env, orderNo, { sumber, payload: { api_status: r.status }, status: 'Belum Disahkan', paymentId: p.id, ralat: 'API Bayarcash gagal' }).run();
    return { status: p.status, id: p.id, ralat: 'Semakan dengan Bayarcash gagal. Cuba lagi.' };
  }
  const txs = (Array.isArray(r.body.data) ? r.body.data : []).filter((t) => String(t.order_number) === orderNo);
  const ringkas = txs.map((t) => ({ id: t.id, status: t.status, amount: t.amount, bank: t.payer_bank_name, masa: t.updated_at || t.datetime, ref: t.exchange_reference_number }));
  const successes = txs.filter((t) => txStatus(t) === 3);
  if (successes.length) {
    const success = successes.find((t) => Math.round(Number(t.amount) * 100) === p.jumlah_sen);
    if (!success) {
      await eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Tidak Sepadan', paymentId: p.id, ralat: `Jumlah ${successes[0].amount} != ${senToAmount(p.jumlah_sen)}` }).run();
      return { status: p.status, id: p.id, ralat: 'Jumlah tidak sepadan; perlu semakan admin.' };
    }
    const stmts = [];
    let from = 'Menunggu Bayaran';
    if (p.status === 'Gagal' || p.status === 'Dibatalkan') {
      // Bayaran berjaya selepas ditanda gagal/batal (contoh pembayar cuba semula): tuntut semula bulan jika masih Belum Bayar.
      const items = await env.DB.prepare('SELECT due_id FROM payment_items WHERE payment_id = ?').bind(p.id).all();
      const ids = items.results.map((x) => x.due_id);
      stmts.push(
        env.DB.prepare(`UPDATE fee_dues SET status = 'Menunggu Pengesahan', payment_id = ? WHERE id IN (${placeholders(ids.length)}) AND status = 'Belum Bayar'`).bind(p.id, ...ids),
        guardStmt(env, "(SELECT COUNT(*) FROM fee_dues WHERE payment_id = ? AND status = 'Menunggu Pengesahan') != ?", [p.id, ids.length]),
        env.DB.prepare("UPDATE payments SET status = 'Menunggu Bayaran' WHERE id = ? AND status IN ('Gagal','Dibatalkan')").bind(p.id),
      );
    } else if (p.status !== 'Menunggu Bayaran') {
      return { status: p.status, id: p.id };
    }
    const tarikh = String(success.datetime || success.updated_at || '').slice(0, 10);
    stmts.push(...finalizeStmts(env, { paymentId: p.id, fromStatus: from, byUserId: 'SISTEM', ip, tindakan: 'BAYARAN_ONLINE_BERJAYA', tarikhBayar: /^\d{4}-\d{2}-\d{2}$/.test(tarikh) ? tarikh : null }));
    stmts.push(eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Berjaya', paymentId: p.id }));
    try {
      await env.DB.batch(stmts);
    } catch (e) {
      if (!isGuardError(e)) throw e;
      await eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Tidak Sepadan', paymentId: p.id, ralat: 'Bayaran berjaya tetapi bulan sudah dibayar melalui bayaran lain. Perlu pulangan/semakan manual.' }).run();
      return { status: p.status, id: p.id, ralat: 'Perlu semakan admin.' };
    }
    const now = await env.DB.prepare('SELECT status FROM payments WHERE id = ?').bind(p.id).first();
    return { status: now.status, id: p.id };
  }
  if (p.status !== 'Menunggu Bayaran') return { status: p.status, id: p.id };
  // Tiada SUCCESS: ambil transaksi terkini.
  const latest = txs.slice().sort((a, b) => String(b.updated_at || b.datetime || '').localeCompare(String(a.updated_at || a.datetime || '')))[0];
  const code = latest ? txStatus(latest) : null;
  if (code === 2 || code === 4 || code === 5) {
    const to = code === 2 ? 'Gagal' : 'Dibatalkan';
    await env.DB.batch([
      ...releaseStmts(env, { paymentId: p.id, fromStatus: 'Menunggu Bayaran', toStatus: to, sebab: latest.status_description ? String(latest.status_description).slice(0, 200) : null }),
      eventUpsert(env, orderNo, { sumber, payload: ringkas, status: to, paymentId: p.id }),
      auditStmt(env, { user_id: userId, tindakan: 'BAYARAN_ONLINE_' + (code === 2 ? 'GAGAL' : 'BATAL'), entiti: 'payments', entiti_id: p.id, ringkasan: orderNo, ip }),
    ]);
    return { status: to, id: p.id };
  }
  await eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Belum Disahkan', paymentId: p.id }).run();
  return { status: p.status, id: p.id };
}

/** POST /api/gateway/callback (Bayarcash, form-encoded). Tiada sesi; disahkan dengan checksum + API. */
export async function gatewayCallback(request, env) {
  const ct = request.headers.get('Content-Type') || '';
  let form;
  if (ct.includes('application/json')) form = await request.json().catch(() => ({}));
  else form = Object.fromEntries((await request.formData().catch(() => new FormData())).entries());
  const order = String(form.order_number || '').slice(0, 30);
  if (!/^PY-\d{4}-\d{6}$/.test(order)) return json({ ok: false }, 400);
  const sah = await verifyTransactionCallback(form, env.BAYARCASH_API_SECRET_KEY);
  if (!sah) {
    await env.DB.prepare(
      `INSERT INTO gateway_events (order_no, sumber_terakhir, status_sahih, diproses_pada, ralat, created_at) VALUES (?, 'Callback', 'Checksum Tidak Sah', ?, 'checksum tidak sah', ?)
       ON CONFLICT(order_no) DO UPDATE SET ralat = 'callback checksum tidak sah pada ' || excluded.diproses_pada`
    ).bind(order, nowIso(), nowIso()).run();
    return json({ ok: false }, 400);
  }
  await processOrder(env, order, 'Callback');
  return json({ ok: true });
}

/** GET /api/gateway/return: Bayarcash bawa pelayar ke sini. Status tidak dipercayai; terus ke S-13 yang menyemak dengan API. */
export async function gatewayReturn(request, env) {
  const url = new URL(request.url);
  const q = Object.fromEntries(url.searchParams.entries());
  const order = String(q.order_number || '').slice(0, 30);
  const p = /^PY-\d{4}-\d{6}$/.test(order) ? await env.DB.prepare('SELECT id FROM payments WHERE gateway_order_no = ?').bind(order).first() : null;
  if (p && (await verifyReturnUrl(q, env.BAYARCASH_API_SECRET_KEY))) {
    // Return yang sah: cuba proses segera (best effort) supaya guru nampak keputusan lebih cepat.
    try { await processOrder(env, order, 'Return'); } catch (e) { console.error('proses return gagal', e); }
  }
  return new Response(null, { status: 302, headers: { Location: p ? `/#/status-bayaran/${p.id}` : '/#/bayaran', 'Cache-Control': 'no-store' } });
}

async function ownOrStaff(env, s, id, staff) {
  const p = await env.DB.prepare('SELECT id, member_id, status, kaedah, gateway_order_no FROM payments WHERE id = ?').bind(id).first();
  if (!p) throw notFound('Bayaran tidak dijumpai.');
  if (p.member_id !== s.member_id && !staff.includes(s.role)) throw notFound('Bayaran tidak dijumpai.');
  if (p.kaedah !== 'Bayarcash' || !p.gateway_order_no) throw bad('Bukan bayaran online.');
  return p;
}

/** POST /api/payments/:id/semak: S-13 dan butang "Semak status". */
export async function checkStatus(request, env, id) {
  const s = await requireAuth(request, env);
  const p = await ownOrStaff(env, s, id, ['admin', 'bendahari']);
  if (p.status === 'Menunggu Bayaran') {
    // Had: jangan tanya Bayarcash lebih kerap daripada setiap 5 saat bagi satu order.
    const ev = await env.DB.prepare('SELECT diproses_pada, sumber_terakhir FROM gateway_events WHERE order_no = ?').bind(p.gateway_order_no).first();
    const recent = ev && ev.sumber_terakhir && ev.diproses_pada && Date.now() - Date.parse(ev.diproses_pada) < 5000;
    if (!recent) {
      const r = await processOrder(env, p.gateway_order_no, 'Semak Status', { userId: s.user_id, ip: s.ip });
      return json({ ok: true, status: r.status, ralat: r.ralat || null });
    }
  }
  return json({ ok: true, status: p.status });
}

/** POST /api/payments/:id/batal: guru batalkan bayaran online yang belum selesai (lepaskan bulan). */
export async function cancelOnline(request, env, id) {
  const s = await requireAuth(request, env);
  const p = await ownOrStaff(env, s, id, ['admin']);
  if (p.status !== 'Menunggu Bayaran') throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah selesai diproses.');
  const r = await processOrder(env, p.gateway_order_no, 'Semak Status', { userId: s.user_id, ip: s.ip });
  if (r.status !== 'Menunggu Bayaran') return json({ ok: true, status: r.status });
  await env.DB.batch([
    ...releaseStmts(env, { paymentId: id, fromStatus: 'Menunggu Bayaran', toStatus: 'Dibatalkan', byUserId: s.user_id, sebab: 'Dibatalkan oleh pengguna' }),
    eventUpsert(env, p.gateway_order_no, { sumber: 'Semak Status', payload: null, status: 'Dibatalkan', paymentId: id }),
    auditStmt(env, { user_id: s.user_id, tindakan: 'BATAL_BAYARAN_ONLINE', entiti: 'payments', entiti_id: id, ringkasan: p.gateway_order_no, ip: s.ip }),
  ]);
  return json({ ok: true, status: 'Dibatalkan' });
}

// ---------- S-31 ----------
export async function listEvents(request, env) {
  await requireAuth(request, env, ['admin', 'bendahari']);
  const p = new URL(request.url).searchParams;
  const st = p.get('status');
  const page = pageNum(p.get('page'), 1000);
  const where = []; const binds = [];
  if (['Belum Disahkan', 'Berjaya', 'Gagal', 'Dibatalkan', 'Tidak Sepadan', 'Checksum Tidak Sah'].includes(st)) { where.push('e.status_sahih = ?'); binds.push(st); }
  if (p.get('q')) { where.push('e.order_no LIKE ?'); binds.push(String(p.get('q')).toUpperCase().replace(/[^A-Z0-9-]/g, '') + '%'); }
  const w = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const [total, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM gateway_events e${w}`).bind(...binds),
    env.DB.prepare(`SELECT e.order_no, e.sumber_terakhir, e.status_sahih, e.payment_id, e.diproses_pada, e.ralat, e.created_at, e.payload_json,
        p.status AS status_bayaran, p.jumlah_sen, m.nama FROM gateway_events e LEFT JOIN payments p ON p.id = e.payment_id LEFT JOIN members m ON m.id = p.member_id
        ${w} ORDER BY e.created_at DESC LIMIT 25 OFFSET ${(page - 1) * 25}`).bind(...binds),
  ]);
  return json({ ok: true, page, per_page: 25, total: total.results[0].n, items: rows.results });
}

export async function reprocessEvent(request, env, order) {
  const s = await requireAuth(request, env, ['admin']);
  await readJson(request);
  if (!/^PY-\d{4}-\d{6}$/.test(order)) throw bad('Order tidak sah.');
  const r = await processOrder(env, order, 'Semak Status', { userId: s.user_id, ip: s.ip });
  await auditStmt(env, { user_id: s.user_id, tindakan: 'PROSES_SEMULA_GATEWAY', entiti: 'gateway_events', entiti_id: order, ringkasan: `hasil: ${r.status || '-'} ${r.ralat || ''}`, ip: s.ip }).run();
  return json({ ok: true, ...r });
}

/** Dipanggil cron (Fasa 8): semak bayaran online yang lama tergantung. */
export async function sweepStaleOnline(env) {
  const r = await env.DB.prepare(
    "SELECT gateway_order_no, created_at FROM payments WHERE kaedah = 'Bayarcash' AND status = 'Menunggu Bayaran' AND created_at < ? ORDER BY created_at LIMIT 20"
  ).bind(new Date(Date.now() - 30 * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z')).all();
  let n = 0;
  for (const x of r.results) {
    const res = await processOrder(env, x.gateway_order_no, 'Semak Status');
    // Lebih 24 jam tanpa transaksi berjaya: batalkan dan lepaskan bulan.
    if (res.status === 'Menunggu Bayaran' && Date.now() - Date.parse(x.created_at) > 24 * 3600000) {
      await env.DB.batch(releaseStmts(env, { paymentId: res.id, fromStatus: 'Menunggu Bayaran', toStatus: 'Dibatalkan', sebab: 'Tamat tempoh (24 jam tanpa bayaran)' }));
    }
    n++;
  }
  return n;
}

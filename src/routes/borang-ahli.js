// Borang kemas kini maklumat ahli (sementara): ahli mengisi melalui pautan, Admin/SU meluluskan, kemudian jemputan emel dihantar.
// Keselamatan: No. IC bukan rahsia. Jadi borang tidak pernah mendedahkan sama ada IC wujud, tiada apa berubah sebelum
// diluluskan, dan emel ahli yang SUDAH ada akaun tidak boleh ditukar melalui borang (elak ambil alih akaun).
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { audit, auditStmt } from '../lib/audit.js';
import { assertNotBlocked, recordFailure } from '../lib/ratelimit.js';
import { randomCode, safeEqual } from '../lib/crypto.js';
import { normalizeIc, isValidIc, maskIc, clientIp, nowIso, myToday, isDate, noFormula, normPhone, normEmail, normAlamat } from '../lib/util.js';
import { bandingNama } from '../lib/nama.js';
import { emailReady } from '../lib/email.js';
import { issueAndSend } from './email-auth.js';

const PENGURUS = ['admin', 'su'];
const MAX_SE_IC = 5; // borang menunggu bagi satu IC
const MAX_MENUNGGU = 2000; // had keseluruhan supaya pangkalan data tidak boleh dibanjiri
const MAX_LULUS = 3; // setiap panggilan (had query D1 pelan percuma)
const TERIMA = 'Terima kasih. Maklumat anda telah diterima dan akan disemak oleh persatuan.';

async function tetapan(env) {
  const r = await env.DB.prepare("SELECT kunci, nilai FROM settings WHERE kunci IN ('borang_ahli_buka','borang_ahli_tamat','borang_ahli_kod','versi_notis_privasi')").all();
  const t = Object.fromEntries(r.results.map((x) => [x.kunci, x.nilai]));
  const tamat = t.borang_ahli_tamat || '';
  const suis = t.borang_ahli_buka === '1';
  return { suis, tamat, kod: t.borang_ahli_kod || '', versi: t.versi_notis_privasi || '1.0', buka: suis && (!tamat || tamat >= myToday()) };
}

const kodBetul = (t, kod) => !!t.kod && typeof kod === 'string' && kod.length <= 40 && safeEqual(kod.toLowerCase(), t.kod.toLowerCase());

// ---------- Awam ----------
export async function semakBorang(request, env) {
  const key = `borangkod|ip:${clientIp(request)}`;
  await assertNotBlocked(env, [key]);
  const b = await readJson(request, 2 * 1024);
  const t = await tetapan(env);
  if (!kodBetul(t, b.kod)) { await recordFailure(env, key, 200); return json({ ok: true, buka: false }); }
  return json({ ok: true, buka: t.buka, tamat: t.buka ? t.tamat || null : null });
}

export async function hantarBorang(request, env) {
  const ip = clientIp(request);
  const ipKey = `borang|ip:${ip}`; // longgar: ramai ahli mungkin guna WiFi yang sama semasa mesyuarat
  await assertNotBlocked(env, [ipKey]);
  const b = await readJson(request, 8 * 1024);
  const t = await tetapan(env);
  if (!kodBetul(t, b.kod) || !t.buka) { await recordFailure(env, ipKey, 600); throw new HttpError(403, 'BORANG_TUTUP', 'Borang ini telah ditutup. Sila hubungi persatuan.'); }

  const ralat = {};
  const ic = normalizeIc(b.ic); if (!isValidIc(ic)) ralat.ic = 'No. IC mesti 12 digit.';
  const nama = noFormula(b.nama).toUpperCase().replace(/\s+/g, ' ');
  if (nama.length < 3 || nama.length > 150) ralat.nama = 'Isi nama penuh seperti dalam kad pengenalan.';
  const em = normEmail(b.email);
  if (b.tiada_emel === true) em.value = null;
  else if (em.error || !em.value) ralat.email = em.error || 'Isi emel, atau tandakan "Saya tiada emel".';
  const tel = normPhone(b.no_telefon); if (tel.error || !tel.value) ralat.no_telefon = tel.error || 'No. telefon wajib diisi.';
  const al = normAlamat(b.alamat); if (al.error || !al.value) ralat.alamat = al.error || 'Alamat rumah wajib diisi.';
  if (b.setuju !== true) ralat.setuju = 'Sila tandakan persetujuan.';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila betulkan ralat pada borang.', { ralat });

  await recordFailure(env, ipKey, 600);
  if (b.semak === true) return json({ ok: true, semak: true }); // borang sah; pelayar minta ahli sahkan sebelum hantar
  const n = await env.DB.prepare("SELECT COUNT(*) AS semua, COALESCE(SUM(ic_no = ?), 0) AS ic FROM borang_ahli WHERE status = 'Menunggu'").bind(ic).first();
  if (n.semua >= MAX_MENUNGGU) throw new HttpError(503, 'PENUH', 'Borang tidak dapat diterima buat masa ini. Sila hubungi persatuan.');
  if (n.ic >= MAX_SE_IC) throw new HttpError(409, 'TERLALU_BANYAK', 'Terlalu banyak borang dihantar untuk No. IC ini. Sila hubungi persatuan.');
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO borang_ahli (id, ic_no, nama, email, no_telefon, alamat, versi_notis, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(id, ic, nama, em.value, tel.value, al.value, t.versi, nowIso()),
    auditStmt(env, { tindakan: 'BORANG_DIHANTAR', entiti: 'borang_ahli', entiti_id: id, ringkasan: `IC ${maskIc(ic)}`, ip }),
  ]);
  return json({ ok: true, mesej: TERIMA }); // sama sahaja sama ada IC wujud atau tidak
}

// ---------- Admin / Setiausaha ----------
/** Satu bacaan setiap jadual, padanan dibuat di sini (jimat rows read D1). */
async function muat(env) {
  const [b, m, u] = await env.DB.batch([
    env.DB.prepare(`SELECT id, ic_no, nama, email, no_telefon, alamat, status, created_at FROM borang_ahli ORDER BY created_at, id`),
    env.DB.prepare('SELECT m.id, m.ic_no, m.nama, m.status, m.email, m.no_telefon, m.alamat, d.nama AS daerah FROM members m JOIN daerah d ON d.id = m.daerah_id ORDER BY d.id, m.nama'),
    env.DB.prepare('SELECT member_id, ic_no FROM users'),
  ]);
  const akaunId = new Set(u.results.map((x) => x.member_id).filter(Boolean)); const akaunIc = new Set(u.results.map((x) => x.ic_no).filter(Boolean));
  const ahli = m.results.map((x) => ({ ...x, ada_akaun: akaunId.has(x.id) || akaunIc.has(x.ic_no) }));
  const ikutIc = new Map(ahli.map((x) => [x.ic_no, x]));
  const menunggu = b.results.filter((x) => x.status === 'Menunggu');
  // nilai -> set IC yang menggunakannya
  const guna = { email: new Map(), no_telefon: new Map() };
  for (const x of [...ahli, ...menunggu]) for (const k of ['email', 'no_telefon']) if (x[k]) (guna[k].get(x[k]) || guna[k].set(x[k], new Set()).get(x[k])).add(x.ic_no);
  const bilIc = new Map(); for (const x of menunggu) bilIc.set(x.ic_no, (bilIc.get(x.ic_no) || 0) + 1);

  const items = menunggu.map((x) => {
    const a = ikutIc.get(x.ic_no) || null; const amaran = [];
    if (!a) amaran.push('No. IC tiada dalam Senarai Guru.');
    else {
      const p = bandingNama(x.nama, a.nama);
      if (p !== 'sama') amaran.push(p === 'hampir' ? 'Nama hampir sama tetapi tidak sepadan sepenuhnya.' : 'Nama TIDAK sepadan dengan rekod.');
      if (a.status !== 'Aktif') amaran.push(`Status dalam rekod: ${a.status}.`);
      if (a.ada_akaun) amaran.push('Ahli ini sudah ada akaun. Emel tidak akan ditukar; hanya telefon dan alamat.');
      else if (a.email && a.email !== x.email) amaran.push('Emel berbeza daripada rekod sedia ada.');
      if (a.no_telefon && a.no_telefon !== x.no_telefon) amaran.push('No. telefon berbeza daripada rekod sedia ada.');
    }
    if (bilIc.get(x.ic_no) > 1) amaran.push(`${bilIc.get(x.ic_no)} borang dihantar untuk No. IC ini.`);
    if (x.email && guna.email.get(x.email).size > 1) amaran.push('Emel ini digunakan juga oleh ahli lain.');
    if (x.no_telefon && guna.no_telefon.get(x.no_telefon).size > 1) amaran.push('No. telefon ini digunakan juga oleh ahli lain.');
    return { ...x, ahli: a, amaran };
  });
  return { borang: b.results, items, ahli };
}

export async function senaraiBorang(request, env) {
  await requireAuth(request, env, PENGURUS);
  const t = await tetapan(env);
  const { borang, items, ahli } = await muat(env);
  const status = new Map(); const kuat = { Ditolak: 1, Diluluskan: 2, Menunggu: 3 };
  for (const x of borang) if ((kuat[status.get(x.ic_no)] || 0) < kuat[x.status]) status.set(x.ic_no, x.status);
  const kemajuan = ahli.filter((a) => a.status === 'Aktif').map((a) => ({
    id: a.id, nama: a.nama, daerah: a.daerah, no_telefon: a.no_telefon, ada_emel: !!a.email, ada_akaun: a.ada_akaun,
    // Tidak perlu mengisi borang jika telefon dan alamat sudah lengkap (cth diisi sendiri dalam profil).
    borang: status.get(a.ic_no) === 'Menunggu' ? 'Menunggu semakan' : a.no_telefon && a.alamat ? 'Selesai' : status.get(a.ic_no) === 'Ditolak' ? 'Ditolak' : 'Belum isi',
  }));
  return json({ ok: true, tetapan: { suis: t.suis, buka: t.buka, tamat: t.tamat, kod: t.kod }, emel_sedia: await emailReady(env),
    items: items.map(({ ahli: a, status: _s, ...x }) => ({ ...x, ahli: a && { id: a.id, nama: a.nama, daerah: a.daerah, email: a.email, no_telefon: a.no_telefon, alamat: a.alamat, ada_akaun: a.ada_akaun } })),
    kemajuan });
}

export async function tetapkanBorang(request, env) {
  const s = await requireAuth(request, env, PENGURUS);
  const b = await readJson(request, 2 * 1024);
  if (typeof b.buka !== 'boolean') throw bad('Nilai buka tidak sah.');
  const tamat = b.tamat ? String(b.tamat) : '';
  if (tamat && (!isDate(tamat) || (b.buka && tamat < myToday()))) throw bad('Tarikh tutup tidak sah atau sudah lepas.');
  const t = await tetapan(env);
  let kod = b.pautan_baharu === true || !t.kod ? randomCode(10) : t.kod;
  if (b.nama_pautan !== undefined) {
    kod = String(b.nama_pautan).trim().toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(kod) || kod.length < 6 || kod.length > 30) throw bad('Nama pautan: 6 hingga 30 aksara, huruf kecil, nombor dan sengkang sahaja.');
  }
  const simpan = (k, v) => env.DB.prepare('INSERT INTO settings (kunci, nilai) VALUES (?, ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai').bind(k, v);
  await env.DB.batch([simpan('borang_ahli_buka', b.buka ? '1' : '0'), simpan('borang_ahli_tamat', tamat), simpan('borang_ahli_kod', kod),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TETAPAN_BORANG_AHLI', entiti: 'settings', ringkasan: `${b.buka ? 'buka' : 'tutup'}${tamat ? `, hingga ${tamat}` : ''}${kod !== t.kod ? ', pautan baharu' : ''}`, ip: s.ip })]);
  return json({ ok: true });
}

// Selepas diproses, salinan maklumat hubungan dalam borang dibuang; data yang diluluskan sudah berada dalam rekod ahli.
const PROSES = 'UPDATE borang_ahli SET status = ?, email = NULL, no_telefon = NULL, alamat = NULL, diproses_oleh = ?, diproses_pada = ?';

/** POST /api/borang-ahli/lulus { ids: [maks 3], sahkan }. Borang yang ada amaran perlu sahkan: true. */
export async function lulusBorang(request, env) {
  const s = await requireAuth(request, env, PENGURUS);
  const b = await readJson(request, 4 * 1024);
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(String))] : [];
  if (!ids.length || ids.length > MAX_LULUS) throw bad(`Pilih 1 hingga ${MAX_LULUS} borang setiap panggilan.`);
  const { items } = await muat(env);
  const emel = await emailReady(env);
  const origin = new URL(request.url).origin;
  const hasil = { diluluskan: 0, dijemput: 0, emel_gagal: 0, perlu_kod: 0, dilangkau: [] };
  for (const id of ids) {
    const x = items.find((i) => i.id === id);
    if (!x) { hasil.dilangkau.push({ id, sebab: 'Sudah diproses.' }); continue; }
    if (!x.ahli) { hasil.dilangkau.push({ id, sebab: 'No. IC tiada dalam Senarai Guru.' }); continue; }
    if (x.amaran.length && b.sahkan !== true) { hasil.dilangkau.push({ id, sebab: 'Ada amaran. Semak dan luluskan satu demi satu.' }); continue; }
    const a = x.ahli; const now = nowIso();
    const email = a.ada_akaun ? a.email : x.email || a.email;
    const MASIH = "EXISTS (SELECT 1 FROM borang_ahli WHERE id = ? AND status = 'Menunggu')";
    const r = await env.DB.batch([
      ...(email !== a.email ? [env.DB.prepare(`UPDATE activation_codes SET used_at = ? WHERE member_id = ? AND used_at IS NULL AND created_by LIKE 'emel:%' AND ${MASIH}`).bind(now, a.id, id)] : []),
      env.DB.prepare(`UPDATE members SET email = ?, no_telefon = ?, alamat = ?, updated_at = ? WHERE id = ? AND ${MASIH}`).bind(email, x.no_telefon, x.alamat, now, a.id, id),
      env.DB.prepare(`${PROSES} WHERE ic_no = ? AND id != ? AND status = 'Menunggu' AND ${MASIH}`).bind('Ditolak', s.user_id, now, x.ic_no, id, id),
      env.DB.prepare(`${PROSES} WHERE id = ? AND status = 'Menunggu'`).bind('Diluluskan', s.user_id, now, id),
    ]);
    if (r[r.length - 1].meta.changes !== 1) { hasil.dilangkau.push({ id, sebab: 'Sudah diproses.' }); continue; }
    await audit(env, { user_id: s.user_id, tindakan: 'BORANG_DILULUSKAN', entiti: 'members', entiti_id: a.id, ringkasan: `${a.nama}: telefon, alamat${email !== a.email ? ', email' : ''}${x.amaran.length ? ` (disahkan walau ${x.amaran.length} amaran)` : ''}`, ip: s.ip });
    hasil.diluluskan++;
    if (a.ada_akaun) continue;
    if (!email || !emel) { hasil.perlu_kod++; continue; }
    const k = await issueAndSend(env, origin, { id: a.id, nama: a.nama, ic_no: x.ic_no, email }, 'jemputan', s.user_id, s.ip);
    if (k === 'dihantar') hasil.dijemput++; else hasil.emel_gagal++;
  }
  return json({ ok: true, ...hasil });
}

export async function tolakBorang(request, env, id) {
  const s = await requireAuth(request, env, PENGURUS);
  await readJson(request, 2 * 1024);
  const r = await env.DB.prepare(`${PROSES} WHERE id = ? AND status = 'Menunggu' RETURNING ic_no`).bind('Ditolak', s.user_id, nowIso(), id).first();
  if (!r) throw notFound('Borang tidak dijumpai atau sudah diproses.');
  await audit(env, { user_id: s.user_id, tindakan: 'BORANG_DITOLAK', entiti: 'borang_ahli', entiti_id: id, ringkasan: `IC ${maskIc(r.ic_no)}`, ip: s.ip });
  return json({ ok: true });
}

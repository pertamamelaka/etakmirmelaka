// S-25 Laporan & Export (F-13), S-28 Audit Log (F-15), S-04 Dashboard (F-14), tugas berjadual.
import { json, bad, forbidden, notFound } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { LAPORAN, tunggakanRingkas, kutipanRingkas } from '../lib/reports.js';
import { myYear, myToday, isDate, nowIso, addMinutes, pageNum } from '../lib/util.js';
import { bayarcashReady } from '../lib/bayarcash.js';
import { sweepStaleOnline } from './gateway.js';

export async function listReports(request, env) {
  const s = await requireAuth(request, env);
  return json({ ok: true, items: Object.entries(LAPORAN).filter(([, r]) => r.roles.includes(s.role)).map(([k, r]) => ({ kunci: k, nama: r.nama })) });
}

export async function runReport(request, env, jenis) {
  const s = await requireAuth(request, env);
  const def = LAPORAN[jenis];
  if (!def) throw notFound('Laporan tidak wujud.');
  if (!def.roles.includes(s.role)) throw forbidden();
  const p = new URL(request.url).searchParams;
  const out = await def.run(env, p, s);
  const st = await env.DB.prepare("SELECT kunci, nilai FROM settings WHERE kunci IN ('nama_persatuan','no_pendaftaran','alamat')").all();
  const persatuan = Object.fromEntries(st.results.map((x) => [x.kunci, x.nilai]));
  const tapis = [...p.entries()].filter(([k]) => k !== 'eksport').map(([k, v]) => `${k}=${v}`).join(' ').slice(0, 200);
  // Laporan mengandungi data peribadi: setiap jana/eksport direkod.
  await auditStmt(env, { user_id: s.user_id, tindakan: p.get('eksport') ? 'EKSPORT_LAPORAN' : 'LIHAT_LAPORAN', entiti: 'laporan', entiti_id: jenis,
    ringkasan: `${def.nama}${p.get('eksport') ? ' (' + p.get('eksport') + ')' : ''} ${tapis}`.trim(), ip: s.ip }).run();
  return json({ ok: true, jenis, persatuan, dijana_pada: nowIso(), ...out });
}

export async function auditLog(request, env) {
  await requireAuth(request, env, ['admin', 'ydp']);
  const p = new URL(request.url).searchParams;
  const w = []; const b = [];
  if (p.get('tindakan')) { w.push('a.tindakan = ?'); b.push(p.get('tindakan')); }
  if (p.get('pengguna')) { w.push('u.nama_paparan LIKE ? ESCAPE \'\\\''); b.push('%' + p.get('pengguna').replace(/[\\%_]/g, (c) => '\\' + c).slice(0, 60) + '%'); }
  const dari = p.get('dari'); const hingga = p.get('hingga');
  if (dari) { if (!isDate(dari)) throw bad('Tarikh tidak sah.'); w.push('a.masa >= ?'); b.push(dari); }
  if (hingga) { if (!isDate(hingga)) throw bad('Tarikh tidak sah.'); w.push('a.masa < ?'); b.push(hingga + 'T99'); }
  const page = pageNum(p.get('page'), 2000);
  const wh = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const [tot, rows, jenis] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${wh}`).bind(...b),
    env.DB.prepare(`SELECT a.id, a.masa, a.tindakan, a.entiti, a.entiti_id, a.ringkasan, a.ip, u.nama_paparan AS pengguna, u.role
      FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${wh} ORDER BY a.id DESC LIMIT 50 OFFSET ${(page - 1) * 50}`).bind(...b),
    env.DB.prepare('SELECT DISTINCT tindakan FROM audit_log ORDER BY tindakan'),
  ]);
  return json({ ok: true, page, per_page: 50, total: tot.results[0].n, items: rows.results, jenis_tindakan: jenis.results.map((x) => x.tindakan) });
}

const one = async (env, q, ...b) => (await env.DB.prepare(q).bind(...b).first()).n;

export async function dashboard(request, env) {
  const s = await requireAuth(request, env);
  const kad = []; const amaran = [];
  const tahun = myYear(); const today = myToday();
  const add = (kunci, label, nilai, jenis = 'bil', pautan = null) => kad.push({ kunci, label, nilai, jenis, pautan });
  const urus = ['admin', 'ydp', 'su', 'bendahari'].includes(s.role);

  if (urus) {
    add('guru_aktif', 'Guru aktif', await one(env, "SELECT COUNT(*) AS n FROM members WHERE status = 'Aktif'"), 'bil', 'guru');
  }
  if (s.role === 'admin') {
    add('akaun_aktif', 'Akaun guru diaktifkan', await one(env, 'SELECT COUNT(*) AS n FROM users WHERE member_id IS NOT NULL AND aktif = 1'), 'bil', 'pengguna');
  }
  if (['admin', 'ydp', 'bendahari'].includes(s.role)) {
    const k = await kutipanRingkas(env, { dari: `${tahun}-01-01`, hingga: today });
    add('kutipan_tahun', `Kutipan ${tahun}`, k.jumlah_sen, 'rm', `laporan?jenis=kutipan&dari=${tahun}-01-01&hingga=${today}`);
  }
  if (s.role === 'bendahari') {
    const k = await kutipanRingkas(env, { dari: today.slice(0, 8) + '01', hingga: today });
    add('kutipan_bulan', 'Kutipan bulan ini', k.jumlah_sen, 'rm', `laporan?jenis=kutipan&dari=${today.slice(0, 8)}01&hingga=${today}`);
  }
  if (urus) {
    const t = await tunggakanRingkas(env, {});
    add('tunggakan', 'Tunggakan keseluruhan', t.jumlah_sen, 'rm', 'laporan?jenis=tunggakan');
    add('guru_tunggak', 'Guru ada tunggakan', t.bil_guru, 'bil', 'laporan?jenis=tunggakan');
  }
  if (['admin', 'bendahari'].includes(s.role)) {
    const n = await one(env, "SELECT COUNT(*) AS n FROM payments WHERE status = 'Menunggu Kelulusan'");
    add('menunggu_kelulusan', 'Bayaran menunggu kelulusan', n, 'bil', s.role === 'bendahari' ? 'kelulusan' : 'bayaran');
  }
  const tMenunggu = { su: ['Dihantar'], bendahari: ['Disemak', 'Diluluskan'], ydp: ['Disahkan'] }[s.role];
  if (tMenunggu) add('tuntutan_menunggu', 'Tuntutan menunggu tindakan anda', await one(env, `SELECT COUNT(*) AS n FROM claims WHERE status IN (${tMenunggu.map(() => '?').join(',')})`, ...tMenunggu), 'bil', 'tuntutan');
  if (s.role === 'admin') add('tuntutan_proses', 'Tuntutan dalam proses', await one(env, "SELECT COUNT(*) AS n FROM claims WHERE status IN ('Dihantar','Disemak','Disahkan','Diluluskan')"), 'bil', 'tuntutan');
  if (['admin', 'ydp', 'su'].includes(s.role)) add('aduan_baharu', 'Aduan baharu', await one(env, "SELECT COUNT(*) AS n FROM complaints WHERE status = 'Baharu'"), 'bil', 'aduan');

  if (s.member_id) {
    const t = await tunggakanRingkas(env, { memberId: s.member_id });
    add('tunggakan_saya', 'Tunggakan yuran saya', t.jumlah_sen, 'rm', 'yuran-saya');
    add('bulan_tunggak_saya', 'Bulan belum dibayar', t.bulan, 'bil', 'yuran-saya');
    const m = await one(env, "SELECT COUNT(*) AS n FROM payments WHERE member_id = ? AND status IN ('Menunggu Kelulusan','Menunggu Bayaran')", s.member_id);
    if (m) add('bayaran_saya_menunggu', 'Bayaran saya sedang diproses', m, 'bil', 'bayaran');
    const c = await one(env, "SELECT COUNT(*) AS n FROM claims WHERE member_id = ? AND status IN ('Draf','Dihantar','Disemak','Disahkan','Diluluskan')", s.member_id);
    if (c) add('tuntutan_saya', 'Tuntutan saya aktif', c, 'bil', 'tuntutan?skop=saya');
  }

  if (['admin', 'bendahari'].includes(s.role)) {
    const tamat = (await env.DB.prepare("SELECT nilai FROM settings WHERE kunci = 'bayarcash_token_tamat'").first())?.nilai;
    if (bayarcashReady(env) && tamat && isDate(tamat)) {
      const hari = Math.round((Date.parse(tamat) - Date.parse(today)) / 86400000);
      if (hari < 0) amaran.push({ jenis: 'error', mesej: `Token Bayarcash telah tamat pada ${tamat}. Bayaran online akan gagal sehingga token baharu dipasang.` });
      else if (hari <= 30) amaran.push({ jenis: 'warning', mesej: `Token Bayarcash akan tamat dalam ${hari} hari (${tamat}). Jana token baharu di portal Bayarcash dan kemas kini secret.` });
    }
    if (!bayarcashReady(env)) amaran.push({ jenis: 'info', mesej: 'Bayaran online belum diaktifkan (kunci Bayarcash belum dipasang). Guru hanya boleh bayar melalui slip.' });
  }
  if (['admin', 'su'].includes(s.role)) {
    const n = await one(env, "SELECT COUNT(*) AS n FROM borang_ahli WHERE status = 'Menunggu'");
    if (n) amaran.push({ jenis: 'info', mesej: `${n} borang maklumat ahli menunggu semakan.`, pautan: 'borang-ahli' });
  }
  if (s.member_id) {
    const m = await env.DB.prepare('SELECT no_telefon, alamat FROM members WHERE id = ?').bind(s.member_id).first();
    if (m && (!m.no_telefon || !m.alamat)) amaran.push({ jenis: 'info', mesej: 'Maklumat anda belum lengkap. Sila isi no. telefon dan alamat rumah.', pautan: 'profil' });
  }
  return json({ ok: true, role: s.role, kad, amaran });
}

/** Tugas berjadual harian (wrangler.toml [triggers]). */
export async function runScheduled(env) {
  const now = nowIso();
  const hasil = {};
  const r1 = await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run();
  hasil.sesi = r1.meta.changes;
  const r2 = await env.DB.prepare('DELETE FROM login_attempts WHERE mula < ? AND (disekat_hingga IS NULL OR disekat_hingga < ?)')
    .bind(addMinutes(-24 * 60), now).run();
  hasil.cubaan = r2.meta.changes;
  try { hasil.online = await sweepStaleOnline(env); } catch (e) { hasil.online_ralat = String(e.message || e).slice(0, 200); }
  await auditStmt(env, { tindakan: 'TUGAS_BERJADUAL', entiti: 'sistem', ringkasan: JSON.stringify(hasil) }).run();
  return hasil;
}

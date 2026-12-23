// S-27 Tetapan Sistem (admin): maklumat persatuan, nota resit, maklumat bank, versi notis, tarikh tamat token Bayarcash.
import { json, readJson, bad } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { noFormula, isDate } from '../lib/util.js';

// kunci -> had panjang / pengesah
const KUNCI = {
  nama_persatuan: { max: 150, wajib: true },
  no_pendaftaran: { max: 50 },
  alamat: { max: 300 },
  maklumat_bank: { max: 300 },
  nota_resit: { max: 300 },
  versi_notis_privasi: { max: 10, wajib: true, re: /^\d+(\.\d+){0,2}$/ },
  bayarcash_token_tamat: { max: 10, tarikh: true },
  // Laman web ahli (dipapar awam di halaman hadapan)
  telefon_hubungi: { max: 50 },
  emel_hubungi: { max: 120, re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  waktu_operasi: { max: 150 },
  tentang_persatuan: { max: 2000, baris: true },
  hero_gambar: { max: 4000, baris: true, sah: semakPautanGambar }, // pautan gambar header, satu sebaris
  hero_video: { max: 60, re: /^[a-z0-9]+(-[a-z0-9]+)*$/ }, // nama fail dalam public/video (senarai: VIDEO_HERO dalam public/js/hero.js)
  min_separa_sen: { max: 6, re: /^\d{1,6}$/, lalai: '1000' }, // bayaran sebahagian minimum (sen)
  addon_semak_resit: { max: 1, re: /^[01]$/, lalai: '1' },
  addon_whatsapp: { max: 1, re: /^[01]$/, lalai: '1' },
};

const MAX_GAMBAR = 6;
/** Satu pautan https sebaris. Pulangkan teks yang dikemaskan atau lontar ralat yang menyebut baris berkenaan. */
function semakPautanGambar(teks) {
  const baris = String(teks ?? '').split(/\r\n?|\n/).map((x) => x.trim()).filter(Boolean);
  if (baris.length > MAX_GAMBAR) throw bad(`Maksimum ${MAX_GAMBAR} gambar header.`);
  return baris.map((b, i) => {
    let u = null;
    try { u = new URL(b); } catch { /* ralat di bawah */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password || /\s/.test(b)) throw bad(`Pautan gambar ${i + 1} tidak sah. Ia mesti bermula dengan https://`);
    if (u.href.length > 600) throw bad(`Pautan gambar ${i + 1} terlalu panjang (maksimum 600 aksara).`);
    return u.href;
  }).join('\n');
}

export async function getSettings(request, env) {
  await requireAuth(request, env, ['admin']);
  const r = await env.DB.prepare(`SELECT kunci, nilai FROM settings WHERE kunci IN (${Object.keys(KUNCI).map(() => '?').join(',')})`).bind(...Object.keys(KUNCI)).all();
  const st = Object.fromEntries(Object.entries(KUNCI).map(([k, r]) => [k, r.lalai || '']));
  for (const x of r.results) st[x.kunci] = x.nilai ?? '';
  return json({ ok: true, settings: st });
}

export async function putSettings(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  const b = await readJson(request);
  const stmts = []; const ubah = [];
  for (const [k, rule] of Object.entries(KUNCI)) {
    if (b[k] === undefined) continue;
    const v = rule.sah ? rule.sah(b[k]) : rule.baris
      ? String(b[k] ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, rule.max)
      : noFormula(b[k]).slice(0, rule.max);
    if (rule.wajib && !v) throw bad(`Medan ${k} wajib.`);
    if (v && rule.re && !rule.re.test(v)) throw bad(`Format ${k} tidak sah.`);
    if (v && rule.tarikh && !isDate(v)) throw bad('Tarikh tidak sah (YYYY-MM-DD).');
    stmts.push(env.DB.prepare('INSERT INTO settings (kunci, nilai) VALUES (?, ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai').bind(k, v));
    ubah.push(k);
  }
  if (!stmts.length) throw bad('Tiada perubahan.');
  stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_TETAPAN', entiti: 'settings', ringkasan: ubah.join(', '), ip: s.ip }));
  await env.DB.batch(stmts);
  return json({ ok: true });
}

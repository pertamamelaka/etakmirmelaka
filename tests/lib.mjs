// Pembantu ujian bersama (Fasa 2 ke atas). Jalankan pada DB local + wrangler dev di port 8787.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

export { assert };
export const BASE = process.env.BASE || 'http://127.0.0.1:8787';
let pass = 0;
export const ok = (n) => { pass++; console.log('  ✓', n); };
export const done = (label) => console.log(`\nLULUS ${pass} ujian ${label}`);

// Baca/tulis fail SQLite D1 tempatan terus (jauh lebih laju daripada melancarkan wrangler setiap kali).
const D1_DIR = (process.env.D1_STATE || '.wrangler/state') + '/v3/d1/miniflare-D1DatabaseObject';
let db;
function buka() {
  if (db) return db;
  const f = readdirSync(D1_DIR).filter((x) => x.endsWith('.sqlite') && x !== 'metadata.sqlite');
  if (f.length !== 1) throw new Error(`Dijangka satu DB tempatan dalam ${D1_DIR}, jumpa ${f.length}`);
  db = new DatabaseSync(join(D1_DIR, f[0]));
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
  return db;
}
/** Satu pernyataan: pulangkan baris. Beberapa pernyataan (dipisah ;): laksana semua, pulangkan []. */
export function sql(q) {
  if (/;\s*\S/.test(q)) { buka().exec(q); return []; }
  return buka().prepare(q).all().map((r) => ({ ...r }));
}
export const esc = (s) => String(s).replace(/'/g, "''");

export class Client {
  constructor(ip) { this.cookie = null; this.ip = ip || '10.9.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250 + 1); }
  async req(method, path, body, extraHeaders = {}) {
    const headers = { 'CF-Connecting-IP': this.ip, ...extraHeaders };
    if (this.cookie) headers.Cookie = this.cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && !('Origin' in extraHeaders)) headers.Origin = BASE;
    if (extraHeaders.Origin === null) delete headers.Origin;
    const r = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
    const sc = r.headers.get('set-cookie');
    if (sc && sc.startsWith('__Host-sesi')) { const v = sc.split(';')[0]; this.cookie = v.endsWith('=') ? null : v; }
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers, text };
  }
  get(p) { return this.req('GET', p); }
  post(p, b = {}, h) { return this.req('POST', p, b, h); }
  put(p, b = {}, h) { return this.req('PUT', p, b, h); }
  del(p, b = {}, h) { return this.req('DELETE', p, b, h); }
}

// Ahli + akaun ujian untuk setiap role. Kata laluan disimpan sama format dengan Worker (PBKDF2, 1000 iterasi
// untuk kelajuan ujian; verifyPassword menerima 1000-100000).
export const PW = 'Ujian#Kata1';
export const U = {
  admin: { member: '55555555-5555-4555-8555-555555555555', ic: '900909045009', nama: 'ADMIN PERTAMA UJIAN', daerah: 1 },
  ydp: { member: '66666666-6666-4666-8666-666666666666', ic: '700606045006', nama: 'YUSOF BIN UJIAN', daerah: 1 },
  su: { member: '77777777-7777-4777-8777-777777777777', ic: '710707045007', nama: 'SALMAH BINTI UJIAN', daerah: 2 },
  bendahari: { member: '88888888-8888-4888-8888-888888888888', ic: '720808045008', nama: 'BADRUL BIN UJIAN', daerah: 3 },
  guru: { member: '11111111-1111-4111-8111-111111111111', ic: '800101045001', nama: 'AHMAD BIN UJIAN', daerah: 1 },
  guru2: { member: '22222222-2222-4222-8222-222222222222', ic: '810202045002', nama: 'SITI BINTI UJIAN', daerah: 2 },
};

function hashPw(pw) {
  const salt = randomBytes(16);
  const bits = pbkdf2Sync(pw, salt, 1000, 32, 'sha256');
  return { hash: `pbkdf2-sha256$1000$${bits.toString('base64')}`, salt: salt.toString('base64') };
}

/** Pastikan semua akaun ujian wujud, aktif, kata laluan PW, sudah setuju notis. */
export function seedUsers() {
  const stmts = [];
  for (const [role0, u] of Object.entries(U)) {
    const role = role0.startsWith('guru') ? 'guru' : role0;
    const { hash, salt } = hashPw(PW);
    stmts.push(`INSERT OR IGNORE INTO members (id, ic_no, nama, daerah_id) VALUES ('${u.member}', '${u.ic}', '${u.nama}', ${u.daerah})`);
    stmts.push(`INSERT INTO users (id, member_id, role, nama_paparan, ic_no, password_hash, password_salt, aktif, must_change_password)
      VALUES (lower(hex(randomblob(16))), '${u.member}', '${role}', '${u.nama}', '${u.ic}', '${hash}', '${salt}', 1, 0)
      ON CONFLICT(ic_no) DO UPDATE SET role = excluded.role, member_id = excluded.member_id, password_hash = excluded.password_hash,
        password_salt = excluded.password_salt, aktif = 1, must_change_password = 0`);
    stmts.push(`INSERT INTO consents (user_id, versi_notis, jenis) SELECT id, (SELECT nilai FROM settings WHERE kunci='versi_notis_privasi'), 'umum' FROM users WHERE ic_no = '${u.ic}'`);
  }
  stmts.push('DELETE FROM login_attempts');
  sql(stmts.join(';\n'));
}

export async function login(key) {
  const c = new Client();
  const r = await c.post('/api/auth/login', { ic: U[key].ic, kata_laluan: PW });
  assert.equal(r.status, 200, `log masuk ${key}: ${JSON.stringify(r.data)}`);
  c.user = r.data.user;
  return c;
}

export async function loginAll() {
  const s = {};
  for (const k of Object.keys(U)) s[k] = await login(k);
  s.anon = new Client();
  return s;
}

export function png1x1() {
  const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = t[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), chunk('IDAT', deflateSync(Buffer.from([0, 0x1b, 0x5e, 0x43]))), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
export const PDF_B64 = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');

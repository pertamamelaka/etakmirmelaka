// Ujian Fasa 0: health, header, fail (upload/download melalui Drive Gateway), static PWA.
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const TOKEN = process.env.SETUP_TOKEN || 'dev-setup-token-0123456789abcdef';
const H = { 'Content-Type': 'application/json', Origin: BASE, 'X-Setup-Token': TOKEN };
let pass = 0;
const ok = (name) => { pass++; console.log('  ✓', name); };

// PNG 1x1 sah
function png1x1() {
  const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = t[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.from([0,0,0,1, 0,0,0,1, 8, 2, 0, 0, 0]);
  return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from([0, 0x1b, 0x5e, 0x43]))), chunk('IEND', Buffer.alloc(0))]);
}
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const exeAsJpg = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 1)]);

async function up(jenis, buf, nama, headers = H) {
  const r = await fetch(`${BASE}/api/files`, { method: 'POST', headers, body: JSON.stringify({ jenis, kaitan_id: 'ujian-fasa0', nama_asal: nama, data_base64: buf.toString('base64') }) });
  return { status: r.status, body: await r.json() };
}

console.log('Fasa 0');
{
  const r = await fetch(`${BASE}/api/health`); const b = await r.json();
  assert.equal(r.status, 200); assert.equal(b.status, 'OK'); assert.equal(b.jadual, 28); assert.equal(b.skema, 'ok'); ok('/api/health OK, 28 jadual, skema terkini');
  for (const h of ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'x-frame-options'])
    assert.ok(r.headers.get(h), h);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/); ok('header keselamatan pada API');
}
{
  const r = await fetch(`${BASE}/`); const t = await r.text();
  assert.equal(r.status, 200); assert.match(t, /<title>e-Takmir Melaka<\/title>/); assert.match(t, /id="app"/);
  assert.match(r.headers.get('content-security-policy') || '', /default-src 'self'/); ok('halaman PWA + header pada fail statik');
  for (const p of ['/manifest.webmanifest', '/sw.js', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/logo.png', '/favicon.ico', '/offline.html']) {
    const x = await fetch(BASE + p); assert.equal(x.status, 200, p);
  }
  ok('manifest, service worker, ikon, offline.html dihidang');
}
{
  // Sejak Fasa 1, /api/files memerlukan sesi; ujian upload penuh ada dalam fasa1.test.mjs.
  const r = await up('gambar', png1x1(), 'x.png');
  assert.equal(r.status, 401); ok('/api/files tanpa sesi: 401 (fail diuji penuh dalam Fasa 1)');
  const nr = await fetch(`${BASE}/api/files`, { method: 'POST', headers: { ...H, Origin: 'https://jahat.example' }, body: '{}' });
  assert.equal(nr.status, 403); ok('Origin asing: 403');
}
{
  const r = await fetch(`${BASE}/api/spike/bayarcash/create`, { method: 'POST', headers: H, body: '{}' });
  assert.equal(r.status, 404); ok('laluan spike Bayarcash tertutup bila SPIKE_BAYARCASH tidak diaktifkan');
}
console.log(`\nLULUS ${pass} ujian Fasa 0`);

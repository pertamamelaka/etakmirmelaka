// Ujian unit pengesahan Google ID token (tandatangan RS256, iss, aud, exp, email_verified).
import assert from 'node:assert/strict';
import { webcrypto as crypto } from 'node:crypto';
import { verifyGoogleIdToken } from '../src/lib/google.js';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
const CID = 'test-client-id.apps.googleusercontent.com';
const now = 1_800_000_000;

async function token(payload, { key = kp.privateKey, header = { alg: 'RS256', kid: 'k1', typ: 'JWT' } } = {}) {
  const data = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(data));
  return `${data}.${b64u(sig)}`;
}
const base = { iss: 'https://accounts.google.com', aud: CID, sub: '123', email: 'Guru@Gmail.com', email_verified: true, iat: now - 10, exp: now + 3600 };
const v = (t) => verifyGoogleIdToken(t, CID, { jwks: [jwk], nowSec: now });

const r = await v(await token(base));
assert.equal(r.email, 'guru@gmail.com'); console.log('  ✓ token sah diterima, email dinormalkan');
await assert.rejects(v(await token({ ...base, aud: 'lain' })), /aud/); console.log('  ✓ aud salah ditolak');
await assert.rejects(v(await token({ ...base, iss: 'https://evil.com' })), /iss/); console.log('  ✓ iss salah ditolak');
await assert.rejects(v(await token({ ...base, exp: now - 3600 })), /exp/); console.log('  ✓ token tamat ditolak');
await assert.rejects(v(await token({ ...base, email_verified: false })), /email/); console.log('  ✓ email belum disahkan ditolak');
await assert.rejects(v(await token(base, { key: other.privateKey })), /tandatangan/); console.log('  ✓ tandatangan kunci lain ditolak');
await assert.rejects(v(await token(base, { header: { alg: 'none', kid: 'k1' } })), /alg/); console.log('  ✓ alg "none" ditolak');
const t = await token(base); const parts = t.split('.');
const forged = `${parts[0]}.${b64u(JSON.stringify({ ...base, email: 'admin@x.com' }))}.${parts[2]}`;
await assert.rejects(v(forged), /tandatangan/); console.log('  ✓ payload diubah ditolak');
console.log('LULUS ujian unit Google ID token');

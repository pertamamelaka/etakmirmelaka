// Sahkan Google ID token di Worker (TRD s.5): tandatangan RS256, iss, aud, exp, email_verified.
import { fromB64Url } from './crypto.js';

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
let cache = { keys: null, exp: 0 };

async function fetchJwks(force = false) {
  if (!force && cache.keys && Date.now() < cache.exp) return cache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error('JWKS Google tidak dapat dimuat');
  const body = await res.json();
  const m = /max-age=(\d+)/.exec(res.headers.get('Cache-Control') || '');
  cache = { keys: body.keys || [], exp: Date.now() + Math.min(Number(m ? m[1] : 3600), 86400) * 1000 };
  return cache.keys;
}

const dec = new TextDecoder();

/**
 * Pulangkan { email, sub, name } jika sah, atau buang Error.
 * opts.jwks / opts.nowSec hanya untuk ujian unit.
 */
export async function verifyGoogleIdToken(token, clientId, opts = {}) {
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID belum ditetapkan');
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || token.length > 4096) throw new Error('format token');
  const header = JSON.parse(dec.decode(fromB64Url(parts[0])));
  const payload = JSON.parse(dec.decode(fromB64Url(parts[1])));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('alg');

  let keys = opts.jwks || (await fetchJwks());
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk && !opts.jwks) {
    keys = await fetchJwks(true); // kunci Google berputar
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Error('kid tidak dikenali');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64Url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new Error('tandatangan');

  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (!ISSUERS.includes(payload.iss)) throw new Error('iss');
  if (payload.aud !== clientId) throw new Error('aud');
  if (typeof payload.exp !== 'number' || payload.exp < now - 60) throw new Error('exp');
  if (typeof payload.iat === 'number' && payload.iat > now + 300) throw new Error('iat');
  if (!(payload.email_verified === true || payload.email_verified === 'true') || !payload.email) throw new Error('email');
  return { email: String(payload.email).toLowerCase(), sub: payload.sub, name: payload.name || null };
}

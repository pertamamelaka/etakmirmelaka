// Header keselamatan untuk semua respons (IPD 0.8, TRD s.6).

const CSP = [
  "default-src 'self'",
  // Google Identity Services sahaja. jsPDF/SheetJS disimpan setempat dalam /vendor.
  "script-src 'self' https://accounts.google.com/gsi/client",
  // 'unsafe-inline' untuk STYLE sahaja: skrip Google Sign-In menyuntik gaya inline pada butang.
  // Skrip kekal ketat (tiada unsafe-inline); data pengguna dipapar dengan textContent.
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  // https: untuk gambar header laman (pautan luar yang ditetapkan admin di Tetapan). Gambar sahaja, bukan skrip.
  "img-src 'self' data: blob: https:",
  // Video header: fail sendiri dalam /video, dimuat sebagai blob (lihat public/js/hero.js).
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' https://accounts.google.com/gsi/",
  "frame-src https://accounts.google.com/gsi/",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function withSecurityHeaders(response, { api = false } = {}) {
  const res = new Response(response.body, response);
  const h = res.headers;
  h.set('Content-Security-Policy', CSP);
  h.set('X-Content-Type-Options', 'nosniff');
  // strict-origin-when-cross-origin diperlukan oleh Google Sign-In (bukan no-referrer).
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('X-Frame-Options', 'DENY');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // Popup Google Sign-In memerlukan same-origin-allow-popups.
  h.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (api) {
    // Data awam laman web (pengumuman/artikel terbit) boleh di-cache sebentar; yang lain no-store.
    if (!(h.get('Cache-Control') || '').startsWith('public')) h.set('Cache-Control', 'no-store');
  } else {
    const ct = h.get('Content-Type') || '';
    if (ct.includes('text/html')) h.set('Cache-Control', 'no-cache');
  }
  return res;
}

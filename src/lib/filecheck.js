// Semakan fail: magic bytes, saiz, nama (TRD s.6, BSD s.5).

export const FILE_RULES = {
  gambar: { mimes: ['image/jpeg', 'image/png'], max: 1024 * 1024 },
  slip: { mimes: ['image/jpeg', 'image/png', 'application/pdf'], max: 2 * 1024 * 1024 },
  lampiran_tuntutan: { mimes: ['image/jpeg', 'image/png', 'application/pdf'], max: 2 * 1024 * 1024 },
  lampiran_aduan: { mimes: ['image/jpeg', 'image/png', 'application/pdf'], max: 2 * 1024 * 1024 },
  belanja: { mimes: ['image/jpeg', 'image/png', 'application/pdf'], max: 2 * 1024 * 1024 }, // resit perbelanjaan (jadual expenses)
  // Laman web ahli (jadual post_files, bukan files).
  gambar_laman: { mimes: ['image/jpeg', 'image/png'], max: 1024 * 1024 },
  lampiran_laman: { mimes: ['image/jpeg', 'image/png', 'application/pdf'], max: 2 * 1024 * 1024 },
};

export const JENIS_KAITAN = {
  gambar: 'member',
  slip: 'payment',
  lampiran_tuntutan: 'claim',
  lampiran_aduan: 'complaint',
  gambar_laman: 'post',
  lampiran_laman: 'post',
};

/** Kesan jenis sebenar daripada bait pertama; abaikan MIME yang diisytiharkan pelayar. */
export function sniffMime(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return 'image/png';
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-') return 'application/pdf';
  return null;
}

export const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

/** Nama asal disanitasi: tiada laluan, tiada aksara kawalan, maks 100 aksara. */
export function sanitizeFilename(name) {
  return String(name || 'fail')
    .split(/[\\/]/).pop()
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/^[.\s]+/, '')
    .slice(0, 100) || 'fail';
}

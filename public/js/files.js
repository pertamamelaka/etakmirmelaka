// Pembantu fail pelayar: mampat gambar (1280px JPEG) dan tukar ke base64 sebelum muat naik.
import { api } from './api.js';

export function bytesToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Kecilkan gambar ke sisi terpanjang `max` px, JPEG kualiti q. Pulangkan Blob. */
export async function compressImage(file, max = 1280, q = 0.82) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), hgt = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = hgt;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, hgt);
  g.drawImage(bmp, 0, 0, w, hgt);
  let blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
  if (blob.size > 1024 * 1024) blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.6));
  return blob;
}

/** Muat naik fail; gambar dimampat dahulu. Slip/lampiran: gambar dimampat, PDF dihantar terus. */
export async function uploadFile(file, jenis, kaitan_id) {
  let blob = file;
  if (file.type.startsWith('image/')) blob = await compressImage(file);
  const max = jenis === 'gambar' ? 1024 * 1024 : 2 * 1024 * 1024;
  if (blob.size > max) throw new Error(`Fail terlalu besar (maks ${max / 1024 / 1024} MB).`);
  const data_base64 = bytesToB64(await blob.arrayBuffer());
  return api('/files', { method: 'POST', body: { jenis, kaitan_id, nama_asal: file.name, data_base64 } });
}

/** Baca fail sebagai base64 (tanpa mampat) untuk dihantar dalam badan JSON yang lain. */
export async function fileToPayload(file) {
  let blob = file;
  if (file.type.startsWith('image/')) blob = await compressImage(file);
  if (blob.size > 2 * 1024 * 1024) throw new Error('Fail terlalu besar (maks 2 MB).');
  return { nama_asal: file.name, data_base64: bytesToB64(await blob.arrayBuffer()) };
}

/** Muat skrip vendor (self-host) sekali sahaja. */
const loaded = {};
export function loadScript(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Gagal memuatkan ' + src));
      document.head.append(s);
    });
  }
  return loaded[src];
}
export const loadXlsx = () => loadScript('/vendor/xlsx.full.min.js');
export const loadPdf = async () => { await loadScript('/vendor/jspdf.umd.min.js'); await loadScript('/vendor/jspdf.plugin.autotable.min.js'); return window.jspdf.jsPDF; };

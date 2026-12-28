// Pembantu am: masa ISO, IC, IP.

/** Masa UTC ISO tanpa milisaat: YYYY-MM-DDTHH:MM:SSZ (sama format dengan default SQL). */
export function nowIso(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function addMinutes(min, from = new Date()) {
  return nowIso(new Date(from.getTime() + min * 60000));
}

export function normalizeIc(v) {
  return String(v ?? '').replace(/[\s-]/g, '');
}

export function isValidIc(ic) {
  return /^[0-9]{12}$/.test(ic);
}

/** IC bertopeng: ******-**-1234 (BSD s.4 peraturan 5). */
export function maskIc(ic) {
  if (!ic) return null;
  return '******-**-' + String(ic).slice(-4);
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For')?.split(',')[0].trim() || '0.0.0.0';
}

export function str(v, { max = 200, min = 0, name = 'Medan' } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') v = String(v);
  v = v.trim();
  if (v.length < min) return { error: `${name} wajib diisi.` };
  if (v.length > max) return { error: `${name} terlalu panjang (maks ${max}).` };
  return { value: v };
}

export const ROLES = ['admin', 'ydp', 'su', 'bendahari', 'guru'];

// ---- Tarikh waktu Malaysia (UTC+8) ----
export function myToday(d = new Date()) {
  return new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
export function myYear() {
  return Number(myToday().slice(0, 4));
}
/** YYYYMM semasa (cth 202612) untuk perbandingan tahun*100+bulan. */
export function myYm() {
  const t = myToday();
  return Number(t.slice(0, 4)) * 100 + Number(t.slice(5, 7));
}
export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
export function ymOf(dateStr) {
  return Number(dateStr.slice(0, 4)) * 100 + Number(dateStr.slice(5, 7));
}

export const URUS = ['admin', 'ydp', 'su', 'bendahari'];
export const IC_PENUH = ['admin', 'ydp', 'su', 'bendahari'];
export const HUBUNGAN = ['admin', 'ydp', 'su'];

/** Buang awalan formula (=, +, -, @) dan aksara kawalan daripada teks import/input (TRD s.6). */
export function noFormula(v) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/^[=+\-@\s]+/, '').trim();
}

export function rm(sen) {
  return 'RM' + (Number(sen || 0) / 100).toFixed(2);
}

export function normPhone(v) {
  const p = String(v ?? '').replace(/[\s-]/g, '').replace(/^\+?60(?=1)/, '0');
  if (!p) return { value: null };
  if (!/^01\d{8,9}$/.test(p)) return { error: 'No. telefon mesti format 01xxxxxxxx (10-11 digit).' };
  return { value: p };
}
export function normEmail(v) {
  const e = String(v ?? '').trim().toLowerCase();
  if (!e) return { value: null };
  if (e.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: 'Email tidak sah.' };
  return { value: e };
}

/** Alamat surat-menyurat: satu perenggan, mesti ada poskod 5 digit. */
export function normAlamat(v) {
  const a = noFormula(String(v ?? '').replace(/\s*[\r\n]+\s*/g, ', ')).replace(/\s+/g, ' ').replace(/(,\s*)+/g, ', ').replace(/,\s*$/, '');
  if (!a) return { value: null };
  if (a.length > 300) return { error: 'Alamat terlalu panjang (maks 300 aksara).' };
  if (a.length < 15 || !/(^|\D)\d{5}(\D|$)/.test(a)) return { error: 'Isi alamat penuh: no. rumah, jalan, poskod 5 digit, bandar dan negeri.' };
  return { value: a };
}

/** Pembantu senarai id untuk IN (...). D1 had 100 parameter per kenyataan. */
export function placeholders(n) {
  return Array(n).fill('?').join(',');
}

/** Nombor halaman selamat (integer 1..max); input bukan nombor -> 1. */
export function pageNum(v, max = 1000) {
  const n = Number.parseInt(String(v ?? '1'), 10);
  return Number.isFinite(n) ? Math.max(1, Math.min(max, n)) : 1;
}

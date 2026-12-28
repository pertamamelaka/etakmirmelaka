// Banding nama yang ditaip ahli dengan nama dalam rekod. Hanya panduan untuk admin; keputusan tetap manusia.
const BUANG = new Set(['BIN', 'BINTI', 'BT', 'BTE', 'BN', 'B', 'AL', 'AP', 'HJ', 'HAJI', 'HJH', 'HAJAH', 'HAJJAH', 'DR', 'DATUK', 'DATO', 'DATIN', 'TUAN', 'PUAN', 'USTAZ', 'USTAZAH']);
const SAMA = { MOHD: 'MUHAMMAD', MUHD: 'MUHAMMAD', MD: 'MUHAMMAD', MOHAMAD: 'MUHAMMAD', MOHAMED: 'MUHAMMAD', MOHAMMAD: 'MUHAMMAD', MOHAMMED: 'MUHAMMAD', MUHAMAD: 'MUHAMMAD', MUHAMMED: 'MUHAMMAD',
  ABD: 'ABDUL', AB: 'ABDUL', NOR: 'NUR', NOOR: 'NUR' };

function pecah(nama) {
  return String(nama ?? '').toUpperCase().replace(/\bA\/([LP])\b/g, 'A$1').replace(/['’`.]/g, (c) => (c === '.' ? ' ' : '')).replace(/[^A-Z\s]/g, ' ')
    .split(/\s+/).filter((x) => x && !BUANG.has(x)).map((x) => SAMA[x] || x);
}

/** 'sama' | 'hampir' | 'lain' */
export function bandingNama(a, b) {
  const x = pecah(a); const y = pecah(b);
  if (!x.length || !y.length) return 'lain';
  if (x.join('') === y.join('')) return 'sama';
  const sy = new Set(y); const sx = new Set(x);
  const kena = [...sx].filter((t) => sy.has(t)).length;
  if (kena === sx.size && kena === sy.size) return 'sama';
  return kena / Math.max(sx.size, sy.size) >= 0.5 ? 'hampir' : 'lain';
}

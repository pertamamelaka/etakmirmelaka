// SQL laporan (F-13) dan ringkasan dashboard (F-14) dikongsi: angka dashboard = angka laporan.
import { myYm, myToday, myYear, isDate, maskIc, HUBUNGAN } from './util.js';
import { bad } from './http.js';

const MAX_BARIS = 10000;

// ---- Penapis dikongsi ----
function intOrNull(v) { const n = Number(v); return v === undefined || v === null || v === '' || !Number.isInteger(n) ? null : n; }

/** Tunggakan: bulan 'Belum Bayar' yang sudah sampai tempoh (tahun*100+bulan <= bulan semasa). */
export function tunggakanWhere({ tahun = null, daerah = null, memberId = null } = {}) {
  const w = ["d.status = 'Belum Bayar'", '(d.tahun * 100 + d.bulan) <= ?']; const b = [myYm()];
  if (tahun) { w.push('d.tahun = ?'); b.push(tahun); }
  if (daerah) { w.push('m.daerah_id = ?'); b.push(daerah); }
  if (memberId) { w.push('d.member_id = ?'); b.push(memberId); }
  return { sql: w.join(' AND '), binds: b };
}

/** Kutipan: bayaran 'Diluluskan' ikut tarikh bayar (semua kaedah termasuk Import). */
export function kutipanWhere({ dari, hingga, kaedah = null }) {
  const w = ["p.status = 'Diluluskan'", 'p.tarikh_bayar >= ?', 'p.tarikh_bayar <= ?']; const b = [dari, hingga];
  if (kaedah) { w.push('p.kaedah = ?'); b.push(kaedah); }
  return { sql: w.join(' AND '), binds: b };
}

export async function tunggakanRingkas(env, f = {}) {
  const w = tunggakanWhere(f);
  const r = await env.DB.prepare(`SELECT COUNT(DISTINCT d.member_id) AS bil_guru, COUNT(*) AS bulan, COALESCE(SUM(d.jumlah_sen - d.dibayar_sen), 0) AS jumlah_sen
    FROM fee_dues d JOIN members m ON m.id = d.member_id WHERE ${w.sql}`).bind(...w.binds).first();
  return r;
}

export async function kutipanRingkas(env, f) {
  const w = kutipanWhere(f);
  const r = await env.DB.prepare(`SELECT p.kaedah, COUNT(*) AS bil, SUM(p.jumlah_sen) AS jumlah_sen FROM payments p WHERE ${w.sql} GROUP BY p.kaedah ORDER BY p.kaedah`).bind(...w.binds).all();
  const per = r.results;
  return { bil: per.reduce((a, x) => a + x.bil, 0), jumlah_sen: per.reduce((a, x) => a + x.jumlah_sen, 0), per_kaedah: per };
}

function range(p) {
  const dari = p.get('dari') || `${myYear()}-01-01`;
  const hingga = p.get('hingga') || myToday();
  if (!isDate(dari) || !isDate(hingga) || dari > hingga) throw bad('Julat tarikh tidak sah.');
  return { dari, hingga };
}
const rmNum = (sen) => (sen == null ? null : Math.round(sen) / 100);
const BULAN = ['', 'Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];

// ---- Definisi laporan ----
// roles: siapa boleh. run(env, p, s) -> { tajuk, tapis, kolum: [[key,label,jenis]], baris, ringkasan: [[label, nilai, jenis]] }
export const LAPORAN = {
  guru: {
    nama: 'Senarai guru', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p, s) {
      const w = []; const b = [];
      const daerah = intOrNull(p.get('daerah')); if (daerah) { w.push('m.daerah_id = ?'); b.push(daerah); }
      const status = p.get('status'); if (status) { w.push('m.status = ?'); b.push(status); }
      const tel = HUBUNGAN.includes(s.role);
      const r = await env.DB.prepare(`SELECT m.nama, m.ic_no, d.nama AS daerah, m.status, m.sekolah, m.no_telefon, m.tarikh_mula_yuran
        FROM members m JOIN daerah d ON d.id = m.daerah_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY d.id, m.nama LIMIT ${MAX_BARIS}`).bind(...b).all();
      const baris = r.results.map((x, i) => ({ bil: i + 1, nama: x.nama, ic: maskIc(x.ic_no), daerah: x.daerah, status: x.status, sekolah: x.sekolah || '', telefon: tel ? x.no_telefon || '' : undefined, mula: x.tarikh_mula_yuran }));
      const kira = {}; for (const x of baris) kira[x.status] = (kira[x.status] || 0) + 1;
      return {
        tajuk: 'Senarai Guru Takmir',
        kolum: [['bil', 'Bil', 'bil'], ['nama', 'Nama'], ['ic', 'No. IC'], ['daerah', 'Daerah'], ['status', 'Status'], ['sekolah', 'Sekolah/Masjid'], ...(tel ? [['telefon', 'Telefon']] : []), ['mula', 'Mula yuran', 'tarikh']],
        baris, ringkasan: [['Jumlah guru', baris.length, 'bil'], ...Object.entries(kira).map(([k, v]) => [k, v, 'bil'])],
      };
    },
  },
  penyata: {
    nama: 'Penyata yuran guru', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p) {
      const id = String(p.get('member_id') || '');
      const m = await env.DB.prepare('SELECT m.nama, m.ic_no, d.nama AS daerah, m.status FROM members m JOIN daerah d ON d.id = m.daerah_id WHERE m.id = ?').bind(id).first();
      if (!m) throw bad('Sila pilih guru.');
      const r = await env.DB.prepare(`SELECT d.tahun, d.bulan, d.jumlah_sen, d.dibayar_sen, d.status, d.cara_bayar, d.tarikh_bayar, p.rujukan, rc.no_resit
        FROM fee_dues d LEFT JOIN payments p ON p.id = d.payment_id LEFT JOIN receipts rc ON rc.payment_id = d.payment_id
        WHERE d.member_id = ? ORDER BY d.tahun, d.bulan`).bind(id).all();
      const now = myYm();
      let dibayar = 0, tunggak = 0, kecuali = 0;
      const baris = r.results.map((x) => {
        dibayar += x.dibayar_sen;
        if (x.status === 'Belum Bayar' && x.tahun * 100 + x.bulan <= now) tunggak += x.jumlah_sen - x.dibayar_sen;
        else if (x.status === 'Dikecualikan') kecuali += 1;
        return { tahun: x.tahun, bulan: BULAN[x.bulan], jumlah: rmNum(x.jumlah_sen), bayar: rmNum(x.dibayar_sen), status: x.status === 'Belum Bayar' && x.dibayar_sen > 0 ? 'Separa' : x.status, cara: x.cara_bayar || '', tarikh: x.tarikh_bayar || '', rujukan: x.rujukan || '', resit: x.no_resit || '' };
      });
      return {
        tajuk: `Penyata Yuran: ${m.nama}`, subtajuk: `No. IC ${maskIc(m.ic_no)} · ${m.daerah} · ${m.status}`,
        kolum: [['tahun', 'Tahun', 'bil'], ['bulan', 'Bulan'], ['jumlah', 'Yuran (RM)', 'rm'], ['bayar', 'Dibayar (RM)', 'rm'], ['status', 'Status'], ['cara', 'Cara'], ['tarikh', 'Tarikh bayar', 'tarikh'], ['rujukan', 'Rujukan'], ['resit', 'No. resit']],
        baris, ringkasan: [['Jumlah dibayar', rmNum(dibayar), 'rm'], ['Tunggakan sehingga bulan ini', rmNum(tunggak), 'rm'], ['Bulan dikecualikan', kecuali, 'bil']],
      };
    },
  },
  tunggakan: {
    nama: 'Tunggakan yuran', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p, s) {
      const f = { tahun: intOrNull(p.get('tahun')), daerah: intOrNull(p.get('daerah')) };
      const w = tunggakanWhere(f);
      const tel = HUBUNGAN.includes(s.role) || s.role === 'bendahari';
      const r = await env.DB.prepare(`SELECT m.id, m.nama, m.ic_no, dr.nama AS daerah, m.no_telefon, m.status, COUNT(*) AS bulan, SUM(d.jumlah_sen - d.dibayar_sen) AS jumlah_sen,
          MIN(d.tahun * 100 + d.bulan) AS awal
        FROM fee_dues d JOIN members m ON m.id = d.member_id JOIN daerah dr ON dr.id = m.daerah_id WHERE ${w.sql}
        GROUP BY m.id ORDER BY jumlah_sen DESC, m.nama LIMIT ${MAX_BARIS}`).bind(...w.binds).all();
      const baris = r.results.map((x, i) => ({ bil: i + 1, member_id: x.id, nama: x.nama, ic: maskIc(x.ic_no), daerah: x.daerah, status: x.status, telefon: tel ? x.no_telefon || '' : undefined,
        bulan: x.bulan, sejak: `${BULAN[x.awal % 100]} ${Math.floor(x.awal / 100)}`, jumlah: rmNum(x.jumlah_sen) }));
      const t = await tunggakanRingkas(env, f);
      return {
        tajuk: `Tunggakan Yuran${f.tahun ? ' ' + f.tahun : ''}`, subtajuk: 'Bulan yang belum dibayar sehingga bulan semasa',
        kolum: [['bil', 'Bil', 'bil'], ['nama', 'Nama'], ['ic', 'No. IC'], ['daerah', 'Daerah'], ['status', 'Status ahli'], ...(tel ? [['telefon', 'Telefon']] : []), ['bulan', 'Bulan', 'bil'], ['sejak', 'Sejak'], ['jumlah', 'Tunggakan (RM)', 'rm']],
        baris, ringkasan: [['Bilangan guru', t.bil_guru, 'bil'], ['Jumlah bulan', t.bulan, 'bil'], ['Jumlah tunggakan', rmNum(t.jumlah_sen), 'rm']],
      };
    },
  },
  tahunan: {
    nama: 'Status yuran ikut tahun', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p) {
      const daerah = intOrNull(p.get('daerah'));
      const kini = myYear();
      const r = await env.DB.prepare(`SELECT m.id, m.nama, dr.nama AS daerah, m.status AS ahli, d.tahun,
          CASE WHEN SUM(d.status != 'Dikecualikan') = 0 THEN '-' WHEN SUM(d.status IN ('Belum Bayar','Menunggu Pengesahan')) = 0 THEN 'Jelas'
               WHEN SUM(d.status = 'Dibayar' OR d.dibayar_sen > 0) > 0 THEN 'Separa' ELSE 'Belum' END AS st
        FROM fee_dues d JOIN members m ON m.id = d.member_id JOIN daerah dr ON dr.id = m.daerah_id
        WHERE d.tahun <= ? ${daerah ? 'AND m.daerah_id = ?' : ''} GROUP BY m.id, d.tahun ORDER BY dr.id, m.nama, m.id, d.tahun LIMIT ${MAX_BARIS * 3}`).bind(kini, ...(daerah ? [daerah] : [])).all();
      const tahun = [...new Set(r.results.map((x) => x.tahun))].sort((a, b) => a - b);
      const by = new Map();
      for (const x of r.results) {
        const b = by.get(x.id) || by.set(x.id, { nama: x.nama, daerah: x.daerah, status: x.ahli, n: 0, ...Object.fromEntries(tahun.map((y) => ['t' + y, '-'])) }).get(x.id);
        b['t' + x.tahun] = x.st; if (x.st === 'Belum') b.n++;
      }
      const baris = [...by.values()].map((x, i) => ({ bil: i + 1, ...x, amaran: x.status === 'Aktif' && x.n >= 3 ? 'Amaran' : '' }));
      return {
        tajuk: 'Status Yuran Ikut Tahun', subtajuk: 'Jelas = selesai, Separa = sebahagian, Belum = belum dibayar, - = tiada yuran. Amaran = ahli aktif dengan 3 tahun atau lebih belum dibayar.',
        kolum: [['bil', 'Bil', 'bil'], ['nama', 'Nama'], ['daerah', 'Daerah'], ['status', 'Status ahli'], ...tahun.map((y) => ['t' + y, String(y)]), ['amaran', 'Amaran']],
        baris, ringkasan: [['Bilangan ahli', baris.length, 'bil'], ['Ahli dalam amaran', baris.filter((x) => x.amaran).length, 'bil'],
          ...(tahun.length ? [[`Jelas ${tahun[tahun.length - 1]}`, baris.filter((x) => x['t' + tahun[tahun.length - 1]] === 'Jelas').length, 'bil']] : [])],
      };
    },
  },
  belanja: {
    nama: 'Perbelanjaan', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p) {
      const { dari, hingga } = range(p);
      const r = await env.DB.prepare(`SELECT e.no_belanja, e.tarikh, k.nama AS kategori, e.perihal, e.penerima, e.rujukan, e.jumlah_sen, e.status
        FROM expenses e JOIN expense_categories k ON k.id = e.kategori_id WHERE e.tarikh >= ? AND e.tarikh <= ? ORDER BY e.tarikh, e.no_belanja LIMIT ${MAX_BARIS}`).bind(dari, hingga).all();
      const baris = r.results.map((x, i) => ({ bil: i + 1, no: x.no_belanja, tarikh: x.tarikh, kategori: x.kategori, perihal: x.perihal, penerima: x.penerima || '', rujukan: x.rujukan || '', status: x.status, jumlah: rmNum(x.jumlah_sen) }));
      const kira = {}; let tot = 0;
      for (const x of r.results) if (x.status === 'Sah') { kira[x.kategori] = (kira[x.kategori] || 0) + x.jumlah_sen; tot += x.jumlah_sen; }
      return {
        tajuk: 'Perbelanjaan', subtajuk: `${dari} hingga ${hingga}. Tidak termasuk tuntutan ahli (lihat laporan Tuntutan).`,
        kolum: [['bil', 'Bil', 'bil'], ['no', 'No.'], ['tarikh', 'Tarikh', 'tarikh'], ['kategori', 'Kategori'], ['perihal', 'Perihal'], ['penerima', 'Penerima'], ['rujukan', 'Rujukan'], ['status', 'Status'], ['jumlah', 'Jumlah (RM)', 'rm']],
        baris, ringkasan: [...Object.entries(kira).map(([k, v]) => [k, rmNum(v), 'rm']), ['Jumlah (tidak termasuk dibatalkan)', rmNum(tot), 'rm']],
      };
    },
  },
  kutipan: {
    nama: 'Kutipan yuran', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p) {
      const { dari, hingga } = range(p);
      const kaedah = ['Bayarcash', 'BCL', 'Manual', 'Import'].includes(p.get('kaedah')) ? p.get('kaedah') : null;
      const w = kutipanWhere({ dari, hingga, kaedah });
      const r = await env.DB.prepare(`SELECT p.tarikh_bayar, p.rujukan, m.nama, dr.nama AS daerah, p.kaedah, p.cara, p.separa, p.skop, p.jumlah_sen, rc.no_resit,
          (SELECT COUNT(*) FROM payment_items pi WHERE pi.payment_id = p.id) AS bulan
        FROM payments p JOIN members m ON m.id = p.member_id JOIN daerah dr ON dr.id = m.daerah_id LEFT JOIN receipts rc ON rc.payment_id = p.id
        WHERE ${w.sql} ORDER BY p.tarikh_bayar, p.rujukan LIMIT ${MAX_BARIS}`).bind(...w.binds).all();
      const baris = r.results.map((x, i) => ({ bil: i + 1, tarikh: x.tarikh_bayar, rujukan: x.rujukan, nama: x.nama, daerah: x.daerah, kaedah: x.kaedah, cara: x.cara || '', skop: x.separa ? 'Sebahagian' : x.skop, bulan: x.bulan, jumlah: rmNum(x.jumlah_sen), resit: x.no_resit || '' }));
      const k = await kutipanRingkas(env, { dari, hingga, kaedah });
      return {
        tajuk: 'Kutipan Yuran', subtajuk: `${dari} hingga ${hingga}${kaedah ? ' · ' + kaedah : ''}`,
        kolum: [['bil', 'Bil', 'bil'], ['tarikh', 'Tarikh', 'tarikh'], ['rujukan', 'Rujukan'], ['nama', 'Nama'], ['daerah', 'Daerah'], ['kaedah', 'Kaedah'], ['cara', 'Cara'], ['skop', 'Skop'], ['bulan', 'Bulan', 'bil'], ['jumlah', 'Jumlah (RM)', 'rm'], ['resit', 'No. resit']],
        baris, ringkasan: [['Bilangan bayaran', k.bil, 'bil'], ...k.per_kaedah.map((x) => [`Kutipan ${x.kaedah}`, rmNum(x.jumlah_sen), 'rm']), ['Jumlah kutipan', rmNum(k.jumlah_sen), 'rm']],
      };
    },
  },
  resit: {
    nama: 'Senarai resit', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p) {
      const { dari, hingga } = range(p);
      const r = await env.DB.prepare(`SELECT rc.no_resit, rc.tarikh_resit, rc.jumlah_sen, p.rujukan, p.kaedah, m.nama
        FROM receipts rc JOIN payments p ON p.id = rc.payment_id JOIN members m ON m.id = p.member_id
        WHERE rc.tarikh_resit >= ? AND rc.tarikh_resit <= ? ORDER BY rc.no_resit LIMIT ${MAX_BARIS}`).bind(dari, hingga).all();
      const baris = r.results.map((x, i) => ({ bil: i + 1, resit: x.no_resit, tarikh: x.tarikh_resit, nama: x.nama, rujukan: x.rujukan, kaedah: x.kaedah, jumlah: rmNum(x.jumlah_sen) }));
      const tot = r.results.reduce((a, x) => a + x.jumlah_sen, 0);
      return {
        tajuk: 'Senarai Resit', subtajuk: `${dari} hingga ${hingga}`,
        kolum: [['bil', 'Bil', 'bil'], ['resit', 'No. resit'], ['tarikh', 'Tarikh', 'tarikh'], ['nama', 'Nama'], ['rujukan', 'Rujukan'], ['kaedah', 'Kaedah'], ['jumlah', 'Jumlah (RM)', 'rm']],
        baris, ringkasan: [['Bilangan resit', baris.length, 'bil'], ['Jumlah', rmNum(tot), 'rm']],
      };
    },
  },
  tuntutan: {
    nama: 'Tuntutan', roles: ['admin', 'ydp', 'su', 'bendahari'],
    async run(env, p) {
      const tahun = intOrNull(p.get('tahun')) || myYear();
      const w = ["c.status != 'Draf'", "substr(c.created_at, 1, 4) = ?"]; const b = [String(tahun)];
      const st = p.get('status'); if (st) { w.push('c.status = ?'); b.push(st); }
      const r = await env.DB.prepare(`SELECT c.no_tuntutan, substr(c.created_at, 1, 10) AS tarikh, t.nama AS jenis, m.nama, dr.nama AS daerah, c.status,
          c.jumlah_dituntut_sen, c.jumlah_diluluskan_sen, c.bayar_tarikh
        FROM claims c JOIN claim_types t ON t.id = c.claim_type_id JOIN members m ON m.id = c.member_id JOIN daerah dr ON dr.id = m.daerah_id
        WHERE ${w.join(' AND ')} ORDER BY c.no_tuntutan LIMIT ${MAX_BARIS}`).bind(...b).all();
      const baris = r.results.map((x, i) => ({ bil: i + 1, no: x.no_tuntutan, tarikh: x.tarikh, jenis: x.jenis, nama: x.nama, daerah: x.daerah, status: x.status,
        dituntut: rmNum(x.jumlah_dituntut_sen), diluluskan: rmNum(x.jumlah_diluluskan_sen), dibayar: x.bayar_tarikh || '' }));
      const lulus = r.results.filter((x) => ['Diluluskan', 'Dibayar'].includes(x.status)).reduce((a, x) => a + (x.jumlah_diluluskan_sen || 0), 0);
      const bayar = r.results.filter((x) => x.status === 'Dibayar').reduce((a, x) => a + (x.jumlah_diluluskan_sen || 0), 0);
      return {
        tajuk: `Tuntutan ${tahun}`, subtajuk: st || 'Semua status (kecuali draf)',
        kolum: [['bil', 'Bil', 'bil'], ['no', 'No. tuntutan'], ['tarikh', 'Tarikh', 'tarikh'], ['jenis', 'Jenis'], ['nama', 'Pemohon'], ['daerah', 'Daerah'], ['status', 'Status'], ['dituntut', 'Dituntut (RM)', 'rm'], ['diluluskan', 'Diluluskan (RM)', 'rm'], ['dibayar', 'Tarikh bayar', 'tarikh']],
        baris, ringkasan: [['Bilangan tuntutan', baris.length, 'bil'], ['Jumlah diluluskan', rmNum(lulus), 'rm'], ['Jumlah dibayar', rmNum(bayar), 'rm']],
      };
    },
  },
  aduan: {
    nama: 'Aduan', roles: ['admin', 'ydp', 'su'],
    async run(env, p) {
      const tahun = intOrNull(p.get('tahun')) || myYear();
      const w = ["substr(c.created_at, 1, 4) = ?"]; const b = [String(tahun)];
      const st = p.get('status'); if (st) { w.push('c.status = ?'); b.push(st); }
      const r = await env.DB.prepare(`SELECT c.no_aduan, substr(c.created_at, 1, 10) AS tarikh, c.tajuk, c.status, u.nama_paparan AS pengadu
        FROM complaints c LEFT JOIN users u ON u.id = c.pengadu_user_id WHERE ${w.join(' AND ')} ORDER BY c.no_aduan LIMIT ${MAX_BARIS}`).bind(...b).all();
      const baris = r.results.map((x, i) => ({ bil: i + 1, no: x.no_aduan, tarikh: x.tarikh, tajuk: x.tajuk, pengadu: x.pengadu || '', status: x.status }));
      const kira = {}; for (const x of baris) kira[x.status] = (kira[x.status] || 0) + 1;
      return {
        tajuk: `Aduan ${tahun}`, subtajuk: 'SULIT',
        kolum: [['bil', 'Bil', 'bil'], ['no', 'No. aduan'], ['tarikh', 'Tarikh', 'tarikh'], ['tajuk', 'Tajuk'], ['pengadu', 'Pengadu'], ['status', 'Status']],
        baris, ringkasan: [['Bilangan aduan', baris.length, 'bil'], ...Object.entries(kira).map(([k, v]) => [k, v, 'bil'])],
      };
    },
  },
};
export { MAX_BARIS };

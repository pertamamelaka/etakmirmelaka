// Jadual yuran (F-05). Jana idempotent dengan INSERT OR IGNORE; tidak menimpa status bayaran.
const MONTHS = "json_each('[1,2,3,4,5,6,7,8,9,10,11,12]')";
// Bulan dalam julat keahlian: dari tarikh_mula_yuran hingga tarikh_status (jika bukan Aktif).
const IN_RANGE = `(:y * 100 + b.value) >= CAST(strftime('%Y%m', m.tarikh_mula_yuran) AS INTEGER)
  AND (m.status = 'Aktif' OR m.tarikh_status IS NULL OR (:y * 100 + b.value) <= CAST(strftime('%Y%m', m.tarikh_status) AS INTEGER))`;

function sql(s, y) {
  return s.replaceAll(':y', String(Number(y)));
}

/**
 * Jumlah satu bulan sebagai ungkapan SQL. Kadar bulanan pilihan: jika tiada (atau 0), kadar tahunan dibahagi kepada 12 bulan,
 * jumlahnya tepat hingga sen (sama dengan `bahagian` dalam lib/peruntukan.js). CAST: nombor D1 diikat sebagai REAL.
 */
export function jumlahBulan(kadar, bulan) {
  if (kadar.kadar_bulanan_sen > 0) return { sql: 'CAST(? AS INTEGER)', binds: [kadar.kadar_bulanan_sen] };
  const t = Number(kadar.kadar_tahunan_sen);
  return { sql: `(CAST(? AS INTEGER) * ${bulan} / 12 - CAST(? AS INTEGER) * (${bulan} - 1) / 12)`, binds: [t, t] };
}

/** Kenyataan jana jadual untuk satu tahun (semua guru, atau satu guru). kadar: baris fee_rates; kadar tahunan mesti ada. */
export function generateStmt(env, tahun, kadar, memberId = null, daerahId = null) {
  const y = Number(tahun);
  if (!Number.isInteger(y) || y < 2020 || y > 2100) throw new Error('tahun tidak sah');
  const j = jumlahBulan(kadar, 'b.value');
  const q = sql(
    `INSERT OR IGNORE INTO fee_dues (id, member_id, tahun, bulan, jumlah_sen, status)
     SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' ||
            substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
            m.id, :y, b.value, ${j.sql}, 'Belum Bayar'
       FROM members m, ${MONTHS} b
      WHERE ${IN_RANGE} ${memberId ? 'AND m.id = ?' : ''} ${daerahId ? 'AND m.daerah_id = ?' : ''}`,
    y
  );
  const binds = [...j.binds];
  if (memberId) binds.push(memberId);
  if (daerahId) binds.push(Number(daerahId));
  return env.DB.prepare(q).bind(...binds);
}

/** Kecualikan bulan Belum Bayar di luar julat keahlian (AUTO), dan pulihkan AUTO yang kembali dalam julat. */
export function autoExemptStmts(env, memberId = null) {
  const by = memberId ? 'AND d.member_id = ?' : '';
  const outside = `(
     (d.tahun * 100 + d.bulan) < CAST(strftime('%Y%m', m.tarikh_mula_yuran) AS INTEGER)
     OR (m.status != 'Aktif' AND m.tarikh_status IS NOT NULL AND (d.tahun * 100 + d.bulan) > CAST(strftime('%Y%m', m.tarikh_status) AS INTEGER)))`;
  const s1 = env.DB.prepare(
    `UPDATE fee_dues AS d SET status = 'Dikecualikan', catatan = 'AUTO: di luar tempoh keahlian'
      FROM members m WHERE m.id = d.member_id AND d.status = 'Belum Bayar' AND d.dibayar_sen = 0 AND ${outside} ${by}`
  );
  const s2 = env.DB.prepare(
    `UPDATE fee_dues AS d SET status = 'Belum Bayar', catatan = NULL
      FROM members m WHERE m.id = d.member_id AND d.status = 'Dikecualikan' AND d.catatan LIKE 'AUTO:%' AND NOT ${outside} ${by}`
  );
  return memberId ? [s1.bind(memberId), s2.bind(memberId)] : [s1, s2];
}

/** Dipanggil selepas status/tarikh guru berubah: jana bulan baharu (tahun aktif) dan selaraskan pengecualian. */
export async function syncDuesWithMember(env, m) {
  const rates = await env.DB.prepare('SELECT tahun, kadar_tahunan_sen, kadar_bulanan_sen FROM fee_rates WHERE aktif = 1 AND kadar_tahunan_sen IS NOT NULL').all();
  const stmts = rates.results.map((r) => generateStmt(env, r.tahun, r, m.id));
  stmts.push(...autoExemptStmts(env, m.id));
  await env.DB.batch(stmts);
}

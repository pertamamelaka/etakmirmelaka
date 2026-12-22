// Kebenaran fail (BSD s.4 peraturan 3). Modul lain (slip, tuntutan, aduan) dibuka dalam fasa masing-masing.
import { forbidden, notFound } from '../lib/http.js';
import { driveDelete } from '../lib/drive.js';
import { nowIso } from '../lib/util.js';
import { canReadComplaintFile } from './complaints.js';
import { canReadClaimFile } from './claims.js';

export const filesAuthz = {
  async canUpload(env, p, { jenis, kaitan_id }) {
    if (jenis === 'gambar') {
      const m = await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind(kaitan_id).first();
      if (!m) throw notFound('Rekod guru tidak dijumpai.');
      if (['admin', 'su'].includes(p.role) || p.member_id === kaitan_id) return;
      throw forbidden();
    }
    // Slip dimuat naik bersama bayaran (POST /api/payments/manual), bukan melalui /api/files.
    if (this.extraUpload && (await this.extraUpload(env, p, { jenis, kaitan_id }))) return;
    throw forbidden('Jenis fail ini tidak boleh dimuat naik di sini.');
  },
  /** Selepas gambar dimuat naik: pautkan ke members dan arkib fail lama (best effort). */
  async afterUpload(env, p, { id, jenis, kaitan_id }) {
    if (jenis !== 'gambar') return;
    const old = await env.DB.prepare(
      'SELECT f.id, f.drive_file_id FROM members m JOIN files f ON f.id = m.gambar_file_id WHERE m.id = ?'
    ).bind(kaitan_id).first();
    await env.DB.prepare('UPDATE members SET gambar_file_id = ?, updated_at = ? WHERE id = ?').bind(id, nowIso(), kaitan_id).run();
    if (old) {
      try {
        await driveDelete(env, old.drive_file_id);
        await env.DB.prepare('DELETE FROM files WHERE id = ?').bind(old.id).run();
      } catch (e) {
        console.error('Gagal arkib gambar lama', e);
      }
    }
  },
  async canRead(env, p, f) {
    if (f.jenis === 'gambar') return; // gambar: semua pengguna log masuk
    if (f.jenis === 'slip') {
      if (['admin', 'ydp', 'su', 'bendahari'].includes(p.role)) return;
      const pay = await env.DB.prepare('SELECT member_id FROM payments WHERE id = ?').bind(f.kaitan_id).first();
      if (pay && p.member_id && pay.member_id === p.member_id) return;
      throw notFound('Fail tidak dijumpai.');
    }
    if (await canReadComplaintFile(env, p, f)) return;
    if (await canReadClaimFile(env, p, f)) return;
    if (this.extraRead && (await this.extraRead(env, p, f))) return;
    throw notFound('Fail tidak dijumpai.');
  },
};

// /api/files: muat naik dan muat turun melalui Google Drive API. Pautan Drive tidak pernah didedahkan.
import { json, readJson, bad, notFound } from '../lib/http.js';
import { fromB64 } from '../lib/crypto.js';
import { FILE_RULES, JENIS_KAITAN, sniffMime, EXT } from '../lib/filecheck.js';
import { driveDownload } from '../lib/drive.js';
import { auditStmt } from '../lib/audit.js';
import { uploadToDrive, fileInsertStmt, discardDrive } from '../lib/storage.js';

// Kebenaran disuntik oleh pemanggil (authz.canUpload / authz.canRead) supaya modul ini tidak tahu tentang sesi.
export async function uploadFile(request, env, principal, authz) {
  const body = await readJson(request, 3 * 1024 * 1024);
  const jenis = String(body.jenis || '');
  if (!FILE_RULES[jenis]) throw bad('Jenis fail tidak sah.');
  const kaitan_jenis = JENIS_KAITAN[jenis];
  const kaitan_id = String(body.kaitan_id || '').slice(0, 64);
  if (!kaitan_id) throw bad('kaitan_id wajib.');
  await authz.canUpload(env, principal, { jenis, kaitan_jenis, kaitan_id });
  const f = await uploadToDrive(env, jenis, body);
  try {
    await env.DB.batch([
      fileInsertStmt(env, f, kaitan_id, principal.user_id),
      auditStmt(env, { user_id: principal.user_id, tindakan: 'MUAT_NAIK_FAIL', entiti: 'files', entiti_id: f.id, ringkasan: `${jenis} ${kaitan_jenis}:${kaitan_id} ${f.saiz}B`, ip: principal.ip }),
    ]);
  } catch (e) { await discardDrive(env, f); throw e; }
  if (authz.afterUpload) await authz.afterUpload(env, principal, { id: f.id, jenis, kaitan_jenis, kaitan_id });
  return json({ ok: true, file: { id: f.id, jenis, mime: f.mime, saiz: f.saiz, nama_asal: f.nama_asal } }, 201);
}

export async function downloadFile(request, env, principal, authz, id) {
  const f = await env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(id).first();
  if (!f) throw notFound('Fail tidak dijumpai.');
  await authz.canRead(env, principal, f);
  const { dataB64 } = await driveDownload(env, f.drive_file_id);
  const bytes = fromB64(dataB64);
  const mime = sniffMime(bytes) || 'application/octet-stream';
  return new Response(bytes, {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `inline; filename="${f.jenis}.${EXT[mime] || 'bin'}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

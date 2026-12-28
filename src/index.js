// e-Takmir Melaka: Worker utama (API + static assets).
import { errorResponse, notFound, HttpError } from './lib/http.js';
import { withSecurityHeaders } from './lib/security.js';
import { requireAuth } from './lib/session.js';
import { health } from './routes/health.js';
import { uploadFile, downloadFile } from './routes/files.js';
import { filesAuthz } from './routes/files-authz.js';
import { createOnline, gatewayCallback, gatewayReturn, checkStatus, cancelOnline, listEvents, reprocessEvent } from './routes/gateway.js';
import { setupAdmin, usersExist } from './routes/setup.js';
import { config, login, loginGoogle, activate, logout, me, consent } from './routes/auth.js';
import { changePassword, linkGoogle, unlinkGoogle, logoutAll } from './routes/account.js';
import { listUsers, listOtherUsers, generateCodes, setRole, setActive } from './routes/admin-users.js';
import { semakBorang, hantarBorang, senaraiBorang, tetapkanBorang, lulusBorang, tolakBorang } from './routes/borang-ahli.js';
import { listBuku, createBuku, batalBuku, importBuku, listPenyata, drafPenyata, terbitPenyata, tarikPenyata } from './routes/penyata.js';
import { listDaerah } from './routes/misc.js';
import { listReports, runReport, auditLog, dashboard, runScheduled } from './routes/reports.js';
import { listRates, putRate, generateYear, duesMatrix, myDues, memberDuesApi, exemptDues, quoteApi } from './routes/fees.js';
import { importPayments, importTotals } from './routes/import-payments.js';
import { createManual, listPayments, getPayment, approvePayment, rejectPayment, getReceipt, publicSettings } from './routes/payments.js';
import { rekodKutipan } from './routes/rekod.js';
import { getSenarai, ubahSenarai, listBelanja, createBelanja, batalBelanja, failBelanja } from './routes/belanja.js';
import { listKewangan, drafSemuaTahun, drafKewangan, terbitKewangan, tarikKewangan } from './routes/kewangan.js';
import { createComplaint, listComplaints, getComplaint, updateComplaint } from './routes/complaints.js';
import { createClaim, updateClaim, addAttachment, removeAttachment, listClaims, getClaim, actOnClaim, listClaimTypes, createClaimType, updateClaimType } from './routes/claims.js';
import { getSettings, putSettings } from './routes/settings.js';
import { lupaKataLaluan, semakPautan, tetapSemula, hantarJemputan, ujiEmel, statusEmel } from './routes/email-auth.js';
import { getDriveStatus, startConnect, connectCallback, disconnect, startGmailConnect, getGmailStatus, disconnectGmail } from './routes/drive-connect.js';
import { semakResit, waReminder } from './routes/addons.js';
import { listMembers, getMember, createMember, updateMember, importMembers, listImportBatches } from './routes/members.js';
import { publicHome, publicList, publicGet, publicFile, ahliHome, ahliList, ahliGet, ahliFile, listPosts, getPost, createPost, updatePost, deletePost, addPostFile, removePostFile, staffFile } from './routes/posts.js';

// Laluan yang menerima POST dari luar (bukan pelayar pengguna): dikecualikan dari semakan Origin.
const EXTERNAL_POST = new Set(['/api/gateway/callback']);
const UUID = '([0-9a-f-]{36})';

const routes = [
  ['GET', /^\/api\/health$/, health],
  ['GET', /^\/api\/config$/, config],
  ['POST', /^\/api\/setup$/, setupAdmin],

  // Auth (F-01, F-02, F-16)
  ['POST', /^\/api\/auth\/login$/, login],
  ['POST', /^\/api\/auth\/google$/, loginGoogle],
  ['POST', /^\/api\/auth\/activate$/, activate],
  ['POST', /^\/api\/auth\/lupa$/, lupaKataLaluan],
  ['POST', /^\/api\/auth\/pautan\/semak$/, semakPautan],
  ['POST', /^\/api\/auth\/pautan$/, tetapSemula],
  ['POST', /^\/api\/auth\/logout$/, logout],
  ['GET', /^\/api\/me$/, me],
  ['POST', /^\/api\/consent$/, consent],

  // S-29 Akaun Saya
  ['POST', /^\/api\/account\/password$/, changePassword],
  ['POST', /^\/api\/account\/google\/link$/, linkGoogle],
  ['POST', /^\/api\/account\/google\/unlink$/, unlinkGoogle],
  ['POST', /^\/api\/account\/logout-all$/, logoutAll],

  // S-26 Urus Pengguna (admin)
  ['GET', /^\/api\/admin\/users$/, listUsers],
  ['GET', /^\/api\/admin\/users\/lain$/, listOtherUsers],
  ['POST', /^\/api\/admin\/activation-codes$/, generateCodes],
  ['POST', /^\/api\/admin\/jemputan$/, hantarJemputan],
  ['POST', /^\/api\/admin\/emel-uji$/, ujiEmel],
  ['GET', /^\/api\/admin\/emel$/, statusEmel],
  ['POST', new RegExp(`^/api/admin/users/${UUID}/role$`), (r, e, m) => setRole(r, e, m[1])],
  ['POST', new RegExp(`^/api/admin/users/${UUID}/aktif$`), (r, e, m) => setActive(r, e, m[1])],

  ['GET', /^\/api\/daerah$/, listDaerah],
  ['GET', /^\/api\/dashboard$/, dashboard],

  // Fasa 2: Guru (F-03, F-04)
  ['GET', /^\/api\/members$/, listMembers],
  ['POST', /^\/api\/members$/, createMember],
  ['POST', /^\/api\/members\/import$/, importMembers],
  ['GET', /^\/api\/import-batches$/, listImportBatches],
  ['GET', new RegExp(`^/api/members/${UUID}$`), (r, e, m) => getMember(r, e, m[1])],
  ['PUT', new RegExp(`^/api/members/${UUID}$`), (r, e, m) => updateMember(r, e, m[1])],

  // Fasa 3: Yuran (F-05, F-06, F-10)
  ['GET', /^\/api\/fee-rates$/, listRates],
  ['PUT', /^\/api\/fee-rates\/(\d{4})$/, (r, e, m) => putRate(r, e, m[1])],
  ['POST', /^\/api\/fee-rates\/(\d{4})\/jana$/, (r, e, m) => generateYear(r, e, m[1])],
  ['GET', /^\/api\/dues\/matrix$/, duesMatrix],
  ['GET', /^\/api\/dues\/saya$/, myDues],
  ['GET', new RegExp(`^/api/dues/member/${UUID}$`), (r, e, m) => memberDuesApi(r, e, m[1])],
  ['POST', /^\/api\/dues\/kecuali$/, exemptDues],
  ['POST', /^\/api\/dues\/quote$/, quoteApi],
  ['POST', /^\/api\/payments\/import$/, importPayments],
  ['GET', /^\/api\/payments\/import-totals$/, importTotals],

  // Fasa 4: Bayaran manual, kelulusan, resit (F-08, F-09)
  ['GET', /^\/api\/settings\/umum$/, publicSettings],
  ['POST', /^\/api\/payments\/manual$/, createManual],
  ['GET', /^\/api\/payments$/, listPayments],
  ['GET', new RegExp(`^/api/payments/${UUID}$`), (r, e, m) => getPayment(r, e, m[1])],
  ['POST', new RegExp(`^/api/payments/${UUID}/lulus$`), (r, e, m) => approvePayment(r, e, m[1])],
  ['POST', new RegExp(`^/api/payments/${UUID}/tolak$`), (r, e, m) => rejectPayment(r, e, m[1])],
  ['GET', new RegExp(`^/api/payments/${UUID}/resit$`), (r, e, m) => getReceipt(r, e, m[1])],

  // Rekod kutipan oleh Bendahari, perbelanjaan, kewangan untuk ahli
  ['POST', /^\/api\/payments\/rekod$/, rekodKutipan],
  ['GET', /^\/api\/senarai$/, getSenarai],
  ['POST', /^\/api\/senarai\/(cara|kategori)$/, (r, e, m) => ubahSenarai(r, e, m[1])],
  ['GET', /^\/api\/belanja$/, listBelanja],
  ['POST', /^\/api\/belanja$/, createBelanja],
  ['POST', new RegExp(`^/api/belanja/${UUID}/batal$`), (r, e, m) => batalBelanja(r, e, m[1])],
  ['GET', new RegExp(`^/api/belanja/${UUID}/fail$`), (r, e, m) => failBelanja(r, e, m[1])],
  ['GET', /^\/api\/buku$/, listBuku],
  ['POST', /^\/api\/buku$/, createBuku],
  ['POST', /^\/api\/buku\/import$/, importBuku],
  ['POST', new RegExp(`^/api/buku/${UUID}/batal$`), (r, e, m) => batalBuku(r, e, m[1])],
  ['GET', /^\/api\/penyata$/, listPenyata],
  ['GET', /^\/api\/penyata\/(\d{4})\/draf$/, (r, e, m) => drafPenyata(r, e, m[1])],
  ['POST', /^\/api\/penyata\/(\d{4})$/, (r, e, m) => terbitPenyata(r, e, m[1])],
  ['DELETE', /^\/api\/penyata\/(\d{4})$/, (r, e, m) => tarikPenyata(r, e, m[1])],
  ['GET', /^\/api\/kewangan$/, listKewangan],
  ['GET', /^\/api\/kewangan\/draf$/, drafSemuaTahun],
  ['GET', /^\/api\/kewangan\/(\d{4})\/draf$/, (r, e, m) => drafKewangan(r, e, m[1])],
  ['POST', /^\/api\/kewangan\/(\d{4})$/, (r, e, m) => terbitKewangan(r, e, m[1])],
  ['DELETE', /^\/api\/kewangan\/(\d{4})$/, (r, e, m) => tarikKewangan(r, e, m[1])],

  // Fasa 5: Bayarcash (F-07)
  ['POST', /^\/api\/payments\/online$/, createOnline],
  ['POST', /^\/api\/gateway\/callback$/, gatewayCallback],
  ['GET', /^\/api\/gateway\/return$/, gatewayReturn],
  ['POST', new RegExp(`^/api/payments/${UUID}/semak$`), (r, e, m) => checkStatus(r, e, m[1])],
  ['POST', new RegExp(`^/api/payments/${UUID}/batal$`), (r, e, m) => cancelOnline(r, e, m[1])],
  ['GET', /^\/api\/gateway\/events$/, listEvents],
  ['POST', /^\/api\/gateway\/events\/(PY-\d{4}-\d{6})\/proses$/, (r, e, m) => reprocessEvent(r, e, m[1])],

  // Fasa 6: Aduan (F-12)
  ['POST', /^\/api\/complaints$/, createComplaint],
  ['GET', /^\/api\/complaints$/, listComplaints],
  ['GET', new RegExp(`^/api/complaints/${UUID}$`), (r, e, m) => getComplaint(r, e, m[1])],
  ['PUT', new RegExp(`^/api/complaints/${UUID}$`), (r, e, m) => updateComplaint(r, e, m[1])],

  // Fasa 7: Tuntutan (F-11) dan Tetapan (S-27)
  ['GET', /^\/api\/claim-types$/, listClaimTypes],
  ['POST', /^\/api\/claim-types$/, createClaimType],
  ['PUT', /^\/api\/claim-types\/(\d+)$/, (r, e, m) => updateClaimType(r, e, m[1])],
  ['POST', /^\/api\/claims$/, createClaim],
  ['GET', /^\/api\/claims$/, listClaims],
  ['GET', new RegExp(`^/api/claims/${UUID}$`), (r, e, m) => getClaim(r, e, m[1])],
  ['PUT', new RegExp(`^/api/claims/${UUID}$`), (r, e, m) => updateClaim(r, e, m[1])],
  ['POST', new RegExp(`^/api/claims/${UUID}/lampiran$`), (r, e, m) => addAttachment(r, e, m[1])],
  ['DELETE', new RegExp(`^/api/claims/${UUID}/lampiran/${UUID}$`), (r, e, m) => removeAttachment(r, e, m[1], m[2])],
  ['POST', new RegExp(`^/api/claims/${UUID}/tindakan$`), (r, e, m) => actOnClaim(r, e, m[1])],
  ['GET', /^\/api\/settings$/, getSettings],
  ['PUT', /^\/api\/settings$/, putSettings],
  // Storan fail: sambung Google Drive (OAuth, Cloud Console)
  ['GET', /^\/api\/drive\/status$/, getDriveStatus],
  ['POST', /^\/api\/drive\/sambung$/, startConnect],
  ['GET', /^\/api\/drive\/callback$/, connectCallback],
  ['POST', /^\/api\/drive\/putus$/, disconnect],
  ['GET', /^\/api\/gmail\/status$/, getGmailStatus],
  ['POST', /^\/api\/gmail\/sambung$/, startGmailConnect],
  ['POST', /^\/api\/gmail\/putus$/, disconnectGmail],

  // Fasa 8: Laporan, audit log (F-13, F-15)
  ['GET', /^\/api\/reports$/, listReports],
  ['GET', /^\/api\/reports\/([a-z]+)$/, (r, e, m) => runReport(r, e, m[1])],
  ['GET', /^\/api\/audit$/, auditLog],

  // Fasa 9: Add-on (F-18, F-19)
  ['POST', /^\/api\/public\/semak-resit$/, semakResit],
  ['POST', new RegExp(`^/api/members/${UUID}/peringatan-wa$`), (r, e, m) => waReminder(r, e, m[1])],

  // Laman web ahli: pengumuman dan artikel (awam membaca, Admin/SU menulis)
  ['GET', /^\/api\/public\/laman$/, publicHome],
  ['GET', /^\/api\/public\/pos$/, publicList],
  ['GET', /^\/api\/public\/pos\/([a-z0-9-]{1,100})$/, (r, e, m) => publicGet(r, e, m[1])],
  ['GET', new RegExp(`^/api/public/fail/${UUID}$`), (r, e, m) => publicFile(r, e, m[1])],
  // Borang kemas kini maklumat ahli (awam dengan kod pautan; kelulusan Admin/SU)
  ['POST', /^\/api\/public\/borang-ahli\/semak$/, semakBorang],
  ['POST', /^\/api\/public\/borang-ahli$/, hantarBorang],
  ['GET', /^\/api\/borang-ahli$/, senaraiBorang],
  ['PUT', /^\/api\/borang-ahli\/tetapan$/, tetapkanBorang],
  ['POST', /^\/api\/borang-ahli\/lulus$/, lulusBorang],
  ['POST', new RegExp(`^/api/borang-ahli/${UUID}/tolak$`), (r, e, m) => tolakBorang(r, e, m[1])],
  ['GET', /^\/api\/ahli\/laman$/, ahliHome],
  ['GET', /^\/api\/ahli\/pos$/, ahliList],
  ['GET', /^\/api\/ahli\/pos\/([a-z0-9-]{1,100})$/, (r, e, m) => ahliGet(r, e, m[1])],
  ['GET', new RegExp(`^/api/ahli/fail/${UUID}$`), (r, e, m) => ahliFile(r, e, m[1])],
  ['GET', /^\/api\/posts$/, listPosts],
  ['POST', /^\/api\/posts$/, createPost],
  ['GET', new RegExp(`^/api/posts/${UUID}$`), (r, e, m) => getPost(r, e, m[1])],
  ['PUT', new RegExp(`^/api/posts/${UUID}$`), (r, e, m) => updatePost(r, e, m[1])],
  ['DELETE', new RegExp(`^/api/posts/${UUID}$`), (r, e, m) => deletePost(r, e, m[1])],
  ['POST', new RegExp(`^/api/posts/${UUID}/fail$`), (r, e, m) => addPostFile(r, e, m[1])],
  ['GET', new RegExp(`^/api/posts/${UUID}/fail/${UUID}$`), (r, e, m) => staffFile(r, e, m[1], m[2])],
  ['DELETE', new RegExp(`^/api/posts/${UUID}/fail/${UUID}$`), (r, e, m) => removePostFile(r, e, m[1], m[2])],

  // Fail (Google Drive API)
  ['POST', /^\/api\/files$/, async (r, e) => uploadFile(r, e, await requireAuth(r, e), filesAuthz)],
  ['GET', new RegExp(`^/api/files/${UUID}$`), async (r, e, m) => downloadFile(r, e, await requireAuth(r, e), filesAuthz, m[1])],

];

function checkOrigin(request, url) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  if (EXTERNAL_POST.has(url.pathname)) return;
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin) throw new HttpError(403, 'ORIGIN_DITOLAK', 'Permintaan ditolak.');
}

async function handleApi(request, env, url, ctx) {
  checkOrigin(request, url);
  let methodMismatch = false;
  for (const [method, re, handler] of routes) {
    const m = url.pathname.match(re);
    if (!m) continue;
    if (method !== request.method) { methodMismatch = true; continue; }
    return handler(request, env, m, ctx);
  }
  if (methodMismatch) throw new HttpError(405, 'KAEDAH', 'Kaedah tidak dibenarkan.');
  throw notFound('Laluan API tidak wujud.');
}

async function handleSetupPage(request, env, url) {
  if (request.method !== 'GET') return new Response('Kaedah tidak dibenarkan', { status: 405 });
  if (!env.SETUP_TOKEN || (await usersExist(env))) {
    return new Response('Setup telah dikunci.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return env.ASSETS.fetch(new Request(new URL('/setup', url), request));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      let res;
      try {
        res = await handleApi(request, env, url, ctx);
      } catch (e) {
        res = errorResponse(e);
      }
      return withSecurityHeaders(res, { api: true });
    }
    if (url.pathname === '/setup' || url.pathname === '/setup.html') {
      return withSecurityHeaders(await handleSetupPage(request, env, url));
    }
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runScheduled(env).catch((e) => console.error('Tugas berjadual gagal', e)));
  },
};

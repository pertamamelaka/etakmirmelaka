// Google Identity Services (butang "Sign in with Google"). Hanya Client ID awam di frontend.
let loading;

function loadScript() {
  if (window.google && window.google.accounts) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { loading = null; reject(new Error('Gagal memuat Google Sign-In')); };
      document.head.append(s);
    });
  }
  return loading;
}

/** Papar butang Google dalam el. onCredential(idToken) dipanggil selepas pengguna pilih akaun. */
export async function renderGoogleButton(el, clientId, onCredential, text = 'signin_with') {
  if (!clientId) { el.classList.add('hidden'); return false; }
  try {
    await loadScript();
    window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => onCredential(r.credential), ux_mode: 'popup', auto_select: false });
    window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text, shape: 'rectangular', width: Math.min(el.clientWidth || 320, 400), locale: 'ms' });
    return true;
  } catch {
    el.textContent = 'Google Sign-In tidak dapat dimuat. Guna No. IC dan kata laluan.';
    el.className = 'caption';
    return false;
  }
}

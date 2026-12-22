// Pembantu UI. Data pengguna sentiasa dipaparkan dengan textContent (tiada innerHTML untuk data).

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

export function mount(el, ...children) { append(el, children); return el; }
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export const ROLE_LABEL = { admin: 'Admin', ydp: 'YDP', su: 'Setiausaha', bendahari: 'Bendahari', guru: 'Guru' };

/** DD/MM/YYYY (waktu Malaysia) daripada ISO UTC. */
export function fmtDate(iso, withTime = false) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d)) return '-';
  const opt = { timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: '2-digit', year: 'numeric' };
  if (withTime) Object.assign(opt, { hour: '2-digit', minute: '2-digit', hour12: false });
  return new Intl.DateTimeFormat('en-GB', opt).format(d).replace(',', '');
}

// ---- Toast ----
let toastBox;
export function toast(msg, type = 'success') {
  if (!toastBox) { toastBox = h('div', { class: 'toast-box', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
  const t = h('div', { class: `toast toast-${type}` }, h('span', {}, msg), h('button', { class: 'toast-x', 'aria-label': 'Tutup', onclick: () => t.remove() }, '×'));
  toastBox.append(t);
  if (type !== 'error') setTimeout(() => t.remove(), 5000);
}

// ---- Modal (fokus dikunci, Escape menutup) ----
export function modal({ title, body, actions = [], onClose, wide = false }) {
  const prev = document.activeElement;
  const box = h('div', { class: `modal${wide ? ' modal-wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prev && prev.focus && prev.focus(); onClose && onClose(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      const f = [...box.querySelectorAll('button, [href], input, select, textarea')].filter((x) => !x.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  box.append(
    h('div', { class: 'modal-head' }, h('h2', {}, title), h('button', { class: 'btn btn-ghost modal-x', 'aria-label': 'Tutup', onclick: close }, '×')),
    h('div', { class: 'modal-body' }, body),
    actions.length ? h('div', { class: 'modal-actions' }, actions.map((a) => { const b = h('button', { class: `btn ${a.class || 'btn-secondary'}` }, a.label); b.addEventListener('click', () => a.onClick(close, b)); return b; })) : null,
  );
  const overlay = h('div', { class: 'modal-overlay', onclick: (e) => e.target === overlay && close() }, box);
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  setTimeout(() => (box.querySelector('input, button:not(.modal-x)') || box).focus(), 0);
  return close;
}

// ---- Borang ----
export function field({ label, name, type = 'text', required = false, attrs = {}, hint }) {
  const id = `f-${name}-${Math.random().toString(36).slice(2, 7)}`;
  const input = h('input', { class: 'input', id, name, type, required, ...attrs });
  const err = h('div', { class: 'field-error hidden', id: id + '-err' });
  const wrap = h('div', { class: 'field' },
    h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
    input, hint ? h('div', { class: 'caption' }, hint) : null, err);
  wrap.input = input;
  wrap.setError = (msg) => {
    err.textContent = msg || '';
    err.classList.toggle('hidden', !msg);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg) input.setAttribute('aria-describedby', err.id); else input.removeAttribute('aria-describedby');
  };
  return wrap;
}

export function alertBox(type = 'error') {
  const el = h('div', { class: `alert alert-${type} hidden`, role: 'alert' });
  el.show = (msg, t) => { if (t) el.className = `alert alert-${t}`; el.textContent = msg; el.classList.toggle('hidden', !msg); };
  return el;
}

/** Butang "Memproses..." dan dinyahaktif semasa hantar (elak klik dua kali). */
export async function busy(btn, fn) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Memproses...';
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = label; }
}

export function badge(text, kind = 'muted') {
  return h('span', { class: `badge badge-${kind}` }, text);
}

/** Sel CSV dengan sanitasi formula (=, +, -, @) untuk Excel. */
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function downloadCsv(filename, rows) {
  const text = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

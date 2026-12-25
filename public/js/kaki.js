// Baris hak cipta dan kredit pembangun, dikongsi oleh laman awam, log masuk dan dalam sistem.
import { h } from './ui.js';

/** Bermula 2027; naik sendiri setiap tahun selepas itu (waktu Malaysia). */
export const tahunHakCipta = (kini = Date.now()) => Math.max(2027, new Date(kini + 8 * 3600e3).getUTCFullYear());

export const hakCipta = () => h('span', { class: 'sebaris' }, `© Copyright by PERTAMA ${tahunHakCipta()}`);
export const kredit = () => h('span', { class: 'sebaris' }, 'Powered by ', h('a', { class: 'kredit', href: 'https://annurpro.com/', target: '_blank', rel: 'noopener' }, h('strong', {}, 'AnnurPro')));

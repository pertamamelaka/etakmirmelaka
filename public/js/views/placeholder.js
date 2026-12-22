import { h } from '../ui.js';
export function renderPlaceholder(main, item) {
  main.append(h('h1', {}, item.label), h('div', { class: 'card' },
    h('p', {}, 'Modul ini sedang dibina.'),
    h('p', { class: 'muted' }, `Dijadualkan dalam Fasa ${item.fasa} pelan pelaksanaan.`)));
}

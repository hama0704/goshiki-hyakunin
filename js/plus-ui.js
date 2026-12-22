// 追加機能で共通に使う画面の部品。

import { COLORS, POEMS } from './data.js?v=202612220748';
import { esc } from './ui.js?v=202612220748';

export const rb = (t, yomi) => `<ruby>${esc(t)}<rt>${esc(yomi)}</rt></ruby>`;

/** 五色＋全100首。札の組み合わせを選ぶところで使う */
export const ALL = { id: 'all', name: '全', label: '全100首', hex: '#3b3f5c', soft: '#e6e7ef', nos: POEMS.map((p) => p.no) };
export const SETS = [...COLORS, ALL];
export const setOf = (id) => SETS.find((s) => s.id === id) || SETS[0];

export const chips = (name, items, now) => `<div class="chips" role="group">${items.map((x) => `<button class="chip ${x.id === now ? 'on' : ''}"
  aria-pressed="${x.id === now}" data-${name}="${esc(x.id)}" ${x.hex ? `style="--team:${x.hex}"` : ''} ${x.off ? 'disabled' : ''}>${x.id === now ? '✓ ' : ''}${esc(x.label)}</button>`).join('')}</div>`;
export const setChips = (now, sets = SETS) => chips('set', sets, now);

/** 画面のいちばん上：題名とホームへもどるボタン */
export const head = (title, extra = '') => `<div class="px-head"><h2>${title}</h2>${extra}<button class="btn ghost" data-go="home">← ホームへ</button></div>`;

export const bar = (pct, label) => `<span class="bar" role="img" aria-label="${esc(label)}"><i style="width:${Math.min(100, pct).toFixed(1)}%"></i></span>`;

/** 色の紋章（外部の画像は使わない） */
const GLYPH = {
  ao: '<path d="M12 29q5-8 10 0t10 0 10 0 10 0M12 41q5-8 10 0t10 0 10 0 10 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  momo: '<g fill="#fff"><circle cx="32" cy="21" r="8"/><circle cx="42.5" cy="28.600" r="8"/><circle cx="38.500" cy="41" r="8"/><circle cx="25.500" cy="41" r="8"/><circle cx="21.500" cy="28.600" r="8"/></g><circle cx="32" cy="32" r="5" fill="#b48a2c"/>',
  ki: '<path d="M38 14a19 19 0 1 0 12 28A16 16 0 0 1 38 14z" fill="#fff"/><circle cx="44" cy="24" r="3" fill="#fff"/>',
  midori: '<g fill="#fff"><rect x="20" y="13" width="7" height="17" rx="2"/><rect x="20" y="32" width="7" height="19" rx="2"/><rect x="33" y="20" width="7" height="14" rx="2"/><rect x="33" y="36" width="7" height="15" rx="2"/><path d="M41 24q9-8 13-5-3 8-13 8z"/></g>',
  daidai: '<path d="M18 38a14 14 0 0 1 28 0z" fill="#fff"/><path d="M12 43h40M18 49h28M32 13v6M15 21l4 4M49 21l-4 4" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
};
export function crest(id, { got = true, label = '' } = {}) {
  const c = COLORS.find((x) => x.id === id);
  const inner = id === 'final'
    ? `${COLORS.map((x, i) => { const a = (i * 72 - 90) * Math.PI / 180; return `<circle cx="${(32 + 14 * Math.cos(a)).toFixed(1)}" cy="${(32 + 14 * Math.sin(a)).toFixed(1)}" r="7.500" fill="${got ? x.hex : '#b9b2a6'}" stroke="#fff" stroke-width="2"/>`; }).join('')}`
    : GLYPH[id];
  return `<svg class="crest" viewBox="0 0 64 64" role="img" aria-label="${esc(label)}">
    <circle cx="32" cy="32" r="30" fill="${got ? '#b48a2c' : '#cfc7b8'}"/>
    <circle cx="32" cy="32" r="26" fill="${!got ? '#a39b8e' : id === 'final' ? '#1b2440' : c.hex}"/><g opacity="${got ? 1 : 0.45}">${inner}</g></svg>`;
}

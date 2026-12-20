// 追加機能の保存。もとのゲームの保存（store.js の goshiki-hyakunin-v1）とは別のキーを使い、たがいに影響しない。
// 保存できない・こわれている場合も、その機能の記録が空になるだけで、サイトは動き続ける。

import { newCard, newBossProgress, HIST_MAX, CLEAR_SESSIONS, STAGES } from './plus-rules.js?v=202612201529';

const VERSION = 1;
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const num = (x) => (Number.isFinite(x) && x >= 0 ? x : 0);
const mapObj = (x, f) => Object.fromEntries(Object.entries(obj(x)).map(([k, v]) => [k, f(obj(v), v)]));

/** 保存した内容を読み、足りない・おかしい値を直す */
export const NORMALIZE = {
  challenge: (d) => ({
    best: mapObj(d.best, (b) => ({ score: num(b.score), correct: num(b.correct), acc: num(b.acc), combo: num(b.combo), at: num(b.at) })),
    plays: num(d.plays),
    last: obj(d.last),
  }),
  weak: (d) => ({
    cards: mapObj(d.cards, (c) => ({
      ...newCard(), seen: num(c.seen), ok: num(c.ok), ng: num(c.ng), last: num(c.last),
      hist: (Array.isArray(c.hist) ? c.hist : []).map((x) => (x ? 1 : 0)).slice(-HIST_MAX),
      review: c.review === true, progress: Math.min(CLEAR_SESSIONS, num(c.progress)),
      lastSession: String(c.lastSession ?? ''), won: c.won === true,
    })),
  }),
  boss: (d) => ({
    ...newBossProgress(),
    cleared: mapObj(d.cleared, (_, v) => Math.min(STAGES.length, Math.floor(num(v)))),
    crests: mapObj(d.crests, (_, v) => num(v)),
    final: d.final && typeof d.final === 'object' ? { at: num(d.final.at), color: String(d.final.color ?? '') } : null,
  }),
  badges: (d) => ({ got: mapObj(d.got, (_, v) => num(v)), fresh: Array.isArray(d.fresh) ? d.fresh.map(String) : [] }),
};

export const KEYS = {
  challenge: 'goshikiChallengeV1',
  weak: 'goshikiWeakCardsV1',
  boss: 'goshikiBossProgressV1',
  badges: 'goshikiCollectionBadgesV1',
};

let broken = false; // 保存に失敗したか
export const canSave = () => !broken;

function load(name) {
  let d = {};
  try { d = obj(JSON.parse(localStorage.getItem(KEYS[name]) || '{}')); } catch { /* こわれていたら空から始める */ }
  return NORMALIZE[name](d);
}

export const db = Object.fromEntries(Object.keys(KEYS).map((k) => [k, load(k)]));

export function put(name) {
  try {
    localStorage.setItem(KEYS[name], JSON.stringify({ version: VERSION, ...db[name] }));
    broken = false;
  } catch { broken = true; }
}

/** 1つの機能の記録だけを消す */
export function clear(name) {
  db[name] = NORMALIZE[name]({});
  put(name);
}

export const storageNote = () => (canSave() ? '' : '<p class="px-note" role="alert">この端末では記録を保存できません。遊ぶことはできますが、ページをとじると記録が消えます。</p>');

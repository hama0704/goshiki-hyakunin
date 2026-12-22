// 札ごとの練習の記録と、図鑑の達成。おぼえる・対戦・チャレンジ・ハンターのどこで答えても、ここに1回ずつ足す。
// もとのゲームの★や得点には、いっさいさわらない（★は読むだけ）。

import { COLORS } from './data.js?v=202612221513';
import { state } from './store.js?v=202612221513';
import { db, put } from './plus-store.js?v=202612221513';
import { practiced, newBadges, zukanState, LEARNED_STARS } from './plus-rules.js?v=202612221513';

/** 練習1回ぶんの目印。クイズ1回・対戦1試合・チャレンジ1回ごとに新しくする */
export const newSession = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * 1枚ぶんの正誤を記録する。返り値 { before, after }（失敗したら null）
 * 記録でなにか起きても、呼び出した側のゲームは止めない。
 */
export function recordPractice(no, ok, session) {
  try {
    const before = db.weak.cards[no];
    const after = practiced(before, ok, session, Date.now());
    db.weak.cards[no] = after;
    put('weak');
    updateBadges();
    return { before, after };
  } catch (e) {
    console.warn('練習の記録に失敗しました', e);
    return null;
  }
}

export const starsOf = (no) => state.mastery[no];
export const stateOf = (no) => zukanState(starsOf(no), db.weak.cards[no]);
export const learnedCounts = () => Object.fromEntries(COLORS.map((c) => [c.id, c.nos.filter((no) => (starsOf(no) || 0) >= LEARNED_STARS).length]));

/** 新しく達成したものがあれば1度だけ記録する */
export function updateBadges() {
  const list = newBadges(COLORS, learnedCounts(), db.badges.got);
  if (!list.length) return;
  for (const b of list) { db.badges.got[b.id] = Date.now(); db.badges.fresh.push(b.id); }
  put('badges');
}

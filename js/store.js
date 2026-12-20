// 進み具合の保存（この端末のブラウザの中だけに保存する）。
// 保存できない環境（プライベートブラウズ等）でも、その場では遊べるようにする。

import { COLORS } from './data.js?v=202612201512';
import { expFromOldRecords } from './tylevel.js?v=202612201512';

const KEY = 'goshiki-hyakunin-v1';

function fresh() {
  const per = (v) => Object.fromEntries(COLORS.map((c) => [c.id, v()]));
  return {
    points: per(() => 0),
    record: per(() => ({ win: 0, lose: 0, draw: 0, bestLevel: 0 })),
    mastery: {},            // 首番号 → 0〜5（おぼえるモードの正解の積み重ね）
    typingBest: {},         // 'ao-5' など → { kpm, sec, acc }
    typingExp: 0,           // タイピングの経験値の合計（レベルは tylevel.js で計算）
    settings: { voice: true, speed: 'normal', fudaText: 'kana', showKimari: true },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const saved = JSON.parse(raw);
    const base = fresh();
    return {
      ...base,
      ...saved,
      points: { ...base.points, ...saved.points },
      record: { ...base.record, ...saved.record },
      typingExp: saved.typingExp ?? expFromOldRecords(saved.typingBest),
      settings: { ...base.settings, ...saved.settings },
    };
  } catch {
    return fresh();
  }
}

export const state = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 保存できなくても遊べる */ }
}

export function resetAll() {
  const f = fresh();
  for (const k of Object.keys(f)) state[k] = f[k];
  save();
}

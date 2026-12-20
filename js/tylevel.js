// タイピングのレベル（1〜50）と段位（11段階）。経験値（けいけんち）は1首打ち切るごとにもらえる。
//
// 設計の考え方
// - 打つのがゆっくりでも、間違えても、1首打ち切れば必ず10もらえる（練習すれば必ず上がる）。
// - ていねいさ（ノーミス）と速さは上乗せ。最高レベルまでは、およそ800首ぶん。

export const MAX_LEVEL = 50;

/** その レベル になるのに必要な経験値の合計。次までの量は 20, 30, 40 … と10ずつ増える */
export const expFor = (lv) => 5 * (lv - 1) * (lv + 2);

export const RANKS = [
  { lv: 1,  name: '筆ならし',       yomi: 'ふでならし',       color: '#7a7067' },
  { lv: 5,  name: 'すみすり見習い', yomi: 'すみすりみならい', color: '#4d5a78' },
  { lv: 10, name: '文字ひろい',     yomi: 'もじひろい',       color: '#2f6fd1' },
  { lv: 15, name: '言の葉の書き手', yomi: 'ことのはのかきて', color: '#1b8a8f' },
  { lv: 20, name: '早筆',           yomi: 'はやふで',         color: '#2e8a52' },
  { lv: 25, name: '歌の写し手',     yomi: 'うたのうつして',   color: '#6f8a1c' },
  { lv: 30, name: '流れ筆の名人',   yomi: 'ながれふでのめいじん', color: '#c9641a' },
  { lv: 35, name: '風の筆使い',     yomi: 'かぜのふでつかい', color: '#d14a86' },
  { lv: 40, name: 'いなずまの筆',   yomi: 'いなずまのふで',   color: '#7c4bc0' },
  { lv: 45, name: '千手の筆',       yomi: 'せんじゅのふで',   color: '#c23b2b' },
  { lv: 50, name: '筆の神',         yomi: 'ふでのかみ',       color: '#a87a14' },
];

export function levelOf(exp) {
  let lv = 1;
  while (lv < MAX_LEVEL && exp >= expFor(lv + 1)) lv++;
  return lv;
}

export const rankOf = (lv) => RANKS.filter((r) => lv >= r.lv).pop();

/** 画面表示用。 pct：次のレベルまでの進み具合、left：次のレベルまでの残り */
export function progress(exp) {
  const lv = levelOf(exp);
  const max = lv >= MAX_LEVEL;
  const from = expFor(lv);
  const to = expFor(lv + 1);
  return { exp, lv, max, rank: rankOf(lv), left: max ? 0 : to - exp, pct: max ? 100 : ((exp - from) / (to - from)) * 100 };
}

export const POEM_EXP = 10;
export const CLEAN_EXP = 5;
export const BEST_EXP = 20;
const SPEED = [[400, 10], [300, 8], [200, 6], [120, 4], [60, 2]]; // 1分あたりの打鍵数 → 上乗せ

/** 1首ぶんの経験値 */
export function poemExp({ keys, miss, sec }) {
  const kpm = (keys / Math.max(sec, 0.1)) * 60;
  const clean = miss === 0 ? CLEAN_EXP : 0;
  const speed = SPEED.find(([k]) => kpm >= k)?.[1] ?? 0;
  return { base: POEM_EXP, clean, speed, total: POEM_EXP + clean + speed };
}

/** レベルのしくみができる前の記録から、はじめの経験値を決める（打ち切った記録1つにつき、首数×10） */
export function expFromOldRecords(typingBest = {}) {
  return Object.keys(typingBest).reduce((sum, k) => sum + (Number(k.split('-')[1]) || 0) * POEM_EXP, 0);
}

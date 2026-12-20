// 追加機能（60秒チャレンジ・苦手札ハンター・五色ボスバトル・図鑑）の決まりごと。
// 画面にも保存にもさわらない計算だけを集めてある（tests/plus.mjs で検査する）。

/* ── 60秒チャレンジ ── */
export const CH_SECONDS = [20, 60, 120];
export const CH_POINT = 100;        // 正解1枚
export const CH_COMBO_FROM = 3;     // 何枚目の連続正解から
export const CH_COMBO_POINT = 50;   // いくつ足すか

export const newTally = () => ({ score: 0, correct: 0, miss: 0, combo: 0, maxCombo: 0 });

/** 1回答えたあとの成績。お手つきはコンボが切れるだけで、点は減らない */
export function addAnswer(t, ok) {
  if (!ok) return { ...t, miss: t.miss + 1, combo: 0 };
  const combo = t.combo + 1;
  return {
    ...t, correct: t.correct + 1, combo, maxCombo: Math.max(t.maxCombo, combo),
    score: t.score + CH_POINT + (combo >= CH_COMBO_FROM ? CH_COMBO_POINT : 0),
  };
}

/** 正答率（%）。1問も答えていなければ null */
export const accuracy = (t) => (t.correct + t.miss ? Math.round((t.correct / (t.correct + t.miss)) * 100) : null);

/** 自己ベストは 色・時間・出し方 ごとに分ける */
export const bestKey = (color, sec, mode) => `${color}-${sec}-${mode}`;

/** 結果画面でほめる言葉 */
export function praises(t) {
  const a = accuracy(t);
  const out = [];
  if (a >= 95 && t.correct >= 5) out.push(a === 100 ? 'お手つきなし！ かんぺき' : '正答率95%以上！ 名人のたしかさ');
  if (t.maxCombo >= 20) out.push('20コンボ達成！');
  else if (t.maxCombo >= 10) out.push('10コンボ達成！');
  if (t.correct >= 20) out.push('20枚以上とれた！');
  return out;
}

/** 実際にたった時間で数えるタイマー。止めているあいだは減らない */
export class Countdown {
  constructor(ms, now = () => performance.now()) { this.ms = ms; this.now = now; this.used = 0; this.from = null; }
  get running() { return this.from !== null; }
  start() { if (this.from === null) this.from = this.now(); }
  pause() { if (this.from !== null) { this.used += this.now() - this.from; this.from = null; } }
  left() { return Math.max(0, this.ms - this.used - (this.from === null ? 0 : this.now() - this.from)); }
}

/** 1ラウンドぶんの読む順。直前と同じ歌から始まらないようにする */
export function roundOrder(nos, lastNo, shuffle) {
  const a = shuffle(nos);
  if (a.length > 1 && a[0] === lastNo) a.push(a.shift());
  return a;
}

/* ── 苦手札ハンター ── */
export const CLEAR_SESSIONS = 3;    // まちがえたあと、ちがう練習回で何回正解したら「復習クリア」か
export const HIST_MAX = 10;         // 最近の正誤を何回ぶん残すか
export const WEAK_SHARE = 0.7;      // 出題のうち苦手札のめやす

export const newCard = () => ({ seen: 0, ok: 0, ng: 0, last: 0, hist: [], review: false, progress: 0, lastSession: '', won: false });

/**
 * 1回ぶんの正誤を足した新しい記録を返す。
 * 復習の進み（progress）は、1つの練習回（session）につき最初の1回だけ数える。
 */
export function practiced(card, ok, session, at) {
  const c = { ...newCard(), ...card };
  const firstInSession = c.lastSession !== session;
  const next = {
    ...c, seen: c.seen + 1, ok: c.ok + (ok ? 1 : 0), ng: c.ng + (ok ? 0 : 1), last: at,
    hist: [...c.hist, ok ? 1 : 0].slice(-HIST_MAX), lastSession: session,
  };
  if (!ok) { next.review = true; next.progress = 0; }
  else if (firstInSession) next.progress = Math.min(CLEAR_SESSIONS, c.progress + 1);
  if (next.review && next.progress >= CLEAR_SESSIONS) { next.review = false; next.won = true; }
  return next;
}

export const CARD_STATES = {
  none: { label: 'まだ練習していない', icon: '・' },
  doing: { label: '練習中', icon: '▶' },
  almost: { label: 'あと少し', icon: '◎' },
  clear: { label: '復習クリア', icon: '✓' },
};

export function cardState(c) {
  if (!c?.seen) return 'none';
  if (c.progress >= CLEAR_SESSIONS) return 'clear';
  return c.progress === CLEAR_SESSIONS - 1 ? 'almost' : 'doing';
}

/**
 * 苦手の度合い（0 は苦手札ではない）。大きいほど先に出す。
 * 1回しか出ていない札は、まちがえていてもいちばん低い1にとどめる。
 */
export function weakScore(c) {
  if (!c?.review) return 0;
  if (c.seen <= 1) return 1;
  let s = 1 + c.hist.slice(-5).filter((x) => !x).length * 2;  // 最近まちがえた
  if (c.seen >= 3 && c.ok / c.seen < 0.6) s += 3;             // 正答率が低い
  if (c.progress === 0) s += 1;                               // まちがえたあと、まだ復習していない
  return Math.max(1, s - c.progress * 2);
}

/** 出題する札を選ぶ（同じ回に同じ札は2度出さない）。focus は必ず最初に出す札 */
export function pickHunt({ nos, cards, stars = {}, n, focus = null, shuffle, rnd = Math.random }) {
  const rest = nos.filter((no) => no !== focus);
  const size = Math.min(n, nos.length) - (focus === null ? 0 : 1);
  const by = (f) => (list) => list.map((no) => [no, f(no)]).sort((a, b) => b[1] - a[1]).map(([no]) => no);
  const weak = by((no) => weakScore(cards[no]) + rnd() * 1.5)(rest.filter((no) => weakScore(cards[no]) > 0));
  // その他の札は、おぼえるモードの★が少ないものほど出やすくする
  const other = by((no) => 5 - (stars[no] || 0) + rnd() * 3)(rest.filter((no) => weakScore(cards[no]) === 0));
  const nWeak = Math.max(Math.min(weak.length, Math.round(size * WEAK_SHARE)), size - other.length);
  const picked = shuffle([...weak.slice(0, nWeak), ...other.slice(0, size - nWeak)]);
  return focus === null ? picked : [focus, ...picked];
}

/** 色ごとの数：苦手札・そのうち復習が進んでいる札・復習クリアした札 */
export function huntCounts(nos, cards) {
  const cs = nos.map((no) => cards[no]).filter(Boolean);
  return {
    weak: cs.filter((c) => c.review).length,
    doing: cs.filter((c) => c.review && c.progress > 0).length,
    cleared: cs.filter((c) => c.won && !c.review).length,
  };
}

/** これまでに復習クリアした札の数（同じ札は何度クリアしても1枚） */
export const wonCount = (cards) => Object.values(cards).filter((c) => c.won).length;

/* ── 五色ボスバトル ── */
export const STAGES = [
  { n: 1, name: 'ステージ1', level: 2 },
  { n: 2, name: 'ステージ2', level: 3 },
  { n: 3, name: 'ボス', level: 4 },
];
export const FINAL_LEVEL = 4;

export const newBossProgress = () => ({ cleared: {}, crests: {}, final: null });
export const clearedStage = (p, color) => p.cleared[color] || 0;

/** 'clear' クリア済み / 'open' 挑戦できる / 'locked' 未解放 */
export function stageState(p, color, n) {
  const c = clearedStage(p, color);
  return n <= c ? 'clear' : n === c + 1 ? 'open' : 'locked';
}
export function finalState(p, colorIds) {
  if (p.final) return 'clear';
  return colorIds.every((id) => clearedStage(p, id) >= STAGES.length) ? 'open' : 'locked';
}

/** 試合の結果を反映した新しい進み具合を返す。勝ち以外・未解放の段では何も変わらない */
export function applyBossResult(p, { color, stage, result, at, colorIds }) {
  if (result !== 'win') return p;
  if (stage === 'final') return finalState(p, colorIds) === 'open' ? { ...p, final: { at, color } } : p;
  if (stageState(p, color, stage) !== 'open') return p;
  const next = { ...p, cleared: { ...p.cleared, [color]: stage } };
  if (stage === STAGES.length) next.crests = { ...p.crests, [color]: at };
  return next;
}

/* ── 図鑑 ── */
export const LEARNED_STARS = 3;     // おぼえるモードの「★3つで覚えた」と同じ

export const ZUKAN_STATES = {
  learned: { label: '覚えた', icon: '✓' },
  doing: { label: '練習中', icon: '▶' },
  none: { label: 'まだ練習していない', icon: '・' },
};

/** stars はおぼえるモードの★の数（一度も出ていなければ undefined） */
export function zukanState(stars, card) {
  if ((stars || 0) >= LEARNED_STARS) return 'learned';
  return stars !== undefined || card?.seen ? 'doing' : 'none';
}

/** 達成の一覧。counts：{ 色id: 覚えた数 } */
export function badgeList(colors) {
  const total = (c) => Object.values(c).reduce((a, b) => a + b, 0);
  return [
    { id: 'n5', name: '5首 覚えた', test: (c) => total(c) >= 5 },
    ...colors.map((x) => ({ id: `c-${x.id}`, name: `${x.label} 20首 覚えた`, color: x.id, test: (c) => (c[x.id] || 0) >= 20 })),
    { id: 'n50', name: '50首 覚えた', test: (c) => total(c) >= 50 },
    { id: 'n100', name: '100首 覚えた', test: (c) => total(c) >= 100 },
  ];
}
/** まだ記録していない、新しく達成したもの */
export const newBadges = (colors, counts, got) => badgeList(colors).filter((b) => !got[b.id] && b.test(counts));

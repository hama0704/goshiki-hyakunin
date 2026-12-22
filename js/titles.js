// 称号（20段階）とポイントの計算。称号は色ごとに別々に持つ。
//
// 設計の考え方
// - 1〜15段：レベル2（ふつう）を倒し続ければ、時間はかかっても届く。
// - 16〜20段：必要点が一気に跳ね上がる。さらに15段に達した色では、
//   レベル1・2に勝っても「格下との対局」として得点が1/10になる。
//   → レベル2以下ばかり倒していると到底届かず、レベル3・4に勝つ必要がある。

export const TITLES = [
  { name: '手習い',         yomi: 'てならい',             need: 0 },
  { name: '筆始め',         yomi: 'ふではじめ',           need: 20 },
  { name: '若葉の歌詠み',   yomi: 'わかばのうたよみ',     need: 50 },
  { name: '札拾い',         yomi: 'ふだひろい',           need: 100 },
  { name: '歌覚え',         yomi: 'うたおぼえ',           need: 170 },
  { name: '下の句名取',     yomi: 'しものくなとり',       need: 260 },
  { name: '歌合の客人',     yomi: 'うたあわせのまろうど', need: 380 },
  { name: '歌合の方人',     yomi: 'うたあわせのかたうど', need: 530 },
  { name: '一字決まりの使い手', yomi: 'いちじきまりのつかいて', need: 720 },
  { name: '歌枕の旅人',     yomi: 'うたまくらのたびびと', need: 950 },
  { name: '六位の蔵人',     yomi: 'ろくいのくろうど',     need: 1250 },
  { name: '五位の殿上人',   yomi: 'ごいのてんじょうびと', need: 1600 },
  { name: '歌所の寄人',     yomi: 'うたどころのよりうど', need: 2000 },
  { name: '勅撰の撰者',     yomi: 'ちょくせんのせんじゃ', need: 2450 },
  { name: '歌の宗匠',       yomi: 'うたのそうしょう',     need: 3000 },
  { name: '三十六歌仙',     yomi: 'さんじゅうろっかせん', need: 5000 },
  { name: '六歌仙',         yomi: 'ろっかせん',           need: 8000 }, // 六歌仙のほうが位が上
  { name: '小倉山の主',     yomi: 'おぐらやまのぬし',     need: 12000 },
  { name: '歌聖',           yomi: 'かせい',               need: 18000 },
  { name: 'かるたの神',     yomi: 'かるたのかみ',         need: 27000 },
];

export const LEVELS = [
  { lv: 1, name: 'よわい',   desc: '下の句を最後まで聞いてから取る',   base: 10,  perCard: 1 },
  { lv: 2, name: 'ふつう',   desc: '下の句が半分読まれたら取る',       base: 30,  perCard: 2 },
  { lv: 3, name: 'つよい',   desc: '上の句が読み終わったら取る',       base: 200, perCard: 10 },
  { lv: 4, name: 'さいきょう', desc: '決まり字が読まれた瞬間に取る',   base: 600, perCard: 25 },
];

/** 15段（index 14）に達した色では、レベル1・2の得点は1/10 */
export const LOW_LEVEL_CAP_TIER = 14;

export function tierOf(points) {
  let t = 0;
  TITLES.forEach((x, i) => { if (points >= x.need) t = i; });
  return t;
}

/**
 * 1試合の得点。 my/cpu：取った枚数、tier：対局前のその色の称号段（0始まり）
 * 返り値 { points, result: 'win'|'draw'|'lose', reasons: [...] }
 */
export function pointsForResult({ level, my, cpu, tier }) {
  const L = LEVELS[level - 1];
  const reasons = [];
  let points = 0;
  let result = 'draw';
  if (my > cpu) {
    result = 'win';
    points = L.base + L.perCard * (my - cpu);
    reasons.push(`勝利 ${L.base}点`, `${my - cpu}枚差 ×${L.perCard}点`);
    if (cpu === 0) { points = Math.round(points * 1.5); reasons.push('完全勝利 ×1.5'); }
  } else if (my === cpu) {
    points = Math.round(L.base / 2);
    reasons.push(`引き分け ${points}点`);
  } else {
    result = 'lose';
    if (level >= 3 && my >= 7) {
      points = level === 3 ? 30 : 100;
      reasons.push(`健闘賞 ${points}点（${my}枚取った）`);
    }
  }
  if (level <= 2 && tier >= LOW_LEVEL_CAP_TIER && points > 0) {
    points = Math.max(1, Math.floor(points / 10));
    reasons.push('格下との対局のため 1/10');
  }
  return { points, result, reasons };
}

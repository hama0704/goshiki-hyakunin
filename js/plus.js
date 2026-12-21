// 追加機能のまとめ役。app.js からは、ここにある関数だけを呼ぶ。

import { openChallenge, quitChallenge, stopChallenge, initChallenge } from './challenge.js?v=202612212258';
import { openHunter, startHunt, stopHunter, initHunter } from './hunter.js?v=202612212258';
import { openBoss, initBoss, crestCount } from './boss.js?v=202612212258';
import { openZukan, initZukan, zukanTotal } from './zukan.js?v=202612212258';
import { $, ask } from './ui.js?v=202612212258';
import { db, clear } from './plus-store.js?v=202612212258';
import { updateBadges } from './records.js?v=202612212258';
import { bar, rb } from './plus-ui.js?v=202612212258';

export function initPlus() {
  initChallenge();
  initHunter();
  initBoss();
  initZukan();
}

/** 追加機能の画面なら開いて true を返す。 d は押したボタンの data-*（色や札の指定） */
export function openPlus(name, d = {}) {
  if (name === 'challenge') openChallenge(d.pset);
  else if (name === 'hunter') { if (d.focus) startHunt({ set: d.pset, n: 5, type: 'k2s', focus: Number(d.focus) }); else openHunter(d.pset); }
  else if (name === 'boss') openBoss();
  else if (name === 'zukan') openZukan();
  else return false;
  return true;
}

/** 画面を移る前に聞く（遊んでいる途中なら）。移ってよければ true */
export const quitPlus = () => quitChallenge();

/** 画面を移るときの片づけ */
export function leavePlus() {
  stopChallenge();
  stopHunter();
}

/** ホームに出す、追加機能の入口 */
export function renderPlusHome() {
  updateBadges();
  const weak = Object.values(db.weak.cards).filter((c) => c.review).length;
  const best = Math.max(0, ...Object.entries(db.challenge.best).filter(([k]) => k.includes('-60-')).map(([, b]) => b.score));
  const n = zukanTotal();
  const card = (go, icon, name, text, now) => `<button class="pcard" data-go="${go}"><span class="pc-icon" aria-hidden="true">${icon}</span>
    <span class="pc-body"><b>${name}</b><span>${text}</span><span class="pc-now">${now}</span></span></button>`;
  $('#home-plus').innerHTML = `
    <div class="band-head"><h2>チャレンジ</h2><span class="muted">きょうは どれに ちょうせんする？</span></div>
    <div class="pcards">
      ${card('challenge', '60', '60秒チャレンジ', '時間内に 何枚とれるかな', best ? `自己ベスト ${best.toLocaleString()}点（60秒）` : 'はじめての記録を つくろう')}
      ${card('hunter', '的', '苦手札ハンター', 'まちがえた札を つかまえよう', weak ? `もう一度ためしたい札 ${weak}枚` : 'いまは 苦手札なし')}
      ${card('boss', '主', '五色ボスバトル', `ボスに勝って ${rb('紋章', 'もんしょう')}を集めよう`, `紋章 ${crestCount()} / 5${db.boss.final ? '　最終ボスもクリア！' : ''}`)}
    </div>
    <button class="pcard pc-wide" data-go="zukan"><span class="pc-icon" aria-hidden="true">百</span>
      <span class="pc-body"><b>${rb('百人一首図鑑', 'ひゃくにんいっしゅずかん')}</b><span>100首の歌を見る・聞く・さがす</span>${bar(n, `100首のうち${n}首を覚えた`)}
      <span class="pc-now">覚えた歌 ${n} / 100${db.badges.fresh.length ? '　🏅 新しい達成があります' : ''}</span></span></button>`;
}

/* ── 設定画面：追加機能の記録だけを、えらんで消す ── */
const CLEARABLE = { challenge: '60秒チャレンジの記録', weak: '苦手札ハンターの記録（札ごとの正解・まちがいの数）', boss: 'ボスバトルの記録（ステージと紋章）', badges: '図鑑の達成の記録' };
export const plusSettingsHTML = () => `<hr><p><strong>チャレンジと図鑑の記録を消す</strong><br><span class="muted">上の「リセット」では、次の記録は消えません。消すときは、ここで1つずつえらびます。</span></p>
  ${Object.entries(CLEARABLE).map(([k, v]) => `<div class="set-row"><span>${v}</span><button class="btn danger" data-clear="${k}">消す</button></div>`).join('')}`;

export async function clearPlus(name) {
  if (!CLEARABLE[name]) return;
  if (await ask(`${CLEARABLE[name]}を消します。元にはもどせません。対戦の得点・称号・★・タイピングの記録は消えません。`, '消す', 'やめる')) clear(name);
}

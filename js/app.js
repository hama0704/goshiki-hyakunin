// 画面の切り替え・ホーム（称号一覧）・対戦の準備・設定。

import { COLORS, COLOR_BY_ID, POEM_BY_NO, fullLabel } from './data.js?v=202612211248';
import { TITLES, LEVELS, tierOf, LOW_LEVEL_CAP_TIER } from './titles.js?v=202612211248';
import { levelOf } from './tylevel.js?v=202612211248';
import { state, save, resetAll } from './store.js?v=202612211248';
import { $, esc, show, ask } from './ui.js?v=202612211248';
import { startBattle, quitBattle, initBattle, isBossBattle } from './battle.js?v=202612211248';
import { openLearn, initLearn, learnedCount } from './learn.js?v=202612211248';
import { openTyping, initTyping, stopTyping, levelCard } from './typing.js?v=202612211248';
import { speechAvailable, unlockSpeech, readAloud, stopReadAloud, stopSpeech } from './reader.js?v=202612211248';
import { initPlus, openPlus, quitPlus, leavePlus, renderPlusHome, plusSettingsHTML, clearPlus } from './plus.js?v=202612211248';

let setupColor = 'ao';
let setupLevel = 2;

function titleOf(colorId) {
  const pts = state.points[colorId];
  const t = tierOf(pts);
  const next = TITLES[t + 1];
  const pct = next ? ((pts - TITLES[t].need) / (next.need - TITLES[t].need)) * 100 : 100;
  return { pts, t, next, pct };
}

function renderHome() {
  renderPlusHome();
  $('#title-cards').innerHTML = COLORS.map((c) => {
    const { pts, t, next, pct } = titleOf(c.id);
    const r = state.record[c.id];
    return `<button class="tcard" data-color="${c.id}" style="--team:${c.hex};--team-soft:${c.soft}">
      <span class="tc-fuda">${esc(c.name)}</span>
      <span class="tc-body">
        <span class="tc-rank">${t + 1}<small>段</small>${c.alias ? `<small class="tc-alias">${esc(fullLabel(c))}</small>` : ''}</span>
        <span class="tc-name">${esc(c.name)}の${esc(TITLES[t].name)}</span>
        <span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span>
        <span class="tc-meta">${pts}点 ${next ? `／次まで ${next.need - pts}点` : '／最高位'}</span>
        <span class="tc-meta">${r.win}勝 ${r.lose}敗 ${r.draw}分　覚えた ${learnedCount(c)}/20</span>
      </span>
    </button>`;
  }).join('');

  $('#home-typing').innerHTML = levelCard();
  $('#hero-lv').textContent = `Lv ${levelOf(state.typingExp)}`;

  const tiers = COLORS.map((c) => tierOf(state.points[c.id]));
  $('#title-table').innerHTML = `
    <thead><tr><th>段</th><th>称号</th><th>必要点</th>${COLORS.map((c) => `<th style="color:${c.hex}">${esc(c.name)}</th>`).join('')}</tr></thead>
    <tbody>${TITLES.map((x, i) => `<tr class="${i >= 15 ? 'high' : ''}">
      <td>${i + 1}</td><td>${esc(x.name)}<small class="yomi">${esc(x.yomi)}</small></td><td>${x.need.toLocaleString()}</td>
      ${COLORS.map((c, ci) => `<td>${tiers[ci] >= i ? `<span class="got" style="background:${c.hex}" aria-label="獲得">●</span>` : '<span class="not">・</span>'}</td>`).join('')}
    </tr>`).join('')}</tbody>`;
  const total = tiers.reduce((a, b) => a + b + 1, 0);
  $('#home-total').textContent = `五色あわせて ${total} / 100 段`;
}

function renderSetup() {
  const c = COLOR_BY_ID.get(setupColor);
  const { t } = titleOf(c.id);
  $('#setup').style.setProperty('--team', c.hex);
  $('#setup').style.setProperty('--team-soft', c.soft);
  $('#setup-colors').innerHTML = COLORS.map((x) => `<button class="tab ${x.id === setupColor ? 'on' : ''}" data-c="${x.id}" style="--team:${x.hex}">${esc(x.label)}</button>`).join('');
  const capped = t >= LOW_LEVEL_CAP_TIER;
  $('#setup-levels').innerHTML = LEVELS.map((L) => {
    const low = L.lv <= 2 && capped;
    const win = low ? Math.max(1, Math.floor(L.base / 10)) : L.base;
    return `<button class="lv ${L.lv === setupLevel ? 'on' : ''}" data-lv="${L.lv}">
      <span class="lv-num">レベル${L.lv}</span>
      <span class="lv-name">${esc(L.name)}</span>
      <span class="lv-desc">${esc(L.desc)}</span>
      <span class="lv-pts">勝てば ${win}点〜${low ? '（格下のため1/10）' : ''}</span>
    </button>`;
  }).join('');
  $('#setup-now').innerHTML = `${esc(fullLabel(c))}　いまの称号：<strong>${esc(c.name)}の${esc(TITLES[t].name)}</strong>（${t + 1}段・${state.points[c.id]}点）`;
  $('#setup-note').textContent = capped
    ? '15段に達した色では、レベル1・2に勝っても点は1/10。ここから先はレベル3・4に勝とう。'
    : '16段より上は、レベル3・4に勝たないと届かない高さです。';
}

function renderSettings() {
  const s = state.settings;
  const seg = (name, opts) => `<div class="seg" data-name="${name}">${opts.map(([v, l]) => `<button class="${s[name] === v ? 'on' : ''}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
  $('#settings-main').innerHTML = `
    <div class="set-row"><span>読み上げの音声</span>${seg('voice', [[true, 'ON'], [false, 'OFF']])}</div>
    ${speechAvailable() ? '' : '<p class="muted">この端末では音声読み上げが使えません（文字の表示だけで遊べます）。</p>'}
    <div class="set-row"><span>読む速さ</span>${seg('speed', [['slow', 'ゆっくり'], ['normal', 'ふつう'], ['fast', 'はやい']])}</div>
    <div class="set-row"><span>歌の文字</span>${seg('fudaText', [['kana', 'すべてひらがな'], ['kanji', '漢字まじり（小4までの漢字）']])}</div>
    <div class="set-row"><span>決まり字を知らせる</span>${seg('showKimari', [[true, 'ON'], [false, 'OFF']])}</div>
    <div class="set-row"><span>音声のテスト</span><button class="btn ghost" data-act="test">▶ あきのたの</button></div>
    <hr>
    <div class="set-row"><span>記録をすべて消す</span><button class="btn danger" data-act="reset">リセット</button></div>
    <p class="muted">得点・称号・覚えた度・タイピングのレベルと記録は、この端末のこのブラウザに保存されます。</p>
    ${plusSettingsHTML()}`;
}

/** d：押したボタンの data-*（追加機能の画面で、色や札の指定に使う） */
function go(view, d = {}) {
  leavePlus();
  stopReadAloud();
  stopSpeech();
  if (view !== 'typing') stopTyping();
  if (view === 'home') { renderHome(); show('home'); }
  else if (view === 'setup') { renderSetup(); show('setup'); }
  else if (view === 'learn') openLearn(d.pset);
  else if (view === 'typing') openTyping();
  else if (view === 'settings') { renderSettings(); show('settings'); }
  else openPlus(view, d);
}

function init() {
  initBattle();
  initLearn();
  initTyping();
  initPlus();

  document.addEventListener('click', async (e) => {
    const nav = e.target.closest('[data-go]');
    if (!nav) return;
    if (!$('#battle').hidden) {
      const ok = await quitBattle();
      if (!ok) return;
    }
    if (!(await quitPlus())) return;
    if (nav.dataset.color) setupColor = nav.dataset.color;
    go(nav.dataset.go, nav.dataset);
  });

  $('#title-cards').addEventListener('click', (e) => {
    const b = e.target.closest('[data-color]');
    if (!b) return;
    setupColor = b.dataset.color;
    go('setup');
  });
  $('#setup-colors').addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (b) { setupColor = b.dataset.c; renderSetup(); }
  });
  $('#setup-levels').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lv]');
    if (b) { setupLevel = Number(b.dataset.lv); renderSetup(); }
  });
  $('#setup-start').addEventListener('click', () => startBattle(setupColor, setupLevel));
  $('#bt-quit').addEventListener('click', async () => { if (await quitBattle()) go(isBossBattle() ? 'boss' : 'home'); });

  $('#settings-main').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const segEl = b.closest('.seg');
    if (segEl) {
      const v = b.dataset.v;
      state.settings[segEl.dataset.name] = v === 'true' ? true : v === 'false' ? false : v;
      save();
      renderSettings();
    } else if (b.dataset.clear) {
      await clearPlus(b.dataset.clear);
    } else if (b.dataset.act === 'test') {
      unlockSpeech();
      readAloud(POEM_BY_NO.get(1), { speed: state.settings.speed });
    } else if (b.dataset.act === 'reset') {
      if (await ask('得点・称号・覚えた度・タイピングのレベルと記録をすべて消します。元にはもどせません。', '消す', 'やめる')) {
        resetAll();
        renderSettings();
      }
    }
  });

  go('home');
}

init();

// 60秒スピードチャレンジ。読まれた歌の取り札を、時間内に何枚とれるか。
//
// - 残り時間は、実際にたった時間（plus-rules.js の Countdown）で数える。画面の更新回数では数えない。
// - ほかのタブに移ったら自動で止まり、「つづける」で同じ残り時間から再開する。
// - 読み上げは、対戦と同じ Reader（8拍のリズム）。上の句のあと、下の句まで続けて読む。

import { POEM_BY_NO, fullLabel } from './data.js?v=202612212333';
import { kimarijiLengths, kimarijiText } from './kimari.js?v=202612212333';
import { Reader, unlockSpeech, stopSpeech, speechAvailable, preloadVoices } from './reader.js?v=202612212333';
import { state } from './store.js?v=202612212333';
import { kamiOf } from './text.js?v=202612212333';
import { $, esc, show, shuffle, torifudaHTML, Yomifuda, ask } from './ui.js?v=202612212333';
import { db, put, storageNote } from './plus-store.js?v=202612212333';
import { newTally, addAnswer, accuracy, bestKey, praises, Countdown, roundOrder, CH_SECONDS } from './plus-rules.js?v=202612212333';
import { recordPractice, newSession } from './records.js?v=202612212333';
import { SETS, setOf, setChips, chips, head } from './plus-ui.js?v=202612212333';

const MODES = [
  { id: 'both', label: '音と文字', voice: true, desc: '読む声に合わせて、上の句の文字も出ます。' },
  { id: 'voice', label: '音だけ', voice: true, desc: '声だけで聞き取ります。本番のかるたと同じです。' },
  { id: 'text', label: '文字だけ', voice: false, desc: '音を出さずに、上の句を読んで取ります。' },
];
const BOARD = 20;          // 場にならべる札の数
const HELP_MS = 6000;      // 文字だけのとき、下の句をヒントに出すまで

let pick = { set: 'ao', sec: 60, mode: 'both' };
let g = null;              // 進行中の1回

const voiceOK = () => speechAvailable() && state.settings.voice;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (n) => n.toLocaleString();

/* ── 選ぶ画面 ── */
export function openChallenge(set) {
  stopChallenge();
  const last = db.challenge.last;
  if (SETS.some((s) => s.id === last.set)) pick.set = last.set;
  if (CH_SECONDS.includes(last.sec)) pick.sec = last.sec;
  if (MODES.some((m) => m.id === last.mode)) pick.mode = last.mode;
  if (set) pick.set = setOf(set).id;
  renderSetup();
  show('challenge');
}

function renderSetup() {
  if (!voiceOK()) pick.mode = 'text';
  const b = db.challenge.best[bestKey(pick.set, pick.sec, pick.mode)];
  const mode = MODES.find((m) => m.id === pick.mode);
  $('#challenge').innerHTML = `${head('60秒スピードチャレンジ')}
    <p>読まれた歌の<strong>取り札（下の句）</strong>をさがして、すばやくタッチ！ 時間内に何枚とれるかな。</p>
    <h3>どの札で？</h3>${setChips(pick.set)}
    <h3>時間は？</h3>${chips('sec', CH_SECONDS.map((s) => ({ id: s, label: `${s}秒` })), pick.sec)}
    <h3>歌の出し方は？</h3>${chips('mode', MODES.map((m) => ({ ...m, off: m.voice && !voiceOK() })), pick.mode)}
    <p class="muted">${esc(mode.desc)}${mode.voice ? ' 声が聞こえないときは「文字だけ」をえらんでください。' : ''}
      ${!speechAvailable() ? 'この端末では読み上げが使えないので「文字だけ」で遊べます。' : !state.settings.voice ? '「設定」で読み上げがOFFになっています。' : ''}</p>
    <p class="px-best">この組み合わせの自己ベスト：${b ? `<strong>${fmt(b.score)}</strong>点（${b.correct}枚）` : 'まだありません'}</p>
    <button class="btn primary big-btn" data-act="start">スタート</button>
    <p class="muted">正解は1枚100点。3枚つづけて取ると、そこから1枚150点。お手つきしても点はへりません。</p>${storageNote()}`;
}

/* ── ゲーム ── */
function start() {
  stopChallenge();
  unlockSpeech();
  const set = setOf(pick.set);
  const mode = MODES.find((m) => m.id === pick.mode);
  db.challenge.last = { ...pick };
  put('challenge');
  g = {
    ...pick, team: set, hasVoice: mode.voice && voiceOK(), session: newSession(),
    clock: new Countdown(pick.sec * 1000), tally: newTally(), deck: [], board: [], cur: null,
    q: 0, resolved: true, count: 0, paused: false, phase: 'ready', timers: new Set(), lastNo: null,
    kimari: kimarijiLengths(set.nos),
  };
  g.reader = new Reader({ speed: state.settings.speed, voice: g.hasVoice, onProgress: onProgress });
  $('#challenge').innerHTML = `
    <div class="ch-bar" style="--team:${set.hex}">
      <span class="ch-time" id="ch-time"><small>のこり</small><b id="ch-sec">${pick.sec}</b><small>秒</small></span>
      <span class="ch-stat"><small>取った札</small><b id="ch-ok">0</b></span>
      <span class="ch-stat"><small>得点</small><b id="ch-score">0</b></span>
      <span class="ch-stat" id="ch-combo-box"><small>コンボ</small><b id="ch-combo">0</b></span>
      <button class="btn ghost small" data-act="pause">中断する</button>
      <span class="bar ch-left"><i id="ch-left"></i></span>
    </div>
    <div class="bt-field">
      <div class="bt-reader">
        <div id="ch-fuda" class="yomifuda ${g.mode === 'voice' ? 'ch-listen' : ''}"></div>
      </div>
      <div class="bt-board-wrap">
        <div id="ch-msg" class="bt-msg" aria-live="polite"></div>
        <div id="ch-board" class="board" style="--team:${set.hex}"></div>
      </div>
    </div>`;
  $('#challenge').classList.add('playing');
  g.yf = new Yomifuda($('#ch-fuda'));
  newBoard();
  show('challenge');
  fitCards();
  later(fitCards, 400);
  const me = g;
  g.tick = setInterval(() => { if (g === me) tick(); }, 100);
  ready();
}

/** あとで実行する予定。やめたときにまとめて取り消せるようにしておく */
function later(fn, ms) {
  const me = g;
  const id = setTimeout(() => { me.timers.delete(id); if (g === me) fn(); }, ms);
  me.timers.add(id);
  return id;
}
function clearTimers() {
  g.timers.forEach(clearTimeout);
  g.timers.clear();
}

function newBoard() {
  if (!g.deck.length) g.deck = roundOrder(g.team.nos, g.lastNo, shuffle);
  g.order = g.deck.splice(0, BOARD);
  if (g.hasVoice) preloadVoices(g.order, state.settings.speed);
  g.board = shuffle(g.order);
  $('#ch-board').innerHTML = g.board.map((no) => {
    const p = POEM_BY_NO.get(no);
    return `<button class="tf" data-no="${no}" aria-label="取り札 ${esc(p.shimoKana.join(''))}">${torifudaHTML(p)}</button>`;
  }).join('');
}

/** はじめる前の「3・2・1」 */
function ready(n = 3) {
  g.phase = 'ready';
  if (n === 0) { g.phase = 'play'; next(); return; }
  $('#ch-fuda').style.setProperty('--fuda', g.team.hex);
  $('#ch-fuda').innerHTML = `<div class="memo"><div class="memo-label">よーい</div><div class="memo-sec">${n}</div></div>`;
  msg('札の場所を見ておこう', 'memo');
  later(() => ready(n - 1), 1000);
}

function msg(text, kind = '') {
  const m = $('#ch-msg');
  m.textContent = text;
  m.className = `bt-msg ${kind}`;
}

function next() {
  if (!g.order.length) newBoard();
  g.cur = POEM_BY_NO.get(g.order.shift());
  g.lastNo = g.cur.no;
  msg(g.clock.running ? '' : '読まれた歌の札をタッチ！');
  askCard();
}

/** いまの歌を出す（再開したときは、同じ歌をはじめから） */
async function askCard() {
  const me = g;
  const q = ++g.q;
  g.resolved = false;
  g.count = 0;
  if (g.mode === 'voice') {
    $('#ch-fuda').innerHTML = '<div class="memo"><div class="ch-ear" aria-hidden="true">♪</div><div class="memo-label">よく聞いて<br>札をさがそう</div></div>';
    $('#ch-fuda').style.setProperty('--fuda', g.team.hex);
  } else g.yf.set(g.cur, g.team.hex);

  if (!g.hasVoice) {
    g.yf.reveal(2, 99);
    g.count = 99;
    g.clock.start();
    later(() => { if (g.q === q && !g.resolved) { g.yf.revealAll(); msg('ヒント：下の句が出たよ', 'memo'); } }, HELP_MS);
    return;
  }
  const alive = () => g === me && g.q === q && !g.resolved && !g.paused;
  // 声が出はじめたら時計を動かす（最初の準備の時間で損をしないように）。声が出ない端末でも必ず始まる
  later(() => { if (alive()) g.clock.start(); }, 5000);
  while (alive()) {
    const done = await g?.reader.read(g.cur, { startDelay: 250 });
    if (!done || !alive()) return;
    await wait(1200); // だれも取らなければ、もう一度読む
  }
}

function onProgress({ seg, inSeg, count }) {
  if (!g || g.resolved || g.paused) return;
  g.clock.start();
  g.count = Math.max(g.count, count);
  if (g.mode === 'both') g.yf.reveal(seg, inSeg);
}

function onTap(e) {
  const btn = e.target.closest('#ch-board .tf');
  if (!btn || !g || g.phase !== 'play' || g.paused || g.resolved || !g.count || btn.classList.contains('gone')) return;
  if (g.clock.left() <= 0) { finish(); return; } // 時間が終わったあとのタッチは数えない
  g.resolved = true;                             // 同じ歌で2回は答えられない
  g.reader.stop();
  const ok = Number(btn.dataset.no) === g.cur.no;
  g.tally = addAnswer(g.tally, ok);
  recordPractice(g.cur.no, ok, g.session);
  const right = $(`#ch-board .tf[data-no="${g.cur.no}"]`);
  right.classList.add('take-me');
  if (g.mode !== 'voice') g.yf.revealAll();
  if (ok) {
    msg(g.tally.combo >= 3 ? `取った！　${g.tally.combo}枚れんぞく ＋150` : '取った！　＋100', 'good');
  } else {
    btn.classList.add('miss');
    msg(`お手つき！　「${kimarijiText(g.cur.no, g.kimari.get(g.cur.no))}」の札はここ`, 'bad');
  }
  stats();
  later(() => {
    right.classList.remove('take-me');
    right.classList.add('gone');
    right.disabled = true;
    btn.classList.remove('miss');
    next();
  }, ok ? 450 : 1300);
}

function stats() {
  $('#ch-ok').textContent = g.tally.correct;
  $('#ch-score').textContent = fmt(g.tally.score);
  $('#ch-combo').textContent = g.tally.combo;
  $('#ch-combo-box').classList.toggle('hot', g.tally.combo >= 3);
}

function tick() {
  const left = g.clock.left();
  $('#ch-sec').textContent = Math.ceil(left / 1000);
  $('#ch-left').style.width = `${(left / (g.sec * 1000)) * 100}%`;
  const soon = left <= 10000;
  if (soon && !$('#ch-time').classList.contains('soon')) {
    $('#ch-time').classList.add('soon');
    $('#ch-time small').textContent = 'あと少し！ のこり';
  }
  if (left <= 0) finish();
}

/* ── 止める・続ける・やめる ── */
function pause() {
  if (!g || g.paused) return;
  g.paused = true;
  g.clock.pause();
  g.q++;
  clearTimers();
  g.reader.stop();
}

function resume() {
  if (!g || !g.paused) return;
  g.paused = false;
  if (g.phase === 'ready') ready();
  else if (g.resolved) {
    document.querySelectorAll('#ch-board .tf').forEach((b) => {
      b.classList.remove('miss');
      if (b.classList.contains('take-me')) { b.classList.remove('take-me'); b.classList.add('gone'); b.disabled = true; }
    });
    next();
    if (!g.hasVoice) g.clock.start();
  } else askCard();
}

function restPanel() {
  if (!g || g.panel) return;
  const me = g;
  g.panel = document.createElement('div');
  g.panel.className = 'modal';
  g.panel.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"><p>ひとやすみ中。時計は止まっています。</p>
    <div class="row"><button class="btn ghost" data-v="quit">やめる</button><button class="btn primary" data-v="go">つづける</button></div></div>`;
  g.panel.addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (!v || g !== me) return;
    me.panel.remove();
    me.panel = null;
    if (v === 'go') { unlockSpeech(); resume(); } else openChallenge();
  });
  document.body.append(g.panel);
  g.panel.querySelector('[data-v="go"]').focus();
}

/** ほかの画面へ移る前に聞く。やめてよければ true */
export async function quitChallenge() {
  if (!g) return true;
  pause();
  const yes = await ask('チャレンジをやめますか？（この回の記録はのこりません）', 'やめる', 'つづける');
  if (yes) { stopChallenge(); return true; }
  resume();
  return false;
}

/** タイマー・音声・予定をすべて止めて片づける */
export function stopChallenge() {
  if (!g) return;
  clearInterval(g.tick);
  clearTimers();
  g.reader.stop();
  g.panel?.remove();
  g = null;
  $('#challenge').classList.remove('playing');
}

/* ── 結果 ── */
function finish() {
  const done = g;
  stopChallenge();
  stopSpeech();
  const r = done.tally;
  const k = bestKey(done.set, done.sec, done.mode);
  const prev = db.challenge.best[k];
  const acc = accuracy(r);
  const isBest = r.score > (prev?.score || 0);
  if (isBest) db.challenge.best[k] = { score: r.score, correct: r.correct, acc: acc ?? 0, combo: r.maxCombo, at: Date.now() };
  db.challenge.plays++;
  put('challenge');
  const diff = r.score - (prev?.score || 0);
  const diffText = !prev ? 'はじめての記録' : diff > 0 ? `前の自己ベストより ＋${fmt(diff)}点` : diff === 0 ? '自己ベストとおなじ点' : `自己ベスト（${fmt(prev.score)}点）まで あと ${fmt(-diff)}点`;
  const mode = MODES.find((m) => m.id === done.mode);
  const weak = done.team.nos.some((no) => db.weak.cards[no]?.review);
  $('#challenge').innerHTML = `${head('けっか')}
    <div class="quiz-end">
      <p>${esc(fullLabel(done.team))}・${done.sec}秒・${esc(mode.label)}</p>
      <div class="big">${fmt(r.score)}<small> 点</small></div>
      <p>${isBest ? '<span class="new">自己ベスト更新！</span>　' : ''}${esc(diffText)}</p>
      <ul class="px-stats">
        <li><small>取った札</small><b>${r.correct}枚</b></li>
        <li><small>お手つき</small><b>${r.miss}回</b></li>
        <li><small>正答率</small><b>${acc === null ? '—' : `${acc}%`}</b></li>
        <li><small>最大コンボ</small><b>${r.maxCombo}</b></li>
      </ul>
      ${praises(r).map((x) => `<p class="px-praise">🏅 ${esc(x)}</p>`).join('')}
      <div class="row">
        <button class="btn primary" data-act="start">もう一度 ちょうせん</button>
        <button class="btn ghost" data-act="setup">色を変える</button>
        <button class="btn ghost" data-go="hunter" data-pset="${done.set}">${weak ? '苦手札を練習する' : '札を復習する'}</button>
        <button class="btn ghost" data-go="home">ホームへ</button>
      </div>${storageNote()}
    </div>`;
  window.scrollTo(0, 0);
}

/** 20枚の札を画面の高さに収める（対戦の fitBoard と同じ考え方） */
function fitCards() {
  const b = $('#ch-board');
  if (!b || !g) return;
  b.style.width = '';
  const cs = getComputedStyle(b);
  const cols = cs.gridTemplateColumns.split(' ').length;
  const rows = Math.ceil(BOARD / cols);
  const gap = parseFloat(cs.rowGap) || 8;
  const cardH = (window.innerHeight - b.getBoundingClientRect().top - window.scrollY - 12 - gap * (rows - 1)) / rows;
  const full = b.parentElement.clientWidth;
  b.style.width = `${Math.round(Math.min(full, Math.max(cols * cardH * (52 / 73) + gap * (cols - 1), Math.min(full, 300))))}px`;
}

export function initChallenge() {
  const root = $('#challenge');
  root.addEventListener('click', async (e) => {
    if (e.detail === 0) onTap(e); // キーボード（Enter・スペース）で札を選んだとき
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.set) { pick.set = b.dataset.set; keepFocus(renderSetup, `[data-set="${pick.set}"]`); }
    else if (b.dataset.sec) { pick.sec = Number(b.dataset.sec); keepFocus(renderSetup, `[data-sec="${pick.sec}"]`); }
    else if (b.dataset.mode) { pick.mode = b.dataset.mode; keepFocus(renderSetup, `[data-mode="${pick.mode}"]`); }
    else if (b.dataset.act === 'start') start();
    else if (b.dataset.act === 'setup') openChallenge();
    else if (b.dataset.act === 'pause') { pause(); restPanel(); }
  });
  root.addEventListener('pointerdown', onTap);
  addEventListener('resize', () => requestAnimationFrame(fitCards));
  // ほかのタブやアプリに移ったら止める。もどってきたら「つづける」で再開
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && g && !g.paused) { pause(); restPanel(); }
  });
}

/** 選び直して画面を作り直しても、キーボードの位置がなくならないようにする */
function keepFocus(fn, sel) {
  fn();
  $(sel, $('#challenge'))?.focus();
}

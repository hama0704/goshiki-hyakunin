// 対戦モード（あなた 対 CPU、その色の20枚）。
//
// CPUが取るタイミングは「読んだ文字数」で決める（音声のON/OFFに左右されない）。
//   レベル1：下の句を最後まで読み終えてから（＋反応の遅れ）
//   レベル2：下の句が半分読まれたところで
//   レベル3：上の句を読み終えたところで
//   レベル4：決まり字が読まれた瞬間に
// お手つき（ちがう札にさわる）をしたら、その歌はもう取れない。
// 一時停止：読み上げ中でないときだけ押せる。止めているあいだは次の歌を読まない（覚える時間も止まる）。

import { POEMS, POEM_BY_NO, COLOR_BY_ID, fullLabel } from './data.js?v=202612221523';
import { kimarijiLengths, kimarijiText } from './kimari.js?v=202612221523';
import { Reader, unlockSpeech, stopSpeech, preloadVoices } from './reader.js?v=202612221523';
import { TITLES, LEVELS, pointsForResult, tierOf } from './titles.js?v=202612221523';
import { state, save } from './store.js?v=202612221523';
import { kamiOf, shimoOf } from './text.js?v=202612221523';
import { $, esc, show, shuffle, torifudaHTML, Yomifuda, ask } from './ui.js?v=202612221523';
import { recordPractice, newSession } from './records.js?v=202612221523';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);

let game = null;

// 百首すべてを並べたときの決まり字（本来の決まり字）。色の中の決まり字と並べて見せる
const KIMARI_100 = kimarijiLengths(POEMS.map((p) => p.no));

function kimariTipHTML(no, colorLen) {
  const inColor = kimarijiText(no, colorLen);
  const all = kimarijiText(no, KIMARI_100.get(no));
  return `<span class="kt-head">決まり字</span><span class="kt-row"><small>${esc(game.color.name)}札の中</small><b>${esc(inColor)}</b></span>`
    + `<span class="kt-row all"><small>百首では</small><b>${esc(all)}</b></span>`;
}

/** CPUが取るまでの条件：読んだ文字数 at に達してから delay ミリ秒 */
function cpuPlan(level, poem, kimariLen) {
  const kamiLen = poem.kamiYomi.join('').length;
  const shimoLen = poem.shimoYomi.join('').length;
  switch (level) {
    case 1: return { at: kamiLen + shimoLen, delay: rand(700, 1500) };
    case 2: return { at: kamiLen + Math.ceil(shimoLen / 2), delay: rand(250, 700) };
    case 3: return { at: kamiLen, delay: rand(250, 650) };
    default: return { at: kimariLen, delay: rand(180, 420) };
  }
}

/** extra：五色ボスバトルから使うとき { label：相手の名前, onFinish(結果)：結果画面を出したあとに呼ぶ } */
export function startBattle(colorId, level, extra = null) {
  const color = COLOR_BY_ID.get(colorId);
  unlockSpeech();
  const kimari = kimarijiLengths(color.nos);
  game = {
    color, level, kimari,
    order: shuffle(color.nos),          // 読む順
    board: shuffle(color.nos),          // 場の並び
    taken: new Map(),                   // no → 'me' | 'cpu'
    my: 0, cpu: 0, otetsuki: 0,
    idx: -1, current: null, locked: false, count: 0, kimariAt: 0, kimariTime: 0,
    cpuTimer: null, finished: false, aborted: false, phase: 'memorize',
    reading: false, paused: false, waiting: false,
    reactions: [], extra, session: newSession(),
  };
  const s = state.settings;
  game.reader = new Reader({ speed: s.speed, voice: s.voice, onProgress: onProgress });
  if (s.voice) preloadVoices(game.order, s.speed); // 覚える30秒のあいだに20首ぶんの音声を読みこむ
  game.yf = new Yomifuda($('#yomifuda'));

  $('#bt-color').textContent = fullLabel(color);
  $('#bt-color').style.background = color.hex;
  $('#bt-level').textContent = `${extra ? `${extra.label}・` : '相手：'}レベル${level}（${LEVELS[level - 1].name}）`;
  $('#battle').style.setProperty('--team', color.hex);
  $('#battle').style.setProperty('--team-soft', color.soft);
  renderBoard();
  updateScore();
  updatePause();
  show('battle');
  fitBoard();
  setTimeout(fitBoard, 400); // 文字の読み込みで上の高さが変わることがあるため、もう一度
  memorize(game);
}

function renderBoard() {
  const b = $('#board');
  b.innerHTML = game.board.map((no) => {
    const p = POEM_BY_NO.get(no);
    return `<button class="tf" data-no="${no}" aria-label="取り札 ${esc(p.shimoKana.join(''))}">${torifudaHTML(p)}</button>`;
  }).join('');
}

function updateScore() {
  $('#sc-me').textContent = game.my;
  $('#sc-cpu').textContent = game.cpu;
  $('#sc-left').textContent = 20 - game.taken.size;
  $('#sc-ote').textContent = game.otetsuki ? `お手つき ${game.otetsuki}` : '';
}

function setMsg(text, kind) {
  const m = $('#bt-msg');
  m.textContent = text;
  m.className = `bt-msg ${kind || ''}`;
}

/** 読みはじめる前に、札の位置を覚える時間（30秒） */
const MEMORIZE_SEC = 30;
function memorize(g) {
  const box = $('#yomifuda');
  box.style.setProperty('--fuda', g.color.hex);
  box.innerHTML = `<div class="memo">
      <div class="memo-label">札の位置を<br>覚えましょう</div>
      <div class="memo-sec"><b id="memo-n">${MEMORIZE_SEC}</b><small>秒</small></div>
      <div class="memo-bar"><i id="memo-bar"></i></div>
      <button id="memo-skip" class="btn small memo-skip" type="button">とばして読みはじめる</button>
    </div>`;
  $('#read-no').textContent = 'よみはじめる前に';
  $('#kimari-tip').classList.remove('show');
  setMsg(`札の位置を覚えましょう（あと ${MEMORIZE_SEC} 秒で読みはじめます）`, 'memo');
  let end = Date.now() + MEMORIZE_SEC * 1000;
  let rest = MEMORIZE_SEC * 1000;
  // 「とばして読みはじめる」：のこりの時間を0にする（一時停止中なら、それも解く）
  $('#memo-skip').addEventListener('click', () => {
    if (game !== g || g.phase !== 'memorize') return;
    g.paused = false;
    updatePause();
    end = Date.now();
    rest = 0;
  });
  const tick = () => {
    if (game !== g || g.aborted) return;
    if (g.paused) {
      end = Date.now() + rest;
      setMsg(PAUSE_MSG, 'memo');
      setTimeout(tick, 200);
      return;
    }
    rest = Math.max(0, end - Date.now());
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    const n = $('#memo-n');
    if (n) {
      n.textContent = left;
      n.parentElement.classList.toggle('soon', left <= 5);
      $('#memo-bar').style.width = `${((end - Date.now()) / (MEMORIZE_SEC * 1000)) * 100}%`;
    }
    setMsg(left > 0 ? `札の位置を覚えましょう（あと ${left} 秒で読みはじめます）` : 'はじめます。よく聞いて…', 'memo');
    if (left > 0) { setTimeout(tick, 200); return; }
    g.phase = 'play';
    nextCard();
  };
  tick();
}

const PAUSE_MSG = '一時停止中です。「再開」をおすと、次の歌を読みます';

/** 一時停止ボタンの表示。読み上げ中・対戦が終わったあとは押せない */
function updatePause() {
  const b = $('#bt-pause');
  if (!b || !game) return;
  b.textContent = game.paused ? '再開' : '一時停止';
  b.setAttribute('aria-pressed', String(game.paused));
  b.classList.toggle('on', game.paused);
  b.disabled = game.reading || game.finished || game.aborted;
  b.title = b.disabled && game.reading ? '読み上げ中は押せません' : '';
}

function togglePause() {
  if (!game || game.reading || game.finished || game.aborted) return;
  game.paused = !game.paused;
  if (game.paused) {
    setMsg(PAUSE_MSG, 'memo');
  } else {
    setMsg(game.phase === 'memorize' ? '' : 'つづけます。よく聞いて…', '');
    if (game.waiting) { game.waiting = false; nextCard(); }
  }
  updatePause();
}

/** 次の歌へ。一時停止中なら、再開されるまで待つ */
function advance() {
  if (game.aborted) return;
  if (game.paused) { game.waiting = true; setMsg(PAUSE_MSG, 'memo'); updatePause(); return; }
  nextCard();
}

async function nextCard() {
  if (game.aborted) return;
  game.idx++;
  if (game.idx >= game.order.length) return finish();
  const no = game.order[game.idx];
  const poem = POEM_BY_NO.get(no);
  game.current = poem;
  game.locked = false;
  game.resolved = false;
  game.count = 0;
  game.kimariLen = game.kimari.get(no);
  game.kimariTime = 0;
  game.plan = cpuPlan(game.level, poem, game.kimariLen);
  game.cpuFired = false;
  $('#kimari-tip').textContent = '';
  $('#kimari-tip').classList.remove('show');
  $('#read-no').textContent = `${game.idx + 1} / 20 枚目`;
  game.yf.set(poem, game.color.hex);
  if (game.idx > 0) setMsg('', '');

  const g = game;
  g.reading = true;
  updatePause();
  const finished = await g.reader.read(poem, { startDelay: g.idx === 0 ? 1200 : 600 });
  if (g.current === poem) { g.reading = false; updatePause(); }
  // 読み終えても誰も取っていなければ、CPUの予定を（まだなら）ここで実行
  if (finished && !game.resolved && !game.cpuFired) fireCpu();
}

function onProgress({ seg, inSeg, count }) {
  if (!game || game.resolved) return;
  game.count = count;
  game.yf.reveal(seg, inSeg);
  if (count === game.kimariLen) {
    game.kimariTime = performance.now();
    if (state.settings.showKimari) {
      const tip = $('#kimari-tip');
      tip.innerHTML = kimariTipHTML(game.current.no, game.kimariLen);
      tip.classList.add('show');
    }
  }
  if (!game.cpuFired && count >= game.plan.at) fireCpu();
}

function fireCpu() {
  game.cpuFired = true;
  const no = game.current.no;
  game.cpuTimer = setTimeout(() => {
    if (!game.resolved && game.current?.no === no) resolveCard('cpu');
  }, game.plan.delay);
}

function onTap(e) {
  const btn = e.target.closest('.tf');
  if (!btn || !game || game.resolved || btn.classList.contains('gone')) return;
  if (game.idx < 0 || !game.current) return;
  const no = Number(btn.dataset.no);
  if (game.locked) {
    setMsg('お手つきをしたので、この歌はもう取れません', 'bad');
    return;
  }
  if (game.count === 0) return; // まだ1文字も読まれていない
  if (no === game.current.no) {
    recordPractice(no, true, game.session);
    resolveCard('me');
  } else {
    game.locked = true;
    game.otetsuki++;
    recordPractice(game.current.no, false, game.session);
    updateScore();
    btn.classList.add('miss');
    setTimeout(() => btn.classList.remove('miss'), 600);
    setMsg('お手つき！ この歌は取れません', 'bad');
  }
}

async function resolveCard(who) {
  if (game.resolved) return;
  game.resolved = true;
  clearTimeout(game.cpuTimer);
  game.reader.stop();
  game.reading = false;
  updatePause();
  const poem = game.current;
  game.taken.set(poem.no, who);
  if (who === 'me') game.my++; else game.cpu++;
  updateScore();
  game.yf.revealAll();

  const btn = $(`#board .tf[data-no="${poem.no}"]`);
  btn.classList.add(who === 'me' ? 'take-me' : 'take-cpu');
  if (who === 'me') {
    let note = '取った！';
    if (game.kimariTime) {
      const sec = (performance.now() - game.kimariTime) / 1000;
      game.reactions.push(sec);
      note += `　決まり字から ${sec.toFixed(2)} 秒`;
    } else {
      note += '　決まり字より前に取れた！';
      game.reactions.push(0);
    }
    setMsg(note, 'good');
  } else {
    setMsg(`相手が取りました　（${kamiOf(poem)[0]}… → ${poem.shimoKana[0]}…）`, 'cpu');
  }
  const tip = $('#kimari-tip');
  tip.innerHTML = kimariTipHTML(poem.no, game.kimariLen);
  tip.classList.add('show');

  await sleep(who === 'cpu' ? 2300 : 1700);
  btn.classList.add('gone');
  if (!game.aborted) advance();
}

function finish() {
  game.finished = true;
  updatePause();
  stopSpeech();
  const { color, level, my, cpu } = game;
  const before = state.points[color.id];
  const tierBefore = tierOf(before);
  const r = pointsForResult({ level, my, cpu, tier: tierBefore });
  state.points[color.id] = before + r.points;
  const tierAfter = tierOf(state.points[color.id]);
  const rec = state.record[color.id];
  rec[r.result]++;
  if (r.result === 'win') rec.bestLevel = Math.max(rec.bestLevel, level);
  save();

  const head = { win: '勝ち', lose: '負け', draw: '引き分け' }[r.result];
  const next = TITLES[tierAfter + 1];
  const pct = next ? Math.round(((state.points[color.id] - TITLES[tierAfter].need) / (next.need - TITLES[tierAfter].need)) * 100) : 100;
  const missed = game.order.filter((no) => game.taken.get(no) === 'cpu').map((no) => POEM_BY_NO.get(no));
  const avg = game.reactions.length ? game.reactions.reduce((a, b) => a + b, 0) / game.reactions.length : null;

  $('#result-body').innerHTML = `
    <div class="res-head ${r.result}" style="--team:${color.hex}">
      <span class="res-color">${esc(fullLabel(color))}・レベル${level}</span>
      <strong>${head}</strong>
      <span class="res-score">${my} − ${cpu}</span>
    </div>
    <div class="res-points">
      <div class="big">+${r.points}<small>点</small></div>
      <ul>${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>得点なし（次はがんばろう）</li>'}</ul>
      ${game.otetsuki ? `<p class="muted">お手つき ${game.otetsuki} 回</p>` : ''}
      ${avg !== null ? `<p class="muted">決まり字から取るまで 平均 ${avg.toFixed(2)} 秒</p>` : ''}
    </div>
    ${tierAfter > tierBefore ? `<div class="promote" style="--team:${color.hex}">
        <span>昇格！</span><strong>${esc(color.name)}の${esc(TITLES[tierAfter].name)}</strong>
        <small>${tierAfter + 1}段目／20段</small></div>` : ''}
    <div class="res-title">
      <div>いまの称号：<strong>${esc(color.name)}の${esc(TITLES[tierAfter].name)}</strong>（${tierAfter + 1}段）</div>
      <div class="bar"><i style="width:${pct}%;background:${color.hex}"></i></div>
      <div class="muted">${next ? `次の「${esc(next.name)}」まで あと ${next.need - state.points[color.id]} 点` : '最高位に到達！'}</div>
    </div>
    ${missed.length ? `<div class="res-missed"><h3>相手に取られた札（おさらいしよう）</h3>
      <ul>${missed.map((p) => `<li><b>${esc(kimarijiText(p.no, game.kimari.get(p.no)))}<small>百首：${esc(kimarijiText(p.no, KIMARI_100.get(p.no)))}</small></b>
        <span>${esc(kamiOf(p).join(' '))}</span><span class="sh">${esc(shimoOf(p).join(' '))}</span></li>`).join('')}</ul></div>` : ''}
  `;
  const { extra } = game;
  $('#res-again').onclick = () => startBattle(color.id, level, extra);
  show('result');
  game.extra?.onFinish(r.result);
}

/** いまの（または直前の）対戦がボス戦か */
export const isBossBattle = () => Boolean(game?.extra);

export async function quitBattle() {
  if (!game || game.finished) return true;
  game.reader.stop();
  clearTimeout(game.cpuTimer);
  const yes = await ask('対戦をやめますか？（この対戦の得点は入りません）', 'やめる', 'つづける');
  if (!yes) {
    // つづける：同じ歌をはじめから読み直す
    if (game.phase === 'play' && !game.resolved) { game.idx--; nextCard(); }
    updatePause();
    return false;
  }
  game.aborted = true;
  clearTimeout(game.cpuTimer);
  return true;
}

/**
 * 20枚の札が、スクロールしなくても画面の高さにちょうど収まる大きさにする。
 * iPad の縦・横、Safari のツールバーの有無など、実際に使える高さから毎回計算する。
 */
function fitBoard() {
  const b = $('#board');
  if (!b || $('#battle').hidden) return;
  b.style.width = '';
  const cs = getComputedStyle(b);
  const cols = cs.gridTemplateColumns.split(' ').length;
  const rows = Math.ceil(20 / cols);
  const gap = parseFloat(cs.rowGap) || 8;
  const avail = window.innerHeight - b.getBoundingClientRect().top - 12;
  const cardH = (avail - gap * (rows - 1)) / rows;
  const width = cols * cardH * (52 / 73) + gap * (cols - 1);
  const full = b.parentElement.clientWidth;
  b.style.width = `${Math.round(Math.min(full, Math.max(width, Math.min(full, 300))))}px`;
}

export function initBattle() {
  $('#board').addEventListener('pointerdown', onTap);
  $('#bt-pause').addEventListener('click', togglePause);
  addEventListener('resize', () => requestAnimationFrame(fitBoard));
  addEventListener('orientationchange', () => setTimeout(fitBoard, 300));
}

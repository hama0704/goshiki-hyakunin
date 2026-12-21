// タイピングモード。表示された歌を、原典の書き方どおりのかな（text.js の easyKanaKus）でローマ字入力する。
// 「し」は si/shi など複数の打ち方を受け付ける。札の字のとおり（は→ha）でも、読みのとおり（わ→wa）でもよい（romaji.js）。
// 色ごと・首数ごとに最高記録（1分あたりの正しい打鍵数）を残す。

import { POEMS, POEM_BY_NO, COLORS, COLOR_BY_ID } from './data.js?v=202612212258';
import { TypingMatcher, spellingAlts } from './romaji.js?v=202612212258';
import { state, save } from './store.js?v=202612212258';
import { $, esc, show, shuffle } from './ui.js?v=202612212258';
import { progress, poemExp, RANKS, POEM_EXP, CLEAN_EXP, BEST_EXP } from './tylevel.js?v=202612212258';
import { kamiOf, shimoOf, authorOf, easyKanaKus } from './text.js?v=202612212258';

let setId = 'ao';
let count = 5;
let t = null; // 進行中のタイピング

const sets = () => [...COLORS.map((c) => ({ id: c.id, label: c.label, hex: c.hex, nos: c.nos })),
  { id: 'all', label: '全100首', hex: '#3b3f5c', nos: POEMS.map((p) => p.no) }];

const badge = (p) => `<span class="lv-badge" style="--rank:${p.rank.color};--pct:${p.pct.toFixed(1)}%"><span><small>Lv</small><b>${p.lv}</b></span></span>`;
const ruby = (r) => `<ruby>${esc(r.name)}<rt>${esc(r.yomi)}</rt></ruby>`;
const leftText = (p) => (p.max ? '最高レベル！' : `次のレベルまで あと ${p.left}`);

/** レベル・段位・次までのゲージ（ホームとタイピングの最初の画面で使う） */
export function levelCard() {
  const p = progress(state.typingExp);
  const next = RANKS.find((r) => r.lv > p.lv);
  return `${badge(p)}
    <span class="lv-info" style="--team:${p.rank.color}">
      <span class="lv-rank">${ruby(p.rank)}</span>
      <span class="bar"><i style="width:${p.pct.toFixed(1)}%"></i></span>
      <span class="tc-meta">${leftText(p)}　／　けいけんち ${p.exp.toLocaleString()}</span>
      ${next ? `<span class="tc-meta">レベル${next.lv}で「${esc(next.yomi)}」になれる</span>` : ''}
    </span>`;
}

function rankList() {
  const { lv } = progress(state.typingExp);
  return `<details class="title-list">
      <summary>段位の一覧と、けいけんちのもらい方</summary>
      <ul class="rank-list">${RANKS.map((r) => `<li class="${lv >= r.lv ? 'got-rank' : ''}" style="--rank:${r.color}"><b>Lv ${r.lv}</b>${ruby(r)}</li>`).join('')}</ul>
      <p class="muted">1首打ち切ると ${POEM_EXP}、ミスなしなら ＋${CLEAN_EXP}、速く打つほど ＋2〜10。自己ベストを出すと ＋${BEST_EXP}、最後まで打つと首数ぶんのボーナスがつきます。とちゅうでやめても、打ち切った歌のぶんは残ります。</p>
    </details>`;
}

/** けいけんちを足して保存する。返り値：上がったレベルの数 */
function gain(n) {
  const before = progress(state.typingExp).lv;
  state.typingExp += n;
  save();
  return progress(state.typingExp).lv - before;
}

let toastEl = null;
let toastTimer = null;
function toast(html, big) {
  toastEl.className = 'ty-toast';
  void toastEl.offsetWidth; // 続けて出すときも動きを最初からにする
  toastEl.innerHTML = html;
  toastEl.className = `ty-toast show ${big ? 'big' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.className = 'ty-toast'; }, big ? 2400 : 1400);
}

export function openTyping() {
  renderSetup();
  show('typing');
}

function renderSetup() {
  stopTyping();
  const best = state.typingBest[`${setId}-${count}`];
  $('#typing-main').innerHTML = `
    <div class="ty-setup">
      <div class="lvcard">${levelCard()}</div>
      <h3>どの札で練習する？</h3>
      <div class="chips">${sets().map((s) => `<button class="chip ${s.id === setId ? 'on' : ''}" data-set="${s.id}" style="--team:${s.hex}">${esc(s.label)}</button>`).join('')}</div>
      <h3>何首うつ？</h3>
      <div class="chips">${[5, 10, 20].map((n) => `<button class="chip ${n === count ? 'on' : ''}" data-count="${n}">${n}首</button>`).join('')}</div>
      <p class="muted">${best ? `この組み合わせの最高記録：<strong>${best.kpm}</strong> 打/分（${best.sec}秒・正確さ${best.acc}%）` : 'まだ記録はありません'}</p>
      <p class="muted">ローマ字で打ちます。「し」は si でも shi でも正解です。歌の最後の「ん」は nn と打ちます。</p>
      <button class="btn primary big-btn" data-act="go">はじめる</button>
      ${rankList()}
    </div>`;
}

function start() {
  const s = sets().find((x) => x.id === setId);
  const nos = shuffle(s.nos).slice(0, count);
  t = { s, nos, i: 0, keys: 0, miss: 0, t0: 0, timer: null,
    lv0: progress(state.typingExp), got: { base: 0, clean: 0, speed: 0 } };
  nextPoem();
  updateKeyboard();
}

function nextPoem() {
  const p = POEM_BY_NO.get(t.nos[t.i]);
  t.poem = p;
  t.at = { t0: 0, keys: t.keys, miss: t.miss }; // この歌の打ち始め（けいけんちの計算用）
  const kus = easyKanaKus(p);
  t.m = new TypingMatcher(kus.join(''), spellingAlts(kus, [...p.kamiYomi, ...p.shimoYomi], [...p.kamiKana, ...p.shimoKana]));
  // 句の区切り位置（表示で句ごとに少し間をあけるため）
  t.breaks = new Set();
  let acc = 0;
  for (const k of kus) { acc += k.length; t.breaks.add(acc); }
  render();
}

function render() {
  const p = t.poem;
  const m = t.m;
  const kana = [...m.s].map((ch, i) => `<span class="${i < m.pos ? 'done' : i === m.pos ? 'cur' : ''}">${esc(ch)}</span>${t.breaks.has(i + 1) ? '<i class="gap"></i>' : ''}`).join('');
  const L = progress(state.typingExp);
  const sec = t.t0 ? (performance.now() - t.t0) / 1000 : 0;
  $('#typing-main').innerHTML = `
    <div class="ty-top">
      <span class="chip on" style="--team:${t.s.hex}">${esc(t.s.label)}</span>
      <span>${t.i + 1} / ${t.nos.length} 首</span>
      <span id="ty-time">${sec.toFixed(1)} 秒</span>
      <span>ミス <b id="ty-miss">${t.miss}</b></span>
      <span class="lv-mini" style="--team:${L.rank.color}">Lv ${L.lv}<span class="bar"><i style="width:${L.pct.toFixed(1)}%"></i></span></span>
      <button class="btn ghost small" data-act="quit">やめる</button>
    </div>
    <div class="ty-card">
      <div class="ty-kanji">${esc(kamiOf(p).join('　'))}<br>${esc(shimoOf(p).join('　'))}</div>
      <div class="ty-author">${p.no}番　${esc(authorOf(p))}</div>
      <div class="ty-kana" id="ty-kana">${kana}</div>
      <div class="ty-roma"><span class="done" id="ty-typed">${esc(m.typed + m.buf)}</span><span id="ty-rest">${esc(m.restGuide())}</span></div>
    </div>
    <p class="muted ty-hint">「わ」と読む「は」は、ha でも wa でも正解です。
      <button class="btn ghost small" id="ty-kbd-toggle" data-act="kbd"></button></p>`;
  updateKeyboard();
}

function refresh() {
  const m = t.m;
  const spans = $('#ty-kana').querySelectorAll('span');
  spans.forEach((s, i) => { s.className = i < m.pos ? 'done' : i === m.pos ? 'cur' : ''; });
  $('#ty-typed').textContent = m.typed + m.buf;
  $('#ty-rest').textContent = m.restGuide();
  $('#ty-miss').textContent = t.miss;
}

function key(ch) {
  if (!t || t.finished) return;
  if (!t.t0) {
    t.t0 = performance.now();
    t.timer = setInterval(() => {
      const el = $('#ty-time');
      if (el && t) el.textContent = `${((performance.now() - t.t0) / 1000).toFixed(1)} 秒`;
    }, 100);
  }
  t.at.t0 ||= performance.now();
  if (t.m.input(ch)) {
    t.keys++;
  } else {
    t.miss++;
    const card = $('.ty-card');
    card?.classList.remove('shake'); void card?.offsetWidth; card?.classList.add('shake');
  }
  if (t.m.done) {
    const e = poemExp({ keys: t.keys - t.at.keys, miss: t.miss - t.at.miss, sec: (performance.now() - t.at.t0) / 1000 });
    for (const k of ['base', 'clean', 'speed']) t.got[k] += e[k];
    const up = gain(e.total);
    const last = t.i + 1 >= t.nos.length;
    if (!last && up) toast(`レベルアップ！　<b>Lv ${progress(state.typingExp).lv}</b>`, true);
    else if (!last) toast(`＋${e.total}${e.clean ? '　ミスなし！' : ''}`);
    t.i++;
    if (t.i >= t.nos.length) return finish();
    nextPoem();
    return;
  }
  refresh();
}

function finish() {
  t.finished = true;
  clearInterval(t.timer);
  updateKeyboard();
  const sec = (performance.now() - t.t0) / 1000;
  const kpm = Math.round((t.keys / sec) * 60);
  const acc = Math.round((t.keys / (t.keys + t.miss)) * 100);
  const k = `${setId}-${count}`;
  const prev = state.typingBest[k];
  const isBest = !prev || kpm > prev.kpm;
  if (isBest) { state.typingBest[k] = { kpm, sec: Math.round(sec), acc }; save(); }
  const bonusBest = prev && isBest ? BEST_EXP : 0;
  gain(t.nos.length + bonusBest);
  const now = progress(state.typingExp);
  const up = now.lv > t.lv0.lv;
  const newRank = now.rank !== t.lv0.rank;
  const got = now.exp - t.lv0.exp;
  const parts = [['打ち切った歌', t.got.base], ['ミスなし', t.got.clean], ['はやさ', t.got.speed], ['自己ベスト', bonusBest], ['最後まで', t.nos.length]].filter(([, n]) => n);
  toastEl.className = 'ty-toast';
  const rank = kpm >= 400 ? '名人' : kpm >= 300 ? '達人' : kpm >= 200 ? '上手' : kpm >= 120 ? '一人前' : 'けいこ中';
  $('#typing-main').innerHTML = `
    <div class="quiz-end">
      <div class="big">${kpm}<small> 打/分</small></div>
      <p class="rank">評価：<strong>${rank}</strong>${isBest ? '　<span class="new">自己ベスト！</span>' : ''}</p>
      <p>${t.nos.length}首　${sec.toFixed(1)}秒　正しい打鍵 ${t.keys}　ミス ${t.miss}　正確さ ${acc}%</p>
      <div class="lv-result ${up ? 'up' : ''}">
        ${up ? `<p class="lv-up">レベルアップ！　<span>Lv ${t.lv0.lv} → <b>Lv ${now.lv}</b></span></p>` : ''}
        ${newRank ? `<p class="lv-newrank">新しい段位「${ruby(now.rank)}」になりました</p>` : ''}
        <div class="lvcard">${levelCard()}</div>
        <p class="lv-got">けいけんち <b>＋${got}</b></p>
        <p class="muted">${parts.map(([l, n]) => `${l} ${n}`).join('　＋　')}</p>
      </div>
      <div class="row"><button class="btn ghost" data-act="setup">設定にもどる</button>
        <button class="btn primary" data-act="go">もう一度</button></div>
    </div>`;
  // ゲージがのびる動き：始める前の位置（レベルが上がったときは0）から今の位置まで
  const bar = $('#typing-main .lv-result .bar i');
  bar.style.width = `${up ? 0 : t.lv0.pct}%`;
  void bar.offsetWidth;
  bar.style.width = `${now.pct}%`;
}

export function stopTyping() {
  if (t) clearInterval(t.timer);
  t = null;
  updateKeyboard();
}

/* ── 画面の中のキーボード ──
 * iPad 標準のキーボードは、日本語入力のままだと文字が「変換待ち」になってゲームに届かない。
 * 入力の設定に左右されないよう、ゲーム専用のローマ字キーボードを画面に出す。 */
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
let kbd = null;

function kbdWanted() {
  return state.settings.typingKbd ?? matchMedia('(any-pointer: coarse)').matches;
}

function buildKeyboard() {
  kbd = document.createElement('div');
  kbd.className = 'kbd';
  kbd.hidden = true;
  kbd.innerHTML = ROWS.map((r) => `<div class="kbd-row">${[...r].map((c) => `<button type="button" tabindex="-1" data-k="${c}">${c}</button>`).join('')}</div>`).join('');
  // 指が触れた瞬間に入力する。前の指が離れる前に次のキーを押しても、取りこぼさない
  kbd.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    e.preventDefault();
    b.classList.add('down');
    setTimeout(() => b.classList.remove('down'), 110);
    key(b.dataset.k);
  });
  $('#typing').append(kbd);
}

function updateKeyboard() {
  if (!kbd) return;
  kbd.hidden = !(t && !t.finished && kbdWanted());
  $('#typing').classList.toggle('with-kbd', !kbd.hidden);
  const b = $('#ty-kbd-toggle');
  if (b) b.textContent = kbd.hidden ? 'キーボードを出す' : 'キーボードをかくす';
}

/** 押されたキーのローマ字。日本語入力がONでも、キーの場所（code）から読み取る */
function letterOf(e) {
  if (/^[a-z'-]$/i.test(e.key)) return e.key;
  const m = /^Key([A-Z])$/.exec(e.code || '');
  return m ? m[1].toLowerCase() : null;
}

export function initTyping() {
  buildKeyboard();
  toastEl = document.createElement('div');
  toastEl.className = 'ty-toast';
  toastEl.setAttribute('role', 'status');
  $('#typing').append(toastEl);
  $('#typing-main').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.set) { setId = b.dataset.set; renderSetup(); }
    else if (b.dataset.count) { count = Number(b.dataset.count); renderSetup(); }
    else if (b.dataset.act === 'go') start();
    else if (b.dataset.act === 'setup' || b.dataset.act === 'quit') renderSetup();
    else if (b.dataset.act === 'kbd') {
      state.settings.typingKbd = kbd.hidden;
      save();
      updateKeyboard();
      b.blur();
    }
  });
  document.addEventListener('keydown', (e) => {
    if ($('#typing').hidden || !t || t.finished) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' && e.target === document.body) { e.preventDefault(); return; } // 画面が動かないように
    const ch = letterOf(e);
    if (!ch) return;
    e.preventDefault();
    if (e.repeat) return; // 押しっぱなしの連続入力はミスにしない
    key(ch);
  });
}

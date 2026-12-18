// タイピングモード。表示された歌を、読み（発音どおりのかな）でローマ字入力する。
// 「し」は si/shi、「ん」は nn/n など複数の打ち方を受け付ける（romaji.js）。
// 色ごと・首数ごとに最高記録（1分あたりの正しい打鍵数）を残す。

import { POEMS, POEM_BY_NO, COLORS, COLOR_BY_ID } from './data.js';
import { TypingMatcher } from './romaji.js';
import { state, save } from './store.js';
import { $, esc, show, shuffle } from './ui.js';

let setId = 'ao';
let count = 5;
let t = null; // 進行中のタイピング

const sets = () => [...COLORS.map((c) => ({ id: c.id, label: c.label, hex: c.hex, nos: c.nos })),
  { id: 'all', label: '全100首', hex: '#3b3f5c', nos: POEMS.map((p) => p.no) }];

export function openTyping() {
  renderSetup();
  show('typing');
}

function renderSetup() {
  t = null;
  const best = state.typingBest[`${setId}-${count}`];
  $('#typing-main').innerHTML = `
    <div class="ty-setup">
      <h3>どの札で練習する？</h3>
      <div class="chips">${sets().map((s) => `<button class="chip ${s.id === setId ? 'on' : ''}" data-set="${s.id}" style="--team:${s.hex}">${esc(s.label)}</button>`).join('')}</div>
      <h3>何首うつ？</h3>
      <div class="chips">${[5, 10, 20].map((n) => `<button class="chip ${n === count ? 'on' : ''}" data-count="${n}">${n}首</button>`).join('')}</div>
      <p class="muted">${best ? `この組み合わせの最高記録：<strong>${best.kpm}</strong> 打/分（${best.sec}秒・正確さ${best.acc}%）` : 'まだ記録はありません'}</p>
      <p class="muted">半角英数（ローマ字）で入力します。「し」は si でも shi でも、「ん」は nn でも打てます。</p>
      <button class="btn primary big-btn" data-act="go">はじめる</button>
    </div>`;
}

function start() {
  const s = sets().find((x) => x.id === setId);
  const nos = shuffle(s.nos).slice(0, count);
  t = { s, nos, i: 0, keys: 0, miss: 0, t0: 0, timer: null };
  nextPoem();
  focusInput();
}

function nextPoem() {
  const p = POEM_BY_NO.get(t.nos[t.i]);
  t.poem = p;
  t.m = new TypingMatcher([...p.kamiYomi, ...p.shimoYomi].join(''));
  // 句の区切り位置（表示で句ごとに少し間をあけるため）
  t.breaks = new Set();
  let acc = 0;
  for (const k of [...p.kamiYomi, ...p.shimoYomi]) { acc += k.length; t.breaks.add(acc); }
  render();
}

function render() {
  const p = t.poem;
  const m = t.m;
  const kana = [...m.s].map((ch, i) => `<span class="${i < m.pos ? 'done' : i === m.pos ? 'cur' : ''}">${esc(ch)}</span>${t.breaks.has(i + 1) ? '<i class="gap"></i>' : ''}`).join('');
  const sec = t.t0 ? (performance.now() - t.t0) / 1000 : 0;
  $('#typing-main').innerHTML = `
    <div class="ty-top">
      <span class="chip on" style="--team:${t.s.hex}">${esc(t.s.label)}</span>
      <span>${t.i + 1} / ${t.nos.length} 首</span>
      <span id="ty-time">${sec.toFixed(1)} 秒</span>
      <span>ミス <b id="ty-miss">${t.miss}</b></span>
      <button class="btn ghost small" data-act="quit">やめる</button>
    </div>
    <div class="ty-card">
      <div class="ty-kanji">${esc(p.kami.join('　'))}<br>${esc(p.shimo.join('　'))}</div>
      <div class="ty-author">${p.no}番　${esc(p.author)}</div>
      <div class="ty-kana" id="ty-kana">${kana}</div>
      <div class="ty-roma"><span class="done" id="ty-typed">${esc(m.typed + m.buf)}</span><span id="ty-rest">${esc(m.restGuide())}</span></div>
    </div>
    <p class="muted ty-hint">キーボードで入力（スマホ・タブレットは下のボタンでキーボードを出す）</p>
    <button class="btn ghost" data-act="kbd">キーボードを出す</button>`;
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
  if (t.m.input(ch)) {
    t.keys++;
  } else {
    t.miss++;
    const card = $('.ty-card');
    card?.classList.remove('shake'); void card?.offsetWidth; card?.classList.add('shake');
  }
  if (t.m.done) {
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
  const sec = (performance.now() - t.t0) / 1000;
  const kpm = Math.round((t.keys / sec) * 60);
  const acc = Math.round((t.keys / (t.keys + t.miss)) * 100);
  const k = `${setId}-${count}`;
  const prev = state.typingBest[k];
  const isBest = !prev || kpm > prev.kpm;
  if (isBest) { state.typingBest[k] = { kpm, sec: Math.round(sec), acc }; save(); }
  const rank = kpm >= 400 ? '名人' : kpm >= 300 ? '達人' : kpm >= 200 ? '上手' : kpm >= 120 ? '一人前' : 'けいこ中';
  $('#typing-main').innerHTML = `
    <div class="quiz-end">
      <div class="big">${kpm}<small> 打/分</small></div>
      <p class="rank">評価：<strong>${rank}</strong>${isBest ? '　<span class="new">自己ベスト！</span>' : ''}</p>
      <p>${t.nos.length}首　${sec.toFixed(1)}秒　正しい打鍵 ${t.keys}　ミス ${t.miss}　正確さ ${acc}%</p>
      <div class="row"><button class="btn ghost" data-act="setup">設定にもどる</button>
        <button class="btn primary" data-act="go">もう一度</button></div>
    </div>`;
}

function focusInput() {
  const inp = $('#ty-input');
  try { inp.focus({ preventScroll: true }); } catch { /* なくても物理キーボードで打てる */ }
}

export function stopTyping() {
  if (t) clearInterval(t.timer);
  t = null;
}

export function initTyping() {
  $('#typing-main').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.set) { setId = b.dataset.set; renderSetup(); }
    else if (b.dataset.count) { count = Number(b.dataset.count); renderSetup(); }
    else if (b.dataset.act === 'go') start();
    else if (b.dataset.act === 'setup' || b.dataset.act === 'quit') { stopTyping(); renderSetup(); }
    else if (b.dataset.act === 'kbd') focusInput();
  });
  document.addEventListener('keydown', (e) => {
    if ($('#typing').hidden || !t || t.finished) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.key.length === 1 && /[a-z\-']/i.test(e.key)) {
      e.preventDefault();
      key(e.key);
    }
  });
  // スマホのソフトキーボード用（keydown が来ない端末向け）
  const inp = $('#ty-input');
  inp.addEventListener('input', () => {
    const v = inp.value;
    inp.value = '';
    if (!t || t.finished || inp.dataset.fromKey) return;
    for (const ch of v) if (/[a-z\-']/i.test(ch)) key(ch);
  });
  inp.addEventListener('keydown', (e) => {
    // 物理キーボードは document の keydown で処理済み。input イベントでの二重入力を防ぐ
    if (e.key.length === 1) { inp.dataset.fromKey = '1'; setTimeout(() => delete inp.dataset.fromKey, 0); }
  });
}

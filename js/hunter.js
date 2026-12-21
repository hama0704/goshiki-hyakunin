// 苦手札ハンター。まちがえやすい札を見つけて、重点的に復習する。
//
// - 札ごとの記録は records.js（おぼえる・対戦・チャレンジの正誤も同じところに入る）。
// - おぼえるモードの★は読むだけで、変えない。
// - 「復習クリア」は、まちがえたあと、ちがう練習回で3回正解したとき（plus-rules.js）。

import { POEM_BY_NO, COLORS, colorOfPoem, fullLabel } from './data.js?v=202612211248';
import { kimarijiLengths, kimarijiText } from './kimari.js?v=202612211248';
import { distractors } from './learn.js?v=202612211248';
import { readAloud, stopReadAloud, unlockSpeech, speechAvailable } from './reader.js?v=202612211248';
import { state } from './store.js?v=202612211248';
import { kamiOf, shimoOf, authorOf } from './text.js?v=202612211248';
import { $, esc, show, shuffle, torifudaHTML } from './ui.js?v=202612211248';
import { db, storageNote } from './plus-store.js?v=202612211248';
import { pickHunt, huntCounts, wonCount, cardState, CARD_STATES, CLEAR_SESSIONS } from './plus-rules.js?v=202612211248';
import { recordPractice, newSession } from './records.js?v=202612211248';
import { setOf, setChips, chips, head } from './plus-ui.js?v=202612211248';

const TYPES = [
  { id: 'kimari', label: '決まり字 → 取り札' },
  { id: 'k2s', label: '上の句 → 下の句' },
  { id: 's2k', label: '下の句 → 上の句' },
];
const COUNTS = [5, 10, 20];

let pick = { set: 'ao', n: 10, type: 'kimari' };
let h = null; // 進行中の練習

const cards = () => db.weak.cards;

export function openHunter(set) {
  stopHunter();
  if (set) pick.set = setOf(set).id;
  renderHome();
  show('hunter');
}

export function stopHunter() {
  if (h) stopReadAloud();
  h = null;
}

const stateTag = (id) => `<span class="px-state s-${id}">${CARD_STATES[id].icon} ${CARD_STATES[id].label}</span>`;

function renderHome() {
  const set = setOf(pick.set);
  const now = huntCounts(set.nos, cards());
  const seen = set.nos.filter((no) => cards()[no]?.seen);
  const order = { doing: 0, almost: 1, clear: 2 };
  const rank = (no) => (cards()[no].review ? 0 : 10) + order[cardState(cards()[no])];
  seen.sort((a, b) => rank(a) - rank(b) || cards()[b].ng - cards()[a].ng);
  $('#hunter').innerHTML = `${head('苦手札ハンター', `<span class="px-total">これまでにクリア <b>${wonCount(cards())}</b>枚</span>`)}
    <p>まちがえた札は、のびるチャンス！ <strong>ちがう日や、ちがう回に ${CLEAR_SESSIONS}回 正解</strong>すると「復習クリア」です。</p>
    <div class="px-colors">${COLORS.map((c) => {
      const n = huntCounts(c.nos, cards());
      return `<button class="px-color ${c.id === pick.set ? 'on' : ''}" data-set="${c.id}" aria-pressed="${c.id === pick.set}" style="--team:${c.hex};--team-soft:${c.soft}">
        <b>${esc(c.label)}</b><span>苦手札 <strong>${n.weak}</strong>枚</span><span>復習中 ${n.doing}枚</span><span>クリア ${n.cleared}枚</span></button>`;
    }).join('')}</div>
    <h3>どの札で練習する？</h3>${setChips(pick.set)}
    <h3>出し方は？</h3>${chips('type', TYPES, pick.type)}
    <h3>何問？</h3>${chips('n', COUNTS.map((n) => ({ id: n, label: `${n}問` })), pick.n)}
    <p class="px-best">${now.weak ? `${esc(fullLabel(set))}には、もう一度ためしたい札が <strong>${now.weak}</strong>枚 あります。` : 'いまは苦手札がありません。ふつうの復習問題を出します。'}</p>
    <button class="btn primary big-btn" data-act="start">${now.weak ? 'ハンターに出発！' : '復習をはじめる'}</button>
    ${storageNote()}
    <h3>${esc(fullLabel(set))}の札のようす</h3>
    ${seen.length ? `<ul class="px-cards">${seen.map((no) => {
      const p = POEM_BY_NO.get(no);
      const c = cards()[no];
      return `<li style="--team:${colorOfPoem(no).hex}"><b>${esc(kamiOf(p)[0])}</b>${stateTag(cardState(c))}<span>正解 ${c.ok}回　まちがい ${c.ng}回</span></li>`;
    }).join('')}</ul>` : ''}
    <p class="muted">まだ練習していない札：${set.nos.length - seen.length}枚（おぼえる・対戦・60秒チャレンジで答えた札も、ここに入ります）</p>`;
}

/* ── 練習 ── */
export function startHunt({ set = pick.set, n = pick.n, type = pick.type, focus = null } = {}) {
  stopHunter();
  unlockSpeech();
  pick = { set, n, type };
  const s = setOf(set);
  h = {
    ...pick, team: s, session: newSession(), km: kimarijiLengths(s.nos), i: 0, correct: 0, answered: false,
    nos: pickHunt({ nos: s.nos, cards: cards(), stars: state.mastery, n, focus, shuffle }),
    won: [], moved: new Set(), wonBefore: wonCount(cards()),
  };
  show('hunter');
  renderQuestion();
}

function renderQuestion() {
  const no = h.nos[h.i];
  const p = POEM_BY_NO.get(no);
  const choices = shuffle([no, ...distractors(no, h.team.nos)]);
  h.answered = false;
  let prompt;
  if (h.type === 'kimari') {
    prompt = `<div class="q-label">この決まり字の取り札は？</div><div class="q-kimari">${esc(kimarijiText(no, h.km.get(no)))}</div>`;
  } else if (h.type === 'k2s') {
    prompt = `<div class="q-label">上の句に続く取り札は？ ${speechAvailable() ? '<button class="btn small" data-act="say">▶ 聞く</button>' : ''}</div>
      <div class="q-kami">${esc(kamiOf(p).join('　'))}</div>`;
    if (state.settings.voice) readAloud(p, { speed: state.settings.speed, kamiOnly: true });
  } else {
    prompt = `<div class="q-label">この取り札の上の句は？</div><div class="q-tf"><div class="tf static">${torifudaHTML(p)}</div></div>`;
  }
  const answers = h.type === 's2k'
    ? `<div class="choices text">${choices.map((x) => `<button class="choice" data-ans="${x}">${esc(kamiOf(POEM_BY_NO.get(x)).join(' '))}</button>`).join('')}</div>`
    : `<div class="choices cards">${choices.map((x) => `<button class="tf choice" data-ans="${x}" aria-label="取り札 ${esc(POEM_BY_NO.get(x).shimoKana.join(''))}">${torifudaHTML(POEM_BY_NO.get(x))}</button>`).join('')}</div>`;
  $('#hunter').innerHTML = `<div class="sub-head"><button class="btn ghost" data-act="back">← やめる</button>
      <span class="q-count">${h.i + 1} / ${h.nos.length}問　正解 ${h.correct}</span>
      ${cards()[no]?.review ? '<span class="px-state s-almost">◎ 復習の札</span>' : ''}</div>
    <div class="quiz" style="--team:${h.team.hex}">${prompt}${answers}<div class="q-feedback" id="h-fb" aria-live="polite"></div></div>`;
}

function answer(btn) {
  if (!h || h.answered) return;
  h.answered = true;
  const no = h.nos[h.i];
  const p = POEM_BY_NO.get(no);
  const ok = Number(btn.dataset.ans) === no;
  $(`#hunter .choice[data-ans="${no}"]`).classList.add('right');
  if (ok) h.correct++; else btn.classList.add('wrong');

  const r = recordPractice(no, ok, h.session);
  const won = Boolean(r?.before?.review && !r.after.review);
  if (won) h.won.push(no);
  if (r?.before?.review && r.after.progress > r.before.progress) h.moved.add(colorOfPoem(no).id);
  const left = r ? CLEAR_SESSIONS - r.after.progress : 0;
  const note = won ? '<p class="px-praise">🏅 復習クリア！ 苦手札を1枚クリア！</p>'
    : ok && r?.after.review ? `<p>べつの回に あと${left}回 正解すると「復習クリア」</p>`
      : !ok ? '<p>だいじょうぶ。この札は、また次の練習で出てきます。</p>' : '';
  const last = h.i + 1 >= h.nos.length;
  $('#h-fb').innerHTML = `<div class="${ok ? 'good' : 'bad'}">${ok ? '◯ 正解！' : 'おしい！ 正解は ✓ のついた札'}</div>${note}
    <div class="q-answer">${esc(kamiOf(p).join(' '))}　${esc(shimoOf(p).join(' '))}<small>（${esc(authorOf(p))}）</small></div>
    <button class="btn primary" data-act="${last ? 'end' : 'next'}">${last ? 'けっかを見る' : '次の問題 →'}</button>`;
  $('#h-fb [data-act]').focus();
}

function renderEnd() {
  const done = h;
  stopHunter();
  const won = wonCount(cards());
  const five = Math.floor(won / 5) > Math.floor(done.wonBefore / 5);
  const lines = [
    done.won.length ? `苦手札を${done.won.length}枚クリア！` : '',
    ...[...done.moved].map((id) => `${fullLabel(COLORS.find((c) => c.id === id))}の復習が進んだ！`),
    five ? `${Math.floor(won / 5) * 5}枚の復習をクリア！` : '',
  ].filter(Boolean);
  $('#hunter').innerHTML = `${head('けっか')}
    <div class="quiz-end"><div class="big">${done.correct} / ${done.nos.length}</div>
      ${lines.map((x) => `<p class="px-praise">🏅 ${esc(x)}</p>`).join('')}
      <p>${done.correct === done.nos.length ? '全問正解！ すばらしい' : 'まちがえた札は、次の練習で出やすくなります'}</p>
      ${done.won.length ? `<ul class="px-cards">${done.won.map((no) => `<li style="--team:${colorOfPoem(no).hex}"><b>${esc(kamiOf(POEM_BY_NO.get(no))[0])}</b>${stateTag('clear')}</li>`).join('')}</ul>` : ''}
      <div class="row"><button class="btn primary" data-act="start">もう一度</button>
        <button class="btn ghost" data-act="back">札のようすを見る</button>
        <button class="btn ghost" data-go="home">ホームへ</button></div>${storageNote()}</div>`;
  window.scrollTo(0, 0);
}

export function initHunter() {
  $('#hunter').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ans) return answer(b);
    const sel = b.dataset.set ? 'set' : b.dataset.type ? 'type' : b.dataset.n ? 'n' : null;
    if (sel) {
      pick[sel] = sel === 'n' ? Number(b.dataset.n) : b.dataset[sel];
      const y = window.scrollY;
      renderHome();
      window.scrollTo(0, y);
      $(`#hunter .chip[data-${sel}="${pick[sel]}"]`)?.focus({ preventScroll: true });
      return;
    }
    const act = b.dataset.act;
    if (act === 'start') startHunt();
    else if (act === 'back') openHunter();
    else if (act === 'say') { unlockSpeech(); readAloud(POEM_BY_NO.get(h.nos[h.i]), { speed: state.settings.speed, kamiOnly: true }); }
    else if (act === 'next') { h.i++; renderQuestion(); }
    else if (act === 'end') renderEnd();
  });
}

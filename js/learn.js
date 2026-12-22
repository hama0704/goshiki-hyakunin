// おぼえるモード。
//   歌の一覧：20首を決まり字つきで見る・聞く
//   クイズ3種：決まり字→取り札／上の句→取り札／取り札→上の句
// 正解を重ねるほど「覚えた度（★0〜5）」が上がり、★3以上で「覚えた」。
// クイズは覚えた度が低い歌ほど多く出る。まちがえやすい「出だしが似た歌」を選択肢に混ぜる。

import { POEM_BY_NO, COLORS, COLOR_BY_ID, fullLabel } from './data.js?v=202612220748';
import { meaningHTML, MEANING_NOTE } from './meanings.js?v=202612220748';
import { kimarijiLengths, kimarijiText, kamiYomiFlat, kamiKanaFlat } from './kimari.js?v=202612220748';
import { readAloud, stopReadAloud, unlockSpeech } from './reader.js?v=202612220748';
import { state, save } from './store.js?v=202612220748';
import { kamiOf, shimoOf, authorOf, easyKanaKus } from './text.js?v=202612220748';
import { $, esc, show, shuffle, torifudaHTML } from './ui.js?v=202612220748';
import { recordPractice, newSession } from './records.js?v=202612220748';

let colorId = 'ao';
let quiz = null;

const mastery = (no) => state.mastery[no] || 0;
const stars = (no) => '★'.repeat(mastery(no)) + '☆'.repeat(5 - mastery(no));
export const learnedCount = (c) => c.nos.filter((no) => mastery(no) >= 3).length;

export function openLearn(id = colorId) {
  colorId = id;
  renderLearnHome();
  show('learn');
}

function renderLearnHome() {
  const c = COLOR_BY_ID.get(colorId);
  $('#learn').style.setProperty('--team', c.hex);
  $('#learn').style.setProperty('--team-soft', c.soft);
  $('#learn-tabs').innerHTML = COLORS.map((x) => `<button class="tab ${x.id === colorId ? 'on' : ''}" data-c="${x.id}"
      style="--team:${x.hex}">${esc(x.label)}<small>${learnedCount(x)}/20</small></button>`).join('');
  $('#learn-main').innerHTML = `
    <p class="learn-lead">${esc(fullLabel(c))}で覚えた歌 <strong>${learnedCount(c)}</strong> / 20 首
      <span class="muted">（クイズで正解を重ねると★が増え、★3つで「覚えた」）</span></p>
    <div class="learn-menu">
      <button class="menu-btn" data-act="list"><b>歌の一覧</b><span>20首を決まり字つきで見る・聞く</span></button>
      <button class="menu-btn" data-act="kimari"><b>決まり字クイズ</b><span>決まり字を見て、取り札を選ぶ</span></button>
      <button class="menu-btn" data-act="k2s"><b>上の句 → 下の句</b><span>上の句を聞いて、取り札を選ぶ</span></button>
      <button class="menu-btn" data-act="s2k"><b>下の句 → 上の句</b><span>取り札を見て、上の句を選ぶ</span></button>
    </div>`;
}

function renderList() {
  const c = COLOR_BY_ID.get(colorId);
  const km = kimarijiLengths(c.nos);
  const all = kimarijiLengths(COLORS.flatMap((x) => x.nos));
  const sorted = [...c.nos].sort((a, b) => kamiKanaFlat(POEM_BY_NO.get(a)).localeCompare(kamiKanaFlat(POEM_BY_NO.get(b)), 'ja'));
  $('#learn-main').innerHTML = `
    <div class="sub-head"><button class="btn ghost" data-act="back">← もどる</button>
      <span class="muted">あいうえお順。「決まり字」は${esc(c.label)}20枚の中で決まる字（100首のときは右）</span></div>
    <ul class="poem-list">${sorted.map((no) => {
      const p = POEM_BY_NO.get(no);
      const k = km.get(no);
      const kana = kamiKanaFlat(p);
      return `<li>
        <div class="pl-kimari"><b>${esc(kana.slice(0, k))}</b><small>100首：${esc(kimarijiText(no, all.get(no)))}</small></div>
        <div class="pl-text">
          <div class="pl-kami">${esc(kamiOf(p).join('　'))}</div>
          <div class="pl-shimo">${esc(shimoOf(p).join('　'))}</div>
          <div class="pl-kana"><mark>${esc(kana.slice(0, k))}</mark>${esc(kana.slice(k))}　${esc(easyKanaKus(p).slice(3).join(''))}</div>
          <p class="pl-mean"><span class="mean-tag">いみ</span>${meaningHTML(no)}</p>
          <div class="pl-meta">${no}番　${esc(authorOf(p))}　<span class="stars">${stars(no)}</span></div>
        </div>
        <button class="btn listen" data-say="${no}" aria-label="読み上げ">▶ 聞く</button>
      </li>`;
    }).join('')}</ul>
    <p class="muted mean-note">${esc(MEANING_NOTE)}</p>`;
}

function pickQuestions(nos, n) {
  // 覚えた度が低いほど選ばれやすい重みつき抽選（重複なし）
  const pool = nos.map((no) => ({ no, w: 6 - mastery(no) + Math.random() }));
  pool.sort((a, b) => b.w - a.w);
  return shuffle(pool.slice(0, n).map((x) => x.no));
}

export function distractors(no, nos) {
  // 出だしが似ている歌を優先して3つ（似ている順に並べ、少しだけ混ぜる）
  const key = kamiYomiFlat(POEM_BY_NO.get(no));
  const common = (a) => { const k = kamiYomiFlat(POEM_BY_NO.get(a)); let i = 0; while (k[i] === key[i]) i++; return i; };
  const others = nos.filter((x) => x !== no).map((x) => ({ x, s: common(x) + Math.random() * 1.5 }));
  others.sort((a, b) => b.s - a.s);
  return others.slice(0, 3).map((o) => o.x);
}

function startQuiz(type) {
  unlockSpeech();
  const c = COLOR_BY_ID.get(colorId);
  quiz = { type, nos: pickQuestions(c.nos, 10), i: 0, correct: 0, km: kimarijiLengths(c.nos), answered: false, session: newSession() };
  renderQuestion();
}

function renderQuestion() {
  const c = COLOR_BY_ID.get(colorId);
  const no = quiz.nos[quiz.i];
  const p = POEM_BY_NO.get(no);
  const choices = shuffle([no, ...distractors(no, c.nos)]);
  quiz.answered = false;
  let prompt = '';
  let choiceHTML = '';
  if (quiz.type === 'kimari') {
    prompt = `<div class="q-label">この決まり字の取り札は？</div>
      <div class="q-kimari">${esc(kimarijiText(no, quiz.km.get(no)))}</div>`;
  } else if (quiz.type === 'k2s') {
    prompt = `<div class="q-label">上の句に続く取り札は？ <button class="btn small" data-say="${no}k">▶ もう一度</button></div>
      <div class="q-kami">${esc(kamiOf(p).join('　'))}</div>`;
    if (state.settings.voice) readAloud(p, { speed: state.settings.speed, kamiOnly: true });
  } else {
    prompt = `<div class="q-label">この取り札の上の句は？</div>
      <div class="q-tf"><div class="tf static" style="--team:${c.hex}">${torifudaHTML(p)}</div></div>`;
  }
  if (quiz.type === 's2k') {
    choiceHTML = `<div class="choices text">${choices.map((x) => `<button class="choice" data-ans="${x}">${esc(kamiOf(POEM_BY_NO.get(x)).join(' '))}</button>`).join('')}</div>`;
  } else {
    choiceHTML = `<div class="choices cards">${choices.map((x) => `<button class="tf choice" data-ans="${x}">${torifudaHTML(POEM_BY_NO.get(x))}</button>`).join('')}</div>`;
  }
  $('#learn-main').innerHTML = `
    <div class="sub-head"><button class="btn ghost" data-act="back">← やめる</button>
      <span class="q-count">${quiz.i + 1} / ${quiz.nos.length}問　正解 ${quiz.correct}</span></div>
    <div class="quiz">${prompt}${choiceHTML}<div class="q-feedback" id="q-fb"></div></div>`;
}

function answer(btn) {
  if (quiz.answered) return;
  quiz.answered = true;
  const no = quiz.nos[quiz.i];
  const p = POEM_BY_NO.get(no);
  const ok = Number(btn.dataset.ans) === no;
  document.querySelectorAll('.choice').forEach((b) => {
    if (Number(b.dataset.ans) === no) b.classList.add('right');
  });
  if (ok) {
    quiz.correct++;
    state.mastery[no] = Math.min(5, mastery(no) + 1);
  } else {
    btn.classList.add('wrong');
    state.mastery[no] = Math.max(0, mastery(no) - 2);
  }
  save();
  recordPractice(no, ok, quiz.session); // 苦手札ハンターと図鑑のための記録（★や正誤の判定には影響しない）
  const last = quiz.i + 1 >= quiz.nos.length;
  $('#q-fb').innerHTML = `
    <div class="${ok ? 'good' : 'bad'}">${ok ? '◯ 正解！' : '✕ ざんねん'}　<span class="stars">${stars(no)}</span></div>
    <div class="q-answer">${esc(kamiOf(p).join(' '))}　${esc(shimoOf(p).join(' '))}<small>（${esc(authorOf(p))}）</small></div>
    <button class="btn primary" data-act="${last ? 'qend' : 'qnext'}">${last ? '結果を見る' : '次の問題 →'}</button>`;
  $('#q-fb [data-act]').focus();
}

function renderQuizEnd() {
  const c = COLOR_BY_ID.get(colorId);
  $('#learn-main').innerHTML = `
    <div class="quiz-end">
      <div class="big">${quiz.correct} / ${quiz.nos.length}</div>
      <p>${quiz.correct === quiz.nos.length ? '全問正解！ すばらしい' : quiz.correct >= 7 ? 'よくできました' : 'まちがえた歌は★が減りました。次で取りもどそう'}</p>
      <p>${esc(c.label)}で覚えた歌：<strong>${learnedCount(c)}</strong> / 20 首</p>
      <div class="row"><button class="btn ghost" data-act="back">メニューへ</button>
        <button class="btn primary" data-act="${quiz.type}">もう一度</button></div>
    </div>`;
}

export function initLearn() {
  $('#learn-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (b) { colorId = b.dataset.c; renderLearnHome(); }
  });
  $('#learn-main').addEventListener('click', (e) => {
    const say = e.target.closest('[data-say]');
    if (say) {
      unlockSpeech();
      const id = say.dataset.say;
      const p = POEM_BY_NO.get(parseInt(id, 10));
      readAloud(p, { speed: state.settings.speed, kamiOnly: id.endsWith('k') });
      return;
    }
    const ch = e.target.closest('.choice');
    if (ch) return answer(ch);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'list') renderList();
    else if (act === 'back') { stopReadAloud(); renderLearnHome(); }
    else if (act === 'qnext') { quiz.i++; renderQuestion(); }
    else if (act === 'qend') renderQuizEnd();
    else startQuiz(act);
  });
}

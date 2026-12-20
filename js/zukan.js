// 百人一首図鑑。100首の習得のようすを見える形にする。
// 「覚えた」は、おぼえるモードの★3つとまったく同じ判定（records.js の stateOf）。

import { POEMS, POEM_BY_NO, COLORS, colorOfPoem, fullLabel } from './data.js?v=202612201529';
import { kimarijiLengths, kimarijiText } from './kimari.js?v=202612201529';
import { readAloud, stopReadAloud, unlockSpeech, speechAvailable } from './reader.js?v=202612201529';
import { state } from './store.js?v=202612201529';
import { kamiOf, shimoOf, authorOf, authorKana, easyKanaKus } from './text.js?v=202612201529';
import { $, esc, show, torifudaHTML } from './ui.js?v=202612201529';
import { db, put, storageNote } from './plus-store.js?v=202612201529';
import { ZUKAN_STATES, badgeList, accuracy } from './plus-rules.js?v=202612201529';
import { stateOf, starsOf, learnedCounts, updateBadges } from './records.js?v=202612201529';
import { head, bar, chips, rb } from './plus-ui.js?v=202612201529';
import { meaningOf } from './meanings.js?v=202612201529';

const KM_ALL = kimarijiLengths(POEMS.map((p) => p.no));
const KM_COLOR = new Map(COLORS.flatMap((c) => [...kimarijiLengths(c.nos)]));
const FILTERS = [{ id: 'all', label: 'すべて' }, ...Object.entries(ZUKAN_STATES).map(([id, s]) => ({ id, label: `${s.icon} ${s.label}` }))];

let view = { color: 'all', state: 'all', q: '' };
let backY = 0;

const tag = (id) => `<span class="px-state s-${id === 'learned' ? 'clear' : id}">${ZUKAN_STATES[id].icon} ${ZUKAN_STATES[id].label}</span>`;
const total = () => Object.values(learnedCounts()).reduce((a, b) => a + b, 0);
export const zukanTotal = total;

export function openZukan() {
  updateBadges();
  renderTop();
  show('zukan');
}

function renderTop() {
  const n = learnedCounts();
  const fresh = badgeList(COLORS).filter((b) => db.badges.fresh.includes(b.id));
  $('#zukan').innerHTML = `${head(rb('百人一首図鑑', 'ひゃくにんいっしゅずかん'))}
    ${fresh.map((b) => `<p class="px-praise">🏅 新しい達成！ ${esc(b.name)}</p>`).join('')}
    <div class="zk-sum"><div class="zk-all"><span>覚えた歌</span><b>${total()}</b><span>/ 100</span>${bar(total(), `100首のうち${total()}首`)}</div>
      ${COLORS.map((c) => `<div class="zk-one" style="--team:${c.hex}"><span>${esc(fullLabel(c))}</span><b>${n[c.id]}<small> / 20</small></b>${bar(n[c.id] * 5, `20首のうち${n[c.id]}首`)}</div>`).join('')}</div>
    <p class="muted">「おぼえる」のクイズで★が3つになると「覚えた」になり、ここに印がつきます。</p>
    <details class="title-list"><summary>達成したこと（${Object.keys(db.badges.got).length} / ${badgeList(COLORS).length}）</summary>
      <ul class="zk-badges">${badgeList(COLORS).map((b) => `<li class="${db.badges.got[b.id] ? 'got' : ''}">${db.badges.got[b.id] ? '🏅' : '○'} ${esc(b.name)}${db.badges.got[b.id] ? '<small>達成！</small>' : ''}</li>`).join('')}</ul></details>
    <div class="zk-filter">
      <div id="zk-color">${chips('color-id', [{ id: 'all', label: '五色ぜんぶ' }, ...COLORS], view.color)}</div>
      <div id="zk-state">${chips('state', FILTERS, view.state)}</div>
      <label class="zk-search">さがす <input id="zk-q" type="search" value="${esc(view.q)}" placeholder="上の句・作者・番号" autocomplete="off"></label>
    </div>
    <div id="zk-list"></div>${storageNote()}`;
  renderList();
  if (fresh.length) { db.badges.fresh = []; put('badges'); }
}

/** ひらがな・漢字・番号のどれでもさがせるように、その歌の手がかりを1本の文字にしておく */
const haystack = new Map(POEMS.map((p) => [p.no, [...p.kamiKana, '|', ...p.shimoKana, '|', ...easyKanaKus(p), '|', ...p.kamiYomi, '|', ...p.shimoYomi, '|',
  ...p.kami, '|', ...p.shimo, '|', ...p.kamiOrig, '|', ...p.shimoOrig, '|', p.author, '|', authorKana(p)].join('')]));
const hit = (no, q) => !q || (/^\d+$/.test(q) ? no === Number(q) : haystack.get(no).includes(q));

function renderList() {
  const q = view.q.normalize('NFKC').replace(/\s/g, '');
  const groups = COLORS.filter((c) => view.color === 'all' || c.id === view.color).map((c) => ({
    c, nos: [...c.nos].sort((a, b) => a - b).filter((no) => (view.state === 'all' || stateOf(no) === view.state) && hit(no, q)),
  })).filter((g) => g.nos.length);
  $('#zk-list').innerHTML = groups.map(({ c, nos }) => `<section style="--team:${c.hex};--team-soft:${c.soft}"><h3>${esc(fullLabel(c))}<small>　${nos.length}首</small></h3>
    <div class="zk-grid">${nos.map((no) => {
      const s = stateOf(no);
      return `<button class="zk-card z-${s}" data-no="${no}"><small>${no}番</small><b>${esc(kamiOf(POEM_BY_NO.get(no))[0])}</b>${tag(s)}</button>`;
    }).join('')}</div></section>`).join('') || '<p class="px-best">あてはまる歌がありません。えらび方を変えてみよう。</p>';
}

function renderDetail(no) {
  const p = POEM_BY_NO.get(no);
  const c = colorOfPoem(no);
  const s = stateOf(no);
  const r = db.weak.cards[no];
  const stars = starsOf(no) || 0;
  const m = meaningOf(no);
  $('#zukan').innerHTML = `<div class="px-head"><h2>${no}番の歌</h2><button class="btn ghost" data-act="list">← ${rb('図鑑', 'ずかん')}にもどる</button><button class="btn ghost" data-go="home">ホームへ</button></div>
    <article class="zk-detail" style="--team:${c.hex};--team-soft:${c.soft}">
      <div class="zk-fuda"><div class="tf static">${torifudaHTML(p)}</div>${s === 'learned' ? '<span class="zk-stamp">覚えた</span>' : ''}</div>
      <dl>
        <dt>上の句</dt><dd class="zk-ku">${esc(kamiOf(p).join('　'))}</dd>
        <dt>下の句</dt><dd class="zk-ku">${esc(shimoOf(p).join('　'))}</dd>
        <dt>作者</dt><dd>${state.settings.fudaText === 'kanji' ? `${esc(authorOf(p))}<small>（${esc(authorKana(p))}）</small>` : esc(authorKana(p))}</dd>
        <dt>決まり字</dt><dd><b class="zk-kimari">${esc(kimarijiText(no, KM_COLOR.get(no)))}</b><small>（${esc(c.label)}の中）</small>　${esc(kimarijiText(no, KM_ALL.get(no)))}<small>（100首の中）</small></dd>
        <dt>色</dt><dd>${esc(fullLabel(c))}</dd>
        <dt>ようす</dt><dd>${tag(s)}　<span class="stars" role="img" aria-label="星${stars}つ">${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}</span></dd>
        ${r?.seen ? `<dt>練習</dt><dd>${r.seen}回　正答率 ${accuracy({ correct: r.ok, miss: r.ng })}%</dd>` : ''}
        ${m ? `<dt>意味</dt><dd>${esc(m.text)}<br><small>出典：${esc(m.source)}</small></dd>` : ''}
      </dl>
    </article>
    <div class="row">${speechAvailable() ? `<button class="btn primary" data-act="say" data-no="${no}">▶ この札を聞く</button>` : ''}
      <button class="btn ghost" data-go="hunter" data-focus="${no}" data-pset="${c.id}">この札を復習する</button>
      <button class="btn ghost" data-go="learn" data-pset="${c.id}">${esc(c.label)}をおぼえる</button></div>`;
  window.scrollTo(0, 0);
  $('#zukan [data-act="list"]').focus({ preventScroll: true });
}

export function initZukan() {
  const root = $('#zukan');
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'say') { unlockSpeech(); readAloud(POEM_BY_NO.get(Number(b.dataset.no)), { speed: state.settings.speed }); }
    else if (b.dataset.act === 'list') { stopReadAloud(); renderTop(); window.scrollTo(0, backY); }
    else if (b.dataset.go) { /* 画面の移動は app.js */ }
    else if (b.dataset.no) { backY = window.scrollY; renderDetail(Number(b.dataset.no)); }
    else if (b.dataset.colorId || b.dataset.state) {
      const key = b.dataset.colorId ? 'color' : 'state';
      view[key] = b.dataset.colorId || b.dataset.state;
      $(`#zk-${key}`).innerHTML = key === 'color' ? chips('color-id', [{ id: 'all', label: '五色ぜんぶ' }, ...COLORS], view.color) : chips('state', FILTERS, view.state);
      renderList();
      $(`#zk-${key} [aria-pressed="true"]`).focus({ preventScroll: true });
    }
  });
  root.addEventListener('input', (e) => {
    if (e.target.id === 'zk-q') { view.q = e.target.value; renderList(); }
  });
}

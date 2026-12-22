// 五色ボスバトル。対戦モード（battle.js）をそのまま使い、勝ったときだけステージを進める。
// 相手の強さは対戦のレベル2・3・4と同じ。得点も、対戦1回ぶんが対戦モードの決まりどおりに1度だけ入る。

import { COLORS, COLOR_BY_ID, fullLabel } from './data.js?v=202612221523';
import { startBattle } from './battle.js?v=202612221523';
import { LEVELS } from './titles.js?v=202612221523';
import { $, esc, show } from './ui.js?v=202612221523';
import { db, put, storageNote } from './plus-store.js?v=202612221523';
import { STAGES, FINAL_LEVEL, stageState, finalState, applyBossResult } from './plus-rules.js?v=202612221523';
import { setChips, head, crest, rb } from './plus-ui.js?v=202612221523';

const IDS = COLORS.map((c) => c.id);
const BOSS = { ao: 'あおなみの主', momo: 'べにばなの主', ki: 'つきよの主', midori: 'わかたけの主', daidai: 'ゆうやけの主' };
const FINAL_NAME = '五色の主';
const STATE = { clear: ['✓', 'クリア済み'], open: ['▶', 'ちょうせんできる'], locked: ['🔒', 'まだ えらべない'] };

let finalColor = 'ao';

const tag = (s) => `<span class="px-state s-${s}">${STATE[s][0]} ${STATE[s][1]}</span>`;
const levelText = (lv) => `相手：レベル${lv}（${LEVELS[lv - 1].name}）`;
export const crestCount = () => IDS.filter((id) => db.boss.crests[id]).length;

export function openBoss() {
  renderBoss();
  show('boss');
}

function renderBoss() {
  const p = db.boss;
  const f = finalState(p, IDS);
  $('#boss').innerHTML = `${head('五色ボスバトル', `<span class="px-total">${rb('紋章', 'もんしょう')} <b>${crestCount()}</b> / 5</span>`)}
    <p>相手に勝ってステージを進もう。<strong>どの色からでも</strong>始められます。ボスに勝つと、その色の${rb('紋章', 'もんしょう')}がもらえます。</p>
    <div class="boss-grid">${COLORS.map((c) => {
      const got = Boolean(p.crests[c.id]);
      return `<section class="boss-card" style="--team:${c.hex};--team-soft:${c.soft}" aria-label="${esc(fullLabel(c))}">
        <div class="boss-top">${crest(c.id, { got, label: got ? `${c.name}の紋章` : `${c.name}の紋章（まだ持っていない）` })}
          <div><h3>${esc(fullLabel(c))}</h3><p class="muted">${got ? `${esc(c.name)}の${rb('紋章', 'もんしょう')}を持っている` : `ボス：${esc(BOSS[c.id])}`}</p></div></div>
        ${STAGES.map((s) => {
          const st = stageState(p, c.id, s.n);
          return `<button class="stage st-${st}" data-color-id="${c.id}" data-stage="${s.n}" ${st === 'locked' ? 'disabled' : ''}>
            <b>${esc(s.name)}</b><small>${esc(levelText(s.level))}</small>${tag(st)}</button>`;
        }).join('')}</section>`;
    }).join('')}
    <section class="boss-final st-${f}">
      <div class="boss-top">${crest('final', { got: f === 'clear', label: f === 'clear' ? '五色の紋章' : '五色の紋章（まだ持っていない）' })}
        <div><h3>最終ボス　${esc(FINAL_NAME)}</h3>${tag(f)}</div></div>
      ${f === 'locked' ? `<p>五色すべてのボスに勝つと、ちょうせんできます（いま ${crestCount()} / 5）。</p>`
        : `<p>すきな色をえらんで ちょうせん！　${esc(levelText(FINAL_LEVEL))}</p>${setChips(finalColor, COLORS)}
           <button class="btn primary big-btn" data-stage="final">最終ボスに ちょうせん</button>`}
    </section></div>
    <p class="muted">勝つとステージクリア。負けや引き分けのときは、何度でもちょうせんできます。称号の得点も、ふつうの対戦と同じだけ入ります。</p>${storageNote()}`;
}

function fight(colorId, stage) {
  const color = COLOR_BY_ID.get(colorId);
  const st = stage === 'final' ? { name: `最終ボス ${FINAL_NAME}`, level: FINAL_LEVEL } : STAGES[stage - 1];
  const name = stage === 'final' ? st.name : stage === 3 ? `ボス ${BOSS[colorId]}` : st.name;
  startBattle(colorId, st.level, {
    label: name,
    onFinish: (result) => {
      const before = db.boss;
      db.boss = applyBossResult(before, { color: colorId, stage, result, at: Date.now(), colorIds: IDS });
      const first = db.boss !== before;
      if (first) put('boss');
      showResult({ color, colorId, stage, name, result, first, openedFinal: finalState(before, IDS) === 'locked' && finalState(db.boss, IDS) === 'open' });
    },
  });
}

/** 対戦の結果画面の上に、ボス戦の結果をそえる */
function showResult({ color, colorId, stage, name, result, first, openedFinal }) {
  const isBoss = stage === 3 || stage === 'final';
  const win = result === 'win';
  const next = win && stage !== 'final' && stage < 3 ? stage + 1 : null;
  const box = document.createElement('div');
  box.className = `boss-result ${win ? 'win' : ''}`;
  box.style.setProperty('--team', color.hex);
  box.innerHTML = win ? `
      ${isBoss ? crest(stage === 'final' ? 'final' : colorId, { label: '紋章' }) : ''}
      <strong>${isBoss ? `ボス${rb('撃破', 'げきは')}！` : `${esc(STAGES[stage - 1].name)} クリア！`}</strong>
      ${isBoss && first ? `<p>${stage === 'final' ? '五色' : esc(color.name)}の${rb('紋章', 'もんしょう')}を手に入れた！</p>` : ''}
      ${next ? `<p>次は「${esc(STAGES[next - 1].name)}」に ちょうせんできます（${esc(levelText(STAGES[next - 1].level))}）</p>` : ''}
      ${openedFinal ? '<p class="px-praise">🏅 五色の紋章がそろった！ 最終ボスに ちょうせんできます</p>'
        : stage === 3 ? '<p>ほかの色のステージにも ちょうせんしよう</p>' : ''}`
    : `<strong>${result === 'draw' ? '引き分け！ あと1枚' : 'もう一度 ちょうせんしよう'}</strong>
       <p>${esc(name)}に勝つとクリアです。${result === 'draw' ? '' : '相手に取られた札を見直すと、次は取りやすくなります。'}</p>`;
  box.insertAdjacentHTML('beforeend', `<div class="row">${next ? `<button class="btn primary" data-next="${next}">次のステージへ</button>` : ''}
    <button class="btn ghost" data-go="boss">ステージを見る</button></div>${storageNote()}`);
  box.querySelector('[data-next]')?.addEventListener('click', () => fight(colorId, next));
  $('#result-body').prepend(box);
}

export function initBoss() {
  $('#boss').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.set) {
      finalColor = b.dataset.set;
      const y = window.scrollY;
      renderBoss();
      window.scrollTo(0, y);
      $(`#boss [data-set="${finalColor}"]`).focus({ preventScroll: true });
    } else if (b.dataset.stage === 'final') fight(finalColor, 'final');
    else if (b.dataset.stage) fight(b.dataset.colorId, Number(b.dataset.stage));
  });
}

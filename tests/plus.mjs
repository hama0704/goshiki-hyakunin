// 追加機能（チャレンジ・ハンター・ボス・図鑑）の決まりごとの検査。 node tests/plus.mjs
import { POEMS, COLORS } from '../js/data.js';
import * as R from '../js/plus-rules.js';
import { NORMALIZE, KEYS } from '../js/plus-store.js';
import { MEANINGS, meaningOf, meaningHTML } from '../js/meanings.js';
import { ALLOWED } from '../js/kanji.js';

let fail = 0;
let n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fail++; console.log('NG:', msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}：${JSON.stringify(a)}（期待 ${JSON.stringify(b)}）`);
const run = (s) => [...s].reduce((t, c) => R.addAnswer(t, c === 'o'), R.newTally());
const same = (a) => [...a];

// ── 60秒チャレンジ
eq(run('oo').score, 200, '2枚までは100点ずつ');
eq(run('ooo').score, 350, '3枚目から50点プラス');
eq(run('oooo').score, 500, '4枚目も50点プラス');
eq(run('oooxo'), { score: 450, correct: 4, miss: 1, combo: 1, maxCombo: 3 }, 'お手つきでコンボが切れ、点は減らない');
eq(run('xxx').score, 0, '0点より下がらない');
eq(R.accuracy(run('oooxo')), 80, '正答率');
eq(R.accuracy(R.newTally()), null, '1問も答えていないときの正答率');
ok(R.praises(run('o'.repeat(19) + 'x')).some((x) => x.includes('95%')) && !R.praises(run('oooxo')).length, '95%以上の達成表示');
ok(!R.praises(R.newTally()).length, '0問ではほめない');
ok(new Set(['ao', 'all'].flatMap((c) => R.CH_SECONDS.flatMap((s) => ['both', 'voice', 'text'].map((m) => R.bestKey(c, s, m))))).size === 18, '自己ベストは色・時間・出し方ごと');
{ // 時計：止めているあいだは減らない
  let now = 1000;
  const c = new R.Countdown(60000, () => now);
  now += 5000; eq(c.left(), 60000, '始めるまで減らない');
  c.start(); now += 10000; eq(c.left(), 50000, '実際の時間で減る');
  c.pause(); now += 99999; eq(c.left(), 50000, '止めているあいだは減らない');
  c.start(); c.start(); now += 20000; eq(c.left(), 30000, '再開後の残り');
  now += 90000; eq(c.left(), 0, '0より下がらない');
}
eq(R.roundOrder([1, 2, 3], 1, same), [2, 3, 1], '直前と同じ歌から始まらない');
eq(R.roundOrder([1], 1, same), [1], '1枚だけのとき');

// ── 苦手札ハンター
const play = (s) => { let c; let t = 0; for (const x of s.split(' ')) c = R.practiced(c, x[0] === 'o', x.slice(1), ++t); return c; };
eq(R.cardState(undefined), 'none', 'まだ練習していない');
{ const c = play('xA'); ok(c.ng === 1 && c.review && c.last === 1 && c.hist.length === 1, 'まちがえた札が記録される'); eq(R.weakScore(c), 1, '1回だけの札は低い苦手度'); }
ok(R.weakScore(play('oA')) === 0, '正解だけなら苦手札ではない');
ok(R.weakScore(play('xA xB xC')) > R.weakScore(play('xA oB')), 'くり返しまちがえた札ほど先に出る');
eq(play('xA oB oB oB').progress, 1, '同じ回に何度正解しても1回ぶん');
eq(play('xA oA').progress, 0, 'まちがえた同じ回の正解は数えない');
eq(R.cardState(play('xA oB oC')), 'almost', 'あと少し');
{ const c = play('xA oB oC oD'); ok(!c.review && c.won && R.cardState(c) === 'clear', 'ちがう回に3回正解で復習クリア'); }
ok(play('xA oB oC').review, '2回ではまだクリアしない');
{ const c = play('xA oB oC oD xE'); ok(c.review && c.progress === 0 && R.cardState(c) === 'doing' && R.weakScore(c) > 0, 'また間違えたら復習にもどる'); eq(R.wonCount({ 1: play('xA oB oC oD xE oF oG oH') }), 1, 'クリア枚数は重複しない'); }
{
  const cards = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i + 1, play('xA xB')]));
  const nos = Array.from({ length: 20 }, (_, i) => i + 1);
  const p = R.pickHunt({ nos, cards, n: 10, shuffle: same });
  eq([p.length, new Set(p).size, p.filter((x) => x <= 15).length], [10, 10, 7], '10問のうち7問が苦手札・重複なし');
  eq(R.pickHunt({ nos, cards: {}, n: 10, shuffle: same }).length, 10, '苦手札がなくても出題できる');
  eq(R.pickHunt({ nos, cards: { 1: play('xA') }, n: 5, shuffle: same }).filter((x) => x === 1).length, 1, '苦手札が1枚なら1回だけ');
  eq(new Set(R.pickHunt({ nos, cards, n: 20, shuffle: same })).size, 20, '20問は20枚すべて');
  const f = R.pickHunt({ nos, cards, n: 5, focus: 20, shuffle: same });
  eq([f[0], f.length, new Set(f).size], [20, 5, 5], '図鑑から選んだ札が最初に出る');
  eq(R.huntCounts(nos, { 1: play('xA'), 2: play('xA oB'), 3: play('xA oB oC oD'), 4: play('oA') }), { weak: 2, doing: 1, cleared: 1 }, '色ごとの数');
}

// ── 五色ボスバトル
const ids = COLORS.map((c) => c.id);
const win = (p, color, stage, result = 'win') => R.applyBossResult(p, { color, stage, result, at: 1, colorIds: ids });
const p0 = R.newBossProgress();
ok(ids.every((id) => R.stageState(p0, id, 1) === 'open' && R.stageState(p0, id, 2) === 'locked' && R.stageState(p0, id, 3) === 'locked'), 'どの色もステージ1だけ始められる');
ok(win(p0, 'ao', 1, 'lose') === p0 && win(p0, 'ao', 1, 'draw') === p0, '負け・引き分けでは進まない');
ok(win(p0, 'ao', 2) === p0 && win(p0, 'ao', 'final') === p0, 'まだ選べない段は記録されない');
const p1 = win(p0, 'ao', 1);
eq([1, 2, 3].map((s) => R.stageState(p1, 'ao', s)), ['clear', 'open', 'locked'], '勝つと次が開く');
eq(R.stageState(p1, 'ki', 2), 'locked', 'ほかの色には影響しない');
ok(win(p1, 'ao', 1) === p1, 'もう一度勝っても変わらない');
let p5 = p0;
for (const id of ids) { eq(R.finalState(p5, ids), 'locked', '5色そろうまで最終ボスは選べない'); for (const s of [1, 2, 3]) p5 = win(p5, id, s); }
eq([Object.keys(p5.crests).length, R.finalState(p5, ids)], [5, 'open'], '五色の紋章と最終ボスの解放');
ok(win(p5, 'ki', 'final', 'draw') === p5 && R.finalState(win(p5, 'ki', 'final'), ids) === 'clear', '最終ボスは勝ったときだけクリア');
eq(R.STAGES.map((s) => s.level), [2, 3, 4], '相手はレベル2・3・4');

// ── 図鑑
eq([R.zukanState(undefined), R.zukanState(0), R.zukanState(2), R.zukanState(3), R.zukanState(5), R.zukanState(undefined, play('xA'))], ['none', 'doing', 'doing', 'learned', 'learned', 'doing'], '習得の表示（★3つで覚えた）');
eq(new Set(COLORS.flatMap((c) => c.nos)).size, 100, '100首が重複なく五色に分かれる');
const got = (counts, g = {}) => R.newBadges(COLORS, counts, g).map((b) => b.id);
eq(got({ ao: 4 }), [], '4首では達成なし');
eq(got({ ao: 5 }), ['n5'], '5首');
eq(got({ ao: 20 }, { n5: 1 }), ['c-ao'], '1色20首・前の達成は重複しない');
eq(got(Object.fromEntries(ids.map((i) => [i, 20]))).length, 8, '100首ですべての達成');
// ── 歌の意味：100首そろい、漢字は4年生までの字で、すべてにふりがながある
eq(Object.keys(MEANINGS).length, 100, '意味は100首ぶん');
for (const p of POEMS) {
  const t = meaningOf(p.no) || '';
  const outside = t.replace(/\{[^|}]+\|[^}]+\}/g, '');
  const kanji = [...t.matchAll(/\{([^|}]+)\|([^}]+)\}/g)];
  ok(t.length > 20 && !/[一-鿿々]/.test(outside) && !/[{}|]/.test(outside), `${p.no}番の意味：ふりがなのない漢字や書きまちがいがない`);
  for (const [, base, yomi] of kanji) {
    ok([...base].every((c) => c === "々" || ALLOWED.has(c)), `${p.no}番「${base}」は4年生までの漢字`);
    ok(/^[ぁ-ゖー]+$/.test(yomi) && /^[一-鿿々]+$/.test(base), `${p.no}番「${base}」のふりがな`);
  }
}
ok(meaningHTML(1).includes('<ruby>秋<rt>あき</rt></ruby>') && !meaningHTML(1).includes('{'), 'ふりがなの表示');

// ── 保存：こわれた内容でも止まらない
for (const name of Object.keys(KEYS)) for (const bad of [{}, { cards: 1, best: [], cleared: 'x', got: null, final: 3, fresh: 5 }, { cards: { 1: null, 2: { seen: -1, hist: 'a', progress: 99 } }, best: { a: null }, cleared: { ao: 'x' } }]) {
  let r = null;
  try { r = NORMALIZE[name](bad); } catch (e) { console.log(e); }
  ok(r && JSON.stringify(NORMALIZE[name](r)) === JSON.stringify(r), `${name} の読みこみ`);
}
{ const c = { 5: play('xA oB') }; eq(NORMALIZE.weak({ cards: c }).cards, c, '札の記録は保存しても変わらない'); eq(NORMALIZE.boss(JSON.parse(JSON.stringify(p5))), p5, 'ボスの記録は保存しても変わらない'); }
ok(!Object.values(KEYS).includes('goshiki-hyakunin-v1'), 'もとのゲームの保存キーとぶつからない');

// ── 録音した読み上げ：タイミングが歌の文字とそろい、音声ファイルがある
{
  const { VOICE } = await import('../js/voice-timing.js');
  const { existsSync } = await import('node:fs');
  const speeds = Object.keys(VOICE).filter((k) => k !== 'ver');
  ok(speeds.length > 0, '録音した読み上げがある');
  for (const sp of speeds) {
    eq(Object.keys(VOICE[sp]).length, 100, `${sp}：100首ぶん`);
    for (const p of POEMS) {
      const v = VOICE[sp][p.no];
      if (!v) continue;
      const kus = [...p.kamiYomi, ...p.shimoYomi];
      const flat = v.t.flat();
      ok(v.t.length === 5 && v.t.every((row, i) => row.length === kus[i].length), `${sp} ${p.no}番：文字の数とタイミングの数が同じ`);
      ok(flat.every((x, i) => i === 0 || x > flat[i - 1]) && v.t[2].at(-1) < v.kamiEnd && v.kamiEnd < v.t[3][0] && flat.at(-1) < v.end, `${sp} ${p.no}番：タイミングが順に進む`);
      ok(existsSync(new URL(`../audio/${sp}/${String(p.no).padStart(3, '0')}.mp3`, import.meta.url)), `${sp} ${p.no}番の音声ファイル`);
    }
  }
}

console.log(fail ? `\n${fail} / ${n} 件 NG` : `\n追加機能 ${n}件 すべてOK`);
process.exit(fail ? 1 : 0);

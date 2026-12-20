// データと仕組みの検査。 node tests/check.mjs
import { POEMS, COLORS } from '../js/data.js';
import { kimarijiLengths, kimarijiText } from '../js/kimari.js';
import { TypingMatcher, spellingAlts } from '../js/romaji.js';
import { authorKana, easyKanaKus } from '../js/text.js';
import { RANKS, MAX_LEVEL, expFor, levelOf, rankOf, progress, poemExp, expFromOldRecords } from '../js/tylevel.js';
import { TITLES, pointsForResult, tierOf } from '../js/titles.js';

let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('NG:', msg); } };

// 100首そろっているか・句の数
ok(POEMS.length === 100, '100首ある');
POEMS.forEach((p, i) => {
  ok(p.no === i + 1, `番号順 ${p.no}`);
  for (const k of ['kami', 'kamiKana', 'kamiYomi']) ok(p[k].length === 3, `${p.no} ${k} は3句 (${p[k].join('/')})`);
  for (const k of ['shimo', 'shimoKana', 'shimoYomi']) ok(p[k].length === 2, `${p.no} ${k} は2句 (${p[k].join('/')})`);
  const yomi = [...p.kamiYomi, ...p.shimoYomi].join('');
  ok(/^[ぁ-ゖー]+$/.test(yomi), `${p.no} 読みはひらがなのみ`);
  ok(!/[ゐゑ]/.test(yomi), `${p.no} 読みに ゐゑ が残っていない`);
});

// 画面の漢字は小4までの配当漢字だけ
import { ALLOWED, easyKu } from '../js/kanji.js';
for (const p of POEMS) {
  [...p.kamiOrig, ...p.shimoOrig].forEach((k, i) => ok(easyKu(k, [...p.kamiKana, ...p.shimoKana][i]) !== null, `${p.no} 漢字とかなの突き合わせ ${k}`));
  for (const c of [...p.kami, ...p.shimo].join('')) if (/[\u4e00-\u9fff]/.test(c)) ok(ALLOWED.has(c), `${p.no} 配当外の漢字が残っている：${c}`);
}
ok(POEM_BY_NO_check(5) === 'もみぢふみ分け' && POEM_BY_NO_check(31, 3) === 'よしのの里に', 'ひらき方の例');
function POEM_BY_NO_check(no, i = 1) { return [...POEMS[no - 1].kami, ...POEMS[no - 1].shimo][i]; }

// 五色：各20首・重複なし・1〜100を全部カバー
const seen = new Set();
for (const c of COLORS) {
  ok(c.nos.length === 20, `${c.name} は20首`);
  c.nos.forEach((n) => { ok(!seen.has(n), `${n} が重複`); seen.add(n); });
}
ok(seen.size === 100, '五色で100首すべて');

// 決まり字（100首）が一般に知られるものと一致するか、いくつか確認
const all = kimarijiLengths(POEMS.map((p) => p.no));
const expect100 = { 87: 'む', 18: 'す', 22: 'ふ', 77: 'せ', 70: 'さ', 81: 'ほ', 57: 'め',
  31: 'あさぼらけあ', 64: 'あさぼらけう', 50: 'きみがためを', 15: 'きみがためは', 76: 'わたのはらこ', 11: 'わたのはらや',
  44: 'あふこ', 95: 'おほけ', 62: 'よを', 35: 'ひとは', 99: 'ひとも', 1: 'あきの', 79: 'あきか', 3: 'あし', 17: 'ちは' };
for (const [no, k] of Object.entries(expect100)) {
  ok(kimarijiText(+no, all.get(+no)) === k, `100首の決まり字 ${no}: ${kimarijiText(+no, all.get(+no))} (期待 ${k})`);
}
// 画面に出す決まり字（原典の書き方）だけを見ても、どの歌か1つに決まるか
for (const nos of [POEMS.map((p) => p.no), ...COLORS.map((c) => c.nos)]) {
  const m = kimarijiLengths(nos);
  for (const no of nos) {
    const hit = POEMS.filter((p) => nos.includes(p.no) && easyKanaKus(p).slice(0, 3).join('').startsWith(kimarijiText(no, m.get(no))));
    ok(hit.length === 1 && hit[0].no === no, `決まり字 ${kimarijiText(no, m.get(no))} が1首に決まる`);
  }
}
// 青札の中では「きみがため」は「きみ」で決まる
const ao = kimarijiLengths(COLORS[0].nos);
ok(kimarijiText(50, ao.get(50)) === 'きみ', `青札の 50 は きみ (${kimarijiText(50, ao.get(50))})`);
for (const c of COLORS) {
  const m = kimarijiLengths(c.nos);
  console.log(c.name, c.nos.map((n) => kimarijiText(n, m.get(n))).join(' '));
}

// タイピング：いろいろな打ち方を受け付けるか
function typeAll(kana, keys) {
  const m = new TypingMatcher(kana);
  for (const ch of keys) if (!m.input(ch)) return false;
  return m.done;
}
const cases = [
  ['しんぶん', 'sinbunn'], ['しんぶん', 'shinnbunn'], ['きょう', 'kyou'], ['きょう', 'kixyou'],
  ['ちょう', 'tyou'], ['ちょう', 'chou'], ['かっぱ', 'kappa'], ['かっぱ', 'kaxtupa'], ['つ', 'tsu'],
  ['をとめ', 'otome'], ['をとめ', 'wotome'], ['こんや', 'konnya'], ['ふじ', 'fuzi'], ['ふじ', 'huji'],
  ['あんな', 'annna'], ['いでそよひとを', 'idesoyohitowo'], ['ぢ', 'di'], ['じゃ', 'ja'], ['じゃ', 'zya'],
];
for (const [k, r] of cases) ok(typeAll(k, r), `タイピング ${k} ← ${r}`);
ok(!typeAll('こんや', 'konya'), 'こんや を konya で打つと「こにゃ」になるので不可');
ok(!typeAll('あんな', 'anna'), 'あんな を anna では足りない');
{ const m = new TypingMatcher('か'); ok(!m.input('x') && !m.done, '間違いキーは拒否'); }
// 版番号：全ファイルで1種類だけ（新旧のファイルが混ざるのを防ぐ。tools/bump.mjs）
{
  const { readFileSync, readdirSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const src = [read('index.html'), ...readdirSync(new URL('../js/', import.meta.url)).map((f) => read(`js/${f}`))].join('\n');
  const refs = [...src.matchAll(/(?:from '\.\/|(?:src|href)="(?:\.\/)?(?:js|css)\/)[\w-]+\.(?:js|css)(\?v=\d+)?/g)].map((m) => m[1]);
  ok(refs.length > 20 && refs.every((v) => v && v === refs[0]), '版番号がそろっていない（node tools/bump.mjs を実行）');
}

// タイピングのレベル
ok(levelOf(0) === 1 && levelOf(19) === 1 && levelOf(20) === 2 && levelOf(50) === 3, 'レベルの境目');
for (let lv = 1; lv <= MAX_LEVEL; lv++) ok(levelOf(expFor(lv)) === lv && (lv === 1 || levelOf(expFor(lv) - 1) === lv - 1), `Lv${lv} の境目`);
ok(levelOf(1e9) === MAX_LEVEL && progress(1e9).pct === 100, '最高レベルで止まる');
ok(RANKS.every((r) => rankOf(r.lv) === r) && rankOf(MAX_LEVEL) === RANKS.at(-1), '段位の境目');
ok(poemExp({ keys: 60, miss: 99, sec: 600 }).total === 10, 'ゆっくり・ミス多めでも必ず10もらえる');
ok(poemExp({ keys: 60, miss: 0, sec: 9 }).total === 25, '速くてミスなしなら25');
ok(expFromOldRecords({ 'ao-5': {}, 'all-20': {} }) === 250 && expFromOldRecords(undefined) === 0, '前からの記録の引きつぎ');

// 児童のデバッグで見つかった不具合（2026-12-20）
ok(!typeAll('ねん', 'nen'), '最後の「ん」は nn まで待つ（2つ目の n を次の歌のミスにしない）');
{ const m = new TypingMatcher('かさ'); const r = [...'kskasa'].map((c) => m.input(c)); ok(r.filter((x) => !x).length === 1 && m.done, 'ミスのあと頭から打ち直せる'); }
for (const p of POEMS) { // 原典どおり・読みのとおり・ゐゑのまま、どの打ち方でも全部の歌が打ち切れる
  const yomi = [...p.kamiYomi, ...p.shimoYomi];
  const orig = [...p.kamiKana, ...p.shimoKana];
  const kus = easyKanaKus(p);
  const make = () => new TypingMatcher(kus.join(''), spellingAlts(kus, yomi, orig));
  ok(!/[ゐゑ]/.test(kus.join('')) && kus.every((k, i) => [...k].every((ch, n) => ch === orig[i][n] || 'ゐゑ'.includes(orig[i][n]))), `${p.no} 画面の字は原典どおり（ゐ・ゑ以外）`);
  const ways = { ガイド: make().guide(), 読み: new TypingMatcher(yomi.join('')).guide(), 札の字: new TypingMatcher(orig.join('')).guide() };
  ok(ways.ガイド === new TypingMatcher(kus.join('')).guide(), `${p.no} ガイドは画面の字のとおり`);
  for (const [name, keys] of Object.entries(ways)) {
    const m = make();
    const bad = [...keys].findIndex((ch) => !m.input(ch));
    ok(bad < 0 && m.done, `${p.no} を${name}で打てる（${keys} の ${bad} 文字目）`);
  }
  ok(/^[ぁ-ゖ]+$/.test(authorKana(p) || ''), `${p.no} 作者の読み`);
}

// 全100首が「表示どおりのローマ字ガイド」で打ち切れるか
for (const p of POEMS) {
  const kana = [...p.kamiYomi, ...p.shimoYomi].join('');
  const m = new TypingMatcher(kana);
  const guide = m.guide();
  ok(typeAll(kana, guide), `${p.no} をガイドどおり打てる (${guide})`);
}

// 称号
ok(TITLES.length === 20, '称号20段階');
ok(tierOf(0) === 0 && tierOf(TITLES[19].need) === 19, 'tierOf');
// 15段（index14）以上で、レベル1・2はほとんど点が入らない
const low = pointsForResult({ level: 2, my: 15, cpu: 5, tier: 14 });
const high = pointsForResult({ level: 4, my: 15, cpu: 5, tier: 14 });
ok(low.points < 10 && high.points > 500, `15段以上の点 L2=${low.points} L4=${high.points}`);
console.log('L1..L4 15-5 勝ち:', [1, 2, 3, 4].map((level) => pointsForResult({ level, my: 15, cpu: 5, tier: 0 }).points).join(' / '));

console.log(fail ? `\n${fail} 件 NG` : '\nすべてOK');
process.exit(fail ? 1 : 0);

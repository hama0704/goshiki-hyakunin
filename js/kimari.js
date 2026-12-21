// 決まり字の計算。
//
// 決まり字は「札の組み合わせ」で変わる。五色百人一首では同じ色の20枚の中で決まるので、
// 100首の決まり字（例：きみがためお）より短くなることが多い（青札では「きみ」）。
// そのため固定値を持たず、その場にある札の集合から毎回計算する。
//
// 比較は「耳で聞いた音」で行う。を→お、「おう」→「おお」（あふことの＝おーことの）を同じ音とみなす。
// 画面に出すときは、原典の書き方にする（あわじ→あはぢ）。文字数は音と同じ。

import { POEM_BY_NO } from './data.js?v=202612211248';
import { easyKanaKus } from './text.js?v=202612211248';

export const kamiYomiFlat = (p) => p.kamiYomi.join('');

function soundKey(yomi) {
  return yomi.replace(/を/g, 'お').replace(/おう/g, 'おお');
}

/** nos の中で、各首が何文字目で決まるか（上の句の読みの文字数）を返す。Map<no, length> */
export function kimarijiLengths(nos) {
  const keys = nos.map((no) => [no, soundKey(kamiYomiFlat(POEM_BY_NO.get(no)))]);
  const result = new Map();
  for (const [no, key] of keys) {
    let len = 1;
    for (const [other, okey] of keys) {
      if (other === no) continue;
      let common = 0;
      while (common < key.length && key[common] === okey[common]) common++;
      len = Math.max(len, common + 1);
    }
    result.set(no, Math.min(len, key.length));
  }
  return result;
}

/** 上の句の、画面に出すかな（原典の書き方） */
export const kamiKanaFlat = (p) => easyKanaKus(p).slice(0, 3).join('');

/** 決まり字の文字列（原典の書き方） */
export function kimarijiText(no, len) {
  return kamiKanaFlat(POEM_BY_NO.get(no)).slice(0, len);
}

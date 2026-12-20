// ひらがな → ローマ字入力の判定。
//
// 「し」は si / shi / ci、「ん」は nn / xn（次が子音なら n 1つでも可。歌の最後は nn）のように、
// 1つのかなに複数の打ち方を認める。小さい「っ」は次の子音を重ねる打ち方と xtu の両方を認める。
// 画面のガイドは「いちばん一般的な打ち方」を出すが、ほかの打ち方で打っても正解になる。

const T = {
  あ: 'a', い: 'i', う: 'u wu', え: 'e', お: 'o',
  か: 'ka ca', き: 'ki', く: 'ku cu qu', け: 'ke', こ: 'ko co',
  さ: 'sa', し: 'si shi ci', す: 'su', せ: 'se ce', そ: 'so',
  た: 'ta', ち: 'ti chi', つ: 'tu tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'hu fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo o', ゐ: 'wi', ゑ: 'we',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'zi ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'di', づ: 'du', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'xa la', ぃ: 'xi li', ぅ: 'xu lu', ぇ: 'xe le', ぉ: 'xo lo',
  ゃ: 'xya lya', ゅ: 'xyu lyu', ょ: 'xyo lyo', っ: 'xtu ltu xtsu ltsu', ゎ: 'xwa lwa',
  ー: '-',
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  しゃ: 'sya sha', しゅ: 'syu shu', しょ: 'syo sho', しぇ: 'sye she',
  じゃ: 'zya ja jya', じゅ: 'zyu ju jyu', じょ: 'zyo jo jyo', じぇ: 'zye je',
  ちゃ: 'tya cha cya', ちゅ: 'tyu chu cyu', ちょ: 'tyo cho cyo', ちぇ: 'tye che',
  ぢゃ: 'dya', ぢゅ: 'dyu', ぢょ: 'dyo',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo', ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo', ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo', りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo', てぃ: 'thi', でぃ: 'dhi',
};
const TABLE = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.split(' ')]));

/**
 * 画面の字とは別の書き方で打っても正解にするための表。
 *   例）画面は原典どおり「わがころもでは」。「は」は ha のほか、読みのとおり wa と打ってもよい。
 * baseKus：画面に出す句、others：別の書き方の句（いくつでも。句の並びは同じ）
 * 返り値 Map<位置, [かな1字 または { r, len }]>
 */
export function spellingAlts(baseKus, ...others) {
  const alts = new Map();
  const add = (pos, x) => alts.set(pos, [...(alts.get(pos) || []), x]);
  let at = 0;
  baseKus.forEach((base, k) => {
    for (const kus of others) {
      let other = kus[k];
      // けふ＝きょう、てふ＝ちょう は字数が変わるので、まとめて1つの打ち方にする
      if (other.length !== base.length) {
        for (const [old, now, small] of [['けふ', 'きょう', 'きょ'], ['てふ', 'ちょう', 'ちょ']]) {
          const p = base.indexOf(old);
          if (p < 0 || !other.includes(now)) continue;
          for (const r of TABLE[small]) add(at + p, { r: `${r}u`, len: old.length });
          other = other.replace(now, old);
        }
      }
      [...base].forEach((c, n) => { if (other[n] && other[n] !== c) add(at + n, other[n]); });
    }
    at += base.length;
  });
  return alts;
}

const SMALL = 'ぁぃぅぇぉゃゅょゎ';

export class TypingMatcher {
  constructor(kana, alts = new Map()) {
    this.s = kana;
    this.alts = alts;      // 別の書き方での打ち方（spellingAlts）
    this.slipped = false;  // 直前がミスだったか
    this.pos = 0;          // 打ち終わったかなの位置
    this.buf = '';         // 打ちかけのローマ字
    this.typed = '';       // 確定したローマ字
    this.cache = new Map();
  }

  get done() { return this.pos >= this.s.length; }

  /** 位置 i で打てる「ローマ字 → 進むかなの数」の候補（先頭が推奨の打ち方） */
  options(i) {
    if (this.cache.has(i)) return this.cache.get(i);
    const s = this.s;
    const c = s[i];
    const out = [];
    if (c === undefined) return out;
    if (SMALL.includes(s[i + 1]) && TABLE[c + s[i + 1]]) {
      for (const r of TABLE[c + s[i + 1]]) out.push({ r, len: 2 });
    }
    if (c === 'っ') {
      for (const o of this.options(i + 1)) {
        if (/^[bcdfghjklmpqrstvwxyz]/.test(o.r)) out.push({ r: o.r[0] + o.r, len: 1 + o.len });
      }
      for (const r of TABLE['っ']) out.push({ r, len: 1 });
    } else {
      out.push(...this.single(c, i));
    }
    for (const a of this.alts.get(i) || []) out.push(...(typeof a === 'string' ? this.single(a, i) : [a]));
    this.cache.set(i, out);
    return out;
  }

  /** かな1字 c が位置 i にあるときの打ち方 */
  single(c, i) {
    if (c !== 'ん') return (TABLE[c] || [c]).map((r) => ({ r, len: 1 }));
    const next = this.options(i + 1);
    // 歌の最後の「ん」は必ず nn。n 1つで終わりにすると、nn と打った2つ目が次の歌のミスになる
    const canSingle = next.length > 0 && next.every((o) => !/^[aiueoyn']/.test(o.r));
    return [...(canSingle ? ['n'] : []), 'nn', 'xn'].map((r) => ({ r, len: 1 }));
  }

  /** 1キー入力。受け付けたら true、ミスなら false */
  input(ch) {
    if (this.done) return true;
    ch = ch.toLowerCase();
    const opts = this.options(this.pos);
    const nb = this.buf + ch;
    const matches = opts.filter((o) => o.r.startsWith(nb));
    if (matches.length) {
      this.slipped = false;
      const exact = matches.find((o) => o.r === nb);
      const longer = matches.some((o) => o.r.length > nb.length);
      if (exact && !longer) this.commit(exact);
      else this.buf = nb;
      return true;
    }
    const exact = this.buf && opts.find((o) => o.r === this.buf);
    if (exact) {
      // 「ん」を n 1つで打って次の文字へ進んだ場合など。次のキーがミスでも n の確定は正しい
      this.commit(exact);
      return this.input(ch);
    }
    // 打ちかけをやめて、この字を頭から打ち直した場合（k → s(ミス) → ka、c → ka など）は正解にする
    if (this.buf && (this.slipped || this.buf !== ch) && opts.some((o) => o.r.startsWith(ch))) {
      this.buf = '';
      return this.input(ch);
    }
    this.slipped = true;
    return false;
  }

  commit(o) {
    this.typed += o.r;
    this.pos += o.len;
    this.buf = '';
  }

  /** 位置 from から最後までの推奨ローマ字 */
  guide(from = 0) {
    let i = from;
    let out = '';
    while (i < this.s.length) {
      const o = this.options(i)[0];
      out += o.r;
      i += o.len;
    }
    return out;
  }

  /** 画面表示用：いま打っている単位の残り＋その先 */
  restGuide() {
    if (this.done) return '';
    const opts = this.options(this.pos);
    const cur = opts.find((o) => o.r.startsWith(this.buf)) || opts[0];
    return cur.r.slice(this.buf.length) + this.guide(this.pos + cur.len);
  }
}

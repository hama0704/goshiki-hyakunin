// 小学校4年生までに習う漢字（学年別漢字配当表・2020年度実施）だけを漢字のまま残し、
// それ以外はひらがな（歴史的かなづかい）にひらく。
//
// 方法：漢字かなまじりの句と、かなの句を突き合わせて、漢字のかたまりごとの読みを求める。
//   例）「苫をあらみ」と「とまをあらみ」→ 苫＝とま。苫は配当外なので「とまをあらみ」
// 配当外の漢字をふくむ「漢字のかたまり」は、かたまりごとひらく（白妙→しろたへ）。
// 一部だけ漢字が残る交ぜ書き（白たへ）は読みにくいため。

const G1 = '一右雨円王音下火花貝学気九休玉金空月犬見五口校左三山子四糸字耳七車手十出女小上森人水正生青夕石赤千川先早草足村大男竹中虫町天田土二日入年白八百文木本名目立力林六';
const G2 = '引羽雲園遠何科夏家歌画回会海絵外角楽活間丸岩顔汽記帰弓牛魚京強教近兄形計元言原戸古午後語工公広交光考行高黄合谷国黒今才細作算止市矢姉思紙寺自時室社弱首秋週春書少場色食心新親図数西声星晴切雪船線前組走多太体台地池知茶昼長鳥朝直通弟店点電刀冬当東答頭同道読内南肉馬売買麦半番父風分聞米歩母方北毎妹万明鳴毛門夜野友用曜来里理話';
const G3 = '悪安暗医委意育員院飲運泳駅央横屋温化荷界開階寒感漢館岸起期客究急級宮球去橋業曲局銀区苦具君係軽血決研県庫湖向幸港号根祭皿仕死使始指歯詩次事持式実写者主守取酒受州拾終習集住重宿所暑助昭消商章勝乗植申身神真深進世整昔全相送想息速族他打対待代第題炭短談着注柱丁帳調追定庭笛鉄転都度投豆島湯登等動童農波配倍箱畑発反坂板皮悲美鼻筆氷表秒病品負部服福物平返勉放味命面問役薬由油有遊予羊洋葉陽様落流旅両緑礼列練路和';
const G4 = '愛案以衣位茨印英栄媛塩岡億加果貨課芽賀改械害街各覚潟完官管関観願岐希季旗器機議求泣給挙漁共協鏡競極熊訓軍郡群径景芸欠結建健験固功好香候康佐差菜最埼材崎昨札刷察参産散残氏司試児治滋辞鹿失借種周祝順初松笑唱焼照城縄臣信井成省清静席積折節説浅戦選然争倉巣束側続卒孫帯隊達単置仲沖兆低底的典伝徒努灯働特徳栃奈梨熱念敗梅博阪飯飛必票標不夫付府阜富副兵別辺変便包法望牧末満未民無約勇要養浴利陸良料量輪類令冷例連老労録';

export const ALLOWED = new Set([...G1, ...G2, ...G3, ...G4]);

const isKanji = (c) => /[一-鿿々]/.test(c);
/**
 * 漢字のかたまりそれぞれの読みを求める。かなの部分を目印に、ありうる分け方をすべて試し、
 * 「漢字1字あたり1.7文字くらい」に最も近い分け方を選ぶ。
 * （「吉野の里」＝よしののさと を「よし／のさと」ではなく「よしの／さと」と分けるため）
 */
function align(rs, kana) {
  let best = null;
  let bestScore = Infinity;
  const pick = [];
  (function go(ri, pos, score) {
    if (score >= bestScore) return;
    if (ri === rs.length) {
      if (pos === kana.length) { best = [...pick]; bestScore = score; }
      return;
    }
    const r = rs[ri];
    if (!r.k) {
      if (kana.startsWith(r.s, pos)) go(ri + 1, pos + r.s.length, score);
      return;
    }
    const n = [...r.s].length;
    for (let len = n; pos + len <= kana.length && len <= n * 5; len++) {
      pick.push(kana.slice(pos, pos + len));
      go(ri + 1, pos + len, score + (len - 1.7 * n) ** 2);
      pick.pop();
    }
  })(0, 0, 0);
  return best;
}

/** 句を「漢字のかたまり」と「かなのかたまり」に分ける */
function runs(text) {
  const out = [];
  for (const c of text) {
    const k = isKanji(c);
    if (out.length && out[out.length - 1].k === k) out[out.length - 1].s += c;
    else out.push({ k, s: c });
  }
  return out;
}

/** 配当外の漢字をひらいた句を返す。突き合わせに失敗したら null */
export function easyKu(kanjiKu, kanaKu) {
  const rs = runs(kanjiKu);
  if (!rs.some((r) => r.k && [...r.s].some((c) => !ALLOWED.has(c) && c !== '々'))
      && !rs.some((r) => r.k && /^々/.test(r.s))) {
    return kanjiKu; // ひらく漢字がない
  }
  const readings = align(rs, kanaKu);
  if (!readings) return null;
  let g = 0;
  return rs.map((r) => {
    if (!r.k) return r.s;
    const reading = readings[g++];
    // 々 は前の字をくり返す記号なので、前の字と同じ扱い
    const ok = [...r.s].every((c, i, a) => (c === '々' ? ALLOWED.has(a[i - 1]) : ALLOWED.has(c)));
    return ok ? r.s : reading;
  }).join('');
}

// 読み手。短歌の「5・7・5・7・7」のリズムを保って読む。
//
// ■ リズムの考え方（七五調の「8拍」）
//   日本語の5音・7音の句は、どちらも「8拍」の器に入れて読むと心地よく聞こえる。
//     5音の句：5拍うたって 3拍休む（そのうち1拍は語尾をのばす：あきのたのー）
//     7音の句：7拍うたって 1拍休む
//   句の頭が一定の間隔（8拍ごと）でそろうので、どの歌も同じ拍子で流れる。
//   上の句と下の句のあいだは4拍の間をとる。下の句の終わりは語尾をのばして余韻を残す。
//   字余り（例：うちいでてみれば＝8音）はその分だけ器を広げる。
//
// ■ 音声と文字をそろえる方法
//   speechSynthesis は1文字ごとのタイミングを教えてくれない。そこで
//   1) 端末の声が「1拍にどれくらいかかるか」を実測し（最初に無音で1回測る＋読むたびに更新）
//   2) 句ごとに読む速さ（rate）を調整して、句がちょうど決まった拍数で読み終わるようにし
//   3) 声が出はじめた瞬間（onstart）を合図に、同じ拍の間隔で文字を1つずつ出す。
//   音声OFFでも同じ拍の時計で文字が進むので、リズムも「どこまで読んだか」も目で分かる。
//   CPUが「いつ取るか」もこの進み具合（読んだ文字数）を基準にしている。

const BEAT = { slow: 330, normal: 270, fast: 215 };  // 1拍のミリ秒
const SMALL = 'ゃゅょぁぃぅぇぉゎ';
export const moraOf = (s) => [...s].filter((c) => !SMALL.includes(c)).length;

let jaVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices().filter((v) => /^ja/i.test(v.lang));
  const prefer = ['Kyoko', 'O-Ren', 'Google 日本語', 'Nanami', 'Haruka', 'Ayumi', 'Sayaka'];
  jaVoice = prefer.map((p) => voices.find((v) => v.name.includes(p))).find(Boolean) || voices[0] || null;
  natural = null; // 声が変わったら測り直す
}
// その端末の声が、rate=1 で1拍（1モーラ）を読むのにかかるミリ秒。null は未計測
let natural = null;

if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

export const speechAvailable = () => 'speechSynthesis' in window;

/** iPhone/iPad はボタンを押した瞬間に一度話させないと音が出ないため、開始ボタンで呼ぶ */
export function unlockSpeech() {
  if (!speechAvailable()) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  } catch { /* 音声が使えなくても文字は出る */ }
}

/** 話しはじめ（started）と話し終わり（ended：話していた時間ms）を別々に知らせる */
function speak(text, rate, volume = 1) {
  let onStart;
  const started = new Promise((r) => { onStart = r; });
  const ended = new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    if (jaVoice) u.voice = jaVoice;
    u.rate = rate;
    u.volume = volume;
    let t0 = 0;
    u.onstart = () => { t0 = performance.now(); onStart(); };
    u.onend = () => { onStart(); resolve(t0 ? performance.now() - t0 : null); };
    u.onerror = () => { onStart(); resolve(null); };
    speechSynthesis.speak(u);
  });
  return { started, ended };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 声の速さを無音で1回測る（最初の1回だけ。約1〜2秒） */
async function calibrate() {
  if (natural || !speechAvailable()) return;
  const sample = 'あきのたのかりほのいおの';
  const { ended } = speak(sample, 1, 0);
  const dur = await Promise.race([ended, sleep(4000).then(() => null)]);
  natural = dur ? clamp(dur / moraOf(sample), 70, 260) : 140;
}

function learn(dur, rate, mora) {
  if (!dur) return;
  const n = clamp((dur * rate) / mora, 70, 260);
  natural = natural ? natural * 0.5 + n * 0.5 : n;
}

export function stopSpeech() {
  if (speechAvailable()) speechSynthesis.cancel();
}

export class Reader {
  constructor({ speed = 'normal', voice = true, onProgress }) {
    this.speed = speed;
    this.voice = voice && speechAvailable();
    this.onProgress = onProgress;
    this.token = 0;
  }

  stop() {
    this.token++;
    stopSpeech();
  }

  /**
   * 1首（または上の句だけ）を読む。文字が進むたびに onProgress({ seg, inSeg, count }) を呼ぶ。
   *   seg：何句目（0〜4。0〜2が上の句）、inSeg：その句の何文字目まで、count：通算の文字数
   * 読み終えたら true、途中で止められたら false を返す。
   */
  async read(poem, { startDelay = 700, kamiOnly = false } = {}) {
    const my = ++this.token;
    const alive = () => my === this.token;
    const segs = kamiOnly ? [...poem.kamiYomi] : [...poem.kamiYomi, ...poem.shimoYomi];
    const beat = BEAT[this.speed] || BEAT.normal;
    const voice = this.voice;
    let count = 0;

    const t = performance.now();
    if (voice) { stopSpeech(); await calibrate(); }
    await sleep(startDelay - (performance.now() - t));

    for (let s = 0; s < segs.length; s++) {
      if (!alive()) return false;
      const text = segs[s];
      const nominal = s === 0 || s === 2 ? 5 : 7;
      const mora = moraOf(text);
      const last = s === segs.length - 1;
      // 語尾をのばす：5音の句（休みの拍を使う）と、上の句・下の句の終わり
      const stretch = nominal === 5 || s === 2 || last;
      const sung = mora + (stretch ? 1 : 0);           // 声を出す拍数
      const slot = Math.max(8, sung + 1);              // 8拍の器（字余りは広げる）

      // 声：決まった拍数でちょうど読み終わる速さにする
      let speech = null;
      let rate = 1;
      if (voice) {
        rate = clamp((natural || 140) / beat, 0.45, 1.6);
        speech = speak(text + (stretch ? 'ー' : ''), rate);
        await Promise.race([speech.started, sleep(700)]);
        if (!alive()) return false;
      }

      // 文字：声が出はじめた瞬間から、1拍ずつの間隔で出す（小さい「ゃ」などは前の字とまとめて）
      const t0 = performance.now();
      const per = (mora * beat) / text.length;
      for (let i = 1; i <= text.length; i++) {
        await sleep(t0 + (i - 1) * per - performance.now());
        if (!alive()) return false;
        count++;
        this.onProgress?.({ seg: s, inSeg: i, count });
      }

      if (speech) {
        const dur = await Promise.race([speech.ended, sleep(sung * beat * 2 + 1500).then(() => null)]);
        if (!alive()) return false;
        learn(dur, rate, sung);
      }
      // 次の句は、この句の頭から「器の拍数」たったところで始める（拍子をそろえる）
      const gap = s === 2 ? 4 : 0;                    // 上の句と下の句のあいだ
      await sleep(t0 + (slot + gap) * beat - performance.now());
      if (!alive()) return false;
    }
    return alive();
  }
}

/** 一覧やクイズの「▶聞く」用。同じリズムで1首（または上の句）を読む */
let listener = null;
export function readAloud(poem, { speed = 'normal', kamiOnly = false } = {}) {
  if (!speechAvailable()) return;
  listener?.stop();
  listener = new Reader({ speed, voice: true });
  listener.read(poem, { startDelay: 150, kamiOnly });
}

export function stopReadAloud() {
  listener?.stop();
  listener = null;
}

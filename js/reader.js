// 読み手。競技かるたの読み方に近づけて、句ごとに流れるように読む。
//
// ■ 読み方（競技かるたで一般に行われている読み方をもとにしている）
//   ・同じ速さで、句の終わりの音を少しのばしながら、句と句のあいだはひと息だけで続けて読む
//     （以前の「8拍の器」で句のあとに長く休む読み方は、わらべうたのように聞こえるのでやめた）
//   ・上の句の終わりの音は長くのばし（余韻）、少し間をおいて下の句へ
//   ・下の句の終わりの音は、さらに長くのばして余韻を残す
//   ・声は少し低め・落ち着いた調子にする（声の高さの細かい上げ下げは、端末の声にまかせるしかない）
//
// ■ 録音した読み上げ（VOICEVOX:九州そら）
//   audio/<速さ>/<番号>.mp3 に、かるたの読み方（音程をそろえ、句の終わりをのばす）で作った音声がある
//   （作り方は tools/make-voices.mjs）。文字を出すタイミングは js/voice-timing.js に1文字ずつ入っている。
//   音声ONのときはこれを鳴らし、読みこめないときだけ下の「端末の声」に切りかえる。
//
// ■ 音声と文字をそろえる方法（端末の声のとき）
//   speechSynthesis は1文字ごとのタイミングを教えてくれない。そこで
//   1) 端末の声が「1拍にどれくらいかかるか」を実測し（最初に無音で1回測る＋読むたびに更新）
//   2) 句ごとに読む速さ（rate）を調整して、句がちょうど決まった拍数で読み終わるようにし
//   3) 声が出はじめた瞬間（onstart）を合図に、同じ拍の間隔で文字を1つずつ出す。
//   音声OFFでも同じ拍の時計で文字が進むので、リズムも「どこまで読んだか」も目で分かる。
//   CPUが「いつ取るか」もこの進み具合（読んだ文字数）を基準にしている。

const BEAT = { slow: 330, normal: 270, fast: 215 };  // 1拍（1音）のミリ秒
const PITCH = 0.9;                                     // 声の高さ（1が端末のふつう）
const HOLD = { ku: 1, kami: 3, last: 5 };              // 句の終わりの音をのばす拍数：ふつうの句・上の句の終わり・最後
const BREATH = 0.5;                                    // 句と句のあいだの息つぎ（拍）
const MA = 1000;                                       // 上の句と下の句のあいだの間（ミリ秒）
const SMALL = 'ゃゅょぁぃぅぇぉゎ';

// ── 録音した読み上げ ─────────────────────────────
let actx = null;
function audioCtx() {
  if (!actx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { actx = new C(); } catch { return null; }
  }
  return actx;
}
let timing = null;
const loadTiming = () => (timing ||= import('./voice-timing.js?v=202612211248').then((m) => m.VOICE).catch(() => null));
const bytesCache = new Map(); // "速さ/番号" → Promise<ArrayBuffer|null>（mp3のまま持つ。1首 100KB ほど）
function clipBytes(no, speed, ver) {
  const key = `${speed}/${no}`;
  if (!bytesCache.has(key)) {
    const url = `audio/${speed}/${String(no).padStart(3, '0')}.mp3?v=${ver}`;
    bytesCache.set(key, fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
  }
  return bytesCache.get(key);
}
const decode = (ctx, bytes) => new Promise((res) => {
  try { ctx.decodeAudioData(bytes.slice(0), res, () => res(null)); } catch { res(null); }
});

/** 対戦などで、これから読む歌の音声を先に読みこんでおく */
export async function preloadVoices(nos, speed = 'normal') {
  const t = await loadTiming();
  if (!t?.[speed]) return;
  for (const no of nos) clipBytes(no, speed, t.ver);
}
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
  const ctx = audioCtx();
  if (ctx) {
    try {
      ctx.resume?.();
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
    } catch { /* 音が出なくても文字は出る */ }
  }
  loadTiming();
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
    u.pitch = volume ? PITCH : 1;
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
    this.voice = voice && (speechAvailable() || Boolean(window.AudioContext || window.webkitAudioContext));
    this.onProgress = onProgress;
    this.token = 0;
  }

  stop() {
    this.token++;
    stopSpeech();
    try { this.src?.stop(); } catch { /* もう止まっている */ }
    this.src = null;
  }

  /**
   * 録音した音声で読む。使えないとき（読みこめない・音が出せない）は null を返し、端末の声に切りかえる。
   */
  async readClip(poem, { startDelay, kamiOnly }, alive) {
    const t0 = performance.now();
    const ctx = audioCtx();
    const all = await loadTiming();
    const tm = all?.[this.speed]?.[poem.no];
    if (!ctx || !tm) return null;
    const bytes = await clipBytes(poem.no, this.speed, all.ver);
    if (!alive()) return false;
    const buf = bytes && await decode(ctx, bytes);
    if (!alive()) return false;
    if (!buf) return null;
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* 下で判定 */ } }
    if (ctx.state !== 'running') return null;
    await sleep(startDelay - (performance.now() - t0));
    if (!alive()) return false;

    const end = Math.min(buf.duration, kamiOnly ? tm.kamiEnd : tm.end);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const lead = 0.05;
    src.start(ctx.currentTime + lead, 0, end);
    this.src = src;
    const p0 = performance.now() + lead * 1000;

    let count = 0;
    const segs = kamiOnly ? tm.t.slice(0, 3) : tm.t;
    for (let s = 0; s < segs.length; s++) {
      for (let i = 0; i < segs[s].length; i++) {
        await sleep(p0 + segs[s][i] * 1000 - performance.now());
        if (!alive()) return false;
        count++;
        this.onProgress?.({ seg: s, inSeg: i + 1, count });
      }
    }
    await sleep(p0 + end * 1000 - performance.now());
    if (this.src === src) this.src = null;
    return alive();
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
    const voice = this.voice && speechAvailable(); // 端末の声を使うか（録音が使えないとき）
    let count = 0;

    if (this.voice) {
      const done = await this.readClip(poem, { startDelay, kamiOnly }, alive);
      if (done !== null) return done;
      if (!alive()) return false;
    }

    const t = performance.now();
    if (voice) { stopSpeech(); await calibrate(); }
    await sleep(startDelay - (performance.now() - t));

    for (let s = 0; s < segs.length; s++) {
      if (!alive()) return false;
      const text = segs[s];
      const mora = moraOf(text);
      const last = s === segs.length - 1;
      const kamiEnd = s === 2 && !last;
      const hold = last ? HOLD.last : kamiEnd ? HOLD.kami : HOLD.ku; // 句の終わりをのばす拍数
      const sung = mora + hold;                                       // 声を出す拍数

      // 声：決まった拍数でちょうど読み終わる速さにする（のばす分は「ー」で伸ばす）
      let speech = null;
      let rate = 1;
      if (voice) {
        rate = clamp((natural || 140) / beat, 0.45, 1.6);
        speech = speak(text + 'ー'.repeat(hold), rate);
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

      // 句の終わり：声が終わるのを待ち（声なしなら同じ拍数だけ待つ）、息つぎ・間をおいて次の句へ
      if (speech) {
        const dur = await Promise.race([speech.ended, sleep(sung * beat * 2 + 1500).then(() => null)]);
        if (!alive()) return false;
        learn(dur, rate, sung);
      }
      if (last) break;
      const end = Math.max(t0 + sung * beat, performance.now());
      await sleep(end + (kamiEnd ? MA : BREATH * beat) - performance.now());
      if (!alive()) return false;
    }
    return alive();
  }
}

/** 一覧やクイズの「▶聞く」用。同じリズムで1首（または上の句）を読む */
let listener = null;
export function readAloud(poem, { speed = 'normal', kamiOnly = false } = {}) {
  if (!speechAvailable() && !audioCtx()) return;
  listener?.stop();
  listener = new Reader({ speed, voice: true });
  listener.read(poem, { startDelay: 150, kamiOnly });
}

export function stopReadAloud() {
  listener?.stop();
  listener = null;
}

// 読み手。1首を「句ごと」に音声で読み、同時に1文字ずつ進み具合を知らせる。
//
// 音声（speechSynthesis）は文字単位の正確なタイミングが取れないため、
// 画面の文字送りは時計で進め、句の切れ目で音声の終わりを待って合わせ直す。
// 実際の音声の速さを句ごとに測り、次の句の文字送りの速さに反映する（ずれが積み重ならない）。
// 音声OFFでも同じ時計で進むので、どこまで読んだかは画面で分かる。
// CPUが「いつ取るか」もこの進み具合（読んだ文字数）を基準にしている。

const SPEED = {
  slow:   { ms: 300, rate: 0.75 },
  normal: { ms: 235, rate: 0.9 },
  fast:   { ms: 175, rate: 1.15 },
};

let jaVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices().filter((v) => /^ja/i.test(v.lang));
  const prefer = ['Kyoko', 'O-Ren', 'Google 日本語', 'Nanami', 'Haruka', 'Ayumi', 'Sayaka'];
  jaVoice = prefer.map((p) => voices.find((v) => v.name.includes(p))).find(Boolean) || voices[0] || null;
}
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

function speak(text, rate) {
  return new Promise((resolve) => {
    if (!speechAvailable()) return resolve(null);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    if (jaVoice) u.voice = jaVoice;
    u.rate = rate;
    const t0 = performance.now();
    u.onend = () => resolve(performance.now() - t0);
    u.onerror = () => resolve(null);
    speechSynthesis.speak(u);
  });
}

export function speakOnce(text, speed = 'normal') {
  if (!speechAvailable()) return;
  speechSynthesis.cancel();
  speak(text, SPEED[speed].rate);
}

export function stopSpeech() {
  if (speechAvailable()) speechSynthesis.cancel();
}

export class Reader {
  constructor({ speed = 'normal', voice = true, onProgress }) {
    this.speed = speed;
    this.voice = voice && speechAvailable();
    this.onProgress = onProgress;
    this.msPerChar = SPEED[speed].ms;
    this.token = 0;
  }

  stop() {
    this.token++;
    stopSpeech();
  }

  /**
   * 1首を読む。進むたびに onProgress({ seg, inSeg, count }) を呼ぶ。
   *   seg：何句目（0〜4。0〜2が上の句）、inSeg：その句の何文字目まで、count：通算の文字数
   * 読み終えたら true、途中で止められたら false を返す。
   */
  async read(poem, { startDelay = 700 } = {}) {
    const my = ++this.token;
    const alive = () => my === this.token;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const segs = [...poem.kamiYomi, ...poem.shimoYomi];
    let count = 0;

    await sleep(startDelay);
    for (let s = 0; s < segs.length; s++) {
      if (!alive()) return false;
      const text = segs[s];
      const spoken = this.voice ? speak(text, SPEED[this.speed].rate) : null;
      for (let i = 1; i <= text.length; i++) {
        await sleep(this.msPerChar);
        if (!alive()) return false;
        count++;
        this.onProgress?.({ seg: s, inSeg: i, count });
      }
      if (spoken) {
        // 音声が文字送りより遅れていれば待つ（最大2.5秒）。実測の速さを次の句に反映
        const dur = await Promise.race([spoken, sleep(2500).then(() => null)]);
        if (dur) {
          const measured = dur / text.length;
          const base = SPEED[this.speed].ms;
          this.msPerChar = Math.min(base * 1.6, Math.max(base * 0.6, this.msPerChar * 0.4 + measured * 0.6));
        }
        if (!alive()) return false;
      }
      await sleep(s === 2 ? 650 : 220); // 上の句と下の句の間は少し長く間をとる
    }
    return alive();
  }
}

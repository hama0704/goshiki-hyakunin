// 100首の読み上げ音声を、VOICEVOX（九州そら）で「かるたの読み方」に組み立てて作る。
//
// 使い方（作るときだけ。公開ページは出来上がった mp3 を鳴らすだけ）：
//   1. VOICEVOX エンジンを起動する（http://127.0.0.1:50021）
//   2. mp3 にするため lamejs を用意する：  npm i lamejs@1.2.1  （どこかのフォルダで）
//   3. node tools/make-voices.mjs <lamejs の lame.all.js へのパス>
//   → audio/<slow|normal|fast>/<番号>.mp3 と js/voice-timing.js（1文字ずつのタイミング）ができる
//
// ■ 読み方（ブラウザの読み上げではできなかった、1音ずつの高さと長さを決めて作る）
//   ・どの音もほぼ同じ高さで読む（ふつうの話し方の上げ下げをなくし、かるたの「詠み」に近づける）
//     句の頭の1音だけ少し低く入り、句の中でごくわずかに下がっていく
//   ・1音の長さをそろえる（速さの設定ごとに、1音＝0.30／0.245／0.20秒）
//   ・句の終わりの音をのばし、句と句のあいだはひと息だけ
//   ・上の句の終わりは長くのばして少し下げ（余韻）、1秒の間をおいて下の句へ
//   ・下の句の終わりは、さらに長くのばして余韻を残す
//
// 利用規約：VOICEVOX:九州そら（クレジット表記をすれば商用・非商用で利用可。https://zunko.jp/con_ongen_kiyaku.html）

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import vm from 'node:vm';
import { POEMS } from '../js/data.js';

const ENGINE = 'http://127.0.0.1:50021';
const SPEAKER_NAME = '九州そら';
const STYLE_NAME = 'ノーマル';
const root = new URL('../', import.meta.url);

// ── 読み方のきまり（秒）。速さの設定ごとに1音の長さを変え、ほかもそれに合わせてのびちぢみする
const MORA = { slow: 0.30, normal: 0.245, fast: 0.20 };
const RULE = {
  kuEnd: 0.30,      // 句の終わりの音を、これだけのばす
  breath: 0.12,     // 句と句のあいだの息つぎ
  kamiEnd: 0.85,    // 上の句の終わりの音をのばす
  kamiTail: 0.45,   // その後、少し下げてのばす（余韻）
  ma: 1.0,          // 上の句と下の句のあいだの間（速さによらず同じくらい）
  lastEnd: 1.0,     // 下の句の終わりの音をのばす
  lastTail: 0.8,    // その後の余韻
  pre: 0.15, post: 0.25,
};
const PITCH = { base: -0.03, head: -0.05, drift: 0.04, end: -0.02, kamiTail: -0.10, lastTail: -0.14 };

const SMALL = 'ゃゅょぁぃぅぇぉゎ';
const toKata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
/** 句の文字を、音（モーラ）ごとのまとまりに分ける。小さい「ゃ」などは前の字といっしょ */
const moraGroups = (s) => [...s].reduce((a, c) => { if (SMALL.includes(c) && a.length) a[a.length - 1] += c; else a.push(c); return a; }, []);

async function api(path, { method = 'POST', body, raw = false } = {}) {
  const res = await fetch(`${ENGINE}${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${path} → ${res.status} ${await res.text()}`);
  return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
}

function loadLame(path) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(readFileSync(path, 'utf8'), ctx);
  return ctx.lamejs;
}

/** WAV（16bit・1ch）を mp3 にする */
function toMp3(lame, wav) {
  let i = 12;
  let rate = 24000;
  let ch = 1;
  let pcm = null;
  while (i < wav.length) {
    const id = wav.toString('ascii', i, i + 4);
    const size = wav.readUInt32LE(i + 4);
    if (id === 'fmt ') { ch = wav.readUInt16LE(i + 10); rate = wav.readUInt32LE(i + 12); }
    if (id === 'data') pcm = new Int16Array(wav.buffer.slice(wav.byteOffset + i + 8, wav.byteOffset + i + 8 + size));
    i += 8 + size;
  }
  if (ch !== 1 || !pcm) throw new Error('想定外のWAV');
  const enc = new lame.Mp3Encoder(1, rate, 48);
  const out = [];
  for (let p = 0; p < pcm.length; p += 1152) out.push(Buffer.from(enc.encodeBuffer(pcm.subarray(p, p + 1152))));
  out.push(Buffer.from(enc.flush()));
  return { mp3: Buffer.concat(out), sec: pcm.length / rate };
}

const vowelOf = (m) => (m.vowel || 'a').toLowerCase().replace('cl', 'u');

let speeds = [];

async function main() {
  const lamePath = process.argv[2];
  if (!lamePath) throw new Error('lamejs の lame.all.js へのパスを指定してください');
  const lame = loadLame(lamePath);
  // 試しに作るとき：--try 1,17 で、その歌だけ scratch フォルダ（第3引数）に作る
  const tryNos = process.argv.includes('--try') ? process.argv[process.argv.indexOf('--try') + 1].split(',').map(Number) : null;
  const outDir = tryNos ? new URL(`file:///${process.argv[process.argv.indexOf('--try') + 2].replace(/\\/g, '/')}/`) : root;

  const speakers = await api('/speakers', { method: 'GET' });
  const style = speakers.find((s) => s.name === SPEAKER_NAME)?.styles.find((s) => s.name === STYLE_NAME);
  if (!style) throw new Error(`${SPEAKER_NAME}（${STYLE_NAME}）が見つかりません`);
  const id = style.id;

  // 基準の声の高さ：ふつうに読んだときの平均
  const sample = await api(`/audio_query?speaker=${id}&text=${encodeURIComponent('あきのたの かりほのいおの とまをあらみ')}`);
  const ps = sample.accent_phrases.flatMap((a) => a.moras).map((m) => m.pitch).filter((p) => p > 0);
  const P = ps.reduce((a, b) => a + b, 0) / ps.length + PITCH.base;
  console.log(`speaker ${id}  基準の高さ ${P.toFixed(3)}`);

  const ver = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
  // --speeds normal,slow で速さをしぼれる。前に作った速さのタイミングは残す
  speeds = process.argv.includes('--speeds') ? process.argv[process.argv.indexOf('--speeds') + 1].split(',') : Object.keys(MORA);
  let VOICE = { ver };
  if (!tryNos) {
    try { VOICE = { ...(await import(new URL('js/voice-timing.js', root))).VOICE, ver }; } catch { /* はじめて作る */ }
  }
  for (const speed of speeds) {
    VOICE[speed] = {};
    const k = MORA[speed] / MORA.normal;
    mkdirSync(new URL(`audio/${speed}/`, outDir), { recursive: true });
    for (const poem of POEMS.filter((p) => !tryNos || tryNos.includes(p.no))) {
      const kus = [...poem.kamiYomi, ...poem.shimoYomi];
      const phrases = [];
      for (let s = 0; s < 5; s++) {
        const groups = moraGroups(kus[s]);
        const kana = toKata(groups[0]) + "'" + toKata(groups.slice(1).join(''));
        const [ap] = await api(`/accent_phrases?speaker=${id}&is_kana=true&text=${encodeURIComponent(kana)}`);
        if (ap.moras.length !== groups.length) throw new Error(`${poem.no}番 ${s + 1}句目：音の数がちがう ${ap.moras.length} / ${groups.length}`);
        const n = ap.moras.length;
        ap.moras.forEach((m, i) => {
          const c = m.consonant ? Math.min(m.consonant_length || 0.06, MORA[speed] * 0.5) : 0;
          m.consonant_length = m.consonant ? c : null;
          m.vowel = vowelOf(m);                    // 無声の母音（大文字）も声に出す
          m.vowel_length = Math.max(0.06, MORA[speed] - c);
          m.pitch = P + (i === 0 ? PITCH.head : PITCH.drift / 2 - (PITCH.drift * i) / Math.max(1, n - 1));
        });
        const lastM = ap.moras[n - 1];
        const isKamiEnd = s === 2;
        const isLast = s === 4;
        lastM.pitch = P + PITCH.end;
        lastM.vowel_length += (isLast ? RULE.lastEnd : isKamiEnd ? RULE.kamiEnd : RULE.kuEnd) * k;
        if (isKamiEnd || isLast) {
          // 余韻：同じ母音を少し下げてのばす
          ap.moras.push({ text: lastM.text, consonant: null, consonant_length: null, vowel: lastM.vowel,
            vowel_length: (isLast ? RULE.lastTail : RULE.kamiTail) * k, pitch: P + (isLast ? PITCH.lastTail : PITCH.kamiTail) });
        }
        const pause = isLast ? 0 : isKamiEnd ? RULE.ma * Math.max(1, k) : RULE.breath * k;
        ap.pause_mora = isLast ? null : { text: '、', consonant: null, consonant_length: null, vowel: 'pau', vowel_length: pause, pitch: 0 };
        phrases.push({ ap, groups, chars: [...kus[s]] });
      }

      // 文字ごとのタイミング（その文字の音が始まる時刻）
      let t = RULE.pre;
      const times = [];
      let kamiEnd = 0;
      phrases.forEach(({ ap, groups }, s) => {
        const row = [];
        ap.moras.forEach((m, i) => {
          if (i < groups.length) {
            const g = groups[i];
            for (let j = 0; j < g.length; j++) row.push(+(t + j * 0.04).toFixed(3));
          }
          t += (m.consonant_length || 0) + m.vowel_length;
        });
        times.push(row);
        if (s === 2) kamiEnd = t + 0.1;
        if (ap.pause_mora) t += ap.pause_mora.vowel_length;
      });
      const total = t + RULE.post;

      const query = { ...sample, accent_phrases: phrases.map((p) => p.ap), speedScale: 1, pitchScale: 0, intonationScale: 1,
        volumeScale: 1, prePhonemeLength: RULE.pre, postPhonemeLength: RULE.post, outputSamplingRate: 24000, outputStereo: false };
      const wav = await api(`/synthesis?speaker=${id}`, { body: query, raw: true });
      const { mp3, sec } = toMp3(lame, wav);
      if (Math.abs(sec - total) > 0.15) console.warn(`${poem.no}番 長さのずれ ${sec.toFixed(2)} / ${total.toFixed(2)}`);
      writeFileSync(new URL(`audio/${speed}/${String(poem.no).padStart(3, '0')}.mp3`, outDir), mp3);
      if (tryNos) writeFileSync(new URL(`audio/${speed}/${String(poem.no).padStart(3, '0')}.wav`, outDir), wav);
      VOICE[speed][poem.no] = { t: times, kamiEnd: +kamiEnd.toFixed(3), end: +sec.toFixed(3) };
    }
    console.log(`${speed}：100首 できた`);
    if (!tryNos) writeTiming(VOICE);
  }
  if (tryNos) { console.log(JSON.stringify(VOICE.normal)); return; }
  writeTiming(VOICE);
  console.log('js/voice-timing.js できた');
}

function writeTiming(VOICE) {
  // ほかの速さを別に作っていても消さないよう、書く直前のファイルと合わせる
  try {
    const old = JSON.parse(readFileSync(new URL('js/voice-timing.js', root), 'utf8').match(/export const VOICE = (\{.*\});/)[1]);
    for (const k of Object.keys(old)) if (k !== 'ver' && !speeds.includes(k)) VOICE[k] = old[k]; // この回で作っていない速さは、ファイルの中身を使う
  } catch { /* はじめて作る */ }
  writeFileSync(new URL('js/voice-timing.js', root),
    `// tools/make-voices.mjs が作るファイル（手で直さない）。録音した読み上げ（VOICEVOX:九州そら）の、1文字ずつ出すタイミング（秒）。\n`
    + `// t：句ごとに、その文字の音が始まる時刻。kamiEnd：上の句だけ読むときに止める時刻。end：音声の長さ。\n`
    + `export const VOICE = ${JSON.stringify(VOICE)};\n`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });

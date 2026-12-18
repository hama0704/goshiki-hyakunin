// 画面づくりの小道具と、読み札・取り札の描画。

export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function show(viewId) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== viewId; });
  window.scrollTo(0, 0);
}

/** 取り札（下の句・歴史的かなづかい）を 5文字×3行 の縦書きで */
export function torifudaHTML(poem) {
  const text = poem.shimoKana.join('');
  const lines = [];
  for (let i = 0; i < text.length; i += 5) lines.push(text.slice(i, i + 5));
  return `<span class="tf-text">${lines.map((l) => `<span class="tf-line">${esc(l)}</span>`).join('')}</span>`;
}

/**
 * 読み札。最初は白紙で、reveal(seg, inSeg) で句ごとに文字が現れる。
 * display: 'kanji'（漢字かなまじり）か 'kana'（歴史的かなづかい）
 */
export class Yomifuda {
  constructor(root, display = 'kanji') {
    this.root = root;
    this.display = display;
  }

  set(poem, colorHex) {
    this.poem = poem;
    const segs = this.display === 'kana'
      ? [...poem.kamiKana, ...poem.shimoKana]
      : [...poem.kami, ...poem.shimo];
    this.yomiLens = [...poem.kamiYomi, ...poem.shimoYomi].map((s) => s.length);
    this.root.style.setProperty('--fuda', colorHex);
    this.root.innerHTML = `
      <div class="yf-body">
        ${segs.map((s, i) => `<span class="yf-ku ${i < 3 ? 'kami' : 'shimo'}" data-seg="${i}">${
          [...s].map((ch) => `<span class="yf-ch">${esc(ch)}</span>`).join('')}</span>`).join('')}
      </div>
      <div class="yf-author"><span class="yf-ch">${esc(poem.author)}</span></div>`;
    this.chars = [...this.root.querySelectorAll('.yf-ku')].map((k) => [...k.querySelectorAll('.yf-ch')]);
    this.authorCh = this.root.querySelector('.yf-author .yf-ch');
  }

  /** 句 seg の、読みの inSeg 文字目まで読んだ → 表示の文字数は割合で合わせる */
  reveal(seg, inSeg) {
    for (let s = 0; s < this.chars.length; s++) {
      const chs = this.chars[s];
      let n = 0;
      if (s < seg) n = chs.length;
      else if (s === seg) n = Math.ceil((inSeg / this.yomiLens[s]) * chs.length);
      chs.forEach((c, i) => c.classList.toggle('on', i < n));
    }
    if (seg >= 0) this.authorCh.classList.add('on');
  }

  revealAll() {
    this.chars.flat().forEach((c) => c.classList.add('on'));
    this.authorCh.classList.add('on');
  }

  blank() {
    this.chars?.flat().forEach((c) => c.classList.remove('on'));
    this.authorCh?.classList.remove('on');
  }
}

/** ページ内の確認ダイアログ（confirm は使えない環境があるため） */
export function ask(message, okLabel = 'はい', cancelLabel = 'やめる') {
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'modal';
    d.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true">
      <p>${esc(message)}</p>
      <div class="row"><button class="btn ghost" data-v="0">${esc(cancelLabel)}</button>
      <button class="btn primary" data-v="1">${esc(okLabel)}</button></div></div>`;
    d.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      d.remove();
      resolve(b.dataset.v === '1');
    });
    document.body.append(d);
    d.querySelector('[data-v="1"]').focus();
  });
}

export function shuffle(a) {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

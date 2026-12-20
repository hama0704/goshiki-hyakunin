// 公開の前に実行する： node tools/bump.mjs
// すべての js / css の読み込み先に同じ版番号（?v=…）を付け直す。
// GitHub Pages のファイルは端末に10分ほど残るため、番号がないと新旧のファイルが混ざって動かなくなる。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const v = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
const edit = (path, re) => {
  const url = new URL(path, root);
  writeFileSync(url, readFileSync(url, 'utf8').replace(re, `$1?v=${v}$2`));
};
for (const f of readdirSync(new URL('js/', root))) edit(`js/${f}`, /(from '\.\/[\w-]+\.js)(?:\?v=\d+)?(')/g);
edit('index.html', /((?:src|href)="(?:\.\/)?(?:js|css)\/[\w-]+\.(?:js|css))(?:\?v=\d+)?(")/g);
console.log(`版番号 ${v}`);

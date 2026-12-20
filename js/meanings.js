// 歌の意味（小学生向け）。信頼できる資料で確かめたものだけを入れる。入っていない歌は、図鑑に意味の欄を出さない。
//
// 書き方：
//   1: { text: 'やさしい言葉での意味', source: '資料の名前', url: 'https://…' },
//
// text と source の両方がそろっているものだけ表示する。

export const MEANINGS = {};

export const meaningOf = (no) => (MEANINGS[no]?.text && MEANINGS[no]?.source ? MEANINGS[no] : null);

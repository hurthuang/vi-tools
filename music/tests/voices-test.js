/* 整理聲部（js/abc-voices.js）：node music/tests/voices-test.js [一個放 MusicXML 的資料夾] */
const fs = require('fs');
const path = require('path');
const MB = require('./load.js');
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('✗ ' + n + (d === undefined ? '' : '\n   ' + (typeof d === 'string' ? d : JSON.stringify(d)))); } };
const H = 'X:1\nM:3/4\nL:1/4\n%%score {RH | LH}\nV:RH clef=treble\nV:LH clef=bass\nK:G\n';
const t = (name, body, want, state) => { const r = MB.groupVoices(H + body, 0); ok(name, r.state === (state || 'done') && r.abc === H + want, r.state + '\n' + r.abc.slice(H.length)); return r; };
t('兩段', 'V:RH\nG A B |\nV:LH\nG,3 |\nV:RH\nB3 |]\nV:LH\nD,3 |]\n', 'V:RH\nG A B |\nB3 |]\nV:LH\nG,3 |\nD,3 |]\n');
t('註解跟著後面那段', '% 圖 1\nV:RH\nG A B |\nV:LH\nG,3 | % 左\n% 圖 2\nV:RH\nB3 |]\nV:LH\nD,3 |]\n', '% 圖 1\nV:RH\nG A B |\n% 圖 2\nB3 |]\nV:LH\nG,3 | % 左\nD,3 |]\n');
t('歌詞、有設定的 V:', 'V:RH\nG A B |\nw: a b c\nV:LH\nG,3 |\nV:RH name="右"\nB3 |]\nw: d\nV:LH\nD,3 |]\n', 'V:RH\nG A B |\nw: a b c\nV:RH name="右"\nB3 |]\nw: d\nV:LH\nG,3 |\nD,3 |]\n');
t('L: 改過', 'V:RH\nG A B |\nV:LH\nG,3 |\nL:1/8\nV:RH\nB6 |]\nV:LH\nD,6 |]\n', 'V:RH\nG A B |\nL:1/8\nB6 |]\nV:LH\nL:1/4\nG,3 |\nL:1/8\nD,6 |]\n');
t('行首 [V:]', '[V:RH] G A B |\n[V:LH] G,3 |\n[V:RH] B3 |]\n[V:LH] D,3 |]\n', '[V:RH] G A B |\n[V:RH] B3 |]\n[V:LH] G,3 |\n[V:LH] D,3 |]\n');
t('轉調、換拍號', 'V:RH\nG A B |\nV:LH\nG,3 |\nV:RH\nK:D\nM:2/4\nF2 |]\nV:LH\nK:D\nM:2/4\nF,2 |]\n', 'V:RH\nG A B |\nK:D\nM:2/4\nF2 |]\nV:LH\nG,3 |\nK:D\nM:2/4\nF,2 |]\n');
t('連結線跨段', 'V:RH\nG A B- |\nV:LH\nG,3- |\nV:RH\nB3 |]\nV:LH\nG,3 |]\n', 'V:RH\nG A B- |\nB3 |]\nV:LH\nG,3- |\nG,3 |]\n');
const g = 'V:RH\nG A B |\nV:LH\nG,3 |]\n';
t('本來就集中', g, g, 'same');
const mx = 'G A B | [V:LH] G,3 | [V:RH] B3 |]\n';
t('同一行換聲部', mx, mx, 'mixed');
ok('單聲部', MB.groupVoices('X:1\nK:C\nC D |\nE F |]\n', 3).state === 'single');
{ // 游標、檔尾空行、CRLF
  const a = H + 'V:RH\nG A B |\nV:LH\nG,3 |\nV:RH\nB3 |]\nV:LH\nD,3 |]\n\n';
  let r = MB.groupVoices(a, a.indexOf('D,3') + 2);
  ok('游標', r.abc.slice(r.caret - 2, r.caret + 1) === 'D,3', r);
  ok('檔尾空行', /D,3 \|\]\n\n$/.test(r.abc) && !/\n\n./.test(r.abc), r.abc);
  r = MB.groupVoices(a, a.lastIndexOf('V:RH') + 2);
  ok('游標在拿掉的 V:', r.abc.slice(r.caret, r.caret + 2) === 'B3', r);
  const c = a.replace(/\n/g, '\r\n'); r = MB.groupVoices(c, c.indexOf('D,3'));
  ok('CRLF', r.state === 'done' && !/[^\r]\n/.test(r.abc) && r.abc.slice(r.caret, r.caret + 3) === 'D,3', r);
  ok('再整理一次不變', MB.groupVoices(r.abc, 0).state === 'same');
}
// 範例、真的多聲部檔案：拆成一段一段（每個聲部各兩行輪流），整理後內容要跟原本一樣
const inter = (abc) => {
  const L = abc.split('\n'), k = L.findIndex((l) => /^K:/.test(l)), by = {}, ids = []; let id = null;
  for (const l of L.slice(k + 1)) { const m = /^V:(\S+)$/.exec(l); if (m) { id = m[1]; if (!by[id]) { by[id] = []; ids.push(id); } } else if (id == null) return null; else if (l) { if (/^w:/.test(l) && by[id].length) by[id][by[id].length - 1] += '\n' + l; else by[id].push(l); } }
  const out = L.slice(0, k + 1); const n = Math.max(0, ...ids.map((i) => by[i].length));
  for (let i = 0; i < n; i++) for (const v of ids) if (by[v][i]) out.push('V:' + v, by[v][i]);
  return ids.length > 1 ? { abc: out.join('\n') + '\n', n } : null;
};
let real = 0; const states = {};
const one = (abc, name) => { const i = inter(abc); if (!i || i.n < 2) return; const r = MB.groupVoices(i.abc, 0); states[r.state] = (states[r.state] || 0) + 1; real++; ok('真譜 ' + name, r.state === 'done', r.state); };
for (const s of MB.samples) one(s.abc, s.name || s.title);
if (process.argv[2]) for (const f of fs.readdirSync(process.argv[2]).filter((f) => /\.(musicxml|xml)$/.test(f))) { let a; try { const r = MB.parseMusicXML(fs.readFileSync(path.join(process.argv[2], f), 'utf8'), { part: 0 }); a = MB.toAbc(r.score, { measuresPerLine: 2 }).abc; } catch (e) { continue; } one(a, f); }
console.log('真譜 ' + real + ' 份', states);
console.log('通過 ' + pass + '，失敗 ' + fail);
process.exit(fail ? 1 : 0);

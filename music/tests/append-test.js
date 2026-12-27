/* 接在後面（js/abc-append.js）：node music/tests/append-test.js [一個放 MusicXML 的資料夾] */
const fs = require('fs');
const path = require('path');
const MB = require('./load.js');
const M = MB.model;
let pass = 0, fail = 0;
const ok = (name, c, d) => { if (c) pass++; else { fail++; console.log('✗ ' + name + (d === undefined ? '' : '\n   ' + (typeof d === 'string' ? d : JSON.stringify(d)))); } };

const all = (r) => r.ensemble || r.score.parts;
const ev = (e) => (e.measureRest ? 'R' : (e.kind === 'rest' ? 'z' : e.notes.map((n) => n.step + n.octave + '/' + (n.alter || 0) + (n.tie ? '~' : '')).join('+')) + ':' + M.eventTicks(e));
const sum = (r) => all(r).map((p) => p.measures.map((m, i) => M.keyAt(p, i).fifths + ' ' + M.meterTicks(M.meterAt(p, i)) + ' ' + m.voices.map((v) => v.map(ev).join(' ')).join(' & ')));
/** 跟 app.js 的 readXmlParts 一樣 */
function read(xml) {
  const first = MB.parseMusicXML(xml, { part: 0, _noMerge: true });
  const parts = [];
  for (const p of first.parts) {
    const r = p.index === 0 ? first : MB.parseMusicXML(xml, { part: p.index, _noMerge: true });
    r.score.parts.forEach((q, i) => parts.push(Object.assign(q, { name: i ? '' : p.name })));
  }
  const N = Math.max(...parts.map((p) => p.measures.length));
  for (const q of parts) while (q.measures.length < N) q.measures.push({ voices: [[{ id: M.newId(), kind: 'rest', measureRest: true, value: 1, dots: 0, notes: [], src: {} }]], barline: 'single' });
  return Object.assign({ parts, first }, MB.append.xmlHas(xml));
}
const segOf = (abc) => { const r = MB.parseAbc(abc); return { parts: all(r), hasKey: true, hasMeter: true }; };

// 單聲部：終止線改掉、其他不動、L 跟著原本的
const A = 'X:1\nT:試\nM:3/4\nL:1/4\nK:G\n% 我的註解\nG A B | c2 F |]\n';
let r = MB.append.abc(A, segOf('X:1\nM:3/4\nL:1/8\nK:G\nB2 A2 G2 | F3 E D2 |]\n'));
ok('單聲部 內容', r.abc === 'X:1\nT:試\nM:3/4\nL:1/4\nK:G\n% 我的註解\nG A B | c2 F |\nB A G | F3/ E/ D |]\n', r.abc);
ok('單聲部 小節', r.from === 3 && r.to === 4);
ok('單聲部 位置', r.abc.slice(r.at).startsWith('B A G'));
ok('單聲部 模型', JSON.stringify(sum(MB.parseAbc(r.abc))) === JSON.stringify(sum(MB.parseAbc(A.replace('|]\n', '| B A G | F>E D |]\n')))));
ok('F 照 G 大調升半音', /F4\/1/.test(sum(MB.parseAbc(r.abc))[0][3]));
// 沒有最後小節線、有歌詞、行尾註解
r = MB.append.abc('X:1\nM:2/4\nK:C\nC2 D2 % 說明\nw: do re\n', segOf('X:1\nM:2/4\nK:C\nE4|]\n'));
ok('補小節線', r.abc.includes('C2 D2 | % 說明\nw: do re\nE4 |]\n'), r.abc);
// 反覆記號結尾不能動
r = MB.append.abc('X:1\nM:2/4\nK:C\n|: C2 D2 :|\n', segOf('X:1\nM:2/4\nK:C\n|: E4 :|\n'));
ok('保留反覆', r.abc.includes('C2 D2 :|\n|:E4 :|') && all(MB.parseAbc(r.abc))[0].measures[1].startRepeat, r.abc);

// 拍號、調號
let i = MB.append.info(A, segOf('X:1\nM:4/4\nL:1/4\nK:C\nG A B | c2 F | G A B | G3 |]\n'));
ok('拍號猜錯：沿用不問', !i.meter && i.meterKept && i.meterKept.neu === '4/4', i);
ok('調號不同：要問', i.key && i.key.old === 'G' && i.key.neu === 'C', i.key);
i = MB.append.info(A, segOf('X:1\nM:4/4\nL:1/4\nK:G\nG A B c | c2 F2 | G A B c | G4 |]\n'));
ok('真的換拍號：要問', i.meter && i.meter.fitNew === 4 && !i.key, i);
i = MB.append.info(A, segOf('X:1\nM:4/4\nL:1/4\nK:G\nG A | c3 F3 |]\n'));
ok('兩種拍號都不符合：要問', i.meter && i.meter.fitNew === 0 && i.meter.fitOld === 0, i);
i = MB.append.info(A, segOf('X:1\nM:6/8\nL:1/8\nK:G\nG6 | c6 |]\n'));
ok('3/4 和 6/8 一樣長：沿用', !i.meter && i.meterKept, i);
i = MB.append.info(A, Object.assign(segOf('X:1\nM:4/4\nK:C\nC8 |]\n'), { hasKey: false, hasMeter: false }));
ok('譜上沒寫：不問', !i.meter && !i.key && !i.meterKept, i);
r = MB.append.abc(A, segOf('X:1\nM:4/4\nL:1/4\nK:C\nG A B c | F4 |]\n'), { key: 'new', meter: 'new' });
let s = sum(MB.parseAbc(r.abc))[0];
ok('轉調換拍', s[1].startsWith('1 2880') && s[2].startsWith('0 3840') && /F4\/0/.test(s[3]), s);

// 多聲部、自己取的聲部名稱、鋼琴
const P = 'X:1\nM:4/4\nL:1/8\n%%score {RH | LH}\nV:RH clef=treble\nV:LH clef=bass\nK:F\nV:RH\nC8 | D8 |]\nV:LH\nF,8 | B,,8 |]\n';
r = MB.append.abc(P, segOf('X:1\nM:4/4\nL:1/8\n%%score {A | B}\nV:A clef=treble\nV:B clef=bass\nK:F\nV:A\nE8 |]\nV:B\nC,8 |]\n'));
ok('鋼琴', r.abc.endsWith('C8 | D8 |\nV:LH\nF,8 | B,,8 |\nV:RH\nE8 |]\nV:LH\nC,8 |]\n'), r.abc);
r = MB.append.abc(P, segOf('X:1\nM:4/4\nK:F\nE8 | F8 |]\n'));
s = sum(MB.parseAbc(r.abc));
ok('只有一個聲部：左手補休止', s[0].length === 4 && s[1].length === 4 && / R$/.test(s[1][3]) && r.notes.length === 1, [s, r.notes]);
r = MB.append.abc(P, segOf('X:1\nM:4/4\nK:F\nE,8 |]\n'), { map: [-1, 0] });
ok('指定接左手', / R$/.test(sum(MB.parseAbc(r.abc))[0][2]) && /E3/.test(sum(MB.parseAbc(r.abc))[1][2]));
r = MB.append.abc(P.replace('F,8 | B,,8 |]', 'F,8 |]'), segOf('X:1\nM:4/4\n%%score {A | B}\nV:A\nV:B clef=bass\nK:F\nV:A\nE8 |]\nV:B\nC,8 |]\n'));
s = sum(MB.parseAbc(r.abc));
ok('原本左手少一小節：對齊', s[0].length === 3 && s[1].length === 3 && /C3/.test(s[1][2]), s);
// 切在小節中間
r = MB.append.abc('X:1\nM:4/4\nK:C\nC8 | D4 |\n', segOf('X:1\nM:4/4\nK:C\nE4 | F8 |]\n'));
ok('切在小節中間提示', r.notes.some((x) => /小節中間/.test(x)), r.notes);
ok('空白、只有檔頭', !MB.append.hasNotes('') && !MB.append.hasNotes('X:1\nM:4/4\nL:1/4\nK:C\n') && MB.append.hasNotes(A));

// 範例：整首切成兩段（第二段經過 MusicXML），接回來要一樣
for (const smp of MB.samples) {
  const w = MB.parseAbc(smp.abc);
  const N = all(w)[0].measures.length;
  if (N < 4) continue;
  const cut = Math.floor(N / 2);
  const slice = (a, b) => ({ title: '', keyboard: false, ensemble: true, parts: all(w).map((p, k) => ({ id: p.id, name: '', clef: p.clef, measures: p.measures.slice(a, b).map((m, j) => (j ? m : Object.assign({}, m, { key: M.keyAt(p, a), meter: M.meterAt(p, a) }))) })) });
  const head = MB.toAbc(slice(0, cut)).abc;
  // MusicXML 匯出只寫一個聲部或鋼琴雙手；三個以上的聲部用 ABC 切
  const nP = all(w).length;
  const tail = slice(cut, N);
  const seg = nP > 2 ? segOf(MB.toAbc(tail).abc) : read(MB.toMusicXML(Object.assign(tail, { ensemble: false, keyboard: nP === 2 })));
  const want = sum(MB.parseAbc(MB.toAbc(slice(0, N)).abc));
  const got = sum(MB.parseAbc(MB.append.abc(head, seg, { key: 'new', meter: 'new' }).abc));
  const direct = sum(MB.parseAbc(MB.toAbc({ title: '', keyboard: false, ensemble: true, parts: seg.parts }).abc));
  // 經過 MusicXML 匯入本身會變的（例如 & 的次序）不算：跟直接匯入第二段的結果比
  ok('範例切開再接：' + smp.name, JSON.stringify(got) === JSON.stringify(want.map((v, k) => v.slice(0, cut).concat(direct[k]))), (() => { for (let v = 0; v < Math.max(got.length, want.length); v++) for (let m = 0; m < N; m++) { const x = m < cut ? (want[v] || [])[m] : (direct[v] || [])[m - cut]; if ((got[v] || [])[m] !== x) return '聲部 ' + v + ' 小節 ' + m + '：' + (got[v] || [])[m] + ' ≠ ' + x + '（' + [got.length, want.length, direct.length] + '）'; } })());
}

// 真的辨識結果：連續三張接起來，小節數、內容都要對
const dir = process.argv[2];
if (dir) {
  const fsx = fs.readdirSync(dir).filter((f) => /musicxml$/.test(f)).sort();
  let n = 0, asked = 0, bad = 0;
  for (const eng of ['homr', 'audiveris']) {
    const list = fsx.filter((f) => f.includes(eng));
    for (let k = 0; k + 2 < list.length; k += 3) {
      try {
        const segs = list.slice(k, k + 3).map((f) => read(fs.readFileSync(path.join(dir, f), 'utf8')));
        let abc = MB.toAbc(Object.assign({}, segs[0].first.score, segs[0].parts.length > 1 ? { keyboard: false, ensemble: true, parts: segs[0].parts } : {})).abc;
        if (!MB.append.hasNotes(abc)) continue;
        for (const g of segs.slice(1)) {
          const before = sum(MB.parseAbc(abc));
          const inf = MB.append.info(abc, g);
          if (inf.key || inf.meter || inf.askParts) asked++;
          const a = MB.append.abc(abc, g);
          const after = sum(MB.parseAbc(a.abc));
          n++;
          if (after[0].length !== a.to || JSON.stringify(after.map((v) => v.slice(0, a.from - 1))) !== JSON.stringify(before)) { bad++; console.log('  ', list[k], after[0].length, a.from, a.to); }
          abc = a.abc;
        }
      } catch (e) { bad++; console.log('  ', list[k], e.stack.split('\n').slice(0, 3).join(' ')); }
    }
  }
  ok('辨識結果連續接：' + n + ' 次（' + asked + ' 次要問）', n > 0 && !bad, bad + ' 次不對');
  console.log('辨識結果接了 ' + n + ' 次，要問的 ' + asked + ' 次');
}
console.log('通過 ' + pass + '，失敗 ' + fail);
process.exit(fail ? 1 : 0);

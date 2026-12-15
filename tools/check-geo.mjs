// 幾何圖形觸圖（geo-gen.js）的檢查：node tools/check-geo.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const G = require('../geo-gen.js');

let fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { fail++; console.log(`✗ ${name}\n   得到 ${g}\n   應為 ${w}`); }
};
const ok = (name, cond, extra = '') => { if (!cond) { fail++; console.log(`✗ ${name}${extra ? '  ' + extra : ''}`); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const P = (t) => { const r = G.parse(t); if (r.error) throw new Error(t + ' → ' + r.error); return r.model; };
const E = (t) => G.parse(t).error || '';

// ── 輸入 ──
let m = P('A(0,0) B(6,0) C(2,4)\nA-B-C-A');
eq('點', m.order, ['A', 'B', 'C']);
eq('連線', m.segs.map(s => s.a + s.b), ['AB', 'BC', 'CA']);
m = P('A（-1，2） B(3,0)、A-B\nA..C\nC(0,5)');
eq('全形、負數坐標、虛線', [m.pts.A, m.segs.map(s => s.a + s.b + (s.dash ? '虛' : ''))], [[-1, 2], ['AB', 'AC虛']]);
m = P('正六邊形 ABCDEF');
ok('正六邊形邊長都一樣', m.order.length === 6 && m.segs.every(s => near(Math.hypot(m.pts[s.a][0] - m.pts[s.b][0], m.pts[s.a][1] - m.pts[s.b][1]), 1)));
ok('正六邊形底邊水平', near(m.pts.A[1], m.pts.B[1]) && m.pts.B[0] > m.pts.A[0] && m.pts.D[1] > m.pts.A[1]);
m = P('A(0,0) B(2,0)\n正三角形 ABC');
ok('正三角形照 AB 那一邊', near(m.pts.C[0], 1) && near(m.pts.C[1], Math.sqrt(3)));
m = P('三角形 ABC 3,4,5');
const len = (a, b) => Math.hypot(m.pts[a][0] - m.pts[b][0], m.pts[a][1] - m.pts[b][1]);
ok('三邊長（底邊 BC、A 在上面）', near(len('A', 'B'), 3) && near(len('B', 'C'), 4) && near(len('C', 'A'), 5) && near(m.pts.B[1], m.pts.C[1]) && m.pts.C[0] > m.pts.B[0] && m.pts.A[1] > 0);
m = P('A(0,0) B(3,0)\n三角形 ABC 3,4,5');
ok('A、B 先有位置時照 AB', near(len('B', 'C'), 4) && near(len('C', 'A'), 5) && m.pts.C[1] > 0);
m = P('三角形 ABC');
eq('沒給邊長的三角形', [m.pts.A, m.pts.B, m.pts.C, m.segs.length], [[2, 4], [0, 0], [6, 0], 3]);
ok('三角形一部分有坐標', /C 沒有位置/.test(E('A(0,0) B(1,0)\n三角形 ABC')));
m = P('等腰三角形 ABC');
ok('等腰三角形（底 BC）', near(len('A', 'B'), 5) && near(len('A', 'C'), 5) && near(len('B', 'C'), 6) && m.pts.A[1] > 0);
m = P('等腰三角形 ABC 底 AB 4,2');
ok('等腰三角形 底 AB', near(len('C', 'A'), 4) && near(len('C', 'B'), 4) && near(len('A', 'B'), 2) && near(m.pts.A[1], m.pts.B[1]));
ok('等腰腰太短', /太短/.test(E('等腰三角形 ABC 2,5')));
ok('等腰底寫錯', /底要寫/.test(E('等腰三角形 ABC 底 BD')));
ok('不能圍成三角形', /不能圍成/.test(E('三角形 ABC 1,2,5')));
m = P('長方形 ABCD 6,4');
eq('長方形', [m.pts.C, m.pts.D], [[6, 4], [0, 4]]);
m = P('平行四邊形 ABCD 6,3,60°');
ok('平行四邊形', near(m.pts.D[0], 1.5) && near(m.pts.C[0], 7.5));
m = P('圓 O 3\nA 在圓 O 上 90°\nB 在圓O上 0');
ok('圓與圓上的點', m.circles.length === 1 && near(m.pts.A[1], 3) && near(m.pts.B[0], 3));
m = P('B(0,0) C(6,0)\nD 在 BC 上 1:2\nE 是 BC 中點\nB-C');
ok('在線段上、中點', near(m.pts.D[0], 2) && near(m.pts.E[0], 3));
m = P('B(0,0) C(8,0) B-C\nD 在 BC 上 BD:DC=1:3\nE 在 BC 上 EC:BE=5:3\nF 在 BC 上 BF=2\nG 在 BC 上 CG=1\nH 在 BC 上 BH=3 HC=5');
ok('比例寫線段名稱、長度', near(m.pts.D[0], 2) && near(m.pts.E[0], 3) && near(m.pts.F[0], 2) && near(m.pts.G[0], 7) && near(m.pts.H[0], 3));
eq('寫在線段上的長度也標上去', m.lens.map(l => l.a + l.b + l.text), ['BF2', 'CG1', 'BH3', 'HC5']);
ok('長度比線段長', /超出/.test(E('B(0,0) C(8,0) B-C\nD 在 BC 上 BD=9')));
ok('比例的線段寫錯', /的寫法/.test(E('B(0,0) C(8,0) B-C\nD 在 BC 上 AD:DC=1:3')));
m = P('A(2,4) B(0,0) C(6,0) A-B-C-A\nD 是 A 到 BC 的垂足');
ok('垂足', near(m.pts.D[0], 2) && near(m.pts.D[1], 0));
eq('垂足畫高與直角', [m.segs.map(s => s.a + s.b + (s.dash ? '虛' : '')), m.rights], [['AB', 'BC', 'CA', 'AD'], [['A', 'D', 'B']]]);
m = P('A(-2,4) B(0,0) C(6,0) A-B-C-A\nD 是 A 到 BC 的垂足');
ok('垂足在 BC 外：延長線虛線', near(m.pts.D[0], -2) && m.segs.some(s => s.a + s.b === 'BD' && s.dash));
ok('垂足剛好是頂點', /垂足就是 B，不用另外取點（標直角寫：直角 ABC）/.test(E('A(0,4) B(0,0) C(6,0) A-B-C-A\nD 是 A 到 BC 的垂足')));
ok('寫頂點當垂足', P('A(0,4) B(0,0) C(6,0) A-B-C-A\nB 是 A 到 BC 的垂足').rights.length === 1);
ok('點在線上沒有垂足', /沒有垂足/.test(E('A(3,0) B(0,0) C(6,0)\nD 是 A 到 BC 的垂足')));
m = P('A(0,0) B(4,0) C(0,3) A-B-C-A\n直角 B\n直角 BAC\n角 ABC 37°\n等長 AB AC\nAB=4 BC=5');
eq('直角、角、邊長', [m.rights, m.angles.map(a => a.a + a.b + a.c + a.text), m.lens.map(l => l.a + l.b + l.text)], [[['A', 'B', 'C'], ['B', 'A', 'C']], ['ABC37°'], ['AB4', 'BC5']]);
eq('等長', m.equals, [[['A', 'B'], ['A', 'C']]]);
m = P('∠ABC 60度\nA(0,0) B(1,0) C(0,1) A-B-C');
eq('∠ 與「度」', m.angles.map(a => a.text), ['60°']);
ok('看不懂', /看不懂/.test(E('A(0,0) B(1,1) A-B\n畫一個漂亮的圖')));
ok('沒有位置', /C 沒有位置/.test(E('A(0,0) B(1,1) A-B-C')));
ok('定義兩次', /定義了兩次/.test(E('A(0,0) A(1,1)')));
ok('直角 B 線不只兩條', /請寫三個點（例：直角 ABC）/.test(E('A(0,0) B(1,0) C(1,1) D(2,0) A-B-C B-D\n直角 B')));
m = P('A(0,0) B(1,0) C(1,1)\n虛線 A-B-C\nA-C');
eq('虛線 A-B', m.segs.map(s => s.a + s.b + (s.dash ? '虛' : '')), ['AB虛', 'BC虛', 'AC']);
m = P('A(0,0) C(1,根號 3) A-C\n角 CAB 60 度\nB(1,0)\nAC=2根號3');
ok('根號、度', near(m.pts.C[1], Math.sqrt(3)) && m.angles[0].text === '60°' && m.lens[0].text === '2√3');
ok('第二個圓要給圓心', /第二個圓起/.test(E('圓 O 3\n圓 P 2')));
ok('第二個圓有圓心', P('P(5,0)\n圓 O 3\n圓 P 2').circles.length === 2);
ok('直角、邊長去重', (m = P('A(2,4) B(0,0) C(6,0) A-B-C-A\nD 是 A 到 BC 的垂足\n直角 ADC\nAB=4 BA=4')).rights.length === 1 && m.lens.length === 1);
ok('邊只畫一次', P('A(0,0) B(1,0) A-B B-A A..B').segs.length === 1);
eq('撇號', P("A(0,0) A'(2,0) A-A'").order, ['A', "A'"]);

// ── 畫 ──
const brl = { toBraille: t => /^[A-Z]'?$/.test(t) ? '⠠⠁' : '⠼⠂⠲', brlWidth: b => [...b].length * 5 - 2, height: 5 };
const area = { x: 20, y: 32, w: 200, h: 174 };
function draw(text, d = {}) {
  const r = G.build({ id: 'g', area, model: P(text), ...d }, brl);
  if (r.error) throw new Error(text + ' → ' + r.error);
  return r;
}
function basics(name, text) {
  const r = draw(text);
  ok(name + '：座標都是整數', r.objs.every(o => o.pts.every(p => Number.isInteger(p[0]) && Number.isInteger(p[1]))) && r.labels.every(l => [l.x, l.y, l.cx, l.cy].every(Number.isInteger)));
  ok(name + '：都在紙裡', r.objs.every(o => o.pts.every(([x, y]) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h))
    && r.labels.every(l => l.x >= area.x && l.y >= area.y && l.x + brl.brlWidth(l.brl) <= area.x + area.w && l.y + 5 <= area.y + area.h));
  const boxes = r.labels.map(l => [l.x, l.y, l.x + brl.brlWidth(l.brl) - 1, l.y + 4]);
  ok(name + '：標籤不重疊', boxes.every((a, i) => boxes.every((b, j) => i === j || a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1])));
  // 標籤不壓到邊（線段的中心線不穿過標籤）
  const segs = r.objs.filter(o => o.type === 'line');
  const cross = boxes.filter(([x0, y0, x1, y1]) => segs.some(o => {
    const [[ax, ay], [bx, by]] = o.pts;
    for (let k = 0; k <= 40; k++) { const x = ax + (bx - ax) * k / 40, y = ay + (by - ay) * k / 40; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return true; }
    return false;
  }));
  ok(name + '：標籤不壓到邊', !cross.length);
  ok(name + '：沒有擠不下的標籤', r.crowded === 0, `擠不下 ${r.crowded}`);
  ok(name + '：每個點都有名字', Object.keys(P(text).pts).every(n => r.labels.some(l => l.text === n && /:name$/.test(l.tag))));
  return r;
}
// 115 會考數學 圖(五)：三角形 ABC 邊上的 D、E、F
let r = basics('三角形邊上的點', 'A(1,5) B(0,0) C(8,0)\nA-B-C-A\nD 在 AB 上 1:1\nE 在 BC 上 3:5\nF 在 AC 上 1:2\nD-E-F\nBE=3 EC=5');
eq('連了線的點不畫點', r.objs.filter(o => /:dot$/.test(o.tag)).length, 0);
r = basics('邊上的點（沒連線）', 'A(1,5) B(0,0) C(8,0)\nA-B-C-A\nD 在 BC 上 1:1');
eq('在邊中間的點畫點', r.objs.filter(o => /:dot$/.test(o.tag)).length, 1);
basics('正六邊形', '正六邊形 ABCDEF');
r = basics('圓與菱形（圖八）', 'O(0,0)\n圓 O 3\nA 在圓 O 上 90°\nB 在圓 O 上 210°\nD 在圓 O 上 330°\nC(0,-3)\nA-B-C-D-A');
eq('圓心畫點、圓上的頂點不畫', r.objs.filter(o => /:dot$/.test(o.tag)).length, 1);
ok('有圓', r.objs.some(o => o.type === 'ellipse' && /:circle$/.test(o.tag)));
r = basics('直角與角', 'A(0,0) B(4,0) C(0,3) A-B-C-A\n直角 A\n角 ABC 37°\n等長 AB CD\nD(6,3)\nC-D\nAB=4');
ok('直角記號三點', r.objs.some(o => o.type === 'pen' && o.pts.length === 3));
eq('等長記號', r.objs.filter(o => o.type === 'pen' && o.pts.length === 2).length, 2);
ok('角的字', r.labels.some(l => l.text === '37°'));
basics('長方形', '長方形 ABCD 8,3\nA..C');
basics('等腰三角形與垂足（題 7）', '等腰三角形 ABC\nD 是 A 到 BC 的垂足\n等長 AB AC');
basics('鈍角三角形的高', 'A(-2,3) B(0,0) C(5,0) A-B-C-A\nD 是 A 到 BC 的垂足');
basics('邊長寫在線段上（題 1）', '三角形 ABC 6,8,7\nD 在 AB 上\nE 在 BC 上 BE=3 EC=5\nF 在 AC 上 AF:FC=1:2\nD-E-F-D');
basics('平行四邊形（圖十一）', '平行四邊形 ABCD 6,4,60°\nP 在 AD 上 1:1\nB-P');

// 照比例、置中、搬動
r = draw('A(0,0) B(10,0) C(10,1) A-B-C-A');
const xs = r.objs.flatMap(o => o.pts.map(p => p[0]));
ok('寬的圖放滿寬度', Math.max(...xs) - Math.min(...xs) > 150);
const r2 = draw('A(0,0) B(10,0) C(10,1) A-B-C-A', { dx: 7, dy: -3 });
eq('搬動', [r2.box[0] - r.box[0], r2.box[1] - r.box[1]], [7, -3]);
eq('locate 跟 box 一樣', G.locate(r.objs, 'g'), r.box);
eq('strip', G.strip(r.objs.concat([{ tag: 'x' }]), 'g').length, 1);
eq('figOf', G.figOf(r.objs[0]), 'g');
eq('分圖', G.splitFigures('A(0,0) B(1,1) A-B\n\n  \nC(0,0) D(1,1)\nC-D\n'), ['A(0,0) B(1,1) A-B', 'C(0,0) D(1,1)\nC-D']);
ok('太近', /太近/.test(G.build({ id: 'g', area, model: P('A(0,0) B(100,0) C(100.01,0) A-B') }, brl).error || ''));

// 點字：根號、分數、度
const tb = t => G.textBraille(t, { toBraille: () => '?' });
eq('數字', tb('6'), '⠼⠖');
eq('根號', [tb('√3'), tb('2√3')], ['⠜⠒⠻', '⠼⠆⠜⠒⠻']);
eq('分數', tb('1/2'), '⠹⠂⠌⠆⠼');
eq('度', tb('60°'), '⠼⠖⠴⠘⠨⠡');
eq('其他交給 toBraille', tb('x'), '?');

console.log(fail ? `\n${fail} 項沒過` : '幾何圖形檢查全部通過');
process.exit(fail ? 1 : 0);

// 坐標平面觸圖（coord-gen.js）的檢查：node tools/check-coord.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../coord-gen.js');

let fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { fail++; console.log(`✗ ${name}\n   得到 ${g}\n   應為 ${w}`); }
};
const ok = (name, cond) => { if (!cond) { fail++; console.log(`✗ ${name}`); } };

// 標記
const pm = s => C.parseMarks(s);
const p1 = pm('A(2,3) (－1，4) ○B(0,-2)');
eq('三個點', p1.items.map(i => [i.type, i.name, i.hollow]), [['point', 'A', false], ['point', '', false], ['point', 'B', true]]);
eq('負數坐標', [p1.items[1].x, p1.items[2].y], [{ n: -1, d: 1 }, { n: -2, d: 1 }]);
eq('全形括號、頓號', pm('A（1，2）、B（3，4）').items.length, 2);
const ch = pm('A(0,0) B(4,0) C(4,3) A-B-C-A').items[3];
eq('連線', [ch.type, ch.pts.map(p => p.ref)], ['chain', ['A', 'B', 'C', 'A']]);
eq('坐標連線', pm('(-1,-2)-(3,4)').items[0].pts.map(p => [p.x.n, p.y.n]), [[-1, -2], [3, 4]]);
const ln = pm('y=2x+1 y=-x y=1/2x-3 y=3 x=-2').items;
eq('直線', ln.map(i => i.type === 'vline' ? ['v', i.c.n] : [i.a.n + '/' + i.a.d, i.b.n + '/' + i.b.d]),
  [['2/1', '1/1'], ['-1/1', '0/1'], ['1/2', '-3/1'], ['0/1', '3/1'], ['v', -2]]);
eq('看不懂', pm('A(2) y=2z ㄅ').bad, ['A(2)', 'y=2z', 'ㄅ']);
eq('沒定義的名字', C.undefinedNames(pm('A(0,0) A-B').items), ['B']);
eq('空白', pm('空白').items.length, 0);

// 答案
const cfg = C.setup('-5', '5', '-5', '5', '1');
eq('答案', C.answerText(pm('A(2,3) B(-1,4) ○(1/2,0) A-B').items, cfg.style), 'A（2，3）、B（負1，4）、空心（2分之1，0）');

// 設定
ok('設定', cfg.ok && cfg.x.n === 10 && cfg.y.n === 10);
ok('除不盡', C.setup('0', '10', '0', '10', '3').error);
ok('顛倒', C.setup('5', '0', '0', '5', '1').error);
ok('太多格', C.setup('0', '40', '0', '5', '1').error);
eq('超出範圍', C.outside(pm('A(6,0) B(1,1) x=7 y=x+20 y=x').items, cfg), ['A(6,0)', 'x=7', 'y=x+20']);

// 畫
const brl = { toBraille: t => /^[A-Za-z]$/.test(t) ? '⠠⠁' : '⠼⠂⠲', brlWidth: b => [...b].length * 5 - 2, height: 5 };
const area = { x: 20, y: 32, w: 200, h: 174 };
const items = pm('A(2,3) ○B(-3,0) C(0,0) A-B y=x').items;
const r = C.build({ id: 'a', area, cfg, items, every: 'auto', grid: true, sign: true }, brl);
ok('沒有錯誤', !r.error);
ok('座標都是整數', r.objs.every(o => o.pts.every(p => Number.isInteger(p[0]) && Number.isInteger(p[1]))));
ok('標籤座標都是整數', r.labels.every(l => [l.x, l.y, l.cx, l.cy].every(Number.isInteger)));
ok('都在範圍裡', r.objs.every(o => o.pts.every(([x, y]) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h))
  && r.labels.every(l => l.x >= area.x && l.y >= area.y && l.x + brl.brlWidth(l.brl) <= area.x + area.w && l.y + 5 <= area.y + area.h));
const boxes = r.labels.map(l => [l.x, l.y, l.x + brl.brlWidth(l.brl) - 1, l.y + 4]);
ok('標籤不重疊', boxes.every((a, i) => boxes.every((b, j) => i === j || a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1])));
const tick = r.objs.filter(o => o.tag === 'cp:a:tick');
ok('刻度都一樣大', new Set(tick.map(o => Math.hypot(o.pts[1][0] - o.pts[0][0], o.pts[1][1] - o.pts[0][1]) + '/' + o.thick)).size === 1);
ok('箭頭只有正向（右、上）', r.objs.filter(o => o.type === 'arrow' && /axis/.test(o.tag)).every(o => o.pts[1][0] > o.pts[0][0] || o.pts[1][1] < o.pts[0][1]));
ok('有 x、y、O', ['x', 'y', 'O'].every(t => r.labels.some(l => l.text === t)));
ok('格線是灰色實線', r.objs.filter(o => o.tag === 'cp:a:grid').every(o => !o.dash && o.thick === 1 && o.level === 3));
ok('軸、連線是一般高度', r.objs.filter(o => o.tag !== 'cp:a:grid').every(o => !o.level));
// 格線不穿過標籤
const grid = r.objs.filter(o => o.tag === 'cp:a:grid');
ok('格線不穿過標籤', grid.every(o => boxes.every(([x0, y0, x1, y1]) => {
  const [[ax, ay], [bx, by]] = o.pts;
  return ax === bx ? !(ax >= x0 && ax <= x1 && Math.min(ay, by) <= y1 && Math.max(ay, by) >= y0) : !(ay >= y0 && ay <= y1 && Math.min(ax, bx) <= x1 && Math.max(ax, bx) >= x0);
})));
// 空心圈裡 x 軸斷開
const xa = r.objs.filter(o => o.tag === 'cp:a:axis:x');
ok('空心圈的地方 x 軸斷開', xa.length === 2);
// 正方形格子
ok('格子是正方形', Number.isInteger(r.unit) && r.unit >= 5);
// 搬過也找得回來
const loc = C.locate(r.objs, 'a');
eq('找回箭頭', [loc.x, loc.y], [r.tips.x, r.tips.y]);
const moved = C.build({ id: 'a', area, cfg, items, every: 'auto', grid: true, sign: true, dx: 5, dy: -3 }, brl);
eq('搬動', [moved.tips.x[0] - r.tips.x[0], moved.tips.x[1] - r.tips.x[1]], [5, -3]);
// 第一象限：軸在左下，數字在格子外
const q1 = C.build({ id: 'q', area, cfg: C.setup('0', '10', '0', '10', '1'), items: [], every: 'auto', grid: true, sign: true }, brl);
const xr = q1.objs.find(o => o.tag === 'cp:q:axis:xr'), gl = q1.objs.find(o => o.tag === 'cp:q:axis:y').pts[0][0];
ok('第一象限 y 數字在 y 軸左邊', q1.labels.filter(l => l.tag === 'cp:q:num' && l.y < xr.pts[0][1] - 3).every(l => l.x + brl.brlWidth(l.brl) < gl));
// 只標 1、只標點的坐標
{ const nums = (ev, m) => C.build({ id: 'e', area, cfg, items: pm(m).items, every: ev, grid: true, sign: true }, brl).labels.filter(l => l.tag === 'cp:e:num').map(l => l.text).sort();
  eq('只標 1', nums('one', ''), ['1', '1']);
  eq('只標點的坐標', nums('points', 'A(2,3) B(-4,-1) C(2,0)'), ['-1', '-4', '2', '3']); }
// 不畫格線
ok('不畫格線', !C.build({ id: 'n', area, cfg, items: [], every: 'auto', grid: false }, brl).objs.some(o => /grid/.test(o.tag)));
// 太密
ok('太密', C.build({ id: 'd', area, cfg: C.setup('0', '30', '0', '30', '1'), items: [], every: 'auto' }, brl).error);
// 剝掉
eq('剝掉', C.strip(r.objs.concat([{ tag: 'cp:z:grid' }, {}]), 'a').length, 2);
eq('屬於哪個平面', C.planeOf({ tag: 'cp:a:tick' }), 'a');

// ── 拋物線、射線、直線、虛線、y 每格、點旁邊標坐標（2026-12-25） ──
const f = q => q.n + (q.d === 1 ? '' : '/' + q.d);
const quad = s => pm(s).items.map(i => i.type === 'quad' ? [f(i.a), f(i.b), f(i.c)].join(' ') : i.type);
eq('一般式', quad('y=x²-2x-3'), ['1 -2 -3']);
eq('^2、全形', quad('ｙ＝－ｘ^2＋4 y=2x^{2}'), ['-1 0 4', '2 0 0']);
eq('頂點式', quad('y=-1/2(x-1)²+4'), ['-1/2 1 7/2']);
eq('交點式', quad('y=(x+1)(x-3)'), ['1 -2 -3']);
eq('除以數字、小數', quad('y=x²/4 y=0.5x²'), ['1/4 0 0', '1/2 0 0']);
eq('式子裡有空格', quad('y = x² - 2x - 3 V(1,-4) y=x² -2x'), ['1 -2 -3', 'point', '1 -2 0']);
eq('消掉變直線', quad('y=(x+1)²-x²'), ['line']);
eq('三次、除以 x、括號不對', pm('y=x²x y=1/x y=(x+1 y=2+').bad, ['y=x²x', 'y=1/x', 'y=(x+1 y=2+']);
eq('LaTeX 式子', quad(String.raw`y=\frac{1}{2}x^{2}-2x \(y = -\dfrac{1}{2} \left( x - 1 \right)^2 + 4\) $y=\frac{x^2}{4}$ y=\frac{-1}{2} (x-1)^{2}+\frac{-1}{2} y=\frac12x^2 y=1\frac{1}{2}x^2 y=2\cdot x^2`),
  ['1/2 -2 0', '-1/2 1 7/2', '1/4 0 0', '-1/2 1 -1', '1/2 0 0', '3/2 0 0', '2 0 0']);
{ const it = pm(String.raw`$A\left(\frac{1}{2},-\frac{3}{2}\right)$ B(1\frac{1}{4},\frac{-1}{2}) A'(1,2) \overline{AB} \overrightarrow{AB} 虛線 \(\overleftrightarrow{AB}\) A^{\prime}(0,1)`);
  eq('LaTeX 點、線', [it.bad, it.items.map(i => i.type === 'point' ? i.name + f(i.x) + ',' + f(i.y) : [i.pts.map(p => p.ref).join(''), !!i.from, !!i.to, !!i.dash])],
    [[], ['A1/2,-3/2', 'B5/4,-1/2', "A'1,2", ['AB', false, false, false], ['AB', false, true, false], ['AB', true, true, true], "A'0,1"]]); }
eq('分數後面的點不會併進式子', pm(String.raw`y=\frac{1}{2} (1,2)`).items.map(i => i.type), ['line', 'point']);
eq('不支援的 LaTeX', pm(String.raw`y=\sqrt{x}`).bad.length, 1);
eq('一次式照舊', pm('y=1又1/2x+1 y=(1/2)x').items.map(i => f(i.a)), ['3/2', '1/2']);

const lines = (m, o = {}) => {
  const c = o.cfg || cfg, res = C.build({ id: 'l', area, cfg: c, items: pm(m).items, every: 'one', grid: true, sign: true, ...o }, brl);
  const ax = res.objs.find(q => q.tag === 'cp:l:axis:y').pts[0][0], ay = res.objs.find(q => q.tag === 'cp:l:axis:x').pts[0][1], u = res.unit;
  return { res, u, ax, ay, val: ([x, y]) => [Math.round((x - ax) / u * 10) / 10, Math.round((ay - y) / u * 10) / 10], marks: res.objs.filter(q => q.tag === 'cp:l:mark') };
};
const seg = m => { const L = lines('A(1,2) B(-3,4) ' + m), l = L.marks.find(q => q.type === 'line'); return l.pts.map(L.val); };
eq('線段 A-B', seg('A-B'), [[1, 2], [-3, 4]]);
eq('射線 A-B-', seg('A-B-'), [[1, 2], [-5, 5]]);
eq('射線 -A-B', seg('-A-B'), [[5, 0], [-3, 4]]);
eq('直線 -A-B-', seg('-A-B-'), [[5, 0], [-5, 5]]);
eq('坐標寫的直線', seg('-(0,0)-(1,1)-'), [[-5, -5], [5, 5]]);
eq('虛線', lines('虛線 x=1 A(0,0) B(2,2) 虛線 A-B A..B y=x').marks.filter(q => q.type === 'line').map(q => q.dash), [true, true, true, false]);
eq('只有名字加減號不算', pm('A(0,0) -A- 虛線 A(1,1)').bad.length, 2);

{ const L = lines('y=x²-2x-3 V(1,-4)'), pens = L.marks.filter(q => q.type === 'pen');
  eq('拋物線一段', pens.length, 1);
  ok('拋物線頭尾在上緣', [pens[0].pts[0], pens[0].pts.at(-1)].every(p => L.val(p)[1] === 5));
  ok('拋物線照式子（誤差一點以內）', pens[0].pts.every(p => { const x = (p[0] - L.ax) / L.u, y = (L.ay - p[1]) / L.u; return Math.abs(y - (x * x - 2 * x - 3)) * L.u <= 1 + Math.abs(2 * x - 2) * 0.6; }));
  ok('拋物線連續', pens[0].pts.every((p, i, a) => !i || Math.max(Math.abs(p[0] - a[i - 1][0]), Math.abs(p[1] - a[i - 1][1])) <= 2)); }
eq('頂點在格子外分成兩段', lines('y=x²-8').marks.filter(q => q.type === 'pen').length, 2);
eq('整條在範圍外', C.outside(pm('y=x²+9 y=x²').items, cfg), ['y=x²+9']);
ok('空心圈裡斷開', lines('y=x² ○(0,0)').marks.filter(q => q.type === 'pen').length === 2);

const dots = (m, o) => lines(m, o).marks.filter(q => q.type === 'ellipse').length;
eq('自動標頂點：關、開、已經有', [dots('y=x²-1'), dots('y=x²-1', { vertex: true }), dots('y=x²-1 V(0,-1)', { vertex: true })], [0, 1, 1]);
eq('頂點的答案', C.answerText(C.withVertices(pm('y=x²-x').items, cfg)), '（2分之1，負4分之1）');
eq('頂點在外提醒', lines('y=x²-8', { vertex: true }).res.notes.length, 1);

const lab = (m, o) => lines(m, o).res.labels.filter(l => l.tag === 'cp:l:mark');
eq('只標名字', lab('A(-3,4)').map(l => l.text), ['A']);
eq('標坐標', lab('A(-3,4) 標座標 B(1,2)').map(l => l.text), ['A(-3,4)', 'B']);
eq('坐標點字', lab('A(-3,4) (1/2,0)', { ptLabel: 'coord' }).map(l => l.brl), ['⠠⠁⠷⠤⠒⠠⠀⠲⠾', '⠷⠹⠂⠌⠆⠼⠠⠀⠴⠾']);
{ const L = lines('A(0,0) A(0,1) B(1,0) C(1,1) D(0,-1) E(-1,0) F(-1,-1) G(-1,1) H(1,-1)', { ptLabel: 'coord' });
  ok('放不下時只標名字並提醒', L.res.notes.some(n => /放不下/.test(n)) && 'BCDEFGH'.split('').every(n => L.res.labels.some(l => l.text.startsWith(n)))); }
// 線往右上走時，名字換到別的角
{ const L = lines('A(1,1) y=x'), b = lab('A(1,1) y=x')[0], at = L.marks.find(q => q.type === 'ellipse').pts; ok('名字避開直線', b.x + 7 < at[0][0] || b.y > at[1][1]); }

eq('只標 1 放不下時標旁邊', lines('y=x²-2x-3 虛線 x=1').res.labels.filter(l => l.tag === 'cp:l:num').map(l => l.text), ['2', '1']);

const c2 = C.setup('-4', '4', '0', '16', '1', '2');
eq('y 每格', [c2.x.n, c2.y.n], [8, 8]);
{ const L = lines('y=x² A(2,4)', { cfg: c2, every: 'auto' });
  const e = L.marks.find(q => q.type === 'ellipse').pts, mid = [(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2];
  eq('y 每格 2 時 (2,4) 在第 2 格', L.val(mid), [2, 2]);
  ok('曲線通過 (2,4)', L.marks.find(q => q.type === 'pen').pts.some(p => Math.hypot(p[0] - mid[0], p[1] - mid[1]) <= 1.5));
  ok('y 數字 16', L.res.labels.some(l => l.text === '16')); }
eq('y 每格空白跟 x 一樣', C.setup('-5', '5', '-5', '5', '1', ''), cfg);
ok('y 每格除不盡', C.setup('0', '4', '0', '5', '1', '2').error);
ok('座標都是整數（新標記）', lines('y=1/3x²-2 A(1,2) B(-2,1) -A-B- 虛線 y=-x²+4', { vertex: true }).res.objs.every(q => q.pts.every(p => p.every(Number.isInteger))));

console.log(fail ? `${fail} 項不通過` : '全部通過');
process.exit(fail ? 1 : 0);

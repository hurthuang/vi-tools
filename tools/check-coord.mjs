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
ok('格線不在標籤的地方切斷（搬走標籤才補得回來）', C.build({ id: 'g', area, cfg, items: [], every: '1', grid: true, sign: true }, brl).objs.filter(o => o.tag === 'cp:g:grid').length === cfg.x.n + cfg.y.n);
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
eq('三次、除以 x、括號不對', pm('y=x²x y=1/x y=(x+1 y=2+').bad, ['y=(x+1 y=2+']);
eq('LaTeX 式子', quad(String.raw`y=\frac{1}{2}x^{2}-2x \(y = -\dfrac{1}{2} \left( x - 1 \right)^2 + 4\) $y=\frac{x^2}{4}$ y=\frac{-1}{2} (x-1)^{2}+\frac{-1}{2} y=\frac12x^2 y=1\frac{1}{2}x^2 y=2\cdot x^2`),
  ['1/2 -2 0', '-1/2 1 7/2', '1/4 0 0', '-1/2 1 -1', '1/2 0 0', '3/2 0 0', '2 0 0']);
{ const it = pm(String.raw`$A\left(\frac{1}{2},-\frac{3}{2}\right)$ B(1\frac{1}{4},\frac{-1}{2}) A'(1,2) \overline{AB} \overrightarrow{AB} 虛線 \(\overleftrightarrow{AB}\) A^{\prime}(0,1)`);
  eq('LaTeX 點、線', [it.bad, it.items.map(i => i.type === 'point' ? i.name + f(i.x) + ',' + f(i.y) : [i.pts.map(p => p.ref).join(''), !!i.from, !!i.to, !!i.dash])],
    [[], ['A1/2,-3/2', 'B5/4,-1/2', "A'1,2", ['AB', false, false, false], ['AB', false, true, false], ['AB', true, true, true], "A'0,1"]]); }
eq('分數後面的點不會併進式子', pm(String.raw`y=\frac{1}{2} (1,2)`).items.map(i => i.type), ['line', 'point']);
eq('不支援的 LaTeX', pm(String.raw`y=\int{x}`).bad.length, 1);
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
eq('頂點的答案', C.answerText(C.withAuto(pm('y=x²-x').items, cfg, { vertex: true }).items), '頂點（2分之1，負4分之1）');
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

// ── 圓錐曲線（2026-12-25） ──
const con = s => { const i = pm(s).items[0]; return !i ? pm(s).why[0] : i.type === 'conic' ? [i.kind, f(i.h), f(i.k), f(i.p), f(i.q)].join(' ') : i.type === 'line' ? 'line ' + f(i.a) + ' ' + f(i.b) : i.type === 'vline' ? 'vline ' + f(i.c) : [i.type, f(i.a), f(i.b), f(i.c)].join(' '); };
eq('圓', [con('x²+y²=9'), con('(x-1)²+(y+2)²=5'), con('x²+y²-2x-4y-4=0')], ['circle 0 0 9 9', 'circle 1 -2 5 5', 'circle 1 2 9 9']);
eq('橢圓', [con('x²/9+y²/4=1'), con('(x-1)²/9 + (y+2)²/16 = 1'), con('4x²+9y²=36')], ['ellipse 0 0 9 4', 'ellipse 1 -2 9 16', 'ellipse 0 0 9 4']);
eq('雙曲線', [con('x²/9-y²/4=1'), con('y²/4-x²/9=1')], ['hyper 0 0 9 -4', 'hyper 0 0 -9 4']);
eq('拋物線', [con('y²=4x'), con('(y-1)²=8(x+2)'), con('x=y²'), con('x²=4y')], ['hquad 1/4 0 0', 'hquad 1/8 -1/4 -15/8', 'hquad 1 0 0', 'quad 1/4 0 0']);
eq('直線一般式', [con('2x+3y=6'), con('2x=5')], ['line -2/3 2', 'vline 5/2']);
eq('LaTeX', [con(String.raw`\frac{x^{2}}{9}+\frac{y^{2}}{4}=1`), con(String.raw`$\frac{(x-1)^2}{9} - \frac{y^2}{4} = 1$`)], ['ellipse 0 0 9 4', 'hyper 1 0 9 -4']);
ok('不能畫的有原因', ['xy=0', 'x²+xy+y²=1', 'x²+y²=-1', 'x²+y²=0', 'x²=4', 'y=sin', 'y=2z', 'y=√x²', 'y=sin x/2', 'y=(x+1', 'y=|x', 'y=log_1 x', 'y=sin^{-1}x', '2y=2^x', 'x²+y²=√5'].every(s => pm(s).why.length === 1));
const D3 = v => Math.round(v.n / v.d * 1000) / 1000;
eq('根號坐標', pm(String.raw`F(√5,0) (-2√3,1+√2) (\frac{\sqrt{5}}{2},-\sqrt5) (根號3,1)`).items.map(i => [D3(i.x), D3(i.y)]), [[2.236, 0], [-3.464, 2.414], [1.118, -2.236], [1.732, 1]]);
eq('根號坐標點字', lab('F(√5,-2√3) 標坐標 (1-√5/2,3) 標坐標').map(l => l.brl), ['⠠⠁⠷⠜⠢⠻⠠⠀⠤⠆⠜⠒⠻⠾', '⠷⠂⠤⠹⠜⠢⠻⠌⠆⠼⠠⠀⠒⠾']);
eq('根號答案', C.answerText(pm('F(-√5,1+√2/2)').items), 'F（負根號5，1加2分之根號2）');
const auto = (m, o, c = C.setup('-9', '9', '-9', '9', '1')) => { const a = C.withAuto(pm(m).items, c, o); return [a.items.filter(i => i.kind && i.type === 'point').map(i => i.kind + i.xs + ',' + i.ys).join(' '), a.missed.join()]; };
eq('橢圓的頂點、中心、焦點', auto('x²/9+y²/4=1', { vertex: true, center: true, focus: true })[0], '頂點-3,0 頂點3,0 頂點0,-2 頂點0,2 中心0,0 焦點-√5,0 焦點√5,0');
eq('直的橢圓的焦點', auto('(x-1)²/9+(y+2)²/25=1', { focus: true })[0], '焦點1,-6 焦點1,2');
eq('雙曲線的焦點', [auto('x²/9-y²/16=1', { focus: true })[0], auto('y²/4-(x-1)²/8=1', { vertex: true, focus: true })[0]], ['焦點-5,0 焦點5,0', '頂點1,-2 頂點1,2 焦點1,-2√3 焦點1,2√3']);
eq('圓只有圓心', auto('(x-1)²+y²=4', { vertex: true, center: true, focus: true })[0], '圓心1,0');
eq('拋物線的焦點', [auto('y²=4x', { focus: true })[0], auto('y=1/4x²', { focus: true })[0]], ['焦點1,0', '焦點0,1']);
eq('準線、漸近線', [C.withAuto(pm('y²=4x').items, cfg, { directrix: true }).items[1].c, C.withAuto(pm('x²/9-y²/4=1').items, cfg, { asym: true }).items.slice(1).map(i => D3(i.a))], [{ n: -1, d: 1 }, [0.667, -0.667]]);
eq('在範圍外的提醒', auto('x²/64+y²/4=1', { vertex: true, focus: true }, cfg)[1], '頂點,焦點');
eq('已經有的不重複', auto('x²/9+y²/4=1 F(√5,0)', { focus: true })[0], '焦點-√5,0');
// 曲線照式子：每一點代回去，離曲線一點以內（用梯度估距離）
for (const [m, F, n] of [
  ['x²+y²=9', (x, y) => x * x + y * y - 9, 1], ['(x-1)²/9+(y+1)²/4=1', (x, y) => (x - 1) ** 2 / 9 + (y + 1) ** 2 / 4 - 1, 1],
  ['x²/4-y²/9=1', (x, y) => x * x / 4 - y * y / 9 - 1, 2], ['y²/4-x²=1', (x, y) => y * y / 4 - x * x - 1, 2],
  ['y²=4x', (x, y) => y * y - 4 * x, 1], ['(x-4)²+y²=9', (x, y) => (x - 4) ** 2 + y * y - 9, 1]]) {
  const L = lines(m), pens = L.marks.filter(q => q.type === 'pen'), e = 1e-4;
  ok(`${m} 段數 ${pens.length}`, pens.length === n || m.startsWith('(x-4)') && pens.length <= 2);
  ok(`${m} 照式子`, pens.every(q => q.pts.every(p => {
    const x = (p[0] - L.ax) / L.u, y = (L.ay - p[1]) / L.u, g = Math.hypot((F(x + e, y) - F(x, y)) / e, (F(x, y + e) - F(x, y)) / e);
    return Math.abs(F(x, y)) / g * L.u <= 1; })));
  ok(`${m} 連續、在格子裡`, pens.every(q => q.pts.every((p, i, a) => (!i || Math.max(Math.abs(p[0] - a[i - 1][0]), Math.abs(p[1] - a[i - 1][1])) <= 1) && Math.abs(p[0] - L.ax) <= 5 * L.u && Math.abs(p[1] - L.ay) <= 5 * L.u)));
}
{ const o = (m, x) => lines(m, x).res.labels.filter(l => l.text === 'O').length;
  eq('O 避開線', [o('y=x'), o('y=x y=-x'), lines('x²/4-y²/4=1', { asym: true }).res.notes.length], [1, 0, 1]); }
eq('曲線在範圍外', C.outside(pm('x²+y²=100 x²/49-y²=1 y²=4x').items, cfg), ['x²+y²=100', 'x²/49-y²=1']);
ok('每格不同時圓變形的提醒', lines('x²+y²=9', { cfg: C.setup('-4', '4', '-8', '8', '1', '2') }).res.notes.some(n => /橢圓/.test(n)));

// ── 一行一項、空一行換下一題 ──
eq('分題', C.splitProblems('y=x²\r\nA(1,1)\r\n\r\n　\nx²+y²=9\n\n'), ['y=x²\nA(1,1)', 'x²+y²=9']);
eq('一行一項', pm('A(0,0)\nB(3,0) C(1,1)\n-A-B-\n虛線 x=1\ny = x² - 2\n-(0,0)-(1,1)').items.map(i => i.type), ['point', 'point', 'point', 'chain', 'vline', 'quad', 'chain']);
eq('同一行的拆成一行一項', C.toLines('y=x²-2x-3 V(1,-4) 標坐標、虛線 x=1 -A-B-'), 'y=x²-2x-3\nV(1,-4) 標坐標\n虛線 x=1\n-A-B-');
eq('LaTeX、已經分行的不動', [C.toLines(String.raw`\frac12 x=y A(1,1)`), C.toLines('A(1,1) B(2,2)\ny=x')], [String.raw`\frac12 x=y A(1,1)`, 'A(1,1) B(2,2)\ny=x']);

// ── 自動範圍 ──
const ar = (m, o) => { const a = C.autoRange(pm(m).items, o); return `${a.xFrom}~${a.xTo} ${a.yFrom}~${a.yTo} ${a.step}${a.yStep && '/' + a.yStep}`; };
eq('自動範圍：預設', [ar(''), ar('A(1,2) B(-3,4)'), ar('y=x²-2x-3 V(1,-4)'), ar('x²/16+y²/9=1'), ar('y²=4x')], Array(5).fill('-5~5 -5~5 1'));
eq('自動範圍：放大', [ar('A(8,3)'), ar('A(5,5)'), ar('y=x²-8x'), ar('y=x²-100'), ar('A(20,30)')], ['-5~9 -7~7 1', '-5~6 -5~6 1', '-6~14 -18~2 2', '-60~60 -110~10 10', '-6~26 -2~32 2']);
eq('自動範圍：不補格子', [ar('A(8,3)', { noPad: true }), ar('y=x²-100', { noPad: true })], ['-5~9 -5~5 1', '-20~20 -110~10 10']);
eq('自動範圍：短的方向補格子（2026-12-27 使用者回報左右窄）', [ar('y=1/10x²-2x-3 y=2x+1', { cross: true, noPad: true }), ar('y=1/10x²-2x-3 y=2x+1', { cross: true })], ['-10~50 -20~90 10', '-30~70 -20~90 10']);
// 補了格子不會讓格子變小
{ const unit = (m, o) => { const items = pm(m).items, a = C.autoRange(items, { area, cross: true, ...o }), c = C.setup(a.xFrom, a.xTo, a.yFrom, a.yTo, a.step, a.yStep); return C.build({ id: 'u', area, cfg: c, items, every: 'one' }, brl).unit; };
  for (const m of ['', 'A(8,3)', 'A(15,3)', 'A(-14,0)', 'A(100,0)', 'A(1500,2)', 'A(3,15)', 'y=x²-100', 'y=x²-8x', 'y=1/100x+5', 'x²/64+y²/4=1', 'y=x³-12x', 'y=2^(x-10)', 'y=√(x-6)', 'y=1/10x²-2x-3 y=2x+1', 'y=x²-2x-3 y=2x+1', 'y=50x+100', 'x=200 y=3', 'y²=4x x=9'])
    { const [u, v] = [unit(m), unit(m, { noPad: true })]; ok(`補格子不變小 ${m}：${v} → ${u}`, u >= v); } }
eq('自動範圍：可以不同', [ar('y=x²-100', { freeStep: true }), ar('y=x³-12x', { freeStep: true }), ar('y=2^(x-10)', { freeStep: true }), ar('A(8,3)', { freeStep: true })], ['-12~12 -110~10 2/10', '-5~5 -20~20 1/5', '-2~12 -5~5 2/1', '-5~9 -5~5 1']);
eq('自動範圍：有交點也一樣（2026-12-27 使用者回報比例變了）', [ar('y=x²-2x-3 y=2x+1', { cross: true }), ar('y=x²-2x-3 y=2x+1', { cross: true, freeStep: true })], ['-8~9 -5~12 1', '-5~6 -6~12 1/2']);
{ const thin = (m, o = {}) => { const items = pm(m).items, a = C.autoRange(items, o), c = C.setup(a.xFrom, a.xTo, a.yFrom, a.yTo, a.step, a.yStep); return C.build({ id: 't', area, cfg: c, items, every: 'one', autoRange: true, ...o }, brl).notes.filter(n => /圖太/.test(n)).map(n => n[2]).join(); };
  eq('圖太窄、太扁的提醒', [thin('y=x²-100'), thin('y=x²-100', { freeStep: true }), thin('A(100,0)'), thin('y=x²'), thin('y=sin x')], ['窄', '', '扁', '', '']); }
eq('自動範圍：圓每格一樣', C.autoRange(pm('x²+y²=400 A(1,60)').items).yStep, '');
{ const R2 = ['', 'y=x²', 'y=100x²', 'y=1/100x²', 'y=x²-20x+100', 'y=-2(x-30)²+7', 'x²/64+y²/4=1', 'x²/9-y²/16=1', 'y²/4-(x-1)²/8=1', '(y-1)²=8(x+2)', 'y=2x+1', 'y=50x+100', 'y=1/100x+5', 'x=-2', 'x=200 y=3', '2x+3y=600', 'A(1000,-3) B(-20,√5) A-B', 'x²+y²=10000', 'x²/10000-y²=1', 'y=x²-12 F(√5,0)'];
  for (const m of R2) for (const o of [{}, { vertex: true, center: true, focus: true, directrix: true, asym: true }]) {
    const items = pm(m).items, a = C.autoRange(items, o), c = C.setup(a.xFrom, a.xTo, a.yFrom, a.yTo, a.step, a.yStep);
    ok(`自動範圍 ${m || '空白'}：設定 ${c.error}`, c.ok);
    if (!c.ok) continue;
    eq(`自動範圍 ${m}：都在範圍裡`, C.outside(items, c), []);
    eq(`自動範圍 ${m}：自動標出都標得到`, C.withAuto(items, c, o).missed, []);
    ok(`自動範圍 ${m}：畫得出來`, !C.build({ id: 'r', area, cfg: c, items, every: 'one', ...o }, brl).error);
  } }

// ── 一般函數、限制 x 的範圍 ──
{ const F = (src, xs) => { const it = pm(src).items[0]; if (!it) return pm(src).why[0] || '看不懂'; const g = it.type === 'line' ? x => D3(it.a) * x + D3(it.b) : it.f; return [it.type, ...xs.map(x => { const v = g(x); return Number.isFinite(v) ? Math.round(v * 1000) / 1000 + 0 : null; })]; };
  const T = [
    ['y=2^x', [0, 3, -1], 1, 8, 0.5], ['y=2^-x', [1], 0.5], ['y=2^(x+1)-3', [1], 1], ['y = 2 ^ x - 1', [2], 3], ['y=(1/2)^x', [2], 0.25], ['y=-2^x', [2], -4], ['y=e^x', [0, 1], 1, 2.718], ['y=e^(-x^2)', [0, 1], 1, 0.368], ['y=3*2^x', [2], 12], ['y=1/2^x', [2], 0.25],
    ['y=log x', [10, 100, 0], 1, 2, null], ['y=log_2 x', [8, -1], 3, null], ['y=log₂x', [8], 3], ['y=log_(1/2) x', [8], -3], ['y=log_2(x-1)', [9], 3], ['y=ln x', [1], 0], ['y=2log x+1', [10], 3], ['y=log_2 x-1', [8], 2],
    ['y=√x', [4, -1], 2, null], ['y=√(x-1)', [5], 2], ['y=2√x+1', [9], 7], ['y=根號(4-x²)', [0, 2], 2, 0], ['y=∛x', [-8], -2], ['y=³√x', [27], 3], ['y=-√x', [4], -2],
    ['y=|x|', [-3], 3], ['y=|x-1|', [-3], 4], ['y=||x|-2|', [1, 3], 1, 1], ['y=|x-1|+|x+1|', [0, 3], 2, 6], ['y=2|x| - 3', [2], 1], ['y=x|x|', [-2], -4], ['y=-|x|+2', [1], 1], ['y=|x²-4|', [0], 4],
    ['y=x³', [2], 8], ['y=x^3-3x', [2], 2], ['y=x³ - 3x + 1', [1], -1], ['y=(x-1)(x+1)(x-2)', [0], 2], ['y=x⁴', [2], 16], ['y=x^20', [1], 1], ['y=x²x', [3], 27], ['y=-x³', [2], -8],
    ['y=1/x', [2, 0], 0.5, null], ['y=1/(x-1)+2', [2], 3], ['y=(x+1)/(x-1)', [3], 2], ['y=1/x²', [2], 0.25], ['xy=6', [2, 0], 3, null], ['xy-2x+y=0', [1], 1], ['y=6/x', [3], 2],
    ['y=sin x', [0, Math.PI / 2], 0, 1], ['y=2sin x+1', [Math.PI / 2], 3], ['y=2 sin 2x', [Math.PI / 4], 2], ['y=sin(x/2)', [Math.PI], 1], ['y=(sin x)/2', [Math.PI / 2], 0.5], ['y=sin²x', [Math.PI / 2], 1], ['y=sin² x+cos² x', [1], 1], ['y=sin(x)²', [1], 0.708], ['y=sin x cos x', [Math.PI / 4], 0.5], ['y=x sin x', [Math.PI / 2], 1.571], ['y=cos(x-π/2)', [Math.PI / 2], 1], ['y=sin πx', [0.5], 1], ['y=tan x', [Math.PI / 4], 1], ['y=-cos x', [0], -1], ['y=cos -x', [0], 1], ['y=arcsin x', [1], 1.571], ['y=sin 2(x+1)', [0], 0.909], ['f(x)=2^x', [3], 8], ['2^x=y', [3], 8],
    [String.raw`y=2^{x+1}`, [1], 4], [String.raw`$y=\sqrt{x-1}$`, [5], 2], [String.raw`\(y=\log_{2} x\)`, [8], 3], [String.raw`y=\log_2(x+1)`, [7], 3], [String.raw`y=\left|x-1\right|`, [-1], 2], [String.raw`y=\frac{1}{x-1}`, [3], 0.5], [String.raw`y=\sin\frac{x}{2}`, [Math.PI], 1], [String.raw`y=\sin \frac{\pi}{2}x`, [1], 1], [String.raw`y=\left(\frac{1}{2}\right)^{x}`, [2], 0.25], [String.raw`y=\sqrt[3]{x}`, [8], 2], [String.raw`y=x^{3}-3x`, [2], 2], [String.raw`y=\sqrt{\frac{x}{2}}`, [8], 2], [String.raw`y=\sin^{2}x`, [Math.PI / 2], 1], [String.raw`y=2^{\frac{x}{2}}`, [4], 4]];
  for (const [src, xs, ...want] of T) { eq('函數 ' + src, F(src, xs), ['func', ...want].map((v, i) => i ? v : pm(src).items[0]?.type === 'line' && src.includes('cos²') ? 'line' : v)); eq('函數 ' + src + ' 只有一項', [pm(src).items.length, pm(src).bad.length], [1, 0]); } }
eq('還是直線、拋物線', ['y=√3x', 'y=2(x+1)', 'y=x²', 'y=π', 'y=√3x+√2'].map(s => pm(s).items[0].type), ['line', 'line', 'quad', 'line', 'line']);
eq('同一行好幾個', pm('y=sin x y=cos x、y=|x| y=2^x A(1,2) -(0,0)-(1,1)-').items.map(i => i.type), ['func', 'func', 'func', 'func', 'point', 'chain']);
const dom = m => pm(m).items.map(i => !i.dom ? '' : ['lo', 'hi'].map(k => i.dom[k] ? D3({ n: i.dom[k].v, d: 1 }) + (i.dom[k].closed ? '=' : '') : '').join('~'));
eq('x 的範圍', [dom('y=x² (0<=x<3)'), dom('y=x²（0≦x≦3）'), dom('y=x², x>=0'), dom('y=2x+1 -1 <= x < 2'), dom('y=√x{x>1}'), dom('y=sin x (0≤x≤2π)'), dom('y=sin x，-π/2<x<1/2π'), dom('y=x² 3>x>1'), dom('y=x² 2<x'), dom(String.raw`y=x^2, \frac{1}{2}\le x\le 3`), dom(String.raw`$y=2^x \quad (0\leq x<\sqrt{5})$`), dom('y=x² (x<1) y=2-x (x≥1)')].map(a => a.join('/')),
  ['0=~3', '0=~3=', '0=~', '-1=~2', '1~', '0=~6.283=', '-1.571~1.571', '1~3', '2~', '0.5=~3=', '0=~2.236', '~1/1=~']);
ok('範圍的錯誤有說明', ['x≥0', 'x²+y²=9 (x>0)', 'y=x² (3<x<1)', 'y=x² (0<x>3)', 'A(1,2) x>0', 'y=x² (a<x<1)', 'y=x² x>0 x<3', 'y=x²\nx>0'].every(s => pm(s).why.length === 1));
eq('範圍跟著式子拆行', C.toLines('y=x² (x<1)、y=2-x x>=1 A(1,1)'), 'y=x² (x<1)\ny=2-x (x≥1)\nA(1,1)');
eq('拆行後再讀一樣', dom(C.toLines('y=x² -1<=x<1 y=2-x x>=1')), ['-1=~1', '1=~']);
{ const E = m => { const L = lines(m); return L.marks.filter(q => q.type === 'ellipse').map(q => L.val([(q.pts[0][0] + q.pts[1][0]) / 2, (q.pts[0][1] + q.pts[1][1]) / 2]).join(',') + (q.fill ? '●' : '○')).sort(); };
  eq('端點', [E('y=x² (0<=x<2)'), E('y=x² (x<1) y=2-x (x>=1)'), E('y=x (x<1) y=3 (x>1)'), E('y=1/x (x>0)'), E('y=x² (x≤3)'), E('y=2x (0<x<1) A(1,2)')], [['0,0●', '2,4○'], ['1,1●'], ['1,1○', '1,3○'], [], [], ['0,0○', '1,2●']]);
  eq('不畫端點', [dots('y=sin x (0≤x<3)', { ends: false }), dots('y=sin x (0≤x<3)'), dots('y=x² (0≤x≤2) A(1,1)', { ends: false })], [0, 2, 1]);
  eq('端點不算答案', C.answerText(pm('y=x² (0≤x≤2) A(1,1)').items), 'A（1，1）');
  eq('頂點不在範圍裡不標', [dots('y=x² (1≤x≤2)', { vertex: true }), dots('y=x² (-1≤x≤2)', { vertex: true })], [2, 3]); }
{ const pens = m => lines(m).marks.filter(q => q.type === 'pen').length;
  eq('斷開的段數', ['y=1/x', 'y=tan x', 'y=log x', 'y=√x', 'y=2^x', 'y=x³-9x', 'y=1/x²', 'y=x² (0<x<2)', 'y=√(x²-4)'].map(pens), [2, 5, 1, 1, 1, 3, 2, 1, 2]); }
for (const [m, F] of [['y=2^x', x => 2 ** x], ['y=1/x', x => 1 / x], ['y=x³-3x', x => x ** 3 - 3 * x], ['y=tan x', Math.tan], ['y=√x', Math.sqrt], ['y=log_2 x', Math.log2], ['y=3sin 4x', x => 3 * Math.sin(4 * x)], ['y=|x²-4|', x => Math.abs(x * x - 4)], ['y=√(9-x²) (-2≤x≤3)', x => Math.sqrt(9 - x * x)]]) {
  const L = lines(m), pens = L.marks.filter(q => q.type === 'pen'), e = 0.6 / L.u;
  ok(m + ' 照式子', pens.every(q => q.pts.every(p => { const x = (p[0] - L.ax) / L.u, y = (L.ay - p[1]) / L.u; const vs = [-1, -.5, 0, .5, 1].map(t => F(x + t * e)); const near = vs.filter(Number.isFinite); const lo = Math.min(...near) - e, hi = Math.max(...near) + e; return near.length && y >= lo - 1e-9 && y <= hi + 1e-9 || near.length < 5; })));
  ok(m + ' 連續、在格子裡', pens.every(q => q.pts.every((p, i, a) => (!i || Math.max(Math.abs(p[0] - a[i - 1][0]), Math.abs(p[1] - a[i - 1][1])) <= 2) && Math.abs(p[0] - L.ax) <= 5 * L.u && Math.abs(p[1] - L.ay) <= 5 * L.u)));
}
eq('√x 從原點開始', lines('y=√x').marks.find(q => q.type === 'pen').pts[0].join(), (L => [L.ax, L.ay].join())(lines('y=√x')));
eq('範圍外', C.outside(pm('y=2^x+9 y=x² (x>7) y=√(x-8) y=x').items, cfg), ['y=2^x+9', 'y=x² (x>7)', 'y=√(x-8)']);
// π 的軸
{ const c = C.setup('-2π', '2π', '-2', '2', 'π/2', '1');
  eq('π 的軸', [c.x.n, D3(c.x.to), c.y.n], [8, 6.283, 4]);
  const L = (m, o) => C.build({ id: 'l', area, cfg: c, items: pm(m).items, every: 1, grid: true, sign: true, ...o }, brl).labels;
  const nums = (m, o) => L(m, o).filter(l => l.tag === 'cp:l:num' && /π/.test(l.text));
  eq('π 的數字', nums('').map(l => l.text + ' ' + l.brl), ['-2π ⠤⠼⠆⠨⠏', '-3π/2 ⠤⠹⠒⠨⠏⠌⠆⠼', '-π ⠤⠨⠏', '-π/2 ⠤⠹⠨⠏⠌⠆⠼', 'π/2 ⠹⠨⠏⠌⠆⠼', 'π ⠨⠏', '3π/2 ⠹⠒⠨⠏⠌⠆⠼', '2π ⠼⠆⠨⠏']);
  ok('曲線穿過 π 還是標得到', ['y=sin x', 'y=tan x', 'y=cos x'].every(m => ['π', '-π', '2π'].every(t => nums(m, { every: 'auto' }).some(l => l.text === t))));
  eq('只標點的坐標', nums('A(π/2,1) B(-π,0)', { every: 'points' }).map(l => l.text), ['-π', 'π/2']);
  eq('π 的坐標', L('(3π/2,-1) 標坐標').find(l => l.tag === 'cp:l:mark').brl, '⠷⠹⠒⠨⠏⠌⠆⠼⠠⠀⠤⠂⠾');
  eq('邊上的點在範圍裡', C.outside(pm('A(2π,0) B(-2π,2) y=sin x').items, c), []);
  eq('π 的答案', C.answerText(pm(String.raw`A(\frac{\pi}{2},1) B(-2π,0)`).items), 'A（2分之π，1）、B（負2π，0）');
  ok('混用的錯誤', C.setup('-5', '5', '-2', '2', 'π/2').error && !C.setup('0', '2π', '-2', '2', 'π/2').error); }
eq('自動範圍：函數', ['y=2^x', 'y=log_2 x', 'y=√(x-6)', 'y=1/x', 'y=1/(x-6)+8', 'y=x³-12x', 'y=|x-7|', 'y=2^(x-10)', 'y=x² (0≤x≤3)', 'y=2x+1 (0≤x≤10)', 'y=sin πx'].map(m => ar(m)),
  ['-5~5 -5~5 1', '-5~5 -5~5 1', '-5~10 -7~7 1', '-5~5 -5~5 1', '-5~10 -5~9 1', '-18~18 -18~18 2', '-5~8 -5~8 1', '-5~12 -8~8 1', '-7~7 -5~10 1', '-6~16 -2~22 2', '-5~5 -5~5 1']);
eq('自動範圍：三角函數', ['y=sin x', 'y=3cos 2x', 'y=sin(x/2)', 'y=tan x', 'y=sin x (0≤x≤2π)', 'y=2sin 3x+1', 'y=x (0≤x≤π)'].map(m => ar(m)),
  ['-2π~2π -2~2 π/2/1', '-π~π -4~4 π/4/1', '-4π~4π -2~2 π/1', '-2π~2π -4~4 π/2/1', '-π/2~5π/2 -2~2 π/2/1', '-2π/3~2π/3 -2~4 π/6/1', '-π/2~3π/2 -2~4 π/2/1']);
for (const m of ['y=2^x', 'y=100*2^x', 'y=2^(x-10)', 'y=log x', 'y=ln(x-50)', 'y=1/(x-1/3)²', 'y=1/x', 'xy=1000', 'y=x³-300x', 'y=√(100-x²)', 'y=sin x', 'y=sin 50x', 'y=sin(x/100)', 'y=tan 2x', 'y=sec x', 'y=x sin x', 'y=1000sin x', 'y=sin πx/1'.replace('/1', ''), 'y=e^(-x²)', 'y=x² (100≤x≤200)', 'y=2^x (x≤-3)', 'y=sin x (0≤x≤20π)', 'y=1/x (0<x<3)', 'y=x (x<0) y=sin x (0≤x≤π) y=2 (x>π)', 'y=arctan x', 'y=sin(1/x)', 'y=sin x A(100,2)', 'y=x²-3 (x>π/3)']) {
  const items = pm(m).items, a = C.autoRange(items), c = C.setup(a.xFrom, a.xTo, a.yFrom, a.yTo, a.step, a.yStep);
  ok('自動範圍 ' + m + '：' + JSON.stringify(a) + c.error, c.ok && c.x.n <= 30 && c.y.n <= 17);
  if (!c.ok) continue;
  eq('自動範圍 ' + m + '：看得到', C.outside(items, c), []);
  const t0 = Date.now(), r = C.build({ id: 'r', area, cfg: c, items, every: 'one', sign: true }, brl);
  ok('自動範圍 ' + m + '：畫得出來 ' + r.error + JSON.stringify(a), !r.error && Date.now() - t0 < 1500 && r.objs.every(q => q.pts.every(p => p.every(Number.isInteger))));
}

// ── 式子中間的空格 ──
for (const [m, x, y] of [['y=log_2 3x', 1, Math.log2(3)], ['y=log_10 2x', 1, Math.log10(2)], ['y=sin^3 2x', 1, Math.sin(2) ** 3], ['y=√2 x', 2, 2 * Math.SQRT2], ['y=2^3 x', 2, 16], ['y=1/2 x', 4, 2], ['y=2 (x-1)²', 3, 8], ['y=2 |x|', -3, 6], ['y=3 √x', 4, 6]]) {
  const r = pm(m), it = r.items[0], v = it && (it.type === 'func' ? it.f(x) : (it.type === 'quad' ? C.toTex && ((it.a.n / it.a.d) * x + it.b.n / it.b.d) * x + it.c.n / it.c.d : (it.a.n / it.a.d) * x + it.b.n / it.b.d));
  ok('空格：' + m + ' → ' + v, r.items.length === 1 && !r.bad.length && Math.abs(v - y) < 1e-9);
}
eq('分開的標記不會接起來', pm('y=2 x=1 (0,3) y=x x²+y²=9 A(1,2)').items.length, 6);
// ── 插入式子 ──
{ const F = (id, v) => C.fromTemplate(id, v), P = { '1/2': 0.5, '-1/2': -0.5, '√3': Math.sqrt(3), '-√2': -Math.SQRT2, 'π/2': Math.PI / 2, '1+√2': 1 + Math.SQRT2, e: Math.E }, num = s => s in P ? P[s] : +s;
  const fx = {
    line: (x, a, b) => a * x + b, quad: (x, a, h, k) => a * (x - h) ** 2 + k, quadg: (x, a, b, c) => a * x * x + b * x + c, cubic: (x, a, b, c, d) => a * x ** 3 + b * x * x + c * x + d, inv: (x, a, h, k) => a / (x - h) + k,
    abs: (x, a, h, k) => a * Math.abs(x - h) + k, sqrt: (x, a, h, k) => a * Math.sqrt(x - h) + k, exp: (x, a, b, h, k) => a * b ** (x - h) + k, log: (x, a, b, h, k) => a * Math.log(x - h) / Math.log(b) + k, trig: (x, a, b, c, d) => a * Math.sin(b * x + c) + d };
  const any = ['0', '1', '-1', '2', '-3', '1/2', '-1/2', '√3', '-√2', 'π/2', '1+√2', '0.5'];
  let seed = 7; const pick = a => a[(seed = (seed * 1103515245 + 12345) % 2147483648) % a.length];
  let bad = [], count = 0;
  for (const [id, f] of Object.entries(fx)) for (let j = 0; j < 150; j++) {
    const T = C.TEMPLATES.find(t => t.id === id), v = {};
    for (const [k] of T.fields) v[k] = pick(k === 'b' && /exp|log/.test(id) ? ['2', '10', 'e', '1/2', '0.5', '√3', '3'] : any);
    if (v.a === '0' && id !== 'line' || id === 'trig' && v.b === '0') continue;
    const r = F(id, v), it = r.text && pm(r.text).items[0]; count++;
    if (!it) { bad.push(id + JSON.stringify(v) + r.error); continue; }
    const g = it.type === 'hline' ? () => it.c.n / it.c.d : C.fnOf(it), a = T.fields.map(([k]) => num(v[k]));
    for (const x of [-3.3, -0.7, 0.4, 1.9, 4.6]) { const w = f(x, ...a), y = g(x); if (Number.isFinite(w) ? !(Math.abs(w - y) < 1e-6 * Math.max(1, Math.abs(w))) : Number.isFinite(y)) { bad.push(`${r.text} x=${x}：${y}，應該 ${w}`); break; } }
  }
  ok(`插入式子：${count} 組數字算出來都對 ` + bad.slice(0, 6).join('；'), !bad.length && count > 900);
  const t = (id, v) => { const r = F(id, v); return r.text || r.error; };
  eq('插入式子：省略 0 和 1', [t('line'), t('line', { a: '0', b: '3' }), t('quad', { a: '-1', h: '-2', k: '3' }), t('quadg', { a: '2', b: '-1', c: '5' }), t('exp', { b: '1/2' }), t('exp', { a: '3', h: '1' }), t('log'), t('log', { b: 'e', h: '1' }), t('log', { b: '2' }), t('trig', { fn: 'cos', a: '2', b: '3', d: '1' }), t('trig')],
    ['y=x', 'y=3', 'y=-(x+2)²+3', 'y=2x²-x+5', 'y=(1/2)^x', 'y=3*2^(x-1)', 'y=log x', 'y=ln(x-1)', 'y=log_2 x', 'y=2cos 3x+1', 'y=sin x']);
  eq('插入式子：圓錐曲線', [t('circle'), t('circle', { h: '1', k: '-2', r: '√5' }), t('ellipse'), t('ellipse', { a: '3/2', b: '1' }), t('hyper'), t('hyper', { fn: 'v', h: '1' }), t('hquad'), t('hquad', { a: '-1', h: '2', k: '1' }), t('vline', { c: '-2' })],
    ['x²+y²=9', '(x-1)²+(y+2)²=5', 'x²/9+y²/4=1', 'x²/(9/4)+y²=1', 'x²/9-y²/4=1', 'y²/9-(x-1)²/4=1', 'y²=4x', '(y-1)²=-(x-2)', 'x=-2']);
  eq('插入式子：範圍、虛線、標式子', [t('quad', { lo: '0', hi: '3', hiIn: false }), t('trig', { lo: '0', hi: '2π' }), t('line', { lo: '√2', loIn: false }), t('line', { hi: '1', dash: true, eq: true }), t('circle', { lo: '1' })],
    ['y=x² (0≤x<3)', 'y=sin x (0≤x≤2π)', 'y=x (x>√2)', '虛線 y=x (x≤1) 標式子', 'x²+y²=9']);
  eq('插入式子：錯誤指出欄位', [F('quad', { a: '0' }), F('exp', { b: '1' }), F('log', { b: '-2' }), F('line', { a: '' }), F('line', { b: 'abc' }), F('line', { lo: '3', hi: '1' }), F('circle', { r: '0' })].map(r => !!r.error && r.field), ['a', 'b', 'b', 'a', 'b', 'hi', 'r']);
  ok('插入式子：全部類型的預設值都行、標得出式子', C.TEMPLATES.every(T => { const r = F(T.id, { eq: true }); return r.text && C.toTex(pm(r.text).items[0].eq); }));
}
{ // 拆回欄位：各類型隨機數字組出來的式子都拆得回來、組回去是同一行
  const any = ['0', '1', '-1', '2', '-3', '1/2', '-1/2', '√3', '-√2', 'π/2', '1+√2', '0.5', '12'], pos = ['1', '2', '3/2', '√5', '12'], bs = ['2', '10', '12', 'e', '1/2', '0.5', '√3'];
  let seed = 11, count = 0; const bad = [], pick = a => a[(seed = (seed * 1103515245 + 12345) % 2147483648) % a.length];
  for (const T of C.TEMPLATES) for (let j = 0; j < 120; j++) {
    const v = { eq: pick([true, false]), dash: pick([true, false]), lo: pick(['', '0', '-π', '-1/2']), hi: pick(['', '3', '2π', '√3']), loIn: pick([true, false]), hiIn: pick([true, false]) };
    for (const [k] of T.fields) v[k] = pick(/^(circle|ellipse|hyper)$/.test(T.id) && /[abr]/.test(k) ? pos : k === 'b' && /exp|log/.test(T.id) ? bs : any);
    if (T.pick) v.fn = pick(T.pick[2])[0];
    const a = C.fromTemplate(T.id, v); if (!a.text) continue;
    const t = C.toTemplate(a.text), b = t && C.fromTemplate(t.id, t.v); count++;
    if (!t || b.text !== a.text) bad.push(`${a.text} → ${t && t.id + ' ' + b.text}`);
  }
  ok(`拆回欄位：${count} 組，不對 ${bad.length}：` + bad.slice(0, 12).join('；'), !bad.length && count > 1400);
  const g = s => { const t = C.toTemplate(s); return t && [t.id, ...C.TEMPLATES.find(T => T.id === t.id).fields.map(f => t.v[f[0]])].join(' '); };
  eq('拆回欄位：老師自己打的寫法', ['y=3(x-5)²+2 標式子', 'y = x^2 - 2x - 3', 'y=log₂(x)', 'y=3·2^x', 'y=5', '$y=\\frac{1}{2}x+1$', '(x-1)²+(y+2)²=5', 'y=1/2x³'].map(g), ['quad 3 5 2', 'quadg 1 -2 -3', 'log 1 2 0 0', 'exp 3 2 0 0', 'line 0 5', 'line 1/2 1', 'circle 1 -2 √5', 'cubic 1/2 0 0 0']);
  eq('拆不回欄位的', ['A(1,2)', 'A-B', 'y=x y=2', 'f(x)=2^x', 'x²+y²-2x=0', 'y=(x+1)/(x-1)', 'abc', '', 'y=x⁴'].map(g), Array(9).fill(null));
}
// ── 圖上標式子 ──
for (const [src, tex] of [['y=2^x', 'y=2^{x}'], ['y=2^(x+1)-3', 'y=2^{x+1}-3'], ['y=1/2x²-2x+3', 'y=\\frac{1}{2}x^{2}-2x+3'], ['y=-1/2(x-1)²+4', 'y=-\\frac{1}{2}(x-1)^{2}+4'], ['x²/9+y²/4=1', '\\frac{x^{2}}{9}+\\frac{y^{2}}{4}=1'], ['(x-1)²/9-y²/4=1', '\\frac{(x-1)^{2}}{9}-\\frac{y^{2}}{4}=1'],
  ['y=(x+1)/(x-1)', 'y=\\frac{x+1}{x-1}'], ['y=1/(x-1)+2', 'y=\\frac{1}{x-1}+2'], ['y=(1/2)^x', 'y=(\\frac{1}{2})^{x}'], ['y=log_2 x', 'y=\\log_{2} x'], ['y=log₂(x-1)', 'y=\\log_{2} (x-1)'], ['y=√(x-1)', 'y=\\sqrt{x-1}'], ['y=2√x', 'y=2\\sqrt{x}'], ['y=|x-1|+2', 'y=|x-1|+2'],
  ['y=2sin 3x+1', 'y=2\\sin 3x+1'], ['y=sin²x', 'y=\\sin^{2} x'], ['y=sin(x/2)', 'y=\\sin \\frac{x}{2}'], ['y=(sin x)/2', 'y=\\frac{\\sin x}{2}'], ['y=cos(x-π/2)', 'y=\\cos (x-\\frac{\\pi }{2})'], ['y=3*2^x', 'y=3\\cdot 2^{x}'], ['y=e^(-x²)', 'y=e^{-x^{2}}'], ['y=x³-3x', 'y=x^{3}-3x'], ['y=1又1/2x', 'y=1\\frac{1}{2}x'], ['f(x)=2^x', 'f(x)=2^{x}'], ['xy=6', 'xy=6'], ['y=0.5x', 'y=0.5x'], ['x=√5', 'x=\\sqrt{5}'],
  ['y=\\sin\\frac{\\pi}{2}x', 'y=\\sin \\frac{\\pi }{2}x'], ['y=\\frac{1}{x-1}', 'y=\\frac{1}{x-1}'], ['y=2^{\\frac{x}{2}}', 'y=2^{\\frac{x}{2}}'], ['虛線 y=x²', 'y=x^{2}']])
  eq('LaTeX：' + src, C.toTex(pm(src).items[0].eq), tex);
{ const mb = { ...brl, math: t => t.includes('³') ? null : '⠿'.repeat(Math.max(3, Math.round(t.replace(/\\frac|[{}^\\ ]/g, '').length * 1.4))) };
  const B = (m, o = {}) => { const c = C.setup('-5', '5', '-5', '5', '1'); return C.build({ id: 'l', area, cfg: c, items: pm(m).items, every: 'one', grid: true, sign: true, ...o }, mb); };
  const eqs = (m, o) => B(m, o).labels.filter(l => l.tag === 'cp:l:eq');
  eq('標式子的寫法', [pm('y=x² (0≤x≤3) 標式子').items[0].showEq, pm('y=x²標式子 (0≤x≤3)').items[0].showEq, pm('y=2^x、標算式 y=x').items.map(i => !!i.showEq)], [true, true, [true, false]]);
  eq('標式子拆行', C.toLines('y=x² (0≤x≤3) 標式子 A(1,1)'), 'y=x² (0≤x≤3) 標式子\nA(1,1)');
  ok('標式子寫錯有說明', ['A(1,2) 標式子', '標式子', 'A(0,0) B(1,1) A-B 標式子'].every(m => pm(m).why.length === 1));
  eq('只標有寫的、全部標、自動標出的不標', [eqs('y=2^x 標式子 y=x-3').length, eqs('y=2^x y=x-3', { eqs: true }).length, eqs('y=2^x').length, eqs('y²=4x', { eqs: true, directrix: true }).length], [1, 2, 0, 1]);
  for (const m of ['y=2^x', 'y=x²-2x-3 A(-1,0) B(3,0)', 'x²/9+y²/4=1', 'x²+y²=9 y=x', 'y=2x+1', '虛線 x=1', 'y=sin x y=cos x', 'x²/4-y²/9=1', 'y=1/2(x-1)²+4', 'y=x y=-x y=x² y=4', 'y=(x+1)/(x-1)']) {
    const r = B(m, { eqs: true }), L = r.labels, bx = L.map(l => [l.x, l.y, l.x + brl.brlWidth(l.brl) - 1, l.y + 4]), n = pm(m).items.filter(i => i.eq).length;
    const hits = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
    ok('標式子不重疊、在紙裡 ' + m, L.every((l, i) => l.tag !== 'cp:l:eq' || bx[i][0] >= area.x && bx[i][2] < area.x + area.w && bx[i][1] >= area.y && bx[i][3] < area.y + area.h && bx.every((b, j) => i === j || !hits(bx[i], b))));
    ok('標式子不壓線 ' + m, r.objs.filter(o => !/grid/.test(o.tag)).every(o => (o.type === 'pen' ? o.pts : Array.from({ length: 101 }, (_, k) => o.pts[0].map((v, i) => v + (o.pts[1][i] - v) * k / 100))).every(([x, y]) => L.every((l, i) => l.tag !== 'cp:l:eq' || !(x >= bx[i][0] - 1 && x <= bx[i][2] + 1 && y >= bx[i][1] - 1 && y <= bx[i][3] + 1)))));
    ok('標式子都有標 ' + m + '：' + r.notes.join(), new Set(L.filter(l => l.tag === 'cp:l:eq' && l.text.includes('=')).map(l => l.text)).size === n);
  }
  for (const m of ['x²/9+y²/4=1', 'y=1/2(x-1)²+4 y=2x+1', 'x²/9+y²/4=1 x²/4+y²/9=1 y=x+1', 'x²+y²-2x-4y-4=0']) {
    const r = C.build({ id: 'l', area, cfg: C.setup('-5', '5', '-5', '5', '1'), items: pm(m).items, every: 'one', eqs: true }, { ...brl, math: () => '⠿'.repeat(19) });
    ok('長的式子縮小格子後放得下 ' + m, !r.lost && r.unit >= 12 && r.labels.filter(l => l.tag === 'cp:l:eq' && l.text.includes('=')).length === pm(m).items.length && r.labels.every(l => l.y >= area.y && l.x + brl.brlWidth(l.brl) <= area.x + area.w));
  }
  { const c = C.setup('-5', '5', '-5', '5', '1'); for (const m of ['y=2^x', 'y=x²', 'y=sin x', 'y=x²-2x-3']) { const r = C.build({ id: 'l', area, cfg: c, items: pm(m).items, every: 'one', eqs: true }, mb), l = r.labels.find(l => l.tag === 'cp:l:eq'), top = Math.min(...r.objs.filter(o => /grid/.test(o.tag)).flatMap(o => o.pts.map(p => p[1])));
    const yn = r.labels.find(l => l.text === 'y');
    ok('只有一條線時式子在格子外面、不跟 y 連成一行 ' + m, l && (l.y + 5 <= top || l.y > top + 100) && !(Math.abs(l.y - yn.y) < 6 && l.x - yn.x < 24)); } }
  for (const m of ['y=log_2 x y=√(x-1)', 'y=x² y=x²+1', 'y=2^x y=3^x', 'y=sin x y=cos x']) ok('兩條線很近也都標得到 ' + m, !B(m, { eqs: true }).lost);
  eq('式子的文字留空格', [eqs('y=2 sin 3x 標式子'), eqs('y=log_2 3x 標式子')].map(a => a[a.length - 1].text), ['y=2sin 3x', 'y=log_2 3x']);
  ok('轉不出點字時提醒', C.build({ id: 'l', area, cfg, items: pm('y=2^x 標式子').items, every: 'one' }, brl).notes.some(n => /轉不出點字/.test(n))); }

// ── 交點（2026-12-27） ──
{ const W = [-20, 20, -20, 20], X = (m, w = W) => { const r = C.crossings(pm(m).items, w); return r.pts.map(p => `${p.ax ? '~' : ''}${p.xs},${p.ay ? '~' : ''}${p.ys}`).join(' ') + (r.same ? ' 重疊' : ''); };
  const T = [
    ['y=2x+1 y=-x+4', '1,3'], ['x+y=5 2x-y=1', '2,3'], ['y=x y=3x+1', '-1/2,-1/2'], ['y=0.5x y=2-0.3x', '2.5,1.25'], ['x=2 y=3', '2,3'], ['x=2 x=3', ''], ['y=x+1 y=x-1', ''], ['y=x+1 2y=2x+2', ' 重疊'],
    ['y=x² y=x+2', '-1,1 2,4'], ['y=x² y=2x-1', '1,1'], ['y=x² y=x-5', ''], ['y=x² y=x+1', '1/2-√5/2,3/2-√5/2 1/2+√5/2,3/2+√5/2'], ['y=x² y=5', '-√5,5 √5,5'], ['y=x² x=3', '3,9'], ['y=x² y=-x+1', '-1/2-√5/2,3/2+√5/2 -1/2+√5/2,3/2-√5/2'],
    ['y=x²-2x-3 y=0', '-1,0 3,0'], ['y=x² y=-x²+8', '-2,4 2,4'], ['y=x²+x y=x²-x+4', '2,6'], ['y=x² y=2x²-2x-1', '1-√2,3-2√2 1+√2,3+2√2'], ['y²=4x y=x', '0,0 4,4'], ['y²=4x x=y²-3', '1,-2 1,2'], ['y²=x y=x²', '0,0 1,1'],
    ['x²+y²=25 y=x+1', '-4,-3 3,4'], ['x²+y²=9 y=3', '0,3'], ['x²+y²=9 x=4', ''], ['x²+y²=9 y=x', '-3√2/2,-3√2/2 3√2/2,3√2/2'], ['x²+y²=25 (x-6)²+y²=25', '3,-4 3,4'], ['x²+y²=4 x²+y²=9', ''], ['x²+y²=4 2x²+2y²=8', ' 重疊'], ['x²+y²=5 x²-y²=3', '-2,-1 -2,1 2,-1 2,1'], ['x²/9+y²/4=1 x²+y²=4', '0,-2 0,2'],
    ['x²/9-y²/4=1 y=2/3x', ''], ['x²+y²=2 y=x²', '-1,1 1,1'],
    ['y=2^x y=8', '3,8'], ['y=2^x y=x+1', '0,1 1,2'], ['y=log_2 x y=3-x', '2,1'], ['y=2^x y=log_2 x', ''], ['y=1/x y=x', '-1,-1 1,1'], ['y=1/x y=0', ''], ['y=√x y=x', '0,0 1,1'], ['y=√(x-1) y=x-1', '1,0 2,1'], ['y=|x| y=2', '-2,2 2,2'], ['y=x³ y=x', '-1,-1 0,0 1,1'], ['y=x³-3x y=2', '-1,2 2,2'], ['y=2^x y=3', '~1.58,3'], ['y=e^x y=x+1', '0,1'], ['y=e^x y=x', ''], ['y=|x| y=0', '0,0'], ['y=|x| y=x', ' 重疊'], ['y=√3x y=3', '√3,3'], ['xy=6 y=x+1', '-3,-2 2,3'],
    ['y=x² (x≥0) y=x+2', '2,4'], ['y=x² (x<2) y=x+2', '-1,1'], ['y=x² (x≤2) y=x+2', '-1,1 2,4'],
    ['A(0,0) B(4,4) C(0,4) D(4,0) A-B C-D', '2,2'], ['A(0,0) B(1,1) C(0,4) D(4,0) A-B C-D', ''], ['A(0,0) B(1,1) C(0,4) D(4,0) A-B- C-D', '2,2'], ['A(0,0) B(-1,-1) C(0,4) D(4,0) A-B- C-D', ''], ['A(0,0) B(-1,-1) C(0,4) D(4,0) -A-B- C-D', '2,2'], ['A(0,0) B(4,0) C(0,3) A-B-C-A y=x', '0,0 12/7,12/7'], ['A(1,-1) B(1,5) A-B y=2^x', '1,2'], ['y=2x+1', ''], ['A(1,1) y=x', '']];
  for (const [m, want] of T) eq('交點 ' + m, X(m), want);
  const pi = [-2 * Math.PI, 2 * Math.PI, -4, 4];
  eq('三角函數的交點', [X('y=sin x y=cos x', pi), X('y=sin x y=1/2', [0, 6.3, -2, 2]), X('y=tan x y=1', [0, 6.3, -4, 4]), X('y=sin x y=0', [0, 6.3, -2, 2])], ['-7π/4,√2/2 -3π/4,-√2/2 π/4,√2/2 5π/4,-√2/2', 'π/6,1/2 5π/6,1/2', 'π/4,1 5π/4,1', '0,0 π,0 2π,0']);
  const wa = (m, o = {}) => { const items = pm(m).items, g = C.autoRange(items, { cross: true, ...o }), c = C.setup(g.xFrom, g.xTo, g.yFrom, g.yTo, g.step, g.yStep); return { r: C.withAuto(items, c, { cross: true, ...o }), res: C.build({ id: 'x', area, cfg: c, items, every: 'one', grid: true, sign: true, cross: true, ...o }, brl) }; };
  eq('交點的答案', [C.answerText(wa('y=2x+1 y=-x+4').r.items), C.answerText(wa('y=2^x y=3').r.items), C.answerText(wa('y=x² y=x+1').r.items)], ['交點（1，3）', '交點（約1.58，3）', '交點（2分之1減2分之根號5，1又2分之1減2分之根號5）、交點（2分之1加2分之根號5，1又2分之1加2分之根號5）']);
  eq('自己打了那一點、頂點不重複', [C.answerText(wa('y=2x+1 y=-x+4 P(1,3)').r.items), C.answerText(wa('y=x² 虛線 x=0', { vertex: true }).r.items)], ['P（1，3）', '頂點（0，0）']);
  eq('自動範圍看得到交點', wa('y=x y=1/2x+10').r.missed, []);
  ok('太遠的提醒', wa('y=x y=1.001x+1').res.notes.some(n => /範圍外.*交點/.test(n)));
  ok('沒有交點、重疊的提醒', wa('y=x+1 y=x-1').res.notes.some(n => /沒有交點/.test(n)) && wa('y=x+1 y=x+1').res.notes.some(n => /重疊/.test(n)) && !wa('y=x+1').res.notes.length);
  ok('約略值的提醒、點畫在準的位置', wa('y=2^x y=3').res.notes.some(n => /約略值/.test(n)) && Math.abs(wa('y=2^x y=3').r.items[2].x.n - Math.log2(3)) < 1e-9);
  ok('坐標標在旁邊', wa('y=2x+1 y=-x+4', { ptLabel: 'coord' }).res.labels.some(l => l.text === '(1,3)'));
  ok('沒勾就不標', !C.withAuto(pm('y=x y=-x').items, cfg, {}).items.some(i => i.kind));
  // 隨機：公式算的跟數值找的一樣，而且代回去成立
  let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; }, k = () => rnd(9) - 4, nz = () => k() || 1, sg = n => (n < 0 ? '-' : '+') + Math.abs(n);
  const mk = [() => `y=${nz()}x${sg(k())}`, () => `x=${k()}`, () => `y=${nz()}/2x²${sg(k())}x${sg(k())}`, () => `x=${nz()}y²${sg(k())}y${sg(k())}`, () => `(x${sg(k())})²+(y${sg(k())})²=${1 + rnd(20)}`, () => `x²/${1 + rnd(16)}+y²/${1 + rnd(16)}=1`, () => `x²/${1 + rnd(9)}-y²/${1 + rnd(9)}=1`, () => `y=2^x${sg(k())}`, () => `y=x³${sg(k())}x`];
  const F = src => { const [l, r] = src.split('=').map(t => t.replace(/²/g, '**2').replace(/³/g, '**3').replace(/\^/g, '**').replace(/(\d)([xy(])/g, '$1*$2')); return new Function('x', 'y', `return (${l})-(${r})`); };
  let n = 0;
  for (let j = 0; j < 600; j++) {
    const a = mk[rnd(mk.length)](), b = mk[rnd(mk.length)](), its = pm(a + '\n' + b).items; if (its.length < 2 || a === b) continue;
    const { pts, same } = C.crossings(its, [-40, 40, -400, 400]); if (same) continue;
    const Fa = F(a), Fb = F(b);
    for (const p of pts) { n++; const x = p.x.n / p.x.d, y = p.y.n / p.y.d; ok(`代回去 ${a}、${b}：${p.xs},${p.ys}`, Math.abs(Fa(x, y)) < 1e-5 * (1 + y * y + x * x) && Math.abs(Fb(x, y)) < 1e-5 * (1 + y * y + x * x)); }
    // 不漏：第一條線上細看第二條的正負號變了幾次（只在 y 是 x 的函數時）
    if (/^y=/.test(a) && !/^x=/.test(b)) { const f = its[0].f || C.fnOf(its[0]); let c = 0, prev = null; for (let x = -10.00037; x < 10; x += 0.0011) { const y = f(x); if (Math.abs(y) > 390) { prev = null; continue; } const v = Fb(x, y); if (prev != null && prev * v < 0) c++; prev = v; }
      const got = pts.filter(p => { const x = p.x.n / p.x.d, y = p.y.n / p.y.d; return Math.abs(x) < 10 && Math.abs(y) < 390; }).length; ok(`不漏 ${a}、${b}：${got} < ${c}`, got >= c); }
  }
  ok('隨機的夠多：' + n, n > 300); }

console.log(fail ? `${fail} 項不通過` : '全部通過');
process.exit(fail ? 1 : 0);

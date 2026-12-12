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

console.log(fail ? `${fail} 項不通過` : '全部通過');
process.exit(fail ? 1 : 0);

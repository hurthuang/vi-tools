// 數線觸圖（numline-gen.js）的檢查：node tools/check-numline.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const N = require('../numline-gen.js');

let fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { fail++; console.log(`✗ ${name}\n   得到 ${g}\n   應為 ${w}`); }
};
const ok = (name, cond) => { if (!cond) { fail++; console.log(`✗ ${name}`); } };

// 數字
eq('整數', N.parseNum('3'), { n: 3, d: 1 });
eq('負數', N.parseNum('－２'), { n: -2, d: 1 });
eq('小數', N.parseNum('0.5'), { n: 1, d: 2 });
eq('分數', N.parseNum('1/4'), { n: 1, d: 4 });
eq('幾分之幾', N.parseNum('4分之3'), { n: 3, d: 4 });
eq('帶分數', N.parseNum('1又1/4'), { n: 5, d: 4 });
eq('帶分數中文', N.parseNum('2又3分之1'), { n: 7, d: 3 });
eq('看不懂', N.parseNum('abc'), undefined);

const fr = N.numStyle('0', '2', '1/4'), Q = N.Q;
eq('分數寫法', ['0', '1/4', '2/4', '1', '1又1/4', '2'], [0, 1, 2, 4, 5, 8].map(k => N.numText(Q(k, 4), fr)));
eq('約分', N.numText(Q(2, 4), fr, { reduce: true }), '1/2');
eq('假分數', N.numText(Q(5, 4), fr, { mixed: false }), '5/4');
eq('分數點字', N.numBraille(Q(1, 4), fr), '⠹⠂⠌⠲⠼');
eq('帶分數點字', N.numBraille(Q(5, 4), fr), '⠼⠂⠸⠹⠂⠌⠲⠸⠼');
eq('整數點字', N.numBraille(Q(12), N.numStyle('0', '20', '1')), '⠼⠂⠆');
eq('不加數字記號', N.numBraille(Q(3), N.numStyle('0', '5', '1'), { sign: false }), '⠒');
eq('負數點字', N.numBraille(Q(-3), N.numStyle('-5', '5', '1')), '⠤⠼⠒');
eq('負數不加數字記號', N.numBraille(Q(-3), N.numStyle('-5', '5', '1'), { sign: false }), '⠤⠒');
eq('負帶分數點字', N.numBraille(Q(-5, 4), N.numStyle('-2', '2', '1/4'), { mixed: true }), '⠤⠼⠂⠸⠹⠂⠌⠲⠸⠼');
eq('負分數點字', N.numBraille(Q(-1, 4), N.numStyle('-2', '2', '1/4')), '⠤⠹⠂⠌⠲⠼');
eq('小數點字', N.numBraille(Q(3, 2), N.numStyle('0', '2', '0.5')), '⠼⠂⠨⠢');
eq('小數位數', N.numText(Q(1), N.numStyle('0', '2', '0.5')), '1.0');
eq('整數線上的 2.5', N.numText(Q(5, 2), N.numStyle('0', '5', '1')), '2.5');

// 標記
const m = N.parseMarks('3、○5 A=2.5, B(4)  x > 2  -1 <= x < 3  0→3→7  4>x');
eq('標記種類', m.items.map(i => i.type), ['point', 'point', 'point', 'point', 'range', 'range', 'jump', 'range']);
eq('看不懂的標記', m.bad, []);
eq('空心', m.items[1].hollow, true);
eq('點的名字', [m.items[2].name, m.items[3].name], ['A', 'B']);
eq('x>2', [m.items[4].lo.closed, m.items[4].hi], [false, null]);
eq('-1<=x<3', [N.numText(m.items[5].lo.v, { kind: 'int' }), m.items[5].lo.closed, m.items[5].hi.closed], ['-1', true, false]);
eq('4>x 等於 x<4', [m.items[7].lo, m.items[7].hi.closed], [null, false]);
eq('跳躍', m.items[6].vals.map(v => v.n), [0, 3, 7]);
eq('看不懂', N.parseMarks('3 ㄅ x>>2').bad, ['ㄅ', 'x>>2']);
eq('答案寫法', N.answerText(m.items, N.numStyle('-5', '10', '1')), '3、空心5、A在2.5、B在4、x大於2、負1小於等於x小於3、0到3到7、x小於4');
eq('分數答案', N.answerText(N.parseMarks('5/4 x<=1/2').items, N.numStyle('0', '2', '1/4')), '1又4分之1、x小於等於4分之2');
eq('空白', N.parseMarks('空白').items, []);

// 設定
ok('除不盡', N.setup('0', '10', '3').error);
ok('太多格', N.setup('0', '100', '1').error);
ok('起終點顛倒', N.setup('5', '0', '1').error);
const cfg = N.setup('0', '10', '1');
eq('格數', cfg.n, 10);
eq('超出範圍', N.outside(N.parseMarks('3 12 x>11').items, cfg), ['12', 'x>11']);

// 畫
const brl = { toBraille: t => t === 'A' ? '⠠⠁' : '⠼⠂⠲', brlWidth: b => [...b].length * 5 - 2, height: 5 };
const area = { x: 20, y: 32, w: 200, h: 174 };
const r = N.build({ id: 'a', area, y: 100, cfg, items: N.parseMarks('○3 A=5 x>=7').items, every: 'auto', sign: true }, brl);
ok('沒有錯誤', !r.error);
const ticks = r.objs.filter(o => /^nl:a:tick:/.test(o.tag));
eq('空心圈、實心點上沒有刻度', ticks.length, 8);
ok('整數都在格點上', ticks.every(o => Number.isInteger(o.pts[0][0]) && Number.isInteger(o.pts[0][1])));
ok('座標都是整數', r.objs.every(o => o.pts.every(p => Number.isInteger(p[0]) && Number.isInteger(p[1]))));
ok('標籤座標都是整數', r.labels.every(l => [l.x, l.y, l.cx, l.cy].every(Number.isInteger)));
eq('每格都標數字', r.every, 1);
const xs = r.labels.filter(l => l.tag === 'nl:a:num').map(l => [l.x, l.x + brl.brlWidth(l.brl)]);
ok('數字點字不重疊', xs.every((p, i) => !i || p[0] >= xs[i - 1][1] + 1));
ok('都在紙裡', r.objs.every(o => o.pts.every(([x, y]) => x >= 0 && x < 240 && y >= 0 && y < 220)));
const loc = N.locate(r.objs, 'a');
const t0 = ticks.find(o => o.tag === 'nl:a:tick:0'), t10 = ticks.find(o => o.tag === 'nl:a:tick:10');
eq('找回位置', [loc.x0, loc.x1, loc.y], [t0.pts[0][0], t10.pts[0][0], 100]);
// 空心圈在頭一格：還是找得回來
const r2 = N.build({ id: 'b', area, y: 80, cfg, items: N.parseMarks('○0 ○10').items, every: 'auto' }, brl);
const l2 = N.locate(r2.objs, 'b');
const r2b = N.build({ id: 'b', area, y: 80, cfg, items: [], every: 'auto' }, brl);
const tt = r2b.objs.filter(o => /tick:(0|10)$/.test(o.tag)).map(o => o.pts[0][0]);
eq('頭尾都是空心圈也找得回位置', [l2.x0, l2.x1], tt);
// 分數數線 0～2 每格 1/4：自動跳著標
const rf = N.build({ id: 'c', area, y: 100, cfg: N.setup('0', '2', '1/4'), items: [], every: 'auto' }, brl);
ok('分數自動跳著標', rf.every > 1);
const rn = N.build({ id: 'e', area, y: 100, cfg: N.setup('-5', '5', '1'), items: [], every: 2, sign: true }, brl);
ok('跳著標時 0 一定標', rn.labels.some(l => l.tag === 'nl:e:num' && l.text === '0'));
{ const t = rn.objs.filter(o => /:tick:\d+$/.test(o.tag) && !o.tag.endsWith(':tick:5')); ok('整數數線刻度一樣大', new Set(t.map(o => (o.pts[1][1] - o.pts[0][1]) + '/' + o.thick)).size === 1); }
{ const t = rf.objs.filter(o => /:tick:\d+$/.test(o.tag)); const len = k => { const o = t.find(o => o.tag.endsWith(':tick:' + k)); return o.pts[1][1] - o.pts[0][1]; }; ok('分數數線整數刻度較長', len(4) > len(1) && len(1) === len(2)); }
// 太密
ok('太密', N.build({ id: 'd', area, y: 100, cfg: N.setup('0', '60', '1'), items: [], every: 'auto' }, brl).error);
// 剝掉
eq('剝掉某條數線', N.strip(r.objs.concat([{ tag: 'nl:z:axis' }, {}]), 'a').length, 2);
eq('屬於哪條', N.lineOf({ tag: 'nl:a:tick:3' }), 'a');

console.log(fail ? `${fail} 項不通過` : '全部通過');
process.exit(fail ? 1 : 0);

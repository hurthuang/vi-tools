// 時鐘觸圖（clock-gen.js）檢查：node tools/check-clock.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../clock-gen.js');
const P = require('../prn-core.js');

let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('✗ ' + msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}：得到 ${JSON.stringify(a)}，應為 ${JSON.stringify(b)}`);

// 時間寫法
eq(C.parseTime('3:00'), { h: 3, m: 0 }, '3:00');
eq(C.parseTime('３：０５'), { h: 3, m: 5 }, '全形 3：05');
eq(C.parseTime('2點半'), { h: 2, m: 30 }, '2點半');
eq(C.parseTime('10點25分'), { h: 10, m: 25 }, '10點25分');
eq(C.parseTime('7點'), { h: 7, m: 0 }, '7點');
eq(C.parseTime('3點整'), { h: 3, m: 0 }, '3點整');
eq(C.parseTime('15:40'), { h: 3, m: 40 }, '24 小時制');
eq(C.parseTime('0:10'), { h: 12, m: 10 }, '0 點當 12 點');
eq(C.parseTime('空白'), null, '空白');
eq(C.parseTime('13:75'), undefined, '分超過 59');
eq(C.parseTime('abc'), undefined, '看不懂');
const pt = C.parseTimes('3:00, 2點半、10:25\n空白；x');
eq(pt.list.length, 4, '多個時間');
eq(pt.bad, ['x'], '看不懂的列出來');
eq(C.timeText({ h: 3, m: 0 }), '3點整', '答案 整點');
eq(C.timeText({ h: 2, m: 30 }), '2點半', '答案 半點');
eq(C.timeText({ h: 10, m: 25 }), '10點25分', '答案 幾分');
// 答案文字要能再讀回來（改時間對話框預先填的就是它）
for (const t of [{ h: 3, m: 0 }, { h: 2, m: 30 }, { h: 10, m: 25 }]) eq(C.parseTime(C.timeText(t)), t, '答案讀回 ' + C.timeText(t));

// 鐘面
const brl = { toBraille: t => P.toBraille(t, { lowerDigits: true }).braille, brlWidth: P.brlWidth, height: P.BRL_HEIGHT };
const AREA = { x: 20, y: 32, w: 200, h: 174 };   // 12×11 吋的圖形範圍
const R = C.fitRadius(AREA);
eq(R, 74, '12×11 吋填滿的半徑（同樣張）');
const cx = 120, cy = 119;
const g = C.build({ id: 'a', cx, cy, R, time: { h: 2, m: 30 }, ticks: 60, nums: 'all', sign: true }, brl);
eq(g.objs.filter(o => o.tag === 'clk:a:tick').length, 60, '60 格刻度');
eq(g.labels.length, 12, '12 個數字');
eq(g.labels[11].brl, '⠼⠂⠆', '12 的點字（數字記號＋下位數字）');
// 數字都在圓外、不碰圓線，也不出紙
for (const l of g.labels) {
  const bw = P.brlWidth(l.brl), bh = P.BRL_HEIGHT;
  const nx = Math.max(l.x, Math.min(cx, l.x + bw)), ny = Math.max(l.y, Math.min(cy, l.y + bh));
  ok(Math.hypot(nx - cx, ny - cy) >= R + 3, `數字 ${l.text} 離圓線太近`);
  ok(l.x >= 1 && l.y >= 20 && l.x + bw <= 239 && l.y + bh <= 219, `數字 ${l.text} 超出紙張`);
}
// 2:30 的時針在 2 和 3 正中間（75°）、分針指 6（180°）
const [hour, minute] = g.objs.filter(o => o.tag === 'clk:a:hand');
const ang = o => { const [[x0, y0], [x1, y1]] = o.pts; return (Math.atan2(x1 - x0, y0 - y1) * 180 / Math.PI + 360) % 360; };
ok(Math.abs(ang(hour) - 75) < 2, `2:30 時針角度 ${ang(hour).toFixed(1)}，應約 75°`);
ok(Math.abs(ang(minute) - 180) < 1, `2:30 分針角度 ${ang(minute).toFixed(1)}，應為 180°`);
ok(hour.thick > minute.thick && minute.type === 'arrow', '時針比分針粗、分針有箭頭');
const len = o => Math.hypot(o.pts[1][0] - o.pts[0][0], o.pts[1][1] - o.pts[0][1]);
ok(len(minute) <= R - 16 - 5 + 1, '分針尖端到最長刻度內側留空隙');
ok(len(hour) < len(minute) - 8, '時針比分針短一截');
// 所有座標都是整數（觸圖製作畫線要整數）
ok(g.objs.every(o => o.pts.every(p => Number.isInteger(p[0]) && Number.isInteger(p[1]))), '座標都是整數');

// 選項
const g2 = C.build({ id: 'b', cx, cy, R, time: null, ticks: 12, nums: 'quarter', sign: false }, brl);
eq(g2.objs.filter(o => o.tag === 'clk:b:tick').length, 12, '12 格刻度');
eq(g2.objs.filter(o => o.tag === 'clk:b:hand').length, 0, '空白鐘面沒有指針');
eq(g2.labels.map(l => l.text), ['3', '6', '9', '12'], '只放 12、3、6、9');
eq(g2.labels[3].brl, '⠂⠆', '不加數字記號');

// 改時間：搬過的時鐘照外圈重畫
const moved = g.objs.map(o => ({ ...o, pts: o.pts.map(([x, y]) => [x + 10, y - 5]) }));
const re = C.retime(moved, 'a', { h: 10, m: 25 });
const [h2, m2] = re.filter(o => o.tag === 'clk:a:hand');
eq(h2.pts[0], [cx + 10, cy - 5], '改時間後指針從搬過的中心出發');
ok(Math.abs(ang(h2) - (10 + 25 / 60) * 30) < 2, '10:25 時針角度');
ok(Math.abs(ang(m2) - 150) < 1, '10:25 分針角度');
eq(re.filter(o => o.tag === 'clk:a:tick').length, 60, '改時間不動刻度');
eq(re.filter(o => o.tag === 'clk:a:hub').length, 1, '中心軸只有一個');
eq(C.retime(re, 'a', null).filter(o => o.tag === 'clk:a:hand').length, 0, '改成空白拿掉指針');
eq(C.retime(re, 'zz', null), null, '找不到時鐘');
eq(C.clockOf({ tag: 'clk:a:face' }), 'a', 'clockOf');

// 小紙張也放得下
const small = { x: 20, y: 32, w: 126, h: 188 - 46 };
ok(C.fitRadius(small) >= 40, 'Letter 直式的半徑');

console.log(fail ? `${fail} 項失敗` : '全部通過');
process.exit(fail ? 1 : 0);

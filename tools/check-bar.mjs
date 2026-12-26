// 長條圖觸圖（barchart-gen.js）的檢查：node tools/check-bar.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const B = require('../barchart-gen.js');

let fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { fail++; console.log(`✗ ${name}\n   得到 ${g}\n   應為 ${w}`); }
};
const ok = (name, cond) => { if (!cond) { fail++; console.log(`✗ ${name}`); } };

// 資料
const d = B.parseData('一班 25\n二班：３０\n三班,18\n四班\t22.5\n\n五年 1 班 = 7\n沒有數字\n');
eq('項目', d.items.map(i => [i.name, i.v]), [['一班', 25], ['二班', 30], ['三班', 18], ['四班', 22.5], ['五年 1 班', 7]]);
eq('看不懂', d.bad, ['沒有數字']);

// 刻度
eq('自動每格', [B.scale(d.items, '', '').step, B.scale(d.items, '', '').n], [5, 6]);
eq('指定每格', [B.scale(d.items, '10', '').step, B.scale(d.items, '10', '').n], [10, 3]);
eq('指定最大值', B.scale(d.items, '5', '50').n, 10);
eq('小數', B.scale(B.parseData('a 0.3\nb 0.8').items, '', '').step, 0.1);
eq('大數', B.scale(B.parseData('a 1200\nb 3400').items, '', '').step, 500);
ok('負數', B.scale(B.parseData('a -3').items, '', '').error);
ok('沒資料', B.scale([], '', '').error);
ok('太多格', B.scale(d.items, '1', '').error);

// 畫
const brl = { toBraille: t => '⠿'.repeat(Math.min(6, [...t].length * 2)), brlWidth: b => [...b].length * 5 - 2, height: 5 };
const area = { x: 20, y: 32, w: 200, h: 174 };
const items = d.items.slice(0, 4), sc = B.scale(items, '', '');
for (const dir of ['v', 'h']) for (const values of [false, true]) {
  const name = (dir === 'v' ? '直的' : '橫的') + (values ? '標數值' : '');
  const r = B.build({ id: 'a', area, items, sc, dir, fill: '3', grid: true, values, sign: true, unit: '人', cat: '班級' }, brl);
  ok(name + '：沒有錯誤', !r.error);
  if (r.error) { console.log(r.error); continue; }
  ok(name + '：座標都是整數', r.objs.every(o => o.pts.every(p => Number.isInteger(p[0]) && Number.isInteger(p[1]))) && r.labels.every(l => [l.x, l.y].every(Number.isInteger)));
  ok(name + '：都在範圍裡', r.objs.every(o => o.pts.every(([x, y]) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h))
    && r.labels.every(l => l.x >= area.x && l.y >= area.y && l.x + brl.brlWidth(l.brl) <= area.x + area.w && l.y + 5 <= area.y + area.h));
  const boxes = r.labels.map(l => [l.x, l.y, l.x + brl.brlWidth(l.brl) - 1, l.y + 4]);
  ok(name + '：標籤不重疊', boxes.every((a, i) => boxes.every((b, j) => i === j || a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1])));
  const bars = r.objs.filter(o => o.tag === 'bc:a:bar');
  eq(name + '：長條數', bars.length, 4);
  ok(name + '：長條有填色', bars.every(b => b.fill === 3));
  // 長條長度跟數值成比例（四捨五入誤差 1 點內）
  const len = bars.map(b => dir === 'v' ? Math.abs(b.pts[1][1] - b.pts[0][1]) : Math.abs(b.pts[1][0] - b.pts[0][0]));
  ok(name + '：長度跟數值成比例', len.every((l, i) => Math.abs(l - len[1] * items[i].v / items[1].v) <= 1));
  // 格線是灰線、不穿過長條
  const grid = r.objs.filter(o => o.tag === 'bc:a:grid');
  ok(name + '：格線是灰線', grid.length && grid.every(g => g.level === 3));
  const inBar = (x, y) => bars.some(b => x >= Math.min(b.pts[0][0], b.pts[1][0]) && x <= Math.max(b.pts[0][0], b.pts[1][0]) && y >= Math.min(b.pts[0][1], b.pts[1][1]) && y <= Math.max(b.pts[0][1], b.pts[1][1]));
  ok(name + '：格線不穿過長條', grid.every(g => { const [[x0, y0], [x1, y1]] = g.pts; for (let t = 0; t <= 1; t += 0.05) if (inBar(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t))) return false; return true; }));
  // 原點
  eq(name + '：找回原點', B.locate(r.objs, 'a'), r.origin);
  const m = B.build({ id: 'a', area, items, sc, dir, fill: '3', grid: true, values, sign: true, unit: '人', cat: '班級', dx: 3, dy: -2 }, brl);
  eq(name + '：搬動', [m.origin[0] - r.origin[0], m.origin[1] - r.origin[1]], [3, -2]);
}
// 數值標籤底下的格線不切斷（頁面合成時才清掉，搬走標籤格線才補得回來）：格線的位置落在數值裡時，那裡要有格線
{
  const it = B.parseData('一班 8\n二班 13.5\n三班 18.5\n四班 24').items, s = B.scale(it, '5', '30');
  const cases = { 直的: { dir: 'v' }, 橫的: { dir: 'h' }, 折線圖: { kind: 'line' } };
  const h = B.parseData('0-10 9\n10-20 14\n20-30 19\n30-40 24').items, hc = B.classes(h);
  if (!hc.error) cases.直方圖 = { kind: 'hist', cs: hc.cs, items: h };
  eq('數值底下的格線：四種都有測', Object.keys(cases).length, 4);
  for (const [name, o] of Object.entries(cases)) {
    const r = B.build({ id: 'g', area, items: it, sc: s, fill: '3', grid: true, values: true, sign: true, ...o }, brl);
    const grid = r.objs.filter(g => g.tag === 'bc:g:grid').map(g => g.pts), horiz = o.dir !== 'h', d = horiz ? 1 : 0;
    let hits = 0, bad = 0;
    for (const l of r.labels.filter(l => l.tag === 'bc:g:val')) {
      const x1 = l.x + brl.brlWidth(l.brl) - 1, y1 = l.y + 4, mid = horiz ? Math.round((l.x + x1) / 2) : l.y + 2;
      for (const p of new Set(grid.map(g => g[0][d]))) {
        if (p < (horiz ? l.y : l.x) || p > (horiz ? y1 : x1)) continue;
        hits++;
        if (!grid.some(g => g[0][d] === p && g[0][1 - d] <= mid && g[1][1 - d] >= mid)) bad++;
      }
    }
    ok(name + '：數值底下的格線沒有切斷', hits > 0 && bad === 0);
  }
}
// 折線圖的數值：上方會壓到折線（低谷、兩端往上走）就放點的下方；太靠近橫軸時照舊放上方
{
  const side = src => {
    const it = B.parseData(src).items, r = B.build({ id: 'v', area, items: it, sc: B.scale(it, '5', '30'), kind: 'line', grid: true, values: true, sign: true }, brl);
    const dots = r.objs.filter(o => o.tag === 'bc:v:dot'), vals = r.labels.filter(l => l.tag === 'bc:v:val');
    return vals.map((l, i) => l.y > dots[i].pts[1][1] ? '下' : l.y + 5 <= dots[i].pts[0][1] ? '上' : '壓').join('');
  };
  eq('低谷的數值放下方', side('一月 25\n二月 10\n三月 28\n四月 12\n五月 26'), '上下上下上');
  eq('高峰、平的放上方，兩端往上走的放下方', side('一月 10\n二月 25\n三月 10\n四月 10'), '下上下上');
  eq('低谷太靠近橫軸', side('一月 25\n二月 0\n三月 28'), '上上上');
}
// 折線圖
{
  const it = B.parseData('一月 12\n二月 15\n三月 9\n四月 20\n五月 18').items;
  for (const min of ['', '8']) {
    const sc2 = B.scale(it, '', '', min), nm = '折線圖' + (min ? '（從 8 開始）' : '');
    ok(nm + '：刻度', sc2.ok && sc2.base === (+min || 0));
    const r = B.build({ id: 'l', area, items: it, sc: sc2, kind: 'line', grid: true, values: true, sign: true, unit: '度', cat: '月份' }, brl);
    ok(nm + '：沒有錯誤', !r.error); if (r.error) { console.log(r.error); continue; }
    const dots = r.objs.filter(o => o.tag === 'bc:l:dot'), segs = r.objs.filter(o => o.tag === 'bc:l:line');
    eq(nm + '：點和線', [dots.length, segs.length], [5, 4]);
    const ys = dots.map(d => (d.pts[0][1] + d.pts[1][1]) / 2);
    ok(nm + '：數值大的點比較高', ys[3] < ys[1] && ys[1] < ys[0] && ys[0] < ys[2]);
    ok(nm + '：省略記號', !!r.objs.find(o => o.tag === 'bc:l:brk') === !!min);
    ok(nm + '：都在範圍裡', r.objs.every(o => o.pts.every(([x, y]) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h))
      && r.labels.every(l => l.x >= area.x && l.y >= area.y && l.x + brl.brlWidth(l.brl) <= area.x + area.w && l.y + 5 <= area.y + area.h));
    const bx = r.labels.map(l => [l.x, l.y, l.x + brl.brlWidth(l.brl) - 1, l.y + 4]);
    ok(nm + '：標籤不重疊', bx.every((a, i) => bx.every((b, j) => i === j || a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1])));
    eq(nm + '：找回原點', B.locate(r.objs, 'l'), r.origin);
  }
  ok('最小值比資料大', B.scale(it, '', '', '10').error);
}
// 直方圖
{
  const it = B.parseData('40～50 3\n50～60 5\n60～70 9\n70～80 12\n80～90 6\n90～100 2').items, c = B.classes(it);
  eq('組', c.cs.map(x => [x.lo, x.hi, x.f]), [[40, 50, 3], [50, 60, 5], [60, 70, 9], [70, 80, 12], [80, 90, 6], [90, 100, 2]]);
  ok('組沒接在一起', B.classes(B.parseData('40～50 3\n60～70 5').items).error);
  ok('看不懂組', B.classes(B.parseData('甲 3').items).error);
  eq('「以上未滿」', B.classes(B.parseData('40以上50未滿 3').items).cs[0].hi, 50);
  for (const poly of [false, true]) {
    const nm = '直方圖' + (poly ? '加折線' : '');
    const r = B.build({ id: 'h', area, items: it, cs: c.cs, sc: B.scale(it, '', ''), kind: 'hist', poly, fill: '3', grid: true, values: false, sign: true, unit: '人', cat: '分數' }, brl);
    ok(nm + '：沒有錯誤', !r.error); if (r.error) { console.log(r.error); continue; }
    const bars = r.objs.filter(o => o.tag === 'bc:h:bar');
    eq(nm + '：長條數', bars.length, 6);
    ok(nm + '：長條一個接一個', bars.every((b, i) => !i || b.pts[0][0] === bars[i - 1].pts[1][0]));
    ok(nm + '：寬度一樣', new Set(bars.map(b => b.pts[1][0] - b.pts[0][0])).size <= 2);
    eq(nm + '：折線點', r.objs.filter(o => o.tag === 'bc:h:dot').length, poly ? 8 : 0);
    ok(nm + '：從 40 開始有省略記號', !!r.objs.find(o => o.tag === 'bc:h:brk'));
    ok(nm + '：都在範圍裡', r.objs.every(o => o.pts.every(([x, y]) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h))
      && r.labels.every(l => l.x >= area.x && l.y >= area.y && l.x + brl.brlWidth(l.brl) <= area.x + area.w && l.y + 5 <= area.y + area.h));
    const bx = r.labels.map(l => [l.x, l.y, l.x + brl.brlWidth(l.brl) - 1, l.y + 4]);
    ok(nm + '：標籤不重疊', bx.every((a, i) => bx.every((b, j) => i === j || a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1])));
    ok(nm + '：組界數字', r.labels.filter(l => l.tag === 'bc:h:num').length >= 3);
    ok(nm + '：標到 40', r.labels.some(l => l.tag === 'bc:h:num' && l.text === '40'));
  }
}
ok('名稱太長', B.build({ id: 'b', area, items: B.parseData('非常非常長的項目名稱 1\n'.repeat(12)).items, sc: B.scale(B.parseData('a 1').items, '', ''), dir: 'v', brl }, { ...brl, brlWidth: b => 80 }).error);
eq('不填色', B.build({ id: 'c', area, items, sc, dir: 'v', fill: 'none', grid: false }, brl).objs.filter(o => o.fill || /grid/.test(o.tag)).length, 0);
eq('剝掉', B.strip([{ tag: 'bc:a:bar' }, { tag: 'bc:z:bar' }, {}], 'a').length, 2);
eq('屬於哪個長條圖', B.chartOf({ tag: 'bc:a:bar' }), 'a');

console.log(fail ? `${fail} 項不通過` : '全部通過');
process.exit(fail ? 1 : 0);

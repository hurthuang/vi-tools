// 圓餅圖觸圖（piechart-gen.js）的檢查：node tools/check-pie.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const P = require('../piechart-gen.js');

let fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { fail++; console.log(`✗ ${name}\n   得到 ${g}\n   應為 ${w}`); }
};
const ok = (name, cond) => { if (!cond) { fail++; console.log(`✗ ${name}`); } };

const d = P.parseData('喜歡 12\n普通：40%\n不喜歡,８\n\n沒有\n');
eq('資料', d.items.map(i => [i.name, i.v]), [['喜歡', 12], ['普通', 40], ['不喜歡', 8]]);
eq('看不懂', d.bad, ['沒有']);
eq('百分率加起來 100', P.percents(P.parseData('a 1\nb 1\nc 1').items), [34, 33, 33]);
eq('百分率', P.percents(d.items), [20, 67, 13]);
eq('百分率點字', P.pctBraille(20), '⠼⠆⠴⠈⠴');
eq('標籤行', P.labelLines(d.items, 'pct')[0], ['喜歡', { t: '20%', b: '⠼⠆⠴⠈⠴' }]);
eq('標籤文字', P.labelTexts(d.items, 'pct'), ['喜歡 20%', '普通 67%', '不喜歡 13%']);
ok('0 不行', P.check(P.parseData('a 0').items));
ok('沒資料', P.check([]));
for (let n = 2; n <= 10; n++) { const p = P.patterns(n); ok(`相鄰花紋不同（${n} 個）`, p.every((v, i) => v !== p[(i + 1) % n])); }

const brl = { toBraille: t => '⠿'.repeat(Math.min(8, [...t].length * 2)), brlWidth: b => [...b].length * 5 - 2, height: 5 };
const area = { x: 20, y: 32, w: 200, h: 174 };
const items = P.parseData('A 50\nB 25\nC 15\nD 7\nE 3').items;
for (const show of ['name', 'pct']) {
  const r = P.build({ id: 'a', area, items, show, fill: true }, brl);
  ok(show + '：沒有錯誤', !r.error);
  if (r.error) { console.log(r.error); continue; }
  const [cx, cy] = r.center;
  ok(show + '：座標都是整數', r.objs.every(o => o.pts.every(p => Number.isInteger(p[0]) && Number.isInteger(p[1]))) && r.labels.every(l => [l.x, l.y].every(Number.isInteger)));
  ok(show + '：都在紙裡', r.labels.every(l => l.x >= area.x && l.y >= area.y && l.x + brl.brlWidth(l.brl) <= area.x + area.w && l.y + 5 <= area.y + area.h)
    && cx - r.r >= area.x && cy - r.r >= area.y && cx + r.r < area.x + area.w && cy + r.r < area.y + area.h);
  const boxes = r.labels.map(l => [l.x, l.y, l.x + brl.brlWidth(l.brl) - 1, l.y + 4]);
  ok(show + '：標籤不重疊', boxes.every((a, i) => boxes.every((b, j) => i === j || a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1])));
  eq(show + '：分隔線數', r.objs.filter(o => o.tag === 'pc:a:sep').length, 5);
  const top = r.objs.find(o => o.tag === 'pc:a:sep');
  eq(show + '：第一條在 12 點鐘', [top.pts[1][0], top.pts[1][1]], [cx, cy - r.r]);
  // 第二條分隔線在 50%：6 點鐘
  const s2 = r.objs.filter(o => o.tag === 'pc:a:sep')[1];
  eq(show + '：一半在 6 點鐘', [s2.pts[1][0], s2.pts[1][1]], [cx, cy + r.r]);
  ok(show + '：花紋起點在圓裡', r.seeds.length >= 3 && r.seeds.every(s => Math.hypot(s.x - cx, s.y - cy) < r.r - 2));
  eq(show + '：找回圓心', P.locate(r.objs, 'a'), { center: r.center, r: r.r });
  const m = P.build({ id: 'a', area, items, show, fill: true, dx: 4, dy: -3 }, brl);
  eq(show + '：搬動', [m.center[0] - cx, m.center[1] - cy], [4, -3]);
}
eq('一個項目沒有分隔線', P.build({ id: 'b', area, items: P.parseData('全部 1').items, show: 'name', fill: true }, brl).objs.length, 1);
eq('不填花紋', P.build({ id: 'c', area, items, show: 'name', fill: false }, brl).seeds.length, 0);
ok('標籤放不下', P.build({ id: 'd', area, items, show: 'name' }, { ...brl, brlWidth: () => 150 }).error);
eq('剝掉', P.strip([{ tag: 'pc:a:sep' }, { tag: 'pc:z:sep' }, {}], 'a').length, 2);

console.log(fail ? `${fail} 項不通過` : '全部通過');
process.exit(fail ? 1 : 0);

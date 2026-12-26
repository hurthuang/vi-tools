// 統計圖觸圖（長條圖、折線圖、直方圖）：項目與數值 → 觸圖製作的物件（pg.objs）與點字標籤
//   座標單位是點（Tiger 20 dpi，一點 1.27 mm）。刻度數字用 numline-gen.js（Nemeth 下位數字）；項目名稱用觸圖製作的標籤點字
//   直的（長條往上）或橫的（長條往右）；長條是有填色的矩形；格線是灰線（level 3），在長條、點的地方斷開；標籤底下不切，頁面合成時照標籤現在的位置清掉（搬走標籤格線才會補回來）
//   物件、標籤帶 tag「bc:<id>:<part>」（axis:x、axis:y 軸，axis:y 的起點是原點、grid 格線、tick 刻度、num 刻度數字、bar 長條、cat 項目名稱、val 數值、unit 單位、name 項目軸名稱、line 折線、dot 折線的點、brk 省略記號）
// 瀏覽器：window.BarGen（要先載入 numline-gen.js）；node：module.exports
(function (root) {
  'use strict';
  const NL = typeof module !== 'undefined' && module.exports ? require('./numline-gen.js') : root.NumLineGen;
  const { parseNum, numStyle, numBraille } = NL;

  const AXIS_THICK = 2, BAR_THICK = 2, LINE_THICK = 2, TICK = 3, GAP = 2, GRID_LEVEL = 3, DOT_R = 3;
  const MAX_ITEMS = 12, MAX_TICKS = 20, MIN_TICK = 4;

  const rd = Math.round;
  const fmt = v => String(+v.toFixed(6));

  // ── 資料 ─────────────────────────────────────────────
  const normNum = s => String(s).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[．]/g, '.').replace(/[−－]/g, '-');
  // 一行一個項目：「一班 25」「一班：25」「一班,25」「一班	25」（從 Excel 貼上）→ { items, bad }
  function parseData(text) {
    const items = [], bad = [];
    for (const raw of String(text).split(/\r?\n/)) {
      const line = normNum(raw).trim();
      if (!line) continue;
      const m = /^(.*?)[\s:：,，、=＝]*(-?\d+(?:\.\d+)?)$/.exec(line);
      const name = m ? m[1].trim() : '';
      if (!m || !name) { bad.push(raw.trim()); continue; }
      items.push({ name, v: +m[2], src: m[2] });
    }
    return { items, bad };
  }

  // 刻度：每格多少、一共幾格；step、max 沒給（空字串）就自動（最多 10 格，1、2、5 的倍數）
  //   minS（折線圖）：縱軸從這個數開始（0 和它之間畫省略記號）；base 是第一格的數
  function scale(items, stepS, maxS, minS = '') {
    if (!items.length) return { error: '還沒有資料（一行一個項目，例：一班 25）' };
    if (items.length > MAX_ITEMS) return { error: `項目太多了（最多 ${MAX_ITEMS} 個）` };
    if (items.some(it => it.v < 0)) return { error: '數值不能是負的' };
    const top = Math.max(...items.map(it => it.v), parseFloat(normNum(maxS)) || 0);
    let step = parseFloat(normNum(stepS));
    if (String(stepS).trim() && !(step > 0)) return { error: `看不懂每格「${stepS}」（要大於 0）` };
    if (String(maxS).trim() && !(parseFloat(normNum(maxS)) > 0)) return { error: `看不懂最大值「${maxS}」` };
    const base = String(minS).trim() ? parseFloat(normNum(minS)) : 0;
    if (!(base >= 0)) return { error: `看不懂最小值「${minS}」` };
    if (base > Math.min(...items.map(it => it.v))) return { error: `最小值 ${fmt(base)} 比資料裡最小的數還大` };
    if (!(step > 0)) {
      const cands = [];
      for (let e = -2; e <= 7; e++) for (const m of [1, 2, 5]) cands.push(m * 10 ** e);
      step = cands.find(s => Math.ceil((top - base) / s - 1e-9) <= 10) || cands[cands.length - 1];
    }
    const n = Math.max(1, Math.ceil((top - base) / step - 1e-9));
    if (n > MAX_TICKS) return { error: `刻度一共 ${n} 格，太多了（最多 ${MAX_TICKS} 格；請把每格改大）` };
    const all = items.map(it => it.src).concat([fmt(step), fmt(base)]);
    return { ok: true, step, n, base, style: numStyle(...all) };
  }
  // 直方圖的組：名稱寫「40～50」「40-50」「40以上50未滿」→ { lo, hi }；組要一個接一個
  function classes(items) {
    const cs = [];
    for (const it of items) {
      const m = /(\d+(?:\.\d+)?)\D+?(\d+(?:\.\d+)?)/.exec(normNum(it.name));
      if (!m || !(+m[2] > +m[1])) return { error: `看不懂組距「${it.name}」（寫法例：40～50 3）` };
      cs.push({ lo: +m[1], hi: +m[2], ls: m[1], hs: m[2], f: it.v, src: it.src });
    }
    for (let i = 1; i < cs.length; i++) if (Math.abs(cs[i].lo - cs[i - 1].hi) > 1e-9) return { error: `組距要接在一起：${cs[i - 1].ls}～${cs[i - 1].hs} 後面應該是 ${cs[i - 1].hs}～…` };
    return { cs };
  }

  // 直線（水平或垂直）扣掉一些區間
  function cutLine(a, b, cuts) {
    const segs = []; let t = a;
    for (const [c0, c1] of cuts.filter(c => c[1] >= a && c[0] <= b).sort((p, q) => p[0] - q[0])) {
      if (c0 - 1 > t) segs.push([t, c0 - 1]);
      t = Math.max(t, c1 + 1);
    }
    if (b > t) segs.push([t, b]);
    return segs.filter(([p, q]) => q - p >= 2);
  }

  // ── 畫 ───────────────────────────────────────────────
  // opts = { id, area:{x,y,w,h}, items, sc (scale 的結果), kind:'bar'|'line'|'hist', cs（直方圖：classes 的結果）, poly（直方圖加折線）, dir:'v'|'h', fill:'3'|'dots'|'diag'|'none', grid, values, sign, unit, cat, dx?, dy? }
  //   brl = { toBraille(text), brlWidth(brl), height }
  //   回傳 { objs, labels, origin:[x,y] } 或 { error }
  function build(opts, brl) {
    const { id, area, items, sc } = opts, tag = p => `bc:${id}:${p}`;
    const bh = brl.height, o = { sign: opts.sign };
    const W = b => brl.brlWidth(b);
    const tickT = [], tickB = [];
    for (let k = 0; k <= sc.n; k++) { const t = fmt(k * sc.step); tickT.push(t); tickB.push(numBraille(parseNum(t), numStyle(t), o)); }
    const catB = items.map(it => brl.toBraille(it.name)), catW = catB.map(W);
    const valB = items.map(it => numBraille(parseNum(it.src), numStyle(it.src), o)), valW = valB.map(W);
    const unitB = opts.unit ? brl.toBraille(opts.unit) : '', catNameB = opts.cat ? brl.toBraille(opts.cat) : '';
    const fill = opts.fill === 'none' ? null : opts.fill === 'dots' || opts.fill === 'diag' ? opts.fill : 3;
    const dx = rd(opts.dx || 0), dy = rd(opts.dy || 0), n = items.length;
    const objs = [], labels = [];
    const line = (p, q, thick, part, level) => objs.push(Object.assign({ type: 'line', pts: [p, q], thick, dash: false, tag: tag(part) }, level ? { level } : {}));
    const label = (text, b, x, y, part) => labels.push({ text, brl: b, manual: true, cx: rd(x + W(b) / 2), cy: rd(y + bh / 2), x: rd(x), y: rd(y), tag: tag(part) });
    const bar = (x0, y0, x1, y1) => objs.push(Object.assign({ type: 'rect', pts: [[x0, y0], [x1, y1]], thick: BAR_THICK, dash: false, tag: tag('bar') }, fill ? { fill } : {}));

    if (opts.kind === 'line' || opts.kind === 'hist') {
      const ctx = { W, line, label, objs, labels, tag, o, bar };
      return opts.kind === 'line' ? buildLine(opts, brl, ctx) : buildHist(opts, brl, ctx);
    }
    if (opts.dir === 'h') {
      // 橫的：項目在左邊，長條往右，刻度數字在下面，單位在數值軸右端
      const ML = Math.max(...catW) + GAP + 2, MR = (unitB ? W(unitB) + GAP + 2 : 4) + (opts.values ? Math.max(...valW) + GAP + 1 : 0);
      const MT = catNameB ? bh + GAP + 2 : 2, MB = TICK + GAP + bh + 1;
      const PH = area.h - MT - MB, slot = PH / n;
      if (slot < bh + 3) return { error: '項目太多，放不下（請減少項目或改用直的）' };
      const tickPx = Math.floor((area.w - ML - MR) / sc.n);
      if (tickPx < MIN_TICK) return { error: '刻度太密了（請把每格改大）' };
      const gl = area.x + ML + dx, gt = area.y + MT + dy, gb = gt + rd(PH), gr = gl + sc.n * tickPx;
      const bt = Math.max(5, Math.min(24, rd(slot * 0.5)));
      const bars = items.map((it, i) => { const cy = rd(gt + slot * (i + 0.5)); return { cy, y0: cy - (bt >> 1), y1: cy - (bt >> 1) + bt, end: gl + rd(it.v / sc.step * tickPx) }; });
      // 格線（直的灰線）：長條的地方斷開
      if (opts.grid !== false) for (let k = 1; k <= sc.n; k++) {
        const x = gl + k * tickPx;
        const cuts = bars.filter(b => b.end >= x - 1).map(b => [b.y0 - 1, b.y1 + 1]);
        for (const [a, b] of cutLine(gt, gb, cuts)) line([x, a], [x, b], 1, 'grid', GRID_LEVEL);
      }
      line([gl, gb], [gl, gt], AXIS_THICK, 'axis:y');
      line([gl, gb], [gr, gb], AXIS_THICK, 'axis:x');
      const every = [1, 2, 5, 10].find(N => Math.max(...tickB.map(W)) + 3 <= N * tickPx) || sc.n;
      for (let k = 1; k <= sc.n; k++) line([gl + k * tickPx, gb], [gl + k * tickPx, gb + TICK], 1, 'tick');
      for (let k = 0; k <= sc.n; k += every) label(tickT[k], tickB[k], gl + k * tickPx - W(tickB[k]) / 2, gb + TICK + GAP, 'num');
      bars.forEach((b, i) => {
        if (b.end > gl) bar(gl, b.y0, b.end, b.y1);
        label(items[i].name, catB[i], gl - GAP - 1 - catW[i], b.cy - bh / 2, 'cat');
        if (opts.values) label(String(items[i].v), valB[i], Math.max(b.end, gl) + GAP + 1, b.cy - bh / 2, 'val');
      });
      if (unitB) label(opts.unit, unitB, gr + GAP + 2, gb - bh / 2, 'unit');
      if (catNameB) label(opts.cat, catNameB, Math.max(area.x, gl - W(catNameB) / 2), gt - GAP - bh, 'name');
      return { objs, labels, origin: [gl, gb] };
    }

    // 直的：刻度數字在左邊，長條往上，項目名稱在下面（放不下就上下兩排交錯），單位在縱軸上面
    const ML = Math.max(...tickB.map(W)) + TICK + GAP + 1, MR = catNameB ? W(catNameB) + GAP + 2 : 4;
    const MT = (unitB ? bh + GAP + 2 : 2) + (opts.values ? bh + GAP : 0);
    const slot = (area.w - ML - MR) / n, maxCat = Math.max(...catW);
    const rows = maxCat + 2 <= slot ? 1 : maxCat + 2 <= slot * 2 ? 2 : 0;
    if (!rows) return { error: '項目名稱太長，放不下（請縮短名稱、減少項目，或改用橫的長條圖）' };
    const MB = GAP + 1 + rows * (bh + 2);
    const tickPx = Math.floor((area.h - MT - MB) / sc.n);
    if (tickPx < MIN_TICK) return { error: '刻度太密了（請把每格改大）' };
    const gl = area.x + ML + dx, gt = area.y + MT + dy, gb = gt + sc.n * tickPx, gr = gl + rd(slot * n);
    const bw = Math.max(6, Math.min(30, rd(slot * 0.5)));
    const bars = items.map((it, i) => { const cx = rd(gl + slot * (i + 0.5)); return { cx, x0: cx - (bw >> 1), x1: cx - (bw >> 1) + bw, top: gb - rd(it.v / sc.step * tickPx) }; });
    if (opts.grid !== false) for (let k = 1; k <= sc.n; k++) {
      const y = gb - k * tickPx;
      const cuts = bars.filter(b => b.top <= y + 1).map(b => [b.x0 - 1, b.x1 + 1]);
      for (const [a, b] of cutLine(gl, gr, cuts)) line([a, y], [b, y], 1, 'grid', GRID_LEVEL);
    }
    line([gl, gb], [gl, gt], AXIS_THICK, 'axis:y');
    line([gl, gb], [gr, gb], AXIS_THICK, 'axis:x');
    const every = [1, 2, 5, 10].find(N => bh + 1 <= N * tickPx) || sc.n;
    for (let k = 1; k <= sc.n; k++) line([gl - TICK, gb - k * tickPx], [gl, gb - k * tickPx], 1, 'tick');
    for (let k = 0; k <= sc.n; k += every) label(tickT[k], tickB[k], gl - TICK - GAP - W(tickB[k]), gb - k * tickPx - bh / 2, 'num');
    bars.forEach((b, i) => {
      if (b.top < gb) bar(b.x0, b.top, b.x1, gb);
      const row = rows === 2 ? i % 2 : 0;
      label(items[i].name, catB[i], b.cx - catW[i] / 2, gb + GAP + 1 + row * (bh + 2), 'cat');
      if (opts.values) label(String(items[i].v), valB[i], b.cx - valW[i] / 2, b.top - GAP - bh, 'val');
    });
    if (unitB) label(opts.unit, unitB, Math.max(area.x, gl - W(unitB) / 2), area.y + dy + 1, 'unit');
    if (catNameB) label(opts.cat, catNameB, gr + GAP + 1, gb - bh / 2, 'name');
    return { objs, labels, origin: [gl, gb] };
  }

  // 鋸齒（省略記號）：沿著 (x0,y0)→(x1,y1) 左右（或上下）擺動
  function zigzag(p, q, amp) {
    const pts = [p], n = 4, vx = q[0] - p[0], vy = q[1] - p[1], len = Math.hypot(vx, vy), nx = -vy / len, ny = vx / len;
    for (let k = 1; k < n; k++) { const t = k / n, s = k % 2 ? amp : -amp; pts.push([rd(p[0] + vx * t + nx * s), rd(p[1] + vy * t + ny * s)]); }
    pts.push(q);
    return pts;
  }

  // 折線圖、直方圖共用：縱軸（數值）在左邊；回傳 { gl, gt, gb, tickPx, Y, ticks, labelsW }
  //   sc.base > 0（折線圖）：最下面一格是 0 到 base 的省略
  function valueAxis(opts, brl, sc, bottomH, rightW, extraTop) {
    const bh = brl.height, o = { sign: opts.sign }, W = b => brl.brlWidth(b), area = opts.area;
    const brk = sc.base > 0, ticks = [];
    if (brk) ticks.push({ t: '0', k: 0 });
    for (let k = 0; k <= sc.n; k++) ticks.push({ t: fmt(sc.base + k * sc.step), k: k + (brk ? 1 : 0) });
    ticks.forEach(t => { t.b = numBraille(parseNum(t.t), numStyle(t.t), o); t.w = W(t.b); });
    const ML = Math.max(...ticks.map(t => t.w)) + TICK + GAP + 1;
    const MT = (opts.unit ? bh + GAP + 2 : 2) + extraTop;
    const rows = sc.n + (brk ? 1 : 0);
    const tickPx = Math.floor((area.h - MT - bottomH) / rows);
    if (tickPx < MIN_TICK) return { error: '刻度太密了（請把每格改大）' };
    const gl = area.x + ML + rd(opts.dx || 0), gt = area.y + MT + rd(opts.dy || 0), gb = gt + rows * tickPx;
    const Y = v => rd(gb - (brk ? tickPx : 0) - (v - sc.base) / sc.step * tickPx);
    return { gl, gt, gb, tickPx, Y, ticks, brk, gr: area.x + area.w - rightW + rd(opts.dx || 0) };
  }
  function drawValueAxis(ax, opts, brl, line, label, objs, tag) {
    const bh = brl.height, { gl, gt, gb, tickPx, ticks, brk } = ax;
    if (brk) {
      line([gl, gb], [gl, gb - rd(tickPx * 0.2)], AXIS_THICK, 'axis:y');
      objs.push({ type: 'pen', pts: zigzag([gl, gb - rd(tickPx * 0.2)], [gl, gb - rd(tickPx * 0.8)], 3), thick: AXIS_THICK, dash: false, tag: tag('brk') });
      line([gl, gb - rd(tickPx * 0.8)], [gl, gt], AXIS_THICK, 'axis:y2');
    } else line([gl, gb], [gl, gt], AXIS_THICK, 'axis:y');
    const every = [1, 2, 5, 10].find(N => bh + 1 <= N * tickPx) || ticks.length;
    for (const t of ticks) {
      const y = gb - t.k * tickPx;
      if (t.k > 0) line([gl - TICK, y], [gl, y], 1, 'tick');
      if (t.k === 0 || (brk && t.k === 1) || (t.k - (brk ? 1 : 0)) % every === 0) label(t.t, t.b, gl - TICK - GAP - t.w, y - bh / 2, 'num');
    }
    if (opts.unit) { const b = brl.toBraille(opts.unit); label(opts.unit, b, Math.max(opts.area.x, gl - brl.brlWidth(b) / 2), opts.area.y + rd(opts.dy || 0) + 1, 'unit'); }
  }
  // 格線（橫的灰線）：cuts(y) 回傳這條線要斷開的 x 區間
  function hGrid(ax, opts, line, cuts) {
    if (opts.grid === false) return;
    for (let k = 1; k < ax.ticks.length; k++) {
      const y = ax.gb - ax.ticks[k].k * ax.tickPx;
      for (const [a, b] of cutLine(ax.gl, ax.gr, cuts(y))) line([a, y], [b, y], 1, 'grid', GRID_LEVEL);
    }
  }

  // 折線圖：項目在下面（同直的長條圖），每個數值一個實心點，點和點連線
  function buildLine(opts, brl, ctx) {
    const { items, sc } = opts, { W, line, label, objs, labels, tag, o } = ctx, bh = brl.height, n = items.length;
    const catB = items.map(it => brl.toBraille(it.name)), catW = catB.map(W);
    const valB = items.map(it => numBraille(parseNum(it.src), numStyle(it.src), o)), valW = valB.map(W);
    const catNameB = opts.cat ? brl.toBraille(opts.cat) : '', MR = catNameB ? W(catNameB) + GAP + 2 : 4;
    // 先估左邊界，算一格多寬、項目名稱要幾排
    const probe = valueAxis(opts, brl, sc, 0, MR, 0);
    if (probe.error) return probe;
    const slot = (probe.gr - probe.gl) / n, maxCat = Math.max(...catW);
    const rows = maxCat + 2 <= slot ? 1 : maxCat + 2 <= slot * 2 ? 2 : 0;
    if (!rows) return { error: '項目名稱太長，放不下（請縮短名稱或減少項目）' };
    const ax = valueAxis(opts, brl, sc, GAP + 1 + rows * (bh + 2), MR, opts.values ? bh + GAP + DOT_R : DOT_R);
    if (ax.error) return ax;
    const { gl, gb } = ax, gr = gl + rd(slot * n);
    ax.gr = gr;
    const pts = items.map((it, i) => [rd(gl + slot * (i + 0.5)), ax.Y(it.v)]);
    hGrid(ax, opts, line, y => pts.filter(p => Math.abs(p[1] - y) <= DOT_R + 1).map(([px]) => [px - DOT_R - 1, px + DOT_R + 1]));
    drawValueAxis(ax, opts, brl, line, label, objs, tag);
    line([gl, gb], [gr, gb], AXIS_THICK, 'axis:x');
    for (let i = 0; i + 1 < n; i++) line(pts[i], pts[i + 1], LINE_THICK, 'line');
    // 數值放在點的上方；會壓到折線（低谷、兩端往上走）而下方不會時放下方（下方要離橫軸 2 點以上）
    const hitsLine = (i, x0, y0) => [i - 1, i + 1].some(j => {
      if (!pts[j]) return false;
      const [p, q] = [pts[i], pts[j]], n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
      for (let k = 0; k <= n; k++) {
        const x = p[0] + (q[0] - p[0]) * k / n, y = p[1] + (q[1] - p[1]) * k / n;
        if (x >= x0 - 2 && x <= x0 + valW[i] + 1 && y >= y0 - 2 && y <= y0 + bh + 1) return true;
      }
      return false;
    });
    const valY = (x, y, i) => {
      const x0 = rd(x - valW[i] / 2), up = y - DOT_R - GAP - bh, down = y + DOT_R + GAP + 1;
      return hitsLine(i, x0, up) && down + bh + 2 <= gb && !hitsLine(i, x0, down) ? down : up;
    };
    pts.forEach(([x, y], i) => {
      objs.push({ type: 'ellipse', pts: [[x - DOT_R, y - DOT_R], [x + DOT_R, y + DOT_R]], thick: 1, dash: false, fill: 7, tag: tag('dot') });
      line([x, gb], [x, gb + TICK], 1, 'tick');
      const row = rows === 2 ? i % 2 : 0;
      label(items[i].name, catB[i], x - catW[i] / 2, gb + TICK + GAP + row * (bh + 2), 'cat');
      if (opts.values) label(String(items[i].v), valB[i], x - valW[i] / 2, valY(x, y, i), 'val');
    });
    if (catNameB) label(opts.cat, catNameB, gr + GAP + 1, gb - bh / 2, 'name');
    return { objs, labels, origin: [gl, gb] };
  }

  // 直方圖：長條一個接一個（沒有空隙），組界的數字標在長條的邊上；可以加畫次數分配折線（組中點，兩端接到 0）
  function buildHist(opts, brl, ctx) {
    const { sc, cs } = opts, { W, line, label, objs, labels, tag, o, bar } = ctx, bh = brl.height;
    const poly = !!opts.poly, w0 = cs[0].hi - cs[0].lo, w1 = cs[cs.length - 1].hi - cs[cs.length - 1].lo;
    const L = cs[0].lo - (poly ? w0 : 0), R = cs[cs.length - 1].hi + (poly ? w1 : 0);
    const bounds = [];
    if (poly) bounds.push(fmt(L));
    cs.forEach(c => bounds.push(c.ls));
    bounds.push(cs[cs.length - 1].hs);
    if (poly) bounds.push(fmt(R));
    const bb = bounds.map(t => numBraille(parseNum(t), numStyle(t), o)), bw = bb.map(W);
    const catNameB = opts.cat ? brl.toBraille(opts.cat) : '', MR = Math.max(catNameB ? W(catNameB) + GAP + 2 : 4, rd(bw[bw.length - 1] / 2) + 2);
    const valB = cs.map(c => numBraille(parseNum(c.src), numStyle(c.src), o)), valW = valB.map(W);
    const ax = valueAxis(opts, brl, sc, TICK + GAP + bh + 1, MR, opts.values ? bh + GAP : 0);
    if (ax.error) return ax;
    const { gl, gb, gr } = ax, brkX = L > 0 ? 10 : 0;     // 橫軸不是從 0 開始：原點和第一個組界中間畫省略記號
    const X = v => rd(gl + brkX + (v - L) / (R - L) * (gr - gl - brkX));
    if ((gr - gl - brkX) / ((R - L) / Math.min(...cs.map(c => c.hi - c.lo))) < MIN_TICK) return { error: '組太多了，放不下' };
    const boxes = cs.map(c => ({ x0: X(c.lo), x1: X(c.hi), top: ax.Y(c.f), f: c.f }));
    hGrid(ax, opts, line, y => boxes.filter(b => b.top <= y + 1).map(b => [b.x0 - 1, b.x1 + 1]));
    drawValueAxis(ax, opts, brl, line, label, objs, tag);
    if (brkX) {
      line([gl, gb], [gl + 2, gb], AXIS_THICK, 'axis:x');
      objs.push({ type: 'pen', pts: zigzag([gl + 2, gb], [gl + brkX - 2, gb], 3), thick: AXIS_THICK, dash: false, tag: tag('brk') });
      line([gl + brkX - 2, gb], [gr, gb], AXIS_THICK, 'axis:x2');
    } else line([gl, gb], [gr, gb], AXIS_THICK, 'axis:x');
    boxes.forEach((b, i) => { if (b.top < gb) bar(b.x0, b.top, b.x1, gb); if (opts.values) label(String(cs[i].f), valB[i], (b.x0 + b.x1) / 2 - valW[i] / 2, b.top - GAP - bh, 'val'); });
    // 組界的數字：放不下就隔一個標一個
    const xs = bounds.map(t => X(+t)), gapMin = Math.min(...xs.slice(1).map((x, i) => x - xs[i]));
    const every = [1, 2, 3, 4, 5].find(N => Math.max(...bw) + 3 <= N * gapMin) || bounds.length;
    const off = poly ? 1 : 0;     // 隔著標時從第一個真正的組界數起（加畫折線時兩端多的組界不一定標）
    bounds.forEach((t, i) => { line([xs[i], gb], [xs[i], gb + TICK], 1, 'tick'); if (((i - off) % every + every) % every === 0) label(t, bb[i], xs[i] - bw[i] / 2, gb + TICK + GAP, 'num'); });
    if (poly) {
      const pp = [[X(L + w0 / 2), gb]].concat(cs.map(c => [X((c.lo + c.hi) / 2), ax.Y(c.f)])).concat([[X(R - w1 / 2), gb]]);
      for (let i = 0; i + 1 < pp.length; i++) line(pp[i], pp[i + 1], LINE_THICK, 'line');
      pp.forEach(([x, y]) => objs.push({ type: 'ellipse', pts: [[x - DOT_R, y - DOT_R], [x + DOT_R, y + DOT_R]], thick: 1, dash: false, fill: 7, tag: tag('dot') }));
    }
    if (catNameB) label(opts.cat, catNameB, gr + GAP + 1, gb - bh / 2, 'name');
    return { objs, labels, origin: [gl, gb] };
  }

  // 頁面上某個長條圖的原點（搬過也對）
  function locate(objs, id) {
    const y = objs.find(o => o.tag === `bc:${id}:axis:y`);
    return y ? y.pts[0] : null;
  }
  const strip = (arr, id) => arr.filter(o => !(o.tag && o.tag.startsWith(`bc:${id}:`)));
  const chartOf = o => { const m = /^bc:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };

  const api = { parseData, scale, classes, build, locate, strip, chartOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BarGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

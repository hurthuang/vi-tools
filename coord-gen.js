// 坐標平面觸圖：x、y 範圍、每格、標記 → 觸圖製作的物件（pg.objs）與點字標籤
//   座標單位是點（Tiger 20 dpi，一點 1.27 mm）。數字點字沿用 numline-gen.js（Nemeth 下位數字，負數 ⠤⠼⠒）
//   標記：點「A(2,3)」「(2,3)」「○A(2,3)」、連線「A-B-C-A」「(0,0)-(2,3)」、直線「y=2x+1」「y=3」「x=-2」
//   物件、標籤帶 tag「cp:<id>:<part>」（axis:x、axis:xr x 軸與箭頭、axis:y、axis:yt、grid 格線、tick 刻度、num 數字、o 原點、name 軸名、mark 標記）
//   格線是灰色實線（高度 3）、在標籤與空心圈的地方斷開；刻度大小都一樣；跳著標數字時從 0 數起
// 瀏覽器：window.CoordGen（要先載入 numline-gen.js）；node：module.exports
(function (root) {
  'use strict';
  const NL = typeof module !== 'undefined' && module.exports ? require('./numline-gen.js') : root.NumLineGen;
  const { parseNum, numStyle, numText, numBraille, Q } = NL;

  const EXT = 10;              // 軸超出格子的長度（箭頭）
  const NAME_GAP = 5;          // 箭頭尖端到 x、y 的距離
  const GRID_LEVEL = 3;        // 格線是灰線（高度 3，比軸、線低；同網底的灰）
  const AXIS_THICK = 2, GRID_THICK = 1, LINE_THICK = 2, TICK = 3;
  const DOT_R = 3, RING_R = 4;
  const GAP = 2;               // 標籤和線之間至少空幾點
  const MIN_UNIT = 5, MAX_STEPS = 30;

  const rd = Math.round;
  const sub = (a, b) => Q(a.n * b.d - b.n * a.d, a.d * b.d);
  const div = (a, b) => Q(a.n * b.d, a.d * b.n);
  const val = a => a.n / a.d;
  const cmp = (a, b) => a.n * b.d - b.n * a.d;

  // ── 標記 ─────────────────────────────────────────────
  const norm = s => String(s).trim()
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[−－–—]/g, '-').replace(/[／]/g, '/').replace(/[．]/g, '.').replace(/[＝]/g, '=').replace(/[＋]/g, '+')
    .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[′’]/g, "'").replace(/[◯]/g, '○').replace(/[●]/g, '');
  // 括號外的空白、頓號、分號、逗號隔開；括號裡的逗號是坐標
  function splitTokens(s) {
    const out = []; let cur = '', depth = 0;
    for (const ch of s) {
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);
      if (depth === 0 && /[\s、;；,，]/.test(ch)) { if (cur) out.push(cur); cur = ''; continue; }
      cur += depth > 0 && ch === '，' ? ',' : ch;
    }
    if (cur) out.push(cur);
    return out;
  }
  const NAME = String.raw`[A-Z]'?`;
  // 一個點：A(2,3)、(2,3)、○A(2,3)；A（只有名字，要在別處定義）
  function parsePointRef(t) {
    let m;
    if ((m = new RegExp(`^(○)?(${NAME})?\\(([^,()]+),([^,()]+)\\)$`, 'i').exec(t))) {
      const x = parseNum(m[3]), y = parseNum(m[4]);
      if (!x || !y) return null;
      return { x, y, xs: m[3], ys: m[4], hollow: !!m[1], name: m[2] ? m[2].toUpperCase() : '' };
    }
    if ((m = new RegExp(`^(${NAME})$`, 'i').exec(t))) return { ref: m[1].toUpperCase() };
    return null;
  }
  // 連線：括號外的 - 隔開（-1 在括號裡，不會被切開）
  function splitChain(t) {
    const out = []; let cur = '', depth = 0;
    for (const ch of t) {
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);
      if (depth === 0 && ch === '-') { out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur);
    return out;
  }
  // 一次式：y=2x+1、y=-x、y=1/2x-3、y=3 → { a, b }；x=-2 → { c }
  function parseLinear(rhs) {
    const s = rhs.replace(/\(([^()]+)\)x/g, '$1x');
    const terms = s.match(/[+-]?[^+-]+/g);
    if (!terms || terms.join('') !== s) return null;
    let a = Q(0), b = Q(0);
    for (const t of terms) {
      if (/x$/i.test(t)) {
        const c = t.slice(0, -1), v = c === '' || c === '+' ? Q(1) : c === '-' ? Q(-1) : parseNum(c.replace(/^\+/, ''));
        if (!v) return null;
        a = Q(a.n * v.d + v.n * a.d, a.d * v.d);
      } else {
        const v = parseNum(t.replace(/^\+/, ''));
        if (!v) return null;
        b =Q(b.n * v.d + v.n * b.d, b.d * v.d);
      }
    }
    return { a, b };
  }
  // 一題的標記 → { items, bad }
  function parseMarks(text) {
    const s = norm(text), items = [], bad = [];
    if (!s || /^(空白|無|-)$/.test(s)) return { items, bad };
    for (const raw of splitTokens(s)) {
      const tok = raw.replace(/\s+/g, '');
      const it = parseMark(tok);
      if (it) { it.src = raw; items.push(it); } else bad.push(raw);
    }
    return { items, bad };
  }
  function parseMark(t) {
    let m;
    if ((m = /^y=(.+)$/i.exec(t))) { const l = parseLinear(m[1]); return l ? { type: 'line', a: l.a, b: l.b } : null; }
    if ((m = /^x=(.+)$/i.exec(t))) { const c = parseNum(m[1]); return c ? { type: 'vline', c } : null; }
    const parts = splitChain(t);
    if (parts.length >= 2) {
      const pts = parts.map(parsePointRef);
      return pts.every(Boolean) ? { type: 'chain', pts } : null;
    }
    const p = parsePointRef(t);
    return p && !p.ref ? Object.assign({ type: 'point' }, p) : null;
  }

  // 標記裡的點（有坐標的）＋名字 → 坐標
  function pointsOf(items) {
    const list = [], named = {};
    const addPt = p => { if (p.ref) return; list.push(p); if (p.name) named[p.name] = p; };
    for (const it of items) {
      if (it.type === 'point') addPt(it);
      if (it.type === 'chain') it.pts.forEach(addPt);
    }
    return { list, named };
  }
  // 連線用到、卻沒有坐標的名字
  function undefinedNames(items) {
    const { named } = pointsOf(items), out = [];
    for (const it of items) if (it.type === 'chain') for (const p of it.pts) if (p.ref && !named[p.ref] && !out.includes(p.ref)) out.push(p.ref);
    return out;
  }

  // 答案（標題、答案清單）：A（2，3）、B（負1，4）；只列點，負數寫「負」、分數寫「4分之1」；全形括號、逗號（半形的標題轉不出點字）
  // 坐標照輸入的寫法（1/2 寫分數、0.5 寫小數）
  function wordNum(v, src) {
    return numText(v, numStyle(src), { mixed: true, reduce: true }).replace(/^-/, '負').replace(/(\d+)\/(\d+)/, '$2分之$1');
  }
  function answerText(items, style) {
    const seen = new Set(), out = [];
    for (const p of pointsOf(items).list) {
      const t = (p.hollow ? '空心' : '') + p.name + '（' + wordNum(p.x, p.xs) + '，' + wordNum(p.y, p.ys) + '）';
      if (!seen.has(t)) { seen.add(t); out.push(t); }
    }
    return out.join('、');
  }

  // ── 設定檢查 ─────────────────────────────────────────
  // x、y 範圍與每格（文字）→ { ok, x:{from,to,n}, y:{from,to,n}, step, style } 或 { error }
  function setup(xFrom, xTo, yFrom, yTo, stepS) {
    const sx = NL.setup(xFrom, xTo, stepS);
    if (sx.error) return { error: 'x 軸：' + sx.error.replace('起點', '最小').replace('終點', '最大').replace('終點要比起點大', '最大要比最小大') };
    const sy = NL.setup(yFrom, yTo, stepS);
    if (sy.error) return { error: 'y 軸：' + sy.error.replace('起點', '最小').replace('終點', '最大').replace('終點要比起點大', '最大要比最小大') };
    if (sx.n > MAX_STEPS || sy.n > MAX_STEPS) return { error: `格子太多了（每個方向最多 ${MAX_STEPS} 格）` };
    return { ok: true, x: { from: sx.from, to: sx.to, n: sx.n }, y: { from: sy.from, to: sy.to, n: sy.n }, step: sx.step,
      style: numStyle(xFrom, xTo, yFrom, yTo, stepS) };
  }
  // 超出範圍的點、沒經過格子的直線
  function outside(items, cfg) {
    const inX = v => cmp(v, cfg.x.from) >= 0 && cmp(v, cfg.x.to) <= 0, inY = v => cmp(v, cfg.y.from) >= 0 && cmp(v, cfg.y.to) <= 0;
    const out = [];
    for (const it of items) {
      if (it.type === 'point' && !(inX(it.x) && inY(it.y))) out.push(it.src);
      if (it.type === 'chain' && it.pts.some(p => !p.ref && !(inX(p.x) && inY(p.y)))) out.push(it.src);
      if (it.type === 'vline' && !inX(it.c)) out.push(it.src);
      if (it.type === 'line' && !lineClip(it, cfg)) out.push(it.src);
    }
    return out;
  }
  // y = ax + b 在格子裡的那一段（數值）→ [[x1,y1],[x2,y2]] 或 null
  function lineClip(it, cfg) {
    const x0 = val(cfg.x.from), x1 = val(cfg.x.to), y0 = val(cfg.y.from), y1 = val(cfg.y.to), a = val(it.a), b = val(it.b);
    let t0 = x0, t1 = x1;
    if (a === 0) { if (b < y0 || b > y1) return null; }
    else {
      const ta = (y0 - b) / a, tb = (y1 - b) / a;
      t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
      if (t1 - t0 < 1e-9) return null;
    }
    return [[t0, a * t0 + b], [t1, a * t1 + b]];
  }

  // ── 幾何小工具 ───────────────────────────────────────
  // 線段扣掉一些方框（[x0,y0,x1,y1]），回傳剩下的線段
  // 線段在方框裡的那一段（參數 t，0～1）或 null（Liang–Barsky）
  function inRect(p, q, [rx0, ry0, rx1, ry1]) {
    let t0 = 0, t1 = 1;
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const ok = [[-dx, p[0] - rx0], [dx, rx1 - p[0]], [-dy, p[1] - ry0], [dy, ry1 - p[1]]].every(([pp, qq]) => {
      if (pp === 0) return qq >= 0;
      const r = qq / pp;
      if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    });
    return ok && t1 > t0 ? [t0, t1] : null;
  }
  function clipOut(p, q, rects) {
    const cuts = rects.map(r => inRect(p, q, r)).filter(Boolean);
    cuts.sort((a, b) => a[0] - b[0]);
    const segs = []; let t = 0;
    for (const [a, b] of cuts) { if (a > t) segs.push([t, a]); t = Math.max(t, b); }
    if (t < 1) segs.push([t, 1]);
    const at = s => [rd(p[0] + (q[0] - p[0]) * s), rd(p[1] + (q[1] - p[1]) * s)];
    return segs.map(([a, b]) => [at(a), at(b)]).filter(([u, v]) => Math.hypot(u[0] - v[0], u[1] - v[1]) >= 2);
  }
  const hit = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  const grow = (r, g) => [r[0] - g, r[1] - g, r[2] + g, r[3] + g];
  const segHitsRect = (p, q, r) => !!inRect(p, q, r);

  // ── 畫 ───────────────────────────────────────────────
  // opts = { id, area:{x,y,w,h}, cfg (setup 的結果), items, every:'one'|'points'|'auto'|'none'|數字, grid, sign, dx?, dy?（整個平面搬多少） }
  //   brl = { toBraille(text), brlWidth(brl), height }
  //   回傳 { objs, labels, unit } 或 { error }
  function build(opts, brl) {
    const { id, cfg, items = [], area } = opts, tag = p => `cp:${id}:${p}`;
    const o = { mixed: true, reduce: false, sign: opts.sign };
    const bh = brl.height, step = cfg.step;
    const xs = [], ys = [];
    for (let k = 0; k <= cfg.x.n; k++) xs.push(Q(cfg.x.from.n * step.d + step.n * k * cfg.x.from.d, cfg.x.from.d * step.d));
    for (let k = 0; k <= cfg.y.n; k++) ys.push(Q(cfg.y.from.n * step.d + step.n * k * cfg.y.from.d, cfg.y.from.d * step.d));
    const xb = xs.map(v => numBraille(v, cfg.style, o)), yb = ys.map(v => numBraille(v, cfg.style, o));
    const xw = xb.map(b => brl.brlWidth(b)), yw = yb.map(b => brl.brlWidth(b));
    const ix0 = xs.findIndex(v => v.n === 0), iy0 = ys.findIndex(v => v.n === 0);
    // 軸的位置：範圍有 0 就在 0，不然在左邊、下面
    const kx = ix0 >= 0 ? ix0 : 0, ky = iy0 >= 0 ? iy0 : 0;
    const xName = brl.toBraille('x'), yName = brl.toBraille('y'), oName = brl.toBraille('O');
    const xNameW = brl.brlWidth(xName), yNameW = brl.brlWidth(yName), oW = brl.brlWidth(oName);

    // 邊界：y 軸在最左邊時左邊要放 y 的數字；x 軸在最下面時下面要放 x 的數字；右上留箭頭與軸名
    const maxYW = Math.max(...yw, oW);
    // （軸在中間時，最左、最下的數字也會凸出格子一半）
    const ML = kx === 0 ? maxYW + TICK + GAP + 1 : Math.ceil(Math.max(...xw) / 2) + 1;
    const MB = ky === 0 ? TICK + GAP + bh + 1 : Math.ceil(bh / 2) + 1;
    const MR = EXT + NAME_GAP + xNameW + 1, MT = EXT + NAME_GAP + bh + 1;
    const unit = Math.floor(Math.min((area.w - ML - MR) / cfg.x.n, (area.h - MT - MB) / cfg.y.n));
    if (unit < MIN_UNIT) return { error: `一格只有 ${unit} 點，太密了（至少 ${MIN_UNIT} 點；請減少格數或把每格改大）` };
    const gw = unit * cfg.x.n, gh = unit * cfg.y.n;
    const dx = rd(opts.dx || 0), dy = rd(opts.dy || 0);
    const gl = area.x + ML + rd((area.w - ML - MR - gw) / 2) + dx, gt = area.y + MT + rd((area.h - MT - MB - gh) / 2) + dy;
    const gr = gl + gw, gb = gt + gh;
    const X = v => gl + val(div(sub(v, cfg.x.from), step)) * unit;
    const Y = v => gb - val(div(sub(v, cfg.y.from), step)) * unit;
    const ax = gl + kx * unit, ay = gb - ky * unit;     // y 軸的 x、x 軸的 y

    // 標數字：'one' 只標 0 旁邊那一格（1）；'points' 只標點的坐標對應的刻度；'auto'、數字是跳著標，從 0 數起
    const ptVals = (axis, vs) => new Set(pointsOf(items).list.map(p => vs.findIndex(v => cmp(v, p[axis]) === 0)).filter(k => k >= 0));
    const pick = (w, kz, n, axis, vs) => {
      let ev = opts.every;
      if (ev === 'one') { const k1 = kz + 1 <= n ? kz + 1 : kz - 1; return k => k === k1; }
      if (ev === 'points') { const ks = ptVals(axis, vs); return k => ks.has(k); }
      if (ev === 'auto') ev = [1, 2, 5, 10].find(N => w + 3 <= N * unit) || 'none';
      return k => ev !== 'none' && (k - kz) % ev === 0;
    };
    const xLab = pick(Math.max(...xw), kx, cfg.x.n, 'x', xs), yLab = pick(bh + 1, ky, cfg.y.n, 'y', ys);

    // 點、連線、直線（像素）
    const { list: pts, named } = pointsOf(items);
    const P = p => p.ref ? named[p.ref] : p;
    const pxOf = p => [rd(X(p.x)), rd(Y(p.y))];
    const dots = pts.map(p => ({ c: pxOf(p), hollow: p.hollow, name: p.name }));
    const ringBoxes = dots.filter(d => d.hollow).map(d => [d.c[0] - RING_R - 1, d.c[1] - RING_R - 1, d.c[0] + RING_R + 1, d.c[1] + RING_R + 1]);
    const dotBoxes = dots.map(d => { const r = (d.hollow ? RING_R : DOT_R) + 1; return [d.c[0] - r, d.c[1] - r, d.c[0] + r, d.c[1] + r]; });
    const segs = [];     // 連線與直線（像素），之後畫
    for (const it of items) {
      if (it.type === 'chain') for (let j = 0; j + 1 < it.pts.length; j++) segs.push([pxOf(P(it.pts[j])), pxOf(P(it.pts[j + 1]))]);
      if (it.type === 'line') { const c = lineClip(it, cfg); if (c) segs.push(c.map(([x, y]) => [rd(gl + (x - val(cfg.x.from)) / val(step) * unit), rd(gb - (y - val(cfg.y.from)) / val(step) * unit)])); }
      if (it.type === 'vline') segs.push([[rd(X(it.c)), gt], [rd(X(it.c)), gb]]);
    }

    // 標籤：先放的優先，後放的撞到就不放
    const labels = [], boxes = [];
    const place = (text, b, x, y, part, force) => {
      const w = brl.brlWidth(b), r = [x, y, x + w - 1, y + bh - 1];
      if (!force && (x < area.x || y < area.y || r[2] >= area.x + area.w || r[3] >= area.y + area.h || boxes.some(q => hit(grow(r, 1), q)) || dotBoxes.some(q => hit(grow(r, 1), q)) || segs.some(([p, q]) => segHitsRect(p, q, grow(r, GAP))))) return false;
      boxes.push(r);
      labels.push({ text, brl: b, manual: true, cx: rd(x + w / 2), cy: rd(y + bh / 2), x, y, tag: tag(part) });
      return true;
    };
    place('x', xName, gr + EXT + NAME_GAP, ay - rd(bh / 2), 'name', true);
    place('y', yName, ax - rd(yNameW / 2), gt - EXT - NAME_GAP - bh, 'name', true);
    if (ix0 >= 0 && iy0 >= 0) place('O', oName, ax - TICK - GAP - oW + 1, ay + TICK + GAP - 1, 'o', true);
    // 點的名字：右上、左上、右下、左下，挑不撞到別的標籤、軸、線的
    const axisLines = [[[gl, ay], [gr, ay]], [[ax, gt], [ax, gb]]];
    for (const d of dots) if (d.name) {
      const b = brl.toBraille(d.name), w = brl.brlWidth(b), off = (d.hollow ? RING_R : DOT_R) + 2;
      const cands = [[d.c[0] + off, d.c[1] - off - bh + 1], [d.c[0] - off - w + 1, d.c[1] - off - bh + 1], [d.c[0] + off, d.c[1] + off], [d.c[0] - off - w + 1, d.c[1] + off]];
      const okBox = ([x, y]) => {
        const r = [x, y, x + w - 1, y + bh - 1], g = grow(r, 1);
        return x >= area.x && y >= area.y && r[2] < area.x + area.w && r[3] < area.y + area.h
          && !boxes.some(q => hit(g, q)) && !dotBoxes.some(q => hit(g, q))
          && !axisLines.concat(segs).some(([p, q]) => segHitsRect(p, q, g));
      };
      const at = cands.find(okBox) || cands[0];
      place(d.name, b, at[0], at[1], 'mark', true);
    }
    // 刻度數字：x 在 x 軸下方、y 在 y 軸左邊；碰到點、連線、直線時改放 x 軸上方、y 軸右邊，還是碰到就不標（線不斷開）；0 不標（原點有 O）
    for (let k = 0; k <= cfg.x.n; k++) {
      if (k === kx || !xLab(k)) continue;
      const x = gl + k * unit;
      const t = numText(xs[k], cfg.style, o), lx = rd(x - xw[k] / 2);
      place(t, xb[k], lx, ay + TICK + GAP, 'num') || place(t, xb[k], lx, ay + RING_R + GAP + 2, 'num') || place(t, xb[k], lx, ay - TICK - GAP - bh + 1, 'num');   // 點在軸上時往下移一點
    }
    for (let k = 0; k <= cfg.y.n; k++) {
      if (k === ky || !yLab(k)) continue;
      const y = gb - k * unit;
      const t = numText(ys[k], cfg.style, o), ly = rd(y - bh / 2);
      place(t, yb[k], ax - TICK - GAP - yw[k], ly, 'num') || place(t, yb[k], ax - RING_R - GAP - 2 - yw[k], ly, 'num') || place(t, yb[k], ax + TICK + GAP, ly, 'num');
    }

    // 物件
    const objs = [];
    const push = (type, p, q, thick, dash, part, level) => objs.push(Object.assign({ type, pts: [p, q], thick, dash, tag: tag(part) }, level ? { level } : {}));
    const labelGaps = boxes.map(r => grow(r, GAP - 1));
    // 格線：灰色實線（較低），碰到軸就不畫（軸自己畫），標籤、點的地方斷開
    if (opts.grid !== false) {
      const gaps = labelGaps.concat(dotBoxes);
      for (let k = 0; k <= cfg.x.n; k++) { const x = gl + k * unit; if (k === kx) continue; for (const [p, q] of clipOut([x, gt], [x, gb], gaps)) push('line', p, q, GRID_THICK, false, 'grid', GRID_LEVEL); }
      for (let k = 0; k <= cfg.y.n; k++) { const y = gb - k * unit; if (k === ky) continue; for (const [p, q] of clipOut([gl, y], [gr, y], gaps)) push('line', p, q, GRID_THICK, false, 'grid', GRID_LEVEL); }
    }
    // 軸：空心圈的地方斷開，正向畫箭頭（右、上）
    const xSegs = clipOut([gl, ay], [gr, ay], ringBoxes);
    xSegs.forEach(([p, q]) => push('line', p, q, AXIS_THICK, false, 'axis:x'));
    push('arrow', [xSegs.length ? Math.max(gr, xSegs[xSegs.length - 1][1][0]) : gr, ay], [gr + EXT, ay], AXIS_THICK, false, 'axis:xr');
    const ySegs = clipOut([ax, gb], [ax, gt], ringBoxes);
    ySegs.forEach(([p, q]) => push('line', p, q, AXIS_THICK, false, 'axis:y'));
    push('arrow', [ax, gt], [ax, gt - EXT], AXIS_THICK, false, 'axis:yt');
    // 刻度：每格一樣大；點的地方不畫
    const onDot = (x, y) => dotBoxes.some(r => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]);
    for (let k = 0; k <= cfg.x.n; k++) { const x = gl + k * unit; if (k !== kx && !onDot(x, ay)) push('line', [x, ay - TICK], [x, ay + TICK], 1, false, 'tick'); }
    for (let k = 0; k <= cfg.y.n; k++) { const y = gb - k * unit; if (k !== ky && !onDot(ax, y)) push('line', [ax - TICK, y], [ax + TICK, y], 1, false, 'tick'); }
    // 連線、直線：空心圈裡斷開
    const mark = o2 => objs.push(Object.assign(o2, { dash: false, tag: tag('mark') }));
    for (const [p, q] of segs) for (const [u, v] of clipOut(p, q, ringBoxes)) mark({ type: 'line', pts: [u, v], thick: LINE_THICK });
    // 點
    for (const d of dots) {
      const [x, y] = d.c;
      if (d.hollow) mark({ type: 'ellipse', pts: [[x - RING_R, y - RING_R], [x + RING_R, y + RING_R]], thick: 1 });
      else mark({ type: 'ellipse', pts: [[x - DOT_R, y - DOT_R], [x + DOT_R, y + DOT_R]], thick: 1, fill: 7 });
    }
    return { objs, labels, unit, tips: { x: [gr + EXT, ay], y: [ax, gt - EXT] } };
  }

  // 頁面上某個平面的兩個箭頭尖端（搬過也對）
  function locate(objs, id) {
    const xr = objs.find(o => o.tag === `cp:${id}:axis:xr`), yt = objs.find(o => o.tag === `cp:${id}:axis:yt`);
    return xr && yt ? { x: xr.pts[1], y: yt.pts[1] } : null;
  }
  const strip = (arr, id) => arr.filter(o => !(o.tag && o.tag.startsWith(`cp:${id}:`)));
  const planeOf = o => { const m = /^cp:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };

  const api = { parseMarks, undefinedNames, answerText, setup, outside, build, locate, strip, planeOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CoordGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

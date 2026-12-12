// 數線觸圖：範圍、每格、標記 → 觸圖製作的物件（pg.objs）與點字標籤
//   座標單位是點（Tiger 20 dpi，一點 1.27 mm）。數字點字用 Nemeth 下位數字（分數 ⠹…⠌…⠼、帶分數 ⠸⠹…⠸⠼、負號 ⠤、小數點 ⠨）
//   標記：點「3」「○3」「A=2.5」、範圍「x>2」「-1<=x<3」、跳躍「0→3→7」
//   物件、標籤帶 tag「nl:<id>:<part>」（axis 數線、tick 刻度、num 刻度數字、mark 標記、no 題號）；「改內容」照刻度的位置整條重畫
// 瀏覽器：window.NumLineGen；node：module.exports
(function (root) {
  'use strict';

  const EXT = 10;                 // 數線超出頭尾刻度的長度（右端箭頭）
  const TICK = { major: 6, minor: 3, origin: 10 }, TICK_THICK = { major: 2, minor: 1, origin: 3 };   // 0（原點）的刻度最長最粗
  const AXIS_THICK = 2, DOT_R = 3, RING_R = 4;
  const LABEL_GAP = 3;            // 刻度下端到數字點字的空隙
  const RANGE_H = 16, RANGE_STEP = 8;   // 範圍線離數線的高度（第二條再往上）
  const MIN_UNIT = 4;             // 一格最少幾點（約 5 mm）
  const MAX_STEPS = 60;

  const rd = Math.round;
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  const Q = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; };
  const add = (a, b) => Q(a.n * b.d + b.n * a.d, a.d * b.d);
  const sub = (a, b) => Q(a.n * b.d - b.n * a.d, a.d * b.d);
  const div = (a, b) => Q(a.n * b.d, a.d * b.n);
  const val = a => a.n / a.d;
  const cmp = (a, b) => a.n * b.d - b.n * a.d;

  // ── 數字 ─────────────────────────────────────────────
  const norm = s => String(s).trim()
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[−－–—]/g, '-').replace(/[／]/g, '/').replace(/[．]/g, '.').replace(/[＋]/g, '+')
    .replace(/\s+/g, '');
  // 「3」「-2」「0.5」「1/4」「3分之1」「1又1/4」「1又4分之1」→ { n, d }；看不懂 undefined
  function parseNum(s) {
    s = norm(s).replace(/(\d+)分之(\d+)/g, '$2/$1');
    let m;
    if ((m = /^(-?)(\d+)$/.exec(s))) return Q((m[1] ? -1 : 1) * +m[2]);
    if ((m = /^(-?)(\d*)\.(\d+)$/.exec(s))) { const d = 10 ** m[3].length; return Q((m[1] ? -1 : 1) * (+(m[2] || 0) * d + +m[3]), d); }
    if ((m = /^(-?)(\d+)\/(\d+)$/.exec(s)) && +m[3]) return Q((m[1] ? -1 : 1) * +m[2], +m[3]);
    if ((m = /^(-?)(\d+)(?:又|\+)(\d+)\/(\d+)$/.exec(s)) && +m[4]) return Q((m[1] ? -1 : 1) * (+m[2] * +m[4] + +m[3]), +m[4]);
    return undefined;
  }
  // 數字怎麼寫：輸入有分數就寫分數，有小數就寫小數（位數照輸入），不然整數
  function numStyle(...inputs) {
    const ss = inputs.map(s => norm(s));
    if (ss.some(s => /\/|分之|又/.test(s))) {
      const ds = inputs.map(parseNum).filter(Boolean).map(q => q.d);
      return { kind: 'frac', D: ds.reduce((a, b) => a / gcd(a, b) * b, 1) };
    }
    const k = Math.max(0, ...ss.map(s => (/\.(\d+)/.exec(s) || ['', ''])[1].length));
    return k ? { kind: 'dec', k } : { kind: 'int' };
  }
  // 分數的各部分：{ neg, whole, num, den }（整數 num = 0）
  function fracParts(v, style, o) {
    const neg = v.n < 0, a = Q(Math.abs(v.n), v.d);
    if (a.d === 1) return { neg, whole: a.n, num: 0, den: 1 };
    let num = a.n, den = a.d;
    if (!o.reduce && style.D % den === 0) { num *= style.D / den; den = style.D; }
    if (o.mixed !== false && num > den) return { neg, whole: Math.floor(num / den), num: num % den, den };
    return { neg, whole: 0, num, den };
  }
  // 整數數線上的非整數（2.5、1/3）：能寫成有限小數就寫小數，不然寫分數
  function eff(v, style) {
    if (style.kind !== 'int' || v.d === 1) return style;
    let d = v.d, k2 = 0, k5 = 0;
    while (d % 2 === 0) { d /= 2; k2++; }
    while (d % 5 === 0) { d /= 5; k5++; }
    return d === 1 ? { kind: 'dec', k: Math.max(k2, k5) } : { kind: 'frac', D: v.d };
  }
  // 文字：3、-2、0.5、3/4、1又1/4
  function numText(v, style, o = {}) {
    style = eff(v, style);
    if (style.kind === 'dec') return (val(v)).toFixed(style.k).replace(/^-0(\.0+)?$/, '0$1');
    if (style.kind === 'int' || v.d === 1 && style.kind !== 'frac') return String(rd(val(v)));
    const p = fracParts(v, style, o), s = p.neg ? '-' : '';
    if (!p.num) return s + p.whole;
    return s + (p.whole ? p.whole + '又' : '') + p.num + '/' + p.den;
  }
  const DIG = '⠴⠂⠆⠒⠲⠢⠖⠶⠦⠔';
  const digits = s => [...String(s)].map(c => c === '.' ? '⠨' : DIG[+c]).join('');
  // 點字（Nemeth）：sign = 開頭的數字前加數字記號 ⠼；負數是負號後面再加 ⠼（-3 → ⠤⠼⠒），分數前不加
  function numBraille(v, style, o = {}) {
    const sign = o.sign !== false;
    style = eff(v, style);
    if (style.kind !== 'frac' || v.d === 1) {
      const t = numText(v, style, o);
      return t[0] === '-' ? '⠤' + (sign ? '⠼' : '') + digits(t.slice(1)) : (sign ? '⠼' : '') + digits(t);
    }
    const p = fracParts(v, style, o), lead = p.neg ? '⠤' : '';
    if (!p.num) return lead + (sign ? '⠼' : '') + digits(p.whole);
    if (!p.whole) return lead + '⠹' + digits(p.num) + '⠌' + digits(p.den) + '⠼';
    return lead + (sign ? '⠼' : '') + digits(p.whole) + '⠸⠹' + digits(p.num) + '⠌' + digits(p.den) + '⠸⠼';
  }

  // ── 標記 ─────────────────────────────────────────────
  const NUM = String.raw`-?\d+(?:\.\d+)?(?:(?:又|\+)\d+\/\d+|\/\d+)?|-?\.\d+|\d+分之\d+|\d+又\d+分之\d+`;
  const OPS = { '<': ['<', false], '<=': ['<', true], '≤': ['<', true], '>': ['>', false], '>=': ['>', true], '≥': ['>', true] };
  // 一題的標記（空格、逗號、頓號隔開）→ { items, bad }
  function parseMarks(text) {
    let s = String(text).trim()
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[−－–—]/g, '-').replace(/[／]/g, '/').replace(/[．]/g, '.').replace(/[＝]/g, '=').replace(/[＜]/g, '<').replace(/[＞]/g, '>')
      .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[：]/g, ':').replace(/[ｘＸ]/g, 'x')
      .replace(/->|⟶/g, '→')
      .replace(/\s*(<=|>=|≤|≥|<|>|=|→)\s*/g, '$1');
    const items = [], bad = [];
    if (!s || /^(空白|無|-)$/.test(s)) return { items, bad };
    for (const tok of s.split(/[,，、;；\s]+/)) {
      if (!tok) continue;
      const it = parseMark(tok);
      if (it) { it.src = tok; items.push(it); } else bad.push(tok);
    }
    return { items, bad };
  }
  function parseMark(t) {
    let m;
    if (t.includes('→')) {
      const vals = t.split('→').map(parseNum);
      return vals.length >= 2 && vals.every(Boolean) ? { type: 'jump', vals } : null;
    }
    const re = (src) => new RegExp('^' + src + '$', 'i');
    // 兩邊：-1<x<=3（也可以 3>x>-1）
    if ((m = re(`(${NUM})(<=|≤|<|>=|≥|>)([a-z])(<=|≤|<|>=|≥|>)(${NUM})`).exec(t))) {
      const a = parseNum(m[1]), b = parseNum(m[5]), o1 = OPS[m[2]], o2 = OPS[m[4]];
      if (!a || !b || o1[0] !== o2[0]) return null;
      const [lo, loC, hi, hiC] = o1[0] === '<' ? [a, o1[1], b, o2[1]] : [b, o2[1], a, o1[1]];
      return cmp(lo, hi) < 0 ? { type: 'range', x: m[3], lo: { v: lo, closed: loC }, hi: { v: hi, closed: hiC } } : null;
    }
    if ((m = re(`([a-z])(<=|≤|<|>=|≥|>)(${NUM})`).exec(t))) {
      const v = parseNum(m[3]), [op, c] = OPS[m[2]];
      return v ? (op === '>' ? { type: 'range', x: m[1], lo: { v, closed: c }, hi: null } : { type: 'range', x: m[1], lo: null, hi: { v, closed: c } }) : null;
    }
    if ((m = re(`(${NUM})(<=|≤|<|>=|≥|>)([a-z])`).exec(t))) {   // 3<x 等於 x>3
      const v = parseNum(m[1]), [op, c] = OPS[m[2]];
      return v ? (op === '<' ? { type: 'range', x: m[3], lo: { v, closed: c }, hi: null } : { type: 'range', x: m[3], lo: null, hi: { v, closed: c } }) : null;
    }
    // 點：3、●3、○3、A=3、A:3、A(3)、○A(3)
    if ((m = re(`([○◯●])?(?:([A-Z][′']?)(?:[=:]|(?=\\())?)?\\(?(${NUM})\\)?`).exec(t))) {
      const v = parseNum(m[3]);
      return v ? { type: 'point', v, hollow: /[○◯]/.test(m[1] || ''), name: m[2] ? m[2].toUpperCase().replace('′', "'") : '' } : null;
    }
    return null;
  }
  // 答案的寫法（標題、答案清單；點字轉得出來、念得順）：3、空心5、A在2.5、x大於2、負1小於等於x小於3、0到3到7
  //   負數寫「負」，分數寫「4分之1」「1又4分之1」
  function wordNum(v, style, o) {
    return numText(v, style, o).replace(/^-/, '負').replace(/(\d+)\/(\d+)/, '$2分之$1');
  }
  function markText(it, style, o = {}) {
    const w = v => wordNum(v, style, o);
    if (it.type === 'point') return (it.hollow ? '空心' : '') + (it.name ? it.name + '在' : '') + w(it.v);
    if (it.type === 'jump') return it.vals.map(w).join('到');
    const x = it.x || 'x', lt = c => c ? '小於等於' : '小於', gt = c => c ? '大於等於' : '大於';
    if (it.lo && it.hi) return w(it.lo.v) + lt(it.lo.closed) + x + lt(it.hi.closed) + w(it.hi.v);
    return it.lo ? x + gt(it.lo.closed) + w(it.lo.v) : x + lt(it.hi.closed) + w(it.hi.v);
  }
  const answerText = (items, style, o) => items.map(it => markText(it, style, o)).join('、');
  // 標記用到的數字
  const markVals = it => it.type === 'point' ? [it.v] : it.type === 'jump' ? it.vals : [it.lo && it.lo.v, it.hi && it.hi.v].filter(Boolean);

  // ── 設定檢查 ─────────────────────────────────────────
  // { from, to, step }（文字）→ { ok, from, to, step, n, style } 或 { error }
  function setup(fromS, toS, stepS) {
    const from = parseNum(fromS), to = parseNum(toS), step = parseNum(stepS);
    if (!from) return { error: `看不懂起點「${fromS}」` };
    if (!to) return { error: `看不懂終點「${toS}」` };
    if (!step || step.n <= 0) return { error: `看不懂每格「${stepS}」（要大於 0）` };
    if (cmp(from, to) >= 0) return { error: '終點要比起點大' };
    const q = div(sub(to, from), step);
    if (q.d !== 1) return { error: `從 ${fromS} 到 ${toS} 不是剛好 ${stepS} 的整數倍` };
    if (q.n > MAX_STEPS) return { error: `一共 ${q.n} 格，太多了（最多 ${MAX_STEPS} 格）` };
    return { ok: true, from, to, step, n: q.n, style: numStyle(fromS, toS, stepS) };
  }
  // 標記有沒有超出範圍；回傳超出的標記文字
  function outside(items, cfg) {
    return items.filter(it => markVals(it).some(v => cmp(v, cfg.from) < 0 || cmp(v, cfg.to) > 0)).map(it => it.src);
  }

  // ── 畫 ───────────────────────────────────────────────
  // opts = { id, area:{x,y,w,h}, y, x0?, x1?, cfg (setup 的結果), items, every:'auto'|'ends'|'none'|數字, mixed, reduce, sign, jumpLabels, no:'1.'|'' }
  //   brl = { toBraille(text), brlWidth(brl), height }
  //   x0、x1（頭尾刻度的位置）沒給就照 area 算
  //   回傳 { objs, labels, every（實際用的）} 或 { error }
  function build(opts, brl) {
    const { id, cfg, items = [], y } = opts, tag = p => `nl:${id}:${p}`;
    const o = { mixed: opts.mixed, reduce: opts.reduce, sign: opts.sign };
    const bh = brl.height;
    const values = []; for (let k = 0; k <= cfg.n; k++) values.push(add(cfg.from, Q(cfg.step.n * k, cfg.step.d)));
    const tickBrl = values.map(v => numBraille(v, cfg.style, o)), tickW = tickBrl.map(b => brl.brlWidth(b));
    const noBrl = opts.no ? brl.toBraille(opts.no) : '', noW = noBrl ? brl.brlWidth(noBrl) : 0;
    let x0 = opts.x0, x1 = opts.x1;
    if (x0 == null || x1 == null) {
      const a = opts.area;
      x0 = a.x + Math.max(EXT, rd(tickW[0] / 2)) + (noW ? noW + 4 : 0);
      x1 = a.x + a.w - Math.max(EXT + 4, rd(tickW[cfg.n] / 2));
    }
    const unit = (x1 - x0) / cfg.n;
    if (unit < MIN_UNIT) return { error: `一格只有 ${unit.toFixed(1)} 點，太密了（至少 ${MIN_UNIT} 點；請減少格數或把每格改大）` };
    const xOf = v => rd(x0 + val(div(sub(v, cfg.from), cfg.step)) * unit);
    const tickX = values.map(v => xOf(v));

    // 哪些刻度標數字
    const maxW = Math.max(...tickW);
    let every = opts.every;
    if (every === 'auto') every = [1, 2, 4, 5, 10, 20, 25, 50].find(N => maxW + LABEL_GAP <= N * unit) || 'ends';
    // 跳著標時從 0（原點）數起，0 一定標；範圍沒有 0 時從起點數
    const k0 = Math.max(0, values.findIndex(v => v.n === 0));
    const isOrigin = k => values[k].n === 0;
    const labeled = k => every === 'none' ? false : every === 'ends' ? k === 0 || k === cfg.n || isOrigin(k) : (k - k0) % every === 0;
    // 刻度大小只看數值、不看有沒有標數字（同樣間距的刻度一樣大）：整數數線全部一樣；分數、小數數線的整數長、其他短
    const isMajor = k => cfg.style.kind === 'int' || values[k].d === 1;
    const hasOrigin = values.some(v => v.n === 0);

    // 空心圈的位置：數線、刻度在圈裡斷開；實心點上不畫刻度（點和刻度疊在一起摸不清楚）
    const rings = [], dots = [];
    for (const it of items) {
      if (it.type === 'point') (it.hollow ? rings : dots).push(xOf(it.v));
      if (it.type === 'range') for (const b of [it.lo, it.hi]) if (b) (b.closed ? dots : rings).push(xOf(b.v));
    }
    const inRing = x => rings.some(r => Math.abs(x - r) <= RING_R) || dots.some(r => Math.abs(x - r) <= DOT_R);

    const objs = [], labels = [];
    // 數線：左端（不加箭頭，箭頭只畫在正向；起點是負數時多延伸一點）、中段（空心圈處斷開）、右端箭頭
    const L = x0 - (cfg.from.n < 0 ? EXT : 4);
    objs.push({ type: 'line', pts: [[x0, y], [L, y]], thick: AXIS_THICK, dash: false, tag: tag('axis:l') });
    const cuts = [...new Set(rings)].sort((a, b) => a - b);
    let sx = x0;
    for (const r of cuts) {
      const a = r - RING_R - 1, b = r + RING_R + 1;
      if (a > sx) objs.push({ type: 'line', pts: [[sx, y], [a, y]], thick: AXIS_THICK, dash: false, tag: tag('axis') });
      sx = Math.max(sx, b);
    }
    if (x1 > sx) objs.push({ type: 'line', pts: [[sx, y], [x1, y]], thick: AXIS_THICK, dash: false, tag: tag('axis') });
    objs.push({ type: 'arrow', pts: [[Math.max(sx, x1), y], [x1 + EXT, y]], thick: AXIS_THICK, dash: false, tag: tag('axis:r') });

    // 刻度與數字（擠不下時上下兩排交錯）
    let lastRight = [-1e9, -1e9], row = 0;
    for (let k = 0; k <= cfg.n; k++) {
      const x = tickX[k], kind = isOrigin(k) ? 'origin' : isMajor(k) ? 'major' : 'minor', len = TICK[kind];
      if (!inRing(x)) objs.push({ type: 'line', pts: [[x, y - len], [x, y + len]], thick: TICK_THICK[kind], dash: false, tag: tag('tick:' + k) });
      if (!labeled(k)) continue;
      const bw = tickW[k], lx = rd(x - bw / 2);
      row = lx >= lastRight[0] + LABEL_GAP ? 0 : lx >= lastRight[1] + LABEL_GAP ? 1 : (row ^ 1);
      lastRight[row] = lx + bw;
      const top = y + Math.max(TICK.major, len) + LABEL_GAP + row * (bh + 3);
      labels.push({ text: numText(values[k], cfg.style, o), brl: tickBrl[k], manual: true, cx: x, cy: rd(top + bh / 2), x: lx, y: top, tag: tag('num') });
    }
    // 題號（數線左邊）
    if (noBrl) {
      const lx = L - 4 - noW;
      labels.push({ text: opts.no, brl: noBrl, manual: true, cx: rd(lx + noW / 2), cy: y, x: lx, y: rd(y - bh / 2), tag: tag('no') });
    }

    // 標記
    const mark = o2 => objs.push(Object.assign(o2, { dash: false, tag: tag('mark') }));
    const dot = (x, hollow) => hollow
      ? mark({ type: 'ellipse', pts: [[x - RING_R, y - RING_R], [x + RING_R, y + RING_R]], thick: 1 })
      : mark({ type: 'ellipse', pts: [[x - DOT_R, y - DOT_R], [x + DOT_R, y + DOT_R]], thick: 1, fill: 7 });
    let level = 0;
    const arcs = [];
    for (const it of items) {
      if (it.type === 'point') {
        const x = xOf(it.v);
        dot(x, it.hollow);
        if (it.name) {
          const b = brl.toBraille(it.name), bw = brl.brlWidth(b), top = y - RING_R - 3 - bh;
          labels.push({ text: it.name, brl: b, manual: true, cx: x, cy: rd(top + bh / 2), x: rd(x - bw / 2), y: top, tag: tag('mark') });
        }
      } else if (it.type === 'range') {
        const h = RANGE_H + RANGE_STEP * level++, top = y - h;
        const xs = [];
        for (const b of [it.lo, it.hi]) if (b) {
          const x = xOf(b.v); xs.push(x);
          dot(x, !b.closed);
          mark({ type: 'line', pts: [[x, y - (b.closed ? DOT_R : RING_R) - 1], [x, top]], thick: 2 });
        }
        if (it.lo && it.hi) mark({ type: 'line', pts: [[xs[0], top], [xs[1], top]], thick: 2 });
        else if (it.lo) mark({ type: 'arrow', pts: [[xs[0], top], [x1 + EXT, top]], thick: 2 });
        else mark({ type: 'arrow', pts: [[xs[0], top], [x0 - EXT, top]], thick: 2 });
      } else if (it.type === 'jump') {
        for (let j = 0; j + 1 < it.vals.length; j++) {
          const a = xOf(it.vals[j]), b = xOf(it.vals[j + 1]);
          if (a === b) continue;
          const w = Math.abs(b - a), base = y - (hasOrigin ? TICK.origin : TICK.major) - 2;   // 弧的兩端停在刻度上方（有原點時在原點刻度上方）
          // 跟前面的弧重疊（往回跳、跳過頭）時加高，弧和弧至少隔 7 點
          let h = Math.min(22, Math.max(7, rd(w * 0.4)));
          const lo = Math.min(a, b), hi = Math.max(a, b);
          while (arcs.some(r => r.lo < hi && lo < r.hi && Math.abs(r.h - h) < 7)) h += 7;
          arcs.push({ lo, hi, h });
          const N = Math.max(8, Math.ceil(w / 3)), pts = [];
          for (let s = 0; s <= N; s++) {
            const t = s / N, p = [rd((a + b) / 2 - (b - a) / 2 * Math.cos(Math.PI * t)), rd(base - h * Math.sin(Math.PI * t))];
            if (!pts.length || pts[pts.length - 1][0] !== p[0] || pts[pts.length - 1][1] !== p[1]) pts.push(p);
          }
          // 最後一段用箭頭（從弧的 80% 處拉到終點），前面用手畫線
          const cut = Math.max(1, Math.floor(pts.length * 0.8));
          mark({ type: 'pen', pts: pts.slice(0, cut + 1), thick: 2 });
          mark({ type: 'arrow', pts: [pts[cut], pts[pts.length - 1]], thick: 2 });
          if (opts.jumpLabels) {
            const d = sub(it.vals[j + 1], it.vals[j]), ad = Q(Math.abs(d.n), d.d);
            const text = (d.n > 0 ? '+' : '-') + numText(ad, cfg.style, o);
            const b2 = d.n > 0 ? '⠬' + numBraille(ad, cfg.style, { ...o, sign: false }) : numBraille(d, cfg.style, o);
            const bw = brl.brlWidth(b2), top = base - h - 3 - bh;
            labels.push({ text, brl: b2, manual: true, cx: rd((a + b) / 2), cy: rd(top + bh / 2), x: rd((a + b) / 2 - bw / 2), y: top, tag: tag('mark') });
          }
        }
      }
    }
    return { objs, labels, every };
  }

  // 頁面上某條數線的位置：頭尾刻度的 x、數線的 y（從數線左端 axis:l 的起點、右端箭頭 axis:r 的尖端算，搬過也對）
  //   刻度的 tag 帶第幾格（nl:<id>:tick:<k>），空心圈上的刻度沒畫，所以不從刻度算
  function locate(objs, id) {
    const l = objs.find(o => o.tag === `nl:${id}:axis:l`), r = objs.find(o => o.tag === `nl:${id}:axis:r`);
    if (!l || !r) return null;
    return { x0: l.pts[0][0], x1: r.pts[1][0] - EXT, y: l.pts[0][1] };
  }
  // 拿掉某條數線的所有物件、標籤
  const strip = (arr, id) => arr.filter(o => !(o.tag && o.tag.startsWith(`nl:${id}:`)));
  // 物件屬於哪條數線
  const lineOf = o => { const m = /^nl:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };

  const api = { parseNum, numStyle, numText, numBraille, parseMarks, markText, answerText, setup, outside, build, locate, strip, lineOf, Q };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NumLineGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

// 坐標平面觸圖：x、y 範圍、每格、標記 → 觸圖製作的物件（pg.objs）與點字標籤
//   座標單位是點（Tiger 20 dpi，一點 1.27 mm）。數字點字沿用 numline-gen.js（Nemeth 下位數字，負數 ⠤⠼⠒）
//   標記：點「A(2,3)」「(2,3)」「○A(2,3)」（後面加「標坐標」連坐標一起標）、連線「A-B-C-A」「(0,0)-(2,3)」、射線「A-B-」、直線「-A-B-」「y=2x+1」「y=3」「x=-2」、
//     二次函數「y=x²-2x-3」「y=-1/2(x-1)²+4」「y=(x+1)(x-3)」；前面加「虛線」畫虛線（連線也可以寫「A..B」）
//     圓錐曲線「x²+y²=9」「x²/9+y²/4=1」「x²/9-y²/4=1」「y²=4x」「x²+y²-2x-4y-4=0」（沒有 xy 項）；直線也可以寫「2x+3y=6」
//     點的坐標可以有根號「F(√5,0)」「(1+√5,2)」
//   x、y 每格可以不同（格子還是正方形，只是代表的數值不同）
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
  const add = (a, b) => Q(a.n * b.d + b.n * a.d, a.d * b.d);
  const mul = (a, b) => Q(a.n * b.n, a.d * b.d);
  const val = a => a.n / a.d;
  const cmp = (a, b) => a.n * b.d - b.n * a.d;

  // ── 標記 ─────────────────────────────────────────────
  // LaTeX → 這裡的寫法：\frac{1}{2} → 1/2、3\frac{1}{2} → 3又1/2、\overline{AB} → A-B、\overrightarrow{AB} → A-B-、\overleftrightarrow{AB} → -A-B-
  function fromLatex(s) {
    if (!/[\\$]/.test(s)) return s;
    s = s.replace(/\\(?:quad|qquad)(?![a-z])/gi, '、')
      .replace(/\\\((.*?)\\\)|\$\$?(.*?)\$\$?/g, (_, a, b) => ' ' + (a !== undefined ? a : b).replace(/\\ /g, '').replace(/\s+/g, '') + ' ')   // 算式裡的空格沒有意義
      .replace(/\\[,;:! ]/g, '').replace(/\\(?:left|right|displaystyle)(?![a-z])\s*/gi, '')
      .replace(/\\[dt]frac(?![a-z])/g, '\\frac').replace(/\s*\\(?:times|cdot)(?![a-z])\s*/g, '*')
      .replace(/\^\s*\{?\s*\\prime\s*\}?/g, "'").replace(/\^\s*\{\s*2\s*\}/g, '^2')
      .replace(/\\(overline|overrightarrow|overleftrightarrow)\s*\{\s*([A-Z]'?)\s*([A-Z]'?)\s*\}/g,
        (_, k, a, b) => ' ' + (k === 'overleftrightarrow' ? '-' : '') + a + '-' + b + (k === 'overline' ? '' : '-') + ' ')
      .replace(/\\sqrt\s*\{\s*(\d+)\s*\}/g, '√$1').replace(/\\sqrt\s*(\d)/g, '√$1')
      .replace(/\\frac\s*(\d)\s*(\d)/g, '\\frac{$1}{$2}');
    // 分數由內往外換；後面接 x 或括號（不是坐標）的空格拿掉
    const F = /(\d\s*)?\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}(\s+(?=[xy](?!\s*=)|\((?![^()]*,)))?/;
    for (let m; (m = F.exec(s));) {
      const [all, whole, n, d] = m, int = /^\s*\d+\s*$/.test(n) && /^\s*\d+\s*$/.test(d), num = int || !whole && /^\s*\d*√\d+\s*$/.test(n) && /^\s*\d+\s*$/.test(d), before = s.slice(0, m.index).trimEnd().slice(-1);
      const neg = /^\s*-\s*(\d+|\d*√\d+)\s*$/.test(n) && /^\s*\d+\s*$/.test(d) && !whole && /^[=,(，（]?$/.test(before);
      const t = num || neg ? (n + '/' + d).replace(/\s/g, '') : '((' + n + ')/(' + d + '))';
      s = s.slice(0, m.index) + (whole ? whole.trim() + (num ? '又' : '*') : '') + t + s.slice(m.index + all.length);
    }
    return s.replace(/[{}]/g, '');
  }
  const norm = s => fromLatex(String(s)).trim()
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[−－–—]/g, '-').replace(/[／]/g, '/').replace(/[．]/g, '.').replace(/[＝]/g, '=').replace(/[＋]/g, '+')
    .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[′’]/g, "'").replace(/[◯]/g, '○').replace(/[●]/g, '').replace(/[＾]/g, '^').replace(/\^\{?2\}?/g, '²')
    // 式子裡的空格：「y = x² - 2x - 3」「y=x² -2x」；「虛線」「標坐標」跟著它的標記
    .replace(/\s*=\s*/g, '=').replace(/\s*\+\s*/g, '+').replace(/\s+-\s+/g, '-').replace(/\s+-(?=[\dxy√])/g, '-').replace(/根號\s*/g, '√')
    .replace(/虛線[\s:：]*/g, '虛線').replace(/\s*標[坐座]標/g, '標坐標');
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
  // 有根號的數：√5、-2√3、√5/2、1+√5 → [{ neg, num（沒寫是 ''）, rad（沒有根號是 ''）, den, raw }]；看不懂 null
  function surdTerms(src) {
    const s = String(src).replace(/\s+/g, ''), ts = s.match(/[+-]?[^+-]+/g);
    if (!/√/.test(s) || !ts || ts.join('') !== s) return null;
    const out = ts.map(t => {
      const neg = t[0] === '-', raw = t.replace(/^[+-]/, ''), m = /^(\d+(?:\.\d+)?)?√(\d+)(?:\/([1-9]\d*))?$/.exec(raw);
      return m ? { neg, num: m[1] || '', rad: m[2], den: m[3] || '', raw } : parseNum(raw) ? { neg, rad: '', raw } : null;
    });
    return out.every(Boolean) ? out : null;
  }
  // 坐標 → { n, d }；有根號的 n 是小數、d 是 1（文字、點字照輸入的寫法，見 surdTerms）
  function parseCoord(src) {
    const q = parseNum(src);
    if (q) return q;
    const ts = surdTerms(src);
    return ts ? real(ts.reduce((a, t) => a + (t.neg ? -1 : 1) * (t.rad ? +(t.num || 1) * Math.sqrt(+t.rad) / +(t.den || 1) : val(parseNum(t.raw))), 0)) : undefined;
  }
  const real = x => ({ n: x, d: 1 });
  const same = (a, b) => Math.abs(val(a) - val(b)) < 1e-9;
  // 一個點：A(2,3)、(2,3)、○A(2,3)；A（只有名字，要在別處定義）
  function parsePointRef(t) {
    let m;
    if ((m = new RegExp(`^(○)?(${NAME})?\\(([^,()]+),([^,()]+)\\)$`, 'i').exec(t))) {
      const x = parseCoord(m[3]), y = parseCoord(m[4]);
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
  // x、y 的多項式（最多二次）→ { '20': x² 的係數, '11', '02', '10', '01', '00' }（沒有的不列）；看不懂 null；{ error } 是說得出原因的
  //   2x+1、-x、1/2x-3、x²-2x-3、-1/2(x-1)²+4、x²/9+y²/4；乘除從左到右算（1/2x 是二分之一 x）
  function parsePoly(src) {
    const toks = src.match(/\d+又\d+分之\d+|\d+又\d+\/\d+|\d+分之\d+|\d*\.\d+|\d+|[xy²()+\-*×/]/gi);
    if (!toks || toks.join('') !== src) return /√/.test(src) ? { error: '式子裡還不能有根號（點的坐標可以）' } : null;
    let i = 0;
    const plus = (p, q, s) => {
      const o = { ...p };
      for (const k in q) { o[k] = (s < 0 ? sub : add)(o[k] || Q(0), q[k]); if (!o[k].n) delete o[k]; }
      return o;
    };
    const times = (p, q) => {
      let o = {};
      for (const a in p) for (const b in q) {
        const m = +a[0] + +b[0], n = +a[1] + +b[1];
        if (m + n > 2) throw new Error('!式子最多到二次');
        o = plus(o, { [m + '' + n]: mul(p[a], q[b]) }, 1);
      }
      return o;
    };
    const factor = () => {
      const t = toks[i++];
      let p;
      if (t === undefined) throw new Error('少了一項');
      if (t === '(') { p = expr(); if (toks[i++] !== ')') throw new Error('少了右括號'); }
      else if (/^x$/i.test(t)) p = { 10: Q(1) };
      else if (/^y$/i.test(t)) p = { '01': Q(1) };
      else { const v = parseNum(t); if (!v) throw new Error('看不懂'); p = v.n ? { '00': v } : {}; }
      if (toks[i] === '²') { i++; p = times(p, p); }
      return p;
    };
    const term = () => {
      let p = factor();
      while (i < toks.length && !/^[+\-)]$/.test(toks[i])) {
        const op = /^[*×/]$/.test(toks[i]) ? toks[i++] : '*', q = factor();
        if (op !== '/') { p = times(p, q); continue; }
        if (Object.keys(q).join() !== '00') throw new Error('!除數只能是數字');
        p = times(p, { '00': div(Q(1), q['00']) });
      }
      return p;
    };
    function expr() {
      let p = {}, first = true;
      while (first || (i < toks.length && /^[+-]$/.test(toks[i]))) {
        const s = /^[+-]$/.test(toks[i]) ? toks[i++] : '+';
        p = plus(p, term(), s === '-' ? -1 : 1);
        first = false;
      }
      return p;
    }
    try { const p = expr(); return i === toks.length ? p : null; } catch (e) { return e.message[0] === '!' ? { error: e.message.slice(1) } : null; }
  }
  // 方程式 → 標記：line（y=ax+b）、vline（x=c）、quad（y=ax²+bx+c）、hquad（x=ay²+by+c）、
  //   conic（(x-h)²/p + (y-k)²/q = 1；p、q 都正是橢圓（相等是圓），一正一負是雙曲線）
  function parseEquation(t) {
    const sides = t.split('=');
    if (sides.length !== 2) return null;
    // x=√5、y=-√3
    if (/^[xy]$/i.test(sides[0]) && surdTerms(sides[1])) { const c = parseCoord(sides[1]); return /x/i.test(sides[0]) ? { type: 'vline', c } : { type: 'line', a: Q(0), b: c }; }
    const L = parsePoly(sides[0]), S = parsePoly(sides[1]);
    if (!L || !S) return null;
    if (L.error || S.error) return { error: L.error || S.error };
    const co = k => sub(L[k] || Q(0), S[k] || Q(0)), A = co('20'), B = co('11'), C = co('02'), D = co('10'), E = co('01'), F = co('00');
    const by = (v, w) => sub(Q(0), div(v, w)), dec = /\./.test(t);     // -v/w
    if (B.n) return { error: '有 xy 項的（斜的圓錐曲線）還不能畫' };
    if (!A.n && !C.n) return E.n ? { type: 'line', a: by(D, E), b: by(F, E) } : D.n ? { type: 'vline', c: by(F, D) } : null;
    if (!C.n) return E.n ? { type: 'quad', a: by(A, E), b: by(D, E), c: by(F, E), dec } : { error: '這不是曲線（只有 x）' };
    if (!A.n) return D.n ? { type: 'hquad', a: by(C, D), b: by(E, D), c: by(F, D), dec } : { error: '這不是曲線（只有 y）' };
    const two = Q(2), h = by(D, mul(two, A)), k = by(E, mul(two, C));
    const G = sub(add(mul(A, mul(h, h)), mul(C, mul(k, k))), F);         // A(x-h)² + C(y-k)² = G
    if (!G.n) return { error: '畫出來只有一點或兩條直線' };
    const p = div(G, A), q = div(G, C);
    if (p.n < 0 && q.n < 0) return { error: '沒有圖形（沒有點符合這個式子）' };
    return { type: 'conic', kind: p.n < 0 || q.n < 0 ? 'hyper' : cmp(p, q) === 0 ? 'circle' : 'ellipse', h, k, p, q, dec };
  }
  // 輸入的文字 → 一題一題（空一行隔開，同幾何圖形）；每題是原文、可以有好幾行
  const splitProblems = text => String(text).replace(/\r\n?/g, '\n').split(/\n[ \t　]*(?:\n[ \t　]*)+/).map(s => s.trim()).filter(Boolean);
  // 舊檔、寫在同一行的標記 → 一行一項（改內容時好讀）；已經分行、有 LaTeX 或看不懂的照原文
  function toLines(marks) {
    if (/[\n\\$]/.test(marks)) return marks;
    const { items, bad } = parseMarks(marks);
    return bad.length || items.length < 2 ? marks : items.map(it => it.src.replace(/^虛線/, '虛線 ').replace(/標坐標$/, ' 標坐標')).join('\n');
  }
  // 一題的標記（一行一項，或同一行用空格、頓號隔開）→ { items, bad（看不懂的）, why（說得出原因的） }
  function parseMarks(text) {
    const items = [], bad = [], why = [];
    const toks = String(text).split(/\r?\n/).map(norm).filter(s => s && !/^(空白|無|-)$/.test(s)).flatMap(splitTokens);
    for (const raw of toks) {
      const tok = raw.replace(/\s+/g, '');
      const it = parseMark(tok);
      if (it && it.error) { bad.push(raw); why.push(it.error); }
      else if (it) { it.src = raw; items.push(it); } else bad.push(raw);
    }
    return { items, bad, why };
  }
  function parseMark(t) {
    let dash = false;
    if (t.startsWith('虛線')) { dash = true; t = t.slice(2); }
    const D = o => dash ? Object.assign(o, { dash }) : o;
    if (t.includes('=')) { const e = parseEquation(t); return e && D(e); }
    if (/\.\./.test(t)) { dash = true; t = t.replace(/\.\./g, '-'); }
    // 線段 A-B、射線 A-B-（從 A 經過 B）、直線 -A-B-：頭尾多的 - 表示那一端延長到格子邊緣
    const parts = splitChain(t), from = parts.length > 2 && !parts[0], to = parts.length > 2 && !parts[parts.length - 1];
    if (from) parts.shift();
    if (to) parts.pop();
    if (parts.length >= 2) {
      const pts = parts.map(parsePointRef);
      return pts.every(Boolean) ? D(Object.assign({ type: 'chain', pts }, from ? { from } : {}, to ? { to } : {})) : null;
    }
    if (from || to || dash) return null;
    const coord = t.endsWith('標坐標');
    const p = parsePointRef(coord ? t.slice(0, -3) : t);
    return p && !p.ref ? Object.assign({ type: 'point' }, p, coord ? { coord } : {}) : null;
  }

  // ── 自動標出：頂點、中心（圓心）、焦點、準線（只有拋物線）、漸近線 ──
  // 數字怎麼寫：式子有小數就寫小數，不然寫分數
  const numSrc = (v, dec) => v.d === 1 ? String(v.n) : dec && Number.isInteger(val(v) * 1e4) ? String(val(v)) : v.n + '/' + v.d;
  // h ± √k（h、k 是有理數）→ 寫法：3、-1/2、√5、1-2√3、1+√5/2
  function rootSrc(h, k, sign, dec) {
    let m = k.n * k.d, s = 1;
    for (let f = 2; f * f <= m; f++) while (m % (f * f) === 0) { m /= f * f; s *= f; }
    const c = Q(s, k.d);                                                 // √k = c√m
    if (m === 1) return numSrc(sign < 0 ? sub(h, c) : add(h, c), dec);
    return (h.n ? numSrc(h, dec) + (sign < 0 ? '-' : '+') : sign < 0 ? '-' : '') + (c.n === 1 ? '' : c.n) + '√' + m + (c.d === 1 ? '' : '/' + c.d);
  }
  const autoPoint = (kind, xs, ys) => ({ type: 'point', x: parseCoord(xs), y: parseCoord(ys), xs, ys, hollow: false, name: '', kind });
  // 一條曲線的 { vertex: [點], center: [點], focus: [點], directrix: [線], asym: [線] }
  function features(it) {
    const f = { vertex: [], center: [], focus: [], directrix: [], asym: [] }, w = v => numSrc(v, it.dec);
    if (it.type === 'quad' || it.type === 'hquad') {
      const up = it.type === 'quad', u = div(sub(Q(0), it.b), mul(Q(2), it.a)), v = add(it.c, div(mul(it.b, u), Q(2))), p = div(Q(1), mul(Q(4), it.a));
      const at = (kind, z) => up ? autoPoint(kind, w(u), w(z)) : autoPoint(kind, w(z), w(u)), dl = sub(v, p);
      f.vertex.push(at('頂點', v)); f.focus.push(at('焦點', add(v, p)));
      f.directrix.push(up ? { type: 'line', a: Q(0), b: dl, dash: true } : { type: 'vline', c: dl, dash: true });
    }
    if (it.type === 'conic') {
      const { h, k, p, q, kind } = it, abs = z => Q(Math.abs(z.n), z.d);
      const onX = (name, z) => [-1, 1].map(s => autoPoint(name, rootSrc(h, z, s, it.dec), w(k)));
      const onY = (name, z) => [-1, 1].map(s => autoPoint(name, w(h), rootSrc(k, z, s, it.dec)));
      f.center.push(autoPoint(kind === 'circle' ? '圓心' : '中心', w(h), w(k)));
      if (kind === 'ellipse') {
        f.vertex.push(...onX('頂點', p), ...onY('頂點', q));
        f.focus.push(...(cmp(p, q) > 0 ? onX('焦點', sub(p, q)) : onY('焦點', sub(q, p))));
      }
      if (kind === 'hyper') {
        const c2 = add(abs(p), abs(q)), m = Math.sqrt(val(abs(q)) / val(abs(p)));
        f.vertex.push(...(p.n > 0 ? onX('頂點', p) : onY('頂點', q)));
        f.focus.push(...(p.n > 0 ? onX('焦點', c2) : onY('焦點', c2)));
        for (const s of [m, -m]) f.asym.push({ type: 'line', a: real(s), b: real(val(k) - s * val(h)), dash: true });
      }
    }
    return f;
  }
  const AUTO = { vertex: '頂點', center: '中心', focus: '焦點', directrix: '準線', asym: '漸近線' };
  // 照選項（opts.vertex、center、focus、directrix、asym）加上去 → { items, missed: ['焦點', …]（在範圍外、沒有標的） }
  //   已經有同一點的不重複
  function withAuto(items, cfg, opts) {
    const out = items.slice(), missed = [];
    for (const it of items) {
      const f = features(it);
      for (const key in AUTO) if (opts[key]) for (const o of f[key]) {
        if (o.type === 'point' ? !inside(o, cfg) : outside([Object.assign(o, { src: AUTO[key] })], cfg).length) { missed.push(o.kind || AUTO[key]); continue; }
        if (o.type === 'point' && pointsOf(out).list.some(p => same(p.x, o.x) && same(p.y, o.y))) continue;
        out.push(o);
      }
    }
    return { items: out, missed: [...new Set(missed)] };
  }
  const inside = (p, cfg) => cmp(p.x, cfg.x.from) >= 0 && cmp(p.x, cfg.x.to) <= 0 && cmp(p.y, cfg.y.from) >= 0 && cmp(p.y, cfg.y.to) <= 0;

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
    const ts = surdTerms(src);
    if (ts) return ts.map((t, i) => (t.neg ? (i ? '減' : '負') : i ? '加' : '') + (t.rad ? (t.den ? t.den + '分之' : '') + t.num + '根號' + t.rad : wordNum(parseNum(t.raw), t.raw))).join('');
    return numText(v, numStyle(src), { mixed: true, reduce: true }).replace(/^-/, '負').replace(/(\d+)\/(\d+)/, '$2分之$1');
  }
  function answerText(items, style) {
    const seen = new Set(), out = [];
    for (const p of pointsOf(items).list) {
      const t = (p.hollow ? '空心' : '') + (p.name || p.kind || '') + '（' + wordNum(p.x, p.xs) + '，' + wordNum(p.y, p.ys) + '）';
      if (!seen.has(t)) { seen.add(t); out.push(t); }
    }
    return out.join('、');
  }

  // 點旁邊的坐標：文字「(-3,4)」與 Nemeth 點字 ⠷⠤⠒⠠⠀⠲⠾（括號裡不用數字記號，逗號後空一方；同文字轉點字的坐標）
  function coordLabel(p) {
    const dig = n => numBraille(parseNum(n), numStyle(n), { sign: false });
    const surd = ts => ts.map((t, i) => {
      const b = t.rad ? (t.num ? dig(t.num) : '') + '⠜' + dig(t.rad) + '⠻' : one(parseNum(t.raw), t.raw)[1];
      return (t.neg ? '⠤' : i ? '⠬' : '') + (t.den ? '⠹' + b + '⠌' + dig(t.den) + '⠼' : b);
    }).join('');
    const one = (v, src) => {
      const ts = surdTerms(src);
      if (ts) return [src, surd(ts)];
      const st = numStyle(src), o = { mixed: /又/.test(src), reduce: true, sign: false }; return [numText(v, st, o), numBraille(v, st, o)]; };
    const [xt, xb] = one(p.x, p.xs), [yt, yb] = one(p.y, p.ys);
    return { text: `(${xt},${yt})`, brl: '⠷' + xb + '⠠⠀' + yb + '⠾' };
  }

  // ── 設定檢查 ─────────────────────────────────────────
  // x、y 範圍與每格（文字；y 每格空白就跟 x 一樣）→ { ok, x:{from,to,n,step,style}, y:{…}, step, style } 或 { error }
  function setup(xFrom, xTo, yFrom, yTo, stepS, yStepS) {
    const same = !String(yStepS || '').trim();
    if (same) yStepS = stepS;
    const sx = NL.setup(xFrom, xTo, stepS);
    if (sx.error) return { error: 'x 軸：' + sx.error.replace('起點', '最小').replace('終點', '最大').replace('終點要比起點大', '最大要比最小大') };
    const sy = NL.setup(yFrom, yTo, yStepS);
    if (sy.error) return { error: 'y 軸：' + sy.error.replace('起點', '最小').replace('終點', '最大').replace('終點要比起點大', '最大要比最小大') };
    if (sx.n > MAX_STEPS || sy.n > MAX_STEPS) return { error: `格子太多了（每個方向最多 ${MAX_STEPS} 格）` };
    const style = numStyle(xFrom, xTo, yFrom, yTo, stepS);
    return { ok: true, step: sx.step, style,
      x: { from: sx.from, to: sx.to, n: sx.n, step: sx.step, style: same ? style : numStyle(xFrom, xTo, stepS) },
      y: { from: sy.from, to: sy.to, n: sy.n, step: sy.step, style: same ? style : numStyle(yFrom, yTo, yStepS) } };
  }
  // 自動範圍：照標記決定 → { xFrom, xTo, yFrom, yTo, step, yStep }（文字，yStep 空白＝跟 x 一樣）
  //   至少 -5～5 每格 1；放得下所有的點、曲線的頂點與交點、橢圓整個、雙曲線兩支的彎曲處、有勾的自動標出（opts 同 withAuto）
  //   每個方向最多 16 格，放不下就把每格改成 2、5、10…；x、y 每格盡量一樣（有圓、橢圓、雙曲線時一定一樣），一樣會讓一邊少於 6 格才分開
  function autoRange(items, opts = {}) {
    const xs = [0], ys = [0], need = (x, y) => { if (x != null && isFinite(x)) xs.push(x); if (y != null && isFinite(y)) ys.push(y); };
    for (const p of pointsOf(items).list) need(val(p.x), val(p.y));
    for (const it of items) {
      if (it.type === 'vline') need(val(it.c));
      if (it.type === 'line') { const a = val(it.a), b = val(it.b); need(null, b); if (a && Math.abs(b / a) <= 20) need(-b / a); }
      if (it.type === 'quad' || it.type === 'hquad') {
        // 頂點、兩邊的交點、往開口方向再 4；另一軸的交點離頂點不太遠才算
        const a = val(it.a), b = val(it.b), c = val(it.c), u = -b / (2 * a), v = c + b * u / 2, w = 2 / Math.sqrt(Math.abs(a));
        const put = it.type === 'quad' ? need : (x, y) => need(y, x);
        put(u, v); put(u - w, v + 4 * Math.sign(a)); put(u + w);
        if (v / a <= 0) { const d = Math.sqrt(-v / a); put(u - d); put(u + d); }
        if (Math.abs(c - v) <= 3 * Math.max(4, Math.abs(v))) put(0, c);
      }
      if (it.type === 'conic') {
        const h = val(it.h), k = val(it.k), rx = Math.sqrt(Math.abs(val(it.p))), ry = Math.sqrt(Math.abs(val(it.q)));
        const [mx, my] = it.kind !== 'hyper' ? [1, 1] : it.p.n > 0 ? [2, 1.8] : [1.8, 2];
        need(h - mx * rx, k - my * ry); need(h + mx * rx, k + my * ry);
      }
      const f = features(it);
      for (const key of ['vertex', 'center', 'focus']) if (opts[key]) for (const p of f[key]) need(val(p.x), val(p.y));
      if (opts.directrix) for (const l of f.directrix) if (l.type === 'vline') need(val(l.c)); else need(null, val(l.b));
    }
    // 一個方向、一種每格 → [從, 到]（每格的倍數；點離邊至少半格）
    const span = (vs, st) => {
      const base = st === 1 ? 5 : 1, e = 1e-9;
      return [-Math.max(base, Math.ceil(-Math.min(...vs) / st + 0.5 - e) * (Math.min(...vs) < 0 ? 1 : 0)), Math.max(base, Math.ceil(Math.max(...vs) / st + 0.5 - e) * (Math.max(...vs) > 0 ? 1 : 0))].map(k => k * st);
    };
    const cells = (vs, st) => { const [a, b] = span(vs, st); return (b - a) / st; };
    const steps = [1, 2, 5]; for (let k = 0; k < 24; k++) steps.push(steps[k] * 10);
    const fit = vs => steps.find(st => cells(vs, st) <= 16) || steps[steps.length - 1];
    let sx = fit(xs), sy = fit(ys);
    const big = Math.max(sx, sy);
    if (items.some(it => it.type === 'conic') || cells(sx < sy ? xs : ys, big) >= 6) sx = sy = big;
    const [x0, x1] = span(xs, sx), [y0, y1] = span(ys, sy);
    return { xFrom: String(x0), xTo: String(x1), yFrom: String(y0), yTo: String(y1), step: String(sx), yStep: sy === sx ? '' : String(sy) };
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
      if (CURVES.includes(it.type) && !curvePaths(it, cfg, 200 / (val(cfg.x.to) - val(cfg.x.from)), 200 / (val(cfg.y.to) - val(cfg.y.from))).length) out.push(it.src);
    }
    return out;
  }
  const CURVES = ['quad', 'hquad', 'conic'];
  // 曲線在格子裡的部分 → [[[x, y], …], …]（數值）；sx、sy 是 x、y 的 1 有幾點，相鄰兩點最多差約半點
  function curvePaths(it, cfg, sx, sy) {
    const paths = [];
    if (it.type === 'quad' || it.type === 'hquad') {
      const up = it.type === 'quad', a = val(it.a), b = val(it.b), c = val(it.c), su = up ? sx : sy, sv = up ? sy : sx;
      for (const [u, v] of quadRuns(it, up ? cfg : { x: cfg.y, y: cfg.x })) {
        const pl = [], put = t => { const z = (a * t + b) * t + c; pl.push(up ? [t, z] : [z, t]); };
        for (let t = u; t < v; t += 0.5 / Math.max(su, Math.abs(2 * a * t + b) * sv)) put(t);
        put(v);
        paths.push(pl);
      }
      return paths;
    }
    const h = val(it.h), k = val(it.k), rx = Math.sqrt(Math.abs(val(it.p))), ry = Math.sqrt(Math.abs(val(it.q)));
    const x0 = val(cfg.x.from), x1 = val(cfg.x.to), y0 = val(cfg.y.from), y1 = val(cfg.y.to), e = 1e-9;
    const cut = pts => {
      let run = [];
      for (const p of pts.concat([null])) {
        if (p && p[0] >= x0 - e && p[0] <= x1 + e && p[1] >= y0 - e && p[1] <= y1 + e) { run.push(p); continue; }
        if (run.length > 1) paths.push(run);
        run = [];
      }
    };
    if (it.kind !== 'hyper') {
      const n = 4 * Math.ceil(Math.min(5e4, Math.PI * Math.max(rx * sx, ry * sy))), pts = [];
      for (let j = 0; j <= n; j++) { const t = 2 * Math.PI * j / n; pts.push([h + rx * Math.cos(t), k + ry * Math.sin(t)]); }
      cut(pts);
      return paths;
    }
    // 雙曲線：左右開口 x = h ± rx cosh t、y = k + ry sinh t；上下開口 x、y 對調
    const side = it.p.n > 0, far = Math.max(Math.abs(x0 - h), Math.abs(x1 - h)), farY = Math.max(Math.abs(y0 - k), Math.abs(y1 - k));
    const main = side ? far / rx : farY / ry, other = side ? farY / ry : far / rx;
    if (main <= 1) return paths;
    const tm = Math.min(Math.acosh(main), Math.asinh(other));
    for (const s of [-1, 1]) {
      const pts = [];
      const put = t => pts.push(side ? [h + s * rx * Math.cosh(t), k + ry * Math.sinh(t)] : [h + rx * Math.sinh(t), k + s * ry * Math.cosh(t)]);
      for (let t = -tm; t < tm; t += 0.5 / (Math.cosh(t) * Math.max(rx * sx, ry * sy))) put(t);
      put(tm);
      cut(pts);
    }
    return paths;
  }
  // 拋物線在格子裡的部分：[[x 起, x 迄], …]（數值；兩邊超出上下範圍時分成幾段）
  function quadRuns(it, cfg) {
    const a = val(it.a), b = val(it.b), c = val(it.c), x0 = val(cfg.x.from), x1 = val(cfg.x.to), y0 = val(cfg.y.from), y1 = val(cfg.y.to);
    const cuts = [x0, x1];
    for (const k of [y0, y1]) {
      const D = b * b - 4 * a * (c - k);
      if (D > 0) for (const s of [-1, 1]) { const x = (-b + s * Math.sqrt(D)) / (2 * a); if (x > x0 && x < x1) cuts.push(x); }
    }
    cuts.sort((p, q) => p - q);
    const runs = [];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const u = cuts[k], v = cuts[k + 1], m = (u + v) / 2, y = (a * m + b) * m + c;
      if (v - u < 1e-9 || y < y0 || y > y1) continue;
      const last = runs[runs.length - 1];
      if (last && u - last[1] < 1e-9) last[1] = v; else runs.push([u, v]);
    }
    return runs;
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
  // 從 p 經過 q 一直延長到方框邊緣的點
  function extend(p, q, [x0, y0, x1, y1]) {
    const d = [q[0] - p[0], q[1] - p[1]];
    let t = Infinity;
    for (const [v, s, lo, hi] of [[d[0], p[0], x0, x1], [d[1], p[1], y0, y1]]) if (v) t = Math.min(t, ((v > 0 ? hi : lo) - s) / v);
    return t === Infinity || t <= 1 ? q : [p[0] + d[0] * t, p[1] + d[1] * t];
  }

  // ── 畫 ───────────────────────────────────────────────
  // opts = { id, area:{x,y,w,h}, cfg (setup 的結果), items, every:'one'|'points'|'auto'|'none'|數字, grid, sign,
  //            vertex、center、focus、directrix、asym（自動標出，見 AUTO）、ptLabel:'name'|'coord'（點旁邊標名字，或名字和坐標）, dx?, dy?（整個平面搬多少） }
  //   brl = { toBraille(text), brlWidth(brl), height }
  //   回傳 { objs, labels, unit, tips, notes（要提醒老師的事） } 或 { error }
  function build(opts, brl) {
    const { id, cfg, area } = opts, tag = p => `cp:${id}:${p}`;
    const o = { mixed: true, reduce: false, sign: opts.sign };
    const { items, missed } = withAuto(opts.items || [], cfg, opts);
    const bh = brl.height, xStep = cfg.x.step, yStep = cfg.y.step, notes = [];
    const xs = [], ys = [];
    for (let k = 0; k <= cfg.x.n; k++) xs.push(add(cfg.x.from, mul(xStep, Q(k))));
    for (let k = 0; k <= cfg.y.n; k++) ys.push(add(cfg.y.from, mul(yStep, Q(k))));
    const xb = xs.map(v => numBraille(v, cfg.x.style, o)), yb = ys.map(v => numBraille(v, cfg.y.style, o));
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
    // 數值 → 像素（不取整）
    const sx = unit / val(xStep), sy = unit / val(yStep);
    const px = x => gl + (x - val(cfg.x.from)) * sx, py = y => gb - (y - val(cfg.y.from)) * sy;
    const X = v => px(val(v)), Y = v => py(val(v));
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
    // 同一點寫兩次（例：連線寫坐標又回到原點）只畫一次
    const dots = [];
    for (const p of pts) {
      const old = dots.find(d => same(d.p.x, p.x) && same(d.p.y, p.y) && (!d.name || !p.name || d.name === p.name));
      if (old) { old.name = old.name || p.name; old.hollow = old.hollow || p.hollow; old.coord = old.coord || p.coord; }
      else dots.push({ p, c: pxOf(p), hollow: p.hollow, name: p.name, coord: p.coord });
    }
    const ringBoxes = dots.filter(d => d.hollow).map(d => [d.c[0] - RING_R - 1, d.c[1] - RING_R - 1, d.c[0] + RING_R + 1, d.c[1] + RING_R + 1]);
    const dotBoxes = dots.map(d => { const r = (d.hollow ? RING_R : DOT_R) + 1; return [d.c[0] - r, d.c[1] - r, d.c[0] + r, d.c[1] + r]; });
    const drawn = [], curves = [];     // 連線與直線、曲線（像素），之後畫
    const segs = [];                   // 標籤要避開的線段（含曲線的小段）
    const line = (p, q, dash) => { const s = [p.map(rd), q.map(rd)]; segs.push(s); drawn.push({ s, dash: !!dash }); };
    const box = [gl, gt, gr, gb];
    for (const it of items) {
      if (it.type === 'chain') {
        const ps = it.pts.map(p => { const q = P(p); return [X(q.x), Y(q.y)]; }), last = ps.length - 1;
        for (let j = 0; j < last; j++)
          line(j === 0 && it.from ? extend(ps[1], ps[0], box) : ps[j], j + 1 === last && it.to ? extend(ps[j], ps[last], box) : ps[j + 1], it.dash);
      }
      if (it.type === 'line') { const c = lineClip(it, cfg); if (c) line([px(c[0][0]), py(c[0][1])], [px(c[1][0]), py(c[1][1])], it.dash); }
      if (it.type === 'vline') line([X(it.c), gt], [X(it.c), gb], it.dash);
      if (CURVES.includes(it.type)) for (const path of curvePaths(it, cfg, sx, sy)) {
        const pl = [];
        for (const [x, y] of path) { const q = [rd(px(x)), rd(py(y))], e = pl[pl.length - 1]; if (!e || e[0] !== q[0] || e[1] !== q[1]) pl.push(q); }
        curves.push({ pts: pl, dash: !!it.dash });
        for (let k = 0; k + 1 < pl.length; k++) segs.push([pl[k], pl[k + 1]]);
      }
    }
    // 曲線貼著軸太長（例：頂點在軸上、開口又大）：摸起來和軸分不開
    const near = (i, a) => curves.some(({ pts: pl }) => new Set(pl.filter(q => Math.abs(q[i] - a) <= AXIS_THICK + 1).map(q => q[1 - i])).size > 30);
    if (iy0 >= 0 && near(1, ay)) notes.push('曲線有一段貼著 x 軸，摸起來可能分不開（可以縮小範圍，或把 y 每格改小）');
    if (ix0 >= 0 && near(0, ax)) notes.push('曲線有一段貼著 y 軸，摸起來可能分不開（可以縮小範圍，或把 x 每格改小）');
    if (items.filter(it => CURVES.includes(it.type)).length > 2) notes.push('同一張圖超過兩條曲線，可能太擠');
    if (cmp(xStep, yStep) !== 0 && items.some(it => it.kind === 'circle')) notes.push('x、y 每格不同，圓會變成橢圓');
    if (missed.length) notes.push('在範圍外，沒有標：' + missed.join('、'));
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
    // 原點 O：左下，被線穿過時（y=x、漸近線）換右下、左上、右上，都不行就不標
    if (ix0 >= 0 && iy0 >= 0) {
      const L = ax - TICK - GAP - oW + 1, Rt = ax + TICK + GAP, B = ay + TICK + GAP - 1, U = ay - TICK - GAP - bh + 2;
      const at = [[L, B], [Rt, B], [L, U], [Rt, U]].find(([x, y]) => !segs.some(([p, q]) => segHitsRect(p, q, [x - 1, y - 1, x + oW, y + bh])));
      if (at) place('O', oName, at[0], at[1], 'o', true); else notes.push('原點旁邊都有線，沒有標 O');
    }
    // 點的名字：右上、左上、右下、左下，挑不撞到別的標籤、軸、線的
    const axisLines = [[[gl, ay], [gr, ay]], [[ax, gt], [ax, gb]]];
    //   四個角都不行再試正上、正下、正右、正左；要標坐標卻放不下時只標名字
    const noRoom = [];
    dots.forEach((d, di) => {
      const nameB = d.name ? brl.toBraille(d.name) : '', off = (d.hollow ? RING_R : DOT_R) + 2;
      const put = (text, b, force) => {
        const w = brl.brlWidth(b), [cx, cy] = d.c, L = cx - off - w + 1, R = cx + off, T = cy - off - bh + 1, B = cy + off, mx = rd(cx - w / 2), my = rd(cy - bh / 2);
        const cands = [[R, T], [L, T], [R, B], [L, B], [mx, T], [mx, B], [R, my], [L, my]];
        const okBox = ([x, y]) => {
          const r = [x, y, x + w - 1, y + bh - 1], g = grow(r, 1);
          return x >= area.x && y >= area.y && r[2] < area.x + area.w && r[3] < area.y + area.h
            && !boxes.some(q => hit(g, q)) && !dotBoxes.some((q, k) => k !== di && hit(g, q))
            && !axisLines.concat(segs).some(([p, q]) => segHitsRect(p, q, g));
        };
        const at = cands.find(okBox) || (force ? cands[0] : null);
        return !!at && place(text, b, at[0], at[1], 'mark', true);
      };
      if (d.coord || opts.ptLabel === 'coord') {
        const c = coordLabel(d.p);
        if (put(d.name + c.text, nameB + c.brl)) return;
        noRoom.push(d.name + c.text);
      }
      if (d.name) put(d.name, nameB, true);
    });
    if (noRoom.length) notes.push('旁邊放不下坐標，沒有標：' + noRoom.join('、'));
    // 刻度數字：x 在 x 軸下方、y 在 y 軸左邊；碰到點、連線、直線時改放 x 軸上方、y 軸右邊，還是碰到就不標（線不斷開）；0 不標（原點有 O）
    //   只標 1 時那一格放不下，改標旁邊的（2、-1、3、-2），軸上至少有一個數字看得出每格多少
    const eachNum = (kz, n, want, put) => {
      if (opts.every === 'one') { [1, 2, -1, 3, -2].map(d => kz + d).filter(k => k >= 0 && k <= n).some(put); return; }
      for (let k = 0; k <= n; k++) if (k !== kz && want(k)) put(k);
    };
    eachNum(kx, cfg.x.n, xLab, k => {
      const x = gl + k * unit;
      const t = numText(xs[k], cfg.x.style, o), lx = rd(x - xw[k] / 2);
      return place(t, xb[k], lx, ay + TICK + GAP, 'num') || place(t, xb[k], lx, ay + RING_R + GAP + 2, 'num') || place(t, xb[k], lx, ay - TICK - GAP - bh + 1, 'num');   // 點在軸上時往下移一點
    });
    eachNum(ky, cfg.y.n, yLab, k => {
      const y = gb - k * unit;
      const t = numText(ys[k], cfg.y.style, o), ly = rd(y - bh / 2);
      return place(t, yb[k], ax - TICK - GAP - yw[k], ly, 'num') || place(t, yb[k], ax - RING_R - GAP - 2 - yw[k], ly, 'num') || place(t, yb[k], ax + TICK + GAP, ly, 'num');
    });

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
    const mark = o2 => objs.push(Object.assign({ dash: false }, o2, { tag: tag('mark') }));
    for (const { s: [p, q], dash } of drawn) for (const [u, v] of clipOut(p, q, ringBoxes)) mark({ type: 'line', pts: [u, v], thick: LINE_THICK, dash });
    const inRing = ([x, y]) => ringBoxes.some(r => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]);
    for (const { pts: pl, dash } of curves) {
      let run = [];
      for (const q of pl.concat([null])) {
        if (q && !inRing(q)) { run.push(q); continue; }
        if (run.length > 1) mark({ type: 'pen', pts: run, thick: LINE_THICK, dash });
        run = [];
      }
    }
    // 點
    for (const d of dots) {
      const [x, y] = d.c;
      if (d.hollow) mark({ type: 'ellipse', pts: [[x - RING_R, y - RING_R], [x + RING_R, y + RING_R]], thick: 1 });
      else mark({ type: 'ellipse', pts: [[x - DOT_R, y - DOT_R], [x + DOT_R, y + DOT_R]], thick: 1, fill: 7 });
    }
    return { objs, labels, unit, notes, tips: { x: [gr + EXT, ay], y: [ax, gt - EXT] } };
  }

  // 頁面上某個平面的兩個箭頭尖端（搬過也對）
  function locate(objs, id) {
    const xr = objs.find(o => o.tag === `cp:${id}:axis:xr`), yt = objs.find(o => o.tag === `cp:${id}:axis:yt`);
    return xr && yt ? { x: xr.pts[1], y: yt.pts[1] } : null;
  }
  const strip = (arr, id) => arr.filter(o => !(o.tag && o.tag.startsWith(`cp:${id}:`)));
  const planeOf = o => { const m = /^cp:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };

  const api = { parseMarks, splitProblems, toLines, autoRange, undefinedNames, answerText, withAuto, setup, outside, build, locate, strip, planeOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CoordGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

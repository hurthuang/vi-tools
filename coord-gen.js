// 坐標平面觸圖：x、y 範圍、每格、標記 → 觸圖製作的物件（pg.objs）與點字標籤
//   座標單位是點（Tiger 20 dpi，一點 1.27 mm）。數字點字沿用 numline-gen.js（Nemeth 下位數字，負數 ⠤⠼⠒）
//   標記：點「A(2,3)」「(2,3)」「○A(2,3)」（後面加「標坐標」連坐標一起標）、連線「A-B-C-A」「(0,0)-(2,3)」、射線「A-B-」、直線「-A-B-」「y=2x+1」「y=3」「x=-2」、
//     二次函數「y=x²-2x-3」「y=-1/2(x-1)²+4」「y=(x+1)(x-3)」；前面加「虛線」畫虛線（連線也可以寫「A..B」）
//     圓錐曲線「x²+y²=9」「x²/9+y²/4=1」「x²/9-y²/4=1」「y²=4x」「x²+y²-2x-4y-4=0」（沒有 xy 項）；直線也可以寫「2x+3y=6」
//     一般函數「y=2^x」「y=log_2 x」「y=√(x-1)」「y=|x-1|」「y=x³-3x」「y=2sin x」「y=1/x」「xy=6」（見 parseFunc）
//     限制 x 的範圍：寫在 y=… 的後面、同一行「y=x² (0≤x<3)」「y=√x, x≥0」；端點有等號畫實心點、沒有畫空心圈
//     把式子標在圖上：同一行後面加「標式子」（點字由呼叫的人用 LaTeX 轉，見 toTex）
//     點的坐標可以有根號「F(√5,0)」「(1+√5,2)」、π「(π/2,1)」；軸的從、到、每格也可以是 π 的倍數
//   x、y 每格可以不同（格子還是正方形，只是代表的數值不同）
//   物件、標籤帶 tag「cp:<id>:<part>」（axis:x、axis:xr x 軸與箭頭、axis:y、axis:yt、grid 格線、tick 刻度、num 數字、o 原點、name 軸名、mark 標記）
//   格線是灰色實線（高度 3）、在標籤與空心圈的地方斷開；刻度大小都一樣；跳著標數字時從 0 數起
// 瀏覽器：window.CoordGen（要先載入 numline-gen.js）；node：module.exports
(function (root) {
  'use strict';
  const NL = typeof module !== 'undefined' && module.exports ? require('./numline-gen.js') : root.NumLineGen;
  const { parseNum, numStyle, numText, numBraille, Q } = NL;

  const EXT = 10;              // 軸超出格子的長度（箭頭）
  const NAME_GAP = 5, ROW_GAP = 5;          // 箭頭尖端到 x、y 的距離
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

  // 函數名稱（長的在前面）
  const FN = 'arcsin|arccos|arctan|sin|cos|tan|cot|sec|csc|log|ln|exp|sqrt|abs';

  // ── 標記 ─────────────────────────────────────────────
  // LaTeX → 這裡的寫法：\frac{1}{2} → 1/2、3\frac{1}{2} → 3又1/2、\overline{AB} → A-B、\overrightarrow{AB} → A-B-、\overleftrightarrow{AB} → -A-B-
  function fromLatex(s) {
    if (!/[\\$]|[\^_√]\{/.test(s)) return s;
    s = s.replace(/\\(?:leqslant|leqq?|le)(?![a-z])/g, '≤').replace(/\\(?:geqslant|geqq?|ge)(?![a-z])/g, '≥').replace(/\\lt(?![a-z])/g, '<').replace(/\\gt(?![a-z])/g, '>')
      .replace(/\\pi(?![a-z])/g, 'π').replace(/\\(?:lvert|rvert|vert|mid)(?![a-z])/g, '|');
    s = s.replace(/\\(?:quad|qquad)(?![a-z])/gi, '、')
      .replace(/\\\((.*?)\\\)|\$\$?(.*?)\$\$?/g, (_, a, b) => ' ' + (a !== undefined ? a : b).replace(/\\ /g, '').replace(/\s+/g, '') + ' ')   // 算式裡的空格沒有意義
      .replace(/\\[,;:! ]/g, '').replace(/\\(?:left|right|displaystyle)(?![a-z])\s*/gi, '')
      .replace(/\\[dt]frac(?![a-z])/g, '\\frac').replace(/\s*\\(?:times|cdot)(?![a-z])\s*/g, '*')
      .replace(/\^\s*\{?\s*\\prime\s*\}?/g, "'").replace(/\^\s*\{\s*2\s*\}/g, '^2')
      .replace(/\\(overline|overrightarrow|overleftrightarrow)\s*\{\s*([A-Z]'?)\s*([A-Z]'?)\s*\}/g,
        (_, k, a, b) => ' ' + (k === 'overleftrightarrow' ? '-' : '') + a + '-' + b + (k === 'overline' ? '' : '-') + ' ')
      .replace(/\\sqrt\s*\{\s*(\d+)\s*\}/g, '√$1').replace(/\\sqrt\s*(\d)/g, '√$1')
      .replace(new RegExp('\\\\(' + FN.replace('sqrt|', '') + ')', 'g'), '$1').replace(/_\s*(\d)/g, '_($1)')
      .replace(/\\frac\s*(\d)\s*(\d)/g, '\\frac{$1}{$2}');
    // 分數由內往外換；後面接 x 或括號（不是坐標）的空格拿掉
    const F = /((?<!\^)\d\s*)?\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}(\s+(?=[xy](?!\s*=)|\((?![^()]*,)))?/;
    //   指數、對數的底、根號裡面的 { } 換成括號（由內往外，跟分數輪流）
    //   \sin\frac{π}{2}x 是 sin(πx/2)：函數後面的分數前面放 ◇（就是 1），免得當成「sin(…) 再乘 x」
    const AFTER_FN = new RegExp('(?:' + FN + ')(?:_\\([^()]*\\)|\\^\\d|\\^\\([^()]*\\))*$');
    for (;;) {
      const was = s;
      s = s.replace(/([\^_])\s*\{([^{}]*)\}/g, '$1($2)').replace(/\\sqrt\s*\[\s*3\s*\]\s*\{([^{}]*)\}/g, '∛($1)').replace(/(?:\\sqrt|√)\s*\{([^{}]*)\}/g, '√($1)');
      const m = F.exec(s);
      if (!m) { if (s === was) break; continue; }
      const [all, whole, n, d] = m, int = /^\s*\d+\s*$/.test(n) && /^\s*\d+\s*$/.test(d), head = s.slice(0, m.index).trimEnd(), before = head.slice(-1);
      const fn = AFTER_FN.test(head), num = !fn && before !== '^' && (int || !whole && /^\s*(\d*√\d+|\d*π)\s*$/.test(n) && /^\s*\d+\s*$/.test(d));
      const neg = /^\s*-\s*(\d+|\d*√\d+|\d*π)\s*$/.test(n) && /^\s*\d+\s*$/.test(d) && !whole && /^[=,(，（]?$/.test(before);
      const t = num || neg ? (n + '/' + d).replace(/\s/g, '') : (fn ? '◇' : '') + '((' + n + ')/(' + d + '))';
      s = s.slice(0, m.index) + (whole ? whole.trim() + (num ? '又' : '*') : '') + t + s.slice(m.index + all.length);
    }
    return s.replace(/[{}]/g, '');
  }
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ˣⁿ', DOM_NUM = '[^\\s,，、;；(){}\\[\\]<≤>≥x=]+';
  // x 的範圍（0≤x<3、x≥0、3>x；外面可以有括號）先包成 ⟦…⟧，免得「-1≤x」的負號接到前面的式子
  const DOM = new RegExp(`[({\\[]?(?:(?:${DOM_NUM})[<≤>≥]x(?:[<≤>≥]${DOM_NUM})?|x[<≤>≥]${DOM_NUM})[)}\\]]?`, 'gi');
  const re = (src, f = 'gi') => new RegExp(src.replace(/FN/g, FN), f);
  const norm = s => fromLatex(String(s)).trim()
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[−－–—]/g, '-').replace(/[／]/g, '/').replace(/[．]/g, '.').replace(/[＝]/g, '=').replace(/[＋]/g, '+')
    .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[′’]/g, "'").replace(/[◯]/g, '○').replace(/[●]/g, '').replace(/[＾]/g, '^')
    .replace(/[｜∣]/g, '|').replace(/[·]/g, '*').replace(/pi(?![a-z])/gi, 'π').replace(/³√|立方根\s*/g, '∛')
    .replace(/[₀-₉]+/g, t => '_(' + [...t].map(c => c.charCodeAt(0) - 0x2080).join('') + ')')
    .replace(new RegExp('[' + SUP + ']+', 'g'), t => t === '²' ? t : '^(' + [...t].map(c => '0123456789-+xx'[SUP.indexOf(c)]).join('') + ')')
    .replace(/\s*(?:<\s*=|=\s*<|[≦⩽])\s*/g, '≤').replace(/\s*(?:>\s*=|[≧⩾])\s*/g, '≥').replace(/[＜]/g, '<').replace(/[＞]/g, '>').replace(/\s*([<≤>≥])\s*/g, '$1')
    .replace(DOM, t => ' ⟦' + t.replace(/[(){}\[\]]/g, '') + '⟧ ')
    .replace(/\s*([*×^])\s*/g, '$1').replace(/\^(?:\{2\}|\(2\)|2(?![\d.]))/g, '²')
    // 式子裡的空格：「y = x² - 2x - 3」「y=x² -2x」；「虛線」「標坐標」跟著它的標記
    .replace(/\s*=\s*/g, '=').replace(/\s*\+\s*/g, '+').replace(/\s+-\s+/g, '-').replace(re('\\s+-(?=[\\dxyπ√∛|]|e\\^|FN)'), '-').replace(/根號\s*/g, '√').replace(/([√∛])\s+/g, '$1')
    // 「log_2 3x」「sin^3 2x」：空格拿掉前先把底數、次方括起來，不然變成 log_23 x
    .replace(/([_^])(\d[\d.]*)\s+(?=[\d.])/g, '$1($2)')
    // 函數名稱和前後的空格：「2 sin x」「log_2 x」「sin² x」
    .replace(re('((?:FN)(?:_(?:\\([^()]*\\)|[\\d.]+))?(?:²|\\^(?:\\([^()]*\\)|\\d+))?)\\s+'), '$1').replace(re('\\s+(?=FN)'), '')
    .replace(/虛線[\s:：]*/g, '虛線').replace(/\s*標[坐座]標/g, '標坐標').replace(/\s*標(?:式子|算式|方程式)\s*/g, ' 標式子 ').trim();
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
    // 式子中間的空格：「y=√2 x」「y=2 (x-1)²」接回去（下一段自己是式子、坐標的不接；函數後面的看不出管到哪裡，也不接）
    const more = /^[xπ√∛|(](?!.*[=,])/i, hasFn = re('FN', 'i');
    return out.reduce((a, t) => {
      const p = a[a.length - 1];
      if (p && p.includes('=') && !p.includes('標') && more.test(t) && !hasFn.test(p)) a[a.length - 1] = p + t; else a.push(t);
      return a;
    }, []);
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
  // π 的倍數：π、-2π、π/2、3π/4、1/2π、2分之π → 倍數 { n, d }；不是就 null
  function parsePi(src) {
    const s = String(src).replace(/\s+/g, '').replace(/pi/gi, 'π').replace(/^(-?)(\d+)分之(\d*)π$/, '$1$3π/$2');
    const m = /^(-?)(\d+(?:\.\d+)?(?:\/\d+)?)?\*?π(?:\/([1-9]\d*))?$/.exec(s), q = m && (m[2] ? parseNum(m[2]) : Q(1));
    return q ? mul(q, Q(m[1] ? -1 : 1, +(m[3] || 1))) : null;
  }
  const piText = q => { const n = Math.abs(q.n); return (q.n < 0 ? '-' : '') + (n === 0 ? '0' : (n === 1 ? '' : n) + 'π' + (q.d === 1 ? '' : '/' + q.d)); };
  const PI_BRL = '⠨⠏';
  function piBraille(q, o = {}) {
    const dig = n => numBraille(Q(n), { kind: 'int' }, { sign: false }), n = Math.abs(q.n), k = n === 1 ? '' : dig(n);
    if (!n) return numBraille(q, { kind: 'int' }, o);
    return (q.n < 0 ? '⠤' : '') + (q.d === 1 ? (k && o.sign !== false ? '⠼' : '') + k + PI_BRL : '⠹' + k + PI_BRL + '⠌' + dig(q.d) + '⠼');
  }
  // 坐標 → { n, d }；有根號的 n 是小數、d 是 1（文字、點字照輸入的寫法，見 surdTerms）
  function parseCoord(src) {
    const q = parseNum(src);
    if (q) return q;
    const pi = parsePi(src);
    if (pi) return real(val(pi) * Math.PI);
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
  // 一般函數：x 的式子 → { f(x), p（多項式的係數，低次在前；不是多項式 null）, trig: [三角函數裡 x 的係數] }；{ error } 是說得出原因的
  //   2^x、e^(-x)、log x（底 10）、log_2 x、ln x、√(x-1)、∛x、|x-1|、sin 2x、sin²x、x³-3x、1/(x-1)
  //   乘除從左到右（1/2x 是二分之一 x），次方只管緊接的一項（2^3x 是 2³·x）；函數沒有括號時管後面連著乘的（sin 2x），遇到 / 就要老師加括號
  const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, cot: x => 1 / Math.tan(x), sec: x => 1 / Math.cos(x), csc: x => 1 / Math.sin(x),
    arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, log: Math.log10, ln: Math.log, exp: Math.exp, sqrt: Math.sqrt, abs: Math.abs };
  function parseFunc(src) {
    const TOK = re('\\d+又\\d+分之\\d+|\\d+又\\d+\\/\\d+|\\d+分之\\d+|\\d*\\.\\d+|\\d+|FN|[πex²()+\\-*×/^_|√∛◇]');
    if (/y/i.test(src)) return { error: 'y= 的右邊只能有 x' };
    const rest = src.replace(TOK, '');
    if (rest) return { error: `看不懂式子裡的「${rest}」（只能有 x）` };
    const toks = (src.match(TOK) || []).map(t => t.toLowerCase()), trig = [], IS_FN = re('^(?:FN)$', 'i');
    let i = 0, bars = 0;
    const no = m => { throw new Error('!' + m); };
    const trim = p => { while (p.length > 1 && Math.abs(p[p.length - 1]) < 1e-12) p.pop(); return p; };
    const K = v => ({ f: () => v, p: [v] });
    // 沒有 x 的直接算成數字
    const mk = (f, p, ...from) => from.every(a => a.p && a.p.length === 1) ? K(f(0)) : { f, p: p && trim(p) };
    const plus = (a, b, g) => mk(x => a.f(x) + g * b.f(x), a.p && b.p && Array.from({ length: Math.max(a.p.length, b.p.length) }, (_, k) => (a.p[k] || 0) + g * (b.p[k] || 0)), a, b);
    const times = (a, b) => {
      let p = null;
      if (a.p && b.p) { p = Array(a.p.length + b.p.length - 1).fill(0); a.p.forEach((u, j) => b.p.forEach((v, k) => { p[j + k] += u * v; })); }
      return mk(x => a.f(x) * b.f(x), p, a, b);
    };
    const over = (a, b) => mk(x => a.f(x) / b.f(x), a.p && b.p && b.p.length === 1 && b.p[0] ? a.p.map(v => v / b.p[0]) : null, a, b);
    const pow = (a, b) => {
      const n = b.p && b.p.length === 1 ? b.p[0] : NaN;
      if (a.p && Number.isInteger(n) && n >= 1 && n <= 9) { let r = a; for (let k = 1; k < n; k++) r = times(r, a); return { f: r.p.length === 1 ? r.f : x => Math.pow(a.f(x), n), p: r.p }; }
      return mk(x => Math.pow(a.f(x), b.f(x)), null, a, b);
    };
    const group = () => {
      const keep = bars; bars = 0; i++;
      const e = expr();
      if (toks[i++] !== ')') no('少了右括號');
      bars = keep;
      return e;
    };
    const signed = g => { let s = 1; while (/^[+-]$/.test(toks[i])) if (toks[i++] === '-') s = -s; const a = g(); return s < 0 ? times(K(-1), a) : a; };
    function atom() {
      const t = toks[i];
      if (t === undefined) no('式子沒有寫完');
      if (t === '(') return group();
      if (t === '|') { bars++; i++; const e = expr(); if (toks[i++] !== '|') no('絕對值少了右邊的 |'); bars--; return mk(x => Math.abs(e.f(x)), null, e); }
      if (t === '√' || t === '∛') {
        i++;
        const paren = toks[i] === '(', a = atom();
        if (!paren && /^[²^]$/.test(toks[i])) no(`${t} 後面有次方時請加括號（例：√(x²)、(√x)²）`);
        return mk(t === '√' ? x => Math.sqrt(a.f(x)) : x => Math.cbrt(a.f(x)), null, a);
      }
      i++;
      if (t === 'x') return { f: x => x, p: [0, 1] };
      if (t === 'π') return K(Math.PI);
      if (t === 'e') return K(Math.E);
      if (t === '◇') return K(1);
      if (IS_FN.test(t)) return call(t);
      const v = parseNum(t);
      if (!v) no(`看不懂「${t}」`);
      return K(val(v));
    }
    function call(name) {
      let base = null, up = null, g = FUNCS[name];
      if (toks[i] === '_') { if (name !== 'log') no('只有 log 可以寫底數'); i++; base = atom(); }
      if (toks[i] === '²') { i++; up = K(2); } else if (toks[i] === '^') { i++; up = signed(atom); }
      if (up && !(up.p && up.p.length === 1 && up.p[0] > 0)) no(`反函數請寫 arcsin、arccos、arctan，倒數請寫 1/${name}(x)`);
      if (toks[i] === undefined || /^[)*×/+²^]$/.test(toks[i])) no(`${name} 後面要有 x 的式子（例：${name} x）`);
      const a = toks[i] === '(' ? group() : signed(() => product(true));
      if (base) { if (!(base.p && base.p.length === 1 && base.p[0] > 0 && base.p[0] !== 1)) no('log 的底數要是大於 0、不等於 1 的數'); const b = base.p[0], L = Math.log(b); g = b === 2 ? Math.log2 : b === 10 ? Math.log10 : x => Math.log(x) / L; }
      if (/^(sin|cos|tan|cot|sec|csc)$/.test(name) && !(a.p && a.p.length === 1)) trig.push(a.p && a.p.length === 2 ? Math.abs(a.p[1]) : NaN);
      const r = mk(x => g(a.f(x)), null, a);
      return up ? pow(r, up) : r;
    }
    function power() {
      let a = atom();
      while (/^[²^]$/.test(toks[i])) a = toks[i++] === '²' ? pow(a, K(2)) : pow(a, signed(power));
      return a;
    }
    // inFn：函數沒有括號的參數，到下一個函數、乘號、加減為止
    function product(inFn) {
      let a = power();
      while (i < toks.length && !/^[+\-)]$/.test(toks[i]) && !(toks[i] === '|' && bars)) {
        const t = toks[i];
        if (inFn) {
          if (t === '/') no('函數後面有除號時請加括號（例：sin(x/2) 或 (sin x)/2）');
          if (/^[*×]$/.test(t) || IS_FN.test(t)) break;
          a = times(a, power()); continue;
        }
        if (/^[_]$/.test(t)) no('看不懂 _（底數寫在 log 後面，例：log_2 x）');
        const op = /^[*×/]$/.test(t) ? toks[i++] : '*', b = signed(power);
        a = op === '/' ? over(a, b) : times(a, b);
      }
      return a;
    }
    function expr() {
      let a = signed(() => product());
      while (/^[+-]$/.test(toks[i])) { const g = toks[i++] === '-' ? -1 : 1; a = plus(a, product(), g); }
      return a;
    }
    try {
      const e = expr();
      if (i !== toks.length) no(toks[i] === ')' ? '多了一個右括號' : `看不懂「${toks[i]}」`);
      if (e.p && e.p.length === 1 && !isFinite(e.p[0])) no('算不出數值');
      return Object.assign(e, { trig });
    } catch (err) { if (err.message[0] === '!') return { error: err.message.slice(1) }; throw err; }
  }
  // 標籤裡的文字：函數名稱後面空一格（sinx → sin x），底數、次方只有一個數時拿掉括號
  const eqText = eq => eq.replace(re('((?:FN)(?:_(?:\\([^()]*\\)|[\\d.]+))?(?:²|\\^(?:\\([^()]*\\)|\\d+))?)(?=[\\dxπ√∛|])'), '$1 ').replace(/([_^])\(([\d.]+)\)(?=\s)/g, '$1$2');
  // 式子（這裡的寫法）→ LaTeX，給數學點字轉換用；看不懂 null
  //   除法寫成上下的分數（從左到右：1/2x 是二分之一、再乘 x；(x+1)/(x-1) 的括號拿掉），次方、根號、絕對值照寫
  function toTex(eq) {
    const TOK = re('\\d+又\\d+分之\\d+|\\d+又\\d+\\/\\d+|\\d+分之\\d+|\\d*\\.\\d+|\\d+|FN|[fgh](?=\\(x\\)=)|[πexy²()+\\-*×/^_|√∛◇=]');
    const src = String(eq).replace(/\s+/g, ''), toks = (src.match(TOK) || []).map(t => t.toLowerCase());
    if (toks.join('') !== src.toLowerCase()) return null;
    const IS_FN = re('^(?:FN)$', 'i'), no = () => { throw new Error('!'); };
    let i = 0, bars = 0;
    // 節點 { t: LaTeX, in: 括號裡面的（整個是一組括號時）, frac: 整個是一個分數 }
    const bare = a => a.in !== undefined ? a.in : a.t;
    const NUM = /^[\d.又分之/]+$/;
    function atom() {
      const t = toks[i++];
      if (t === undefined) no();
      if (t === '(') {
        const keep = bars; bars = 0;
        const e = expr(); if (toks[i++] !== ')') no();
        bars = keep;
        // 括號裡只有一個分數、又沒有次方：括號是分數打成一行才要的
        return e.frac && !/^[²^]$/.test(toks[i]) ? { t: e.t, in: e.t, frac: true } : { t: '(' + e.t + ')', in: e.t };
      }
      if (t === '|') { bars++; const e = expr(); if (toks[i++] !== '|') no(); bars--; return { t: '|' + e.t + '|' }; }
      if (t === '√' || t === '∛' || t === 'sqrt') return { t: (t === '∛' ? '\\sqrt[3]{' : '\\sqrt{') + bare(atom()) + '}' };
      if (t === 'abs') return { t: '|' + bare(atom()) + '|' };
      if (t === 'exp') return { t: 'e^{' + bare(atom()) + '}' };
      if (t === 'π') return { t: '\\pi ' };
      if (t === '◇') return { t: '', one: true };
      if (/^[exyfgh]$/.test(t)) return { t };
      if (IS_FN.test(t)) {
        let r = '\\' + t;
        if (toks[i] === '_') { i++; r += '_{' + bare(atom()) + '}'; }
        if (toks[i] === '²') { i++; r += '^{2}'; } else if (toks[i] === '^') { i++; r += '^{' + exponent() + '}'; }
        return { t: r + ' ', fn: true };
      }
      if (!NUM.test(t)) no();
      const m = /^(?:(\d+)又)?(?:(\d+)分之(\d+)|(\d+)\/(\d+))$/.exec(t);
      return m ? { t: (m[1] || '') + '\\frac{' + (m[3] || m[4]) + '}{' + (m[2] || m[5]) + '}' } : { t };
    }
    function exponent() {
      let g = ''; while (/^[+-]$/.test(toks[i])) g += toks[i++];
      return g + (toks[i] === '(' && !g ? bare(power()) : power().t);
    }
    function power() {
      let a = atom();
      while (/^[²^]$/.test(toks[i])) a = { t: a.t + '^{' + (toks[i++] === '²' ? '2' : exponent()) + '}' };
      return a;
    }
    function term() {
      let a = power();
      while (i < toks.length && !/^[+\-)=]$/.test(toks[i]) && !(toks[i] === '|' && bars)) {
        const op = /^[*×/]$/.test(toks[i]) ? toks[i++] : '';
        let g = ''; if (op) while (/^[+-]$/.test(toks[i])) g += toks[i++];
        const b = power();
        if (op === '/') a = { t: '\\frac{' + bare(a) + '}{' + g + bare(b) + '}', frac: true };
        else a = { t: a.t + (op && !a.one ? '\\cdot ' : '') + g + b.t, frac: a.one && b.frac };
      }
      return a;
    }
    function expr() {
      let r = '', n = 0, last = null;
      do { let g = ''; while (/^[+-]$/.test(toks[i])) g += toks[i++]; last = term(); r += g + last.t; n += g ? 2 : 1; } while (/^[+-]$/.test(toks[i]));
      return { t: r, frac: n === 1 && last.frac };
    }
    try {
      const L = expr(); if (toks[i++] !== '=') no();
      const R = expr();
      return i === toks.length ? (L.t + '=' + R.t).replace(/\s+$/, '') : null;
    } catch (e) { if (e.message !== '!') throw e; return null; }
  }
  // y=…（x 的式子）→ 標記：一次式還是直線（係數可以是根號、π），其他是 func
  function funcMark(src) {
    const e = parseFunc(src);
    if (e.error) return e;
    if (e.p && e.p.length <= 2) return { type: 'line', a: real(e.p[1] || 0), b: real(e.p[0]) };
    return { type: 'func', f: e.f, trig: e.trig };
  }
  // 方程式 → 標記：func（y=一般函數）、line（y=ax+b）、vline（x=c）、quad（y=ax²+bx+c）、hquad（x=ay²+by+c）、
  //   conic（(x-h)²/p + (y-k)²/q = 1；p、q 都正是橢圓（相等是圓），一正一負是雙曲線）
  function parseEquation(t) {
    const sides = t.split('=');
    if (sides.length !== 2) return null;
    if (/^[fgh]\(x\)$/i.test(sides[0])) sides[0] = 'y';
    // x=√5、y=-√3
    if (/^[xy]$/i.test(sides[0]) && surdTerms(sides[1])) { const c = parseCoord(sides[1]); return /x/i.test(sides[0]) ? { type: 'vline', c } : { type: 'line', a: Q(0), b: c }; }
    const L = parsePoly(sides[0]), S = parsePoly(sides[1]);
    if (!L || !S || L.error || S.error) {
      if (/^y$/i.test(sides[0])) return funcMark(sides[1]);
      if (/^y$/i.test(sides[1])) return funcMark(sides[0]);
      if (L && L.error || S && S.error) return { error: (L && L.error) || S.error };
      return /[xy]/i.test(t) && re('FN|[\\^|√∛]', 'i').test(t) ? { error: '這種式子要整理成 y=…' } : null;
    }
    const co = k => sub(L[k] || Q(0), S[k] || Q(0)), A = co('20'), B = co('11'), C = co('02'), D = co('10'), E = co('01'), F = co('00');
    const by = (v, w) => sub(Q(0), div(v, w)), dec = /\./.test(t);     // -v/w
    // xy=6、xy-2x+y=0：沒有 y² 就是 y = -(Ax²+Dx+F)/(Bx+E)
    if (B.n && !C.n) {
      const [a, b, d, e, f] = [A, B, D, E, F].map(val), N = x => -(a * x * x + d * x + f), x0 = -e / b;
      if (Math.abs(N(x0)) < 1e-9) return { error: '畫出來是直線，請直接寫直線的式子' };
      return { type: 'func', f: x => N(x) / (b * x + e), trig: [] };
    }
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
    const items = [], bad = [], why = [], no = (raw, e) => { bad.push(raw); if (e) why.push(e); };
    for (const s of String(text).split(/\r?\n/).map(norm).filter(s => s && !/^(空白|無|-)$/.test(s))) {
      let last = null;                                                   // 同一行前一個標記（x 的範圍跟著它）；看不懂的是 {}
      for (const raw of splitTokens(s)) {
        if (raw[0] === '⟦') {
          const t = raw.slice(1, -1), dom = parseDomain(t);
          if (last && !last.type) continue;
          if (!last) no(t, 'x 的範圍要寫在式子後面、同一行（例：y=x² (0≤x≤3)）');
          else if (last.dom) no(t, '一個式子只能有一個 x 的範圍');
          else if (!['line', 'quad', 'func'].includes(last.type)) no(last.src + ' ' + t, 'x 的範圍只能用在 y=… 的式子（半圓可以寫 y=√(9-x²)）');
          else if (dom.error) no(t, dom.error);
          else { last.dom = dom; last.src += ' (' + t + ')'; }
          continue;
        }
        if (raw === '標式子') {
          if (last && !last.type) continue;
          if (!last || !last.eq) no(last ? last.src + ' 標式子' : raw, '「標式子」要寫在式子後面、同一行（例：y=2^x 標式子）；點請寫「標坐標」');
          else if (!last.showEq) { last.showEq = true; last.src += ' 標式子'; }
          continue;
        }
        const it = parseMark(raw.replace(/\s+/g, ''));
        last = {};
        if (it && it.error) no(raw, it.error);
        else if (it) { it.src = raw; if (raw.includes('=')) it.eq = raw.replace(/^虛線/, '').replace(/\s+/g, ''); items.push(last = it); } else no(raw);
      }
    }
    return { items, bad, why };
  }
  // 0≤x<3、x≥0、3>x → { lo, hi }，各是 { v（數值）, closed, pi } 或 null
  function parseDomain(t) {
    const m = /^(?:(.+?)([<≤>≥]))?x(?:([<≤>≥])(.+))?$/i.exec(t), out = { lo: null, hi: null };
    if (!m) return { error: '看不懂 x 的範圍' };
    const up = o => /[<≤]/.test(o);
    if (m[2] && m[3] && up(m[2]) !== up(m[3])) return { error: 'x 的範圍兩邊的符號方向要一樣' };
    for (const [src, op, left] of [[m[1], m[2], true], [m[4], m[3], false]]) {
      if (!op) continue;
      const v = parseCoord(src);
      if (!v) return { error: `看不懂 x 的範圍裡的「${src}」` };
      out[up(op) === left ? 'lo' : 'hi'] = { v: val(v), closed: /[≤≥]/.test(op), pi: !!parsePi(src) };
    }
    return out.lo && out.hi && out.lo.v >= out.hi.v ? { error: 'x 的範圍左邊要比右邊小' } : out;
  }
  // y=… 的式子 → 函數（數值）
  const fnOf = it => { if (it.type === 'func') return it.f; const a = val(it.a), b = val(it.b), c = it.type === 'quad' ? val(it.c) : 0; return it.type === 'quad' ? x => (a * x + b) * x + c : x => a * x + b; };
  // 這個式子在 [x0, x1] 裡要畫的部分 → [起, 迄]；沒有就 null
  function span1(it, x0, x1) {
    const { lo, hi } = it.dom || {}, u = lo ? Math.max(x0, lo.v) : x0, v = hi ? Math.min(x1, hi.v) : x1;
    return v - u > 1e-9 ? [u, v] : null;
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
    if (!k.n) return numSrc(h, dec);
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
  // ── 交點：兩條線（直線、線段、拋物線、圓錐曲線、一般函數）的交點 ──
  //   式子都是有理數、解得出來的（一條是直線、兩條拋物線、兩個圓…）用公式算，寫成分數、根號；
  //   其他的用數值找，再看是不是分數、√、π 的倍數；都不是就寫小數兩位，記 approx（答案寫「約」，點還是畫在準確的位置）
  const NICE = 12;                                                        // 根號寫法超過這麼長就寫小數
  const isQ = a => Number.isSafeInteger(a.n) && Number.isSafeInteger(a.d);
  // 標記 → 可以算交點的線；連線拆成一段一段（lim：p + t(q-p)，t 在 t0～t1）
  function crossParts(items) {
    const { named } = pointsOf(items), out = [];
    items.forEach((it, no) => {
      const dec = /\./.test(it.src || '');
      if (it.type !== 'chain') { if (it.type === 'line' || it.type === 'vline' || CURVES.includes(it.type)) out.push({ ...it, no, dec }); return; }
      const ps = it.pts.map(p => p.ref ? named[p.ref] : p), last = ps.length - 1;
      for (let j = 0; j < last; j++) {
        const p = ps[j], q = ps[j + 1];
        if (!p || !q || same(p.x, q.x) && same(p.y, q.y)) continue;
        const lim = { p: [val(p.x), val(p.y)], q: [val(q.x), val(q.y)], t0: j === 0 && it.from ? -Infinity : 0, t1: j + 1 === last && it.to ? Infinity : 1 };
        const all = [p.x, p.y, q.x, q.y].every(isQ), o = { no, dec: [p, q].some(z => /\./.test(z.xs + z.ys)), lim };
        if (same(p.x, q.x)) out.push({ ...o, type: 'vline', c: p.x });
        else { const a = all ? div(sub(q.y, p.y), sub(q.x, p.x)) : real((lim.q[1] - lim.p[1]) / (lim.q[0] - lim.p[0])); out.push({ ...o, type: 'line', a, b: all ? sub(p.y, mul(a, p.x)) : real(lim.p[1] - a.n / a.d * lim.p[0]) }); }
      }
    });
    return out;
  }
  // 這一點有沒有在畫出來的那一段上（x 的範圍；沒有等號的端點不算）
  function onPart(it, x, y) {
    const { lo, hi } = it.dom || {}, e = 1e-7;
    if (lo && x < lo.v + (lo.closed ? -e : e) || hi && x > hi.v + (hi.closed ? e : -e)) return false;
    if (!it.lim) return true;
    const { p, q, t0, t1 } = it.lim, d = [q[0] - p[0], q[1] - p[1]], t = ((x - p[0]) * d[0] + (y - p[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2);
    return t >= t0 - e && t <= t1 + e;
  }
  // 二次以內的式子 → [x², y², x, y, 1] 的係數（有理數）；有無理數的 null
  function polyOf(it) {
    const O = Q(0), neg = a => sub(O, a);
    let r = null;
    if (it.type === 'line') r = [O, O, neg(it.a), Q(1), neg(it.b)];
    if (it.type === 'vline') r = [O, O, Q(1), O, neg(it.c)];
    if (it.type === 'quad') r = [neg(it.a), O, neg(it.b), Q(1), neg(it.c)];
    if (it.type === 'hquad') r = [O, neg(it.a), Q(1), neg(it.b), neg(it.c)];
    if (it.type === 'conic') {
      const { h, k, p, q } = it, u = div(Q(1), p), v = div(Q(1), q), m = Q(-2);
      r = [u, v, mul(m, mul(h, u)), mul(m, mul(k, v)), sub(add(mul(mul(h, h), u), mul(mul(k, k), v)), Q(1))];
    }
    return r && [it.a, it.b, it.c, it.h, it.k, it.p, it.q].every(z => !z || isQ(z)) && r.every(isQ) ? r : null;
  }
  // Az²+Bz+C=0 → [{ h, k, s }]（h ± √k）；全部是 0 → 'same'
  function roots2(A, B, C) {
    if (!A.n) return B.n ? [{ h: div(sub(Q(0), C), B), k: Q(0), s: 1 }] : C.n ? [] : 'same';
    const h = div(B, mul(Q(-2), A)), k = sub(mul(h, h), div(C, A));
    return k.n < 0 ? [] : k.n ? [-1, 1].map(s => ({ h, k, s })) : [{ h, k, s: 1 }];
  }
  // 用公式算 → [[x, y], …]，x、y 是 { h, k, s }（h + s√k）；'same' 是同一條；null 是要用數值找
  function exactCross(a, b) {
    let P = polyOf(a), R = polyOf(b);
    if (!P || !R) return null;
    const lin = p => !p[0].n && !p[1].n;
    if (!lin(P) && !lin(R)) {
      // 兩條 y=…（或兩條 x=…）：相減剩一個未知數
      for (const [i, j, u, v] of [[0, 1, 2, 3], [1, 0, 3, 2]]) if (!P[j].n && !R[j].n && P[v].n && R[v].n) {
        const [p, r] = [P, R].map(z => z.map(c => div(c, z[v]))), zs = roots2(sub(p[i], r[i]), sub(p[u], r[u]), sub(p[4], r[4]));
        if (zs === 'same') return zs;
        // v = -(αu²+βu+γ)，u = h + s√k → u² = h²+k + 2hs√k
        return zs.map(z => { const m = sub(Q(0), add(mul(mul(Q(2), z.h), p[i]), p[u])), w = { h: sub(Q(0), add(add(mul(p[i], add(mul(z.h, z.h), z.k)), mul(p[u], z.h)), p[4])), k: mul(mul(m, m), z.k), s: z.s * Math.sign(m.n) }; return i === 0 ? [z, w] : [w, z]; });
      }
      // 平方項成比例（兩個圓…）：消掉平方項變成一條直線
      const i = P[0].n ? 0 : 1, t = R[i].n ? div(P[i], R[i]) : null, L = t && P.map((c, k) => sub(c, mul(t, R[k])));
      if (!L || L[0].n || L[1].n) return null;
      if (!L[2].n && !L[3].n) return L[4].n ? [] : 'same';
      R = P; P = L;
    } else if (!lin(P)) [P, R] = [R, P];
    // P 是直線：代進 R
    const sw = !P[3].n, [i, j, u, v] = sw ? [1, 0, 3, 2] : [0, 1, 2, 3], m = div(P[u], sub(Q(0), P[v])), n = div(P[4], sub(Q(0), P[v]));   // v = m u + n
    const zs = roots2(add(R[i], mul(R[j], mul(m, m))), add(add(R[u], mul(Q(2), mul(R[j], mul(m, n)))), mul(R[v], m)), add(add(mul(R[j], mul(n, n)), mul(R[v], n)), R[4]));
    if (zs === 'same') return zs;
    return zs.map(z => { const w = { h: add(mul(m, z.h), n), k: mul(mul(m, m), z.k), s: z.s * Math.sign(m.n) }; return sw ? [w, z] : [z, w]; });
  }
  // 離曲線多遠的式子：在線上是 0
  function gapFn(it) {
    if (it.type === 'vline') { const c = val(it.c); return x => x - c; }
    if (it.type === 'hquad') { const [a, b, c] = [it.a, it.b, it.c].map(val); return (x, y) => x - ((a * y + b) * y + c); }
    if (it.type === 'conic') { const [h, k, p, q] = [it.h, it.k, it.p, it.q].map(val); return (x, y) => (x - h) ** 2 / p + (y - k) ** 2 / q - 1; }
    const f = fnOf(it); return (x, y) => y - f(x);
  }
  // 參數式：[[t → [x, y], 起, 迄], …]；win = [x0, x1, y0, y1]
  function tracks(it, [x0, x1, y0, y1]) {
    if (it.type === 'vline') { const c = val(it.c); return [[t => [c, t], y0, y1]]; }
    if (it.type === 'hquad') { const [a, b, c] = [it.a, it.b, it.c].map(val); return [[t => [(a * t + b) * t + c, t], y0, y1]]; }
    if (it.type === 'conic') {
      const h = val(it.h), k = val(it.k), rx = Math.sqrt(Math.abs(val(it.p))), ry = Math.sqrt(Math.abs(val(it.q)));
      if (it.kind !== 'hyper') return [[t => [h + rx * Math.cos(t), k + ry * Math.sin(t)], -0.1, 2 * Math.PI]];
      const T = Math.asinh(Math.max(Math.abs(x0 - h), Math.abs(x1 - h)) / rx + Math.max(Math.abs(y0 - k), Math.abs(y1 - k)) / ry);
      return [-1, 1].map(s => [it.p.n > 0 ? t => [h + s * rx * Math.cosh(t), k + ry * Math.sinh(t)] : t => [h + rx * Math.sinh(t), k + s * ry * Math.cosh(t)], -T, T]);
    }
    const f = fnOf(it), r = span1(it, x0, x1);
    return r ? [[t => [t, f(t)], r[0], r[1]]] : [];
  }
  // 數值找 → [[x, y], …]（小數）；'same' 是有一段重疊
  function numCross(a, b, win) {
    if (a.type === 'func' && b.type !== 'func') [a, b] = [b, a];
    const G = gapFn(b), out = [], N = 4000;
    for (const [at, t0, t1] of tracks(a, win)) {
      const g = t => { const v = G(...at(t)); return Number.isFinite(v) ? v : NaN; }, T = Array.from({ length: N + 1 }, (_, k) => t0 + (t1 - t0) * k / N), V = T.map(g);
      const tol = t => 1e-9 * (1 + Math.abs(at(t)[1])), take = (t, loose) => { if (Math.abs(g(t)) < tol(t) * (loose || 1)) out.push(at(t)); };
      if (V.filter((v, k) => Math.abs(v) < tol(T[k])).length > N / 50) return 'same';
      for (let k = 0; k <= N; k++) {
        if (Math.abs(V[k]) < tol(T[k])) { out.push(at(T[k])); continue; }
        if (!k) continue;
        let [u, v, fu, fv] = [T[k - 1], T[k], V[k - 1], V[k]];
        if (Number.isNaN(fu) !== Number.isNaN(fv)) {                      // 開始有值的地方（√x 的 0）
          let [i, o] = Number.isNaN(fu) ? [v, u] : [u, v];
          for (let j = 0; j < 80; j++) { const m = (i + o) / 2; if (Number.isNaN(g(m))) o = m; else i = m; }
          take(i, 1e3); if (Number.isNaN(fu)) { u = i; fu = g(i); } else { v = i; fv = g(i); }
        }
        if (fu * fv < 0) {
          for (let j = 0; j < 80; j++) { const m = (u + v) / 2, w = g(m); if (fu * w <= 0) v = m; else { u = m; fu = w; } }
          take(v, 1e3);
        }
        // 相切：兩邊同號、中間最靠近 0
        if (k < N && V[k - 1] * V[k] > 0 && V[k] * V[k + 1] > 0 && Math.abs(V[k]) <= Math.abs(V[k - 1]) && Math.abs(V[k]) <= Math.abs(V[k + 1])) {
          let p = T[k - 1], q = T[k + 1];
          for (let j = 0; j < 100; j++) { const m = p + (q - p) / 3, n = q - (q - p) / 3; if (Math.abs(g(m)) < Math.abs(g(n))) q = n; else p = m; }
          const t = (p + q) / 2; if (g(t) * V[k] >= 0 || Math.abs(g(t)) < tol(t)) take(t);
        }
      }
    }
    return out;
  }
  // 小數 → 分數、√、π 的倍數的寫法；都不是就 null
  function spot(v, trig) {
    const e = 1e-6, frac = (x, D) => { for (let d = 1; d <= D; d++) if (Math.abs(x * d - rd(x * d)) < e * d) return Q(rd(x * d), d); return null; };
    if (Math.abs(v) < e) return '0';
    let q = trig && frac(v / Math.PI, 12);
    if (q) return piText(q);
    if ((q = frac(v, 60))) return numSrc(q);
    return (q = frac(v * v, 36)) && q.n * q.d < 1e4 ? rootSrc(Q(0), q, Math.sign(v)) : null;
  }
  const rough = v => String(rd(v * 100) / 100 + 0);
  // 所有的交點 → { pts, same（有重疊的線） }；win = [x0, x1, y0, y1] 是用數值找的範圍
  function crossings(items, win) {
    const L = crossParts(items), pts = [];
    let over = false;
    const put = (x, y, xs, ys) => {
      if (pts.some(p => Math.abs(val(p.x) - x) < 1e-6 && Math.abs(val(p.y) - y) < 1e-6)) return;
      const p = autoPoint('交點', xs || rough(x), ys || rough(y));
      if (!xs) { p.x = real(x); p.ax = true; } if (!ys) { p.y = real(y); p.ay = true; }
      pts.push(p);
    };
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j], dec = a.dec || b.dec;
      if (a.no === b.no) continue;
      const ex = exactCross(a, b), good = Array.isArray(ex) && ex.every(p => p.every(z => isQ(z.h) && isQ(z.k) && z.k.n * z.k.d < 1e12));
      if (ex === 'same') { over = true; continue; }
      if (good) {
        for (const p of ex) {
          const [x, y] = p.map(z => val(z.h) + z.s * Math.sqrt(val(z.k)));
          if (!onPart(a, x, y) || !onPart(b, x, y)) continue;
          const [xs, ys] = p.map(z => { const t = rootSrc(z.h, z.k, z.s, dec); return z.h.d > 99 && /\//.test(t) || t.length > NICE ? '' : t; });
          put(x, y, xs, ys);
        }
        continue;
      }
      const r = numCross(a, b, win), trig = [a, b].some(z => z.type === 'func' && z.trig.length);
      if (r === 'same') { over = true; continue; }
      const Fa = gapFn(a), Fb = gapFn(b);
      for (const [x, y] of r) {
        if (!onPart(a, x, y) || !onPart(b, x, y)) continue;
        let xs = spot(x, trig), ys = spot(y, false);
        const u = xs ? val(parseCoord(xs)) : x, v = ys ? val(parseCoord(ys)) : y;
        // 剛好很接近而已的不算：代回去要成立
        if ((xs || ys) && ![Fa(u, v), Fb(u, v)].every(g => Math.abs(g) < 1e-7 * (1 + Math.abs(v)))) xs = ys = null;
        put(x, y, xs, ys);
      }
    }
    pts.sort((p, q) => val(p.x) - val(q.x) || val(p.y) - val(q.y));
    return { pts, same: over, lines: new Set(L.map(l => l.no)).size };
  }
  // 用數值找的範圍：格子，沒有三角函數時至少 -20～20（格子外的也找得到，才能提醒）
  const crossWin = (items, w) => items.some(it => it.type === 'func' && it.trig.length) ? w : [Math.min(w[0], -20), Math.max(w[1], 20), Math.min(w[2], -20), Math.max(w[3], 20)];

  const AUTO = { vertex: '頂點', center: '中心', focus: '焦點', directrix: '準線', asym: '漸近線' };
  // 照選項（opts.vertex、center、focus、directrix、asym、cross）加上去 → { items, missed: ['焦點', …]（在範圍外、沒有標的）, cross（crossings 的結果） }
  //   已經有同一點的不重複
  function withAuto(items, cfg, opts) {
    const out = items.slice(), missed = [];
    for (const it of items) {
      const f = features(it);
      for (const key in AUTO) if (opts[key]) for (const o of f[key]) {
        if (it.dom && key === 'vertex' && (it.dom.lo && val(o.x) < it.dom.lo.v - 1e-9 || it.dom.hi && val(o.x) > it.dom.hi.v + 1e-9)) continue;   // 限制 x 的範圍後沒有畫到頂點
        if (o.type === 'point' ? !inside(o, cfg) : outside([Object.assign(o, { src: AUTO[key] })], cfg).length) { missed.push(o.kind || AUTO[key]); continue; }
        if (o.type === 'point' && pointsOf(out).list.some(p => same(p.x, o.x) && same(p.y, o.y))) continue;
        out.push(o);
      }
    }
    let cross = null;
    if (opts.cross) {
      cross = crossings(items, crossWin(items, [cfg.x.from, cfg.x.to, cfg.y.from, cfg.y.to].map(val)));
      for (const o of cross.pts) {
        if (!inside(o, cfg)) missed.push('交點');
        else if (!pointsOf(out).list.some(p => Math.abs(val(p.x) - val(o.x)) < 1e-6 && Math.abs(val(p.y) - val(o.y)) < 1e-6)) out.push(o);
      }
    }
    return { items: out, missed: [...new Set(missed)], cross };
  }
  const within = (v, a) => val(v) >= val(a.from) - 1e-9 && val(v) <= val(a.to) + 1e-9;
  const inside = (p, cfg) => within(p.x, cfg.x) && within(p.y, cfg.y);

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
    const pi = parsePi(src);
    if (pi) return (pi.n < 0 ? '負' : '') + (pi.d === 1 ? '' : pi.d + '分之') + (Math.abs(pi.n) === 1 ? '' : Math.abs(pi.n)) + 'π';
    const ts = surdTerms(src);
    if (ts) return ts.map((t, i) => (t.neg ? (i ? '減' : '負') : i ? '加' : '') + (t.rad ? (t.den ? t.den + '分之' : '') + t.num + '根號' + t.rad : wordNum(parseNum(t.raw), t.raw))).join('');
    return numText(v, numStyle(src), { mixed: true, reduce: true }).replace(/^-/, '負').replace(/(\d+)\/(\d+)/, '$2分之$1');
  }
  function answerText(items, style) {
    const seen = new Set(), out = [];
    for (const p of pointsOf(items).list) {
      const t = (p.hollow ? '空心' : '') + (p.name || p.kind || '') + '（' + (p.ax ? '約' + wordNum(parseNum(p.xs), p.xs) : wordNum(p.x, p.xs)) + '，' + (p.ay ? '約' + wordNum(parseNum(p.ys), p.ys) : wordNum(p.y, p.ys)) + '）';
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
      const pi = parsePi(src);
      if (pi) return [piText(pi), piBraille(pi, { sign: false })];
      const ts = surdTerms(src);
      if (ts) return [src, surd(ts)];
      const st = numStyle(src), o = { mixed: /又/.test(src), reduce: true, sign: false }; return [numText(v, st, o), numBraille(v, st, o)]; };
    const [xt, xb] = one(p.ax ? parseNum(p.xs) : p.x, p.xs), [yt, yb] = one(p.ay ? parseNum(p.ys) : p.y, p.ys);
    return { text: `(${xt},${yt})`, brl: '⠷' + xb + '⠠⠀' + yb + '⠾' };
  }

  // ── 設定檢查 ─────────────────────────────────────────
  // x、y 範圍與每格（文字；y 每格空白就跟 x 一樣）→ { ok, x:{from,to,n,step,style}, y:{…}, step, style } 或 { error }
  function setup(xFrom, xTo, yFrom, yTo, stepS, yStepS) {
    const hasPi = a => a.some(s => /π|pi/i.test(String(s)));
    let same = !String(yStepS || '').trim();
    if (same) { yStepS = stepS; if (hasPi([stepS]) && !hasPi([yFrom, yTo])) { yStepS = '1'; same = false; } }   // x 用 π、y 沒有寫每格：y 每格 1
    // 有 π 的軸：先當成 π 的倍數算（-2π、2π、π/2 → -2、2、1/2）
    const axis = (...a) => {
      if (!hasPi(a)) return NL.setup(...a);
      const qs = a.map(s => parsePi(s) || (/^[-−]?0$/.test(String(s).trim()) ? Q(0) : null));
      if (!qs.every(Boolean)) return { error: `有 π 的時候，從、到、每格都要寫 π 的倍數（${a.join('、')}）` };
      const r = NL.setup(...qs.map(q => numSrc(q)));
      return r.error ? r : { ...r, pi: { from: r.from, step: r.step }, from: real(val(r.from) * Math.PI), to: real(val(r.to) * Math.PI), step: real(val(r.step) * Math.PI) };
    };
    const sx = axis(xFrom, xTo, stepS);
    if (sx.error) return { error: 'x 軸：' + sx.error.replace('起點', '最小').replace('終點', '最大').replace('終點要比起點大', '最大要比最小大') };
    const sy = axis(yFrom, yTo, yStepS);
    if (sy.error) return { error: 'y 軸：' + sy.error.replace('起點', '最小').replace('終點', '最大').replace('終點要比起點大', '最大要比最小大') };
    if (sx.n > MAX_STEPS || sy.n > MAX_STEPS) return { error: `格子太多了（每個方向最多 ${MAX_STEPS} 格）` };
    const style = numStyle(xFrom, xTo, yFrom, yTo, stepS), pi = a => a.pi ? { pi: a.pi } : {};
    return { ok: true, step: sx.step, style,
      x: { from: sx.from, to: sx.to, n: sx.n, step: sx.step, style: same ? style : numStyle(xFrom, xTo, stepS), ...pi(sx) },
      y: { from: sy.from, to: sy.to, n: sy.n, step: sy.step, style: same ? style : numStyle(yFrom, yTo, yStepS), ...pi(sy) } };
  }
  // 自動範圍：照標記決定 → { xFrom, xTo, yFrom, yTo, step, yStep }（文字，yStep 空白＝跟 x 一樣）
  //   至少 -5～5 每格 1；放得下所有的點、曲線的頂點與交點、橢圓整個、雙曲線兩支的彎曲處、有勾的自動標出（opts 同 withAuto）
  //   一般函數、有限制 x 範圍的：見 lookAt；三角函數（裡面沒有 π）或範圍用 π 寫的，x 軸用 π 當刻度
  //   x、y 每格一樣（斜率、曲線的形狀才對），每個方向最多 20 格，放不下就兩軸一起改成每格 2、5、10…；短的方向往兩邊補格子（opts.area 是紙上的地方，noPad 不補）
  //   opts.freeStep（選項「x、y 每格可以不同」）：每個方向最多 16 格，一樣會讓一邊少於 6 格時各自決定
  function autoRange(items, opts = {}) {
    const xs = [0], ys = [0], need = (x, y) => { if (x != null && isFinite(x)) xs.push(x); if (y != null && isFinite(y)) ys.push(y); };
    for (const p of pointsOf(items).list) need(val(p.x), val(p.y));
    const wave = it => it.type === 'func' && it.trig.some(k => !(k > 0 && Math.abs(k / Math.PI * 12 - rd(k / Math.PI * 12)) < 1e-9));
    const usePi = !items.some(it => it.type === 'conic' || it.type === 'hquad') && items.some(it => wave(it) || it.dom && [it.dom.lo, it.dom.hi].some(b => b && b.pi));
    let base = 5;
    if (usePi) {
      const ks = items.filter(wave).flatMap(it => it.trig).filter(k => k > 0), k = Math.max(...ks, ks.length ? 0 : 1);
      for (const it of items) { if (it.type === 'vline') need(val(it.c)); if (it.dom) for (const b of [it.dom.lo, it.dom.hi]) if (b) need(b.v); }
      // 每格是四分之一個週期（π/6、π/4、π/2、π、2π…），預設左右各一個週期；都有寫範圍就照範圍，兩邊各多一格
      const open = items.some(it => wave(it) && !(it.dom && it.dom.lo && it.dom.hi)), lo = Math.min(...xs) / Math.PI, hi = Math.max(...xs) / Math.PI;
      const cand = [Q(1, 6), Q(1, 4), Q(1, 2), Q(1)]; for (let j = 1; j < 12; j++) cand.push(Q(2 ** j));
      const ends = q => { const w = val(q), m = open ? 4 : 1; return [Math.min(-m, Math.ceil(lo / w - 1e-9) - (lo / w < -1e-9 ? (Number.isInteger(rd(lo / w * 1e6) / 1e6) ? 1 : 2) : 0)), Math.max(m, Math.floor(hi / w + 1e-9) + (hi > 1e-9 ? (Number.isInteger(rd(hi / w * 1e6) / 1e6) ? 1 : 2) : 0))]; };
      let j = Math.max(0, cand.findLastIndex(q => val(q) <= 0.5 / k + 1e-9));
      while (j + 1 < cand.length && ends(cand[j])[1] - ends(cand[j])[0] > 16) j++;
      const [a, b] = ends(cand[j]), x0 = a * val(cand[j]) * Math.PI, x1 = b * val(cand[j]) * Math.PI;
      base = 2;
      for (const it of items) if (['line', 'quad', 'func'].includes(it.type)) {
        const r = span1(it, x0, x1), L = r && lookAt(fnOf(it), r[0], r[1], true);
        if (!L) continue;
        if (L.pole) base = Math.max(base, 4);
        L.ys.forEach(y => need(null, y));
      }
      const st = fit(ys), [y0, y1] = span(ys, st), t = n => piText(mul(cand[j], Q(n)));
      return { xFrom: t(a), xTo: t(b), yFrom: String(y0), yTo: String(y1), step: piText(cand[j]), yStep: String(st) };
    }
    for (const it of items) {
      if (it.type === 'func' || it.dom && it.type !== 'vline') {
        const { lo, hi } = it.dom || {}, near = it.type === 'func' && it.trig.length > 0, R = near ? 5 : 20;
        const look = R => lookAt(fnOf(it), lo ? lo.v : Math.min(-R, hi ? hi.v - R : 0), hi ? hi.v : Math.max(R, lo ? lo.v + R : 0), !!(lo && hi), it.dom);
        let L = look(R);
        for (let w = 200; !L.near && w <= 2e4; w *= 10) L = look(w);     // ln(x-50)：近的地方都沒有值
        if (L.near) need(...L.near);
        if (lo) need(lo.v); if (hi) need(hi.v);
        if (lo && !hi) need(lo.v + 3); if (hi && !lo) need(hi.v - 3);
        if (!near && !(lo && hi)) L.xs.forEach(x => need(x));
        L.ys.forEach(y => need(null, y));
      }
      if (it.dom) continue;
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
    // 交點也要看得到；差不多平行的線交在很遠的地方就不管（畫的時候會提醒在範圍外）
    if (opts.cross) {
      const far = Math.max(100, ...xs.map(Math.abs), ...ys.map(Math.abs));
      for (const p of crossings(items, crossWin(items, [-5, 5, -5, 5])).pts) if (Math.max(Math.abs(val(p.x)), Math.abs(val(p.y))) <= far) need(val(p.x), val(p.y));
    }
    // 一個方向、一種每格 → [從, 到]（每格的倍數；點離邊至少半格）
    function span(vs, st) {
      const b0 = st === 1 ? base : 1, e = 1e-9;
      return [-Math.max(b0, Math.ceil(-Math.min(...vs) / st + 0.5 - e) * (Math.min(...vs) < 0 ? 1 : 0)), Math.max(b0, Math.ceil(Math.max(...vs) / st + 0.5 - e) * (Math.max(...vs) > 0 ? 1 : 0))].map(k => k * st);
    }
    function cells(vs, st) { const [a, b] = span(vs, st); return (b - a) / st; }
    function fit(vs, max = 16) { const steps = [1, 2, 5]; for (let k = 0; k < 24; k++) steps.push(steps[k] * 10); return steps.find(st => cells(vs, st) <= max) || steps[steps.length - 1]; }
    const most = opts.freeStep ? 16 : 20;
    let sx = fit(xs, most), sy = fit(ys, most);
    const big = Math.max(sx, sy);
    if (!opts.freeStep || cells(sx < sy ? xs : ys, big) >= 6) sx = sy = big;
    let [x0, x1] = span(xs, sx), [y0, y1] = span(ys, sy);
    // 每格一樣時，短的方向往兩邊補到跟另一個方向差不多：格子的大小由長的方向決定，紙上本來就空著
    //   （扣掉軸名、箭頭、數字要的地方，補了格子也不會變小）
    if (!opts.freeStep && !opts.noPad) {
      const { w, h } = opts.area || { w: 1, h: 1 }, W = opts.area ? w - 60 : 1, H = opts.area ? h - 60 : 1, nx = (x1 - x0) / sx, ny = (y1 - y0) / sy;
      const more = (n, other, a, b) => Math.max(0, Math.floor((Math.min(other, Math.floor(other * a / b)) - n) / 2));
      const ax = more(nx, ny, W, H) * sx, ay = more(ny, nx, H, W) * sy;
      x0 -= ax; x1 += ax; y0 -= ay; y1 += ay;
    }
    return { xFrom: String(x0), xTo: String(x1), yFrom: String(y0), yTo: String(y1), step: String(sx), yStep: sy === sx ? '' : String(sy) };
  }
  // 看函數在 [a, b] 裡有什麼要放進範圍 → { xs, ys, pole（有沒有衝到無限大的地方）, near（離原點最近的一點） }
  //   高低點、和 x 軸的交點、y 軸的交點、斷開或開始有值的地方（往有值的那邊多 3）、水平漸近線；whole：整段都要看得到（沒有衝到無限大時）
  function lookAt(f, a, b, whole, dom) {
    const N = 2000, X = Array.from({ length: N + 1 }, (_, k) => a + (b - a) * k / N), V = X.map(f), ok = V.map(v => Math.abs(v) < 1e9), xs = [], ys = [];
    let pole = false;
    // 兩個取樣點中間再細看：越靠近越大就是衝到無限大
    const blows = k => { const v0 = Math.abs(V[k]), u = X[Math.max(0, k - 1)], w = X[Math.min(N, k + 1)]; let m = 0; for (let j = 1; j < 200; j++) { const v = Math.abs(f(u + (w - u) * j / 200)); if (v > m) m = v; } return m > 3 * v0 + 10; };
    for (let k = 0; k <= N; k++) {
      if (!ok[k]) {
        for (const d of [-1, 1]) if (ok[k + d]) { xs.push(X[k], X[k] + 3 * d); if (blows(k + d)) pole = true; }
        continue;
      }
      if (k === 0 || !ok[k - 1]) continue;
      if (V[k - 1] * V[k] < 0 || V[k] === 0) {
        if (Math.abs(V[k]) > 5 && blows(k)) { pole = true; xs.push(X[k] - 3, X[k] + 3); } else xs.push(X[k]);
      }
      if (k < N && ok[k + 1] && (V[k] - V[k - 1]) * (V[k + 1] - V[k]) < 0) {
        if (blows(k)) { pole = true; xs.push(X[k] - 3, X[k] + 3); } else { xs.push(X[k]); ys.push(V[k]); }
      }
    }
    const flat = [];
    for (const [s, end] of [[-1, dom && dom.lo], [1, dom && dom.hi]]) if (!whole && !end) { const u = f(s * 1e5), v = f(s * 1e6); if (Number.isFinite(u) && Math.abs(u - v) < 1e-3) { ys.push(rd(v * 100) / 100); flat.push(v); } }
    if (a <= 0 && b >= 0 && Number.isFinite(f(0))) ys.push(f(0));
    for (const e of [dom && dom.lo, dom && dom.hi]) if (e && Number.isFinite(f(e.v))) ys.push(f(e.v));
    // 只有水平漸近線的（2^(x-10)）：要看得到離開漸近線的地方
    if (flat.length === 1) { const far = X.filter((x, k) => ok[k] && Math.abs(V[k] - flat[0]) >= 2).sort((p, q) => Math.abs(p) - Math.abs(q))[0]; if (far !== undefined) xs.push(far); }
    if (whole && !pole) { const vs = V.filter(Number.isFinite); if (vs.length) ys.push(vs.reduce((p, q) => Math.min(p, q)), vs.reduce((p, q) => Math.max(p, q))); }
    const near = X.map((x, k) => [x, V[k]]).filter((_, k) => ok[k]).reduce((p, q) => p && Math.abs(p[0]) + Math.abs(p[1]) <= Math.abs(q[0]) + Math.abs(q[1]) ? p : q, null);
    return { xs: xs.length > 24 ? [] : xs, ys, pole, near };
  }
  // 超出範圍的點、沒經過格子的直線
  function outside(items, cfg) {
    const inX = v => within(v, cfg.x), inY = v => within(v, cfg.y);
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
  const CURVES = ['quad', 'hquad', 'conic', 'func'];
  // 曲線在格子裡的部分 → [[[x, y], …], …]（數值）；sx、sy 是 x、y 的 1 有幾點，相鄰兩點最多差約半點
  function curvePaths(it, cfg, sx, sy) {
    const paths = [];
    if (it.type === 'func') return funcPaths(it, cfg, sx, sy);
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
  // 一般函數：每半點取一次，兩點離太遠就對半再取；沒有值、跳開（1/x、tan x）的地方斷開
  function funcPaths(it, cfg, sx, sy) {
    const r = span1(it, val(cfg.x.from), val(cfg.x.to)), y0 = val(cfg.y.from), y1 = val(cfg.y.to), e = 1e-9, paths = [];
    if (!r) return paths;
    const f = x => { const v = it.f(x); return Number.isFinite(v) ? v : NaN; };
    let run = [], budget = 2e5;
    const end = () => { if (run.length > 1) paths.push(run); run = []; };
    const put = p => { if (p[1] >= y0 - e && p[1] <= y1 + e) run.push(p); else end(); };
    // 接到 q（p 已經放了）
    const join = (p, q, depth) => {
      const np = Number.isNaN(p[1]), nq = Number.isNaN(q[1]);
      if (np && nq) return;
      if (np || nq) {                                                    // 開始有值的地方（√x 的 0）：對半找到邊界
        let [u, v] = np ? [q, p] : [p, q];
        for (let k = 0; k < 50; k++) { const m = (u[0] + v[0]) / 2, w = f(m); if (Number.isNaN(w)) v = [m, w]; else u = [m, w]; }
        if (np) { end(); put(u); join(u, q, depth); } else { join(p, u, depth); end(); }
        return;
      }
      if (p[1] > y1 && q[1] > y1 || p[1] < y0 && q[1] < y0) { put(q); return; }
      if (Math.max(Math.abs(q[0] - p[0]) * sx, Math.abs(q[1] - p[1]) * sy) <= 0.8) { put(q); return; }
      if (depth > 40 || --budget < 0) { end(); put(q); return; }
      const m = (p[0] + q[0]) / 2, w = [m, f(m)];
      join(p, w, depth + 1); join(w, q, depth + 1);
    };
    const n = Math.max(2, Math.ceil((r[1] - r[0]) * sx * 2));
    let p = [r[0], f(r[0])];
    if (!Number.isNaN(p[1])) put(p);
    for (let k = 1; k <= n; k++) { const x = r[0] + (r[1] - r[0]) * k / n, q = [x, f(x)]; join(p, q, 0); p = q; }
    end();
    return paths;
  }
  // 拋物線在格子裡的部分：[[x 起, x 迄], …]（數值；兩邊超出上下範圍時分成幾段）
  function quadRuns(it, cfg) {
    const r = span1(it, val(cfg.x.from), val(cfg.x.to));
    if (!r) return [];
    const a = val(it.a), b = val(it.b), c = val(it.c), [x0, x1] = r, y0 = val(cfg.y.from), y1 = val(cfg.y.to);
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
    const r = span1(it, val(cfg.x.from), val(cfg.x.to));
    if (!r) return null;
    const [x0, x1] = r, y0 = val(cfg.y.from), y1 = val(cfg.y.to), a = val(it.a), b = val(it.b);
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
  //            vertex、center、focus、directrix、asym（自動標出，見 AUTO）、cross（標交點）、ptLabel:'name'|'coord'（點旁邊標名字，或名字和坐標）, ends（false 不畫限制範圍的端點）,
  //            autoRange、freeStep（只用來決定要不要提醒圖太窄）,
  //            eqs（true 每個式子都標在圖上；不然只標寫了「標式子」的）, dx?, dy?（整個平面搬多少） }
  //   brl = { toBraille(text), brlWidth(brl), height, math?(LaTeX) → 點字（標式子用；沒有或轉不出來就不標並提醒） }
  //   回傳 { objs, labels, unit, tips, notes（要提醒老師的事） } 或 { error }
  //   標式子放不下時，格子縮小一點、上方空出幾行再試一次（一格太小就算了）
  function build(opts, brl) {
    let best = buildAt(opts, brl, 0);
    for (let rows = 1; best.lost && rows <= 6; rows++) {
      const r = buildAt(opts, brl, rows);
      if (r.error) break;
      if (r.lost < best.lost) best = r;
    }
    return best;
  }
  function buildAt(opts, brl, rows) {
    const { id, cfg, area } = opts, tag = p => `cp:${id}:${p}`;
    const o = { mixed: true, reduce: false, sign: opts.sign };
    const { items, missed, cross } = withAuto(opts.items || [], cfg, opts);
    const bh = brl.height, xStep = cfg.x.step, yStep = cfg.y.step, notes = [];
    const xs = [], ys = [];
    // 刻度的數值、文字、點字（用 π 的軸：數值是小數，文字照 π 的倍數）
    const marksOf = (a, vs) => {
      const from = a.pi ? a.pi.from : a.from, st = a.pi ? a.pi.step : a.step, qs = [];
      for (let k = 0; k <= a.n; k++) { const q = add(from, mul(st, Q(k))); qs.push(q); vs.push(a.pi ? real(val(q) * Math.PI) : q); }
      return a.pi ? [qs.map(piText), qs.map(q => piBraille(q, o))] : [qs.map(v => numText(v, a.style, o)), qs.map(v => numBraille(v, a.style, o))];
    };
    const [xt, xb] = marksOf(cfg.x, xs), [yt, yb] = marksOf(cfg.y, ys);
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
    const MR = EXT + NAME_GAP + xNameW + 1, MT = EXT + NAME_GAP + bh + 1 + rows * (bh + ROW_GAP);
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
    const ptVals = (axis, vs) => new Set(pointsOf(items).list.map(p => vs.findIndex(v => same(v, p[axis]))).filter(k => k >= 0));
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
    // 限制 x 範圍的端點：有等號實心、沒有空心；兩段接在一起時實心的優先，已經自己打了那一點就照打的；不算進答案
    const ends = [];
    if (opts.ends !== false) for (const it of items) for (const e of it.dom ? [it.dom.lo, it.dom.hi] : []) {
      if (!e) continue;
      const p = { x: real(e.v), y: real(fnOf(it)(e.v)) };
      if (!Number.isFinite(p.y.n) || !inside(p, cfg)) continue;
      const c = pxOf(p), at = d => d.c[0] === c[0] && d.c[1] === c[1], old = ends.find(at);
      if (old) old.hollow = old.hollow && !e.closed; else if (!dots.some(at)) ends.push({ p, c, hollow: !e.closed, name: '', end: true });
    }
    dots.push(...ends);
    const ringBoxes = dots.filter(d => d.hollow).map(d => [d.c[0] - RING_R - 1, d.c[1] - RING_R - 1, d.c[0] + RING_R + 1, d.c[1] + RING_R + 1]);
    const dotBoxes = dots.map(d => { const r = (d.hollow ? RING_R : DOT_R) + 1; return [d.c[0] - r, d.c[1] - r, d.c[0] + r, d.c[1] + r]; });
    const drawn = [], curves = [];     // 連線與直線、曲線（像素），之後畫
    const segs = [];                   // 標籤要避開的線段（含曲線的小段）
    let own = -1;                      // 正在畫第幾個標記（標式子時要靠近自己的線、離別的遠）
    const line = (p, q, dash) => { const s = [p.map(rd), q.map(rd)]; s.own = own; segs.push(s); drawn.push({ s, dash: !!dash }); };
    const box = [gl, gt, gr, gb];
    for (const [k0, it] of items.entries()) {
      own = k0;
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
        for (let k = 0; k + 1 < pl.length; k++) segs.push(Object.assign([pl[k], pl[k + 1]], { own }));
      }
    }
    // 曲線貼著軸太長（例：頂點在軸上、開口又大）：摸起來和軸分不開
    const near = (i, a) => curves.some(({ pts: pl }) => new Set(pl.filter(q => Math.abs(q[i] - a) <= AXIS_THICK + 1).map(q => q[1 - i])).size > 30);
    if (iy0 >= 0 && near(1, ay)) notes.push('曲線有一段貼著 x 軸，摸起來可能分不開（可以縮小範圍，或把 y 每格改小）');
    if (ix0 >= 0 && near(0, ax)) notes.push('曲線有一段貼著 y 軸，摸起來可能分不開（可以縮小範圍，或把 x 每格改小）');
    if (items.filter(it => CURVES.includes(it.type) && !it.dom).length > 2) notes.push('同一張圖超過兩條曲線，可能太擠');
    // 自動範圍、兩軸每格一樣時，一個方向只剩幾格
    if (opts.autoRange && !opts.freeStep && !cfg.x.pi) {
      const a = autoRange(opts.items || [], { ...opts, noPad: true }), nx = (a.xTo - a.xFrom) / a.step, ny = (a.yTo - a.yFrom) / a.step;   // 還沒補之前的格數
      if (Math.min(nx, ny) < 6) notes.push(`圖太${nx < ny ? '窄' : '扁'}，可以到「範圍」勾「x、y 每格可以不同」`);
    }
    if (cmp(xStep, yStep) !== 0 && items.some(it => it.kind === 'circle')) notes.push('x、y 每格不同，圓會變成橢圓');
    if (missed.length) notes.push('在範圍外，沒有標：' + missed.join('、'));
    if (cross) {
      const shown = items.filter(it => it.kind === '交點');
      if (cross.same) notes.push('有兩條線重疊，重疊的地方不標交點');
      else if (!cross.pts.length && cross.lines > 1) notes.push('這些線沒有交點');
      if (shown.some(p => p.ax || p.ay)) notes.push('有的交點坐標不是整數、分數或簡單的根號，寫成小數兩位（約略值）');
      if (shown.some((p, k) => shown.some((q, j) => j > k && Math.hypot(X(p.x) - X(q.x), Y(p.y) - Y(q.y)) < 2 * DOT_R + 4))) notes.push('有的交點靠得很近，摸起來可能分不開');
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
      if (!d.end && (d.coord || opts.ptLabel === 'coord')) {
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
    //   用 π 的 x 軸：曲線常常剛好在 π、2π 穿過軸，上下都放不下就往左、右挪到線的旁邊；「放得下就每格」先放 π 的整數倍，再放空得下的
    const numX = k => {
      const x = gl + k * unit;
      const t = xt[k], lx = rd(x - xw[k] / 2);
      return place(t, xb[k], lx, ay + TICK + GAP, 'num') || place(t, xb[k], lx, ay + RING_R + GAP + 2, 'num') || place(t, xb[k], lx, ay - TICK - GAP - bh + 1, 'num')   // 點在軸上時往下移一點
        || !!cfg.x.pi && [0, 2, 4, 6, 8, 10].some(d => [[-1, 1], [1, 1], [-1, -1], [1, -1]].some(([h, v]) =>
          place(t, xb[k], h < 0 ? x - xw[k] - 1 - d : x + 2 + d, v > 0 ? ay + TICK + GAP : ay - TICK - GAP - bh + 1, 'num')));
    };
    if (cfg.x.pi && opts.every === 'auto') {
      const whole = k => add(cfg.x.pi.from, mul(cfg.x.pi.step, Q(k))).d === 1, near = k => labels.some((l, j) => l.tag === tag('num') && boxes[j][0] - 5 <= gl + k * unit + xw[k] / 2 && boxes[j][2] + 5 >= gl + k * unit - xw[k] / 2);
      for (const w of [true, false]) eachNum(kx, cfg.x.n, k => whole(k) === w && !near(k), numX);
    } else eachNum(kx, cfg.x.n, xLab, numX);
    eachNum(ky, cfg.y.n, yLab, k => {
      const y = gb - k * unit;
      const t = yt[k], ly = rd(y - bh / 2);
      return place(t, yb[k], ax - TICK - GAP - yw[k], ly, 'num') || place(t, yb[k], ax - RING_R - GAP - 2 - yw[k], ly, 'num') || place(t, yb[k], ax + TICK + GAP, ly, 'num');
    });

    // 式子：只有一條線時放在格子外面的空白處（上方右邊），放不下才放線旁邊
    //   好幾條線時放在自己的線旁邊最空的地方：離別的線、標籤遠，錯開格線；放不下就移到格子上方、下方
    //   圖上不只一條線時，移走的在線旁邊標 (1)、(2)…，上方寫「(1) 式子」
    const wants = items.map((it, k) => ({ it, k })).filter(({ it, k }) => it.eq && (opts.eqs || it.showEq) && segs.some(q => q.own === k));
    const lost = [];
    if (wants.length) {
      const only = new Set(segs.map(g => g.own)).size === 1;
      const gap = (r, [p, q]) => Math.hypot(Math.max(r[0] - Math.max(p[0], q[0]), Math.min(p[0], q[0]) - r[2], 0), Math.max(r[1] - Math.max(p[1], q[1]), Math.min(p[1], q[1]) - r[3], 0));
      const cut = (p, q) => { const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6)), at = j => [p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n]; return Array.from({ length: n }, (_, j) => [at(j), at(j + 1)]); };
      const fine = segs.flatMap(g => cut(...g).map(h => Object.assign(h, { own: g.own })));       // 長的直線切短，才能用方框算距離
      const axes = [[ax, gt - EXT, ax, gb], [gl, ay, gr + EXT, ay]].map(r => grow(r, TICK + 1));
      const free = (r, m) => r[0] >= area.x && r[1] >= area.y && r[2] < area.x + area.w && r[3] < area.y + area.h && !boxes.some(q => hit(grow(r, m), q)) && !dotBoxes.some(q => hit(grow(r, 2), q)) && !axes.some(q => hit(r, q));
      // 方框壓到幾條格線（含旁邊 1 點）
      const onGrid = (a, b, from, n, inside) => { let c = 0; if (opts.grid !== false && inside) for (let k = 0; k <= n; k++) { const v = from + k * unit; if (v >= a - 1 && v <= b + 1) c++; } return c; };
      const beside = (k, w, ratio = 2) => {
        const mine = fine.filter(g => g.own === k), rest = fine.filter(g => g.own !== k);
        let best = null, bs = -Infinity;
        mine.forEach(([p], j) => {
          if (j % 2 && mine.length > 40) return;
          const [cx, cy] = p.map(rd);
          for (const off of [GAP + 3, GAP + 6, GAP + 9]) for (const [x, y] of [[cx + off, cy - off - bh + 1], [cx - off - w + 1, cy - off - bh + 1], [cx + off, cy + off], [cx - off - w + 1, cy + off], [cx + off, cy - rd(bh / 2)], [cx - off - w + 1, cy - rd(bh / 2)], [cx - rd(w / 2), cy - off - bh + 1], [cx - rd(w / 2), cy + off]]) {
            const r = [x, y, x + w - 1, y + bh - 1];
            if (!free(r, 5) || mine.some(g => segHitsRect(g[0], g[1], grow(r, GAP + 1)))) continue;
            const far = rest.reduce((m, g) => Math.min(m, gap(r, g)), 24);
            const near = mine.reduce((m, g) => Math.min(m, gap(r, g)), 99);            // 離自己的線一定要比離別的近得多
            if (far < Math.max(10, near * ratio)) continue;
            const end = Math.min(j, mine.length - 1 - j) / mine.length;                     // 靠近線的兩端比較好找
            const room = Math.min(12, ...boxes.map(q => Math.max(q[0] - r[2], r[0] - q[2], q[1] - r[3], r[1] - q[3])), ...axes.map(q => Math.max(q[0] - r[2], r[0] - q[2], q[1] - r[3], r[1] - q[3])));
            const score = far + room - 12 * end - 6 * onGrid(r[1], r[3], gt, cfg.y.n, r[2] >= gl && r[0] <= gr) - 2 * onGrid(r[0], r[2], gl, cfg.x.n, r[3] >= gt && r[1] <= gb) - Math.max(0, near - GAP - 3) / 2;
            if (score > bs) { bs = score; best = [x, y]; }
          }
        });
        return best || (ratio > 1.2 ? beside(k, w, 1.2) : null);               // 兩條線很近時放寬
      };
      // 格子上方、下方的空行（避開 y 軸的箭頭與名字）
      const row = w => {
        const ysRow = [], top = gt - EXT - NAME_GAP - bh;                   // top：y 的名字的上緣，再上去是空出來的整行
        for (let n = rows; n > 0; n--) ysRow.push(top - n * (bh + ROW_GAP));
        for (let y = gt - bh - 5; y >= area.y; y -= bh + 5) ysRow.push(y);
        for (let y = gb + 2 * bh + 8; y + bh <= area.y + area.h; y += bh + 5) ysRow.push(y);
        const xsRow = [];                                                   // 只有一條線：靠右，離 y 軸的箭頭遠一點；好幾條：從左邊對齊
        for (let x = Math.max(area.x, gl); x + w <= area.x + area.w; x += 4) xsRow.push(x);
        if (only) { const m = Math.max(gr - w + 1, gl); xsRow.push(m); xsRow.sort((a, b) => Math.abs(a - m) - Math.abs(b - m)); }
        if (only) for (const y of ysRow) for (const x of xsRow) {               // 先找離軸、線都有 8 點以上，也不會跟 y 的名字連成一行讀的（隔 4 方）
          const r = [x, y, x + w - 1, y + bh - 1];
          const yn = [ax - rd(yNameW / 2) - 24, top - 2, ax + rd(yNameW / 2) + 24, top + bh + 1];
          if (free(r, 5) && !hit(r, yn) && !axes.some(q => hit(grow(r, 8), q)) && !fine.some(g => gap(r, g) < 8)) return [x, y];
        }
        for (const y of ysRow) for (const x of xsRow) if (free([x, y, x + w - 1, y + bh - 1], 5) && !fine.some(g => gap([x, y, x + w - 1, y + bh - 1], g) < 4)) return [x, y];
        for (const y of ysRow) for (let x = area.x; x < gl && x + w <= area.x + area.w; x += 4) if (free([x, y, x + w - 1, y + bh - 1], 5)) return [x, y];
        return null;
      };
      const noMath = [];
      let no = 0;
      for (const { it, k } of wants) {
        const tex = toTex(it.eq), b = tex && brl.math ? brl.math(tex) : null;
        if (!b) { noMath.push(it.eq); continue; }
        const out = only && row(brl.brlWidth(b)), at = out || beside(k, brl.brlWidth(b));
        if (at) { place(eqText(it.eq), b, at[0], at[1], 'eq', true); continue; }
        if (only) { lost.push(it.eq); continue; }
        const mk = `(${no + 1})`, mb = '⠷' + numBraille(Q(no + 1), { kind: 'int' }, { sign: false }) + '⠾', p = beside(k, brl.brlWidth(mb));
        const full = mb + '⠀' + b, r = p && row(brl.brlWidth(full));
        if (!r) { lost.push(it.eq); continue; }
        no++;
        place(mk, mb, p[0], p[1], 'eq', true);
        place(mk + ' ' + eqText(it.eq), full, r[0], r[1], 'eq', true);
      }
      if (no) notes.push('線旁邊放不下的式子寫在格子外面，用 (1)、(2) 對照');
      if (lost.length) notes.push('圖上放不下，沒有標：' + lost.join('、'));
      if (noMath.length) notes.push('轉不出點字，沒有標：' + noMath.join('、'));
    }

    // 物件
    const objs = [];
    const push = (type, p, q, thick, dash, part, level) => objs.push(Object.assign({ type, pts: [p, q], thick, dash, tag: tag(part) }, level ? { level } : {}));
    // 格線：灰色實線（較低），碰到軸就不畫（軸自己畫），點的地方斷開；標籤底下不切，頁面合成時照標籤現在的位置清掉（搬走標籤格線才會補回來）
    if (opts.grid !== false) {
      const gaps = dotBoxes;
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
    return { objs, labels, unit, notes, lost: lost.length, tips: { x: [gr + EXT, ay], y: [ax, gt - EXT] } };
  }

  // 頁面上某個平面的兩個箭頭尖端（搬過也對）
  function locate(objs, id) {
    const xr = objs.find(o => o.tag === `cp:${id}:axis:xr`), yt = objs.find(o => o.tag === `cp:${id}:axis:yt`);
    return xr && yt ? { x: xr.pts[1], y: yt.pts[1] } : null;
  }
  const strip = (arr, id) => arr.filter(o => !(o.tag && o.tag.startsWith(`cp:${id}:`)));
  const planeOf = o => { const m = /^cp:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };

  // ── 插入式子：選類型、填數字 → 標記的一行（0、1 自動省略） ──
  //   fields：[代號, 名稱, 預設]；dom：可以限制 x 的範圍；pick：[代號, 名稱, [[值, 顯示]…]]
  const HK = [['h', 'h（左右移，頂點 x）', '0'], ['k', 'k（上下移，頂點 y）', '0']], SHIFT = [['h', 'h（往右移）', '0'], ['k', 'k（往上移）', '0']], MID = [['h', '中心 x', '0'], ['k', '中心 y', '0']];
  const TEMPLATES = [
    { id: 'line', name: '直線 y=ax+b', dom: true, fields: [['a', 'a（斜率）', '1'], ['b', 'b（y 截距）', '0']] },
    { id: 'vline', name: '直的線 x=c', fields: [['c', 'c', '1']] },
    { id: 'quad', name: '拋物線 y=a(x-h)²+k', dom: true, fields: [['a', 'a（開口）', '1'], ...HK] },
    { id: 'quadg', name: '拋物線 y=ax²+bx+c', dom: true, fields: [['a', 'a', '1'], ['b', 'b', '0'], ['c', 'c', '0']] },
    { id: 'hquad', name: '左右開口的拋物線 (y-k)²=a(x-h)', fields: [['a', 'a（正的向右、負的向左）', '4'], ...HK.map(([i, , d]) => [i, i === 'h' ? 'h（頂點 x）' : 'k（頂點 y）', d])] },
    { id: 'cubic', name: '三次函數 y=ax³+bx²+cx+d', dom: true, fields: [['a', 'a', '1'], ['b', 'b', '0'], ['c', 'c', '0'], ['d', 'd', '0']] },
    { id: 'inv', name: '反比例 y=a/(x-h)+k', dom: true, fields: [['a', 'a', '1'], ...SHIFT] },
    { id: 'abs', name: '絕對值 y=a|x-h|+k', dom: true, fields: [['a', 'a', '1'], ...HK] },
    { id: 'sqrt', name: '根號 y=a√(x-h)+k', dom: true, fields: [['a', 'a', '1'], ...SHIFT] },
    { id: 'exp', name: '指數 y=a·b^(x-h)+k', dom: true, fields: [['a', 'a', '1'], ['b', 'b（底數，可以寫 e）', '2'], ...SHIFT] },
    { id: 'log', name: '對數 y=a·log_b(x-h)+k', dom: true, fields: [['a', 'a', '1'], ['b', 'b（底數，e 會寫成 ln）', '10'], ...SHIFT] },
    { id: 'trig', name: '三角函數 y=a·sin(bx+c)+d', dom: true, pick: ['fn', '函數', [['sin', 'sin'], ['cos', 'cos'], ['tan', 'tan']]], fields: [['a', 'a（振幅）', '1'], ['b', 'b（x 的係數）', '1'], ['c', 'c（可以寫 π/2）', '0'], ['d', 'd（往上移）', '0']] },
    { id: 'circle', name: '圓', fields: [['h', '圓心 x', '0'], ['k', '圓心 y', '0'], ['r', '半徑', '3']] },
    { id: 'ellipse', name: '橢圓', fields: [...MID, ['a', '中心到左右端的距離', '3'], ['b', '中心到上下端的距離', '2']] },
    { id: 'hyper', name: '雙曲線', pick: ['fn', '開口', [['h', '左右'], ['v', '上下']]], fields: [...MID, ['a', 'a（中心到頂點的距離）', '3'], ['b', 'b', '2']] },
  ];
  // v = { 代號: 文字, fn, lo, hi, loIn, hiIn（範圍的端點有沒有等號，沒給當有）, dash, eq（標式子） } → { text } 或 { error, field }
  function fromTemplate(id, v = {}) {
    const T = TEMPLATES.find(t => t.id === id), stop = (error, field) => { throw { error, field }; };
    try {
      if (!T) stop('沒有這個類型');
      const S = {}, N = {}, read = (key, src, label) => {
        const s = norm(src).replace(/\s+/g, ''), q = s && parseCoord(s);
        if (!q) stop(s ? `「${label}」看不懂「${String(src).trim()}」，請寫數字（例：-2、1/2、√3、π/2）` : `「${label}」沒有填`, key);
        return [s, val(q)];
      };
      for (const [k, label, dflt] of T.fields) {
        const src = v[k] == null ? dflt : v[k];
        if (k === 'b' && /^(exp|log)$/.test(id) && /^\s*[eｅ]\s*$/i.test(src)) { S[k] = 'e'; N[k] = Math.E; continue; }
        [S[k], N[k]] = read(k, src, label);
      }
      const zero = k => Math.abs(N[k]) < 1e-12, one = k => S[k] === '1', isSum = s => /.[+-]/.test(s), par = s => isSum(s) ? '(' + s + ')' : s;
      const need = (k, ok, msg) => { if (!ok) stop(`「${T.fields.find(f => f[0] === k)[1]}」${msg}`, k); };
      const neg = s => isSum(s) ? '-(' + s + ')' : s[0] === '-' ? '+' + s.slice(1) : '-' + s;                // 減去 s
      const plus = k => zero(k) ? '' : S[k][0] === '-' ? S[k] : '+' + S[k];
      const sh = (x, k) => zero(k) ? x : x + neg(S[k]), sq = (x, k) => zero(k) ? x + '²' : '(' + sh(x, k) + ')²';
      const times = (k, body) => one(k) ? body : S[k] === '-1' ? '-' + body : par(S[k]) + (/^\d/.test(body) ? '*' : '') + body;
      // 好幾項加起來：[[代號, 式子]…]，0 的不寫
      const poly = ts => { let r = ''; for (const [k, body] of ts) if (!zero(k)) { const t = body ? times(k, body) : S[k]; r += r && t[0] !== '-' ? '+' + t : t; } return r || '0'; };
      const square = k => {                                                                                   // 半徑、半軸的平方
        const q = parseNum(S[k]);
        if (q) { const p = mul(q, q); return p.d === 1 ? String(p.n) : p.n + '/' + p.d; }
        const w = N[k] ** 2;
        for (let d = 1; d <= 100; d++) if (Math.abs(w * d - rd(w * d)) < 1e-9) return rd(w * d) + (d > 1 ? '/' + d : '');
        return stop(`「${T.fields.find(f => f[0] === k)[1]}」請寫數字或一個根號（例：√5）`, k);
      };
      const over = (x, k) => { const w = square(k); return w === '1' ? x : /\//.test(w) ? x + '/(' + w + ')' : x + '/' + w; };
      for (const k of ['a', 'b', 'r']) if (/^(circle|ellipse|hyper)$/.test(id) && k in N) need(k, N[k] > 0, '要大於 0');
      if (!/^(line|circle|ellipse|hyper)$/.test(id) && 'a' in N) need('a', !zero('a'), '不能是 0');
      if (/^(exp|log)$/.test(id)) need('b', N.b > 0 && Math.abs(N.b - 1) > 1e-12, '要大於 0、不能是 1');
      if (id === 'trig') need('b', !zero('b'), '不能是 0');
      const fn = T.pick && (T.pick[2].some(p => p[0] === v.fn) ? v.fn : T.pick[2][0][0]);
      const base = () => /^(\d+(\.\d+)?|e)$/.test(S.b) ? S.b : '(' + S.b + ')';
      let t = {
        line: () => 'y=' + poly([['a', 'x'], ['b', '']]),
        vline: () => 'x=' + S.c,
        quad: () => 'y=' + times('a', sq('x', 'h')) + plus('k'),
        quadg: () => 'y=' + poly([['a', 'x²'], ['b', 'x'], ['c', '']]),
        hquad: () => sq('y', 'k') + '=' + times('a', zero('h') ? 'x' : '(' + sh('x', 'h') + ')'),
        cubic: () => 'y=' + poly([['a', 'x³'], ['b', 'x²'], ['c', 'x'], ['d', '']]),
        inv: () => 'y=' + par(S.a) + '/' + (zero('h') ? 'x' : '(' + sh('x', 'h') + ')') + plus('k'),
        abs: () => 'y=' + times('a', '|' + sh('x', 'h') + '|') + plus('k'),
        sqrt: () => 'y=' + times('a', '√' + (zero('h') ? 'x' : '(' + sh('x', 'h') + ')')) + plus('k'),
        exp: () => 'y=' + times('a', base() + '^' + (zero('h') ? 'x' : '(' + sh('x', 'h') + ')')) + plus('k'),
        log: () => { const f = S.b === 'e' ? 'ln' : S.b === '10' ? 'log' : 'log_' + base(); return 'y=' + times('a', zero('h') ? f + ' x' : f + '(' + sh('x', 'h') + ')') + plus('k'); },
        trig: () => { const u = times('b', 'x') + plus('c'); return 'y=' + times('a', /^\d*x$/.test(u) ? fn + ' ' + u : fn + '(' + u + ')') + plus('d'); },
        circle: () => sq('x', 'h') + '+' + sq('y', 'k') + '=' + square('r'),
        ellipse: () => over(sq('x', 'h'), 'a') + '+' + over(sq('y', 'k'), 'b') + '=1',
        hyper: () => fn === 'v' ? over(sq('y', 'k'), 'a') + '-' + over(sq('x', 'h'), 'b') + '=1' : over(sq('x', 'h'), 'a') + '-' + over(sq('y', 'k'), 'b') + '=1',
      }[id]();
      if (T.dom) {
        const lo = String(v.lo || '').trim() ? read('lo', v.lo, 'x 從') : null, hi = String(v.hi || '').trim() ? read('hi', v.hi, 'x 到') : null;
        if (lo && hi && lo[1] >= hi[1]) stop('「x 到」要比「x 從」大', 'hi');
        const le = i => i === false ? '<' : '≤', ge = i => i === false ? '>' : '≥';
        if (lo && hi) t += ` (${lo[0]}${le(v.loIn)}x${le(v.hiIn)}${hi[0]})`; else if (lo) t += ` (x${ge(v.loIn)}${lo[0]})`; else if (hi) t += ` (x${le(v.hiIn)}${hi[0]})`;
      }
      t = (v.dash ? '虛線 ' : '') + t + (v.eq ? ' 標式子' : '');
      const r = parseMarks(t);
      if (r.items.length !== 1 || r.bad.length) stop(r.why[0] || `組不出看得懂的式子：${t}`);
      return { text: t };
    } catch (e) { if (e && e.error) return e; throw e; }
  }

  // 標記的一行 → { id, v }（fromTemplate 的類型和值，改內容時填回欄位）；不是這些類型的寫法就 null
  //   先照樣子拆，再用 fromTemplate 組回去比，組回來不是同一個式子就不算
  const sameMark = line => {
    const { items, bad } = parseMarks(line), it = items[0];
    if (items.length !== 1 || bad.length || !it.eq) return null;
    const eq = it.eq.replace(/\^\((\d+)\)/g, '^$1').replace(/_\(([\d.]+)\)/g, '_$1').replace(/(ln|log(?:_[\d.]+)?|sin|cos|tan|√)\((\d*x)\)/g, '$1$2').replace(/\*(?=[a-z(|√])/gi, ''), d = it.dom || {};
    const end = e => e ? [rd(e.v * 1e9), e.closed] : 0;
    return { it, eq, key: JSON.stringify([eq, end(d.lo), end(d.hi), !!it.dash, !!it.showEq]) };
  };
  const TPL_RE = (() => {
    const N = '[\\d./√π又分之]', P = '\\([^()]*\\)', A = `([+-]?(?:${P}|${N}*))`, K = `([+-][\\d./√π又分之+-]*)?`;
    const S = x => `${x}(?:([+-])(${N}+|${P}))?`, G = `(?:x|\\(${S('x')}\\))`, sq = x => `(?:${x}|\\(${S(x)}\\))²`, D = `(?:/(${N}+|${P}))?`;
    const R = s => new RegExp('^' + s + '$'), BASE = `(\\d+(?:\\.\\d+)?|e|${P})`;
    return {
      line: [R(`y=(?:${A}x)?${K}`), R('y=()([^x]+)')], vline: [R('x=([^xy]+)')], quad: [R(`y=${A}${sq('x')}${K}`)], quadg: [R(`y=${A}x²(?:${A}x)?${K}`)], hquad: [R(`${sq('y')}=${A}${G}`)],
      cubic: [R(`y=${A}x\\^3(?:${A}x²)?(?:${A}x)?${K}`)], inv: [R(`y=([+-]?${N}+|${P})/${G}${K}`)], abs: [R(`y=${A}\\|${S('x')}\\|${K}`)], sqrt: [R(`y=${A}√${G}${K}`)],
      exp: [R(`y=([+-]?)${BASE}\\^${G}${K}`), R(`y=([+-]?(?:${P}|${N}+))\\*?${BASE}\\^${G}${K}`)], log: [R(`y=${A}(ln|log)(?:_([\\d.]+|${P}))?${G}${K}`)],
      trig: [R(`y=${A}(sin|cos|tan)${A}x()${K}`), R(`y=${A}(sin|cos|tan)\\(${A}x${K}\\)${K}`)],
      circle: [R(`${sq('x')}\\+${sq('y')}=(.+)`)], ellipse: [R(`${sq('x')}${D}\\+${sq('y')}${D}=1`)], hyper: [R(`${sq('x')}${D}-${sq('y')}${D}=1`), R(`${sq('y')}${D}-${sq('x')}${D}=1`)],
    };
  })();
  function toTemplate(line) {
    const src = sameMark(line);
    if (!src) return null;
    const bare = s => { const m = /^\(([^()]*)\)$/.exec(s || ''); return m ? m[1] : s || ''; };
    const co = s => s == null ? '0' : /^[+-]?$/.test(s) ? (s === '-' ? '-1' : '1') : bare(s.replace(/^\+/, '')), k = s => (s || '0').replace(/^\+/, '');
    const sh = (g, s) => !s ? '0' : g === '+' ? '-' + bare(s) : bare(s);
    const root = s => {                                                      // 平方 → 半徑、半軸
      const q = parseNum(bare(s) || '1'), d = q && Math.sqrt(q.d), n = q && Math.sqrt(q.n);
      return !q || q.n <= 0 || !Number.isInteger(d) ? '' : (Number.isInteger(n) ? n : '√' + q.n) + (d > 1 ? '/' + d : '');
    };
    const read = {
      line: m => ({ a: co(m[1] === '' && m[2] && !/x/.test(src.eq) ? null : m[1]), b: k(m[2]) }), vline: m => ({ c: m[1] }),
      quad: m => ({ a: co(m[1]), h: sh(m[2], m[3]), k: k(m[4]) }), quadg: m => ({ a: co(m[1]), b: co(m[2]), c: k(m[3]) }), hquad: m => ({ k: sh(m[1], m[2]), a: co(m[3]), h: sh(m[4], m[5]) }),
      cubic: m => ({ a: co(m[1]), b: co(m[2]), c: co(m[3]), d: k(m[4]) }), inv: m => ({ a: co(m[1]), h: sh(m[2], m[3]), k: k(m[4]) }), abs: m => ({ a: co(m[1]), h: sh(m[2], m[3]), k: k(m[4]) }), sqrt: m => ({ a: co(m[1]), h: sh(m[2], m[3]), k: k(m[4]) }),
      exp: m => ({ a: co(m[1]), b: bare(m[2]), h: sh(m[3], m[4]), k: k(m[5]) }), log: m => ({ a: co(m[1]), b: m[2] === 'ln' ? 'e' : bare(m[3]) || '10', h: sh(m[4], m[5]), k: k(m[6]) }),
      trig: m => ({ a: co(m[1]), fn: m[2], b: co(m[3]), c: k(m[4]), d: k(m[5]) }), circle: m => ({ h: sh(m[1], m[2]), k: sh(m[3], m[4]), r: root(m[5]) }),
      ellipse: m => ({ h: sh(m[1], m[2]), a: root(m[3]), k: sh(m[4], m[5]), b: root(m[6]) }),
      hyper: (m, i) => i ? { fn: 'v', k: sh(m[1], m[2]), a: root(m[3]), h: sh(m[4], m[5]), b: root(m[6]) } : { fn: 'h', h: sh(m[1], m[2]), a: root(m[3]), k: sh(m[4], m[5]), b: root(m[6]) },
    };
    const { it } = src, more = { lo: '', hi: '', loIn: true, hiIn: true, dash: !!it.dash, eq: !!it.showEq };
    const dm = it.dom && / \((?:([^()<≤>≥]+)[<≤>≥])?x(?:[<≤>≥]([^()<≤>≥]+))?\)/.exec(it.src);
    if (it.dom && !dm) return null;
    if (dm) for (const s of [dm[1], dm[2]]) if (s) {
      const q = val(parseCoord(s)), e = ['lo', 'hi'].find(e => it.dom[e] && !more[e] && Math.abs(it.dom[e].v - q) < 1e-9);
      if (e) { more[e] = s; more[e + 'In'] = it.dom[e].closed; }
    }
    for (const T of TEMPLATES) for (const [i, re] of TPL_RE[T.id].entries()) {
      const m = re.exec(src.eq);
      if (!m) continue;
      const v = { ...read[T.id](m, i), ...more }, back = fromTemplate(T.id, v), same = back.text && sameMark(back.text);
      if (same && same.key === src.key) return { id: T.id, v };
    }
    return null;
  }

  const api = { TEMPLATES, fromTemplate, toTemplate, fnOf, toTex, parseMarks, splitProblems, toLines, autoRange, undefinedNames, answerText, withAuto, crossings, setup, outside, build, locate, strip, planeOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CoordGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

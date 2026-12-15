// 幾何圖形觸圖：輸入點、連線、圖形、記號 → 觸圖製作的物件（pg.objs）與點字標籤
//   坐標只決定形狀（不畫軸），整個圖照比例放到紙放得下的最大
//   一行一項（同一行的點、連線、邊長可以用空格隔開）：
//     點 A(0,0)；連線 A-B-C-A；虛線 A..D；邊長 AB=6；正多邊形 正六邊形 ABCDEF（前兩點有坐標就照那一邊）；
//     三角形 ABC 3,4,5（AB、BC、CA；底邊 BC、A 在上面）；三角形 ABC（沒坐標的點照預設形狀，都有坐標只畫邊）；
//     等腰三角形 ABC（底 BC）、等腰三角形 ABC 5,6（腰,底）、等腰三角形 ABC 底 AB；長方形 ABCD 6,4；平行四邊形 ABCD 6,4,60°；
//     圓 O 3、圓 O A（經過 A）；D 在 BC 上 1:2、D 在 BC 上 BD:DC=1:2、D 在 BC 上 BD=2、D 是 BC 中點；
//     D 是 A 到 BC 的垂足（畫 AD 與直角記號，D 在 BC 外時 BC 延長成虛線）；A 在圓 O 上 60°；直角 ABC、直角 B；角 ABC、角 ABC 60°；等長 AB CD
//     虛線 A-C（同 A..C）；根號 3（同 √3）；60度（同 60°）
//   頂點（任何一條線的端點）不畫點；圓心、孤立的點、邊上沒連線的點畫實心點
//   物件、標籤帶 tag「gd:<id>:<part>」（seg 邊、circle 圓、dot 點、mark 直角／角／等長記號、name 點名、len 邊長、ang 角的字）
// 瀏覽器：window.GeoGen（要先載入 numline-gen.js）；node：module.exports
(function (root) {
  'use strict';
  const NL = typeof module !== 'undefined' && module.exports ? require('./numline-gen.js') : root.NumLineGen;
  const { parseNum, numStyle, numBraille } = NL;

  const LINE_THICK = 2, MARK_THICK = 1, DOT_R = 3;
  const GAP = 2;               // 標籤和線之間至少空幾點
  const RA = 7;                // 直角記號邊長
  const ARC_R = 9;             // 角的弧半徑
  const TICK = 4;              // 等長記號半長
  const rd = Math.round;

  // ── 輸入 ─────────────────────────────────────────────
  const CN = { 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十二: 12 };
  const norm = s => String(s)
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[−－–—]/g, '-').replace(/[／]/g, '/').replace(/[．。]/g, '.').replace(/[＝]/g, '=').replace(/[＋]/g, '+')
    .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[′’']/g, "'").replace(/[：]/g, ':').replace(/[，]/g, ',')
    .replace(/[…⋯]/g, '..').replace(/[　]/g, ' ').replace(/∠/g, '角 ').replace(/[º˚]/g, '°').replace(/(\d) ?度/g, '$1°')
    .replace(/根號 ?/g, '√')
    .replace(/△/g, '三角形 ').replace(/\s+/g, ' ').trim();
  const NAME = String.raw`[A-Z]'?`;
  const namesOf = s => { const m = s.replace(/\s+/g, '').match(new RegExp(NAME, 'g')); return m && m.join('') === s.replace(/\s+/g, '') ? m : null; };
  // 數值：整數、小數、分數、根號（√3、2√3）
  function numVal(s) {
    s = String(s).trim().replace(/°$/, '');
    let m;
    if ((m = /^(-?)(\d+(?:\.\d+)?)?√(\d+(?:\.\d+)?)$/.exec(s))) return (m[1] ? -1 : 1) * (m[2] ? +m[2] : 1) * Math.sqrt(+m[3]);
    const q = parseNum(s);
    return q ? q.n / q.d : undefined;
  }
  // 括號外的空白、頓號隔開
  function splitTokens(s) {
    const out = []; let cur = '', depth = 0;
    for (const ch of s) {
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);
      if (depth === 0 && /[\s、]/.test(ch)) { if (cur) out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  }
  // 連線：括號外的「-」（實線）、「..」（虛線）隔開 → [名字或點, 分隔, 名字或點, …]
  function splitChain(t) {
    const out = []; let cur = '', depth = 0;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);
      if (depth === 0 && ch === '-') { out.push(cur, '-'); cur = ''; continue; }
      if (depth === 0 && ch === '.' && t[i + 1] === '.') { out.push(cur, '..'); cur = ''; i++; continue; }
      cur += ch;
    }
    out.push(cur);
    return out;
  }

  // 一個圖的文字 → { model } 或 { error }
  //   model = { pts: { A: [x, y] }, order, segs: [{ a, b, dash }], circles: [{ c, r }], rights: [[a, b, c]], angles: [{ a, b, c, text }], lens: [{ a, b, text }], equals: [[[a, b], …], …], onPt: Set }
  function parse(text) {
    const lines = String(text).split(/\r?\n|[;；]/).map(norm).filter(Boolean);
    const m = { pts: {}, order: [], segs: [], circles: [], rights: [], angles: [], lens: [], equals: [] };
    const errs = [], bad = [];
    const def = (n, p, src) => {
      if (m.pts[n]) { errs.push(`${n} 定義了兩次（${src}）`); return; }
      if (!p.every(Number.isFinite)) { errs.push(`${n} 的位置算不出來（${src}）`); return; }
      m.pts[n] = p; m.order.push(n);
    };
    const pending = [];
    // 第一輪：有坐標的點（寫在哪一行都可以，給後面的圖形用）
    for (const l of lines) for (const t of splitTokens(l)) {
      for (const part of splitChain(t).filter((_, k) => k % 2 === 0)) {
        const mm = new RegExp(`^(${NAME})\\(([^,()]+),([^,()]+)\\)$`).exec(part);
        if (mm) {
          const x = numVal(mm[2]), y = numVal(mm[3]);
          if (x === undefined || y === undefined) bad.push(part); else if (!m.pts[mm[1]] || m.pts[mm[1]][0] !== x || m.pts[mm[1]][1] !== y) def(mm[1], [x, y], part);
        }
      }
    }
    const P = n => m.pts[n];
    const need = (names, src) => { const u = names.filter(n => !P(n)); if (u.length) { errs.push(`${u.join('、')} 沒有位置（${src}）`); return false; } return true; };
    const poly = names => { for (let k = 0; k < names.length; k++) m.segs.push({ a: names[k], b: names[(k + 1) % names.length], dash: false }); };
    let eqN = 0;
    const where = (n, a, b) => {     // 新點 n 在 ab 線上的哪裡：BD:DC=1:2、BD=2、BD=2 DC=4（也當邊長標上去）
      return spec => {
        const lab = [];
        let rr, u, v;
        const segOf = t => { const ns = namesOf(t); return ns && ns.length === 2 && ns.includes(n) ? ns.find(x => x !== n) : null; };
        if ((rr = new RegExp(`^(${NAME}${NAME}) ?: ?(${NAME}${NAME}) ?= ?([\\d.]+) ?: ?([\\d.]+)$`).exec(spec))) {
          const e1 = segOf(rr[1]), e2 = segOf(rr[2]);
          if (!e1 || !e2 || e1 === e2 || ![a, b].includes(e1) || ![a, b].includes(e2)) return null;
          [u, v] = e1 === a ? [+rr[3], +rr[4]] : [+rr[4], +rr[3]];
        } else {
          const parts = spec.split(' ').filter(Boolean), got = {};
          for (const t of parts) {
            if (!(rr = new RegExp(`^(${NAME}${NAME})=(.+)$`).exec(t))) return null;
            const e = segOf(rr[1]), val = numVal(rr[2]);
            if (!e || ![a, b].includes(e) || !(val >= 0) || got[e] !== undefined) return null;
            got[e] = val; lab.push({ seg: namesOf(rr[1]), text: rr[2] });
          }
          if (!parts.length) return null;
          if (got[a] !== undefined && got[b] !== undefined) [u, v] = [got[a], got[b]];
          else {
            const L = Math.hypot(P(b)[0] - P(a)[0], P(b)[1] - P(a)[1]);
            const d = got[a] !== undefined ? got[a] : L - got[b];
            if (!(d >= 0 && d <= L + 1e-9)) return { tooLong: true };
            [u, v] = [d, L - d];
          }
        }
        return { u, v, lab };
      };
    };
    for (let l of lines) {
      let r;
      if ((r = /^虛線 ?(.+)$/.exec(l))) {
        let d = 0, t = '';
        for (const ch of r[1]) { if (ch === '(') d++; if (ch === ')') d = Math.max(0, d - 1); t += d === 0 && ch === '-' ? '..' : ch; }
        l = t;
      }
      // 正多邊形
      if ((r = /^正(\d+|十二|[三四五六七八九十])邊形 ?(.+?)(?: ([\d.√\/]+))?$/.exec(l)) || (r = /^正(三角形|方形) ?(.+?)(?: ([\d.√\/]+))?$/.exec(l))) {
        const n = r[1] === '三角形' ? 3 : r[1] === '方形' ? 4 : CN[r[1]] || +r[1], names = namesOf(r[2]);
        if (!names || names.length !== n || n < 3 || n > 20) { errs.push(`正${r[1]}${/形$/.test(r[1]) ? '' : '邊形'}要寫 ${n} 個點的名字（${l}）`); continue; }
        const side = r[3] ? numVal(r[3]) : 1;
        if (!(side > 0)) { bad.push(l); continue; }
        let p0 = P(names[0]), p1 = P(names[1]);
        if (!p0 && p1) { errs.push(`正多邊形要先有第一點 ${names[0]} 的位置（${l}）`); continue; }
        if (!p0) { p0 = [0, 0]; def(names[0], p0, l); }
        if (!p1) { p1 = [p0[0] + side, p0[1]]; def(names[1], p1, l); }
        let prev = p1, ex = p1[0] - p0[0], ey = p1[1] - p0[1];
        const a = 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a);
        for (let k = 2; k < n; k++) {
          [ex, ey] = [ex * c - ey * s, ex * s + ey * c];
          const p = [prev[0] + ex, prev[1] + ey];
          if (P(names[k])) { if (Math.hypot(P(names[k])[0] - p[0], P(names[k])[1] - p[1]) > 1e-6) errs.push(`${names[k]} 已經有位置，跟正多邊形對不上（${l}）`); }
          else def(names[k], p, l);
          prev = p;
        }
        poly(names); continue;
      }
      // 等腰三角形：頂點在上、底邊水平（底預設是第一點對面的邊）
      if ((r = /^等腰三角形 ?([A-Z'\s]+?)(?: 底 ?([A-Z'\s]+?))?(?: ([\d.√\/,\s]+))?$/.exec(l))) {
        const names = namesOf(r[1]), base = r[2] ? namesOf(r[2]) : names && names.slice(1);
        if (!names || names.length !== 3) { errs.push(`等腰三角形要寫 3 個點的名字（${l}）`); continue; }
        if (!base || base.length !== 2 || !base.every(x => names.includes(x)) || base[0] === base[1]) { errs.push(`底要寫三角形的一邊，例：底 BC（${l}）`); continue; }
        const nums = r[3] ? r[3].split(/[,\s]+/).filter(Boolean).map(numVal) : [5, 6];
        if (nums.length !== 2 || nums.some(v => !(v > 0))) { errs.push(`等腰三角形後面寫 腰,底 兩個長度，例：等腰三角形 ABC 5,6（${l}）`); continue; }
        const [leg, bot] = nums, apex = names.find(x => !base.includes(x));
        if (leg * 2 <= bot) { errs.push(`腰 ${leg} 太短，圍不成三角形（${l}）`); continue; }
        if (names.some(x => P(x))) { errs.push(`等腰三角形的點不要先給坐標（${l}）`); continue; }
        def(base[0], [0, 0], l); def(base[1], [bot, 0], l); def(apex, [bot / 2, Math.sqrt(leg * leg - bot * bot / 4)], l);
        poly(names); continue;
      }
      // 三角形、長方形、平行四邊形、多邊形
      if ((r = /^(三角形|長方形|矩形|平行四邊形|四邊形|五邊形|六邊形|多邊形) ?([A-Z'\s]+?)(?: ([\d.√\/,°\s]+))?$/.exec(l))) {
        const kind = r[1], names = namesOf(r[2]), nums = r[3] ? r[3].split(/[,\s]+/).filter(Boolean).map(numVal) : [];
        const want = { 三角形: 3, 長方形: 4, 矩形: 4, 平行四邊形: 4, 四邊形: 4, 五邊形: 5, 六邊形: 6 }[kind];
        if (!names || (want && names.length !== want) || names.length < 3) { errs.push(`${kind}的點數不對（${l}）`); continue; }
        if (nums.some(v => !(v > 0))) { bad.push(l); continue; }
        if (nums.length) {
          const [A, B, C, D] = names;
          if (kind === '三角形' && nums.length === 3) {
            const [c, a, b] = nums;      // AB、BC、CA
            if (a + b <= c || a + c <= b || b + c <= a) { errs.push(`三邊長 ${nums.join('、')} 不能圍成三角形（${l}）`); continue; }
            // 底邊 BC（B 左、C 右），A 在上面；只有 A、B 先有位置時照 AB 那一邊，C 在 A→B 的左手邊
            const [p, q, o, pq, po, qo] = P(A) && P(B) && !P(C) ? [A, B, C, c, b, a] : [B, C, A, a, c, b];
            if (P(o)) { errs.push(`三角形給邊長時，${o} 不要先給坐標（${l}）`); continue; }
            if (!P(p)) def(p, [0, 0], l);
            if (!P(q)) def(q, [P(p)[0] + pq, P(p)[1]], l);
            const pa = P(p), pb = P(q), L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), ux = (pb[0] - pa[0]) / L, uy = (pb[1] - pa[1]) / L;
            const t = (po * po - qo * qo + L * L) / (2 * L), h = Math.sqrt(Math.max(0, po * po - t * t));
            def(o, [pa[0] + ux * t - uy * h, pa[1] + uy * t + ux * h], l);
          } else if ((kind === '長方形' || kind === '矩形') && nums.length === 2) {
            const [w, h] = nums;
            if (!P(A)) def(A, [0, 0], l);
            const pa = P(A);
            def(B, [pa[0] + w, pa[1]], l); def(C, [pa[0] + w, pa[1] + h], l); def(D, [pa[0], pa[1] + h], l);
          } else if (kind === '平行四邊形' && nums.length === 3) {
            const [a, b, deg] = nums, t = deg * Math.PI / 180;
            if (!(deg > 0 && deg < 180)) { errs.push(`平行四邊形的角要在 0°～180° 之間（${l}）`); continue; }
            if (!P(A)) def(A, [0, 0], l);
            const pa = P(A);
            def(B, [pa[0] + a, pa[1]], l); def(D, [pa[0] + b * Math.cos(t), pa[1] + b * Math.sin(t)], l); def(C, [pa[0] + a + b * Math.cos(t), pa[1] + b * Math.sin(t)], l);
          } else { errs.push(`${kind}後面的數字個數不對（三角形 3 個邊長、長方形 長,寬、平行四邊形 邊,邊,角）（${l}）`); continue; }
        } else if (kind === '三角形' && !names.every(P)) {
          // 沒給邊長：沒位置的點照預設形狀（B(0,0)、C(6,0)、A(2,4)），有位置的不動
          const [A, B, C] = names;
          if (names.some(P)) { errs.push(`${names.filter(x => !P(x)).join('、')} 沒有位置（${l}）`); continue; }
          def(B, [0, 0], l); def(C, [6, 0], l); def(A, [2, 4], l);
        } else if (!need(names, l)) continue;
        poly(names); continue;
      }
      // 圓
      if ((r = new RegExp(`^圓 ?(${NAME}) ?(?:半徑 ?)?(?:經過 ?)?(.*)$`).exec(l))) {
        const c = r[1], rest = r[2].trim();
        if (!P(c) && m.circles.length) { errs.push(`圓 ${c} 的圓心沒有位置：第二個圓起要先給圓心坐標，例：${c}(5,0)（${l}）`); continue; }
        if (!P(c)) def(c, [0, 0], l);
        let rad;
        if (new RegExp(`^${NAME}$`).test(rest)) { if (!need([rest], l)) continue; rad = Math.hypot(P(rest)[0] - P(c)[0], P(rest)[1] - P(c)[1]); }
        else rad = numVal(rest);
        if (!(rad > 0)) { errs.push(`圓要寫半徑或經過的點（例：圓 O 3、圓 O A）（${l}）`); continue; }
        m.circles.push({ c, r: rad }); continue;
      }
      // 在圓上
      if ((r = new RegExp(`^(${NAME}) ?在 ?圓 ?(${NAME}) ?上 ?(-?[\\d.]+)°?$`).exec(l))) {
        const circ = m.circles.find(x => x.c === r[2]);
        if (!circ) { errs.push(`前面沒有圓 ${r[2]}（${l}）`); continue; }
        const t = +r[3] * Math.PI / 180, o = P(r[2]);
        def(r[1], [o[0] + circ.r * Math.cos(t), o[1] + circ.r * Math.sin(t)], l); continue;
      }
      // 垂足：D 是 A 到 BC 的垂足
      if ((r = new RegExp(`^(${NAME}) ?(?:是|為) ?(${NAME}) ?到 ?(?:直線 ?)?(${NAME}) ?(${NAME}) ?的?垂足$`).exec(l))) {
        const [, d, a, b, c] = r;
        if (!need([a, b, c], l)) continue;
        const pa = P(a), pb = P(b), pc = P(c), vx = pc[0] - pb[0], vy = pc[1] - pb[1], L2 = vx * vx + vy * vy;
        const t = ((pa[0] - pb[0]) * vx + (pa[1] - pb[1]) * vy) / L2, pd = [pb[0] + vx * t, pb[1] + vy * t];
        if (Math.hypot(pa[0] - pd[0], pa[1] - pd[1]) < 1e-9) { errs.push(`${a} 在 ${b}${c} 上，沒有垂足（${l}）`); continue; }
        if (P(d)) { if (Math.hypot(P(d)[0] - pd[0], P(d)[1] - pd[1]) > 1e-6) { errs.push(`${d} 已經有位置，不是垂足（${l}）`); continue; } }
        else if (Math.abs(t) < 1e-9 || Math.abs(t - 1) < 1e-9) { const v = Math.abs(t) < 1e-9 ? b : c; errs.push(`${a} 到 ${b}${c} 的垂足就是 ${v}，不用另外取點（標直角寫：直角 ${a}${v}${v === b ? c : b}）（${l}）`); continue; }
        else def(d, pd, l);
        m.segs.push({ a, b: d, dash: false, src: l });
        if (t < -1e-9) m.segs.push({ a: b, b: d, dash: true, src: l });            // 在 BC 外：延長線畫虛線
        else if (t > 1 + 1e-9) m.segs.push({ a: c, b: d, dash: true, src: l });
        const other = Math.abs(t) > 1e-9 ? b : c;                                 // 直角記號的另一邊（D 剛好是 B 時用 C）
        m.rights.push([a, d, other]); continue;
      }
      // 在線段上、中點
      if ((r = new RegExp(`^(${NAME}) ?在 ?(${NAME}) ?(${NAME}) ?上 ?(.+)$`).exec(l)) && !/^(中點|[\d.]+ ?: ?[\d.]+)$/.test(r[4])) {
        if (!need([r[2], r[3]], l)) continue;
        const w = where(r[1], r[2], r[3])(r[4]);
        if (!w) { errs.push(`${r[1]} 在 ${r[2]}${r[3]} 上的寫法：1:2、${r[2]}${r[1]}:${r[1]}${r[3]}=1:2、${r[2]}${r[1]}=2（${l}）`); continue; }
        if (w.tooLong) { errs.push(`${r[1]} 超出 ${r[2]}${r[3]}：長度比 ${r[2]}${r[3]} 還長（${l}）`); continue; }
        const a = P(r[2]), b = P(r[3]), t = w.u / (w.u + w.v);
        if (!(w.u + w.v > 0)) { bad.push(l); continue; }
        def(r[1], [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], l);
        for (const x of w.lab) m.lens.push({ a: x.seg[0], b: x.seg[1], text: x.text, src: l });
        continue;
      }
      if ((r = new RegExp(`^(${NAME}) ?在 ?(${NAME}) ?(${NAME}) ?上? ?(中點|([\\d.]+) ?: ?([\\d.]+))?$`).exec(l))
        || (r = new RegExp(`^(${NAME}) ?(?:是|為) ?(${NAME}) ?(${NAME}) ?的?中點$`).exec(l))) {
        if (!need([r[2], r[3]], l)) continue;
        const u = r[5] ? +r[5] : 1, v = r[6] ? +r[6] : 1;
        if (!(u >= 0 && v >= 0 && u + v > 0)) { bad.push(l); continue; }
        const a = P(r[2]), b = P(r[3]), t = u / (u + v);
        def(r[1], [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], l); continue;
      }
      // 直角、角、等長：點都定好了才看，先記下來
      if (/^(直角|角|等長)/.test(l)) { pending.push(l); continue; }
      // 點、連線、邊長
      for (const t of splitTokens(l)) {
        if ((r = new RegExp(`^(${NAME})(${NAME})=(.+)$`).exec(t))) { m.lens.push({ a: r[1], b: r[2], text: r[3], src: t }); continue; }
        const parts = splitChain(t);
        if (parts.length >= 3) {
          const names = [];
          for (let k = 0; k < parts.length; k += 2) {
            const mm = new RegExp(`^(${NAME})(?:\\([^()]*\\))?$`).exec(parts[k]);
            if (!mm) { names.length = 0; break; }
            names.push(mm[1]);
          }
          if (!names.length) { bad.push(t); continue; }
          for (let k = 0; k + 1 < names.length; k++) m.segs.push({ a: names[k], b: names[k + 1], dash: parts[2 * k + 1] === '..', src: t });
          continue;
        }
        if (new RegExp(`^(${NAME})\\([^,()]+,[^,()]+\\)$`).test(t)) continue;   // 第一輪處理過了
        bad.push(t);
      }
    }
    for (const l of pending) {
      let r;
      if ((r = /^直角 ?(.+)$/.exec(l))) {
        const ns = namesOf(r[1]);
        if (ns && ns.length === 3) { if (need(ns, l)) m.rights.push(ns); continue; }
        if (ns && ns.length === 1) {
          const b = ns[0], nb = neighbors(m, b);
          if (nb.length !== 2) { errs.push(`${b} 連了 ${nb.length} 條線，請寫三個點（例：直角 ${nb.length >= 2 ? nb[0] + b + nb[1] : 'A' + b + 'C'}）（${l}）`); continue; }
          m.rights.push([nb[0], b, nb[1]]); continue;
        }
      } else if ((r = new RegExp(`^角 ?(${NAME}) ?(${NAME}) ?(${NAME}) ?(.*)$`).exec(l))) {
        if (need([r[1], r[2], r[3]], l)) m.angles.push({ a: r[1], b: r[2], c: r[3], text: r[4].trim() });
        continue;
      } else if ((r = /^等長 ?(.+)$/.exec(l))) {
        const pairs = r[1].split(/[\s=、,]+/).filter(Boolean).map(s => namesOf(s));
        if (pairs.length >= 2 && pairs.every(p => p && p.length === 2)) {
          if (need([...new Set(pairs.flat())], l)) m.equals.push(pairs);
          eqN++; continue;
        }
      }
      bad.push(l);
    }
    for (const s of m.segs) if (!P(s.a) || !P(s.b)) { const u = [s.a, s.b].filter(n => !P(n)); errs.push(`${u.join('、')} 沒有位置（${s.src || s.a + '-' + s.b}）`); }
    for (const s of m.lens) need([s.a, s.b], s.src);
    if (bad.length) return { error: `看不懂：${[...new Set(bad)].join('、')}` };
    if (errs.length) return { error: [...new Set(errs)].join('；') };
    if (!m.order.length) return { error: '沒有點（例：A(0,0) B(4,0) C(1,3) A-B-C-A）' };
    const uniq = (arr, key) => { const sn = new Set(); return arr.filter(x => { const k = key(x); if (sn.has(k)) return false; sn.add(k); return true; }); };
    const dirK = (v, w) => { const a = Math.atan2(P(w)[1] - P(v)[1], P(w)[0] - P(v)[0]); return Math.round(((a % Math.PI) + Math.PI) % Math.PI * 1000) % 3142; };
    m.rights = uniq(m.rights, x => !x.every(P) ? x.join('') : x[1] + '|' + [dirK(x[1], x[0]), dirK(x[1], x[2])].sort((p, q) => p - q).join(','));   // 同一個頂點、同兩條線只畫一次
    m.lens = uniq(m.lens, x => [x.a, x.b].sort().join('|'));
    // 同一條邊只畫一次（實線優先）
    const seen = new Map();
    for (const s of m.segs) {
      if (s.a === s.b) continue;
      const k = [s.a, s.b].sort().join('|');
      if (!seen.has(k) || (seen.get(k).dash && !s.dash)) seen.set(k, s);
    }
    m.segs = [...seen.values()];
    return { model: m };
  }
  function neighbors(m, n) {
    const out = [];
    for (const s of m.segs) { if (s.a === n && !out.includes(s.b)) out.push(s.b); if (s.b === n && !out.includes(s.a)) out.push(s.a); }
    return out;
  }

  // 邊長、角的字 → 點字：數字、分數、根號照 Nemeth（numline-gen），其他交給 brl.toBraille
  function textBraille(t, brl) {
    const s = norm(t);
    let m;
    if ((m = /^(\d+(?:\.\d+)?)?√(\d+)$/.exec(s))) {
      const coef = m[1] ? numBraille(parseNum(m[1]), numStyle(m[1])) : '';
      return coef + '⠜' + numBraille(parseNum(m[2]), numStyle(m[2]), { sign: false }) + '⠻';
    }
    if ((m = /^(\d+(?:\.\d+)?|\d+\/\d+)$/.exec(s))) return numBraille(parseNum(s), numStyle(s));
    if ((m = /^(\d+(?:\.\d+)?|\d+\/\d+)°$/.exec(s))) return numBraille(parseNum(m[1]), numStyle(m[1])) + '⠘⠨⠡';
    return brl.toBraille(s);
  }

  // ── 小工具 ───────────────────────────────────────────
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
    return ok && t1 >= t0;
  }
  const hit = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  const grow = (r, g) => [r[0] - g, r[1] - g, r[2] + g, r[3] + g];
  const unit = (x, y) => { const L = Math.hypot(x, y) || 1; return [x / L, y / L]; };

  // ── 畫 ───────────────────────────────────────────────
  // opts = { id, area:{x,y,w,h}, model, dx?, dy? }；brl = { toBraille, brlWidth, height }
  //   回傳 { objs, labels, box:[x0,y0,x1,y1]（圖形本身的範圍，改內容時照原位置用） } 或 { error }
  function build(opts, brl) {
    const { id, model: m, area } = opts, tag = p => `gd:${id}:${p}`;
    const bh = brl.height;
    // 範圍（坐標單位）
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const ext = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const n of m.order) ext(...m.pts[n]);
    for (const c of m.circles) { const [cx, cy] = m.pts[c.c]; ext(cx - c.r, cy - c.r); ext(cx + c.r, cy + c.r); }
    const bw = x1 - x0, bhh = y1 - y0;
    if (bw < 1e-9 && bhh < 1e-9) return { error: '點都在同一個位置，畫不出來' };
    const nameW = Math.max(brl.brlWidth(brl.toBraille('A')), ...m.order.map(n => brl.brlWidth(brl.toBraille(n))));
    const extra = [...m.lens.map(s => s.text), ...m.angles.map(a => a.text)].filter(Boolean).map(t => brl.brlWidth(textBraille(t, brl)));
    const MX = Math.max(nameW, ...extra, 0) + DOT_R + 2 * GAP + 2, MY = bh + DOT_R + 2 * GAP + 2;
    const sx = bw > 1e-9 ? (area.w - 2 * MX) / bw : Infinity, sy = bhh > 1e-9 ? (area.h - 2 * MY) / bhh : Infinity;
    const s = Math.min(sx, sy);
    if (!(s > 0) || !Number.isFinite(s)) return { error: '紙張太小，放不下這個圖' };
    const dx = rd(opts.dx || 0), dy = rd(opts.dy || 0);
    const ox = area.x + area.w / 2 - (x0 + x1) / 2 * s + dx, oy = area.y + area.h / 2 + (y0 + y1) / 2 * s + dy;
    const px = n => { const [x, y] = m.pts[n]; return [rd(ox + x * s), rd(oy - y * s)]; };
    const PX = {}; for (const n of m.order) PX[n] = px(n);
    const small = Object.values(PX).some(([a, b], i, arr) => arr.some(([c, d], j) => j > i && Math.hypot(a - c, b - d) < 4));
    if (small) return { error: '有兩個點太近了（不到 4 點），請把圖畫大一點或點分開一點' };

    const objs = [], labels = [], boxes = [];
    const push = (o, part) => objs.push(Object.assign({ dash: false }, o, { tag: tag(part) }));
    // 線段與圓（之後標籤要避開；圓切成小線段）
    const segPx = m.segs.map(t => [PX[t.a], PX[t.b]]);
    const circPx = m.circles.map(c => ({ c: PX[c.c], r: c.r * s }));
    const lines = segPx.slice();
    for (const { c, r } of circPx) { const N = 48; for (let k = 0; k < N; k++) { const a = 2 * Math.PI * k / N, b = 2 * Math.PI * (k + 1) / N; lines.push([[c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)], [c[0] + r * Math.cos(b), c[1] + r * Math.sin(b)]]); } }
    m.segs.forEach((t, k) => push({ type: 'line', pts: segPx[k].map(p => p.slice()), thick: LINE_THICK, dash: !!t.dash }, 'seg'));
    for (const { c, r } of circPx) { const R = rd(r); push({ type: 'ellipse', pts: [[c[0] - R, c[1] - R], [c[0] + R, c[1] + R]], thick: LINE_THICK }, 'circle'); }

    // 點：頂點（任何一條線的端點，含邊上連出線的點）不畫；其他（圓心、孤立的點、邊上沒連線的點）畫實心點
    const ends = new Set(m.segs.flatMap(t => [t.a, t.b]));
    const dotted = new Set(m.order.filter(n => !ends.has(n)));
    const dotBoxes = [];
    for (const n of dotted) {
      const [x, y] = PX[n];
      push({ type: 'ellipse', pts: [[x - DOT_R, y - DOT_R], [x + DOT_R, y + DOT_R]], thick: 1, fill: 7 }, 'dot');
      dotBoxes.push([x - DOT_R - 1, y - DOT_R - 1, x + DOT_R + 1, y + DOT_R + 1]);
    }

    // 記號
    const marks = [];      // 記號的線（標籤也要避開）
    const pen = (pts, part = 'mark') => { const q = pts.map(p => [rd(p[0]), rd(p[1])]); push({ type: 'pen', pts: q, thick: MARK_THICK }, part); for (let k = 0; k + 1 < q.length; k++) marks.push([q[k], q[k + 1]]); };
    const lenPx = (a, b) => Math.hypot(PX[a][0] - PX[b][0], PX[a][1] - PX[b][1]);
    for (const [a, b, c] of m.rights) {
      const B = PX[b], u = unit(PX[a][0] - B[0], PX[a][1] - B[1]), v = unit(PX[c][0] - B[0], PX[c][1] - B[1]);
      const k = Math.min(RA, 0.3 * lenPx(a, b), 0.3 * lenPx(c, b));
      pen([[B[0] + u[0] * k, B[1] + u[1] * k], [B[0] + (u[0] + v[0]) * k, B[1] + (u[1] + v[1]) * k], [B[0] + v[0] * k, B[1] + v[1] * k]]);
    }
    const angInfo = [];
    for (const g of m.angles) {
      const B = PX[g.b];
      let t1 = Math.atan2(PX[g.a][1] - B[1], PX[g.a][0] - B[0]), t2 = Math.atan2(PX[g.c][1] - B[1], PX[g.c][0] - B[0]);
      let d = t2 - t1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;   // 走小的那一邊
      const R = Math.max(5, Math.min(ARC_R, 0.4 * lenPx(g.a, g.b), 0.4 * lenPx(g.c, g.b)));
      const N = Math.max(4, Math.ceil(Math.abs(d) * R / 2)), pts = [];
      for (let k = 0; k <= N; k++) { const t = t1 + d * k / N; pts.push([B[0] + R * Math.cos(t), B[1] + R * Math.sin(t)]); }
      pen(pts);
      angInfo.push({ g, B, mid: t1 + d / 2, R });
    }
    m.equals.forEach((pairs, gi) => {
      const n = gi + 1;
      for (const [a, b] of pairs) {
        const A = PX[a], B = PX[b], u = unit(B[0] - A[0], B[1] - A[1]), nrm = [-u[1], u[0]], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        for (let k = 0; k < n; k++) {
          const off = (k - (n - 1) / 2) * 3, c = [M[0] + u[0] * off, M[1] + u[1] * off];
          pen([[c[0] - nrm[0] * TICK, c[1] - nrm[1] * TICK], [c[0] + nrm[0] * TICK, c[1] + nrm[1] * TICK]]);
        }
      }
    });

    // 標籤：先放點名，再放邊長、角的字；撞到線、圓、記號、點、別的標籤就換位置
    const allLines = () => lines.concat(marks);
    const okBox = r => {
      const g = grow(r, 1);
      return r[0] >= area.x && r[1] >= area.y && r[2] < area.x + area.w && r[3] < area.y + area.h
        && !boxes.some(q => hit(g, q)) && !dotBoxes.some(q => hit(g, q))
        && !allLines().some(([p, q]) => inRect(p, q, grow(r, GAP)));
    };
    const boxAt = (cx, cy, w) => { const x = rd(cx - w / 2), y = rd(cy - bh / 2); return [x, y, x + w - 1, y + bh - 1]; };
    const put = (text, b, r, part) => { boxes.push(r); labels.push({ text, brl: b, manual: true, x: r[0], y: r[1], cx: rd((r[0] + r[2] + 1) / 2), cy: rd((r[1] + r[3] + 1) / 2), tag: tag(part) }); };
    // 從某點往某方向（單位向量）放，離點 off；先試最想要的方向，再左右各轉 22.5°…
    const placeAround = (text, b, P0, pref, off, part) => {
      const w = brl.brlWidth(b), base = Math.atan2(pref[1], pref[0]);
      let first = null;
      for (const mul of [1, 1.6, 2.4]) for (let k = 0; k < 16; k++) {
        const t = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8, u = [Math.cos(t), Math.sin(t)];
        const d = off * mul + Math.abs(u[0]) * w / 2 + Math.abs(u[1]) * bh / 2;
        const r = boxAt(P0[0] + u[0] * d, P0[1] + u[1] * d, w);
        if (!first) first = r;
        if (okBox(r)) { put(text, b, r, part); return true; }
      }
      put(text, b, first, part); return false;
    };
    const cen = (() => { const v = Object.values(PX); return [v.reduce((a, p) => a + p[0], 0) / v.length, v.reduce((a, p) => a + p[1], 0) / v.length]; })();
    let crowded = 0;
    for (const n of m.order) {
      const P0 = PX[n];
      // 偏好方向：連出去的線、圓心方向的反方向；都沒有就離開圖的中心
      let vx = 0, vy = 0;
      for (const q of neighbors(m, n)) { const u = unit(PX[q][0] - P0[0], PX[q][1] - P0[1]); vx += u[0]; vy += u[1]; }
      for (const c of m.circles) if (c.c !== n) { const C = PX[c.c], d = Math.hypot(P0[0] - C[0], P0[1] - C[1]); if (Math.abs(d - c.r * s) < 2) { const u = unit(C[0] - P0[0], C[1] - P0[1]); vx += u[0]; vy += u[1]; } }
      let pref = Math.hypot(vx, vy) > 0.2 ? [-vx, -vy] : [P0[0] - cen[0], P0[1] - cen[1]];
      if (Math.hypot(...pref) < 1e-6) pref = [1, -1];
      if (!placeAround(n, brl.toBraille(n), P0, unit(...pref), (dotted.has(n) ? DOT_R : 0) + GAP + 1, 'name')) crowded++;
    }
    for (const L of m.lens) {
      const A = PX[L.a], B = PX[L.b], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], u = unit(B[0] - A[0], B[1] - A[1]);
      let nrm = [-u[1], u[0]];
      if ((M[0] - cen[0]) * nrm[0] + (M[1] - cen[1]) * nrm[1] < 0) nrm = [-nrm[0], -nrm[1]];   // 往圖的外面
      const b = textBraille(L.text, brl), w = brl.brlWidth(b);
      let done = false;
      for (const side of [1, -1]) for (const mul of [1, 1.8]) for (const slide of [0, 0.2, -0.2, 0.35, -0.35]) {
        if (done) break;
        const n2 = [nrm[0] * side, nrm[1] * side], d = (GAP + 2) * mul + Math.abs(n2[0]) * w / 2 + Math.abs(n2[1]) * bh / 2;
        const len = Math.hypot(B[0] - A[0], B[1] - A[1]), c = [M[0] + u[0] * slide * len + n2[0] * d, M[1] + u[1] * slide * len + n2[1] * d];
        const r = boxAt(c[0], c[1], w);
        if (okBox(r)) { put(L.text, b, r, 'len'); done = true; }
      }
      if (!done) { placeAround(L.text, b, M, nrm, GAP + 2, 'len'); crowded++; }
    }
    for (const { g, B, mid, R } of angInfo) {
      if (!g.text) continue;
      // 先沿著角平分線往外找（字留在角的裡面），放不下才繞到別的方向
      const b = textBraille(g.text, brl), w = brl.brlWidth(b), u = [Math.cos(mid), Math.sin(mid)];
      let done = false;
      for (let d = R + GAP + Math.abs(u[0]) * w / 2 + Math.abs(u[1]) * bh / 2; d <= R * 6 + w; d += 2) {
        const r = boxAt(B[0] + u[0] * d, B[1] + u[1] * d, w);
        if (okBox(r)) { put(g.text, b, r, 'ang'); done = true; break; }
      }
      if (!done && !placeAround(g.text, b, B, u, R + GAP, 'ang')) crowded++;
    }
    const xs = Object.values(PX).map(p => p[0]).concat(circPx.flatMap(c => [c.c[0] - c.r, c.c[0] + c.r])), ys = Object.values(PX).map(p => p[1]).concat(circPx.flatMap(c => [c.c[1] - c.r, c.c[1] + c.r]));
    return { objs, labels, crowded, box: [rd(Math.min(...xs)), rd(Math.min(...ys)), rd(Math.max(...xs)), rd(Math.max(...ys))] };
  }

  // 頁面上某個圖（邊、圓、點）現在的範圍（搬過也對）；沒有就 null
  function locate(objs, id) {
    const pre = `gd:${id}:`, own = objs.filter(o => o.tag && o.tag.startsWith(pre) && /:(seg|circle|dot)$/.test(o.tag));
    if (!own.length) return null;
    const xs = [], ys = [];
    for (const o of own) {
      if (o.type === 'ellipse' && /:dot$/.test(o.tag)) { xs.push((o.pts[0][0] + o.pts[1][0]) / 2); ys.push((o.pts[0][1] + o.pts[1][1]) / 2); }
      else for (const p of o.pts) { xs.push(p[0]); ys.push(p[1]); }
    }
    return [rd(Math.min(...xs)), rd(Math.min(...ys)), rd(Math.max(...xs)), rd(Math.max(...ys))];
  }
  const strip = (arr, id) => arr.filter(o => !(o.tag && o.tag.startsWith(`gd:${id}:`)));
  const figOf = o => { const m = /^gd:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };
  // 一個圖的簡短說明（右邊面板用）：點的名字
  const summary = model => model.order.join('、');
  // 好幾個圖：空一行隔開
  const splitFigures = text => String(text).split(/\r?\n\s*\r?\n/).map(s => s.trim()).filter(Boolean);

  const api = { parse, build, locate, strip, figOf, summary, splitFigures, textBraille };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GeoGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

// 圓餅圖觸圖：項目與數值 → 觸圖製作的物件（pg.objs）、點字標籤、填色起點
//   座標單位是點（Tiger 20 dpi，一點 1.27 mm）。從 12 點鐘方向開始、順時針，照資料的順序
//   圓是橢圓物件、分隔線是直線物件；扇形的花紋由觸圖製作用填色（floodFill）填在點陣上：回傳每個扇形的起點 seeds
//   標籤放在扇形裡面（放得下時），放不下就放在圓外、對著那個扇形
//   標籤是名稱一行、百分率（或數值）一行；放不進扇形的放在圓的左右兩側，用細線（lead）連到扇形
//   物件、標籤帶 tag「pc:<id>:<part>」（circle 圓、sep 分隔線、lead 引線、lab 標籤）
// 瀏覽器：window.PieGen；node：module.exports
(function (root) {
  'use strict';

  const CIRCLE_THICK = 2, SEP_THICK = 2, GAP = 2, MAX_ITEMS = 10, MIN_R = 30;
  const PATTERNS = [3, 'dots', 'diag', 'grid', 'none'];   // 相鄰的扇形花紋不同

  const rd = Math.round;
  const normNum = s => String(s).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[．]/g, '.').replace(/[％]/g, '%');
  // 一行一個項目：「喜歡 12」「喜歡：40%」→ { items, bad }
  function parseData(text) {
    const items = [], bad = [];
    for (const raw of String(text).split(/\r?\n/)) {
      const line = normNum(raw).trim();
      if (!line) continue;
      const m = /^(.*?)[\s:：,，、=＝]*(\d+(?:\.\d+)?)\s*%?$/.exec(line);
      const name = m ? m[1].trim() : '';
      if (!m || !name) { bad.push(raw.trim()); continue; }
      items.push({ name, v: +m[2] });
    }
    return { items, bad };
  }
  function check(items) {
    if (!items.length) return '還沒有資料（一行一個項目，例：喜歡 12）';
    if (items.length > MAX_ITEMS) return `項目太多了（最多 ${MAX_ITEMS} 個）`;
    if (items.some(it => it.v <= 0)) return '每個項目的數值都要大於 0';
    return '';
  }
  // 百分率：整數，加起來剛好 100（最大餘數法）
  function percents(items) {
    const sum = items.reduce((a, it) => a + it.v, 0), raw = items.map(it => it.v / sum * 100);
    const out = raw.map(Math.floor);
    let left = 100 - out.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }
  // 標籤文字：show = 'name' | 'pct'（名稱＋百分率）| 'val'（名稱＋數值）| 'none'
  function labelTexts(items, show) {
    const pct = percents(items);
    return items.map((it, i) => show === 'none' ? '' : show === 'pct' ? `${it.name} ${pct[i]}%` : show === 'val' ? `${it.name} ${it.v}` : it.name);
  }
  // 百分率的點字（Nemeth）：數字記號＋下位數字＋百分號 ⠈⠴（觸圖製作的標籤點字轉不出 %）
  const pctBraille = v => '⠼' + [...String(v)].map(c => '⠴⠂⠆⠒⠲⠢⠖⠶⠦⠔'[+c]).join('') + '⠈⠴';
  // 標籤的行：[名稱] 或 [名稱, 百分率／數值]；百分率是 { t, b }（點字自己組）
  function labelLines(items, show) {
    const pct = percents(items);
    return items.map((it, i) => show === 'none' ? [] : show === 'pct' ? [it.name, { t: pct[i] + '%', b: pctBraille(pct[i]) }] : show === 'val' ? [it.name, String(it.v)] : [it.name]);
  }
  // 每個扇形的花紋；最後一個跟第一個相鄰，一樣時換一個
  function patterns(n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(PATTERNS[i % PATTERNS.length]);
    if (n > 2 && out[n - 1] === out[0]) out[n - 1] = PATTERNS.find(p => p !== out[0] && p !== out[n - 2]);
    return out;
  }

  // opts = { id, area:{x,y,w,h}, items, show, fill（true 有花紋）, dx?, dy? }
  //   brl = { toBraille(text), brlWidth(brl), height }
  //   回傳 { objs, labels, seeds:[{x,y,v}], center:[x,y], r } 或 { error }
  function build(opts, brl) {
    const { id, area, items } = opts, tag = p => `pc:${id}:${p}`;
    const err = check(items);
    if (err) return { error: err };
    const bh = brl.height, n = items.length;
    const sum = items.reduce((a, it) => a + it.v, 0);
    // 標籤一到兩行：名稱、（百分率或數值）
    const lines = labelLines(items, opts.show).map(ls => ls.map(l => { const t = typeof l === 'string' ? l : l.t, b = typeof l === 'string' ? brl.toBraille(l) : l.b; return { t, b, w: brl.brlWidth(b) }; }));
    const boxW = lines.map(ls => Math.max(0, ...ls.map(l => l.w))), boxH = lines.map(ls => ls.length ? ls.length * bh + (ls.length - 1) * 2 : 0);
    const cx = rd(area.x + area.w / 2 + (opts.dx || 0)), cy = rd(area.y + area.h / 2 + (opts.dy || 0));
    // 每個扇形的角度（0 = 12 點鐘，順時針，弧度）
    const angs = []; let acc = 0;
    for (const it of items) { const a0 = acc / sum * 2 * Math.PI; acc += it.v; angs.push([a0, acc / sum * 2 * Math.PI]); }
    const P = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    const inWedge = (x, y, R, a0, a1, m) => {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
      if (d > R - m) return false;
      if (n === 1) return true;
      let a = Math.atan2(dx, -dy); if (a < 0) a += 2 * Math.PI;
      if (a < a0 || a > a1) return false;
      // 離兩條分隔線至少 m
      const dist = t => Math.abs(dx * Math.cos(t) + dy * Math.sin(t));
      return dist(a0) >= m && dist(a1) >= m;
    };
    const hit = (a, b) => a[0] <= b[2] + 1 && b[0] <= a[2] + 1 && a[1] <= b[3] + 1 && b[1] <= a[3] + 1;
    const inArea = r => r[0] >= area.x && r[1] >= area.y && r[2] < area.x + area.w && r[3] < area.y + area.h;

    // 半徑從最大開始試，標籤都放得下為止
    for (let R = Math.floor(Math.min(area.w, area.h) / 2) - 2; R >= MIN_R; R -= 3) {
      const boxes = [], labels = [], leaders = [];
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        if (!lines[i].length) continue;
        const [a0, a1] = angs[i], mid = (a0 + a1) / 2, w = boxW[i], h = boxH[i];
        // 裡面：從 0.55R 往外、往內找放得下的位置
        let at = null;
        for (const f of [0.55, 0.62, 0.48, 0.7, 0.4]) {
          const [px, py] = P(R * f, mid), x = rd(px - w / 2), y = rd(py - h / 2), r = [x, y, x + w - 1, y + h - 1];
          if ([[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]].every(([qx, qy]) => inWedge(qx, qy, R, a0, a1, GAP + 1)) && !boxes.some(b => hit(r, b))) { at = r; break; }
        }
        // 外面：圓的左右兩側（右半邊的放右邊、左半邊的放左邊），用一條細線連到扇形；撞到就上下挪
        if (!at) {
          const right = Math.sin(mid) >= 0, [ax, ay] = P(R + CIRCLE_THICK + 1, mid);
          const x = right ? rd(cx + R + CIRCLE_THICK + GAP + 6) : rd(cx - R - CIRCLE_THICK - GAP - 6 - w);
          for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
            const y = rd(Math.max(area.y, Math.min(area.y + area.h - h, ay - h / 2 + k * (h + 3)))), r = [x, y, x + w - 1, y + h - 1];
            if (inArea(r) && !boxes.some(b => hit(r, b))) { at = r; leaders.push([[rd(ax), rd(ay)], [right ? x - 2 : x + w + 1, rd(y + h / 2)]]); break; }
          }
        }
        if (!at) { ok = false; break; }
        boxes.push(at);
        let ly = at[1];
        for (const l of lines[i]) { const x = rd(at[0] + (w - l.w) / 2); labels.push({ text: l.t, brl: l.b, manual: true, cx: rd(x + l.w / 2), cy: rd(ly + bh / 2), x, y: ly, tag: tag('lab') }); ly += bh + 2; }
      }
      if (!ok) continue;
      const objs = [{ type: 'ellipse', pts: [[cx - R, cy - R], [cx + R, cy + R]], thick: CIRCLE_THICK, dash: false, tag: tag('circle') }];
      for (const [p, q] of leaders) if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 3) objs.push({ type: 'line', pts: [p, q], thick: 1, dash: false, tag: tag('lead') });
      if (n > 1) for (const [a0] of angs) { const [x, y] = P(R, a0); objs.push({ type: 'line', pts: [[cx, cy], [rd(x), rd(y)]], thick: SEP_THICK, dash: false, tag: tag('sep') }); }
      // 花紋的起點：扇形裡離線最遠的地方（太窄的扇形不填）
      const seeds = [];
      if (opts.fill) {
        const pat = patterns(n);
        angs.forEach(([a0, a1], i) => {
          if (pat[i] === 'none' || a1 - a0 < 0.2) return;
          for (const f of [0.8, 0.7, 0.9, 0.6]) {
            const [x, y] = P(R * f, (a0 + a1) / 2);
            if (inWedge(x, y, R, a0, a1, 3)) { seeds.push({ x: rd(x), y: rd(y), v: pat[i] }); break; }
          }
        });
      }
      return { objs, labels, seeds, center: [cx, cy], r: R };
    }
    return { error: '標籤放不下（請縮短名稱、減少項目，或改成不標百分率）' };
  }

  // 頁面上某個圓餅圖的圓心、半徑（搬過也對）
  function locate(objs, id) {
    const c = objs.find(o => o.tag === `pc:${id}:circle`);
    if (!c) return null;
    const [[x0, y0], [x1, y1]] = c.pts;
    return { center: [rd((x0 + x1) / 2), rd((y0 + y1) / 2)], r: Math.abs(x1 - x0) / 2 };
  }
  const strip = (arr, id) => arr.filter(o => !(o.tag && o.tag.startsWith(`pc:${id}:`)));
  const chartOf = o => { const m = /^pc:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };

  const api = { parseData, check, percents, labelTexts, labelLines, pctBraille, patterns, build, locate, strip, chartOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PieGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

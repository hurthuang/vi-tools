// 時鐘觸圖：時間 → 觸圖製作的物件（pg.objs）與點字標籤
//   座標單位是點（Tiger 20 dpi，一點 1.27 mm）；角度從 12 點方向順時針
//   樣式（2026-12-11 使用者摸過樣張後定）：數字點字放在圓外；60 格刻度三種長度、粗細（每分鐘、每 5 分鐘、12／3／6／9）；
//   時針粗 4 點、約半徑的 57%；分針粗 2 點、帶箭頭，尖端到最長刻度內側留空隙；中心實心圓點
//   物件帶 tag「clk:<id>:<part>」（face 外圈、tick 刻度、hand 指針、hub 中心），「改時間」靠它找指針、算中心與半徑
// 瀏覽器：window.ClockGen；node：module.exports
(function (root) {
  'use strict';

  const BASE_R = 74;                                   // 樣張的半徑（12×11 吋紙張填滿）；其他大小照比例縮放
  const TICK = { min: 5, five: 10, quarter: 16 };      // 刻度長度（從圓往內，半徑 74 時）
  const TICK_THICK = { min: 1, five: 2, quarter: 3 };
  const HOUR_LEN = 42, HAND_GAP = 5;                   // 時針長度（半徑 74 時）；分針尖端到最長刻度內側的空隙
  const LABEL_GAP = 3;                                 // 數字點字外框離圓線至少幾點
  const LABEL_ROOM = 13;                               // 圓外留給數字的寬度（「12」連數字記號 13 點寬、5 點高）

  const rd = Math.round;
  const at = (cx, cy, deg, r) => { const a = deg * Math.PI / 180; return [rd(cx + r * Math.sin(a)), rd(cy - r * Math.cos(a))]; };

  // ── 時間文字 ─────────────────────────────────────────
  // 「3:00」「3：05」「3點」「3點半」「2點30分」「10.25」；「空白」「-」= 不畫指針。回傳 { h, m } 或 null（空白）；看不懂回傳 undefined
  function parseTime(s) {
    s = String(s).trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\s+/g, '');
    if (!s) return undefined;
    if (/^(空白|無|-|－|—)$/.test(s)) return null;
    let m;
    if ((m = /^(\d{1,2})[:：.．](\d{1,2})$/.exec(s))) return check(+m[1], +m[2]);
    if ((m = /^(\d{1,2})(?:點|时|時)(?:(半)|(\d{1,2})分?|整|鐘)?$/.exec(s))) return check(+m[1], m[2] ? 30 : m[3] ? +m[3] : 0);
    return undefined;
  }
  function check(h, m) {
    if (h === 0) h = 12;
    if (h > 12 && h <= 24) h -= 12;
    if (h < 1 || h > 12 || m < 0 || m > 59) return undefined;
    return { h, m };
  }
  // 多個時間：逗號、頓號、分號、換行或空格隔開。回傳 { list: [{h,m}|null…], bad: [看不懂的字] }
  function parseTimes(text) {
    const list = [], bad = [];
    for (const part of String(text).split(/[,，、;；\n\r\t ]+/)) {
      if (!part.trim()) continue;
      const t = parseTime(part);
      if (t === undefined) bad.push(part.trim()); else list.push(t);
    }
    return { list, bad };
  }
  // 答案的寫法：3 點整、2 點半、10 點 25 分；空白鐘面
  function timeText(t) {
    if (!t) return '空白鐘面';
    return t.m === 0 ? `${t.h}點整` : t.m === 30 ? `${t.h}點半` : `${t.h}點${t.m}分`;
  }

  // ── 幾何 ─────────────────────────────────────────────
  // 放在範圍 area（{x,y,w,h}）裡最大的半徑；scale 0–1 是相對最大的比例
  function fitRadius(area, scale = 1) {
    return Math.max(20, Math.floor((Math.min(area.w, area.h) / 2 - LABEL_ROOM) * scale));
  }
  const dims = R => {
    const k = R / BASE_R, len = v => Math.max(2, rd(v * k));
    const tick = { min: len(TICK.min), five: len(TICK.five), quarter: len(TICK.quarter) };
    return { tick, minHand: R - tick.quarter - HAND_GAP, hourHand: Math.max(6, rd(HOUR_LEN * k)) };
  };

  // 指針與中心軸（時間 null：只有中心軸）
  function hands(id, cx, cy, R, t) {
    const d = dims(R), out = [];
    if (t) {
      const hourDeg = ((t.h % 12) + t.m / 60) * 30, minDeg = t.m * 6;
      out.push({ type: 'line', pts: [[cx, cy], at(cx, cy, hourDeg, d.hourHand)], thick: 4, dash: false, tag: `clk:${id}:hand` });   // 時針：短、粗
      out.push({ type: 'arrow', pts: [[cx, cy], at(cx, cy, minDeg, d.minHand)], thick: 2, dash: false, tag: `clk:${id}:hand` });   // 分針：長、細、箭頭
    }
    out.push({ type: 'ellipse', pts: [[cx - 3, cy - 3], [cx + 3, cy + 3]], thick: 1, dash: false, fill: 7, tag: `clk:${id}:hub` });
    return out;
  }

  // 整個鐘面：opts = { id, cx, cy, R, time, ticks: 60|12, nums: 'all'|'quarter', sign: true|false }
  //   brl = { toBraille(text) → 點字字串（數字用下位、含數字記號）, brlWidth, height }
  function build(opts, brl) {
    const { id, cx, cy, R, time = null, ticks = 60, nums = 'all', sign = true } = opts;
    const d = dims(R), tag = p => `clk:${id}:${p}`;
    const objs = [{ type: 'ellipse', pts: [[cx - R, cy - R], [cx + R, cy + R]], thick: 2, dash: false, tag: tag('face') }];
    for (let m = 0; m < 60; m++) {
      const quarter = m % 15 === 0, five = m % 5 === 0;
      if (ticks !== 60 && !five) continue;
      const kind = quarter ? 'quarter' : five ? 'five' : 'min';
      objs.push({ type: 'line', pts: [at(cx, cy, m * 6, R - 1), at(cx, cy, m * 6, R - d.tick[kind])], thick: TICK_THICK[kind], dash: false, tag: tag('tick') });
    }
    objs.push(...hands(id, cx, cy, R, time));
    const labels = [];
    for (let h = 1; h <= 12; h++) {
      if (nums === 'quarter' && h % 3) continue;
      const text = String(h);
      let b = brl.toBraille(text);
      if (!sign) b = b.replace(/^⠼/, '');
      const bw = brl.brlWidth(b), bh = brl.height, a = h * 30 * Math.PI / 180;
      const dist = R + 1 + LABEL_GAP + Math.abs(Math.sin(a)) * bw / 2 + Math.abs(Math.cos(a)) * bh / 2;
      const lx = cx + dist * Math.sin(a), ly = cy - dist * Math.cos(a);
      labels.push({ text, brl: b, manual: true, cx: rd(lx), cy: rd(ly), x: rd(lx - bw / 2), y: rd(ly - bh / 2), tag: tag('num') });
    }
    return { objs, labels };
  }

  // 頁面上某個時鐘的中心與半徑（從外圈算，搬過、縮放過也對）
  function locate(objs, id) {
    const face = objs.find(o => o.tag === `clk:${id}:face`);
    if (!face) return null;
    const [[x0, y0], [x1, y1]] = face.pts;
    return { cx: rd((x0 + x1) / 2), cy: rd((y0 + y1) / 2), R: rd((Math.abs(x1 - x0) + Math.abs(y1 - y0)) / 4) };
  }
  // 改時間：拿掉這個時鐘的指針與中心軸，照外圈重畫；回傳新的物件陣列（沒有外圈回傳 null）
  function retime(objs, id, t) {
    const loc = locate(objs, id);
    if (!loc) return null;
    const keep = objs.filter(o => o.tag !== `clk:${id}:hand` && o.tag !== `clk:${id}:hub`);
    return keep.concat(hands(id, loc.cx, loc.cy, loc.R, t));
  }
  // 物件屬於哪個時鐘（沒有就 null）
  const clockOf = o => { const m = /^clk:([^:]+):/.exec((o && o.tag) || ''); return m ? m[1] : null; };

  const api = { parseTime, parseTimes, timeText, fitRadius, build, hands, locate, retime, clockOf, BASE_R, LABEL_ROOM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ClockGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

// 文字裡的 HTML 表格（<table border="1"><tr><td>…</td></tr></table>）：
//   vi-tools 辨識套件的試卷輸出、老師手打的點字試卷都用這種寫法（一張表寫在同一行）
// 給文件整理（預覽畫成表格、朗讀逐格念、自動調整不拆表格）與文字轉點字（表格轉成條列文字）用
// 規則跟 vi-tools 辨識套件 app\exam\layout.py 的 table_text 相同，改一邊要一起改
// 規則說明見 docs/notes/vtdoc.md「表格寫成條列文字的規則」（2026-12-21：表名獨立、跨欄只寫一次、作答格、軸名、（空白））
// 對外：window.vitoolsHtmlTable = {
//   RE                          找表格的正規表示式（g）
//   has(text)                   有沒有表格
//   rows(html)                  → [[{ text, span }]]（span：跨幾欄）
//   heads(rows)                 → { hrow, hcol } 自動判斷第一列、第一欄是不是標題
//   toText(rows, axis, opts)    → [行]；axis 'rows' 一列一行（「月均溫：1月 -3.7℃，2月 …」）、'cols' 一欄一行（「1月：月均溫 -3.7℃，降水量 3mm」）
//                                 opts：{ hrow, hcol }（undefined＝自動）
//   replaceAll(text, axis)      → { text, count } 每張表換成條列文字（表格前面同一行的字自己一行）
//   element(html, doc)          → <table> 元素（只取格子文字與 colspan，不直接用原本的 HTML）
// }
(function () {
  'use strict';

  const RE = /<table\b[^>]*>[\s\S]*?<\/table>/gi;

  function rows(html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const t = d.querySelector('table');
    if (!t) return [];
    return [...t.querySelectorAll('tr')].map(tr => [...tr.children].filter(c => /^T[DH]$/.test(c.tagName)).map(c => ({
      text: c.textContent.replace(/\s+/g, ' ').trim(),
      span: Math.max(1, parseInt(c.getAttribute('colspan'), 10) || 1),
      th: c.tagName === 'TH',
    }))).filter(r => r.length);
  }

  // 合併儲存格的字填進它跨的每一格；cont：是左邊那格跨過來的（標題套到每一欄，資料只寫一次）
  function cells(rs) {
    const w = Math.max(...rs.map(r => r.reduce((s, c) => s + c.span, 0)));
    return rs.map(r => {
      const out = [];
      for (const c of r) for (let k = 0; k < c.span; k++) out.push({ t: c.text, cont: k > 0 });
      while (out.length < w) out.push({ t: '', cont: false });
      return out;
    });
  }
  const grid = rs => cells(rs).map(r => r.map(c => c.t));

  // 整列只有一格、跨滿整列（表名、注意事項、資料來源）：抽出來自己一行，表格上方的放前面、其他放後面
  function split(rs) {
    const w = Math.max(...rs.map(r => r.reduce((s, c) => s + c.span, 0)));
    const before = [], after = [], body = [];
    for (const r of rs) {
      if (w > 1 && r.length === 1 && r[0].span === w) { if (r[0].text) (body.length ? after : before).push(r[0].text); }
      else body.push(r);
    }
    return { before, after, body };
  }

  // 數字（可以帶短單位：30元、185mm、25%）
  const NUM = /^[\s$]*[-−－+]?\s*[\d.,，．]+\s*(?:[%％℃°]|[a-zA-Z]{1,3}|[一-鿿]{1,2})?[\s$]*$/;
  const isNum = c => NUM.test(c.replace(/^\s*\\\(\s*|\s*\\\)\s*$/g, ''));   // \(170\) 這種只包一個數字的算式也算
  const PURE = /^[-−－+]?[\d.,，．]+$/;   // 只有數字（0、1、2）：當標題時跟值要隔開
  const isPure = c => PURE.test(c.trim());
  const filled = a => a.filter(c => c.trim());
  const shortLabel = c => c.replace(/\\[()]|\\[a-zA-Z]+|\s/g, '').length <= 12 && !/[。？?！!]/.test(c);   // 算式指令不算字數
  const labels = cs => cs.length > 0 && cs.every(c => !isNum(c));

  // 第一列是標題：第一列大多不是數字；或內容大多是數字、第一欄是名稱（「人數(人)」）。
  //   第一列、第一欄都是數字（作答格 1 2 3…）不當標題
  // 第一欄是標題：第一欄都不是數字，而且內容大多是數字，或第一欄是短標籤（只有兩欄的「名稱｜數值」、選項、日期）
  function heads(rs) {
    rs = split(rs).body;
    const g = rs.length ? grid(rs) : [];
    if (g.length < 2 || g[0].length < 2) return { hrow: false, hcol: false };
    const body = filled(g.slice(1).flatMap(r => r.slice(1)));
    const top = filled(g[0].slice(1));
    const numBody = body.filter(isNum).length >= 0.5 * Math.max(1, body.length);
    const colOf = from => filled(g.slice(from).map(r => r[0]));
    const hrow = top.filter(c => !isNum(c)).length >= 0.5 * Math.max(1, top.length) || (numBody && labels(colOf(1)));
    const fc = colOf(hrow ? 1 : 0);
    const hcol = labels(fc) && (numBody || (fc.every(shortLabel) && (g[0].length === 2 || hrow)));
    return { hrow, hcol };
  }

  // 拆成好幾段的表（1～6 月一段、7～12 月一段，「月分」那列重複）接成一張寬表
  function joinBands(g) {
    const h = g[0][0].t;
    const starts = g.map((r, i) => (r[0].t.trim() && r[0].t === h ? i : -1)).filter(i => i >= 0);
    if (starts.length < 2) return g;
    const bands = starts.map((a, k) => g.slice(a, k + 1 < starts.length ? starts[k + 1] : g.length));
    const n = bands[0].length, labelsOf = b => b.map(r => r[0].t).join('\u0001');
    if (bands.some(b => b.length !== n || labelsOf(b) !== labelsOf(bands[0]))) return g;
    return bands[0].map((r, i) => bands.slice(1).reduce((acc, b) => acc.concat(b[i].slice(1)), r.slice()));
  }

  // 兩層的標題列（「價格」跨兩欄、底下分「中杯」「大杯」，左上角空白）合成一列：「價格 中杯」。
  //   第一列真的有跨欄的格子才合併（不然左上角空白的資料列會被吞掉）
  function collapseHeads(g) {
    if (!g[0].some(c => c.cont)) return g;
    let n = 1;
    while (n < g.length - 1 && !g[n][0].t.trim()) {
      const f = filled(g[n].slice(1).map(c => c.t));
      if (f.filter(isNum).length >= 0.5 * Math.max(1, f.length)) break;
      n++;
    }
    if (n === 1) return g;
    const head = g[0].map((c0, j) => {
      const parts = [];
      for (const r of g.slice(0, n)) { const t = r[j].t.trim(); if (t && !parts.includes(t)) parts.push(t); }
      return { t: parts.join(' '), cont: c0.cont };
    });
    return [head, ...g.slice(n)];
  }

  // 「月均溫（℃）」→ 月均溫、℃；「大杯(1000毫升)」不是單位
  const UNIT = /^(.*?\S)\s*[（(]\s*([^()（）\d]{1,6}?)\s*[)）]\s*$/;
  function splitUnit(h) {
    const m = UNIT.exec(h.trim());
    return m ? [m[1], m[2]] : [h.trim(), ''];
  }
  const BLANK = '（空白）';
  const numLike = l => /\d|\\\(/.test(l) && !isPure(l) && !/[一-鿿]/.test(l.replace(/\\[a-zA-Z]+/g, ''));
  const dots = s => /^[…⋯.．]+$/.test(s.trim());

  // 表格 → 條列文字的幾行。每一格：
  //   標題是字：「標題 值」（值是數字時接上標題或這一列的單位）；標題只有數字（0、1、2；「1月」「第1週」不算）：「0球：2人」，
  //   左上角的軸名「進球數(球)」的單位接在數字標題後面，以欄為軸時軸名放在這一行的開頭（「進球數 0球：人數 2人」）
  //   空格：同一列其他格有字、這一欄有標題時寫「（空白）」；標題空著、這格有字時寫「（空白）：值」（填空題的空格）
  //   資料裡跨欄的格子只寫一次；第一格跨欄（「總票數」跨三欄）當這一列的名稱
  function toText(rs, axis, opts = {}) {
    if (!rs.length) return [];
    const { before, after, body } = split(rs);
    if (!body.length) return before.concat(after);
    const auto = heads(rs);
    let hrow = opts.hrow === undefined ? auto.hrow : opts.hrow;
    let hcol = opts.hcol === undefined ? auto.hcol : opts.hcol;
    let g = cells(body);
    if (hrow) g = collapseHeads(joinBands(g));
    // 資料裡跨欄延伸的格子不再寫一次（標題列照舊套到每一欄）
    g = g.map((r, i) => r.map(c => (c.cont && (i > 0 || !hrow) ? { t: c.t, cont: true, skip: true } : c)));
    const [cornerName, cornerUnit] = hrow && hcol && g[0][0].t.trim() ? splitUnit(g[0][0].t) : ['', ''];
    if (axis === 'cols') {   // 轉置：一欄變成一列，標題列、標題欄互換
      g = g[0].map((_, j) => g.map(r => r[j]));
      [hrow, hcol] = [hcol, hrow];
    }
    const hs = hrow ? g[0].map(c => (c.skip ? '' : c.t.trim())) : g[0].map(() => '');
    // 標題是數字的表（倒入杯數 2、5、7）空著的標題是填空：寫「（空白）」；標題是字的空格多半是上下合併的名稱，不寫
    const pureHeads = hs.slice(hcol ? 1 : 0).some(isPure);
    const pureLabels = hcol && g.slice(hrow ? 1 : 0).some(r => isPure(r[0].t));
    // 名稱大多是不帶中文的數字或算式（區間 \(0 \sim20\)）：前面加軸名「分數 \(0 \sim20\)分」，不然看不出是什麼（「1月」「第1週」本身看得懂）
    const ls = filled((hrow ? g.slice(1) : g).map(r => r[0].t));
    const numLabels = hcol && cornerName && ls.filter(numLike).length >= 0.5 * Math.max(1, ls.length);
    const out = [...before];
    for (const r of (hrow ? g.slice(1) : g)) {
      let label = '', unit = '', from = 0;
      if (hcol) {
        from = 1;
        const l = r[0].skip ? '' : r[0].t.trim();
        if (l && isPure(l) && cornerName) label = `${cornerName} ${l}${cornerUnit}`;
        else if (!l && pureLabels && cornerName) label = `${cornerName} ${BLANK}`;
        else {
          [label, unit] = splitUnit(l);
          if (unit && !r.slice(1).some(c => !c.skip && isNum(c.t.trim()))) [label, unit] = [l, ''];
          if (l && numLabels && numLike(l)) [label, unit] = [`${cornerName} ${l}${cornerUnit}`, ''];
        }
      } else if (r.length > 1 && r[1].skip && r[0].t.trim()) {   // 第一格跨好幾欄：這一列的名稱
        label = r[0].t.trim(); from = 1;
      }
      const vals = r.slice(from);
      if (!label && !vals.some(c => !c.skip && c.t.trim())) continue;
      if (dots(label) && vals.every(c => c.skip || !c.t.trim() || dots(c.t))) { out.push(label); continue; }   // 「……」那一欄
      const parts = [];
      let named = false;   // 這一列第一個數字標題前面帶軸名：「總重：倒入杯數 2：210克，5：330克」
      const axisName = () => (cornerName && !named && !label.startsWith(cornerName + ' ') ? (named = true, cornerName + ' ') : '');
      vals.forEach((c, k) => {
        const j = k + from;
        if (c.skip || (hrow && g[0][j].cont && !c.t.trim())) return;
        const v0 = c.t.trim(), h = hs[j];
        if (!v0 && !h) return;
        const [hn, hu] = h ? splitUnit(h) : ['', ''];
        if (h && dots(h) && dots(v0)) { parts.push(v0); return; }
        if (h && isPure(h)) {   // 數字標題：0球：2人
          parts.push(`${axisName()}${hn}${hu || cornerUnit}：${v0 ? v0 + (unit && isNum(v0) ? unit : '') : BLANK}`);
          return;
        }
        const u = unit || hu, v = v0 ? v0 + (u && isNum(v0) ? u : '') : BLANK;
        if (hn) parts.push(`${hu && !unit && !isNum(v0) ? h : hn} ${v}`);   // 單位接不上（值不是數字）：標題保留單位
        else parts.push(pureHeads ? `${axisName()}${BLANK}：${v}` : v);
      });
      if (!parts.length) {   // 有名稱、整列空著（要學生填的「得票率」）：還是寫出來
        if (label && !(hcol && r[0].cont)) out.push(`${label}：${BLANK}`);   // 跨欄標題延伸出來的那一欄不再寫一次
        continue;
      }
      // 前一項是句子（全形。！？結尾）不再加「，」
      const line = parts.reduce((s, p, k) => (k ? s + (/[。！？]$/.test(s) ? ' ' : '，') + p : p), '');
      out.push(label ? `${label}：${line}` : line);
    }
    return out.concat(after);
  }

  function replaceAll(text, axis) {
    let count = 0;
    const out = text.split('\n').map(line => {
      if (!/<table\b/i.test(line)) return line;
      const pieces = [];
      let last = 0;
      line.replace(RE, (m, at) => {
        const before = line.slice(last, at).trim();
        if (before) pieces.push(before);
        const t = toText(rows(m), axis);
        if (t.length) { pieces.push(...t); count++; } else pieces.push(m);
        last = at + m.length;
        return m;
      });
      const after = line.slice(last).trim();
      if (after) pieces.push(after);
      return pieces.join('\n');
    }).join('\n');
    return { text: out, count };
  }

  function element(html, doc = document) {
    const t = doc.createElement('table');
    t.className = 'html-table';
    const rs = rows(html), h = rs.length ? heads(rs) : {};
    rs.forEach((r, i) => {
      const tr = doc.createElement('tr');
      for (const [j, c] of r.entries()) {
        const th = c.th || (h.hrow && i === 0) || (h.hcol && j === 0);
        const td = doc.createElement(th ? 'th' : 'td');
        if (th) td.scope = i === 0 ? 'col' : 'row';
        if (c.span > 1) td.colSpan = c.span;
        td.textContent = c.text;
        tr.appendChild(td);
      }
      t.appendChild(tr);
    });
    return t;
  }

  window.vitoolsHtmlTable = { RE, has: t => /<table\b[\s\S]*?<\/table>/i.test(t), rows, heads, toText, replaceAll, element };
})();

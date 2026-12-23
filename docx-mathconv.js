// Word 檔（.docx）裡的 MathType、方程式 3.0 物件 → Word 數學式（OMML），其他內容一個位元組都不動
// 做法：在 XML 字串上找到算式那個 w:r，只換掉那一小段（不用 DOMParser 重寫整份 XML）
// 也可以換成 LaTeX 文字 $ $（to: 'latex'；MathType 在 Word 裡可以整份轉回算式物件），這時連檔案裡原有的 Word 數學式一起換
// 用到 mathtype.js（物件 → MathML）、mathml-omml.js（MathML → OMML）、omml-tex.js（OMML → LaTeX）；docs/notes/docx-mathconv.md
(function (root) {
  'use strict';

  const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
  const EQ = /ProgID="Equation\.(?:DSMT|3")/;
  // 有些檔的 ProgID 是 Unknown，裡面其實是算式：要打開物件看有沒有 Equation Native
  const MAYBE = /ProgID="(?:Equation\.(?:DSMT|3")|Unknown")/;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  // ---------- 很小的 XML 樹：只記名稱、屬性字串、在原字串的位置 ----------
  function parse(xml) {
    const top = { name: '', kids: [], start: 0, end: xml.length, open: 0, close: xml.length, parent: null };
    let cur = top;
    const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([^\s\/>]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
    let m;
    while ((m = re.exec(xml))) {
      if (!m[2]) continue;
      if (m[1]) {
        if (cur.name !== m[2]) throw new Error('XML 標籤沒有配對：' + m[2]);
        cur.close = m.index; cur.end = re.lastIndex; cur = cur.parent;
      } else {
        const n = { name: m[2], attrs: m[3], kids: [], start: m.index, open: re.lastIndex, close: re.lastIndex, end: re.lastIndex, parent: cur };
        cur.kids.push(n);
        if (!m[4]) cur = n;
      }
    }
    if (cur !== top) throw new Error('XML 不完整');
    return top;
  }
  const attr = (n, k) => { const m = new RegExp('(?:^|\\s)' + k + '="([^"]*)"').exec(n.attrs || ''); return m ? m[1] : null; };
  const child = (n, name) => n && n.kids.find(k => k.name === name);
  function up(n, name) { while (n && n.name !== name) n = n.parent; return n; }
  function find(n, name) {
    for (const k of n.kids) { if (k.name === name) return k; const r = find(k, name); if (r) return r; }
    return null;
  }
  const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  // ---------- 轉之前先整理 MathML ----------
  // Word 要有「函數」結構（m:func）才知道 sin、log 是一個詞，不然拆成 l、o、g 三個字母、點字少空方：
  //   在函數名稱後面放 U+2061，後面到下一個運算符號為止是它的對象
  // 文字字體打的 AB 在橫線、弧、箭頭底下：是點的名稱，不是一個詞
  const FUNC = /^(?:sin|cos|tan|cot|sec|csc|log|ln|exp|arcsin|arccos|arctan|sinh|cosh|tanh|gcd|det)$/;
  function prep(mml) {
    const doc = new DOMParser().parseFromString(mml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('MathML 讀不懂');
    const NS = doc.documentElement.namespaceURI;
    const mk = (n, t) => { const e = doc.createElementNS(NS, n); if (t) e.textContent = t; return e; };
    const isFunc = e => {
      if (!e) return false;
      if (/^(?:msup|msub|msubsup)$/.test(e.localName)) return isFunc(e.children[0]);
      return /^(?:mi|mtext)$/.test(e.localName) && FUNC.test(e.textContent.trim());
    };
    [...doc.querySelectorAll('mover, munder')].forEach(e => {
      let b = e.children[0];
      while (b && b.localName === 'mrow' && b.children.length === 1) b = b.children[0];
      if (!b || b.localName !== 'mtext' || !/^[A-Z]{1,4}$/.test(b.textContent.trim())) return;
      const r = mk('mrow');
      [...b.textContent.trim()].forEach(c => { const i = mk('mi', c); i.setAttribute('mathvariant', 'normal'); r.appendChild(i); });
      b.replaceWith(r);
    });
    [...doc.querySelectorAll('*')].filter(isFunc).reverse().forEach(e => {
      const p = e.parentNode;
      // 上下標、分數這類的孩子位置固定，不能多放元素（函數名稱本身是底數的由外層那個處理）
      if (!/^(?:math|mrow|mstyle|mtd|msqrt|menclose)$/.test(p.localName)) return;
      const blank = x => x && /^(?:mtext|mspace)$/.test(x.localName) && !x.textContent.trim();
      let n = e.nextElementSibling;
      while (blank(n)) n = n.nextElementSibling;
      if (!n || (n.localName === 'mo' && n.textContent === '\u2061')) return;
      const arg = [];
      if (n.localName === 'mo') {
        if (n.textContent.trim() !== '(') return;
        for (let d = 0, k = n; k; k = k.nextElementSibling) {
          arg.push(k);
          const t = k.localName === 'mo' ? k.textContent.trim() : '';
          if (t === '(') d++; else if ((t === ')' || (/^m(sup|sub|subsup)$/.test(k.localName) && k.children[0].textContent.trim() === ')')) && --d === 0) break;
          if (!k.nextElementSibling) return;   // 括號沒關
        }
      } else {
        for (let k = n; k && !isFunc(k) && /^(?:mi|mn|msub|msup|msubsup|mfrac|msqrt|mroot|mover|mrow)$/.test(k.localName); k = k.nextElementSibling) {
          if (arg.length && k.localName === 'mrow') break;
          arg.push(k);
        }
      }
      if (!arg.length) return;
      for (let k = e.nextElementSibling; k !== arg[0];) { const x = k.nextElementSibling; k.remove(); k = x; }
      const r = mk('mrow');
      e.after(mk('mo', '\u2061'), r);
      arg.forEach(x => r.appendChild(x));
    });
    return doc.documentElement;
  }

  // ---------- 數學式的字型、大小、顏色 ----------
  // 有 Pr 的結構（分數線、根號、括號…）的大小、顏色寫在 ctrlPr
  const STRUCT = 'acc|bar|borderBox|box|d|eqArr|f|func|groupChr|limLow|limUpp|m|nary|phant|rad|sPre|sSub|sSubSup|sSup';
  function dress(omml, extra) {
    const rpr = b => '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>' + b + extra + '</w:rPr>';
    const NOB = '<w:b w:val="0"/><w:bCs w:val="0"/>';
    // 字：mathml-omml.js 已經寫了「不要粗體」的 rPr，粗體的沒寫
    let s = omml.replace(/<m:r>(<m:rPr>[\s\S]*?<\/m:rPr>)?(<w:rPr>[\s\S]*?<\/w:rPr>)?/g,
      (_, p, w) => '<m:r>' + (p || '') + rpr(w ? NOB : '<w:b/><w:bCs/>'));
    const ctrl = '<m:ctrlPr>' + rpr(NOB) + '</m:ctrlPr>';
    s = s.replace(new RegExp(`<m:(${STRUCT})>(?:<m:\\1Pr>([\\s\\S]*?)</m:\\1Pr>)?`, 'g'),
      (_, n, p) => `<m:${n}><m:${n}Pr>${p || ''}${ctrl}</m:${n}Pr>`);
    return s;
  }
  // 物件那個 run 的顏色、大小；沒寫大小就用同一段最近的字（object 的 run 常常沒寫）
  function looks(xml, run, para) {
    const pick = (r, name) => { const p = child(r, 'w:rPr'), k = p && child(p, name); return k ? xml.slice(k.start, k.end) : ''; };
    let sz = pick(run, 'w:sz');
    if (!sz) {
      const rs = para.kids.filter(k => k.name === 'w:r' && (k === run || child(k, 'w:t')));
      const i = rs.indexOf(run);
      for (let d = 1; !sz && i >= 0 && d < rs.length; d++) {
        const near = rs[i - d] || rs[i + d];
        if (near) { sz = pick(near, 'w:sz'); break; }
      }
    }
    return pick(run, 'w:color') + sz + sz.replace('<w:sz ', '<w:szCs ');
  }

  // 前後文：給人找位置用
  function textOf(xml, n) {
    let s = '';
    (function walk(k) {
      if (k.name === 'w:t') { s += unesc(xml.slice(k.open, k.close)); return; }
      if (k.name === 'w:tab' || k.name === 'w:br') s += ' ';
      if (k.name === 'mc:Fallback' || k.name === 'w:rPr' || k.name === 'w:pPr') return;
      k.kids.forEach(walk);
    })(n);
    return s;
  }

  // ---------- LaTeX → 放進 Word 的 $…$（照顧 MathType 的 Toggle TeX，2026-12-23 用 MathType 6.9 試過）----------
  // 算式裡的中文轉回去是亂碼（Big5 被當成英文字）：全形標點換半形，最外層的中文移到 $ 外面；裡層的（分數、上下標裡）留著，算 risk
  // 括號要寫 \left \right 才會跟著內容變高；方框 \boxed 不認得，算 risk
  const HALF = { '〈': '\\langle ', '〉': '\\rangle ', '\u2329': '\\langle ', '\u232a': '\\rangle ', '－': '-', '−': '-', '×': '\\times ', '÷': '\\div ', '≦': '\\le ', '≧': '\\ge ', '≠': '\\ne ', '\u3000': ' ' };
  const GREEK = { 'Δ': '\\Delta ', 'Σ': '\\Sigma ', 'Ω': '\\Omega ', 'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'θ': '\\theta ', 'λ': '\\lambda ', 'μ': '\\mu ', 'π': '\\pi ', 'ρ': '\\rho ', 'σ': '\\sigma ' };
  const half = c => HALF[c] || (/[\uff01-\uff5e]/.test(c) ? ({ '％': '\\%', '＄': '\\$', '＃': '\\#', '＆': '\\&', '＿': '\\_', '｛': '\\{', '｝': '\\}' }[c] || String.fromCharCode(c.charCodeAt(0) - 0xfee0)) : null);
  const NONASCII = /[^\x00-\x7f]/;
  function stretch(s) {
    // 配對的括號，裡面有分數、多列、上方加字才加 \left \right
    const open = [], put = [], pair = { ')': '(', ']': '[', '\\}': '\\{' };
    let lv = 0, noted = 0;   // lv：大括號層；noted：在 \left \right 裡
    for (const m of s.matchAll(/\\left\s*(?:\\[{}|]|.)|\\right\s*(?:\\[{}|]|.)|\\begin\{\w+\}|\\end\{\w+\}|\\sqrt\s*\[[^\]]*\]|\\[{}]|\\[A-Za-z]+|\\.|[{}()[\]]/g)) {
      const t = m[0];
      if (/^\\left[^a-z]/.test(t)) { noted++; continue; }
      if (/^\\right[^a-z]/.test(t)) { noted--; continue; }
      if (t === '{' || t.startsWith('\\begin')) lv++;
      else if (t === '}' || t.startsWith('\\end')) { lv--; while (open.length && open[open.length - 1].lv > lv) open.pop(); }
      else if (t === '(' || t === '[' || t === '\\{') open.push({ t, at: m.index, lv });
      else if (pair[t]) {
        const o = open[open.length - 1];
        if (o && o.t === pair[t] && o.lv === lv) {
          open.pop();
          if (/\\frac|\\begin|\\over|\\under/.test(s.slice(o.at, m.index))) put.push([o.at, '\\left'], [m.index, '\\right']);
        }
      }
    }
    put.sort((a, b) => b[0] - a[0]).forEach(([at, t]) => { s = s.slice(0, at) + t + s.slice(at); });
    // 聯立方程式：只有左邊的大括號
    return s.replace(/(^|[^t\\])\\\{(\\begin\{matrix\}(?:(?!\\begin|\\end)[\s\S])*\\end\{matrix\})(?!\s*\\(?:right)?\s*\\?\})/g, '$1\\left\\{$2\\right.');
  }
  function forWord(tex) {
    let s = tex.trim().replace(/\\text\{([^{}]*)\}/g, (all, x) => {
      if (!NONASCII.test(x)) return all;
      let out = '', run = '';
      const flush = () => { if (run) out += '\\text{' + run + '}'; run = ''; };
      // 中文夾的全形標點留給中文；只有標點、運算符號的換半形
      const words = /[\u3400-\u9fff]/.test(x);
      for (const c of x) {
        const h = GREEK[c] || (words ? null : half(c));
        if (h) { flush(); out += h; } else run += c;
      }
      flush();
      return out;
    }).replace(/[\uff01-\uff5e〈〉\u2329\u232a−]/g, (c, at, all) => (/\\text\{[^{}]*$/.test(all.slice(0, at)) ? c : half(c)));
    s = s.replace(/(\\[A-Za-z]+) (?=[^A-Za-z]|$)/g, '$1');
    // 最外層的中文切出來
    const parts = [];
    let d = 0, last = 0;
    const math = t => {
      t = t.trim();
      if (!t) return;
      if (/^[/,.:;]+$/.test(t)) parts.push({ text: t }); else parts.push({ tex: stretch(t) });
    };
    for (const m of s.matchAll(/\\left(?![a-z])|\\right(?![a-z])|\\begin\{\w+\}|\\end\{\w+\}|\\text\{([^{}]*)\}|\\[{}]|[{}]/g)) {
      const t = m[0];
      if (t === '{' || t === '\\left' || t.startsWith('\\begin')) d++;
      else if (t === '}' || t === '\\right' || t.startsWith('\\end')) d--;
      else if (m[1] !== undefined && d === 0 && NONASCII.test(m[1]) && !/^\s*[\^_]/.test(s.slice(m.index + t.length)) && !/[\^_]\s*$/.test(s.slice(0, m.index))) {
        math(s.slice(last, m.index)); parts.push({ text: m[1] }); last = m.index + t.length;
      }
    }
    math(s.slice(last));
    return { parts, risk: parts.some(p => p.tex && (NONASCII.test(p.tex) || /\\boxed/.test(p.tex))) };
  }
  // msup 裡的 ° 會寫成 ^{^{\circ}}
  const degree = t => t.replace(/\^\{\^\{\\circ\}\}/g, '^{\\circ}');

  // ---------- 一個 XML（本文、頁首、註腳…）----------
  // get(id) → MathML（失敗丟例外；不是算式回傳 null，不列）。回傳 { xml, items }
  function convertPart(xml, get, styleJc, latex) {
    const tree = parse(xml);
    const hasM = new RegExp('xmlns:m="' + M + '"').test(tree.kids.length ? tree.kids[tree.kids.length - 1].attrs : '');
    const ns = hasM ? '' : ` xmlns:m="${M}"`;
    const found = [];
    const flds = [];   // 欄位：true＝在欄位碼裡（begin 到 separate）
    let paraNo = 0;
    (function walk(n) {
      if (n.name === 'w:p') { paraNo++; n.no = paraNo; }
      if (n.name === 'w:fldChar') {
        const t = attr(n, 'w:fldCharType');
        if (t === 'begin') flds.push(true);
        else if (t === 'separate' && flds.length) flds[flds.length - 1] = false;
        else if (t === 'end') flds.pop();
      }
      if (n.name === 'o:OLEObject' && MAYBE.test(n.attrs)) found.push({ ole: n, inCode: flds.some(Boolean) });
      if (latex && n.name === 'm:oMath') { found.push({ om: n, inCode: flds.some(Boolean) }); return; }
      n.kids.forEach(walk);
    })(tree);

    const items = [], byPara = new Map(), dropped = [];
    const old = [];   // LaTeX：原有的 Word 數學式要換掉的 [開始, 結束, 新內容]
    // 換成的一段字：沿用原本的字型大小，不要 MathType 的上下位移
    const texRun = (rp, it) => {
      const w = forWord(it.tex);
      it.risk = w.risk;
      return w.parts.map(x => '<w:r>' + rp.replace(/<w:position\b[^>]*\/>/g, '') + '<w:t xml:space="preserve">' + root.vitoolsOmml.esc(x.tex ? '$' + x.tex + '$' : x.text) + '</w:t></w:r>').join('');
    };
    const rootNs = ((tree.kids[tree.kids.length - 1] || {}).attrs || '').match(/xmlns(?::[\w.-]+)?="[^"]*"/g) || [];
    for (const f of found) {
      if (f.om) {
        const para = up(f.om, 'w:p');
        const it = { ok: false, reason: '', mml: '', tex: '', before: '', after: '', copy: !!up(f.om, 'mc:Fallback'), para: para ? para.no : 0 };
        items.push(it);
        if (para) {
          let k = f.om; while (k.parent !== para) k = k.parent;
          const at = para.kids.indexOf(k);
          it.before = para.kids.slice(0, at).map(x => textOf(xml, x)).join('').trim().slice(-20);
          it.after = para.kids.slice(at + 1).map(x => textOf(xml, x)).join('').trim().slice(0, 20);
        }
        if (f.inCode) { it.reason = '算式在 EQ 欄位碼裡面'; continue; }
        if (up(f.om, 'w:del')) { it.reason = '算式在追蹤修訂的刪除內容裡'; continue; }
        try {
          const d = new DOMParser().parseFromString('<x ' + rootNs.join(' ') + '>' + xml.slice(f.om.start, f.om.end) + '</x>', 'application/xml');
          if (d.getElementsByTagName('parsererror').length) throw new Error('XML 讀不懂');
          it.tex = root.vitoolsOmmlTex.toTex(d.documentElement.firstElementChild).trim();
          if (!it.tex) throw new Error('空的算式');
        } catch (e) { it.reason = '轉不成 LaTeX（' + (e.message || e) + '）'; continue; }
        it.ok = true;
        // 顯示的數學式外面有 oMathPara：整個拿掉，每個算式各一段字
        const box = f.om.parent.name === 'm:oMathPara' ? f.om.parent : null;
        if (box && !box.seen) { box.seen = true; old.push([box.start, f.om.start, '']); }
        old.push([f.om.start, f.om.end, texRun('', it)]);
        if (box && box.kids.filter(k => k.name === 'm:oMath').pop() === f.om) old.push([f.om.end, box.end, '']);
        continue;
      }
      const run = up(f.ole, 'w:r'), para = up(f.ole, 'w:p');
      const obj = up(f.ole, 'w:object') || up(f.ole, 'w:pict');
      let mml = '', err = null;
      try { mml = get(attr(f.ole, 'r:id')); } catch (e) { err = e; }
      if (mml === null) continue;
      const it = { ok: false, reason: '', mml, tex: '', before: '', after: '', copy: !!up(f.ole, 'mc:Fallback'), para: para ? para.no : 0 };
      items.push(it);
      if (para && run) {
        const k = run.parent === para ? para.kids.indexOf(run) : -1;
        if (k >= 0) {
          it.before = para.kids.slice(0, k).map(x => textOf(xml, x)).join('').trim().slice(-20);
          it.after = para.kids.slice(k + 1).map(x => textOf(xml, x)).join('').trim().slice(0, 20);
        }
      }
      if (err) { it.reason = '讀不懂這個算式（' + (err.message || err) + '）'; continue; }
      if (!run || !para || !obj || obj.parent !== run) { it.reason = '算式放在特殊的位置'; continue; }
      if (f.inCode) { it.reason = '算式在 EQ 欄位碼裡面，Word 數學式放不進去'; continue; }
      if (up(run, 'w:del')) { it.reason = '算式在追蹤修訂的刪除內容裡'; continue; }
      if (up(run, 'w:ruby')) { it.reason = '算式在注音標示裡'; continue; }
      const shape = find(obj, 'v:shape');
      if (shape && /position:\s*absolute/.test(attr(shape, 'style') || '')) { it.reason = '算式是浮動的（文繞圖），換掉會跑位置'; continue; }
      if (mml) { try { it.tex = degree(root.vitoolsMathType.mathmlToTex(mml).trim()); } catch (e) { /* 只有要換成 LaTeX 時才算失敗 */ } }
      let omml;
      if (latex) {
        if (!it.tex) { it.reason = '轉不成 LaTeX（空的算式）'; continue; }
        const rp = child(run, 'w:rPr');
        omml = texRun(rp ? xml.slice(rp.start, rp.end) : '', it);
      } else try {
        omml = root.vitoolsOmml.toOmml(prep(it.mml));
        if (/\{BASE\}/.test(omml)) throw new Error('上下標沒有底數');
        if (!/<m:t[ >]/.test(omml)) throw new Error('空的算式');
        omml = `<m:oMath${ns}>` + dress(omml, looks(xml, run, para)) + '</m:oMath>';
      } catch (e) { it.reason = '轉不成 Word 數學式（' + (e.message || e) + '）'; continue; }
      it.ok = true;
      if (!byPara.has(para)) byPara.set(para, []);
      byPara.get(para).push({ run, obj, omml });
      dropped.push(obj);
    }

    // 換掉：run 裡只有這個物件就整個換；還有別的（字、定位點）就把 run 切成前後兩段
    const cuts = old;
    for (const [para, list] of byPara) {
      const mine = new Map();
      list.forEach(x => { if (!mine.has(x.run)) mine.set(x.run, []); mine.get(x.run).push(x); });
      const SILENT = /^(w:pPr|w:bookmarkStart|w:bookmarkEnd|w:proofErr|w:permStart|w:permEnd|w:commentRangeStart|w:commentRangeEnd)$/;
      const bodyKids = para.kids.filter(k => !SILENT.test(k.name));
      const only = r => r.kids.every(k => /^(w:rPr|w:lastRenderedPageBreak)$/.test(k.name) || mine.get(r).some(x => x.obj === k));
      const ppr = child(para, 'w:pPr');
      // 整段只有算式：Word 會當成「顯示」的數學式並且置中，明寫照原本段落的對齊
      const alone = !latex && bodyKids.length > 0 && bodyKids.every(k => mine.has(k) && only(k));
      if (alone) {
        const jc = ppr && child(ppr, 'w:jc');
        const st = ppr && child(ppr, 'w:pStyle');
        const v = jc ? attr(jc, 'w:val') : styleJc ? styleJc(st ? attr(st, 'w:val') : null) : '';
        const al = v === 'center' ? 'center' : v === 'right' || v === 'end' ? 'right' : 'left';
        const first = bodyKids[0];
        const all = list.map(x => x.omml).join('');
        bodyKids.forEach(r => cuts.push([r.start, r.end, r === first ? `<m:oMathPara${ns}><m:oMathParaPr><m:jc m:val="${al}"/></m:oMathParaPr>${all}</m:oMathPara>` : '']));
        continue;
      }
      for (const [run, xs] of mine) {
        if (only(run)) { cuts.push([run.start, run.end, xs.map(x => x.omml).join('')]); continue; }
        const rp = child(run, 'w:rPr');
        const head = xml.slice(run.start, run.open) + (rp ? xml.slice(rp.start, rp.end) : '');
        xs.forEach(x => cuts.push([x.obj.start, x.obj.end, '</w:r>' + x.omml + head]));
      }
    }

    // 圖形範本（v:shapetype）寫在第一個物件裡，後面沒換掉的圖形可能還要用：搬到下一個用它的圖形前面
    const inDropped = p => dropped.some(o => p >= o.start && p < o.end);
    const types = [], shapes = [];
    (function walk(n) {
      if (n.name === 'v:shapetype') types.push(n);
      else if (n.name.startsWith('v:') && attr(n, 'type')) shapes.push(n);
      n.kids.forEach(walk);
    })(tree);
    const have = new Set(types.filter(t => !inDropped(t.start)).map(t => attr(t, 'id')));
    for (const t of types) {
      const id = attr(t, 'id');
      if (!inDropped(t.start) || have.has(id)) continue;
      const s = shapes.find(x => attr(x, 'type') === '#' + id && !inDropped(x.start));
      if (!s) continue;
      have.add(id);
      cuts.push([s.start, s.start, xml.slice(t.start, t.end)]);
    }

    cuts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let out = '', p = 0;
    for (const [a, b, s] of cuts) {
      if (a < p) throw new Error('算式的位置重疊');
      out += xml.slice(p, a) + s; p = b;
    }
    out += xml.slice(p);
    // 兩個算式緊鄰：$a$$b$ 會被當成 $$（獨立算式），中間空一格
    if (latex) out = out.replace(/\$<\/w:t><\/w:r>(?:<(?!w:t[ >]|\/w:p>|w:p[ >]|w:tab\/|w:br\b|w:sym\b|w:drawing|w:object|w:pict|w:instrText)[^>]*>)*<w:t xml:space="preserve">(?=\$)/g, '$& ');
    return { xml: out, items };
  }

  // 段落樣式的對齊（沿 basedOn 找）；沒指定樣式用預設段落樣式
  function styleAlign(xml) {
    const map = {}; let def = null;
    if (xml) {
      const root = parse(xml).kids.find(k => k.name === 'w:styles');
      (root ? root.kids : []).filter(k => k.name === 'w:style' && attr(k, 'w:type') === 'paragraph').forEach(k => {
        const id = attr(k, 'w:styleId'), p = child(k, 'w:pPr'), jc = p && child(p, 'w:jc'), b = child(k, 'w:basedOn');
        map[id] = { jc: jc ? attr(jc, 'w:val') : '', base: b ? attr(b, 'w:val') : null };
        if (/^(1|true|on)$/.test(attr(k, 'w:default') || '')) def = id;
      });
    }
    return id => {
      for (let k = id || def, n = 0; k && map[k] && n < 20; k = map[k].base, n++) if (map[k].jc) return map[k].jc;
      return '';
    };
  }

  // ---------- 整份檔 ----------
  const relsPath = p => p.replace(/([^/]+)$/, '_rels/$1.rels');
  const target = (part, t) => {
    if (t.startsWith('/')) return t.slice(1);
    const seg = part.split('/').slice(0, -1);
    t.split('/').forEach(s => { if (s === '..') seg.pop(); else if (s !== '.') seg.push(s); });
    return seg.join('/');
  };

  // 一個 XML 裡的算式物件：mmls[r:id] = { mml }／{ err }；mml 是 null 表示不是算式
  async function objects(zip, part, xml) {
    const rp = relsPath(part);
    const rels = zip.file(rp) ? await zip.file(rp).async('string') : '';
    const to = {};
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /\sId="([^"]+)"/.exec(m[0]), t = /\sTarget="([^"]+)"/.exec(m[0]);
      if (id && t && !/TargetMode="External"/.test(m[0])) to[id[1]] = target(part, unesc(t[1]));
    }
    const mmls = {};
    for (const m of xml.matchAll(/<o:OLEObject\b[^>]*>/g)) {
      if (!MAYBE.test(m[0])) continue;
      const id = (/r:id="([^"]+)"/.exec(m[0]) || [])[1];
      if (!id || mmls[id]) continue;
      const f = to[id] && zip.file(to[id]);
      try {
        if (!f) throw new Error('找不到算式的資料');
        const b = await f.async('uint8array');
        if (!EQ.test(m[0])) {
          let st = null;
          try { st = root.vitoolsMathType.readStreams(b); } catch (e) { /* 不是 OLE 檔 */ }
          if (!st || !st['Equation Native']) { mmls[id] = { mml: null }; continue; }
        }
        mmls[id] = { mml: root.vitoolsMathType.oleToMathml(b) };
      } catch (e) { mmls[id] = EQ.test(m[0]) ? { err: e } : { mml: null }; }
    }
    return { rp, rels, to, mmls };
  }
  // 本文裡的算式物件 → { r:id: LaTeX }（docx-html.js 用）；failed 是轉不成的個數
  async function texMap(zip) {
    const part = 'word/document.xml', map = {};
    let failed = 0;
    const { mmls } = await objects(zip, part, await zip.file(part).async('string'));
    for (const id of Object.keys(mmls)) {
      if (mmls[id].mml === null) continue;
      let t = '';
      try { t = degree(root.vitoolsMathType.mathmlToTex(mmls[id].mml).trim()); } catch (e) { /* 下面算失敗 */ }
      if (t) map[id] = t; else failed++;
    }
    return { map, failed };
  }

  // zip：JSZip（會直接改）。回傳 { items: [{ ok, reason, mml, before, after, where, para }], count, done, compat, dollars（原檔文字裡本來就有的 $，只有 latex） }
  async function convertZip(zip, mode) {
    const latex = mode === 'latex';
    const names = Object.keys(zip.files).filter(n => /^word\/[^/]+\.xml$/.test(n));
    const items = [], suspects = new Set();
    let dollars = 0;
    const sx = zip.file('word/styles.xml');
    const styleJc = styleAlign(sx ? await sx.async('string') : '');
    for (const part of names) {
      const xml = await zip.file(part).async('string');
      if (!MAYBE.test(xml) && !(latex && xml.includes('<m:oMath'))) continue;
      if (latex) for (const m of xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)/g)) dollars += m[1].split('$').length - 1;
      const { rp, rels, to, mmls } = await objects(zip, part, xml);
      const r = convertPart(xml, id => {
        const x = mmls[id];
        if (!x) throw new Error('找不到算式的資料');
        if (x.err) throw x.err;
        return x.mml;
      }, styleJc, latex);
      const base = part.slice(5);
      const where = /^header/.test(base) ? '頁首' : /^footer/.test(base) ? '頁尾' : /^footnotes/.test(base) ? '註腳' : /^endnotes/.test(base) ? '章節附註' : /^comments/.test(base) ? '註解' : '';
      // mc:Fallback 是給舊版 Word 的同一份內容，一起換但不重複列
      r.items.filter(i => !i.copy).forEach(i => items.push(Object.assign(i, { where })));
      if (r.xml === xml) continue;
      zip.file(part, r.xml);
      // 沒有人用的關聯（算式的資料、預覽圖）拿掉
      const used = new Set([...r.xml.matchAll(/\sr:[A-Za-z]+="([^"]+)"/g)].map(m => m[1]));
      const old = new Set([...xml.matchAll(/\sr:[A-Za-z]+="([^"]+)"/g)].map(m => m[1]));
      if (rels) zip.file(rp, rels.replace(/<Relationship\b[^>]*?(?:\/>|>\s*<\/Relationship>)/g, s => {
        const id = (/\sId="([^"]+)"/.exec(s) || [])[1];
        if (!old.has(id) || used.has(id)) return s;
        if (to[id]) suspects.add(to[id]);
        return '';
      }));
    }
    const done = items.filter(i => i.ok).length;
    // 整份檔都沒有關聯指到的才刪
    if (suspects.size) {
      for (const n of Object.keys(zip.files).filter(x => /\.rels$/.test(x))) {
        const s = await zip.file(n).async('string');
        const part = n.replace(/_rels\/([^/]*)\.rels$/, '$1');
        for (const m of s.matchAll(/\sTarget="([^"]+)"/g)) suspects.delete(target(part, unesc(m[1])));
      }
      let ct = await zip.file('[Content_Types].xml').async('string');
      suspects.forEach(n => {
        zip.remove(n);
        ct = ct.replace(/<Override\b[^>]*?\/>/g, s => (s.includes(`PartName="/${n}"`) ? '' : s));
      });
      zip.file('[Content_Types].xml', ct);
    }
    // 相容模式 11（Word 2003）以前不能用數學式，改成 12（Word 2007）；其他版本不動
    let compat = false;
    const sf = zip.file('word/settings.xml');
    if (done && sf && !latex) {
      const s = await sf.async('string');
      let t = s.replace(/<w:compatSetting\b[^>]*w:name="compatibilityMode"[^>]*>/, x => x.replace(/w:val="(\d+)"/, (y, v) => (+v < 12 ? 'w:val="12"' : y)));
      // 沒寫相容模式、但有 Word 2003 的相容選項：Word 也當成 11
      if (!/w:name="compatibilityMode"/.test(s) && /<w:useWord2002TableStyleRules\b/.test(s)) {
        t = s.replace('</w:compat>', '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="12"/></w:compat>');
      }
      if (t !== s) { zip.file('word/settings.xml', t); compat = true; }
    }
    return { items, count: items.length, done, compat, dollars };
  }

  // 檔案內容（ArrayBuffer）→ JSZip；convert → { blob, items, count, done, compat }；要先載入 JSZip
  async function openZip(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('這是舊的 .doc，或是加了開啟密碼的 Word 檔。請先在 Word 裡開啟，另存成沒有密碼的 .docx。');
    let zip;
    try { zip = await root.JSZip.loadAsync(buf); } catch (e) { throw new Error('打不開這個檔，不是完整的 .docx。'); }
    if (!zip.file('word/document.xml')) throw new Error('這不是 Word 的 .docx 檔。');
    return zip;
  }
  // to：'omml'（預設，Word 數學式）或 'latex'
  async function convert(buf, to) {
    const zip = await openZip(buf);
    const r = await convertZip(zip, to);
    r.blob = r.done ? await zip.generateAsync({ type: 'blob', mimeType: DOCX, compression: 'DEFLATE' }) : null;
    return r;
  }

  root.vitoolsDocxMath = { convert, convertZip, convertPart, openZip, texMap, forWord };
})(typeof window !== 'undefined' ? window : globalThis);

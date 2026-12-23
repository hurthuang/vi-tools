// Word 檔（.docx）→ 單一個網頁檔（.html），算式是 MathML，NVDA 用瀏覽器就能讀；或純文字（.txt），算式是 \( LaTeX \)
// 段落文字（編號、注音、EQ 欄位、Word 數學式、MathType）用 shared.js 的 docxParagraphText，跟版面整理同一套；
// 這裡加標題、表格、圖片、底線粗體。docs/notes/docx-mathconv.md
(function (root) {
  'use strict';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const kids = (n, name) => (n ? [...n.children].filter(k => k.localName === name) : []);
  const kid = (n, name) => kids(n, name)[0] || null;
  const val = n => (n ? n.getAttributeNS(W, 'val') : null);
  // 段落文字裡的記號（私用區）：圖、底線、粗體
  const PIC0 = '\ue600', PIC1 = '\ue601', U0 = '\ue602', U1 = '\ue603', B0 = '\ue604', B1 = '\ue605';
  // 符號字型（字碼的後兩碼）→ 一般的字；考卷的減號、±、° 常是 Symbol 字型，少了題目就錯了。認不得的寫「［符號］」並算進 lostSyms
  const pairs = (from, chars) => Object.fromEntries([...chars].map((c, i) => [(from + i).toString(16).toUpperCase(), c]).filter(x => x[1] !== '\u0000'));
  const FONT = {
    symbol: Object.assign(
      pairs(0x20, ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_\u0000αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼'),
      pairs(0xa1, 'ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…\u0000─↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈'), { F1: '〉', F2: '∫' }),
    wingdings: Object.assign({ '4A': '☺', '6C': '●', '6E': '■', '6F': '□', A1: '○', A8: '□', E0: '→', F0: '⇨', FB: '✗', FC: '✓', FD: '☒', FE: '☑' },
      pairs(0x81, '①②③④⑤⑥⑦⑧⑨⑩'))
  };
  function symbol(font, code) {
    const m = FONT[(font || '').toLowerCase()];
    return (m && m[code.toString(16).toUpperCase().slice(-2).padStart(2, '0')]) || null;
  }

  const isEnglish = s => /^[\sA-Za-z,.;:!?'’"“”-]+$/.test(s) && /[A-Za-z]{3}/.test(s) && !/\b(?:sin|cos|tan|cot|sec|csc|log|lim|max|min)\b/i.test(s);

  function headings(stylesXml) {
    const map = {};
    if (stylesXml) {
      for (const s of new DOMParser().parseFromString(stylesXml, 'application/xml').getElementsByTagNameNS(W, 'style')) {
        const name = val(kid(s, 'name')) || '', o = val(kid(kid(s, 'pPr'), 'outlineLvl'));
        const m = /^heading (\d)$/i.exec(name);
        map[s.getAttributeNS(W, 'styleId')] = { lv: m ? +m[1] : /^title$/i.test(name) ? 1 : o !== null && +o < 9 ? +o + 1 : 0, base: val(kid(s, 'basedOn')) };
      }
    }
    return pPr => {
      const o = val(kid(pPr, 'outlineLvl'));
      if (o !== null) return +o < 9 ? Math.min(6, +o + 1) : 0;
      for (let id = val(kid(pPr, 'pStyle')), n = 0; id && map[id] && n < 20; id = map[id].base, n++) if (map[id].lv) return Math.min(6, map[id].lv);
      return 0;
    };
  }

  // zip：JSZip；texToMml(tex)：LaTeX → MathML 字串，失敗丟例外；ole：物件 r:id → LaTeX
  // text: true → 純文字：texToMml 可以不給（清單就沒有 MathML），要先載入 html-table.js
  // 回傳 { html 或 text, items: [{ ok, tex, mml, before, after, reason }], lostPics, lostSyms, pics }
  async function build(zip, opt) {
    const read = async n => { const f = zip.file(n); return f ? f.async('string') : ''; };
    const doc = new DOMParser().parseFromString(await read('word/document.xml'), 'application/xml');
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    if (!body) throw new Error('讀不懂這份 Word 檔。');
    const styles = await read('word/styles.xml');
    const label = makeDocxNumberer(await read('word/numbering.xml'), styles), level = headings(styles);
    const items = [], pics = [];
    let lostPics = 0, lostSyms = 0;

    // 圖片先全部讀好
    const src = {};
    const rels = new DOMParser().parseFromString(await read('word/_rels/document.xml.rels') || '<x/>', 'application/xml');
    for (const r of rels.getElementsByTagName('Relationship')) {
      if (!/\/image$/.test(r.getAttribute('Type') || '') || r.getAttribute('TargetMode') === 'External') continue;
      const t = r.getAttribute('Target'), mime = IMG[t.split('.').pop().toLowerCase()];
      const f = zip.file(t.startsWith('/') ? t.slice(1) : 'word/' + t.replace(/^\.\//, ''));
      if (mime && f) src[r.getAttribute('Id')] = 'data:' + mime + ';base64,' + await f.async('base64');
    }

    const run = t => { const r = doc.createElementNS(W, 'w:r'), x = doc.createElementNS(W, 'w:t'); x.textContent = t; r.appendChild(x); return r; };
    const inFallback = e => { for (; e; e = e.parentElement) if (e.localName === 'Fallback') return true; return false; };
    // 圖（drawing、pict、不是算式的 object）→ 記號；文字方塊的內容拿出來，放在這一段後面
    function takeOut(p) {
      const boxes = [];
      for (const e of [...p.getElementsByTagName('*')]) {
        if (!p.contains(e) || inFallback(e)) continue;
        if (e.localName === 'sym') {
          const c = symbol(e.getAttributeNS(W, 'font'), parseInt(e.getAttributeNS(W, 'char') || '0', 16)), t = doc.createElementNS(W, 'w:t');
          if (!c) lostSyms++;
          t.textContent = c || '［符號］';
          e.replaceWith(t);
          continue;
        }
        if (e.localName === 't' && /[\uf020-\uf0ff]/.test(e.textContent)) {   // 直接打在文字裡的符號字型
          const f = kid(kid(e.parentElement, 'rPr'), 'rFonts');
          const font = f && (f.getAttributeNS(W, 'ascii') || f.getAttributeNS(W, 'hAnsi'));
          e.textContent = e.textContent.replace(/[\uf020-\uf0ff]/g, x => { const c = symbol(font, x.charCodeAt(0)); if (!c) lostSyms++; return c || '［符號］'; });
          continue;
        }
        if (!/^(?:drawing|pict|object)$/.test(e.localName)) continue;
        const ole = [...e.getElementsByTagName('*')].find(x => x.localName === 'OLEObject');
        if (ole && opt.ole[ole.getAttributeNS(R, 'id')]) continue;   // 算式
        // 只拿最外層的文字方塊，裡面還有的由 blocks 再處理
        const all = [...e.getElementsByTagName('*')].filter(x => x.localName === 'txbxContent' && !inFallback(x));
        all.filter(x => !all.some(y => y !== x && y.contains(x))).forEach(x => { boxes.push(x); x.remove(); });
        const found = [];
        for (const x of e.getElementsByTagName('*')) {
          if (inFallback(x)) continue;
          const id = x.localName === 'blip' ? x.getAttributeNS(R, 'embed') : x.localName === 'imagedata' ? x.getAttributeNS(R, 'id') : null;
          if (!id) continue;
          const pr = [...e.getElementsByTagName('*')].find(y => (y.localName === 'docPr' && y.getAttribute('descr')) || (y.localName === 'shape' && y.getAttribute('alt')));
          found.push({ src: src[id] || '', alt: pr ? pr.getAttribute('descr') || pr.getAttribute('alt') : '' });
        }
        // 沒有圖檔也沒有文字方塊：Word 畫的線條、圖表
        if (!found.length && !all.length) found.push({ src: '', alt: '' });
        const frag = doc.createDocumentFragment();
        found.forEach(f => { if (!f.src) lostPics++; pics.push(f); const t = doc.createElementNS(W, 'w:t'); t.textContent = PIC0 + (pics.length - 1) + PIC1; frag.appendChild(t); });
        e.replaceWith(frag);
      }
      // 底線、粗體：只標國字、空白和英文單字（數字、單獨的字母可能要跟前後接成算式）
      for (const r of [...p.getElementsByTagNameNS(W, 'r')]) {
        const pr = kid(r, 'rPr'), ts = kids(r, 't'), s = ts.map(t => t.textContent).join('');
        if (!pr || !s || r.children.length !== ts.length + 1 || !(/^[\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+$/.test(s) || isEnglish(s))) continue;
        const u = val(kid(pr, 'u')), b = kid(pr, 'b');
        const bold = b && !/^(?:0|false|off)$/.test(val(b) || '') && s.trim();
        if ((!u || u === 'none') && !bold) continue;
        const line = u && u !== 'none';
        ts[0].textContent = (line ? U0 : '') + (bold ? B0 : '') + ts[0].textContent;
        ts[ts.length - 1].textContent += (bold ? B1 : '') + (line ? U1 : '');
      }
      return boxes;
    }

    const plain = s => s.replace(/\ue600\d+\ue601|[\ue602-\ue605]/g, '').replace(/\u0003[^\u0004]*\u0004/g, '').replace(/\s+/g, ' ').trim();
    function inline(s) {
      let html = '';
      const parts = s.split(/(\u0003[^\u0004]*\u0004)/);
      parts.forEach((x, k) => {
        if (x[0] === '\u0003') {
          const it = { ok: true, tex: x.slice(1, -1).trim().replace(/_{2,}/g, m => '\\_'.repeat(m.length)),   // 算式裡的填空底線
             mml: '', reason: '', before: plain(parts.slice(0, k).join('')).slice(-20), after: plain(parts.slice(k + 1).join('')).slice(0, 20) };
          if (!it.tex) return;
          items.push(it);
          if (opt.text) {
            try { if (opt.texToMml) it.mml = opt.texToMml(it.tex); } catch (e) { /* 清單顯示 LaTeX */ }
            html += esc('\\( ' + it.tex.replace(/\s+/g, ' ') + ' \\)');
            return;
          }
          try { it.mml = opt.texToMml(it.tex); html += it.mml; }
          catch (e) { it.ok = false; it.reason = '轉不成 MathML，網頁裡放 LaTeX 原文'; html += '<code>' + esc(it.tex) + '</code>'; }
          return;
        }
        html += esc(x)
          .replace(/ {2,}/g, m => ' ' + '\u00a0'.repeat(m.length - 1)).replace(/\t/g, '\u2003').replace(/\n/g, '<br>')
          .replace(/\ue600(\d+)\ue601/g, (_, i) => {
            const p = pics[i];
            return p.src ? `<img src="${p.src}" alt="${esc(p.alt || '圖片')}">` : `<span class="nopic">［圖：${esc(p.alt || '請看原檔')}］</span>`;
          });
      });
      return html.replace(/\ue602/g, '<u>').replace(/\ue603/g, '</u>').replace(/\ue604/g, '<b>').replace(/\ue605/g, '</b>')
        .replace(/<\/b><b>|<\/u><u>/g, '');
    }

    function para(p, inCell) {
      const pPr = kid(p, 'pPr'), boxes = takeOut(p);
      const s = label(pPr) + docxParagraphMath(p, opt.ole);
      let out = '';
      if (s.trim()) {
        const h = inCell ? 0 : level(pPr), t = h ? 'h' + h : 'p', jc = val(kid(pPr, 'jc'));
        out = `<${t}${jc === 'center' ? ' class="c"' : jc === 'right' || jc === 'end' ? ' class="r"' : ''}>${inline(s)}</${t}>\n`;
      }
      boxes.forEach(b => { const x = blocks(b, true); if (x) out += `<div class="box">\n${x}</div>\n`; });
      return out;
    }
    function table(tbl) {
      const flat = (n, name) => [...n.children].flatMap(k => (k.localName === name ? [k] : k.localName === 'sdt' ? flat(kid(k, 'sdtContent') || k, name) : []));
      const rows = flat(tbl, 'tr').map(tr => {
        let col = +(val(kid(kid(tr, 'trPr'), 'gridBefore')) || 0);
        return { head: !!kid(kid(tr, 'trPr'), 'tblHeader'), cells: flat(tr, 'tc').map(tc => {
          const pr = kid(tc, 'tcPr'), vm = kid(pr, 'vMerge');
          const c = { tc, more: [], col, span: +(val(kid(pr, 'gridSpan')) || 1), rows: 1, cont: !!vm && val(vm) !== 'restart' };
          col += c.span;
          return c;
        }) };
      });
      rows.forEach((r, i) => r.cells.forEach(c => {
        if (!c.cont) return;
        for (let k = i - 1; k >= 0; k--) {
          const up = rows[k].cells.find(x => x.col === c.col);
          if (!up) { c.cont = false; return; }
          if (!up.cont) { up.rows++; up.more.push(c.tc); return; }
        }
        c.cont = false;
      }));
      return '<table>\n' + rows.map(r => '<tr>' + r.cells.filter(c => !c.cont).map(c => {
        const t = r.head ? 'th' : 'td';
        return `<${t}${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.rows > 1 ? ` rowspan="${c.rows}"` : ''}>${[c.tc, ...c.more].map(x => blocks(x, true)).join('').trim()}</${t}>`;
      }).join('') + '</tr>\n').join('') + '</table>\n';
    }
    function blocks(parent, inCell) {
      let out = '';
      for (const n of [...parent.children]) {
        if (n.localName === 'p') out += para(n, inCell);
        else if (n.localName === 'tbl') out += table(n);
        else if (/^(?:sdt|sdtContent|ins|moveTo|customXml|smartTag)$/.test(n.localName)) out += blocks(n, inCell);
      }
      return out;
    }

    const inner = blocks(body, false);
    if (opt.text) return { text: toText(inner), items, lostPics: pics.length, lostSyms };
    const title = esc(opt.title || 'Word 文件');
    const html = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { max-width: 60rem; margin: 0 auto; padding: 1rem; font: 1.15rem/1.8 "Microsoft JhengHei", "Noto Sans TC", sans-serif; }
p { margin: .5em 0; }
.c { text-align: center; } .r { text-align: right; }
table { border-collapse: collapse; margin: 1em 0; }
td, th { border: 1px solid #777; padding: .3em .6em; vertical-align: top; }
td p, th p { margin: 0; }
img { max-width: 100%; height: auto; vertical-align: middle; }
.box { border-left: 3px solid #999; padding-left: .8em; margin: .5em 0; }
math { font-size: 1.1em; math-style: normal; }
</style>
</head>
<body>
${inner}</body>
</html>
`;
    return { html, items, lostPics, lostSyms };
  }

  // 上面做好的網頁內容 → 純文字，一段一行。底線寫成 _文字_、填空寫成 ____、有題號的填空寫成 __8__；粗體不標
  function toText(inner) {
    const body = new DOMParser().parseFromString('<body>' + inner, 'text/html').body;
    const line = n => {   // 一段（p、h1～h6）→ 可能有好幾行（原檔的換行）
      let s = '';
      for (const k of n.childNodes) {
        if (k.nodeType === 3) { s += k.data.replace(/\n/g, ' '); continue; }
        if (k.localName === 'br') s += '\n';
        else if (k.localName === 'img') s += pic(k.alt);
        else if (k.className === 'nopic') s += pic(k.textContent.slice(3, -1));
        else if (k.localName === 'u') {
          const t = line(k), m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t);
          s += m[2] ? m[1] + U0 + m[2] + U1 + m[3] : '____';
        } else s += line(k);
      }
      return s;
    };
    const pic = alt => '［圖：' + (!/[\u4e00-\u9fff]/.test(alt) || alt === '圖片' || /自動產生|AI 產生|\.(?:png|jpe?g|gif|bmp|wmf|emf)$/i.test(alt) ? '請看原檔' : alt.replace(/\s+/g, ' ').trim()) + '］';
    // 底線中間夾的英數（網頁不標它們的底線）連成一段：_請用2B鉛筆_
    const tidy = s => s.replace(/\ue603([A-Za-z0-9~～–.()（）-]*)\ue602/g, '$1').replace(/[\ue602\ue603]/g, '_').replace(/_{4}\s*(\d+(?:[-–~～]\d+)?)\s*_{4}/g, '__$1__').split('\n')
      .map(x => x.replace(/^\s*((?:［圖：[^］]*］\s*)+)((?:[(（]\s*[)）]\s*)?\d{1,3}\s*[.．、].*)$/, '$2$1'))   // 錨在題號前面的圖放到行尾，題號才在行首
      .map(x => x.replace(/[\u2003\t]/g, '  ').replace(/\u00a0/g, ' ').replace(/ {3,}/g, '  ').trimEnd()).filter(x => x.trim());
    const lines = n => [...n.children].flatMap(k => (k.localName === 'table' ? table(k) : k.localName === 'div' ? lines(k) : tidy(line(k))));

    // 資料表（每格都是一行短字）照 html-table.js 的規則寫成條列文字；排版用的表格（選項、題目、圖）照順序寫，同一列都只有一行的接在一起
    function table(t) {
      const rows = [...t.rows].map(r => [...r.cells].map(c => ({ c, ls: lines(c), text: '', span: c.colSpan, down: c.rowSpan })));
      const all = rows.flat(), full = all.filter(x => x.ls.length);
      const mark = x => /^\s*(?:[(（][A-Ea-e甲乙丙丁戊\d ]{1,3}[)）]|\d{1,3}\s*[.．、]|\d{1,2}\s*[-－]\s*[(（]\d|[①-⑳])/.test(x.ls[0]);
      const data = rows.length > 1 && all.length > rows.length && all.every(x => x.ls.length < 2 && !x.c.querySelector('table,img,.nopic,.box') && (x.ls[0] || '').replace(/\\\(.*?\\\)/g, '式').length <= 40)
        && full.length > all.length / 2 && full.filter(mark).length < full.length / 3;   // 大半是空的：作答格、計分格
      if (!data) return rows.flatMap(r => { const f = r.filter(x => x.ls.length); return f.every(x => x.ls.length === 1) ? (f.length ? [f.map(x => x.ls[0].trim()).join('  ')] : []) : f.flatMap(x => x.ls); });
      // 上下合併的格子：下面幾列補同樣的字，欄才對得齊；標題列的補空格（兩層標題由 html-table.js 合成）
      const grid = rows.map(() => []);
      rows.forEach((r, i) => {
        let col = 0;
        for (const x of r) {
          while (grid[i][col]) col++;
          const text = (x.ls[0] || '').trim();
          for (let k = 0; k < x.down && i + k < rows.length; k++) for (let j = 0; j < x.span; j++) grid[i + k][col + j] = j ? 'skip' : { text: k && !i ? '' : text, span: x.span };
          col += x.span;
        }
      });
      const rs = grid.map(r => [...r].map(x => x || { text: '', span: 1 }).filter(x => x !== 'skip')).filter(r => r.length);
      // 兩欄的寫成「名稱：值」，不猜第一列是不是標題（「莫耳質量｜100.0 g/mol」猜錯會把別列的值接過來）
      const out = root.vitoolsHtmlTable.toText(rs, 'rows', Math.max(...grid.map(r => r.length)) === 2 ? { hrow: false, hcol: true } : {}), s = out.join('\n');
      // 條列規則會略過左上角的欄名（「常用指示劑」），整份轉換不要少字：前面補一行欄名
      const bare = x => x.replace(/\s*[（(][^()（）]*[)）]\s*$/, '');
      const top = rs.find(r => r.length > 1), miss = top && top.some(x => x.text && !s.includes(bare(x.text)));
      if (miss) out.splice(rs.slice(0, rs.indexOf(top)).filter(r => r[0].text).length, 0, '欄名：' + top.map(x => x.text).filter(Boolean).join('，'));
      return out;
    }
    return lines(body).join('\r\n') + '\r\n';
  }
  root.vitoolsDocxHtml = { build };
})(typeof window !== 'undefined' ? window : globalThis);

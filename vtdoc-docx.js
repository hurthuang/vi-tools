// 中繼檔 → 題目檔（Word .docx）：學生用 NVDA 讀題（題目檔唯讀），另開作答檔用 nemethWord 作答。
//   看得到的內容照 toText 的規則（附圖、表格照版面整理的設定；常用詞句用點字卷的字）；
//   算式寫成 Word 數學式（mathml-omml.js）；h1／h2／h3＝標題 1～3（NVDA 按 H、1～3 跳題）；
//   整份限制編輯成唯讀（不設密碼，只防讀題時改到）；一定要寫 compatibilityMode 15，不然 Word 用相容模式開。
// docs/notes/vtdoc-docx.md
(function () {
  'use strict';
  const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
  const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  const load = src => window.loadScript ? window.loadScript(src) : new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`) && window.JSZip) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('無法載入：' + src));
    document.head.appendChild(s);
  });

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function hiddenUp(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (e.hasAttribute('hidden') || e.tagName === 'TEMPLATE' || e.tagName === 'HEAD') return true;
    }
    return false;
  }

  // ---- 一段裡的內容 → w:r／m:oMath ----
  function makeInline(opt, stats) {
    function textRun(t, rp) {
      t = t.replace(/[\u200b\u2060\ufeff]/g, '');
      if (!t) return '';
      return `<w:r>${rp ? '<w:rPr>' + rp + '</w:rPr>' : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
    }
    function math(el) {
      stats.math++;
      let mml = el.querySelector('math');
      const tex = el.dataset.tex || el.textContent.replace(/^\s*\\\(|\\\)\s*$/g, '');
      try {
        if (!mml && opt.texToMml) {
          const s = opt.texToMml(tex);
          mml = new DOMParser().parseFromString(s, 'application/xml').documentElement;
        }
        if (!mml) throw new Error('沒有 MathML');
        // MathJax 畫不出來的（大括號沒配對…）是 merror，裡面是英文錯誤訊息：放 LaTeX 原文，不要讓學生讀到錯誤訊息
        if (mml.querySelector('merror') || mml.localName === 'merror') throw new Error('LaTeX 有錯');
        // 不認得的指令（辨識成 \cdotb 這種黏在一起的）MathJax 畫成紅字原始碼，不是 merror
        if ([...mml.querySelectorAll('mtext')].some(t => t.getAttribute('mathcolor') === 'red' && /^\\/.test(t.textContent))) throw new Error('不認得的指令');
        const o = window.vitoolsOmml.toOmml(mml);
        if (!o) throw new Error('空的算式');
        if (stats.items) stats.items.push({ tex, mml: mml.outerHTML });
        return `<m:oMath>${o}</m:oMath>`;
      } catch (e) {
        stats.failed.push(tex);
        return textRun(tex);
      }
    }
    function walk(node, rp) {
      let s = '';
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { s += textRun(n.nodeValue, rp); continue; }
        if (n.nodeType !== 1) continue;
        const tag = n.tagName.toLowerCase();
        if (n.hasAttribute('hidden') || tag === 'template' || tag === 'script' || tag === 'figure') continue;
        if (n.classList.contains('vt-phrase')) { s += textRun(n.dataset.pb || '', rp); continue; }
        if (n.classList.contains('vt-math')) { s += math(n); continue; }
        if (tag === 'math') {   // 沒包在 vt-math 裡的 MathML
          stats.math++;
          try { s += `<m:oMath>${window.vitoolsOmml.toOmml(n)}</m:oMath>`; } catch (e) { stats.failed.push(n.textContent); s += textRun(n.textContent, rp); }
          continue;
        }
        if (tag === 'br') { s += '<w:r><w:br/></w:r>'; continue; }
        const lang = n.getAttribute('lang');
        let rp2 = rp;
        if (lang && /^en/i.test(lang)) rp2 = (rp || '').replace(/<w:lang [^>]*\/>/, '') + '<w:lang w:val="en-US"/>';
        if (tag === 'b' || tag === 'strong') rp2 = (rp2 || '') + '<w:b/>';
        s += walk(n, rp2);
      }
      return s;
    }
    return walk;
  }

  function para(style, inner, extra) {
    const ppr = (style ? `<w:pStyle w:val="${style}"/>` : '') + (extra || '');
    return `<w:p>${ppr ? '<w:pPr>' + ppr + '</w:pPr>' : ''}${inner}</w:p>`;
  }

  // ---- 表格：HTML 的 colspan／rowspan → gridSpan／vMerge ----
  function tableXml(t, walk) {
    const rows = [...t.querySelectorAll('tr')].filter(tr => tr.closest('table') === t);
    const grid = [];   // grid[r][c] = { cell, start, span }
    rows.forEach((tr, r) => {
      grid[r] = grid[r] || [];
      let c = 0;
      for (const cell of tr.children) {
        if (!/^(TD|TH)$/.test(cell.tagName)) continue;
        while (grid[r][c]) c++;
        const cs = Math.max(1, cell.colSpan || 1), rs = Math.max(1, cell.rowSpan || 1);
        for (let i = 0; i < rs; i++) {
          grid[r + i] = grid[r + i] || [];
          grid[r + i][c] = { cell, start: i === 0, span: cs, rs };
          for (let j = 1; j < cs; j++) grid[r + i][c + j] = { skip: true };
        }
        c += cs;
      }
    });
    const ncol = Math.max(1, ...grid.map(g => g.length));
    const w = Math.floor(9000 / ncol);
    const hrow = t.dataset.hrow === '1' || (t.dataset.hrow == null && rows[0] && [...rows[0].children].every(c => c.tagName === 'TH'));
    let x = '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>' +
      ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('') +
      '</w:tblBorders><w:tblLook w:val="04A0"/></w:tblPr><w:tblGrid>';
    for (let c = 0; c < ncol; c++) x += `<w:gridCol w:w="${w}"/>`;
    x += '</w:tblGrid>';
    grid.forEach((g, r) => {
      x += '<w:tr>' + (r === 0 && hrow ? '<w:trPr><w:tblHeader/></w:trPr>' : '');
      for (let c = 0; c < ncol; c++) {
        const s = g[c];
        if (s && s.skip) continue;
        let pr = `<w:tcW w:w="${w * (s ? s.span : 1)}" w:type="dxa"/>`;
        if (s && s.span > 1) pr += `<w:gridSpan w:val="${s.span}"/>`;
        if (s && s.rs > 1) pr += s.start ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>';
        let body = '';
        if (s && s.start) {
          const rp = s.cell.tagName === 'TH' ? '<w:b/>' : '';
          body = walk(s.cell, rp);
        }
        x += `<w:tc><w:tcPr>${pr}</w:tcPr><w:p>${body}</w:p></w:tc>`;
      }
      x += '</w:tr>';
    });
    return x + '</w:tbl>';
  }

  const BLOCKS = 'h1,h2,h3,p,table,figure.vt-score';

  // 中繼檔（vitoolsVtdoc.parse 的結果）→ document.xml 的 body
  function bodyXml(v, opt, stats) {
    const main = v.doc.querySelector('main') || v.doc.body;
    const walk = makeInline(opt, stats);
    const out = [];
    for (const el of main.querySelectorAll(BLOCKS)) {
      if (hiddenUp(el)) continue;
      const tag = el.tagName.toLowerCase();
      if (tag === 'figure') {   // 譜例（同 toText）
        if (el.dataset.how !== 'none') out.push(para(null, `<w:r><w:t>［譜例］</w:t></w:r>`));
        continue;
      }
      if (el.closest('table') && tag !== 'table') continue;
      if (el.closest('figure')) continue;
      if (tag === 'table') {
        stats.tables++;
        const cap = el.querySelector(':scope > caption');
        if (cap) out.push(para(null, walk(cap)));
        out.push(tableXml(el, walk));
        out.push(para(null, ''));   // Word 兩個表格不能直接相連
        continue;
      }
      const style = tag === 'h1' ? 'Heading1' : tag === 'h2' ? 'Heading2' : tag === 'h3' ? 'Heading3' : null;
      let extra = '';
      if (!style && el.classList.contains('vt-opt')) extra = '<w:ind w:left="480"/>';
      else if (!style && el.classList.contains('vt-item')) extra = '<w:ind w:left="480"/>';
      if (style === 'Heading3') stats.questions++;
      // 題組：第一個元素前面多一點間距
      const g = el.closest('section.vt-group');
      if (g && !stats._grp.has(g)) { stats._grp.add(g); if (!style) extra += '<w:spacing w:before="240"/>'; }
      const inner = walk(el);
      if (!inner && !style) continue;
      out.push(para(style, inner, extra));
    }
    return out.join('');
  }

  function stylesXml() {
    const hd = (id, name, lvl, sz, before) =>
      `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>` +
      `<w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="60"/><w:outlineLvl w:val="${lvl}"/></w:pPr>` +
      `<w:rPr><w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`;
    return XML + `<w:styles ${W}>` +
      '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="標楷體" w:cs="Times New Roman"/>' +
      '<w:sz w:val="28"/><w:szCs w:val="28"/><w:lang w:val="en-US" w:eastAsia="zh-TW" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      hd('Heading1', 'heading 1', 0, 36, 0) + hd('Heading2', 'heading 2', 1, 30, 360) + hd('Heading3', 'heading 3', 2, 28, 300) +
      '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>' +
      '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      '</w:styles>';
  }

  function settingsXml(lock) {
    return XML + `<w:settings ${W} ${M}>` +
      (lock ? '<w:documentProtection w:edit="readOnly" w:enforcement="1"/>' : '') +
      '<w:defaultTabStop w:val="480"/>' +
      '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>' +
      '<m:mathPr><m:mathFont m:val="Cambria Math"/><m:defJc m:val="left"/><m:dispDef/></m:mathPr>' +
      '<w:themeFontLang w:val="en-US" w:eastAsia="zh-TW"/></w:settings>';
  }

  function coreXml(title) {
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return XML + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${esc(title || '')}</dc:title><dc:creator>vi-tools 版面整理</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>` +
      '</cp:coreProperties>';
  }

  const CT = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '</Types>';
  const RELS = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>';
  const DOCRELS = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
    '</Relationships>';

  // opt.texToMml(tex)：沒有 MathML 的算式用它轉（版面整理傳 MathJax.tex2mml）；opt.lock：唯讀（預設 true）
  // 回傳 { blob, stats: { math, failed: [LaTeX…], tables, questions } }
  async function build(v, opt = {}) {
    if (!window.vitoolsOmml) throw new Error('沒有載入 mathml-omml.js');
    if (!window.JSZip) await load(JSZIP);
    const stats = { math: 0, failed: [], tables: 0, questions: 0, _grp: new Set(), items: opt.keepXml ? [] : undefined };
    const body = bodyXml(v, opt, stats);
    delete stats._grp;
    const title = (v.meta && v.meta.title) || (v.doc.querySelector('title') || {}).textContent || '';
    const doc = XML + `<w:document ${W} ${M} ${R}><w:body>${body}` +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>' +
      '</w:body></w:document>';
    const zip = new JSZip();
    zip.file('[Content_Types].xml', CT);
    zip.file('_rels/.rels', RELS);
    zip.file('word/_rels/document.xml.rels', DOCRELS);
    zip.file('word/document.xml', doc);
    zip.file('word/styles.xml', stylesXml());
    zip.file('word/settings.xml', settingsXml(opt.lock !== false));
    zip.file('docProps/core.xml', coreXml(title));
    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
    return { blob, stats, xml: opt.keepXml ? doc : undefined };
  }

  window.vitoolsVtdocDocx = { build };
})();

// 版面整理直接開原始文件（不用辨識套件）：PDF、圖檔、Word、純文字 → 中繼檔（.vtdoc.html，規格 docs/notes/vtdoc.md）。
//   有開 vi-tools 辨識套件時，PDF／圖檔交給它整份辨識（haodian-ocr.js 的 doc），這裡是沒有辨識套件時用的：
//   - PDF：讀文字層，一行一行接成段落，照開頭判斷類型（題號→題目、(A)→選項、一、→大題），帶原卷與位置（data-box）
//          算式不會辨識（PDF 文字層的算式多半是亂的），在版面整理拉框「辨識成一個算式」
//   - 圖檔：帶原卷（每頁一張）；有網頁版文字辨識（ocr-web.js）就辨識文字，沒有就在版面整理拉框新增
//   - PDF 的掃描頁（沒有文字層）、附圖裡的字（文字層讀不到）：有網頁版文字辨識就用它
//     opt.ocr(canvas, what) → [{ box:[x0,y0,x1,y1]（canvas 像素）, text, score }]（版面整理傳進來，沒有就不辨識）
//   - Word（.docx）、純文字：照段落判斷類型，沒有原卷
//   await vitoolsVtdocBuild.fromFiles(files, { onProgress(msg) }) → { html, name, note }
(function () {
  'use strict';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
  const PDF_EMBED_MAX = 15 * 1024 * 1024;   // 同辨識套件：超過就改放每頁圖
  const PAGE_SIDE = 1600;                    // 每頁圖的長邊（同辨識套件）
  const IMG_EXT = /\.(png|jpe?g|gif|bmp|webp)$/i;

  const load = window.loadScript || (src => new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('無法載入：' + src));
    document.head.appendChild(s);
  }));
  function pdfReady() {
    return window.pdfjsLib ? Promise.resolve() : load(PDFJS + 'pdf.min.js').then(() => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    });
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function attr(s) { return esc(s).replace(/"/g, '&quot;'); }
  function b64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function sha256(u8) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', u8).then(h => [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''));
  }
  function now() {
    const d = new Date(), z = -d.getTimezoneOffset(), p = n => String(Math.abs(n)).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' +
      p(d.getSeconds()) + (z >= 0 ? '+' : '-') + p(Math.floor(Math.abs(z) / 60)) + ':' + p(Math.abs(z) % 60);
  }
  function baseName(n) { return String(n || '文件').replace(/\.[^.]+$/, ''); }

  // ---------- 一行文字 → 類型（跟辨識套件的自動分區塊同樣的開頭判斷，簡化版） ----------
  // 題號：前面可以有作答括號「( )1.」「（　）1.」「()1.」
  const RE_Q = /^\s*(?:[(（][\s　]*[)）]\s*)?(\d{1,3})\s*[.．、](?!\d)/;
  const RE_OPT = /^\s*(?:[（(]\s*([A-EＡ-Ｅ])\s*[)）]|([①-⑩]))/;
  const RE_SEC = /^\s*[一二三四五六七八九十]{1,3}\s*[、.．]/;
  // 題組說明：「42-43題」「第 42～43 題」「（42-43題）」開頭（「回答第 11～13 題」寫在句子裡的照舊按 T）
  const RE_GRP = /^\s*[(（【]?\s*第?\s*(\d{1,3})\s*[-－–—−~～〜至到]\s*(\d{1,3})\s*題\s*(?:為題組)?\s*[)）】]?\s*[:：]?/;
  const RE_ITEM = /^\s*(?:[（(]\s*(?:\d{1,2}|[甲乙丙丁戊己庚辛]|[一二三四五六七八九十])\s*[)）]|[⑴-⒇])/;
  function kindOf(t) {
    if (RE_GRP.test(t)) return 'grp';
    if (RE_Q.test(t)) return 'q';
    if (RE_OPT.test(t)) return 'opt';
    if (RE_SEC.test(t)) return 'h2';
    if (RE_ITEM.test(t)) return 'item';
    return 'p';
  }
  function optLabel(t) {
    const m = t.match(RE_OPT);
    if (!m) return '';
    if (m[1]) return String.fromCharCode(m[1].charCodeAt(0) > 0xff ? m[1].charCodeAt(0) - 0xfee0 : m[1].charCodeAt(0));
    return m[2];
  }
  // 一行好幾個選項「(A) 3 (B) 4 (C) 5」→ 拆開；題目和選項寫在同一段的「1. 若…？ (A)… (B)…」→ 題目＋選項
  //   選項標記要照順序（A、B、C…），至少兩個，才拆（題目裡提到「(A)」不會被拆）
  function splitOpts(t) {
    const parts = t.split(/\s*(?=[（(]\s*[A-EＡ-Ｅ]\s*[)）])/).filter(s => s.trim());
    const head = RE_OPT.test(parts[0]) ? [] : [parts.shift()];
    if (parts.length < 2) return [t];
    // 標記要連續（A B C D，或一行只有 C D）
    const c0 = RE_OPT.test(parts[0]) ? optLabel(parts[0]).charCodeAt(0) : 0;
    const ok = c0 >= 65 && parts.every((s, k) => RE_OPT.test(s) && optLabel(s) === String.fromCharCode(c0 + k));
    return ok ? head.concat(parts) : [t];
  }

  // 段落清單 [{ text, kind?, page?, box? }] → <main> 的內容（題目包成 section，選項放在題目裡）
  function bodyHtml(paras) {
    const out = [];
    let inQ = false, page = 1, title = false, n = 0, grpEnd = 0;
    const close = () => { if (inQ) { out.push('</section>'); inQ = false; } };
    const closeGrp = () => { close(); if (grpEnd) { out.push('</section>'); grpEnd = 0; } };
    paras.forEach(p => {
      if (p.page && p.page > page) {
        close();
        for (let k = page + 1; k <= p.page; k++) out.push(`<hr class="vt-page" data-page="${k}" aria-hidden="true">`);
        page = p.page;
      }
      const box = p.box ? ` data-box="${p.page} ${p.box.map(v => v.toFixed(4)).join(' ')}"` : '';
      const blk = p.page ? ` data-blk="p${p.page}-b${n++}"` : '';
      if (p.fig && p.fig.score) {   // 譜例：輸出方式＝轉點字樂譜（還沒有 MusicXML 時文字轉點字標「［譜例］」），框裡的字（速度、方框記號）留著當標籤
        const f = p.fig, W = f.box[2] - f.box[0], H = f.box[3] - f.box[1];
        const lis = f.labels.map(l => `<li data-x="${Math.round((l.cx - f.box[0]) / W * f.w)}" data-y="${Math.round((l.cy - f.box[1]) / H * f.h)}">${esc(l.text)}</li>`).join('');
        out.push(`<figure class="vt-score" data-how="braille"${blk}${box}><img src="${f.src}" alt="譜例">` +
          (lis ? `<ul class="vt-labels" hidden>${lis}</ul>` : '') + '</figure>');
        return;
      }
      if (p.fig) {   // 附圖：輸出方式＝標附圖、做觸圖；圖裡的字當標籤（座標是圖的像素）
        const f = p.fig, W = f.box[2] - f.box[0], H = f.box[3] - f.box[1];
        const alt = f.labels.length ? '圖中文字：' + f.labels.map(l => l.text).join('、') : '附圖';
        const lis = f.labels.map(l => `<li data-x="${Math.round((l.cx - f.box[0]) / W * f.w)}" data-y="${Math.round((l.cy - f.box[1]) / H * f.h)}">${esc(l.text)}</li>`).join('');
        out.push(`<figure class="vt-fig" data-how="mark" data-tactile="1"${blk}${box}><img src="${f.src}" alt="${attr(alt)}">` +
          (lis ? `<ul class="vt-labels" hidden>${lis}</ul>` : '') + '</figure>');
        return;
      }
      const kind = p.kind || kindOf(p.text);
      // 題組：說明＋文章＋題目，到說明寫的最後一題為止（題號超過、遇到大題就結束）
      if (grpEnd && (kind === 'h2' || (kind === 'q' && +((p.text.match(RE_Q) || [])[1] || 0) > grpEnd))) closeGrp();
      if (kind === 'grp') {
        closeGrp();
        const m = RE_GRP.exec(p.text) || /(\d{1,3})\s*[-－–—−~～〜至到]\s*(\d{1,3})/.exec(p.text);
        grpEnd = m ? +m[2] : 0;
        out.push('<section class="vt-group">');
        out.push(`<p${blk}${box}>${esc(p.text)}</p>`);
        return;
      }
      // 文字裡的 \( LaTeX \)（Word 的 EQ 分數、線段）→ 算式元素
      const tx = p.text.split(/\\\((.+?)\\\)/).map((x, k) => k % 2 ? `<span class="vt-math" data-tex="${attr(x.trim())}">\\(${esc(x.trim())}\\)</span>` : esc(x)).join('');
      if (!title && kind === 'p' && !out.length && p.text.length <= 60) { out.push(`<h1${blk}${box}>${tx}</h1>`); title = true; return; }
      if (kind === 'h2') { closeGrp(); out.push(`<h2 class="vt-section"${blk}${box}>${tx}</h2>`); return; }
      if (kind === 'q') {
        close();
        const m = p.text.match(RE_Q);
        out.push(`<section class="vt-q" data-num="${m ? m[1] : ''}"${blk}${box}><h3>${tx}</h3>`);
        inQ = true;
        return;
      }
      // 題組裡、題目前面的文章：不要放進上一題（說明後面第一題之前）
      if (grpEnd && !inQ && kind === 'p') { out.push(`<p class="vt-passage"${blk}${box}>${tx}</p>`); return; }
      if (kind === 'opt') { out.push(`<p class="vt-opt" data-label="${attr(optLabel(p.text))}"${blk}${box}>${tx}</p>`); return; }
      if (kind === 'item') { out.push(`<p class="vt-item"${blk}${box}>${tx}</p>`); return; }
      out.push(`<p${blk}${box}>${tx}</p>`);
    });
    closeGrp();
    return out.join('\n');
  }

  const STYLE = "body{font-family:'Microsoft JhengHei',sans-serif;font-size:20px;line-height:2;max-width:860px;margin:0 auto;padding:24px;color:#111;background:#fff}" +
    'h1{font-size:1.4em}h2{font-size:1.2em;border-bottom:2px solid #036;color:#036;margin-top:1.6em}' +
    'h3{font-size:1em;margin:1.2em 0 .3em}.vt-opt{margin:.2em 0 .2em 1.5em}hr.vt-page{border:0;border-top:1px dashed #bbb}@media print{body{font-size:14pt}}';

  function makeDoc(title, source, body, tail, note) {
    const t = now();
    const meta = { format: 'vtdoc', version: 1, title, subject: '', source, created: t, modified: t,
      history: [{ tool: '版面整理', time: t, note }] };
    if (!source) delete meta.source;
    return '<!DOCTYPE html>\n<html lang="zh-Hant">\n<head>\n<meta charset="utf-8">\n<meta name="generator" content="vtdoc 1">\n' +
      `<title>${esc(title)}</title>\n<script type="application/json" id="vtdoc-meta">${JSON.stringify(meta).replace(/</g, '\\u003c')}</script>\n` +
      `<style>${STYLE}</style>\n</head>\n<body>\n<main>\n${body}\n</main>\n${tail || ''}</body>\n</html>\n`;
  }
  function titleOf(paras, name) {
    const p = paras.find(x => x.text.trim());
    return p && p.text.length <= 60 && kindOf(p.text) === 'p' ? p.text.trim() : baseName(name);
  }

  // ---------- PDF ----------
  // 一頁的文字層 → 行 [{ text, box:[x0,y0,x1,y1] }]（頁面比例），照閱讀順序（兩欄：先左欄再右欄）
  function pageLines(pg) {
    const vp = pg.getViewport({ scale: 1 });
    return pg.getTextContent().then(tc => {
      const its = [];
      tc.items.forEach(it => {
        // 空格自己一塊（Word 轉的 PDF 常這樣）：不當成字，記在前一塊後面，接行時英文字之間補回空格
        if (it.str && !it.str.trim()) { if (its.length) its[its.length - 1].sp = true; return; }
        if (!it.str) return;
        const e = it.transform[4], f = it.transform[5];
        const h = it.height || Math.hypot(it.transform[2], it.transform[3]);
        const r = vp.convertToViewportRectangle([e, f, e + (it.width || 0), f + h]);
        its.push({ s: it.str, b: [Math.min(r[0], r[2]) / vp.width, Math.min(r[1], r[3]) / vp.height,
          Math.max(r[0], r[2]) / vp.width, Math.max(r[1], r[3]) / vp.height] });
      });
      const chars = its.reduce((n, x) => n + x.s.trim().length, 0);
      stackFractions(its);
      const g = gutter(its);
      its.forEach(x => { x.col = colOf(x.b, g); });
      // 跨過分界、左右兩塊緊接著（間隔不到字高的 0.4）的（置中的標題、頁尾）是同一行，不分欄
      if (g != null) {
        const sameRow = (a, b) => Math.min(a.b[3], b.b[3]) - Math.max(a.b[1], b.b[1]) > 0.5 * Math.min(a.b[3] - a.b[1], b.b[3] - b.b[1]);
        for (let changed = true; changed;) {
          changed = false;
          its.forEach(a => {
            if (a.col !== 1) return;
            its.forEach(b => {
              if (b.col === 1 || !sameRow(a, b) || b.b[0] - a.b[2] > 0.4 * (a.b[3] - a.b[1]) || b.b[0] < a.b[0]) return;
              if (a.col !== 0 || b.col !== 0) { a.col = 0; b.col = 0; changed = true; }
            });
          });
          its.forEach(b => {
            if (b.col !== 2) return;
            its.forEach(a => { if (a.col === 0 && sameRow(a, b) && b.b[0] - a.b[2] <= 0.4 * (a.b[3] - a.b[1]) && b.b[0] >= a.b[0]) { b.col = 0; changed = true; } });
          });
        }
      }
      const rows = [];
      // 正常大小的字先分行、小字（上下標、分數）最後再併進去：上標位置比較高，先拿它開一行的話，前半「1－(」會變成另一行
      const hs = its.map(x => x.b[3] - x.b[1]).sort((p, q) => p - q), med = hs[hs.length >> 1] || 0;
      const small = x => x.b[3] - x.b[1] < 0.85 * med ? 1 : 0;
      its.sort((x, y) => small(x) - small(y) || (x.b[1] + x.b[3]) - (y.b[1] + y.b[3])).forEach(x => {
        // 同一行：同一欄、垂直方向重疊一半以上；有好幾列都重疊時（公式表裡旁邊的分數比較高），選左右最靠近的那一列
        const dx = l => Math.min(...l.its.map(y => Math.max(0, x.b[0] - y.b[2], y.b[0] - x.b[2])));
        let ln = null, best = Infinity;
        rows.forEach(l => {
          if (l.col !== x.col || !(Math.min(l.hi, x.b[3]) - Math.max(l.lo, x.b[1]) > 0.5 * Math.min(l.hi - l.lo, x.b[3] - x.b[1]))) return;
          const d = dx(l);
          if (d < best) { best = d; ln = l; }
        });
        if (ln) { ln.its.push(x); ln.lo = Math.min(ln.lo, x.b[1]); ln.hi = Math.max(ln.hi, x.b[3]); }
        else rows.push({ its: [x], lo: x.b[1], hi: x.b[3], col: x.col });
      });
      // 再照左右切開：隔太遠（頁寬 6% 以上）的是不同的行（表格的兩格、圖旁邊的字）。
      //   原本是「靠近已經在這一行的字才併」，跟處理順序有關：斜體 a、b、c 比其他字高一點先開了行，「c＝(2³)⁴」被分到別段
      const lines = [];
      rows.forEach(r => {
        r.its.sort((x, y) => x.b[0] - y.b[0]);
        let cur = null, right = -1;
        r.its.forEach(x => {
          if (!cur || x.b[0] - right >= 0.06) { cur = { its: [], lo: x.b[1], hi: x.b[3], col: r.col }; lines.push(cur); right = -1; }
          cur.its.push(x); cur.lo = Math.min(cur.lo, x.b[1]); cur.hi = Math.max(cur.hi, x.b[3]); right = Math.max(right, x.b[2]);
        });
      });
      const out = lines.map(l => {
        l.its.sort((x, y) => x.b[0] - y.b[0]);
        const r = lineText(l.its, l.lo, l.hi);
        // 行裡隔一個字寬以上的地方（漫畫並排的對話框、圖裡左右兩個標籤）：記下切開的各段，收進附圖時一段一個標籤
        const parts = splitParts(l.its);
        if (parts.length > 1) r.parts = parts.map(p => lineText(p, Math.min(...p.map(x => x.b[1])), Math.max(...p.map(x => x.b[3])))).filter(p => p.text);
        return Object.assign(r, { col: l.col });
      }).filter(l => l.text);
      return { lines: order(out), chars, gutter: g };
    });
  }
  // 一行的字塊（左到右排好）→ 切成幾段：左右隔一個字寬以上、或上下沒有真的在同一行（分行時上下錯開的字會連鎖接成一行，
  //   漫畫右邊「您剛剛拿的」「那筆錢還差」上下兩行被接在一起）。每段左到右排好
  function splitParts(its) {
    const hs = its.map(x => x.b[3] - x.b[1]).sort((p, q) => p - q), h = hs[hs.length >> 1];
    const parts = [];
    its.forEach(x => {
      const p = parts.find(p => { const y = p[p.length - 1]; return x.b[0] - y.b[2] < 0.8 * h &&
        Math.min(x.b[3], y.b[3]) - Math.max(x.b[1], y.b[1]) > 0.5 * Math.min(x.b[3] - x.b[1], y.b[3] - y.b[1]); });
      if (p) p.push(x); else parts.push([x]);
    });
    return parts;
  }
  // 一行（左到右排好的字塊）→ { text, box }：上下標寫成算式、英數字之間補空白
  function lineText(its, lo, hi) {
        let t = '';
        // 英數字之間：PDF 裡真的隔開（超過字高的 1/4）才補空白；「1 1 2學年度」這種一字一塊的接回去
        let prev = null, base = null, last = null;   // base：上下標前面那個正常大小的字；last：剛寫的上下標
        its.forEach(x => {
          const gap = prev ? x.b[0] - prev.b[2] : 0, h = x.b[3] - x.b[1];
          // 用上下標排出來的 a₁、10⁸、(x＋8)²：寫成算式，不然文字層讀成 a1、108
          const kind = scriptKind(base, prev, x);
          if (kind) {
            const s = texOf(x.s.trim());
            if (kind === 'sup' && /^'+$/.test(s)) {   // P′：LaTeX 的撇號，不寫成上標
              const b = /\\\)$/.test(t) ? '' : scriptBase(t);
              if (b !== null) {
                t = b ? t.slice(0, t.length - b.length) + '\\(' + texOf(b) + s + '\\)' : t.slice(0, -2) + s + '\\)';
                last = null; prev = x; return;
              }
            }
            if (last && last.kind === kind && prev === last.it) {   // 同一個上下標分成好幾塊（r^{n－1}）
              t = t.slice(0, -3) + s + '}\\)';
              last.it = x; prev = x; return;
            }
            const op = kind === 'sup' ? '^' : '_';
            let done = false;
            if (/\\\)$/.test(t)) { t = t.slice(0, -2) + op + '{' + s + '}\\)'; done = true; }   // 接在前一個算式後面（a_{n}^{2}）
            else {
              const b = scriptBase(t);
              if (b) { t = t.slice(0, t.length - b.length) + '\\(' + texOf(b) + op + '{' + s + '}\\)'; done = true; }
            }
            if (done) { last = { kind, it: x }; prev = x; return; }
          }
          last = null;
          if (t && /[A-Za-z0-9]$/.test(t) && /^[A-Za-z0-9]/.test(x.s) && gap > 0.25 * h) t += ' ';
          // 前一塊後面是空格塊：英文字、句尾標點旁邊才補（「teamwork.」「The」、「loved」「29.」）；
          //   數學卷的「2 x」「x + 2」不補，免得像算式的文字被拆成兩個算式
          else if (prev && prev.sp && (/(?:[A-Za-z]{2,}|[.,;:!?’”)])$/.test(t) && /^(?:[A-Za-z]{2,}|[‘“(])/.test(x.s) ||
            /[A-Za-z]{2,}$/.test(t) && /^\d/.test(x.s) || /\d$/.test(t) && /^[A-Za-z]{2,}/.test(x.s))) t += ' ';
          t += x.s;
          prev = x;
          base = x;
        });
        const bx = [Math.min(...its.map(x => x.b[0])), lo, Math.max(...its.map(x => x.b[2])), hi].map(v => Math.max(0, Math.min(1, v)));
        return { text: t.replace(/\s+/g, ' ').trim(), box: bx };
  }
  // ---------- 分數（2026-11-12）----------
  //   Word 的分數（EQ \f）在文字層是上下兩塊小字：分子比那一行高（113 青年 1a2：字 14、分子 10 往上 0.59）、分母同一個 x 往下。
  //   分母跟那一行重疊不到一半，原本被分到另一行（「( 3＋)÷( 2＋)」，分子分母另外一行「2 3 3 5」）。
  //   上下疊在一起、左右對齊、旁邊有比它們大的字跨過分數線的，合成一塊 \(\frac{分子}{分母}\)，放在分數線的高度
  const FRAC_PART = /^[0-9A-Za-z+\-−－＋.()（）\s\u{1D400}-\u{1D7FF}]{1,10}$/u;
  function stackFractions(its) {
    const H = x => x.b[3] - x.b[1];
    // 同一排緊接著的小塊先併成一段（分子「30」「＋」「3」是三塊）
    const cand = its.filter(x => FRAC_PART.test(x.s) && x.s.trim()).sort((p, q) => p.b[0] - q.b[0]);
    const parts = [];
    for (const x of cand) {
      const h = H(x);
      const seg = parts.find(p => Math.abs(p.b[3] - x.b[3]) < 0.15 * h && Math.max(H(p), h) < 1.25 * Math.min(H(p), h) &&
        x.b[0] - p.b[2] > -0.2 * h && x.b[0] - p.b[2] < 0.35 * h);
      if (seg) { seg.s += x.s; seg.b = [seg.b[0], Math.min(seg.b[1], x.b[1]), x.b[2], Math.max(seg.b[3], x.b[3])]; seg.items.push(x); }
      else parts.push({ s: x.s, b: x.b.slice(), items: [x] });
    }
    const used = new Set(), add = [];
    for (const a of parts) {
      if (used.has(a)) continue;
      let best = null;
      for (const b of parts) {
        if (b === a || used.has(b)) continue;
        const h = Math.min(H(a), H(b));
        if (Math.max(H(a), H(b)) > 1.4 * h) continue;
        const ov = Math.min(a.b[2], b.b[2]) - Math.max(a.b[0], b.b[0]);
        if (ov < 0.5 * Math.min(a.b[2] - a.b[0], b.b[2] - b.b[0])) continue;
        const gap = b.b[1] - a.b[3];   // a 在上：a 的基線到 b 的頂
        if (gap < -0.3 * h || gap > 0.8 * h) continue;   // 1a2：0.54
        if (!best || gap < best.gap) best = { b, gap };
      }
      if (!best) continue;
      const b = best.b, h = Math.min(H(a), H(b));
      const bar = (a.b[3] + b.b[1]) / 2;
      // 旁邊要有比它們大一號、跨過分數線的字（算式那一行），不然可能是表格裡上下兩格
      const big = its.some(c => !a.items.includes(c) && !b.items.includes(c) && H(c) >= 1.15 * h && c.b[1] < bar && c.b[3] > bar &&
        Math.min(Math.abs(c.b[2] - Math.min(a.b[0], b.b[0])), Math.abs(c.b[0] - Math.max(a.b[2], b.b[2]))) < 3 * h);
      if (!big) continue;
      used.add(a); used.add(b);
      const x0 = Math.min(a.b[0], b.b[0]), x1 = Math.max(a.b[2], b.b[2]), hh = h;
      add.push({ s: '\\(\\frac{' + texOf(a.s) + '}{' + texOf(b.s) + '}\\)', b: [x0, bar - hh / 2, x1, bar + hh / 2], frac: true });
    }
    if (!used.size) return;
    const gone = new Set([...used].flatMap(p => p.items));
    for (let i = its.length - 1; i >= 0; i--) if (gone.has(its[i])) its.splice(i, 1);
    its.push(...add);
  }

  // ---------- 上下標（2026-11-12）----------
  //   Word 用上標、下標排的 a₁、Sₙ、10⁸、(x＋8)²，文字層只是小一號的字，接起來變成 a1、108。
  //   19 份數學卷（pdf.js）量到：上標的基線比前一個字高 0.34～0.39 個字高、下標低 0.07～0.12，字級是前一個字的 6～7 成；
  //   Word 分數（EQ）的分子高 0.59，不算。字級一樣小、基線相同的（配分、註解）也不算。
  //   base：前面最後一個正常大小的字；prev：緊鄰的前一塊（上下標要緊貼著它）
  function scriptKind(base, prev, x) {
    if (!base || !prev) return null;
    if (!/^(?:[0-9A-Za-z+\-−－＋′'*]|[\u{1D400}-\u{1D7FF}]){1,4}$/u.test(x.s.trim())) return null;
    const bh = base.b[3] - base.b[1], h = x.b[3] - x.b[1];
    if (!(bh > 0) || h >= 0.85 * bh || h < 0.4 * bh) return null;
    const gap = x.b[0] - prev.b[2];
    if (gap > 0.5 * bh || gap < -0.2 * bh) return null;
    const dy = (base.b[3] - x.b[3]) / bh;   // 正的＝基線往上
    if (dy >= 0.2 && dy <= 0.5) return 'sup';
    if (dy <= -0.04 && dy >= -0.25) return 'sub';
    // 基線沒動、字只有一半大、緊貼著字母（112 鳳山 2b1 的 R₀：12.2 → 5.8）
    if (Math.abs(dy) < 0.04 && h < 0.6 * bh && gap < 0.15 * bh && x.s.trim().length <= 2 && /(?:[A-Za-z]|[\u{1D400}-\u{1D7FF}])$/u.test(prev.s)) return 'sub';
    return null;
  }
  // 上下標前面的「底」：右括號連同它的左括號 (x＋8)、一串數字 10、一個字母 a；其他（運算符號、國字）→ null
  function scriptBase(t) {
    const c = t[t.length - 1];
    const OPEN = { ')': '(', '）': '（', ']': '[' };
    if (OPEN[c]) {
      let d = 0;
      for (let i = t.length - 1; i >= 0 && t.length - i <= 40; i--) {
        const ch = t[i];
        if (ch === c || (c === ')' && ch === '）') || (c === '）' && ch === ')')) d++;
        else if (ch === OPEN[c] || (OPEN[c] === '(' && ch === '（') || (OPEN[c] === '（' && ch === '(')) { if (!--d) return t.slice(i); }
      }
      return c;
    }
    let m = /[0-9]+(?:\.[0-9]+)?$/.exec(t);   // 10、0.1
    if (m) {
      // 「( )9.5²⁰」的 9. 是題號，不是小數
      if (/\./.test(m[0]) && /^\s*(?:[(（][\s　]*[)）])?\s*$/.test(t.slice(0, m.index))) return m[0].replace(/^\d+\./, '');
      return m[0];
    }
    m = /(?:^|[^A-Za-z])((?:c|m|k|d)m)$/.exec(t);   // 單位 cm²、km²、mm³
    if (m) return m[1];
    m = /(?:[A-Za-z]|[\u{1D400}-\u{1D7FF}])$/u.exec(t);   // a、數學斜體 𝑥
    return m ? m[0] : null;
  }
  const TEX_FW = { '＋': '+', '－': '-', '−': '-', '（': '(', '）': ')', '＝': '=', '×': '\\times ', '÷': '\\div ', '′': "'" };
  function texOf(s) {
    // NFKC：全形數字、數學斜體 𝑥 → x；裡面已經是算式的（(\(\frac{1}{2}\))²）拿掉 \( \)
    return s.replace(/\\\(|\\\)/g, '').replace(/[\u{1D400}-\u{1D7FF}０-９]/gu, c => c.normalize('NFKC'))
      .replace(/[＋－−（）＝×÷′]/g, c => TEX_FW[c]).replace(/\s+/g, ' ').trim();
  }

  // 兩欄的分界（頁面比例的 x）：頁面中間找一條幾乎沒有字跨過、左右兩邊都有不少字的直線；不是兩欄 → null
  // 網頁版文字辨識的結果（canvas 像素）→ 行：同一欄、上下重疊一半以上的片段接成一行，兩欄的頁先左欄再右欄
  function ocrLines(res, W, H) {
    const its = res.map(r => ({ s: r.text, b: [r.box[0] / W, r.box[1] / H, r.box[2] / W, r.box[3] / H] }));
    const g = gutter(its);
    its.forEach(x => { x.col = colOf(x.b, g); });
    its.sort((a, b) => a.b[1] - b.b[1]);
    const rows = [];
    its.forEach(x => {
      const h = x.b[3] - x.b[1];
      const r = rows.find(r => r.col === x.col && Math.min(r.b[3], x.b[3]) - Math.max(r.b[1], x.b[1]) > 0.5 * Math.min(h, r.b[3] - r.b[1]));
      if (r) { r.its.push(x); r.b = [Math.min(r.b[0], x.b[0]), Math.min(r.b[1], x.b[1]), Math.max(r.b[2], x.b[2]), Math.max(r.b[3], x.b[3])]; }
      else rows.push({ col: x.col, b: x.b.slice(), its: [x] });
    });
    const lines = rows.map(r => {
      r.its.sort((a, b) => a.b[0] - b.b[0]);
      let t = '';
      r.its.forEach((x, k) => {
        const gap = k ? x.b[0] - r.its[k - 1].b[2] : 0, h = x.b[3] - x.b[1];
        if (t && (gap > 0.6 * h || (/[A-Za-z0-9]$/.test(t) && /^[A-Za-z0-9]/.test(x.s)))) t += ' ';
        t += x.s;
      });
      return { text: t.replace(/\s+/g, ' ').trim(), box: r.b, col: r.col };
    }).filter(l => l.text);
    return { lines: order(lines), gutter: g };
  }
  function pageCanvas(pg, side) {
    const vp1 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: side / Math.max(vp1.width, vp1.height) });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const cx = cv.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    return pg.render({ canvasContext: cx, viewport: vp }).promise.then(() => cv);
  }

  function gutter(its) {
    let best = null;
    for (let g = 0.3; g <= 0.7; g += 0.005) {
      let L = 0, R = 0, X = 0;
      its.forEach(x => { if (x.b[2] <= g + 0.002) L++; else if (x.b[0] >= g - 0.002) R++; else X++; });
      if (L < 8 || R < 8 || X > Math.max(2, 0.04 * its.length)) continue;
      const score = X * 10 + Math.abs(g - 0.5);
      if (!best || score < best.score) best = { g, score };
    }
    return best ? best.g : null;
  }
  // 0＝跨兩欄（或不是兩欄）、1＝左欄、2＝右欄
  function colOf(b, g) {
    if (g == null) return 0;
    if (b[2] <= g + 0.01) return 1;
    if (b[0] >= g - 0.01) return 2;
    return 0;
  }
  // 一頁裡內嵌的圖片 → 框 [x0,y0,x1,y1]（頁面比例）；太小（圖示、裝飾）、太大（整頁掃描、底圖）的不算，重疊的併成一張
  async function imageBoxes(pg) {
    const vp = pg.getViewport({ scale: 1 });
    const ops = await pg.getOperatorList();
    const O = pdfjsLib.OPS;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    let ctm = [1, 0, 0, 1, 0, 0];
    const st = [], out = [];
    const PAINT = new Set([O.paintImageXObject, O.paintInlineImageXObject, O.paintJpegXObject].filter(x => x != null));
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === O.save) st.push(ctm);
      else if (fn === O.restore) ctm = st.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.transform) ctm = mul(ctm, a);
      else if (fn === O.paintFormXObjectBegin) { st.push(ctm); if (a && a[0]) ctm = mul(ctm, a[0]); }
      else if (fn === O.paintFormXObjectEnd) ctm = st.pop() || [1, 0, 0, 1, 0, 0];
      else if (PAINT.has(fn)) {
        const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) =>
          vp.convertToViewportPoint(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]));
        const xs = pts.map(p => p[0] / vp.width), ys = pts.map(p => p[1] / vp.height);
        const b = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(1, Math.max(...xs)), Math.min(1, Math.max(...ys))];
        const area = (b[2] - b[0]) * (b[3] - b[1]);
        if (area > 0.003 && area < 0.6) out.push(b);
      }
    }
    // 重疊或幾乎相連的併起來（一張圖切成好幾塊存的 PDF）
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < out.length && !changed; i++) {
        for (let j = i + 1; j < out.length; j++) {
          const a = out[i], b = out[j];
          if (a[0] <= b[2] + 0.005 && b[0] <= a[2] + 0.005 && a[1] <= b[3] + 0.005 && b[1] <= a[3] + 0.005) {
            out[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
            out.splice(j, 1);
            changed = true;
            break;
          }
        }
      }
    }
    return out;
  }
  // 一頁的附圖：內嵌圖片＋線條畫的圖
  async function figBoxes(pg, lines) {
    const imgs = await imageBoxes(pg).catch(() => []);
    const vec = await vectorBoxes(pg, lines || [], imgs).catch(() => []);
    return imgs.concat(vec);
  }
  // 一頁裡用線條畫的圖（Word 的 EMF／繪圖物件存成 PDF 後是向量，不是圖片）→ 框 [x0,y0,x1,y1]（頁面比例）
  //   畫的東西（stroke／fill）依位置靠近的併成一群；一群裡要有斜線或曲線才算圖——只有水平、垂直線的是底線、算式的上橫線、
  //   作答空格、表格格線、分欄線。群的框裡有一行字是三個國字以上或超過 14 字的，是文字框（例：框起來的作圖步驟），不算；太小（寬或高 < 2.5%）、太大（> 半頁）不算。
  //   框再往外收附近的短字（A、B、∠1、圖(一)，4 字以內）當圖中文字；已經是圖片的地方不重複
  async function vectorBoxes(pg, lines, imgs) {
    const vp = pg.getViewport({ scale: 1 });
    const ops = await pg.getOperatorList();
    const O = pdfjsLib.OPS;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const PAINT = new Set([O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].filter(x => x != null));
    let ctm = [1, 0, 0, 1, 0, 0], pend = null;
    const st = [], shapes = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === O.save) st.push(ctm);
      else if (fn === O.restore) ctm = st.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.transform) ctm = mul(ctm, a);
      else if (fn === O.paintFormXObjectBegin) { st.push(ctm); if (a && a[0]) ctm = mul(ctm, a[0]); }
      else if (fn === O.paintFormXObjectEnd) ctm = st.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.constructPath) {
        const [pops, pargs] = a;
        let k = 0, cur = null, slant = false, curve = false;
        const P = [], sl = [], hz = [];
        const pt = (x, y) => { const p = vp.convertToViewportPoint(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]); return [p[0] / vp.width, p[1] / vp.height]; };
        for (const op of pops) {
          const n = op === O.rectangle ? 4 : op === O.curveTo ? 6 : (op === O.curveTo2 || op === O.curveTo3) ? 4 : op === O.closePath ? 0 : 2;
          const v = pargs.slice(k, k + n); k += n;
          if (op === O.rectangle) { const p0 = pt(v[0], v[1]), p1 = pt(v[0] + v[2], v[1] + v[3]); P.push(p0, p1); cur = p0; continue; }
          if (op === O.closePath) continue;
          const q = [];
          for (let j = 0; j < v.length; j += 2) q.push(pt(v[j], v[j + 1]));
          if (op === O.curveTo || op === O.curveTo2 || op === O.curveTo3) slant = curve = true;
          else if (op === O.lineTo && cur) {
            const e = q[q.length - 1], dx = Math.abs(e[0] - cur[0]) * vp.width, dy = Math.abs(e[1] - cur[1]) * vp.height;
            if (dx > 1.5 && dy > 1.5) { slant = true; sl.push([Math.max(e[0], cur[0]), Math.min(e[1], cur[1])]); }
            else if (dy <= 1.5 && dx > 1.5) hz.push([Math.min(e[1], cur[1]), Math.min(e[0], cur[0]), Math.max(e[0], cur[0])]);
          }
          P.push(...q);
          cur = q[q.length - 1];
        }
        if (P.length) {
          const b = [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
          pend = { b, slant, curve, sl, hz };
        }
      } else if (pend && PAINT.has(fn)) { shapes.push(pend); pend = null; }
      else if (fn === O.endPath) pend = null;
    }
    // 跨大半頁的線（頁首線、分欄線）先拿掉
    const S = shapes.filter(s => s.b[2] - s.b[0] < 0.6 && s.b[3] - s.b[1] < 0.5);
    const near = (a, b, d) => a[0] <= b[2] + d && b[0] <= a[2] + d && a[1] <= b[3] + d && b[1] <= a[3] + d;
    const uni = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
    let groups = S.map(s => ({ b: s.b.slice(), slant: s.slant, curve: s.curve, sl: s.sl.slice(), hz: s.hz.slice(), n: 1 }));
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < groups.length && !changed; i++)
        for (let j = i + 1; j < groups.length; j++)
          if (near(groups[i].b, groups[j].b, 0.008)) {
            const A = groups[i], B = groups[j];
            groups[i] = { b: uni(A.b, B.b), slant: A.slant || B.slant, curve: A.curve || B.curve, sl: A.sl.concat(B.sl), hz: A.hz.concat(B.hz), n: A.n + B.n };
            groups.splice(j, 1); changed = true; break;
          }
    }
    const inside = (l, b, d = 0) => { const cx = (l.box[0] + l.box[2]) / 2, cy = (l.box[1] + l.box[3]) / 2; return cx >= b[0] - d && cx <= b[2] + d && cy >= b[1] - d && cy <= b[3] + d; };
    const plain = t => String(t || '').replace(/\s+/g, '');
    const out = [];
    for (const g of groups) {
      const b = g.b, w = b[2] - b[0], h = b[3] - b[1];
      // 算式的根號 √（一個或好幾個路徑，上下兩個根號也可能併成一群）：每一條斜線右上方不遠處都是一條橫線的左端（根號上面的橫線）——不是圖。
      //   三角形、平行四邊形、梯形總有一條斜邊的右上方沒有橫線
      if (g.slant && !g.curve && g.sl.length &&
        g.sl.every(([x, y]) => g.hz.some(z => z[0] <= y + 0.003 && z[0] >= y - 0.04 && z[1] >= x - 0.003 && z[1] - x < 0.02))) {
        continue;
      }
      if (!g.slant || w < 0.025 || h < 0.025 || w * h > 0.5) continue;
      const tl = lines.find(l => inside(l, b) && (/[㐀-鿿]{3}/.test(l.text) || plain(l.text).length > 14));
      if (tl) continue;
      if (imgs.some(m => near(m, b, 0))) continue;
      // 附近的短字（標籤）收進來
      let box = b.slice();
      lines.forEach(l => { if (plain(l.text).length <= 4 && plain(l.text).length && inside(l, b, 0.02)) box = uni(box, l.box); });
      box = [Math.max(0, box[0] - 0.004), Math.max(0, box[1] - 0.004), Math.min(1, box[2] + 0.004), Math.min(1, box[3] + 0.004)];
      out.push(box);
    }
    return out;
  }
  // 一頁裡的五線譜 → 譜例的框 [x0,y0,x1,y1]（頁面比例）＋譜表數
  //   整頁算成長邊 3000 的圖（掃描進來的譜線粗、有點歪，解析度低會漏），找「夠長的細橫線」，五條等距（線距 2.5～14 pt；縮小的譜例線距只有 3 pt 多）一組＝一個譜表；
  //   上下靠近、左邊差不多齊的譜表（總譜、鋼琴的大譜表）併成一塊。框往上多留 5 個線距（速度、標題、題目的方框記號、連音數字；4 個會切到符槓下方的連音數字，110 視唱題庫），
  //   往下 5 個（力度、歌詞、連音數字），左右 1 個。線距太大（作答格線）、線不等距（表格）的不算
  async function staffBoxes(pg) {
    const vp1 = pg.getViewport({ scale: 1 });
    const sc = 3000 / Math.max(vp1.width, vp1.height);
    const vp = pg.getViewport({ scale: sc });
    const W = Math.round(vp.width), H = Math.round(vp.height);
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
    await pg.render({ canvasContext: cx, viewport: vp }).promise;
    const px = cx.getImageData(0, 0, W, H).data;
    cv.width = cv.height = 0;
    // 表格的橫線也可能剛好五條等距：五條線中間有國字（PDF 文字層）的不算譜表
    const tc = await pg.getTextContent().catch(() => ({ items: [] }));
    const zh = [];
    tc.items.forEach(it => {
      const n = (it.str.match(/[\u3400-\u9fff]/g) || []).length;
      if (!n) return;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      const h = Math.hypot(it.transform[2], it.transform[3]) * sc;
      zh.push({ x0: x, x1: x + (it.width || 0) * sc, y: y - h / 2, n });
    });
    const hasZh = st => zh.filter(z => z.y > st.y0 && z.y < st.y1 && z.x1 > st.x0 && z.x0 < st.x1).reduce((a, z) => a + z.n, 0) >= 2;
    return findStaves(px, W, H, sc, hasZh);
  }
  // px：RGBA；sc：每 pt 幾個像素；reject(譜表 {x0,y0,x1,y1}，像素) → true 就不算
  function findStaves(px, W, H, sc, reject) {
    const minLen = W * 0.15;
    const lines = [];
    for (let y = 0; y < H; y++) {
      let run = 0, best = 0, b0 = 0, s = 0, dark = 0;
      const o = y * W * 4;
      for (let x = 0; x < W; x++) {
        const i = o + x * 4;
        if (px[i] + px[i + 1] + px[i + 2] < 384) { if (!run) s = x; run++; dark++; if (run > best) { best = run; b0 = s; } } else run = 0;
      }
      if (dark < minLen || best < minLen) continue;
      const l = lines[lines.length - 1];
      if (l && y - l.y1 <= 1) { l.y1 = y; l.x0 = Math.min(l.x0, b0); l.x1 = Math.max(l.x1, b0 + best); }
      else lines.push({ y0: y, y1: y, x0: b0, x1: b0 + best });
    }
    const thin = lines.filter(l => l.y1 - l.y0 <= Math.max(3, sc * 2));   // 譜線很細；粗的是色塊、表格外框
    const ys = thin.map(l => (l.y0 + l.y1) / 2);
    const staves = [];
    // i 起 4 條線：三個間距裡一個約是另外兩個的兩倍（少抓一條），另外兩個差不多；前後沒有等距的線（不是表格）
    const missingOne = i => {
      const g = [1, 2, 3].map(k => ys[i + k] - ys[i + k - 1]);
      const big = g.indexOf(Math.max(...g));
      const small = g.filter((_, k) => k !== big);
      const u = (small[0] + small[1]) / 2, tol = Math.max(3, u * 0.25);
      if (u < sc * 2.5 || u > sc * 14 || Math.abs(small[0] - small[1]) > tol || Math.abs(g[big] - 2 * u) > tol) return false;
      const near = k => k >= 0 && k + 1 < ys.length && Math.abs(ys[k + 1] - ys[k] - u) <= tol;
      return !near(i - 1) && !near(i + 3);
    };
    for (let i = 0; i + 3 < thin.length;) {
      const g = [1, 2, 3, 4].map(k => ys[i + k] - ys[i + k - 1]);
      const mn = Math.min(...g), mx = Math.max(...g), avg = g.reduce((a, b) => a + b) / 4;
      const tol = Math.max(3, avg * 0.25);
      if (avg >= sc * 2.5 && avg <= sc * 14 && mx - mn <= tol) {
        // 前後還有一條等距的長線＝表格的格線（五線譜只有五條，加線很短不算），整串跳過
        const eq = k => k >= 0 && k + 1 < ys.length && Math.abs(ys[k + 1] - ys[k] - avg) <= tol;
        if (eq(i - 1) || eq(i + 4)) {
          let k = i + 4;
          while (eq(k)) k++;
          i = k + 1;
          continue;
        }
        const grp = thin.slice(i, i + 5);
        const st = { y0: grp[0].y0, y1: grp[4].y1, x0: Math.min(...grp.map(l => l.x0)), x1: Math.max(...grp.map(l => l.x1)), sp: avg };
        if (!reject || !reject(st)) staves.push(st);
        i += 5;
      } else if (i + 3 < thin.length && missingOne(i)) {
        // 掃描的譜，中間一條線斷得太碎沒抓到：4 條線，其中一個間距是其他的兩倍
        const grp = thin.slice(i, i + 4), sp = (ys[i + 3] - ys[i]) / 4;
        const st = { y0: grp[0].y0, y1: grp[3].y1, x0: Math.min(...grp.map(l => l.x0)), x1: Math.max(...grp.map(l => l.x1)), sp };
        if (!reject || !reject(st)) staves.push(st);
        i += 4;
      } else i++;
    }
    const blocks = [];
    staves.forEach(s => {
      const b = blocks[blocks.length - 1];
      if (b && s.y0 - b.y1 < s.sp * 12 && Math.abs(s.x0 - b.x0) < W * 0.1) {
        b.y1 = s.y1; b.n++; b.x0 = Math.min(b.x0, s.x0); b.x1 = Math.max(b.x1, s.x1);
      } else blocks.push(Object.assign({ n: 1 }, s));
    });
    return blocks.map(b => ({
      box: [Math.max(0, b.x0 - b.sp) / W, Math.max(0, b.y0 - b.sp * 5) / H, Math.min(W, b.x1 + b.sp) / W, Math.min(H, b.y1 + b.sp * 5) / H],
      staves: b.n
    }));
  }
  // 附圖和譜例合在一起：跟譜例重疊的附圖（掃描進來的譜例是一張圖）併進譜例
  async function withScores(pg, figs) {
    const sb = await staffBoxes(pg).catch(() => []);
    if (!sb.length) return figs;
    const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const out = [];
    sb.forEach(s => {
      let box = s.box.slice();
      figs.filter(f => hit(f.box, box)).forEach(f => {
        box = [Math.min(box[0], f.box[0]), Math.min(box[1], f.box[1]), Math.max(box[2], f.box[2]), Math.max(box[3], f.box[3])];
        f.merged = true;
      });
      out.push({ box, labels: [], score: true, staves: s.staves });
    });
    for (let i = 0; i < out.length; i++) for (let j = out.length - 1; j > i; j--) {
      const a = out[i].box, b = out[j].box;
      if (!hit(a, b)) continue;
      out[i].box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
      out[i].staves += out[j].staves;
      out.splice(j, 1);
    }
    return figs.filter(f => !f.merged).concat(out);
  }

  // 附圖的圖（JPEG dataURL，長邊最多 1400）
  async function cropFigures(pg, figs) {
    const vp1 = pg.getViewport({ scale: 1 });
    const sc = 2000 / Math.max(vp1.width, vp1.height);
    const vp = pg.getViewport({ scale: sc });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const cx = cv.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: cx, viewport: vp }).promise;
    figs.forEach(f => {
      const [x0, y0, x1, y1] = [f.box[0] * cv.width, f.box[1] * cv.height, f.box[2] * cv.width, f.box[3] * cv.height].map(Math.round);
      const s = Math.min(1, 1400 / Math.max(x1 - x0, y1 - y0));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((x1 - x0) * s)); c.height = Math.max(1, Math.round((y1 - y0) * s));
      c.getContext('2d').drawImage(cv, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
      f.src = c.toDataURL('image/jpeg', 0.85);
      f.w = c.width; f.h = c.height;
    });
    cv.width = cv.height = 0;
  }
  // 圖片框裡（外擴一點）的文字行 → 那張附圖的標籤，不再當段落
  function attachLabels(lines, figs) {
    const rest = [];
    lines.forEach(l => {
      const cx = (l.box[0] + l.box[2]) / 2, cy = (l.box[1] + l.box[3]) / 2;
      // 譜例只收樂譜上的字（速度術語、方框代號、作答空格）；連續三個國字以上的是題目的話（「請於答案卷上作答」），留在段落
      // \u5716\u65c1\u908a\u7684\u984c\u76ee\u6587\u5b57\uff08\u300c\u4e0b\u5217\u4f55\u8005\u932f\u8aa4\uff1f\u300d\u300c(A)\u7532\u2192\u4e59\u2192\u4e19\u2192\u4e01\u300d\uff09\u4e0d\u662f\u5716\u4e2d\u6587\u5b57\uff1a\u554f\u53e5\u4e00\u5f8b\u4e0d\u6536\uff1b\u4e09\u500b\u570b\u5b57\u4ee5\u4e0a\u3001\u5e36\u5167\u5bb9\u7684\u9078\u9805\u53ea\u6709\u6574\u884c\u5728\u5716\u88e1\u9762\u624d\u6536
      const t = String(l.text).trim();
      const ask = /[\uff1f?]$/.test(t), wordy = /[\u3400-\u9fff]{3}/.test(t) || /^[\uff08(][A-D\uff21-\uff24][)\uff09]\s*\S{2,}/.test(t);
      const within = f => l.box[0] >= f.box[0] - 0.003 && l.box[2] <= f.box[2] + 0.003 && l.box[1] >= f.box[1] - 0.003 && l.box[3] <= f.box[3] + 0.003;
      const f = figs.find(f => cx >= f.box[0] - 0.01 && cx <= f.box[2] + 0.01 && cy >= f.box[1] - 0.01 && cy <= f.box[3] + 0.01 &&
        (l.text.length <= 12 || (l.box[0] >= f.box[0] - 0.01 && l.box[2] <= f.box[2] + 0.01)) &&
        !(f.score && /[\u3400-\u9fff]{3}/.test(l.text)) && !ask && !(wordy && !within(f)));
      if (!f) { rest.push(l); return; }
      (l.parts || [l]).forEach(p => f.labels.push({ text: p.text, cx: (p.box[0] + p.box[2]) / 2, cy: (p.box[1] + p.box[3]) / 2, box: p.box }));
    });
    figs.forEach(f => { if (!f.score) f.labels = groupLabels(f.labels); });
    return rest;
  }
  // 圖裡的字（一行一個）→ 照對話框、文字框併成一句一句（2026-12-05，115 模擬考數學第 22 題的漫畫對話）：
  //   上一行有五個字以上、含國字，下一行也有國字、左邊對齊（差不到 0.6 個字高）、緊接在下面（空隙不到 0.6 個字高）、字一樣大 → 同一框，接起來。
  //   表格、地圖的短標籤（「蘋果汁」「臺北市」）不到五個字，不會併。
  //   順序：上下有重疊的框算同一排，由上往下一排一排，排內由左往右（漫畫並排的對話框照左到右念）
  function groupLabels(labels) {
    if (labels.length < 2 || labels.some(l => !l.box)) return labels;
    const H = l => l.box[3] - l.box[1];
    const cjk = s => /[㐀-鿿]/.test(s);
    const plain = s => String(s).replace(/\s+/g, '');
    const used = new Set(), out = [];
    labels.slice().sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]).forEach(a => {
      if (used.has(a)) return;
      used.add(a);
      const g = { text: a.text, box: a.box.slice() };
      for (let last = a; ;) {
        const h = H(last);
        const nx = cjk(last.text) && plain(last.text).length >= 5 && labels.find(b => !used.has(b) && cjk(b.text) &&
          Math.abs(b.box[0] - last.box[0]) < 0.6 * h && b.box[1] - last.box[3] > -0.3 * h && b.box[1] - last.box[3] < 0.6 * h &&
          Math.max(H(b), h) < 1.3 * Math.min(H(b), h) && !/^[(（][A-DＡ-Ｄ][)）]/.test(b.text));
        if (!nx) break;
        used.add(nx);
        g.text += (/[A-Za-z0-9]$/.test(g.text) && /^[A-Za-z0-9]/.test(nx.text) ? ' ' : '') + nx.text;
        g.box = [Math.min(g.box[0], nx.box[0]), g.box[1], Math.max(g.box[2], nx.box[2]), nx.box[3]];
        last = nx;
      }
      out.push(g);
    });
    const rows = [];
    out.forEach(g => {
      const r = rows.find(r => g.box[1] < r.hi && g.box[3] > r.lo);
      if (r) { r.items.push(g); r.lo = Math.min(r.lo, g.box[1]); r.hi = Math.max(r.hi, g.box[3]); }
      else rows.push({ items: [g], lo: g.box[1], hi: g.box[3] });
    });
    return rows.flatMap(r => r.items.sort((a, b) => a.box[0] - b.box[0]))
      .map(g => ({ text: g.text, cx: (g.box[0] + g.box[2]) / 2, cy: (g.box[1] + g.box[3]) / 2, box: g.box }));
  }

  // 閱讀順序：由上往下；兩欄的頁，兩條跨欄的行（標題、跨欄的圖）之間先左欄再右欄
  function order(lines) {
    lines.sort((a, b) => a.box[1] - b.box[1]);
    if (!lines.some(l => l.col)) return lines;
    const out = [];
    let seg = [];
    const flush = () => { out.push(...seg.filter(x => x.col === 1), ...seg.filter(x => x.col === 2)); seg = []; };
    lines.forEach(l => { if (l.col) seg.push(l); else { flush(); out.push(l); } });
    flush();
    return out;
  }
  // 行 → 段落：同一欄、上下靠得近、下一行不是新的題號／選項／小項，就接起來
  function joinLines(lines, page) {
    const paras = [];
    let cur = null;
    lines.forEach(l => {
      if (l.fig) { cur = null; paras.push({ fig: l.fig, page, box: l.box, text: '' }); return; }
      const h = l.box[3] - l.box[1];
      if (/^\s*[-－—]?\s*\d{1,3}\s*[-－—]?\s*$/.test(l.text) && (l.box[1] > 0.9 || l.box[3] < 0.08)) return;   // 頁碼
      // 一行裡有題組說明（兩欄的卷子常接在上一題最後一個選項後面）：拆成 前面／說明／後面
      const gm = /(^|\s)((?:第\s*)?\d{1,3}\s*[-－–—−~～〜至到]\s*\d{1,3}\s*題)(?!\d)/.exec(l.text);
      if (gm && !/每題|題目卷|共\s*\d/.test(l.text)) {
        const pre = l.text.slice(0, gm.index).trim(), post = l.text.slice(gm.index + gm[0].length).trim();
        if (pre || post) {
          if (pre) handle({ text: pre, box: l.box });
          cur = { text: gm[2].trim(), page, box: l.box.slice(), last: l.box, kind: 'grp' };
          paras.push(cur);
          cur = null;
          if (post) { cur = { text: post, page, box: l.box.slice(), last: l.box }; paras.push(cur); }
          return;
        }
      }
      handle(l);
    });
    function handle(l) {
      const h = l.box[3] - l.box[1];
      let k = kindOf(l.text);
      if (k === 'grp') { cur = null; paras.push({ text: l.text, page, box: l.box.slice(), kind: 'grp' }); return; }
      const near = cur && l.box[1] - cur.last[3] < 0.9 * h && l.box[1] >= cur.last[1] &&
        Math.abs(l.box[0] - cur.box[0]) < 0.12 && Math.min(l.box[2], cur.box[2]) > Math.max(l.box[0], cur.box[0]);
      // 英文克漏字：文章裡換行後的「28. his workers」「30. , nobody」是空格的題號，不是新的一題（後面接小寫字或標點才算）
      if (k === 'q' && near && !cur.kind && /[A-Za-z]/.test(cur.text) && /^\s*\d{1,3}\s*\.\s*(?:[,;:!?.]|[a-z])/.test(l.text)) k = 'p';
      // 對話：「Kelly:」「A:」「Mr. Lin:」「小明：」開頭的行是另一個人說話，不接到上一句後面（2026-11-13 使用者回報）
      //   中文的「方式如下：」接在折行（寫到右邊）的「…月租費的」後面是同一句，不算（辨識套件 layout.py 同規則）
      const wrapped = cur && cur.last[2] > cur.box[2] - 0.02 && /[一-鿿]\s*$/.test(cur.text);
      const speaker = /^\s*(?:(?:Mr|Mrs|Ms|Miss|Dr)\.\s?)?[A-Z][A-Za-z]{0,11}(?:\s[A-Z][A-Za-z]{0,11})?\s?[:：](?!\d)/.test(l.text) ||
        !wrapped && /^\s*[一-鿿]{1,4}[:：]/.test(l.text);
      if (!speaker && (near && k === 'p' && !/[。？！?!：:]$/.test(cur.text) ||
          near && k === 'p' && cur.last[2] > cur.box[2] - 0.02 && cur.text.length > 15)) {
        // 兩邊都不是中文（英文句子換行）就空一格：「prize!」接「The」也要空
        const HN = /[　-〿㐀-鿿＀-￯]/;
        const sp = /\s$/.test(cur.text) || /^\s/.test(l.text) || HN.test(cur.text.slice(-1)) || HN.test(l.text.trim()[0] || '') ? '' : ' ';
        cur.text += sp + l.text;
        cur.box = [Math.min(cur.box[0], l.box[0]), cur.box[1], Math.max(cur.box[2], l.box[2]), l.box[3]];
        cur.last = l.box;
        return;
      }
      splitOpts(l.text).forEach((t, j, all) => {
        cur = { text: t, page, box: l.box.slice(), last: l.box };
        if (all.length > 1 && RE_OPT.test(t)) cur.kind = 'opt';
        paras.push(cur);
      });
    }
    paras.forEach(p => delete p.last);
    // 接好的段落裡如果有「(A)…(B)…」再拆一次（題目最後一行後面接著寫選項）
    return paras.flatMap(p => {
      if (p.fig || p.kind) return [p];
      const all = splitOpts(p.text);
      return all.length > 1 ? all.map(t => Object.assign({}, p, { text: t }, RE_OPT.test(t) ? { kind: 'opt' } : {})) : [p];
    });
  }

  function renderPage(pdf, n) {
    return pdf.getPage(n).then(pg => {
      const vp1 = pg.getViewport({ scale: 1 });
      const sc = PAGE_SIDE / Math.max(vp1.width, vp1.height);
      const vp = pg.getViewport({ scale: sc });
      const cv = document.createElement('canvas');
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
      return pg.render({ canvasContext: cx, viewport: vp }).promise.then(() => cv.toDataURL('image/jpeg', 0.8).split(',')[1]);
    });
  }

  // 附圖：文字層讀不到字的，用網頁版文字辨識認圖裡的字當標籤（12 個字以內的才算）
  //   圖裡的字常常很小（座標軸的數字），那一塊另外算成高解析度的圖（最多 4 倍＝288 DPI，長邊最多 2000）再辨識
  async function figCanvas(pg, box) {
    const vp1 = pg.getViewport({ scale: 1 });
    const w = (box[2] - box[0]) * vp1.width, h = (box[3] - box[1]) * vp1.height;
    const k = Math.min(4, 2000 / Math.max(w, h, 1));
    const vp = pg.getViewport({ scale: k });
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    const cx = cv.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: cx, viewport: vp, transform: [1, 0, 0, 1, -box[0] * vp.width, -box[1] * vp.height] }).promise;
    return cv;
  }
  async function figLabels(pg, figs, ocr, progress, n) {
    for (let k = 0; k < figs.length; k++) {
      const f = figs[k];
      if (!ocr || f.labels.length || f.score) continue;   // 譜例裡的字辨識出來多半是亂的
      const cv = await figCanvas(pg, f.box);
      progress('第 ' + n + ' 頁：辨識附圖裡的字（' + (k + 1) + '／' + figs.length + '）');
      const res = await ocr(cv, 'fig').catch(() => []);
      res.forEach(r => {
        const t = r.text.trim();
        if (!t || t.length > 12) return;
        const cx = (r.box[0] + r.box[2]) / 2 / cv.width, cy = (r.box[1] + r.box[3]) / 2 / cv.height;
        f.labels.push({ text: t, cx: f.box[0] + cx * (f.box[2] - f.box[0]), cy: f.box[1] + cy * (f.box[3] - f.box[1]) });
      });
      f.ocr = f.labels.length > 0;
      cv.width = cv.height = 0;
    }
  }

  async function fromPdf(file, progress, ocr) {
    await pdfReady();
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data: data.slice(), cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/', cMapPacked: true }).promise;
    const paras = [], scanned = [], ocrd = [];
    let nfig = 0, nfigOcr = 0, nscore = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      progress('讀 PDF 文字層：第 ' + n + '／' + pdf.numPages + ' 頁');
      const pg = await pdf.getPage(n);
      const r = await pageLines(pg);
      if (r.chars < 20) {
        // 掃描頁：先找五線譜（掃描的樂譜、題庫），有的話裁成譜例
        const sf = await withScores(pg, []);
        if (sf.length) {
          progress('第 ' + n + '／' + pdf.numPages + ' 頁是掃描頁：裁譜例（' + sf.length + ' 塊）');
          await cropFigures(pg, sf);
          nfig += sf.length; nscore += sf.length;
        }
        const figParas = sf.map(f => ({ text: '', box: f.box, fig: f, col: 0 }));
        if (!ocr) {
          if (sf.length) paras.push(...joinLines(order(figParas), n)); else scanned.push(n);
          continue;
        }
        // 整頁算成圖（長邊 2000，跟辨識套件 RapidOCR 一樣）用網頁版文字辨識；譜例框裡的字（譜上的記號）收進譜例
        progress('第 ' + n + '／' + pdf.numPages + ' 頁是掃描頁：網頁版文字辨識中（一頁大約 10～20 秒）');
        const cv = await pageCanvas(pg, 2000);
        const res = await ocr(cv, 'page');
        const o = ocrLines(res, cv.width, cv.height);
        cv.width = cv.height = 0;
        const ls = sf.length ? attachLabels(o.lines, sf) : o.lines;
        if (ls.length || sf.length) { paras.push(...joinLines(order(ls.concat(figParas)), n)); if (ls.length) ocrd.push(n); } else scanned.push(n);
        continue;
      }
      const figs = await withScores(pg, (await figBoxes(pg, r.lines)).map(box => ({ box, labels: [] })));
      let lines = r.lines;
      if (figs.length) {
        progress('第 ' + n + ' 頁：裁附圖（' + figs.length + ' 張）');
        lines = attachLabels(lines, figs);
        await cropFigures(pg, figs);
        await figLabels(pg, figs, ocr, progress, n);
        nfigOcr += figs.filter(f => f.ocr).length;
        lines = order(lines.concat(figs.map(f => ({ text: '', box: f.box, fig: f, col: colOf(f.box, r.gutter) }))));
        nfig += figs.length;
        nscore += figs.filter(f => f.score).length;
      }
      paras.push(...joinLines(lines, n));
    }
    const { source, tail } = await pdfSource(file, data, pdf, progress);
    let note = '讀 PDF 文字層，自動分成 ' + (paras.length - nfig) + ' 段' + (nfig - nscore ? '、附圖 ' + (nfig - nscore) + ' 張' : '') + (nscore ? '、譜例 ' + nscore + ' 塊' : '') + '（沒有辨識算式）';
    if (ocrd.length) note += '；第 ' + ocrd.join('、') + ' 頁是掃描頁，用網頁版文字辨識（請對照原卷檢查）';
    if (nfigOcr) note += '；' + nfigOcr + ' 張附圖裡的字用網頁版文字辨識';
    if (scanned.length) note += '；第 ' + scanned.join('、') + ' 頁沒有文字層（掃描頁）';
    return { html: makeDoc(titleOf(paras, file.name), source, bodyHtml(paras), tail, note), name: baseName(file.name) + '.vtdoc.html', note,
      scanned, pages: pdf.numPages };
  }

  // 原卷 PDF 放進中繼檔（15 MB 以內放原檔，太大放每頁的圖）
  async function pdfSource(file, data, pdf, progress) {
    const source = { name: file.name, kind: 'pdf', pages: pdf.numPages, sha256: await sha256(data) };
    let tail;
    if (data.length <= PDF_EMBED_MAX) {
      source.embed = 'pdf';
      tail = `<script type="application/pdf" id="vtdoc-source">${b64(data)}</script>\n`;
    } else {
      source.embed = 'pages';
      const ps = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        progress('PDF 太大（超過 15 MB），改放每頁的圖：第 ' + n + '／' + pdf.numPages + ' 頁');
        ps.push(`<script type="image/jpeg" class="vtdoc-page" data-page="${n}">${await renderPage(pdf, n)}</script>\n`);
      }
      tail = ps.join('');
    }
    return { source, tail };
  }

  // ---------- Word ＋ 同一份的 PDF：文字用 Word 的，原卷與附圖用 PDF 的 ----------
  //   Word 的每一段跟 PDF 文字層逐段比對（照順序往後找，比對「國字、英數」，算式只看裡面的字），找到就有原卷上的框；
  //   只在一行裡的，照字的位置估左右範圍（同一行的幾個選項各自一個框）。對不到的段落沒有框（Word 文字方塊裡的字常這樣）
  const normKey = s => String(s).replace(/\\\(|\\\)/g, '').replace(/\\[a-zA-Z]+/g, '').replace(/[{}]/g, '')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^\u3400-\u9fffA-Za-z0-9]/g, '').toLowerCase();
  // Word 檔裡的 MathType 物件先轉成 LaTeX（mathtype.js）；沒有就不載入
  async function mathTypeMap(zip, xml) {
    if (!/ProgID="Equation\.(?:DSMT|3")/.test(xml)) return null;   // MathType、方程式 3.0
    if (!window.vitoolsOmml) await load('mathml-omml.js');
    if (!window.vitoolsMathType) await load('mathtype.js');
    const r = await vitoolsMathType.texMap(zip, xml);
    if (r.failed.length) console.warn('MathType 轉不成', r.failed);
    return r.map;
  }
  async function fromDocxPdf(docxFile, pdfFile, progress) {
    progress('讀 Word 檔');
    if (typeof window.docxXmlToText !== 'function') await load('shared.js');
    if (!window.vitoolsOmmlTex) await load('omml-tex.js');
    if (!window.JSZip) await load(JSZIP);
    const zip = await JSZip.loadAsync(await docxFile.arrayBuffer());
    const read = async n => { const f = zip.file(n); return f ? f.async('string') : ''; };
    const dx = await read('word/document.xml');
    const text = docxXmlToText(dx, await read('word/numbering.xml'), await read('word/styles.xml'), { math: true, ole: await mathTypeMap(zip, dx) });
    const paras = [];
    String(text).replace(/\r\n?/g, '\n').split('\n').forEach(l => {
      const t = l.replace(/\s+/g, ' ').trim();
      if (!t) return;
      splitOpts(t).forEach((s, j, all) => paras.push(all.length > 1 && RE_OPT.test(s) ? { text: s, kind: 'opt' } : { text: s }));
    });

    await pdfReady();
    const data = new Uint8Array(await pdfFile.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data: data.slice(), cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/', cMapPacked: true }).promise;
    // PDF 每一行的字接成一長串，記住每個字是哪一行、行內第幾個字
    let S = '';
    const at = [];   // S 的每個字 → { li, k }
    const lines = [], figsAll = [], gutters = {};
    for (let n = 1; n <= pdf.numPages; n++) {
      progress('讀 PDF 原卷：第 ' + n + '／' + pdf.numPages + ' 頁');
      const pg = await pdf.getPage(n);
      const r = await pageLines(pg);
      gutters[n] = r.gutter;
      const figs = await withScores(pg, (await figBoxes(pg, r.lines)).map(box => ({ box, labels: [] })));
      let ls = r.lines;
      if (figs.length) {
        ls = attachLabels(ls, figs);
        await cropFigures(pg, figs);
        figs.forEach(f => figsAll.push({ page: n, fig: f, col: colOf(f.box, r.gutter) }));
      }
      ls.forEach(l => {
        if (l.fig) return;
        const key = normKey(l.text);
        const li = lines.length;
        lines.push({ page: n, box: l.box, key });
        for (let k = 0; k < key.length; k++) { S += key[k]; at.push({ li, k }); }
      });
    }
    // 照順序比對
    let cursor = 0, hit = 0;
    for (const p of paras) {
      const P = normKey(p.text);
      if (!P) continue;
      const L = P.length, kk = Math.min(L, 8);
      const offs = [...new Set([0, Math.max(0, Math.floor(L / 2) - (kk >> 1)), L - kk])];
      const reach = L < 4 ? 120 : Math.max(3000, 4 * L);
      let best = -1;
      for (const off of offs) {
        const pos = S.indexOf(P.substr(off, kk), cursor);
        if (pos >= 0 && pos - cursor <= reach) { const st = Math.max(cursor, pos - off); if (best < 0 || st < best) best = st; }
      }
      if (best < 0) continue;
      const end = Math.min(S.length, best + L);
      const li0 = at[best].li, pg = lines[li0].page;
      const used = [...new Set(at.slice(best, end).map(a => a.li))].filter(li => lines[li].page === pg);
      let box;
      if (used.length === 1) {   // 一行裡的一部分：照字的位置估左右
        const ln = lines[used[0]], n = ln.key.length || 1, b = ln.box;
        const k0 = at[best].k, k1 = at[end - 1].li === used[0] ? at[end - 1].k + 1 : n;
        const w = b[2] - b[0];
        box = [b[0] + w * k0 / n, b[1], b[0] + w * k1 / n, b[3]];
        if (k0 === 0 && k1 === n) box = b.slice();
      } else {
        const bs = used.map(li => lines[li].box);
        box = [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];
      }
      p.page = pg; p.box = box;
      cursor = end;
      hit++;
    }
    // 沒對到的段落：頁碼跟著前一段（換頁線位置才對）
    let lastPage = 1;
    paras.forEach(p => { if (p.page) lastPage = p.page; else p.page = lastPage; });
    // PDF 的附圖：放在同一頁、同一欄、在它上面最近的那一段後面（兩欄的試卷不能只看高度，
    // 不然右欄的圖會接到左欄後面的題目、左欄的圖會接到右欄的題目）；同一欄裡圖上面沒有字（圖在欄的最上面）→ 放在這一欄第一段前面
    for (const f of figsAll.reverse()) {
      let k = -1;
      const g = gutters[f.page];
      const same = p => p.page === f.page && p.box && !p.fig && (!f.col || colOf(p.box, g) === f.col || colOf(p.box, g) === 0 && p.box[1] <= f.fig.box[1]);
      let bestTop = -Infinity, first = -1;
      paras.forEach((p, i) => {
        if (!same(p)) return;
        if (first < 0) first = i;
        if (p.box[1] <= f.fig.box[1] + 0.002 && p.box[1] >= bestTop) { bestTop = p.box[1]; k = i; }
      });
      if (k < 0 && first >= 0) k = first - 1;
      if (k < 0) paras.forEach((p, i) => { if (p.page === f.page && p.box && p.box[1] <= f.fig.box[1] && !p.fig) k = i; });
      if (k < 0) k = paras.findIndex(p => p.page >= f.page) - 1;
      paras.splice(k + 1, 0, { fig: f.fig, page: f.page, box: f.fig.box, text: '' });
    }
    const { source, tail } = await pdfSource(pdfFile, data, pdf, progress);
    const nt = paras.filter(p => !p.fig).length;
    const note = 'Word 檔的文字＋PDF 原卷：' + nt + ' 段裡 ' + hit + ' 段對到原卷上的位置' + (figsAll.length ? '、附圖 ' + figsAll.filter(f => !f.fig.score).length + ' 張' + (figsAll.some(f => f.fig.score) ? '、譜例 ' + figsAll.filter(f => f.fig.score).length + ' 塊' : '') + '（取自 PDF）' : '') +
      (hit < nt ? '；對不到的段落沒有框，可以在原卷上拉框補' : '');
    return { html: makeDoc(titleOf(paras.filter(p => !p.fig), docxFile.name), source, bodyHtml(paras), tail, note),
      name: baseName(docxFile.name) + '.vtdoc.html', note, pages: pdf.numPages };
  }

  // ---------- 圖檔（可以一次選好幾張，一張一頁） ----------
  function imagePage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, PAGE_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.naturalWidth * s); cv.height = Math.round(im.naturalHeight * s);
        const cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/jpeg', 0.85).split(',')[1]);
      };
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('圖片打不開：' + file.name)); };
      im.src = url;
    });
  }
  function fileCanvas(file, side) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, side / Math.max(im.naturalWidth, im.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.naturalWidth * s); cv.height = Math.round(im.naturalHeight * s);
        const cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        resolve(cv);
      };
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('圖片打不開：' + file.name)); };
      im.src = url;
    });
  }
  async function fromImages(files, progress, ocr) {
    const ps = [], paras = [];
    let got = 0;
    for (let i = 0; i < files.length; i++) {
      progress('讀圖：第 ' + (i + 1) + '／' + files.length + ' 張');
      ps.push(`<script type="image/jpeg" class="vtdoc-page" data-page="${i + 1}">${await imagePage(files[i])}</script>\n`);
      if (!ocr) continue;
      progress('第 ' + (i + 1) + '／' + files.length + ' 張：網頁版文字辨識中（一張大約 10～20 秒）');
      const cv = await fileCanvas(files[i], 2000);
      const o = ocrLines(await ocr(cv, 'page'), cv.width, cv.height);
      cv.width = cv.height = 0;
      if (o.lines.length) got++;
      paras.push(...joinLines(o.lines, i + 1));
    }
    const hrs = files.map((f, i) => i ? `<hr class="vt-page" data-page="${i + 1}" aria-hidden="true">` : '').filter(Boolean).join('\n');
    // 有辨識的：照段落排；最後一頁之前沒有字的頁也要換頁線，bodyHtml 遇到下一頁的段落才補
    const body = paras.length ? bodyHtml(paras) + (paras[paras.length - 1].page < files.length ?
      '\n' + files.map((f, i) => i + 1 > paras[paras.length - 1].page ? `<hr class="vt-page" data-page="${i + 1}" aria-hidden="true">` : '').filter(Boolean).join('\n') : '') : hrs;
    const note = '圖檔 ' + files.length + ' 張' + (ocr ? '，用網頁版文字辨識自動分成 ' + paras.length + ' 段（沒有辨識算式，請對照原卷檢查）' : '（沒有辨識文字）');
    const source = { name: files.map(f => f.name).join('、'), kind: 'image', pages: files.length, embed: 'pages' };
    return { html: makeDoc(paras.length ? titleOf(paras, files[0].name) : baseName(files[0].name), source, body, ps.join(''), note),
      name: baseName(files[0].name) + '.vtdoc.html', note, pages: files.length, images: !got };
  }

  // ---------- Word、純文字 ----------
  function fromText(text, name, what) {
    const paras = [];
    String(text).replace(/\r\n?/g, '\n').split('\n').forEach(l => {
      const t = l.replace(/\s+/g, ' ').trim();
      if (!t) return;
      splitOpts(t).forEach((s, j, all) => paras.push(all.length > 1 && RE_OPT.test(s) ? { text: s, kind: 'opt' } : { text: s }));
    });
    const note = what + '，自動分成 ' + paras.length + ' 段（沒有原卷）';
    return { html: makeDoc(titleOf(paras, name), null, bodyHtml(paras), '', note), name: baseName(name) + '.vtdoc.html', note };
  }
  async function fromDocx(file) {
    if (typeof window.docxXmlToText !== 'function') await load('shared.js');
    if (!window.vitoolsOmmlTex) await load('omml-tex.js');
    if (!window.JSZip) await load(JSZIP);
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const read = async n => { const f = zip.file(n); return f ? f.async('string') : ''; };
    const xml = await read('word/document.xml');
    if (!xml) throw new Error('找不到 word/document.xml，不是 Word 檔？');
    return fromText(docxXmlToText(xml, await read('word/numbering.xml'), await read('word/styles.xml'), { math: true, ole: await mathTypeMap(zip, xml) }), file.name, 'Word 檔');
  }

  function kind(f) {
    const n = f.name.toLowerCase();
    if (/\.vtdoc\.html?$|\.html?$/.test(n)) return 'vtdoc';
    if (n.endsWith('.pdf')) return 'pdf';
    if (IMG_EXT.test(n)) return 'image';
    if (n.endsWith('.docx')) return 'docx';
    if (n.endsWith('.txt')) return 'txt';
    return '';
  }

  async function fromFiles(files, opt) {
    const progress = (opt && opt.onProgress) || (() => {});
    files = [...files];
    const k = kind(files[0]);
    const ocr = opt && opt.ocr;
    if (k === 'image') return fromImages(files.filter(f => kind(f) === 'image'), progress, ocr);
    // Word ＋ 同一份的 PDF 一起選：文字用 Word 的，原卷用 PDF 的
    if (files.length === 2) {
      const d = files.find(f => kind(f) === 'docx'), p = files.find(f => kind(f) === 'pdf');
      if (d && p) return fromDocxPdf(d, p, progress);
    }
    if (files.length > 1) throw new Error('一次只能開一個檔（圖檔可以一次選好幾張；Word 檔可以跟同一份的 PDF 一起選，原卷用 PDF 的）');
    if (k === 'pdf') return fromPdf(files[0], progress, ocr);
    if (k === 'docx') return fromDocx(files[0]);
    if (k === 'txt') return fromText(await files[0].text(), files[0].name, '純文字檔');
    throw new Error('不支援這種檔案：' + files[0].name + '（可以開中繼檔、PDF、圖檔、Word .docx、.txt）');
  }

  window.vitoolsVtdocBuild = { fromFiles, kind, kindOf, ocrLines, staffBoxes, findStaves, groupLabels };
})();

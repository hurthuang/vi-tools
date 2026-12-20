// 版面整理：開中繼檔（.vtdoc.html），左邊原卷、右邊排好的內容，調區塊的類型、順序、分段合併、
// 刪題、表格與附圖的輸出方式，把沒輸出的地方加回來，存回中繼檔。規格：docs/notes/vtdoc.md 第 3、5 節。
// 用到 vtdoc.js、vtdoc-view.js、html-table.js。
//
// 做法：中繼檔的 <main> 就是正本。每次操作先把 main 攤平成「區塊」清單（flatten），改清單，再照清單重排 main（build）。
// 元素本身（含 data-blk、data-box、算式的 data-tex／MathML、讀音）原樣搬動，不重新產生，nc、文字轉點字改過的都保得住。
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const TY = {
    q: { name: '題目', key: '1', tag: 'h3' },
    opt: { name: '選項', key: '2', tag: 'p', cls: 'vt-opt' },
    p: { name: '文字', key: '3', tag: 'p' },
    h2: { name: '大題', key: '8', tag: 'h2', cls: 'vt-section' },
    h1: { name: '標題', key: '9', tag: 'h1' },
    item: { name: '小項', tag: 'p', cls: 'vt-item' },
    passage: { name: '題組/文章', tag: 'p', cls: 'vt-passage' },
    optfig: { name: '選項是圖', tag: 'p', cls: 'vt-optfig' },
    skip: { name: '略過', key: '0', tag: 'p', cls: 'vt-skip' },
    tbltext: { name: '表格文字' }, figtext: { name: '圖中文字' }, figdesc: { name: '圖的敘述' },
    table: { name: '表格' }, fig: { name: '附圖' }, score: { name: '譜例' }, page: { name: '換頁' }, other: { name: '其他' }
  };
  const TEXT = new Set(['q', 'opt', 'p', 'h2', 'h1', 'item', 'passage', 'optfig', 'skip']);
  const DERIVED = new Set(['tbltext', 'figtext', 'figdesc']);
  const CLS = { 'vt-opt': 'opt', 'vt-item': 'item', 'vt-passage': 'passage', 'vt-optfig': 'optfig', 'vt-skip': 'skip',
    'vt-tbltext': 'tbltext', 'vt-figtext': 'figtext', 'vt-figdesc': 'figdesc' };
  const TBL_HOW = [['table', '保留表格'], ['rows', '以列為軸的文字'], ['cols', '以欄為軸的文字'], ['mark', '只標(請參閱附表)'], ['none', '不輸出']];
  const FIG_HOW = [['mark', '標(請參閱附圖)'], ['figtext', '標記＋圖中文字'], ['text', '改成文字敘述'], ['none', '不輸出'], ['=score', '這是譜例（改成譜例）']];
  // 譜例：轉點字樂譜（要先在點字樂譜打好或辨識音符，還沒有時文字轉點字標「［譜例］」）
  const SCORE_HOW = [['braille', '轉點字樂譜'], ['mark', '只標［譜例］'], ['none', '不輸出'], ['=fig', '不是譜例（改回附圖）']];

  let V = null, fname = '', main = null, blocks = [], cur = -1, anchor = -1, dirty = false, ops = 0;
  let editing = -1, editMaths = null, undoStack = [], omSel = null;
  let rowOf = new WeakMap();   // 元素 → 清單上的那一列（沒改的不重畫，算式不用重排）
  let sv = null;

  function status(s) { $('ly-st').textContent = s || ''; if (runTimer) runProg(s || ''); }

  // 開啟、整份辨識：對話框顯示現在做到哪一步（報讀軟體會念）、進度條、經過時間（每秒更新、不念）；
  //   對話框開著時不能再開檔；單一塊的辨識在工具列顯示「辨識中，已經過 N 秒」，還沒做完再按會說還在做
  //   （2026-11-13 使用者要求：舊電腦辨識很慢，要讓人知道還在做，避免以為當機而重複操作）
  let runTimer = null, runT0 = 0;
  const secText = s => (s >= 60 ? Math.floor(s / 60) + ' 分 ' : '') + (s % 60) + ' 秒';
  function runStart(name, canStop) {
    $('ly-dlg-name').textContent = name;
    $('ly-dlg-ask').hidden = true; $('ly-dlg-run').hidden = false;
    $('ly-dlg-stop').hidden = !canStop; $('ly-dlg-stop').disabled = false;
    $('ly-dlg-bar').removeAttribute('value');   // 還不知道進度：跑動的長條
    $('ly-dlg-prog').textContent = '';
    runT0 = Date.now();
    const tick = () => { $('ly-dlg-time').textContent = '已經過 ' + secText(Math.round((Date.now() - runT0) / 1000)) + '，還在進行中'; };
    tick();
    clearInterval(runTimer);
    runTimer = setInterval(tick, 1000);
    if (!$('ly-dlg').open) $('ly-dlg').showModal();
    (canStop ? $('ly-dlg-stop') : $('ly-dlg-prog')).focus();
  }
  // 步驟文字；「第 3／17 頁」這類訊息順便更新進度條（done、total 有給就照給的）
  function runProg(msg, done, total) {
    $('ly-dlg-prog').textContent = msg;
    const bar = $('ly-dlg-bar'), m = /(\d+)／(\d+)/.exec(msg);
    if (total) { bar.max = total; bar.value = done; } else if (m) { bar.max = +m[2]; bar.value = +m[1]; }
  }
  function runEnd() {
    clearInterval(runTimer); runTimer = null;
    if ($('ly-dlg').open) $('ly-dlg').close();
  }
  let busyTimer = null, busyLabel = '';
  function busyOn(label) {
    busyLabel = label.replace(/：$/, '');
    const t0 = Date.now(), el = $('ly-busy');
    const tick = () => { el.textContent = '⏳ ' + busyLabel + '，已經過 ' + secText(Math.round((Date.now() - t0) / 1000)); };
    tick(); el.hidden = false;
    clearInterval(busyTimer);
    busyTimer = setInterval(tick, 1000);
  }
  function busyOff() { clearInterval(busyTimer); busyTimer = null; $('ly-busy').hidden = true; }
  const stillBusy = () => status('還在' + (busyLabel || '辨識') + ($('ly-busy').hidden ? '' : '（' + $('ly-busy').textContent.replace(/^.*，/, '') + '）') + '，請等它做完');
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function typeset(el) {
    if (window.MathJax && MathJax.typesetPromise) return MathJax.typesetPromise([el]).catch(() => {});
    return Promise.resolve();
  }

  // ---------- 攤平／重排 ----------
  function typeOf(el) {
    const tag = el.tagName;
    if (tag === 'H1') return 'h1';
    if (tag === 'H2') return 'h2';
    if (tag === 'H3') return 'q';
    if (tag === 'P') {
      for (const c of el.classList) if (CLS[c]) return CLS[c];
      return 'p';
    }
    if (tag === 'TABLE') return 'table';
    if (tag === 'FIGURE') return el.classList.contains('vt-score') ? 'score' : 'fig';
    if (tag === 'HR' && el.classList.contains('vt-page')) return 'page';
    return 'other';
  }

  // 題組（section.vt-group，閱讀測驗的文章＋它的題目）：每個區塊記著 grp（所在的題組元素），build 時連續同一個 grp 的放進去
  function flatten() {
    const out = [];
    const walk = (parent, grp) => {
      for (const c of [...parent.children]) {
        if (c.tagName === 'SECTION' && c.classList.contains('vt-q') && c.querySelector(':scope > h3')) {
          let first = true;
          for (const k of [...c.children]) {
            if (k.tagName === 'TEMPLATE') continue;
            if (first && k.tagName === 'H3') { out.push({ el: k, type: 'q', sec: c, grp }); first = false; }
            else out.push({ el: k, type: typeOf(k), grp });
          }
        } else if (c.tagName === 'SECTION' && c.classList.contains('vt-group')) {
          walk(c, c);
        } else out.push({ el: c, type: typeOf(c), grp });
      }
    };
    walk(main, null);
    blocks = out;
  }

  function qnum(el) {
    const m = /^\s*(\d+)\s*[.．、]/.exec(el.textContent);
    return m ? m[1] : '';
  }

  function build() {
    normGroups();
    const frag = document.createDocumentFragment();
    let sec = null, grp = null;
    for (const b of blocks) {
      if ((b.grp || null) !== grp) {   // 進出題組：題目不跨題組
        grp = b.grp || null;
        sec = null;
        if (grp) { grp.replaceChildren(); frag.appendChild(grp); }
      }
      const box = grp || frag;
      if (b.type === 'h1' || b.type === 'h2') { sec = null; box.appendChild(b.el); }
      else if (b.type === 'q') {
        sec = b.sec;
        for (const k of [...sec.children]) if (k.tagName !== 'TEMPLATE') k.remove();
        sec.insertBefore(b.el, sec.firstChild);
        const n = qnum(b.el) || (sec.hasAttribute('data-drop') ? sec.dataset.num : '');
        if (n) sec.dataset.num = n; else delete sec.dataset.num;
        box.appendChild(sec);
      } else (sec || box).appendChild(b.el);
    }
    main.replaceChildren(frag);
  }

  // 題組整理（build 前）：標題、大題、換頁不放進題組；夾在同一個題組中間的區塊（新拉的框、搬進來的）併進去；
  // 一個題組要連續，被搬到別處、跟前面斷開的就離開題組；題組裡要有題目，沒有就拆掉
  function normGroups() {
    blocks.forEach(b => { if (b.type === 'h1' || b.type === 'h2') b.grp = null; });
    for (let i = 1; i < blocks.length - 1; i++) {
      const b = blocks[i];
      if (b.grp || b.type === 'h1' || b.type === 'h2') continue;
      const p = blocks[i - 1].grp, n = blocks.slice(i + 1).find(x => x.type !== 'page');
      if (p && n && n.grp === p) b.grp = p;
    }
    const done = new Set();
    let last = null;
    for (const b of blocks) {
      const g = b.grp || null;
      if (g && g !== last && done.has(g)) b.grp = null;
      if (b.grp) done.add(b.grp);
      last = b.grp || null;
    }
    for (const g of done) if (!blocks.some(b => b.grp === g && b.type === 'q')) blocks.forEach(b => { if (b.grp === g) b.grp = null; });
  }

  // T：選好的範圍設成題組；只選一塊（例如「閱讀下文，回答第 11～13 題」）照文字裡的題號範圍自動選到最後一題；
  // 選到的在題組裡、只選一塊 → 取消那個題組
  function toggleGroup() {
    if (cur < 0) return;
    const S = selRange();
    const b = blocks[cur];
    if (S.length === 1 && b.grp) {
      snap();
      const g = b.grp, n = blocks.filter(x => x.grp === g).length;
      blocks.forEach(x => { if (x.grp === g) x.grp = null; });
      build(); flatten(); changed(); render();
      status('已取消題組（' + n + ' 個區塊）');
      return;
    }
    let a = S[0], z = S[S.length - 1];
    if (S.length === 1) {
      const m = /第?\s*(\d+)\s*(?:[～~〜至到－—–\-及和與、]|題?\s*[～~〜至到－—–\-及和與、])\s*第?\s*(\d+)\s*題/.exec(b.el.textContent);
      const last = m && blocks.findIndex((x, i) => i > a && x.type === 'q' && qnum(x.el) === m[2]);
      if (!m || last < 0) { status('先選好題組的範圍（文章到最後一題，Shift＋上下鍵），再按 T；或選題組說明那一段（寫著「回答第 11～13 題」）'); return; }
      z = last;
    }
    z = Math.max(z, qEnd(z));
    if (!blocks.slice(a, z + 1).some(x => x.type === 'q')) { status('題組裡要有題目：範圍選到文章和它的題目'); return; }
    snap();
    const g = main.ownerDocument.createElement('section');
    g.className = 'vt-group';
    for (let i = a; i <= z; i++) if (blocks[i].type !== 'h1' && blocks[i].type !== 'h2') blocks[i].grp = g;
    build(); flatten(); changed();
    const qs = blocks.filter(x => x.grp === g && x.type === 'q').map(x => qnum(x.el)).filter(Boolean);
    cur = anchor = a;
    render();
    status('已設成題組：' + (z - a + 1) + ' 個區塊' + (qs.length ? '，第 ' + qs[0] + (qs.length > 1 ? '～' + qs[qs.length - 1] : '') + ' 題' : '') + '（再按 T 取消）');
  }

  function boxOf(b) {
    return vitoolsVtdoc.box(b.el) || (b.sec && vitoolsVtdoc.box(b.sec)) || null;
  }

  // 元素換類型：內容、data-blk、data-box、lang 搬過去
  function retype(b, t) {
    if (b.type === t || !TEXT.has(b.type) || !TEXT.has(t)) return false;
    const d = TY[t], old = b.el;
    const el = main.ownerDocument.createElement(d.tag);
    for (const a of old.attributes) {
      if (['class', 'hidden', 'data-label', 'data-points', 'data-num'].includes(a.name)) continue;
      el.setAttribute(a.name, a.value);
    }
    if (b.type === 'q' && b.sec) {
      ['data-blk', 'data-box'].forEach(a => { if (b.sec.hasAttribute(a) && !el.hasAttribute(a)) el.setAttribute(a, b.sec.getAttribute(a)); });
    }
    while (old.firstChild) el.appendChild(old.firstChild);
    if (d.cls) el.className = d.cls;
    if (t === 'skip') el.hidden = true;
    if (t === 'opt') {
      const m = /^\s*[(（]\s*([A-Za-zＡ-Ｚ甲乙丙丁戊])\s*[)）]|^\s*([①-⑳])/.exec(el.textContent);
      if (m) el.dataset.label = m[1] || m[2];
    }
    if (t === 'optfig') optFigText(el);
    if (t === 'h2') {
      const m = /每題\s*(\d+(?:\.\d+)?)\s*分/.exec(el.textContent);
      if (m) el.dataset.points = m[1];
    }
    b.el = el;
    if (t === 'q') {
      const sec = main.ownerDocument.createElement('section');
      sec.className = 'vt-q';
      ['data-blk', 'data-box'].forEach(a => { if (el.hasAttribute(a)) { sec.setAttribute(a, el.getAttribute(a)); el.removeAttribute(a); } });
      b.sec = sec;
    } else delete b.sec;
    b.type = t;
    return true;
  }

  // 改成「選項是圖」：放進常用詞句「(選項請參閱附圖)」（音檔念法照常用詞句的設定）。
  // 原本只有選項記號（(A)(B)(C)(D)、①②…）就整段換掉；有別的字就接在後面；已經寫了「請參閱附圖」不動
  const OPT_FIG = { pb: '(選項請參閱附圖)', pa: '(選項請參閱紙本試卷)' };
  function optFigText(el) {
    if (/請參閱/.test(el.textContent)) return;
    const list = window.vitoolsPhrases ? vitoolsPhrases.list() : [];
    const it = list.find(x => x.pb === OPT_FIG.pb) || OPT_FIG;
    const s = vitoolsVtdoc.makePhrase(main.ownerDocument, it.pb, it.pa);
    const c = el.cloneNode(true);   // 「(B) (C) (D)」可能被自動整理成算式，算式用它的 LaTeX 一起看
    c.querySelectorAll('.vt-math').forEach(m => m.replaceWith(m.dataset.tex || ''));
    const rest = c.textContent.replace(/[(（]\s*[A-Za-zＡ-Ｚ甲乙丙丁戊]\s*[)）]|[①-⑳]|[\s\u200b　]/g, '');
    if (!rest && !el.querySelector('img')) el.replaceChildren(s);
    else el.append(' ', s);
  }

  // ---------- 復原 ----------
  function snap() {
    undoStack.push({ html: main.innerHTML, om: JSON.stringify((V.meta && V.meta.omitted) || []), cur });
    if (undoStack.length > 40) undoStack.shift();
    $('ly-undo').disabled = false;
  }
  function undo() {
    endEdit();
    const s = undoStack.pop();
    if (!s) return;
    main.innerHTML = s.html;
    if (V.meta) V.meta.omitted = JSON.parse(s.om);
    rowOf = new WeakMap();
    flatten();
    cur = anchor = Math.min(s.cur, blocks.length - 1);
    render();
    $('ly-undo').disabled = !undoStack.length;
    status('已復原');
  }
  function changed() { dirty = true; ops++; }

  // ---------- 開檔 ----------
  // note：從原始文件剛做出來的（還沒存成中繼檔），狀態列先說怎麼來的
  function load(html, name, note) {
    const v = vitoolsVtdoc.parse(html);
    if (!v) { alert('這個檔案不是 vi-tools 中繼檔（.vtdoc.html）'); return; }
    V = v; fname = name; dirty = !!note; ops = 0; undoStack = []; omSel = null;
    chk = []; chkPos = -1; $('ly-chk').hidden = true; $('ly-check').textContent = '⚠ 檢查算式';
    main = V.doc.querySelector('main') || V.doc.body;
    // 算式整理（同 nc 開檔）：夾中文的拆開、斷行後半收回、像算式的文字（b > a > c、變數、數字）變成算式
    const fx = vitoolsVtdoc.splitMathEls(main);
    const fixes = [fx.split && fx.split + ' 個算式中間夾中文的拆開', fx.joined && fx.joined + ' 個斷行後半收回算式',
      fx.promoted && fx.promoted + ' 段像算式的文字（變數、數字、b > a > c）變成算式',
      fx.labels && fx.labels + ' 行的題號、選項標記（拿掉作答括號、選項改成「(A) 」）',
      fx.arcs && fx.arcs + ' 個弧（\\widehat 改成弧的寫法）',
      fx.lone && fx.lone + ' 個算式拿掉多出來的單獨反斜線',
      fx.tris && fx.tris + ' 個三角形、角改成 \\triangle ABC 的寫法',
      fx.primes && fx.primes + " 個撇號（A′）改成 A' 的寫法",
      fx.cloze && fx.cloze + ' 段克漏字空格改成「--題號.--」',
      fx.spaced && fx.spaced + ' 段中文和英數之間補空格'].filter(Boolean);
    if (fixes.length) dirty = true;
    rowOf = new WeakMap();
    flatten();
    cur = anchor = blocks.length ? 0 : -1;
    $('ly-name').textContent = name + '（' + (vitoolsVtdoc.title(V) || '') + '）';
    $('ly-save').disabled = false;
    $('ly-undo').disabled = true;
    $('ly-om').hidden = true;
    render();
    sv.open(V).then(ok => {
      $('ly-nosrc').hidden = ok;
      $('ly-nosrc').textContent = !V.meta.source || V.meta.source.kind === 'text' ?
        '這份是從 Word 或純文字做的，沒有原卷，直接在右邊整理。' :
        '這個中繼檔沒有帶原卷。請在 vi-tools 辨識套件存中繼檔時勾「中繼檔包含原卷」，再存一次。';
      $('ly-page').hidden = !ok;
      if (ok) { const b = cur >= 0 && boxOf(blocks[cur]); sv.show(b ? b.page : 1); }
      showHd();
      const om = (V.meta.omitted || []).filter(o => o.kind === 'uncovered').length;
      const ng = new Set(blocks.map(b => b.grp).filter(Boolean)).size;
      const vv = V;
      runCheck().then(c => { if (V === vv && c.length) status($('ly-st').textContent + '；檢查算式：' + c.length + ' 個地方要看（F8 跳過去）'); });
      status((note ? note + '。' : '') + (fixes.length ? '自動整理：' + fixes.join('、') + '（存回才會留下）。' : '') + '共 ' + blocks.length + ' 個區塊' + (ng ? '、' + ng + ' 個題組' : '') + (om ?'；原卷上有 ' + om + ' 處字沒被收進任何區塊（紅斜線），點它可以加回來' : ''));
    });
    $('ly-list').focus();
  }

  // ---------- 右邊：排好的內容 ----------
  function rowContent(b, tx) {
    const el = b.el;
    if (b.type === 'page') { tx.textContent = '── 原卷第 ' + (el.dataset.page || '') + ' 頁 ──'; return; }
    if (b.type === 'fig' || b.type === 'score') {
      const img = el.querySelector('img');
      if (img) { const i = document.createElement('img'); i.src = img.src; i.alt = img.alt || ''; tx.appendChild(i); }
      const cap = el.querySelector('figcaption');
      const sc = b.type === 'score', how = el.dataset.how || (sc ? 'braille' : 'mark');
      const p = document.createElement('div');
      p.textContent = (cap ? cap.textContent + '　' : '') + '輸出：' + (((sc ? SCORE_HOW : FIG_HOW).find(x => x[0] === how) || [0, how])[1]) +
        (sc && how === 'braille' ? (scoreXml(el) ? '（音符：' + (({ homr: 'homr', audiveris: 'Audiveris' })[scoreXml(el).dataset.engine] || '已打好') + (scoreXml(el).dataset.engine ? ' 辨識的草稿' : '') + '）' : '（還沒有音符）') : '') +
        (el.dataset.tactile === '1' ? '，做觸圖' : '') + (!sc && el.hasAttribute('data-audio') ? '，音檔念：' + (el.dataset.audio || '（不念）') : '') +
        (img && img.alt && !sc && img.alt !== '附圖' ? '　' + img.alt : '');
      p.style.fontSize = '.8rem'; p.style.color = '#555';
      tx.appendChild(p);
      return;
    }
    const c = document.importNode(el, true);
    c.querySelectorAll('template, script').forEach(e => e.remove());
    c.querySelectorAll('.vt-math').forEach(s => {
      s.innerHTML = '\\(' + esc(s.dataset.tex || s.textContent.replace(/^\\\(|\\\)$/g, '')) + '\\)';
      s.removeAttribute('data-crop');
    });
    if (b.type === 'table') {
      const how = el.dataset.how || 'table';
      const p = document.createElement('div');
      p.textContent = '輸出：' + ((TBL_HOW.find(x => x[0] === how) || [0, how])[1]);
      p.style.fontSize = '.8rem'; p.style.color = '#555';
      c.removeAttribute('hidden');
      tx.appendChild(c); tx.appendChild(p);
      return;
    }
    while (c.firstChild) tx.appendChild(c.firstChild);
  }

  function makeRow(b) {
    const r = document.createElement('div');
    r.className = 'row';
    r.setAttribute('role', 'option');
    r.innerHTML = '<span class="no"></span><span class="ty"></span><div class="tx"></div>';
    if (b.type !== 'page') r.draggable = true;
    rowContent(b, r.querySelector('.tx'));
    rowOf.set(b.el, r);
    r._new = true;
    return r;
  }

  function hiddenUp(el) {
    for (let e = el; e && e !== main; e = e.parentElement) if (e.hasAttribute('hidden')) return true;
    return false;
  }

  function render() {
    const list = $('ly-list');
    const frag = document.createDocumentFragment();
    const fresh = [];
    let qn = 0;
    blocks.forEach((b, i) => {
      let r = rowOf.get(b.el);
      if (!r) { r = makeRow(b); fresh.push(r); }
      r.id = 'ly-r' + i;
      r.dataset.i = i;
      const gs = b.grp && (!blocks[i - 1] || blocks[i - 1].grp !== b.grp), ge = b.grp && (!blocks[i + 1] || blocks[i + 1].grp !== b.grp);
      r.className = 'row t-' + b.type + (hiddenUp(b.el) && b.type !== 'skip' ? ' hid' : '') +
        (b.sec && b.sec.hasAttribute('data-drop') ? ' drop' : '') + (b.grp ? ' grp' : '') + (gs ? ' gs' : '') + (ge ? ' ge' : '');
      r.querySelector('.no').textContent = i + 1;
      const ty = r.querySelector('.ty');
      ty.className = 'ty ty-' + b.type;
      ty.textContent = TY[b.type].name + (b.type === 'q' && b.sec && b.sec.hasAttribute('data-drop') ? '（刪）' : '');
      // 題組開頭、結尾：螢幕報讀念得到（畫面上是左邊紫色線）
      let gl = r.querySelector('.gl');
      if (gs || ge) {
        if (!gl) { gl = document.createElement('span'); gl.className = 'gl'; r.querySelector('.tx').before(gl); }
        gl.textContent = gs && ge ? '題組' : gs ? '題組開始' : '題組結束';
      } else if (gl) gl.remove();
      if (b.type === 'q') qn++;
      frag.appendChild(r);
    });
    list.replaceChildren(frag);
    if (fresh.length) {
      // 新的列一起排算式
      Promise.all(fresh.map(r => r.querySelector('.vt-math') ? typeset(r) : null));
    }
    mark();
  }

  function selRange() {
    if (cur < 0) return [];
    const a = Math.min(anchor < 0 ? cur : anchor, cur), z = Math.max(anchor < 0 ? cur : anchor, cur);
    const out = [];
    for (let i = a; i <= z; i++) out.push(i);
    return out;
  }

  function mark(scroll) {
    const list = $('ly-list');
    const S = new Set(selRange());
    list.querySelectorAll('.row').forEach(r => {
      const i = +r.dataset.i;
      r.classList.toggle('sel', S.has(i) && i !== cur);
      r.classList.toggle('cur', i === cur);
      r.setAttribute('aria-selected', S.has(i) ? 'true' : 'false');
    });
    if (cur >= 0) list.setAttribute('aria-activedescendant', 'ly-r' + cur); else list.removeAttribute('aria-activedescendant');
    const r = $('ly-r' + cur);
    if (r && scroll !== false) {
      const lr = list.getBoundingClientRect(), rr = r.getBoundingClientRect();
      if (rr.top < lr.top || rr.bottom > lr.bottom) list.scrollTop += rr.top - lr.top - list.clientHeight / 3;
    }
    tools();
    if (sv && sv.has()) {
      const b = blocks[cur] && boxOf(blocks[cur]);
      if (b && scroll !== false) {
        if ($('ly-follow').checked && $('ly-fit').value !== 'zoom') $('ly-fit').value = 'zoom';
        sv.focus(b);
      } else sv.redraw();
    }
  }

  function tools() {
    const b = blocks[cur];
    const S = selRange().map(i => blocks[i]);
    const anyText = S.some(x => TEXT.has(x.type));
    $('ly-type').disabled = !anyText;
    if (b && TEXT.has(b.type)) $('ly-type').value = b.type;
    ['ly-up', 'ly-down', 'ly-moveno'].forEach(id => { $(id).disabled = !b; });
    $('ly-edit').disabled = !b || !(TEXT.has(b.type) || DERIVED.has(b.type));
    $('ly-math').disabled = $('ly-edit').disabled;
    $('ly-phrase').disabled = $('ly-edit').disabled;
    $('ly-split').disabled = editing < 0;
    $('ly-merge').disabled = !b || cur === 0 || !(TEXT.has(b.type) || DERIVED.has(b.type));
    $('ly-new').disabled = !V;
    $('ly-del').disabled = !b || b.type === 'page';
    $('ly-drop').disabled = !b || (b.type !== 'q' && b.type !== 'h2');
    $('ly-grp').disabled = !b;
    $('ly-grp').textContent = b && b.grp && selRange().length === 1 ? '取消題組' : '設成題組';
    $('ly-reocr').hidden = !canReread();
    $('ly-reocr').title = hdOn() ? '用本機的辨識套件重新辨識這一塊（R）' : '用網頁版文字辨識重新辨識這一塊（R；只有文字，算式不會變成 LaTeX）';
    $('ly-reocr').disabled = !S.some(x => TEXT.has(x.type) && boxOf(x));
    $('ly-drop').textContent = b && b.type === 'h2' ? (b.el.hasAttribute('data-drop') ? '恢復這個大題' : '刪掉整個大題')
      : b && b.sec && b.sec.hasAttribute('data-drop') ? '恢復這一題' : '刪題';
    const how = $('ly-how');
    const isT = b && b.type === 'table', isF = b && b.type === 'fig', isS = b && b.type === 'score';
    $('ly-how-w').hidden = !(isT || isF || isS);
    $('ly-tac-w').hidden = !isF;
    $('ly-faudio-w').hidden = !isF;
    if (isF) {
      const fa = $('ly-faudio'), cur0 = b.el.hasAttribute('data-audio') ? '=' + b.el.dataset.audio : '';
      const says = [...new Set(['請參閱紙本試卷', '選項請參閱紙本試卷', ...vitoolsPhrases.list().map(x => x.pa.replace(/^[(（](.*)[)）]$/, '$1')).filter(s => s && !/^此(大)?題/.test(s))])];
      const L = [['', '照預設（請參閱紙本試卷）'], ['=', '不念'], ...says.map(s => ['=' + s, s])];
      if (cur0 && !L.some(x => x[0] === cur0)) L.push([cur0, cur0.slice(1)]);
      L.push(['?', '自訂…']);
      fa.replaceChildren(...L.map(x => new Option(x[1], x[0])));
      fa.value = cur0;
    }
    $('ly-omr').hidden = !(isS && hdOn() && vitoolsHaodian.found.omr);
    if (isS) fillOmrPick(b.el); else $('ly-omr-w').hidden = true;
    if (isT || isF || isS) {
      const L = isT ? TBL_HOW : isS ? SCORE_HOW : FIG_HOW, kind = isT ? 't' : isS ? 's' : 'f';
      if (how.dataset.kind !== kind) {
        how.innerHTML = L.map(x => '<option value="' + x[0] + '">' + x[1] + '</option>').join('');
        how.dataset.kind = kind;
      }
      how.value = b.el.dataset.how || L[0][0];
      $('ly-tac').checked = b.el.dataset.tactile === '1';
    }
    const txt = isT && /^(rows|cols)$/.test(b.el.dataset.how || '');
    $('ly-hd-w').hidden = !txt;
    if (txt) {
      $('ly-hrow').value = b.el.dataset.hrow || '';
      $('ly-hcol').value = b.el.dataset.hcol || '';
    }
  }

  function select(i, ext, scroll) {
    if (i < 0 || i >= blocks.length) return;
    endEdit();
    omSel = null; $('ly-om').hidden = true;
    cur = i;
    if (!ext) anchor = i;
    mark(scroll);
  }

  // ---------- 檢查算式（2026-11-15 從 nc「整份算式校對」搬過來；docs/notes/vtdoc.md）----------
  // 算式本身：大括號、\begin／\end 沒配對、MathJax 畫不出來、轉不出點字、會改到整頁的指令；
  // 可能漏掉的：算式後面單獨一個數字（原卷的次方被認成文字）、文字裡像算式的寫法
  const UNSAFE_TEX = /\\(?:re)?newcommand|\\def(?![a-z])|\\let(?![a-z])|\\newenvironment|\\require/;
  const SUSPECT = [
    [/(?<![A-Za-z])[a-z]\d(?![\d.])/, '字母後面直接接數字，可能是上標掉了，例如 x2'],
    [/\d\s*[+\-×÷=<>≤≥≠]\s*[\d(]/, '數字的運算'],
    [/[√π∠△⊥∥≅∼°∞∑∫²³]/, '數學符號'],
    [/(?<![\d/])\d+\s*\/\s*\d+(?![\d/])/, '分數寫成 a/b'],
    [/(?<![A-Za-z])[a-zA-Z]\s*[=<>≤≥]\s*[-\d(a-zA-Z]/, '有字母的等式或不等式']
  ];
  const nemErr = new Map();   // LaTeX → '' 或「轉不出點字」（要等數學點字頁載入，算過就記住）
  let chk = [], chkPos = -1, chkBusy = null;
  function texErr(tex) {
    if (UNSAFE_TEX.test(tex)) return '有 \\newcommand 之類的指令';
    let d = 0;
    for (let i = 0; i < tex.length; i++) {
      const c = tex[i];
      if (c === '\\') { i++; continue; }
      if (c === '{') d++; else if (c === '}' && --d < 0) return '大括號沒配對';
    }
    if (d) return '大括號沒配對';
    const env = [], re = /\\(begin|end)\s*\{([^}]*)\}/g;
    let m;
    while ((m = re.exec(tex))) {
      if (m[1] === 'begin') env.push(m[2]);
      else if (env.pop() !== m[2]) return '\\begin／\\end 沒配對';
    }
    if (env.length) return '\\begin／\\end 沒配對';
    if (window.MathJax && MathJax.tex2mml) {
      try {
        const mm = MathJax.tex2mml(tex);
        if (/<merror/.test(mm)) {
          const t = /<mtext[^>]*>([^<]*)<\/mtext>/.exec(mm);
          return 'MathJax 畫不出來' + (t ? '（' + t[1] + '）' : '');
        }
      } catch (e) { return 'MathJax 畫不出來（' + e.message + '）'; }
    }
    return nemErr.get(tex) || '';
  }
  function shortTex(t) { return t.length > 30 ? t.slice(0, 30) + '…' : t; }
  // todo：還沒轉過點字的 LaTeX 放進去（之後在背景轉）
  function findChecks(todo) {
    const out = [];
    blocks.forEach((b, i) => {
      if (['skip', 'fig', 'score', 'page'].includes(b.type) || hiddenUp(b.el) || b.el.closest('section[data-drop]')) return;
      b.el.querySelectorAll('.vt-math').forEach(s => {
        const tex = (s.dataset.tex || '').trim();
        if (!tex) return;
        if (todo && !nemErr.has(tex)) todo.push(tex);
        const e = texErr(tex);
        if (e) out.push({ i, label: e + '：' + shortTex(tex) });
        const nx = s.nextSibling;
        const m = nx && nx.nodeType === 3 && /[)\]}]$/.test(tex) && /^ ?([1-9])(?![\d.,A-Za-z])/.exec(nx.nodeValue);
        if (m) out.push({ i, label: '可能漏掉的次方：' + shortTex(tex) + ' 後面的「' + m[1] + '」' });
      });
      const els = b.el.matches('h1,h2,h3,h4,p,li,td,th,caption') ? [b.el] : [...b.el.querySelectorAll('td,th,caption,p,li')];
      for (const el of els) {
        const c = el.cloneNode(true);
        c.querySelectorAll('.vt-math').forEach(x => x.replaceWith(' '));
        const t = c.textContent.replace(/^\s*\d+\.\s*/, '').replace(/[(（][A-EＡ-Ｅ][)）]/g, ' ');
        const k = SUSPECT.findIndex(s => s[0].test(t));
        if (k < 0) continue;
        const mm = t.match(SUSPECT[k][0]);
        const a = Math.max(0, mm.index - 8);
        out.push({ i, label: '可能漏掉的算式（' + SUSPECT[k][1] + '）：' + t.slice(a, mm.index + mm[0].length + 8).trim() });
        break;
      }
    });
    return out;
  }
  // 轉點字要用數學點字頁（math-editor.js 的隱藏 iframe），在背景一個一個轉
  async function fillNemeth(todo) {
    const fn = window.vitoolsMathEditor && vitoolsMathEditor.nemeth;
    if (!fn) return;
    for (const tex of new Set(todo)) {
      if (nemErr.has(tex)) continue;
      try { await fn(tex); nemErr.set(tex, ''); }
      catch (e) {
        if (e && e.engine) return;   // 數學點字頁載入失敗：不算算式的錯
        nemErr.set(tex, '轉不出點字');
      }
    }
  }
  // 完整檢查（含轉點字），畫出清單；回傳要看的地方
  function runCheck(force) {
    if (!V) return Promise.resolve([]);
    if (chkBusy) return chkBusy;
    const todo = [];
    findChecks(todo);
    chkBusy = fillNemeth(todo).then(() => {
      chkBusy = null;
      chk = findChecks(null);
      chkPos = -1;
      showChecks(force);
      return chk;
    });
    return chkBusy;
  }
  function showChecks(force) {
    const box = $('ly-chk'), ol = $('ly-chk-list');
    $('ly-chk-n').textContent = chk.length ? chk.length + ' 個地方要看（F8 下一個、Shift＋F8 上一個）' : '沒有找到要看的地方';
    ol.textContent = '';
    chk.forEach((c, k) => {
      const li = document.createElement('li');
      const bt = document.createElement('button');
      bt.type = 'button';
      bt.className = 'ly-chk-go';
      bt.textContent = '第 ' + (c.i + 1) + ' 塊：' + c.label;
      bt.addEventListener('click', () => goCheck(k));
      li.appendChild(bt);
      ol.appendChild(li);
    });
    if (force || chk.length) box.hidden = false;
    $('ly-check').textContent = '⚠ 檢查算式' + (chk.length ? '（' + chk.length + '）' : '');
  }
  function goCheck(k) {
    const c = chk[k];
    if (!c) return;
    chkPos = k;
    select(c.i);
    $('ly-list').focus();
    $('ly-chk-list').querySelectorAll('.ly-chk-go').forEach((b, j) => b.classList.toggle('cur', j === k));
    status('檢查算式 第 ' + (k + 1) + '／' + chk.length + ' 個，第 ' + (c.i + 1) + ' 塊：' + c.label);
  }
  // F8／Shift＋F8：照目前的內容重新找（改過的就不再列），跳到選到的區塊之後（之前）的下一個
  function stepCheck(d) {
    if (!V) return;
    chk = findChecks(null);
    if (!$('ly-chk').hidden) showChecks(true);
    if (!chk.length) { status('檢查算式：沒有找到要看的地方'); return; }
    let k;
    if (d > 0) {
      k = chk.findIndex((c, j) => c.i > cur || (c.i === cur && j > chkPos && chk[chkPos] && chk[chkPos].i === cur));
      if (k < 0) k = 0;
    } else {
      k = -1;
      for (let j = chk.length - 1; j >= 0; j--) {
        const c = chk[j];
        if (c.i < cur || (c.i === cur && chkPos >= 0 && j < chkPos && chk[chkPos] && chk[chkPos].i === cur)) { k = j; break; }
      }
      if (k < 0) k = chk.length - 1;
    }
    goCheck(k);
  }

  // ---------- 左邊：原卷上的框 ----------
  function drawBoxes(ov, page) {
    if (!V) return;
    const S = new Set(selRange());
    const num = $('ly-onum').checked;
    blocks.forEach((b, i) => {
      if (b.type === 'page') return;
      const bx = boxOf(b);
      if (!bx || bx.page !== page) return;
      // 同一個框（例：一個區塊拆出的幾個選項）只畫第一次，選到的另外畫
      const st = orderSeq ? (orderSeq.includes(b.el) ? ' sel' : '') : (i === cur ? ' cur' : S.has(i) ? ' sel' : '');
      const d = sv.boxDiv(bx, 'ty-' + b.type + (hiddenUp(b.el) ? ' hid' : '') + st,
        (i + 1) + '. ' + TY[b.type].name + '：' + b.el.textContent.slice(0, 40));
      d.dataset.i = i;
      if (num) { const n = document.createElement('span'); n.className = 'n'; n.textContent = i + 1; d.appendChild(n); }
      // 選到的框：四邊四角的控制點拖曳改大小，拖框的中間搬位置
      if (i === cur && !orderSeq) ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(h => {
        const k = document.createElement('span'); k.className = 'hd hd-' + h; k.dataset.h = h; d.appendChild(k);
      });
      if (i === cur && !orderSeq) {
        const x = document.createElement('span');
        x.className = 'del'; x.textContent = '✕'; x.title = '刪除這一塊（Delete）';
        d.appendChild(x);
      }
      ov.appendChild(d);
    });
    ((V.meta && V.meta.omitted) || []).forEach((o, k) => {
      if (o.page !== page || o.done) return;
      const d = sv.boxDiv(o.box, o.kind === 'uncovered' ? 'om-unc' : 'om-skip',
        (o.kind === 'uncovered' ? '沒被收進任何區塊：' : '略過（沒輸出）：') + o.text);
      d.dataset.om = k;
      if (omSel === k) d.classList.add('cur');
      ov.appendChild(d);
    });
  }

  function showOmitted(k) {
    const o = V.meta.omitted[k];
    endEdit();
    omSel = k;
    $('ly-om').hidden = false;
    $('ly-om-text').textContent = (o.kind === 'uncovered' ? '這裡的字沒被收進任何區塊，沒有輸出：\n' : '這一塊在辨識套件被設成「略過」，沒有輸出：\n') + (o.text || '（沒有文字）');
    sv.redraw();
  }

  // 沒輸出的字加回來：放在原卷上位置在它前面的最後一塊後面
  function addOmitted(all) {
    const o0 = V.meta.omitted[omSel];
    if (!o0) return;
    snap();
    // 「這一頁同樣的都加回來」：同一頁、同一種的，同一行的接成一段（左到右），一行有好幾個選項記號就拆成選項
    const list = all ? V.meta.omitted.filter(x => x.page === o0.page && x.kind === o0.kind) : [o0];
    let last = -1, n = 0;
    toLines(list).forEach(ln => {
      const parts = splitOpts(ln.text);
      parts.forEach((t, k) => {
        const o = { page: ln.page, box: ln.box, text: t };
        last = k === 0 ? addOne(o, parts.length > 1 ? 'opt' : 'p') : addOne(o, 'opt', last + 1);
        n++;
      });
    });
    list.forEach(o => V.meta.omitted.splice(V.meta.omitted.indexOf(o), 1));
    omSel = null;
    $('ly-om').hidden = true;
    build(); changed();
    render();
    select(last);
    status('加回來 ' + n + ' 塊（類型先設好了，不對的用數字鍵改；位置不對用 Alt＋↑↓ 搬）');
  }

  // 同一行（上下重疊超過一半）的接起來，左到右
  function toLines(list) {
    const it = list.map(o => ({ o, y0: o.box[1], y1: o.box[3] })).sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
    const L = [];
    it.forEach(x => {
      const ln = L.find(l => {
        const ov = Math.min(l.y1, x.y1) - Math.max(l.y0, x.y0);
        return ov > 0.5 * Math.min(l.y1 - l.y0, x.y1 - x.y0);
      });
      if (ln) { ln.items.push(x.o); ln.y0 = Math.min(ln.y0, x.y0); ln.y1 = Math.max(ln.y1, x.y1); }
      else L.push({ items: [x.o], y0: x.y0, y1: x.y1 });
    });
    return L.sort((a, b) => a.y0 - b.y0).map(l => {
      const its = l.items.sort((a, b) => a.box[0] - b.box[0]);
      return {
        page: its[0].page,
        box: [Math.min(...its.map(o => o.box[0])), l.y0, Math.max(...its.map(o => o.box[2])), l.y1],
        text: its.map(o => (o.text || '').trim()).filter(Boolean).join(' ')
      };
    });
  }

  function splitOpts(t) {
    const re = /[(（]\s*[A-EＡ-Ｅ]\s*[)）]/g, at = [];
    let m;
    while ((m = re.exec(t))) at.push(m.index);
    if (at.length < 2) return [t];
    const out = [];
    if (at[0] > 0 && t.slice(0, at[0]).trim()) out.push(t.slice(0, at[0]).trim());
    at.forEach((a, k) => out.push(t.slice(a, k + 1 < at.length ? at[k + 1] : t.length).trim()));
    return out;
  }

  // 新拉的框放在哪裡：目前選到的區塊（表格、附圖連同後面的文字）後面；沒選到 → null（照原卷位置）
  function afterCur() { return cur >= 0 && blocks[cur] ? unitEnd(cur) + 1 : null; }
  function addOne(o, type, pos) {
    const el = main.ownerDocument.createElement('p');
    el.dataset.box = o.page + ' ' + o.box.map(x => (+x).toFixed(4)).join(' ');
    setInline(el, o.text || '');
    if (type === 'opt') { el.className = 'vt-opt'; retypeLabel(el); }
    if (pos != null) { blocks.splice(pos, 0, { el, type }); return pos; }
    let at = -1;
    blocks.forEach((b, i) => {
      const bx = boxOf(b);
      if (bx && (bx.page < o.page || (bx.page === o.page && bx.y0 <= o.box[1] + 0.002))) at = i;
    });
    // 加在題目／選項的後面時，別插在表格、附圖和它的文字中間
    while (at + 1 < blocks.length && DERIVED.has(blocks[at + 1].type)) at++;
    blocks.splice(at + 1, 0, { el, type: type || 'p' });
    return at + 1;
  }

  // 文字（算式寫成 \( \)）→ 元素內容
  function setInline(el, text) {
    const keep = [...el.children].filter(c => c.tagName === 'TEMPLATE');   // 刪掉的大題內容收在大題標題裡，改字時留著
    el.textContent = '';
    keep.forEach(t => el.appendChild(t));
    const re = /\\\((.+?)\\\)/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) el.appendChild(el.ownerDocument.createTextNode(text.slice(last, m.index)));
      const s = el.ownerDocument.createElement('span');
      s.className = 'vt-math';
      s.dataset.tex = m[1];
      s.textContent = '\\(' + m[1] + '\\)';
      el.appendChild(s);
      last = re.lastIndex;
    }
    if (last < text.length) el.appendChild(el.ownerDocument.createTextNode(text.slice(last)));
  }

  // ---------- 操作 ----------
  function setType(t) {
    const S = selRange().filter(i => TEXT.has(blocks[i].type) && blocks[i].type !== t);
    if (!S.length) return;
    // 刪掉的題目不能直接改類型
    if (S.some(i => blocks[i].sec && blocks[i].sec.hasAttribute('data-drop'))) { status('刪掉的題目先「恢復這一題」再改類型'); return; }
    snap();
    S.forEach(i => retype(blocks[i], t));
    build(); changed();
    render();
    status(S.length + ' 塊改成「' + TY[t].name + '」');
  }

  // 一個單位：表格／附圖連同後面的表格文字、圖中文字、圖的敘述
  function unitEnd(i) {
    let e = i;
    if (blocks[i] && (blocks[i].type === 'table' || blocks[i].type === 'fig')) while (e + 1 < blocks.length && DERIVED.has(blocks[e + 1].type)) e++;
    return e;
  }
  function unitStart(i) {
    let s = i;
    while (s > 0 && DERIVED.has(blocks[s].type) && (blocks[s - 1].type === 'table' || blocks[s - 1].type === 'fig' || DERIVED.has(blocks[s - 1].type))) s--;
    return s;
  }

  function move(d) {
    let S = selRange();
    if (!S.length) return;
    let a = S[0], z = unitEnd(S[S.length - 1]);
    if (DERIVED.has(blocks[a].type)) a = unitStart(a);
    if (d < 0 && a === 0 || d > 0 && z === blocks.length - 1) return;
    snap();
    const seg = blocks.splice(a, z - a + 1);
    let to;
    if (d < 0) to = unitStart(a - 1);
    else { to = unitEnd(a) + 1; }
    blocks.splice(to, 0, ...seg);
    const off = to - a;
    cur += off; anchor = (anchor < 0 ? cur : anchor + off);
    build(); changed();
    render();
  }

  function startEdit() {
    const b = blocks[cur];
    if (!b || !(TEXT.has(b.type) || DERIVED.has(b.type))) return;
    if (editing === cur) return;
    endEdit();
    const tx = $('ly-r' + cur).querySelector('.tx');
    editing = cur;
    editMaths = [...b.el.querySelectorAll('.vt-math')];
    tx.querySelectorAll('.vt-math').forEach((s, k) => { s.dataset.mi = k; s.contentEditable = 'false'; });
    tx.querySelectorAll('.vt-phrase').forEach(s => { s.contentEditable = 'false'; });
    tx.contentEditable = 'true';
    tx.focus();
    const sel = getSelection(), r = document.createRange();
    r.selectNodeContents(tx); r.collapse(false);
    sel.removeAllRanges(); sel.addRange(r);
    tools();
    status('改字中：Enter 或 Esc 改完，Shift＋Enter 換行，Ctrl＋Enter 從游標處分段，Ctrl＋M 插入算式；點兩下算式（或游標在算式旁按 Ctrl＋Shift＋M）改算式');
  }

  // 編輯區 → 真正的元素內容（算式換回原本的元素，MathML、信心、裁圖都還在）
  function realNodes(container, maths) {
    const c = container.cloneNode(true);
    c.querySelectorAll('[data-mi]').forEach(s => {
      const m = maths[+s.dataset.mi];
      if (m) s.replaceWith(m.cloneNode(true)); else s.remove();
    });
    c.querySelectorAll('mjx-container, mjx-assistive-mml').forEach(e => e.remove());
    c.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
    c.querySelectorAll('div').forEach(dv => { dv.before(main.ownerDocument.createElement('br')); dv.replaceWith(...dv.childNodes); });
    return [...c.childNodes].map(n => main.ownerDocument.importNode(n, true));
  }

  function endEdit(cancel) {
    if (editing < 0) return;
    const b = blocks[editing];
    const r = $('ly-r' + editing);
    const tx = r && r.querySelector('.tx');
    const i = editing;
    editing = -1;
    if (!b || !tx) return;
    tx.contentEditable = 'false';
    const before = vitoolsVtdoc.inlineText(b.el);
    if (!cancel) {
      const nodes = realNodes(tx, editMaths);
      const probe = main.ownerDocument.createElement('p');
      probe.append(...nodes.map(n => n.cloneNode(true)));
      if (vitoolsVtdoc.inlineText(probe) !== before) {
        snap();
        const keep = [...b.el.children].filter(c => c.tagName === 'TEMPLATE');   // 刪掉的大題內容收在標題裡
        b.el.replaceChildren(...nodes, ...keep);
        changed();
      }
    }
    rowOf.delete(b.el);
    render();
    cur = i; mark(false);
    $('ly-list').focus();
    tools();
  }

  function editMath(span) {
    const b = blocks[cur];
    if (!b) return;
    const k = +span.dataset.mi;
    const real = editing >= 0 ? editMaths[k] : b.el.querySelectorAll('.vt-math')[[...$('ly-r' + cur).querySelectorAll('.vt-math')].indexOf(span)];
    if (!real) return;
    const inEdit = editing >= 0;
    const rng = inEdit ? saveCaret() : null;
    vitoolsMathEditor.open({
      title: '改算式', tex: real.dataset.tex || '',
      onApply: tex => {
        if (!tex || tex === real.dataset.tex) { if (inEdit) restoreCaret(rng); return; }
        snap();
        setTex(real, tex);
        changed();
        if (inEdit && editing >= 0) {   // 改字中：編輯區裡那個算式也換掉，繼續改字
          span.dataset.tex = tex;
          showTex(span, tex);
          restoreCaret(rng);
          status('算式改好了；繼續改字（Enter 或 Esc 改完）');
          return;
        }
        rowOf.delete(b.el);
        render();
        status('算式改好了');
      },
      onCancel: () => { if (inEdit) restoreCaret(rng); },
    });
  }
  // 算式元素換成新的 LaTeX（MathML 由 nc 或存檔時重轉；舊的「確認正確」標記拿掉）
  function setTex(el, tex) {
    el.dataset.tex = tex;
    el.textContent = '\\(' + tex + '\\)';
    el.removeAttribute('data-checked');
  }
  function showTex(el, tex) {
    try { el.innerHTML = window.MathJax && MathJax.tex2mml ? MathJax.tex2mml(tex, { display: false }) : '\\(' + tex + '\\)'; }
    catch (e) { el.textContent = '\\(' + tex + '\\)'; }
  }
  // 改字中打開對話框：先記住游標，關掉後放回去（編輯區失去焦點不算改完，見 focusout）
  function saveCaret() {
    const tx = editing >= 0 && $('ly-r' + editing) && $('ly-r' + editing).querySelector('.tx');
    const s = getSelection();
    return tx && s.rangeCount && tx.contains(s.anchorNode) ? { tx, r: s.getRangeAt(0).cloneRange() } : { tx, r: null };
  }
  function restoreCaret(c) {
    if (!c || !c.tx || editing < 0) return;
    c.tx.focus();
    const s = getSelection();
    s.removeAllRanges();
    if (c.r) s.addRange(c.r);
    else { const r = document.createRange(); r.selectNodeContents(c.tx); r.collapse(false); s.addRange(r); }
  }
  function editMathAtCaret() {
    const s = getSelection();
    if (editing < 0 || !s.rangeCount) return;
    const r = s.getRangeAt(0), n = r.startContainer, o = r.startOffset;
    const near = [];
    if (n.nodeType === 1) near.push(n.childNodes[o - 1], n.childNodes[o]);
    else {
      if (o === 0) near.push(n.previousSibling);
      if (o === n.length) near.push(n.nextSibling);
      near.push(n.parentElement);
    }
    const m = near.map(x => x && x.closest ? x.closest('.vt-math') : null).find(Boolean);
    if (m && m.dataset.mi != null) editMath(m);
    else status('游標旁邊沒有算式（游標要緊貼著算式）');
  }
  // 插入常用詞句（P、工具列「常用詞句」）：改字中插在游標處；沒在改字就接在這一段最後面
  function insertPhrase() {
    const b = blocks[cur];
    if (!b || !(TEXT.has(b.type) || DERIVED.has(b.type))) { status('先選一段文字（題目、選項、文字…），再插入常用詞句'); return; }
    const inEdit = editing === cur;
    const c = inEdit ? saveCaret() : null;
    vitoolsPhrases.open({
      onPick: it => {
        const D = main.ownerDocument;
        if (inEdit && editing >= 0) {
          restoreCaret(c);
          const s = vitoolsVtdoc.makePhrase(document, it.pb, it.pa);
          s.contentEditable = 'false';
          const sel = getSelection();
          const r = sel.rangeCount ? sel.getRangeAt(0) : null;
          if (r && c.tx.contains(r.startContainer)) { r.deleteContents(); r.insertNode(s); }
          else c.tx.appendChild(s);
          const after = document.createRange();
          after.setStartAfter(s); after.collapse(true);
          sel.removeAllRanges(); sel.addRange(after);
          status('插入了「' + vitoolsVtdoc.phraseLabel(it.pb, it.pa) + '」；繼續改字，Enter 或 Esc 改完');
          return;
        }
        snap();
        const t = b.el.textContent;
        if (t && !/\s$/.test(t)) b.el.appendChild(D.createTextNode(' '));
        b.el.appendChild(vitoolsVtdoc.makePhrase(D, it.pb, it.pa));
        changed();
        rowOf.delete(b.el);
        render();
        mark(false);
        $('ly-list').focus();
        status('這一段最後面加上「' + vitoolsVtdoc.phraseLabel(it.pb, it.pa) + '」（Ctrl＋Z 復原）');
      },
      onCancel: () => { if (inEdit) restoreCaret(c); },
    });
  }
  // 附圖在音檔裡的念法（data-audio；沒有＝照朗讀與音檔的設定，預設「請參閱紙本試卷」；空字串＝不念）
  function setFigAudio(v) {
    const b = blocks[cur];
    if (!b || b.type !== 'fig') return;
    if (v === '?') {
      const t = prompt('這張附圖在音檔裡念什麼？（空白＝不念）', b.el.dataset.audio || '');
      if (t == null) { tools(); return; }
      v = '=' + t.trim();
    }
    const old = b.el.hasAttribute('data-audio') ? '=' + b.el.dataset.audio : '';
    if (v === old) return;
    snap();
    if (v === '') b.el.removeAttribute('data-audio'); else b.el.dataset.audio = v.slice(1);
    changed(); rowOf.delete(b.el); render(); mark(false);
    status(v === '' ? '這張附圖照預設念（朗讀與音檔的設定，預設「請參閱紙本試卷」）' : v === '=' ? '這張附圖在音檔裡不念' : '這張附圖在音檔裡念「' + v.slice(1) + '」');
  }
  // 插入一個新的算式（M；改字中 Ctrl＋M 插在游標處，沒有在改字就先進入改字、插在最後）
  function insertMath() {
    const b = blocks[cur];
    if (!b || !(TEXT.has(b.type) || DERIVED.has(b.type))) { status('先選一段文字（題目、選項、文字…），再插入算式'); return; }
    if (editing !== cur) startEdit();
    if (editing < 0) return;
    const c = saveCaret();
    vitoolsMathEditor.open({
      title: '插入算式',
      onApply: tex => {
        if (!tex || editing < 0) { restoreCaret(c); return; }
        const real = main.ownerDocument.createElement('span');
        real.className = 'vt-math';
        setTex(real, tex);
        editMaths.push(real);
        const s = document.createElement('span');
        s.className = 'vt-math';
        s.dataset.tex = tex;
        s.dataset.mi = editMaths.length - 1;
        s.contentEditable = 'false';
        showTex(s, tex);
        restoreCaret(c);
        const sel = getSelection();
        const r = sel.rangeCount ? sel.getRangeAt(0) : null;
        if (r && c.tx.contains(r.startContainer)) { r.deleteContents(); r.insertNode(s); }
        else c.tx.appendChild(s);
        const after = document.createRange();   // 游標放到算式後面，可以接著打字
        after.setStartAfter(s); after.collapse(true);
        sel.removeAllRanges(); sel.addRange(after);
        status('插入了算式；繼續改字，Enter 或 Esc 改完');
      },
      onCancel: () => restoreCaret(c),
    });
  }

  function split() {
    if (editing < 0) return;
    const b = blocks[editing], tx = $('ly-r' + editing).querySelector('.tx');
    const s = getSelection();
    if (!s.rangeCount || !tx.contains(s.anchorNode)) return;
    const r = s.getRangeAt(0).cloneRange();
    r.collapse(true);
    r.setEnd(tx, tx.childNodes.length);
    const tail = r.extractContents();
    const holder = document.createElement('div');
    holder.appendChild(tail);
    const maths = editMaths;
    const i = editing;
    editing = -1;
    snap();
    b.el.replaceChildren(...realNodes(tx, maths));
    const nt = b.type === 'q' ? 'p' : b.type;
    const el = main.ownerDocument.createElement(TY[nt] && TY[nt].tag || 'p');
    if (TY[nt] && TY[nt].cls) el.className = TY[nt].cls;
    if (DERIVED.has(nt)) el.className = 'vt-' + nt;
    const src = b.type === 'q' && b.sec ? b.sec : b.el;
    ['data-blk', 'data-box', 'lang'].forEach(a => { if (src.hasAttribute(a)) el.setAttribute(a, src.getAttribute(a)); });
    if (b.el.hidden) el.hidden = true;
    const nodes = realNodes(holder, maths);
    el.append(...nodes);
    if (el.firstChild && el.firstChild.nodeType === 3) el.firstChild.nodeValue = el.firstChild.nodeValue.replace(/^\s+/, '');
    blocks.splice(i + 1, 0, { el, type: nt });
    if (nt === 'opt') retypeLabel(el);
    build(); changed();
    rowOf.delete(b.el);
    render();
    select(i + 1);
    status('分成兩段了');
  }

  function retypeLabel(el) {
    const m = /^\s*[(（]\s*([A-Za-zＡ-Ｚ甲乙丙丁戊])\s*[)）]/.exec(el.textContent);
    if (m) el.dataset.label = m[1];
  }

  const isText = b => b && (TEXT.has(b.type) || DERIVED.has(b.type));

  // b 的內容接到 p 後面（英數字之間補空白），位置取兩塊的聯集
  function joinInto(p, b) {
    const a = p.el.textContent, z = b.el.textContent;
    if (/[A-Za-z0-9,.;:?!]$/.test(a.trim()) && /^[A-Za-z0-9(]/.test(z.trim())) p.el.appendChild(main.ownerDocument.createTextNode(' '));
    while (b.el.firstChild) p.el.appendChild(b.el.firstChild);
    const pa = boxOf(p), ba = boxOf(b);
    const tgt = p.type === 'q' && p.sec ? p.sec : p.el;
    if (ba && (!pa || pa.page === ba.page)) {
      const u = pa ? [Math.min(pa.x0, ba.x0), Math.min(pa.y0, ba.y0), Math.max(pa.x1, ba.x1), Math.max(pa.y1, ba.y1)] : [ba.x0, ba.y0, ba.x1, ba.y1];
      tgt.dataset.box = ba.page + ' ' + u.map(x => x.toFixed(4)).join(' ');
    }
  }

  // 選了好幾塊：全部併成第一塊；只選一塊：併到上一段
  function merge() {
    const S = selRange();
    endEdit();
    if (S.length > 1) {
      const T = S.filter(i => isText(blocks[i]));
      if (T.length < 2) { status('選到的文字區塊不到兩塊，不能合併'); return; }
      snap();
      const p = blocks[T[0]];
      T.slice(1).forEach(i => joinInto(p, blocks[i]));
      const rm = new Set(T.slice(1));
      blocks = blocks.filter((x, i) => !rm.has(i));
      build(); changed();
      rowOf.delete(p.el);
      render();
      select(T[0]);
      status(T.length + ' 塊併成一段了');
      return;
    }
    const b = blocks[cur];
    if (!isText(b) || cur === 0) return;
    let j = cur - 1;
    while (j >= 0 && blocks[j].type === 'page') j--;
    const p = blocks[j];
    if (!isText(p)) { status('前一塊不是文字，不能合併'); return; }
    snap();
    joinInto(p, b);
    blocks.splice(cur, 1);
    build(); changed();
    rowOf.delete(p.el);
    render();
    select(j);
    status('併到上一段了');
  }

  // ---------- 排順序：在原卷上依閱讀順序點框 ----------
  // 單位：連續、同一個框的幾塊（辨識套件一個區塊拆出的選項）＋表格／附圖後面的文字
  let orderSeq = null;
  function unitAt(i) {
    let a = unitStart(i), z = unitEnd(i);
    const key = x => (blocks[x].type === 'q' && blocks[x].sec ? blocks[x].sec : blocks[x].el).dataset.box || '';
    const k = key(a);
    if (k) {
      while (a > 0 && key(a - 1) === k) a = unitStart(a - 1);
      while (z + 1 < blocks.length && key(z + 1) === k) z = unitEnd(z + 1);
    }
    return [a, z];
  }
  function toggleOrder() {
    endEdit();
    if (orderSeq) {
      orderSeq = null;
      $('ly-order').classList.remove('pri');
      status('排順序結束');
    } else {
      if (!sv.has()) { status('沒有原卷，不能在原卷上排順序；請用 Alt＋↑↓ 搬'); return; }
      orderSeq = [];
      $('ly-order').classList.add('pri');
      snap();
      status('排順序：照閱讀順序在原卷上點這一頁的框；沒點到的排在後面。再按「排順序」或 Esc 結束');
    }
    sv.redraw();
  }
  function orderClick(i) {
    const page = sv.page;
    const head = x => boxOf(blocks[x]);
    const [ua] = unitAt(i);
    const el0 = blocks[ua].el;
    if (orderSeq.includes(el0)) return;
    orderSeq.push(el0);
    // 這一頁的單位（照目前順序）
    const units = [];
    for (let x = 0; x < blocks.length;) {
      const [a, z] = unitAt(x);
      const bx = head(a);
      if (bx && bx.page === page) units.push(blocks.slice(a, z + 1));
      x = z + 1;
    }
    const first = blocks.indexOf(units[0][0]);
    const all = new Set(units.flat());
    const picked = orderSeq.map(e => units.find(u => u[0].el === e)).filter(Boolean);
    const rest = units.filter(u => !picked.includes(u));
    const rem = blocks.filter(b => !all.has(b));
    const before = blocks.slice(0, first).filter(b => !all.has(b)).length;
    rem.splice(before, 0, ...picked.flat(), ...rest.flat());
    blocks = rem;
    build(); changed();
    render();
    cur = anchor = blocks.indexOf(picked[picked.length - 1][0]);
    mark(false);
    status('排順序：已點 ' + orderSeq.length + ' 塊（再按「排順序」或 Esc 結束）');
  }

  // ---------- 套用到所有頁：這一塊的位置，每頁同樣位置的都改成同樣類型（例：頁首都略過） ----------
  function applyAllPages() {
    const b = blocks[cur], src = b && boxOf(b);
    if (!src || !TEXT.has(b.type)) { status('選一塊有位置的文字區塊（例如頁首）再套用到所有頁'); return; }
    const area = x => Math.max(1e-6, (x.x1 - x.x0) * (x.y1 - x.y0));
    const ov = (x, y) => Math.max(0, Math.min(x.x1, y.x1) - Math.max(x.x0, y.x0)) * Math.max(0, Math.min(x.y1, y.y1) - Math.max(x.y0, y.y0));
    const hit = blocks.map((x, i) => i).filter(i => {
      const x = blocks[i], bx = boxOf(x);
      return i !== cur && bx && bx.page !== src.page && TEXT.has(x.type) && x.type !== b.type && ov(bx, src) > 0.5 * area(bx);
    });
    if (!hit.length) { status('其他頁同樣位置沒有要改的區塊'); return; }
    snap();
    hit.forEach(i => retype(blocks[i], b.type));
    build(); changed();
    render();
    status('其他頁同樣位置的 ' + hit.length + ' 塊都改成「' + TY[b.type].name + '」');
  }

  // ---------- 拉框新增區塊 ----------
  let drag = null, bxEdit = null;   // bxEdit：拖曳改既有區塊的框
  function ovPoint(e) {
    const r = $('ly-ov').getBoundingClientRect();
    return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
  }
  // ---------- 本機辨識套件（偵測到才有） ----------
  function hdOn() { return !!(window.vitoolsHaodian && vitoolsHaodian.found); }
  let hdUpdFor = null;   // 查過新版的辨識套件版本
  function showHd() {
    const f = hdOn() && vitoolsHaodian.found;
    $('ly-hd').hidden = !f;
    $('ly-hd-find').hidden = !!f;
    $('ly-hd-what').hidden = !!f;
    // 桌面版 0.5.1 起：沒有辨識套件就直接給「安裝」按鈕（haodian-ocr.js installPanel）
    const inst = $('ly-hd-inst');
    if (f) inst.hidden = true;
    else if (!inst.childElementCount && !inst.dataset.asked && window.vitoolsHaodian && vitoolsHaodian.installPanel) {
      inst.dataset.asked = '1';
      vitoolsHaodian.installPanel(inst, status, () => { inst.textContent = ''; delete inst.dataset.asked; showHd(); });
    } else inst.hidden = !inst.childElementCount;
    if (f) $('ly-hd-name').textContent = f.lazy ? '已找到辨識套件 ' + (f.version || '') + '（桌面版，用到時在背景開啟）'
      + (f.cloud ? '。注意：辨識套件放在雲端硬碟或可移除的磁碟上，磁碟暫時斷線時辨識會中斷，建議搬到這台電腦的磁碟' : '')
      : '已連上辨識套件 ' + (f.version || '') + '（' + f.base.replace(/^http:\/\//, '').replace(/\/$/, '') + '）';
    // GitHub 上有新版：提示（0.4.3 起可以直接按「更新辨識套件」）；同一個版本只查一次
    if (f && f.version !== hdUpdFor && vitoolsHaodian.updateNotice) {
      hdUpdFor = f.version;
      const el = $('ly-hd-upd');
      el.onupdated = () => showHd();
      vitoolsHaodian.updateNotice(el, status);
    }
    // 拉框方式：「文字＋算式」只有連上辨識套件才有；「一個算式」沒辨識套件時用網頁版辨識（mfr-web.js）
    const dm = $('ly-dragmode'), au = dm.querySelector('option[value="auto"]'), tx = dm.querySelector('option[value="text"]');
    const was = au.hidden;
    au.hidden = au.disabled = !f;
    tx.hidden = tx.disabled = !f && !window.vitoolsOcr;
    tx.textContent = '拉框：辨識純文字' + (f ? '（辨識套件）' : '（網頁辨識）');
    if (tx.disabled && dm.value === 'text') dm.value = 'layer';
    if (f && was) dm.value = 'auto';
    if (!f && dm.value === 'auto') dm.value = 'layer';
    dm.querySelector('option[value="math"]').textContent = '拉框：辨識成一個算式' + (f ? '（辨識套件）' : '（網頁辨識）');
    dm.querySelector('option[value="math"]').hidden = !f && !window.vitoolsMfr;
    $('ly-mode-w').hidden = !(sv && sv.has());
    showMode();
    tools();
  }
  // 網頁版文字辨識（沒有辨識套件時）：模型第一次用才下載（約 8 MB）
  function webOcr(cv) {
    const pct = m => Math.round(m.loaded / m.total * 100);
    vitoolsOcr.onprogress = m => {
      if (m.stage === 'download' && !m.local) status('下載文字辨識模型（只有第一次，約 8 MB）… ' + pct(m) + '%');
      else if (m.stage === 'init') status('載入文字辨識模型…');
    };
    return vitoolsOcr.recognize(cv);
  }
  // 網頁版辨識一個算式（沒有辨識套件時）：模型第一次用才下載
  async function webMath(page, box) {
    hdBusy = true;
    busyOn('辨識算式中');
    try {
      const pct = m => Math.round(m.loaded / m.total * 100);
      vitoolsMfr.onprogress = m => {
        if (m.stage === 'download' && !m.local) status('下載算式辨識模型（只有第一次，約 33 MB）… ' + pct(m) + '%');
        else if (m.stage === 'init' || m.stage === 'download') status('載入算式辨識模型…');
      };
      if (!vitoolsMfr.loaded()) status((await vitoolsMfr.cached()) ? '載入算式辨識模型…' : '下載算式辨識模型（只有第一次，約 33 MB）…');
      else status('辨識中…');
      const cv = await sv.cropCanvas(page, box, 2);
      await vitoolsMfr.load();
      status('辨識中…');
      const t0 = performance.now();
      const r = await vitoolsMfr.recognize(cv);
      r.sec = (performance.now() - t0) / 1000;
      return r;
    } finally { hdBusy = false; busyOff(); }
  }
  function findHd() {
    if (!window.vitoolsHaodian) return;
    $('ly-hd-find').disabled = true;
    const desk = window.vitoolsDesktop && (vitoolsDesktop.features || []).includes('recognizer');
    vitoolsHaodian.detect()
      // 桌面版找不到：讓使用者選辨識套件的資料夾（放在 ViTools 資料夾以外的地方時）
      .then(f => f || !desk ? f : (status('沒在 ViTools 資料夾裡找到辨識套件，請選「vi-tools辨識套件」資料夾的位置'), vitoolsHaodian.pick()))
      .catch(e => { status('選資料夾：' + e.message); return null; })
      .then(f => {
        $('ly-hd-find').disabled = false;
        showHd();
        if (f) status(f.lazy ? '找到 vi-tools 辨識套件，第一次辨識時會在背景開啟' : '找到本機的 vi-tools 辨識套件，可以重新辨識（R）、拉框辨識');
        else if (!desk) status('沒找到本機的 vi-tools 辨識套件：要先雙擊「vi-tools辨識套件.cmd」打開它（還沒下載的話，見「什麼是辨識套件？」）');
        else status('沒有選到辨識套件。把解壓縮的「vi-tools辨識套件」資料夾放進 ViTools 資料夾，或再按一次選位置（還沒下載的話，見「什麼是辨識套件？」）');
      });
  }
  let hdBusy = false, reStep = '';   // reStep：重新辨識好幾塊時的「第 2／5 塊」
  function hd(page, box, opt) {
    hdBusy = true;
    busyOn(reStep ? '重新辨識' + reStep : '辨識中');
    const lazy = vitoolsHaodian.found && vitoolsHaodian.found.lazy;
    status(reStep + '辨識中…（' + (lazy ? '要先開啟辨識套件、載入模型，大約 20～60 秒' : '第一次辨識要載入模型，比較久') + '）');
    return vitoolsHaodian.ensure(s => status(s + '，之後辨識'))
      .then(() => sv.regionSource(page, box)).then(src => vitoolsHaodian.recognize(src, box, opt))
      .then(r => {   // 弧：\widehat{AB} → \overset{\frown}{AB}（舊版辨識套件沒改）
        if (r && r.tex) r.tex = vitoolsVtdoc.fixTex(r.tex);
        if (r && Array.isArray(r.lines)) r.lines = r.lines.map(t => typeof t === 'string' ? vitoolsVtdoc.arcTex(t) : t);
        return r;
      })
      .finally(() => { hdBusy = false; busyOff(); });
  }
  // 辨識出來的一行 → 類型：題號開頭＝題目、(A) 開頭＝選項，其他照 dflt
  function lineType(t, dflt) {
    if (/^\s*\d+\s*[.．、]\s*\S/.test(t)) return 'q';
    if (/^\s*[(（]\s*[A-EＡ-Ｅ]\s*[)）]/.test(t)) return 'opt';
    return dflt;
  }
  function mathBlock(page, box, r) {
    const el = main.ownerDocument.createElement('p');
    el.dataset.box = page + ' ' + box.map(x => (+x).toFixed(4)).join(' ');
    // 「AB=8, BC=5」「A, B」：算式裡的逗號、頓號拆到算式外（mfr-tidy.js splitList，辨識套件同規則）
    const list = window.vitoolsMfrTidy && vitoolsMfrTidy.splitList(r.tex);
    if (list) { setInline(el, list); return el; }
    const s = main.ownerDocument.createElement('span');
    s.className = 'vt-math';
    s.dataset.tex = r.tex;
    if (r.score != null) s.dataset.conf = r.score.toFixed(2);
    s.textContent = '\\(' + r.tex + '\\)';
    el.appendChild(s);
    return el;
  }
  // 新的元素（類型 t）；題目要包 section
  function newBlock(t, text, boxAttr) {
    const d = TY[t] || TY.p;
    const el = main.ownerDocument.createElement(d.tag);
    if (d.cls) el.className = d.cls;
    setInline(el, text);
    if (t === 'opt') retypeLabel(el);
    const b = { el, type: t };
    if (t === 'q') {
      const sec = main.ownerDocument.createElement('section');
      sec.className = 'vt-q';
      if (boxAttr) sec.dataset.box = boxAttr;
      b.sec = sec;
    } else if (boxAttr) el.dataset.box = boxAttr;
    return b;
  }

  // 重新辨識選到的區塊（R）：內容換成辨識結果；多出來的行（題目拆出來的選項…）加在後面
  async function reocr() {
    if (!canReread()) return;
    if (hdBusy || reStep) { stillBusy(); return; }
    const S = selRange().filter(i => TEXT.has(blocks[i].type) && boxOf(blocks[i]));
    if (!S.length) { status('選有原卷位置的文字區塊，再按重新辨識'); return; }
    const els = S.map(i => blocks[i]);
    if (els.some(b => b.el.querySelector('.vt-math[data-checked="1"]')) &&
        !confirm('選到的區塊裡有 nc 校對過的算式，重新辨識會換掉。確定要重新辨識？')) return;
    endEdit();
    snap();
    let n = 0, k = 0;
    try {
      const done = new Set();
      for (const b of els) {
        k++;
        if (done.has(b) || blocks.indexOf(b) < 0) continue;
        reStep = els.length > 1 ? '第 ' + k + '／' + els.length + ' 塊：' : '';
        const bx = boxOf(b);
        const boxAttr = (b.type === 'q' && b.sec ? b.sec : b.el).dataset.box;
        // 辨識套件的一個區塊在中繼檔裡可能拆成好幾個元素（題目行＋題幹、幾個選項），框一樣：一起換掉
        const blkOf = x => (x.type === 'q' && x.sec ? x.sec : x.el).dataset.blk || '';
        const boxAttrOf = x => (x.type === 'q' && x.sec ? x.sec : x.el).dataset.box || '';
        // 網頁版辨識的文件，題目的框是整題（題目＋選項），選項各有自己的框：中心落在這個框裡的文字區塊也一起換掉，不然選項會重複
        const region = [bx.x0, bx.y0, bx.x1, bx.y1];
        const grp = blocks.filter(x => TEXT.has(x.type) && (x === b || (boxAttrOf(x) === boxAttr && blkOf(x) === blkOf(b)) || inRegion(x, bx.page, region)));
        grp.forEach(x => done.add(x));
        const head = grp[0];
        // 沒有辨識套件：網頁版文字辨識（web=true，不讀文字層：要重新辨識就是文字層不對）
        const { lines } = await boxLines(bx.page, region, head.type, true);
        if (!lines.length) continue;
        setInline(head.el, lines[0]);
        if (head.type === 'opt') retypeLabel(head.el);
        rowOf.delete(head.el);
        const i = blocks.indexOf(head);
        blocks = blocks.filter(x => x === head || !grp.includes(x));
        const add = lines.slice(1).map(t => newBlock(lineType(t, head.type === 'q' ? 'p' : head.type), t, boxAttr));
        blocks.splice(blocks.indexOf(head) + 1, 0, ...add);
        if (blocks.indexOf(head) !== i) cur = anchor = blocks.indexOf(head);
        n++;
      }
    } catch (e) {
      status('辨識失敗：' + e.message);
      if (!n) { undoStack.pop(); $('ly-undo').disabled = !undoStack.length; return; }
    } finally { reStep = ''; }
    build(); changed();
    render();
    mark(false);
    status('重新辨識了 ' + n + ' 塊' + (hdOn() ? '（辨識套件；算式記得到 nc 校對）' : '（網頁版文字辨識，只有文字；算式用拉框「辨識成一個算式」）'));
  }

  // 拉框「框成附圖」：裁原卷那一塊當附圖（輸出方式＝標附圖、做觸圖），框裡的字當圖中文字（標籤，觸圖製作放原位）；
  // 框裡原本的短文字區塊（地圖上的地名、甲乙丙…）收進附圖，不再當文字輸出
  async function figFromBox(page, box, asScore) {
    if (!sv.has()) { status('沒有原卷，不能框附圖'); return; }
    let cv;
    try { cv = await sv.cropCanvas(page, box, 4, true); } catch (e) { status('裁不出圖：' + e.message); return; }
    const s = Math.min(1, 1400 / Math.max(cv.width, cv.height));
    let out = cv;
    if (s < 1) {
      out = document.createElement('canvas');
      out.width = Math.round(cv.width * s); out.height = Math.round(cv.height * s);
      out.getContext('2d').drawImage(cv, 0, 0, out.width, out.height);
    }
    const W = box[2] - box[0], H = box[3] - box[1];
    const within = (x0, y0, x1, y1) => x0 >= box[0] - 0.01 && x1 <= box[2] + 0.01 && y0 >= box[1] - 0.01 && y1 <= box[3] + 0.01;
    const px = b => [Math.round(((b[0] + b[2]) / 2 - box[0]) / W * out.width), Math.round(((b[1] + b[3]) / 2 - box[1]) / H * out.height)];
    // 並排的對話框先切開，再照對話框併成一句一句（vtdoc-build.js groupLabels）
    let tl = (await sv.textIn(page, box)).flatMap(l => l.parts || [l]);
    if (!asScore && window.vitoolsVtdocBuild && vitoolsVtdocBuild.groupLabels) tl = vitoolsVtdocBuild.groupLabels(tl);
    const labels = tl.map(l => ({ text: l.text, xy: px(l.box) }));
    const absorb = blocks.filter(b => {
      if (!['p', 'opt', 'item', 'skip'].includes(b.type) || b.el.querySelector('.vt-math[data-checked="1"]')) return false;
      const x = boxOf(b);
      return x && x.page === page && within(x.x0, x.y0, x.x1, x.y1) && b.el.textContent.trim().length <= 30;
    });
    const has = t => labels.some(l => l.text === t);
    absorb.forEach(b => { const x = boxOf(b), t = b.el.textContent.trim(); if (t && !has(t)) labels.push({ text: t, xy: px([x.x0, x.y0, x.x1, x.y1]) }); });
    const om = ((V.meta && V.meta.omitted) || []).filter(o => o.page === page && within(...o.box));
    om.forEach(o => { const t = (o.text || '').trim(); if (t && !has(t)) labels.push({ text: t, xy: px(o.box) }); });

    snap();
    const D = main.ownerDocument;
    const fig = D.createElement('figure');
    fig.className = asScore ? 'vt-score' : 'vt-fig';
    fig.dataset.how = asScore ? 'braille' : 'mark';
    if (!asScore) fig.dataset.tactile = '1';
    const img = D.createElement('img');
    img.src = out.toDataURL('image/jpeg', 0.85);
    img.alt = asScore ? '譜例' : labels.length ? '圖中文字：' + labels.map(l => l.text).join('、') : '附圖';
    fig.appendChild(img);
    if (labels.length) {
      const ul = D.createElement('ul');
      ul.className = 'vt-labels';
      ul.hidden = true;
      labels.forEach(l => { const li = D.createElement('li'); li.dataset.x = l.xy[0]; li.dataset.y = l.xy[1]; li.textContent = l.text; ul.appendChild(li); });
      fig.appendChild(ul);
    }
    const curB = blocks[cur];
    blocks = blocks.filter(b => !absorb.includes(b));
    om.forEach(o => V.meta.omitted.splice(V.meta.omitted.indexOf(o), 1));
    const ci = curB && !absorb.includes(curB) ? blocks.indexOf(curB) : -1;
    const at = addOne({ page, box, text: '' }, 'p', ci >= 0 ? unitEnd(ci) + 1 : null);
    fig.dataset.box = blocks[at].el.dataset.box;
    blocks[at] = { el: fig, type: asScore ? 'score' : 'fig' };
    build(); changed();
    render();
    select(at);
    if (asScore) {
      status('框成譜例（輸出：轉點字樂譜）' + (absorb.length ? '；原本 ' + absorb.length + ' 塊文字收進譜例' : '') +
        '。音符之後在點字樂譜打譜或辨識（還沒有音符時，文字轉點字先標「［譜例］」）');
      return;
    }
    status('框成附圖（輸出：標(請參閱附圖)、做觸圖）' + (labels.length ? '；圖裡的字 ' + labels.length + ' 個當標籤' : '') +
      (absorb.length ? '；原本 ' + absorb.length + ' 塊文字收進附圖' : '') + '。題幹裡要有「(請參閱附圖)」，沒有的話在題目那行按 E 補上');
  }

  // ---------- 改既有區塊的框、刪除區塊、拖曳排順序 ----------
  const boxAttrOf = x => (x.type === 'q' && x.sec ? x.sec : x.el).dataset.box || '';
  const blkOf = x => (x.type === 'q' && x.sec ? x.sec : x.el).dataset.blk || '';
  // 同一個框的幾個元素（辨識套件一個區塊拆出的題目行＋題幹、幾個選項；表格、附圖後面的文字）
  // 區塊自己的框（題目沒有就看整題的框）中心在 r 裡（同一頁）
  function inRegion(x, page, r) {
    const o = vitoolsVtdoc.box(x.el) || (x.sec && vitoolsVtdoc.box(x.sec));
    if (!o || o.page !== page) return false;
    const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2;
    return cx >= r[0] && cx <= r[2] && cy >= r[1] && cy <= r[3];
  }
  function boxGroup(b) {
    const a = boxAttrOf(b), k = blkOf(b);
    return a ? blocks.filter(x => x.type !== 'page' && boxAttrOf(x) === a && blkOf(x) === k) : [b];
  }
  let bxPending = null;
  async function applyBox(i, page, nb) {
    const b = blocks[i];
    if (!b) return;
    const ob = boxOf(b);
    const grp = boxGroup(b);
    const attr = page + ' ' + nb.map(x => (+x).toFixed(4)).join(' ');
    snap();
    grp.forEach(x => { (x.type === 'q' && x.sec ? x.sec : x.el).dataset.box = attr; rowOf.delete(x.el); });
    if ((b.type === 'fig' || b.type === 'score') && ob) {
      try { await recropFig(b.el, page, [ob.x0, ob.y0, ob.x1, ob.y1], nb); } catch (e) { status('附圖重新裁切失敗：' + e.message); }
    }
    changed();
    render();
    if (TEXT.has(b.type)) {
      bxPending = b;
      $('ly-bx-text').textContent = '框改好了。要照新的框重新讀這一塊的字嗎？（' + (hdOn() ? '用辨識套件' :
        webReadable() ? (sv.isPdf && !sv.isPdf() ? '用網頁版文字辨識' : '讀 PDF 文字層，沒有字的話用網頁版文字辨識') : '讀 PDF 文字層') + '）';
      $('ly-bx').hidden = false;
    } else status(b.type === 'fig' ? '附圖照新的框重新裁切了（框外的圖中文字拿掉）' : b.type === 'score' ? '譜例照新的框重新裁切了' : '框改好了');
  }
  // ---------- 譜例的音符（MusicXML，規格 3.7）----------
  //   「辨識樂譜」：裁原卷這塊（300 DPI）送辨識套件 /api/omr，Audiveris、homr 兩個結果；預設用音比較多的，「音符」選單可以換或清掉。
  //   兩個結果只記在這次開著的頁面（沒存進中繼檔），中繼檔只存選定的一個（data-engine 記是哪一個）
  const MXL = 'application/vnd.recordare.musicxml+xml';
  const omrRes = new WeakMap();
  const scoreXml = el => el.querySelector('script[type="' + MXL + '"]');
  // 放進 <script>：XML 註解、DOCTYPE 拿掉（<!-- 會讓 HTML 解析 script 的方式改變），</script 不可能出現在 MusicXML，保險起見擋掉
  //   換行統一成 LF（HTML 解析時本來就會換，先換好，存檔前後 data-brlsrc 的雜湊才對得上）
  const cleanXml = x => x.replace(/\r\n?/g, '\n').replace(/<!DOCTYPE[^>]*>/i, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<\/script/gi, '<\\/script').trim();
  const nNotes = x => (x.match(/<pitch>/g) || []).length;
  function setScoreXml(el, res) {
    snap();
    let s = scoreXml(el);
    if (!res) { if (s) s.remove(); }
    else {
      if (!s) { s = el.ownerDocument.createElement('script'); s.setAttribute('type', MXL); el.appendChild(s); }
      s.textContent = cleanXml(res.musicxml);
      s.dataset.engine = res.engine;
    }
    changed(); rowOf.delete(el); render();
  }
  function fillOmrPick(el) {
    const rs = (omrRes.get(el) || []).filter(x => x.musicxml);
    $('ly-omr-w').hidden = !rs.length;
    if (!rs.length) return;
    const sel = $('ly-omr-pick');
    sel.innerHTML = '';
    rs.forEach(x => { const o = document.createElement('option'); o.value = x.engine; o.textContent = vitoolsHaodian.ENGINE[x.engine] + '：' + vitoolsHaodian.omrSummary(x.musicxml); sel.appendChild(o); });
    const o = document.createElement('option'); o.value = ''; o.textContent = '不用辨識結果（清掉音符）'; sel.appendChild(o);
    const s = scoreXml(el);
    sel.value = s && s.dataset.engine && rs.some(x => x.engine === s.dataset.engine) ? s.dataset.engine : '';
  }
  async function omrBlock() {
    const b = blocks[cur];
    if (!b || b.type !== 'score') return;
    const bx = boxOf(b);
    if (!bx || !sv.has()) { status('這塊譜例沒有原卷的位置，不能辨識'); return; }
    if (scoreXml(b.el) && !scoreXml(b.el).dataset.engine && !confirm('這塊譜例已經有打好的音符，辨識結果會蓋掉它，要繼續嗎？')) return;
    const el = b.el;
    $('ly-omr').disabled = true;
    busyOn('辨識樂譜中');
    try {
      await vitoolsHaodian.ensure(status);
      if (!vitoolsHaodian.found.omr) { mark(false); throw new Error('這個辨識套件是試卷版（或比較舊的版本），沒有樂譜辨識'); }
      status('辨識樂譜：辨識套件用 Audiveris、homr 一起辨識，大約 10～30 秒…');
      const cv = await sv.cropCanvas(bx.page, [bx.x0, bx.y0, bx.x1, bx.y1], 3, true);
      const r = await vitoolsHaodian.omr(cv.toDataURL('image/png'));
      cv.width = cv.height = 0;
      const ok = r.results.filter(x => x.musicxml);
      if (!ok.length) { status('兩種方式都沒有辨識出樂譜（' + r.results.map(x => x.error).join('；') + '）'); return; }
      omrRes.set(el, r.results);
      const best = ok.slice().sort((a, c) => nNotes(c.musicxml) - nNotes(a.musicxml))[0];
      setScoreXml(el, best);
      if (blocks[cur] && blocks[cur].el === el) mark(false);
      status('辨識完成（' + r.sec + ' 秒）：先用音比較多的 ' + vitoolsHaodian.ENGINE[best.engine] + '（' + vitoolsHaodian.omrSummary(best.musicxml) + '）；' +
        '「音符」選單可以換另一個。這只是草稿，存檔後到音樂點字對照原卷改。');
    } catch (e) {
      status('樂譜辨識失敗：' + e.message);
    } finally { $('ly-omr').disabled = false; busyOff(); }
  }

  // 附圖 ↔ 譜例：換 class 與輸出方式；附圖衍生的文字（圖中文字、文字敘述）拿掉
  function swapFigScore(b, to) {
    if (b.type === to || !(b.type === 'fig' || b.type === 'score')) return;
    endEdit(); snap();
    let e = cur + 1;
    while (e < blocks.length && DERIVED.has(blocks[e].type)) e++;
    blocks.splice(cur + 1, e - cur - 1);
    const el = b.el;
    el.classList.remove('vt-fig', 'vt-score');
    el.classList.add(to === 'score' ? 'vt-score' : 'vt-fig');
    el.hidden = false;
    el.dataset.how = to === 'score' ? 'braille' : 'mark';
    if (to === 'score') el.removeAttribute('data-tactile'); else el.dataset.tactile = '1';
    const img = el.querySelector('img');
    if (img) img.alt = to === 'score' ? '譜例' : '附圖';
    b.type = to;
    build(); changed(); rowOf.delete(el); render(); mark(false);
    status(to === 'score' ? '改成譜例（輸出：轉點字樂譜）' : '改回附圖（輸出：標(請參閱附圖)、做觸圖）');
  }
  // 附圖改框：照新框重裁圖，圖中文字（標籤）換算到新圖的座標，框外的拿掉
  async function recropFig(el, page, ob, nb) {
    const img = el.querySelector('img');
    if (!img) return;
    const old = new Image();
    old.src = img.src;
    await (old.decode ? old.decode() : Promise.resolve()).catch(() => {});
    const cv = await sv.cropCanvas(page, nb, 4, true);
    const s = Math.min(1, 1400 / Math.max(cv.width, cv.height));
    let out = cv;
    if (s < 1) {
      out = document.createElement('canvas');
      out.width = Math.round(cv.width * s); out.height = Math.round(cv.height * s);
      out.getContext('2d').drawImage(cv, 0, 0, out.width, out.height);
    }
    el.querySelectorAll('ul.vt-labels li').forEach(li => {
      if (!old.naturalWidth) return;
      const X = ob[0] + (+li.dataset.x / old.naturalWidth) * (ob[2] - ob[0]), Y = ob[1] + (+li.dataset.y / old.naturalHeight) * (ob[3] - ob[1]);
      if (X < nb[0] || X > nb[2] || Y < nb[1] || Y > nb[3]) { li.remove(); return; }
      li.dataset.x = Math.round((X - nb[0]) / (nb[2] - nb[0]) * out.width);
      li.dataset.y = Math.round((Y - nb[1]) / (nb[3] - nb[1]) * out.height);
    });
    img.src = out.toDataURL('image/jpeg', 0.85);
  }
  // 一行一行接成段落：題號、選項開頭的另起一段，選項拆開
  function joinLines(texts) {
    const lines = [];
    texts.forEach(t => {
      const k = vitoolsVtdocBuild.kindOf(t);
      if (lines.length && k === 'p') {
        const last = lines[lines.length - 1];
        lines[lines.length - 1] = last + (/[A-Za-z0-9,.]$/.test(last) && /^[A-Za-z0-9]/.test(t) ? ' ' : '') + t;
      } else lines.push(...splitOpts(t));
    });
    return lines;
  }
  // 沒有辨識套件時，網頁版文字辨識也能重新讀字（只有文字，算式不會變成 LaTeX）
  function webReadable() { return !!(window.vitoolsOcr && sv && sv.has()); }
  function canReread() { return hdOn() || webReadable(); }
  // 整頁辨識一次（長邊 2000，跟開檔時的整頁辨識一樣），每份原卷每頁記住；框裡的字從這裡挑。
  //   只裁框去辨識的話，字貼著邊、少了上下文，常漏字（「一」）、標點認錯，比開檔時的結果差
  const pageOcrs = new WeakMap();
  function pageOcr(page) {
    let m = pageOcrs.get(sv);
    if (!m) { m = new Map(); pageOcrs.set(sv, m); }
    if (!m.has(page)) {
      const pr = (async () => {
        const c0 = await sv.cropCanvas(page, [0, 0, 1, 1], 0, true);
        const s = 2000 / Math.max(c0.width, c0.height);
        const cv = document.createElement('canvas');
        cv.width = Math.round(c0.width * s); cv.height = Math.round(c0.height * s);
        cv.getContext('2d').drawImage(c0, 0, 0, cv.width, cv.height);
        c0.width = c0.height = 0;
        try {
          status('網頁版文字辨識中（這一頁第一次，大約 10～20 秒；之後同一頁很快）…');
          return { res: await webOcr(cv), W: cv.width, H: cv.height };
        } finally { cv.width = cv.height = 0; }
      })();
      pr.catch(() => m.delete(page));
      m.set(page, pr);
    }
    return m.get(page);
  }
  async function webLines(page, box) {
    const p = $('ly-st').textContent;
    try {
      const { res, W, H } = await pageOcr(page);
      const inBox = r => { const cx = (r.box[0] + r.box[2]) / 2 / W, cy = (r.box[1] + r.box[3]) / 2 / H; return cx >= box[0] && cx <= box[2] && cy >= box[1] && cy <= box[3]; };
      const o = vitoolsVtdocBuild.ocrLines(res.filter(inBox), W, H);
      return joinLines(o.lines.map(l => l.text));
    } finally { status(p); }
  }
  // 照框讀字：有辨識套件用辨識套件（文字＋算式）；沒有就讀 PDF 文字層，讀不到（掃描頁、圖檔）或 web=true 時用網頁版文字辨識
  //   → { lines, how }
  async function boxLines(page, box, type, web) {
    if (hdOn()) return { lines: (await hd(page, box, { type })).lines || [], how: 'hd' };
    if (!web) {
      const t = await sv.textIn(page, box);
      const lines = joinLines((t || []).map(l => l.text));
      if (lines.length || !webReadable()) return { lines, how: 'layer' };
    }
    if (hdBusy) throw new Error('還在辨識上一塊，請稍等');
    hdBusy = true;
    busyOn(reStep ? '重新辨識' + reStep : '文字辨識中');
    status(reStep + '網頁版文字辨識中…');
    try { return { lines: await webLines(page, box), how: 'web' }; } finally { hdBusy = false; busyOff(); }
  }
  const HOW_NOTE = { hd: '；算式記得到 nc 校對', layer: '（讀 PDF 文字層）', web: '（網頁版文字辨識，算式要自己檢查或拉框辨識成算式）' };
  // 照框重新讀字（改框之後）
  async function rereadBlock(b) {
    const bx = boxOf(b);
    if (!bx || blocks.indexOf(b) < 0) return;
    const box = [bx.x0, bx.y0, bx.x1, bx.y1];
    // 框拉大吃進下一行時，那一行的區塊也一起換掉（不然重複）
    const g0 = boxGroup(b);
    const grp = blocks.filter(x => TEXT.has(x.type) && (g0.includes(x) || inRegion(x, bx.page, box)));
    const head = grp[0] || b;
    let lines, how;
    try { ({ lines, how } = await boxLines(bx.page, box, head.type)); } catch (e) { status('讀字失敗：' + e.message); return; }
    if (!lines.length) { status('新的框裡讀不到字' + (canReread() ? '' : '（PDF 文字層沒有字；掃描頁要用辨識套件）')); return; }
    snap();
    setInline(head.el, lines[0]);
    if (head.type === 'opt') retypeLabel(head.el);
    rowOf.delete(head.el);
    blocks = blocks.filter(x => x === head || !grp.includes(x));
    const attr = boxAttrOf(head);
    blocks.splice(blocks.indexOf(head) + 1, 0, ...lines.slice(1).map(t => newBlock(lineType(t, head.type === 'q' ? 'p' : head.type), t, attr)));
    cur = anchor = blocks.indexOf(head);
    build(); changed();
    render();
    status('照新的框重新讀了字（' + lines.length + ' 段）' + HOW_NOTE[how]);
  }
  // 刪除選到的區塊（真的拿掉；只是不要輸出請用 0 略過）
  function delBlocks() {
    let S = selRange().filter(i => blocks[i].type !== 'page');
    if (!S.length) return;
    endEdit();
    const kill = new Set();
    S.forEach(i => { for (let k = unitStart(i), e = unitEnd(unitStart(i)); k <= e; k++) kill.add(blocks[k]); kill.add(blocks[i]); });
    snap();
    const first = Math.min(...S);
    blocks = blocks.filter(b => !kill.has(b));
    cur = anchor = Math.min(first, blocks.length - 1);
    build(); changed();
    render();
    status('刪除了 ' + kill.size + ' 塊（Ctrl＋Z 復原；只是不要輸出的話用 0 略過）');
  }
  // 題目連同它的選項、題幹、附圖（到下一題、大題、標題、換頁為止）；不是題目就是它自己（表格、附圖連同後面的文字）
  function qEnd(i) {
    if (!blocks[i] || blocks[i].type !== 'q') return unitEnd(i);
    let e = i;
    while (e + 1 < blocks.length && !['q', 'h1', 'h2', 'page'].includes(blocks[e + 1].type)) e++;
    return e;
  }
  // 清單上拖曳一列（或選到的幾列）放到另一列的前面／後面；拖題目會連同它的選項一起搬
  function moveTo(from, to, after, range) {
    const S = selRange();
    let a, z;
    if (range) [a, z] = range;
    else if (S.includes(from) && S.length > 1) { a = unitStart(S[0]); z = unitEnd(S[S.length - 1]); }
    else { a = unitStart(from); z = qEnd(a); }
    // 放到題目「後面」＝放到那一題（含選項）的後面
    let t = after ? qEnd(unitStart(to)) + 1 : unitStart(to);
    if (t >= a && t <= z + 1) return;
    snap();
    const seg = blocks.splice(a, z - a + 1);
    if (t > z) t -= seg.length;
    blocks.splice(t, 0, ...seg);
    cur = t + Math.max(0, Math.min(seg.length - 1, (S.includes(from) ? cur : from) - a));
    anchor = S.includes(from) && seg.length > 1 ? t : cur;
    if (S.includes(from) && seg.length > 1) cur = t + seg.length - 1;
    build(); changed();
    render();
    status('搬好了（' + seg.length + ' 塊）');
  }

  // 搬到第幾號（B）：選到的區塊（題目連同選項、附圖連同圖中文字）搬到清單上第 N 號的位置
  function moveToNo() {
    const S = selRange();
    if (!S.length) return;
    let a = unitStart(S[0]);
    const z = S.length > 1 ? unitEnd(S[S.length - 1]) : qEnd(a);
    const n = z - a + 1;
    const ans = prompt('搬到第幾號？（目前是第 ' + (a + 1) + (n > 1 ? '～' + (z + 1) : '') + ' 號，共 ' + blocks.length + ' 塊；' +
      (n > 1 ? '連同後面的選項、圖中文字共 ' + n + ' 塊一起搬' : '') + '）', '');
    if (ans == null || !ans.trim()) return;
    const no = parseInt(ans.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)), 10);
    if (!(no >= 1 && no <= blocks.length)) { status('號碼要在 1～' + blocks.length + ' 之間'); return; }
    if (no - 1 >= a && no - 1 <= z) { status('已經在第 ' + no + ' 號'); return; }
    // 往前搬：放到第 no 號那一塊（所在的單位）前面；往後搬：放到第 no 號那一塊（所在的單位）後面
    const el = blocks[a].el;
    moveTo(a, no - 1, no - 1 > z, [a, z]);
    cur = anchor = blocks.findIndex(b => b.el === el);   // 游標回到搬過去的題目本身
    mark();
    status('搬到第 ' + (cur + 1) + ' 號了（' + n + ' 塊）');
  }

  async function newFromBox(page, box) {
    if ($('ly-dragmode').value === 'fig') return figFromBox(page, box);
    if ($('ly-dragmode').value === 'score') return figFromBox(page, box, true);
    const inside =o => { const cx = (o.box[0] + o.box[2]) / 2, cy = (o.box[1] + o.box[3]) / 2; return cx >= box[0] && cx <= box[2] && cy >= box[1] && cy <= box[3]; };
    let how0 = $('ly-dragmode').value;
    const web = how0 === 'math' && !hdOn();
    if (web && !window.vitoolsMfr) how0 = 'layer';
    if (how0 === 'text' && !hdOn() && window.vitoolsOcr) how0 = 'webtext';
    if ((how0 === 'auto' || how0 === 'text') && !hdOn()) how0 = 'layer';
    if (how0 === 'math' || how0 === 'auto' || how0 === 'text') {
      // 辨識套件（一個算式，或文字＋算式）；沒有辨識套件時一個算式用網頁版辨識
      if (hdBusy || reStep) { stillBusy(); return; }
      let r;
      try { r = web ? await webMath(page, box) : await hd(page, box, { mode: how0, type: 'q' }); } catch (e) { status('辨識失敗：' + e.message); return; }
      snap();
      const boxAttr = page + ' ' + box.map(x => (+x).toFixed(4)).join(' ');
      let at = addOne({ page, box, text: '' }, 'p', afterCur());
      if (how0 === 'math') {
        blocks[at] = { el: mathBlock(page, box, r), type: 'p' };
      } else {
        const lines = r.lines && r.lines.length ? r.lines : [''];
        blocks.splice(at, 1, ...lines.map(t => newBlock(lineType(t, 'p'), t, boxAttr)));
        at += lines.length - 1;
      }
      build(); changed();
      render();
      select(at);
      if (how0 === 'text') { status('用辨識套件辨識純文字，新增 ' + (r.lines || []).length + ' 塊' + (r.text_layer ? '（讀 PDF 文字層）' : '') + '；類型不對用數字鍵改'); return; }
      status(how0 === 'math' ? '辨識成一個算式' + (web ? '（網頁辨識 ' + r.sec.toFixed(1) + ' 秒）' : '') + '：' + r.tex +
        (r.score != null ? '（信心 ' + Math.round(r.score * 100) + '%）' : '') + '；記得到 nc 校對' :
        '用辨識套件新增 ' + (r.lines || []).length + ' 塊' + (r.text_layer ? '（中文讀 PDF 文字層、算式用辨識）' : '') + '；類型不對用數字鍵改');
      return;
    }
    const om = how0 === 'webtext' ? [] : ((V.meta && V.meta.omitted) || []).filter(o => o.page === page && inside(o));
    let lines, how;
    if (how0 === 'webtext') {
      if (hdBusy || reStep) { stillBusy(); return; }
      hdBusy = true;
      try {
        const cv = await sv.cropCanvas(page, box, 0, true);
        const t0 = performance.now();
        const o = vitoolsVtdocBuild.ocrLines(await webOcr(cv), cv.width, cv.height);
        const map = b => [box[0] + b[0] * (box[2] - box[0]), box[1] + b[1] * (box[3] - box[1]), box[0] + b[2] * (box[2] - box[0]), box[1] + b[3] * (box[3] - box[1])];
        lines = o.lines.length ? o.lines.map(l => ({ page, box: map(l.box), text: l.text })) : [{ page, box, text: '' }];
        how = o.lines.length ? '網頁版文字辨識 ' + ((performance.now() - t0) / 1000).toFixed(1) + ' 秒，請對照原卷檢查' : '辨識不出字，請按 E 打字';
      } catch (e) { status('辨識失敗：' + e.message); return; } finally { hdBusy = false; }
    }
    else if (om.length) { lines = toLines(om); how = '用辨識套件沒輸出的字'; }
    else {
      const t = await sv.textIn(page, box);
      if (t && t.length) { lines = t.map(x => ({ page, box: x.box, text: x.text })); how = '用 PDF 的文字層（算式要再檢查）'; }
      else { lines = [{ page, box, text: '' }]; how = '這裡讀不到字，請按 E 打字'; }
    }
    snap();
    const pos0 = afterCur();
    let last = -1, n = 0;
    lines.forEach(ln => {
      const parts = splitOpts(ln.text);
      parts.forEach((t, k) => {
        last = k === 0 && last < 0 ? addOne({ page, box: ln.box, text: t }, parts.length > 1 ? 'opt' : 'p', pos0)
          : addOne({ page, box: ln.box, text: t }, parts.length > 1 ? 'opt' : 'p', last + 1);
        n++;
      });
    });
    om.forEach(o => V.meta.omitted.splice(V.meta.omitted.indexOf(o), 1));
    build(); changed();
    render();
    select(last);
    status('新增 ' + n + ' 塊（' + how + '）；類型用數字鍵改');
    if (!lines[0].text) startEdit();
  }

  // ---------- 輸出 ----------
  function plainText() { endEdit(); return vitoolsVtdoc.toText(V).text; }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function baseName() { return fname.replace(/\.vtdoc\.html?$/i, '').replace(/\.html?$/i, ''); }
  function saveTxt() { if (V) { download(baseName() + '.txt', plainText(), 'text/plain;charset=utf-8'); status('已存成 ' + baseName() + '.txt'); } }
  // 題目檔（Word）：算式寫成 Word 數學式（vtdoc-docx.js）；還沒有 MathML 的算式用 MathJax 轉（不改中繼檔）。
  // 先問限制編輯：唯讀（預設）、唯讀＋密碼、不限制（老師校對時可以直接在 Word 裡改）；選項記住，密碼不記
  const DX_LOCK = 'vi-ly-docx-lock';
  function saveDocx() {
    if (!V || !window.vitoolsVtdocDocx) return;
    endEdit();
    const dlg = $('ly-dx');
    let mode = 'readOnly';
    try { mode = localStorage.getItem(DX_LOCK) || 'readOnly'; } catch (e) { /* */ }
    const radios = Array.from(dlg.querySelectorAll('input[name="ly-dx-lock"]'));
    (radios.find(r => r.value === mode) || radios[0]).checked = true;
    $('ly-dx-pw').value = ''; $('ly-dx-pw').type = 'password'; $('ly-dx-show').checked = false;
    $('ly-dx-err').textContent = '';
    $('ly-dx-pw-w').hidden = mode !== 'password';
    $('ly-dx-ok').disabled = false;
    dlg.showModal();
    (radios.find(r => r.checked) || radios[0]).focus();
  }
  function initDocxDialog() {
    const dlg = $('ly-dx');
    const radios = Array.from(dlg.querySelectorAll('input[name="ly-dx-lock"]'));
    radios.forEach(r => r.addEventListener('change', () => { $('ly-dx-pw-w').hidden = r.value !== 'password' || !r.checked; $('ly-dx-err').textContent = ''; }));
    $('ly-dx-show').addEventListener('change', () => { $('ly-dx-pw').type = $('ly-dx-show').checked ? 'text' : 'password'; });
    $('ly-dx-pw').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('ly-dx-ok').click(); } });
    $('ly-dx-cancel').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => { $('ly-dx-pw').value = ''; $('ly-out').focus(); });   // 選單已收起：焦點回「輸出 ▾」
    dlg.addEventListener('cancel', e => { if ($('ly-dx-ok').disabled) e.preventDefault(); });
    $('ly-dx-ok').addEventListener('click', async () => {
      const mode = (radios.find(r => r.checked) || radios[0]).value;
      const pw = $('ly-dx-pw').value;
      if (mode === 'password' && !pw) { $('ly-dx-err').textContent = '請輸入密碼，或改選「唯讀，不設密碼」'; $('ly-dx-pw').focus(); return; }
      try { localStorage.setItem(DX_LOCK, mode); } catch (e) { /* */ }
      $('ly-dx-ok').disabled = true;
      await buildDocx(mode === 'none' ? 'none' : 'readOnly', mode === 'password' ? pw : '');
      $('ly-dx-ok').disabled = false;
      $('ly-dx-pw').value = '';
      dlg.close();
    });
  }
  async function buildDocx(lock, password) {
    status(password ? '正在產生題目檔（設密碼要幾秒鐘）…' : '正在產生題目檔…');
    try {
      const texToMml = window.MathJax && MathJax.tex2mml ? tex => MathJax.tex2mml(tex, { display: false }) : null;
      const r = await vitoolsVtdocDocx.build(V, { texToMml, lock, password });
      const name = baseName() + '_題目.docx';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(r.blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      const s = r.stats;
      let msg = '已存成 ' + name + '（' + (lock === 'none' ? '不限制編輯' : password ? '唯讀，有密碼' : '唯讀') + '；題目 ' + s.questions + ' 題、算式 ' + s.math + ' 個' + (s.tables ? '、表格 ' + s.tables + ' 個' : '') + '）';
      if (s.failed.length) msg += '；' + s.failed.length + ' 個算式轉不成 Word 數學式，照 LaTeX 原樣放：' + s.failed.slice(0, 3).join('、') + (s.failed.length > 3 ? '…' : '');
      status(msg);
    } catch (e) {
      status('題目檔產生失敗：' + e.message);
    }
  }
  function copyText() {
    if (!V) return;
    navigator.clipboard.writeText(plainText()).then(() => status('全部文字已複製到剪貼簿'), () => status('複製失敗，請改用「存成 .txt」'));
  }
  // 在首頁的框架裡：請首頁切到「朗讀與音檔」分頁、轉交文字與中繼檔（同 nc 送到文字轉點字）。
  // 單獨開這頁：跟辨識套件的「送到朗讀與音檔」一樣，開新分頁，等它回 vitools-ready 再送
  function sendP2a() {
    if (!V) return;
    const text = plainText();
    let inHome = false;
    try { inHome = window.parent !== window && !!window.parent.document.getElementById('frame-p2a'); } catch (e) {}
    if (inHome) {
      window.parent.postMessage({ type: 'sendToP2a', name: baseName(), text, vtdoc: serializeNow() }, location.origin);
      status('已送到朗讀與音檔（標成已排版）');
      return;
    }
    const w = window.open('pdf-to-accessible.html#from=layout', '_blank');
    if (!w) { status('瀏覽器擋住了新分頁，請改用「複製全部文字」'); return; }
    const html = serializeNow();
    const t = setTimeout(() => { window.removeEventListener('message', on); status('朗讀與音檔沒有回應，請改用「複製全部文字」'); }, 20000);
    function on(e) {
      if (e.source !== w || !e.data || e.data.type !== 'vitools-ready') return;
      clearTimeout(t);
      window.removeEventListener('message', on);
      w.postMessage({ type: 'haodian-text', from: 'layout', name: baseName(), text, formatted: true, vtdoc: html }, location.origin);
      status('已送到朗讀與音檔（新分頁，標成已排版）');
    }
    window.addEventListener('message', on);
    status('打開朗讀與音檔中…');
  }

  // 送到文字轉點字：帶中繼檔過去，文字轉點字照開中繼檔的做法轉（算式、讀音、手改點字都在中繼檔裡）。
  // 在首頁的框架裡：請首頁切到「文字轉點字」分頁再轉交；單獨開這頁：開新分頁，等它回 vitools-ready 再送
  function sendBt() {
    if (!V) return;
    const name = baseName() + '.vtdoc.html', html = serializeNow();
    let inHome = false;
    try { inHome = window.parent !== window && !!window.parent.document.getElementById('frame-bt'); } catch (e) {}
    if (inHome) {
      window.parent.postMessage({ type: 'sendToBtVtdoc', name, vtdoc: html }, location.origin);
      status('已送到文字轉點字');
      return;
    }
    const w = window.open('braille-translate.htm#from=layout', '_blank');
    if (!w) { status('瀏覽器擋住了新分頁，請先「存回中繼檔」，再到文字轉點字開啟'); return; }
    const t = setTimeout(() => { window.removeEventListener('message', on); status('文字轉點字沒有回應，請先「存回中繼檔」，再到文字轉點字開啟'); }, 30000);
    function on(e) {
      if (e.source !== w || !e.data || e.data.type !== 'vitools-ready') return;
      clearTimeout(t);
      window.removeEventListener('message', on);
      w.postMessage({ type: 'vtdoc-open', from: 'layout', name, vtdoc: html }, location.origin);
      status('已送到文字轉點字（新分頁）');
    }
    window.addEventListener('message', on);
    status('打開文字轉點字中…');
  }

  function addNew() {
    endEdit();
    snap();
    const el = main.ownerDocument.createElement('p');
    const b = blocks[cur];
    if (b) { const src = b.type === 'q' && b.sec ? b.sec : b.el; if (src.dataset.box) el.dataset.box = src.dataset.box; }
    const at = cur >= 0 ? unitEnd(cur) + 1 : blocks.length;
    blocks.splice(at, 0, { el, type: 'p' });
    build(); changed();
    render();
    select(at);
    startEdit();
  }

  // 刪題：題目內容收進 <template class="vt-dropped">，題目那行改成「N. 「此題型盲生不適合作答」」
  //   大題（h2）：大題底下的內容（到下一個大題為止）收進大題標題裡的 <template class="vt-secdropped">，
  //   標題下面只留一行「此大題盲生不適合作答」（p.vt-secdrop，可以按 E 改）；再按一次恢復
  function toggleDrop() {
    const b = blocks[cur];
    if (!b || (b.type !== 'q' && b.type !== 'h2')) return;
    endEdit();
    snap();
    if (b.type === 'h2') {
      const h = b.el, D = main.ownerDocument;
      if (h.hasAttribute('data-drop')) {
        const tpl = h.querySelector(':scope > template.vt-secdropped');
        const note = h.nextElementSibling && h.nextElementSibling.classList.contains('vt-secdrop') ? h.nextElementSibling : null;
        const kids = tpl ? [...tpl.content.childNodes].map(n => D.importNode(n, true)) : [];
        const at = note || h.nextSibling;
        kids.forEach(k => h.parentNode.insertBefore(k, at));
        if (note) note.remove();
        if (tpl) tpl.remove();
        h.removeAttribute('data-drop');
        status('恢復了這個大題');
      } else {
        const moved = [];
        for (let n = h.nextSibling; n && !(n.nodeType === 1 && /^H[12]$/.test(n.tagName));) { const nx = n.nextSibling; moved.push(n); n = nx; }
        const nq = moved.reduce((a, n) => a + (n.nodeType === 1 ? (n.matches('section.vt-q') ? 1 : 0) + n.querySelectorAll('section.vt-q').length : 0), 0);
        if (!moved.some(n => n.nodeType === 1)) { undoStack.pop(); status('這個大題底下沒有內容'); return; }
        const tpl = D.createElement('template');
        tpl.className = 'vt-secdropped';
        moved.forEach(n => tpl.content.appendChild(n));
        h.appendChild(tpl);
        const note = D.createElement('p');
        note.className = 'vt-secdrop';
        note.appendChild(vitoolsVtdoc.makePhrase(D, '「此大題盲生不適合作答」', '此大題請參閱紙本試卷'));
        h.parentNode.insertBefore(note, h.nextSibling);
        h.setAttribute('data-drop', '');
        status('刪掉整個大題了（' + nq + ' 題收進去，標題下面只寫「此大題盲生不適合作答」，按 E 可以改；再按一次 D 恢復）');
      }
      rowOf = new WeakMap();
      flatten();
      cur = anchor = blocks.findIndex(x => x.el === h);
      changed();
      render();
      mark();
      return;
    }
    dropOne(!b.sec.hasAttribute('data-drop'));
    build(); changed();
    render();
    mark();
  }
  // 目前這一題：drop＝true 刪、false 恢復（不存復原、不重畫）
  function dropOne(drop) {
    const b = blocks[cur];
    const D = main.ownerDocument;
    if (!drop) {
      if (!b.sec.hasAttribute('data-drop')) return;
      const tpl = b.sec.querySelector(':scope > template.vt-dropped');
      const kids = tpl ? [...tpl.content.children].map(n => D.importNode(n, true)) : [];
      if (tpl) tpl.remove();
      b.sec.removeAttribute('data-drop');
      let first = kids.shift();
      if (first) {
        const h = D.createElement('h3');
        while (first.firstChild) h.appendChild(first.firstChild);
        b.el = h;
      }
      const add = kids.map(k => {
        if (k.tagName === 'P' && !k.className && /^\s*[(（][A-Ea-eＡ-Ｅ][)）]/.test(k.textContent)) { k.className = 'vt-opt'; retypeLabel(k); }
        return { el: k, type: typeOf(k) };
      });
      blocks.splice(cur + 1, 0, ...add);
      status('恢復了這一題');
    } else {
      if (b.sec.hasAttribute('data-drop')) return;
      let e = cur + 1;
      while (e < blocks.length && !['q', 'h1', 'h2'].includes(blocks[e].type)) e++;
      const mem = blocks.splice(cur + 1, e - cur - 1);
      const tpl = D.createElement('template');
      tpl.className = 'vt-dropped';
      tpl.content.appendChild(b.el);
      mem.forEach(m => tpl.content.appendChild(m.el));
      const n = qnum(b.el) || b.sec.dataset.num || '';
      const h = D.createElement('h3');
      h.textContent = n ? n + '. ' : '';
      h.appendChild(vitoolsVtdoc.makePhrase(D, '「此題型盲生不適合作答」', '此題請參閱紙本試卷'));
      b.el = h;
      b.sec.setAttribute('data-drop', '');
      b.sec.appendChild(tpl);
      status('刪掉這一題了（' + mem.length + ' 塊收進去，按「恢復這一題」可以拿回來）；要改說明文字請按 E');
    }
  }

  function setHow(how, force) {
    const b = blocks[cur];
    if (b && (how === '=score' || how === '=fig')) { swapFigScore(b, how.slice(1)); return; }
    if (b && b.type === 'score') {
      if ((b.el.dataset.how || 'braille') === how) return;
      endEdit(); snap();
      b.el.dataset.how = how;
      changed(); rowOf.delete(b.el); render();
      if (how === 'braille' && !b.el.querySelector('script[type="application/vnd.recordare.musicxml+xml"]'))
        status('還沒有這段譜例的音符：存檔後到點字樂譜打譜或辨識；沒有音符前，文字轉點字先標「［譜例］」');
      return;
    }
    if (!b || !(b.type === 'table' || b.type === 'fig')) return;
    if ((b.el.dataset.how || '') === how && !force) return;
    endEdit();
    snap();
    const D = main.ownerDocument;
    let e = cur + 1;
    while (e < blocks.length && DERIVED.has(blocks[e].type)) e++;
    const old = blocks.splice(cur + 1, e - cur - 1);
    b.el.dataset.how = how;
    const add = [];
    const mk = (cls, text) => {
      const p = D.createElement('p');
      p.className = cls;
      ['data-blk', 'data-box'].forEach(a => { if (b.el.hasAttribute(a)) p.setAttribute(a, b.el.getAttribute(a)); });
      setInline(p, text);
      add.push({ el: p, type: cls.slice(3) });
    };
    if (b.type === 'table') {
      b.el.hidden = how !== 'table';
      if (how === 'rows' || how === 'cols') {
        const T = window.vitoolsHtmlTable;
        const rs = T.rows(b.el.outerHTML);
        const opts = {};
        if (b.el.dataset.hrow) opts.hrow = b.el.dataset.hrow === '1';
        if (b.el.dataset.hcol) opts.hcol = b.el.dataset.hcol === '1';
        T.toText(rs, how, opts).forEach(l => mk('vt-tbltext', l));
      }
      if (how === 'mark') status('題幹裡要有「(請參閱附表)」，沒有的話請在題目那行按 E 補上');
    } else {
      b.el.hidden = how === 'text' || how === 'none';
      if (how === 'figtext') {
        const li = [...b.el.querySelectorAll('ul.vt-labels li')].map(x => x.textContent.trim()).filter(Boolean);
        const img = b.el.querySelector('img');
        const t = li.length ? '圖中文字：' + li.join(' ') : (img && img.alt) || '圖中文字：';
        mk('vt-figtext', t);
      }
      if (how === 'text') {
        const keep = old.find(x => x.type === 'figdesc');
        if (keep) add.push(keep); else mk('vt-figdesc', '（請輸入文字敘述）');
      }
    }
    blocks.splice(cur + 1, 0, ...add);
    build(); changed();
    rowOf.delete(b.el);
    render();
    if (how === 'text') { select(cur + 1); startEdit(); }
  }

  // ---------- 存檔 ----------
  function save() {
    if (!V) return;
    const html = serializeNow();
    const fn = /\.vtdoc\.html?$/i.test(fname) ? fname : fname.replace(/\.html?$/i, '') + '.vtdoc.html';
    download(fn, html, 'text/html;charset=utf-8');
    dirty = false;
    rowOf = new WeakMap();
    render();
    status('已存回中繼檔 ' + fn + '（' + ops + ' 處修改）');
  }

  function serializeNow() {
    endEdit();
    // 刪題說明：每個大題刪了哪幾題、幾分
    const drops = [];
    let h2 = null, pts = null;
    blocks.forEach(b => {
      if (b.type === 'h2') {
        h2 = b.el.textContent.trim();
        // 每題幾分：辨識套件寫在 data-points；網頁做的中繼檔從標題「每題 4 分」「每格 4 分」讀
        const m = /每[題格小]\s*(\d+)\s*分/.exec(h2);
        pts = b.el.dataset.points ? +b.el.dataset.points : m ? +m[1] : null;
      }
      if (b.type === 'h2' && b.el.hasAttribute('data-drop')) {   // 整個大題刪掉
        const tpl = b.el.querySelector(':scope > template.vt-secdropped');
        const qs = tpl ? [...tpl.content.querySelectorAll('section.vt-q')] : [];
        if (qs.length) drops.push({ section: h2 || '', questions: qs.map(q => +q.dataset.num || q.dataset.num), points: pts != null ? pts * qs.length : 0, whole: true });
      }
      if (b.type === 'q' && b.sec && b.sec.hasAttribute('data-drop')) {
        let d = drops.find(x => x.section === (h2 || ''));
        if (!d) { d = { section: h2 || '', questions: [], points: 0 }; drops.push(d); }
        d.questions.push(+b.sec.dataset.num || b.sec.dataset.num);
        if (pts != null) d.points += pts;
      }
    });
    if (drops.length || V.meta.drops) V.meta.drops = drops;
    // 算式：LaTeX 改過、還沒有 MathML 的用 MathJax 轉
    main.querySelectorAll('.vt-math').forEach(s => {
      if (s.querySelector('math') || !(window.MathJax && MathJax.tex2mml)) return;
      try { s.innerHTML = MathJax.tex2mml(s.dataset.tex || '', { display: s.classList.contains('vt-display') }); } catch (e) { /* 留 \( \) */ }
    });
    // MathML 換掉了 \( \)：清單上的列要重畫
    rowOf = new WeakMap();
    return vitoolsVtdoc.serialize(V, '版面整理', '版面整理 ' + ops + ' 處');
  }

  // ---------- 開原始文件（PDF、圖檔、Word、.txt）→ 中繼檔 ----------
  // PDF、圖檔：連上辨識套件時問要不要整份辨識（文字＋算式）；沒有就在網頁裡讀 PDF 文字層／只放原卷（vtdoc-build.js）
  let dlgAbort = null, dlgFiles = null;
  // ---------- Word 檔：沒有原卷 → 建議另存 PDF 一起開（對話框） ----------
  let openHandles = null, wdFiles = null;
  const WD_SKIP = 'vitools-layout-word-only';
  function wordOnlyPref() { try { return localStorage.getItem(WD_SKIP) === '1'; } catch (e) { return false; } }
  function initWordDlg() {
    const dlg = $('ly-wd');
    $('ly-wd-cancel').addEventListener('click', () => { if (!$('ly-wd-auto').disabled) dlg.close(); });
    dlg.addEventListener('cancel', e => { if ($('ly-wd-auto').disabled) e.preventDefault(); });   // 轉換中按 Esc 不關
    $('ly-wd-only').addEventListener('click', () => {
      if ($('ly-wd-skip').checked) try { localStorage.setItem(WD_SKIP, '1'); } catch (e) { /* */ }
      dlg.close();
      buildLocal(wdFiles);
    });
    $('ly-wd-pdf').addEventListener('click', async () => {
      const doc = !$('ly-wd-doc').hidden;
      const h0 = openHandles && openHandles[0];
      if (window.showOpenFilePicker) {
        try {
          const opt = { multiple: doc, id: 'vt-layout-open' };
          if (h0) opt.startIn = h0;   // 從 Word 檔所在的資料夾開始
          if (!doc) opt.types = [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }];
          const hs = await showOpenFilePicker(opt);
          const fs = await Promise.all(hs.map(h => h.getFile()));
          dlg.close();
          if (doc) { openHandles = hs; openFiles(fs); } else buildLocal([wdFiles[0], fs[0]]);
        } catch (e) { /* 取消：對話框留著 */ }
        return;
      }
      if (doc) { dlg.close(); $('ly-file').value = ''; $('ly-file').click(); return; }
      $('ly-file-pdf').value = '';
      $('ly-file-pdf').click();
    });
    // 辨識套件 0.4.1 起：用這台電腦的 Word 自動另存 PDF（舊式 .doc 也另存 .docx），老師不用自己開 Word
    $('ly-wd-auto').addEventListener('click', async () => {
      const btn = $('ly-wd-auto'), st = $('ly-wd-st');
      btn.disabled = true;
      st.textContent = '用 Word 轉換中…（第一次要先開辨識套件，大約 10～30 秒）';
      // 經過時間另外顯示（不放進 st：st 是報讀軟體會念的狀態，每秒變會一直念）
      const t0 = Date.now(), tm = $('ly-wd-time');
      const tick = () => { tm.textContent = '已經過 ' + secText(Math.round((Date.now() - t0) / 1000)) + '，還在轉換，請不要關掉這個視窗'; };
      tick(); tm.hidden = false;
      const iv = setInterval(tick, 1000);
      try {
        const r = await vitoolsHaodian.word(wdFiles[0], s => { st.textContent = s; });
        clearInterval(iv); tm.hidden = true;
        dlg.close();
        buildLocal([r.docx, r.pdf]);
      } catch (e) {
        st.textContent = '沒辦法自動轉換：' + e.message;
      } finally { clearInterval(iv); tm.hidden = true; btn.disabled = false; }
    });
    $('ly-file-pdf').addEventListener('change', e => {
      const f = e.target.files[0];
      if (!f) return;
      dlg.close();
      buildLocal([wdFiles[0], f]);
    });
  }
  function askWord(files, old) {
    wdFiles = files;
    $('ly-wd-name').textContent = files[0].name;
    $('ly-wd-docx').hidden = old; $('ly-wd-doc').hidden = !old;
    $('ly-wd-only-w').hidden = old;
    $('ly-wd-skip').checked = false;
    $('ly-wd-pdf').textContent = old ? '選另存好的 Word 和 PDF' : '選這份的 PDF（跟 Word 一起開）';
    // 有連上辨識套件、電腦有 Word（桌面版還沒開的辨識套件先當成可以）：多一個「自動轉換」放最前面
    const f = hdOn() && vitoolsHaodian.found;
    $('ly-wd-auto-w').hidden = !(f && (f.word || f.lazy));
    $('ly-wd-st').textContent = '';
    $('ly-wd-pdf').classList.toggle('pri', $('ly-wd-auto-w').hidden);
    $('ly-wd').showModal();
    ($('ly-wd-auto-w').hidden ? $('ly-wd-pdf') : $('ly-wd-auto')).focus();
  }

  function openFiles(fl) {
    if (runTimer) { status('還在開啟上一個檔案，請等它做完'); return; }
    const files = [...fl];
    // 舊式 .doc：網頁讀不了，請老師另存 .docx 與 PDF
    if (files.some(f => /\.doc$/i.test(f.name))) { askWord(files, true); return; }
    const k = vitoolsVtdocBuild.kind(files[0]);
    // 只開一個 Word 檔：建議另存 PDF 一起開（勾過「以後只開 Word」就不問）
    if (k === 'docx' && files.length === 1 && !wordOnlyPref()) { askWord(files, false); return; }
    if (k === 'vtdoc') { files[0].text().then(t => load(t, files[0].name)); return; }
    const ocrable = (k === 'pdf' && files.length === 1) || (k === 'image' && files.length === 1);
    if (ocrable && hdOn() && vitoolsHaodian.found.doc) { askOpen(files, k); return; }
    buildLocal(files);
  }
  function askOpen(files, k) {
    dlgFiles = files;
    $('ly-dlg-name').textContent = files[0].name;
    $('ly-dlg-ask').hidden = false; $('ly-dlg-run').hidden = true;
    $('ly-dlg-local').textContent = k === 'pdf' ? '只讀 PDF 文字層（很快，不辨識算式；掃描頁用網頁版文字辨識）' : '用網頁版文字辨識（只有文字，不辨識算式、不分版面）';
    $('ly-dlg-pages-w').hidden = k !== 'pdf';
    $('ly-dlg').showModal();
    $('ly-dlg-hd').focus();
  }
  async function buildLocal(files) {
    runStart(files[0].name, false);
    status('讀檔中…');
    let r;
    try {
      // 沒有辨識套件、或選了不用辨識套件：掃描頁、圖檔、附圖裡的字用網頁版文字辨識
      const ocr = window.vitoolsOcr ? (cv => { const p = $('ly-st').textContent; return webOcr(cv).finally(() => status(p)); }) : null;
      r = await vitoolsVtdocBuild.fromFiles(files, { onProgress: status, ocr });
    } catch (e) {
      runEnd();
      status('開不了：' + e.message); alert('開不了「' + files[0].name + '」：' + e.message);
      return;
    }
    status('排版中…');
    let note = '已開啟「' + files[0].name + '」：' + r.note;
    if ((r.scanned && r.scanned.length) || r.images) note += hdOn() ? '' : '（整頁辨識算式要用 vi-tools 辨識套件，見「什麼是辨識套件？」）';
    runEnd();
    load(r.html, r.name, note);
  }
  async function runHd() {
    const files = dlgFiles, pages = $('ly-dlg-pages').value.trim();
    dlgAbort = new AbortController();
    runStart(files[0].name, true);
    let lastDone = -1;
    try {
      await vitoolsHaodian.ensure(s => runProg(s));
      runProg('送出檔案，辨識套件準備中（第一次辨識要載入模型，比較久）…');
      const html = await vitoolsHaodian.doc(files[0], { pages, signal: dlgAbort.signal, onProgress: st => {
        if (st.done === lastDone || !st.total) return;   // 換頁時才更新文字，報讀軟體不會一直念
        lastDone = st.done;
        const stop = dlgAbort && dlgAbort.signal.aborted ? '（停止中，做完這頁就停）' : '';
        runProg(st.done < st.total
          ? '辨識第 ' + (st.done + 1) + ' 頁，共 ' + st.total + ' 頁（做完 ' + st.done + ' 頁' + (st.eta ? '，大約還要 ' + Math.ceil(st.eta / 60) + ' 分鐘' : '') + '）' + stop
          : '辨識完了，整理結果中…', st.done, st.total);
      } });
      const stopped = dlgAbort.signal.aborted;
      dlgAbort = null;
      runEnd();
      load(html, files[0].name.replace(/\.[^.]+$/, '') + '.vtdoc.html',
        '已用辨識套件辨識「' + files[0].name + '」' + (stopped ? '（停止了，只有做完的頁）' : '') + '，算式可以按「檢查算式」或 F8 一個一個看');
    } catch (e) {
      dlgAbort = null;
      runEnd();
      status('辨識失敗：' + e.message);
      alert('辨識失敗：' + e.message);
    }
  }
  function initOpenDialog() {
    const d = $('ly-dlg');
    $('ly-dlg-hd').addEventListener('click', runHd);
    $('ly-dlg-local').addEventListener('click', () => { d.close(); buildLocal(dlgFiles); });
    $('ly-dlg-cancel').addEventListener('click', () => d.close());
    $('ly-dlg-stop').addEventListener('click', () => {
      if (!dlgAbort) return;
      dlgAbort.abort();
      $('ly-dlg-stop').disabled = true;
      $('ly-dlg-prog').textContent += '（停止中，做完這頁就停）';
    });
    d.addEventListener('cancel', e => { if (dlgAbort || runTimer) e.preventDefault(); });   // 開啟、辨識中按 Esc 不關
  }

  // 選取模式拉的範圍：這一頁框的中心在範圍裡的區塊都選起來（清單上從第一塊選到最後一塊）
  let skipClick = false;
  function pickBoxes(page, box) {
    const hit = [];
    blocks.forEach((b, i) => {
      const bx = b.type !== 'page' && boxOf(b);
      if (!bx || bx.page !== page) return;
      const cx = (bx.x0 + bx.x1) / 2, cy = (bx.y0 + bx.y1) / 2;
      if (cx >= box[0] && cx <= box[2] && cy >= box[1] && cy <= box[3]) hit.push(i);
    });
    if (!hit.length) { status('範圍裡沒有區塊'); return; }
    const a = Math.min(...hit), z = Math.max(...hit);
    select(a); select(z, true);
    $('ly-list').focus({ preventScroll: true });
    const extra = z - a + 1 - hit.length;
    status('選了 ' + (z - a + 1) + ' 塊' + (extra ? '（清單上夾在中間的 ' + extra + ' 塊也一起選了）' : '') + '：可以一起改類型、合併（G）、刪除');
  }
  function dragMode() { const r = document.querySelector('input[name="ly-mode"]:checked'); return r ? r.value : 'sel'; }
  function showMode() {
    const pick = dragMode() === 'sel';
    $('ly-dragmode').hidden = pick || !(sv && sv.has());
    $('ly-ov').classList.toggle('pick', pick);
  }
  // 輸出選單（送到朗讀與音檔、送到文字轉點字、存成題目檔、存成 .txt、複製全部文字）
  function initOutMenu() {
    const btn = $('ly-out'), menu = $('ly-out-menu');
    const close = (focus) => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (focus) btn.focus(); };
    btn.addEventListener('click', () => {
      const open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('button:not([disabled])').focus();
    });
    menu.addEventListener('click', e => { if (e.target.closest('button')) close(false); });
    menu.addEventListener('keydown', e => {
      const items = [...menu.querySelectorAll('button:not([disabled])')], k = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(k + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
      else if (e.key === 'Tab') close(false);
    });
    document.addEventListener('mousedown', e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) close(false); });
  }

  // ---------- 事件 ----------
  function init() {
    sv = vitoolsVtdocView.create({ scroll: $('ly-scroll'), host: $('ly-page'), overlay: $('ly-ov'), fit: $('ly-fit'), label: $('ly-pg') });
    sv.draw = drawBoxes;
    initWordDlg();
    $('ly-open').addEventListener('click', async () => {
      if (window.showOpenFilePicker) {
        if (dirty && !confirm('還沒存回中繼檔，確定要開別的檔？')) return;
        try {
          const hs = await showOpenFilePicker({ multiple: true, id: 'vt-layout-open' });
          openHandles = hs;
          openFiles(await Promise.all(hs.map(h => h.getFile())));
        } catch (e) { if (e.name !== 'AbortError') { openHandles = null; $('ly-file').value = ''; $('ly-file').click(); } }
        return;
      }
      if (dirty && !confirm('還沒存回中繼檔，確定要開別的檔？')) return;
      $('ly-file').value = ''; $('ly-file').click();
    });
    $('ly-file').addEventListener('change', e => { if (e.target.files.length) { openHandles = null; openFiles(e.target.files); } });
    initOpenDialog();
    $('ly-save').addEventListener('click', save);
    $('ly-undo').addEventListener('click', undo);
    $('ly-type').addEventListener('change', e => setType(e.target.value));
    $('ly-up').addEventListener('click', () => move(-1));
    $('ly-down').addEventListener('click', () => move(1));
    $('ly-moveno').addEventListener('click', moveToNo);
    $('ly-edit').addEventListener('click', startEdit);
    $('ly-math').addEventListener('mousedown', e => e.preventDefault());   // 不要讓編輯區失去游標
    $('ly-math').addEventListener('click', insertMath);
    $('ly-phrase').addEventListener('mousedown', e => e.preventDefault());
    $('ly-phrase').addEventListener('click', insertPhrase);
    $('ly-faudio').addEventListener('change', e => setFigAudio(e.target.value));
    $('ly-split').addEventListener('mousedown', e => e.preventDefault());   // 不要讓編輯區失去游標
    $('ly-split').addEventListener('click', split);
    $('ly-merge').addEventListener('click', merge);
    $('ly-new').addEventListener('click', addNew);
    $('ly-drop').addEventListener('click', toggleDrop);
    $('ly-grp').addEventListener('click', toggleGroup);
    $('ly-how').addEventListener('change', e => setHow(e.target.value));
    $('ly-omr').addEventListener('click', omrBlock);
    $('ly-omr-pick').addEventListener('change', e => {
      const b = blocks[cur];
      if (!b || b.type !== 'score') return;
      const r = (omrRes.get(b.el) || []).find(x => x.engine === e.target.value);
      setScoreXml(b.el, r || null);
      status(r ? '音符改用 ' + vitoolsHaodian.ENGINE[r.engine] + ' 的辨識結果' : '清掉了這塊譜例的音符（文字轉點字會標「［譜例］」）');
    });
    $('ly-tac').addEventListener('change', e => {
      const b = blocks[cur]; if (!b) return;
      snap();
      if (e.target.checked) b.el.dataset.tactile = '1'; else delete b.el.dataset.tactile;
      changed(); rowOf.delete(b.el); render();
    });
    $('ly-del').addEventListener('click', delBlocks);
    $('ly-bx-read').addEventListener('click', () => { const b = bxPending; bxPending = null; $('ly-bx').hidden = true; if (b) rereadBlock(b); });
    $('ly-bx-close').addEventListener('click', () => { bxPending = null; $('ly-bx').hidden = true; });
    // 右邊清單拖曳排順序
    const lst = $('ly-list');
    let dragFrom = -1;
    const clearDrop = () => lst.querySelectorAll('.dropb,.dropa').forEach(r => r.classList.remove('dropb', 'dropa'));
    lst.addEventListener('dragstart', e => {
      const r = e.target.closest && e.target.closest('.row');
      if (!r || editing >= 0) { e.preventDefault(); return; }
      dragFrom = +r.dataset.i;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(dragFrom));
    });
    lst.addEventListener('dragover', e => {
      const r = e.target.closest && e.target.closest('.row');
      if (dragFrom < 0 || !r) return;
      e.preventDefault();
      const after = e.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2;
      clearDrop();
      r.classList.add(after ? 'dropa' : 'dropb');
    });
    lst.addEventListener('dragleave', e => { if (!lst.contains(e.relatedTarget)) clearDrop(); });
    lst.addEventListener('drop', e => {
      const r = e.target.closest && e.target.closest('.row');
      clearDrop();
      if (dragFrom < 0 || !r) return;
      e.preventDefault();
      const after = e.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2;
      const f = dragFrom;
      dragFrom = -1;
      moveTo(f, +r.dataset.i, after);
    });
    lst.addEventListener('dragend', () => { dragFrom = -1; clearDrop(); });
    $('ly-om-add').addEventListener('click', () => addOmitted(false));
    $('ly-om-all').addEventListener('click', () => addOmitted(true));
    $('ly-om-close').addEventListener('click', () => { omSel = null; $('ly-om').hidden = true; sv.redraw(); });
    $('ly-pprev').addEventListener('click', () => sv.show(sv.page - 1));
    $('ly-pnext').addEventListener('click', () => sv.show(sv.page + 1));
    $('ly-zin').addEventListener('click', () => sv.zoom(1));
    $('ly-zout').addEventListener('click', () => sv.zoom(-1));
    $('ly-onum').addEventListener('change', () => sv.redraw());

    $('ly-order').addEventListener('click', toggleOrder);
    $('ly-check').addEventListener('click', () => {
      if (!V) return;
      status('檢查算式中…');
      runCheck(true).then(c => {
        status('檢查算式：' + (c.length ? c.length + ' 個地方要看（F8 下一個、Shift＋F8 上一個）' : '沒有找到要看的地方'));
        if (c.length) goCheck(0);
      });
    });
    $('ly-chk-close').addEventListener('click', () => { $('ly-chk').hidden = true; $('ly-list').focus(); });
    $('ly-reocr').addEventListener('click', reocr);
    $('ly-hd-find').addEventListener('click', findHd);
    if (window.vitoolsHaodian) vitoolsHaodian.detect({ auto: true }).then(showHd);
    $('ly-allpages').addEventListener('click', applyAllPages);
    initOutMenu();
    document.querySelectorAll('input[name="ly-mode"]').forEach(r => r.addEventListener('change', showMode));
    $('ly-txt').addEventListener('click', saveTxt);
    $('ly-docx').addEventListener('click', saveDocx);
    initDocxDialog();
    $('ly-copy').addEventListener('click', copyText);
    $('ly-send').addEventListener('click', sendP2a);
    $('ly-sendbt').addEventListener('click', sendBt);
    ['ly-hrow', 'ly-hcol'].forEach(id => $(id).addEventListener('change', e => {
      const b = blocks[cur]; if (!b || b.type !== 'table') return;
      const k = id === 'ly-hrow' ? 'hrow' : 'hcol';
      snap();
      if (e.target.value === '') delete b.el.dataset[k]; else b.el.dataset[k] = e.target.value;
      undoStack.pop();   // setHow 會自己存一步
      setHow(b.el.dataset.how || 'table', true);
    }));

    // 原卷空白處拖曳＝新增區塊
    const ov = $('ly-ov');
    ov.addEventListener('mousedown', e => {
      if (e.button === 0 && e.target.classList && e.target.classList.contains('del')) { e.preventDefault(); e.stopPropagation(); delBlocks(); $('ly-list').focus({ preventScroll: true }); return; }
      const cb = e.button === 0 && !orderSeq && e.target.closest && e.target.closest('.vtv-bx.cur');
      if (cb && cb.dataset.i != null) {   // 選到的框：拖控制點改大小、拖中間搬位置
        const bx = boxOf(blocks[+cb.dataset.i]);
        if (bx) {
          e.preventDefault();
          bxEdit = { i: +cb.dataset.i, h: e.target.dataset.h || 'move', p: ovPoint(e), b0: [bx.x0, bx.y0, bx.x1, bx.y1], nb: null, d: cb, page: bx.page };
          return;
        }
      }
      if (e.button !== 0 || !V || orderSeq) return;
      // 選取模式：在框上也可以開始拉（拉一個範圍選好幾塊）；框選辨識：只有空白處
      const pick = dragMode() === 'sel';
      if (!pick && e.target !== ov) return;
      if (pick && e.target !== ov && !(e.target.closest && e.target.closest('.vtv-bx'))) return;
      e.preventDefault();
      const p = ovPoint(e);
      const d = sv.boxDiv([p[0], p[1], p[0], p[1]], pick ? 'drag sel' : 'drag');
      ov.appendChild(d);
      drag = { p, d, q: p, pick, shift: e.shiftKey, t0: e.target };
    });
    window.addEventListener('mousemove', e => {
      if (bxEdit) {
        const q = ovPoint(e), dx = q[0] - bxEdit.p[0], dy = q[1] - bxEdit.p[1], h = bxEdit.h;
        if (!bxEdit.nb && Math.abs(dx) + Math.abs(dy) < 0.004) return;
        const b = bxEdit.b0.slice();
        if (h === 'move') { b[0] += dx; b[2] += dx; b[1] += dy; b[3] += dy; }
        else {
          if (h.includes('w')) b[0] += dx;
          if (h.includes('e')) b[2] += dx;
          if (h.includes('n')) b[1] += dy;
          if (h.includes('s')) b[3] += dy;
        }
        const nb = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])].map(v => Math.max(0, Math.min(1, v)));
        bxEdit.nb = nb;
        Object.assign(bxEdit.d.style, { left: nb[0] * 100 + '%', top: nb[1] * 100 + '%', width: (nb[2] - nb[0]) * 100 + '%', height: (nb[3] - nb[1]) * 100 + '%' });
        return;
      }
      if (!drag) return;
      drag.q = ovPoint(e);
      const [a, b] = [drag.p, drag.q];
      Object.assign(drag.d.style, { left: Math.min(a[0], b[0]) * 100 + '%', top: Math.min(a[1], b[1]) * 100 + '%',
        width: Math.abs(a[0] - b[0]) * 100 + '%', height: Math.abs(a[1] - b[1]) * 100 + '%' });
    });
    window.addEventListener('mouseup', () => {
      if (bxEdit) {
        const x = bxEdit;
        bxEdit = null;
        if (x.nb && x.nb[2] - x.nb[0] > 0.005 && x.nb[3] - x.nb[1] > 0.004) applyBox(x.i, x.page, x.nb);
        else if (x.nb) sv.redraw();
        return;
      }
      if (!drag) return;
      const [a, b] = [drag.p, drag.q];
      const dr = drag;
      drag.d.remove();
      drag = null;
      const box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      if (box[2] - box[0] < 0.01 || box[3] - box[1] < 0.005) return;   // 沒拉開＝點一下（click 會處理）
      if (dr.pick) { pickBoxes(sv.page, box); skipClick = true; return; }
      newFromBox(sv.page, box);
    });

    ov.addEventListener('click', e => {
      if (skipClick) { skipClick = false; return; }   // 剛拉了一個選取範圍
      if (!ov.contains(e.target) || e.target.classList.contains('del')) return;   // 剛按了 ✕（框已經重畫）
      const d = e.target.closest('.vtv-bx');
      if (!d) return;
      if (orderSeq) { if (d.dataset.i != null) orderClick(+d.dataset.i); return; }
      if (d.dataset.om != null) showOmitted(+d.dataset.om);
      else if (d.dataset.i != null) { select(+d.dataset.i, e.shiftKey, false); $('ly-list').focus({ preventScroll: true }); const r = $('ly-r' + cur); if (r) r.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    });

    const list = $('ly-list');
    list.addEventListener('click', e => {
      const m = e.target.closest('.vt-math');
      const r = e.target.closest('.row');
      if (!r) return;
      const i = +r.dataset.i;
      if (editing === i) return;
      select(i, e.shiftKey);
      list.focus();
    });
    list.addEventListener('dblclick', e => {
      const m = e.target.closest('.vt-math');
      const r = e.target.closest('.row');
      if (!r) return;
      if (m) { cur = +r.dataset.i; editMath(m); return; }
      if (editing < 0) { select(+r.dataset.i); startEdit(); }
    });
    list.addEventListener('keydown', e => {
      if (editing >= 0) {
        if (e.key === 'Escape') { e.preventDefault(); endEdit(); }
        else if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); split(); }
        else if ((e.key === 'm' || e.key === 'M') && e.ctrlKey && e.shiftKey) { e.preventDefault(); editMathAtCaret(); }
        else if ((e.key === 'm' || e.key === 'M') && e.ctrlKey) { e.preventDefault(); insertMath(); }
        else if ((e.key === 'p' || e.key === 'P') && e.ctrlKey && e.altKey) { e.preventDefault(); insertPhrase(); }
        else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); document.execCommand('insertLineBreak'); }
        else if (e.key === 'Enter') { e.preventDefault(); endEdit(); }
        return;
      }
      if (!V) return;
      const k = e.key;
      if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); move(k === 'ArrowUp' ? -1 : 1); return; }
      if (e.ctrlKey && (k === 'z' || k === 'Z')) { e.preventDefault(); undo(); return; }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); select(Math.max(0, Math.min(blocks.length - 1, cur + (k === 'ArrowDown' ? 1 : -1))), e.shiftKey); return; }
      if (k === 'Home' || k === 'End') { e.preventDefault(); select(k === 'Home' ? 0 : blocks.length - 1, e.shiftKey); return; }
      if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); sv.show(sv.page + (k === 'PageDown' ? 1 : -1)); return; }
      const ty = Object.keys(TY).find(t => TY[t].key === k);
      if (ty) { e.preventDefault(); setType(ty); return; }
      if (k === 'Delete') { e.preventDefault(); delBlocks(); return; }
      if (k === 'e' || k === 'E' || k === 'Enter') { e.preventDefault(); startEdit(); return; }
      if (k === 'm' || k === 'M') { e.preventDefault(); insertMath(); return; }
      if (k === 'p' || k === 'P') { e.preventDefault(); insertPhrase(); return; }
      if (k === 'g' || k === 'G') { e.preventDefault(); merge(); return; }
      if (k === 'b' || k === 'B') { e.preventDefault(); moveToNo(); return; }
      if (k === 'n' || k === 'N') { e.preventDefault(); addNew(); return; }
      if (k === 'd' || k === 'D') { e.preventDefault(); toggleDrop(); return; }
      if (k === 't' || k === 'T') { e.preventDefault(); toggleGroup(); return; }
      if (k === 'o' || k === 'O') { e.preventDefault(); toggleOrder(); return; }
      if ((k === 'r' || k === 'R') && canReread()) { e.preventDefault(); reocr(); return; }
      if (k === 'Escape' && orderSeq) { e.preventDefault(); toggleOrder(); return; }
    });
    // 編輯中的算式點兩下
    list.addEventListener('focusout', e => {
      if (editing < 0) return;
      const tx = $('ly-r' + editing) && $('ly-r' + editing).querySelector('.tx');
      setTimeout(() => {
        if (editing >= 0 && tx && !tx.contains(document.activeElement) && document.activeElement !== $('ly-split') &&
          document.activeElement !== $('ly-math') && document.activeElement !== $('ly-phrase') &&
          !(window.vitoolsMathEditor && vitoolsMathEditor.isOpen()) && !(window.vitoolsPhrases && vitoolsPhrases.isOpen())) endEdit();
      }, 0);
    });
    document.addEventListener('keydown', e => {
      if (e.ctrlKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); save(); }
      if (e.key === 'F8' && !e.ctrlKey && !e.altKey && V && !(e.target.closest && e.target.closest('dialog'))) { e.preventDefault(); stepCheck(e.shiftKey ? -1 : 1); }
      // 焦點不在清單（例：剛點了原卷上的框）也可以按 Delete 刪選到的區塊
      const t = e.target;
      if (e.key === 'Delete' && V && editing < 0 && !$('ly-list').contains(t) && !(t.closest && t.closest('input,textarea,select,[contenteditable="true"],dialog'))) { e.preventDefault(); delBlocks(); }
    });
    window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  }

  init();
  window.vtLayout = { load, isDirty: () => dirty, blocks: () => blocks, meta: () => V && V.meta };
})();

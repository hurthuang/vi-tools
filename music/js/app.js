/*
 * 網頁介面：ABC 與點字雙向即時轉換、五線譜預覽、播放、同步標示、語音報讀。
 */
(function () {
  'use strict';
  const MB = window.MB;
  const B = MB.brf;
  const $ = (id) => document.getElementById(id);
  const abcTA = $('abc');
  const brlTA = $('brl');

  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('mbc:' + k);
        return v === null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('mbc:' + k, JSON.stringify(v));
      } catch (e) {
        /* 瀏覽器不允許儲存時略過 */
      }
    },
  };

  const state = {
    score: null,
    infos: [], // [{id, ev, ctx, abc:[s,e], brl:[s,e], number, hand}]
    visual: null,
    noteEls: [],
    current: null,
    title: '',
    lastSource: 'abc',
  };

  // ---------- 編輯區（textarea + 標示背景層） ----------
  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function Editor(ta) {
    this.ta = ta;
    this.back = ta.parentElement.querySelector('.backdrop');
    this.marks = [];
    ta.addEventListener('scroll', () => this.syncScroll());
    ta.addEventListener('input', () => {
      this.marks = [];
      this.render();
    });
  }
  Editor.prototype.setMarks = function (ranges) {
    this.marks = ranges.filter((r) => r && r.end > r.start);
    this.render();
  };
  Editor.prototype.render = function () {
    const text = this.ta.value;
    let html = '';
    let pos = 0;
    for (const r of this.marks.slice().sort((a, b) => a.start - b.start)) {
      if (r.start < pos || r.start > text.length) continue;
      html += esc(text.slice(pos, r.start)) + '<mark class="' + (r.cls || '') + '">' + esc(text.slice(r.start, r.end)) + '</mark>';
      pos = r.end;
    }
    this.back.innerHTML = html + esc(text.slice(pos)) + '\n\n';
    this.syncScroll();
  };
  Editor.prototype.syncScroll = function () {
    this.back.scrollTop = this.ta.scrollTop;
    this.back.scrollLeft = this.ta.scrollLeft;
  };
  /** 捲動到指定位置（不搶焦點）。 */
  Editor.prototype.reveal = function (start) {
    const ta = this.ta;
    const before = ta.value.slice(0, start);
    const lines = before.split('\n');
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    const top = (lines.length - 1) * lh;
    if (top < ta.scrollTop || top > ta.scrollTop + ta.clientHeight - lh * 2) ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
    const cw = this.charWidth();
    const left = lines[lines.length - 1].length * cw;
    if (left < ta.scrollLeft || left > ta.scrollLeft + ta.clientWidth - cw * 4) ta.scrollLeft = Math.max(0, left - ta.clientWidth / 3);
    this.syncScroll();
  };
  Editor.prototype.charWidth = function () {
    const span = document.createElement('span');
    span.textContent = 'MMMMMMMMMM';
    this.back.appendChild(span);
    const w = span.getBoundingClientRect().width / 10;
    span.remove();
    return w || 10;
  };
  const abcEd = new Editor(abcTA);
  const brlEd = new Editor(brlTA);

  // ---------- 設定 ----------
  const settings = store.get('settings', {});
  function applySettingsToForm() {
    if (settings.width) $('opt-width').value = settings.width;
    if (settings.seg) $('opt-seg').value = settings.seg;
    if (settings.group === false) $('opt-group').checked = false;
    if (settings.dir) $('opt-dir').value = settings.dir;
    if (settings.slur) $('opt-slur').value = settings.slur;
    if (settings.lineMode2) $('opt-line-mode').value = settings.lineMode2; // 新名稱：舊版存的 lineMode（當時預設依每行方數）不沿用
    if (settings.lyrics) $('opt-lyrics').value = settings.lyrics;
    if (settings.title === false) $('opt-title').checked = false;
    if (settings.lyricSpace) $('opt-lyric-space').value = settings.lyricSpace;
    // 舊版存的是勾選框（true/false）
    // 新名稱：預設改為不使用重複記號（點字對照、雙視才對得起來），舊版存的 repeat 不沿用
    if (settings.repeat2) $('opt-repeat').value = settings.repeat2;
    if (settings.brlMode) $('brl-mode').value = settings.brlMode;
    if (settings.brfUpper) $('opt-brf-upper').checked = true;
    if (settings.sixKey === false) $('six-key').checked = false;
    if (settings.countIn === false) $('count-in').checked = false;
    if (settings.paperFit) $('paper-fit').value = settings.paperFit;
    if (settings.paperBarno) $('paper-barno').value = settings.paperBarno;
    if (settings.paperAnnot) $('paper-annot').value = settings.paperAnnot;
    if (settings.paperPerLine != null) $('paper-per-line').value = settings.paperPerLine;
    if (settings.paperAll) $('paper-all').checked = true;
    $('paper-per-line-wrap').hidden = $('paper-annot').value === 'none';
    if (settings.brlSize) $('brl-size').value = settings.brlSize;
    if (settings.autoSpeak) $('auto-speak').checked = true;
    if (settings.echoInput) $('echo-input').checked = true;
    if (settings.echoCaret) $('echo-caret').checked = true;
    if (settings.echoScope) $('echo-scope').value = settings.echoScope;
    if (settings.solfege) $('solfege').checked = true;
    if (settings.dualNames) $('dual-names').value = settings.dualNames;
    if (settings.dualSize) $('dual-size').value = settings.dualSize;
  }
  function saveSettings() {
    Object.assign(settings, {
      width: +$('opt-width').value,
      seg: +$('opt-seg').value,
      lineMode2: $('opt-line-mode').value,
      group: $('opt-group').checked,
      dir: $('opt-dir').value,
      slur: $('opt-slur').value,
      lyrics: $('opt-lyrics').value,
      title: $('opt-title').checked,
      lyricSpace: $('opt-lyric-space').value,
      repeat2: $('opt-repeat').value,
      brlMode: $('brl-mode').value,
      brfUpper: $('opt-brf-upper').checked,
      paperFit: $('paper-fit').value,
      paperBarno: $('paper-barno').value,
      paperAnnot: $('paper-annot').value,
      paperPerLine: $('paper-per-line').value,
      paperAll: $('paper-all').checked,
      brlSize: $('brl-size').value,
      autoSpeak: $('auto-speak').checked,
      echoInput: $('echo-input').checked,
      echoCaret: $('echo-caret').checked,
      echoScope: $('echo-scope').value,
      countIn: $('count-in').checked,
      solfege: $('solfege').checked,
      dualNames: $('dual-names').value,
      dualSize: $('dual-size').value,
    });
    store.set('settings', settings);
  }
  function writeOpts() {
    return {
      width: Math.max(20, Math.min(80, +$('opt-width').value || 40)),
      segmentLines: Math.max(1, +$('opt-seg').value || 3),
      lineMode: $('opt-line-mode').value,
      grouping: $('opt-group').checked,
      slurStyle: $('opt-slur').value,
      lyrics: $('opt-lyrics').value !== 'none',
      title: $('opt-title').checked,
      lyricSpacing: $('opt-lyric-space').value,
      measureRepeat: $('opt-repeat').value !== 'none',
      partRepeat: $('opt-repeat').value === 'all',
    };
  }
  // 點字顯示：unicode（Unicode 點字）、brf（ASCII）、brf-font（ASCII + SimBraille 字型，字元同 ASCII，只換字型）
  const brlMode = () => $('brl-mode').value;
  /** BRF 依設定用小寫（預設，與工具集其他工具相同）或大寫。 */
  const caseBrf = (brf) => ($('opt-brf-upper').checked ? brf : B.toLowerBrf(brf));
  /** 點字編輯區要顯示的文字。 */
  const showBrf = (brf) => (brlMode() === 'unicode' ? B.toUnicode(brf, { blankCell: true }) : caseBrf(brf));
  function applyBrlLook() {
    const ed = $('brl-editor');
    ed.classList.toggle('brf', brlMode() === 'brf');
    ed.classList.toggle('simbraille', brlMode() === 'brf-font');
    const size = +$('brl-size').value;
    const px = brlMode() === 'brf' ? Math.round(size * 0.75) : size;
    brlTA.style.fontSize = brlEd.back.style.fontSize = px + 'px';
    brlEd.render();
  }

  // ---------- 轉換 ----------
  let timer = null;
  function schedule(fn) {
    clearTimeout(timer);
    timer = setTimeout(fn, 350);
  }

  function setBraille(b) {
    brlTA.value = showBrf(b.brf);
    brlEd.marks = [];
    brlEd.render();
  }

  function convertFromAbc(extraWarnings) {
    const extra = Array.isArray(extraWarnings) ? extraWarnings : [];
    state.lastSource = 'abc';
    const text = abcTA.value;
    store.set('abc', text);
    if (!text.trim()) return clearAll('abc');
    let r;
    let b;
    try {
      r = MB.parseAbc(text, { unit: state.unit });
      b = MB.toBraille(r.score, writeOpts());
      if (r.ensemble && $('brl-scope').value === 'all') b = MB.partsBraille(r, writeOpts());
      else if (r.ensemble && $('brl-scope').value === 'score') b = MB.scoreBraille(r, writeOpts());
    } catch (e) {
      console.error(e);
      return showMessages([{ msg: '轉換時發生錯誤：' + e.message, where: 'abc' }]);
    }
    state.abcEnsemble = r.ensemble;
    updatePartMenu(r);
    $('brl-scope-wrap').hidden = !r.ensemble;
    brlTA.readOnly = !!r.ensemble && $('brl-scope').value !== 'part';
    setBraille(b);
    const infos = collect(r.score, (ev) => (ev.src && ev.src.abc) || null, null);
    const byId = new Map(infos.map((x) => [x.id, x]));
    for (const m of b.map) if (m.id && byId.has(m.id)) byId.get(m.id).brl = [m.start, m.end];
    finish(r.score, infos, extra.concat(tag(r.warnings, 'abc'), tag(b.warnings, 'brl')), text);
  }

  function convertFromBraille() {
    state.lastSource = 'brl';
    const text = brlTA.value;
    if (!text.trim()) return clearAll('brl');
    let r;
    let a;
    try {
      r = MB.parseBraille(text, { intervalDir: $('opt-dir').value || undefined });
      if (!r.score.title && state.title) r.score.title = state.title;
      keepLyrics(state.score, r.score, r.warnings);
      a = MB.toAbc(r.score);
    } catch (e) {
      console.error(e);
      return showMessages([{ msg: '轉換時發生錯誤：' + e.message, where: 'brl' }]);
    }
    abcTA.value = a.abc;
    abcEd.marks = [];
    abcEd.render();
    store.set('abc', a.abc);
    const infos = collect(r.score, null, (ev) => (ev.src && ev.src.brl) || null);
    const byId = new Map(infos.map((x) => [x.id, x]));
    for (const m of a.map) if (byId.has(m.id)) byId.get(m.id).abc = [m.start, m.end];
    state.abcEnsemble = null;
    updatePartMenu(null);
    $('brl-scope-wrap').hidden = true;
    finish(r.score, infos, tag(r.warnings, 'brl'), a.abc);
  }

  /**
   * 點字讀不回歌詞（只讀音樂）：修改點字時，把原本樂譜的歌詞依音符順序搬到新的樂譜。
   * 音符數目不同（例如增刪了音）就無法對應，提醒使用者到 ABC 補上。
   */
  function keepLyrics(oldScore, newScore, warnings) {
    if (!oldScore || newScore.keyboard) return;
    const notesOf = (sc) => {
      const out = [];
      if (sc.parts[0]) sc.parts[0].measures.forEach((m) => (m.voices[0] || []).forEach((ev) => ev.kind === 'note' && out.push(ev)));
      return out;
    };
    const oldNotes = notesOf(oldScore);
    if (!oldNotes.some((ev) => ev.lyrics)) return;
    const newNotes = notesOf(newScore);
    if (newNotes.some((ev) => ev.lyrics)) return;
    if (oldNotes.length !== newNotes.length) {
      warnings.push({ msg: '點字修改後音符數目不同（' + oldNotes.length + ' → ' + newNotes.length + '），歌詞無法自動對應，請到 ABC 的 w: 行補上' });
      return;
    }
    newNotes.forEach((ev, k) => oldNotes[k].lyrics && (ev.lyrics = JSON.parse(JSON.stringify(oldNotes[k].lyrics))));
    // 平行段（ABC 的分行）也沿用原本的
    const om = oldScore.parts[0].measures;
    if (om.length === newScore.parts[0].measures.length) newScore.parts[0].measures.forEach((m, i) => om[i].lineStart && (m.lineStart = true));
    // 讀入時「歌詞行已略過」的訊息不需要了
    for (let i = warnings.length - 1; i >= 0; i--) if (/^歌詞行（/.test(warnings[i].msg)) warnings.splice(i, 1);
  }

  function tag(ws, where) {
    return ws.map((w) => Object.assign({ where }, w));
  }

  function collect(score, abcOf, brlOf) {
    const numbers = MB.model.measureNumbers(score);
    const infos = [];
    MB.model.forEachEvent(score, (ev, c) => {
      infos.push({
        id: ev.id,
        ev,
        number: numbers[c.mi],
        mi: c.mi,
        hand: c.part.hand,
        abc: abcOf ? abcOf(ev) : null,
        brl: brlOf ? brlOf(ev) : null,
      });
    });
    return infos;
  }

  function clearAll(source) {
    stopPlay();
    if (source === 'abc') {
      brlTA.value = '';
      brlEd.setMarks([]);
    } else {
      abcTA.value = '';
      abcEd.setMarks([]);
    }
    state.infos = [];
    state.score = null;
    $('paper').innerHTML = '';
    state.visual = null;
    showMessages([]);
    $('abc-status').textContent = '';
    renderDual();
    document.dispatchEvent(new Event('score-changed'));
  }

  function finish(score, infos, warnings, abcText) {
    stopPlay();
    state.score = score;
    state.infos = infos;
    state.current = null;
    state.title = score.title || state.title;
    const nMeasures = score.parts[0] ? score.parts[0].measures.length : 0;
    $('abc-status').textContent =
      (score.keyboard ? '鋼琴雙手' : '單聲部') + '・' + nMeasures + ' 小節';
    state.paperAbc = abcText;
    $('paper-all-wrap').hidden = !ensembleScore();
    $('btn-voices').hidden = (state.abcEnsemble || score.parts).length < 2;
    renderPaper(abcText);
    showMessages(warnings);
    renderMarks(marksScore());
    renderDual();
    $('cell-info').textContent = '';
    abcEd.setMarks([]);
    brlEd.setMarks([]);
    document.dispatchEvent(new Event('score-changed'));
    echoAfterInput();
  }

  // ---------- 五線譜 ----------
  /*
   * 只給五線譜顯示用的 ABC：D.C.、D.S.、Fine 等反覆文字改放在譜表下方。
   * abcjs 會把它們和指法、裝飾音一起放在譜表上方而疊在一起；印刷樂譜也常把這些文字放在下方。
   * D.C.、D.S.、To Coda 這類較長的文字從該小節第一個音開始寫，才不會穿過小節線；Fine 很短，留在原來的音。
   * 編輯區的 ABC 不變；toOrig() 把顯示用 ABC 的位置換回原本的位置（點音符、同步標示用）。
   */
  const NAV_TEXT = {
    'D.C.': 'D.C.', dacapo: 'D.C.', 'D.C.alfine': 'D.C. al Fine', 'D.C.alcoda': 'D.C. al Coda',
    'D.S.': 'D.S.', 'D.S.alfine': 'D.S. al Fine', 'D.S.alcoda': 'D.S. al Coda', fine: 'Fine', dacoda: 'To Coda',
  };
  const NAV_RE = /!(D\.C\.alfine|D\.C\.alcoda|D\.S\.alfine|D\.S\.alcoda|D\.C\.|D\.S\.|dacapo|dacoda|fine)!|"\^((?:D\.\s?[CS]\.|Da Capo|Dal Segno|Fine|To Coda)[^"]*)"/g;
  /**
   * 五線譜上畫譜例方框（像試題那樣框住音符、上面寫名稱）。disp.marks 是 displayAbc 拿掉的方框文字：
   * 每個方框記號屬於它後面的第一個音；開始和結束要在同一個聲部，跨行時每一行畫一個框，名稱寫在第一個框。
   */
  function drawExamMarks(vis, disp) {
    if (!vis || !disp.marks || !disp.marks.length) return;
    const seqs = {};
    const all = [];
    (vis.lines || []).forEach((line, li) =>
      (line.staff || []).forEach((st, si) =>
        (st.voices || []).forEach((v, vi) =>
          v.forEach((el) => {
            if (el.el_type !== 'note' || !el.abselem) return;
            const key = si + ':' + vi;
            // abcjs 的 startChar 會含小節線後的空白：跳過空白，才不會對到方框記號前面
            let p = el.startChar;
            while (p < el.endChar && /\s/.test(disp.text[p])) p++;
            const item = { li, key, el, pos: disp.toOrig(p) };
            (seqs[key] = seqs[key] || []).push(item);
            all.push(item);
          })
        )
      )
    );
    for (const k in seqs) seqs[k].forEach((it, i) => (it.idx = i));
    all.sort((a, b) => a.pos - b.pos);
    const open = {};
    const spans = [];
    for (const m of disp.marks.slice().sort((a, b) => a.pos - b.pos)) {
      const it = all.find((x) => x.pos >= m.pos);
      if (!it) continue;
      if (m.open) open[m.label] = it;
      if (m.close) {
        const s = open[m.label];
        delete open[m.label];
        if (s && s.key === it.key && s.idx <= it.idx) spans.push({ label: m.label, items: seqs[it.key].slice(s.idx, it.idx + 1) });
      }
    }
    const NS = 'http://www.w3.org/2000/svg';
    for (const sp of spans) {
      const segs = [];
      for (const it of sp.items) {
        const last = segs[segs.length - 1];
        if (last && last.li === it.li) last.items.push(it);
        else segs.push({ li: it.li, items: [it] });
      }
      segs.forEach((seg, k) => {
        let svg = null;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const it of seg.items)
          for (const e of it.el.abselem.elemset || []) {
            if (!e || !e.ownerSVGElement) continue;
            svg = e.ownerSVGElement;
            // 符頭、符桿、符尾、加線，加上音符本身的指法數字（試題的方框可能就是框指法）
            const shapes = e.querySelectorAll ? [e, ...e.querySelectorAll('path, line, rect, ellipse, text')] : [e];
            const inv = svg.getScreenCTM() && svg.getScreenCTM().inverse();
            if (!inv) continue;
            for (const s of shapes) {
              if (s.tagName === 'g' || (s.tagName !== 'text' && s.closest && s.closest('text'))) continue;
              if (s.tagName === 'text' && !/^\s*\d\s*$/.test(s.textContent)) continue;
              const r = s.getBoundingClientRect();
              if (!r.width && !r.height) continue;
              for (const [cx, cy] of [[r.left, r.top], [r.right, r.bottom]]) {
                const p = new DOMPoint(cx, cy).matrixTransform(inv);
                x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
              }
            }
          }
        if (!svg || !isFinite(x0)) return;
        const pad = 4;
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'exam-mark');
        g.setAttribute('aria-hidden', 'true');
        const rect = document.createElementNS(NS, 'rect');
        rect.setAttribute('x', x0 - pad);
        rect.setAttribute('y', y0 - pad);
        rect.setAttribute('width', x1 - x0 + 2 * pad);
        rect.setAttribute('height', y1 - y0 + 2 * pad);
        rect.setAttribute('fill', 'none');
        rect.setAttribute('stroke', '#000');
        rect.setAttribute('stroke-width', '1.2');
        g.appendChild(rect);
        if (k === 0) {
          const t = document.createElementNS(NS, 'text');
          t.setAttribute('x', x0 - pad);
          t.setAttribute('y', y0 - pad - 3);
          t.setAttribute('font-size', '13');
          t.setAttribute('font-family', 'sans-serif');
          t.textContent = sp.label;
          g.appendChild(t);
        }
        svg.appendChild(g);
      });
    }
  }
  /** pos 所在小節第一個音的位置：往前找到小節線或行首，再跳過小節線剩下的部分、房號、空白、行內欄位。 */
  function measureStart(abc, pos) {
    let i = pos;
    while (i > 0 && abc[i - 1] !== '|' && abc[i - 1] !== '\n') i--;
    const skip = /^(?::+|\[?\d+(?:[,-]\d+)*|\s+|\[[A-Za-z]:[^\]\n]*\])*/.exec(abc.slice(i, pos));
    return i + skip[0].length;
  }
  const MARK_RE = /"\^\s*(\[)?([A-Za-z0-9]{1,3})(\])?\s*"/g;
  function displayAbc(abc) {
    const edits = []; // { pos, del, ins }：在原本 ABC 的 pos 刪去 del 個字元、插入 ins
    abc.replace(NAV_RE, (m, deco, ann, off) => {
      const text = deco ? NAV_TEXT[deco] : ann;
      const label = '"_' + text + '"';
      const start = /^Fine/i.test(text) ? off : measureStart(abc, off);
      if (start === off) edits.push({ pos: off, del: m.length, ins: label });
      else edits.push({ pos: start, del: 0, ins: label }, { pos: off, del: m.length, ins: '' });
      return m;
    });
    // 譜例方框："^[A" "^A]" "^[A]" 不顯示文字，畫完五線譜後在音符外面畫框（drawExamMarks）
    const marks = [];
    abc.replace(MARK_RE, (m, open, label, close, off) => {
      if (!open && !close) return m;
      marks.push({ pos: off, label, open: !!open, close: !!close });
      edits.push({ pos: off, del: m.length, ins: '' });
      return m;
    });
    // 小節數：請 abcjs 留位置並畫出來，數字之後由 fixBarNumbers 換成和轉換訊息相同的編號
    const barno = $('paper-barno').value;
    const k = /^K:/m.exec(abc);
    if (barno !== 'none' && k) edits.push({ pos: k.index, del: 0, ins: '%%barnumbers ' + (barno === 'line' ? 0 : 1) + '\n' });
    edits.sort((a, b) => a.pos - b.pos || a.del - b.del);
    // 依序複製原文片段、插入新文字；segs 記下每段原文在兩邊的起點
    let text = '';
    let last = 0;
    const segs = [];
    for (const e of edits) {
      segs.push({ disp: text.length, orig: last, len: e.pos - last });
      text += abc.slice(last, e.pos) + e.ins;
      last = e.pos + e.del;
    }
    segs.push({ disp: text.length, orig: last, len: abc.length - last });
    text += abc.slice(last);
    const toOrig = (p) => {
      let s = segs[0];
      for (const g of segs) {
        if (g.disp > p) break;
        s = g;
      }
      return s.orig + Math.min(p - s.disp, s.len);
    };
    return { text, toOrig, marks };
  }
  let paperMap = (p) => p;

  function renderPaper(abcText) {
    const paper = $('paper');
    if (!window.ABCJS) {
      paper.innerHTML = '<p class="hint" style="padding:12px">無法載入 abcjs（需要網路連線），五線譜預覽與播放暫時無法使用；轉換功能不受影響。</p>';
      return;
    }
    // 五線譜區看不見（例如在首頁裡、音樂點字分頁還沒打開）時，abcjs 量不到文字大小，只能用猜的，
    // 而且猜的大小會一直記在它的快取裡：歌詞、點字、唱名的高度不夠，下一行譜疊上來。
    // 所以看不見時先不畫，等顯示出來再畫（見 rerenderPaper 後面的 ResizeObserver）
    if (!paper.getClientRects().length || !paper.clientWidth) {
      state.paperHidden = true;
      return;
    }
    state.paperHidden = false;
    try {
      // 點字對照：改畫由樂譜產生、加了點字與名稱的 ABC；畫面上的位置透過事件 id 對回原本的 ABC
      const annot = $('paper-annot').value;
      let src = abcText;
      let toSrc = (p) => p;
      // 由樂譜產生的 ABC：畫面位置透過事件 id 對回原本的 ABC；
      // p 落在某個事件裡（開頭 ≤ p < 結尾）就對到它的開頭，落在事件之間（abcjs 的範圍會含前後空白）就對到前一個事件的結尾
      const mapById = (map) => {
        const byId = new Map(state.infos.map((inf) => [inf.id, inf]));
        const spans = map.filter((m) => byId.get(m.id) && byId.get(m.id).abc);
        return (p) => {
          const inside = spans.find((m) => m.start <= p && p < m.end);
          if (inside) return byId.get(inside.id).abc[0];
          let before = null;
          for (const m of spans) if (m.end <= p && (!before || m.end > before.end)) before = m;
          return before ? byId.get(before.id).abc[1] : -1;
        };
      };
      // 全部聲部：編輯區的 ABC 本來就有全部聲部，照原本畫；點字對照則畫在整份樂譜上，每個聲部各自轉點字
      const full = $('paper-all').checked ? ensembleScore() : null;
      let genMap = null; // 由樂譜產生的 ABC：位置 → 事件 id
      if (state.abcEnsemble && !full && annot === 'none' && state.score) {
        // 沒勾「顯示全部聲部」：只畫轉點字的聲部
        const a = MB.toAbc(state.score);
        src = a.abc;
        genMap = a.map;
        toSrc = mapById(a.map);
      } else if (annot !== 'none' && state.score) {
        // 小節重複記號只寫在被重複小節的第一個音，其他音下方沒有點字而對不起來：點字對照一律把每個小節寫出來
        const bo = Object.assign(writeOpts(), { lyrics: false, measureRepeat: false, partRepeat: false });
        const res = [MB.toBraille(state.score, bo)];
        let target = state.score;
        if (full) {
          // 其他聲部各自轉點字（同一個 group 的鋼琴雙手一起轉），轉得出來的才加點字對照
          const done = new Set();
          const ok = new Set();
          for (const p of full.parts) {
            if (!p.noAnnot || done.has(p)) continue;
            const grp = p.group != null ? full.parts.filter((q) => q.group === p.group) : [p];
            grp.forEach((q) => done.add(q));
            const two = grp.length === 2;
            try {
              res.push(MB.toBraille(Object.assign({}, state.score, { keyboard: two, parts: grp.map((q, k) => Object.assign({}, q, { hand: two ? (k ? 'L' : 'R') : null })) }), bo));
              grp.forEach((q) => ok.add(q));
            } catch (e) {
              console.error(e);
            }
          }
          target = Object.assign({}, full, { parts: full.parts.map((p) => (ok.has(p) ? Object.assign({}, p, { noAnnot: false }) : p)) });
        }
        const a = MB.annotate.annotatedAbc(target, res, { names: annot === 'brl' ? 'none' : annot, measuresPerLine: +$('paper-per-line').value });
        src = a.abc;
        genMap = a.map;
        toSrc = mapById(a.map);
      }
      const disp = displayAbc(src);
      paperMap = (p) => toSrc(disp.toOrig(p));
      // 「符合寬度」：縮放到預覽區寬度，不捲動；「原尺寸」：固定大小，預覽區有捲軸
      const fit = $('paper-fit').value === 'fit';
      paper.classList.toggle('scroll', !fit);
      paper.removeAttribute('style'); // abcjs「符合寬度」留下的 inline 樣式（overflow: hidden 等），換模式時要清掉
      const vis = ABCJS.renderAbc('paper', disp.text, {
        add_classes: true,
        responsive: fit ? 'resize' : undefined,
        clickListener: onScoreClick,
        // abcjs 會把點過的音符一直塗成紅色，和本工具的標示（橘色）同時出現會混淆；讓它維持原本的黑色
        selectionColor: '#000000',
        paddingleft: 10,
        paddingright: 10,
      })[0];
      state.visual = vis;
      if (annot !== 'none') paper.querySelectorAll('svg').forEach((svg) => decorateAnnot(svg, vis));
      // 一行的內容太多（例如照原譜分行、又有很寬的點字對照）時，abcjs 排出來的比畫布寬，右邊會被切掉：畫布放大到內容的寬度
      paper.querySelectorAll('svg').forEach((svg) => {
        const bb = svg.getBBox();
        const need = Math.ceil(bb.x + bb.width + 10);
        const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
        if (fit && vb.length === 4 && need > vb[2]) {
          svg.setAttribute('viewBox', '0 0 ' + need + ' ' + vb[3]);
          if (svg.parentElement === paper) paper.style.paddingBottom = ((vb[3] / need) * 100).toFixed(3) + '%';
        } else if (!fit && need > (parseFloat(svg.getAttribute('width')) || Infinity)) svg.setAttribute('width', need);
      });
      // abcjs 預設的英文標籤改成中文，報讀軟體才念得懂
      paper.querySelectorAll('svg').forEach((svg) => {
        const label = '五線譜' + (state.title ? '：' + state.title : '') + '（可用點字或 ABC 編輯區閱讀內容）';
        svg.setAttribute('aria-label', label);
        const t = svg.querySelector('title');
        if (t) t.textContent = label;
      });
      drawExamMarks(vis, disp);
      // 畫面上每個音對應的事件 id（播放時用 id 標示，不轉點字的聲部也跟得上）：
      // 產生的 ABC 用它的位置表；編輯區的 ABC 用各事件在 ABC 的位置（含不轉點字的其餘聲部）
      let idSpans = genMap;
      if (!idSpans) {
        idSpans = state.infos.filter((inf) => inf.abc).map((inf) => ({ id: inf.id, start: inf.abc[0], end: inf.abc[1] }));
        for (const p of state.abcEnsemble || [])
          if (!state.score.parts.includes(p))
            for (const m of p.measures) for (const v of m.voices) for (const ev of v) if (ev.src && ev.src.abc) idSpans.push({ id: ev.id, start: ev.src.abc[0], end: ev.src.abc[1] });
      }
      const idAt = (s, e) => {
        let best = null;
        let bo = 0;
        for (const m of idSpans) {
          const o = Math.min(m.end, e) - Math.max(m.start, s);
          if (o > bo) (bo = o), (best = m.id);
        }
        return best;
      };
      state.noteEls = [];
      (vis.lines || []).filter((line) => line.staff).forEach((line, li) =>
        line.staff.forEach((st) =>
          (st.voices || []).forEach((v) =>
            v.forEach((el) => {
              if (el.el_type === 'note' && el.abselem)
                state.noteEls.push({ line: li, x: el.abselem.x, start: paperMap(el.startChar), end: paperMap(el.endChar), id: idAt(disp.toOrig(el.startChar), disp.toOrig(el.endChar)), els: el.abselem.elemset || [] });
            })
          )
        )
      );
      if ($('paper-barno').value !== 'none' && state.score) fixBarNumbers(paper);
    } catch (e) {
      console.error(e);
      paper.textContent = '五線譜顯示失敗：' + e.message;
    }
  }

  /**
   * 點字對照畫好之後：
   * 1. 每個音的歌詞是一個 <text>，各行（原有歌詞、點字、名稱）是其中的 <tspan>，用 dy 往下排；
   * 2. 休止符、第二聲部的註解文字（abcjs 放在譜下方、高度不一）移到同一行點字與名稱的高度，並置中對齊音符；
   * 3. 有 SimBraille 字型時，點字改成 ASCII + SimBraille（和點字區的「ASCII + 點字字型」一樣），字太寬就縮小。
   */
  const BRL_RE = /^[⠀-⠿]+$/;
  function decorateAnnot(svg, vis) {
    const num = (el, a) => parseFloat(el.getAttribute(a)) || 0;
    // 同一行譜、同一個譜表（整行休止的聲部沒有點字列，不能對到別的譜表的點字列）。
    // abcjs-v 是這行譜裡的聲部編號（同一譜表的第二聲部 & 也各算一個），換算成譜表
    const staffOf = (vis && vis.lines ? vis.lines : []).map((line) => {
      const m = [];
      (line.staff || []).forEach((st, k) => (st.voices || []).forEach((_, j) => m.push({ st: k, order: j })));
      return m;
    });
    const lineOf = (el) => {
      const c = el.getAttribute('class') || '';
      const l = (/abcjs-l(\d+)/.exec(c) || [])[1];
      const v = (/abcjs-v(\d+)/.exec(c) || [])[1];
      const st = staffOf[l] && v != null ? staffOf[l][v] : undefined;
      return l + '|' + (st ? st.st : v);
    };
    // 同一譜表的第幾個聲部（第二聲部 & 的點字與名稱排在第一聲部下面，不疊在一起）
    const orderOf = (el) => {
      const c = el.getAttribute('class') || '';
      const st = (staffOf[(/abcjs-l(\d+)/.exec(c) || [])[1]] || [])[(/abcjs-v(\d+)/.exec(c) || [])[1]];
      return st ? st.order : 0;
    };
    const brlNodes = []; // 要換字型的點字（tspan 或 text）
    // 各行的點字列高度與名稱列的間距
    const rows = new Map();
    let gap = 0;
    for (const t of svg.querySelectorAll('text.abcjs-lyric')) {
      const size = num(t, 'font-size') || 16;
      let y = num(t, 'y');
      const spans = [...t.querySelectorAll('tspan')];
      spans.forEach((sp, k) => {
        if (k > 0) {
          const dy = sp.getAttribute('dy') || '0';
          y += parseFloat(dy) * (/em$/.test(dy) ? size : 1);
        }
        // 點字前後排版用的空白（abc-write 補的 ~）去掉
        if (/^\s+[⠀-⠿]+\s+$/.test(sp.textContent)) sp.textContent = sp.textContent.trim();
        if (!BRL_RE.test(sp.textContent)) return;
        brlNodes.push(sp);
        const l = lineOf(t);
        if (!rows.has(l)) rows.set(l, new Set());
        rows.get(l).add(Math.round(y * 100) / 100);
        if (!gap && spans[k + 1]) {
          const dy = spans[k + 1].getAttribute('dy') || '0';
          gap = parseFloat(dy) * (/em$/.test(dy) ? size : 1);
        }
      });
    }
    gap = gap || 20;
    const nearestRow = (el) => {
      const ys = [...(rows.get(lineOf(el)) || [])];
      if (!ys.length) return null;
      const y = num(el, 'y');
      return ys.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
    };
    const anns = [...svg.querySelectorAll('text.abcjs-annotation')];
    const brlAnn = anns.filter((t) => BRL_RE.test(t.textContent));
    const nameAnn = anns.filter((t) => t.textContent[0] === '​');
    // 先記下原本的位置（同一個音的點字與名稱 x 相同），再移動
    const pos = new Map(anns.map((t) => [t, { x: num(t, 'x'), y: num(t, 'y') }]));
    const setY = (t, y) => {
      t.setAttribute('y', y);
      t.querySelectorAll('tspan').forEach((sp) => sp.hasAttribute('y') && sp.setAttribute('y', y));
    };
    for (const t of brlAnn) {
      const y = nearestRow(t);
      if (y != null) setY(t, y + orderOf(t) * 2 * gap);
    }
    const alone = [];
    for (const t of nameAnn) {
      const sp = t.querySelector('tspan') || t;
      sp.textContent = sp.textContent.replace(/^​/, '');
      // 同一個音：x 相同、在同一個聲部（鋼琴的上下兩行 x 可能相同）
      const voiceOf = (el) => (/abcjs-v(\d+)/.exec(el.getAttribute('class') || '') || [])[1];
      const pair = brlAnn.find((b) => Math.abs(pos.get(b).x - pos.get(t).x) < 0.5 && voiceOf(b) === voiceOf(t));
      const y = pair ? num(pair, 'y') : nearestRow(t);
      if (y != null) setY(t, y + gap);
      else alone.push(t);
    }
    // 沒有點字可對的名稱（多小節休止只有第一小節有點字）：和同一譜表其他名稱同高
    for (const t of alone) {
      const other = nameAnn.find((o) => !alone.includes(o) && lineOf(o) === lineOf(t) && orderOf(o) === orderOf(t));
      if (other) setY(t, num(other, 'y'));
    }
    // 註解文字從音符左邊開始寫（text-anchor: start）；改成和歌詞一樣置中在音符下
    for (const t of brlAnn.concat(nameAnn)) {
      const x = pos.get(t).x + 4;
      t.setAttribute('x', x);
      t.setAttribute('text-anchor', 'middle');
      t.querySelectorAll('tspan').forEach((sp) => sp.hasAttribute('x') && sp.setAttribute('x', x));
    }
    if (state.simFont) useSimFont(svg, brlNodes, brlAnn);
    // 音符很密（例如每個音都有奏法記號）時，點字比音符間距寬，會和隔壁的點字連成一串、數不出幾方：
    // 同一列裡依和左右點字的距離縮小，中間至少留半方
    const items = brlNodes.concat(brlAnn).map((node) => {
      const b = node.getBBox();
      return { node, row: lineOf(node.tagName === 'tspan' ? node.parentNode : node) + '|' + Math.round(b.y), cx: b.x + b.width / 2, w: b.width };
    });
    const byRow = new Map();
    for (const it of items) {
      if (!byRow.has(it.row)) byRow.set(it.row, []);
      byRow.get(it.row).push(it);
    }
    for (const row of byRow.values()) {
      row.sort((a, b) => a.cx - b.cx);
      row.forEach((it, k) => {
        const leaf = it.node.querySelector('tspan') || it.node;
        const cell = it.w / Math.max(1, [...leaf.textContent].length);
        const d = Math.min(k > 0 ? it.cx - row[k - 1].cx : Infinity, k + 1 < row.length ? row[k + 1].cx - it.cx : Infinity);
        const room = d - cell / 2;
        if (!(room < it.w) || room <= 0) return;
        const size = parseFloat(getComputedStyle(leaf).fontSize) || 16;
        leaf.style.fontSize = Math.max(size * 0.6, (size * room) / it.w).toFixed(1) + 'px';
      });
    }
  }

  /** 點字對照的點字改成 ASCII + SimBraille 字型（和點字區的「ASCII + 點字字型」一樣），字太寬就縮小。 */
  function useSimFont(svg, brlNodes, brlAnn) {
    const num = (el, a) => parseFloat(el.getAttribute(a)) || 0;
    // 和弦名稱下面那行點字也換字型
    const brlChord = [...svg.querySelectorAll('text.abcjs-chord')].filter((t) => BRL_RE.test(t.textContent));
    for (const node of brlNodes.concat(brlAnn, brlChord)) {
      const host = node.tagName === 'tspan' ? node.parentNode : node;
      const base = (num(host, 'font-size') || 16) * 1.25;
      const w0 = node.getComputedTextLength();
      // text 底下可能還有 tspan：只換文字所在的那一層
      const leaf = node.querySelector('tspan') || node;
      leaf.textContent = B.toBrf(leaf.textContent);
      leaf.style.fontFamily = 'SimBraille';
      leaf.style.fontSize = base + 'px';
      const w1 = leaf.getComputedTextLength();
      if (w0 && w1 > w0 * 1.15) leaf.style.fontSize = Math.max(base * 0.6, (base * w0 * 1.15) / w1).toFixed(1) + 'px';
      leaf.classList.add('annot-brl');
    }
  }

  function overlap(a, s, e) {
    if (!a) return 0;
    return Math.min(a[1], e) - Math.max(a[0], s);
  }
  function findByAbc(s, e) {
    let best = null;
    let bo = 0;
    for (const inf of state.infos) {
      const o = overlap(inf.abc, s, e);
      if (o > bo) {
        bo = o;
        best = inf;
      }
    }
    return best;
  }
  /**
   * 游標位置 → 事件。點字的音常常緊接著寫（⠹⠱），游標同時在前一個音的結尾和下一個音的開頭：
   * 移動游標時（預設）對到後面的音，和游標在空白後、小節第一個音前面的情況一致；
   * afterTyping 時對到游標前面的音（剛打完的音）。都沒有就用前面最近的音（例如游標在小節線後的空白）。
   */
  function findByPos(which, pos, afterTyping) {
    let before = null;
    let inside = null;
    for (const inf of state.infos) {
      const r = inf[which];
      if (!r) continue;
      if (afterTyping ? pos > r[0] && pos <= r[1] : pos >= r[0] && pos < r[1]) return inf;
      if (pos === r[1] || (pos === r[0] && afterTyping)) inside = inside || inf;
      if (r[1] <= pos && (!before || before[which][1] < r[1])) before = inf;
    }
    return inside || before;
  }

  function onScoreClick(abcelem) {
    if (!abcelem || abcelem.startChar == null) return;
    const inf = findByAbc(paperMap(abcelem.startChar), paperMap(abcelem.endChar));
    if (inf) select(inf, 'score');
  }

  function setScoreClass(cls, ranges) {
    document.querySelectorAll('#paper .' + cls).forEach((el) => el.classList.remove(cls));
    for (const n of state.noteEls) {
      if (ranges.some((r) => r && overlap(r, n.start, n.end) > 0)) n.els.forEach((el) => el && el.classList && el.classList.add(cls));
    }
  }

  function select(inf, from) {
    state.current = inf;
    setScoreClass('hl', [inf.abc]);
    if (inf.abc) abcEd.setMarks([{ start: inf.abc[0], end: inf.abc[1] }]);
    else abcEd.setMarks([]);
    if (inf.brl) brlEd.setMarks([{ start: inf.brl[0], end: inf.brl[1] }]);
    else brlEd.setMarks([]);
    if (from !== 'abc' && inf.abc) abcEd.reveal(inf.abc[0]);
    if (from !== 'brl' && inf.brl) brlEd.reveal(inf.brl[0]);
    if (state.dual) state.dual.highlight(inf.id, from !== 'dual');
    const desc = describe(inf);
    let cells = '';
    if (inf.brl) {
      const s = B.toBrf(brlTA.value.slice(inf.brl[0], inf.brl[1]));
      cells = '　點字：' + B.toUnicode(s) + '（' + s.split('').map((c) => (c === ' ' ? '空方' : B.dotsOf(c))).join('・') + '）';
    }
    $('cell-info').textContent = desc + cells;
    // 報讀軟體：只念點位，不念點字字元（報讀軟體會把它轉譯成文字，變成亂碼）
    if (from === 'abc' || from === 'brl') announce(desc + (inf.brl ? '，點字 ' + dotsText(inf.brl) : ''));
    if ($('auto-speak').checked && from !== 'play') speak(desc);
  }
  function dotsText(r) {
    const s = B.toBrf(brlTA.value.slice(r[0], r[1]));
    return s.split('').map((c) => (c === ' ' ? '空方' : B.dotsOf(c))).join('、');
  }
  // 游標停下後才送出（報讀軟體先開始念游標上的字元，再被這段蓋過）；內容相同時先清空，才會再念一次
  let announceTimer = null;
  function announce(text) {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      const el = $('sr-caret');
      el.textContent = '';
      setTimeout(() => (el.textContent = text), 30);
    }, 150);
  }

  function describe(inf) {
    return MB.describe.describeEvent(inf.ev, { number: inf.number, hand: inf.hand }, { solfege: $('solfege').checked });
  }

  let lastCaret = '';
  function onCaret(which) {
    if (state.followingPlay) return; // 播放時程式移動的游標
    const ta = which === 'abc' ? abcTA : brlTA;
    // 游標沒動（例如放開 Alt+Enter、Ctrl+Enter）就不再報：報讀的訊息會蓋掉點字顯示器上正在摸讀的那一行
    const pos = which + ':' + ta.selectionStart + ':' + ta.selectionEnd + ':' + ta.value.length;
    if (pos === lastCaret) return;
    lastCaret = pos;
    const inf = findByPos(which, ta.selectionStart);
    if (inf && inf !== state.current) {
      select(inf, which);
      // 移動游標時播放音符（輸入造成的移動除外，輸入時另外處理）
      if ($('echo-caret').checked && Date.now() - lastInput > 600) echoNote(inf.ev);
    } else if (inf && which === 'brl' && Date.now() - lastInput > 600) {
      // 點字區在同一個音的各方之間移動（例如音層記號、音符）：報出游標所在那一方的點位
      const c = B.toBrf(ta.value.charAt(ta.selectionStart) || ' ');
      if (c.trim()) announce('點 ' + B.dotsOf(c)); // 空方不另外報：報讀軟體已經念「空格」
    }
    if (which === 'brl' && !inf) {
      const c = B.toBrf(ta.value.charAt(ta.selectionStart) || ' ');
      $('cell-info').textContent = c.trim() ? '點 ' + B.dotsOf(c) : '';
      // 不是音符的點字（小節線、手號等）：也報出點位，和音符一致
      if (c.trim()) announce('點 ' + B.dotsOf(c));
    }
  }

  // ---------- 訊息 ----------
  /** 譜例方框的文字說明（exam-marks.js）。 */
  /** 方框說明跟著顯示的範圍：點字選總譜／全部聲部，或五線譜勾「顯示全部聲部」時列出所有聲部的方框。 */
  function marksScore() {
    const all = state.abcEnsemble && ($('brl-scope').value !== 'part' || $('paper-all').checked);
    return all ? MB.ensembleScore({ score: state.score, ensemble: state.abcEnsemble }) : state.score;
  }
  function renderMarks(score) {
    const list = MB.examMarks ? MB.examMarks.describe(score) : [];
    $('marks-pane').hidden = !list.length;
    const ul = $('marks');
    ul.innerHTML = '';
    for (const m of list) {
      const li = document.createElement('li');
      li.textContent = m.text;
      ul.appendChild(li);
    }
  }

  /**
   * 訊息要跳到哪裡：有字元位置的（ABC、點字看不懂的地方）選那個字；
   * 只知道第幾小節的（拍數不符等）選正在編輯的那一區的整個小節。對不到回傳 null。
   */
  function messageTarget(w) {
    if (typeof w.pos === 'number') return { which: w.where === 'abc' ? 'abc' : 'brl', range: [w.pos, w.pos + 1] };
    if (w.measure == null || !state.score) return null;
    const which = state.lastSource === 'brl' ? 'brl' : 'abc';
    const part = state.score.parts.concat(state.abcEnsemble || []).find((p) => p.id === w.part) || state.score.parts[0];
    const m = part.measures[w.measure];
    if (!m) return null;
    const at = [].concat(...m.voices).map((ev) => ev.src && ev.src[which]).filter(Boolean);
    return at.length ? { which, range: [Math.min(...at.map((r) => r[0])), Math.max(...at.map((r) => r[1]))] } : null;
  }
  function showMessages(ws) {
    const ul = $('messages');
    // 內容沒變就不重畫，避免每打一個字報讀軟體就重念一次訊息
    const key = JSON.stringify(ws.map((w) => [w.where, w.msg, w.pos, w.measure, w.part]));
    if (ul.dataset.key === key) return;
    ul.dataset.key = key;
    ul.innerHTML = '';
    if (!ws.length) {
      const li = document.createElement('li');
      li.className = 'ok';
      li.textContent = '轉換完成，沒有問題。';
      ul.appendChild(li);
      return;
    }
    for (const w of ws) {
      const li = document.createElement('li');
      li.className = 'warn';
      const text = ({ abc: '［ABC］', brl: '［點字］', xml: '［MusicXML］' }[w.where] || '') + w.msg;
      if (messageTarget(w)) {
        // 整句都可以按；位置在按的時候才算（訊息沒變時清單不重畫，但前面的內容可能已經改過）
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'jump';
        const go = document.createElement('span');
        go.textContent = '跳到該處';
        btn.append(text + ' ', go);
        btn.addEventListener('click', () => {
          const t = messageTarget(w);
          if (!t) return;
          const ta = t.which === 'abc' ? abcTA : brlTA;
          ta.focus();
          ta.setSelectionRange(t.range[0], t.range[1]);
          (t.which === 'abc' ? abcEd : brlEd).reveal(t.range[0]);
        });
        li.appendChild(btn);
      } else li.textContent = text;
      ul.appendChild(li);
    }
  }

  // ---------- 播放 ----------
  const SOUNDFONT_URL = MB.sound.SOUNDFONT_URL; // 網址寫在 sound.js（學生練習頁共用）
  let synth = null;
  let timing = null;
  let audioCtx = null;
  // 準備好的播放器（整首的聲音已經算好）：樂譜和速度沒變時直接再用，不用每次重新準備；慢的電腦每次重新準備要好幾秒
  let primed = null; // {vis, warp, synth}
  let soundLoaded = false; // 這個頁面已經下載過音色（之後只需要準備，不用再下載）
  function playerStatus(t) {
    $('player-status').textContent = t || '';
  }
  /**
   * 依演奏順序展開的 ABC（反覆、房號、D.C.、D.S.、Fine、Coda 都照實際順序展開），
   * 以隱藏的五線譜產生播放資料；map 記錄每個音在展開 ABC 中的位置與原本的事件 id。
   */
  function performance() {
    if (!state.score) return null;
    // 「顯示全部聲部」時播放整份樂譜（游標跟隨只對得到轉點字的聲部）
    const src = ($('paper-all').checked && ensembleScore()) || state.score;
    if (state.perf && state.perf.score === src) return state.perf;
    const out = MB.toAbc(MB.model.performanceScore(src));
    let holder = document.getElementById('perf-paper');
    if (!holder) {
      holder = document.createElement('div');
      holder.id = 'perf-paper';
      holder.setAttribute('aria-hidden', 'true');
      holder.style.cssText = 'position:absolute;left:-20000px;top:0;width:1000px;visibility:hidden';
      document.body.appendChild(holder);
    }
    const vis = ABCJS.renderAbc(holder, out.abc, {})[0];
    state.perf = { score: src, abc: out.abc, map: out.map, visual: vis };
    return state.perf;
  }

  /**
   * 「顯示全部聲部」用的整份樂譜：轉點字的聲部（state.score，事件 id 相同才能對回編輯區）加上 ABC 裡其餘的聲部；
   * 沒有其他聲部時為 null。不轉點字的聲部標 noAnnot（點字對照另外轉）。
   */
  function ensembleScore() {
    const sc = state.score;
    if (!sc || !state.abcEnsemble) return null;
    if (state.ens && state.ens.score === sc) return state.ens.value;
    const parts = state.abcEnsemble.map((p) => (sc.parts.includes(p) ? p : Object.assign({}, p, { noAnnot: true })));
    const value = Object.assign({}, sc, { keyboard: false, ensemble: true, parts });
    state.ens = { score: sc, value };
    return value;
  }
  /** 展開 ABC 的字元位置 → 原本的事件。 */
  function infoFromPerf(start, end) {
    const perf = state.perf;
    if (!perf) return null;
    let best = null;
    let bo = 0;
    for (const m of perf.map) {
      const o = Math.min(m.end, end) - Math.max(m.start, start);
      if (o > bo) {
        bo = o;
        best = m.id;
      }
    }
    return best ? state.infos.find((x) => x.id === best) : null;
  }

  /** 準備合成器（同一份樂譜、同一速度時沿用上次的）。回傳 {vis, warp}。 */
  async function prepareSynth() {
    const warp = +$('speed').value / 100;
    const perf = performance();
    const vis = perf ? perf.visual : state.visual;
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    await audioCtx.resume();
    if (primed && primed.vis === vis && primed.warp === warp) synth = primed.synth;
    else {
      primed = null;
      playerStatus(soundLoaded ? '準備播放…' : '載入音色中…');
      const s = new ABCJS.synth.CreateSynth();
      await s.init({
        audioContext: audioCtx,
        visualObj: vis,
        millisecondsPerMeasure: vis.millisecondsPerMeasure() / warp,
        // 鋼琴音色固定用 jsDelivr 上指定版本的檔案（內容與 abcjs 預設的 paulrosen.github.io 相同），
        // 視障輔助工具集桌面版會把這個網址改給內附的檔案，離線也能播放
        options: { program: 0, soundFontUrl: SOUNDFONT_URL },
      });
      await s.prime();
      soundLoaded = true;
      primed = { vis, warp, synth: s };
      synth = s;
    }
    return { vis, warp };
  }
  /** 播放時間表裡的一個時間點 → 原本的事件（可能有好幾個聲部）。 */
  function timingInfos(ev) {
    const ends = ev.endCharArray || [];
    return (ev.startCharArray || []).map((s, k) => infoFromPerf(s, ends[k])).filter(Boolean);
  }
  /** from：從這個事件開始播放（沒有就從頭）。 */
  async function play(from) {
    if (!window.ABCJS || !state.visual) return playerStatus('沒有可播放的樂譜。');
    if (!ABCJS.synth.supportsAudio()) return playerStatus('這個瀏覽器不支援音訊播放。');
    stopPlay();
    const token = ++measureToken;
    try {
      const { vis, warp } = await prepareSynth();
      if (token !== measureToken) return;
      const t = (timing = new ABCJS.TimingCallbacks(vis, {
        qpm: vis.getBpm() * warp,
        eventCallback: onPlayEvent,
      }));
      // 從游標處播放：找出該音在演奏順序（反覆展開後）第一次出現的時間點
      let startSec = 0;
      if (from && from.id) {
        const t = (timing.noteTimings || []).find((ev) =>
          (ev.startCharArray || []).some((s, k) => {
            const inf = infoFromPerf(s, (ev.endCharArray || [])[k]);
            return inf && inf.id === from.id;
          })
        );
        if (t) startSec = t.milliseconds / 1000;
      }
      // 游標要跟著播放的編輯區：目前在哪個編輯區就用哪個，否則用最後使用的編輯區
      const act = document.activeElement;
      state.playEditor = act === abcTA ? 'abc' : act === brlTA ? 'brl' : state.lastEditor || null;
      // 勾了預備拍：先打一小節的拍子再開始
      const wait = $('count-in').checked ? countIn(vis, warp, startSec && from ? from.mi : 0) : 0;
      const s = synth;
      measureTimers.push(
        setTimeout(() => {
          if (synth !== s || timing !== t) return;
          if (startSec) synth.seek(startSec, 'seconds');
          synth.start();
          if (startSec) timing.start(startSec, 'seconds');
          else timing.start();
        }, wait)
      );
      playerStatus(startSec && from.number != null ? '從第 ' + from.number + ' 小節播放中' : '播放中');
      $('btn-play').textContent = '▶ 重新播放';
    } catch (e) {
      console.error(e);
      playerStatus('無法播放：' + (e && e.message ? e.message : '載入音色失敗（需要網路連線）'));
    }
  }
  /**
   * 播游標所在的這一小節（摸讀跟著唱）：先打一小節的預備拍，再播這一小節（所有聲部），到小節線就停。
   * 游標不動、不念，點字顯示器停在原處；再按一次重播。小節在反覆裡出現好幾次時播第一次。
   */
  let measureTimers = [];
  const clicks = [];
  let measureToken = 0; // 連按時只留最後一次（前一次可能還在等音色載入）
  function playMeasure(from) {
    if (!from || from.mi == null) return playerStatus('請先把游標移到要播放的小節。');
    return playIds(new Set(state.infos.filter((i) => i.mi === from.mi).map((i) => i.id)), '這一小節沒有聲音。');
  }
  /** 播游標所在的這一行（點字區就是點字的這一行，ABC 區就是 ABC 的這一行），其他同「播這一小節」。 */
  function playLine() {
    const act = document.activeElement;
    const which = act === abcTA ? 'abc' : act === brlTA ? 'brl' : state.lastEditor;
    if (!which) return playerStatus('請先把游標移到點字或 ABC 編輯區。');
    const ta = which === 'abc' ? abcTA : brlTA;
    const v = ta.value;
    const c = ta.selectionStart;
    const ls = v.lastIndexOf('\n', c - 1) + 1;
    let le = v.indexOf('\n', c);
    if (le < 0) le = v.length;
    const ids = new Set(state.infos.filter((i) => i[which] && i[which][0] >= ls && i[which][0] < le).map((i) => i.id));
    if (!ids.size) return playerStatus('這一行沒有音符。');
    return playIds(ids, '這一行沒有聲音。');
  }
  /** 播放這些事件（連續的一段）：預備拍 → 從第一個播到不屬於它們的下一個音為止。 */
  async function playIds(ids, emptyMsg) {
    if (!window.ABCJS || !state.visual) return playerStatus('沒有可播放的樂譜。');
    if (!ABCJS.synth.supportsAudio()) return playerStatus('這個瀏覽器不支援音訊播放。');
    stopPlay();
    const token = ++measureToken;
    try {
      const { vis, warp } = await prepareSynth();
      if (token !== measureToken) return;
      const t = new ABCJS.TimingCallbacks(vis, { qpm: vis.getBpm() * warp, eventCallback: onPlayEvent });
      const list = t.noteTimings || [];
      const inMeasure = (ev) => timingInfos(ev).some((i) => ids.has(i.id));
      const a = list.findIndex(inMeasure);
      if (a < 0) {
        stopPlay();
        return playerStatus(emptyMsg);
      }
      const b = list.findIndex((ev, k) => k > a && timingInfos(ev).length && !inMeasure(ev));
      const startSec = list[a].milliseconds / 1000;
      const lenMs = b > 0 ? list[b].milliseconds - list[a].milliseconds : null;
      timing = t;
      state.measurePlay = ids;
      state.playEditor = null;
      const firstInfo = timingInfos(list[a]).find((i) => ids.has(i.id));
      const wait = $('count-in').checked ? countIn(vis, warp, firstInfo ? firstInfo.mi : 0) : 0;
      const s = synth;
      measureTimers.push(
        setTimeout(() => {
          if (synth !== s || timing !== t) return;
          if (startSec) synth.seek(startSec, 'seconds');
          synth.start();
          if (startSec) timing.start(startSec, 'seconds');
          else timing.start();
          if (lenMs != null) measureTimers.push(setTimeout(() => stopPlay(), lenMs));
        }, wait)
      );
      $('btn-play').textContent = '▶ 重新播放';
    } catch (e) {
      console.error(e);
      playerStatus('無法播放：' + (e && e.message ? e.message : '載入音色失敗（需要網路連線）'));
    }
  }
  /**
   * 預備拍：開始的那一小節的拍號打一小節（拍數算法在 sound.js，跟學生練習頁一樣）。回傳毫秒數。
   * 速度照 abcjs 實際播放的速度：第一小節的毫秒數 ÷ 第一個拍號的 tick 數。
   */
  function countIn(vis, warp, mi) {
    const M = MB.model;
    const part = state.score && state.score.parts[0];
    const first = (part && M.meterAt(part, 0)) || { num: 4, den: 4 };
    const meter = (part && M.meterAt(part, Math.max(0, mi || 0))) || first;
    const secPerTick = vis.millisecondsPerMeasure() / warp / 1000 / M.meterTicks(first);
    const sec = MB.sound.countIn(audioCtx, audioCtx.currentTime + 0.05, meter, secPerTick, (o) => {
      clicks.push(o);
      o.onended = () => clicks.splice(clicks.indexOf(o), 1);
    });
    return 50 + sec * 1000;
  }
  function onPlayEvent(ev) {
    const measure = state.measurePlay;
    // 已經停止（播這一小節到小節線停下後，abcjs 可能還會送下一個音或結束）就不理它
    if (!timing) return 'continue';
    if (!ev) {
      stopPlay();
      if (measure == null) playerStatus('播放結束');
      return 'continue';
    }
    const starts = ev.startCharArray || [];
    const ends = ev.endCharArray || [];
    const hits = [];
    starts.forEach((s, k) => {
      const inf = infoFromPerf(s, ends[k]);
      if (inf) hits.push(inf);
    });
    // 播這一小節／這一行：到了範圍外的下一個音就停（計時器之外的保險）
    if (measure != null && hits.length && !hits.some((h) => measure.has(h.id))) {
      stopPlay();
      return 'continue';
    }
    // 在原本的五線譜上標示（播放用的是展開後的隱藏樂譜）；用事件 id 對應，不轉點字的聲部也一起標示
    const ids = new Set();
    const perf = state.perf;
    if (perf)
      starts.forEach((s, k) => {
        for (const m of perf.map) if (m.id && Math.min(m.end, ends[k]) - Math.max(m.start, s) > 0) ids.add(m.id);
      });
    document.querySelectorAll('#paper .playing').forEach((el) => el.classList.remove('playing'));
    for (const n of state.noteEls) if (n.id && ids.has(n.id)) n.els.forEach((el) => el && el.classList && el.classList.add('playing'));
    brlEd.setMarks(hits.filter((h) => h.brl).map((h) => ({ start: h.brl[0], end: h.brl[1], cls: 'play' })));
    abcEd.setMarks(hits.filter((h) => h.abc).map((h) => ({ start: h.abc[0], end: h.abc[1], cls: 'play' })));
    if (hits[0] && hits[0].brl && measure == null) brlEd.reveal(hits[0].brl[0]);
    if (state.dual) state.dual.playing(hits[0] && hits[0].id);
    // 游標跟著播放：開始播放時所在的編輯區，游標移到正在播放的音（停止後從這裡按 Ctrl+Enter 可以接著播）
    const ed = state.playEditor;
    if (ed && hits[0] && hits[0][ed]) {
      const ta = ed === 'abc' ? abcTA : brlTA;
      state.followingPlay = true;
      ta.setSelectionRange(hits[0][ed][0], hits[0][ed][0]);
      if (ed === 'abc') abcEd.reveal(hits[0].abc[0]);
      setTimeout(() => (state.followingPlay = false), 0);
    }
    return undefined;
  }
  function stopPlay() {
    measureToken++;
    measureTimers.forEach(clearTimeout);
    measureTimers = [];
    state.measurePlay = null;
    for (const o of clicks.slice()) {
      try {
        o.stop();
      } catch (e) {
        /* 已停止 */
      }
    }
    if (synth) {
      try {
        synth.stop();
      } catch (e) {
        /* 已停止 */
      }
    }
    if (timing) timing.stop();
    synth = null;
    timing = null;
    document.querySelectorAll('#paper .playing').forEach((el) => el.classList.remove('playing'));
    if (state.dual) state.dual.playing(null);
    $('btn-play').textContent = '▶ 播放';
  }

  // ---------- 單音播放：輸入或移動游標時聽到該音 ----------
  let lastEcho = ''; // 上一次播放的音（輸入時，同一個音不重複播放，例如在音符後面打空白）
  let lastInput = 0; // 最後一次輸入的時間（輸入造成的游標移動不另外播放）
  /**
   * 每個事件在小節中的起點（tick）與所在的小節（各聲部、鋼琴兩手），用來找「同一時間所有聲部」正在發聲的音。
   * 依樂譜快取。
   */
  let timeIndex = null;
  function eventTimes() {
    if (timeIndex && timeIndex.score === state.score) return timeIndex;
    const M = MB.model;
    const at = new Map();
    const byMeasure = [];
    for (const part of state.score.parts)
      part.measures.forEach((m, mi) => {
        const list = (byMeasure[mi] = byMeasure[mi] || []);
        for (const voice of m.voices) {
          let t = 0;
          for (const ev of voice) {
            const len = M.eventTicks(ev);
            const rec = { ev, mi, start: t, end: t + len };
            at.set(ev.id, rec);
            list.push(rec);
            t += len;
          }
        }
      });
    timeIndex = { score: state.score, at, byMeasure };
    return timeIndex;
  }
  /** 要播放的音：游標所在聲部只有這個事件；所有聲部時加上同一小節、在這個音開始時正在發聲的其他音。 */
  function soundingNotes(ev) {
    if ($('echo-scope').value !== 'all' || !state.score) return ev.kind === 'note' ? ev.notes : [];
    const idx = eventTimes();
    const me = idx.at.get(ev.id);
    if (!me) return ev.kind === 'note' ? ev.notes : [];
    const notes = [];
    for (const r of idx.byMeasure[me.mi] || [])
      if (r.ev.kind === 'note' && r.start <= me.start && me.start < r.end) notes.push(...r.ev.notes);
    return notes;
  }
  async function echoNote(ev) {
    if (!ev || !window.ABCJS || !ABCJS.synth.supportsAudio()) return;
    const notes = soundingNotes(ev);
    if (!notes.length) return; // 休止符（所有聲部時，其他聲部也沒有聲音）
    if (synth) return; // 正在播放整首時不打斷
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      await audioCtx.resume();
      window.abcjsAudioContext = audioCtx;
      const M = MB.model;
      // 每分鐘幾個四分音符 → 全音符的毫秒數（playEvent 的時值以全音符為單位）
      const t = state.score && state.score.tempo;
      const qpm = t ? (t.bpm * M.valueTicks(t.value, t.dots)) / (M.TPW / 4) : 100;
      const msWhole = (4 * 60000) / qpm / (+$('speed').value / 100);
      // 長音最多播 1.5 秒
      const dur = Math.min(M.valueTicks(ev.value, ev.dots) / M.TPW, 1500 / msWhole);
      const pitches = notes.map((n) => ({ pitch: M.midiOf(n), volume: 90, instrument: 0, duration: dur }));
      await ABCJS.synth.playEvent(pitches, [], msWhole, SOUNDFONT_URL);
    } catch (e) {
      console.error(e);
      playerStatus('無法播放音符：' + (e && e.message ? e.message : '載入音色失敗（需要網路連線）'));
    }
  }
  /** 轉換完成後：輸入時播放音符（游標所在或剛輸入的音）。 */
  function echoAfterInput() {
    const which = state.echoFrom;
    state.echoFrom = null;
    if (!which || !$('echo-input').checked) return;
    const ta = which === 'abc' ? abcTA : brlTA;
    const inf = findByPos(which, ta.selectionStart, true);
    if (!inf || !inf[which] || (inf.ev.kind !== 'note' && $('echo-scope').value !== 'all')) return;
    const sig = which + inf[which][0] + ':' + inf.ev.kind + (inf.ev.notes || []).map((n) => MB.model.midiOf(n)).join(',') + ':' + inf.ev.value + '.' + (inf.ev.dots || 0);
    if (sig === lastEcho) return;
    lastEcho = sig;
    echoNote(inf.ev);
  }
  /** 游標所在的音（ABC 或點字編輯區），沒有就用目前標示的音。 */
  function cursorInfo() {
    const a = document.activeElement;
    if (a === abcTA) return findByPos('abc', abcTA.selectionStart);
    if (a === brlTA) return findByPos('brl', brlTA.selectionStart);
    return state.current;
  }
  // Esc：停止播放（只在播放中攔截，平常 Esc 仍交給報讀軟體與其他元件）
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !synth || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    stopPlay();
    playerStatus('已停止');
  });
  // Ctrl+Enter：從游標處播放；播放中再按一次停止
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (synth) {
      stopPlay();
      playerStatus('已停止');
    } else play(cursorInfo());
  });

  // Alt+Enter：播游標所在的這一小節；Alt+Shift+Enter：播這一行（先打預備拍；游標不動、不念，給摸讀跟著唱）；再按一次重播
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.shiftKey) playLine();
    else playMeasure(cursorInfo());
  });

  // ---------- 語音 ----------
  function speak(text) {
    if (!('speechSynthesis' in window)) return playerStatus('這個瀏覽器不支援語音朗讀。');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW';
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => /zh[-_]TW/i.test(x.lang)) || voices.find((x) => /^zh/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }

  // ---------- 六點輸入 ----------
  const KEYS = { f: 1, d: 2, s: 3, j: 4, k: 5, l: 6 };
  let chord = 0;
  const down = new Set();
  function insertText(ta, text) {
    if (ta.readOnly) return; // 點字區顯示全部聲部時唯讀
    ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  brlTA.addEventListener('keydown', (e) => {
    if (!$('six-key').checked || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = (e.key || '').toLowerCase();
    if (e.key === 'Process') {
      $('cell-info').textContent = '六點輸入需要英文輸入法，請先切換輸入法。';
      announce('六點輸入需要英文輸入法，請先切換輸入法。');
      return;
    }
    if (e.key === ' ' && brlMode() === 'unicode') {
      e.preventDefault();
      insertText(brlTA, '⠀');
      return;
    }
    if (KEYS[k]) {
      e.preventDefault();
      if (e.repeat) return;
      down.add(k);
      chord |= 1 << (KEYS[k] - 1);
    }
  });
  brlTA.addEventListener('keyup', (e) => {
    if (!$('six-key').checked) return;
    const k = (e.key || '').toLowerCase();
    if (!KEYS[k]) return;
    e.preventDefault();
    down.delete(k);
    if (down.size === 0 && chord) {
      const ch = String.fromCodePoint(0x2800 + chord);
      insertText(brlTA, showBrf(B.toBrf(ch)));
      chord = 0;
    }
  });

  // ---------- 檔案 ----------
  function baseName() {
    return (state.title || 'music').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'music';
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }
  $('btn-save-abc').addEventListener('click', () => download(new Blob([abcTA.value], { type: 'text/plain;charset=utf-8' }), baseName() + '.abc'));
  $('btn-save-brf').addEventListener('click', () => {
    const brf = caseBrf(B.toBrf(brlTA.value)).split('\n').join('\r\n') + '\r\n';
    download(new Blob([brf], { type: 'text/plain' }), baseName() + '.brf');
  });
  $('btn-save-midi').addEventListener('click', () => {
    if (!window.ABCJS) return playerStatus('需要網路連線載入 abcjs 才能匯出 MIDI。');
    try {
      // 依演奏順序展開（反覆、D.C.、D.S. 等）後再匯出
      const perf = performance();
      const midi = ABCJS.synth.getMidiFile(perf ? perf.abc : abcTA.value, { midiOutputType: 'binary' });
      const data = Array.isArray(midi) ? midi[0] : midi;
      download(new Blob([data], { type: 'audio/midi' }), baseName() + '.mid');
    } catch (e) {
      console.error(e);
      playerStatus('MIDI 匯出失敗：' + e.message);
    }
  });
  $('btn-save-xml').addEventListener('click', () => {
    if (!state.score) return playerStatus('沒有可匯出的樂譜。');
    const score = Object.assign({}, state.score, { title: state.title || state.score.title });
    const xml = MB.toMusicXML(score);
    download(new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }), baseName() + '.musicxml');
  });

  /** 取得可獨立使用的五線譜 SVG 文字。 */
  // 點字對照用的 SimBraille 字型：匯出的 SVG／PNG 要把字型嵌進去，在別台電腦打開才會顯示成點字
  let simFontData = null;
  function simFontUrl() {
    if (!simFontData)
      simFontData = fetch('../SIMBRL.TTF')
        .then((r) => (r.ok ? r.blob() : Promise.reject()))
        .then((b) => new Promise((ok) => {
          const fr = new FileReader();
          fr.onload = () => ok(fr.result);
          fr.readAsDataURL(b);
        }))
        .catch(() => null);
    return simFontData;
  }
  async function scoreSvgText() {
    const svg = document.querySelector('#paper svg');
    if (!svg) return null;
    const font = svg.querySelector('.annot-brl') ? await simFontUrl() : null;
    const c = svg.cloneNode(true);
    c.querySelectorAll('.hl, .playing').forEach((el) => el.classList.remove('hl', 'playing'));
    const vb = (c.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    const r = svg.getBoundingClientRect();
    const w = vb.length === 4 && vb[2] ? vb[2] : r.width;
    const h = vb.length === 4 && vb[3] ? vb[3] : r.height;
    if (!c.getAttribute('viewBox')) c.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    c.setAttribute('width', Math.round(w));
    c.setAttribute('height', Math.round(h));
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    c.setAttribute('style', 'color:#000;background:#fff');
    c.removeAttribute('class');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', vb.length === 4 ? vb[0] : 0);
    bg.setAttribute('y', vb.length === 4 ? vb[1] : 0);
    bg.setAttribute('width', w);
    bg.setAttribute('height', h);
    bg.setAttribute('fill', '#ffffff');
    c.insertBefore(bg, c.firstChild);
    if (font) {
      const st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      st.textContent = "@font-face { font-family: 'SimBraille'; src: url(" + font + ") format('truetype'); }";
      c.insertBefore(st, c.firstChild);
    }
    return { text: '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(c), w, h };
  }
  $('btn-save-svg').addEventListener('click', async () => {
    const s = await scoreSvgText();
    if (!s) return playerStatus('沒有可匯出的五線譜。');
    download(new Blob([s.text], { type: 'image/svg+xml' }), baseName() + '.svg');
  });
  $('btn-save-png').addEventListener('click', async () => {
    const s = await scoreSvgText();
    if (!s) return playerStatus('沒有可匯出的五線譜。');
    const scale = 2;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([s.text], { type: 'image/svg+xml' }));
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(s.w * scale);
      cv.height = Math.round(s.h * scale);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      cv.toBlob((blob) => download(blob, baseName() + '.png'), 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      playerStatus('PNG 匯出失敗。');
    };
    img.src = url;
  });
  $('btn-print').addEventListener('click', () => {
    if (!document.querySelector('#paper svg')) return playerStatus('沒有可列印的五線譜。');
    const oldTitle = document.title;
    document.title = baseName();
    document.body.classList.add('print-score');
    const done = () => {
      document.body.classList.remove('print-score');
      document.title = oldTitle;
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);
  });

  /**
   * 匯入 MusicXML：所有聲部寫成一份多聲部 ABC（鋼琴雙手用 %%score 的大括號），
   * 轉點字的聲部由聲部選單決定（ABC 檔也一樣）。
   */
  function readXmlParts(text) {
    const first = MB.parseMusicXML(text, { part: 0, _noMerge: true });
    const warnings = [];
    const parts = [];
    for (const p of first.parts) {
      const r = p.index === 0 ? first : MB.parseMusicXML(text, { part: p.index, _noMerge: true });
      for (const w of r.warnings) if (!/個聲部，目前轉換/.test(w.msg) && !warnings.some((x) => x.msg === w.msg)) warnings.push(w);
      const two = r.score.parts.length === 2;
      r.score.parts.forEach((q, i) => parts.push(Object.assign(q, { name: i ? '' : p.name.replace(/\s+/g, ' '), group: two ? 'g' + p.index : null })));
    }
    // 各聲部小節數對齊（不足的補全休止）
    const N = Math.max(...parts.map((q) => q.measures.length));
    for (const q of parts) while (q.measures.length < N) q.measures.push({ voices: [[{ id: MB.model.newId(), kind: 'rest', measureRest: true, value: 1, dots: 0, notes: [], src: {} }]], barline: 'single' });
    return { first, parts, warnings };
  }
  function importMusicXML(text, name) {
    const { first, parts, warnings } = readXmlParts(text);
    stopPlay();
    state.title = first.score.title || name.replace(/\.[^.]+$/, '');
    const score = first.parts.length > 1 ? Object.assign({}, first.score, { title: state.title, keyboard: false, ensemble: true, parts }) : Object.assign(first.score, { title: state.title });
    abcTA.value = MB.toAbc(score).abc;
    $('sample').value = '';
    state.unit = null; // 自動選（名稱像旋律的聲部優先）
    convertFromAbc(tag(warnings, 'xml'));
  }

  // ---------- 接在後面（文字辨識頁的樂譜辨識「接到音樂點字後面」；docs/notes/music-append.md） ----------
  const ap = { before: null, after: null };
  const AP_UNDO = $('ap-undo').textContent;
  function apBar(msg, undo, undoText) {
    $('ap-bar').hidden = false;
    $('ap-undo').hidden = !undo;
    if (undo) $('ap-undo').textContent = undoText || AP_UNDO;
    $('ap-msg').textContent = msg;
  }
  /** 換掉整份 ABC，留在瀏覽器的復原清單裡（Ctrl+Z 一次就回到接之前）。 */
  function replaceAbc(text) {
    abcTA.focus();
    abcTA.select();
    if (!document.execCommand('insertText', false, text) || abcTA.value !== text) abcTA.value = text;
    clearTimeout(timer); // 上面的輸入事件排的轉換：由呼叫的人馬上轉
  }
  function appendMusicXML(text, name) {
    if (!MB.append.hasNotes(abcTA.value) || MB.samples.some((s) => s.abc === abcTA.value)) {
      importMusicXML(text, name);
      ap.before = ap.after = null;
      apBar('原本沒有譜（或只是範例），這一段直接當成開頭。', false);
      abcTA.focus();
      abcTA.setSelectionRange(0, 0);
      return;
    }
    const x = readXmlParts(text);
    const seg = Object.assign({ parts: x.parts }, MB.append.xmlHas(text));
    const info = MB.append.info(abcTA.value, seg);
    const go = (opt) => {
      const before = abcTA.value;
      const r = MB.append.abc(before, seg, opt);
      stopPlay();
      replaceAbc(r.abc);
      $('sample').value = '';
      ap.before = before;
      ap.after = r.abc;
      const notes = r.notes.slice();
      if (info.meterKept) notes.unshift('辨識的拍號是 ' + info.meterKept.neu + '，沿用原本的 ' + info.meterKept.old);
      convertFromAbc(tag(x.warnings, 'xml'));
      abcTA.setSelectionRange(r.at, r.at);
      abcEd.reveal(r.at);
      apBar('接上第 ' + r.from + (r.to > r.from ? '～' + r.to : '') + ' 小節，請對照原圖檢查。' + (notes.length ? notes.join('；') + '。' : ''), true);
    };
    if (info.key || info.meter || info.askParts) apAsk(info, go);
    else go({});
  }
  /** 調號、拍號、聲部數跟前面不同：問要怎麼接。 */
  function apAsk(info, go) {
    const box = $('ap-q');
    box.textContent = '';
    const radios = (id, legend, opts) => {
      const f = document.createElement('fieldset');
      f.innerHTML = '<legend></legend>';
      f.firstChild.textContent = legend;
      opts.forEach(([v, label], i) => {
        const l = document.createElement('label');
        const r = document.createElement('input');
        r.type = 'radio';
        r.name = id;
        r.value = v;
        r.checked = !i;
        l.append(r, ' ' + label);
        f.appendChild(l);
      });
      box.appendChild(f);
    };
    if (info.key) radios('ap-key', '調號跟前面不同', [['old', '沿用原本的 ' + info.key.old + '（辨識錯了）'], ['new', '從這裡轉調，改成 ' + info.key.neu]]);
    if (info.meter) radios('ap-meter', '拍號跟前面不同（符合 ' + info.meter.old + ' 的有 ' + info.meter.fitOld + ' 小節，符合 ' + info.meter.neu + ' 的有 ' + info.meter.fitNew + ' 小節）', [['old', '沿用原本的 ' + info.meter.old], ['new', '從這裡改成 ' + info.meter.neu]]);
    if (info.askParts) {
      const f = document.createElement('fieldset');
      f.innerHTML = '<legend></legend>';
      f.firstChild.textContent = '聲部數不同：原本 ' + info.oldParts.length + ' 個，這一段 ' + info.newParts.length + ' 個';
      info.oldParts.forEach((o, i) => {
        const l = document.createElement('label');
        const s = document.createElement('select');
        s.className = 'ap-part';
        info.newParts.forEach((p, k) => s.add(new Option('接這一段的' + p, k)));
        s.add(new Option('補全休止', -1));
        s.value = i < info.newParts.length ? i : -1;
        l.append(o + '：', s);
        f.appendChild(l);
      });
      box.appendChild(f);
    }
    const d = $('ap-dlg');
    d.returnValue = '';
    d.onclose = () => {
      if (d.returnValue !== 'ok') return apBar('沒有接上，樂譜沒有改變。', false);
      const pick = (n) => (box.querySelector('input[name="' + n + '"]:checked') || { value: 'old' }).value;
      const sels = [...box.querySelectorAll('.ap-part')];
      go({ key: pick('ap-key'), meter: pick('ap-meter'), map: sels.length ? sels.map((s) => +s.value) : undefined });
    };
    d.showModal();
  }
  $('ap-undo').addEventListener('click', () => {
    if (ap.before == null || abcTA.value !== ap.after) return;
    stopPlay();
    replaceAbc(ap.before);
    convertFromAbc();
    apBar('已復原。', false);
  });
  // 整理聲部：同一部集中在一起（abc-voices.js；docs/notes/music-append.md）
  $('btn-voices').addEventListener('click', () => {
    const before = abcTA.value;
    const r = MB.groupVoices(before, abcTA.selectionStart);
    if (r.state !== 'done')
      return apBar(
        {
          same: '每個聲部本來就集中在一起，不用整理。',
          single: '只有一個聲部，不用整理。',
          mixed: 'ABC 裡有同一行換聲部的寫法（行中間的 [V:…]），沒辦法整行搬動，樂譜沒有改變。',
          fail: '搬動後樂譜內容會跟原本不同，所以沒有整理，樂譜沒有改變。',
        }[r.state],
        false
      );
    stopPlay();
    replaceAbc(r.abc);
    ap.before = before;
    ap.after = r.abc;
    convertFromAbc();
    abcTA.setSelectionRange(r.caret, r.caret);
    abcEd.reveal(r.caret);
    apBar('已把 ' + r.voices + ' 個聲部各自集中在一起，音符沒有改變。', true, '復原（回到整理之前）');
  });
  // 接上之後又改過：按鈕會把改的也丟掉，收起來（Ctrl+Z 還是可以一步一步復原）
  abcTA.addEventListener('input', () => { if (abcTA.value !== ap.after) $('ap-undo').hidden = true; });
  brlTA.addEventListener('input', () => ($('ap-undo').hidden = true));

  // ---------- 中繼檔（版面整理存的 .vtdoc.html）的譜例（docs/notes/vtdoc.md 3.7） ----------
  //   開啟：列出 figure.vt-score，一次編一塊；左上看原卷裁圖，照常用 ABC／點字編輯。
  //   讀：有 ABC 原文、而且它記的 MusicXML 雜湊跟現在的 MusicXML 一樣（沒被別的工具改過）→ 照 ABC 開；
  //       否則照 MusicXML 開（辨識套件的草稿）；都沒有 → 空白的 ABC 範本。
  //   寫回（換塊、存檔時，有改過才寫）：MusicXML（正本，拿掉 data-engine）、ABC 原文（data-src＝MusicXML 雜湊）、
  //       點字（data-brl：點字區現在的內容、Unicode、用換行分行；data-brlsrc＝MusicXML 雜湊）
  const VT_MXL = 'application/vnd.recordare.musicxml+xml', VT_ABC = 'text/vnd.abc';
  const vt = { v: null, name: '', figs: [], cur: -1, base: '', baseBrl: '', changed: 0, saved: true };
  const vtScript = (fig, type) => fig.querySelector('script[type="' + type + '"]');
  const vtClean = (x) => x.replace(/\r\n?/g, '\n').replace(/<!DOCTYPE[^>]*>/i, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<\/script/gi, '<\\/script').trim();
  const vtMsg = (s) => { $('vt-msg').textContent = s || ''; };
  // 譜例前面最近的一段文字（「題組一：請依下列譜例回答…」），給選單看
  function vtLabel(fig, i) {
    const all = [...vt.v.doc.querySelectorAll('main h1, main h2, main h3, main p, main figure.vt-score')];
    let t = '';
    for (let k = all.indexOf(fig) - 1; k >= 0 && !t; k--) if (all[k].tagName !== 'FIGURE') t = all[k].textContent.replace(/\s+/g, ' ').trim();
    const b = fig.dataset.box ? '第 ' + fig.dataset.box.split(' ')[0] + ' 頁，' : '';
    return '譜例 ' + (i + 1) + '（' + b + (t.length > 24 ? t.slice(0, 24) + '…' : t || '前面沒有文字') + '）';
  }
  function vtSource(fig) {
    const x = vtScript(fig, VT_MXL);
    if (!x) return '還沒有音符，請對照原卷打 ABC';
    const e = x.dataset.engine;
    return e ? '音符是辨識套件（' + ({ homr: 'homr', audiveris: 'Audiveris' }[e] || e) + '）辨識的草稿，請逐小節對照原卷修改' : '音符已經打好（之前在這裡存過）';
  }
  function vtCommit() {
    if (!vt.v || vt.cur < 0) return false;
    if (abcTA.value === vt.base && brlTA.value === vt.baseBrl) return false;
    const full = ensembleScore() || state.score;
    if (!full) return false;
    const fig = vt.figs[vt.cur];
    const xml = vtClean(MB.toMusicXML(Object.assign({}, full, { title: state.title || full.title })));
    const h = vitoolsVtdoc.hash(xml);
    const put = (type, text) => {
      let s = vtScript(fig, type);
      if (!s) { s = vt.v.doc.createElement('script'); s.setAttribute('type', type); fig.appendChild(s); }
      s.textContent = text;
      return s;
    };
    put(VT_MXL, xml).removeAttribute('data-engine');
    put(VT_ABC, abcTA.value.replace(/<\/script/gi, '<\\/script')).dataset.src = h;
    fig.dataset.brl = B.toUnicode(B.toBrf(brlTA.value), { blankCell: true }).replace(/\n+$/, '');
    fig.dataset.brlsrc = h;
    vt.base = abcTA.value;
    vt.baseBrl = brlTA.value;
    vt.changed++;
    vt.saved = false;
    return true;
  }
  function vtLoad(i) {
    if (!vt.v || i < 0 || i >= vt.figs.length) return;
    vtCommit();
    vt.cur = i;
    $('vt-pick').value = String(i);
    const fig = vt.figs[i];
    const img = fig.querySelector('img');
    $('vt-img').src = img ? img.src : '';
    $('vt-img').alt = vtLabel(fig, i) + '的原卷';
    $('vt-img').hidden = !img;
    const x = vtScript(fig, VT_MXL), a = vtScript(fig, VT_ABC);
    const label = vtLabel(fig, i);
    stopPlay();
    state.unit = null;
    // 不帶標題：試題的題目已經寫了「請依下列譜例」，標題會被轉成點字放在樂譜最前面
    if (a && x && a.dataset.src === vitoolsVtdoc.hash(x.textContent)) {
      state.title = '';
      abcTA.value = a.textContent.replace(/<\\\/script/gi, '</script');
      convertFromAbc();
    } else if (x) {
      try { importMusicXML(x.textContent, ''); state.title = ''; } catch (e) { console.error(e); showMessages([{ msg: '無法讀取這塊譜例的 MusicXML：' + e.message, where: 'xml' }]); }
    } else {
      state.title = '';
      abcTA.value = 'X:1\nM:4/4\nL:1/4\nK:C\n';
      convertFromAbc();
    }
    vt.base = abcTA.value;
    vt.baseBrl = brlTA.value;
    $('vt-prev').disabled = i === 0;
    $('vt-next').disabled = i === vt.figs.length - 1;
    vtMsg(label + '：' + vtSource(fig) + (fig.dataset.how === 'mark' ? '（版面整理設成「只標［譜例］」，不會轉點字樂譜）' : fig.dataset.how === 'none' ? '（版面整理設成「不輸出」）' : ''));
  }
  function vtOpen(html, name) {
    const v = window.vitoolsVtdoc && vitoolsVtdoc.parse(html);
    if (!v) return showMessages([{ msg: '這個 HTML 不是 vi-tools 的中繼檔', where: 'xml' }]);
    const figs = [...v.doc.querySelectorAll('main figure.vt-score, body > figure.vt-score')];
    if (!figs.length) return showMessages([{ msg: '這個中繼檔裡沒有譜例（在版面整理把譜例框成「譜例」再存檔）', where: 'xml' }]);
    Object.assign(vt, { v, name, figs, cur: -1, base: '', baseBrl: '', changed: 0, saved: true });
    const sel = $('vt-pick');
    sel.innerHTML = '';
    figs.forEach((f, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = vtLabel(f, i); sel.appendChild(o); });
    $('vt-name').textContent = vitoolsVtdoc.title(v) || name;
    $('vt-bar').hidden = false;
    vtLoad(0);
    $('vt-pick').focus();
  }
  function vtSave() {
    if (!vt.v) return;
    vtCommit();
    const note = '譜例 ' + vt.figs.length + ' 塊，這次改了 ' + vt.changed + ' 次';
    const html = vitoolsVtdoc.serialize(vt.v, '音樂點字', note);
    const fname = /\.vtdoc\.html?$/i.test(vt.name) ? vt.name : vt.name.replace(/\.html?$/i, '') + '.vtdoc.html';
    download(new Blob([html], { type: 'text/html;charset=utf-8' }), fname);
    vt.saved = true;
    vtMsg('已存回 ' + fname + '（' + note + '）。之後在文字轉點字開這個中繼檔，譜例會用這裡的點字。');
  }
  $('vt-pick').addEventListener('change', (e) => vtLoad(+e.target.value));
  $('vt-prev').addEventListener('click', () => vtLoad(vt.cur - 1));
  $('vt-next').addEventListener('click', () => vtLoad(vt.cur + 1));
  $('vt-save').addEventListener('click', vtSave);
  $('vt-close').addEventListener('click', () => {
    vtCommit();
    if (!vt.saved && !confirm('改過的譜例還沒存回中繼檔，確定要關閉嗎？')) return;
    Object.assign(vt, { v: null, figs: [], cur: -1 });
    $('vt-bar').hidden = true;
  });
  // 開啟檔案選到 .html：當中繼檔開（比原本的開檔先處理，處理了就不往下傳）
  $('file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f || !/\.html?$/i.test(f.name)) return;
    e.stopImmediatePropagation();
    e.target.value = '';
    if (vt.v) { vtCommit(); if (!vt.saved && !confirm('改過的譜例還沒存回中繼檔，要開另一個嗎？')) return; }
    vtOpen(await f.text(), f.name);
  });

  /** 聲部選單：ABC 有多個可選的聲部時顯示。 */
  function updatePartMenu(r) {
    const sel = $('part-select');
    const units = (r && r.units) || [];
    $('part-wrap').hidden = units.length < 2;
    if (units.length < 2) return;
    sel.innerHTML = '';
    for (const u of units) {
      const o = document.createElement('option');
      o.value = u.key;
      o.textContent = u.label.replace(/\s+/g, ' ');
      sel.appendChild(o);
    }
    sel.value = r.unit;
  }
  $('part-select').addEventListener('change', () => {
    state.unit = $('part-select').value;
    convertFromAbc();
  });
  // 點字區：選到的聲部（可編輯），或合奏總譜、全部聲部分譜（唯讀）
  $('brl-scope').addEventListener('change', () => convertFromAbc());
  // 首頁轉來的 MusicXML（文字辨識頁的樂譜辨識「送到音樂點字」）：跟開檔一樣匯入
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'setMusicXml' || typeof e.data.xml !== 'string') return;
    try {
      window.focus();
      $('ap-bar').hidden = true;
      (e.data.append ? appendMusicXML : importMusicXML)(e.data.xml, e.data.name || '辨識的樂譜.musicxml');
    } catch (err) {
      console.error(err);
      showMessages([{ msg: '無法讀取 MusicXML：' + err.message, where: 'xml' }]);
    }
  });
  $('btn-open').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = '';
    if (/\.(musicxml|xml|mxl)$/i.test(f.name)) {
      try {
        importMusicXML(await MB.readMusicXMLBytes(await f.arrayBuffer()), f.name);
      } catch (err) {
        console.error(err);
        showMessages([{ msg: '無法讀取 MusicXML：' + err.message, where: 'xml' }]);
      }
      return;
    }
    const text = await f.text();
    state.unit = null;
    if (/\.abc$/i.test(f.name)) {
      abcTA.value = text.replace(/\r/g, '');
      convertFromAbc();
    } else {
      const brf = B.toBrf(text.replace(/\f/g, '\n'));
      brlTA.value = showBrf(brf);
      state.title = f.name.replace(/\.[^.]+$/, '');
      convertFromBraille();
    }
  });

  // ---------- 事件繫結 ----------
  abcTA.addEventListener('input', () => {
    lastInput = Date.now();
    state.echoFrom = 'abc';
    $('sample').value = '';
    schedule(convertFromAbc);
  });
  brlTA.addEventListener('input', () => {
    lastInput = Date.now();
    state.echoFrom = 'brl';
    $('sample').value = '';
    schedule(convertFromBraille);
  });
  for (const ev of ['click', 'keyup', 'select']) {
    abcTA.addEventListener(ev, () => onCaret('abc'));
    brlTA.addEventListener(ev, () => onCaret('brl'));
  }
  abcTA.addEventListener('focus', () => (state.lastEditor = 'abc'));
  brlTA.addEventListener('focus', () => (state.lastEditor = 'brl'));
  // 換顯示方式或大小寫：同一份點字重新顯示（每個字元一對一，游標與標示位置不變）
  for (const id of ['brl-mode', 'opt-brf-upper'])
    $(id).addEventListener('change', () => {
      const pos = [brlTA.selectionStart, brlTA.selectionEnd];
      brlTA.value = showBrf(B.toBrf(brlTA.value));
      brlTA.setSelectionRange(pos[0], pos[1]);
      applyBrlLook();
      saveSettings();
      renderDual();
    });
  $('brl-size').addEventListener('change', () => {
    applyBrlLook();
    saveSettings();
  });
  for (const id of ['opt-width', 'opt-seg', 'opt-line-mode', 'opt-group', 'opt-dir', 'opt-slur', 'opt-repeat', 'opt-lyrics', 'opt-lyric-space', 'opt-title']) {
    $(id).addEventListener('change', () => {
      saveSettings();
      if (id === 'opt-dir' || state.lastSource === 'brl') convertFromBraille();
      else convertFromAbc();
    });
  }
  for (const id of ['auto-speak', 'solfege', 'echo-input', 'echo-caret', 'echo-scope', 'count-in']) $(id).addEventListener('change', saveSettings);
  // 六點輸入預設開啟；使用者關掉後記住（工具集的浮動面板另外記，見下方）
  $('six-key').addEventListener('change', () => {
    settings.sixKey = $('six-key').checked;
    saveSettings();
  });
  // ---------- 雙視對照 ----------
  /** 依目前的樂譜重新產生點字（和下載的 BRF 相同的分行），畫出墨字對齊點字的版面。 */
  function renderDual() {
    const box = $('dual');
    state.dual = null;
    box.style.setProperty('--dvsize', $('dual-size').value + 'px');
    // 收合時不畫，展開時再畫
    if (!state.score || !$('dual-pane').open) {
      box.innerHTML = '';
      return;
    }
    let res;
    try {
      res = MB.toBraille(state.score, writeOpts());
    } catch (e) {
      console.error(e);
      box.innerHTML = '';
      return;
    }
    // 點字顯示方式和點字樂譜區相同（Unicode 點字、ASCII、ASCII + SimBraille 字型）
    box.classList.toggle('brf', brlMode() === 'brf');
    box.classList.toggle('simbraille', brlMode() === 'brf-font');
    state.dual = MB.dualView.render(box, res, state.score, {
      names: $('dual-names').value,
      cell: (c) => (brlMode() === 'unicode' ? B.toUnicode(c === ' ' ? '' : c) || '⠀' : caseBrf(c)),
      onPick(id) {
        const inf = state.infos.find((x) => x.id === id);
        if (!inf) return;
        select(inf, 'dual');
        echoNote(inf.ev);
      },
    });
    if (state.current) state.dual.highlight(state.current.id);
  }
  $('dual-pane').addEventListener('toggle', renderDual);
  for (const id of ['dual-names', 'dual-size'])
    $(id).addEventListener('change', () => {
      saveSettings();
      renderDual();
    });
  $('btn-copy-marks').addEventListener('click', () => {
    const text = [...$('marks').children].map((li) => li.textContent).join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(text);
  });
    $('btn-print-dual').addEventListener('click', () => {
    if (!state.dual) return;
    const oldTitle = document.title;
    document.title = baseName() + '（雙視）';
    document.body.classList.add('print-dual');
    const done = () => {
      document.body.classList.remove('print-dual');
      document.title = oldTitle;
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);
  });

  /**
   * 五線譜上的小節數：abcjs 自己數的，遇到弱起拍、反覆記號拆開的小節會跟轉換訊息、點字的編號不同，
   * 所以找每個數字後面的第一個音屬於哪一小節，換成我們的編號（拆開的後半和前面同號，不重複寫）。
   */
  function fixBarNumbers(paper) {
    const numbers = MB.model.measureNumbers(state.score);
    const byId = new Map();
    for (const p of state.score.parts.concat(state.abcEnsemble || []))
      p.measures.forEach((m, mi) => m.voices.forEach((v) => v.forEach((ev) => byId.set(ev.id, mi))));
    paper.querySelectorAll('.abcjs-bar-number').forEach((t) => {
      const li = /abcjs-l(\d+)/.exec(t.getAttribute('class'));
      const x = parseFloat(t.getAttribute('x') || (t.querySelector('[x]') && t.querySelector('[x]').getAttribute('x')));
      let next = null;
      for (const n of state.noteEls) if (n.id && li && n.line === +li[1] && n.x > x - 1 && (!next || n.x < next.x)) next = n;
      const mi = next ? byId.get(next.id) : undefined;
      if (mi === undefined || (mi > 0 && numbers[mi] === numbers[mi - 1])) return t.remove();
      (t.querySelector('tspan') || t).textContent = numbers[mi];
      // 每行開頭的數字在譜號正上方，abcjs 放得太低會壓到高音譜號：往上移
      if (!state.noteEls.some((n) => n.line === +li[1] && n.x < x)) t.setAttribute('transform', 'translate(-4,-7)');
    });
  }
  function rerenderPaper() {
    if (state.paperAbc == null) return;
    stopPlay();
    renderPaper(state.paperAbc);
    if (state.current) setScoreClass('hl', [state.current.abc]);
  }
  // 看不見時沒畫的五線譜：一顯示出來就畫
  if (window.ResizeObserver)
    new ResizeObserver(() => {
      const paper = $('paper');
      if (state.paperHidden && paper.getClientRects().length && paper.clientWidth) rerenderPaper();
    }).observe($('paper'));
  for (const id of ['paper-fit', 'paper-barno', 'paper-annot', 'paper-per-line', 'paper-all'])
    $(id).addEventListener('change', () => {
      $('paper-per-line-wrap').hidden = $('paper-annot').value === 'none';
      saveSettings();
      rerenderPaper();
      if (id === 'paper-all' && state.score) renderMarks(marksScore());
    });
  $('btn-play').addEventListener('click', () => play());
  $('btn-play-measure').addEventListener('click', () => playMeasure(cursorInfo()));
  $('btn-play-line').addEventListener('click', () => playLine());
  $('btn-stop').addEventListener('click', () => {
    stopPlay();
    playerStatus('已停止');
  });
  $('speed').addEventListener('input', () => {
    $('speed-out').textContent = $('speed').value + '%';
    $('speed').setAttribute('aria-valuetext', $('speed').value + '%');
  });
  $('btn-speak').addEventListener('click', () => {
    if (state.current) speak(describe(state.current));
    else speak('請先在樂譜或編輯區選擇一個音符');
  });

  const sel = $('sample');
  MB.samples.forEach((s, i) => {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = s.name;
    sel.appendChild(o);
  });
  const custom = document.createElement('option');
  custom.value = '';
  custom.textContent = '（我的內容）';
  sel.insertBefore(custom, sel.firstChild);
  sel.addEventListener('change', () => {
    if (sel.value === '') return;
    stopPlay();
    state.unit = null;
    abcTA.value = MB.samples[+sel.value].abc;
    state.title = '';
    convertFromAbc();
  });

  // ---------- 視障輔助工具集的共用元件（放在 vi-tools 裡才有） ----------
  if (typeof window.initBraillePanel === 'function') {
    // 改用工具集統一的六點輸入面板（六點鍵盤 + 點陣點選，Ctrl+B 切換），取代本頁的勾選框
    const lab = $('six-key').closest('label');
    $('six-key').checked = false;
    lab.hidden = true;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'brl-panel-btn';
    btn.className = 'btn brlp-trigger';
    btn.textContent = '⠿ 點字輸入';
    btn.title = '六點鍵盤（F D S J K L）與點陣輸入，在點字編輯區按 Ctrl+B 切換六點鍵盤';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    lab.after(btn);
    new MutationObserver(() => {
      const on = btn.classList.contains('kbd-on');
      if (settings.sixKey !== on) {
        settings.sixKey = on;
        saveSettings();
      }
    }).observe(btn, { attributes: true, attributeFilter: ['class'] });
    window.initBraillePanel({
      triggerId: 'brl-panel-btn',
      targetId: 'brl',
      startEnabled: settings.sixKey !== false, // 六點鍵盤預設開啟
      // 依顯示方式插入 Unicode 點字或 BRF；空方在 Unicode 模式用 U+2800
      insertFn: (bits) => {
        const ch = String.fromCodePoint(0x2800 + bits);
        insertText(brlTA, showBrf(B.toBrf(ch)));
        brlTA.focus();
      },
    });
  }
  if (typeof window.createSpeechBlock === 'function') {
    // 「🔊 全曲報讀」：每小節（鋼琴每手）一行，點一行從那裡念；可存報讀檔，桌面版可匯出音檔
    window.createSpeechBlock($('player-status'), {
      id: 'score-speech',
      title: '全曲報讀',
      getText: () => (state.score ? MB.describe.describeScore(state.score, { solfege: $('solfege').checked }) : ''),
      watch: (update) => {
        document.addEventListener('score-changed', update);
        $('solfege').addEventListener('change', update);
      },
      fileName: () => baseName() + '-報讀',
    });
  }

  // SimBraille 字型只在視障輔助工具集裡有（根目錄的 SIMBRL.TTF）；載不到就不提供這個顯示方式
  function hideFontOption() {
    const opt = $('brl-mode').querySelector('option[value="brf-font"]');
    opt.hidden = opt.disabled = true;
    if (brlMode() === 'brf-font') {
      $('brl-mode').value = 'brf';
      applyBrlLook();
    }
  }
  if (document.fonts && document.fonts.load)
    document.fonts.load("16px 'SimBraille'").then((f) => {
      if (!f.length) return hideFontOption();
      // 五線譜的點字對照也用這個字型；字型比樂譜晚載入時重畫一次
      state.simFont = true;
      if ($('paper-annot').value !== 'none' && state.paperAbc != null) rerenderPaper();
    }, hideFontOption);
  else hideFontOption();

  // 國語點字表（中文歌詞用）：放在視障輔助工具集裡才有；載入後若目前的樂譜有歌詞就重新轉換
  if (MB.zhBraille)
    MB.zhBraille.loadFromSite('../').then((ok) => {
      const hasText = state.score && (/[\u3400-\u9fff]/.test(state.score.title || '') || state.score.parts.some((p) => p.measures.some((m) => m.voices.some((v) => v.some((ev) => ev.lyrics)))));
      if (ok && state.lastSource !== 'brl' && hasText) convertFromAbc();
    });

  // ---------- 啟動 ----------
  applySettingsToForm();
  applyBrlLook();
  const saved = store.get('abc', null);
  if (saved && saved.trim()) {
    abcTA.value = saved;
    sel.value = '';
  } else {
    abcTA.value = MB.samples[0].abc;
    sel.value = '0';
  }
  convertFromAbc();
})();

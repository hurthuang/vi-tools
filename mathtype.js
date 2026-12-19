// MathType 數學式（Word 檔裡的 OLE 物件 Equation.DSMT，MTEF 5）→ MathML → LaTeX
// 從 NVDA-mathTypeReader 的 mtconv（cfb.py、mtef.py、tomathml.py，同一位作者）改寫成 JavaScript，MathML 一字不差；
// LaTeX 走 mathml-omml.js（MathML → Word 數學式）再 omml-tex.js（Word 數學式 → LaTeX），跟 Word 方程式同一套寫法。
// 版面整理開 Word 檔時用（vtdoc-build.js）；docs/notes/docx-exam.md
(function (root) {
  'use strict';

  // ── OLE 複合文件（CFB）：讀出所有 stream ──
  const FREE = 0xFFFFFFFF, ENDCHAIN = 0xFFFFFFFE;
  function readStreams(buf) {
    const d = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const u8 = new Uint8Array(d.buffer);
    const U16 = o => d.getUint16(o, true), U32 = o => d.getUint32(o, true);
    const ssz = 1 << U16(30), mssz = 1 << U16(32);
    const nfat = U32(44), dirStart = U32(48), cutoff = U32(56);
    const minifatStart = U32(60), difatStart = U32(68), ndifat = U32(72);
    let difat = [];
    for (let i = 0; i < 109; i++) difat.push(U32(76 + i * 4));
    let s = difatStart;
    for (let k = 0; k < ndifat; k++) {
      const off = 512 + s * ssz, n = ssz / 4;
      for (let i = 0; i < n - 1; i++) difat.push(U32(off + i * 4));
      s = U32(off + (n - 1) * 4);
    }
    difat = difat.filter(x => x !== FREE && x !== ENDCHAIN).slice(0, nfat);
    const sector = i => u8.subarray(512 + i * ssz, 512 + (i + 1) * ssz);
    const fat = [];
    for (const i of difat) { const off = 512 + i * ssz; for (let k = 0; k < ssz / 4; k++) fat.push(off + k * 4 + 4 <= u8.length ? U32(off + k * 4) : FREE); }
    const chain = (start, table) => {
      const out = [], seen = new Set();
      while (start !== ENDCHAIN && start !== FREE && start < table.length && !seen.has(start)) { seen.add(start); out.push(start); start = table[start]; }
      return out;
    };
    const join = parts => { const n = parts.reduce((a, p) => a + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
    const big = start => join(chain(start, fat).map(sector));
    const dir = big(dirStart), dv = new DataView(dir.buffer);
    const entries = [];
    for (let k = 0; k + 128 <= dir.length; k += 128) {
      const nlen = dv.getUint16(k + 64, true);
      let name = '';
      for (let i = 0; i < Math.max(0, nlen - 2); i += 2) name += String.fromCharCode(dv.getUint16(k + i, true));
      entries.push({ name, type: dir[k + 66], start: dv.getUint32(k + 116, true), size: dv.getUint32(k + 120, true) });
    }
    const ministream = big(entries[0].start);
    const minifat = [];
    for (const i of chain(minifatStart, fat)) { const off = 512 + i * ssz; for (let k = 0; k < ssz / 4; k++) minifat.push(U32(off + k * 4)); }
    const small = (start, size) => join(chain(start, minifat).map(i => ministream.subarray(i * mssz, (i + 1) * mssz))).subarray(0, size);
    const result = {};
    for (const e of entries.slice(1)) {
      if (e.type !== 2) continue;
      result[e.name] = e.size < cutoff ? small(e.start, e.size) : big(e.start).subarray(0, e.size);
    }
    return result;
  }

  // ── MTEF 5：二進位 → 記錄樹 ──
  const END = 0, LINE = 1, CHAR = 2, TMPL = 3, PILE = 4, MATRIX = 5, EMBELL = 6, RULER = 7, FONT_STYLE_DEF = 8, SIZE = 9;
  const FULL = 10, SUBSYM = 14, COLOR = 15, COLOR_DEF = 16, FONT_DEF = 17, EQN_PREFS = 18, ENCODING_DEF = 19, FUTURE = 100;
  const OPT_NUDGE = 0x08, OPT_CHAR_EMBELL = 0x01, OPT_CHAR_FUNC_START = 0x02, OPT_CHAR_ENC_CHAR_8 = 0x04;
  const OPT_CHAR_ENC_CHAR_16 = 0x10, OPT_CHAR_ENC_NO_MTCODE = 0x20, OPT_LINE_NULL = 0x01, OPT_LINE_LSPACE = 0x04, OPT_LP_RULER = 0x02;

  const node = (kind, options = 0) => ({ kind, options, children: [], attrs: {} });

  function Reader(data) { this.d = data; this.p = 0; }
  Reader.prototype = {
    u8() { if (this.p >= this.d.length) throw new Error('MTEF 資料不完整'); return this.d[this.p++]; },
    u16() { const v = this.d[this.p] | (this.d[this.p + 1] << 8); this.p += 2; return v; },
    stringz() { let e = this.d.indexOf(0, this.p); if (e < 0) e = this.d.length; let s = ''; for (let i = this.p; i < e; i++) s += String.fromCharCode(this.d[i]); this.p = e + 1; return s; },
    mtuint() { let v = this.u8(); if (v === 0xFF) v = this.u16(); return v; },
    nudge() { const dx = this.u8(), dy = this.u8(); if (dx === 128 && dy === 128) { this.u16(); this.u16(); } },
    ruler() { const n = this.u8(); for (let i = 0; i < n; i++) { this.u8(); this.u16(); } },
    records() {
      const out = [];
      while (this.p < this.d.length) {
        const r = this.record();
        if (r === null) break;
        if (r !== false) out.push(r);
      }
      return out;
    },
    record() {
      const t = this.u8();
      if (t === END) return null;
      if (t === LINE) {
        const o = this.u8(), n = node('line', o);
        if (o & OPT_NUDGE) this.nudge();
        if (o & OPT_LINE_LSPACE) this.u16();
        if (o & OPT_LP_RULER) this.ruler();
        if (!(o & OPT_LINE_NULL)) n.children = this.records(); else n.attrs.null = true;
        return n;
      }
      if (t === CHAR) {
        const o = this.u8(), n = node('char', o);
        if (o & OPT_NUDGE) this.nudge();
        n.attrs.typeface = (this.u8() + 128) & 0xFF;
        n.attrs.mtcode = o & OPT_CHAR_ENC_NO_MTCODE ? null : this.u16();
        if (o & OPT_CHAR_ENC_CHAR_8) n.attrs.fontpos = this.u8();
        else if (o & OPT_CHAR_ENC_CHAR_16) n.attrs.fontpos = this.u16();
        if (o & OPT_CHAR_EMBELL) n.attrs.embell = this.records().filter(e => e.kind === 'embell').map(e => e.attrs.embell);
        return n;
      }
      if (t === TMPL) {
        const o = this.u8(), n = node('tmpl', o);
        if (o & OPT_NUDGE) this.nudge();
        n.attrs.selector = this.u8();
        let v = this.u8();
        if (v & 0x80) v = (v & 0x7F) | (this.u8() << 8);
        n.attrs.variation = v;
        n.attrs.topt = this.u8();
        n.children = this.records();
        return n;
      }
      if (t === PILE) {
        const o = this.u8(), n = node('pile', o);
        if (o & OPT_NUDGE) this.nudge();
        n.attrs.halign = this.u8();
        n.attrs.valign = this.u8();
        if (o & OPT_LP_RULER) this.ruler();
        n.children = this.records();
        return n;
      }
      if (t === MATRIX) {
        const o = this.u8(), n = node('matrix', o);
        if (o & OPT_NUDGE) this.nudge();
        n.attrs.valign = this.u8(); n.attrs.h_just = this.u8(); n.attrs.v_just = this.u8();
        const rows = this.u8(), cols = this.u8();
        n.attrs.rows = rows; n.attrs.cols = cols;
        for (let i = 0; i < Math.floor((rows + 4) / 4); i++) this.u8();
        for (let i = 0; i < Math.floor((cols + 4) / 4); i++) this.u8();
        n.children = this.records();
        return n;
      }
      if (t === EMBELL) {
        const o = this.u8(), n = node('embell', o);
        if (o & OPT_NUDGE) this.nudge();
        n.attrs.embell = this.u8();
        return n;
      }
      if (t === RULER) { this.ruler(); return false; }
      if (t === FONT_STYLE_DEF) { this.mtuint(); this.u8(); return false; }
      if (t === SIZE) {
        const s = this.u8();
        if (s === 101) this.u16(); else if (s === 100) { this.u8(); this.u16(); } else this.u8();
        const n = node('size'); n.attrs.lsize = s; return n;
      }
      if (t >= FULL && t <= SUBSYM) { const n = node('size'); n.attrs.lsize = t - FULL; return n; }
      if (t === COLOR) { this.mtuint(); return false; }
      if (t === COLOR_DEF) { const o = this.u8(); for (let i = 0; i < (o & 1 ? 4 : 3); i++) this.u16(); if (o & 4) this.stringz(); return false; }
      if (t === FONT_DEF) { this.mtuint(); this.stringz(); return false; }
      if (t === EQN_PREFS) { this.eqnPrefs(); return false; }
      if (t === ENCODING_DEF) { this.stringz(); return false; }
      if (t >= FUTURE) {
        const n = t === 102 ? this.mtuint() : this.u8();
        if (t === 102) { this.stringz(); this.stringz(); } else this.p += n;
        return false;
      }
      throw new Error('MTEF 不認得的記錄 ' + t + '（位置 ' + (this.p - 1) + '）');
    },
    eqnPrefs() {
      this.u8();
      const nibbles = count => {
        let half = null;
        for (let k = 0; k < count; k++) {
          let first = true;
          for (;;) {
            let nib;
            if (half === null) { const b = this.u8(); nib = b >> 4; half = b & 0xF; } else { nib = half; half = null; }
            if (first) { first = false; continue; }
            if (nib === 0xF) break;
          }
        }
      };
      nibbles(this.u8());
      nibbles(this.u8());
      const n = this.u8();
      for (let i = 0; i < n; i++) if (this.u8()) this.u8();
    }
  };

  function parseMtef(mtef) {
    if (mtef[0] !== 5) throw new Error('MTEF 版本 ' + mtef[0] + '（只認得 5：MathType 5 以後）');
    const r = new Reader(mtef);
    r.p = 5;
    r.stringz();
    const inline = r.u8() === 1;
    return { inline, records: r.records() };
  }

  // ── MTEF 記錄樹 → MathML（照 tomathml.py）──
  const fnTEXT = 1, fnFUNCTION = 2, fnVARIABLE = 3, fnLCGREEK = 4, fnUCGREEK = 5, fnVECTOR = 7, fnTEXT_FE = 12, fnSPACE = 24;
  const tmOBRACK = 8, tmINTERVAL = 9, tmROOT = 10, tmFRACT = 11, tmUBAR = 12, tmOBAR = 13, tmARROW = 14, tmINTEG = 15;
  const tmSUM = 16, tmPROD = 17, tmCOPROD = 18, tmUNION = 19, tmINTER = 20, tmLIM = 23;
  const tmHBRACE = 24, tmHBRACK = 25, tmLDIV = 26, tmSUB = 27, tmSUP = 28, tmSUBSUP = 29, tmDIRAC = 30, tmVEC = 31;
  const tmTILDE = 32, tmHAT = 33, tmARC = 34, tmSTRIKE = 36, tmBOX = 37;

  const SPACES = { 0xEF00: '', 0xEF01: '\u200b', 0xEF02: '\u2009', 0xEF03: '\u205f', 0xEF04: '\u2009', 0xEF05: '\u2003', 0xEF06: '\u2003\u2003', 0xEF07: '', 0xEF08: '\u200a' };
  const PUA = {
    0xE901: '⩲', 0xE902: '⩱', 0xE903: '⨦', 0xE904: '⨤', 0xE90B: '⊇', 0xE90C: '⊆', 0xE922: '⋚', 0xE924: '⩪', 0xE92D: '⋛', 0xE932: '≲', 0xE933: '≳',
    0xE93A: '≾', 0xE93B: '≿', 0xE98F: '·', 0xEA06: '≰', 0xEA07: '≱', 0xEA0B: '⊉', 0xEA0C: '⊈', 0xEA32: '⪉', 0xEA33: '⪊', 0xEA34: '≨', 0xEA35: '≩',
    0xEA3A: '⋨', 0xEA3B: '⋩', 0xEA40: '⪵', 0xEA41: '⪶', 0xEA42: '⊈', 0xEA43: '⊉', 0xEA44: '⊊', 0xEA45: '⊋', 0xEB01: '⥂', 0xEB02: '⥄', 0xEB05: '⤢',
    0xEB06: '⤡', 0xEE04: '˜', 0xEE05: '˜', 0xEE06: '˜', 0xEE07: '^', 0xEE08: '^', 0xEE09: '^', 0xEE0A: '⌢', 0xEE0B: '⌢', 0xEE0C: '⌢', 0xEE19: '⁗',
    0xED10: 'ⅆ', 0xED11: 'ⅇ', 0xED12: 'ⅈ', 0xED13: 'ⅉ', 0xED16: 'ⅅ'
  };
  // 花體、空心、手寫體字母（MTCode F000～F133）→ 數學字母；Unicode 數學字母區缺的字在 Letterlike Symbols
  const STYLES = [
    { base: 0xF000, cap: 0x1D504, small: 0x1D51E, holes: { C: 0x212D, H: 0x210C, I: 0x2111, R: 0x211C, Z: 0x2128 } },
    { base: 0xF080, cap: 0x1D538, small: 0x1D552, holes: { C: 0x2102, H: 0x210D, N: 0x2115, P: 0x2119, Q: 0x211A, R: 0x211D, Z: 0x2124 } },
    { base: 0xF100, cap: 0x1D49C, small: 0x1D4B6, holes: { B: 0x212C, E: 0x2130, F: 0x2131, H: 0x210B, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211B, e: 0x212F, g: 0x210A, o: 0x2134 } }
  ];
  function styled(c) {
    for (const st of STYLES) {
      const k = c - st.base;
      if (k >= 0 && k < 52) {
        const ch = k < 26 ? String.fromCharCode(65 + k) : String.fromCharCode(97 + k - 26);
        if (st.holes[ch]) return String.fromCodePoint(st.holes[ch]);
        return String.fromCodePoint(k < 26 ? st.cap + k : st.small + k - 26);
      }
      if (st.base === 0xF080 && c >= 0xF0C0 && c <= 0xF0C9) return String.fromCodePoint(0x1D7D8 + c - 0xF0C0);
    }
    return null;
  }
  const EMB = {
    2: ['over', '˙'], 3: ['over', '¨'], 4: ['over', '⃛'], 5: ['sup', '′'], 6: ['sup', '″'], 7: ['pre', '‵'], 8: ['over', '˜'], 9: ['over', '^'],
    10: ['strike', 'updiagonalstrike'], 11: ['over', '→'], 12: ['over', '←'], 13: ['over', '↔'], 14: ['over', '⇀'], 15: ['over', '↼'],
    16: ['strike', 'horizontalstrike'], 17: ['over', '¯'], 18: ['sup', '‴'], 19: ['over', '⌢'], 20: ['over', '⌣'],
    21: ['strike', 'updiagonalstrike downdiagonalstrike'], 22: ['strike', 'updiagonalstrike'], 23: ['strike', 'downdiagonalstrike'],
    24: ['over', '⃜'], 25: ['under', '˙'], 26: ['under', '¨'], 27: ['under', '⃛'], 28: ['under', '⃜'], 29: ['underacc', '_'],
    30: ['underacc', '˜'], 31: ['underacc', '⌢'], 32: ['underacc', '⌣'], 33: ['under', '→'], 34: ['under', '←'], 35: ['under', '↔'],
    36: ['under', '⇁'], 37: ['under', '↽']
  };
  const COMBINING = { '⃗': '→', '⃖': '←', '⃡': '↔', '̂': '^', '̃': '˜', '̅': '¯', '̇': '˙', '̈': '¨', '⃐': '↼', '⃑': '⇀' };
  const OPEN_FENCE = '([{〈⟨⌊⌈〚|‖', CLOSE_FENCE = ')]}〉⟩⌋⌉〛|‖';
  const PAIRS = { '(': ')', '[': ']', '{': '}', '〈': '〉', '⟨': '⟩', '⌊': '⌋', '⌈': '⌉', '〚': '〛' };

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tok = (tag, text, attrs) => '<' + tag + Object.entries(attrs || {}).map(([k, v]) => ` ${k}='${v}'`).join('') + '>' + esc(text) + '</' + tag + '>';
  const item = (xml, kind = '', text = '') => ({ xml, kind, text });
  const mrow = items => items.length === 1 ? items[0].xml : '<mrow>' + items.map(i => i.xml).join('') + '</mrow>';
  const isLetter = ch => /^\p{L}/u.test(ch);
  // Python 的 str.isdigit()：含上標數字
  const isDigit = ch => ch.length > 0 && /^[\p{Nd}²³¹⁰⁴-⁹₀-₉]+$/u.test(ch);

  function Converter() {}
  Converter.prototype = {
    line(n) { if (!n || n.attrs.null) return []; return this.objects(n.children); },
    slot(n) {
      if (!n) return '<mrow></mrow>';
      if (n.kind === 'pile') return this.pile(n).xml;
      const items = this.line(n);
      return items.length ? mrow(items) : '<mrow></mrow>';
    },
    objects(nodes) {
      const out = [];
      let i = 0;
      while (i < nodes.length) {
        const n = nodes[i];
        if (n.kind === 'char') { i = this.chars(nodes, i, out); continue; }
        if (n.kind === 'tmpl') this.template(n, out);
        else if (n.kind === 'pile') out.push(this.pile(n));
        else if (n.kind === 'matrix') out.push(this.matrix(n));
        else if (n.kind === 'line') out.push(...this.line(n));
        i++;
      }
      return out;
    },
    text(n) {
      const c = n.attrs.mtcode;
      if (c == null) return '';
      if (c in SPACES) return SPACES[c];
      if (c in PUA) return PUA[c];
      if (c >= 0xE000 && c <= 0xF8FF) return styled(c) || '';
      return String.fromCodePoint(c);
    },
    digitAt(nodes, j) { return j < nodes.length && nodes[j].kind === 'char' && isDigit(this.text(nodes[j])); },
    chars(nodes, i, out) {
      const n = nodes[i], tf = n.attrs.typeface, ch = this.text(n);
      let j = i + 1;
      const same = pred => { let s = ch; while (j < nodes.length && nodes[j].kind === 'char' && pred(nodes[j])) { s += this.text(nodes[j]); j++; } return s; };
      if (tf === fnSPACE || n.attrs.mtcode in SPACES) { if (ch) out.push(item(tok('mtext', ch), 'space', ch)); return j; }
      if (tf === fnTEXT || tf === fnTEXT_FE) {
        const s = same(m => m.attrs.typeface === fnTEXT || m.attrs.typeface === fnTEXT_FE);
        out.push(item(tok('mtext', s), 'mtext', s)); return j;
      }
      if (isDigit(ch) || (ch === '.' && this.digitAt(nodes, j))) {
        let s = ch;
        while (j < nodes.length && nodes[j].kind === 'char') {
          const t = this.text(nodes[j]);
          if (isDigit(t) || (t === '.' && this.digitAt(nodes, j + 1) && !s.includes('.'))) { s += t; j++; } else break;
        }
        out.push(item(tok('mn', s), 'mn', s)); return j;
      }
      if (tf === fnFUNCTION && isLetter(ch)) {
        const s = same(m => m.attrs.typeface === fnFUNCTION && isLetter(this.text(m)) && !(m.options & OPT_CHAR_FUNC_START));
        out.push(item(tok('mi', s), 'func', s)); return j;
      }
      out.push(this.single(n, ch));
      return j;
    },
    single(n, ch) {
      if (!ch) return item('', 'empty');
      const emb = n.attrs.embell || [];
      let it;
      if (isLetter(ch) || [fnVARIABLE, fnLCGREEK, fnUCGREEK, fnVECTOR].includes(n.attrs.typeface)) it = item(tok('mi', ch), 'mi', ch);
      else if (isDigit(ch)) it = item(tok('mn', ch), 'mn', ch);
      else if ('()[]{}'.includes(ch)) it = item(tok('mo', ch, { stretchy: 'false' }), '([{'.includes(ch) ? 'open' : 'close', ch);
      else it = item(tok('mo', ch), OPEN_FENCE.includes(ch) ? 'open' : CLOSE_FENCE.includes(ch) ? 'close' : 'mo', ch);
      for (const e of emb) it = this.embellish(it, e);
      return it;
    },
    embellish(it, e) {
      const x = it.xml, k = EMB[e];
      if (!k) return it;
      const [how, ch] = k;
      let xml;
      if (how === 'sup') xml = `<msup>${x}${tok('mo', ch)}</msup>`;
      else if (how === 'pre') xml = `<mmultiscripts>${x}<mprescripts/><none/>${tok('mo', ch)}</mmultiscripts>`;
      else if (how === 'over') xml = `<mover accent='true'>${x}${tok('mo', ch)}</mover>`;
      else if (how === 'under') xml = `<munder>${x}${tok('mo', ch)}</munder>`;
      else if (how === 'underacc') xml = `<munder accentunder='true'>${x}${tok('mo', ch)}</munder>`;
      else xml = `<menclose notation='${ch}'>${x}</menclose>`;
      return item(xml, 'script');
    },
    template(n, out) {
      const sel = n.attrs.selector, v = n.attrs.variation;
      const subs = n.children.filter(c => c.kind === 'line' || c.kind === 'pile');
      const chars = n.children.filter(c => c.kind === 'char');
      const sub = k => k < subs.length ? subs[k] : null;
      if (sel === tmSUB || sel === tmSUP || sel === tmSUBSUP) {
        const lo = sel !== tmSUP ? this.slot(sub(0)) : null, hi = sel !== tmSUB ? this.slot(sub(1)) : null;
        if (v & 1) { out.push(item(`<mmultiscripts>{BASE}<mprescripts/>${lo || '<none/>'}${hi || '<none/>'}</mmultiscripts>`, 'prescript')); return; }
        const base = this.takeBase(out);
        const xml = sel === tmSUB ? `<msub>${base}${lo}</msub>` : sel === tmSUP ? `<msup>${base}${hi}</msup>` : `<msubsup>${base}${lo}${hi}</msubsup>`;
        out.push(item(xml, 'script')); return;
      }
      if (sel <= tmOBRACK || sel === tmINTERVAL) {
        const cs = chars.map(c => this.text(c));
        let left, right;
        if (sel === tmINTERVAL) [left, right] = [cs[0] || '', cs[1] || ''];
        else { left = v & 1 && cs.length ? cs.shift() : ''; right = v & 2 && cs.length ? cs.shift() : ''; }
        const body = this.slot(sub(0));
        out.push(item('<mrow>' + (left ? tok('mo', left) : '') + body + (right ? tok('mo', right) : '') + '</mrow>', 'fenced')); return;
      }
      if (sel === tmROOT) {
        if (v & 1 && sub(1) && !sub(1).attrs.null) out.push(item(`<mroot>${this.slot(sub(0))}${this.slot(sub(1))}</mroot>`, 'root'));
        else out.push(item(`<msqrt>${this.slot(sub(0))}</msqrt>`, 'root'));
        return;
      }
      if (sel === tmFRACT) {
        const num = this.slot(sub(0)), den = this.slot(sub(1));
        if (v & 2 && v & 4) out.push(item(`<mrow>${num}<mo>/</mo>${den}</mrow>`, 'frac'));
        else if (v & 2) out.push(item(`<mfrac bevelled='true'>${num}${den}</mfrac>`, 'frac'));
        else out.push(item(`<mfrac>${num}${den}</mfrac>`, 'frac'));
        return;
      }
      if (sel === tmUBAR || sel === tmOBAR) {
        const bar = sel === tmOBAR ? '¯' : '̲', t = sel === tmOBAR ? 'mover' : 'munder';
        let body = this.slot(sub(0));
        if (v & 1) body = `<${t}>${body}${tok('mo', bar, { stretchy: 'true' })}</${t}>`;
        const tg = sel === tmOBAR ? "mover accent='true'" : "munder accentunder='true'";
        out.push(item(`<${tg}>${body}${tok('mo', bar, { stretchy: 'true' })}</${t}>`, 'bar')); return;
      }
      if (sel === tmVEC || sel === tmTILDE || sel === tmHAT || sel === tmARC) {
        const body = this.slot(sub(0));
        let ch;
        if (sel === tmVEC) {
          ch = v & 8 ? '⇀' : ((v & 3) === 3 ? '↔' : v & 1 ? '←' : '→');
          if (v & 8 && v & 1 && !(v & 2)) ch = '↼';
        } else ch = { [tmTILDE]: '˜', [tmHAT]: '^', [tmARC]: '⌢' }[sel];
        if (chars.length) { const c = this.text(chars[0]); ch = (COMBINING[c] != null ? COMBINING[c] : c) || ch; }
        if (sel === tmVEC && v & 4) out.push(item(`<munder accentunder='true'>${body}${tok('mo', ch, { stretchy: 'true' })}</munder>`, 'accent'));
        else out.push(item(`<mover accent='true'>${body}${tok('mo', ch, { stretchy: 'true' })}</mover>`, 'accent'));
        return;
      }
      if (sel === tmHBRACE || sel === tmHBRACK) {
        const top = v & 1;
        const ch = sel === tmHBRACE ? (top ? '︷' : '︸') : (top ? '⎴' : '⎵');
        const body = this.slot(sub(0)), label = this.slot(sub(1)), t = top ? 'mover' : 'munder';
        out.push(item(`<${t}><${t}>${body}${tok('mo', ch, { stretchy: 'true' })}</${t}>${label}</${t}>`, 'hbrace')); return;
      }
      if (sel >= tmINTEG && sel <= tmLIM) { this.bigop(sel, v, subs, chars, out); return; }
      if (sel === tmARROW) {
        const ch = chars.length ? this.text(chars[0]) : '→';
        const top = this.slot(sub(0)), bot = this.slot(sub(1));
        if (v & 4 && v & 8) out.push(item(`<munderover>${tok('mo', ch)}${bot}${top}</munderover>`, 'mo'));
        else if (v & 4) out.push(item(`<mover>${tok('mo', ch)}${top}</mover>`, 'mo'));
        else if (v & 8) out.push(item(`<munder>${tok('mo', ch)}${bot}</munder>`, 'mo'));
        else out.push(item(tok('mo', ch), 'mo'));
        return;
      }
      if (sel === tmLDIV) {
        let body = `<menclose notation='longdiv'>${this.slot(sub(0))}</menclose>`;
        if (v & 1 && sub(1) && !sub(1).attrs.null) body = `<mtable><mtr><mtd columnalign='right'>${this.slot(sub(1))}</mtd></mtr><mtr><mtd columnalign='right'>${body}</mtd></mtr></mtable>`;
        out.push(item(body, 'ldiv')); return;
      }
      if (sel === tmDIRAC) {
        const l = this.slot(sub(0)), r = this.slot(sub(1));
        let s = '';
        if (v & 1) s += tok('mo', '〈') + l;
        s += tok('mo', '|');
        if (v & 2) s += r + tok('mo', '〉');
        out.push(item(`<mrow>${s}</mrow>`, 'fenced')); return;
      }
      if (sel === tmSTRIKE) {
        const notes = [];
        if (v & 1) notes.push('horizontalstrike');
        if (v & 2) notes.push('updiagonalstrike');
        if (v & 4) notes.push('downdiagonalstrike');
        out.push(item(`<menclose notation='${notes.join(' ') || 'updiagonalstrike'}'>${this.slot(sub(0))}</menclose>`, 'strike')); return;
      }
      if (sel === tmBOX) {
        let notes = v & 1 ? ['roundedbox'] : [];
        for (const [bit, name] of [[2, 'left'], [4, 'right'], [8, 'top'], [16, 'bottom']]) if (v & bit) notes.push(name);
        if (!(v & 1) && notes.length === 4) notes = ['box'];
        out.push(item(`<menclose notation='${notes.join(' ')}'>${this.slot(sub(0))}</menclose>`, 'box')); return;
      }
      out.push(item(subs.length ? mrow(subs.map(s => item(this.slot(s)))) : '', 'unknown'));
    },
    bigop(sel, v, subs, chars, out) {
      const body = subs.length ? this.slot(subs[0]) : '<mrow></mrow>';
      const lower = v & 0x10 && subs.length > 1 && !subs[1].attrs.null ? this.slot(subs[1]) : null;
      const upper = v & 0x20 && subs.length > 2 && !subs[2].attrs.null ? this.slot(subs[2]) : null;
      if (sel === tmLIM) {
        if (lower && upper) out.push(item(`<munderover>${body}${lower}${upper}</munderover>`, 'bigop'));
        else if (lower) out.push(item(`<munder>${body}${lower}</munder>`, 'bigop'));
        else if (upper) out.push(item(`<mover>${body}${upper}</mover>`, 'bigop'));
        else out.push(item(body, 'bigop'));
        return;
      }
      let ch = chars.length ? this.text(chars[0]) : ({ [tmINTEG]: '∫', [tmSUM]: '∑', [tmPROD]: '∏', [tmCOPROD]: '∐', [tmUNION]: '⋃', [tmINTER]: '⋂' }[sel] || '∫');
      if (sel === tmINTEG) {
        const k = (v & 3) || 1;
        ch = (!(v & 0xC) ? '∫∬∭' : '∮∯∰')[k - 1];
        if ((v & 0xC) === 0x8) ch = k === 1 ? '∲' : ch;
        else if ((v & 0xC) === 0xC) ch = k === 1 ? '∳' : ch;
      }
      let opx = tok('mo', ch);
      const under = v & 0x40;
      if (lower && upper) opx = under ? `<munderover>${opx}${lower}${upper}</munderover>` : `<msubsup>${opx}${lower}${upper}</msubsup>`;
      else if (lower) opx = under ? `<munder>${opx}${lower}</munder>` : `<msub>${opx}${lower}</msub>`;
      else if (upper) opx = under ? `<mover>${opx}${upper}</mover>` : `<msup>${opx}${upper}</msup>`;
      out.push(item(`<mrow>${opx}${body}</mrow>`, 'bigop'));
    },
    takeBase(out) {
      while (out.length && out[out.length - 1].kind === 'empty') out.pop();
      if (!out.length) return '<mrow></mrow>';
      const last = out[out.length - 1];
      if (last.kind === 'close' && Object.values(PAIRS).includes(last.text)) {
        const want = Object.keys(PAIRS).filter(k => PAIRS[k] === last.text);
        let depth = 0;
        for (let k = out.length - 1; k >= 0; k--) {
          const it = out[k];
          if (it.kind === 'close' && it.text === last.text) depth++;
          else if (it.kind === 'open' && want.includes(it.text)) {
            depth--;
            if (depth === 0) { const group = out.splice(k); return '<mrow>' + group.map(i => i.xml).join('') + '</mrow>'; }
          }
        }
      }
      out.pop();
      if (last.kind === 'func') return '<mrow>' + last.xml + '</mrow>';
      return last.xml;
    },
    pile(n) {
      const rows = n.children.filter(c => c.kind === 'line').map(c => this.slot(c));
      return item('<mtable>' + rows.map(r => `<mtr><mtd>${r}</mtd></mtr>`).join('') + '</mtable>', 'pile');
    },
    matrix(n) {
      const { rows, cols } = n.attrs;
      const cells = n.children.filter(c => c.kind === 'line' || c.kind === 'pile').map(c => this.slot(c));
      const trs = [];
      for (let r = 0; r < rows; r++) {
        let tds = '';
        for (let c = 0; c < cols; c++) tds += '<mtd>' + (r * cols + c < cells.length ? cells[r * cols + c] : '') + '</mtd>';
        trs.push('<mtr>' + tds + '</mtr>');
      }
      return item('<mtable>' + trs.join('') + '</mtable>', 'matrix');
    }
  };

  function convert(inline, records) {
    const c = new Converter();
    const items = [];
    for (const r of records) {
      if (r.kind === 'line') items.push(...c.line(r));
      else if (r.kind === 'pile') items.push(c.pile(r));
      else if (r.kind === 'matrix') items.push(c.matrix(r));
    }
    const out = [];
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (it.kind === 'prescript' && k + 1 < items.length) { out.push(item(it.xml.replace('{BASE}', items[k + 1].xml), 'script')); k++; continue; }
      out.push(it);
    }
    return "<math xmlns='http://www.w3.org/1998/Math/MathML'" + (inline ? '' : " display='block'") + '><mrow>' + out.map(i => i.xml).join('') + '</mrow></math>';
  }

  // OLE 物件（oleObject*.bin）→ MathML
  function oleToMathml(buf) {
    const streams = readStreams(buf);
    const eq = streams['Equation Native'];
    if (!eq) throw new Error('不是 MathType 物件（沒有 Equation Native）');
    const hl = eq[0] | (eq[1] << 8);
    const { inline, records } = parseMtef(eq.subarray(hl));
    return convert(inline, records);
  }

  const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  // MathML → LaTeX（經過 Word 數學式）
  function mathmlToTex(mml) {
    const omml = root.vitoolsOmml.toOmml(mml);
    const doc = new DOMParser().parseFromString(`<m:oMath xmlns:m="${M}" xmlns:w="${W}">${omml}</m:oMath>`, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('OMML 讀不懂');
    return root.vitoolsOmmlTex.toTex(doc.documentElement);
  }

  // Word 檔（JSZip）裡所有 MathType 物件 → { r:id: LaTeX }；轉不成的不放（照舊沒有字）
  async function texMap(zip, documentXml) {
    const ids = new Set();
    for (const m of documentXml.matchAll(/<o:OLEObject\b[^>]*>/g)) {
      if (!/ProgID="Equation\.DSMT/.test(m[0])) continue;
      const id = /r:id="([^"]+)"/.exec(m[0]);
      if (id) ids.add(id[1]);
    }
    const map = {}, failed = [];
    if (!ids.size) return { map, count: 0, failed };
    const relsFile = zip.file('word/_rels/document.xml.rels');
    const rels = relsFile ? await relsFile.async('string') : '';
    const target = {};
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /Id="([^"]+)"/.exec(m[0]), t = /Target="([^"]+)"/.exec(m[0]);
      if (id && t) target[id[1]] = t[1];
    }
    for (const id of ids) {
      const t = target[id];
      const f = t && zip.file(t.startsWith('/') ? t.slice(1) : 'word/' + t.replace(/^\.\//, ''));
      if (!f) { failed.push(id); continue; }
      try { map[id] = mathmlToTex(oleToMathml(await f.async('uint8array'))); }
      catch (e) { failed.push(id + '：' + (e.message || e)); }
    }
    return { map, count: ids.size, failed };
  }

  const api = { readStreams, parseMtef, convert, oleToMathml, mathmlToTex, texMap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.vitoolsMathType = api;
})(typeof window !== 'undefined' ? window : globalThis);

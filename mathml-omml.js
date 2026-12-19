// MathML（MathJax tex2mml 產生的）→ Word 數學式 OMML（m: 命名空間的字串，沒有外層 <m:oMath>）
// 結構照 Microsoft 365 Word 自己用 LaTeX 建出來的寫法（nemethWord 驗證過，Office 2024 也讀得懂）：
//   \overrightarrow{AB}、⇀、↔ → 上方群組字元 groupChr；\vec{a}、\hat{a} → 重音 acc；
//   \overline → bar；\overset{\frown}、\overset{X}{Y} → 上方極限 limUpp；
//   \left( … \right)、cases、矩陣 → 括號 d（＋矩陣 m）；sin、log → func；∑、∫ → nary
// 給 vtdoc-docx.js 用；docs/notes/vtdoc-docx.md
(function (root) {
  'use strict';

  const INVIS = /[\u2061-\u2064\u200b]/g;
  // 大型運算子（後面那個元素是它的作用對象）
  const NARY = new Set(['∑', '∏', '∐', '∫', '∬', '∭', '∮', '∯', '∰', '⋃', '⋂', '⋁', '⋀', '⨁', '⨂', '⨀']);
  // 上方／下方的群組字元（箭頭、大括號）
  const GROUP = new Set(['→', '←', '↔', '⇀', '↼', '⇁', '↽', '⇒', '⇐', '⇔', '⟶', '⟵', '⟷', '⏞', '⏟', '︷', '︸']);
  // 重音：MathML 的記號 → OMML 用的組合字元
  const ACC = {
    '^': '\u0302', 'ˆ': '\u0302', '\u0302': '\u0302', '~': '\u0303', '˜': '\u0303', '\u0303': '\u0303',
    '˙': '\u0307', '\u0307': '\u0307', '¨': '\u0308', '\u0308': '\u0308', 'ˇ': '\u030c', '\u030c': '\u030c',
    '˘': '\u0306', '\u0306': '\u0306', '´': '\u0301', 'ˊ': '\u0301', '\u0301': '\u0301', '`': '\u0300', 'ˋ': '\u0300',
    '\u0300': '\u0300', '→': '\u20d7', '\u20d7': '\u20d7', '⃗': '\u20d7', '°': '\u030a', '˚': '\u030a'
  };
  // 上下橫線
  const BAR = new Set(['―', '¯', '‾', '_', '\u0305', '\u0332', '─', '—', '-', '−']);

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function tag(el) { return (el.localName || el.nodeName || '').toLowerCase().replace(/^m:/, ''); }
  function kids(el) { return [...el.children]; }
  function text(el) { return (el.textContent || '').replace(INVIS, '').trim(); }

  // 一段字：sty p 直立、b 粗體、bi 粗斜體；nor 一般文字（\text{}）
  function run(t, o = {}) {
    if (!t) return '';
    let pr = '';
    if (o.scr) pr += `<m:scr m:val="${o.scr}"/>`;
    if (o.sty) pr += `<m:sty m:val="${o.sty}"/>`;
    if (o.nor) pr += '<m:nor/>';
    // 標題（題幹）、表頭是粗體，數學式會跟著變粗，MathCAT 念成「粗斜體 x」、線段念「橫線」：不是粗體的字明寫不要粗體
    const wp = o.sty === 'b' || o.sty === 'bi' ? '' : '<w:rPr><w:b w:val="0"/><w:bCs w:val="0"/></w:rPr>';
    return `<m:r>${pr ? '<m:rPr>' + pr + '</m:rPr>' : ''}${wp}<m:t xml:space="preserve">${esc(t)}</m:t></m:r>`;
  }

  function variant(el) {
    const v = el.getAttribute('mathvariant') || '';
    const o = {};
    if (/bold/.test(v)) o.sty = /italic/.test(v) ? 'bi' : 'b';
    else if (v === 'normal') o.sty = 'p';
    if (/double-struck/.test(v)) o.scr = 'double-struck';
    else if (/fraktur/.test(v)) o.scr = 'fraktur';
    else if (/script/.test(v)) o.scr = 'script';
    else if (/sans-serif/.test(v)) o.scr = 'sans-serif';
    else if (/monospace/.test(v)) o.scr = 'monospace';
    return o;
  }

  // 一個元素是不是「空的」（隱藏的佔位，例：\ce 的 mphantom）
  function isEmpty(el) {
    const t = tag(el);
    if (t === 'mphantom' || t === 'mspace' || t === 'none') return true;
    if (t === 'mo' || t === 'mi' || t === 'mn' || t === 'mtext') return !text(el);
    if (!el.children.length) return true;
    return kids(el).every(isEmpty);
  }

  // 單一的字（mi／mo 等，可能包在 mrow 裡）
  function single(el) {
    while (el && (tag(el) === 'mrow' || tag(el) === 'mstyle') && el.children.length === 1) el = el.children[0];
    return el;
  }
  function opChar(el) {
    const s = single(el);
    return s && (tag(s) === 'mo' || tag(s) === 'mi') ? text(s) : null;
  }

  // 一串元素 → OMML；處理「函數名稱＋U+2061＋對象」、大型運算子與 lim 的對象、底是空的上下標
  function seq(list) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      const t = tag(el);
      // 函數：前一個是名稱（sin、sin²、log₂），後一個是對象
      if (t === 'mo' && /^\u2061$/.test(el.textContent)) {
        if (out.length && i + 1 < list.length) {
          const name = out.pop();
          const arg = conv(list[++i]);
          out.push(`<m:func><m:fName>${name}</m:fName><m:e>${arg}</m:e></m:func>`);
        }
        continue;
      }
      // 上下標的底是空的（\ce{H2O} 的 2）：接在前一個上
      if ((t === 'msub' || t === 'msup' || t === 'msubsup') && el.children[0] && isEmpty(el.children[0]) && out.length) {
        const base = out.pop();
        out.push(script(t, base, el));
        continue;
      }
      // 大型運算子：作用對象是後面那一個元素
      const nk = naryKind(el);
      if (nk) {
        const arg = i + 1 < list.length ? conv(list[++i]) : '';
        out.push(nary(el, nk, arg));
        continue;
      }
      // lim、max、min：limLow 當函數名稱，後面那一個是對象
      if ((t === 'munder' || t === 'munderover') && isWordOp(el.children[0]) && i + 1 < list.length) {
        const name = conv(el);
        const arg = conv(list[++i]);
        out.push(`<m:func><m:fName>${name}</m:fName><m:e>${arg}</m:e></m:func>`);
        continue;
      }
      const c = conv(el);
      if (c) out.push(c);
    }
    return out.join('');
  }

  function isWordOp(el) {
    const s = single(el);
    return !!s && (tag(s) === 'mo' || tag(s) === 'mi') && /^[A-Za-z]{2,}$/.test(text(s));
  }

  function naryKind(el) {
    const t = tag(el);
    if (!/^(munderover|munder|mover|msubsup|msub|msup)$/.test(t)) {
      return (t === 'mo' && NARY.has(text(el))) ? 'plain' : null;
    }
    const c = opChar(el.children[0]);
    return c && NARY.has(c) ? t : null;
  }

  function nary(el, kind, arg) {
    let chr, sub = '', sup = '', loc = 'undOvr';
    if (kind === 'plain') chr = text(el);
    else {
      chr = opChar(el.children[0]);
      const [, a, b] = kids(el);
      if (kind === 'munderover' || kind === 'msubsup') { sub = conv(a); sup = conv(b); }
      else if (kind === 'munder' || kind === 'msub') sub = conv(a);
      else sup = conv(a);
      if (/^ms/.test(kind)) loc = 'subSup';
    }
    if (/[∫∬∭∮∯∰]/.test(chr) && kind !== 'munderover' && kind !== 'munder' && kind !== 'mover') loc = 'subSup';
    let pr = `<m:chr m:val="${esc(chr)}"/><m:limLoc m:val="${loc}"/>`;
    if (!sub) pr += '<m:subHide m:val="1"/>';
    if (!sup) pr += '<m:supHide m:val="1"/>';
    return `<m:nary><m:naryPr>${pr}</m:naryPr><m:sub>${sub}</m:sub><m:sup>${sup}</m:sup><m:e>${arg}</m:e></m:nary>`;
  }

  function script(t, base, el) {
    const [, a, b] = kids(el);
    if (t === 'msub') return `<m:sSub><m:e>${base}</m:e><m:sub>${conv(a)}</m:sub></m:sSub>`;
    if (t === 'msup') return `<m:sSup><m:e>${base}</m:e><m:sup>${conv(a)}</m:sup></m:sSup>`;
    return `<m:sSubSup><m:e>${base}</m:e><m:sub>${conv(a)}</m:sub><m:sup>${conv(b)}</m:sup></m:sSubSup>`;
  }

  // 括號：mrow 的頭尾是 \left \right（MathJax 標 OPEN／CLOSE）或 fence
  function fenced(el) {
    const c = kids(el);
    if (c.length < 2) return null;
    const a = c[0], z = c[c.length - 1];
    if (tag(a) !== 'mo' || tag(z) !== 'mo') return null;
    const open = a.getAttribute('data-mjx-texclass') === 'OPEN' || a.getAttribute('fence') === 'true';
    const close = z.getAttribute('data-mjx-texclass') === 'CLOSE' || z.getAttribute('fence') === 'true';
    if (!(open && close) && el.getAttribute('data-mjx-texclass') !== 'INNER') return null;
    if (!(open || close)) return null;
    return { beg: text(a), end: text(z), body: c.slice(1, -1) };
  }

  function delim(beg, end, inner) {
    return `<m:d><m:dPr><m:begChr m:val="${esc(beg)}"/><m:endChr m:val="${esc(end)}"/></m:dPr><m:e>${inner}</m:e></m:d>`;
  }

  function table(el) {
    const rows = kids(el).filter(r => /^(mtr|mlabeledtr)$/.test(tag(r)));
    const cells = rows.map(r => {
      let c = kids(r).filter(d => tag(d) === 'mtd');
      if (tag(r) === 'mlabeledtr') c = c.slice(1);   // 第一格是編號
      return c;
    });
    const n = Math.max(1, ...cells.map(c => c.length));
    const al = (el.getAttribute('columnalign') || '').split(/\s+/).filter(Boolean);
    let mcs = '';
    for (let j = 0; j < n; j++) {
      const a = al[Math.min(j, al.length - 1)] || 'center';
      mcs += `<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${a === 'left' ? 'left' : a === 'right' ? 'right' : 'center'}"/></m:mcPr></m:mc>`;
    }
    const mr = cells.map(c => {
      let s = '';
      for (let j = 0; j < n; j++) s += `<m:e>${c[j] ? seq(kids(c[j])) : ''}</m:e>`;
      return `<m:mr>${s}</m:mr>`;
    }).join('');
    return `<m:m><m:mPr><m:mcs>${mcs}</m:mcs></m:mPr>${mr}</m:m>`;
  }

  function over(el) {
    const [base, mark] = kids(el);
    const c = opChar(mark);
    const b = conv(base);
    const stretchy = single(mark) && single(mark).getAttribute('stretchy');
    if (c && BAR.has(c)) return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${b}</m:e></m:bar>`;
    // \vec{a}（MathJax 標 stretchy="false"）→ 重音；\overrightarrow → 群組字元
    if (c === '→' && stretchy === 'false') return acc('\u20d7', b);
    if (c && GROUP.has(c)) return `<m:groupChr><m:groupChrPr><m:chr m:val="${esc(c)}"/><m:pos m:val="top"/><m:vertJc m:val="bot"/></m:groupChrPr><m:e>${b}</m:e></m:groupChr>`;
    if (c && ACC[c]) return acc(ACC[c], b);
    return `<m:limUpp><m:e>${b}</m:e><m:lim>${conv(mark)}</m:lim></m:limUpp>`;
  }
  function under(el) {
    const [base, mark] = kids(el);
    const c = opChar(mark);
    const b = conv(base);
    if (c && BAR.has(c)) return `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>${b}</m:e></m:bar>`;
    if (c && GROUP.has(c)) return `<m:groupChr><m:groupChrPr><m:chr m:val="${esc(c)}"/><m:pos m:val="bot"/><m:vertJc m:val="top"/></m:groupChrPr><m:e>${b}</m:e></m:groupChr>`;
    return `<m:limLow><m:e>${b}</m:e><m:lim>${conv(mark)}</m:lim></m:limLow>`;
  }
  function acc(chr, b) { return `<m:acc><m:accPr><m:chr m:val="${esc(chr)}"/></m:accPr><m:e>${b}</m:e></m:acc>`; }

  function conv(el) {
    if (!el) return '';
    const t = tag(el);
    switch (t) {
      case 'math': case 'mstyle': case 'mpadded': case 'merror':
        return seq(kids(el));
      case 'semantics':
        return el.children[0] ? conv(el.children[0]) : '';
      case 'annotation': case 'annotation-xml': case 'mphantom': case 'none': case 'mprescripts':
        return '';
      case 'mrow': {
        const f = fenced(el);
        if (f) return delim(f.beg, f.end, seq(f.body));
        return seq(kids(el));
      }
      case 'mfenced': {
        const sep = el.getAttribute('separators');
        const parts = kids(el).map(conv);
        const inner = parts.join(sep === '' ? '' : run(sep ? sep[0] : ','));
        return delim(el.getAttribute('open') ?? '(', el.getAttribute('close') ?? ')', inner);
      }
      case 'mi': {
        const s = text(el);
        const o = variant(el);
        if (!o.sty && s.length > 1 && /^[A-Za-z]+$/.test(s)) o.sty = 'p';   // sin、log：直立
        return run(s, o);
      }
      case 'mn': return run(text(el), variant(el));
      case 'mo': {
        const s = (el.textContent || '').replace(INVIS, '');
        // 符號一律標直立（同 Word 自己建的運算符號）：屬性跟數字不同，Word 存檔時才不會把「0」「,」「6」併成一段，
        // 轉回 MathML 時「0,6」被當成千分位的一個數（(0 , 6)、3 , 6 , 9 的點字少了空方與數字記號）
        return s.trim() ? run(s.trim(), { sty: 'p' }) : '';
      }
      case 'mtext': case 'ms': {
        const s = (el.textContent || '').replace(INVIS, '');
        return s ? run(s, { sty: 'p', nor: true }) : '';
      }
      case 'mspace': {
        const w = parseFloat(el.getAttribute('width') || '0');
        return w >= 0.25 ? run(' ') : '';
      }
      case 'mfrac': {
        const [a, b] = kids(el);
        const lt = el.getAttribute('linethickness');
        const pr = lt != null && parseFloat(lt) === 0 ? '<m:fPr><m:type m:val="noBar"/></m:fPr>'
          : el.getAttribute('bevelled') === 'true' ? '<m:fPr><m:type m:val="skw"/></m:fPr>' : '';
        return `<m:f>${pr}<m:num>${conv(a)}</m:num><m:den>${conv(b)}</m:den></m:f>`;
      }
      case 'msqrt':
        return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${seq(kids(el))}</m:e></m:rad>`;
      case 'mroot': {
        const [b, d] = kids(el);
        return `<m:rad><m:deg>${conv(d)}</m:deg><m:e>${conv(b)}</m:e></m:rad>`;
      }
      case 'msub': case 'msup': case 'msubsup':
        return script(t, conv(el.children[0]), el);
      case 'mover': {
        const nk = naryKind(el);
        if (nk) return nary(el, nk, '');
        return over(el);
      }
      case 'munder': {
        const nk = naryKind(el);
        if (nk) return nary(el, nk, '');
        return under(el);
      }
      case 'munderover': {
        const nk = naryKind(el);
        if (nk) return nary(el, nk, '');
        const [b, u, o] = kids(el);
        return `<m:limUpp><m:e><m:limLow><m:e>${conv(b)}</m:e><m:lim>${conv(u)}</m:lim></m:limLow></m:e><m:lim>${conv(o)}</m:lim></m:limUpp>`;
      }
      case 'mtable':
        return table(el);
      case 'menclose': {
        const inner = seq(kids(el));
        const n = el.getAttribute('notation') || '';
        if (/box|roundedbox/.test(n)) return `<m:borderBox><m:e>${inner}</m:e></m:borderBox>`;
        if (/top/.test(n)) return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${inner}</m:e></m:bar>`;
        if (/bottom/.test(n)) return `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>${inner}</m:e></m:bar>`;
        if (/radical/.test(n)) return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${inner}</m:e></m:rad>`;
        return inner;
      }
      case 'mmultiscripts': {
        const c = kids(el);
        const pi = c.findIndex(x => tag(x) === 'mprescripts');
        const base = conv(c[0]);
        if (pi > 0 && c[pi + 1]) {
          return `<m:sPre><m:sub>${conv(c[pi + 1])}</m:sub><m:sup>${conv(c[pi + 2])}</m:sup><m:e>${base}</m:e></m:sPre>`;
        }
        if (c[1]) return `<m:sSubSup><m:e>${base}</m:e><m:sub>${conv(c[1])}</m:sub><m:sup>${conv(c[2])}</m:sup></m:sSubSup>`;
        return base;
      }
      default:
        return el.children.length ? seq(kids(el)) : run(text(el));
    }
  }

  // MathML 元素或字串 → OMML（m:oMath 裡面的內容）
  function toOmml(mml) {
    let el = mml;
    if (typeof mml === 'string') {
      const doc = new DOMParser().parseFromString(mml, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('MathML 讀不懂');
      el = doc.documentElement;
    }
    return conv(el);
  }

  const api = { toOmml, esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.vitoolsOmml = api;
})(typeof window !== 'undefined' ? window : globalThis);

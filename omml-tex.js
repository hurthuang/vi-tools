// Word 數學式 OMML（<m:oMath> 元素）→ LaTeX
// 版面整理開 Word 檔時用（shared.js docxParagraphText 在 { math: true } 時呼叫）；跟 mathml-omml.js 反方向，
// 寫法照版面整理其他地方的 LaTeX：線段 \overline、弧 \overset{\frown}、射線 \overrightarrow、
// 向量 ⇀ \overset{\rightharpoonup}、撇號 A'、聯立 cases。docs/notes/docx-exam.md
(function (root) {
  'use strict';

  // 字元 → LaTeX 指令
  const SYM = {
    '×': '\\times', '÷': '\\div', '±': '\\pm', '∓': '\\mp', '⋅': '\\cdot', '·': '\\cdot', '∙': '\\bullet', '•': '\\bullet', '∗': '*',
    '≤': '\\le', '≥': '\\ge', '≦': '\\leqq', '≧': '\\geqq', '≠': '\\ne', '≈': '\\approx', '≒': '\\fallingdotseq',
    '≡': '\\equiv', '≅': '\\cong', '∼': '\\sim', '≃': '\\simeq', '∝': '\\propto', '≪': '\\ll', '≫': '\\gg',
    '∞': '\\infty', '∂': '\\partial', '∇': '\\nabla', '∅': '\\varnothing', '∈': '\\in', '∉': '\\notin', '∋': '\\ni',
    '⊂': '\\subset', '⊃': '\\supset', '⊆': '\\subseteq', '⊇': '\\supseteq', '⊄': '\\not\\subset', '∪': '\\cup', '∩': '\\cap',
    '∀': '\\forall', '∃': '\\exists', '¬': '\\neg', '∧': '\\land', '∨': '\\lor', '⇒': '\\Rightarrow', '⇔': '\\Leftrightarrow',
    '⇐': '\\Leftarrow', '→': '\\rightarrow', '←': '\\leftarrow', '↔': '\\leftrightarrow', '↑': '\\uparrow', '↓': '\\downarrow',
    '∴': '\\therefore', '∵': '\\because', '∠': '\\angle', '△': '\\triangle', '∆': '\\triangle', '⊥': '\\perp',
    '∥': '\\parallel', '∦': '\\nparallel', '⊙': '\\odot', '°': '^{\\circ}', '∘': '\\circ', '…': '\\ldots', '⋯': '\\cdots',
    '⋮': '\\vdots', '⋱': '\\ddots', '′': "'", '″': "''", '‴': "'''", '−': '-', '∣': '|', '∤': '\\nmid',
    '□': '\\square', '■': '\\blacksquare', '◯': '\\bigcirc', '○': '\\bigcirc', '⌢': '\\frown', '⇀': '\\rightharpoonup',
    '⟨': '\\langle', '⟩': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '‖': '\\|',
    '{': '\\{', '}': '\\}', '%': '\\%', '#': '\\#', '&': '\\&', '$': '\\$', '_': '\\_', '\\': '\\backslash',
    '~': '\\sim', '^': '\\hat{}', 'ℝ': '\\mathbb{R}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}', 'ℚ': '\\mathbb{Q}', 'ℂ': '\\mathbb{C}',
    'ℓ': '\\ell', 'ℏ': '\\hbar',
    // 單獨出現的組合字元（MathType 把向量 ⇀ 寫成 U+20D1 放在字上面）
    '\u20d1': '\\rightharpoonup', '\u20d7': '\\rightarrow', '\u20d6': '\\leftarrow', '\u20e1': '\\leftrightarrow', '\u20d0': '\\leftharpoonup', '\u2061': '', '\u2062': '', '\u2063': '', '\u2064': '', '\u200b': ''
  };
  const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho varsigma sigma tau upsilon phi chi psi omega'.split(' ');
  for (let i = 0; i < 25; i++) {
    const lo = String.fromCharCode(0x3B1 + i), up = String.fromCharCode(0x391 + i);
    const n = GREEK[i];
    if (n === 'varsigma') continue;
    SYM[lo] = '\\' + n;
    if (i !== 17) SYM[up] = /^(alpha|beta|epsilon|zeta|eta|iota|kappa|mu|nu|omicron|rho|tau|chi)$/.test(n)
      ? 'ABEZHIKMNOPTX'['alpha beta epsilon zeta eta iota kappa mu nu omicron rho tau chi'.split(' ').indexOf(n)]
      : '\\' + n[0].toUpperCase() + n.slice(1);
  }
  SYM['ϕ'] = '\\phi'; SYM['φ'] = '\\varphi'; SYM['ε'] = '\\varepsilon'; SYM['ϵ'] = '\\epsilon'; SYM['ϑ'] = '\\vartheta';

  // 函數名稱（直立的字）
  const FUNC = new Set('sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln lg exp lim max min sup inf det gcd deg dim ker arg mod'.split(' '));
  // 大型運算子
  const NARY = { '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint',
    '⋃': '\\bigcup', '⋂': '\\bigcap', '⋁': '\\bigvee', '⋀': '\\bigwedge', '⨁': '\\bigoplus', '⨂': '\\bigotimes', '⨀': '\\bigodot' };
  // 重音（組合字元）
  const ACC = { '\u0302': '\\hat', '\u0303': '\\tilde', '\u0307': '\\dot', '\u0308': '\\ddot', '\u030c': '\\check',
    '\u0306': '\\breve', '\u0301': '\\acute', '\u0300': '\\grave', '\u20d7': '\\vec', '\u0304': '\\bar', '\u0305': '\\overline',
    '\u030a': '\\mathring', '\u20d6': '\\overleftarrow', '\u20e1': '\\overleftrightarrow', '^': '\\hat', '~': '\\tilde', '¯': '\\overline' };
  // 上方、下方的群組字元
  const GROUP_TOP = { '→': '\\overrightarrow', '⟶': '\\overrightarrow', '←': '\\overleftarrow', '↔': '\\overleftrightarrow',
    '⏞': '\\overbrace', '︷': '\\overbrace' };
  const GROUP_BOT = { '⏟': '\\underbrace', '︸': '\\underbrace', '→': '\\underrightarrow', '←': '\\underleftarrow' };
  // 括號
  const FENCE = { '(': '(', ')': ')', '[': '[', ']': ']', '{': '\\{', '}': '\\}', '|': '|', '‖': '\\|', '⟨': '\\langle',
    '⟩': '\\rangle', '〈': '\\langle', '〉': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '': '.' };

  const tag = el => el.localName || '';
  const kids = el => Array.from(el.childNodes).filter(n => n.nodeType === 1);
  const child = (el, name) => el && kids(el).find(c => tag(c) === name) || null;
  // 屬性 m:val（命名空間前綴不一定是 m:）
  function val(el) {
    if (!el) return null;
    for (const a of Array.from(el.attributes || [])) if (a.localName === 'val') return a.value;
    return null;
  }
  const prop = (pr, name) => val(child(pr, name));
  const on = (pr, name) => { const c = child(pr, name); if (!c) return false; const v = val(c); return v == null || /^(1|on|true)$/.test(v); };

  // 兩段 LaTeX 接起來：指令後面接字母要空一格（\times x，不是 \timesx）
  function cat(parts) {
    let out = '';
    for (const p of parts) {
      if (!p) continue;
      if (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(p)) out += ' ';
      out += p;
    }
    return out;
  }
  // 當上下標的底、或指令參數時要不要加大括號
  function group(s) {
    s = s.trim();
    // 括號的左半在數學式外面（老師打成「(」＋數學式「½)²」）：不加大括號，上標接在「)」上，shared.js 再把「(」收進來
    if (/\)$/.test(s) && parenDepth(s) < 0) return s;
    if (s.length === 1 || /^\\[A-Za-z]+$/.test(s) || /^\{.*\}$/.test(s) && balanced(s.slice(1, -1))) return s;
    return '{' + s + '}';
  }
  function balanced(s) {
    let d = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\') { i++; continue; }
      if (s[i] === '{') d++;
      else if (s[i] === '}' && --d < 0) return false;
    }
    return d === 0;
  }
  const arg = s => '{' + s.trim() + '}';
  // 小括號深度（右括號比左括號多時是負的）
  function parenDepth(s) {
    let d = 0, min = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\') { i++; continue; }
      if (s[i] === '(') d++;
      else if (s[i] === ')') min = Math.min(min, --d);
    }
    return min;
  }

  // 一段字
  function run(r) {
    const pr = child(r, 'rPr');
    let t = kids(r).filter(c => tag(c) === 't').map(c => c.textContent).join('');
    if (!t) return '';
    // 一般文字裡只有數字、運算符號（MathType 用文字字體打的「= 」「4」）：當算式，等號前後的空方才對
    // 希臘字母、幾何與數學符號（π、△、∠、°、∞）、〔〕 也是（方程式 3.0、MathType 常用文字字體打；包成 \text 數學點字轉不了）
    const plainMath = /^[\s0-9.,=+\-−×÷<>≤≥≠()\[\]\/:〔〕\u0391-\u03a9\u03b1-\u03c9∠⊥∥△∆°′″±∓∞√∴∵≅∼≈∈∉⊂⊃⊆⊇∪∩⋯…]+$/.test(t);
    if (plainMath) t = t.replace(/〔/g, '[').replace(/〕/g, ']');
    if (!plainMath && (pr && child(pr, 'nor') || /[\u3000-\u9fff\uff01-\uff5e]/.test(t) && !/^[\s\uff08\uff09（）]*$/.test(t))) {
      // 一般文字、中文：\text{}
      // \text{} 裡的字照原樣（MathJax 不處理裡面的指令）；大括號沒配對才換成全形
      const s = balanced(t) ? t : t.replace(/\{/g, '｛').replace(/\}/g, '｝');
      return s.trim() ? '\\text{' + s + '}' : '';
    }
    const sty = pr ? prop(pr, 'sty') : null, scr = pr ? prop(pr, 'scr') : null;
    let out = '';
    // 直立的字母：函數名稱 \sin、其他 \mathrm{cm}
    const letters = (s) => {
      if (sty === 'p' && /^[A-Za-z]+$/.test(s)) return FUNC.has(s) ? '\\' + s : '\\mathrm{' + s + '}';
      return s;
    };
    const parts = [];
    let buf = '';
    const flush = () => { if (buf) { parts.push(letters(buf)); buf = ''; } };
    for (const ch of t) {
      if (/[A-Za-z]/.test(ch)) { buf += ch; continue; }
      flush();
      if (/\s/.test(ch)) continue;
      parts.push(SYM[ch] != null ? SYM[ch] : ch);
    }
    flush();
    out = cat(parts);
    if (scr === 'double-struck') out = '\\mathbb' + arg(out);
    else if (scr === 'script') out = '\\mathcal' + arg(out);
    else if (scr === 'fraktur') out = '\\mathfrak' + arg(out);
    if (sty === 'b') out = '\\mathbf' + arg(out);
    else if (sty === 'bi') out = '\\boldsymbol' + arg(out);
    return out;
  }

  // 一串元素
  function seq(el) {
    if (!el) return '';
    const parts = [];
    for (const c of kids(el)) {
      const s = conv(c);
      if (s && /^'+$/.test(s) && parts.length) { parts[parts.length - 1] += s; continue; }
      parts.push(s);
    }
    return cat(parts);
  }

  // 上標是撇號（A′；Word 存檔後是 '）
  function primeSup(sup) {
    const t = (sup.textContent || '').trim();
    if (/^[′'″‴]+$/.test(t)) return t.replace(/″/g, "''").replace(/‴/g, "'''").replace(/′/g, "'");
    return null;
  }

  function delim(el) {
    const pr = child(el, 'dPr');
    // 全形括號（（－3）、｜x｜）當成半形：不然寫成 \left（ 畫不出來，算式也會在全形括號那裡被拆開
    const half = c => ({ '（': '(', '）': ')', '［': '[', '］': ']', '｛': '{', '｝': '}', '｜': '|' })[c] || c;
    const beg = half(pr && child(pr, 'begChr') ? val(child(pr, 'begChr')) ?? '' : '(');
    const end = half(pr && child(pr, 'endChr') ? val(child(pr, 'endChr')) ?? '' : ')');
    const sep = pr && child(pr, 'sepChr') ? val(child(pr, 'sepChr')) ?? '' : '|';
    const es = kids(el).filter(c => tag(c) === 'e');
    // 只有一個矩陣：cases、pmatrix…
    if (es.length === 1) {
      const ek = kids(es[0]);
      if (ek.length === 1 && tag(ek[0]) === 'm') {
        const env = beg === '{' && end === '' ? 'cases' : beg === '(' && end === ')' ? 'pmatrix'
          : beg === '[' && end === ']' ? 'bmatrix' : beg === '|' && end === '|' ? 'vmatrix'
          : beg === '‖' && end === '‖' ? 'Vmatrix' : beg === '{' && end === '}' ? 'Bmatrix' : null;
        if (env) return matrix(ek[0], env);
      }
      // Word 自己打的聯立方程式：{ ＋方程式陣列
      if (ek.length === 1 && tag(ek[0]) === 'eqArr' && beg === '{' && end === '') {
        return '\\begin{cases}' + kids(ek[0]).filter(c => tag(c) === 'e').map(seq).join(' \\\\ ') + '\\end{cases}';
      }
      // 二項式：( 沒有分數線的分數 )
      if (ek.length === 1 && tag(ek[0]) === 'f' && beg === '(' && end === ')' && prop(child(ek[0], 'fPr'), 'type') === 'noBar') {
        return '\\binom' + arg(seq(child(ek[0], 'num'))) + arg(seq(child(ek[0], 'den')));
      }
    }
    const inner = es.map(seq).join(sep ? (FENCE[sep] || sep) : '');
    const b = FENCE[beg] ?? beg, z = FENCE[end] ?? end;
    // 一般的小括號、中括號、絕對值照原樣寫；大括號只有一邊、其他符號用 \left \right
    if (/^[([|]$/.test(beg) && /^[)\]|]$/.test(end) || beg === '{' && end === '}') return b + inner + z;
    return '\\left' + b + ' ' + inner + ' \\right' + z;
  }

  function matrix(el, env) {
    const rows = kids(el).filter(c => tag(c) === 'mr').map(r => kids(r).filter(c => tag(c) === 'e').map(seq).join(' & '));
    if (!env) {
      // 對齊方式：全部靠左寫成 array{l…}
      const mcs = child(child(el, 'mPr'), 'mcs');
      const jc = mcs ? kids(mcs).map(mc => prop(child(mc, 'mcPr'), 'mcJc') || 'center') : [];
      const n = Math.max(1, ...kids(el).filter(c => tag(c) === 'mr').map(r => kids(r).filter(c => tag(c) === 'e').length));
      if (jc.length && jc.some(j => j !== 'center')) {
        const cols = Array.from({ length: n }, (_, i) => (jc[Math.min(i, jc.length - 1)] || 'c')[0].replace('c', 'c'));
        return '\\begin{array}{' + cols.join('') + '}' + rows.join(' \\\\ ') + '\\end{array}';
      }
      env = 'matrix';
    }
    return '\\begin{' + env + '}' + rows.join(' \\\\ ') + '\\end{' + env + '}';
  }

  function conv(el) {
    switch (tag(el)) {
      case 'r': return run(el);
      case 'oMath': case 'e': case 'num': case 'den': case 'sub': case 'sup': case 'deg': case 'lim': case 'fName':
      case 'box': case 'argPr': return seq(el);
      case 'oMathPara': return kids(el).filter(c => tag(c) === 'oMath').map(seq).join(' \\\\ ');
      case 'f': {
        const pr = child(el, 'fPr'), type = prop(pr, 'type');
        const a = seq(child(el, 'num')), b = seq(child(el, 'den'));
        if (type === 'lin') return group(a) + '/' + group(b);
        if (type === 'noBar') return '\\genfrac{}{}{0pt}{}' + arg(a) + arg(b);
        return '\\frac' + arg(a) + arg(b);
      }
      case 'sSup': {
        const base = group(seq(child(el, 'e')));
        const p = primeSup(child(el, 'sup'));
        if (p) return base + p;
        return base + '^' + arg(seq(child(el, 'sup')));
      }
      case 'sSub': return group(seq(child(el, 'e'))) + '_' + arg(seq(child(el, 'sub')));
      case 'sSubSup': {
        const base = group(seq(child(el, 'e')));
        const p = primeSup(child(el, 'sup'));
        return base + (p || '') + '_' + arg(seq(child(el, 'sub'))) + (p ? '' : '^' + arg(seq(child(el, 'sup'))));
      }
      case 'sPre': return '{}_' + arg(seq(child(el, 'sub'))) + '^' + arg(seq(child(el, 'sup'))) + group(seq(child(el, 'e')));
      case 'rad': {
        const pr = child(el, 'radPr'), deg = seq(child(el, 'deg'));
        const e = seq(child(el, 'e'));
        return on(pr, 'degHide') || !deg ? '\\sqrt' + arg(e) : '\\sqrt[' + deg + ']' + arg(e);
      }
      case 'd': return delim(el);
      case 'm': return matrix(el, null);
      case 'eqArr': return '\\begin{array}{l}' + kids(el).filter(c => tag(c) === 'e').map(seq).join(' \\\\ ') + '\\end{array}';
      case 'func': {
        let name = seq(child(el, 'fName'));
        if (/^\\mathrm\{([A-Za-z]+)\}$/.test(name)) name = '\\operatorname{' + RegExp.$1 + '}';
        return cat([name, ' ', seq(child(el, 'e'))]).replace(/ +/g, ' ');
      }
      case 'limLow': {
        const e = seq(child(el, 'e')), lim = seq(child(el, 'lim'));
        if (/^\\(lim|max|min|sup|inf)$/.test(e)) return e + '_' + arg(lim);
        return '\\underset' + arg(lim) + arg(e);
      }
      case 'limUpp': {
        const e = seq(child(el, 'e')), lim = seq(child(el, 'lim'));
        return '\\overset' + arg(lim) + arg(e);
      }
      case 'groupChr': {
        const pr = child(el, 'groupChrPr');
        const chr = prop(pr, 'chr') ?? '⏟';
        const top = (prop(pr, 'pos') || 'bot') === 'top';
        const e = seq(child(el, 'e'));
        const cmd = top ? GROUP_TOP[chr] : GROUP_BOT[chr];
        if (cmd) return cmd + arg(e);
        const c = SYM[chr] || chr;
        return (top ? '\\overset' : '\\underset') + arg(c) + arg(e);
      }
      case 'acc': {
        const chr = prop(child(el, 'accPr'), 'chr') ?? '\u0302';
        const e = seq(child(el, 'e'));
        // 重音符號範本沒選符號（Word 預設 ^）或選 ^，底下是 2～3 個大寫字母：國中考卷是弧 AB，不是 hat（2026-12-20 使用者定）
        if ((chr === '\u0302' || chr === '^') && /^[A-Z]{2,3}$/.test(e)) return '\\overset{\\frown}{' + e + '}';
        if (ACC[chr]) return ACC[chr] + arg(e);
        return '\\overset' + arg(SYM[chr] || chr) + arg(e);
      }
      case 'bar': {
        const pos = prop(child(el, 'barPr'), 'pos') || 'bot';
        return (pos === 'top' ? '\\overline' : '\\underline') + arg(seq(child(el, 'e')));
      }
      case 'borderBox': return '\\boxed' + arg(seq(child(el, 'e')));
      case 'phant': {
        const pr = child(el, 'phantPr');
        return pr && child(pr, 'show') && /^(0|off|false)$/.test(prop(pr, 'show')) ? '' : seq(child(el, 'e'));
      }
      case 'nary': {
        const pr = child(el, 'naryPr');
        const chr = prop(pr, 'chr') ?? '∫';
        let s = NARY[chr] || chr;
        const sub = on(pr, 'subHide') ? '' : seq(child(el, 'sub'));
        const sup = on(pr, 'supHide') ? '' : seq(child(el, 'sup'));
        if (sub) s += '_' + arg(sub);
        if (sup) s += '^' + arg(sup);
        return cat([s, ' ', seq(child(el, 'e'))]).replace(/ +/g, ' ');
      }
      // 屬性、控制字元（插入、刪除的修訂記號）
      case 'rPr': case 'ctrlPr': case 'fPr': case 'radPr': case 'dPr': case 'naryPr': case 'accPr': case 'barPr':
      case 'groupChrPr': case 'limLowPr': case 'limUppPr': case 'funcPr': case 'sSupPr': case 'sSubPr': case 'sSubSupPr':
      case 'sPrePr': case 'mPr': case 'eqArrPr': case 'borderBoxPr': case 'boxPr': case 'phantPr': case 'oMathParaPr':
      case 'del': case 'bookmarkStart': case 'bookmarkEnd': case 'proofErr':
        return '';
      default:
        return seq(el);
    }
  }

  // <m:oMath> 元素（或 XML 字串）→ LaTeX
  function toTex(el) {
    if (typeof el === 'string') {
      const doc = new DOMParser().parseFromString(el, 'application/xml');
      el = doc.documentElement;
    }
    return conv(el).replace(/\s+/g, ' ').trim();
  }

  const api = { toTex, parenDepth };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.vitoolsOmmlTex = api;
})(typeof window !== 'undefined' ? window : globalThis);

// 觸圖製作的標籤、標題點字：在背景（隱藏的 iframe）用「文字轉點字」與「數學點字」的轉換，不另外維護一套
//   一般文字 → braille-translate.htm 的 vitoolsLabel.convert（勾 Nemeth 數學、電腦八點；標題是上位數字）
//   $…$、\(…\)、½ 這類分數字元 → 數學點字頁的 latexToNemethAsc（math-editor.js 的 converter，用到才載入）
//   docs/notes/tactile-label.md
(function () {
  'use strict';
  const isBrl = c => c >= '\u2800' && c <= '\u28ff';
  const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

  // ---------- 載入 ----------
  let bt = null, btLoading = null, btFailed = false;
  function load() {
    if (bt) return Promise.resolve(bt);
    btLoading = btLoading || new Promise((resolve, reject) => {
      const f = document.createElement('iframe');
      f.src = 'braille-translate.htm';
      f.hidden = true; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); f.style.display = 'none';
      const t0 = Date.now();
      const fail = () => { btFailed = true; btLoading = null; f.remove(); reject(new Error('文字轉點字載入失敗')); };
      const poll = () => {
        let api = null;
        try { api = f.contentWindow.vitoolsLabel; } catch (e) { fail(); return; }   // 直接開檔案（file://）時拿不到
        if (api) { api.ready().then(() => { bt = api; btFailed = false; cache.clear(); resolve(api); }, fail); return; }
        if (Date.now() - t0 > 15000) { fail(); return; }
        setTimeout(poll, 100);
      };
      f.onload = poll;
      document.body.appendChild(f);
    });
    return btLoading;
  }
  let nc = null, ncFailed = false;
  function loadMath() {
    if (nc) return Promise.resolve(nc);
    return vitoolsMathEditor.converter().then(f => { nc = f; ncFailed = false; cache.clear(); return f; }, e => { ncFailed = true; throw e; });
  }

  // ---------- 分段 ----------
  // $…$ 照 Pandoc：開頭的 $ 後面、結尾的 $ 前面不是空白，結尾的 $ 後面不是數字（NT$50 不是算式）
  const MATH_RE = /\\\(([\s\S]+?)\\\)|\$(?!\s)((?:\\.|[^$\\])+?)(?<!\s)\$(?!\d)|(\d*)([\u00bc-\u00be\u2150-\u215e\u2189])/g;
  function split(text) {
    const out = []; let at = 0;
    for (const m of text.matchAll(MATH_RE)) {
      if (m.index > at) out.push({ text: text.slice(at, m.index) });
      let tex = m[1] || m[2];
      if (!tex) { const [a, b] = m[4].normalize('NFKC').split('\u2044'); tex = `${m[3]}\\frac{${a}}{${b}}`; }
      out.push({ tex, src: m[0] });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }
  // 全形英數、羅馬數字換成半形；Δ 後面接三個以上的大寫字母是三角形
  const tidy = t => t.replace(/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a\u2160-\u217f]/g, c => c.normalize('NFKC'))
    .replace(/[\u0394\u2206](?=[A-Z]{3})/g, '\u25b3');

  // 大括號有沒有配對（打到一半的算式）
  function balanced(tex) {
    let n = 0;
    for (const m of tex.matchAll(/\\.|[{}]/g)) if (m[0] === '{') n++; else if (m[0] === '}' && --n < 0) return false;
    return n === 0;
  }

  // ---------- 轉換 ----------
  const cache = new Map();
  const needsMath = text => split(tidy(text)).some(s => s.tex);
  const ready = text => !!bt && (!!nc || !needsMath(text || ''));
  // 回傳 { braille, missing }；還沒載入好回傳 null（呼叫的人先用別的方法，載入好再重轉）
  function convert(text, opts = {}) {
    if (!bt) return null;
    const key = (opts.title ? 'T' : 'L') + (opts.supplement ? '1' : '0') + text;
    if (cache.has(key)) return cache.get(key);
    if ([...text].every(c => isBrl(c))) return { braille: text, missing: [] };   // 直接打點字
    const segs = split(tidy(text)), missing = [];
    if (segs.some(s => s.tex) && !nc) return null;
    let out = '';
    segs.forEach((s, i) => {
      if (s.tex) {
        let b = '';
        try { b = balanced(s.tex) ? nc(s.tex) : ''; } catch (e) { /* 看不懂 */ }
        if (!b || [...b].some(c => !isBrl(c) && c !== ' ')) { missing.push(s.src); b = [...(b || '')].filter(isBrl).join(''); }
        const prev = segs[i - 1], next = segs[i + 1];                             // 國字和算式之間空一方，同 t2b
        if (prev && prev.text && CJK.test(prev.text.slice(-1))) b = '\u2800' + b;
        if (next && next.text && CJK.test(next.text[0])) b += '\u2800';
        out += b.replace(/ /g, '\u2800');
      } else {
        const r = bt.convert(s.text, { title: opts.title, supplement: opts.supplement, first: i === 0 });
        out += r.braille; missing.push(...r.missing);
      }
    });
    // 運算符號前後的空方在標籤頭尾時不用（單獨的「=」）
    const r = { braille: out.replace(/^\u2800+|\u2800+$/g, ''), missing: [...new Set(missing)] };
    if (cache.size > 2000) cache.clear();
    cache.set(key, r);
    return r;
  }

  window.vitoolsLabelBraille = { load, loadMath, ready, needsMath, convert, failed: () => btFailed, mathFailed: () => ncFailed };
})();

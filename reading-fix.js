/* reading-fix.js — 改念法（朗讀與音檔，2026-12-05）
 *
 * 語音念錯時，只改「要念的文字」，原文、點字卷不動。三種範圍：
 *   here：只改這一處——記住念錯的詞與前後幾個字 { from, to, pre, post }，前後文對得上的地方才換
 *   all ：這份文件全部 { from, to }
 *   dict：我的念法字典 { from, to }（瀏覽器 localStorage，所有文件都套用；可匯出、匯入）
 * 另有內建念法（BUILTIN，可關）：Hanhan 常念錯、DictSwitcher 字庫也修過的詞。
 * here、all 由使用的頁面保存（朗讀與音檔：開中繼檔時存在中繼檔的 meta.readings，存回中繼檔時寫進去）。
 *
 *   vitoolsReadingFix.apply(text, sets)        → 套用後的文字；sets = { here: [], all: [] }
 *   vitoolsReadingFix.hits(text, sets)         → [{ from, to, kind }] 這段文字套用到的念法
 *   vitoolsReadingFix.dict() / setDict(list)   → 我的念法字典
 *   vitoolsReadingFix.builtinOn() / setBuiltinOn(on)
 *   vitoolsReadingFix.exportDict() / importDict(json) → 匯出的 JSON 字串／匯入（回傳加了幾條）
 *   vitoolsReadingFix.open({ sentence, from, scopes, preview(text), onApply({ scope, from, to, pre, post }) })
 *       改念法對話框：在句子裡選取念錯的詞（或直接打），填念成，可試聽改後的句子
 */
(function () {
  'use strict';
  const DICT_KEY = 'vitools-reading-dict';
  const BUILTIN_KEY = 'vitools-reading-builtin';
  const CTX = 6;   // 只改這一處：記住前後各幾個字

  // 內建念法：Hanhan（Windows 臺灣中文語音）念錯的常見詞。to 用念法固定的同音字
  const BUILTIN = [
    { from: '乘以', to: '成以', note: '數學報讀的「乘以」，Hanhan 念成ㄕㄥˋ（同 DictSwitcher 字庫）' },
  ];

  function load(key, def) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? def : v; } catch (e) { return def; }
  }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  const clean = list => (Array.isArray(list) ? list : [])
    .filter(r => r && typeof r.from === 'string' && r.from && typeof r.to === 'string')
    .map(r => ({ from: r.from, to: r.to }));
  function dict() { return clean(load(DICT_KEY, [])); }
  function setDict(list) { save(DICT_KEY, clean(list)); }
  function builtinOn() { return load(BUILTIN_KEY, true) !== false; }
  function setBuiltinOn(on) { save(BUILTIN_KEY, !!on); }

  function exportDict() {
    return JSON.stringify({ type: 'vi-tools-readings', v: 1, items: dict() }, null, 1);
  }
  function importDict(json) {
    let d = JSON.parse(json);
    const items = clean(Array.isArray(d) ? d : d && d.items);
    const cur = dict();
    let n = 0;
    for (const r of items) {
      const k = cur.findIndex(x => x.from === r.from);
      if (k >= 0) { if (cur[k].to !== r.to) { cur[k] = r; n++; } }
      else { cur.push(r); n++; }
    }
    setDict(cur);
    return n;
  }

  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // 找出要換的地方：先「只改這一處」（前後文對得上），再「這份文件」「我的字典」「內建」（同一個詞前面的優先，長的詞先比）
  function plan(text, sets) {
    sets = sets || {};
    const out = [];
    const taken = (a, b) => out.some(r => a < r.end && b > r.start);
    for (const h of sets.here || []) {
      if (!h || !h.from) continue;
      const key = (h.pre || '') + h.from + (h.post || '');
      for (let i = text.indexOf(key); i >= 0; i = text.indexOf(key, i + 1)) {
        const s = i + (h.pre || '').length, e = s + h.from.length;
        if (!taken(s, e)) out.push({ start: s, end: e, to: h.to, from: h.from, kind: 'here' });
      }
    }
    const rules = new Map();
    const add = (list, kind) => { for (const r of list) if (r.from && !rules.has(r.from)) rules.set(r.from, { to: r.to, kind }); };
    add(clean(sets.all), 'all');
    add(dict(), 'dict');
    if (builtinOn()) add(BUILTIN, 'builtin');
    if (rules.size) {
      const re = new RegExp([...rules.keys()].sort((a, b) => b.length - a.length).map(escRe).join('|'), 'g');
      let m;
      while ((m = re.exec(text))) {
        const s = m.index, e = s + m[0].length, r = rules.get(m[0]);
        if (!taken(s, e)) out.push({ start: s, end: e, to: r.to, from: m[0], kind: r.kind });
        if (!m[0].length) re.lastIndex++;
      }
    }
    return out.sort((a, b) => a.start - b.start);
  }
  function apply(text, sets) {
    if (!text) return text;
    const p = plan(text, sets);
    if (!p.length) return text;
    let s = '', k = 0;
    for (const r of p) { s += text.slice(k, r.start) + r.to; k = r.end; }
    return s + text.slice(k);
  }
  function hits(text, sets) { return text ? plan(text, sets).map(r => ({ from: r.from, to: r.to, kind: r.kind })) : []; }

  // ---------- 改念法對話框 ----------
  const SCOPE_TEXT = { here: '只改這一處', all: '這份文件全部', dict: '我的念法字典（所有文件）' };
  let dlg = null, cur = null;
  function build() {
    if (dlg) return dlg;
    const st = document.createElement('style');
    st.textContent = `
#rf-dlg { max-width: 34em; width: calc(100% - 2em); border: 1px solid #888; border-radius: 8px; padding: 14px 16px; }
#rf-dlg::backdrop { background: rgba(0,0,0,.35); }
#rf-dlg h2 { font-size: 1.05rem; margin: 0 0 8px; }
#rf-dlg label { display: block; margin: 8px 0 2px; font-weight: 600; }
#rf-dlg textarea, #rf-dlg input[type=text] { width: 100%; box-sizing: border-box; font: inherit; font-size: 1rem; padding: 4px 6px; }
#rf-dlg fieldset { margin: 10px 0 0; border: 1px solid #bbb; border-radius: 6px; }
#rf-dlg fieldset label { display: inline-block; font-weight: normal; margin: 2px 12px 2px 0; }
#rf-dlg .rf-help { font-size: .85rem; opacity: .8; margin: 2px 0 0; }
#rf-dlg .rf-btns { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; flex-wrap: wrap; }
#rf-dlg .rf-msg { min-height: 1.3em; font-size: .9rem; margin-top: 6px; color: #b00020; }
@media (prefers-color-scheme: dark) { #rf-dlg { background: #222; color: #eee; } }
body.dark #rf-dlg { background: #222; color: #eee; }`;
    document.head.appendChild(st);
    dlg = document.createElement('dialog');
    dlg.id = 'rf-dlg';
    dlg.setAttribute('aria-labelledby', 'rf-title');
    dlg.innerHTML = `
<h2 id="rf-title">改念法</h2>
<label for="rf-sent">句子（選取念錯的詞）</label>
<textarea id="rf-sent" rows="3" readonly></textarea>
<label for="rf-from">念錯的詞</label>
<input type="text" id="rf-from" autocomplete="off">
<p class="rf-help" id="rf-from-help">在句子裡選取會自動填入；也可以直接打。</p>
<label for="rf-to">念成</label>
<input type="text" id="rf-to" autocomplete="off" aria-describedby="rf-to-help">
<p class="rf-help" id="rf-to-help">打同音、念法不會錯的字（例：乘以 → 成以、行列 → 航列）。只影響朗讀和音檔，原文、點字卷不變。</p>
<fieldset id="rf-scope"><legend>套用範圍</legend></fieldset>
<div class="rf-msg" id="rf-msg" role="status" aria-live="polite"></div>
<div class="rf-btns">
  <button type="button" id="rf-try">▶ 試聽改後的句子</button>
  <button type="button" id="rf-ok">套用</button>
  <button type="button" id="rf-cancel">取消</button>
</div>`;
    document.body.appendChild(dlg);
    const $ = id => dlg.querySelector('#' + id);
    const sent = $('rf-sent'), from = $('rf-from');
    const pick = () => {
      const a = sent.selectionStart, b = sent.selectionEnd;
      if (b > a) { from.value = sent.value.slice(a, b).trim(); cur.sel = [a, b]; }
    };
    sent.addEventListener('select', pick);
    sent.addEventListener('keyup', pick);
    sent.addEventListener('mouseup', pick);
    from.addEventListener('input', () => { cur.sel = null; });
    $('rf-cancel').addEventListener('click', () => dlg.close());
    $('rf-try').addEventListener('click', () => {
      const r = result(false);
      if (!r || !cur.preview) return;
      const text = cur.sentence ? applyOne(cur.sentence, r) : r.to;
      Promise.resolve(cur.preview(text)).catch(e => { $('rf-msg').textContent = '試聽失敗：' + e.message; });
    });
    $('rf-ok').addEventListener('click', () => {
      const r = result(true);
      if (!r) return;
      const done = cur.onApply;
      dlg.close();
      if (done) done(r);
    });
    dlg.addEventListener('close', () => {
      const back = cur && cur.back;
      cur = null;
      if (back && back.isConnected) back.focus();
    });
    return dlg;
  }
  // 只改這一處：選取的位置（沒選取用第一個找到的），前後各 CTX 個字當前後文
  function anchor(sentence, word, sel) {
    let at = sel && sentence.slice(sel[0], sel[1]).trim() === word ? sel[0] + sentence.slice(sel[0], sel[1]).indexOf(word) : sentence.indexOf(word);
    if (at < 0) return null;
    return { pre: sentence.slice(Math.max(0, at - CTX), at), post: sentence.slice(at + word.length, at + word.length + CTX) };
  }
  function applyOne(sentence, r) {
    if (r.scope === 'here') return apply(sentence, { here: [r] });
    return sentence.split(r.from).join(r.to);
  }
  function result(strict) {
    const $ = id => dlg.querySelector('#' + id);
    const msg = $('rf-msg');
    msg.textContent = '';
    const from = $('rf-from').value.trim(), to = $('rf-to').value.trim();
    const scope = (dlg.querySelector('input[name=rf-scope]:checked') || {}).value;
    if (!from) { msg.textContent = '請在句子裡選取念錯的詞，或在「念錯的詞」欄打字'; $('rf-from').focus(); return null; }
    if (!to) { msg.textContent = '請填「念成」'; $('rf-to').focus(); return null; }
    if (strict && from === to) { msg.textContent = '念成跟原本的詞一樣'; $('rf-to').focus(); return null; }
    const r = { scope, from, to };
    if (scope === 'here') {
      const a = anchor(cur.sentence || '', from, cur.sel);
      if (!a) { msg.textContent = '句子裡找不到「' + from + '」'; $('rf-from').focus(); return null; }
      Object.assign(r, a);
    } else if (cur.sentence && cur.sentence.indexOf(from) < 0 && strict) {
      // 可以套用（別的地方會用到），只是這一句沒有
      msg.textContent = '';
    }
    return r;
  }
  function open(o) {
    build();
    const $ = id => dlg.querySelector('#' + id);
    cur = Object.assign({ scopes: ['here', 'all', 'dict'] }, o, { back: document.activeElement, sel: null });
    const sent = $('rf-sent');
    sent.value = cur.sentence || '';
    sent.parentNode.querySelector('label[for=rf-sent]').hidden = sent.hidden = !cur.sentence;
    $('rf-from').value = cur.from || '';
    $('rf-to').value = cur.to || '';
    $('rf-msg').textContent = '';
    $('rf-try').hidden = !cur.preview;
    const fs = $('rf-scope');
    fs.querySelectorAll('label').forEach(l => l.remove());
    const scopes = cur.sentence ? cur.scopes : cur.scopes.filter(s => s !== 'here');
    const def = cur.scope && scopes.includes(cur.scope) ? cur.scope : scopes[0];
    scopes.forEach(s => {
      const l = document.createElement('label');
      l.innerHTML = `<input type="radio" name="rf-scope" value="${s}"> ${SCOPE_TEXT[s]}`;
      if (s === def) l.querySelector('input').checked = true;
      fs.appendChild(l);
    });
    dlg.showModal();
    (cur.sentence && !cur.from ? sent : cur.from ? $('rf-to') : $('rf-from')).focus();
  }

  window.vitoolsReadingFix = { BUILTIN, SCOPE_TEXT, apply, hits, dict, setDict, builtinOn, setBuiltinOn, exportDict, importDict, open };
})();

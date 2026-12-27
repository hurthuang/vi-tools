// 文字轉點字：雙視校對區的數字、算式點開改點字（docs/notes/bt-num-edit.md）
//   點一下點字格，或游標停在輸入、輸出的數字、算式上按 F2 → 對話框（版面、操作跟中文字的點字修正視窗一樣；點字欄是真的文字框）
//   修正有兩種：只改這一處（one，用前後文認位置）、相同的都改（all，用原文認）；one 優先
//   在 render() 斷行之前套用（apply），不進分詞的快取
(function () {
    'use strict';

    const all = new Map(), one = new Map();   // 鍵 → 點字（Unicode）
    const BITS = { KeyF: 1, KeyD: 2, KeyS: 4, KeyJ: 8, KeyK: 16, KeyL: 32 };
    const $ = id => document.getElementById(id);
    let version = 0, stale = [], staleTimer = null;

    // 勾、不勾 Nemeth 的點字不一樣，數字的修正分開記（N、T）；\( \) 算式兩邊相同（M）
    const allKey = t => (t.isMath ? 'M|\\(' + t.text.slice(2, -2).trim() + '\\)' : (isNemethMode() ? 'N|' : 'T|') + t.text);
    const editable = t => !!t.braille && t.srcStart !== undefined && !/\n/.test(t.braille) &&
        !t.isSpace && !t.isCustom && !t.isMusic && !t.isPageMark && !t.isZhChar &&
        (t.isMath || t.isNemeth || /[0-9]/.test(t.text) || (isNemethMode() && /^[:：]$/.test(t.text)));

    // render() 用：tokens 是這次的複本，input 是同一份（低年級前處理後的）文字。
    // 前後文跳過空白與換行，所以格式調整改了斷行、低年級加了空方，還是認得
    function apply(tokens, input) {
        const seen = new Map(), used = new Set();
        for (const t of tokens) {
            if (!editable(t)) continue;
            const a = allKey(t);
            const pre = input.slice(Math.max(0, t.srcStart - 60), t.srcStart).replace(/[\s\u2800]/g, '').slice(-6);
            const post = input.slice(t.srcEnd, t.srcEnd + 60).replace(/[\s\u2800]/g, '').slice(0, 4);
            const ctx = JSON.stringify([a, pre, post]);
            const n = (seen.get(ctx) || 0) + 1;   // 前後文也一樣的，照先後分
            seen.set(ctx, n);
            t.numAll = a; t.numOne = ctx + '#' + n; t.numOrig = t.braille;
            const v = one.has(t.numOne) ? one.get(t.numOne) : all.get(a);
            if (one.has(t.numOne)) used.add(t.numOne);
            if (all.has(a)) used.add(a);
            if (v !== undefined && v !== t.braille) { t.braille = v; t.numEdited = true; }
        }
        const mode = isNemethMode() ? 'N' : 'T';
        const now = k => { const c = (k[0] === '[' ? JSON.parse(k.slice(0, k.lastIndexOf('#')))[0] : k)[0]; return c === 'M' || c === mode; };
        const st = [...one.keys(), ...all.keys()].filter(k => !used.has(k) && now(k));
        clearTimeout(staleTimer);
        staleTimer = setTimeout(() => showStale(st), 1500);   // 打字打到一半先不提醒
    }

    const textOf = k => (k[0] === '[' ? JSON.parse(k.slice(0, k.lastIndexOf('#')))[0] : k).slice(2);
    function showStale(st) {
        const el = $('num-edit-stale');
        if (!el) return;
        const sig = st.join('\n');
        if (stale.join('\n') === sig && el.hidden === !st.length) return;
        stale = st;
        el.hidden = !st.length;
        el.textContent = '';
        if (!st.length) return;
        const names = [...new Set(st.map(textOf))];
        el.append(`有 ${st.length} 個數字、算式的點字修正對不到原文（文字改過了），沒有套用：${names.slice(0, 5).join('、')}${names.length > 5 ? '…' : ''} `);
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = '刪除這些修正';
        b.addEventListener('click', () => { stale.forEach(k => { one.delete(k); all.delete(k); }); done('已刪除對不到原文的修正。'); $('input-text').focus(); });
        el.append(b);
    }

    function done(msg) {
        version++;
        render(); btSaveSession();
        say(msg);
    }
    function say(msg) { const el = $('num-edit-msg'); if (el) { el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 50); } }

    // ── 對話框 ──
    let dlg = null, cur = null, chord = 0, fired = false;   // chord：六點鍵按著的點
    let mouse = 0, flush = null;   // mouse：用圓鈕點到一半、還沒插入的點
    function dots() {
        const v = fired ? mouse : chord | mouse;
        dlg.querySelectorAll('.zh-ed-dot').forEach(b => { const on = !!(v & +b.dataset.bit); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        $('num-ed-cur').textContent = String.fromCharCode(0x2800 + v);
    }
    // 放在 a（畫面上的範圍）下面，放不下就放上面，不超出畫面
    function place(a) {
        const w = dlg.offsetWidth, h = dlg.offsetHeight, W = document.documentElement.clientWidth, H = innerHeight;
        let top = a.bottom + 6;
        if (top + h > H - 8) top = a.top - h - 6;
        dlg.style.left = Math.max(8, Math.min(a.left, W - w - 8)) + 'px';
        dlg.style.top = Math.max(8, Math.min(top, H - h - 8)) + 'px';
    }
    function build() {
        if (dlg) return;
        const st = document.createElement('style');
        // 版面跟中文字的點字修正視窗（braille-translate.htm 的 .zh-ed-*）一樣
        st.textContent = `
            #num-ed { position: fixed; margin: 0; box-sizing: border-box; width: max-content; min-width: 240px; max-width: min(520px, calc(100vw - 16px));
                background: #fff; color: #333; border: 1px solid #ccc; border-radius: 8px; padding: 12px; box-shadow: 0 4px 20px rgba(0,0,0,.3); }
            #num-ed::backdrop { background: transparent; }
            #num-ed .zh-ed-hdr { font-weight: normal; margin: 0 0 6px; overflow-wrap: anywhere; }
            #num-ed-brl { display: block; width: 100%; box-sizing: border-box; color: #333; }
            #num-ed .zh-ed-hint { max-width: 330px; }
            #num-ed-scope { border: 0; padding: 0; margin: 0 0 8px; font-size: .8em; }
            #num-ed-scope legend { padding: 0; float: left; margin-right: 8px; }
            #num-ed-scope label { margin-right: 10px; white-space: nowrap; }
            #num-ed-quick { margin-bottom: 8px; }
            #num-ed-quick[hidden] { display: none; }
            #num-ed button:disabled { opacity: .45; cursor: default; }
            #num-ed-err { color: #b71c1c; font-size: .8em; margin: 0 0 6px; }
            #num-ed-err:empty { margin: 0; }
            html[data-theme="dark"] #num-ed { background: #2b2b2b; border-color: #555; color: #eee; }
            html[data-theme="dark"] #num-ed-brl { color: #eee; }
            html[data-theme="dark"] #num-ed-err { color: #ff8a80; }`;
        document.head.appendChild(st);
        dlg = document.createElement('dialog');
        dlg.id = 'num-ed';
        dlg.setAttribute('aria-labelledby', 'num-ed-t');
        const dot = (bit, n, k) => `<button type="button" class="zh-ed-dot" data-bit="${bit}" title="點${n} (${k})" aria-label="點 ${n}" aria-pressed="false"></button>`;
        dlg.innerHTML = `
            <h2 class="zh-ed-hdr" id="num-ed-t"></h2>
            <input type="text" class="zh-ed-seq" id="num-ed-brl" aria-label="點字" autocomplete="off" spellcheck="false" aria-describedby="num-ed-hint">
            <div class="zh-ed-body">
                <div class="zh-ed-dots" role="group" aria-label="點位">${dot(1, 1, 'F')}${dot(8, 4, 'J')}${dot(2, 2, 'D')}${dot(16, 5, 'K')}${dot(4, 3, 'S')}${dot(32, 6, 'L')}</div>
                <div class="zh-ed-cur-wrap">
                    <button type="button" class="zh-ed-cur" id="num-ed-cur" title="插入此格至游標位置" aria-label="插入這一方" style="padding:0;color:inherit">⠀</button>
                    <div class="zh-ed-cur-lbl" aria-hidden="true">插入</div>
                </div>
            </div>
            <div class="zh-ed-hint" id="num-ed-hint">F/D/S·J/K/L 六點輸入自動插入；點「插入」以滑鼠插入<br>←→ 移游標；Backspace 刪前格；空白鍵是空方；Enter 確認；Esc 取消</div>
            <div class="zh-ed-btns" id="num-ed-quick" role="group" aria-label="冒號的寫法">
                <button type="button" data-q="colon">冒號 ⠸⠒（時間）</button>
                <button type="button" data-q="ratio">比號 ⠐⠂</button>
            </div>
            <fieldset id="num-ed-scope"><legend>改哪裡</legend>
                <label><input type="radio" name="num-ed-s" value="one"> 只改這一處</label>
                <label><input type="radio" name="num-ed-s" value="all"> <span id="num-ed-alltxt"></span></label>
            </fieldset>
            <p id="num-ed-err" role="alert"></p>
            <div class="zh-ed-btns">
                <button type="button" id="num-ed-ok">確認</button>
                <button type="button" id="num-ed-bksp" style="background:#e53935;color:#fff;border-color:#e53935">倒退</button>
                <button type="button" id="num-ed-rst">還原原始</button>
                <button type="button" id="num-ed-cl">取消</button>
            </div>`;
        document.body.appendChild(dlg);
        const inp = $('num-ed-brl');
        const put = c => { inp.setRangeText(c, inp.selectionStart, inp.selectionEnd, 'end'); $('num-ed-err').textContent = ''; };
        const back = () => {   // 先清掉點到一半的點位，再刪游標前一方
            if (mouse) { mouse = 0; dots(); return; }
            const a = inp.selectionStart, b = inp.selectionEnd;
            if (a !== b) inp.setRangeText('', a, b, 'end');
            else if (a > 0) inp.setRangeText('', a - 1, a, 'end');
        };
        flush = () => { if (mouse) { put(String.fromCharCode(0x2800 + mouse)); mouse = 0; dots(); } };
        inp.addEventListener('keydown', e => {
            if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey) { chord = 0; dots(); return; }
            if (e.key === 'Enter') { e.preventDefault(); ok(); return; }
            const bit = BITS[e.code];
            if (bit) { e.preventDefault(); if (!e.repeat) { chord |= bit; fired = false; dots(); } return; }
            if (e.code === 'Space') { e.preventDefault(); if (mouse) flush(); else put('⠀'); return; }
            if (e.key === 'Backspace') { e.preventDefault(); back(); return; }
            if (e.key.length === 1 && !/[\u2800-\u28ff]/.test(e.key)) e.preventDefault();   // 其他字不打進來
        });
        inp.addEventListener('keyup', e => {
            const bit = BITS[e.code];
            if (!bit || !(chord & bit)) return;
            if (!fired) { put(String.fromCharCode(0x2800 + (chord | mouse))); mouse = 0; fired = true; }   // 放開第一個鍵就是一方
            chord &= ~bit;
            dots();
        });
        inp.addEventListener('blur', () => { chord = 0; dots(); });
        dlg.querySelectorAll('.zh-ed-dot').forEach(b => b.addEventListener('click', () => { mouse ^= +b.dataset.bit; dots(); }));
        // 用滑鼠按圓鈕、插入、倒退時，焦點和游標留在點字欄（用鍵盤按的焦點留在按鈕上）
        dlg.addEventListener('mousedown', e => { if (e.target.closest('.zh-ed-dot, #num-ed-cur, #num-ed-bksp')) e.preventDefault(); });
        $('num-ed-cur').addEventListener('click', () => { if (mouse) flush(); else put('⠀'); });
        $('num-ed-bksp').addEventListener('click', back);
        // 按視窗外面：取消（跟中文字的視窗一樣）
        dlg.addEventListener('mousedown', e => {
            if (e.target !== dlg) return;
            const r = dlg.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { e.preventDefault(); shut(); }
        });
        $('num-ed-quick').addEventListener('click', e => { const q = e.target.dataset && e.target.dataset.q; if (q) quick(q); });
        $('num-ed-ok').addEventListener('click', ok);
        $('num-ed-rst').addEventListener('click', reset);
        $('num-ed-cl').addEventListener('click', shut);
    }

    const hasColon = t => /[:：∶]|\\colon|\\ratio/.test(t.text);
    // 冒號、比號互換：比號前後各空一方
    function swap(brl, to, text) {
        if (/^[:：]$/.test(text)) return to === 'colon' ? '⠸⠒' : '⠀⠐⠂⠀';
        return to === 'colon' ? brl.replace(/⠀⠐⠂⠀/g, '⠸⠒') : brl.replace(/⠸⠒/g, '⠀⠐⠂⠀');
    }
    function quick(to) {
        const inp = $('num-ed-brl'), v = swap(inp.value, to, cur.text);
        $('num-ed-err').textContent = v === inp.value ? (to === 'colon' ? '這裡沒有比號可以換。' : '這裡沒有冒號可以換。') : '';
        inp.value = v;
        inp.focus(); inp.setSelectionRange(v.length, v.length);
    }

    const same = t => (window._btRenderTokens || []).filter(x => x.numAll === t.numAll).length;
    // at：要靠著的元素（點字格）
    function open(t, at) {
        if (!t || !t.numAll) return;
        if (/[^\u2800-\u28ff]/.test(t.numOrig) && !t.numEdited) { say('這個算式還沒轉成點字，請稍等或先改原文。'); return; }
        build();
        cur = t; chord = 0; mouse = 0; fired = false; dots();
        $('num-ed-t').textContent = `修正「${t.isMath ? t.text.slice(2, -2).trim() : t.text}」點字`;
        $('num-ed-brl').value = t.braille;
        $('num-ed-brl').size = Math.min(26, Math.max(8, t.braille.length + 2));
        $('num-ed-rst').title = `自動轉的：${t.numOrig}`;
        $('num-ed-quick').hidden = !(hasColon(t) && (t.isMath || isNemethMode()));
        const n = same(t), isAll = !one.has(t.numOne) && all.has(t.numAll);
        $('num-ed-scope').hidden = n < 2;
        $('num-ed-alltxt').textContent = `相同的都改（${n} 處）`;
        dlg.querySelector(`input[name="num-ed-s"][value="${isAll ? 'all' : 'one'}"]`).checked = true;
        $('num-ed-rst').disabled = !t.numEdited;
        $('num-ed-err').textContent = '';
        dlg.showModal();
        place((at || $('output-text')).getBoundingClientRect());
        const inp = $('num-ed-brl');
        inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
    }
    // 用滑鼠按按鈕關掉後，瀏覽器還焦點時可能晚一點才把頁面捲回最上面：自己再還一次，不捲動
    function shut() {
        dlg.close();
        const a = document.activeElement;
        if (a && a !== document.body) { a.blur(); a.focus({ preventScroll: true }); }
    }
    const scope = () => dlg.querySelector('input[name="num-ed-s"]:checked').value;
    const dropOnes = a => { for (const k of [...one.keys()]) if (JSON.parse(k.slice(0, k.lastIndexOf('#')))[0] === a) one.delete(k); };
    // v：新的點字；等於自動轉的就是拿掉修正
    function set(t, s, v) {
        if (s === 'all') { dropOnes(t.numAll); if (v === t.numOrig) all.delete(t.numAll); else all.set(t.numAll, v); }
        else if (v === t.numOrig && (!all.has(t.numAll) || /[^\u2800-\u28ff]/.test(v))) one.delete(t.numOne);
        else one.set(t.numOne, v);   // 相同的都改過、只有這一處要還原時，記自動轉的
    }
    function ok() {
        flush();
        const v = $('num-ed-brl').value.replace(/ /g, '⠀');
        if (!v) { reset(); return; }   // 全刪掉＝還原（跟中文字的視窗一樣）
        if (/[^\u2800-\u28ff]/.test(v)) {
            $('num-ed-err').textContent = '只能是點字，請把其他的字刪掉。';
            $('num-ed-brl').focus();
            return;
        }
        const s = scope(), n = same(cur);
        set(cur, s, v);
        shut();
        done(v === cur.numOrig ? '跟自動轉的一樣，沒有修正。' : `已修正「${cur.text}」${s === 'all' ? `，共 ${n} 處` : ''}。`);
    }
    function reset() {
        const s = scope();
        set(cur, s, cur.numOrig);
        shut();
        done(`已還原「${cur.text}」。`);
    }

    // F2：游標所在的數字、算式（輸入、輸出都可以）
    function openAtCaret(ta) {
        const inn = ta.id === 'input-text', k0 = inn ? 's0' : 'o0', k1 = inn ? 's1' : 'o1', p = ta.selectionStart;
        const map = (_btSyncMap || []).filter(m => m.t && m.t.numAll);
        const m = map.find(m => m[k0] <= p && p < m[k1]) || map.find(m => m[k1] === p);
        // 靠著另一區標出來的對應處（橘色底）
        const ov = $(inn ? 'output-text' : 'input-text')._ioSyncOv;
        if (m) open(m.t, (ov && !ov.hidden && ov.querySelector('mark')) || ta);
        else say('游標不在數字或算式上。中文字請在雙視校對區點選修正。');
    }
    document.addEventListener('keydown', e => {
        if (e.key !== 'F2' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
        const ta = e.target;
        if (!ta || (ta.id !== 'input-text' && ta.id !== 'output-text')) return;
        e.preventDefault();
        openAtCaret(ta);
    });

    // 存回中繼檔：算式的修正寫成 data-brl（以 LaTeX 認，所以只改一處、別處還有一樣的算式時存不進去）
    function toVtdoc(v) {
        const toks = (window._btRenderTokens || []).filter(t => t.isMath && t.numAll);
        const want = new Map();
        let skipped = 0;
        for (const t of toks) {
            if (!t.numEdited) continue;
            const mates = toks.filter(x => x.numAll === t.numAll);
            if (mates.every(x => x.braille === t.braille)) want.set(t.numAll.slice(4, -2), t.braille);
            else skipped++;
        }
        const wrote = new Set();
        if (want.size) (v.doc.querySelector('main') || v.doc.body).querySelectorAll('.vt-math').forEach(el => {
            if (el.closest('template')) return;
            const tex = (el.dataset.tex || el.textContent.replace(/^\\\(|\\\)$/g, '')).trim();
            if (!want.has(tex)) return;
            el.dataset.brl = want.get(tex);
            el.dataset.brlsrc = vitoolsVtdoc.hash(tex);
            wrote.add(tex);
        });
        // 找不到元素的（表格改寫的條列文字裡）也算沒存進去；一般文字的數字沒有地方存
        const plain = (window._btRenderTokens || []).filter(t => t.numEdited && !t.isMath).length;
        return { math: wrote.size, skipped: skipped + (want.size - wrote.size), plain };
    }

    window.vitoolsNumEdit = {
        apply, open, toVtdoc,
        get version() { return version; },
        save: () => ({ all: [...all], one: [...one] }),
        load(d) {
            all.clear(); one.clear();
            const ok = x => Array.isArray(x) && typeof x[0] === 'string' && /^[\u2800-\u28ff]+$/.test(x[1]);
            if (d && Array.isArray(d.all)) d.all.filter(x => ok(x) && /^[MNT]\|/.test(x[0])).forEach(([k, v]) => all.set(k, v));
            if (d && Array.isArray(d.one)) d.one.filter(x => ok(x) && /^\[.*\]#\d+$/s.test(x[0])).forEach(([k, v]) => { try { JSON.parse(k.slice(0, k.lastIndexOf('#'))); one.set(k, v); } catch (e) {} });
            version++;
        }
    };
})();

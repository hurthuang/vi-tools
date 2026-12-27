/*
 * 整理聲部：ABC 裡同一個聲部分好幾段寫（V:RH … V:LH … V:RH … V:LH …）時，把同一部集中在一起。
 * 只搬動整行，不重寫音符：註解、老師改過的寫法都留著。搬完重新解析，內容跟原本不同就不搬。
 * 說明：docs/notes/music-append.md「整理聲部」
 */
(function (g) {
  'use strict';
  const MB = (g.MB = g.MB || {});

  /** 樂譜內容（不含事件編號、原文位置），比對搬動前後用。 */
  function content(abc) {
    const r = MB.parseAbc(abc);
    const strip = (k, v) => (k === 'id' || k === 'src' || k === 'group' ? undefined : v);
    return JSON.stringify([r.score.title, r.score.composer, r.score.tempo, r.score.tempoText, r.score.firstNumber, (r.ensemble || r.score.parts).map((p) => [p.id, p])], strip);
  }
  const noComment = (s) => s.replace(/(^|[^\\])%.*$/, '$1');

  /**
   * groupVoices(abc, caret) → { state, abc, caret, voices }
   * state：'done' 搬好了；'same' 本來就集中；'single' 只有一個聲部；'mixed' 同一行裡換聲部；'fail' 搬了內容會變（abc 都是原本的）。
   */
  function groupVoices(abc, caret) {
    const back = (state, voices) => ({ state, abc, caret: caret || 0, voices: voices || 0 });
    const nl = /\r\n/.test(abc) ? '\r\n' : '\n';
    const lines = abc.split(/\r?\n/);
    const k = lines.findIndex((l) => /^K:/.test(l));
    if (k < 0) return back('single');
    const head = lines.slice(0, k + 1);
    let end = lines.length;
    while (end > k + 1 && !lines[end - 1].trim()) end--; // 檔尾的空行留在檔尾（空行在 ABC 裡代表曲子結束）

    // 沒寫 L: 時的音長單位：拍號小於 0.75 是 1/16，其他 1/8
    let unit = null;
    let meter = 1;
    let first = null; // 第一個宣告的聲部：K: 之後還沒寫 V: 的內容屬於它
    for (const l of head) {
      let m;
      if ((m = /^L:\s*(\d+\/\d+|1)/.exec(l))) unit = m[1];
      if ((m = /^M:\s*(\d+)\/(\d+)/.exec(l))) meter = m[1] / m[2];
      if ((m = /^V:\s*(\S+)/.exec(l)) && !first) first = m[1];
    }
    if (!unit) unit = meter < 0.75 ? '1/16' : '1/8';

    // 依聲部切段；{ id, items:[{ t, n 原本第幾行 }], from 開頭時的音長單位, to 結束時的 }
    const segs = [];
    let cur = null;
    const open = (id) => segs.push((cur = { id, items: [], from: unit, to: unit }));
    for (let n = k + 1; n < end; n++) {
      const t = lines[n];
      const field = /^[A-Za-z]:/.test(t);
      const music = !field && !/^\s*%/.test(t);
      const bare = noComment(t);
      const inline = music ? [...bare.matchAll(/\[V:\s*([^\]\s]+)[^\]]*\]/g)] : [];
      if (inline.length > 1 || (inline.length && bare.slice(0, inline[0].index).trim())) return back('mixed');
      const m = /^V:\s*(\S+)/.exec(t) || inline[0];
      if (m) {
        // 緊接在 V: 前面的註解（例如「% 第 2 張」）是寫給後面這一段的，跟著走
        const lead = [];
        while (cur && cur.items.length && /^\s*(%|$)/.test(cur.items[cur.items.length - 1].t)) lead.unshift(cur.items.pop());
        if (cur && !cur.items.length) segs.pop();
        open(m[1]);
        cur.items.push(...lead);
        cur.lead = lead.length;
      } else if (!cur) open(first);
      cur.items.push({ t, n });
      for (const u of field ? [/^L:\s*(\d+\/\d+|1)/.exec(t)] : music ? bare.matchAll(/\[L:\s*(\d+\/\d+|1)\s*\]/g) : []) if (u) cur.to = unit = u[1];
    }
    const ids = [...new Set(segs.map((s) => s.id))];
    if (ids.length < 2) return back('single', ids.length);
    if (segs.every((s, i) => !i || s.id === segs[i - 1].id || segs.findIndex((x) => x.id === s.id) === i)) return back('same', ids.length);

    const out = head.map((t, n) => ({ t, n }));
    unit = segs[0].from;
    for (const id of ids)
      segs.filter((s) => s.id === id).forEach((s, i) => {
        const items = s.items.slice();
        const at = s.lead || 0;
        // 第二段起，只寫聲部名稱的 V: 不用再寫；有寫譜號、名稱等設定的照留
        const isV = /^V:/.test((items[at] || {}).t || '');
        if (i && isV && /^V:\s*\S+\s*$/.test(items[at].t)) items.splice(at, 1);
        // L: 對後面所有聲部有效：搬動後前一段的單位不同就補寫
        if (unit !== s.from) {
          const pre = /^\s*\[V:[^\]]*\]/.exec((items[at] || {}).t || '');
          if (pre) items[at] = { t: pre[0] + '[L:' + s.from + ']' + items[at].t.slice(pre[0].length), n: items[at].n };
          else items.splice(isV && items[at] && /^V:/.test(items[at].t) ? at + 1 : at, 0, { t: 'L:' + s.from, n: -1 });
        }
        unit = s.to;
        out.push(...items);
      });
    for (let n = end; n < lines.length; n++) out.push({ t: lines[n], n });
    const text = out.map((x) => x.t).join(nl);
    let same = false;
    try { same = content(text) === content(abc); } catch (e) { /* 當成不同 */ }
    if (!same) return back('fail', ids.length);

    // 游標留在原本那一行（那一行是拿掉的 V: 時，移到下一行）
    const before = abc.slice(0, caret || 0).split(/\r?\n/);
    let row = before.length - 1;
    let col = before[row].length;
    let to = out.findIndex((x) => x.n === row);
    while (to < 0 && ++row < lines.length) (col = 0), (to = out.findIndex((x) => x.n === row));
    if (to < 0) to = 0;
    const pos = out.slice(0, to).reduce((a, x) => a + x.t.length + nl.length, 0) + Math.min(col, out[to].t.length);
    return { state: 'done', abc: text, caret: pos, voices: ids.length };
  }
  MB.groupVoices = groupVoices;
  if (typeof module !== 'undefined' && module.exports) module.exports = MB;
})(typeof globalThis !== 'undefined' ? globalThis : this);

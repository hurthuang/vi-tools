/*
 * 樂譜接在後面：辨識出來的一段（MusicXML 匯入的聲部）接到目前 ABC 的最後面。
 * 原本的 ABC 只動最後的終止線（|] 改成 |），其他一字不改。
 * appendInfo 先比較兩段（調號、拍號、聲部），appendAbc 照選的做法接。說明：docs/notes/music-append.md
 */
(function (g) {
  'use strict';
  const MB = (g.MB = g.MB || {});
  const M = MB.model;

  const rest = () => ({ voices: [[{ id: M.newId(), kind: 'rest', measureRest: true, value: 1, dots: 0, notes: [], src: {} }]], barline: 'single' });
  const events = (m) => [].concat(...m.voices);
  const typed = (m) => events(m).some((ev) => ev.src && ev.src.abc);
  const isRest = (m) => events(m).every((ev) => ev.measureRest);
  const longest = (m) => Math.max(...m.voices.map((v) => v.reduce((a, ev) => a + M.eventTicks(ev), 0)));
  const sameMeter = (a, b) => a.num === b.num && a.den === b.den;
  const meterName = (m) => m.num + '/' + m.den;

  /** 目前的 ABC：聲部照出現的順序；typed 是真的打出來的小節數（較短的聲部，解析時會補全休止）。 */
  function readOld(abc) {
    const r = MB.parseAbc(abc);
    const start = (p) => {
      for (const m of p.measures) for (const ev of events(m)) if (ev.src && ev.src.abc) return ev.src.abc[0];
      return Infinity;
    };
    const parts = (r.ensemble || r.score.parts).slice().sort((a, b) => start(a) - start(b));
    const N = Math.max(...parts.map((p) => p.measures.length));
    return {
      r, N,
      parts: parts.map((p, i) => {
        let n = p.measures.length;
        while (n > 0 && !typed(p.measures[n - 1])) n--;
        return { p, id: p.id, typed: n, label: (p.name || '').trim() || (parts.length === 1 ? '目前的聲部' : '第 ' + (i + 1) + ' 個聲部（' + p.id + '）') };
      }),
    };
  }
  const hasNotes = (abc) => !!abc.trim() && MB.parseAbc(abc).score.parts.some((p) => p.measures.some((m) => events(m).some((ev) => ev.kind === 'note')));

  /** 有幾小節剛好符合這個拍號。 */
  function meterFit(parts, meter) {
    return parts[0].measures.filter((m) => !isRest(m) && longest(m) === M.meterTicks(meter)).length;
  }

  /**
   * seg：{ parts, hasKey, hasMeter }（hasKey、hasMeter：這一段的譜上真的有寫調號、拍號）。
   * 回傳要不要問使用者：key、meter 是 null（不用問）或 { old, neu, … }；askParts 是聲部數不同。
   */
  function appendInfo(abc, seg) {
    const old = readOld(abc);
    const a = old.parts[0].p;
    const oldKey = M.keyAt(a, a.measures.length - 1);
    const oldMeter = M.meterAt(a, a.measures.length - 1);
    const k = seg.parts[0].measures[0].key;
    const t = seg.parts[0].measures[0].meter;
    let key = null;
    if (seg.hasKey && k && k.fifths !== oldKey.fifths) key = { old: M.keyName(oldKey), neu: M.keyName(k) };
    let meter = null;
    let meterKept = null;
    if (seg.hasMeter && t && !sameMeter(t, oldMeter)) {
      const x = { old: meterName(oldMeter), neu: meterName(t), fitOld: meterFit(seg.parts, oldMeter), fitNew: meterFit(seg.parts, t) };
      // 第二行起的譜不印拍號，辨識常亂猜：符合原本拍號的比較多（或一小節一樣長，如 3/4 和 6/8）就沿用；分不出來要問
      if (x.fitOld > x.fitNew || M.meterTicks(t) === M.meterTicks(oldMeter)) meterKept = x;
      else meter = x;
    }
    return { key, meter, meterKept, oldParts: old.parts.map((p) => p.label), newParts: seg.parts.map((p, i) => '第 ' + (i + 1) + ' 個聲部' + ((p.name || '').trim() ? '（' + p.name.trim() + '）' : '')), askParts: old.parts.length !== seg.parts.length };
  }

  /** 把聲部最後的終止線改成一般小節線；沒有小節線就補上。 */
  function closeEnd(abc, end) {
    let eol = abc.indexOf('\n', end);
    if (eol < 0) eol = abc.length;
    const tail = abc.slice(end, eol);
    const c = tail.indexOf('%');
    const music = c < 0 ? tail : tail.slice(0, c);
    const rem = c < 0 ? '' : tail.slice(c);
    let t = music.replace(/(^|[^:])\|\]/, '$1|');
    if (!/[|:]/.test(t)) t = t.replace(/\s*$/, ' |') + (rem ? ' ' : '');
    return { from: end, to: eol, text: t + rem };
  }

  /**
   * opt：{ key: 'old'|'new', meter: 'old'|'new', map: [新的第幾個聲部或 -1，照目前聲部的順序] }
   * 回傳 { abc, from, to, at, notes }：接上的是第 from～to 小節，at 是新內容在 ABC 裡的位置。
   */
  function appendAbc(abc, seg, opt) {
    opt = Object.assign({ key: 'old', meter: 'old' }, opt);
    const old = readOld(abc);
    const map = opt.map || old.parts.map((_, i) => (i < seg.parts.length ? i : -1));
    const n = Math.max(...seg.parts.map((p) => p.measures.length));
    const notes = [];

    // 接的地方：前一小節不滿
    const last = old.parts.map((o) => (o.typed === old.N ? o.p.measures[old.N - 1] : null)).find((m) => m && !isRest(m));
    if (last && old.N > 1 && longest(last) < M.meterTicks(M.meterAt(old.parts[0].p, old.N - 1))) notes.push('接的地方，前一小節拍數不足，截圖可能切在小節中間，請檢查');

    const prefix = [];
    const parts = old.parts.map((o, i) => {
      const src = map[i] >= 0 ? seg.parts[map[i]] : null;
      const measures = src ? src.measures.map((m) => Object.assign({}, m)) : [];
      while (measures.length < n) measures.push(rest());
      const oKey = M.keyAt(o.p, o.p.measures.length - 1);
      const oMeter = M.meterAt(o.p, o.p.measures.length - 1);
      const f = seg.parts[Math.max(0, map[i])].measures[0];
      const newKey = opt.key === 'new' && seg.hasKey && f.key && f.key.fifths !== oKey.fifths ? f.key : null;
      const newMeter = opt.meter === 'new' && seg.hasMeter && f.meter && !sameMeter(f.meter, oMeter) ? f.meter : null;
      // 補的全休止（較短的聲部）放在調號、拍號前面
      prefix.push('Z | '.repeat(old.N - o.typed) + (newKey ? '[K:' + M.keyName(newKey) + ']' : '') + (newMeter ? '[M:' + meterName(newMeter) + ']' : ''));
      // 開頭的調號、拍號由 prefix 寫；toAbc 只用拍號算全休止的長度（每個聲部給同一個值才不會重寫）
      measures[0].key = { fifths: 0, mode: 'major' };
      measures[0].meter = newMeter || oMeter;
      return { id: o.id, name: '', clef: o.p.clef, measures };
    });
    const out = MB.toAbc({ title: '', parts, ensemble: true, keyboard: false }, { unit: old.r.unitTicks }).abc;
    const seen = new Set();
    const lines = out.slice(out.indexOf('\nK:') + 1).split('\n').slice(1);
    const voices = /^\s*V:|\[V:/m.test(abc);
    const body = [];
    for (let k = 0; k < lines.length; k++) {
      const v = /^V:P(\d+)$/.exec(lines[k]);
      if (!v) {
        body.push(lines[k]);
        continue;
      }
      const i = +v[1] - 1;
      if (voices) body.push('V:' + old.parts[i].id);
      if (!seen.has(i)) {
        seen.add(i);
        lines[k + 1] = prefix[i] + lines[k + 1];
      }
    }

    // 原本的 ABC：每個聲部最後的小節線（從後面往前改，位置才不會跑掉）
    let head = abc.replace(/\s+$/, '');
    old.parts
      .filter((o) => o.typed)
      .map((o) => Math.max(...events(o.p.measures[o.typed - 1]).map((ev) => (ev.src && ev.src.abc ? ev.src.abc[1] : 0))))
      .sort((a, b) => b - a)
      .forEach((end) => {
        const e = closeEnd(head, end);
        head = head.slice(0, e.from) + e.text + head.slice(e.to);
      });
    head += '\n';
    const skip = seg.parts.length - new Set(map.filter((x) => x >= 0)).size;
    if (skip > 0) notes.push('這一段有 ' + skip + ' 個聲部沒有接上');
    if (map.some((x) => x < 0)) notes.push('沒有對應的聲部補了全休止');
    return { abc: head + body.join('\n').replace(/\s+$/, '') + '\n', from: old.N + 1, to: old.N + n, at: head.length + (voices ? body[0].length + 1 : 0), notes };
  }

  /** MusicXML 第一小節有沒有真的寫調號、拍號（沒寫時匯入會用 C 大調、4/4）。 */
  function xmlHas(xml) {
    const i = xml.search(/<measure[\s>]/);
    const j = xml.indexOf('</measure>', i);
    const first = xml.slice(i, j < 0 ? undefined : j);
    return { hasKey: /<key[\s>]/.test(first), hasMeter: /<time[\s>]/.test(first) };
  }

  MB.append = { info: appendInfo, abc: appendAbc, hasNotes, xmlHas };
  if (typeof module !== 'undefined' && module.exports) module.exports = MB;
})(typeof globalThis !== 'undefined' ? globalThis : this);

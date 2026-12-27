/*
 * ABC → 內部模型。支援國中小常見的子集：
 * 單音、和弦、休止符、附點、三連音、連結線、圓滑線、反覆與房號、
 * 調號、拍號、速度、力度記號、常用奏法、多聲部（鋼琴雙手）與 & 重疊聲部。
 */
(function (g) {
  'use strict';
  const MB = (g.MB = g.MB || {});
  const M = MB.model;

  const ACC = { '^': 'sharp', '^^': 'dsharp', _: 'flat', __: 'dflat', '=': 'natural' };
  const DYNAMICS = ['pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'ffff', 'sfz', 'sf', 'fp', 'fz', 'rfz'];
  const DECO_ARTIC = {
    staccato: 'staccato', '.': 'staccato',
    accent: 'accent', '>': 'accent', emphasis: 'accent', L: 'accent',
    tenuto: 'tenuto', arpeggio: 'arpeggio',
    fermata: 'fermata', H: 'fermata',
    // 換氣記號：寫在它後面那個音的前面（!breath!C 表示 C 之後換氣）；caesura 為斷句記號
    breath: 'breath', caesura: 'caesura',
    staccatissimo: 'staccatissimo', wedge: 'staccatissimo',
  };
  const DECO_ORN = {
    trill: 'trill', T: 'trill', t: 'trill',
    // 愛爾蘭音樂的 roll（~）效果近似迴音，比照迴音處理
    '~': 'turn', roll: 'turn', irishroll: 'turn',
    mordent: 'mordent', lowermordent: 'mordent', M: 'mordent',
    uppermordent: 'uppermordent', pralltriller: 'uppermordent', P: 'uppermordent',
    turn: 'turn', invertedturn: 'invertedturn', turnx: 'turn', invertedturnx: 'invertedturn',
  };
  const DECO_NAV = {
    segno: 'segno', S: 'segno', coda: 'coda', O: 'coda', fine: 'fine', dacoda: 'toCoda',
    'D.C.': { type: 'DC', to: null }, dacapo: { type: 'DC', to: null },
    'D.C.alfine': { type: 'DC', to: 'fine' }, 'D.C.alcoda': { type: 'DC', to: 'coda' },
    'D.S.': { type: 'DS', to: null }, 'D.S.alfine': { type: 'DS', to: 'fine' }, 'D.S.alcoda': { type: 'DS', to: 'coda' },
  };
  /** 文字註記（如 "^Fine"、"^D.C. al Fine"）轉成反覆指示；不是則回傳 null。 */
  function navFromText(text) {
    const t = text.replace(/^[\^_<>@]/, '').trim();
    if (/^fine\.?$/i.test(t)) return 'fine';
    if (/^to\s*coda$/i.test(t)) return 'toCoda';
    if (/^coda\.?$/i.test(t)) return 'codaStart';
    if (/^segno$/i.test(t)) return 'segno';
    const m = /^(d\.?\s*c\.?|da\s*capo|d\.?\s*s\.?|dal\s*segno)(?:\s*al\s*(fine|coda))?\.?$/i.exec(t);
    if (m) return { type: /^(d\.?\s*c|da\s*capo)/i.test(m[1]) ? 'DC' : 'DS', to: m[2] ? m[2].toLowerCase() : null };
    return null;
  }
  /**
   * 樂理試題常用的註記：
   * - 數字低音（BANA Sec. 30.2）：寫在下方、只有數字與升降的註記，"_6"、"_6/4"（上下疊，先寫上面的）、"_#"、"_7 #"（空格分開同一個音上的幾組數字）
   * - 級數分析（Par. 30.4）：寫在下方的羅馬數字，"_V65"、"_vii°7"、"_V7/V"；前面可以加調："_Ab:I"、"_a:i"
   * - 譜例方框（Par. 1.13.1）："^[A" 從這個音開始、"^A]" 到這個音結束、"^[A]" 只框這一個音（A 是方框的名稱）
   * 回傳 {kind, ...} 或 null。
   */
  const FIG_ACC = { '#': '#', '♯': '#', '+': '#', b: 'b', '♭': 'b', n: 'n', '♮': 'n' };
  const FIG_RE = /^[#♯+b♭n♮]?\d{0,2}[#♯+b♭n♮]?$/;
  const ROMAN_RE = /^(?:([A-Ga-g][#b♯♭]?)\s*[:：]\s*)?([#b♯♭]?(?:VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)[°o+øØ]?\d{0,3}(?:\/[#b♯♭]?(?:VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i))?)$/;
  function specialAnnotation(raw) {
    const pos = raw[0];
    const t = raw.slice(1).trim();
    if (!t) return null;
    if (pos === '^') {
      let m;
      if ((m = /^\[([A-Za-z0-9]{1,3})\]$/.exec(t))) return { kind: 'markOne', label: m[1] };
      if ((m = /^\[([A-Za-z0-9]{1,3})$/.exec(t))) return { kind: 'markStart', label: m[1] };
      if ((m = /^([A-Za-z0-9]{1,3})\]$/.exec(t))) return { kind: 'markEnd', label: m[1] };
      return null;
    }
    if (pos !== '_') return null;
    const cols = t.split(/\s+/);
    if (cols.every((c) => c.split('/').every((x) => x && FIG_RE.test(x))) && /[\d#♯+b♭n♮]/.test(t) && !ROMAN_RE.test(t)) {
      // 每一組由上到下：[{num, acc}]
      const columns = cols.map((c) =>
        c.split('/').map((x) => {
          const mm = /^([#♯+b♭n♮]?)(\d{0,2})([#♯+b♭n♮]?)$/.exec(x);
          return { num: mm[2] ? +mm[2] : null, acc: FIG_ACC[mm[1] || mm[3]] || null };
        })
      );
      return { kind: 'figure', columns };
    }
    const r = ROMAN_RE.exec(t.replace(/\s+/g, ''));
    if (r) return { kind: 'analysis', text: (r[1] ? r[1] + ':' : '') + r[2] };
    return null;
  }

  const DECO_HAIRPIN = {
    '<(': ['start', 'cresc'], 'crescendo(': ['start', 'cresc'],
    '<)': ['end', 'cresc'], 'crescendo)': ['end', 'cresc'],
    '>(': ['start', 'dim'], 'diminuendo(': ['start', 'dim'],
    '>)': ['end', 'dim'], 'diminuendo)': ['end', 'dim'],
  };

  function parseFraction(s) {
    const m = /^\s*(\d+)\s*\/\s*(\d+)/.exec(s);
    return m ? { num: +m[1], den: +m[2] } : null;
  }

  function parseMeter(s) {
    s = s.trim();
    if (s === 'C') return { num: 4, den: 4, symbol: 'C' };
    if (s === 'C|') return { num: 2, den: 2, symbol: 'C|' };
    const f = /^(\d+(?:\+\d+)*)\s*\/\s*(\d+)/.exec(s);
    if (f) {
      const num = f[1].split('+').reduce((a, b) => a + +b, 0);
      return { num, den: +f[2], symbol: null };
    }
    return null;
  }

  function parseKey(s) {
    const out = { key: null, clef: null };
    const cm = /clef\s*=\s*(\S+)/.exec(s);
    if (cm) out.clef = /bass|F/.test(cm[1]) ? 'bass' : 'treble';
    let body = s.replace(/\w+\s*=\s*\S+/g, '').trim();
    if (/^bass\b/.test(body)) { out.clef = 'bass'; body = body.slice(4).trim(); }
    if (/^treble\b/.test(body)) { out.clef = 'treble'; body = body.slice(6).trim(); }
    if (!body || /^none/i.test(body)) {
      out.key = body ? { fifths: 0, mode: 'major' } : null;
      return out;
    }
    const m = /^([A-Ga-g])([#b]?)\s*([A-Za-z]*)/.exec(body);
    if (!m) return out;
    const tonic = m[1].toUpperCase() + m[2];
    const modeStr = m[3].toLowerCase();
    let mode = 'major';
    if (modeStr === 'm' || modeStr.startsWith('min') || modeStr.startsWith('aeo')) mode = 'minor';
    else if (modeStr.startsWith('dor')) mode = 'dorian';
    else if (modeStr.startsWith('mix')) mode = 'mixolydian';
    else if (modeStr.startsWith('lyd')) mode = 'lydian';
    else if (modeStr.startsWith('phr')) mode = 'phrygian';
    else if (modeStr.startsWith('loc')) mode = 'locrian';
    const fifths = M.tonicFifths(tonic) + M.MODE_OFFSET[mode];
    out.key = { fifths: Math.max(-7, Math.min(7, fifths)), mode };
    return out;
  }

  function parseTempo(s) {
    const m = /(\d+)\s*\/\s*(\d+)\s*=\s*(\d+)/.exec(s);
    if (m) {
      const ticks = (M.TPW * +m[1]) / +m[2];
      const v = M.exactValue(ticks);
      if (v) return { value: v.value, dots: v.dots, bpm: +m[3] };
    }
    const n = /^\s*(\d+)\s*$/.exec(s);
    if (n) return { value: 4, dots: 0, bpm: +n[1] };
    return null;
  }

  /**
   * options.unit：要轉點字的聲部（parseAbc 回傳的 units 裡的 key）；沒有或找不到就自動選。
   */
  function parseAbc(text, options) {
    const opt = options || {};
    const warnings = [];
    const warnOnce = new Set();
    function warn(msg, pos) {
      warnings.push({ msg, pos });
    }
    function warnKind(kind, msg, pos) {
      if (warnOnce.has(kind)) return;
      warnOnce.add(kind);
      warn(msg, pos);
    }

    const score = { title: '', composer: '', tempo: null, keyboard: false, parts: [] };
    let unitLen = null; // {num, den}
    let meter = null;
    let key = null;
    let headerClef = null;

    const voices = []; // {id, name, clef, measures, cur, ...}
    let scoreGroups = null; // %%score 的分組（聲部 id 陣列的陣列）
    const userDeco = {}; // U: 自訂裝飾記號
    const voiceById = {};
    let curVoice = null;

    function getVoice(id) {
      if (!voiceById[id]) {
        const v = {
          id, clef: null, name: '', measures: [],
          cur: null, pendingTie: null, tuplet: null, broken: null,
          deco: newDeco(), slurPending: 0, lastEvent: null, overlay: 0,
          pendingKey: null, pendingMeter: null, pendingStartRepeat: false, pendingVolta: null,
          lyricLine: null, lyricVerse: 0, lineStartPending: false,
        };
        voiceById[id] = v;
        voices.push(v);
      }
      return voiceById[id];
    }
    function newDeco() {
      return { figures: [], analysis: [], markStart: [], markEnd: [], dynamic: null, words: [], chords: [], artic: [], hairpinStart: null, hairpinEnd: null, fingers: [], ornaments: [], pedal: [], nav: [], graces: null };
    }
    function ensureMeasure(v) {
      if (!v.cur) {
        v.cur = {
          voices: [[]], startRepeat: v.pendingStartRepeat, endRepeat: false,
          volta: v.pendingVolta, barline: 'single',
        };
        if (v.pendingKey) v.cur.key = v.pendingKey;
        if (v.pendingMeter) v.cur.meter = v.pendingMeter;
        v.pendingKey = v.pendingMeter = null;
        v.pendingStartRepeat = false;
        v.pendingVolta = null;
        for (const k of v.pendingNav || []) applyNav(v, v.cur, k, true);
        v.pendingNav = [];
      }
      return v.cur;
    }
    function curList(v) {
      const m = ensureMeasure(v);
      return m.voices[m.voices.length - 1];
    }
    function closeMeasure(v, bar) {
      const m = v.cur;
      if (!m || m.voices.every((vv) => vv.length === 0)) {
        // 空小節（例如行首的 |: 或連續的小節線）：只把旗標記到前後小節
        const last = v.measures[v.measures.length - 1];
        if (bar.endRepeat && last) last.endRepeat = true;
        if (bar.type !== 'single' && last) last.barline = bar.type;
        if (bar.startRepeat) {
          if (m) m.startRepeat = true;
          else v.pendingStartRepeat = true;
        }
        if (bar.volta) {
          if (m) m.volta = bar.volta;
          else v.pendingVolta = bar.volta;
        }
        return;
      }
      m.voices = m.voices.filter((vv) => vv.length);
      // 小節線前的反覆指示（如 "^Fine"|）屬於這個小節的結尾；Segno 屬於下一小節
      for (const k of v.deco.nav) {
        if (k === 'segno') (v.pendingNav = v.pendingNav || []).push(k);
        else applyNav(v, m, k, false);
      }
      v.deco.nav = [];
      m.endRepeat = !!bar.endRepeat;
      m.barline = bar.type;
      v.measures.push(m);
      v.cur = null;
      v.tuplet = null;
      if (bar.startRepeat) v.pendingStartRepeat = true;
      if (bar.volta) v.pendingVolta = bar.volta;
    }

    function unitTicks() {
      const u = unitLen || (meter && meter.num / meter.den < 0.75 ? { num: 1, den: 16 } : { num: 1, den: 8 });
      return (M.TPW * u.num) / u.den;
    }

    function applyField(name, value, v, pos) {
      switch (name) {
        case 'T':
          if (!score.title) score.title = value.trim();
          break;
        case 'C':
          if (!score.composer) score.composer = value.trim();
          break;
        case 'L': {
          const f = parseFraction(value);
          if (f) unitLen = f;
          break;
        }
        case 'M': {
          const mt = parseMeter(value);
          if (!mt) {
            warn('無法辨識的拍號「' + value.trim() + '」，改用 4/4', pos);
          }
          const nm = mt || { num: 4, den: 4, symbol: null };
          if (v) {
            if (!meter) meter = nm;
            setPending(v, 'meter', nm, pos);
          } else meter = nm;
          break;
        }
        case 'U': {
          const um = /^\s*([~H-Wh-w])\s*=\s*[!+]?([^!+\s]+)[!+]?/.exec(value);
          if (um) userDeco[um[1]] = um[2];
          break;
        }
        case 'Q': {
          const t = parseTempo(value);
          if (t && !score.tempo) score.tempo = t;
          // 速度文字：Q:"Allegro" 1/4=120
          const qt = /"([^"]*)"/.exec(value);
          if (qt && qt[1].trim() && !score.tempoText) score.tempoText = qt[1].trim();
          break;
        }
        case 'K': {
          const k = parseKey(value);
          if (!v) {
            key = k.key || { fifths: 0, mode: 'major' };
            if (k.clef) headerClef = k.clef;
          } else {
            // 還沒有任何音符時出現的 K:，視為整首曲子的調號
            if (k.key && voices.every((vv) => !vv.measures.length && (!vv.cur || vv.cur.voices.every((x) => !x.length)))) key = k.key;
            if (k.key) setPending(v, 'key', k.key, pos);
            if (k.clef) v.clef = k.clef;
          }
          break;
        }
        case 'V': {
          const m = /^\s*(\S+)(.*)$/.exec(value);
          if (!m) break;
          const vv = getVoice(m[1]);
          const rest = m[2];
          const cm = /clef\s*=\s*(\S+)/.exec(rest);
          if (cm) vv.clef = /bass|F/.test(cm[1]) ? 'bass' : 'treble';
          else if (/\bbass\b/.test(rest)) vv.clef = 'bass';
          const nm = /(?:name|nm)\s*=\s*"([^"]*)"/.exec(rest);
          if (nm) vv.name = nm[1];
          curVoice = vv;
          break;
        }
        default:
          break;
      }
    }
    function setPending(v, what, val, pos) {
      const m = v.cur;
      if (m && m.voices.every((vv) => vv.length === 0)) m[what] = val;
      else if (m) {
        if (what === 'key') v.pendingKey = val;
        else v.pendingMeter = val;
        warn('調號或拍號在小節中途改變，已移到下一小節', pos);
      } else if (what === 'key') v.pendingKey = val;
      else v.pendingMeter = val;
    }

    // ---- 逐行處理 ----
    const lines = [];
    {
      let pos = 0;
      for (const line of text.split('\n')) {
        lines.push({ text: line.replace(/\r$/, ''), pos });
        pos += line.length + 1;
      }
    }

    let inHeader = true;
    for (const { text: raw, pos } of lines) {
      const line = raw;
      // %%score / %%staves：大括號裡的聲部是同一個樂器的雙手（鋼琴），其他各自一個聲部
      const sd = /^\s*%%(?:score|staves)\s+(.*)$/.exec(line);
      if (sd) {
        scoreGroups = [];
        let brace = null;
        for (const tok of sd[1].match(/[{}]|[^\s{}()[\]|]+/g) || []) {
          if (tok === '{') brace = [];
          else if (tok === '}') {
            if (brace && brace.length) scoreGroups.push(brace);
            brace = null;
          } else if (brace) brace.push(tok);
          else scoreGroups.push([tok]);
        }
        continue;
      }
      // %%setbarnb N：第一小節的編號（摘錄的譜例從第 N 小節開始）
      const sb = /^\s*%%setbarnb\s+(\d+)/.exec(line);
      if (sb) {
        score.firstNumber = +sb[1];
        continue;
      }
      if (/^\s*%/.test(line)) continue; // 註解與 %% 指令
      if (inHeader) {
        const f = /^([A-Za-z]):(.*)$/.exec(line);
        if (f) {
          if (f[1] === 'V') {
            applyField('V', f[2], null, pos);
            continue;
          }
          applyField(f[1], f[2], null, pos);
          if (f[1] === 'K') {
            inHeader = false;
            curVoice = null;
            if (!meter) meter = { num: 4, den: 4, symbol: null };
          }
          continue;
        }
        if (!line.trim()) continue;
        // 寫錯的標頭欄位（例如 Q="..."）：略過，不要因此提早結束標頭
        if (/^[A-Za-z]\s*=/.test(line)) {
          warn('無法辨識的標頭欄位「' + line.trim() + '」（欄位應寫成 字母:內容），已略過', pos);
          continue;
        }
        // 沒有 K: 就直接開始音符：容許省略標頭
        inHeader = false;
        curVoice = null;
        if (!meter) meter = { num: 4, den: 4, symbol: null };
        if (!key) key = { fifths: 0, mode: 'major' };
      }
      const f = /^([A-Za-z]):(.*)$/.exec(line);
      if (f) {
        if ('wWsr'.includes(f[1])) {
          if (f[1] === 'w') applyLyrics(curVoice || voices[0], f[2], pos);
          else if (f[1] === 'W') warnKind('words', '曲末歌詞（W:）目前不轉換，已略過', pos);
          continue;
        }
        if (f[1] === 'V') {
          applyField('V', f[2], null, pos);
          continue;
        }
        if (!curVoice) curVoice = voices[0] || getVoice('1');
        applyField(f[1], f[2], curVoice, pos);
        continue;
      }
      if (!line.trim()) continue;
      if (!curVoice) curVoice = voices[0] || getVoice('1');
      parseMusic(line, pos);
    }

    function parseMusic(line, base) {
      const v0 = curVoice;
      // 這一行的音符（給下面的 w: 歌詞對應），並記下這一行從哪一小節開始（點字歌曲譜依此分段）
      v0.lyricLine = [];
      v0.lyricVerse = 0;
      v0.lineStartPending = true;
      let v = v0;
      let i = 0;
      const n = line.length;
      while (i < n) {
        const c = line[i];
        const rest = line.slice(i);
        const pos = base + i;
        let m;
        // 註解
        if (c === '%') break;
        // 空白、斷行記號（$、\）、間距 y、反引號
        if (c === ' ' || c === '\t' || c === '`' || c === '\\' || c === 'y' || c === '$') { i++; continue; }
        // 行內欄位 [K:..] [M:..] [V:..]
        if ((m = /^\[([A-Za-z]):([^\]]*)\]/.exec(rest))) {
          if (m[1] === 'V') {
            applyField('V', m[2], null, pos);
            v = curVoice;
          } else applyField(m[1], m[2], v, pos);
          i += m[0].length;
          continue;
        }
        // 小節線
        if ((m = /^(:+\|*:+|:*\[\|:*|:*\|\]|:*\|\|:*|:+\|\d*|\|+:+|\|\d+|\||\[\d+)/.exec(rest))) {
          const tok = m[0];
          const bar = { type: 'single', startRepeat: false, endRepeat: false, volta: null };
          if (/^:/.test(tok)) bar.endRepeat = true;
          if (/:$/.test(tok)) bar.startRepeat = true;
          if (/^:+\|*:+$/.test(tok)) { bar.endRepeat = true; bar.startRepeat = true; }
          if (/\|\]/.test(tok)) bar.type = 'final';
          else if (/\|\||\[\|/.test(tok)) bar.type = 'double';
          const vm = /(\d+)$/.exec(tok);
          if (vm) bar.volta = vm[1];
          i += tok.length;
          // 小節線後緊接的房號 [1、[2
          const after = /^\s*\[(\d+)/.exec(line.slice(i));
          if (after && !bar.volta) {
            bar.volta = after[1];
            i += after[0].length;
          }
          if (tok[0] === '[' && /^\[\d/.test(tok)) {
            // 單獨的 [1 視為房號（不結束小節）
            ensureMeasure(v).volta = bar.volta;
            continue;
          }
          closeMeasure(v, bar);
          continue;
        }
        // 重疊聲部
        if (c === '&') {
          const mm = ensureMeasure(v);
          mm.voices.push([]);
          i++;
          continue;
        }
        // 裝飾
        if ((m = /^!([^!]*)!/.exec(rest)) || (m = /^\+([^+]*)\+/.exec(rest))) {
          addDeco(v, m[1], pos);
          i += m[0].length;
          continue;
        }
        // U: 自訂的裝飾記號（例如 U:w=!wedge!，之後的 w 代表 wedge）；也容許寫在行中
        if ((m = /^U:\s*([~H-Wh-w])\s*=\s*[!+]?([^!+\s|]+)[!+]?/.exec(rest))) {
          userDeco[m[1]] = m[2];
          i += m[0].length;
          continue;
        }
        if ('.~HJLMOPSTtuv'.includes(c) || userDeco[c]) {
          addDeco(v, c, pos);
          i++;
          continue;
        }
        // 和弦名稱 / 註解文字
        if ((m = /^"([^"]*)"/.exec(rest))) {
          const nav = navFromText(m[1]);
          const special = specialAnnotation(m[1]);
          if (nav) v.deco.nav.push(nav);
          // 數字低音、級數分析（Sec. 30）、譜例方框標記（Par. 1.13）
          else if (special) {
            if (special.kind === 'figure') v.deco.figures.push(...special.columns);
            else if (special.kind === 'analysis') v.deco.analysis.push(special.text);
            else if (special.kind === 'markStart') v.deco.markStart.push(special.label);
            else if (special.kind === 'markEnd') v.deco.markEnd.push(special.label);
            else {
              v.deco.markStart.push(special.label);
              v.deco.markEnd.push(special.label);
            }
          }
          // 註解文字（"^dolce"、"_rit." 等，開頭是 ^ _ < > @）：文字表情（Par. 22.3）
          else if (/^[\^_<>@]/.test(m[1])) {
            // 樂譜字型的符號（Unicode 私用區）略過；沒有字母的文字不轉換
            const w = m[1].slice(1).replace(/[\ue000-\uf8ff]/g, '').trim();
            if (/[A-Za-z\u00c0-\u024f\u3400-\u9fff]/.test(w)) v.deco.words.push(w);
          }
          // 沒有位置記號的是和弦名稱（"C"、"G7"、"Bb/D"、"N.C."），寫在它開始的音或休止符前面
          else if (/^\s*([A-G]|N\.?\s*C\.?\s*$)/.test(m[1])) v.deco.chords.push(m[1].trim());
          // 其他文字（例如沒加位置記號的 "cresc."）當作文字表情
          else if (/[A-Za-z\u00c0-\u024f\u3400-\u9fff]/.test(m[1])) v.deco.words.push(m[1].trim());
          // \u53ea\u5beb\u7d1a\u6578\uff08TMD \u532f\u51fa\u7684 "1"\u3001"4"\u3001"5"\uff09\uff1a\u4e0d\u77e5\u9053\u6839\u97f3\uff0c\u7121\u6cd5\u64ad\u653e\u4e5f\u7121\u6cd5\u8f49\u9ede\u5b57
          else if (/^\s*\d+\s*$/.test(m[1]))
            warnKind('chorddegree', '\u548c\u5f26\u8a18\u865f\u53ea\u5beb\u4e86\u7d1a\u6578\uff08"' + m[1].trim() + '"\uff09\uff0c\u6c92\u6709\u548c\u5f26\u540d\u7a31\uff0c\u5df2\u7565\u904e\uff1b\u8acb\u5728\u5f15\u865f\u5167\u5beb\u548c\u5f26\u540d\u7a31\uff08\u4f8b\u5982 "C"\uff09\uff0cTMD \u7684\u6a02\u8b5c\u53ef\u6539\u958b MusicXML \u6a94', pos);
          else warnKind('chordsym', '無法辨識的和弦名稱或註記（"' + m[1] + '"），已略過', pos);
          i += m[0].length;
          continue;
        }
        // 倚音
        if ((m = /^\{(\/?)([^}]*)\}/.exec(rest))) {
          const graces = [];
          const gre = /(\^\^|\^|__|_|=)?([A-Ga-g])([',]*)(\d*)(\/*)(\d*)/g;
          let gm;
          while ((gm = gre.exec(m[2]))) {
            // 倚音長度以八分音符為基準（與一般 ABC 軟體的顯示一致）
            const t = (M.TPW / 8) * lengthMult(gm[4], gm[5], gm[6]);
            const ex = M.exactValue(Math.round(t)) || { value: 8, dots: 0 };
            const n = makeNote(gm[1], gm[2], gm[3], false);
            delete n.tie;
            graces.push({ notes: [n], value: ex.value, dots: ex.dots, slash: false });
          }
          // 單一倚音：有斜線為短倚音，沒有為長倚音；多個倚音一律視為短倚音
          if (graces.length === 1) graces[0].slash = !!m[1];
          if (graces.length) v.deco.graces = (v.deco.graces || []).concat(graces);
          i += m[0].length;
          continue;
        }
        // 連音 (3 (3:2:3
        if ((m = /^\((\d+)(?::(\d*))?(?::(\d*))?/.exec(rest))) {
          const p = +m[1];
          const compound = meter && meter.num % 3 === 0 && meter.num > 3;
          const defQ = { 2: 3, 3: 2, 4: 3, 6: 2, 8: 3 }[p] || (compound ? 3 : 2);
          const q = m[2] ? +m[2] : defQ;
          const r = m[3] ? +m[3] : p;
          v.tuplet = { n: p, of: q, left: r, first: true };
          i += m[0].length;
          continue;
        }
        // 圓滑線
        if (c === '(') { v.slurPending++; i++; continue; }
        if (c === ')') {
          if (v.lastEvent) v.lastEvent.slurEnd = (v.lastEvent.slurEnd || 0) + 1;
          i++;
          continue;
        }
        // 附點節奏 > <
        if ((m = /^(>+|<+)/.exec(rest))) {
          const k = m[0].length;
          const f = 1 - Math.pow(0.5, k);
          if (v.lastEvent && v.lastEvent._ticks) {
            if (m[0][0] === '>') {
              v.broken = 1 - f;
              v.lastEvent._ticks = v.lastEvent._ticks * (1 + f);
            } else {
              v.broken = 1 + f;
              v.lastEvent._ticks = v.lastEvent._ticks * (1 - f);
            }
          }
          i += k;
          continue;
        }
        // 連結線
        if (c === '-') {
          if (v.lastEvent && v.lastEvent.kind === 'note') v.lastEvent.notes.forEach((nn) => (nn.tie = true));
          i++;
          continue;
        }
        // 多小節休止 Z4
        if ((m = /^[ZX](\d*)/.exec(rest))) {
          const count = m[1] ? +m[1] : 1;
          for (let k = 0; k < count; k++) {
            const ev = { id: M.newId(), kind: 'rest', measureRest: true, value: 1, dots: 0, notes: [], src: { abc: [pos, pos + m[0].length] } };
            if (m[0][0] === 'X') ev.hidden = true;
            curList(v).push(ev);
            if (k < count - 1) closeMeasure(v, { type: 'single' });
          }
          i += m[0].length;
          continue;
        }
        // 休止符
        if ((m = /^[zx](\d*)(\/*)(\d*)/.exec(rest))) {
          const ev = { id: M.newId(), kind: 'rest', notes: [], src: { abc: [pos, pos + m[0].length] } };
          // x：隱藏休止符（五線譜不畫，只補滿小節）；點字照樣寫成休止符，寫回 ABC 時保留 x
          if (m[0][0] === 'x') ev.hidden = true;
          ev._ticks = unitTicks() * lengthMult(m[1], m[2], m[3]);
          // 長度為 0 的隱形休止符（如 x0）只是排版用途，略過
          if (ev._ticks > 0) pushEvent(v, ev);
          i += m[0].length;
          continue;
        }
        // 和弦
        if (c === '[') {
          const close = line.indexOf(']', i);
          if (close < 0) { warn('和弦缺少右括號 ]', pos); i++; continue; }
          const inner = line.slice(i + 1, close);
          let j = close + 1;
          const lm = /^(\d*)(\/*)(\d*)/.exec(line.slice(j));
          j += lm[0].length;
          const notes = [];
          let firstMult = null;
          const nre = /!([^!]*)!|(\^\^|\^|__|_|=)?([A-Ga-g])([',]*)(\d*)(\/*)(\d*)(-?)/g;
          let nm;
          let innerFingers = [];
          while ((nm = nre.exec(inner))) {
            if (nm[1] !== undefined) {
              // 和弦內個別音的指法，如 [!1!C!3!E!5!G]
              if (/^[0-5]$/.test(nm[1])) innerFingers.push(nm[1]);
              continue;
            }
            const note = makeNote(nm[2], nm[3], nm[4], nm[8] === '-');
            if (innerFingers.length) note.finger = innerFingers.join('');
            innerFingers = [];
            notes.push(note);
            if (firstMult === null) firstMult = lengthMult(nm[5], nm[6], nm[7]);
          }
          if (!notes.length) { i = j; continue; }
          const ev = { id: M.newId(), kind: 'note', notes, src: { abc: [pos, base + j] } };
          ev._ticks = unitTicks() * (firstMult || 1) * lengthMult(lm[1], lm[2], lm[3]);
          pushEvent(v, ev);
          i = j;
          continue;
        }
        // 音符
        if ((m = /^(\^\^|\^|__|_|=)?([A-Ga-g])([',]*)(\d*)(\/*)(\d*)/.exec(rest))) {
          const ev = { id: M.newId(), kind: 'note', notes: [makeNote(m[1], m[2], m[3], false)], src: { abc: [pos, pos + m[0].length] } };
          ev._ticks = unitTicks() * lengthMult(m[4], m[5], m[6]);
          pushEvent(v, ev);
          i += m[0].length;
          continue;
        }
        warn('無法辨識的字元「' + c + '」', pos);
        i++;
      }
    }

    function lengthMult(num, slashes, den) {
      const a = num ? +num : 1;
      if (!slashes) return a;
      if (den) return a / +den;
      return a / Math.pow(2, slashes.length);
    }

    function makeNote(acc, letter, marks, tie) {
      let octave = letter === letter.toUpperCase() ? 4 : 5;
      for (const ch of marks) octave += ch === "'" ? 1 : -1;
      return { step: letter.toUpperCase(), octave, accidental: acc ? ACC[acc] : null, tie: !!tie };
    }

    function addDeco(v, name, pos) {
      if (userDeco[name] && userDeco[name] !== name) name = userDeco[name];
      if (DYNAMICS.includes(name)) { v.deco.dynamic = name; return; }
      if (/^[0-5]$/.test(name)) { v.deco.fingers.push(name); return; }
      if (DECO_ORN[name]) { v.deco.ornaments.push(DECO_ORN[name]); return; }
      if (name === 'ped') { v.deco.pedal.push('down'); return; }
      if (name === 'ped-up') { v.deco.pedal.push('up'); return; }
      if (DECO_NAV[name]) { v.deco.nav.push(DECO_NAV[name]); return; }
      if (DECO_ARTIC[name]) { v.deco.artic.push(DECO_ARTIC[name]); return; }
      if (DECO_HAIRPIN[name]) {
        const [what, kind] = DECO_HAIRPIN[name];
        if (what === 'start') v.deco.hairpinStart = kind;
        else {
          // ABC 的 )! 標在結束的音符之前；點字的終止號放在該音符之後
          v.deco.hairpinEnd = kind;
        }
        return;
      }
      warnKind('deco:' + name, '裝飾記號「' + name + '」目前不轉換，已略過', pos);
    }

    /** 套用反覆指示。atStart：出現在小節開頭（還沒有音符）。 */
    function applyNav(v, m, k, atStart) {
      if (k === 'segno') m.segno = true;
      else if (k === 'fine') m.fine = true;
      else if (k === 'toCoda') m.toCoda = true;
      else if (k === 'codaStart') m.codaStart = true;
      else if (k === 'coda') {
        // Coda 記號：第一次出現是「跳到 Coda」的位置，之後出現在小節開頭是 Coda 段落的開始
        const seen = v.measures.some((x) => x.toCoda || x.jump);
        if (seen && atStart) m.codaStart = true;
        else m.toCoda = true;
      } else if (typeof k === 'object') m.jump = { type: k.type, to: k.to };
    }

    function pushEvent(v, ev) {
      if (v.broken) {
        ev._ticks *= v.broken;
        v.broken = null;
      }
      if (v.tuplet) {
        ev.tuplet = { n: v.tuplet.n, of: v.tuplet.of, start: v.tuplet.first, end: v.tuplet.left === 1 };
        v.tuplet.first = false;
        v.tuplet.left--;
        if (v.tuplet.left <= 0) v.tuplet = null;
      }
      const d = v.deco;
      if (d.dynamic) ev.dynamic = d.dynamic;
      if (d.words.length) ev.words = d.words.slice();
      if (d.chords.length) ev.chords = d.chords.slice();
      if (d.figures.length) ev.figures = d.figures.slice();
      if (d.analysis.length) ev.analysis = d.analysis.slice();
      if (d.markStart.length) ev.markStart = d.markStart.slice();
      if (d.markEnd.length) ev.markEnd = d.markEnd.slice();
      if (d.artic.length) ev.articulations = d.artic.slice();
      if (d.hairpinStart) ev.hairpinStart = d.hairpinStart;
      if (d.hairpinEnd) ev.hairpinEnd = d.hairpinEnd;
      if (d.ornaments.length) ev.ornaments = d.ornaments.slice();
      if (d.graces) ev.graces = d.graces;
      // 踏板：!ped-up!!ped! 在同一音 = 換踏板；!ped! = 踩下；!ped-up! = 此音後放開
      if (d.pedal.length) {
        const up = d.pedal.indexOf('up');
        const down = d.pedal.indexOf('down');
        if (up >= 0 && down > up) ev.pedalChange = true;
        else {
          if (down >= 0) ev.pedalDown = true;
          if (up >= 0) ev.pedalUp = true;
        }
      }
      // 指法：寫在和弦外的指法依和弦內音的書寫順序對應（!1!!3!!5![CEG] → C=1、E=3、G=5）；
      // 單音有兩個指法時視為換指（!4!!3!）
      if (d.fingers.length && ev.kind === 'note') {
        if (ev.notes.length === 1) ev.notes[0].finger = d.fingers.join('');
        else d.fingers.forEach((f, k) => ev.notes[k] && (ev.notes[k].finger = f));
      }
      const mm = ensureMeasure(v);
      for (const k of d.nav) applyNav(v, mm, k, mm.voices.every((x) => !x.length));
      v.deco = newDeco();
      if (v.slurPending) {
        ev.slurStart = v.slurPending;
        v.slurPending = 0;
      }
      curList(v).push(ev);
      v.lastEvent = ev;
      if (v.lineStartPending) {
        mm.lineStart = true;
        v.lineStartPending = false;
      }
      if (ev.kind === 'note' && v.lyricLine) v.lyricLine.push({ ev, bar: v.measures.length });
    }

    /**
     * w: 歌詞（ABC 2.1 §4.3）：空白或 - 分開音節（- 表示同一個字的下一個音節），_ 表示前一個音節延長到下一個音，
     * * 跳過一個音，| 跳到下一小節，~ 是音節裡的空白，\- 是字面的連字號。休止符不對應歌詞。
     * 同一行音樂後面的第二個 w: 是第二段歌詞。
     */
    function applyLyrics(v, text, pos) {
      const items = (v && v.lyricLine) || [];
      if (!items.length) {
        warnKind('lyrics-nomusic', '歌詞（w:）前面沒有可對應的音符，已略過', pos);
        return;
      }
      const verse = v.lyricVerse++;
      let idx = 0;
      let syl = '';
      let has = false;
      let prevHyphen = false;
      let extra = 0;
      const put = (lyr) => {
        if (idx >= items.length) {
          extra++;
          return;
        }
        const ev = items[idx++].ev;
        (ev.lyrics = ev.lyrics || [])[verse] = lyr;
      };
      const flush = (hyphen) => {
        if (has) {
          put({ text: syl, syllabic: prevHyphen ? (hyphen ? 'middle' : 'end') : hyphen ? 'begin' : 'single' });
          prevHyphen = hyphen;
        }
        syl = '';
        has = false;
      };
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '%') break;
        if (c === '\\' && text[i + 1] === '-') {
          syl += '-';
          has = true;
          i++;
        } else if (c === ' ' || c === '\t') flush(false);
        else if (c === '-') flush(true);
        else if (c === '_') {
          flush(false);
          put({ extend: true });
        } else if (c === '*') {
          flush(false);
          put(null);
        } else if (c === '|') {
          flush(false);
          const bar = idx > 0 ? items[idx - 1].bar : -1;
          while (idx < items.length && items[idx].bar <= bar) idx++;
        } else if (c === '~') {
          syl += ' ';
          has = true;
        } else {
          syl += c;
          has = true;
        }
      }
      flush(false);
      if (extra) warnKind('lyrics-extra', '歌詞的音節比音符多（多出 ' + extra + ' 個），多的已略過', pos);
    }

    // 收尾：未結束的小節
    for (const v of voices) if (v.cur) closeMeasure(v, { type: 'single' });
    if (!voices.length) getVoice('1');

    // 時值換算：ticks → 音符時值（無法表示者拆成連結音）
    for (const v of voices) {
      for (const m of v.measures) {
        m.voices = m.voices.map((list) => {
          const out = [];
          for (const ev of list) {
            if (ev.measureRest) { out.push(ev); continue; }
            const ticks = Math.round(ev._ticks);
            delete ev._ticks;
            const ex = M.exactValue(ticks);
            if (ex) {
              ev.value = ex.value;
              ev.dots = ex.dots;
              out.push(ev);
              continue;
            }
            const parts = !ev.tuplet && M.decomposeTicks(ticks);
            if (!parts) {
              warn('無法表示的時值，已改為四分音符', ev.src.abc[0]);
              ev.value = 4;
              ev.dots = 0;
              out.push(ev);
              continue;
            }
            parts.forEach((p, k) => {
              const e = k === 0 ? ev : M.cloneEvent(ev);
              if (k > 0) {
                e.src = { abc: ev.src.abc.slice() };
                // 拆開的後半是同一個音節延長
                if (ev.lyrics) e.lyrics = ev.lyrics.map((l) => (l ? { extend: true } : null));
                delete e.dynamic;
                delete e.articulations;
                delete e.slurStart;
                delete e.hairpinStart;
              }
              e.value = p.value;
              e.dots = p.dots;
              if (e.kind === 'note' && k < parts.length - 1) e.notes.forEach((nn) => (nn.tie = true));
              if (k < parts.length - 1) {
                delete e.slurEnd;
                delete e.hairpinEnd;
              }
              out.push(e);
            });
          }
          return out;
        });
      }
    }

    // 組成 Score
    let used = voices.filter((v) => v.measures.length);
    if (!used.length) used.push(voices[0]);
    // 只有和弦名稱的聲部（全是休止符）：和弦併到旋律聲部，不另外當成一手
    const chordVoices = used.filter((v) => M.isChordOnly(v));
    if (chordVoices.length && chordVoices.length < used.length) used = used.filter((v) => !chordVoices.includes(v));
    else chordVoices.length = 0;
    // 可選擇轉點字的聲部（units）：有 %%score 時照它分組（大括號是鋼琴雙手）；
    // 沒有時前兩個聲部當鋼琴雙手（預設），也可以單獨選任一聲部
    const units = [];
    if (scoreGroups) {
      const seen = new Set();
      for (const g of scoreGroups) {
        const vs = g.map((id) => voiceById[id]).filter((v) => v && used.includes(v) && !seen.has(v));
        vs.forEach((v) => seen.add(v));
        if (vs.length >= 2) units.push({ voices: vs.slice(0, 2), keyboard: true });
        else if (vs.length) units.push({ voices: vs, keyboard: false });
        for (const v of vs.slice(2)) units.push({ voices: [v], keyboard: false });
      }
      for (const v of used) if (!seen.has(v)) units.push({ voices: [v], keyboard: false });
    } else {
      if (used.length >= 2) units.push({ voices: used.slice(0, 2), keyboard: true, legacy: true });
      for (const v of used) units.push({ voices: [v], keyboard: false });
    }
    for (const u of units) {
      u.key = u.voices.map((v) => v.id).join('+');
      const names = [...new Set(u.voices.map((v) => v.name || '').filter(Boolean))];
      u.label = u.keyboard ? (names.length ? names.join('＋') : u.voices.map((v) => v.id).join('＋')) + '（鋼琴雙手）' : u.voices[0].name || '聲部 ' + u.voices[0].id;
    }
    // 預設：有 %%score（例如從 MusicXML 匯入）時名稱像旋律的聲部優先，否則第一個
    const unit =
      units.find((u) => u.key === opt.unit) ||
      (scoreGroups && units.find((u) => /lead|melod|voice|vocal|soprano|旋律|歌/i.test(u.voices.map((v) => v.name).join(' ')))) ||
      units[0];
    const chosen = unit.voices.slice();
    // 沒有 %%score 的兩個聲部：音域高的當右手（例如 TMD 匯出的 Bass 在前、旋律在後）；
    // 已用譜號標明第一聲部高音、第二聲部低音的照原本順序
    if (unit.legacy && !(chosen[0].clef === 'treble' && chosen[1].clef === 'bass')) {
      const mean = (v) => {
        let s = 0;
        let c = 0;
        for (const m of v.measures) for (const l of m.voices) for (const ev of l) for (const nn of ev.notes || []) (s += M.diatonic(nn)), c++;
        return c ? s / c : null;
      };
      const a = mean(chosen[0]);
      const b = mean(chosen[1]);
      if (a != null && b != null && b - a >= 3) {
        chosen.reverse();
        const nm = (v) => '「' + (v.name || v.id) + '」';
        warn('聲部' + nm(chosen[0]) + '音域較高，當作右手；' + nm(chosen[1]) + '當作左手', null);
      }
    }
    for (const cv of chordVoices) {
      const note = M.mergeNote(M.mergeChords(chosen[0], cv));
      warn('聲部「' + (cv.name || cv.id) + '」只有和弦名稱，已併入' + (chosen.length === 2 ? '右手' : '旋律') + (note ? '（' + note + '）' : ''), null);
    }
    score.keyboard = chosen.length === 2;
    const maxLen = Math.max(...chosen.map((v) => v.measures.length));
    chosen.forEach((v, idx) => {
      if (v.measures.length < maxLen) {
        if (v.measures.length) warn('聲部 ' + v.id + ' 的小節數較少，已補上全休止', v.lastEvent && v.lastEvent.src.abc ? v.lastEvent.src.abc[0] : null);
        while (v.measures.length < maxLen)
          v.measures.push({ voices: [[{ id: M.newId(), kind: 'rest', measureRest: true, value: 1, dots: 0, notes: [], src: {} }]], barline: 'single' });
      }
      if (!v.measures.length) v.measures.push({ voices: [[]], barline: 'single' });
      const first = v.measures[0];
      first.key = first.key || key || { fifths: 0, mode: 'major' };
      first.meter = first.meter || meter || { num: 4, den: 4, symbol: null };
      let clef = v.clef || (idx === 0 ? headerClef : null);
      if (!clef) clef = score.keyboard && idx === 1 ? 'bass' : 'treble';
      score.parts.push({
        id: v.id,
        name: v.name,
        hand: score.keyboard ? (idx === 0 ? 'R' : 'L') : null,
        clef,
        measures: v.measures,
      });
    });
    // 單獨一個休止符填滿整小節 → 整小節休止（點字一律寫全休止符，Par. 5.1）
    for (const p of score.parts) markMeasureRests(p);
    // 鍵盤：兩手的調號、拍號變更同步
    if (score.keyboard) {
      const [a, b] = score.parts;
      a.measures.forEach((m, i) => {
        const o = b.measures[i];
        if (m.key && !o.key) o.key = m.key;
        if (o.key && !m.key) m.key = o.key;
        if (m.meter && !o.meter) o.meter = m.meter;
        if (o.meter && !m.meter) m.meter = o.meter;
      });
    }
    M.markSplitMeasures(score);
    M.syncNav(score);
    M.resolveAlters(score);
    // 第三個以後的聲部不轉點字，只供「顯示全部聲部」的播放：照原本的聲部順序（轉點字的聲部是同一個物件）
    let ensemble = null;
    const others = used.filter((v) => !chosen.includes(v));
    if (others.length) {
      const extra = others.map((v) => {
        const measures = v.measures.slice(0, maxLen);
        while (measures.length < maxLen)
          measures.push({ voices: [[{ id: M.newId(), kind: 'rest', measureRest: true, value: 1, dots: 0, notes: [], src: {} }]], barline: 'single' });
        measures[0].key = measures[0].key || key || { fifths: 0, mode: 'major' };
        measures[0].meter = measures[0].meter || meter || { num: 4, den: 4, symbol: null };
        return { id: v.id, name: v.name, hand: null, clef: v.clef || 'treble', measures };
      });
      extra.forEach(markMeasureRests);
      M.resolveAlters({ parts: extra });
      const partOf = (v) => (chosen.includes(v) ? score.parts[chosen.indexOf(v)] : extra[others.indexOf(v)]);
      // 鋼琴雙手的兩個聲部標同一個 group（畫成大括號、點字一起轉）
      for (const u of units) if (u.keyboard && (u === unit || !u.voices.some((v) => chosen.includes(v)))) u.voices.forEach((v) => (partOf(v).group = u.key));
      ensemble = used.map(partOf);
    }
    return { score, warnings, ensemble, units: units.map((u) => ({ key: u.key, label: u.label })), unit: unit.key, unitTicks: unitTicks() };
  }

  function markMeasureRests(part) {
    part.measures.forEach((m, mi) => {
      if (m.voices.length !== 1 || m.voices[0].length !== 1) return;
      const r = m.voices[0][0];
      if (r.kind === 'rest' && !r.measureRest && !r.tuplet && M.eventTicks(r) === M.meterTicks(M.meterAt(part, mi))) {
        r.measureRest = true;
        r.value = 1;
        r.dots = 0;
      }
    });
  }

  MB.parseAbc = parseAbc;
  MB.markMeasureRests = markMeasureRests;
  MB.abcUtil = { parseMeter, parseKey, parseTempo };
  if (typeof module !== 'undefined' && module.exports) module.exports = MB;
})(typeof globalThis !== 'undefined' ? globalThis : this);

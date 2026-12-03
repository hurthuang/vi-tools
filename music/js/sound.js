/**
 * 點字樂譜兩頁（轉換器主頁、學生練習頁）共用的聲音：鋼琴取樣的網址與載入、預備拍。
 * 預備拍的拍數只在這裡算，兩頁才會一樣。
 */
(function (g) {
  'use strict';
  const MB = (g.MB = g.MB || {});

  // 鋼琴音色固定用 jsDelivr 上指定版本的檔案（內容與 abcjs 預設的 paulrosen.github.io 相同），
  // 視障輔助工具集桌面版會把這個網址改給內附的檔案，離線也能播放
  const SOUNDFONT_URL = 'https://cdn.jsdelivr.net/gh/paulrosen/midi-js-soundfonts@cbd6b6f6d1af89ebfb69402860741288f08ff8b7/abcjs/';
  const PIANO_URL = SOUNDFONT_URL + 'acoustic_grand_piano-mp3/';
  const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  /**
   * 預備拍打幾下、每下幾個 tick：複合拍（6/8、9/8、12/8）打附點四分音符（6/8 打兩下），
   * 其他照分母（3/4 打三下、2/2 打兩下）。
   */
  function countInBeats(meter) {
    const TPW = MB.model.TPW;
    const m = meter && meter.num && meter.den ? meter : { num: 4, den: 4 };
    if (m.den === 8 && m.num % 3 === 0 && m.num > 3) return { count: m.num / 3, ticks: (3 * TPW) / 8 };
    return { count: m.num, ticks: TPW / m.den };
  }

  /** 預備拍的一下：嗶聲，第一拍 1500 Hz、其他 1000 Hz。track(節點) 讓頁面可以中途停掉。 */
  function click(ctx, at, first, track) {
    const o = ctx.createOscillator();
    const gn = ctx.createGain();
    o.frequency.value = first ? 1500 : 1000;
    gn.gain.setValueAtTime(0.0001, at);
    gn.gain.exponentialRampToValueAtTime(0.3, at + 0.005);
    gn.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
    o.connect(gn).connect(ctx.destination);
    o.start(at);
    o.stop(at + 0.08);
    if (track) track(o);
  }

  /**
   * 從 at（秒，ctx 的時間）開始打一小節的預備拍。meter：{num, den}；secPerTick：一個 tick 幾秒。
   * 回傳預備拍花的秒數。
   */
  function countIn(ctx, at, meter, secPerTick, track) {
    const b = countInBeats(meter);
    const sec = b.ticks * secPerTick;
    for (let i = 0; i < b.count; i++) click(ctx, at + i * sec, i === 0, track);
    return b.count * sec;
  }

  // ---------- 鋼琴取樣（學生練習頁用；主頁整首播放交給 abcjs，載的是同一批檔案） ----------
  const piano = new Map(); // midi → Promise（載入中）、AudioBuffer、null（失敗）
  let decoder = null;
  /** 載入一個音。解碼用離線的 AudioContext，不用等使用者按鍵就能先載入。 */
  function loadPiano(midi) {
    if (!(midi >= 21 && midi <= 108)) return Promise.resolve(null);
    if (piano.has(midi)) return Promise.resolve(piano.get(midi));
    decoder = decoder || new (g.OfflineAudioContext || g.webkitOfflineAudioContext)(1, 1, 44100);
    const p = fetch(PIANO_URL + NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1) + '.mp3')
      .then((r) => {
        if (!r.ok) throw new Error(r.status);
        return r.arrayBuffer();
      })
      .then((b) => new Promise((ok, no) => decoder.decodeAudioData(b, ok, no)))
      .then((buf) => (piano.set(midi, buf), buf))
      .catch(() => (piano.set(midi, null), null));
    piano.set(midi, p);
    return p;
  }
  /** 已經載入好的音（還沒好就是 null）。 */
  function pianoBuffer(midi) {
    const b = piano.get(midi);
    return g.AudioBuffer && b instanceof g.AudioBuffer ? b : null;
  }
  /** 等這些音載入好，最多等 ms 毫秒。 */
  function readyPiano(midis, ms) {
    return Promise.race([Promise.all([...midis].map(loadPiano)), new Promise((r) => setTimeout(r, ms || 5000))]);
  }

  MB.sound = { SOUNDFONT_URL, countInBeats, countIn, loadPiano, pianoBuffer, readyPiano };
})(typeof globalThis !== 'undefined' ? globalThis : this);

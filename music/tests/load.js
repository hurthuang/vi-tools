// 在 Node 中依序載入瀏覽器用的模組
const path = require('path');
for (const f of ['brf', 'model', 'durations', 'abc-parse', 'braille-write', 'braille-parse', 'abc-write', 'abc-append', 'abc-voices', 'annotate', 'dualview', 'xml', 'musicxml', 'describe', 'student', 'zh-braille', 'samples', 'rules-data', 'exam-marks'])
  require(path.join(__dirname, '..', 'js', f + '.js'));
module.exports = globalThis.MB;

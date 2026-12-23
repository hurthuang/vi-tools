// Word 算式轉換（docx-math.html），模擬斷線：JSZip、MathJax（含 mhchem、unicode）用內附，四種格式都轉得出來
// 另外確認 pdf.js 的 CMap 對照表（華康等字型的中文）斷線時也拿得到
export default {
  name: 'Word 算式轉換與 PDF 字型對照表斷線可用',
  needsApp: true,
  env: { VITOOLS_SIMULATE_OFFLINE: '1' },
  async run({ cdp, check, win, doc, waitFor }) {
    const W = win('frame-docxmath'), D = doc('frame-docxmath');
    await cdp.ev(`switchTo('frame-docxmath'); true`);
    check('第一次點到才載入，頁面打開', await waitFor(cdp, `!!(${W}.vitoolsDocxMath && ${W}.vitoolsDocxHtml && ${D}.readyState === 'complete')`, 15000));

    // 一份只有「面積＝二分之一（Word 數學式）」的 docx
    const r = await cdp.ev(`(async () => {
      const w = ${W}, d = ${D};
      await new Promise((ok, no) => { const s = d.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; s.onload = ok; s.onerror = () => no(new Error('JSZip 載入不了')); d.head.append(s); });
      const z = new w.JSZip(), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
      z.file('[Content_Types].xml', H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      z.file('_rels/.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      z.file('word/document.xml', H + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body><w:p><w:r><w:t>答案是</w:t></w:r><m:oMath><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath><w:r><w:t>公分</w:t></w:r></w:p></w:body></w:document>');
      const file = new w.File([await z.generateAsync({ type: 'blob' })], '試題.docx');
      let blob = null, name = '';
      const mk = w.URL.createObjectURL; w.URL.createObjectURL = b => { blob = b; return mk.call(w.URL, b); };
      w.HTMLAnchorElement.prototype.click = function () { name = this.download; };
      const wait = async () => { for (let i = 0; i < 100; i++) { await new Promise(r => setTimeout(r, 100)); if (!d.getElementById('btn-open').disabled) return; } };
      const dt = new w.DataTransfer(); dt.items.add(file);
      const f = d.getElementById('file'); f.files = dt.files; f.dispatchEvent(new w.Event('change')); await wait();
      const out = { omml: d.getElementById('st').textContent };
      for (const m of ['latex', 'txt', 'html']) {
        blob = null; name = '';
        d.querySelector('input[value=' + m + ']').click(); await wait();
        d.getElementById('btn-save').click();
        const text = !blob ? '' : m === 'latex' ? await (await w.JSZip.loadAsync(blob)).file('word/document.xml').async('string') : await blob.text();
        out[m] = { name, text, st: d.getElementById('st').textContent, math: d.querySelectorAll('#list math').length };
      }
      return out;
    })()`);
    check('Word 數學式：沒有 MathType 物件時說明不用轉', /不用轉/.test(r.omml), r.omml);
    check('LaTeX，Word 檔：寫成 $\\frac{1}{2}$', r.latex.name === '試題_LaTeX.docx' && r.latex.text.includes('$\\frac{1}{2}$'), JSON.stringify(r.latex).slice(0, 300));
    check('LaTeX，純文字：寫成 \\( \\)', r.txt.name === '試題_LaTeX.txt' && /答案是.*\\\(.*\\frac\{1\}\{2\}.*\\\).*公分/.test(r.txt.text), JSON.stringify(r.txt).slice(0, 300));
    check('網頁：算式是 MathML（MathJax 用內附）', r.html.name === '試題.html' && /<mfrac>/.test(r.html.text) && r.html.math === 1, JSON.stringify(r.html).slice(0, 300));

    const cmap = await cdp.ev(`fetch('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/Adobe-CNS1-UCS2.bcmap').then(async r => r.ok ? (await r.arrayBuffer()).byteLength : 0, () => -1)`);
    check('PDF 字型對照表（Adobe-CNS1-UCS2）用內附', cmap > 1000, String(cmap));
  },
};

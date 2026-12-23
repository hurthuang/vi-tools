# Word 算式轉換（docx-math.html，2026-12-23）

把 .docx 裡的 MathType、方程式 3.0 物件原地換成 Word 數學式，其他內容不動，另存「原檔名_Word數學式.docx」。

為什麼放在 vi-tools、不放進 nemethWord：nemethWord 已經能直接讀這些算式，學生不需要轉；要轉的是老師整理檔案、把檔案給沒裝 nemethWord 的人。跟版面整理「存成題目檔」不同：題目檔是重新產生的文件，這裡保留原本的版面。

## 檔案
- `docx-mathconv.js`（`window.vitoolsDocxMath.convert(buf)` → `{ blob, items, count, done, compat }`）：要先載入 JSZip、`mathml-omml.js`、`mathtype.js`
- `docx-math.html`：操作頁面。換掉的、沒換的算式都列出來（瀏覽器原生 MathML），附前後文字

## 做法
- 在 XML 字串上找到算式那個 `w:r`，只換那一段；不用 DOMParser 重寫整份，沒碰到的地方位元組相同
- 本文、頁首、頁尾、註腳、章節附註、註解、文字方塊都處理；`mc:Fallback` 裡的同一份一起換、不重複列
- `ProgID="Unknown"` 的物件打開看有沒有 `Equation Native`
- 整段只有算式：Word 會當成「顯示」的數學式並置中，所以包 `m:oMathPara` 明寫對齊（段落 → 樣式沿 basedOn 找 → 靠左）
- 大小、顏色照原本那個 run；沒寫大小用同一段最近的字。分數線、根號、括號的大小寫在 `m:ctrlPr`
- `v:shapetype` 常寫在第一個算式物件裡、後面的圖片還要用：搬到下一個用它的圖形
- 沒人用的關聯、`embeddings`、預覽圖刪掉
- 相容模式低於 12（Word 2003；沒寫相容模式但有 `useWord2002TableStyleRules` 的也是）改成 12，不然數學式不能用
- `prep()`：sin、log 後面放 U+2061 變成 `m:func`（不然 Word 拆成 l、o、g，點字少空方）；橫線、弧底下文字字體的 `AB` 拆成兩個字母（不然點字變成一個詞 ⠠⠠⠁⠃）

## 換成 LaTeX、轉成網頁（2026-12-23 使用者要求）
- **LaTeX**（`convert(buf, 'latex')`）：算式換成一段 `$…$` 文字（MathType 的 Toggle TeX，選取後按 Alt+\ 整份轉回算式物件；說明檔寫行內是 `$...$`、獨立是 `\[...\]`，沒有 `$$`。純文字檔仍用 `\( … \)`，文字轉點字只認這種）；兩個算式緊鄰時中間空一格，避免變成 `$$`；原檔本來有 `$` 時提醒。`forWord()`（使用者 2026-12-23 用 MathType 實際轉回 31 種寫法後訂的）：中文轉回去是亂碼，最外層的中文移到 `$` 外面、全形標點換半形，分數與上下標裡的中文、`\boxed` 沒辦法，清單註明「轉回 MathType 會變亂碼」；括號裡有分數、多列時寫 `\left \right`（不寫括號不會變高）；清單複製的 LaTeX 不變。改過的 10 種寫法再用 MathType 轉回，讀物件裡的 MTEF 都正確。其他：檔案裡原有的 Word 數學式（`m:oMath`，用 omml-tex.js）也一起換；`m:oMathPara` 外框拿掉；相容模式不動
- **網頁**（`docx-html.js`，`vitoolsDocxHtml.build(zip, { title, texToMml, ole })`）：單一個 .html，圖片內嵌、沒有程式。段落文字用 shared.js 的 `docxParagraphMath`（編號、注音、EQ 欄位、Word 數學式、上下標，跟版面整理同一套），LaTeX 再用 MathJax `tex2mml` 轉 MathML；標題、表格（合併儲存格）、文字方塊、底線、粗體自己做
  - Symbol、Wingdings 字型的字（`w:sym`、直接打的 U+F0xx）照對照表換：考卷的減號、±、° 常是這樣打的；認不得的寫「［符號］」
  - WMF／EMF 圖、Word 畫的圖形寫「［圖：請看原檔］」；頁首頁尾、分欄、圖的位置不保留
- **純文字**（`build(zip, { …, text: true })` → `{ text, … }`，要先載入 `html-table.js`；2026-12-23 使用者同意，LaTeX＋MathJax 網頁不做：NVDA 讀到的一樣是 MathML，還要連網）：把上面的網頁內容改寫成一段一行，UTF-8 有 BOM、CRLF，存「原檔名_LaTeX.txt」
  - 底線 `_文字_`、填空 `____`、有題號的填空 `__8__`；粗體不標；圖一律「［圖：說明或請看原檔］」（檔名、Word 自動產生的說明不用），錨在題號前面的圖放到行尾
  - 資料表用 html-table.js `toText`（以列為軸）；兩欄的固定寫「名稱：值」（自動判斷會把「莫耳質量｜100.0 g/mol」當標題列，接到別列的值）；左上角欄名被略過時前面補「欄名：…」；上下合併的格子補同樣的字
  - 選項、題目、圖、作答格、計分格那種排版用的表格照順序寫，一列一行
- 頁面：結果清單可以複製 LaTeX／MathML（先選格式，單一個或全部）；換選項時用同一份檔重轉，焦點留在選項上

## 不換、列出原因
空的算式（含只有根號的）、浮動（文繞圖）的、在 EQ 欄位碼裡的、追蹤修訂刪除的、注音標示裡的、讀不懂的。EQ 欄位本身、圖片、方程式 2.0 不處理。

## 外觀的差別
字型變成 Cambria Math；夾在文字行裡的分數變小（Word 數學式的特性）。

## 檢查（2026-12-23）
雲端硬碟裡有這兩種物件的 .docx 83 份、4,903 個算式：
- 換掉 4,898 個；沒換的 5 個是空的 4、浮動 1
- 換掉以外的文字、標籤、其他檔案都跟原檔相同
- 背景 Word（Microsoft 365）83 份都能開啟、另存；頁數 81 份相同，另 2 份差一頁
- 原本的 MathML 跟「Word 另存 → OMML2MML.XSL」比 MathCAT Nemeth 點字：4,883 個裡 4,758 個相同、39 個只差空方；其他 86 個是撇號（19，XSL 的念法，NVDA 讀 A′ 正確，見 vtdoc-docx.md）和文字字體的空白、單位（67）
- LaTeX：83 份 5,173 個換掉（含原有的 Word 數學式），其他文字不變，Word 都開得了
- 網頁：83 份 7,512 個算式（含 EQ、Word 數學式、上下標）都轉成 MathML，原檔的國字一個不少
- 純文字：同樣 7,512 個算式都在；國字跟網頁比，只少 4 份檔裡重複的欄名（題數、得分、題號、答案那種拆成好幾段的表，接成一張）
- 還沒做：Office 2024 開檔、NVDA 實際讀轉好的檔（Word、網頁、純文字）

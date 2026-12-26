# 視障輔助工具集

一組專為視障教育設計的瀏覽器端工具，供教師製作教材使用。無需安裝任何軟體，直接線上開啟即可使用；所有運算在瀏覽器本地執行，不上傳資料。

## 線上使用

**主頁：** https://hurthuang.github.io/vi-tools/

## 工具

主頁的工具分成四組：點字轉換（文字轉點字、點字轉文字、數學點字、音樂點字）、教材製作（版面整理、朗讀與音檔、觸圖製作、文字辨識、Word 算式轉換）、學習與查詢（點字教材：注音點字、數理點字、UEB、音樂點字四本；珠算練習、點字樂譜練習、UEB 查詢、縮點）、附加元件（NVDA 附加元件連結）。上方第一排頁籤選組別，第二排選工具；各工具的網址（如 `#math`、`#abacus`）不變。

| 工具 | 連結 | 說明 |
|------|------|------|
| 文字轉點字 | [braille-translate.htm](https://hurthuang.github.io/vi-tools/braille-translate.htm) | 文字→點字即時轉換，支援 UEB G1／G2／自定／Comp8；可分批啟用 G2 縮寫規則；Nemeth 數學模式；自訂規則；雙視校對區點擊注音點字格可手動修正多音字讀音；修正紀錄自動本機存檔，可匯出含修正紀錄的 HTML 校對檔，重新開啟後繼續修編 |
| 點字轉文字 | [braille-to-text.html](https://hurthuang.github.io/vi-tools/braille-to-text.html) | UEB G2 與台灣注音點字混排自動辨識，還原為英文／中文；雙視校對區點字在上、國字在下，可點擊修正同音異字；修正紀錄自動本機存檔，可匯出含修正紀錄的 HTML 校對檔跨裝置繼續修編；McBopomofoWeb 引擎 |
| 數學點字 | [nemeth_converter.html](https://hurthuang.github.io/vi-tools/nemeth_converter.html) | LaTeX 數學式↔Nemeth 點字雙向轉換；MathJax 即時預覽；108 課綱符號對照；數學編輯器 |
| 版面整理 | [layout.html](https://hurthuang.github.io/vi-tools/layout.html) | 試卷、教材的第一步：開 PDF／圖檔／Word，對照原卷排好題目、選項、題組，框選附圖、表格、算式，存成中繼檔（.vtdoc.html，NVDA 可以直接讀），再送去文字轉點字、朗讀與音檔、觸圖製作、數學點字 |
| 朗讀與音檔 | [pdf-to-accessible.html](https://hurthuang.github.io/vi-tools/pdf-to-accessible.html) | 開啟 PDF／DOCX／TXT，自動整理版面雜訊（頁首頁尾、選項斷行、連字號等）；內建語音朗讀（TTS）試聽；高對比與黃底黑字主題 |
| UEB 查詢 | [UEB-g2-query.html](https://hurthuang.github.io/vi-tools/UEB-g2-query.html) | 輸入英文單字查 G2 點字，逐條列出所用縮寫規則並以色碼標示；支援點字反查英文；與 liblouis 結果並排比對 |
| 縮點（實驗性質） | [zh-tw-short.html](https://hurthuang.github.io/vi-tools/zh-tw-short.html) | 注音點字的調號併入第七、八點（縮點）；輸入文字逐行對照國語點字與縮點，附讀寫規則（讀打一致）、進階打法與範例；八點點字字型（空點畫成小點）；只適用八點點字顯示器 |
| 點字輸入 | [braille-input.html](https://hurthuang.github.io/vi-tools/braille-input.html) | 整合四種點字輸入方式：常駐六點鍵盤（觸控／滑鼠／實體鍵盤同時按鍵組合，Ctrl+B 切換一般輸入）、點陣點選浮動面板、Unicode 64 點字符鍵盤；輸出可切換 Unicode／ASCII／ASCII+SimBraille 字型顯示 |
| 點字樂譜 | [music/](https://hurthuang.github.io/vi-tools/music/) | ABC 記譜／MusicXML 與點字樂譜（BANA Music Braille Code 2015）雙向轉換，支援單音、鋼琴雙手、和弦、歌詞（國語點字）與和弦名稱；五線譜預覽、點字對照學習單與 SVG／PNG／PDF 匯出；從游標處播放；逐音中文報讀；六點輸入；規則對照頁 |
| 觸圖製作（測試版） | [tactile.html](https://hurthuang.github.io/vi-tools/tactile.html) | 從試題 PDF、Word（.docx，取出內嵌圖片）或截圖框選圖形，轉成 ViewPlus Tiger 點字印表機的 .prn 觸摸圖：PDF 向量線條直接取用、點陣圖細化拉直並把網底轉成填色；A、B、C 等標籤自動轉點字（數學點字的下位數字與數字記號）並避開線條；每頁點字標題（國字依 zh-tw.ctb）；畫點、直線、箭頭、矩形、橢圓、選取搬移、灰／黑／點狀／斜線／格線填色、描圖模式；多種紙張尺寸；另有[說明頁](https://hurthuang.github.io/vi-tools/tactile-help.html)（含會考圖的處理方式）；可開啟既有 .prn 修改 |
| Word 算式轉換 | [docx-math.html](https://hurthuang.github.io/vi-tools/docx-math.html) | Word 檔（.docx）裡的 MathType、方程式 3.0 算式整份換成 Word 數學式（版面不動，NVDA 讀得到）或 LaTeX，也可以整份轉成純文字、MathML 網頁；不用裝 MathType |
| 珠算練習 | [abacus/](https://hurthuang.github.io/vi-tools/abacus/) | 盲生用算盤代替直式的分級練習：依補數分級出題（加、減、乘一位數、兩位數 × 兩位數、除以一位數、兩位數），點顯器摸讀題目、以 Nemeth 作答，六點輸入；老師預覽並匯出 .brl 題目；練習紀錄 CSV；附各級撥珠教法與教學法筆記 |
| 數理點字教材 | [nemeth-book.html](https://hurthuang.github.io/vi-tools/nemeth-book.html) | 依 108 課綱編寫的 Nemeth 數理點字教材（CH1～CH11、附錄）：國小到高中數學、化學式、物理公式；例子點字由數學點字工具產生並與規則書核對；可切換 SimBraille 顯示 |
| 台灣注音點字規則整理 | [zhuyin-braille-rules.html](https://hurthuang.github.io/vi-tools/zhuyin-braille-rules.html) | 國語點字的聲母、韻母、結合韻、聲調、拼法與換行，以及標點符號的點字與點寫規則 |
| UEB 學習手冊 | [ueb-book.html](https://hurthuang.github.io/vi-tools/ueb-book.html) | 統一英文點字入門手冊：字母、數字、標點、簡寫字、各類縮寫、練習與縮寫快速查詢表（黃偉豪、陳英廷著，ISBN 978-626-01-4470-8） |

## 共同功能

- **六點鍵盤輸入**：文字轉點字、點字轉文字、數學點字均支援 Ctrl+B 開關浮動面板，以 SDFJ KL 六鍵組合直接輸入點字
- **開啟檔案**：文字轉點字、點字轉文字、數學點字、朗讀與音檔支援拖曳或點選開啟 TXT／DOCX／ODT／RTF／PDF；亦可開啟先前匯出的 HTML 校對檔繼續修編
- **校對存檔**：文字轉點字、點字轉文字的手動修正紀錄自動暫存於本機（localStorage），可匯出含 session 的 HTML 校對檔，在其他裝置重新開啟後繼續修編
- **面板比例調整**：文字轉點字、點字轉文字的輸入輸出區之間有可拖曳分隔線，自由調整寬度比例，比例存於瀏覽器本機
- **深色／淺色主題**：全部工具支援，設定存於瀏覽器本機

## 相關 NVDA 附加元件

以下為配合本工具集設計的 NVDA 螢幕閱讀器附加元件，需下載安裝於 Windows 桌面環境使用。

| 附加元件 | 說明 |
|----------|------|
| [豪點輸入法 (6d-IME)](https://github.com/hurthuang/6d-IME) | 六點點字鍵盤多模式輸入，支援注音點字、comp8、UEB、Nemeth |
| [語音字典切換 (DictSwitcher)](https://github.com/hurthuang/NVDA-DictSwitcher) | 快速在一般修正、注音點字、數學點字字典間循環切換 |
| [國語字典查詢 (zhDict)](https://github.com/hurthuang/zhDict) | 選字查詢中文辭典（萌典）或英文字典，自動判斷語言 |
| [點字表切換 (brailleTableSwitcher)](https://github.com/hurthuang/NVDA-brailleTableSwitcher) | 快速切換注音點字、UEB G1／G2 輸出轉譯表 |
| [點字輸出匯出 (brailleExport)](https://github.com/hurthuang/NVDA-brailleExport) | 擷取點字顯示器畫面，匯出為 Unicode 點字或 BRF 檔案 |
| [光點驅動 (metecBD)](https://github.com/hurthuang/metecBD-nvda-addon) | 光點點字顯示器 NVDA 驅動附加元件 |
| [大字顯示 (largePrint)](https://github.com/hurthuang/NVDA-largePrint) | 把 NVDA 念的句子用大字重新畫出來，放大很多倍也清楚，適合低視力使用者 |
| [Nemeth 數學式 (nemethWord)](https://github.com/hurthuang/NVDA-nemethWord) | 用點字打 Nemeth，在 Word、LibreOffice 插入與修改數學式；也讓 NVDA 讀得到 MathType 算式 |

## 技術說明

- 純前端實作，所有運算在瀏覽器本地執行，不傳送任何資料至伺服器
- 點字字型使用內附的 `SIMBRL.TTF`（SimBraille）
- 點字翻譯規則表採用 [liblouis](https://github.com/liblouis/liblouis) 格式，存放於 `table/` 目錄
- 注音點字轉換使用 [McBopomofoWeb](https://github.com/openvanilla/McBopomofoWeb) 引擎（MIT 授權）
- UEB G2 自訂縮寫引擎（`ueb-g2-rules.js`）與 liblouis 比對驗證，446 組測試全部通過

## 作者

黃偉豪 ／ [視覺障礙輔助科技筆記本](https://class.kh.edu.tw/19061) ／ [GitHub](https://github.com/hurthuang) ／ [Facebook 粉專](https://www.facebook.com/vi.tech.tw/)

## 授權

點字轉換規則表版權歸屬原始 liblouis 專案（LGPL）。

《UEB 學習手冊》（`ueb-book.html`、`document/教材/UEB 學習手冊.docx`）© 2025 黃偉豪、陳英廷，版權所有，未經著作權人書面授權不得重製、改作、公開發表或用於商業用途，不適用本 repo 其他檔案的授權。

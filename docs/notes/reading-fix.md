# 改念法（reading-fix.js，2026-12-05）

需求（使用者）：朗讀與音檔試聽時，語音念的跟預期不同（破音字、Hanhan 把數學報讀的「乘以」念成「盛以」），要能手動調整；分段匯出試聽時也要能改。
使用者定：念法存回中繼檔、選取詞來改（不是改整句）；順序：重建清單保留設定 → 展開逐句試聽＋只改這一處 → 念錯了快速鍵、這份文件、我的字典。

## 原則
- 只改「要念的文字」：原文、點字卷、中繼檔內容都不動。朗讀區顯示原文，播放、匯出（單檔、分段）時才換。
- 有算式的句子念的是 MathCAT 的報讀文字，念法也套在報讀文字上（所以「乘以」這種 MathCAT 產生的詞也能改）。
- 不用常用詞句（span.vt-phrase）做「只改這一處」：朗讀頁存回中繼檔時（applyText → setInline）改到的那一行，常用詞句會被換成音檔版的字，點字卷就變成念法的字。這是既有的問題（常用詞句本身也會遇到），還沒修。

## reading-fix.js（window.vitoolsReadingFix）
- 三種範圍：here `{ from, to, pre, post }`（前後各 6 個字，限同一句，對得上才換，對得上好幾處都換）、all `{ from, to }`、dict（localStorage `vitools-reading-dict`）。內建念法 `BUILTIN`（`vitools-reading-builtin` 可關）：乘以 → 成以（同 DictSwitcher my_dict 第 191 行）。
- `apply(text, sets)`：先 here，再 all、dict、內建（同一個詞前面的優先，長的詞先比；換過的範圍不重疊、不連鎖）。`hits` 列出套用到的。
- `open({ sentence, from, scopes, preview, onApply })`：`<dialog>`；句子是唯讀 textarea，選取（select／keyup／mouseup）自動填「念錯的詞」，也可以直接打；沒選取時用句子裡第一個找到的位置當前後文。試聽送「改後的句子」。
- `exportDict()`／`importDict()`：`{ type: 'vi-tools-readings', v: 1, items }`；匯入時同一個詞以匯入的為準。

## pdf-to-accessible.html
- `p2aReadings()`：開中繼檔時 `p2aVtdoc.v.meta.readings = { here, all }`（serialize 寫進 vtdoc-meta，存回中繼檔才存）；沒開中繼檔用 `_p2aSessionReadings`（只在這次有效）。`ttsFix(t)`。
- 朗讀區：`_ttsSpeakRaw`（原本要念的）→ `_ttsSentences = _ttsSpeakRaw.map(ttsFix)`（實際念的，charIndex 對照表照這個建）；有改的句子 `.rf-fixed`、aria-label 多「有改念法」。F2 開改念法。
- 單檔匯出：`exportText` 的三種清單都過 `ttsFix`。
- 分段匯出：`rows[].text` 留原本要念的，試聽、匯出時才 `ttsFix`（念法改了不用重建清單，只重畫展開的句子 `__splitRefreshMarks`）。
  - 展開（`toggleSents`／`fillSents`）：段落照 。！？!? 換行切句，每句 ▶ 試聽、改念法。
  - 重建清單（`build`）保留改過的檔名、匯出方式：鍵是「段名｜開頭 40 字（去空白）」，對不上時只有一段同名就給它；對不上的段數寫在摘要。
  - `preview(text, now)`：`window.__splitNow = { text, where }` 到播完、暫停為止；`window.__splitPreview` 給改念法視窗試聽（桌面版用匯出時的 Windows 語音）。
- Ctrl+M（朗讀分頁開著時）：記下待修正 `_rfPending`——分段試聽中的那一段或那一句 → 朗讀播放中的那一句（`_ttsLastIdx`）→ 焦點所在的句子。
- 面板 `details#tts-readings`（`rfRender`）：待修正、這份文件的念法、我的念法字典（新增、匯出、匯入）、內建念法開關。開中繼檔時（`p2aVtdocBar`）重畫。

## 測試
- 無視窗 Edge＋假的 vitoolsDesktop（previewAudio、exportAudioBatch 記下文字）：內建念法、只改這一處（只換對得上前後文的那一個）、這份文件、我的字典、分段匯出套用、重建保留檔名、展開逐句試聽、Ctrl+M、對話框選取套用、中繼檔 meta 存回後讀得到、關掉內建念法，15 項。

## 之後可做
- DictSwitcher 字庫（my_dict.dic，Hanhan 念錯的 400 多條）接成內建念法；文字轉點字修正過的讀音（中繼檔 data-reading）換成念法固定的同音字（brl-reading.js 的做法）。
- 數字、符號的念法規則（3:5 念「比」、時間）。
- 修常用詞句在朗讀頁存回中繼檔時被換成音檔版的字。

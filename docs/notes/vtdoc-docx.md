# 題目檔（中繼檔 → Word .docx）

2026-12-19 使用者定：用電腦考試的學生，**題目檔**歸題目檔（唯讀，只讀題），**作答檔**另外開（用 nemethWord 打 Nemeth 作答）。限制編輯只是怕讀題時改到題目。

## 用法

版面整理「輸出 ▾」→「存成題目檔（.docx）」，下載「原檔名_題目.docx」。狀態列寫題數、算式數、表格數；轉不成 Word 數學式的算式（LaTeX 有錯，MathJax 是 merror）照 LaTeX 原文放、列出前三個。

## 檔案

- `mathml-omml.js`（`window.vitoolsOmml.toOmml(mml)`）：MathML（MathJax tex2mml 的輸出）→ OMML（`m:oMath` 裡面的內容）。
- `vtdoc-docx.js`（`window.vitoolsVtdocDocx.build(v, { texToMml, lock })` → `{ blob, stats }`）：中繼檔 → docx（JSZip，同 vtdoc-build.js 的 CDN，桌面版有內附）。
- `vt-layout.js` 的 `saveDocx`；`layout.html` 的 `#ly-docx`。

## 內容的規則（跟 toText 一樣，`vtdoc.js` 第 4 節）

- `h1`／`h2`／`h3` → 標題 1／2／3（內建樣式 Heading1～3，NVDA 念「標題第 N 級」、瀏覽模式 H／1～3 跳）；選項、小項左邊縮兩字；題組第一段前多一點間距；題目之間用段前間距，不放空段落（NVDA 會念「空白」）。
- 常用詞句用 `data-pb`（點字卷的字）；`hidden`、`template`、原卷頁碼、`figure.vt-fig` 本身不輸出；附圖的「(請參閱附圖)」、`vt-figtext`、`vt-figdesc` 是一般段落，照版面整理設的輸出方式出現。
- 表格：`data-how="table"` → Word 表格（`colspan`→`gridSpan`、`rowspan`→`vMerge`，第一列是標題列時重複標題列，`th` 粗體）；其他輸出方式的表格是 hidden，條列文字是段落。表格後面放一個空段落（Word 兩個表格不能相連）。
- 譜例：「［譜例］」。`lang="en"` → 這段字的語言 en-US。
- 算式：有 `<math>` 用它；沒有（辨識套件做的中繼檔）用 `MathJax.tex2mml(data-tex)`，不改中繼檔。

## Word 檔的設定

- `settings.xml`：`documentProtection edit="readOnly" enforcement="1"`（不設密碼）；**一定要寫 `compatibilityMode` 15**，沒寫 Word 當舊版文件開「相容模式」，nemethWord 不插入（樣本第一版就踩到）。
- `docDefaults` 的 `w:lang` 西方語言 en-US、東亞 zh-TW（西方語言設 zh-TW 會讓英數字被換成中文字型，見 CLAUDE.md「Word docx：docDefaults」）。內文標楷體 14 pt。
- `docProps/core.xml` 的標題＝中繼檔標題。

## MathML → OMML 的寫法

照 Microsoft 365 Word 自己用 LaTeX 建出來的結構（nemethWord 在 Microsoft 365 與 Office 2024 驗證過）：

| MathML（MathJax） | OMML |
|---|---|
| `\overrightarrow{AB}`（mover，→ 沒有 stretchy="false"）、⇀、↔、⏞ | `groupChr`（pos top） |
| `\vec{a}`（→ stretchy="false"）、`\hat` `\tilde` `\dot`… | `acc`（組合字元，→ 用 U+20D7） |
| `\overline`（―、¯） | `bar` |
| `\overset{\frown}{AB}`（⌢）、`\overset{X}{Y}`、`\underset` | `limUpp`／`limLow` |
| `\left( … \right)`（mrow 頭尾 OPEN／CLOSE）、cases（右邊空的）、bmatrix | `d`（begChr／endChr）＋矩陣 `m`（columnalign → mcJc） |
| sin、log（mi＋U+2061＋對象）、lim（munder 的底是字） | `func`（fName／e） |
| ∑、∫（munderover／msubsup 的底） | `nary`（作用對象＝後面那一個元素） |
| `\ce{H2O}` 的空底上下標（mphantom） | 接在前一個元素上 |

兩個實際踩到的坑（都是 Word 存檔時做的事）：

1. **粗體**：題幹是標題 3（粗體），Word 讓裡面的數學式也變粗，轉回 MathML 是 `mathvariant="bold-italic"`，MathCAT 念「粗斜體 x」、線段只念「橫線」。每個 `m:r` 都寫 `<w:rPr><w:b w:val="0"/>`（`\mathbf` 的除外）。
2. **相鄰的小段被併起來**：屬性一樣的 `m:r` Word 存檔時併成一段，「(」「0」「,」「6」「)」變成「(0,6)」，OMML2MML 把「0,6」當成千分位的一個數（點字少了逗號後的空方、數字記號）。符號（mo）一律標 `sty p`（Word 自己的運算符號也是），跟數字、字母的屬性不同就不會併。

## 檢查（2026-12-19）

辨識套件做過的 10 份中繼檔（數學段考、模擬考、會考題本、自然卷，`C:\ViTools\vi-tools辨識套件\輸出`）：

- 背景 Word（Microsoft 365 16.0.20625）都開得了，數學式數量跟產生時一樣（784 個）、相容性 15、唯讀、標題層級對。
- 每個算式「原本的 MathML → MathCAT」跟「題目檔 → Word 存檔 → OMML2MML.XSL → MathCAT」比 Nemeth 點字：**760／778 相同**（另 6 個 LaTeX 有錯，照原文放）。剩下的：
  - 撇號 A′（9 個）：Word 存檔時把 ′（U+2032）換成 `'`，MathCAT 點字 ⠄ → ⠸⠄。Word 自己的行為（nemethWord 插入的也一樣），NVDA 實際念法要實測。
  - `\mid a-b \mid= 0`（4 個）：經過 Word 後等號前多了空方（比原本對）。
  - `3 \colon 2`：Word 變成比號 ⠐⠂。其他是辨識錯的 LaTeX。
- 檢查用的腳本在當時的暫存資料夾：無視窗 Edge 開 layout.html 產生（make_docx.mjs）、PowerShell 背景 Word 檢查與另存＋OMML2MML（word_check.ps1）、LibreOffice 的 Python 載入 NVDA 的 libmathcat_py 比點字（compare_nemeth.py）。

驗證樣本（分數、向量、聯立方程式，限制編輯／內容控制項／不鎖三種）與兩台 NVDA 實測：`H:\我的雲端硬碟\視覺障礙輔助科技筆記本\Nemeth\nemethWord\作答檔樣本`。那次也查到：Office 2024 那台念數學式的是 Access8Math（射線念「射線」），這台是 MathCAT 0.7.2（ray 翻成「向量」）；**向量照考卷要寫 ⇀**（`\overset{\rightharpoonup}{AB}`），→ 是射線。

- **NVDA 實測**（2026-12-19，這台 NVDA 2026.3.1＋MathCAT、Microsoft 365，UIA）：兩份產生的題目檔，標題第 1～3 級、H 跳題、算式念法與 Nemeth 點字、表格（「表格 有 3 列 2 欄」、Ctrl＋Alt＋方向鍵逐格念欄名列名）都對。**撇號 NVDA 讀到的是 A′（⠠⠁⠄，念 a prime）**，上面 OMML2MML 比對的 ⠸⠄ 只是檢查方法的差別。
- 不認得的指令（辨識成 `a\cdotb\cdotc`、`\textcircled{2}`）MathJax 畫成紅字原始碼（`mtext mathcolor="red"`），不是 merror；也當成轉不成，照 LaTeX 原文放並列在狀態列。10 份共 19 個，都是辨識出來就有問題的（`\textcircled` 是 MathJax 不支援，之後可在開檔整理換成 ②）。
## 限制編輯的選項（2026-12-20）

使用者要求：老師校對時要能在 Word 裡改，所以「存成題目檔（.docx）…」先開對話框 `#ly-dx`（vt-layout.js `saveDocx`／`initDocxDialog`／`buildDocx`）：

- 唯讀，不設密碼（預設）：`<w:documentProtection w:edit="readOnly" w:enforcement="1"/>`，跟之前一樣。
- 唯讀，設密碼：同上加 `w:hash`／`w:salt`（SHA-512、100000 次，`cryptAlgorithmSid 14`）。Word 的算法（同 Apache POI XWPFSettings）：先算舊式 32 位元雜湊（ECMA-376 Part 4 2.15.1.28，字元取低位元組、0 就取高位元組，最多 15 個字），寫成位元組反過來的 8 個十六進位字，UTF-16LE，前面接 salt 做 SHA-512，再「雜湊＋次數（4 位元組 LE）」重複；`vitoolsVtdocDocx._legacyHash`／`_protectAttrs`。瀏覽器算一次約 0.2～0.3 秒。
- 不限制：不寫 documentProtection（`opt.lock: 'none'`，舊的 `false` 也算）。
- 選項記在 localStorage `vi-ly-docx-lock`（readOnly／password／none），密碼不記；選密碼但沒填會擋下來提示；關掉對話框焦點回「輸出 ▾」。
- **Word 實測**（Microsoft 365，背景 Word COM）：不限制 ProtectionType −1；唯讀 3、Unprotect 不用密碼；密碼 `abc`、`視障123`、20 個字的英文：錯的密碼拒絕、對的密碼解開。
- **Office 2024**（Word 16.0.17932，Standard2024Volume，另一台背景 Word COM，2026-12-20）：同一組 5 份檔案結果完全一樣，開檔沒有修復提示。

- 從瀏覽器下載的題目檔有「來自網路」的標記，Word 用**受保護的檢視**開（也是唯讀），NVDA 照樣讀；學生不用按「啟用編輯」。

## 還沒做

- Office 2024 開產生的題目檔。
- 附圖要不要放圖片（低視力學生）：現在照 toText 不放。

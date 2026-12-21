# 開啟 Word 考卷：注音、EQ 欄位、自動編號（2026-10-26）

國小考卷常整份加注音、選項用圈號、題號用自動編號。原本開啟 docx 只收 `w:t`，結果：
注音夾在國字前（`ㄗㄞˋ在`）、舊式注音欄位的國字不見（「會沉下去」→「會下去」）、
圈號欄位的 ① 不見、自動編號的題號不見（還跳提醒叫人改用複製貼上）。

## 開啟 docx（`shared.js` 的 `docxXmlToText`）
- `docxParagraphText`：逐節點走一段
  - `w:ruby` 只取 `w:rubyBase`，跳過 `w:rt`
  - 欄位（`w:fldChar` begin／separate／end + `w:instrText`、`w:fldSimple`）是 EQ 時換成 `evalWordEq` 的結果，丟掉舊的顯示結果；其他欄位（PAGE 等）照舊取顯示結果
  - `w:tab` → Tab、`w:br`／`w:cr` → 換行（勾選題、選項常用段落內換行分行）；表格儲存格內的換行改成空格，免得打斷 Tab 分隔的列
  - `mc:Fallback` 跳過（`mc:AlternateContent` 只取一份，原本會重複）
- `evalWordEq`：`\o` 疊字（有 `\s\up` 的是注音，丟掉取國字；`○` 疊 1～20 的數字換成 ①～⑳）、`\s` 上下標取內容、`\f(a,b)` → `a/b`、`\r` → `√`，其餘取內容；`\* ...` 格式開關先刪（版面整理寫成 LaTeX 的部分見下面「EQ 欄位寫成算式」）
- `makeDocxNumberer`：讀 `numbering.xml`、`styles.xml`（段落樣式帶的編號，沿 basedOn 找），照 `lvlText`、`numFmt` 算編號。計數以 abstractNum 為單位（不同 numId 指同一個 abstractNum 會接續編號，和 Word 一樣），`startOverride` 在該 numId 第一次出現時重設；`suff` 是 tab／space 時編號後加一個空格。項目符號（bullet）不輸出
- `w:sdt` 內容控制項會往裡讀（原本整個略過）

## 貼上的文字（`fixWordPlainText`，`cleanExamText` 第一步，也就是格式調整的「自動調整」）
- `○1`～`○20` → ①～⑳（Word 純文字的圈號欄位）
- `字(注音)` 出現 5 次以上才當成整份加注音並去掉括號注音；零星的可能是考題本身（例：看注音寫國字），不動

## 圈號選項換行（`cleanExamText`）
- ①～⑳ 和 (A)～(D) 一樣算選項（`OPT_START_RE`、`optKey`）：「選項換行」開著時每個選項一行，一組選項後空一行；關掉時同一組接在同一行
- 圈號前面是「～、和或至到」或後面接這些字時不拆（題幹裡的「①和③」「①～④」）
- 填填看的詞庫（①花瓣 ②花萼…）也會一個一行
- 開啟檔案時不排版，按格式調整的「自動調整」才會換行

- 行首的選項標籤 (A)、①、小題號 (1) 和內容之間沒空格就補一個（`spaceAfterOpt`，拆行後再補一次）

## 自動調整的其他整理（`cleanExamText`，2026-10-26）
- 先把 `\r\n`、`\r` 換成 `\n`（瀏覽器的文字框本來就會這樣換；Word 純文字的表格儲存格用 `\r` 分隔）
- 小題號 `(１)`、`( ２)` → `(1)`
- 作答括號（`（　）`、`(　　)`、`(　  )` 各種寬度）：在題號前後或行首的是作答欄，「清除題號旁的作答括號」勾著就清掉，不勾就統一成 `1. ( ) 題目`（`(　　)1.` 也改成題號在前）；句子中間的是填空（「我會（　　）」「請在（　）中打√」），一律統一成 `( )`，不再被清掉（原本整句只剩「請在中打√」）
- 段首縮排：行首有全形空白或兩個以上空白、內容 20 字以上、不是題號選項的行，統一成兩個全形空白（點字頁會把行首全形空白轉成空方，等於段首空兩方）
- 雜項移除：分隔線（`-----` 等符號 3 個以上的行）、只有頁碼的行（`2`、`- 2 -`、`第 2 頁`、`2/4`）、`(請接續下一張試題)`、`(作答結束，請細心檢查)` 這類提示、抬頭（有「學年度」和「評量／考」的行、班級座號姓名欄，含拆成一格一行的「年級」「三年班」「姓名」）
- 頁碼、提示前後夾分隔符號的（`===== 請繼續作答公民科 =====`、`----- 第 2 頁 -----`）先拿掉符號再判斷；`===== 公民試題 =====` 這種標題不動
- 選項框的 label 要自己指定顏色：braille-translate 的全域 `label { color:#333 }` 在深色視窗裡看不見
- 格式調整視窗深淺色：原本 CSS 把「沒有 data-theme」當深色（只有點字數學是這樣），文字轉點字等頁沒設時是淺色，結果淺色頁跳出深色視窗。改成開視窗時 `syncFmtTheme()` 判斷：data-theme 有設就照它，沒設就看 body 背景亮度，在 `<html>` 加 `fmt-page-dark`
- 作答留白的大量空行本來就會刪（逐行整理時去掉空行）
- 格式調整視窗的「✨ 自動調整選項」可以勾選上面幾項（存在瀏覽器 localStorage `vi-fmt-clean-opts`）；預設只有「移除抬頭」不勾。頁面自己傳 getOpts 的（pdf-to-accessible 直接呼叫 `cleanExamText`）照用自己的設定，新選項用預設值

## 驗證
用三份國小考卷（自然兩份 docx、國語 .doc 轉 docx）跑，和 Word「另存純文字」去掉注音後逐字比對：
內容相同，差別只有符號字型的 √（Word 純文字是私用區字元，這邊目前不輸出）、頁首頁尾的抬頭與頁碼（不讀，本來就不要）。
題號、①、EQ 注音的國字都對得上。

## Word 數學式（OMML → LaTeX，2026-12-19）
- 原本 `docxParagraphText` 不認得 `<m:oMath>`，數學式裡的字照順序接成一串（½ 變「12」、x² 變「x2」）
- `omml-tex.js`（`window.vitoolsOmmlTex.toTex(el)`，跟 `mathml-omml.js` 反方向）：只在 `{ math: true }`（版面整理開 Word、Word＋PDF）時用，寫成 `\( \)`，接版面整理原本的算式流程；文字轉點字、朗讀與音檔開 Word 照舊只取字
- 寫法照版面整理其他地方：線段 `\overline`、弧 `\overset{\frown}`、射線 `\overrightarrow`、直線 `\overleftrightarrow`、向量 ⇀ `\overset{\rightharpoonup}`、撇號 `A'`（Word 存檔後是 `'`）、聯立 `cases`（矩陣或 Word 自己打的方程式陣列 eqArr）、`\binom`；括號 `( ) [ ] | |` 照原樣寫，大括號只有一邊才用 `\left \right`；∣ 寫成 `|`（`\mid` 會讓後面的等號少一個空方）；直立的字母 `\sin`／`\mathrm{cm}`；中文、一般文字 `\text{}`
- 檢查（scratchpad 的 omml_rt.mjs＋compare_rt.py，MathCAT Nemeth 點字）：
  - vtdoc-docx 那 10 份題目檔開回來 765 個算式，跟原本 757 相同；不同的 8 個：`\colon` 變 `:`（Word 只存字元）、`A^{^{\prime}}` 變 `A'`（開中繼檔本來就會這樣改）、`\mid … \mid=` 等號前多了空方（變對）、辨識錯的表格
  - 同 10 份經 Word 另存（778 個）跟 Word 自己的 OMML2MML 比 767 相同；不同的是撇號（Word 的念成 apostrophe ⠸⠄，這邊是 prime ⠄）、粗體數字、辨識錯的
  - Word 用 LaTeX 輸入建的 31 個（分數、根號、三次方根、sin²、lim、∑、∫、聯立、矩陣、絕對值、二項式、線段、射線、直線、向量、弧、角度、全等、區間、集合）29 個相同，另 2 個是撇號、區間逗號後的空方（跟原本 LaTeX 的一樣）
  - 版面整理真的開檔（`vitoolsVtdocBuild.fromFiles`）：數學式都變成算式，`omml-tex.js` 跟 shared.js 一起在用到時載入

## MathType（2026-12-20）
- Word 檔裡的 MathType 是 OLE 物件（`<o:OLEObject ProgID="Equation.DSMT4" r:id=…>`，`word/embeddings/oleObject*.bin`）；原本整個讀不到（學測、大考考古題幾乎都是 MathType）
- `mathtype.js`（`window.vitoolsMathType`）：NVDA-mathTypeReader 的 mtconv（cfb.py 讀 OLE 複合文件、mtef.py 讀 MTEF 5、tomathml.py 轉 MathML）改寫成 JavaScript；LaTeX 走 `mathml-omml.js` → `omml-tex.js`，跟 Word 方程式同一套寫法
- `vtdoc-build.js` 開 Word 時先用 `texMap(zip, xml)` 把所有 MathType 物件轉好（r:id → LaTeX），傳給 `docxXmlToText` 的 `{ ole }`；shared.js 走到 `OLEObject` 時寫 `\( \)`。沒有 MathType 的檔不載入 mathtype.js；轉不成的物件照舊沒有字（console 有警告）
- 只認得 MTEF 5（MathType 5 以後，`Equation.DSMT4`）；舊的「方程式 3.0」見下一節
- omml-tex.js 為 MathType 加的：單獨的組合字元 U+20D1（MathType 的向量 ⇀）寫成 `\rightharpoonup`；一般文字字體裡只有數字、運算符號的（MathType 用文字字體打的「= 」「4」）當算式，等號前後的空方才對
- 檢查（scratchpad 的 mt_port_check.py／.cjs、mt_tex.mjs、mt_compare.py）：
  - 115 學測數學 A、107 瑞豐段考、109 明華段考共 312 個 MathType 物件：JS 版跟 Python 版的 MathML 一字不差（312/312）
  - 跟 MathType 這條路（mtconv 的 MathML）比 MathCAT Nemeth：301/312 相同；不同的 11 個都是這邊比較對（向量 9 個：MathType 那條路點字裡留著 ⃑；等號用文字字體打的 2 個：等號前後沒有空方）
  - 版面整理真的開檔：學測數學 A 算式 5 → 203、107 段考 0 → 106、109 明華 191 → 199；Word 方程式那三組回歸數字不變

## 向量的魚叉（2026-12-21）
- 版面整理把 MathType、方程式 3.0 的向量寫成 `\overset{\rightharpoonup}{AB}`，數學點字原本把 rightharpoonup 逐字點出來。改成大考的魚叉 ⠫⠒⠒⠈⠕（雙向），`\vec` 照舊 ⠫⠕；補 `\leftrightarrow`。後來補上下標後的度數 `\theta_{1}^{\circ}`（⠨⠹⠰⠂⠘⠨⠡）與 `\underset`（Rule 15：⠐ 本體 ⠩ 下方 ⠻；`\overset` 包 `\underset` 時 ⠐ 本體 ⠩ 下方 ⠣ 上方 ⠻）。還剩 `\boxed` 6、`\vdots` 2（Nemeth 沒有確定的寫法，沒改）。

## 文字字體打的數學符號（2026-12-22）
- 方程式 3.0、MathType 常用文字字體打 π、△、希臘字母、〔〕，`omml-tex.js` 的 `run()` 原本整段包成 `\text{}`，數學點字轉不了（點字裡留原字）。`plainMath` 加上希臘字母、幾何與數學符號（∠⊥∥△°′″±∞√∴∵≅∼≈∈⊂∪∩⋯…）與 〔〕（換成 [ ]），這些照 `SYM` 轉成指令；答案框 ○、□ 與 ※ 照舊是文字。考卷 6,342 個算式只有 17 個 LaTeX 改變（〔〕 10、π 2、希臘字母 5），點字裡留非點字字元的 168 → 151（剩中文與答案框）；reg-nc、reg-bt 全過。

## 方程式 3.0（2026-12-20）
- 舊考卷的「Microsoft 方程式 3.0」（`Equation.3`）物件裡也是 `Equation Native`，格式是 MTEF 3。`mathtype.js` 的 `Reader3` 讀 MTEF 3，`fix3` 整理成 MTEF 5 的寫法（樣板編號、括號與上下標的變化碼、空白、全形符號、空的根指數），後面的 MathML、LaTeX 共用；照 nemethWord `mtconv/mtef.py` 改寫（對照與驗證見 nemethWord `docs/notes/equation3.md`），**兩邊要一起改**
- `vtdoc-build.js` `mathTypeMap`、`mathtype.js` `texMap` 也認 `ProgID="Equation.3"`
- 同時搬過來的修正（MathType 也受用）：lim 樣板做的向量（上方只放 ⃑）當重音 ⇀；前置上下標後面沒有東西時當一般上下標、前後都沒有時底數空著（原本留下 `{BASE}`）
- 驗證：
  - 雲端硬碟 265 份考卷 3,200 個方程式 3.0、60 份考卷 3,016 個 MathType、向量測試檔 126 個：JS 版跟 Python 版的 MathML 一字不差
  - 方程式 3.0 走完 MathML → OMML → LaTeX 3,326 個 0 錯誤；LaTeX 再轉 MathCAT 點字跟直接轉比 3,224 個相同，不同的多是文字字體的字（\text{OB} 變一個詞）、°C 前後空方、帶分數記號
  - 版面整理開 demo：112 福誠 9 → 17、109 瑞豐 30 → 117、113 國一混合 54 → 60 個算式；nemethWord 的方程式 3.0 測試文件 0 → 20
- 方程式 3.0 的考卷大多是 .doc，版面整理要先另存 .docx（或用辨識套件自動轉）
- 程式：`E:\Project\agy-work\20261220-eq3-vitools`（xcheck、tex.html、open.html）

## EQ 欄位寫成算式（2026-12-20）
掃雲端硬碟的 Word 考卷：EQ 算式 486 份，其中 413 份是 .doc（要另存 .docx）。抽 100 份 .doc 用 Word 另存 .docx，裡面有 19,905 個 EQ 算式欄位（`\f` 8,148、`\r` 7,199、`\x\to` 4,581、`\o\ac` 1,628、`\b\lc\{` 84；`\s\up`／`\s\do` 只有 6 個）。原本版面整理只把 `\f`、`\x\to` 寫成 LaTeX，其他照字接起來。現在 `wordEqMath`（版面整理）時：
- `\r(,x)` → `\sqrt{x}`、`\r(3,x)` → `\sqrt[3]{x}`（原本是「√x」純文字）
- `\o\ac(¯,AB)`、`\o(AB,¯¯¯)` → `\overline{AB}`（線段）；`\o(︵,AB)` → `\overset{\frown}{AB}`（弧，同 vtdoc.js arcTex）；`\o\ac(　,X)`（空白疊字只是外框）→ X。只在另一個參數是英數時才當線段、弧
- `\b\lc\{(\a\al(列1,列2))` → `\begin{cases}列1\\列2\end{cases}`（聯立方程式）；其他括號 `\left…\begin{matrix}…\right`；`\a` 單獨用是 matrix，`\co N` 是欄數。`\lc\{` 的括號字元只在版面整理才讀，其他工具照舊
- `\s\up(y)` → `^{y}`、`\s\do(y)` → `_{y}`（`\o` 裡的 `\s\up` 還是注音，丟掉；只有 ︵、¯、－→ 這類符號的例外，見下一條）
- `\o` 裡用 `\s\up` 把 ︵、¯、－→ 往上移疊在字母上（`\o(\s\up 10(︵),\s\do 0(AB))`、`\o\ac(\s\up 8(－→),AB)`）→ 弧、線段、`\overrightarrow`（`eqLifted`，2026-12-20；原本弧變成 `_{AB}`、射線不見）。785 種欄位碼跟 nemethWord `eqfield.py` 一字不差；不是版面整理時照舊；空白的只是排版，丟掉
- 欄位碼裡用 Word 上標／下標排的字（聯立方程式裡的 `4x2`、向量欄位裡的 `P2P3`）：`instrScript` 標成記號 → `^{2}`、`_{2}`；相鄰同一種的接起來（10⁻³ 常分成「－」「3」兩個 run）。跟 `\s\up` 用不同的記號，`\o` 不會把它們當注音丟掉
- 寫成算式的欄位：全形英數、運算符號換半形（`＋` 留著，Nemeth 轉不出來；EQ 分數從 11 月起就有這問題）；LaTeX 特殊字元 `＃＄％＆＼＾＿｛｜｝～` 不換
- 檢查（scratchpad 的 eq_harness.mjs、eq_plain_cmp.mjs、eq_nemeth.mjs）：
  - 100 份 .doc 另存的 .docx：算式 29,101 → 36,075 個，MathJax 錯誤 3 → 0，留在文字裡的 √ 5,699 → 0、¯ 1,458 → 0、︵ 527 → 0
  - 73 份原本就是 .docx 的：算式 3,634 → 3,986，錯誤 7 → 4（剩下的是作答底線放在上標裡、粗體負號，跟 EQ 無關）
  - 不是版面整理（文字轉點字、朗讀與音檔開 Word）：180 份新舊文字一字不差；注音考卷在版面整理也只差在 √ 變成算式、欄位裡的下標
  - 各類抽 60 個丟給「檢查算式」的 Nemeth 轉換都轉得出來

## 方程式打一半在外面（2026-12-20）
拿 demo「1-Word方程式」兩份走「版面整理 → 存回中繼檔 → 文字轉點字」看點字卷，找到老師把括號、度數打一半在方程式外面的情況：
- `shared.js` `emitMath`（Word 方程式、MathType）：
  - 選項「(C」＋方程式「) OG」→「)」還給文字（原本 (B)(C)(D) 都被包進算式）
  - 「(」或「(x」＋方程式「+1)²」→ 收進來（原本只收單獨的「(」）
  - 只有 °、′ 的方程式（「42」＋「°」）→ 接到前面的數字、字母或前一個算式
  - 只有一個 `-`、`+`、`=` 的方程式當文字（「B(」＋「-」＋「6 , 0 )」），讓後面的「像算式的文字」整串一起轉
- `closeParens`（一段寫完時，版面整理才做）：算式有沒關的「(」→ 後面 40 字內到「)」為止只有英數、運算符號（可以夾算式）就接進來；接不了、算式又是「(」結尾的 →「(」還給文字
- `omml-tex.js`：重音符號沒選符號（Word 預設 ^）或選 ^、底下 2～3 個大寫字母 → `\overset{\frown}{AB}`（弧；使用者定，國中考卷沒有 hat AB）
- `vtdoc.js` 像算式的文字（`promoteMath`，PDF、辨識套件的中繼檔也會跑）：行中間的選項標記「(B)」不轉；`A'`、`A′` 撇號跟著字母；結尾沒配對的「(」留在外面（原本「(請參閱附圖)」的「(」會被前面的算式吃掉）
- 檢查：兩份 demo 的選項、A′B′C′、度數、弧、座標全對；新舊 shared.js 在 187 份 Word 檔（數學模式）只差這幾類；10 份辨識套件中繼檔新舊 vtdoc.js 只差 8 行，都是上面這幾類
- 文字轉點字：選項 (B)(C)(D) 前面的 ⠰ 是 UEB 單獨字母的規則；勾「⟨試⟩ 試卷選項」(A)～(D) 一律寫 ⠶⠠字母⠶

## 還沒做
- 符號字型（`w:sym`，Wingdings 的 √ 等）
- 圖片位置標記、.doc 提示

## 文字轉點字直接開 Word 也轉算式（2026-12-20）

- braille-translate.htm `_btOpenDocx`：開 .docx 時先用 `vitoolsVtdocBuild.fromFiles`（vtdoc-build.js，用到才載入）做成中繼檔，裡面有 `vt-math` 才走這條路：再做版面整理開檔時同樣的 `splitMathEls`（像算式的文字、選項標記、撇號…），`serialize` 後交給 `btVtdocOpen`（提示列寫「Word 檔「…」：N 個算式轉成 Nemeth」，可以存回中繼檔）。沒有算式或轉換失敗就照原本 `handleOpenFile` 開，一般文章的結果不變。
- 跟「版面整理開 Word → 送到文字轉點字」結果相同（demo 114、115 兩份輸入框一字不差）。
- 順便修：算式裡直接打的 × ÷、全形的括號數字負號（（－3）、２），數學點字轉換不認得、原樣留在點字裡；`_btMathBraille` 轉換前先換成 `\times` `\div` 與半形（＃＄％＆＼＾＿｛｜｝～ 不換）。Word 數學式的全形括號（`m:begChr`「（」）在 omml-tex.js `delim` 換成半形，原本寫成 `\left（`，MathJax 畫不出來、`splitMathEls` 也在那裡把算式拆開；73 份 Word 考卷算式數、錯誤數不變，7 份注音考卷錯誤 7→0。
- 測試：docx-zy 7 份、demo 9 份直接開，點字裡剩下的非點字只有原卷的作答格 ○、〈〉、✴ 這類文字符號；沒有算式的 2 份照原本方式開。

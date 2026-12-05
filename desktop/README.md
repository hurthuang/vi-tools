# 視障輔助工具集 桌面版（原型）

以 WebView2 包裝 vi-tools（本專案的上層資料夾）的網頁工具，並加上網頁版做不到的「匯出音檔」（Windows OneCore 語音，含臺灣中文 Hanhan / Yating / Zhiwei）。

## 建置與執行

```powershell
dotnet build   # 需要 .NET 10 SDK
.\bin\Debug\net10.0-windows10.0.19041.0\ViTools.exe
```

### 可攜版（給別台電腦用）

```powershell
dotnet publish -p:PublishProfile=Portable
```

產生 `dist\ViTools\` 與 `dist\ViTools-portable.zip`（約 56MB），解壓縮後執行 `ViTools.exe` 即可，不用安裝 .NET：
- `ViTools.exe`：單一執行檔，內含 .NET 10 執行環境
- `web\`：從上層 vi-tools 複製執行時用得到的檔案（`*.html`、`*.htm`、`*.js`、`*.json`、`*.TTF`、`table\`，排除 `reg-*` 測試頁），不含 `document\` 等資料
- `desktop-assets\cdn\`：網頁從 CDN 載入的 pdf.js 3.11.174、JSZip 3.10.1、MathJax 3.2.2、abcjs 6.7.1 與點字樂譜的鋼琴音色（網址一一對應，app 一律改用這份，離線也能用）

執行需求：
- Windows 10（1809 以上）或 11，x64
- Microsoft Edge WebView2 Runtime（Windows 10/11 通常已內建；缺少時程式會提示並開啟下載頁）
- Windows 臺灣中文語音（缺少時面板與朗讀與音檔會顯示安裝方法：設定 → 時間與語言 → 語音 → 新增語音 → 中文(台灣)）
- 網路：有網路時用線上網頁（網頁的修正與新功能直接拿到）；沒有網路也能用全部功能（改用內附網頁與內附 CDN 函式庫）

### 網頁來源：線上優先，離線用內附

- 啟動時試連線上網頁 https://hurthuang.github.io/vi-tools/ （最多 3 秒），連得上就用線上版；連不上用內附網頁（`https://vitools.local/` 對應到網頁資料夾），視窗標題加「（離線版）」
- 線上網頁載入失敗（斷線、網站出錯）時自動改用內附的同一頁
- **Ctrl+Shift+O**：線上版與離線版互換，停在同一頁；連不上線上網頁時提示並維持離線版
- `ViTools.exe --offline`：不試線上網頁，直接用內附的
- 只有本工具的網頁（`vitools.local` 與線上 `hurthuang.github.io/vi-tools/`）能留在 app 裡、使用桌面功能；其他連結用預設瀏覽器開
- 線上版與離線版在瀏覽器眼中是不同網站，設定與本機資料（例如語音、速度、數學點字頁的上次輸入）各存一份
- **發佈順序**：線上網頁是 GitHub 上目前推送的版本。網頁功能改了要先推上去，app 的線上版才會有；還沒推送前，線上版看不到新功能（可按 Ctrl+Shift+O 或用 `--offline` 改用內附版）
- CDN 函式庫：網頁向 cdnjs／jsDelivr 要 pdf.js、JSZip、MathJax 時，app 改給 `desktop-assets\cdn\` 的同一份檔案（內容已確認和 CDN 相同）；沒內附的照常走網路

### 檢查更新與發佈

- app 檢查 GitHub 上 vi-tools 的 Release，只看標籤 `desktop-v*`（略過草稿、預先發行與網頁版的標籤），和 `ViTools.csproj` 的 `<Version>` 比較
  - 啟動後在背景檢查，一天最多一次，沒有新版不出聲；**Ctrl+Shift+U** 手動檢查，已是最新版或檢查失敗也會告知
  - **自動更新**（可攜版才做，`Updater.cs`）：每份清單列出 `web\`、`desktop-assets\`（與 `ViTools.exe`）每個檔案的 SHA-256 與大小，app 比對本機檔案，只下載不同的檔案
    - 有新版：依該 Release 附件 `manifest.json` 下載有變動的檔案；`ViTools.exe` 從 Release 附件下載，執行中的舊檔改名成 `ViTools.exe.old`（下次啟動刪除）再放入新檔，完成後詢問是否重新啟動
    - 沒有新版：依預先發行版 `web-latest` 的 `web-manifest.json`（每次推 master 由 `../.github/workflows/web-manifest.yml` 產生）在背景把離線網頁更新到最新；清單的 `minApp` 比目前的 app 新時不更新
    - 網頁與資源從 `raw.githubusercontent.com` 的清單 commit 下載；先下載到 `update-tmp\`、核對 SHA-256 與大小，全部成功才覆蓋，失敗時維持原狀
    - 自動更新做不到（沒有清單、資料夾不能寫入、下載或核對失敗）才詢問是否開啟下載頁面（解壓縮覆蓋原本資料夾即可更新）
    - 清單由 `tools/make-manifest.mjs` 產生（`--dist` 從可攜版、`--repo` 依 `ViTools.csproj` 的打包規則從 repo 挑檔案；改打包規則要一起改，`tests/cases/manifest.mjs` 會比對兩者）
  - 視窗標題帶版本號（`視障輔助工具集 v0.2.2`）
- **發佈新版**：
  1. 網頁的修改先推送上線（app 優先載入線上網頁）
  2. 把 `ViTools.csproj` 的 `<Version>` 改成新版本號（例如 0.2.0），commit 並推送
  3. 推送標籤 `desktop-v0.2.0`：GitHub Actions（`../.github/workflows/desktop-release.yml`）自動建立可攜版，上傳成 Release 的 `ViTools-0.2.0-portable.zip`，以及自動更新用的 `manifest.json` 與 `ViTools.exe`；標籤和 `<Version>` 不同時會中止（建置時不轉換換行字元，網頁檔和 raw.githubusercontent.com 的內容一致，清單的 SHA-256 才對得上）
  4. Release 說明自動產生的只有安裝說明，用 `gh release edit desktop-v0.2.0 --notes-file …` 補上這一版的重點
- 只想確認打包流程沒壞（例如升級 Actions 元件後）：在 GitHub 的 Actions 頁面對「桌面版發佈」按 Run workflow，只建置、不發佈（`gh workflow run desktop-release.yml`）
- 程式沒有數位簽章，下載後第一次執行 Windows SmartScreen 會警告，要按「其他資訊」→「仍要執行」

網頁資料夾搜尋順序：`--web <資料夾>` 參數 → 執行檔旁的 `web\` → 往上層找含 `braille-translate.htm` 的資料夾（開發時就是 vi-tools 根目錄）。

## 使用

**文字轉點字／點字轉文字**：網頁本身的「🔊 報讀」區塊（在輸入／輸出區下方，預設收合），瀏覽器版也有，桌面版多「匯出音檔」（這兩頁因此不再加右下角浮動面板）。「朗讀內容」選單：
- 文字轉點字：「原文」或「點字讀音（校對用）」；點字轉文字：「轉出的文字」或「點字讀音（校對用）」
- **點字讀音**：照點字實際代表的音念，用耳朵校對點字
  - 注音點字：每個音節換成念法固定的同音常用字（`../brl-reading.js` + `../brl-reading-data.js`，資料來自 NVDA-DictSwitcher 1.5.0 起的 `brl_dict.dic`，字都用 Windows 臺灣中文語音 Hanhan 確認過念法）；沒有對應字的音節念注音加聲調（例：「ㄌㄥ第一聲」），並列在狀態列（這類音節常是點字打錯）。例：「銀行」的 ㄏㄤˊ 念「航」、「行走」的 ㄒㄧㄥˊ 念「型」，多音字選錯一聽就知道
  - 英文：用目前的英文點字表（liblouis）反向翻譯回英文再念，可以抓出縮寫用錯
  - 數學（Nemeth）：先念「數學」帶過
  - 資料檔用 `node ../tools/build-brl-reading.mjs <brl_dict.dic>` 重新產生；改字典前後用 `node ../tools/sim-brl-dict.mjs <現行版.dic> <修正版.dic>` 模擬 DictSwitcher 逐條取代的結果（每個音節單獨、兩個音節相連），`../tools/hanhan-phonemes.ps1` 取得 Hanhan 實際的念法
- 逐行清單、存報讀檔、Alt+Shift+A 同數學點字頁

**朗讀與音檔**：網頁本身（`../pdf-to-accessible.html`）的功能，瀏覽器版也有；桌面版在「朗讀」分頁的播放控制列多一顆「💾 匯出音檔…」（或 Alt+Shift+A），缺臺灣中文語音時顯示提示：
- 沿用該頁選好的語音、速度、音量（網頁語音名稱對應到同名的 Windows 語音，找不到時改用臺灣中文語音並提示）
- 匯出範圍和「播放」一致：點過某一句就從該句到結尾，否則全文
- 檔名預設用開啟的檔案名稱
- 文件裡有 `\( \)`、`\[ \]`、`$$ $$` 或單個 `$ $` 算式時，多一組「朗讀內容」切換（記住上次的選擇；沒有算式時隱藏）：
  - 單個 `$ $` 照 Pandoc 規則判斷，避免把金額當算式：開頭 `$` 後面不是空白、結尾 `$` 前面不是空白且後面不接數字、不跨行；`\$` 是錢字號本身。（數學點字頁則照它自己轉點字的規則，單個 `$` 不做金額判斷）
  - **報讀文字**（預設）：朗讀區顯示、播放、匯出都用 MathCAT 報讀文字（同數學點字頁）
  - **數學式（聽報讀）**：朗讀區顯示渲染後的數學式，播放、匯出念報讀文字
  - **原文**：照 LaTeX 原文顯示和念，可用來校對原始碼
  - 切換時先停止播放，保留目前的起始句；切句時避開算式內部（如 `n!`），三種模式的句子一一對應

**朗讀與音檔的分段匯出**（試卷：題組文章、題目、選項各一個音檔）：朗讀分頁的「分段匯出」（`vitoolsDesktop.features` 含 `'batch'` 才顯示，瀏覽器版沒有）：
- 切分規則在 `../exam-split.js`（檔頭有完整規則，`tests/cases/examsplit.mjs` 有各種寫法的範例）：題目認行首「第1題」「1.」「1.( )」「( )1.」「2()」（依題號順序判斷，避免文章裡的編號清單、注意事項）；選項認行首「(A)」「（Ａ）」與「（選項請參閱紙本試卷）」，一題的選項合成一段，題號和 (A) 同一行（英聽）整題一段；題組認「回答25及26題」「請依圖回答21~23」提示行（寫在文章最後一句也算，題組從前一題選項後開始）、單獨一行「第20及21題」「(20-21)」「A.」「【題組一】」、「二、題組」「B. 閱讀題組」後直接接的文章，開中繼檔時另照版面整理按 T 設的題組；第一題之後的大標題自己一段；第一題之前是「說明」
- 規則的依據：會考 113–115 年 NVDA 試題本與 PDF（題號全部正確），以及視巡雲端硬碟（`H:\我的雲端硬碟\視巡\<年度>\點字試卷`）裡老師以前用 Balabolka 做的語音卷：12 份 Big5 文字檔與 mp3 一一對應（都是「依空行分割」），共 1015 段，自動判斷找到 98.2% 的切點；改規則後用 `tools/check-exam-split.cjs` 重跑比對
- 「切分方式」三種：自動判斷（預設）、**依空行切**（同 Balabolka「依空行分割」，以前分好段的文字檔直接用，12 份中 11 份段數和當年的 mp3 完全相同；另一份當年是依兩個空行切）、只用 `===` 記號切
- 手動分割記號（比照 Balabolka）：單獨一行 `===`，後面可接名稱；那一行不念；三種切分方式都認得
- 朗讀與音檔開 .txt 時自動判斷編碼（UTF-16 BOM、UTF-8，都不是時當 Big5），以前的 Big5 文字檔不會亂碼
- 匯出前先列出清單（預覽）：一列一個音檔，可改檔名、試聽（Windows 語音前 300 字）、併入上一檔、不匯出；文字和朗讀內容模式沒變時保留這些調整
- 每段念的內容和「播放」一致（朗讀內容模式、中英分語音）；匯出時存檔視窗選位置並輸入名稱，app 以這個名稱建資料夾（已存在且有檔案時加「 (2)」），音檔依順序編號，另寫播放清單 `.m3u8`

**數學點字**：網頁本身的「🔊 報讀」區塊（`../speech-block.js` + `../math-speech.js`，「數學→點字」「點字→數學」各一個，預設收合；Alt+Shift+A 展開並移到「朗讀」）。瀏覽器版也有，桌面版多「匯出音檔」：
- 算式經 MathJax 轉 MathML、再由 [MathCAT](https://github.com/daisy/MathCAT) 轉成中文報讀文字（例：`x^2-5x+6=0` →「x 平方 減 5 x 加 6; 等於 0」），其餘中文照舊；認算式沿用頁面轉點字的 `MATH_RE`（`\( \)` 與單個 `$ $`），逐行處理，和轉點字一致
- 報讀文字一行一個項目：點一行（或方向鍵移到那行按 Enter／空白鍵）從那行念到結尾，念到的行反白，Esc 停止；方向鍵只移動、不自動開始念（避免和 NVDA 同時出聲）
- 顯示算式數量和無法轉換的算式（LaTeX 有誤時念成「無法轉換的算式」）；展開時輸入改了會自動更新
- 朗讀用瀏覽器內建語音；「📄 存報讀檔」存完整報讀文字（.txt，瀏覽器下載）；匯出音檔用同名的 Windows 語音，也是全文；缺臺灣中文語音時顯示提示
- MathCAT（`../mathcat/`，約 3.5MB）第一次展開才載入；頁面的 MathJax 從 CDN 載入，桌面版離線載不到時改用內附的 MathJax 3.2.2

**中英夾雜分語音**（`../voice-settings.js` + `../lang-segments.js`，瀏覽器版也有）：報讀區塊的「語音設定」、朗讀與音檔朗讀分頁的「中英語音設定」（都預設收合），設定各頁共用、記在瀏覽器：
- **英文語音**：「自動」（預設；有英文語音就用，名稱寫在括號裡，沒有時寫「這台電腦沒有英文語音」並照舊全用中文）、「不切換」或指定某個英文語音
- **切換條件**：「兩個以上英文單字」（預設；單獨的縮寫如 PDF、NVDA 仍用中文語音念）或「每個英文字」；數字、標點跟著前一段
- 播放時每段各用各的語音（多段 utterance，朗讀位置標示照常）；匯出時每段各用同名的 Windows 語音合成再接起來
- **匯出時換語音的停頓**（只有桌面版顯示）：「縮短（建議）」把兩段交界的靜音縮成 0.1 秒（句末標點後 0.35 秒）、「保留原本」、「最短」（0.05 秒）
- 英文語音要另外安裝：設定 → 時間與語言 → 語音 → 新增語音 → English (United States)
- 桌面版需要 `vitoolsDesktop.features` 含 `'segments'`；舊版 app 沒有時照原本整段單一語音匯出

存檔視窗可選 MP3（單聲道 64kbps，約每小時 28MB）或 WAV，會記住上次選的格式。

**網頁的一般存檔**（儲存輸出、存報讀檔、存 docx／html 等，網頁用 `<a download>` 下載的檔案）：WebView2 預設直接存進「下載」資料夾，app 改成跳「另存新檔」視窗讓使用者選位置（`MainForm.cs` 的 `DownloadStarting`），和匯出音檔共用上次存檔的資料夾。

測試語音合成：`ViTools.exe --tts-test out.wav`（或 `out.mp3`）

## 給網頁用的介面：`window.vitoolsDesktop`

桌面版在每個頁面（含首頁分頁的 iframe）提供 `window.vitoolsDesktop`，網頁偵測到它才顯示桌面專用介面；在瀏覽器裡沒有這個物件，網頁行為不變。iframe 裡是在 DOMContentLoaded 才注入，網頁程式可能先跑，所以要等 `vitoolsdesktop-ready` 事件：

```js
function onDesktop(fn) {
  if (window.vitoolsDesktop) fn(window.vitoolsDesktop);
  else window.addEventListener('vitoolsdesktop-ready', () => fn(window.vitoolsDesktop), { once: true });
}
```

| 成員 | 說明 |
|---|---|
| `apiVersion` | 目前 `1`。只有不相容的改變才加 1；新增功能不加，網頁用 `'功能名' in vitoolsDesktop` 判斷 |
| `appVersion` | app 版本（`ViTools.csproj` 的 `<Version>`），例如 `'0.1.0'` |
| `features` | 新增功能的清單，網頁用 `vitoolsDesktop.features?.includes('segments')` 判斷。目前：`'segments'`（中英分語音匯出）、`'batch'`（`exportAudioBatch`）、`'recognizer'`（`recognizer`，0.5.0 起）、`'recognizerInstall'`（`recognizer.install`／`cancel`，0.5.1 起） |
| `getVoices()` | → `[{ id, name, lang, isDefault }]`，Windows 內建語音 |
| `previewAudio({ text, voiceId, rate, volume })` | 合成前 300 字 → WAV 的 base64（`new Audio('data:audio/wav;base64,' + 結果)`）。播放要在使用者操作之後，否則瀏覽器會擋 |
| `exportAudio({ text, voiceId, rate, volume, fileName }, onProgress)` | 跳出存檔視窗（MP3／WAV）→ `{ saved: true, path }` 或 `{ saved: false }`（取消）。有 `segments: [{ text, voiceId }]` 時忽略 `text`、`voiceId`，逐段用各自的語音合成再接起來，`pause`（`natural`／`original`／`min`）決定段落交界的靜音長度。`onProgress({ stage: 'synthesize', done, total })`、`onProgress({ stage: 'encode' })` |

| `exportAudioBatch({ items, voiceId, rate, volume, fileName, pause }, onProgress)` | 分段匯出（`'batch'`）：存檔視窗選位置、輸入資料夾名稱（MP3／WAV）→ 建資料夾，`items: [{ name, text, segments? }]` 每項存成「name.mp3」（`segments` 同 `exportAudio`），另寫播放清單「資料夾名稱.m3u8」→ `{ saved: true, path, count }` 或 `{ saved: false }`。`onProgress({ stage: 'file', done, total, name })` |

| `recognizer.status()` | vi-tools 辨識套件（`'recognizer'`）：→ `{ found, path, version, running }`；0.5.3 起多 `cloud`（放在 Google 雲端硬碟、OneDrive、Dropbox、網路或卸除式磁碟）、`exitCode`／`exitHint`（app 開的辨識套件結束了：結束代碼、看得懂的原因，例如 0xC0000006 讀不到程式檔）、`log`（記錄檔路徑）、`logTail`（結束代碼不是 0 時記錄檔最後 15 行）。找的位置：`recognizer.pick()` 選過的（`%LOCALAPPDATA%\ViTools\recognizer-path.txt`）→ ViTools 資料夾本身、底下一層、兩層（解壓縮常多一層：`vi-tools-recognizer-0.4.0-portable\vi-tools辨識套件\`）；認得的資料夾有 `runtime\python\python.exe` 與 `app\main.py` |
| `recognizer.start()` | 已經有辨識套件在跑（使用者自己開的也算）就直接用；沒有就在背景啟動（不開黑色視窗），等到它回應 → `{ base }`（最多 60 秒）。0.5.3 起它的輸出與錯誤訊息接著寫進 `%LOCALAPPDATA%\ViTools\recognizer.log`（超過 1 MB 舊的改名 `recognizer.old.log`；啟動加 `-u`、`-X faulthandler`），結束時記下結束代碼。app 關掉時一起關；app 當掉或被強制結束也會關（Windows Job 物件 KILL_ON_JOB_CLOSE）。只關自己開的 |
| `recognizer.pick()` | 選資料夾（選到外層也可以，往下找兩層），記住 → 同 `status()`；取消時多 `cancelled: true` |
| `recognizer.install({ edition, file }, onProgress)` | 0.5.1 起（`'recognizerInstall'`）：安裝或整包更新辨識套件（`RecognizerInstall.cs`）。`edition`：`'exam'` 試卷版、`'full'` 完整版、`''` 照原本的（沒有就試卷版）；`file: true` 改成選已下載的 zip（取消 → `cancelled: true`）。從 GitHub API `releases` 清單（新的在前，0.5.2 起；0.5.1 只看 `releases/latest`）找第一個附了 `-exam-portable.zip`／`-portable.zip` 的 Release（略過草稿、預先發行），一邊下載一邊算 sha256，跟附檔的 `digest` 與大小核對；檢查 zip 每個檔都在 `vi-tools辨識套件/` 底下、有 `runtime/python/python.exe` 和 `app/main.py`；解壓縮到 `vi-tools辨識套件.new` 再換上。已經有 → 先關掉 app 開的辨識套件，舊的改名 `.old`、新的換上、`輸出` 搬過去、背景刪 `.old`（刪不掉下次啟動再刪）；沒有 → 放 ViTools 資料夾（不能寫入時 `%LOCALAPPDATA%\ViTools`）。磁碟空間不夠先擋。`onProgress({ stage: 'download'\|'extract'\|'replace', done, total })`，視窗標題也顯示百分比。→ 同 `status()`（多 `edition`、`installing`）。測試用環境變數：`VITOOLS_RECOGNIZER_API`（假的 Release JSON）、`VITOOLS_RECOGNIZER_INSTALL_DIR` |
| `recognizer.cancel()` | 停止下載或解壓縮（`install()` reject「已停止，沒有安裝」），原本的辨識套件不變 |

錯誤（例如沒有文字）以 Promise reject 回報。原生層只接受本工具網頁（`https://vitools.local/`、`https://hurthuang.github.io/vi-tools/`）送來的訊息。

## 架構

| 檔案 | 說明 |
|---|---|
| `MainForm.cs` | WebView2 外殼：線上優先／離線內附（`https://vitools.local/` 對應到網頁資料夾）、攔截 CDN 改用內附、外部連結改用瀏覽器開、處理網頁訊息 |
| `Recognizer.cs` | vi-tools 辨識套件（https://github.com/hurthuang/vi-tools-recognizer）：找資料夾、背景啟動、等它回應、跟著 app 關（Job 物件）。網頁那邊是 `../haodian-ocr.js` 的 `detect()`／`ensure()`：桌面版找得到辨識套件時先當成有（`found.lazy`），第一次辨識才請 app 啟動 |
| `TtsService.cs` | WinRT `SpeechSynthesizer`，長文依標點分段合成後接成單一 WAV；`MediaTranscoder` 轉 MP3 |
| `desktop-assets/cdn/` | CDN 函式庫的內附版本，路徑同網址：`cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/`（Apache 2.0）、`cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/`（MIT／GPLv3）、`cdn.jsdelivr.net/npm/mathjax@3/es5/`（3.2.2，Apache 2.0；三個合併檔 tex-chtml、tex-mml-chtml、tex-svg 加上 a11y、adaptors、input、output、ui，不含 3.8MB 的 sre 語音引擎）、`cdnjs.cloudflare.com/ajax/libs/abcjs/6.7.1/`（點字樂譜的五線譜與播放，MIT）、`cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/`（網頁版算式辨識、文字辨識的執行環境：ort.wasm.min.js、ort-wasm-simd-threaded.mjs／.wasm，約 11 MB，MIT，2026-11-09 加）；取自 npm 套件，各資料夾附授權檔。可攜版的 `web\models\` 是網頁版辨識的模型（算式 `mfr` 約 33 MB、文字 `ocr` 約 8 MB），離線也能辨識。另有 `cdn.jsdelivr.net/gh/paulrosen/midi-js-soundfonts@cbd6b6f…/abcjs/acoustic_grand_piano-mp3/`：點字樂譜播放用的鋼琴音色 88 個 mp3（約 6.8MB，內容與 abcjs 預設的 paulrosen.github.io 相同；授權說明見該資料夾的 NOTICE.txt） |
| `bridge.js` | 注入每個頁面（含首頁分頁的 iframe），提供 `window.vitoolsDesktop`（介面都在網頁），經由最上層頁面的 `chrome.webview` 和原生層溝通；首頁的 Alt+Shift+A 轉給目前分頁 |
| `../desktop-audio.js`（網頁） | 桌面版共用小工具（`onDesktop`、缺語音提示文字、匯出進度文字）；原本的右下角浮動面板已由各頁的報讀區塊取代；網頁先上線、再發佈需要它的 app 版本 |
| `../speech-block.js`、`../math-speech.js`、`../mathcat/`、`../brl-reading*.js`（網頁） | 「🔊 報讀」區塊（數學點字、文字轉點字、點字轉文字）、算式報讀（數學點字、朗讀與音檔）、點字讀音（文字轉點字、點字轉文字），瀏覽器與桌面版都能用。MathCAT 取自 [mathcat-lab](https://github.com/hurthuang/mathcat-lab) 的 `mathcat-wasm/`，原始碼見該專案 `rust-src/` |

## 待辦

- **數學點字頁「整理」按鈕的包覆記號問題**（上層 `nemeth_converter.html` 數學編輯器的 `convertAllDelimiters()`，屬於網頁部分，非桌面版）：遇到 `$` 就切換進出算式，沒有判斷上下文：
  - 金額會被誤判：「$100 和 $200」→ `\(100 和 \)200`
  - `$$x$$` 被拆成 `\(\)x\(\)`，獨立算式壞掉
  - `\[ \]` 被轉成行內的 `\( \)`，失去獨立算式
  - 沒處理 `\$`（錢字號本身）
  - 可參考桌面版 `bridge.js` 的 `findMath()`（Pandoc 規則）。這段程式碼源自外部「通用數學文件編輯器」，授權不明，修改前留意

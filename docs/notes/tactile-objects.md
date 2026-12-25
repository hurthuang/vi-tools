# 觸摸圖：畫的圖形是物件、編輯檔（.tactile）

2026-10-25 第一階段（分支 `tactile-objects`）。使用者希望手畫的線條和點字標籤一樣能再選起來搬、對齊。

## 資料

- 每頁兩層：
  - 底圖 `pg.dots`／`pg.fillMask`：PDF、圖片轉出來的點陣、填色、橡皮擦的結果、「轉成點陣」後的圖形。
  - 物件 `pg.objs`：`{ type: 'line'|'arrow'|'rect'|'ellipse'|'pen', pts, thick, dash }`。line／arrow 是起點、終點；rect／ellipse 是外框兩個對角；pen 是一筆的每一點。另可帶 `level`（1～6：灰線，比一般的線低；坐標平面的格線用 3）與 `tag`（時鐘、數線、坐標平面產生的）。
- `compose()` 先 `withObjs(pg)`（底圖＋物件轉成的點），再蓋標題、標籤，所以畫面、縮圖、匯出都一樣。
- `objCells(o)` 照控制點算出佔的點，控制點、粗細、紙張沒變就用快取（`_ck`、`_cells`，不可列舉，複製、存檔不會帶到）。
- 搬移、翻轉、旋轉、縮放都只改 `pts`，重新轉成點，不會失真；粗細照原本。

## 操作

- 「選取」工具：
  - 點一下圖形或標籤 → 點選（`selItems`），Shift 加選／取消；拖曳、方向鍵（Shift 5 點）、Delete、Ctrl+C／X／V／D。
  - **模組產生的圖當成一個東西**（2026-12-25，使用者反映放上去後搬不動）：tag 開頭一樣（`cp:<id>:`）的物件、標籤是一組（`modKey`、`modItems`、`wholeMods`）；點一下選整組，點兩下進去選單一的（`selInner`），Esc 回整組。對齊用 `unitsOf`（整組算一個）。粗細、虛線、填色只改單獨選的（`styleObjs`）。右邊各模組有「選取整個圖」（`pickMod`，焦點移到編輯區），放在目前這頁之後也自動選起來；`#edSay` 報讀位置。
    - 圓餅圖花紋是點陣：`moveItems` 用 `liftPies` 記住拿起後的底圖再搬；複製、刪除用 `pieCells`。整組選到時不能縮放、翻轉（拉框的浮動選取可以）。
    - 貼上：整組複製的換新 id、設定（`pg.coords` 等）也複製一份；只複製一部分的拿掉 tag。以前貼上的 tag 跟原來一樣，改內容會把兩個一起換掉。
  - 空白處拉框：框裡沒有點陣只有物件、標籤 → 改成點選；有點陣 → 照舊浮動選取（`float`），整個在框內的物件放在 `float.objs` 一起搬、翻轉、縮放。
  - 對齊（`alignItems`）：兩個以上對齊彼此的外框；只選一個時左右上下對齊 `AREA`、置中對齊整頁；等距要三個以上。
  - 「轉成點陣」：物件蓋進 `pg.dots` 後刪掉物件。
- 橡皮擦擦到物件時，那個物件先 `flattenObjs` 轉成點陣再擦（使用者試用後要求；原本只擦底圖），狀態列提示。框選擦清底圖，並刪掉整個在框內的物件。
- 填色：物件當牆（`objMaskOf`），紋理也不貼著物件。填色結果在底圖，不會跟著物件搬（第二階段改成矩形、橢圓的屬性）。
- 標籤自動排位、重新產生圖形：物件算線；重新產生時物件跟著圖的位置、比例一起搬。「取代目前這頁的圖」會清掉物件。

## 編輯檔（.tactile）

- JSON：`{ format: 'vi-tools-tactile', version: 1, paper: { w, h }, pages: [{ title, titleBrl, dots, fillMask, objs, labels, fills }] }`。
- `dots`、`fillMask`：`{ enc: 'gzip'|'raw', data: base64 }`，有 `CompressionStream` 就 gzip。一頁 12×11 吋通常不到 1 KB 到十幾 KB。
- 標籤存 `text`、`brl`、`manual`（手動改過的點字開回來不會被重新轉換蓋掉）、位置。
- 不存原始 PDF／圖片：開回來 `src: null`，不能重新產生圖形或描圖。
- 開啟時插在目前這頁後面（同空白頁）；還沒有頁面時紙張改成檔案的尺寸，有頁面時用 `resizeDots` 依目前紙張裁切或補白（物件不裁，超出紙張的點不會匯出）。第一次開才帶入檔名、清掉未儲存的標記。
- 一開始就有一張空白頁；只有一張完全沒動過的頁面時（`onlyEmptyPage`），開啟 .prn／.tactile、加入框選的圖會取代它，否則照原本插入或加在後面。匯入的 PRN 頁面標 `fromPrn`，清單沒有標題時顯示「（匯入的 PRN）」，其他顯示「（無標題）」。
- `dirty`：`pushUndo`、標題、標籤文字改了就標記；匯出 PRN 時還沒存編輯檔，標頭顯示提醒。

## 第二階段（2026-10-25）

- 點選的控制點（`itemHandles`）：只選一條直線、箭頭時是兩個端點（`drag.endpt`，Shift 鎖角度）；其他是合起來外框的四個角（`drag.iresize`，`scaleItems` 依拖曳開始時的樣子縮放，對角固定、Shift 維持比例、拖過固定角會翻過去）。只有標籤時沒有控制點。
- 選取工具選到圖形時，工具列顯示 `#optStroke`、`#optDash`、`#fillLevel`（多一個「不填色」），值取第一個圖形（`syncSelOpts`），改了就套用到選到的圖形（`editSelObjs`）。
- 矩形、橢圓的 `fill`（同填色種類：3、7、dots、diag、grid）：`objInside` 判斷裡面，`objFillCells` 算出填色的點（紋理不貼外框，快取 `_fk`、`_fill`）。`withObjs` 只填在底圖空白的地方，`fm` 記下位置讓 `compose` 在標籤周圍清掉。填色工具點在圖形裡面就設定 `fill`，不做 flood fill；點選時點在有填色的圖形裡面也選得到；`flattenObjs` 連填色一起轉成點陣。
- 修正：框選範圍拖角縮放時，`float.objs` 沒有跟著更新（第一階段漏掉）。
- 自動備份（`AUTO_KEY = 'tactile-autosave'`，localStorage）：`markDirty` 後 1.5 秒存 `buildData()`；儲存編輯檔後清掉。打開時有備份就顯示 `#restoreBar`，恢復用 `loadTactile`（同開啟編輯檔，會取代沒動過的空白頁）；還沒決定前不覆蓋舊備份。頁面排序、刪除、匯入 PRN、加入框選的圖也會標記修改。

## 編輯檔帶原圖、vi-tools 辨識套件的附圖（2026-11-07，分支 `tactile-figures`）

- 頁面可以有 `src: { image: 'data:image/png;base64,…', labels: [{ text, cx, cy }], opts, fig }`（座標是這張圖的像素）。舊版開到這種檔案會忽略 `src`，照樣能用。
- 開啟時：帶 `src.image` 的頁面合成一個 `doc`（`kind: 'img'`，`doc.labels[頁]` 是圖片帶的字），`pg.src` 是整張圖；有 `dots`＋`fig` 就直接用（能描圖、重新產生圖形），沒有 `dots` 就 `generate(pg)` 轉成點陣、標籤用 `extractLabels`（圖片來源改成讀 `doc.labels`）自動排位。左邊還沒開檔時直接顯示這些原圖。
- `paper` 可以省略（用目前紙張）；`titleBrl`、標籤的 `brl` 沒給就在這裡轉。
- 儲存：來源是圖片的頁面（`packSrc`）存框選範圍的 PNG、圖片帶的字、`opts`、`fig`，所以截圖、圖檔做的觸圖開回來也能描圖；PDF 來源 11-08 起也存（見下節）。
- vi-tools 辨識套件（E:\Project\haodian-omr）的試卷版面調整畫面「附圖→觸圖（.tactile）」輸出這種檔：只有 `pages[].title` 與 `pages[].src.{image, labels}`，標題「第N題」，標籤是圖裡的字（文字層或 OCR）。

## 開中繼檔（2026-11-08）

- 「開啟檔案」收 `.html`／`.vtdoc.html`（`openVtdoc`）：`main figure.vt-fig[data-tactile="1"]`（不在 `template`、`section[data-drop]` 裡）一張一頁，轉成跟辨識套件「附圖→觸圖」一樣的 `{format:"vi-tools-tactile", pages:[{title, src:{image, labels:[{text,cx,cy}]}}]}` 交給 `loadTactile`；標題「第N題」（`section.vt-q` 的 `data-num`）＋「選項」（`data-role="options"`）＋圖說，重複的加「圖2」。標籤座標是圖片像素（`ul.vt-labels li` 的 `data-x`、`data-y`）。
- 檢查：版面整理讀地理卷 PDF 文字層做出的中繼檔（7 張附圖）→ 觸圖製作 7 頁。
- **左邊顯示原卷**（使用者 11-08 同意）：`vtdocSource` 讀 `#vtdoc-source`（PDF，`meta.source.page_map` 對頁）或 `script.vtdoc-page`（每頁的圖）建 `doc`；附圖有 `data-box` 就換成來源座標（PDF pt／圖片像素），頁面寫成 `src.at = { page, rect, labels }`、`loadTactile` 收 `data.srcDoc`，`pg.src = { doc, page, rect, labels }`，左邊換成原卷並跳到第一張附圖那頁。沒有原卷或沒有 `data-box` 的照舊用裁好的圖（`src.image`）。
- 標籤：`pg.src.labels`（中繼檔的，`li` 的像素座標依附圖大小換到原卷上）有就直接用；重框後的新 `src` 沒有 `labels`，PDF 讀文字層，再補 `doc.labels[頁]`（中繼檔記在這一頁的）裡框內、附近 12pt 沒有文字層標籤的。
- 儲存 PDF 來源：`packSrc` 把框起來的那一塊畫成圖（長邊 ≤ 1400 像素、最多 3 倍；「隱藏文字」勾著就不畫字），PNG 超過約 600 KB 改 JPEG 0.92；標籤座標乘 k、`fig.dpp` 除以 k，開回來重新產生圖形位置不變。自動備份放不下（localStorage）就不帶 PDF 裁圖再存一次。
- 檢查：地理卷中繼檔 → 左邊原卷 2 頁（縮圖標 6、1），7 頁；存 .tactile 1.5 MB → 重開 7 頁、可描圖、可重新產生；辨識套件 `/api/doc` 的中繼檔 2 張附圖標籤 8、7 個帶進來。

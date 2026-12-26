# 觸圖製作的標籤、標題點字

2026-12-26 起，標籤、標題和各模組的名稱、單位不再用 `prn-core.js` 的簡單轉換，改在背景用「文字轉點字」和「數學點字」的轉換（使用者定：t2b 勾 Nemeth 數學、選電腦八點）。

## 怎麼分
| 內容 | 用什麼 |
|---|---|
| 一般文字（國字、英數、符號、單位） | `braille-translate.htm` 的 `vitoolsLabel.convert(text, { title, first })` |
| `$…$`、`\(…\)`、`½` 這類分數字元 | 數學點字頁的 `latexToNemethAsc`（`math-editor.js` 的 `converter()`） |
| 刻度、坐標、模組裡的分數 | 照舊用 `numline-gen.js`、`coord-gen.js` |

- `label-braille.js`（`window.vitoolsLabelBraille`）：在隱藏的 iframe 載入 t2b（`load()`，開頁就載入）和 nc（`loadMath()`，用到才載入）；`convert()` 同步，還沒載入好回傳 `null`。
- t2b 那邊的 `vitoolsLabel` 不看那頁的設定，也不改老師的存檔；`_labelMode` 時不把 `~ @ ^ _ { } |` 當成手打的 ASCII 點字（`10~20`）。多音字補充規則照共用的設定。

## 跟 t2b 直接轉不同的地方
- 字母（含希臘字母）後面的數字當下標：`M₁`、`M1` → ⠠⠍⠂。
- 開頭、空方後的數字有數字記號，前面有負號也一樣：`-3` → ⠤⠼⠒。坐標、列舉的逗號後面不加。
- 希臘大寫加 ⠠：`Ω` → ⠨⠠⠺；`Δ` 後面接三個以上的大寫字母當三角形。
- 全形英數、羅馬數字先換成半形。
- 只留六點（觸圖印六點），頭尾的空方去掉。
- 標題不勾 Nemeth，數字是上位（`第1題` → ⠼⠁），句點用 ⠲。

## 觸圖頁（tactile.html）
- 沒載入好時先用 `prn-core.js` 的 `toBraille`，記在 `drafts`，載入好了 `redoDrafts()` 重轉；手改過的點字、編輯檔裡原本的點字不動，改了文字才重轉。
- 模組產生時就排好位置，所以送出前會等載入好（`MOD_FORMS` 的 submit 攔截）。
- 查不到點字的字：標題在 `#titleWarn`、標籤在 `#labelWarn`；模組產生後接在狀態列後面（`modMiss`）。
- 載入失敗（例如直接開檔案）退回簡單轉換，並顯示提示。
- 已知限制：`$…$` 裡打錯的指令（`\foo`）會照字母點出來，不會提示；大括號沒配對會提示。

## 檢查
用網址開 `reg-label.html`（要經過伺服器，不能直接開檔案）。改了 t2b 或 nc 的轉換也要開來看。

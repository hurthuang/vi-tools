// ════════════════════════════════════════════════════════════
//  shared.js — bt / b2t / p2a / nc 共用模組
//  包含：cleanExamText、loadScript、handleOpenFile、
//        格式調整 Modal（CSS + HTML 動態注入）、六點輸入浮動面板
// ════════════════════════════════════════════════════════════
'use strict';

// ════════════════════════════════════════════════════════════
//  非標準空白（2026-10-19）
//  從 Word、PDF、網頁複製的文字常帶全形空白、各種寬度的空格、零寬字元、軟連字號。
//  沒處理會原樣留在點字輸出，存檔後一個字變成 2–3 個位元組，點字印表機印成好幾方非預期的點字
// ════════════════════════════════════════════════════════════
// 有寬度的空白：當空格（Tab、不斷行空格 U+00A0、全形空白、en／em／細空格等、窄不斷行空格、數學空格、歐甘空格）
const WIDE_SPACE_RE = /[\t\u00A0\u3000\u2000-\u200A\u202F\u205F\u1680]/;
// 看不見的字元：刪除（零寬空格與連接符、字詞連接符、BOM、軟連字號、換行以外的控制字元）
const ZERO_WIDTH_RE = /[\u200B-\u200D\u2060\uFEFF\u00AD\u0000-\u0008\u000B-\u001F\u007F]/;
// 行分隔、段落分隔：換行
const LINE_SEP_RE = /[\u2028\u2029]/g;
// 給不需要逐字對應原文位置的頁面用；文字轉點字在分詞時處理，原文位置才對得上
function normalizeSpaces(text) {
    return text.replace(LINE_SEP_RE, '\n')
        .replace(new RegExp(ZERO_WIDTH_RE.source, 'g'), '')
        .replace(new RegExp(WIDE_SPACE_RE.source, 'g'), ' ');
}

// ════════════════════════════════════════════════════════════
//  loadScript（lazy CDN 載入）
// ════════════════════════════════════════════════════════════
/**
 * PDF 裡符號字型的字（pdf.js 抽出來是私用區 U+F020–U+F0FF）換回一般字元。
 * 目前只有 Wingdings 2 的圈號：Word 插入的 ①②③④ 常用這個字型（115 學年音樂班術科試題的選項就是），
 * U+F075–U+F078 對照解答確認是 ①–④，U+F079–U+F07E 照同一個順序當作 ⑤–⑩。
 * 用法：const content = await page.getTextContent(); await vitoolsFixPdfSymbols(page, content);
 */
const PDF_SYMBOL_MAPS = [
    { font: /wingdings\s*-?2/i, map: { 0x75: '①', 0x76: '②', 0x77: '③', 0x78: '④', 0x79: '⑤', 0x7a: '⑥', 0x7b: '⑦', 0x7c: '⑧', 0x7d: '⑨', 0x7e: '⑩' } },
    // Finale 的樂譜字型（Petrucci、Maestro）：試題的速度「♩=84」。q 有實例驗證（114 南區樂理試題），e 照字型的慣例
    { font: /petrucci|maestro/i, map: { 0x71: '♩', 0x65: '♪' } },
];
async function vitoolsFixPdfSymbols(page, content) {
    const PUA = /[\uF020-\uF0FF]/;
    if (!content || !content.items.some(it => it.str && PUA.test(it.str))) return content;
    try { await page.getOperatorList(); } catch (e) { return content; } // 字型載入後才查得到名稱
    for (const it of content.items) {
        if (!it.str || !PUA.test(it.str)) continue;
        let name = '';
        try { name = (page.commonObjs.get(it.fontName) || {}).name || ''; } catch (e) { continue; }
        const m = PDF_SYMBOL_MAPS.find(x => x.font.test(name));
        if (!m) continue;
        it.str = it.str.replace(/[\uF020-\uF0FF]/g, ch => m.map[ch.charCodeAt(0) & 0xff] || (ch.charCodeAt(0) === 0xf020 ? ' ' : ch));
    }
    return content;
}
window.vitoolsFixPdfSymbols = vitoolsFixPdfSymbols;

function loadScript(src) {
    return new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = () => reject(new Error('無法載入：' + src));
        document.head.appendChild(s);
    });
}

// ════════════════════════════════════════════════════════════
//  cleanExamText — 共用核心（opts 參數化）
// ════════════════════════════════════════════════════════════
// 選項標記：(A)～(D)、圈號 ①～⑳（國小考卷常用）
const OPT_START_RE = /^(\([A-D]\)|[①-⑳])/;
// 選項的種類與序號，用來判斷下一行是不是同一組的下一個選項
function optKey(line) {
    const m = OPT_START_RE.exec(line.trim());
    if (!m) return null;
    return m[1].length === 1 ? { type: 'circle', n: m[1].charCodeAt(0) - 0x2460 }
                             : { type: 'letter', n: m[1].charCodeAt(1) - 65 };
}
// 行首的選項標籤（(A)、①）、小題號 (1) 和內容之間補一個空格
function spaceAfterOpt(text) {
    return text.replace(/^(\([A-D]\)|[①-⑳]|\(\d{1,2}\))(?=\S)/gm, '$1 ');
}

function cleanExamText(text, opts) {
    opts = Object.assign({
        cjkSpace:       true,
        rmAns:          true,
        optNewline:     true,
        sectionNewline: true,
        fixHyphen:      true,
        paraIndent:     true,    // 段首縮排統一成兩個全形空白（點字段首空兩方）
        rmSeparator:    true,    // 移除 ----- 分隔線
        rmPageNum:      true,    // 移除只有頁碼的行
        rmNotice:       true,    // 移除「(請接續下一張試題)」這類提示
        rmHeader:       false,   // 移除抬頭（學校考試名稱、班級座號姓名欄）
    }, opts);

    text = fixWordPlainText(text.replace(/\r\n?/g, '\n'));

    // ── 0a. 帶空格的選項括號正規化 ──
    text = text.replace(/[（(]\s*[Ａ]\s*[）)]/g,'(A)').replace(/[（(]\s*[Ｂ]\s*[）)]/g,'(B)')
               .replace(/[（(]\s*[Ｃ]\s*[）)]/g,'(C)').replace(/[（(]\s*[Ｄ]\s*[）)]/g,'(D)');
    text = text.replace(/[（(]\s*A\s*[）)]/g,'(A)').replace(/[（(]\s*B\s*[）)]/g,'(B)')
               .replace(/[（(]\s*C\s*[）)]/g,'(C)').replace(/[（(]\s*D\s*[）)]/g,'(D)');
    // 小題號 (１)、( ２) → (1)、(2)
    text = text.replace(/[（(][ 　]*([0-9０-９]{1,2})[ 　]*[）)]/g,
        (_, n) => '(' + n.replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)) + ')');

    // ── 0b. 連字號斷字修復 ──
    if (opts.fixHyphen) {
        text = text.replace(/([a-zA-Z])-\n([a-z])/g, '$1$2');
    }

    // ── 1. Markdown 殘留清除 ──
    text = text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*\*/g, '');
    text = text.replace(/^\|[\s\-|:]+\|$/gm, '');
    text = text.replace(/^\|(.+)\|$/gm, (_, inner) =>
        inner.split('|').map(s => s.trim()).filter(Boolean).join('\t')
    );

    // ── 2. 作答括號與填空 ──
    // 題號前後、行首的是作答括號：清除，或統一成「1. ( ) 題目」（題號在前，學生好找）；
    // 句子中間的是填空（「我會（　　）」「請在（　）中打√」），一律統一成 ( )
    {
        const BLANK = '[（(][ \\t　]*[）)]';
        const QNUM  = '(\\d{1,3}[ 　]*[\\.。、．]|\\(\\d{1,2}\\))';
        const ans   = opts.rmAns ? '' : '( ) ';
        text = text.replace(new RegExp(`(^|[ \\t　])${BLANK}[ \\t　]*${QNUM}[ \\t　]*`, 'gm'), (_, pre, q) => `${pre}${q} ${ans}`);
        text = text.replace(new RegExp(`(^|[ \\t　])${QNUM}[ \\t　]*${BLANK}[ \\t　]*`, 'gm'), (_, pre, q) => `${pre}${q} ${ans}`);
        text = text.replace(new RegExp(`^[ \\t　]*${BLANK}[ \\t　]*`, 'gm'), ans);
        text = text.replace(new RegExp(BLANK, 'g'), '( )');
    }

    // ── 2b. 孤立題號與後續文字合併 ──
    {
        const LONE_QNUM = /^\d{1,3}\s*[\.。、]\s*$/;
        const isOptLine  = l => OPT_START_RE.test(l.trim());
        const isSectLine = l => /^[一二三四五六七八九十][、．]/.test(l.trim()) ||
                                /^[★※【第]/.test(l.trim());
        const lines2b = text.split('\n');
        const out2b = [];
        let i = 0;
        while (i < lines2b.length) {
            const cur = lines2b[i].trim();
            if (LONE_QNUM.test(cur)) {
                let j = i + 1;
                while (j < lines2b.length && lines2b[j].trim() === '') j++;
                const next = j < lines2b.length ? lines2b[j].trim() : '';
                if (next && !isOptLine(next) && !isSectLine(next) && !LONE_QNUM.test(next)) {
                    out2b.push(cur + ' ' + next);
                    i = j + 1;
                    continue;
                }
            }
            out2b.push(lines2b[i]);
            i++;
        }
        text = out2b.join('\n');
    }

    // ── 3. 前插換行 ──
    if (opts.sectionNewline) {
        text = text.replace(/([^\n])([一二三四五六七八九十][、．])/g, '$1\n\n$2');
        text = text.replace(/([^\n\d])(\d{1,3}\s*[\.。、]\s*)(?=[^\d])/g, '$1\n$2');
        text = text.replace(/([^\n])(\([A-D]\))/g, '$1\n$2');
        // 圈號前換行；「①和③」「①～④」這類題幹裡提到選項的不拆
        text = text.replace(/([^\n～~、和或至到])([①-⑳])(?![～~、和或至到])/g, '$1\n$2');
    }

    // ── 3b. 段首縮排（閱讀測驗的段落）：行首有全形空白或兩個以上空白、夠長的內文，先做記號，最後換成兩個全形空白 ──
    const PARA = '\u0003';
    if (opts.paraIndent) {
        text = text.split('\n').map(l => {
            const m = /^(?:[ \t]*　[ \t　]*|[ \t]{2,})(\S.*)$/.exec(l);
            if (!m || m[1].trim().length < 20) return l;
            const t = m[1];
            if (OPT_START_RE.test(t) || /^\d{1,3}\s*[\.。、]|^\(\d{1,2}\)|^[一二三四五六七八九十][、．]|^[★※【第]/.test(t)) return l;
            return PARA + t;
        }).join('\n');
    }

    // ── 4. Tab、全形空格；行首尾去空白；行內多空格合一 ──
    text = text.replace(/\t/g, ' ').replace(/　/g, ' ');
    text = text.split('\n').map(l => l.trim().replace(/ {2,}/g, ' ')).join('\n');

    // ── 4b. 題號後補空格 ──
    text = text.replace(/^(\d{1,3}\s*[\.。、])(?=\S)/gm, '$1 ');

    // ── 4c. 選項標籤、小題號後補空格 ──
    text = spaceAfterOpt(text);

    // ── 4d. 雜項：分隔線、頁碼、「(請接續下一張試題)」、抬頭 ──
    {
        const SEP_CH = '\\-－—─━_＿=＝*＊~～';
        const isSep = l => new RegExp(`^[${SEP_CH} ]*$`).test(l) && new RegExp(`[${SEP_CH}]{3}`).test(l);
        // 「===== 請繼續作答公民科 =====」「----- 第 2 頁 -----」這種前後夾分隔符號的，先拿掉符號再判斷
        const core = l => l.replace(new RegExp(`^[${SEP_CH} ]{2,}|[${SEP_CH} ]{2,}$`, 'g'), '');
        const isPageNum = l => /^(?:[-－—]\s*)?\d{1,3}(?:\s*[-－—])?$|^\d{1,3}\s*\/\s*\d{1,3}$|^第\s*\d{1,3}\s*頁(?:\s*[,，/]?\s*共\s*\d{1,3}\s*頁)?$/.test(core(l));
        const NOTICE = '請接續|請繼續|請翻|翻面|背面|下一[頁張]|作答結束|試題結束|全卷完|本卷結束';
        const isNotice = l => new RegExp(`^[(（][^()（）]{0,30}(?:${NOTICE})[^()（）]{0,30}[)）]$|^(?:${NOTICE})[^。]{0,15}[。！!]?$`).test(core(l));
        const isHeader = l => l.length < 100 && !/[一二三四五六七八九十][、．]/.test(l) &&
            ((/學年度/.test(l) && /評量|考|測驗/.test(l)) || /座號|家長簽章/.test(l) || (/姓\s*名/.test(l) && /班|分數/.test(l)) ||
             // 表格抬頭拆成一格一行：「年級」「三年班」「姓名」「分數」
             (l.length <= 12 && /[年級班號名分章]/.test(l) &&
              !l.replace(/家長簽章|簽章|座號|姓\s*名|分數|得分|班級|年級|[年級班號]|[一二三四五六七八九十\d ]/g, '')));
        text = text.split('\n').filter(l => !(
            (opts.rmSeparator && isSep(l)) || (opts.rmPageNum && isPageNum(l)) ||
            (opts.rmNotice && isNotice(l)) || (opts.rmHeader && isHeader(l)))).join('\n');
    }

    // ── 5. 全形括號 → 半形 ──
    text = text.replace(/（/g, '(').replace(/）/g, ')');

    // ── 6. 數字與中文間加空格 ──
    if (opts.cjkSpace) {
        const PUNCT = '，。、！？；：「」『』（）【】〔〕〈〉《》…—–·・';
        const excl6 = `\\s\\d\\(\\)\\{\\}\\[\\]\\.,:;\\-\\+\\*\\/\\\\<>!?='"$&%#@\`^~｜|a-zA-Z${PUNCT}`;
        const re6a = new RegExp(`(\\d)([^${excl6}])`, 'g');
        const re6b = new RegExp(`([^${excl6}])(\\d)`, 'g');
        text = text.replace(re6a, '$1 $2');
        text = text.replace(re6b, '$1 $2');
    }

    // ── 7. 中英文之間加空格 ──
    if (opts.cjkSpace) {
        const HANZ_RE  = /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/;
        const ALNUM_RE = /[a-zA-Z0-9]/;
        let r = '';
        for (let i = 0; i < text.length; i++) {
            const ch = text[i], prev = text[i-1] || '';
            if (prev && prev !== '\n' && ch !== '\n' &&
                ((HANZ_RE.test(prev) && ALNUM_RE.test(ch)) ||
                 (ALNUM_RE.test(prev) && HANZ_RE.test(ch)))) r += ' ';
            r += ch;
        }
        text = r;
    }

    // ── 7b. 中文字之間去除多餘空格 ──
    {
        let prev7b;
        do {
            prev7b = text;
            text = text.replace(/([\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F]) ([\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F])/g, '$1$2');
        } while (text !== prev7b);
    }

    // ── 8. 逐行整理（選項版面）──
    const isOpt        = l => OPT_START_RE.test(l);
    const isBlank      = l => l.trim() === '';
    const isSectionOrQ = l =>
        /^[一二三四五六七八九十][、．]/.test(l) ||
        /^[★※【第]/.test(l) ||
        /^\d{1,3}\s*[\.。、]/.test(l);

    const isStem = (line, nextLine) => {
        const t = line.trim();
        if (isSectionOrQ(t)) return true;
        if (/[。？！!?：:]\s*$/.test(t)) return true;
        if (t.length >= 15) return true;
        if (nextLine && isOpt(nextLine.trim()) && optKey(nextLine).n === 0) return true;
        if (nextLine && isSectionOrQ(nextLine.trim())) return true;
        return false;
    };

    const clean = text.split('\n').filter(l => !isBlank(l));
    const merged = [];
    for (let i = 0; i < clean.length; i++) {
        const line = clean[i];
        const nextLine = clean[i + 1] || '';
        const prevMerged = merged[merged.length - 1] || '';
        if (!isOpt(line) && !isSectionOrQ(line) &&
            merged.length > 0 && isOpt(prevMerged) &&
            !isStem(line, nextLine)) {
            merged[merged.length - 1] += ' ' + line;
        } else {
            merged.push(line);
        }
    }

    const split = [];
    for (const line of merged) {
        if (isOpt(line) && /\([B-D]\)/.test(line)) {
            line.split(/(?=\([A-D]\))/).map(s=>s.trim()).filter(Boolean).forEach(o=>split.push(o));
        } else if (!isOpt(line) && /\(A\)/.test(line)) {
            const aIdx = line.indexOf('(A)');
            const qPart = line.slice(0, aIdx).trim();
            const optPart = line.slice(aIdx);
            if (qPart) split.push(qPart);
            optPart.split(/(?=\([A-D]\))/).map(s=>s.trim()).filter(Boolean).forEach(o=>split.push(o));
        } else if (!isOpt(line) && /\([B-D]\)/.test(line) && !isSectionOrQ(line)) {
            const firstB = line.search(/\([B-D]\)/);
            const aPart = line.slice(0, firstB).trim();
            const rest = line.slice(firstB);
            if (aPart) split.push('(A) ' + aPart);
            rest.split(/(?=\([A-D]\))/).map(s=>s.trim()).filter(Boolean).forEach(o=>split.push(o));
        } else {
            split.push(line);
        }
    }

    if (!opts.optNewline) {
        const noSplitOut = [];
        let i = 0;
        while (i < split.length) {
            const line = split[i];
            if (isOpt(line)) {
                let optGroup = line;
                while (i+1 < split.length && isOpt(split[i+1])) {
                    i++; optGroup += '　' + split[i];
                }
                noSplitOut.push(optGroup);
            } else {
                noSplitOut.push(line);
            }
            i++;
        }
        return finish(noSplitOut);
    }

    const out = [];
    for (let i = 0; i < split.length; i++) {
        const line = split[i];
        out.push(line);
        if (isOpt(line)) {
            const key = optKey(line);
            const next = split[i+1] && optKey(split[i+1]);
            if (!next || next.type !== key.type || next.n !== key.n + 1) out.push('');
        }
    }

    return finish(out);

    // 選項拆行後也補空格；段首記號換成兩個全形空白（點字段首空兩方）
    function finish(lines) {
        return spaceAfterOpt(lines.join('\n')).replace(/\n{3,}/g, '\n\n').trim()
            .replace(new RegExp(PARA + ' ?', 'g'), '　　');
    }
}

// ════════════════════════════════════════════════════════════
//  Word 考卷文字（2026-10-26）
//  國小考卷常整份加注音：docx 的注音標示（w:ruby）、舊式注音欄位（EQ \o(\s\up(注音),字)），
//  選項 ① 常是圈號欄位（EQ \o\ac(○,1)），題號常是自動編號
// ════════════════════════════════════════════════════════════
const BOPOMOFO_SYL = '˙?[ㄅ-ㄯㆠ-ㆿ]{1,4}[ˊˇˋ˙]?';
// 從 Word 複製或另存純文字：注音標示變成「在(ㄗㄞˋ)同(ㄊㄨㄥˊ)」，圈號欄位變成「○1」
const PASTED_RUBY_RE = new RegExp(`([\\u3400-\\u9FFF\\uF900-\\uFAFF])[（(](?:${BOPOMOFO_SYL})+[）)]`, 'g');
function fixWordPlainText(text) {
    text = text.replace(/[○◯](1\d|20|[1-9])(?!\d)/g, (_, n) => String.fromCharCode(0x245F + +n));
    // 出現 5 次以上才當成整份加注音；零星的「字(注音)」可能是考題本身（例：寫出國字）
    const m = text.match(PASTED_RUBY_RE);
    if (m && m.length >= 5) text = text.replace(PASTED_RUBY_RE, '$1');
    return text;
}

// EQ 欄位碼 → 文字：\o 疊字（注音取國字、○ 疊數字取圈號）、\s 上下標、\f 分數、\r 根號，其餘取內容
//   wordEqMath（docxXmlToText 的 { math: true }，版面整理用）寫成 LaTeX \( \)：\f 分數、\r 根號、
//   \x\to 與 \o(¯,AB) 上橫線（線段）、\o(︵,AB) 弧、\o(　,X) 只取 X、\b\lc\{(\a\al(…)) 聯立方程式、
//   \s\up／\s\do 與欄位裡用 Word 上標／下標排的字（4x²）
let wordEqMath = false;
let wordOle = null;   // MathType 物件 r:id → LaTeX（docxXmlToText 的 { ole }，vtdoc-build.js 用 mathtype.js 先轉好）
const EQ_UP = '\u0001', EQ_UP_END = '\u0002', EQ_DN = '\u0005', EQ_DN_END = '\u0006';   // \s\up／\s\do 內容的記號（\o 裡的 \s\up 是注音，丟掉）
const EQ_RUP = '\u000e', EQ_RDN = '\u000f', EQ_R_END = '\u0007';                     // 欄位碼裡用 Word 上標／下標排的字（\o 不丟）
const EQ_ROW = '\u0010', EQ_COL = '\u0011', EQ_ARR_END = '\u0012';                     // \a 的列（\b 收成 cases）
const EQ_BAR = /^[¯‾￣＿_－―─]+$/, EQ_ARC = /^[︵⌒⁀]+$/, EQ_ARROW = /^[－\-−―─]*[→⇀]$/, EQ_BLANK = /^[\s\u3000]*$/;
// \o 裡用 \s\up 把 ︵、¯、－→ 往上移疊在字母上（弧、線段、射線）：整個參數只是這種符號時取出來，不當注音丟掉（同 nemethWord eqfield.py）
function eqLifted(a) {
    const m = new RegExp('^\\s*' + EQ_UP + '([^' + EQ_UP_END + ']*)' + EQ_UP_END + '\\s*$').exec(a);
    if (m) { const t = m[1].trim(); if (EQ_BAR.test(t) || EQ_ARC.test(t) || EQ_ARROW.test(t)) return t; }
    return a;
}
function evalWordEq(instr) {
    let tex = false;
    const s = instr.replace(/^\s*eq\b/i, '').replace(/\\\*\s*("[^"]*"|\S+)/g, '');
    let i = 0;
    function seq(stops) {
        let out = '';
        while (i < s.length) {
            const c = s[i];
            if (stops.includes(c)) break;
            if (c === '\\') {
                if (/[a-zA-Z]/.test(s[i + 1] || '')) { out += cmd(); continue; }
                out += s[i + 1] || ''; i += 2; continue;   // \, \( \) 等跳脫字元
            }
            if (c === '(') { i++; out += '(' + seq(')') + ')'; i++; continue; }
            if (c === '\u0003') { const e = s.indexOf('\u0004', i); out += s.slice(i, e < 0 ? s.length : e + 1); i = e < 0 ? s.length : e + 1; continue; }
            out += c; i++;
        }
        return out;
    }
    const noScript = a => a.replace(new RegExp(EQ_UP + '[^' + EQ_UP_END + ']*' + EQ_UP_END, 'g'), '');   // 原本的做法：只丟 \s\up（注音）
    function cmd() {
        const name = /^\\([a-zA-Z]+)/.exec(s.slice(i));
        i += name[0].length;
        const opts = [], brk = {}, num = {};
        let om;
        while ((om = /^\s*\\([a-zA-Z]+)\s*(-?\d+)?/.exec(s.slice(i)))) {
            const o = om[1].toLowerCase();
            opts.push(o); if (om[2]) num[o] = +om[2]; i += om[0].length;
            if (wordEqMath && /^[lrb]c$/.test(o)) {   // \lc\{ 括號字元（可能有反斜線；其他工具照舊）
                if (s[i] === '\\' && s[i + 1] && !/[a-zA-Z]/.test(s[i + 1])) { brk[o] = s[i + 1]; i += 2; }
                else if (s[i] && !/[\s(\\]/.test(s[i])) { brk[o] = s[i]; i++; }
            }
        }
        while (s[i] === ' ') i++;
        const args = [];
        if (s[i] === '(') {
            i++;
            for (;;) {
                args.push(seq(',)'));
                if (s[i] === ',') { i++; continue; }
                i++; break;
            }
        }
        switch (name[1].toLowerCase()) {
            case 'o': {
                if (wordEqMath) args.forEach((x, k) => { args[k] = eqLifted(x); });
                const plain = args.map(a => noScript(a).trim()).filter(Boolean);
                const shape = plain.findIndex(a => /^[○◯]$/.test(a));
                const num = plain.length === 2 && shape >= 0 ? +plain[1 - shape] : 0;
                if (num >= 1 && num <= 20 && /^\d+$/.test(plain[1 - shape])) return String.fromCharCode(0x245F + num);
                if (wordEqMath) {
                    const all = args.map(a => noScript(a));
                    const keep = all.filter(a => !EQ_BLANK.test(a));
                    if (keep.length === 1 && all.length >= 2) return keep[0].trim();   // \o\ac(　,\F(1,2))：空白疊字只是外框
                    if (plain.length === 2) {
                        const k = plain.findIndex(a => EQ_BAR.test(a) || EQ_ARC.test(a) || EQ_ARROW.test(a));
                        const body = k >= 0 ? plain[1 - k].replace(new RegExp('[' + EQ_DN + EQ_DN_END + ']', 'g'), '') : '';
                        if (k >= 0 && body && /^[A-Za-z0-9′'\s\u0003\u0004\u000e\u000f\u0007\\{}^_]+$/.test(body) && /[A-Za-z0-9]/.test(body)) {
                            tex = true;
                            const b = unmark(body).replace(/\s+/g, '').replace(/′/g, "'");
                            return (EQ_BAR.test(plain[k]) ? '\\overline{' : EQ_ARROW.test(plain[k]) ? '\\overrightarrow{' : '\\overset{\\frown}{') + b + '}';
                        }
                    }
                }
                return plain.join('');
            }
            case 's':
                if (opts.includes('up')) return EQ_UP + args.join('') + EQ_UP_END;
                if (opts.includes('do') && wordEqMath) return EQ_DN + args.join('') + EQ_DN_END;
                return args.join('');
            case 'f':
                if (wordEqMath && args.length === 2) { tex = true; return '\\frac{' + unmark(args[0]) + '}{' + unmark(args[1]) + '}'; }
                return args.length === 2 ? args[0] + '/' + args[1] : args.join('');
            case 'x':   // 框線：\to 上橫線＝線段 AB
                if (wordEqMath && opts.includes('to') && opts.length === 1) { tex = true; return '\\overline{' + unmark(args.join('')) + '}'; }
                return args.join('');
            case 'r':
                if (wordEqMath && args.length && args.length <= 2) {
                    tex = true;
                    const rad = unmark(args[args.length - 1]), deg = args.length === 2 ? unmark(args[0]).trim() : '';
                    return (deg ? '\\sqrt[' + deg + ']{' : '\\sqrt{') + rad + '}';
                }
                return args.length === 2 ? args[0] + '√' + args[1] : '√' + args.join('');
            case 'a':   // 陣列：一列一個參數（\co2 兩欄）；外面有 \b 時收成 cases，沒有就是 matrix
                if (wordEqMath && args.length >= 2) {
                    const cols = Math.max(1, num.co || 1);
                    const rows = [];
                    for (let k = 0; k < args.length; k += cols) rows.push(args.slice(k, k + cols).map(a => a.trim()).join(EQ_COL));
                    return EQ_ROW + rows.join(EQ_ROW) + EQ_ARR_END;
                }
                return args.join(wordEqMath ? '，' : '');
            case 'b': {
                if (!wordEqMath) return args.join('');
                const inner = args.join(',');
                const L = brk.bc || brk.lc || (opts.some(o => /^[lrb]c$/.test(o)) ? '' : '('), R0 = brk.bc ? ({ '(': ')', '[': ']', '{': '}', '<': '>', '|': '|' }[brk.bc] || brk.bc) : brk.rc || (opts.some(o => /^[lrb]c$/.test(o)) ? '' : ')');
                const arr = new RegExp('^\\s*' + EQ_ROW + '([\\s\\S]*)' + EQ_ARR_END + '\\s*$').exec(inner);
                if (arr) {
                    tex = true;
                    const rows = arr[1].split(EQ_ROW).map(r => r.split(EQ_COL).map(unmark).join(' & '));
                    if (/[{｛]/.test(L) && !R0) return '\\begin{cases}' + rows.join('\\\\') + '\\end{cases}';
                    return delim(L, 'left') + '\\begin{matrix}' + rows.join('\\\\') + '\\end{matrix}' + delim(R0, 'right');
                }
                return L + inner + R0;
            }
            default:  return args.join('');
        }
    }
    function delim(c, side) {
        const m = { '{': '\\{', '}': '\\}', '｛': '\\{', '｝': '\\}', '(': '(', ')': ')', '[': '[', ']': ']', '|': '|', '<': '\\langle', '>': '\\rangle' };
        return '\\' + side + (c ? m[c] || c : '.');
    }
    let out = seq('');
    const sameRun = new RegExp('([' + EQ_RUP + EQ_RDN + '])([^' + EQ_R_END + ']*)' + EQ_R_END + '\\1');   // 10⁻³ 常分成「－」「3」兩個上標 run：接起來
    while (sameRun.test(out)) out = out.replace(sameRun, '$1$2');
    // 沒被 \o 吃掉的上下標：版面整理寫成 ^{} _{}（空白的只是排版，丟掉）；其他工具照舊只留字
    out = out.replace(new RegExp('([' + EQ_UP + EQ_DN + '])([^' + EQ_UP_END + EQ_DN_END + ']*)[' + EQ_UP_END + EQ_DN_END + ']|([' + EQ_RUP + EQ_RDN + '])([^' + EQ_R_END + ']*)' + EQ_R_END, 'g'), (_, k1, a1, k2, a2) => {
        const k = k1 ? (k1 === EQ_UP ? EQ_UP : EQ_DN) : (k2 === EQ_RUP ? EQ_UP : EQ_DN), a = k1 ? a1 : a2;
        if (!wordEqMath) return a;
        if (EQ_BLANK.test(a)) return '';
        tex = true;
        return (k === EQ_UP ? '^{' : '_{') + unmark(a).trim() + '}';
    });
    out = out.replace(new RegExp(EQ_ROW + '([^' + EQ_ARR_END + ']*)' + EQ_ARR_END, 'g'), (_, body) => {   // 外面沒有 \b 的 \a
        tex = true;
        return '\\begin{matrix}' + body.split(EQ_ROW).map(row => row.split(EQ_COL).map(unmark).join(' & ')).join('\\\\') + '\\end{matrix}';
    }).replace(/[\u0001\u0002\u0005-\u0007\u000e-\u0012]/g, '');
    out = out.trim();
    // 算式裡的全形英數、運算符號換半形（＋ 留著轉不出 Nemeth）；LaTeX 特殊字元 ＃＄％＆＼＾＿｛｜｝～ 不換
    return tex ? '\u0003' + unmark(out).replace(/[\uFF01\uFF02\uFF07-\uFF3B\uFF3D\uFF40-\uFF5A]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)) + '\u0004' : out;
}
function unmark(s) { return s.replace(/[\u0003\u0004]/g, '').trim(); }

// 上下標前面的「底」（同 vtdoc-build.js 讀 PDF 文字層的做法）：右括號連同左括號 (x＋8)、一串數字 10／0.1、一個字母 a；其他 → null
function scriptBase(t) {
    const c = t[t.length - 1];
    const OPEN = { ')': '(', '）': '（', ']': '[' };
    if (OPEN[c]) {
        const isClose = ch => ch === c || (c === ')' && ch === '）') || (c === '）' && ch === ')');
        const isOpen = ch => ch === OPEN[c] || (OPEN[c] === '(' && ch === '（') || (OPEN[c] === '（' && ch === '(');
        let d = 0;
        for (let i = t.length - 1; i >= 0 && t.length - i <= 40; i--) {
            if (isClose(t[i])) d++;
            else if (isOpen(t[i]) && !--d) return t.slice(i);
        }
        return c;
    }
    let m = /[0-9]+(?:\.[0-9]+)?$/.exec(t);
    if (m) {
        if (/\./.test(m[0]) && /(?:^|\n)\s*(?:[(（][\s　]*[)）])?\s*$/.test(t.slice(0, m.index))) return m[0].replace(/^\d+\./, '');   // 題號「9.」
        return m[0];
    }
    m = /(?:^|[^A-Za-z])((?:c|m|k|d)m)$/.exec(t);   // 單位 cm²、km²、mm³
    if (m) return m[1];
    m = /(?:[A-Za-z]|[\u{1D400}-\u{1D7FF}])$/u.exec(t);
    return m ? m[0] : null;
}
const SCRIPT_TEX = { '＋': '+', '－': '-', '−': '-', '（': '(', '）': ')', '＝': '=', '×': '\\times ', '÷': '\\div ', '′': "'" };
function scriptTex(s) {
    return unmark(s).replace(/[\u{1D400}-\u{1D7FF}０-９]/gu, c => c.normalize('NFKC'))
        .replace(/[＋－−（）＝×÷′]/g, c => SCRIPT_TEX[c]).replace(/\s+/g, ' ').trim();
}

// 自動編號：照 numbering.xml 的格式算出每段的編號文字（同一個 abstractNum 共用計數）
function makeDocxNumberer(numberingXml, stylesXml) {
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const parse = x => x ? new DOMParser().parseFromString(x, 'application/xml') : null;
    const kids = (el, name) => el ? Array.from(el.childNodes).filter(n => n.localName === name) : [];
    const kid = (el, name) => kids(el, name)[0] || null;
    const val = el => el ? el.getAttributeNS(W, 'val') : null;

    const abstracts = new Map(), nums = new Map(), styles = new Map();
    const numDoc = parse(numberingXml);
    if (numDoc) {
        for (const a of numDoc.getElementsByTagNameNS(W, 'abstractNum')) {
            const lvls = [];
            for (const l of kids(a, 'lvl')) {
                const restart = val(kid(l, 'lvlRestart'));
                lvls[+l.getAttributeNS(W, 'ilvl')] = {
                    start:   +(val(kid(l, 'start')) || 0),
                    fmt:     val(kid(l, 'numFmt')) || 'decimal',
                    text:    val(kid(l, 'lvlText')) || '',
                    suff:    val(kid(l, 'suff')) || 'tab',
                    restart: restart == null ? null : +restart,
                };
            }
            abstracts.set(a.getAttributeNS(W, 'abstractNumId'), lvls);
        }
        for (const n of numDoc.getElementsByTagNameNS(W, 'num')) {
            const overrides = new Map();
            for (const o of kids(n, 'lvlOverride')) {
                const so = val(kid(o, 'startOverride'));
                if (so != null) overrides.set(+o.getAttributeNS(W, 'ilvl'), +so);
            }
            nums.set(n.getAttributeNS(W, 'numId'), { abs: val(kid(n, 'abstractNumId')), overrides });
        }
    }
    const styDoc = parse(stylesXml);
    if (styDoc) {
        for (const st of styDoc.getElementsByTagNameNS(W, 'style')) {
            const numPr = kid(kid(st, 'pPr'), 'numPr');
            styles.set(st.getAttributeNS(W, 'styleId'), {
                basedOn: val(kid(st, 'basedOn')),
                numId:   val(kid(numPr, 'numId')),
                ilvl:    val(kid(numPr, 'ilvl')),
            });
        }
    }

    const ZH = '〇一二三四五六七八九';
    const zhNum = n => n <= 10 ? (n === 10 ? '十' : ZH[n])
        : n < 20 ? '十' + ZH[n % 10]
        : n < 100 ? ZH[Math.floor(n / 10)] + '十' + (n % 10 ? ZH[n % 10] : '') : String(n);
    const letters = (n, base) => String.fromCharCode(base + (n - 1) % 26).repeat(Math.floor((n - 1) / 26) + 1);
    const roman = n => [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']]
        .reduce((out, [v, r]) => { while (n >= v) { out += r; n -= v; } return out; }, '');
    function fmtNum(n, fmt) {
        switch (fmt) {
            case 'decimalZero':                return n < 10 ? '0' + n : String(n);
            case 'decimalFullWidth':
            case 'decimalFullWidth2':          return String(n).replace(/\d/g, d => String.fromCharCode(0xFF10 + +d));
            case 'decimalEnclosedCircle':
            case 'decimalEnclosedCircleChinese': return n >= 1 && n <= 20 ? String.fromCharCode(0x245F + n) : String(n);
            case 'decimalEnclosedParen':       return n >= 1 && n <= 20 ? String.fromCharCode(0x2473 + n) : '(' + n + ')';
            case 'decimalEnclosedFullstop':    return n >= 1 && n <= 20 ? String.fromCharCode(0x2487 + n) : n + '.';
            case 'upperLetter':                return letters(n, 65);
            case 'lowerLetter':                return letters(n, 97);
            case 'upperRoman':                 return roman(n);
            case 'lowerRoman':                 return roman(n).toLowerCase();
            case 'ideographTraditional':       return '甲乙丙丁戊己庚辛壬癸'[n - 1] || String(n);
            case 'ideographZodiac':            return '子丑寅卯辰巳午未申酉戌亥'[n - 1] || String(n);
            case 'taiwaneseCounting':
            case 'taiwaneseCountingThousand':
            case 'chineseCounting':
            case 'chineseCountingThousand':
            case 'ideographLegalTraditional':  return zhNum(n);
            case 'taiwaneseDigital':
            case 'ideographDigital':           return String(n).replace(/\d/g, d => ZH[d]);
            case 'none':                       return '';
            default:                           return String(n);
        }
    }

    const counters = new Map(), usedNums = new Set();
    return function label(pPr) {
        const numPr = kid(pPr, 'numPr');
        let numId = val(kid(numPr, 'numId')), ilvl = val(kid(numPr, 'ilvl'));
        for (let sid = val(kid(pPr, 'pStyle')), guard = 0; sid && guard < 20; guard++) {
            const st = styles.get(sid);
            if (!st) break;
            if (numId == null) numId = st.numId;
            if (ilvl == null) ilvl = st.ilvl;
            sid = st.basedOn;
        }
        if (!numId || numId === '0') return '';
        const num = nums.get(numId);
        const lvls = num && abstracts.get(num.abs);
        const k = +(ilvl || 0);
        const lvl = lvls && lvls[k];
        if (!lvl || lvl.fmt === 'bullet') return '';
        if (!counters.has(num.abs)) counters.set(num.abs, []);
        const c = counters.get(num.abs);
        if (!usedNums.has(numId)) {
            usedNums.add(numId);
            for (const [l, start] of num.overrides) c[l] = start - 1;
        }
        c[k] = c[k] == null ? lvl.start : c[k] + 1;
        for (let d = k + 1; d < 9; d++) {
            const r = lvls[d] ? lvls[d].restart : null;
            if (r === 0) continue;
            if (r == null || k < r) c[d] = null;
        }
        const text = lvl.text.replace(/%([1-9])/g, (_, d) => {
            const l = lvls[d - 1] || { start: 1, fmt: 'decimal' };
            return fmtNum(c[d - 1] == null ? l.start : c[d - 1], l.fmt);
        });
        return text + (lvl.suff === 'nothing' ? '' : ' ');
    };
}

// 一段的文字：注音標示只取國字、EQ 欄位換成文字、AlternateContent 只取一份
function docxParagraphText(p) {
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const isEq = instr => /^\s*eq\b/i.test(instr);
    let out = '';
    const fields = [];   // 巢狀欄位 { instr, state: 'instr' | 'result', eq }
    function emit(s) {
        if (fields.some(f => f.state === 'result' && f.eq)) return;   // EQ 欄位的舊顯示結果不要
        const top = fields[fields.length - 1];
        if (top && top.state === 'instr') { top.instr += s; return; }
        out += s;
    }
    function emitOutside(f, s) { fields.pop(); emit(s); fields.push(f); }
    let lastScript = null;   // 剛寫的上下標 { op, end }：下一個同樣的上下標 run 接在同一個大括號裡（r^{n-1} 常分成兩個 run）
    function scriptRun(r) {
        // 用 Word 上標／下標排的 a₁、10⁸、(x＋8)²（版面整理才做）：寫成算式，不然變成 a1、108
        const rPr = Array.from(r.childNodes).find(n => n.localName === 'rPr');
        const va = rPr && Array.from(rPr.childNodes).find(n => n.localName === 'vertAlign');
        const v = va && va.getAttributeNS(W, 'val');
        if (v !== 'superscript' && v !== 'subscript') return false;
        const save = out;
        out = '';
        walk(r);
        const s = out;
        out = save;
        if (!s.trim()) return true;
        if (!/^(?:[0-9A-Za-z+\-−－＋′'*.,()（）\s]|[\u{1D400}-\u{1D7FF}]){1,8}$/u.test(s)) { out += s; lastScript = null; return true; }   // 注釋編號、國字：照原樣
        const op = v === 'superscript' ? '^' : '_', t = scriptTex(s);
        if (op === '^' && /^'+$/.test(t)) {   // P′：LaTeX 的撇號，不寫成上標
            const b = out.endsWith('\u0004') ? '' : scriptBase(out);
            if (b === null) out += s;
            else out = b ? out.slice(0, out.length - b.length) + '\u0003' + scriptTex(b) + t + '\u0004' : out.slice(0, -1) + t + '\u0004';
            lastScript = null;
            return true;
        }
        if (lastScript && lastScript.op === op && lastScript.end === out.length) out = out.slice(0, -2) + t + '}\u0004';
        else if (out.endsWith('\u0004')) out = out.slice(0, -1) + op + '{' + t + '}\u0004';   // a_{n}^{2}
        else {
            const b = scriptBase(out);
            if (!b) { out += s; lastScript = null; return true; }
            out = out.slice(0, out.length - b.length) + '\u0003' + scriptTex(b) + op + '{' + t + '}\u0004';
        }
        lastScript = { op, end: out.length };
        return true;
    }
    // 算式寫成 \( \)。老師常把括號、度數打一半在方程式外面：
    //   「(」＋「½)²」、「(x」＋「+1)」→ 收進來；選項「(C」＋「) OG」→「)」還給文字；「42」＋「°」→ 42°
    function emitMath(tex) {
        if (!tex) return;
        lastScript = null;
        if (fields.length) { emit('\u0003' + tex + '\u0004'); return; }
        if (/^\s*[-+=<>]\s*$/.test(tex)) { emit(tex.trim()); return; }   // 只有一個負號的方程式（B( ＋「-」＋ 6 , 0 )）：當文字，跟前後一起判斷
        if (/^\s*(?:\^|')/.test(tex)) {   // 只有 ° ′ 的方程式：接到前面的數字、字母（或前一個算式）上
            if (out.endsWith('\u0004')) { out = out.slice(0, -1) + tex.trim() + '\u0004'; return; }
            const b = scriptBase(out);
            if (b) { out = out.slice(0, out.length - b.length) + '\u0003' + scriptTex(b) + tex.trim() + '\u0004'; return; }
        }
        if (typeof vitoolsOmmlTex !== 'undefined' && vitoolsOmmlTex.parenDepth(tex) < 0) {
            let m;
            if ((m = /[(（]\s*[A-Ea-e]\s*$/.exec(out)) && /^\s*\)/.test(tex)) { out += ')'; tex = tex.replace(/^\s*\)\s*/, ''); }   // 選項標記
            else if ((m = /[(（]\s*$/.exec(out))) { out = out.slice(0, m.index); tex = '(' + tex; }
            else if ((m = /[(（]((?:[0-9A-Za-z.,，+\-−－＋\s]|[０-９])+)$/.exec(out)) && /[0-9A-Za-z０-９]/.test(m[1]) && m[1].length <= 12) { out = out.slice(0, m.index); tex = '(' + scriptTex(m[1].replace(/，/g, ',')) + tex; }
            if (!tex.trim()) return;
        }
        emit('\u0003' + tex + '\u0004');
    }
    // 一段寫完：算式最後有沒關的「(」→ 後面的字到「)」為止只有英數、運算符號（中間可以夾算式）就接進來（B(-6 ＋「, 0 )」）；
    //   接不了、算式又是「(」結尾的（a, c, b( ＋「即 … ）」）→「(」還給文字
    function closeParens(s) {
        const depth = t => { let d = 0; for (let i = 0; i < t.length; i++) { if (t[i] === '\\') { i++; continue; } if (t[i] === '(') d++; else if (t[i] === ')') d--; } return d; };
        let i = 0;
        while ((i = s.indexOf('\u0003', i)) >= 0) {
            const e = s.indexOf('\u0004', i);
            if (e < 0) break;
            const tex = s.slice(i + 1, e);
            let d = depth(tex);
            if (d > 0) {
                let j = e + 1, add = '', ok = false;
                while (j < s.length && j - e < 40) {
                    const c = s[j];
                    if (c === '\u0003') { const k = s.indexOf('\u0004', j); if (k < 0) break; const t2 = s.slice(j + 1, k); d += depth(t2); add += t2; j = k + 1; if (d <= 0) { ok = true; break; } continue; }
                    if (c === ')' || c === '）') { add += ')'; j++; if (--d <= 0) { ok = true; break; } continue; }
                    if (c === '(' || c === '（') { add += '('; d++; j++; continue; }
                    if (!/[\s0-9A-Za-z.,，+\-−－＋=＝０-９]/.test(c)) break;
                    add += c; j++;
                }
                if (ok) {
                    const merged = tex + scriptTex(add.replace(/，/g, ','));
                    s = s.slice(0, i) + '\u0003' + merged + '\u0004' + s.slice(j);
                    i = i + merged.length + 2;
                    continue;
                }
                const m = /\s*\(\s*$/.exec(tex);
                if (m) { s = s.slice(0, i) + '\u0003' + tex.slice(0, m.index) + '\u0004(' + s.slice(e + 1); i = i + m.index + 3; continue; }
            }
            i = e + 1;
        }
        return s;
    }
    // 欄位碼裡用 Word 上標／下標排的字（聯立方程式裡的 4x²）：標成上下標記號（版面整理才做）
    function instrScript(r, s) {
        if (!wordEqMath || r.localName !== 'r' || !/^(?:[0-9A-Za-z+\-−－＋′'.,()（）\s]){1,8}$/.test(s) || !s.trim()) return s;
        const rPr = Array.from(r.childNodes).find(n => n.localName === 'rPr');
        const va = rPr && Array.from(rPr.childNodes).find(n => n.localName === 'vertAlign');
        const v = va && va.getAttributeNS(W, 'val');
        return v === 'superscript' ? EQ_RUP + scriptTex(s) + EQ_R_END : v === 'subscript' ? EQ_RDN + scriptTex(s) + EQ_R_END : s;
    }
    function walk(node) {
        for (const el of node.childNodes) {
            if (el.nodeType !== 1) continue;
            switch (el.localName) {
                case 'r':         if (!(wordEqMath && !fields.length && scriptRun(el))) walk(el); break;
                case 't':         emit(el.textContent); break;
                case 'tab':       emit('\t'); break;
                case 'br': case 'cr': emit('\n'); break;   // 段落內換行（勾選題、選項常這樣分行）
                case 'rt':        break;   // 注音標示上面的注音
                case 'oMath':     // Word 數學式（版面整理才轉，omml-tex.js）：寫成 LaTeX \( \)；其他工具照舊只取字
                    if (wordEqMath && typeof vitoolsOmmlTex !== 'undefined') { let tex = null; try { tex = vitoolsOmmlTex.toTex(el); } catch (e) { console.warn('Word 數學式轉不成 LaTeX', e); } if (tex === null) walk(el); else emitMath(tex); }
                    else walk(el);
                    break;
                case 'OLEObject': {   // MathType 物件（版面整理才有 wordOle）
                    const id = el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
                    if (wordEqMath && wordOle && id && wordOle[id]) emitMath(wordOle[id]);
                    break;
                }
                case 'pPr': case 'rPr': case 'Fallback': break;
                case 'instrText': if (fields.length) fields[fields.length - 1].instr += instrScript(node, el.textContent); break;
                case 'fldChar': {
                    const type = el.getAttributeNS(W, 'fldCharType');
                    const top = fields[fields.length - 1];
                    if (type === 'begin') fields.push({ instr: '', state: 'instr', eq: false });
                    else if (top && type === 'separate') {
                        top.state = 'result';
                        top.eq = isEq(top.instr);
                        if (top.eq) emitOutside(top, evalWordEq(top.instr));
                    } else if (top && type === 'end') {
                        if (top.state === 'instr' && isEq(top.instr)) emitOutside(top, evalWordEq(top.instr));
                        fields.pop();
                    }
                    break;
                }
                case 'fldSimple': {
                    const instr = el.getAttributeNS(W, 'instr') || '';
                    if (isEq(instr)) emit(evalWordEq(instr)); else walk(el);
                    break;
                }
                default: walk(el);
            }
        }
    }
    walk(p);
    return wordEqMath ? closeParens(out) : out;
}

// 一段的文字，算式寫成 \u0003 LaTeX \u0004（docx-html.js 用）
function docxParagraphMath(p, ole) {
    wordEqMath = true;
    wordOle = ole || null;
    try { return docxParagraphText(p); }
    finally { wordEqMath = false; wordOle = null; }
}

function docxXmlToText(documentXml, numberingXml, stylesXml, opt) {
    wordEqMath = !!(opt && opt.math);
    wordOle = opt && opt.ole || null;
    try { return docxXmlToTextRun(documentXml, numberingXml, stylesXml).replace(/\u0003/g, '\\(').replace(/\u0004/g, '\\)'); }
    finally { wordEqMath = false; wordOle = null; }
}
function docxXmlToTextRun(documentXml, numberingXml, stylesXml) {
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const doc = new DOMParser().parseFromString(documentXml, 'application/xml');
    const label = makeDocxNumberer(numberingXml, stylesXml);
    const pPrOf = p => Array.from(p.childNodes).find(n => n.localName === 'pPr') || null;
    const paraText = p => label(pPrOf(p)) + docxParagraphText(p);

    const lines = [];
    function block(parent) {
        for (const node of parent.childNodes) {
            const local = node.localName;
            if (local === 'p') {
                lines.push(paraText(node));
            } else if (local === 'sdt') {
                const content = Array.from(node.childNodes).find(n => n.localName === 'sdtContent');
                if (content) block(content);
            } else if (local === 'tbl') {
                const rows = node.getElementsByTagNameNS(W, 'tr');
                for (const tr of rows) {
                    const cells = tr.getElementsByTagNameNS(W, 'tc');
                    const cellTexts = [];
                    for (const tc of cells) {
                        const ps = tc.getElementsByTagNameNS(W, 'p');
                        const cellLines = [];
                        for (const p of ps) {
                            const t = paraText(p).replace(/\s*\n\s*/g, ' ');
                            if (t.trim()) cellLines.push(t.trim());
                        }
                        cellTexts.push(cellLines.join(' '));
                    }
                    lines.push(cellTexts.join('\t'));
                }
                lines.push('');
            }
        }
    }
    block(doc.getElementsByTagNameNS(W, 'body')[0]);
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ════════════════════════════════════════════════════════════
//  handleOpenFile — 開啟檔案（txt/brl/brf/docx/odt/rtf/pdf；brl 是臺灣點字檔、brf 是英文點字檔，都是純文字）
//  taId:    目標 textarea 的 id
//  onLoad:  載入後 callback（可為 null）
// ════════════════════════════════════════════════════════════
async function handleOpenFile(event, taId, onLoad) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';

    const ext = file.name.split('.').pop().toLowerCase();
    const textarea = document.getElementById(taId);
    if (!textarea) { console.error('handleOpenFile: 找不到 #' + taId); return; }

    const done = (text) => {
        textarea.value = text;
        if (typeof onLoad === 'function') onLoad();
    };

    if (ext === 'txt' || ext === 'brl' || ext === 'brf') {
        const reader = new FileReader();
        reader.onload = e => done(e.target.result);
        reader.readAsText(file, 'UTF-8');

    } else if (ext === 'docx') {
        if (!window.JSZip) {
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
        }
        const arrayBuffer = await file.arrayBuffer();
        try {
            const zip = await JSZip.loadAsync(arrayBuffer);
            const read = async name => { const f = zip.file(name); return f ? f.async('string') : ''; };
            const xmlText = await read('word/document.xml');
            if (!xmlText) throw new Error('找不到 word/document.xml');
            done(docxXmlToText(xmlText, await read('word/numbering.xml'), await read('word/styles.xml')));
        } catch(err) {
            alert('DOCX 讀取失敗：' + err.message);
        }

    } else if (ext === 'pdf') {
        if (!window.pdfjsLib) {
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
            window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
        const arrayBuffer = await file.arrayBuffer();
        try {
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/', cMapPacked: true }).promise;
            let allLines = [];
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const content = await vitoolsFixPdfSymbols(page, await page.getTextContent({ includeMarkedContent: false }));
                let line = '';
                for (const item of content.items) {
                    if (typeof item.str === 'undefined') continue;
                    line += item.str;
                    if (item.hasEOL || item.str.includes('\n')) {
                        allLines.push(line.trim());
                        line = '';
                    }
                }
                if (line.trim()) allLines.push(line.trim());
                allLines.push('');
            }
            done(allLines.join('\n').trim());
        } catch(err) {
            alert('PDF 讀取失敗：' + err.message);
        }

    } else if (ext === 'rtf') {
        const reader = new FileReader();
        reader.onload = e => {
            let raw = e.target.result;
            let out = '';
            let i = 0;
            const len = raw.length;
            while (i < len) {
                const c = raw[i];
                if (c === '\\') {
                    i++;
                    if (i >= len) break;
                    const nc = raw[i];
                    if (nc === '\\') { out += '\\'; i++; }
                    else if (nc === '{') { out += '{'; i++; }
                    else if (nc === '}') { out += '}'; i++; }
                    else if (nc === '\n' || nc === '\r') { out += '\n'; i++; }
                    else if (nc === '\'') {
                        const hex = raw.slice(i + 1, i + 3);
                        const code = parseInt(hex, 16);
                        if (!isNaN(code) && code < 128) out += String.fromCharCode(code);
                        i += 3;
                    } else {
                        let word = '';
                        while (i < len && /[a-zA-Z]/.test(raw[i])) word += raw[i++];
                        let num = '';
                        while (i < len && /[-\d]/.test(raw[i])) num += raw[i++];
                        if (raw[i] === ' ') i++;
                        if (word === 'par' || word === 'line') out += '\n';
                        else if (word === 'tab') out += '\t';
                        else if (word === 'u') {
                            const cp = parseInt(num);
                            if (!isNaN(cp)) out += String.fromCharCode(cp < 0 ? cp + 65536 : cp);
                            if (raw[i] === '\\' && raw[i+1] === '\'') i += 4;
                        }
                    }
                } else if (c === '{' || c === '}') {
                    i++;
                } else {
                    out += c;
                    i++;
                }
            }
            done(out.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
        };
        reader.readAsText(file, 'latin1');

    } else if (ext === 'odt') {
        if (!window.JSZip) {
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
        }
        const arrayBuffer = await file.arrayBuffer();
        try {
            const zip = await JSZip.loadAsync(arrayBuffer);
            const xmlFile = zip.file('content.xml');
            if (!xmlFile) throw new Error('找不到 content.xml');
            const xmlText = await xmlFile.async('string');
            const parser = new DOMParser();
            const doc = parser.parseFromString(xmlText, 'application/xml');

            const textNS  = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
            const tableNS = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';

            function extractOdtPara(p) {
                let t = '';
                for (const child of p.childNodes) {
                    if (child.nodeType === 3) { t += child.textContent; }
                    else if (child.localName === 'tab') { t += '\t'; }
                    else if (child.localName === 'line-break') { t += '\n'; }
                    else { t += child.textContent; }
                }
                return t;
            }

            const lines = [];
            const textEl = doc.getElementsByTagNameNS(textNS, 'text')[0]
                        || doc.querySelector('text');
            const root = textEl || doc.documentElement;

            function walkNode(node) {
                const local = node.localName;
                const ns = node.namespaceURI;
                if (ns === textNS && (local === 'p' || local === 'h')) {
                    lines.push(extractOdtPara(node));
                } else if (ns === tableNS && local === 'table') {
                    const rows = node.getElementsByTagNameNS(tableNS, 'table-row');
                    for (const tr of rows) {
                        const cells = tr.getElementsByTagNameNS(tableNS, 'table-cell');
                        const cellTexts = [];
                        for (const tc of cells) {
                            const ps = tc.getElementsByTagNameNS(textNS, 'p');
                            const parts = [];
                            for (const p of ps) {
                                const t = extractOdtPara(p).trim();
                                if (t) parts.push(t);
                            }
                            cellTexts.push(parts.join(' '));
                        }
                        lines.push(cellTexts.join('\t'));
                    }
                    lines.push('');
                } else {
                    for (const child of node.childNodes) {
                        if (child.nodeType === 1) walkNode(child);
                    }
                }
            }
            walkNode(root);
            done(lines.join('\n').replace(/\n{3,}/g, '\n\n').trim());
        } catch(err) {
            alert('ODT 讀取失敗：' + err.message);
        }

    } else {
        alert('不支援的檔案格式，請選擇 .txt、.docx、.odt、.rtf 或 .pdf');
    }
}

// ════════════════════════════════════════════════════════════
//  initBraillePanel — 六點輸入統一浮動面板（bt / b2t / nc）
//  opts: {
//    triggerId,     觸發按鈕 id
//    targetId,      目標 textarea id
//    onInsert?,     插入後 callback
//    checkActive?,  () => bool（tab 頁面用）
//    globalToggle?, Ctrl+B 不需要 textarea 有焦點
//    insertFn?,     (bits:number)=>void 覆寫插入邏輯（bt ASCII 模式）
//    externalKbd?,  { toggle(bool), getState:()=>bool }（bt 保留原鍵盤邏輯）
//  }
//  return: { syncKbdState(bool), openPanel, closePanel }
// ════════════════════════════════════════════════════════════
function initBraillePanel(opts) {
    const DOT_BITS = { 1:0x01, 2:0x02, 3:0x04, 4:0x08, 5:0x10, 6:0x20 };
    const KEY_BITS = { 83:0x04, 68:0x02, 70:0x01, 74:0x08, 75:0x10, 76:0x20 };
    const dots = new Set();
    let kbdOn = false, brlCode = 0, held = {};

    // ── CSS 注入（只注一次）───────────────────────────────
    if (!document.getElementById('shared-brlpanel-css')) {
        const st = document.createElement('style');
        st.id = 'shared-brlpanel-css';
        st.textContent = `
            .brlp-trigger:not(.btn){
                padding:3px 10px;font-size:.82em;border-radius:4px;
                border:1px solid #9aa5bc;background:#fff;color:#444;
                cursor:pointer;transition:border-color .15s,color .15s,background .15s;
            }
            .brlp-trigger:not(.btn):hover{border-color:#1565c0;color:#1565c0}
            html[data-theme="dark"] .brlp-trigger:not(.btn){background:#1a1d27;border-color:#343b56;color:#b0bec5}
            html[data-theme="dark"] .brlp-trigger:not(.btn):hover{border-color:#5a99ff;color:#5a99ff}
            .brlp-trigger.kbd-on{background:#1565c0!important;color:#fff!important;border-color:#1565c0!important}
            .brlp-panel{
                display:none;position:fixed;z-index:9200;
                background:#fff;border:1px solid #ccc;border-radius:8px;
                box-shadow:0 4px 20px rgba(0,0,0,.18);
                padding:12px 14px;min-width:210px;
                font-size:.88rem;font-family:inherit;
            }
            .brlp-panel.open{display:block}
            .brlp-kbd-row{display:flex;align-items:center;gap:8px;margin-bottom:5px}
            .brlp-kbd-label{flex:1;font-weight:600;font-size:.85rem}
            .brlp-kbd-btn{
                padding:2px 10px;border-radius:4px;
                border:1px solid #aaa;background:#f5f5f5;
                cursor:pointer;font-size:.82em;
            }
            .brlp-kbd-btn.on{background:#1565c0;color:#fff;border-color:#1565c0}
            .brlp-kbd-hint{font-size:.75rem;color:#888;line-height:1.6;margin-bottom:8px}
            .brlp-divider{border:none;border-top:1px solid #eee;margin:8px 0}
            .brlp-dot-label{font-weight:600;font-size:.85rem;margin-bottom:6px}
            .brlp-body{display:flex;align-items:center;gap:10px}
            .brlp-grid{
                display:grid;grid-template-columns:1fr 1fr;gap:5px;
                padding:7px;background:#f5f5f5;border:1px solid #ddd;border-radius:6px;
            }
            .brlp-dot{
                width:36px;height:36px;border-radius:50%;
                border:1.5px solid #aaa;background:white;
                cursor:pointer;font-size:.85rem;font-weight:700;color:#555;
                display:flex;align-items:center;justify-content:center;
                transition:all .12s;line-height:1;
            }
            .brlp-dot.on{background:#1565c0;border-color:#1565c0;color:white}
            .brlp-dot:hover:not(.on){background:#e3f2fd;border-color:#1565c0;color:#1565c0}
            .brlp-prev{
                font-family:"Apple Braille","Segoe UI Symbol",monospace;
                font-size:2.6rem;color:#1565c0;min-width:42px;text-align:center;line-height:1;
            }
            .brlp-acts{display:flex;flex-direction:column;gap:5px}
            .brlp-acts button{
                padding:4px 10px;border-radius:4px;cursor:pointer;
                font-size:.8em;border:1px solid #aaa;background:#f5f5f5;
            }
            .brlp-insert{background:#1565c0!important;color:#fff!important;border-color:#1565c0!important}
            .brlp-bksp{background:#e53935!important;color:#fff!important;border-color:#e53935!important}
            html[data-theme="dark"] .brlp-panel{background:#1a1d27;border-color:#2e3350;color:#cdd6f4}
            html[data-theme="dark"] .brlp-kbd-btn{background:#1e2133;border-color:#3a3f58;color:#b0bec5}
            html[data-theme="dark"] .brlp-kbd-btn.on{background:#1565c0;color:#fff;border-color:#1565c0}
            html[data-theme="dark"] .brlp-kbd-hint{color:#6b7a99}
            html[data-theme="dark"] .brlp-divider{border-color:#2e3350}
            html[data-theme="dark"] .brlp-grid{background:#11131e;border-color:#2e3350}
            html[data-theme="dark"] .brlp-dot{background:#1a1d27;border-color:#4a4d6a;color:#b0bec5}
            html[data-theme="dark"] .brlp-dot.on{background:#1565c0;border-color:#1565c0;color:white}
            html[data-theme="dark"] .brlp-dot:hover:not(.on){background:#0d2137;border-color:#1565c0;color:#90caf9}
            html[data-theme="dark"] .brlp-prev{color:#90caf9}
            html[data-theme="dark"] .brlp-acts button{background:#1e2133;border-color:#3a3f58;color:#b0bec5}
            @media(max-width:540px){
                .brlp-panel.open{
                    left:8px!important;right:8px!important;
                    bottom:8px!important;top:auto!important;width:auto!important;
                }
            }
        `;
        document.head.appendChild(st);
    }

    // ── 建立浮動面板 ─────────────────────────────────────
    const panel = document.createElement('div');
    panel.className = 'brlp-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-label', '六點點字輸入面板');
    panel.innerHTML = `
        <div class="brlp-kbd-row">
            <span class="brlp-kbd-label">六點鍵盤</span>
            <button type="button" class="brlp-kbd-btn" aria-pressed="false">關</button>
        </div>
        <div class="brlp-kbd-hint">F=1 D=2 S=3 ｜ J=4 K=5 L=6<br>Space=空白格 ｜ Ctrl+B 切換</div>
        <hr class="brlp-divider">
        <div class="brlp-dot-label" id="brlp-dot-label">點陣輸入</div>
        <div class="brlp-body">
            <div class="brlp-grid" role="group" aria-labelledby="brlp-dot-label">
                <button type="button" class="brlp-dot" data-dot="1" aria-pressed="false" aria-label="點1">1</button>
                <button type="button" class="brlp-dot" data-dot="4" aria-pressed="false" aria-label="點4">4</button>
                <button type="button" class="brlp-dot" data-dot="2" aria-pressed="false" aria-label="點2">2</button>
                <button type="button" class="brlp-dot" data-dot="5" aria-pressed="false" aria-label="點5">5</button>
                <button type="button" class="brlp-dot" data-dot="3" aria-pressed="false" aria-label="點3">3</button>
                <button type="button" class="brlp-dot" data-dot="6" aria-pressed="false" aria-label="點6">6</button>
            </div>
            <div class="brlp-prev" aria-live="polite">⠀</div>
            <div class="brlp-acts">
                <button type="button" class="brlp-insert">插入</button>
                <button type="button" class="brlp-bksp">倒退</button>
                <button type="button" class="brlp-clear">清點</button>
            </div>
        </div>
    `;
    document.body.appendChild(panel);

    const preview = panel.querySelector('.brlp-prev');
    const kbdBtn  = panel.querySelector('.brlp-kbd-btn');

    // ── 面板定位與開關 ───────────────────────────────────
    function positionPanel() {
        if (window.innerWidth <= 540) return;
        const tb = document.getElementById(opts.triggerId);
        if (!tb) return;
        const r = tb.getBoundingClientRect();
        panel.style.top    = (r.bottom + 6) + 'px';
        panel.style.left   = Math.min(r.left, window.innerWidth - 230) + 'px';
        panel.style.right  = '';
        panel.style.bottom = '';
    }
    function openPanel() {
        positionPanel();
        panel.classList.add('open');
        const tb = document.getElementById(opts.triggerId);
        if (tb) tb.setAttribute('aria-expanded', 'true');
        // 面板在 DOM 上是 body 的最後一個子元素（見下方 appendChild），跟觸發
        // 按鈕的視覺位置無關；鍵盤使用者按下觸發按鈕後如果不主動把焦點移進面板，
        // 下一個 Tab 會落在頁面上距離觸發按鈕很遠的其他元素，而不是面板本身
        // （螢幕報讀軟體使用者甚至不會知道面板已經打開）。role="dialog" 的
        // 慣例本來就要求開啟時把焦點移進去，移到鍵盤開關鈕（面板裡第一個
        // 可互動元素）。
        kbdBtn.focus();
    }
    function closePanel() {
        const hadFocusInside = panel.contains(document.activeElement);
        panel.classList.remove('open');
        const tb = document.getElementById(opts.triggerId);
        if (tb) tb.setAttribute('aria-expanded', 'false');
        // 只有焦點原本就在面板裡（例如按 Escape 關閉）才搶回焦點；如果是點擊
        // 面板外面的其他地方觸發的關閉（焦點已經在使用者點的地方了），不要
        // 硬把焦點搶回觸發按鈕，蓋掉使用者剛剛的操作意圖。
        if (tb && hadFocusInside) tb.focus();
    }
    document.addEventListener('click', e => {
        const tb = document.getElementById(opts.triggerId);
        if (tb && tb.contains(e.target)) {
            panel.classList.contains('open') ? closePanel() : openPanel();
            return;
        }
        if (!panel.contains(e.target)) closePanel();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); });
    window.addEventListener('resize', () => { if (panel.classList.contains('open')) positionPanel(); });

    // ── 鍵盤模式 ────────────────────────────────────────
    function syncKbdState(on) {
        kbdOn = on;
        kbdBtn.textContent = on ? '開' : '關';
        kbdBtn.classList.toggle('on', on);
        kbdBtn.setAttribute('aria-pressed', String(on));
        const tb = document.getElementById(opts.triggerId);
        if (tb) tb.classList.toggle('kbd-on', on);
    }

    if (opts.externalKbd) {
        // bt 模式：panel 鍵盤按鈕呼叫外部 toggle，不自行管理 Ctrl+B
        kbdBtn.addEventListener('click', e => {
            e.stopPropagation();
            opts.externalKbd.toggle(!opts.externalKbd.getState());
        });
    } else {
        kbdBtn.addEventListener('click', e => { e.stopPropagation(); syncKbdState(!kbdOn); });

        document.addEventListener('keydown', e => {
            if (!(e.ctrlKey && e.key === 'b')) return;
            const el = document.getElementById(opts.targetId);
            if (!el) return;
            if (!opts.globalToggle && document.activeElement !== el) return;
            if (opts.checkActive && !opts.checkActive()) return;
            syncKbdState(!kbdOn);
            e.preventDefault();
        });

        document.addEventListener('keydown', e => {
            if (!kbdOn) return;
            if (opts.checkActive && !opts.checkActive()) return;
            if (document.activeElement !== document.getElementById(opts.targetId)) return;
            if (e.ctrlKey || e.altKey || e.metaKey) return;
            const PASS = [8,9,13,27,33,34,35,36,37,38,39,40,45,46];
            if (PASS.includes(e.keyCode) || (e.keyCode >= 112 && e.keyCode <= 123)) return;
            if (e.keyCode in KEY_BITS) {
                held[e.keyCode] = true; brlCode |= KEY_BITS[e.keyCode];
                e.preventDefault(); return;
            }
            if (e.keyCode === 32) { doInsert(0); e.preventDefault(); }
        });
        document.addEventListener('keyup', e => {
            if (!kbdOn || !(e.keyCode in KEY_BITS)) return;
            if (document.activeElement !== document.getElementById(opts.targetId)) {
                delete held[e.keyCode];
                if (Object.keys(held).length === 0) brlCode = 0;
                return;
            }
            delete held[e.keyCode];
            if (Object.keys(held).length === 0 && brlCode !== 0) { doInsert(brlCode); brlCode = 0; }
            e.preventDefault();
        });
    }

    // ── 點陣 ────────────────────────────────────────────
    panel.querySelector('.brlp-grid').addEventListener('click', e => {
        const btn = e.target.closest('.brlp-dot');
        if (!btn) return;
        const d = +btn.dataset.dot;
        if (dots.has(d)) { dots.delete(d); btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); }
        else             { dots.add(d);    btn.classList.add('on');    btn.setAttribute('aria-pressed', 'true'); }
        preview.textContent = String.fromCodePoint(0x2800 + [...dots].reduce((b, x) => b | DOT_BITS[x], 0));
    });
    panel.querySelector('.brlp-insert').addEventListener('click', () => {
        doInsert([...dots].reduce((b, x) => b | DOT_BITS[x], 0));
        clearDots();
    });
    panel.querySelector('.brlp-clear').addEventListener('click', clearDots);
    panel.querySelector('.brlp-bksp').addEventListener('click', () => {
        const ta = document.getElementById(opts.targetId);
        if (!ta) return;
        const s = ta.selectionStart, ep = ta.selectionEnd;
        if (s !== ep) {
            ta.value = ta.value.slice(0, s) + ta.value.slice(ep);
            ta.selectionStart = ta.selectionEnd = s;
        } else if (s > 0) {
            const before = Array.from(ta.value.slice(0, s));
            before.pop();
            const newBefore = before.join('');
            ta.value = newBefore + ta.value.slice(s);
            ta.selectionStart = ta.selectionEnd = newBefore.length;
        }
        ta.focus();
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    });

    function clearDots() {
        dots.clear();
        panel.querySelectorAll('.brlp-dot').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
        preview.textContent = '⠀';
    }
    function doInsert(bits) {
        if (typeof opts.insertFn === 'function') {
            opts.insertFn(bits);
        } else {
            const ta = document.getElementById(opts.targetId);
            if (!ta) return;
            const c = String.fromCodePoint(0x2800 + bits);
            const s = ta.selectionStart, ep = ta.selectionEnd;
            ta.value = ta.value.slice(0, s) + c + ta.value.slice(ep);
            ta.selectionStart = ta.selectionEnd = s + 1;
            ta.focus();
        }
        if (typeof opts.onInsert === 'function') opts.onInsert();
    }

    if (opts.startEnabled) syncKbdState(true);
    return { syncKbdState, openPanel, closePanel };
}

// ════════════════════════════════════════════════════════════
//  initPanelResizer — input/output 可拖曳分隔線
//  opts: { storageKey, defaultPct=30, minPct=15, maxPct=75 }
//  假設頁面有唯一 .container > .input-area + .output-area
// ════════════════════════════════════════════════════════════
function initPanelResizer(opts) {
    const { storageKey, defaultPct = 30, minPct = 15, maxPct = 75 } = opts || {};
    const container = document.querySelector('.container');
    const inputEl   = container && container.querySelector('.input-area');
    if (!container || !inputEl) return;

    if (!document.getElementById('panel-resizer-css')) {
        const s = document.createElement('style');
        s.id = 'panel-resizer-css';
        s.textContent =
            '.panel-resizer{flex:0 0 16px;cursor:col-resize;display:flex;align-items:center;' +
            'justify-content:center;user-select:none;align-self:stretch}' +
            '.panel-resizer::after{content:"";width:3px;height:48px;background:#d0d0d0;' +
            'border-radius:2px;transition:background .15s}' +
            '.panel-resizer:hover::after,.panel-resizer.prs-active::after{background:#5c85d6}' +
            '@media(max-width:600px){.panel-resizer{display:none}}';
        document.head.appendChild(s);
    }

    container.style.gap = '0';

    const resizer = document.createElement('div');
    resizer.className = 'panel-resizer';
    resizer.setAttribute('aria-hidden', 'true');
    inputEl.insertAdjacentElement('afterend', resizer);

    let pct = defaultPct;
    try {
        const saved = parseFloat(localStorage.getItem(storageKey));
        if (saved >= minPct && saved <= maxPct) pct = saved;
    } catch(e) {}

    const isMobile = () => window.matchMedia('(max-width:600px)').matches;

    function applyPct(p) {
        p = Math.max(minPct, Math.min(maxPct, p));
        pct = p;
        inputEl.style.flex = isMobile() ? '' : '0 0 ' + p + '%';
    }

    applyPct(pct);

    window.addEventListener('resize', function() {
        inputEl.style.flex = isMobile() ? '' : '0 0 ' + pct + '%';
    });

    let active = false, startX = 0, startW = 0;
    const px = e => e.touches ? e.touches[0].clientX : e.clientX;

    function onStart(e) {
        if (isMobile()) return;
        active = true;
        startX = px(e);
        startW = inputEl.getBoundingClientRect().width;
        resizer.classList.add('prs-active');
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'col-resize';
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onEnd);
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onEnd);
        e.preventDefault();
    }

    function onMove(e) {
        if (!active) return;
        const cw = container.getBoundingClientRect().width;
        applyPct(((startW + px(e) - startX) / cw) * 100);
        if (e.cancelable) e.preventDefault();
    }

    function onEnd() {
        if (!active) return;
        active = false;
        resizer.classList.remove('prs-active');
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onEnd);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onEnd);
        try { localStorage.setItem(storageKey, pct.toFixed(1)); } catch(e) {}
    }

    resizer.addEventListener('mousedown', onStart);
    resizer.addEventListener('touchstart', onStart, { passive: false });
}

// ════════════════════════════════════════════════════════════
//  格式調整 Modal — CSS 注入
// ════════════════════════════════════════════════════════════
(function injectModalCSS() {
    if (document.getElementById('shared-modal-css')) return;
    const style = document.createElement('style');
    style.id = 'shared-modal-css';
    style.textContent = `
        /* ── 格式調整 Modal ── */
        #fmt-modal-overlay {
            display: none;
            position: fixed; inset: 0; z-index: 9000;
            background: rgba(0,0,0,0.55);
            align-items: center; justify-content: center;
            padding: 20px;
        }
        #fmt-modal-overlay.open { display: flex; }
        #fmt-modal {
            background: #fff; border-radius: 10px;
            box-shadow: 0 8px 40px rgba(0,0,0,0.28);
            width: 100%; max-width: 700px;
            display: flex; flex-direction: column;
            max-height: 92vh; overflow: hidden;
            animation: fmtSlideIn 0.18s ease;
        }
        @keyframes fmtSlideIn {
            from { transform: translateY(-18px); opacity: 0; }
            to   { transform: none; opacity: 1; }
        }
        #fmt-modal-header {
            display: flex; align-items: center; gap: 8px;
            background: #37474f; color: #fff;
            padding: 12px 18px; border-radius: 10px 10px 0 0; flex-shrink: 0;
        }
        #fmt-modal-header h2 { margin: 0; font-size: 1em; flex: 1; }
        #fmt-modal-header button {
            background: transparent; border: none; color: #fff;
            cursor: pointer; font-size: 0.88em; padding: 4px 8px;
            border-radius: 4px;
        }
        #fmt-modal-header button:hover { background: rgba(255,255,255,0.28); }
        #fmt-tools-bar {
            display: flex; align-items: center; flex-wrap: wrap;
            gap: 6px; padding: 10px 16px;
            background: #f5f5f5; border-bottom: 1px solid #e0e0e0; flex-shrink: 0;
        }
        #fmt-tools-bar .ftb-sep {
            width: 1px; height: 22px; background: #ccc; margin: 0 2px;
        }
        .btn-ftb { padding: 5px 12px !important; font-size: 0.8em !important; white-space: nowrap; color: #fff !important; border: none !important; border-radius: 4px !important; cursor: pointer !important; }
        .btn-ftb-wrap   { background: #5c6bc0 !important; }
        .btn-ftb-wrap:hover { background: #3949ab !important; }
        .btn-ftb-wrap.active { background: #3949ab !important; box-shadow: inset 0 2px 4px rgba(0,0,0,0.2); }
        #fmt-tools-bar .btn-fmt-run { background: #546e7a !important; }
        #fmt-tools-bar .btn-fmt-run:hover { background: #37474f !important; }
        #fmt-clean-opts { padding: 6px 16px; background: #fafafa; color: #333; border-bottom: 1px solid #e0e0e0; font-size: 0.85em; flex-shrink: 0; }
        #fmt-clean-opts summary { cursor: pointer; }
        #fmt-clean-opts .fco-list { display: flex; flex-direction: column; gap: 4px; padding: 6px 0 2px 4px; }
        #fmt-clean-opts label { cursor: pointer; display: block; margin: 0; font-weight: normal; color: inherit !important; }
        html[data-theme="dark"] #fmt-clean-opts,
        html.fmt-page-dark #fmt-clean-opts { background: #1f2235; border-color: #363a52; color: #eef2f9; }
        #fmt-tools-bar .btn-fmt-apply { background: #388e3c !important; }
        #fmt-tools-bar .btn-fmt-apply:hover { background: #2e7d32 !important; }
        #fmt-tools-bar .btn-fmt-cancel { background: #90a4ae !important; }
        #fmt-tools-bar .btn-fmt-cancel:hover { background: #607d8b !important; }
        .btn-ftb-undo   { background: #90a4ae !important; }
        .btn-ftb-undo:hover { background: #607d8b !important; }
        #ftb-findbar {
            display: none; align-items: center; flex-wrap: wrap; gap: 6px;
            padding: 8px 16px 10px; background: #f5f5f5;
            border-bottom: 1px solid #e0e0e0; flex-shrink: 0;
        }
        #ftb-findbar.open { display: flex; }
        #ftb-findbar input[type="text"] {
            padding: 5px 8px; border: 1px solid #9fa8da; border-radius: 5px;
            font-size: 0.85em; width: 160px; max-width: 200px;
        }
        #ftb-findbar input:focus { border-color: #3949ab; outline: none; box-shadow: 0 0 0 2px rgba(57,73,171,0.15); }
        #ftb-findbar .ftb-arrow { font-size: 0.8em; color: #7986cb; flex-shrink: 0; }
        .btn-ftb-go    { background: #3949ab !important; padding: 5px 12px !important; font-size: 0.8em !important; }
        .btn-ftb-go:hover { background: #283593 !important; }
        .btn-ftb-close { background: #bdbdbd !important; padding: 5px 9px !important; font-size: 0.8em !important; }
        .btn-ftb-close:hover { background: #9e9e9e !important; }
        #ftb-msg { font-size: 0.78em; color: #388e3c; white-space: nowrap; }
        #adv-replace-overlay {
            display: none; position: fixed; inset: 0; z-index: 9100;
            background: rgba(0,0,0,0.45);
            align-items: center; justify-content: center;
        }
        #adv-replace-overlay.open { display: flex; }
        #adv-replace-modal {
            background: #fff; border-radius: 10px; width: 460px; max-width: 96vw;
            box-shadow: 0 6px 30px rgba(0,0,0,0.22);
            animation: fmtSlideIn 0.15s ease;
        }
        #adv-replace-modal-header {
            display: flex; align-items: center; gap: 8px;
            background: #4527a0; color: #fff;
            padding: 11px 16px; border-radius: 10px 10px 0 0;
        }
        #adv-replace-modal-header h3 { margin: 0; font-size: 1em; flex: 1; }
        #adv-replace-modal-header button {
            background: transparent; border: none; color: #fff;
            cursor: pointer; font-size: 0.88em; padding: 4px 8px; border-radius: 4px;
        }
        #adv-replace-modal-header button:hover { background: rgba(255,255,255,0.28); }
        #adv-tabs { display: flex; border-bottom: 2px solid #e0e0e0; background: #f7f4ff; }
        .adv-tab {
            padding: 8px 12px; background: none; border: none;
            border-bottom: 2px solid transparent; margin-bottom: -2px;
            cursor: pointer; font-size: 0.82em; color: #7e57c2;
        }
        .adv-tab:hover { color: #4527a0; background: #ede7f6; }
        .adv-tab.active { color: #4527a0; border-bottom-color: #4527a0; background: white; }
        #adv-replace-body { padding: 18px 20px; }
        .adv-panel { display: none; }
        .adv-panel.active { display: block; }
        .adv-field { margin-bottom: 12px; }
        .adv-field label {
            display: block; font-size: 0.8em; color: #555; margin-bottom: 4px;
        }
        .adv-field input[type="text"] {
            width: 100%; padding: 6px 9px; border: 1px solid #b39ddb; border-radius: 5px;
            font-size: 0.88em; box-sizing: border-box;
        }
        .adv-field input:focus { border-color: #4527a0; outline: none; box-shadow: 0 0 0 2px rgba(69,39,160,0.15); }
        .adv-desc {
            font-size: 0.76em; color: #888; margin-top: 6px; line-height: 1.5;
        }
        #adv-replace-footer {
            display: flex; align-items: center; gap: 8px;
            padding: 12px 20px; border-top: 1px solid #ede7f6; background: #f7f4ff;
            border-radius: 0 0 10px 10px;
        }
        #adv-replace-footer .btn-adv-run {
            background: #4527a0 !important; padding: 6px 16px !important; font-size: 0.84em !important;
        }
        #adv-replace-footer .btn-adv-run:hover { background: #311b92 !important; }
        #adv-replace-footer .btn-adv-cancel {
            background: #90a4ae !important; padding: 6px 12px !important; font-size: 0.84em !important;
        }
        #adv-replace-footer .btn-adv-undo {
            background: #90a4ae !important; padding: 6px 10px !important; font-size: 0.84em !important;
        }
        #adv-replace-footer .btn-adv-undo:hover { background: #546e7a !important; }
        #adv-msg { font-size: 0.78em; color: #388e3c; flex: 1; }
        #fmt-edit-section { padding: 12px 20px 14px; }
        #fmt-edit-section > .fmt-edit-label {
            display: block; font-size: 0.76em; color: #888; margin-bottom: 6px;
        }
        #fmt-textarea {
            width: 100%; height: 260px; padding: 10px 12px;
            border: 1px solid #90a4ae; border-radius: 6px;
            font-size: 0.9em; font-family: inherit; resize: vertical;
            box-sizing: border-box; line-height: 1.6;
        }
        #fmt-textarea:focus { border-color: #1976d2; outline: none; box-shadow: 0 0 0 2px rgba(25,118,210,0.15); }
        @media (max-width: 600px) {
            #fmt-modal-overlay { padding: 0; align-items: stretch; }
            #fmt-modal { border-radius: 0; max-width: 100%; min-height: 100dvh; }
            #fmt-modal-header { padding: 10px 14px; }
            #fmt-modal-header h2 { font-size: 0.92em; }
            #fmt-tools-bar { padding: 8px 12px; gap: 5px; }
            .ftb-sep { display: none; }
            .btn-ftb { padding: 5px 8px !important; font-size: 0.76em !important; }
            #ftb-findbar { padding: 6px 12px 8px; gap: 5px; }
            #ftb-findbar input[type="text"] { max-width: 130px; font-size: 0.82em; }
            #ftb-msg { display: none; }
            #fmt-edit-section { padding: 8px 12px 10px; }
            #fmt-textarea { height: 200px; padding: 8px; }
            #adv-replace-modal { border-radius: 0; width: 100%; max-width: 100%; }
            #adv-replace-overlay { align-items: flex-end; }
            #adv-replace-body { padding: 12px 14px; }
            #adv-replace-footer { padding: 8px 14px; }
            .adv-tab { padding: 7px 8px; font-size: 0.75em; }
        }
        #fmt-wrap-panel { display: none; background: #fafafa; border-bottom: 1px solid #e0e0e0; flex-shrink: 0; }
        #fmt-wrap-panel.open { display: block; }
        #fmt-wrap-header {
            display: flex; align-items: center; gap: 8px;
            padding: 8px 16px; background: #eceff1; border-bottom: 1px solid #e0e0e0;
        }
        #fmt-wrap-controls {
            display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1;
        }
        .fwp-ctrl-label { font-size: 0.78em; color: #555; white-space: nowrap; }
        #fwp-mode-btns { display: flex; gap: 3px; flex-wrap: wrap; }
        .fwp-mode-btn {
            background: #546e7a !important; color: #fff !important;
            border: none !important; border-radius: 4px !important;
            padding: 3px 9px !important; font-size: 0.76em !important; cursor: pointer !important;
        }
        .fwp-mode-btn:hover { background: #607d8b !important; }
        .fwp-mode-btn.active { background: #2e7d32 !important; font-weight: bold !important; }
        .fwp-mode-all { background: #6a1b9a !important; }
        .fwp-mode-all:hover { background: #4a148c !important; }
        .fwp-mode-all.active { background: #4a148c !important; font-weight: bold !important; }
        #fmt-wrap-legend {
            display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
            padding: 5px 16px; font-size: 0.76em; color: #555;
            border-bottom: 1px solid #e0e0e0;
        }
        .fwl-item { display: flex; align-items: center; gap: 4px; }
        .fwl-dot {
            width: 12px; height: 12px; border-radius: 2px; border: 1px solid;
            display: inline-block;
        }
        .fwl-hint { color: #999; font-style: italic; }
        #fmt-wrap-preview {
            max-height: 220px; overflow-y: auto; padding: 10px 16px;
            font-size: 14px; line-height: 1.7; white-space: pre-wrap;
            font-family: inherit;
        }
        /* 標籤底色固定是淺色，字也固定深色，深色視窗裡才看得見 */
        .fwp-newline-keep, .fwp-newline-merge, .fwp-newline-merge-len { color: #1b1f2d; }
        .fwp-newline-keep {
            display: inline-block; background: #e8f5e9; border: 1px solid #4caf50;
            border-radius: 3px; padding: 0 3px; margin: 1px; cursor: pointer;
            white-space: pre-wrap;
        }
        .fwp-newline-keep:hover { background: #c8e6c9; }
        .fwp-newline-merge {
            display: inline-block; background: #fff3e0; border: 1px solid #ff9800;
            border-radius: 3px; padding: 0 3px; margin: 1px; cursor: pointer;
            white-space: pre-wrap;
        }
        .fwp-newline-merge:hover { background: #ffe0b2; }
        .fwp-newline-merge-len {
            display: inline-block; background: #fff9c4; border: 1px solid #f9a825;
            border-radius: 3px; padding: 0 3px; margin: 1px; cursor: pointer;
            white-space: pre-wrap;
        }
        .fwp-newline-merge-len:hover { background: #fff176; }
        .fwp-blankline {
            display: block; height: 0.5em; width: 100%;
        }
        /* bt-only 按鈕預設隱藏，bt 自己 show */
        .shared-bt-only { display: none !important; }
        /* Dark theme support for modal */
        html[data-theme="dark"] #fmt-modal,
        html.fmt-page-dark #fmt-modal {
            background: #1e2130;
        }
        html[data-theme="dark"] #fmt-modal-header,
        html.fmt-page-dark #fmt-modal-header {
            background: #2c3145;
        }
        html[data-theme="dark"] #fmt-tools-bar,
        html[data-theme="dark"] #ftb-findbar,
        html.fmt-page-dark #fmt-tools-bar,
        html.fmt-page-dark #ftb-findbar {
            background: #252839;
            border-color: #363a52;
        }
        html[data-theme="dark"] #fmt-textarea,
        html.fmt-page-dark #fmt-textarea {
            background: #1a1d2e;
            border-color: #363a52;
            color: #eef2f9;
        }
        html[data-theme="dark"] #fmt-wrap-panel,
        html.fmt-page-dark #fmt-wrap-panel {
            background: #1e2130;
            border-color: #363a52;
        }
        html[data-theme="dark"] #fmt-wrap-header,
        html[data-theme="dark"] #fmt-wrap-legend,
        html.fmt-page-dark #fmt-wrap-header,
        html.fmt-page-dark #fmt-wrap-legend {
            background: #252839;
            border-color: #363a52;
            color: #c5cde0;
        }
        html.fmt-page-dark .fwp-ctrl-label,
        html.fmt-page-dark .fwl-hint { color: #a9b3c9; }
        html[data-theme="dark"] #adv-replace-modal,
        html.fmt-page-dark #adv-replace-modal {
            background: #1e2130;
        }
        html[data-theme="dark"] #adv-replace-footer,
        html[data-theme="dark"] #adv-tabs,
        html.fmt-page-dark #adv-replace-footer,
        html.fmt-page-dark #adv-tabs {
            background: #252839;
            border-color: #363a52;
        }
        html[data-theme="dark"] .adv-field input[type="text"],
        html.fmt-page-dark .adv-field input[type="text"] {
            background: #1a1d2e;
            border-color: #363a52;
            color: #eef2f9;
        }
        html[data-theme="dark"] .adv-field label,
        html[data-theme="dark"] .adv-desc,
        html[data-theme="dark"] .fmt-edit-label,
        html.fmt-page-dark .adv-field label,
        html.fmt-page-dark .adv-desc,
        html.fmt-page-dark .fmt-edit-label {
            color: #a9b3c9;
        }
        html[data-theme="dark"] #ftb-findbar input[type="text"],
        html.fmt-page-dark #ftb-findbar input[type="text"] {
            background: #1a1d2e;
            border-color: #363a52;
            color: #eef2f9;
        }
        html[data-theme="dark"] #fmt-wrap-preview,
        html.fmt-page-dark #fmt-wrap-preview {
            background: #1a1d2e;
            color: #eef2f9;
        }

    `;
    document.head.appendChild(style);
})();

// ════════════════════════════════════════════════════════════
//  格式調整 Modal — HTML 注入
// ════════════════════════════════════════════════════════════
(function injectModalHTML() {
    function _doInject() {
        if (document.getElementById('fmt-modal-overlay')) return;
        const div = document.createElement('div');
        div.innerHTML = `
    <div id="fmt-modal-overlay" role="dialog" aria-modal="true" aria-label="格式調整視窗" onclick="fmtOverlayClick(event)">
        <div id="fmt-modal">
            <div id="fmt-modal-header">
                <h2>📋 格式調整</h2>
                <button onclick="closeFmtModal()" aria-label="關閉">✕ 關閉</button>
            </div>
            <div id="fmt-tools-bar">
                <button class="btn-ftb btn-fmt-run" onclick="fmtRunClean()" title="自動整理試卷格式、中英加空格、清除答題框等">✨ 自動調整</button>
                <button class="btn-ftb btn-ftb-wrap" onclick="openWrapPanel()" title="分析並互動式預覽哪些換行可以合併">↵ 合併換行…</button>
                <button class="btn-ftb shared-bt-only" id="btn-ftb-qnum" onclick="btFmtLayoutQuestions()" title="題號統一成「1. 」；語詞題去掉「。」、依每行方數排在同一行，一題不拆兩行；套用後中文字的點字保持不變" style="background:#546e7a!important;">🔢 題號排版</button>
                <button class="btn-ftb shared-bt-only" id="btn-ftb-music" onclick="btInsertMusicBlock()" title="在游標處插入樂譜區塊：在【樂譜】和【/樂譜】之間寫 ABC 記譜，輸出時換成點字樂譜（BANA Music Braille Code 2015），方數照每行方數" style="background:#546e7a!important;">🎼 樂譜區塊</button>
                <button class="btn-ftb shared-bt-only" id="btn-ftb-braille" onclick="fmtToggleBrailleInput()" title="切換點字六點直接輸入模式（Ctrl+B）" style="background:#5c6bc0!important;">⠿ 點字輸入</button>
                <div class="ftb-sep"></div>
                <button class="btn-ftb" id="btn-ftb-replace" style="background:#1976d2!important;" onclick="ftbToggleFindbar()" title="搜尋並取代文字">🔍 取代</button>
                <button class="btn-ftb" style="background:#6a1b9a!important;" onclick="openAdvReplace()" title="替換頭尾、刪除包圍內容等進階功能">✦ 進階</button>
                <div class="ftb-sep"></div>
                <button class="btn-ftb btn-ftb-undo" onclick="fmtUndo()" title="復原上一步">↩</button>
                <div style="flex:1;"></div>
                <button class="btn-ftb btn-fmt-apply" onclick="fmtApplyAndClose()" title="套用內容並關閉">✔ 套用</button>
                <button class="btn-ftb btn-fmt-cancel" onclick="closeFmtModal()" title="捨棄變更並關閉">✕ 取消</button>
            </div>
            <details id="fmt-clean-opts">
                <summary>✨ 自動調整選項</summary>
                <div class="fco-list">
                    <label><input type="checkbox" data-opt="rmAns" checked> 清除題號旁的作答括號（不勾：統一成「1. ( ) 題目」）</label>
                    <label><input type="checkbox" data-opt="paraIndent" checked> 段首空兩方（閱讀測驗的段落）</label>
                    <label><input type="checkbox" data-opt="rmSeparator" checked> 移除分隔線（-----）</label>
                    <label><input type="checkbox" data-opt="rmPageNum" checked> 移除頁碼</label>
                    <label><input type="checkbox" data-opt="rmNotice" checked> 移除「(請接續下一張試題)」這類提示</label>
                    <label><input type="checkbox" data-opt="rmHeader"> 移除抬頭（學校考試名稱、班級座號姓名欄）</label>
                </div>
            </details>
            <div id="ftb-findbar">
                <input type="text" id="ftb-find" placeholder="搜尋…" aria-label="搜尋文字">
                <span class="ftb-arrow">→</span>
                <input type="text" id="ftb-replace" placeholder="取代為（空白＝刪除）" aria-label="取代文字">
                <button class="btn-ftb-go" onclick="ftbSimpleReplace()">取代</button>
                <span id="ftb-msg"></span>
                <button class="btn-ftb-close" onclick="ftbToggleFindbar()" aria-label="關閉取代列">✕</button>
            </div>
            <div id="fmt-wrap-panel">
                <div id="fmt-wrap-header">
                    <span style="font-weight:bold;font-size:0.88em;white-space:nowrap;">🔍 合併強制換行</span>
                    <div id="fmt-wrap-controls">
                        <div id="fwp-mode-btns" role="group" aria-label="合併模式">
                            <button class="fwp-mode-btn" data-mode="conservative" aria-pressed="false" onclick="fwpSetMode(this)">保守</button>
                            <button class="fwp-mode-btn active" data-mode="standard" aria-pressed="true" onclick="fwpSetMode(this)">標準</button>
                            <button class="fwp-mode-btn" data-mode="aggressive" aria-pressed="false" onclick="fwpSetMode(this)">積極</button>
                            <button class="fwp-mode-btn fwp-mode-all" data-mode="all" aria-pressed="false" onclick="fwpSetMode(this)" title="移除所有換行，整份文字合成一行">全部合併</button>
                        </div>
                        <span id="fwp-linelen-wrap" style="display:flex;align-items:center;gap:4px;">
                            <label class="fwp-ctrl-label" for="fwp-linelen">行長：</label>
                            <input type="number" id="fwp-linelen" value="25" min="5" max="80" oninput="fwpRefresh()" style="width:48px;padding:3px 5px;border:1px solid #ccc;border-radius:4px;font-size:0.82em;" title="字元數閾值（積極模式用）">
                        </span>
                        <button class="btn-ftb" style="background:#388e3c!important;" onclick="fwpApply()">✔ 套用</button>
                        <button class="btn-ftb btn-ftb-undo" onclick="closeWrapPanel()" title="取消，不做變更">✕</button>
                    </div>
                </div>
                <div id="fmt-wrap-legend">
                    <span class="fwl-item"><span class="fwl-dot" style="background:#e8f5e9;border-color:#4caf50;"></span>保留</span>
                    <span class="fwl-item"><span class="fwl-dot" style="background:#fff3e0;border-color:#ff9800;"></span>合併（標點）</span>
                    <span class="fwl-item"><span class="fwl-dot" style="background:#fff9c4;border-color:#f9a825;"></span>合併（行長）</span>
                    <span class="fwl-item fwl-hint">點擊標籤可手動切換</span>
                    <span id="fwp-stat" style="margin-left:auto;font-size:0.78em;color:#888;"></span>
                </div>
                <div id="fmt-wrap-preview" aria-label="換行合併預覽" tabindex="0"></div>
            </div>
            <div id="fmt-edit-section">
                <span class="fmt-edit-label">✏️ 預覽 / 手動編輯（完成後按「套用並關閉」）</span>
                <textarea id="fmt-textarea" spellcheck="false"></textarea>
            </div>
        </div>
    </div>

    <div id="adv-replace-overlay" role="dialog" aria-modal="true" aria-label="進階取代" onclick="advOverlayClick(event)">
        <div id="adv-replace-modal">
            <div id="adv-replace-modal-header">
                <h3>✦ 進階取代</h3>
                <button onclick="closeAdvReplace()" aria-label="關閉">✕</button>
            </div>
            <div id="adv-tabs" role="tablist">
                <button class="adv-tab active" role="tab" data-panel="adv-p-replace" onclick="advSwitchTab(this)">單一取代</button>
                <button class="adv-tab" role="tab" data-panel="adv-p-startend" onclick="advSwitchTab(this)">替換頭尾</button>
                <button class="adv-tab" role="tab" data-panel="adv-p-del-enc" onclick="advSwitchTab(this)">刪除包圍內容</button>
                <button class="adv-tab" role="tab" data-panel="adv-p-del-mid" onclick="advSwitchTab(this)">刪除中間</button>
            </div>
            <div id="adv-replace-body">
                <div id="adv-p-replace" class="adv-panel active">
                    <div class="adv-field">
                        <label>搜尋文字</label>
                        <input type="text" id="adv-find" placeholder="要尋找的文字">
                    </div>
                    <div class="adv-field">
                        <label>取代為（空白＝刪除）</label>
                        <input type="text" id="adv-rep" placeholder="取代後的文字">
                    </div>
                    <div class="adv-desc">支援純文字取代，區分大小寫。</div>
                </div>
                <div id="adv-p-startend" class="adv-panel">
                    <div class="adv-field">
                        <label>原始開頭文字</label>
                        <input type="text" id="adv-se-os" placeholder="每行原來的開頭">
                    </div>
                    <div class="adv-field">
                        <label>取代開頭為</label>
                        <input type="text" id="adv-se-ns" placeholder="新的開頭（空白＝刪除）">
                    </div>
                    <div class="adv-field">
                        <label>原始結尾文字</label>
                        <input type="text" id="adv-se-oe" placeholder="每行原來的結尾">
                    </div>
                    <div class="adv-field">
                        <label>取代結尾為</label>
                        <input type="text" id="adv-se-ne" placeholder="新的結尾（空白＝刪除）">
                    </div>
                    <div class="adv-desc">只處理符合條件的行，其他行保留不動。</div>
                </div>
                <div id="adv-p-del-enc" class="adv-panel">
                    <div class="adv-field">
                        <label>包圍開頭</label>
                        <input type="text" id="adv-de-pre" placeholder="例如 【">
                    </div>
                    <div class="adv-field">
                        <label>包圍結尾</label>
                        <input type="text" id="adv-de-suf" placeholder="例如 】">
                    </div>
                    <div class="adv-desc">刪除所有在「開頭」與「結尾」之間的內容（含標記本身）。</div>
                </div>
                <div id="adv-p-del-mid" class="adv-panel">
                    <div class="adv-field">
                        <label>前段結尾</label>
                        <input type="text" id="adv-dm-pre" placeholder="例如 第">
                    </div>
                    <div class="adv-field">
                        <label>後段開頭</label>
                        <input type="text" id="adv-dm-suf" placeholder="例如 題">
                    </div>
                    <div class="adv-desc">刪除「前段結尾」與「後段開頭」之間的文字（保留兩端標記）。</div>
                </div>
            </div>
            <div id="adv-replace-footer">
                <span id="adv-msg"></span>
                <button class="btn-adv-undo" onclick="fmtUndo()">↩ 復原</button>
                <button class="btn-adv-cancel" onclick="closeAdvReplace()">取消</button>
                <button class="btn-adv-run" onclick="advExecute()">▶ 執行</button>
            </div>
        </div>
    </div>`;
        document.body.appendChild(div.firstElementChild);
        document.body.appendChild(div.firstElementChild);
    }
    if (document.body) { _doInject(); }
    else { document.addEventListener('DOMContentLoaded', _doInject); }
})();

// ════════════════════════════════════════════════════════════
//  格式調整 Modal — JS（IIFE，參數化 taId 和 getOpts）
//  openFormatModal(taId, onApply, getOpts)
//    taId:     來源/目標 textarea id
//    onApply:  套用後 callback（可為 null）
//    getOpts:  回傳 cleanExamText opts 的函式（null = 全開）
// ════════════════════════════════════════════════════════════
(function() {
    var _undoStack = [];
    var _origSnapshot = '';
    var _applied = false;
    var _targetTA = null;     // 目前開啟 modal 對應的 textarea id
    var _onApply  = null;     // 套用後 callback
    var _getOpts  = null;     // opts getter

    // 視窗深淺色跟著頁面：各頁沒設 data-theme 時的預設不同（點字數學是深色、其他頁是淺色），
    // 所以沒設時看頁面背景實際的亮度
    function syncFmtTheme() {
        var root = document.documentElement, t = root.getAttribute('data-theme'), dark = t === 'dark';
        if (!t) {
            var m = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g);
            dark = !!m && (m.length < 4 || +m[3] > 0) && (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) < 128;
        }
        root.classList.toggle('fmt-page-dark', dark);
    }

    // 自動調整選項（視窗裡的勾選框），記在這台電腦的瀏覽器
    var FCO_KEY = 'vi-fmt-clean-opts';
    function fmtCleanOpts() {
        var opts = {};
        document.querySelectorAll('#fmt-clean-opts input[data-opt]').forEach(function(cb) {
            opts[cb.dataset.opt] = cb.checked;
        });
        return opts;
    }
    function fmtCleanOptsInit() {
        if (fmtCleanOptsInit.done) return;
        fmtCleanOptsInit.done = true;
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(FCO_KEY) || 'null'); } catch(e) {}
        document.querySelectorAll('#fmt-clean-opts input[data-opt]').forEach(function(cb) {
            if (saved && typeof saved[cb.dataset.opt] === 'boolean') cb.checked = saved[cb.dataset.opt];
            cb.addEventListener('change', function() {
                try { localStorage.setItem(FCO_KEY, JSON.stringify(fmtCleanOpts())); } catch(e) {}
            });
        });
    }

    function pushUndo() {
        var ta = document.getElementById('fmt-textarea');
        _undoStack.push(ta.value);
        if (_undoStack.length > 30) _undoStack.shift();
    }

    // 給各頁的工具改視窗裡的文字（可以 ↩ 復原），例：文字轉點字的題號排版
    window.fmtTransform = function(fn) {
        var ta = document.getElementById('fmt-textarea');
        if (!ta) return;
        var next = fn(ta.value);
        if (typeof next !== 'string' || next === ta.value) return;
        pushUndo();
        ta.value = next;
    };

    window.fmtUndo = function() {
        if (_undoStack.length === 0) { showFtbMsg('沒有可復原的操作'); return; }
        var ta = document.getElementById('fmt-textarea');
        ta.value = _undoStack.pop();
        showFtbMsg('已復原');
        showAdvMsg('已復原');
    };

    function isDirty() {
        var ta = document.getElementById('fmt-textarea');
        return ta && ta.value !== _origSnapshot;
    }

    function showFtbMsg(msg) {
        var el = document.getElementById('ftb-msg');
        if (el) { el.textContent = msg; setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 2500); }
    }
    function showAdvMsg(msg) {
        var el = document.getElementById('adv-msg');
        if (el) { el.textContent = msg; setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 2500); }
    }

    // ── 合併換行面板 ──
    var _fwpMode = 'standard';
    var _fwpDecisions = [];

    window.fwpSetMode = function(btn) {
        _fwpMode = btn.dataset.mode;
        document.querySelectorAll('.fwp-mode-btn').forEach(b => {
            const sel = b === btn;
            b.classList.toggle('active', sel);
            b.setAttribute('aria-pressed', String(sel));
        });
        fwpRefresh();
    };

    window.fwpRefresh = function() {
        var ta = document.getElementById('fmt-textarea');
        if (!ta) return;
        var lines = ta.value.split('\n');
        var threshold = parseInt(document.getElementById('fwp-linelen').value) || 25;
        _fwpDecisions = [];

        var preview = document.getElementById('fmt-wrap-preview');
        if (!preview) return;
        preview.innerHTML = '';

        var mergeCount = 0;
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            var nextLine = lines[i + 1];
            var decision = 'keep';

            if (i < lines.length - 1) {
                if (_fwpMode === 'all') {
                    decision = line.trim() === '' ? 'keep' : 'merge';
                } else {
                    var endsNoPunct = line.length > 0 && !/[。？！…、，,.:!?\s]$/.test(line);
                    var nextNotBlank = nextLine && nextLine.trim() !== '';
                    var nextNotSect  = nextLine && !/^[一二三四五六七八九十\d]/.test(nextLine.trim());
                    var nextNotOpt   = nextLine && !/^\([A-D]\)/.test(nextLine.trim());

                    if (_fwpMode === 'conservative') {
                        decision = (endsNoPunct && nextNotBlank && nextNotSect && nextNotOpt &&
                                    /[a-zA-Z\u4e00-\u9fff]$/.test(line)) ? 'merge' : 'keep';
                    } else if (_fwpMode === 'standard') {
                        decision = (endsNoPunct && nextNotBlank && nextNotSect && nextNotOpt) ? 'merge' : 'keep';
                    } else if (_fwpMode === 'aggressive') {
                        decision = (line.trim() !== '' && nextNotBlank && nextNotSect && nextNotOpt &&
                                    line.length < threshold) ? 'merge-len' : (
                                   (endsNoPunct && nextNotBlank && nextNotSect && nextNotOpt) ? 'merge' : 'keep');
                    }
                }
            }

            if (decision !== 'keep' && line.trim() !== '') mergeCount++;
            _fwpDecisions.push(decision);

            var span = document.createElement('span');
            if (line.trim() === '' && decision === 'keep') {
                span.className = 'fwp-blankline';
            } else {
                span.className = decision === 'keep'     ? 'fwp-newline-keep' :
                                 decision === 'merge-len' ? 'fwp-newline-merge-len' : 'fwp-newline-merge';
                span.textContent = line || ' ';
                var tag = document.createElement('span');
                tag.textContent = decision === 'keep' ? ' ↵保留' : ' ↵合併';
                tag.style.cssText = 'font-size:0.72em;padding:1px 5px;border-radius:3px;margin-left:4px;vertical-align:middle;font-weight:600;background:' + (decision==='keep'?'#4caf50':'#ff9800') + ';color:#fff;';
                span.appendChild(tag);
                span.dataset.idx = i;
                span.title = decision === 'keep' ? '保留換行（點擊切換）' : '將合併到下一行（點擊切換）';
                span.addEventListener('click', fwpToggle);
            }
            preview.appendChild(span);
            if (decision === 'keep') preview.appendChild(document.createTextNode('\n'));
        }

        var stat = document.getElementById('fwp-stat');
        if (stat) stat.textContent = mergeCount > 0 ? '將合併 ' + mergeCount + ' 個換行' : '無需合併';
    };

    function fwpToggle(e) {
        var idx = parseInt(e.currentTarget.dataset.idx);
        if (_fwpDecisions[idx] === 'keep') {
            _fwpDecisions[idx] = 'merge';
        } else {
            _fwpDecisions[idx] = 'keep';
        }
        var span = e.currentTarget;
        span.className = _fwpDecisions[idx] === 'keep' ? 'fwp-newline-keep' : 'fwp-newline-merge';
        span.title = _fwpDecisions[idx] === 'keep' ? '保留換行（點擊切換）' : '將合併到下一行（點擊切換）';
        var existingTag = span.querySelector('span');
        if (existingTag) {
            existingTag.textContent = _fwpDecisions[idx] === 'keep' ? ' ↵保留' : ' ↵合併';
            existingTag.style.background = _fwpDecisions[idx] === 'keep' ? '#4caf50' : '#ff9800';
        }
        var stat = document.getElementById('fwp-stat');
        var mergeCount = _fwpDecisions.filter(d => d !== 'keep').length;
        if (stat) stat.textContent = mergeCount > 0 ? '將合併 ' + mergeCount + ' 個換行' : '無需合併';
    }

    window.fwpApply = function() {
        var ta = document.getElementById('fmt-textarea');
        if (!ta) return;
        pushUndo();
        var lines = ta.value.split('\n');
        var result = [];
        for (var i = 0; i < lines.length; i++) {
            if (_fwpDecisions[i] && _fwpDecisions[i] !== 'keep' && i < lines.length - 1) {
                result.push(lines[i] + (lines[i].trim() && lines[i+1].trim() ? '' : ''));
                lines[i+1] = (lines[i] + lines[i+1]).trim() ? lines[i] + lines[i+1] : lines[i+1];
                // 直接合併：當前行加上下一行
                result[result.length - 1] = lines[i];
                lines[i + 1] = lines[i] + lines[i + 1];
                // 簡化：累積到下一行
                continue;
            }
            result.push(lines[i]);
        }
        // 重新做一次正確合併
        var lines2 = ta.value.split('\n');
        var out = '';
        for (var j = 0; j < lines2.length; j++) {
            if (_fwpDecisions[j] && _fwpDecisions[j] !== 'keep' && j < lines2.length - 1) {
                out += lines2[j];
            } else {
                out += lines2[j] + (j < lines2.length - 1 ? '\n' : '');
            }
        }
        ta.value = out;
        window._fwpLastDecisions = _fwpDecisions.slice(); // 供呼叫端反推輸入
        showFtbMsg('已套用合併');
        closeWrapPanel();
    };

    window.openWrapPanel = function() {
        var panel = document.getElementById('fmt-wrap-panel');
        if (!panel) return;
        if (panel.classList.contains('open')) { closeWrapPanel(); return; }
        var btn = document.querySelector('.btn-ftb-wrap');
        if (btn) btn.classList.add('active');
        panel.classList.add('open');
        fwpRefresh();
    };

    window.closeWrapPanel = function() {
        var panel = document.getElementById('fmt-wrap-panel');
        if (panel) panel.classList.remove('open');
        var btn = document.querySelector('.btn-ftb-wrap');
        if (btn) btn.classList.remove('active');
    };

    // ── 取代 findbar ──
    window.ftbToggleFindbar = function() {
        var bar = document.getElementById('ftb-findbar');
        if (!bar) return;
        var opening = !bar.classList.contains('open');
        bar.classList.toggle('open');
        if (opening) {
            setTimeout(function() {
                var f = document.getElementById('ftb-find');
                if (f) { f.focus(); f.select(); }
            }, 60);
            var fi = document.getElementById('ftb-find');
            if (fi) fi.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') { e.preventDefault(); ftbSimpleReplace(); }
            }, { once: false });
        }
    };

    window.ftbSimpleReplace = function() {
        var findVal    = (document.getElementById('ftb-find')    || {}).value || '';
        var replaceVal = (document.getElementById('ftb-replace') || {}).value || '';
        if (!findVal) { showFtbMsg('請輸入搜尋文字'); return; }
        var ta = document.getElementById('fmt-textarea');
        if (!ta) return;
        pushUndo();
        var orig = ta.value;
        var escaped = findVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        var count = (orig.match(new RegExp(escaped, 'g')) || []).length;
        if (count === 0) { showFtbMsg('找不到符合的文字'); return; }
        ta.value = orig.replace(new RegExp(escaped, 'g'), replaceVal);
        showFtbMsg('已取代 ' + count + ' 處');
    };

    function escRe(s) {
        return (s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // ── 主 Modal 開關 ──
    window.openFormatModal = function(taId, onApply, getOpts, modalOpts) {
        _targetTA = taId || 'input-text';
        _onApply  = onApply  || null;
        _getOpts  = getOpts  || null;
        window._fwpLastDecisions = null;
        var src = (document.getElementById(_targetTA) || {}).value || '';
        var fmtTA = document.getElementById('fmt-textarea');
        if (!fmtTA) return;
        fmtCleanOptsInit();
        syncFmtTheme();
        fmtTA.value = src;
        _origSnapshot = src;
        _applied = false;
        _undoStack = [];
        var bar = document.getElementById('ftb-findbar');
        if (bar) bar.classList.remove('open');
        var fi = document.getElementById('ftb-find');
        var fr = document.getElementById('ftb-replace');
        var fm = document.getElementById('ftb-msg');
        if (fi) fi.value = '';
        if (fr) fr.value = '';
        if (fm) fm.textContent = '';
        closeWrapPanel();
        var btnAuto = document.querySelector('.btn-fmt-run');
        if (btnAuto) btnAuto.style.display = (modalOpts && modalOpts.noAutoClean) ? 'none' : '';
        var overlay = document.getElementById('fmt-modal-overlay');
        if (overlay) overlay.classList.add('open');
        setTimeout(function() { if (fmtTA) fmtTA.focus(); }, 80);
    };

    function _doClose() {
        var overlay = document.getElementById('fmt-modal-overlay');
        if (overlay) overlay.classList.remove('open');
        var btnAuto = document.querySelector('.btn-fmt-run');
        if (btnAuto) btnAuto.style.display = ''; // 還原，不影響其他工具
        closeWrapPanel();
    }

    window.closeFmtModal = function(force) {
        if (!force && isDirty()) {
            if (!confirm('內容已修改但尚未套用，確定要放棄變更並關閉嗎？')) return;
        }
        _doClose();
    };

    window.fmtOverlayClick = function(e) {
        if (e.target === document.getElementById('fmt-modal-overlay')) closeFmtModal();
    };

    window.fmtRunClean = function() {
        pushUndo();
        var ta = document.getElementById('fmt-textarea');
        if (!ta) return;
        var opts = fmtCleanOpts();
        if (typeof _getOpts === 'function') Object.assign(opts, _getOpts());
        ta.value = cleanExamText(ta.value, opts);
        showFtbMsg('自動調整完成');
    };

    window.fmtApplyAndClose = function() {
        var result = (document.getElementById('fmt-textarea') || {}).value;
        var target = document.getElementById(_targetTA);
        if (target) target.value = result;
        _applied = true;
        if (typeof _onApply === 'function') _onApply();
        _doClose();
    };

    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            var advOpen = (document.getElementById('adv-replace-overlay') || {}).classList;
            if (advOpen && advOpen.contains('open')) { closeAdvReplace(); return; }
            var fmtOpen = (document.getElementById('fmt-modal-overlay') || {}).classList;
            if (fmtOpen && fmtOpen.contains('open')) { closeFmtModal(); return; }
        }
    });

    // ── 進階取代 ──
    if (!window.openAdvReplace) window.openAdvReplace = function() {
        var o = document.getElementById('adv-replace-overlay');
        if (o) o.classList.add('open');
    };
    if (!window.closeAdvReplace) window.closeAdvReplace = function() {
        var o = document.getElementById('adv-replace-overlay');
        if (o) o.classList.remove('open');
    };
    window.advOverlayClick = function(e) {
        if (e.target === document.getElementById('adv-replace-overlay')) closeAdvReplace();
    };
    if (!window.advSwitchTab) window.advSwitchTab = function(btn) {
        document.querySelectorAll('.adv-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.adv-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        var panel = document.getElementById(btn.dataset.panel);
        if (panel) panel.classList.add('active');
    };

    if (!window.advExecute) window.advExecute = function() {
        var ta = document.getElementById('fmt-textarea');
        if (!ta) return;
        var activeTab = document.querySelector('.adv-tab.active');
        var panelId = activeTab ? activeTab.dataset.panel : '';
        var text = ta.value;
        var count = 0;

        pushUndo();

        if (panelId === 'adv-p-replace') {
            var find = (document.getElementById('adv-find') || {}).value || '';
            var rep  = (document.getElementById('adv-rep')  || {}).value || '';
            if (!find) { showAdvMsg('請輸入搜尋文字'); return; }
            var escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            count = (text.match(new RegExp(escaped, 'g')) || []).length;
            text = text.replace(new RegExp(escaped, 'g'), rep);
            showAdvMsg(count > 0 ? '已取代 ' + count + ' 處' : '找不到符合的文字');

        } else if (panelId === 'adv-p-startend') {
            var os = (document.getElementById('adv-se-os') || {}).value || '';
            var ns = (document.getElementById('adv-se-ns') || {}).value || '';
            var oe = (document.getElementById('adv-se-oe') || {}).value || '';
            var ne = (document.getElementById('adv-se-ne') || {}).value || '';
            text = text.split('\n').map(function(line) {
                var l = line;
                if (os && l.startsWith(os)) { l = ns + l.slice(os.length); count++; }
                if (oe && l.endsWith(oe))   { l = l.slice(0, l.length - oe.length) + ne; count++; }
                return l;
            }).join('\n');
            showAdvMsg(count > 0 ? '已處理 ' + count + ' 處' : '找不到符合條件的行');

        } else if (panelId === 'adv-p-del-enc') {
            var pre = (document.getElementById('adv-de-pre') || {}).value || '';
            var suf = (document.getElementById('adv-de-suf') || {}).value || '';
            if (!pre || !suf) { showAdvMsg('請輸入包圍開頭和結尾'); return; }
            var re = new RegExp(escRe(pre) + '[\\s\\S]*?' + escRe(suf), 'g');
            count = (text.match(re) || []).length;
            text = text.replace(re, '');
            showAdvMsg(count > 0 ? '已刪除 ' + count + ' 處包圍內容' : '找不到符合範圍');

        } else if (panelId === 'adv-p-del-mid') {
            var dpre = (document.getElementById('adv-dm-pre') || {}).value || '';
            var dsuf = (document.getElementById('adv-dm-suf') || {}).value || '';
            if (!dpre || !dsuf) { showAdvMsg('請輸入前段結尾和後段開頭'); return; }
            var re2 = new RegExp('(' + escRe(dpre) + ')[\\s\\S]*?(' + escRe(dsuf) + ')', 'g');
            count = (text.match(re2) || []).length;
            text = text.replace(re2, '$1$2');
            showAdvMsg(count > 0 ? '已清空 ' + count + ' 處中間內容' : '找不到符合範圍');
        }

        ta.value = text;
    };

    // bt-only 點字輸入按鈕（shared.js 不實作，bt 自己 override）
    if (!window.fmtToggleBrailleInput) {
        window.fmtToggleBrailleInput = function() {};
    }

})();

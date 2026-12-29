// 算式裡的冒號還是比號（docs/notes/bt-nemeth-text.md「算式裡的冒號」，2026-12-27 使用者定）
// 數學點字（nemeth_converter.html）和算式報讀（math-speech.js）共用，點字和念法才會一致。
// 算式裡的 :、：、\colon 預設是比號，時間、名稱、函數、集合、頭尾的才是冒號。
// 對外：window.vitoolsMathColon = { COLON_CH, resolveColons, forSpeech }
(function () {
  'use strict';

  // 冒號換成的私用字（數學點字頁的 symMap 寫 _3）；比號換成 \ratio
  var COLON_CH='\uE03A';
  function resolveColons(tex){
    if(!/[:：∶]|\\colon/.test(tex))return tex;
    // \text{…}、\ce{…}、\begin{array}{c:c} 的欄位設定不判斷，先收起來
    var kept=[];
    var s=tex.replace(/\\(?:text|mathrm|operatorname|ce)\s*\{(?:[^{}]|\{[^{}]*\})*\}|\\begin\s*\{\w+\*?\}\s*\{[^{}]*\}/g,function(m){kept.push(m);return '\uE100'+String.fromCharCode(0xE200+kept.length-1);});
    s=s.replace(/\\colon(?![A-Za-z])\s*/g,':').replace(/：/g,':').replace(/\{\s*:\s*\}/g,':')
       .replace(/:\s*:/g,'\\proportion ').replace(/∶/g,'\\ratio ')
       .replace(/:(\s*=)/g,COLON_CH+'$1');   // := 定義
    var pos=[],i;
    for(i=0;i<s.length;i++)if(s[i]===':')pos.push(i);
    var isColon={}, bare=function(t){return t.replace(/\\left(?![A-Za-z])|\\right(?![A-Za-z])|\\[,;:! ]|[\s{}]/g,'');};
    // 時間：1～2 位數:兩位數（:兩位數），時不超過 24、分秒不超過 59；空格不算（辨識結果會寫 11 : 00）
    var times=[],m,re=/(^|[^\d.:\s{}])[\s{}]*(\d{1,2}(?:[\s{}]*:[\s{}]*\d{2}){1,2})(?![\d.]|[\s{}]*[:\d]|\s*\\ratio)/g;
    while((m=re.exec(s))){
      var st=m.index+m[0].length-m[2].length, p=m[2].replace(/[\s{}]/g,'').split(':');
      if(+p[0]<=24&&p.slice(1).every(function(x){return +x<=59;}))
        times.push({st:st,en:st+m[2].length,sure:p.some(function(x){return /^0\d$/.test(x);})});
      re.lastIndex=st+m[2].length;
    }
    for(i=1;i<times.length;i++)if(/^[+\-−~～]$/.test(bare(s.slice(times[i-1].en,times[i].st))))times[i].sure=true;
    // 有一個確定是時間，同一條算式裡長得像時間的都是（3:15+1:30=4:45）
    if(times.some(function(t){return t.sure;}))times.forEach(function(t){
      pos.forEach(function(k){if(k>=t.st&&k<t.en)isColon[k]=1;});});
    // 集合 \{x: x>0\}：大括號裡第一個冒號，左邊是字母開頭（\{\begin{cases} 的聯立方程式不是）
    var setRe=/\\\{((?:(?!\\\{|\\\})[\s\S])*)\\\}/g;
    while((m=setRe.exec(s))){
      var c=m[1].indexOf(':');
      if(c>0&&/^[A-Za-z(]/.test(bare(m[1]))&&!/\uE100/.test(m[1].slice(0,c)))isColon[m.index+2+c]=1;
    }
    // 名稱：以最外層的逗號、分號、換列、對齊記號分段，整段只有一個冒號
    var segs=[],from=0,depth=0;
    for(i=0;i<=s.length;i++){
      var ch=s[i];
      if(ch==='\\'&&s[i+1]!=='\\'){i++;continue;}
      if(ch==='('||ch==='['||ch==='{')depth++;
      else if(ch===')'||ch===']'||ch==='}')depth--;
      if(i===s.length||ch==='\\'||(depth<=0&&/[,，;；&]/.test(ch))){segs.push([from,i]);if(ch==='\\')i++;from=i+1;}
    }
    segs.forEach(function(g){
      var ks=pos.filter(function(k){return k>=g[0]&&k<g[1];});
      if(ks.length!==1)return;
      var k=ks[0], L=bare(s.slice(g[0],k)).replace(/^\\c(?![a-z])/,''), raw=s.slice(k+1,g[1]), R=bare(raw);   // 找指令要用 raw：去掉空格後 \to B 會黏成 \toB
      var sub='(?:_(?:\\\\[a-z]+|[A-Za-z0-9]+))?\'*$';
      // 直線、圓的名稱 L: ax+by=4：等號左邊要有 x 或 y（A:B=2:3、A:B=x 是比）
      if(new RegExp('^(?:[A-Z]|\\\\Gamma|\\\\ell)'+sub).test(L)&&/=/.test(raw)&&/[xy]/.test(raw.split('=')[0].replace(/\\[A-Za-z]+/g,'')))isColon[k]=1;
      // 函數 f: A \to B、f:(x,y)
      if(new RegExp('^(?:[A-Za-z]|\\\\[a-z]+)'+sub).test(L)&&(/\\(?:to|rightarrow|mapsto|longrightarrow)(?![A-Za-z])/.test(raw)||/^\([^()]*,[^()]*\)$/.test(R)))isColon[k]=1;
    });
    // 算式最前面、最後面；同一條還有別的比號時照比號（辨識切斷的 a:2=b:3=c:）
    if(pos.length){
      var first=pos[0], last=pos[pos.length-1];
      var ends=pos.filter(function(k){return (k===first&&!bare(s.slice(0,k)))||(k===last&&!bare(s.slice(k+1)));});
      if(ends.length===pos.filter(function(k){return !isColon[k];}).length)ends.forEach(function(k){isColon[k]=1;});
    }
    var out='';
    for(i=0;i<s.length;i++)out+=s[i]!==':'?s[i]:isColon[i]?COLON_CH:'\\ratio ';
    return out.replace(/\uE100([\uE200-\uF8FF])/g,function(m,c){return kept[c.charCodeAt(0)-0xE200];});
  }

  // 給 MathJax → MathCAT 念的 LaTeX：比號 ∶ 念「比」；冒號放進 \text，MathCAT 才念「冒號」（算式裡裸的 : 它一律念「比」）。
  // \ratio、\proportion 直接換成字元，頁面的 MathJax 不必有這兩個巨集
  function forSpeech(tex){
    return resolveColons(tex).replace(/\uE03A/g,'\\text{:}')
      .replace(/\\ratio(?![A-Za-z])/g,'\\mathrel{∶}').replace(/\\proportion(?![A-Za-z])/g,'\\mathrel{∷}');
  }

  window.vitoolsMathColon = { COLON_CH: COLON_CH, resolveColons: resolveColons, forSpeech: forSpeech };
})();

/* RGN_IELTS · mock tests: read answer keys out of HTML tests, make answer-free copies, take out audio,
   band conversion, and the helper script that runs inside a test during the exam. */
(function () {
  "use strict";

  /* ---------- find object literals like  const ANSWER_KEY = { … }  ---------- */
  function literals(src) {
    const out = [], re = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\{/g;
    let m;
    while ((m = re.exec(src))) {
      const start = m.index + m[0].length - 1;
      let i = start, depth = 0, q = null;
      for (; i < src.length; i++) {
        const c = src[i];
        if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
        if (c === '"' || c === "'" || c === "`") { q = c; continue; }
        if (c === "/" && src[i + 1] === "/") { const e = src.indexOf("\n", i); i = e < 0 ? src.length : e; continue; }
        if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? src.length : e + 1; continue; }
        if (c === "{") depth++;
        else if (c === "}") { depth--; if (depth === 0) break; }
      }
      if (depth === 0 && i < src.length) out.push({ name: m[1], start, end: i + 1, text: src.slice(start, i + 1) });
      re.lastIndex = start + 1;
    }
    return out;
  }

  /* evaluate the literals in a sealed sandbox (no access to this site) and get plain data back */
  const SHIM_SRC = "<script>try{window.localStorage.length}catch(e){try{Object.defineProperty(window,\"localStorage\",{value:{getItem:function(){return null},setItem:function(){},removeItem:function(){},clear:function(){}},configurable:true})}catch(e2){}}<\/script>";
  function evalSandboxed(texts) {
    return new Promise((resolve) => {
      const f = document.createElement("iframe");
      f.setAttribute("sandbox", "allow-scripts");
      f.style.display = "none";
      const done = (v) => { window.removeEventListener("message", on); f.remove(); resolve(v); };
      const on = (e) => { if (e.source === f.contentWindow && e.data && e.data.rgnLit) done(e.data.rgnLit); };
      window.addEventListener("message", on);
      const payload = JSON.stringify(texts).replace(/</g, "\\u003c");
      f.srcdoc = SHIM_SRC + `<script>var T=${payload},R=[];for(var i=0;i<T.length;i++){try{var o=(0,eval)("("+T[i]+")");R.push(JSON.parse(JSON.stringify(o)))}catch(e){R.push(null)}}parent.postMessage({rgnLit:R},"*")<\/script>`;
      document.body.appendChild(f);
      setTimeout(() => done(texts.map(() => null)), 4000);
    });
  }

  const qnum = (k) => { const m = String(k).match(/^\s*q?(?:uestion)?[\s_-]*(\d{1,2})\s*$/i); return m ? +m[1] : null; };
  function answersOf(v) {
    if (v == null) return [];
    if (Array.isArray(v)) return v.flatMap(answersOf);
    if (typeof v === "object") return answersOf(v.answer ?? v.answers ?? v.correct ?? v.ans ?? v.key ?? v.value);
    const s = String(v).trim();
    if (!s) return [];
    return s.split(/\s+OR\s+|\s*\|\s*/).map((x) => x.trim()).filter(Boolean);
  }
  function asKey(obj) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const key = {};
    for (const [k, v] of Object.entries(obj)) { const n = qnum(k); const a = answersOf(v); if (n && a.length) key[n] = a; }
    return Object.keys(key).length >= 3 ? key : null;
  }

  /* question numbers that have an answer box in the page */
  function questionNumbers(html) {
    const doc = new DOMParser().parseFromString(html, "text/html"), nums = new Set();
    doc.querySelectorAll("input, select, textarea").forEach((el) => {
      if (["button", "submit", "reset", "hidden", "file"].includes((el.type || "").toLowerCase())) return;
      const n = qnum(el.id) || qnum(el.name) || qnum(el.getAttribute("data-q")) || qnum(el.getAttribute("data-question"));
      if (n) nums.add(n);
    });
    return [...nums].sort((a, b) => a - b);
  }

  /* the whole job for one uploaded test file */
  async function processHtml(text) {
    const lits = literals(text);
    const vals = await evalSandboxed(lits.map((l) => l.text));
    let best = null; const keyLits = [];
    lits.forEach((l, i) => { const k = asKey(vals[i]); if (k) { keyLits.push(l); if (!best || Object.keys(k).length > Object.keys(best).length) best = k; } });
    // answers written as attributes, e.g. <input id="q3" data-answer="…">
    if (!best) {
      const k = {}, doc = new DOMParser().parseFromString(text, "text/html");
      doc.querySelectorAll("[data-answer],[data-correct]").forEach((el) => { const n = qnum(el.id) || qnum(el.name); const a = answersOf(el.getAttribute("data-answer") || el.getAttribute("data-correct")); if (n && a.length) k[n] = a; });
      if (Object.keys(k).length >= 3) best = k;
    }
    // embedded audio and audio links
    const embedded = [], links = [];
    let clean = text.replace(/data:audio\/([\w.+-]+);base64,([A-Za-z0-9+/=\s]+)/g, (m, mime, b64) => { embedded.push({ mime: "audio/" + mime, b64: b64.replace(/\s+/g, "") }); return ""; });
    (clean.match(/https?:\/\/[^"'\s)]+?\.(?:mp3|m4a|wav|ogg|aac)(?:\?[^"'\s)]*)?/gi) || []).forEach((u) => { if (!links.includes(u)) links.push(u); });
    // answer-free copy: remove every answer-key object, answer attributes, evidence markers and the file's own audio players
    keyLits.sort((a, b) => b.start - a.start).forEach((l) => {
      const s = clean.indexOf(l.text);
      if (s >= 0) clean = clean.slice(0, s) + "{}" + clean.slice(s + l.text.length);
    });
    clean = clean
      .replace(/\sdata-(?:answer|correct|for|evidence)\s*=\s*("[^"]*"|'[^']*')/gi, "")
      .replace(/\bkey-evidence\b/g, "")
      .replace(/<audio[\s\S]*?<\/audio>/gi, "")
      .replace(/<source[^>]+\.(?:mp3|m4a|wav|ogg|aac)[^>]*>/gi, "");
    const leaks = best ? Object.values(best).flat().filter((a) => a.length >= 6 && !/^(not given|true|false|yes|no)$/i.test(a) && new RegExp("['\"]" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "['\"]", "i").test(clean)) : [];
    return { key: best || {}, nums: questionNumbers(clean), clean, embedded, links, leaks };
  }

  /* key <-> editable text ("1: answer | alternative") */
  const keyToText = (key) => Object.keys(key).map(Number).sort((a, b) => a - b).map((n) => `${n}: ${key[n].join(" | ")}`).join("\n");
  function textToKey(t) {
    const key = {}, bad = [];
    String(t || "").split(/\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const m = line.match(/^\s*q?(\d{1,2})\s*[:.)=-]\s*(.+)$/i);
      if (!m) { bad.push(i + 1); return; }
      const a = m[2].split("|").map((x) => x.trim()).filter(Boolean);
      if (a.length) key[+m[1]] = a;
    });
    return { key, bad };
  }

  function b64ToBlob(b64, mime) {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: mime });
  }
  function duration(blob) {
    return new Promise((res) => {
      const a = new Audio(), url = URL.createObjectURL(blob);
      a.preload = "metadata"; a.src = url;
      a.onloadedmetadata = () => { const d = a.duration; URL.revokeObjectURL(url); res(isFinite(d) ? d : null); };
      a.onerror = () => { URL.revokeObjectURL(url); res(null); };
      setTimeout(() => res(null), 15000);
    });
  }

  /* IELTS band from a raw score (scaled to 40 when a test has a different number of questions) */
  const L_TABLE = [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1], [0, 0]];
  const R_TABLE = [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1], [0, 0]];
  function band(section, raw, total) {
    if (!total) return null;
    const r40 = Math.round((raw / total) * 40);
    const t = section === "listening" ? L_TABLE : R_TABLE;
    return t.find(([min]) => r40 >= min)[1];
  }

  /* runs inside the test during the exam: hides the file's own checking and timer, reports answers, restores them */
  const SHIM = `<script>(function(){try{window.localStorage.length}catch(e){var mk=function(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}};try{Object.defineProperty(window,"localStorage",{value:mk(),configurable:true});Object.defineProperty(window,"sessionStorage",{value:mk(),configurable:true})}catch(e2){}}
  window.alert=function(){};window.confirm=function(){return true};})();<\/script>`;
  const EXAM_SCRIPT = `<script>(function(){
  window.alert=function(){};window.confirm=function(){return true};
  function num(s){var m=String(s||"").match(/^\\s*q?(?:uestion)?[\\s_-]*(\\d{1,2})\\s*$/i);return m?+m[1]:null}
  function fields(){var r=[];document.querySelectorAll("input,select,textarea").forEach(function(el){var t=(el.type||"").toLowerCase();if(["button","submit","reset","hidden","file"].indexOf(t)>=0)return;var n=num(el.id)||num(el.name)||num(el.getAttribute("data-q"))||num(el.getAttribute("data-question"));if(n)r.push([n,el])});return r}
  function collect(){var a={};fields().forEach(function(p){var n=p[0],el=p[1],t=(el.type||"").toLowerCase();if(t==="radio"){if(el.checked)a[n]=el.value}else if(t==="checkbox"){if(el.checked)a[n]=(a[n]?a[n]+",":"")+el.value}else if(el.value&&String(el.value).trim())a[n]=String(el.value).trim()});return a}
  function fill(a){fields().forEach(function(p){var n=p[0],el=p[1],t=(el.type||"").toLowerCase(),v=a[n];if(v==null)return;if(t==="radio"){el.checked=String(el.value)===String(v)}else if(t==="checkbox"){el.checked=String(v).split(",").indexOf(String(el.value))>=0}else{el.value=v}el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))})}
  var tm;function send(){clearTimeout(tm);tm=setTimeout(function(){parent.postMessage({rgnMock:"answers",answers:collect(),total:new Set(fields().map(function(p){return p[0]})).size},"*")},400)}
  document.addEventListener("input",send,true);document.addEventListener("change",send,true);
  function tidy(){
    document.querySelectorAll("button,input[type=button],input[type=submit],a").forEach(function(b){var t=(b.innerText||b.value||"").trim();if(/check|submit|deliver|show answer|answers?$|result|finish|end test|reset|retry|try again/i.test(t)&&!/^\\s*$/.test(t))b.style.display="none"});
    document.querySelectorAll("[id*=timer],[class*=timer],[id*=countdown],[class*=countdown],.time-status").forEach(function(e){e.style.visibility="hidden"});
    var st=[].slice.call(document.querySelectorAll("button,a,div[role=button]")).filter(function(b){return /^\\s*(start( the)?( test)?|begin( test)?)\\s*$/i.test(b.innerText||"")||/start-?test|start-?btn/i.test(b.id||"")});
    st.forEach(function(b){try{b.click()}catch(e){}});
  }
  window.addEventListener("message",function(e){var d=e.data||{};if(d.rgnMock==="fill"){fill(d.answers||{});send()}if(d.rgnMock==="collect"){parent.postMessage({rgnMock:"answers",answers:collect(),final:true,total:new Set(fields().map(function(p){return p[0]})).size},"*")}});
  window.addEventListener("load",function(){tidy();setTimeout(tidy,300);setTimeout(tidy,1500);parent.postMessage({rgnMock:"loaded",total:new Set(fields().map(function(p){return p[0]})).size},"*")});
  })();<\/script>`;
  function injectExam(html) {
    const lo = html.toLowerCase(), h = lo.search(/<head[^>]*>/);
    let out = h >= 0 ? html.slice(0, lo.indexOf(">", h) + 1) + SHIM + html.slice(lo.indexOf(">", h) + 1) : SHIM + html;
    const i = out.toLowerCase().lastIndexOf("</body>");
    return i >= 0 ? out.slice(0, i) + EXAM_SCRIPT + out.slice(i) : out + EXAM_SCRIPT;
  }

  window.MockTools = { processHtml, keyToText, textToKey, b64ToBlob, duration, band, injectExam, questionNumbers };
})();

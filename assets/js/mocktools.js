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

  /* ---------- marks and bands ---------- */
  const half = (x) => Math.floor(x * 2 + 0.5) / 2;                          // nearest half band; .25 and .75 go up
  const CRIT = { t1: [["ta", "Task Achievement"], ["cc", "Coherence & Cohesion"], ["lr", "Lexical Resource"], ["gra", "Grammar"]],
                 t2: [["tr", "Task Response"], ["cc", "Coherence & Cohesion"], ["lr", "Lexical Resource"], ["gra", "Grammar"]] };
  function taskAvg(t, c) { if (!c) return null; const v = CRIT[t].map(([k]) => c[k]); return v.every((x) => x !== "" && x != null && !isNaN(x)) ? v.reduce((s, x) => s + +x, 0) / 4 : null; }
  function writingBand(marks) {
    const a = taskAvg("t1", marks && marks.t1), b = taskAvg("t2", marks && marks.t2);
    return a == null || b == null ? null : half((a + 2 * b) / 3);              // Task 2 counts twice as much as Task 1
  }
  function overall(l, r, w, sp) { const v = [l, r, w, sp]; return v.every((x) => x != null && x !== "" && !isNaN(x)) ? half(v.reduce((s, x) => s + +x, 0) / 4) : null; }
  const fmt = (b) => (b == null || b === "" || isNaN(b) ? "–" : (+b).toFixed(1));

  /* ---------- result card (on screen and printed) ---------- */
  const RC_CSS = `.rc{border:1px solid #d9dde5;border-radius:18px;background:#fff;color:#1b2230;padding:22px;max-width:760px;font-family:Inter,system-ui,sans-serif}
  .rc-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;border-bottom:2px solid #1b2230;padding-bottom:12px}
  .rc-brand{font-weight:800;font-size:18px}.rc-brand small{display:block;font-weight:600;font-size:12px;color:#5b6475;letter-spacing:.08em;text-transform:uppercase;margin-top:2px}
  .rc-who{text-align:right;font-size:13px;color:#5b6475}.rc-who b{display:block;font-size:17px;color:#1b2230}
  .rc-bands{display:grid;grid-template-columns:repeat(4,1fr) 1.2fr;gap:10px;margin:16px 0}
  .rc-b{border:1px solid #d9dde5;border-radius:12px;padding:10px;text-align:center}
  .rc-b span{display:block;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5b6475}
  .rc-b b{display:block;font-size:30px;font-weight:800;margin-top:4px}.rc-b small{display:block;font-size:12px;color:#5b6475}
  .rc-b.all{background:#1b2230;color:#fff;border-color:#1b2230}.rc-b.all span,.rc-b.all small{color:#c9cfdb}.rc-b.all b{font-size:38px}
  .rc h4{margin:14px 0 6px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#5b6475}
  .rc table{width:100%;border-collapse:collapse;font-size:14px}.rc td,.rc th{border-bottom:1px solid #e6e9ef;padding:6px 8px;text-align:left}
  .rc th{font-size:12px;color:#5b6475;font-weight:700}.rc td.n{text-align:center;font-weight:700;width:70px}
  .rc-com{white-space:pre-wrap;background:#f5f6f9;border-radius:10px;padding:10px 12px;font-size:14.5px}
  .rc-foot{margin-top:14px;font-size:11.5px;color:#7a8394}
  @media (max-width:640px){.rc-bands{grid-template-columns:repeat(2,1fr)}.rc-b.all{grid-column:span 2}}`;
  function ensureCss() { if (document.getElementById("rc-css")) return; const st = document.createElement("style"); st.id = "rc-css"; st.textContent = RC_CSS; document.head.appendChild(st); }
  const e = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  /* r = {name, title, date, room, bands:{listening,reading,writing,speaking,overall}, raw:{listening:[n,t], reading:[n,t]}, marks:{t1,t2,comment}} */
  function resultCard(r) {
    ensureCss();
    const B = r.bands || {}, m = r.marks || {}, d = new Date(r.date);
    const crit = (t) => CRIT[t].map(([k, label]) => `<tr><td>${label}</td><td class="n">${fmt(m[t] && m[t][k] != null && m[t][k] !== "" ? +m[t][k] : null)}</td></tr>`).join("");
    const raw = (k) => r.raw && r.raw[k] ? `${r.raw[k][0]} / ${r.raw[k][1]} correct` : "";
    return `<div class="rc"><div class="rc-top"><div class="rc-brand">RGN_IELTS<small>Mock test report · Academic</small></div>
        <div class="rc-who"><b>${e(r.name)}</b>${e(r.title)}<br>${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}${r.room ? " · " + e(r.room) : ""}</div></div>
      <div class="rc-bands"><div class="rc-b"><span>Listening</span><b>${fmt(B.listening)}</b><small>${raw("listening")}</small></div>
        <div class="rc-b"><span>Reading</span><b>${fmt(B.reading)}</b><small>${raw("reading")}</small></div>
        <div class="rc-b"><span>Writing</span><b>${fmt(B.writing)}</b><small>Task 1 ${fmt(taskAvg("t1", m.t1) == null ? null : half(taskAvg("t1", m.t1)))} · Task 2 ${fmt(taskAvg("t2", m.t2) == null ? null : half(taskAvg("t2", m.t2)))}</small></div>
        <div class="rc-b"><span>Speaking</span><b>${fmt(B.speaking)}</b><small>${B.speaking == null || B.speaking === "" ? "not taken" : "&nbsp;"}</small></div>
        <div class="rc-b all"><span>Overall band</span><b>${fmt(B.overall)}</b><small>${B.overall == null ? "needs all four skills" : "average of the four skills"}</small></div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
        <div><h4>Writing Task 1</h4><table>${crit("t1")}</table></div><div><h4>Writing Task 2</h4><table>${crit("t2")}</table></div></div>
      ${m.comment ? `<h4>Teacher’s comment</h4><div class="rc-com">${e(m.comment)}</div>` : ""}
      <div class="rc-foot">Practice result from a mock test at RGN_IELTS. Bands follow IELTS rules: Writing counts Task 2 twice as much as Task 1; the overall band is the average of the four skills, rounded to the nearest half band.</div></div>`;
  }
  function printCard(html, title) {
    const w = window.open("", "_blank");
    if (!w) { alert("Allow pop-ups for this site to print or save the result card."); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${e(title || "Result card")}</title><style>${RC_CSS}
      body{margin:24px;background:#fff}@page{size:A4;margin:14mm}@media print{body{margin:0}.rc{border:0;max-width:none;padding:0}}</style></head><body>${html}
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }

  /* ---------- band history: one line (overall) with all four skills in the hover and the table ---------- */
  function historyChart(rows) {
    // rows: [{label, date, bands:{...}}] oldest first
    const pts = rows.filter((r) => r.bands && r.bands.overall != null);
    if (!pts.length) return "";
    const W = 640, H = 220, L = 36, R = 16, T = 16, Bm = 34, lo = Math.max(0, Math.floor(Math.min(...pts.map((p) => +p.bands.overall)) - 1)), hi = 9;
    const x = (i) => pts.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1);
    const y = (b) => T + ((hi - b) * (H - T - Bm)) / (hi - lo);
    let grid = "";
    for (let b = lo; b <= hi; b++) grid += `<line x1="${L}" x2="${W - R}" y1="${y(b)}" y2="${y(b)}" class="hc-grid"/><text x="${L - 8}" y="${y(b) + 4}" class="hc-ax" text-anchor="end">${b}</text>`;
    const path = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(+p.bands.overall).toFixed(1)}`).join("");
    const dots = pts.map((p, i) => `<g class="hc-pt" tabindex="0" data-i="${i}"><circle cx="${x(i)}" cy="${y(+p.bands.overall)}" r="14" class="hc-hit"/><circle cx="${x(i)}" cy="${y(+p.bands.overall)}" r="5" class="hc-dot"/></g>
      <text x="${x(i)}" y="${H - 12}" class="hc-ax" text-anchor="middle">${e(p.short || p.label)}</text>`).join("");
    const last = pts[pts.length - 1];
    const tips = JSON.stringify(pts.map((p) => ({ t: p.label, b: p.bands })));
    return `<div class="hc" data-tips="${e(tips)}"><style>.hc{--s1:#257de0;--hcg:#e6e9ef;--hct:#5b6475;position:relative}html[data-theme="dark"] .hc{--s1:#338ced;--hcg:#2c3342;--hct:#9aa3b5}
      .hc{width:100%;max-width:680px}.hc svg{width:100%;max-width:100%;height:auto;display:block;overflow:visible}.hc-grid{stroke:var(--hcg);stroke-width:1}.hc-ax{fill:var(--hct);font-size:11.5px}
      .hc-line{fill:none;stroke:var(--s1);stroke-width:2;stroke-linejoin:round}.hc-dot{fill:var(--s1);stroke:var(--card,#fff);stroke-width:2}.hc-hit{fill:transparent;cursor:default}
      .hc-pt:focus{outline:none}.hc-pt:focus .hc-dot,.hc-pt:hover .hc-dot{r:7}
      .hc-tip{position:absolute;pointer-events:none;background:var(--ink,#1b2230);color:var(--on-ink,#fff);border-radius:10px;padding:8px 10px;font-size:12.5px;line-height:1.45;white-space:nowrap;transform:translate(-50%,-110%);display:none;z-index:3}
      .hc-last{fill:var(--ink,#1b2230);font-size:12.5px;font-weight:800}</style>
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Overall band in each mock">${grid}<path d="${path}" class="hc-line"/>${dots}
        <text x="${Math.min(x(pts.length - 1) + 10, W - R - 4)}" y="${y(+last.bands.overall) - 10}" class="hc-last" text-anchor="${pts.length > 1 ? "end" : "start"}">${fmt(last.bands.overall)}</text></svg><div class="hc-tip"></div></div>`;
  }
  // hover/focus tooltips for every chart on the page
  function bindCharts(root) {
    (root || document).querySelectorAll(".hc").forEach((c) => {
      if (c.dataset.bound) return; c.dataset.bound = 1;
      const tips = JSON.parse(c.dataset.tips), tip = c.querySelector(".hc-tip"), svg = c.querySelector("svg");
      const show = (g) => {
        const i = +g.dataset.i, d = tips[i], dot = g.querySelector(".hc-dot"), box = svg.getBoundingClientRect(), cb = c.getBoundingClientRect(), vb = svg.viewBox.baseVal;
        const px = (+dot.getAttribute("cx") / vb.width) * box.width + box.left - cb.left, py = (+dot.getAttribute("cy") / vb.height) * box.height + box.top - cb.top;
        tip.innerHTML = `<b>${e(d.t)}</b><br>Overall <b>${fmt(d.b.overall)}</b><br>Listening ${fmt(d.b.listening)} · Reading ${fmt(d.b.reading)}<br>Writing ${fmt(d.b.writing)} · Speaking ${fmt(d.b.speaking)}`;
        tip.style.left = px + "px"; tip.style.top = py + "px"; tip.style.display = "block";
      };
      c.querySelectorAll(".hc-pt").forEach((g) => { g.addEventListener("mouseenter", () => show(g)); g.addEventListener("focus", () => show(g)); g.addEventListener("mouseleave", () => (tip.style.display = "none")); g.addEventListener("blur", () => (tip.style.display = "none")); });
    });
  }
  function historyTable(rows) {
    return `<table class="hc-tab"><tr><th>Mock</th><th>Listening</th><th>Reading</th><th>Writing</th><th>Speaking</th><th>Overall</th></tr>${rows.map((r) => `<tr><td>${e(r.label)}</td>${["listening", "reading", "writing", "speaking", "overall"].map((k) => `<td>${k === "overall" ? "<b>" + fmt(r.bands && r.bands[k]) + "</b>" : fmt(r.bands && r.bands[k])}</td>`).join("")}</tr>`).join("")}</table>`;
  }

  window.MockTools = { processHtml, keyToText, textToKey, b64ToBlob, duration, band, injectExam, questionNumbers,
    half, CRIT, taskAvg, writingBand, overall, fmt, resultCard, printCard, historyChart, historyTable, bindCharts };
})();

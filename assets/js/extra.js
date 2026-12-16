/* RGN_IELTS · extra homework: uploaded interactive tests, audio, PDFs and documents */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const app = $("#app");
  const P = new URLSearchParams(location.search);
  const HWID = P.get("hw"), FI = P.has("f") ? parseInt(P.get("f"), 10) : null;
  const BUCKET = "homework";
  let who, A, attempts = [];

  const toast = (t) => { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3200); };
  const isStudent = () => who.role === "student";
  const firstOf = (key) => attempts.filter((x) => x.ex === key).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const scored = (key) => firstOf(key).find((x) => x.total > 0);
  const isDone = (key) => firstOf(key).length > 0;
  const locked = () => !A.allow_late && Date.now() > new Date(A.due_at).getTime();

  async function loadAttempts() {
    if (!isStudent()) { attempts = []; return; }
    const { data } = await RGN.sb.from("attempts").select("ex, score, total, created_at").eq("assignment_id", A.id).eq("student_id", who.user.id);
    attempts = data || [];
  }

  async function record(key, score, total) {
    if (!isStudent()) return null;
    const { data, error } = await RGN.sb.rpc("record_extra", { p_assignment: A.id, p_key: key, p_score: score || 0, p_total: total || 0 });
    if (error) { toast(/deadline/i.test(error.message) ? "The deadline has passed, so this was not recorded." : "Could not save: " + error.message); return null; }
    await loadAttempts();
    return data;
  }

  async function signed(paths, opts) {
    if (!paths.length) return {};
    const { data, error } = await RGN.sb.storage.from(BUCKET).createSignedUrls(paths, 4 * 3600, opts);
    if (error) throw error;
    const out = {}; (data || []).forEach((d) => { if (d.signedUrl) out[d.path] = d.signedUrl; });
    return out;
  }

  /* ---------- list of files ---------- */
  async function renderList() {
    document.body.classList.remove("viewer");
    const files = A.files || [];
    const reqs = files.filter((f) => f.req).map((f) => ({ key: f.key }));
    const doneKeys = new Set(attempts.map((x) => x.ex));
    const last = attempts.reduce((m, x) => (!m || x.created_at > m ? x.created_at : m), null);
    const st = HW.status(A, reqs, doneKeys, last);
    const urls = await signed(files.filter((f) => f.type !== "html" && f.type !== "doc" && f.type !== "other").map((f) => f.path));
    const dl = {};
    for (const f of files.filter((f) => f.type === "doc" || f.type === "other")) {
      const { data } = await RGN.sb.storage.from(BUCKET).createSignedUrl(f.path, 4 * 3600, { download: f.name });
      if (data) dl[f.path] = data.signedUrl;
    }
    const done = (f) => {
      if (!f.req) return "";
      const s = scored(f.key);
      if (s) return `<span class="done">Score ${s.score}/${s.total} ✓</span>`;
      if (isDone(f.key)) return `<span class="done">Done ✓</span>`;
      return isStudent() && f.type !== "html" ? `<button class="btn ghost" data-done="${f.key}">Mark as done</button>` : "";
    };
    const item = (f, i) => {
      const T = HW.FILE[f.type] || HW.FILE.other, u = urls[f.path];
      let go = "", extra = "";
      if (f.type === "html") go = `<a class="btn" href="extra.html?hw=${A.id}&f=${i}">${isDone(f.key) ? "Open again" : "Start"}</a>`;
      else if (f.type === "pdf") go = `<a class="btn ghost" href="${u}" target="_blank" rel="noopener">Open</a>`;
      else if (f.type === "doc" || f.type === "other") go = `<a class="btn ghost" href="${dl[f.path] || "#"}">Download</a>`;
      if (f.type === "audio" && u) extra = `<audio controls preload="none" src="${u}"></audio>`;
      if (f.type === "image" && u) extra = `<img src="${u}" alt="${esc(f.name)}">`;
      const sub = f.req ? `${T.label} · ${HW.fmtSize(f.size || 0)}` : `Audio for the listening test. It also plays at the top of the test page.`;
      return `<div class="fitem"><span class="ic">${T.icon}</span><div style="flex:1;min-width:180px"><div class="t">${esc(HW.pretty(f))}</div><div class="s">${sub}</div></div>
        <div class="go">${done(f)}${go}</div>${extra ? `<div style="flex-basis:100%">${extra}</div>` : ""}</div>`;
    };
    app.innerHTML = `<header class="top"><div class="wrap"><button class="menu-btn" data-menu aria-label="Open the menu"><span></span><span></span><span></span></button>
        <div class="ttl">${esc(A.title || "Extra homework")}<small>Extra homework</small></div></div></header>
      <main class="wrap">
        ${isStudent() ? "" : `<div class="tip" style="margin-top:16px"><b>Teacher preview.</b> This is what your students see. Nothing is recorded while you use it. <a href="teacher.html">Back to the teacher area</a></div>`}
        <div class="hwbanner ${st.code}"><div><b>Homework</b> · due ${HW.fmtDue(A.due_at)}${A.allow_late ? "" : " · no late work"}</div><div class="hwst">${isStudent() ? st.label : ""}</div></div>
        ${A.note ? `<div class="note">${esc(A.note)}</div>` : ""}
        ${files.some((f) => f.type === "html") ? `<p class="msg">Interactive tests work best on a laptop or computer. Your first score is the one your teacher sees; you can try again for practice.</p>` : ""}
        <div class="flist">${files.map(item).join("")}</div>
        <p style="margin-top:22px"><a href="./">← Back to the homepage</a></p>
      </main>`;
  }

  /* ---------- an interactive test in a sandboxed frame ---------- */
  const SHIM = `<script>(function(){try{window.localStorage.length}catch(e){var mk=function(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}};try{Object.defineProperty(window,"localStorage",{value:mk(),configurable:true});Object.defineProperty(window,"sessionStorage",{value:mk(),configurable:true})}catch(e2){}}})();<\/script>`;
  const REPORTER = `<script>(function(){var R1=/Score[:\\s]+(\\d{1,3})\\s*(?:\\/|out of)\\s*(\\d{1,3})/i,R2=/scored\\s+(\\d{1,3})\\s+out of\\s+(\\d{1,3})/i,base=null,sent=null,tm;
function find(){var t=(document.body&&document.body.innerText)||"";var m=t.match(R1)||t.match(R2);return m?[+m[1],+m[2]]:null}
function scan(){var m=find();if(!m)return;var k=m.join("/");if(k===base||k===sent)return;if(m[1]>0&&m[0]<=m[1]){sent=k;base=null;parent.postMessage({rgn:"score",score:m[0],total:m[1]},"*")}}
window.addEventListener("load",function(){var m=find();base=m?m.join("/"):null;new MutationObserver(function(){clearTimeout(tm);tm=setTimeout(scan,500)}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["style","class","disabled"]})});})();<\/script>`;

  function inject(html) {
    let h = html;
    const head = h.match(/<head[^>]*>/i);
    h = head ? h.replace(head[0], head[0] + SHIM) : SHIM + h;
    const i = h.toLowerCase().lastIndexOf("</body>");
    return i >= 0 ? h.slice(0, i) + REPORTER + h.slice(i) : h + REPORTER;
  }

  async function renderViewer(i) {
    const f = (A.files || [])[i];
    if (!f || f.type !== "html") { location.replace(`extra.html?hw=${A.id}`); return; }
    document.body.classList.add("viewer");
    const audios = (A.files || []).filter((x) => x.type === "audio" && !x.req);
    const urls = await signed(audios.map((x) => x.path));
    app.outerHTML = `<div class="vbar"><a class="back" href="extra.html?hw=${A.id}" title="Back to the homework">←</a>
        <div class="vt">${esc(HW.pretty(f))}<small>${esc(A.title || "Extra homework")}</small></div>
        ${audios.map((x) => `<audio controls preload="auto" src="${urls[x.path] || ""}" title="${esc(x.name)}"></audio>`).join("")}
        <span class="vst" id="vst"></span>
        ${isStudent() ? `<button class="vbtn pri" id="vdone">I've finished</button>` : `<span class="chip">Teacher preview</span>`}
        <button class="vbtn" id="vfull" title="Full screen">⛶</button></div>
      <iframe id="frame" title="${esc(f.name)}" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads" allow="autoplay; fullscreen"></iframe>`;
    const vst = $("#vst"), frame = $("#frame");
    const show = () => {
      const s = scored(f.key);
      if (s) { vst.className = "vst ok"; vst.textContent = `Recorded score: ${s.score}/${s.total}`; }
      else if (isDone(f.key)) { vst.className = "vst ok"; vst.textContent = "Finished ✓"; }
      else { vst.className = "vst"; vst.textContent = locked() ? "Deadline passed: practice only" : ""; }
      const b = $("#vdone"); if (b) b.hidden = isDone(f.key) || locked();
    };
    show();
    $("#vfull").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
    if ($("#vdone")) $("#vdone").onclick = async () => {
      if (!confirm("Mark this test as finished? If you click the test's own Check Answers button, your score is saved automatically.")) return;
      if (await record(f.key, 0, 0)) { toast("Marked as finished ✓"); show(); }
    };
    window.addEventListener("message", async (e) => {
      if (e.source !== frame.contentWindow || !e.data || e.data.rgn !== "score") return;
      const sc = Math.round(+e.data.score), tot = Math.round(+e.data.total);
      if (!(tot > 0) || sc < 0 || sc > tot) return;
      if (!isStudent()) { vst.className = "vst"; vst.textContent = `Score: ${sc}/${tot} (preview, not recorded)`; return; }
      const had = scored(f.key);
      const r = await record(f.key, sc, tot);
      if (!r) return;
      toast(had ? `Practice score ${sc}/${tot}. Your recorded score stays ${had.score}/${had.total}.` : `Score ${sc}/${tot} saved for your teacher ✓`);
      show();
    });
    try {
      const { data, error } = await RGN.sb.storage.from(BUCKET).download(f.path);
      if (error) throw error;
      frame.srcdoc = inject(await data.text());
    } catch (err) {
      frame.srcdoc = `<p style="font:16px sans-serif;padding:30px">Could not open this test: ${esc(err.message || err)}</p>`;
    }
  }

  app.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-done]");
    if (!b) return;
    b.disabled = true;
    if (await record(b.dataset.done, 0, 0)) { toast("Marked as done ✓"); await renderList(); } else b.disabled = false;
  });

  (async () => {
    if (!window.RGN) { app.innerHTML = `<div class="loading">Could not load the site. Check your internet connection and refresh.</div>`; return; }
    who = await RGN.requireLogin();
    const { data, error } = HWID ? await RGN.sb.from("assignments").select("*").eq("id", HWID).maybeSingle() : { data: null };
    if (error || !data || data.kind !== "extra") {
      app.innerHTML = `<div class="loading">This homework was not found. <a href="./">Go to the homepage</a></div>`; return;
    }
    A = data;
    await loadAttempts();
    if (FI != null && !isNaN(FI)) await renderViewer(FI); else await renderList();
  })();
})();

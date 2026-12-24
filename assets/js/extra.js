/* RGN_IELTS · extra homework: uploaded interactive tests, audio, PDFs and documents */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const app = $("#app");
  const P = new URLSearchParams(location.search);
  const HWID = P.get("hw"), WT = P.get("w");
  let FI = P.has("f") ? parseInt(P.get("f"), 10) : null;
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
    if (error) { toast(/deadline/i.test(error.message) ? "The deadline has passed, so this was not recorded." : "Could not save. " + RGN.friendly(error)); return null; }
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
    document.title = `${A.title || "Extra homework"} · RGN_IELTS`;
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
        <div class="go">${done(f)}${go}${isStudent() ? "" : `<button class="small-btn danger" data-rmfile="${esc(f.key)}">Remove</button>`}</div>${extra ? `<div style="flex-basis:100%">${extra}</div>` : ""}</div>`;
    };
    app.innerHTML = `<header class="top"><div class="wrap"><button class="menu-btn" data-menu aria-label="Open the menu"><span></span><span></span><span></span></button>
        <div class="ttl">${esc(A.title || "Extra homework")}<small>Extra homework</small></div></div></header>
      <main class="wrap">
        ${isStudent() ? "" : `<div class="tip" style="margin-top:16px"><b>Teacher view.</b> This is what your students see. Nothing is recorded while you use it. <a href="teacher.html">Back to the teacher area</a></div>${editPanel()}`}
        <div class="hwbanner ${st.code}"><div><b>Homework</b> · due ${HW.fmtDue(A.due_at)}${A.allow_late ? "" : " · no late work"}</div><div class="hwst">${isStudent() ? st.label : ""}</div></div>
        ${A.note ? `<div class="note">${esc(A.note)}</div>` : ""}
        ${files.some((f) => f.type === "html") ? `<p class="msg">Interactive tests work best on a laptop or computer. Your first score is the one your teacher sees; you can try again for practice.</p>` : ""}
        <div class="flist">${files.map(item).join("")}</div>
        <p style="margin-top:22px"><a href="./">← Back to the homepage</a></p>
      </main>`;
  }

  /* ---------- an interactive test in a sandboxed frame ---------- */
  /* Uploaded tests often save their answers in the browser. The safe frame has no storage of its own, so it gets
     a stand-in: it starts from what this student saved last time for this test, and every change is sent back
     here and kept on this device (rgn:xt:<student>:<homework>:<file>). sessionStorage stays for one visit only. */
  const safeJson = (o) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const shim = (init) => `<script>(function(){var INIT=${safeJson(init || {})};try{window.localStorage.length}catch(e){var mk=function(d,keep){var t;function sync(){if(!keep)return;clearTimeout(t);t=setTimeout(function(){try{parent.postMessage({rgn:"ls",data:d},"*")}catch(x){}},300)}return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v);sync()},removeItem:function(k){delete d[k];sync()},clear:function(){d={};sync()},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}};try{Object.defineProperty(window,"localStorage",{value:mk(INIT,true),configurable:true})}catch(e2){}try{Object.defineProperty(window,"sessionStorage",{value:mk({},false),configurable:true})}catch(e3){}}})();<\/script>`;
  const testKey = (f) => `rgn:xt:${who.user.id}:${A.id}:${f.key}`;
  function testSaved(f) {
    try { const o = JSON.parse(localStorage.getItem(testKey(f)) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
  }
  function keepTestSave(f, data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const clean = {}; let size = 0;
    for (const k of Object.keys(data)) { const v = String(data[k]); size += k.length + v.length; clean[String(k)] = v; }
    if (size > 400000) return;   // a test should never need this much; ignore rather than fill the phone
    try { localStorage.setItem(testKey(f), JSON.stringify(clean)); } catch (e) {}
  }
  const REPORTER = `<script>(function(){var R1=/Score[:\\s]+(\\d{1,3})\\s*(?:\\/|out of)\\s*(\\d{1,3})/i,R2=/scored\\s+(\\d{1,3})\\s+out of\\s+(\\d{1,3})/i,base=null,sent=null,tm;
function find(){var t=(document.body&&document.body.innerText)||"";var m=t.match(R1)||t.match(R2);return m?[+m[1],+m[2]]:null}
function scan(){var m=find();if(!m)return;var k=m.join("/");if(k===base||k===sent)return;if(m[1]>0&&m[0]<=m[1]){sent=k;base=null;parent.postMessage({rgn:"score",score:m[0],total:m[1]},"*")}}
function size(){var d=document.documentElement,b=document.body;var w=Math.max(d.scrollWidth,b?b.scrollWidth:0);if(window.__rgnW!==w){window.__rgnW=w;parent.postMessage({rgn:"size",w:w},"*")}}
window.addEventListener("load",function(){size();setTimeout(size,600);var m=find();base=m?m.join("/"):null;new MutationObserver(function(){clearTimeout(tm);tm=setTimeout(scan,500)}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["style","class","disabled"]})});})();<\/script>`;

  function inject(html, saved) {
    let h = html;
    const head = h.match(/<head[^>]*>/i), SHIM = shim(saved);
    h = head ? h.replace(head[0], head[0] + SHIM) : SHIM + h;
    const i = h.toLowerCase().lastIndexOf("</body>");
    return i >= 0 ? h.slice(0, i) + REPORTER + h.slice(i) : h + REPORTER;
  }

  /* The homework's audio belongs to its listening test. A test counts as listening if its file name,
     page title or main heading says so; a test that says Reading or Writing gets no audio. A test that
     says neither gets the audio only when no other test in the homework is clearly the listening one. */
  const LISTEN = /listen/i, NOT_LISTEN = /reading|writing|vocabulary|grammar/i;
  function audioFor(f, html) {
    const pick = (re) => ((html.match(re) || [])[1] || "").replace(/<[^>]+>/g, " ");
    const label = `${f.name} ${pick(/<title[^>]*>([\s\S]*?)<\/title>/i)} ${pick(/<h1[^>]*>([\s\S]*?)<\/h1>/i)}`;
    if (LISTEN.test(label)) return true;
    if (NOT_LISTEN.test(label)) return false;
    return !(A.files || []).some((x) => x.type === "html" && x !== f && LISTEN.test(x.name));
  }

  /* A test built for a laptop is wider than a phone. The test reports its width; if it is wider than
     the screen, the frame is drawn at that width and scaled down so the whole test, including its own
     Check Answers button, fits. Pinch-zoom still works for small print. */
  function fitFrame(frame, w) {
    const box = frame.parentElement, avail = box.clientWidth;
    if (!(w > avail + 4)) { frame.style.cssText = ""; box.classList.remove("fitted"); return; }
    const k = avail / w;
    frame.style.cssText = `width:${w}px;height:${Math.round(box.clientHeight / k)}px;transform:scale(${k});transform-origin:0 0;flex:none`;
    box.classList.add("fitted");
  }

  async function renderViewer(i) {
    const f = (A.files || [])[i];
    if (!f || f.type !== "html") { location.replace(`extra.html?hw=${A.id}`); return; }
    document.body.classList.add("viewer");
    document.title = `${HW.pretty(f)} · ${A.title || "Extra homework"} · RGN_IELTS`;
    const audios = (A.files || []).filter((x) => x.type === "audio" && !x.req);
    const urls = await signed(audios.map((x) => x.path));
    app.outerHTML = `<div class="vbar"><a class="back" href="extra.html?hw=${A.id}" title="Back to the homework">←</a>
        <div class="vt">${esc(HW.pretty(f))}<small>${esc(A.title || "Extra homework")}</small></div>
        ${audios.length ? `<span class="vaud" id="vaud" hidden>${audios.map((x) => `<audio controls preload="auto" src="${urls[x.path] || ""}" title="${esc(x.name)}"></audio>`).join("")}</span>` : ""}
        <span class="vst" id="vst"></span>
        ${isStudent() ? `<button class="vbtn pri" id="vdone">Mark as done</button>` : `<span class="chip">Teacher preview</span>`}
        <button class="vbtn" id="vfull" title="Full screen">⛶</button></div>
      <div class="vnote" id="vnote" hidden>This test is made for a laptop, so it is shown smaller here. Pinch to zoom, or turn your phone sideways. Your score is still saved. <button class="vx" id="vnx" aria-label="Close">✕</button></div>
      <div class="fbox" id="fbox"><iframe id="frame" title="${esc(f.name)}" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads" allow="autoplay; fullscreen"></iframe></div>`;
    const vst = $("#vst"), frame = $("#frame");
    const show = () => {
      const s = scored(f.key);
      if (s) { vst.className = "vst ok"; vst.textContent = `Recorded score: ${s.score}/${s.total}`; }
      else if (isDone(f.key)) { vst.className = "vst ok"; vst.textContent = "Done ✓"; }
      else { vst.className = "vst"; vst.textContent = locked() ? "Deadline passed: practice only" : ""; }
      const b = $("#vdone"); if (b) b.hidden = isDone(f.key) || locked();
    };
    show();
    $("#vfull").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
    if ($("#vdone")) $("#vdone").onclick = async () => {
      if (!confirm("Mark this test as done? If you press the test's own Check Answers button, your score is saved automatically.")) return;
      if (await record(f.key, 0, 0)) { toast("Marked as done ✓"); show(); }
    };
    let testW = 0;
    const refit = () => { fitFrame(frame, testW); const n = $("#vnote"); if (n && !n.dataset.closed) n.hidden = !$("#fbox").classList.contains("fitted"); };
    $("#vnx").onclick = () => { const n = $("#vnote"); n.hidden = true; n.dataset.closed = "1"; };
    window.addEventListener("resize", () => { clearTimeout(refit.t); refit.t = setTimeout(refit, 150); });
    window.addEventListener("message", (e) => {
      if (e.source === frame.contentWindow && e.data && e.data.rgn === "ls") keepTestSave(f, e.data.data);
    });
    window.addEventListener("message", (e) => {
      if (e.source !== frame.contentWindow || !e.data || e.data.rgn !== "size") return;
      const w = Math.round(+e.data.w);
      if (w > 0 && w < 4000 && w !== testW) { testW = w; refit(); }
    });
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
      const html = await data.text();
      const spec = HW.writingSpec(html);
      if (spec) { await drawWriting(f, spec); return; }
      const au = $("#vaud"); if (au && audioFor(f, html)) au.hidden = false;
      frame.srcdoc = inject(html, testSaved(f));
    } catch (err) {
      frame.srcdoc = `<p style="font:16px sans-serif;padding:30px">Could not open this test. ${esc(RGN.friendly(err))}</p>`;
    }
  }

  /* ---------- an uploaded writing test, shown as the site's own writing page ----------
     The student writes Task 1 and Task 2 here; each is sent to the teacher's Marking page (the writing
     table, unit 0 = extra homework) and the band and comment come back here. Drafts stay on this device
     until sent. A draft typed earlier inside the uploaded file itself is brought over. When every task
     is sent, the file counts as done. */
  const wKey = (t) => `rgn:xw:${who.user.id}:${A.id}:${t}`;
  const wcount = (t) => { const s = String(t || "").trim(); return s ? s.split(/\s+/).length : 0; };
  async function drawWriting(f, spec) {
    const tasks = ["task1", "task2"].filter((t) => spec.tasks[t]);
    let rows = {};
    if (isStudent()) {
      const { data } = await RGN.sb.from("writing").select("*").eq("assignment_id", A.id).eq("student_id", who.user.id);
      (data || []).forEach((r) => (rows[r.task] = r));
    }
    const old = testSaved(f);
    const draft = (t) => {
      if (rows[t] && rows[t].submitted_at) return rows[t].body;
      let d = ""; try { d = localStorage.getItem(wKey(t)) || ""; } catch (e) {}
      return d || (rows[t] && rows[t].body) || old[spec.store[t]] || "";
    };
    const box = $("#fbox"); box.className = "wbox"; box.id = "wbox";
    ["#vdone", "#vnote", "#vfull"].forEach((q) => { const el = $(q); if (el) el.remove(); });
    const vst = $("#vst");
    const P = (xs) => xs.map((x) => `<p>${esc(x)}</p>`).join("");
    let cur = (location.hash.match(/task[12]/) || [])[0];
    if (!tasks.includes(cur)) cur = tasks.find((t) => !(rows[t] && rows[t].submitted_at)) || tasks[0];
    const sent = (t) => !!(rows[t] && rows[t].submitted_at);
    const status = () => {
      const n = tasks.filter(sent).length;
      vst.className = "vst" + (n === tasks.length ? " ok" : "");
      vst.textContent = !isStudent() ? "" : n === tasks.length ? "Sent to your teacher ✓" : locked() ? "Deadline passed" : n ? `${n} of ${tasks.length} sent` : "";
    };
    const subBox = (t) => {
      const r = rows[t];
      if (!isStudent()) return `<p class="msg">Teacher preview. Students write here, press <b>Submit to teacher</b>, and the answer comes to your <a href="teacher2.html#marking">Marking</a> page.</p>`;
      if (r && r.submitted_at) {
        const late = new Date(r.submitted_at) > new Date(A.due_at);
        if (r.marked_at) { try { localStorage.setItem("rgn:fb:" + r.id, r.marked_at); } catch (e) {} }
        const fb = r.marked_at ? `<div class="model" id="fb-${t}"><h4>Teacher feedback</h4>${HW.marksHtml(t, r.marks || {})}${r.comment ? `<p style="font-family:var(--sans);font-size:15px;white-space:pre-wrap">${esc(r.comment)}</p>` : ""}</div>` : "";
        return `<div class="tip">✓ <b>Submitted to your teacher</b> on ${HW.fmtDue(r.submitted_at)}${late ? " · <b>late</b>" : ""}. ${r.marked_at ? "" : "Your teacher will mark it soon."}</div>${fb}`;
      }
      if (locked()) return `<div class="tip">The deadline has passed, so this can no longer be sent.</div>`;
      return `<div class="actions"><button class="btn" data-wsub="${t}">Submit to teacher</button><span class="msg">Homework · due ${HW.fmtDue(A.due_at)}</span></div>`;
    };
    const draw = () => {
      const T = spec.tasks[cur], r = rows[cur], ro = !isStudent() || sent(cur) || locked();
      const body = draft(cur), n = wcount(body);
      box.innerHTML = `<div class="wwrap">
        ${tasks.length > 1 ? `<nav class="wtabs" aria-label="Writing tasks">${tasks.map((t) => `<button type="button" data-wtab="${t}" class="${t === cur ? "on" : ""}" aria-pressed="${t === cur}">${t === "task1" ? "Task 1" : "Task 2"}<small>${sent(t) ? (rows[t].marked_at ? "Marked · Band " + Number((rows[t].marks || {}).overall).toFixed(1) : "Sent ✓") : wcount(draft(t)) + " words"}</small></button>`).join("")}</nav>` : ""}
        <div class="wgrid">
          <section class="task" aria-label="The question"><div class="lab">WRITING ${cur === "task1" ? "TASK 1" : "TASK 2"}</div>
            ${T.time ? `<p class="small">${esc(T.time)}</p>` : ""}${P(T.before).replace(/<p>/g, '<p class="small">')}
            <div class="q">${P(T.prompt)}</div>
            ${T.img ? `<img class="wimg" src="${esc(T.img)}" alt="${esc(T.alt || "The chart for Task 1")}" loading="lazy" referrerpolicy="no-referrer">` : ""}
            ${P(T.after).replace(/<p>/g, '<p class="small">')}</section>
          <section class="wans" aria-label="Your answer">
            <textarea class="big" id="wtext" rows="16" placeholder="${ro ? "" : "Write your answer here…"}"${ro ? " readonly" : ""}>${esc(body)}</textarea>
            <div class="wc">Words: <b id="wwc">${n}</b> · at least ${T.min}${!ro ? ` · <span id="wsaved"></span>` : ""}</div>
            <div id="wsub">${subBox(cur)}</div>
          </section>
        </div></div>`;
      status();
    };
    draw();
    let tm;
    box.addEventListener("input", (e) => {
      if (e.target.id !== "wtext") return;
      const v = e.target.value;
      $("#wwc").textContent = wcount(v);
      try { localStorage.setItem(wKey(cur), v); } catch (err) {}
      const sv = $("#wsaved"); clearTimeout(tm); if (sv) { sv.textContent = ""; tm = setTimeout(() => { sv.textContent = "saved on this device"; }, 600); }
      const tab = $(`[data-wtab="${cur}"] small`); if (tab) tab.textContent = wcount(v) + " words";
    });
    box.addEventListener("click", async (e) => {
      const tb = e.target.closest("[data-wtab]");
      if (tb) { cur = tb.dataset.wtab; history.replaceState(null, "", "#" + cur); draw(); window.scrollTo(0, 0); box.scrollTop = 0; return; }
      const b = e.target.closest("[data-wsub]");
      if (!b) return;
      const t = b.dataset.wsub, body = $("#wtext").value, n = wcount(body), msg = b.nextElementSibling;
      if (n < 50) { msg.className = "msg err"; msg.textContent = `Your answer has only ${n} words. Write more before submitting.`; return; }
      if (!confirm(`Submit your ${t === "task1" ? "Task 1 answer" : "Task 2 essay"} (${n} words)? You cannot change it after submitting.`)) return;
      b.disabled = true; msg.className = "msg"; msg.textContent = "Submitting…";
      try {
        let row = rows[t];
        if (!row) {
          const ins = await RGN.sb.from("writing").insert({ student_id: who.user.id, assignment_id: A.id, unit: 0, task: t, body, words: n }).select().single();
          if (ins.error) throw ins.error;
          row = ins.data;
        }
        const now = new Date().toISOString();
        const up = await RGN.sb.from("writing").update({ body, words: n, submitted_at: now, updated_at: now }).eq("id", row.id).select().single();
        if (up.error) throw up.error;
        rows[t] = up.data;
        try { localStorage.removeItem(wKey(t)); } catch (err) {}
        if (tasks.every(sent) && !isDone(f.key)) await record(f.key, 0, 0);
        toast(`${t === "task1" ? "Task 1" : "Task 2"} sent to your teacher ✓`);
        const next = tasks.find((x) => !sent(x));
        draw();
        if (next) { const nb = $(`[data-wtab="${next}"]`); if (nb) nb.classList.add("nudge"); }
      } catch (err) { b.disabled = false; msg.className = "msg err"; msg.textContent = "Could not submit. " + RGN.friendly(err); }
    });
  }

  /* ---------- teacher: edit details, add or remove files, delete ---------- */
  const MAXB = 50 * 1048576;
  let picked = [];
  const two = (n) => String(n).padStart(2, "0");
  const safeName = (n) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-80);
  function editPanel() {
    const d = new Date(A.due_at), date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time = `${two(d.getHours())}:${two(d.getMinutes())}`;
    return `<div class="tedit">
      <div class="tbar"><b>Manage this homework</b><span class="sp"></span>
        <button class="small-btn" data-tedit="details">✎ Edit details</button><button class="small-btn" data-tedit="add">＋ Add files</button><button class="small-btn danger" data-tedit="delete">🗑 Delete homework</button></div>
      <div class="tpanel" id="tp-details" hidden>
        <label>Title</label><input class="line" id="e-title" value="${esc(A.title || "")}">
        <label>Instructions for students</label><textarea id="e-note" rows="3">${esc(A.note || "")}</textarea>
        <div class="tgrid"><div><label>Deadline date</label><input class="line" type="date" id="e-date" value="${date}"></div>
          <div><label>Time</label><input class="line" type="time" id="e-time" value="${time}"></div></div>
        <label class="chk"><input type="checkbox" id="e-late"${A.allow_late ? " checked" : ""}> Accept late work</label>
        <div class="actions"><button class="btn" data-tsave="details">Save changes</button><button class="btn ghost" data-tedit="close">Cancel</button><span class="msg" id="e-msg"></span></div>
      </div>
      <div class="tpanel" id="tp-add" hidden>
        <div class="drop" id="e-drop"><b>Choose files</b> or drop them here<br><span class="msg">HTML tests, audio, PDF, Word, pictures · up to 50 MB each</span>
          <input type="file" id="e-files" multiple accept=".html,.htm,.mp3,.m4a,.wav,.ogg,.aac,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.txt,.rtf,.png,.jpg,.jpeg,.gif,.webp"></div>
        <div id="e-picked"></div>
        <div class="actions"><button class="btn" data-tsave="add">Upload and add</button><button class="btn ghost" data-tedit="close">Cancel</button><span class="msg" id="a-msg"></span></div>
      </div></div>`;
  }
  function pickedHtml() {
    return picked.map((f, i) => { const T = HW.FILE[HW.fileType(f.name, f.type)];
      return `<div class="prow">${T.icon} <b>${esc(f.name)}</b> <span class="msg">${T.label} · ${HW.fmtSize(f.size)}${f.size > MAXB ? ' · <b style="color:var(--bad)">too big (max 50 MB)</b>' : ""}</span>
        <button class="small-btn danger" data-unpick="${i}">✕</button></div>`; }).join("");
  }
  /* keep each file's key stable, so scores already recorded still belong to the right file */
  function restamp(files) {
    let max = files.reduce((m, f) => (f.key ? Math.max(m, parseInt(f.key.split(":")[1], 10)) : m), -1);
    files.forEach((f) => { if (!f.key) f.key = "f:" + ++max; });
    const hasHtml = files.some((f) => f.type === "html");
    files.forEach((f) => (f.req = !(hasHtml && f.type === "audio")));
    return files.filter((f) => f.req).map((f) => f.key);
  }
  async function saveFiles(files) {
    const reqs = restamp(files);
    const { error } = await RGN.sb.from("assignments").update({ files, reqs }).eq("id", A.id);
    if (error) throw new Error(error.message);
    A.files = files; A.reqs = reqs;
  }
  async function reload() {
    const { data } = await RGN.sb.from("assignments").select("*").eq("id", A.id).maybeSingle();
    if (data) A = data;
    await renderList();
  }
  function openPanel(name) {
    ["details", "add"].forEach((n) => { const el = $("#tp-" + n); if (el) el.hidden = n !== name; });
  }
  app.addEventListener("change", (e) => { if (e.target.id === "e-files") { addPicked(Array.from(e.target.files)); e.target.value = ""; } });
  app.addEventListener("dragover", (e) => { const d = e.target.closest("#e-drop"); if (d) { e.preventDefault(); d.classList.add("over"); } });
  app.addEventListener("dragleave", (e) => { const d = e.target.closest("#e-drop"); if (d) d.classList.remove("over"); });
  app.addEventListener("drop", (e) => { const d = e.target.closest("#e-drop"); if (d) { e.preventDefault(); d.classList.remove("over"); addPicked(Array.from(e.dataTransfer.files)); } });
  function addPicked(list) { for (const f of list) if (!picked.some((p) => p.name === f.name && p.size === f.size)) picked.push(f); $("#e-picked").innerHTML = pickedHtml(); }

  app.addEventListener("click", async (e) => {
    if (isStudent()) return;
    const t = e.target;
    const ed = t.closest("[data-tedit]");
    if (ed) {
      const v = ed.dataset.tedit;
      if (v === "close") { openPanel(null); picked = []; return; }
      if (v === "details" || v === "add") { openPanel(v); return; }
      if (v === "delete") {
        if (!confirm(`Delete “${A.title || "this homework"}” for good?\n\nIts files will be deleted and students' scores for it will no longer count. This cannot be undone.`)) return;
        ed.disabled = true;
        const { error } = await RGN.sb.from("assignments").delete().eq("id", A.id);
        if (error) { ed.disabled = false; alert("Could not delete. " + RGN.friendly(error)); return; }
        if ((A.files || []).length) await RGN.sb.storage.from(BUCKET).remove(A.files.map((f) => f.path));
        location.href = "teacher.html"; return;
      }
    }
    const up = t.closest("[data-unpick]"); if (up) { picked.splice(+up.dataset.unpick, 1); $("#e-picked").innerHTML = pickedHtml(); return; }
    const sv = t.closest("[data-tsave]");
    if (sv && sv.dataset.tsave === "details") {
      const m = $("#e-msg"), title = $("#e-title").value.trim(), d = $("#e-date").value, tm = $("#e-time").value || "23:59", due = new Date(`${d}T${tm}:00`);
      if (!title) { m.className = "msg err"; m.textContent = "Give the homework a title."; return; }
      if (!d || isNaN(due)) { m.className = "msg err"; m.textContent = "Check the deadline date and time."; return; }
      if (due.getTime() !== new Date(A.due_at).getTime() && due.getTime() < Date.now() && !confirm("This deadline is in the past, so the homework will close now. Save it anyway?")) return;
      sv.disabled = true; m.className = "msg"; m.textContent = "Saving…";
      const { error } = await RGN.sb.from("assignments").update({ title, note: $("#e-note").value.trim(), due_at: due.toISOString(), allow_late: $("#e-late").checked }).eq("id", A.id);
      if (error) { sv.disabled = false; m.className = "msg err"; m.textContent = "Not saved. " + RGN.friendly(error); return; }
      toast("Saved ✓"); await reload(); return;
    }
    if (sv && sv.dataset.tsave === "add") {
      const m = $("#a-msg");
      if (!picked.length) { m.className = "msg err"; m.textContent = "Choose at least one file."; return; }
      if (picked.some((f) => f.size > MAXB)) { m.className = "msg err"; m.textContent = "One of the files is bigger than 50 MB."; return; }
      sv.disabled = true;
      const files = (A.files || []).map((f) => Object.assign({}, f)), done = [];
      let next = files.reduce((mx, f) => Math.max(mx, parseInt((f.key || "f:-1").split(":")[1], 10)), -1);
      try {
        for (let i = 0; i < picked.length; i++) {
          const f = picked[i], k = ++next, type = HW.fileType(f.name, f.type), path = `${A.group_id}/${A.id}/${k}-${safeName(f.name)}`;
          m.className = "msg"; m.textContent = `Uploading ${i + 1} of ${picked.length}: ${f.name}…`;
          const { error } = await RGN.sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || (type === "html" ? "text/html" : "application/octet-stream"), upsert: false });
          if (error) throw new Error(`${f.name}: ${RGN.friendly(error)}`);
          done.push(path); files.push({ path, name: f.name, type, size: f.size, key: "f:" + k });
        }
        await saveFiles(files);
      } catch (err) {
        if (done.length) await RGN.sb.storage.from(BUCKET).remove(done);
        sv.disabled = false; m.className = "msg err"; m.textContent = "Not added. " + RGN.friendly(err); return;
      }
      picked = []; toast("Files added ✓"); await reload(); return;
    }
    const rm = t.closest("[data-rmfile]");
    if (rm) {
      const f = (A.files || []).find((x) => x.key === rm.dataset.rmfile); if (!f) return;
      if (!confirm(`Remove “${HW.pretty(f)}” from this homework?\n\nStudents will no longer see it, and any scores for it will stop counting.`)) return;
      rm.disabled = true;
      try { await saveFiles((A.files || []).filter((x) => x.key !== f.key).map((x) => Object.assign({}, x))); await RGN.sb.storage.from(BUCKET).remove([f.path]); }
      catch (err) { rm.disabled = false; alert("Could not remove. " + RGN.friendly(err)); return; }
      toast("Removed ✓"); await reload(); return;
    }
  });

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
    if (WT && (FI == null || isNaN(FI))) {   // a link to marked writing: open the homework's writing test
      const wf = await HW.findWritingFile(A, RGN.sb);
      if (wf) { FI = wf.index; history.replaceState(null, "", `extra.html?hw=${A.id}&f=${FI}#${/^task[12]$/.test(WT) ? WT : ""}`); }
    }
    if (FI != null && !isNaN(FI)) await renderViewer(FI); else await renderList();
    // the list: new files, deadline changes and done marks show when the student comes back;
    // the download links are made again after 3 hours, before they run out (4 hours)
    let drawnAt = Date.now();
    if (window.RGNFresh && isStudent() && (FI == null || isNaN(FI))) RGNFresh.onReturn(async () => {
      const before = JSON.stringify([A, attempts]);
      const r = await RGN.sb.from("assignments").select("*").eq("id", HWID).maybeSingle();
      if (r.error || !r.data) return;
      const at = await RGN.sb.from("attempts").select("ex, score, total, created_at").eq("assignment_id", HWID).eq("student_id", who.user.id);
      if (at.error) return;   // offline or a hiccup: keep what is shown
      const keepA = A, keepAt = attempts;
      A = r.data; attempts = at.data || [];
      if (JSON.stringify([A, attempts]) === before && Date.now() - drawnAt < 3 * 3600e3) return;
      if (RGNFresh.busy()) { A = keepA; attempts = keepAt; return; }
      const y = window.scrollY; await renderList(); window.scrollTo(0, y); drawnAt = Date.now();
    });
  })();
})();

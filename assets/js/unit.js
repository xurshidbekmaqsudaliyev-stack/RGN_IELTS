/* RGN_IELTS · student unit page
   Renders a unit from data/units/unitNN.json. Answers are checked by the
   check_answers() database function, so no answer keys are stored here. */
(function () {
  "use strict";

  const CFG = window.RGN_CONFIG;
  const params = new URLSearchParams(location.search);
  const UNO = Math.max(1, Math.min(21, parseInt(params.get("u") || "1", 10) || 1));
  const PAD = String(UNO).padStart(2, "0");
  const HWID = /^[0-9a-f-]{36}$/.test(params.get("hw") || "") ? params.get("hw") : null;
  // Saved work lives on this device under one key per student per unit (set once we know who is logged in),
  // the same whether the unit was opened from the menu or from a homework card.
  let STORE_KEY = null;
  let WHO = null, HWA = null, HWDONE = new Set(), HWLAST = null, WROWS = {}, SENT = new Set();
  const isStudent = () => !!(WHO && WHO.role === "student");
  // what the teacher has actually received (students); on the teacher's own account, what was checked here
  const sentSet = () => (HWA ? HWDONE : SENT);
  const isDone = (id) => (isStudent() ? sentSet().has(id) : !!S.first[id]);
  const openBtn = () => "Check answers";   // open answers (1E, 6A, 8B) are checked on the server too
  /* Students see only Part 2 (homework) sections, plus any classwork section their teacher set as homework.
     Classwork is done on the paper worksheet. ALLOWED = null means the full unit (teacher). */
  const STUDENTS_SEE_HOMEWORK_ONLY = true;
  let ALLOWED = null;
  const shown = () => (ALLOWED ? U.sections.filter((s) => ALLOWED.has(s.id)) : U.sections);
  const app = document.getElementById("app");
  let U = null;

  /* ---------------- storage (kept on this device) ---------------- */
  const BLANK = () => ({ ans: {}, res: {}, first: {}, self: {}, w: {}, bank: {} });
  let S = BLANK();
  // save(true) only rewrites this device's copy (after loading or combining); any other call is a change by the student
  function save(quiet) {
    if (!STORE_KEY) return;
    if (quiet !== true) { S.t = Date.now(); queuePush(); }
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) {}
  }
  // leaving or refreshing the page only writes this device's copy (it is not a new change), and sends any change not yet online
  document.addEventListener("rgn-save-now", () => { save(true); flushKeepalive(); });
  window.addEventListener("pagehide", () => { save(true); flushKeepalive(); });

  // put one saved state on top of another: filled-in answers and text win, nothing typed is thrown away
  const filled = (v) => (typeof v === "string" ? v.trim() !== "" : v != null && v !== false);
  function mergeInto(dst, src) {
    if (!src || typeof src !== "object") return dst;
    Object.keys(src).forEach((k) => {
      const v = src[k];
      if (k === "ans") Object.keys(v || {}).forEach((ex) => { const A = (dst.ans[ex] = dst.ans[ex] || {}); Object.keys(v[ex] || {}).forEach((i) => { if (filled(v[ex][i]) || !(i in A)) A[i] = v[ex][i]; }); });
      else if (k === "w" || k === "bank") Object.keys(v || {}).forEach((i) => { if (filled(v[i]) || !(i in dst[k])) dst[k][i] = v[i]; });
      else if (k === "res" || k === "first" || k === "self") Object.assign(dst[k], v || {});
      else if (k === "hl") { const have = new Set((dst.hl || []).map((h) => h.id)); dst.hl = (dst.hl || []).concat((v || []).filter((h) => h && !have.has(h.id))); }
      else if (k === "unsent") dst.unsent = Object.assign(dst.unsent || {}, v || {});
      else if (v != null) dst[k] = v;
    });
    return dst;
  }
  // Before v36 drafts had no student name: one for the menu link and one per homework link. The first
  // student to open this unit on this device takes them over, merged into one, and the old copies go.
  // (A teacher account never takes them, so a student's work is not lost on a shared computer.)
  function openStore(uid, takeOld) {
    STORE_KEY = `rgn:unit${PAD}:u:${uid}`;
    const plain = "rgn:unit" + PAD, mineHw = HWID ? plain + ":hw:" + HWID : null, old = [];
    let mine = null;
    try {
      mine = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (takeOld) for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k === plain || k.startsWith(plain + ":hw:")) old.push(k); }
    } catch (e) {}
    const rank = (k) => (k === plain ? 0 : k === mineHw ? 2 : 1);
    old.sort((a, b) => rank(a) - rank(b));
    const base = BLANK();
    old.forEach((k) => { try { mergeInto(base, JSON.parse(localStorage.getItem(k) || "{}")); } catch (e) {} });
    if (mine) mergeInto(base, mine);
    S = base;
    if (old.length || !mine) save(true);
    old.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
  }

  /* ---------------- the same work on every device (v38) ----------------
     The student's work on this unit is also kept on the server (table drafts, one row per student per unit).
     Opening the unit combines the two copies: the newer copy wins, and anything found in only one copy is kept.
     Changes go up a moment after typing stops, and when the page closes. Without internet the work stays on
     this device and goes up when the connection is back. Teacher accounts keep their work on the device only. */
  const DKEY = "unit" + PAD;
  let DREV = 0, pushT = null, pushing = false, dirty = false, TOKEN = null, SAVEST = "", CHG = 0;
  const syncOn = () => !!(window.RGN && WHO && WHO.role === "student" && STORE_KEY);
  const clone = (o) => JSON.parse(JSON.stringify(o || {}));
  const anyAns = (st, ex) => Object.values((st.ans || {})[ex] || {}).some(filled);
  const sameAns = (a, b, ex) => {
    const x = (a.ans || {})[ex] || {}, y = (b.ans || {})[ex] || {};
    return [...new Set(Object.keys(x).concat(Object.keys(y)))].every((i) => String(x[i] == null ? "" : x[i]).trim() === String(y[i] == null ? "" : y[i]).trim());
  };
  // add to dst everything that only src has (dst keeps its own values)
  function fillFrom(dst, src) {
    if (!src || typeof src !== "object") return dst;
    ["ans", "res", "first", "self", "w", "bank"].forEach((k) => (dst[k] = dst[k] || {}));
    Object.keys(src).forEach((k) => {
      const v = src[k];
      if (k === "ans") Object.keys(v || {}).forEach((ex) => {
        const A = (dst.ans[ex] = dst.ans[ex] || {});
        Object.keys(v[ex] || {}).forEach((i) => { if (!filled(A[i]) && filled(v[ex][i])) A[i] = v[ex][i]; });
      });
      // a result belongs to the answers it was checked with: take it only if this copy has no answers there, or the same ones
      else if (k === "res") Object.keys(v || {}).forEach((ex) => { if (!(ex in dst.res) && (!anyAns(dst, ex) || sameAns(dst, src, ex))) dst.res[ex] = v[ex]; });
      else if (k === "first" || k === "self") Object.keys(v || {}).forEach((i) => { if (!(i in dst[k])) dst[k][i] = v[i]; });
      else if (k === "w" || k === "bank") Object.keys(v || {}).forEach((i) => { if (!filled(dst[k][i]) && filled(v[i])) dst[k][i] = v[i]; });
      else if (k === "hl") { const have = new Set((dst.hl || []).map((h) => h.id)); dst.hl = (dst.hl || []).concat((v || []).filter((h) => h && !have.has(h.id))); }
      else if (k === "unsent") Object.keys(v || {}).forEach((i) => { dst.unsent = dst.unsent || {}; if (!(i in dst.unsent) && !(dst.res && dst.res[i])) dst.unsent[i] = v[i]; });
      else if (!(k in dst) && v != null) dst[k] = v;
    });
    return dst;
  }
  function combine(a, b) {
    const newer = (+(a && a.t) || 0) >= (+(b && b.t) || 0) ? a : b, older = newer === a ? b : a;
    return fillFrom(Object.assign(BLANK(), clone(newer)), older);
  }
  function paintSave() {
    const el = document.getElementById("savest");
    if (!el) return;
    if (!syncOn()) { el.textContent = ""; return; }
    const T = { saving: ["Saving…", "Saving your work online"], ok: ["Saved ✓", "Your work is saved online, so it also opens on your other devices."], local: ["Saved on this device", "No connection right now. Your work is safe on this device and goes online when the connection is back."] }[SAVEST];
    el.textContent = T ? T[0] : ""; el.title = T ? T[1] : ""; el.className = "savest " + (SAVEST || "");
  }
  function setSave(k) { SAVEST = k; paintSave(); }
  function queuePush(delay) {
    if (!syncOn()) return;
    dirty = true; CHG++; if (SAVEST !== "local") setSave("saving");
    clearTimeout(pushT); pushT = setTimeout(push, delay == null ? 1500 : delay);
  }
  async function token() {
    try { const { data } = await RGN.sb.auth.getSession(); TOKEN = data && data.session ? data.session.access_token : TOKEN; } catch (e) {}
    return TOKEN;
  }
  // read the server copy and combine it with this one; true when this device's work changed
  async function pull() {
    const { data, error } = await RGN.sb.from("drafts").select("data, rev").eq("student_id", WHO.user.id).eq("key", DKEY).maybeSingle();
    if (error) throw error;
    if (!data) { DREV = 0; return false; }
    if (data.rev === DREV) return false;
    DREV = data.rev;
    const before = JSON.stringify(S);
    S = combine(S, data.data || {});
    const changed = JSON.stringify(S) !== before;
    if (changed) save(true);
    if (JSON.stringify(S) !== JSON.stringify(Object.assign(BLANK(), data.data || {}))) dirty = true;   // this device has work the server does not
    return changed;
  }
  // show work that came in from another device: the box being typed in is never touched
  function showPulled() {
    if (!U) return;
    if (window.RGNFresh && RGNFresh.busy()) { syncFields(); paintUnsent(); updateProgress(); return; }
    const y = window.scrollY; RX = null; route(); window.scrollTo(0, y);
  }
  async function push() {
    if (!syncOn() || !dirty) return;
    if (pushing) { clearTimeout(pushT); pushT = setTimeout(push, 800); return; }
    pushing = true; const sent = CHG; setSave("saving");
    try {
      if (navigator.onLine === false) throw new Error("offline");
      for (let i = 0; i < 4; i++) {
        const { data, error } = await RGN.sb.rpc("save_draft", { p_key: DKEY, p_data: S, p_rev: DREV });
        if (error) throw error;
        if (data > 0) { DREV = data; break; }
        // another device saved first: take its work in, then save the combined copy
        if (await pull()) showPulled();
        if (i === 3) throw new Error("busy");
      }
      if (CHG === sent) dirty = false;   // changes made while saving go up next time
      setSave(dirty ? "saving" : "ok");
    } catch (e) { setSave("local"); }
    pushing = false;
    if (dirty) { clearTimeout(pushT); pushT = setTimeout(push, SAVEST === "local" ? 20000 : 1500); }
  }
  // the page is closing: send the last changes even if the page is gone before the answer comes back
  function flushKeepalive() {
    if (!syncOn() || !dirty || !TOKEN) return;
    try {
      const body = JSON.stringify({ p_key: DKEY, p_data: S, p_rev: DREV });
      if (body.length > 60000) return;
      fetch(CFG.supabaseUrl + "/rest/v1/rpc/save_draft", { method: "POST", keepalive: true, body,
        headers: { apikey: CFG.supabaseKey, Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" } }).catch(() => {});
      DREV = -2;   // unknown now: the next save reads the server copy first
    } catch (e) {}
  }
  window.addEventListener("online", () => { if (dirty) queuePush(300); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && dirty) { clearTimeout(pushT); push(); } });
  // work sent from another device before v38 (exercise answers and results, writing) is filled in from the teacher's records
  function fillFromRecords(atts, wrows) {
    const by = {};
    (atts || []).forEach((x) => { (by[x.ex] = by[x.ex] || []).push(x); });
    let changed = false;
    Object.keys(by).forEach((ex) => {
      const list = by[ex], last = list[list.length - 1], firstA = list.find((x) => x.total > 0);
      if (!anyAns(S, ex) && !S.res[ex] && last && last.responses && Object.keys(last.responses).length) {
        S.ans[ex] = Object.assign({}, last.responses);
        if (last.total > 0) S.res[ex] = { items: last.results || {}, score: last.score, total: last.total };
        changed = true;
      }
      if (!S.first[ex] && firstA) { S.first[ex] = { score: firstA.score, total: firstA.total, at: Date.parse(firstA.created_at) || Date.now() }; changed = true; }
    });
    Object.values(wrows || {}).forEach((r) => {
      const f = r.task === "task1" ? "task1" : "essay";
      if (r.body && !filled(S.w[f])) { S.w[f] = r.body; changed = true; }
    });
    return changed;
  }
  async function syncOnOpen() {
    if (!syncOn()) return;
    token();
    const work = (async () => {
      const before = JSON.stringify(S);
      await pull();
      const { data } = await RGN.sb.from("attempts").select("ex, responses, results, score, total, created_at").eq("unit", UNO).eq("student_id", WHO.user.id).order("created_at");
      if (fillFromRecords(data, WROWS)) dirty = true;
      if (JSON.stringify(S) !== before) save(true);
      if (dirty) queuePush(200); else setSave("ok");
    })();
    // a slow connection must not hold the page: after 5 seconds it opens with this device's copy
    await Promise.race([work.catch(() => { dirty = true; setSave("local"); queuePush(20000); }), new Promise((r) => setTimeout(r, 5000))]);
  }
  const ans = (ex) => (S.ans[ex] = S.ans[ex] || {});

  /* ---------------- helpers ---------------- */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const words = (t) => (String(t || "").trim().match(/\S+/g) || []).length;
  const LET = "ABCDEFGHIJKLMNOP";

  async function check(ex, responses) {
    if (window.RGN) {
      const student = WHO && WHO.role === "student";
      const { data, error } = student
        ? await RGN.sb.rpc("submit_answers", { p_unit: UNO, p_ex: ex, p_responses: responses, p_assignment: HWA ? HWA.id : null })
        : await RGN.sb.rpc("check_answers", { p_unit: UNO, p_ex: ex, p_responses: responses });
      if (error) throw new Error(error.message);
      if (student && HWA) { HWDONE.add(ex); HWLAST = new Date().toISOString(); }
      if (student) SENT.add(ex);
      return data;
    }
    const r = await fetch(CFG.supabaseUrl + "/rest/v1/rpc/check_answers", {
      method: "POST",
      headers: { apikey: CFG.supabaseKey, Authorization: "Bearer " + CFG.supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_unit: UNO, p_ex: ex, p_responses: responses }),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }

  function speak(t) {
    try {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = "en-GB"; u.rate = 0.9;
      const v = speechSynthesis.getVoices().find((v) => /en-GB/i.test(v.lang));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }

  /* gaps: {{g}} = one gap per item, {{n}} = numbered gap */
  function gapify(html, ex, item) {
    let k = 0;
    return html.replace(/\{\{(g|\d+)\}\}/g, (m, g) => {
      const id = g === "g" ? String(item) + (k++ ? "." + k : "") : g;
      const v = esc(ans(ex)[id] || "");
      const lab = g === "g" ? "" : `<span class="gn">(${g})</span> `;
      return `${lab}<input class="gap" data-i="${id}" value="${v}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Answer ${id}">`;
    });
  }

  /* ---------------- exercise renderers ---------------- */
  function boxHtml(box) {
    if (!box) return "";
    return `<div class="box" aria-label="Word box">${box.map((w) => `<button type="button" data-w="${esc(w)}">${w}</button>`).join("")}</div>`;
  }

  function exHtml(ex) {
    let body = "";
    const A = ans(ex.id);
    switch (ex.kind) {
      case "select":
        body = `<ol class="items">${ex.items.map((it) => `
          <li class="it" data-item="${it.n}"><span class="n">${it.n}</span><div class="body">
            <div class="p">${it.p}</div>
            <select data-i="${it.n}"${ex.options.length === ex.items.length ? ' class="msel"' : ""}><option value="">Choose…</option>${ex.options.map((o) => `<option value="${esc(o.v)}"${A[it.n] === o.v ? " selected" : ""}>${o.t}</option>`).join("")}</select>
            <div class="slot"></div></div></li>`).join("")}</ol>`;
        break;
      case "gaptext":
        body = boxHtml(ex.box) + `<div class="para">${gapify(ex.text, ex.id)}</div><div class="slot"></div>`;
        break;
      case "gaps":
        body = boxHtml(ex.box) + `<ol class="items">${ex.items.map((it) => `
          <li class="it" data-item="${it.n}"><span class="n">${it.n}</span><div class="body">
            <div class="p">${gapify(it.p, ex.id, it.n)}${it.tag ? `<span class="tag">${it.tag}</span>` : ""}</div><div class="slot"></div></div></li>`).join("")}</ol>`;
        break;
      case "choice":
        body = `<ol class="items">${ex.items.map((it) => `
          <li class="it" data-item="${it.n}"><span class="n">${it.n}</span><div class="body">
            <div class="p">${it.pre} <b>…</b> ${it.post}</div>
            <div class="opts">${it.opts.map((o) => `<button type="button" class="opt${A[it.n] === o ? " sel" : ""}" data-i="${it.n}" data-v="${esc(o)}">${o}</button>`).join("")}</div>
            <div class="slot"></div></div></li>`).join("")}</ol>`;
        break;
      case "mcq":
        body = `<ol class="items">${ex.items.map((it) => `
          <li class="it" data-item="${it.n}"><span class="n">${it.n}</span><div class="body">
            <div class="p">${it.p.replace(/\{\{g\}\}/g, "<b>________</b>")}</div>
            <div class="opts">${it.opts.map((o, j) => `<button type="button" class="opt${A[it.n] === o ? " sel" : ""}" data-i="${it.n}" data-v="${esc(o)}"><b>${LET[j]}</b>${o}</button>`).join("")}</div>
            <div class="slot"></div></div></li>`).join("")}</ol>`;
        break;
      case "correct":
        body = `<ol class="items">${ex.items.map((it) => `
          <li class="it" data-item="${it.n}"><span class="n">${it.n}</span><div class="body">
            <div class="p">${it.p}</div>
            <input class="line" data-i="${it.n}" value="${esc(A[it.n] || "")}" placeholder="Correct word" autocomplete="off" autocapitalize="off" spellcheck="false">
            <div class="slot"></div></div></li>`).join("")}</ol>`;
        break;
      case "open":
        body = `<ol class="items">${ex.items.map((it) => `
          <li class="it" data-item="${it.n}"><span class="n">${it.n}</span><div class="body">
            <span class="orig">${it.p}</span>${it.use ? `<span class="use">Use: ${it.use}</span>` : ""}
            <textarea data-i="${it.n}" rows="2" placeholder="Your answer">${esc(A[it.n] || "")}</textarea>
            <div class="slot"></div></div></li>`).join("")}</ol>`;
        break;
    }
    const btn = ex.kind === "open" ? openBtn() : "Check answers";
    return `<div class="ex" id="ex-${ex.id}" data-ex="${ex.id}">
      <div class="exh"><span class="code">${ex.id}</span><h3>${ex.title}</h3></div>
      ${ex.instr ? `<p class="instr">${ex.instr}</p>` : ""}${body}
      <div class="actions"><button class="btn" data-act="check">${btn}</button><span class="score" hidden></span><span class="msg"></span>${isStudent() ? `<button type="button" class="flagbtn" data-flag="${ex.id}" title="Something wrong with this exercise? Tell your teacher.">⚑ Report a problem</button>` : ""}<span class="unsent-note" hidden>⚠ Not sent to your teacher yet. Press <b>Check answers</b>.</span></div></div>`;
  }

  function collect(el) {
    const r = {};
    $$("[data-i]", el).forEach((x) => {
      if (x.matches("button.opt")) { if (x.classList.contains("sel")) r[x.dataset.i] = x.dataset.v; }
      else if (x.matches("input,select,textarea")) r[x.dataset.i] = x.value;
    });
    return r;
  }

  function bindInputs(el, exId) {
    const touched = () => { if (isStudent() && !el.classList.contains("locked")) { S.unsent = S.unsent || {}; S.unsent[exId] = 1; save(); paintUnsent(); } };
    ["input", "change"].forEach((t) => el.addEventListener(t, (e) => { if (e.target.matches && e.target.matches("[data-i]")) touched(); }));
    el.addEventListener("click", (e) => { if (e.target.closest("button.opt, .box button")) setTimeout(touched, 0); });
    el.addEventListener("input", (e) => {
      const x = e.target;
      if (x.dataset && x.dataset.i) { ans(exId)[x.dataset.i] = x.value; save(); markUsed(el); clearMark(x); }
    });
    el.addEventListener("change", (e) => {
      const x = e.target;
      if (x.matches("select") && x.dataset.i) { ans(exId)[x.dataset.i] = x.value; save(); clearMark(x); }
    });
    let lastGap = null;
    el.addEventListener("focusin", (e) => { if (e.target.matches(".gap")) lastGap = e.target; });
    el.addEventListener("click", (e) => {
      const o = e.target.closest("button.opt");
      if (o && !el.classList.contains("locked")) {
        $$(`button.opt[data-i="${o.dataset.i}"]`, el).forEach((b) => b.classList.toggle("sel", b === o));
        ans(exId)[o.dataset.i] = o.dataset.v; save(); clearMark(o);
      }
      const w = e.target.closest(".box button");
      if (w) {
        const gapsEls = $$(".gap", el);
        const target = (lastGap && document.body.contains(lastGap)) ? lastGap : gapsEls.find((g) => !g.value);
        if (target) {
          target.value = w.dataset.w; ans(exId)[target.dataset.i] = target.value; save(); markUsed(el); clearMark(target);
          const next = gapsEls[gapsEls.indexOf(target) + 1];
          (next || target).focus(); lastGap = next || target;
        }
      }
    });
    markUsed(el);
  }

  function fit(g) { if (g.tagName === "INPUT") g.style.width = Math.min(Math.max(7.5, g.value.length * 0.62 + 2), 22) + "em"; }

  function markUsed(el) {
    matchUsed(el);
    $$("input.gap", el).forEach(fit);
    const vals = $$(".gap", el).map((g) => g.value.trim().toLowerCase()).filter(Boolean);
    $$(".box button", el).forEach((b) => b.classList.toggle("used", vals.includes(b.dataset.w.toLowerCase())));
  }
  /* One-to-one matching (each option fits exactly one question): an option already chosen for another
     question is greyed out, marked "(used in 7)" and moved to the end of the list. Picking it anyway
     moves it here and empties the other question, so one option is never chosen twice. */
  function matchUsed(el) {
    const sels = $$("select.msel", el);
    if (!sels.length) return;
    const owner = {};
    sels.forEach((s) => { if (s.value) owner[s.value] = s.dataset.i; });
    sels.forEach((s) => {
      const opts = [...s.options].slice(1);
      opts.forEach((o, i) => {
        if (!o.dataset.t) { o.dataset.t = o.textContent; o.dataset.o = i; }
        const by = owner[o.value], used = !!by && by !== s.dataset.i;
        o.textContent = used ? `${o.dataset.t}  (used in ${by})` : o.dataset.t;
        o.classList.toggle("used", used);
      });
      opts.sort((a, b) => (a.classList.contains("used") - b.classList.contains("used")) || (a.dataset.o - b.dataset.o))
          .forEach((o) => s.appendChild(o));
    });
  }
  document.addEventListener("change", (e) => {
    const s = e.target;
    if (!s.matches || !s.matches("select.msel") || !s.value || e.rgnMove) return;
    const box = s.closest("[data-ex]"); if (!box) return;
    $$("select.msel", box).forEach((o) => {
      if (o !== s && o.value === s.value) {
        o.value = "";
        const ev = new Event("change", { bubbles: true }); ev.rgnMove = true; o.dispatchEvent(ev);
      }
    });
    matchUsed(box);
  }, true);
  function clearMark(x) {
    const li = x.closest(".it"); if (li) li.classList.remove("ok", "bad");
    x.classList.remove("ok", "bad");
  }

  function scoreClass(s, t) { const p = t ? s / t : 0; return p >= 0.8 ? "good" : p >= 0.5 ? "mid" : "low"; }

  function showResult(el, exId, res, kind) {
    const items = res.items || {};
    const total = res.total || 0;
    $$(".gfb", el).forEach((x) => x.remove());
    const inline = [];
    const groups = new Map(); // gaps in a reading summary, notes or table: one answers table under the group
    const groupSlot = (g) => {
      const box = g.closest(".notes"); if (!box) return null;
      let n = box.nextElementSibling;
      while (n && !n.classList.contains("slot")) n = n.nextElementSibling;
      return n;
    };
    Object.keys(items).forEach((k) => {
      const r = items[k];
      const li = $(`.it[data-item="${k}"]`, el);
      const slot = li ? $(".slot", li) : null;
      const why = r.note ? `<span class="why">${r.note}</span>` : "";
      if (r.open && li) {
        // open answer, checked on the server: right or wrong, with the reason and the model
        li.classList.toggle("ok", !!r.ok); li.classList.toggle("bad", !r.ok);
        const word = exId === "6A";
        if (slot) slot.innerHTML = r.ok
          ? `<div class="fb ok">✓ Correct${word ? "" : `<span class="mdl">Model: ${r.show}</span>`}</div>`
          : `<div class="fb bad">✗ ${r.why ? esc(r.why) + " " : "Not quite. "}${word ? "Answer" : "Model"}: <b>${r.show}</b>${why}</div>`;
        return;
      }
      if (r.ok === null || r.ok === undefined) {
        // model answer, self-marked
        if (slot) {
          const mine = S.self[exId] && S.self[exId][k];
          slot.innerHTML = `<div class="fb model"><b>Model:</b> ${r.show}${why}</div>
            <div class="self" data-k="${k}"><button type="button" class="y${mine === 1 ? " on" : ""}" data-s="1">✓ Mine is correct</button><button type="button" class="n${mine === 0 ? " on" : ""}" data-s="0">✗ Not yet</button></div>`;
        }
        return;
      }
      if (li) {
        li.classList.toggle("ok", r.ok); li.classList.toggle("bad", !r.ok);
        $$(".opt", li).forEach((b) => {
          b.classList.remove("right", "wrong");
          if (b.classList.contains("sel")) b.classList.add(r.ok ? "right" : "wrong");
        });
        if (slot) slot.innerHTML = r.ok ? (r.note ? `<div class="fb ok">✓ ${r.note}</div>` : "") : `<div class="fb bad">Answer: <b>${r.show}</b>${why}</div>`;
      } else {
        const g = $(`.gap[data-i="${k}"]`, el);
        if (g) {
          g.classList.remove("ok", "bad");
          g.classList.add(r.ok ? "ok" : "bad");
          const gs = groupSlot(g);
          if (gs) { if (!groups.has(gs)) groups.set(gs, []); groups.get(gs).push([k, r, g]); }
          else if (!r.ok) inline.push(`<b>(${k})</b> ${r.show}`);
        }
      }
    });
    groups.forEach((rows, gs) => {
      const yours = (g) => {
        const v = (g.value || "").trim();
        if (!v) return `<span class="none">no answer</span>`;
        if (g.tagName === "SELECT") {
          const lb = gs.previousElementSibling && gs.previousElementSibling.classList.contains("lbox") ? gs.previousElementSibling : null;
          const o = lb && $$("div", lb).find((d) => ($("b", d) || {}).textContent === v);
          return esc(v) + (o ? ` (${esc(o.textContent.slice(v.length).trim())})` : "");
        }
        return esc(v);
      };
      const where = (n) => (/^[A-Z]$/.test(n) ? `Paragraph ${n}` : n);
      gs.innerHTML = `<div class="anstab"><table class="rtable"><tr><th>Question</th><th>Your answer</th><th>Correct answer</th></tr>${rows.map(([k, r, g]) => `<tr class="${r.ok ? "ok" : "bad"}"><td><b>${k}</b> ${r.ok ? "✓" : "✗"}</td><td>${yours(g)}</td><td><b>${r.show}</b>${r.note ? `<span class="why">${where(r.note)}</span>` : ""}<span data-evrow="${k}"></span></td></tr>`).join("")}</table></div>`;
    });
    if (exId === "5") showEvidence(res);
    const pslot = $(".para + .slot", el);
    if (pslot) pslot.innerHTML = inline.length ? `<div class="fb bad">Corrections: ${inline.join(" · ")}</div>` : "";
    const sc = $(".score", el), msg = $(".msg", el);
    if (total) {
      sc.hidden = false; sc.className = "score " + scoreClass(res.score, total);
      sc.textContent = `${res.score} / ${total}`;
      msg.textContent = res.score === total ? "Excellent!" : "Check the corrections, then try again.";
    } else if (kind === "open") {
      sc.hidden = true; msg.textContent = "Compare with the model and mark each answer.";
    } else {
      sc.hidden = true; msg.className = "msg err"; msg.textContent = "Answers for this exercise are not available yet.";
    }
  }

  async function runCheck(el, ex) {
    const btn = $("[data-act=check]", el), msg = $(".msg", el);
    const responses = collect(el);
    {
      const need = new Set($$("[data-i]", el).map((x) => x.dataset.i));
      const done = Object.keys(responses).filter((k) => String(responses[k]).trim()).length;
      if (done < need.size && !btn.dataset.warned) {
        btn.dataset.warned = "1";
        msg.className = "msg"; msg.textContent = `You have answered ${done} of ${need.size}. Press again to check anyway.`;
        return;
      }
    }
    btn.disabled = true; msg.className = "msg"; msg.textContent = "Checking…";
    try {
      const res = await check(ex.id, responses);
      S.res[ex.id] = res;
      if (!S.first[ex.id]) S.first[ex.id] = { score: res.score, total: res.total, at: Date.now() };
      if (S.unsent) delete S.unsent[ex.id];
      save();
      showResult(el, ex.id, res, ex.kind);
      el.classList.add("locked");
      btn.disabled = false; btn.textContent = "Try again";
      btn.dataset.act = "retry";
      updateProgress(); paintUnsent();
    } catch (e) {
      btn.disabled = false; msg.className = "msg err";
      msg.textContent = "Could not check right now. Check your internet connection and try again.";
    }
  }

  function resetEx(el, ex) {
    el.classList.remove("locked");
    $$(".it", el).forEach((li) => li.classList.remove("ok", "bad"));
    $$(".gap", el).forEach((g) => g.classList.remove("ok", "bad"));
    $$(".opt", el).forEach((b) => b.classList.remove("right", "wrong"));
    $$(".slot", el).forEach((s) => (s.innerHTML = ""));
    if (ex.id === "5") $$("#rxLeft mark.ev").forEach(unwrap);
    const btn = $("[data-act]", el);
    btn.dataset.act = "check"; btn.dataset.warned = ""; btn.innerHTML = ex.kind === "open" ? openBtn() : "Check answers";
    $(".score", el).hidden = true; $(".msg", el).textContent = "";
    delete S.res[ex.id]; save();
    if (ex.id === "5") { RX = null; delete S.rx; if ($("#rxTimer")) { RX = newRx(); saveRx(); paintRx(); } else save(); }
  }

  function mountExercise(el, ex) {
    bindInputs(el, ex.id);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]");
      if (b && b.dataset.act === "check") runCheck(el, ex);
      else if (b && b.dataset.act === "retry") resetEx(el, ex);
      const s = e.target.closest(".self button");
      if (s) {
        const k = s.parentElement.dataset.k;
        S.self[ex.id] = S.self[ex.id] || {}; S.self[ex.id][k] = +s.dataset.s; save();
        $$("button", s.parentElement).forEach((x) => x.classList.toggle("on", x === s));
      }
    });
    if (S.res[ex.id]) {
      showResult(el, ex.id, S.res[ex.id], ex.kind);
      el.classList.add("locked");
      const btn = $("[data-act]", el);
      btn.dataset.act = "retry"; btn.textContent = "Try again";
    }
  }

  /* ---------------- section content ---------------- */
  function vocabHtml(groups) {
    return `<div class="toolbar"><label class="toggle"><input type="checkbox" data-hide> Hide meanings (test yourself)</label></div>
      ${groups.map((g) => `<div class="grp">${g.group} · ${g.items.length}</div>${g.items.map((v) => `
        <div class="wcard"><div class="w"><b>${v.w}</b><span class="ipa">${v.ipa}</span><button class="say" data-say="${esc(v.w)}" aria-label="Listen">🔊</button></div>
        <p class="d">${v.d}</p><p class="e">${v.e}</p><span class="c">+ ${v.c}</span></div>`).join("")}`).join("")}`;
  }
  function chunksHtml(groups) {
    return `<div class="toolbar"><label class="toggle"><input type="checkbox" data-hide> Hide meanings (test yourself)</label></div>
      ${groups.map((g) => `<div class="grp">${g.group}</div>${g.items.map((c) => `
        <div class="wcard"><div class="w"><span class="ch">${c.c}</span></div><p class="m">${c.m}</p><p class="e">${c.e}</p></div>`).join("")}`).join("")}`;
  }

  // the banner scrolls to the feedback without changing the address (the address picks the section)
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-fbjump]"); if (!a) return;
    e.preventDefault();
    const el = document.getElementById("fb-" + a.dataset.fbjump);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, true);
  // shown at the top of a writing section once the teacher has marked it, so feedback is not missed
  function fbBanner(task) {
    const row = WROWS[task];
    if (!row || !row.marked_at || !WHO || WHO.role !== "student") return "";
    try { localStorage.setItem("rgn:fb:" + row.id, row.marked_at); } catch (e) {}
    const o = row.marks && row.marks.overall != null ? Number(row.marks.overall).toFixed(1) : "";
    return `<a class="fbban" href="#fb-${task}" data-fbjump="${task}"><span class="b">${o ? `Band ${o}` : "✓"}</span><span><b>Your teacher has marked this.</b><br>See your feedback ↓</span></a>`;
  }

  // the planning boxes follow the essay type (a causes and solutions essay is not planned as for and against);
  // the boxes keep their saved names, so nothing a student has written is lost
  function essayKind(W) {
    const q = `${W.q} ${W.qq}`.toLowerCase();
    if (/\b(causes?|reasons?|problems?)\b/.test(q) && /\b(measures?|solutions?|solve|tackle|be done)\b/.test(q)) return { h: "Causes and solutions", a: "Causes", b: "Solutions", p1: "Body 1 · causes", p2: "Body 2 · solutions", pos: "My main answer" };
    if (/\badvantages\b/.test(q) && /\bdisadvantages\b/.test(q)) return { h: "Advantages and disadvantages", a: "Advantages", b: "Disadvantages", p1: "Body 1 · the weaker side", p2: "Body 2 · the stronger side (your view)", pos: "My position" };
    if (/discuss both views/.test(q)) return { h: "Both views", a: "Ideas for the first view", b: "Ideas for the second view", p1: "Body 1 · the first view", p2: "Body 2 · the second view", pos: "My opinion" };
    if (/positive or (a )?negative/.test(q)) return { h: "Positive and negative points", a: "Positive points", b: "Negative points", p1: "Body 1", p2: "Body 2", pos: "My position" };
    if ((String(W.qq).match(/\?/g) || []).length >= 2) return { h: "Ideas for each question", a: "Ideas for question 1", b: "Ideas for question 2", p1: "Body 1 · question 1", p2: "Body 2 · question 2", pos: "My answers" };
    return { h: "Ideas for and against", a: "Ideas for", b: "Ideas against", p1: "Body 1", p2: "Body 2", pos: "My position" };
  }

  function writingHtml(W) {
    const K = essayKind(W);
    const f = (k, ph, rows) => `<textarea data-w="${k}" rows="${rows || 2}" placeholder="${ph || ""}">${esc(S.w[k] || "")}</textarea>`;
    const ideas = Array.from({ length: W.ideas }, (_, i) => i);
    const checks = ["3 nouns from Section 1", "3 chunks from Section 2", "2 verbs + their collocations", "1 concession (Admittedly, … / While …)", "2 adjectives / adverbs", "1 specific, well-developed example"];
    return `${fbBanner("task2")}<div class="task"><div class="lab">WRITING TASK 2</div>
      <p class="small">You should spend about 40 minutes on this task. Write about the following topic:</p>
      <p class="q">${W.q}<br><br>${W.qq}</p>
      <p class="small">Give reasons for your answer and include any relevant examples from your own knowledge or experience. Write at least 250 words.</p></div>
    <div class="ex"><div class="exh"><span class="code">1</span><h3>Analyse the question</h3></div>
      <div class="plan two">${[["Question type"], ["Topic"], ["Key claim"], ["My position", K.pos]].map(([l, shown]) => `<div><label>${shown || l}</label>${f("an-" + l, "", 1)}</div>`).join("")}</div></div>
    <div class="ex"><div class="exh"><span class="code">2</span><h3>Paraphrase the key words</h3></div>
      <div class="plan two">${W.keywords.map((k) => `<div><label>${k}</label>${f("pp-" + k, "", 1)}</div>`).join("")}</div></div>
    <div class="ex"><div class="exh"><span class="code">3</span><h3>${K.h}</h3></div>
      <div class="plan two"><div><label>${K.a}</label>${f("for", ideas.map((i) => "•").join("\n"), W.ideas + 1)}</div><div><label>${K.b}</label>${f("against", ideas.map((i) => "•").join("\n"), W.ideas + 1)}</div></div></div>
    <div class="ex"><div class="exh"><span class="code">4</span><h3>Paragraph plan</h3></div>
      <div class="plan">${[["Introduction"], ["Body 1", K.p1], ["Body 2", K.p2], ["Conclusion"]].map(([l, shown]) => `<div><label>${shown || l}</label>${f("pl-" + l, "", 2)}</div>`).join("")}</div></div>
    <div class="ex"><div class="exh"><span class="code">5</span><h3>Your essay</h3></div>
      ${f("essay", "Write your essay here…", 14).replace("<textarea", '<textarea class="big"')}
      <div class="wc">Words: <b data-wc="essay">${words(S.w.essay)}</b> · aim for 270–320</div>
      <div class="exh" style="margin-top:16px"><h3 style="font-size:15px">Language checklist · tick when used</h3></div>
      <div class="checks">${checks.map((c, i) => `<label><input type="checkbox" data-c="ck${i}"${S.w["ck" + i] ? " checked" : ""}> ${c}</label>`).join("")}</div>
      ${submitBox("task2", "essay")}
      <div class="actions"><button class="btn ghost" data-guide>Show the planning guide</button><span class="msg"></span></div><div class="slot"></div>
      <div class="tip">When you have finished, compare your essay with the <a href="#s=essay"><b>Band 9 sample essay</b></a> in Section 6.</div></div>`;
  }

  function submitBox(task, field) {
    const sec = task === "task1" ? "task1" : "writing";
    if (!HWA || !HWA.sections.includes(sec) || !WHO || WHO.role !== "student") return "";
    const row = WROWS[task];
    if (row && row.submitted_at) {
      const m = row.marks || {};
      const marked = row.marked_at ? `<div class="model" id="fb-${task}" style="margin-top:10px;scroll-margin-top:90px"><h4>Teacher feedback</h4>${HW.marksHtml(task, m)}${row.comment ? `<p style="font-family:var(--sans);font-size:15px;white-space:pre-wrap">${esc(row.comment)}</p>` : ""}</div>` : "";
      return `<div class="tip" data-sub="${task}">✓ <b>Submitted to your teacher</b> on ${HW.fmtDue(row.submitted_at)}${new Date(row.submitted_at) > new Date(HWA.due_at) ? " · <b>late</b>" : ""}. ${row.marked_at ? "" : "Your teacher will mark it soon."}${marked}</div>`;
    }
    return `<div class="actions" data-sub="${task}"><button class="btn" data-submit="${task}" data-field="${field}">Submit to teacher</button><span class="msg">Homework · due ${HW.fmtDue(HWA.due_at)}</span></div>`;
  }

  async function submitWriting(btn) {
    const task = btn.dataset.submit, body = S.w[btn.dataset.field] || "", n = words(body), msg = btn.nextElementSibling;
    if (n < 50) { msg.className = "msg err"; msg.textContent = `Your answer has only ${n} words. Write more before submitting.`; return; }
    if (!confirm(`Submit your ${task === "task1" ? "Task 1 answer" : "essay"} (${n} words)? You cannot change it after submitting.`)) return;
    btn.disabled = true; msg.className = "msg"; msg.textContent = "Submitting…";
    try {
      const uid = WHO.user.id;
      let row = WROWS[task];
      if (!row) {
        const ins = await RGN.sb.from("writing").insert({ student_id: uid, assignment_id: HWA.id, unit: UNO, task, body, words: n }).select().single();
        if (ins.error) throw ins.error;
        row = ins.data;
      }
      const up = await RGN.sb.from("writing").update({ body, words: n, submitted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", row.id).select().single();
      if (up.error) throw up.error;
      WROWS[task] = up.data; HWDONE.add("w:" + task); HWLAST = up.data.submitted_at;
      const box = btn.closest("[data-sub]"); box.outerHTML = submitBox(task, btn.dataset.field);
      lockWriting(); paintUnsent();
    } catch (e) { btn.disabled = false; msg.className = "msg err"; msg.textContent = "Could not submit. " + RGN.friendly(e); }
  }
  function lockWriting() {
    if (WROWS.task2 && WROWS.task2.submitted_at) { const t = $('[data-w="essay"]'); if (t) t.readOnly = true; }
    if (WROWS.task1 && WROWS.task1.submitted_at) { const t = $('[data-w="task1"]'); if (t) t.readOnly = true; }
  }

  function speakingHtml(Sp) {
    return `<div class="tip"><b>1 · Answer</b> with a direct opinion. <b>2 · Explain</b> with a reason, using a chunk. <b>3 · Extend</b> with an example or contrast.</div>
      <div class="cards">${Sp.cards.map((c, i) => `<div class="spk"><span class="qn">Q${i + 1}</span><div class="qq">${c.q}</div>
        <div class="u">${c.use.map((u) => `<span>${u}</span>`).join("")}</div>
        <div class="timer"><button class="btn ghost" data-timer="${i}">Start 2:00</button><span class="t" id="t${i}"></span></div>
        ${(() => { const m = c.model || (i + 1 === Sp.model_q ? Sp.model : ""); return m ? `<div class="actions"><button class="btn ghost" data-model>Show band 9 answer</button></div><div class="model" hidden><h4>Band 9 sample answer · Q${i + 1}</h4><p>${m}</p><p class="key"><b class="v">bold</b> = unit word · <u class="c">underlined</u> = useful chunk</p></div>` : ""; })()}
      </div>`).join("")}</div>
      <div class="tip"><b>Partner check:</b> while your partner speaks, count the unit words and chunks you hear. Aim for at least two per answer.</div>`;
  }

  /* reading */
  function readingQuestions(R) {
    const A = ans("5");
    const btns = (n, choices) => `<div class="opts">${choices.map((c) => `<button type="button" class="opt${A[n] === c ? " sel" : ""}" data-i="${n}" data-v="${c}">${c}</button>`).join("")}</div>`;
    const sel = (n, opts) => `<select data-i="${n}"><option value="">Choose…</option>${opts.map((o) => `<option value="${esc(o[0])}"${A[n] === o[0] ? " selected" : ""}>${o[1]}</option>`).join("")}</select>`;
    const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
    const paraLetters = R.paras.map((_, i) => [LET[i], "Paragraph " + LET[i]]);
    return R.groups.map((g) => {
      const t = g.type, s = g.start, e = g.end;
      let h = `<div class="qh">Questions ${s}–${e}</div><div class="instr">${g.instr}</div>`;
      const item = (n, inner) => `<li class="it" data-item="${n}"><span class="n">${n}</span><div class="body">${inner}<div class="slot"></div></div></li>`;
      if (t === "tfng" || t === "ynng") {
        const C = t === "tfng" ? ["TRUE", "FALSE", "NOT GIVEN"] : ["YES", "NO", "NOT GIVEN"];
        const L = t === "tfng"
          ? ["if the statement agrees with the information", "if the statement contradicts the information", "if there is no information on this"]
          : ["if the statement agrees with the claims of the writer", "if the statement contradicts the claims of the writer", "if it is impossible to say what the writer thinks about this"];
        h += `<div class="legend">${C.map((c, i) => `<div><b>${c}</b> ${L[i]}</div>`).join("")}</div>`;
        h += `<ol class="items">${g.items.map((x, i) => item(s + i, `<div class="p">${x}</div>${btns(s + i, C)}`)).join("")}</ol>`;
      } else if (t === "headings") {
        h += `<div class="lbox"><h5>List of Headings</h5>${g.options.map((o, i) => `<div><b>${ROMAN[i]}</b>${o}</div>`).join("")}</div>`;
        if (g.example) h += `<p class="instr"><i>Example:</i> ${g.example[0]} · <b>Answer: ${g.example[1]}</b></p>`;
        h += `<ol class="items">${g.items.map((x, i) => item(s + i, `<div class="p">${x}</div>${sel(s + i, g.options.map((o, j) => [ROMAN[j], ROMAN[j] + "  " + o]))}`)).join("")}</ol>`;
      } else if (t === "matchinfo") {
        h += `<ol class="items">${g.items.map((x, i) => item(s + i, `<div class="p">${x.replace(/_{4,}/g, "…")}</div>${sel(s + i, paraLetters)}`)).join("")}</ol>`;
      } else if (t === "features" || t === "endings") {
        h += `<div class="lbox">${g.box_title ? `<h5>${g.box_title}</h5>` : ""}${g.options.map((o, i) => `<div><b>${LET[i]}</b>${o}</div>`).join("")}</div>`;
        h += `<ol class="items">${g.items.map((x, i) => item(s + i, `<div class="p">${x}</div>${sel(s + i, g.options.map((o, j) => [LET[j], LET[j] + "  " + o]))}`)).join("")}</ol>`;
      } else if (t === "mcq") {
        h += `<ol class="items">${g.items.map(([stem, opts], i) => item(s + i, `<div class="p">${stem}</div><div class="opts col">${opts.map((o, j) => `<button type="button" class="opt${A[s + i] === LET[j] ? " sel" : ""}" data-i="${s + i}" data-v="${LET[j]}"><b>${LET[j]}</b>${o}</button>`).join("")}</div>`)).join("")}</ol>`;
      } else if (t === "sentcomp") {
        h += `<ol class="items">${g.items.map((x, i) => item(s + i, `<div class="p">${gapify(x.replace(/_{4,}/g, "{{g}}"), "5", s + i)}</div>`)).join("")}</ol>`;
      } else if (t === "notes") {
        h += `<div class="notes"><h5>${g.title}</h5>${g.lines.map(([hd, tx]) => hd ? `<div class="nh">${hd}</div>` : `<div class="ni">${gapify(tx, "5")}</div>`).join("")}</div><div class="slot"></div>`;
      } else if (t === "table") {
        h += `<div class="notes"><h5>${g.title}</h5><div style="overflow-x:auto"><table class="rtable"><tr>${g.header.map((c) => `<th>${c}</th>`).join("")}</tr>${g.rows.map((r) => `<tr>${r.map((c) => `<td>${gapify(c, "5")}</td>`).join("")}</tr>`).join("")}</table></div></div><div class="slot"></div>`;
      } else if (t === "summary") {
        let txt = g.text;
        if (g.options) {
          txt = txt.replace(/\{\{(\d+)\}\}/g, (m, n) => `<span class="gn">(${n})</span> <select class="gap" style="width:auto;min-width:70px" data-i="${n}"><option value=""></option>${g.options.map((o, j) => `<option value="${LET[j]}"${A[n] === LET[j] ? " selected" : ""}>${LET[j]}</option>`).join("")}</select>`);
          h += `<div class="notes"><h5>${g.title}</h5><p>${txt}</p></div><div class="lbox">${g.options.map((o, i) => `<div><b>${LET[i]}</b>${o}</div>`).join("")}</div><div class="slot"></div>`;
        } else {
          h += `<div class="notes"><h5>${g.title}</h5><p>${gapify(txt, "5")}</p></div><div class="slot"></div>`;
        }
      }
      return h;
    }).join("");
  }

  function readingHtml(R) {
    const paras = R.paras.map((p, i) => `<p data-para="${i + 1}">${R.labelled ? `<span class="pl">${LET[i]}</span>` : ""}${p}</p>`).join("");
    const nums = []; R.groups.forEach((g) => { for (let n = g.start; n <= g.end; n++) nums.push(n); });
    return `<div class="rx" id="rx">
      <div class="rx-head"><div class="rx-t"><b>Reading Passage ${R.no}</b><span>Questions ${nums[0]}–${nums[nums.length - 1]} · about 20 minutes · <i>select text to highlight it or add a note · click a highlight to change or remove it</i></span></div>
        <div class="rx-tools"><div class="rx-size" role="group" aria-label="Text size"><button type="button" data-fs="-1" aria-label="Smaller text">A−</button><span id="rxFs">100%</span><button type="button" data-fs="1" aria-label="Larger text">A+</button></div>
          <button type="button" class="rx-nbtn" id="rxNotesBtn">📝 Notes <b id="rxNoteN">0</b></button>${isStudent() ? `<button type="button" class="rx-nbtn" data-flag="5" title="Report a problem with this reading">⚑</button>` : ""}</div>
        <button class="rx-timer" id="rxTimer" title="Pause or resume the timer">20:00</button></div>
      <div class="rx-main" id="rxMain">
        <div class="rx-pane rx-left" id="rxLeft"><div class="passage"><h3>${R.title}</h3>${R.subtitle ? `<div class="psub">${R.subtitle}</div>` : ""}${paras}</div></div>
        <div class="rx-split" id="rxSplit" role="separator" aria-label="Drag to resize"><span></span></div>
        <div class="rx-pane rx-right" id="rxRight"><div class="ex rx-ex" id="ex-5" data-ex="5">
          <div class="actions rx-res"><button class="btn" data-act="check" hidden>Check answers</button><span class="score" hidden></span><span class="msg"></span></div>
          ${readingQuestions(R)}</div></div>
      </div>
      <div class="rx-foot"><div class="rx-track" id="rxTrack">${nums.map((n) => `<button class="nb" data-q="${n}">${n}</button>`).join("")}</div>
        <span class="rx-sum" id="rxSum"></span><button class="btn rx-check" id="rxCheck">✓ Check answers</button></div>
      <div class="hlpop" id="hlpop" hidden><button type="button" data-hl="y" class="hy" aria-label="Yellow highlight"></button><button type="button" data-hl="g" class="hg" aria-label="Green highlight"></button><button type="button" data-hl="b" class="hb" aria-label="Blue highlight"></button><button type="button" data-hl="note" class="hn">📝 Note</button><button type="button" data-hl="x" class="hx" aria-label="Remove highlight">✕ Remove</button></div>
      <div class="rxnote" id="rxNote" hidden><div class="rxnote-q" id="rxNoteQ"></div><textarea id="rxNoteT" rows="4" placeholder="Write your note…"></textarea>
        <div class="rxnote-b"><button type="button" class="btn" id="rxNoteSave">Save note</button><button type="button" class="btn ghost" id="rxNoteDel">Delete note</button><button type="button" class="btn ghost" id="rxNoteX">Close</button></div></div>
      <div class="rxdrawer" id="rxDrawer" hidden><div class="rxd-h"><b>📝 Your notes</b><button type="button" id="rxDrawerX" aria-label="Close notes">✕</button></div><div class="rxd-list" id="rxDrawerList"></div>
        <div class="rxd-f"><button type="button" class="small-btn danger" id="rxClearAll">Remove all highlights and notes</button></div></div>
    </div>`;
  }

  /* ---------- exam-style reading screen ---------- */
  let rxTimer = null, RX = null;
  const mmss = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  // The timer is saved with the student's answers, so a reload carries on instead of starting again.
  // A timer that ran out more than 6 hours ago starts fresh (a new sitting).
  const newRx = () => ({ end: Date.now() + 20 * 60000, paused: false, left: 20 * 60 });
  function saveRx() { if (RX) { S.rx = { end: RX.end, paused: RX.paused, left: RX.left }; save(); } }
  function loadRx() {
    const r = S.rx;
    if (!r || typeof r.end !== "number") return null;
    if (!r.paused && r.end < Date.now() - 6 * 3600000) return null;
    return { end: r.end, paused: !!r.paused, left: +r.left || 0 };
  }
  const rxLeft = () => (!RX ? 0 : RX.paused ? RX.left : Math.max(0, Math.ceil((RX.end - Date.now()) / 1000)));
  function paintRx() {
    const tEl = $("#rxTimer"); if (!tEl || !RX) return;
    const n = rxLeft();
    tEl.textContent = n <= 0 ? "Time is up" : mmss(n) + (RX.paused ? " ⏸" : "");
    tEl.classList.toggle("low", n <= 120);
  }
  function mountReading(R) {
    document.body.classList.add("rx-on");
    const ex = $("#ex-5"), left = $("#rxLeft"), right = $("#rxRight"), main = $("#rxMain");
    // question tracker
    const answered = () => {
      const r = collect(ex); let c = 0;
      $$("#rxTrack .nb").forEach((b) => { const on = !!String(r[b.dataset.q] || "").trim(); b.classList.toggle("ans", on); c += on; });
      $("#rxSum").textContent = `${c} of ${$$("#rxTrack .nb").length} answered`;
    };
    ex.addEventListener("input", answered); ex.addEventListener("change", answered); ex.addEventListener("click", () => setTimeout(answered, 0));
    answered();
    $("#rxTrack").addEventListener("click", (e) => {
      const b = e.target.closest(".nb"); if (!b) return;
      const t = $(`.it[data-item="${b.dataset.q}"]`, ex) || $(`[data-i="${b.dataset.q}"]`, ex);
      if (t) { t.scrollIntoView({ block: "center", behavior: "smooth" }); const f = t.matches("input,select") ? t : $("input,select", t); if (f) f.focus({ preventScroll: true }); }
      $$("#rxTrack .nb").forEach((x) => x.classList.toggle("cur", x === b));
    });
    ex.addEventListener("focusin", (e) => {
      const it = e.target.closest("[data-item]"); const q = it ? it.dataset.item : e.target.dataset && e.target.dataset.i;
      $$("#rxTrack .nb").forEach((x) => x.classList.toggle("cur", x.dataset.q === q));
    });
    // check button in the footer
    const inner = $("[data-act]", ex);
    $("#rxCheck").addEventListener("click", () => { inner.click(); right.scrollTo({ top: 0, behavior: "smooth" }); });
    new MutationObserver(() => { $("#rxCheck").textContent = inner.dataset.act === "retry" ? "↺ Try again" : "✓ Check answers"; }).observe(inner, { attributes: true });
    $("#rxCheck").textContent = inner.dataset.act === "retry" ? "↺ Try again" : "✓ Check answers";
    // resizable split
    const split = $("#rxSplit");
    split.addEventListener("pointerdown", (e) => {
      e.preventDefault(); split.setPointerCapture(e.pointerId);
      const vertical = getComputedStyle(main).flexDirection === "column";
      const rect = main.getBoundingClientRect();
      const move = (ev) => {
        const f = vertical ? (ev.clientY - rect.top) / rect.height : (ev.clientX - rect.left) / rect.width;
        left.style.flex = `0 0 ${Math.min(80, Math.max(20, f * 100))}%`;
      };
      const up = () => { split.removeEventListener("pointermove", move); split.removeEventListener("pointerup", up); };
      split.addEventListener("pointermove", move); split.addEventListener("pointerup", up);
    });
    // timer: 20 minutes, tap to pause. It runs on the clock, so it stays right after sleep or a section change.
    if (!RX) { RX = loadRx() || newRx(); saveRx(); }
    $("#rxTimer").addEventListener("click", () => {
      if (rxLeft() <= 0) return;
      if (RX.paused) { RX.end = Date.now() + RX.left * 1000; RX.paused = false; } else { RX.left = rxLeft(); RX.paused = true; }
      saveRx(); paintRx();
    });
    clearInterval(rxTimer); rxTimer = setInterval(paintRx, 250); paintRx();
    // highlights, notes and text size
    (S.hl || []).forEach(paintMark);
    paintNoteCount(); applyFs();
    left.addEventListener("scroll", hlScrollHide); right.addEventListener("scroll", hlScrollHide);
    if (S.res["5"]) showEvidence(S.res["5"]);
  }

  /* ---------- highlights and notes on the reading screen (passage, questions and instructions) ----------
     Saved on this device for this unit as character positions, so they come back after leaving or reloading. */
  const HL_SKIP = "input,select,textarea,button,option,.slot,.actions,.score,.msg";
  const hlRoot = (c) => (c === "p" ? $("#rxLeft .passage") : $("#ex-5"));
  function hlNodes(root) {
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (t) => { const k = t.parentElement && t.parentElement.closest(HL_SKIP); return k && root.contains(k) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
    let pos = 0, t;
    while ((t = w.nextNode())) { out.push([t, pos]); pos += t.length; }
    return out;
  }
  function rangeOffsets(root, r) {
    let st = null, en = null;
    for (const [t, pos] of hlNodes(root)) {
      if (!r.intersectsNode(t)) continue;
      const a = t === r.startContainer ? r.startOffset : 0, b = t === r.endContainer ? r.endOffset : t.length;
      if (b <= a) continue;
      if (st === null) st = pos + a;
      en = pos + b;
    }
    return st === null || en <= st ? null : [st, en];
  }
  function paintMark(h) {
    const root = hlRoot(h.c); if (!root) return;
    const made = [];
    for (const [t, pos] of hlNodes(root)) {
      const a = Math.max(0, h.s - pos), b = Math.min(t.length, h.e - pos);
      if (a >= b || !t.nodeValue.slice(a, b).trim()) continue;
      let mid = t; if (a > 0) mid = t.splitText(a); if (b - a < mid.length) mid.splitText(b - a);
      const m = document.createElement("mark"); m.dataset.h = h.id;
      mid.parentNode.insertBefore(m, mid); m.appendChild(mid); made.push(m);
    }
    styleMark(h);
  }
  function styleMark(h) {
    const ms = $$(`mark[data-h="${h.id}"]`);
    ms.forEach((m, i) => { m.className = "uh " + h.col + (h.note ? " noted" : "") + (h.note && i === ms.length - 1 ? " nlast" : ""); if (h.note) m.title = h.note; else m.removeAttribute("title"); });
  }
  const hlFind = (id) => (S.hl || []).find((x) => x.id === id);
  function hlRemove(id) { $$(`mark[data-h="${id}"]`).forEach(unwrap); S.hl = (S.hl || []).filter((x) => x.id !== id); save(); paintNoteCount(); }
  function paintNoteCount() {
    const n = (S.hl || []).filter((x) => x.note).length, b = $("#rxNoteN"); if (b) b.textContent = n;
    const d = $("#rxDrawer"); if (d && !d.hidden) drawNotes();
  }
  let HLSEL = null, HLACT = null, NOTEID = null, HLAT = 0;
  const hlScrollHide = () => { if (Date.now() - HLAT > 400) hlHide(); };
  function hlHide() { const p = $("#hlpop"); if (p) p.hidden = true; HLSEL = null; HLACT = null; }
  function hlPlace(rect, mode) {
    const pop = $("#hlpop"); if (!pop) return;
    pop.classList.toggle("on-mark", mode === "mark"); pop.hidden = false; HLAT = Date.now();
    const w = pop.offsetWidth;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left + rect.width / 2 - w / 2)) + "px";
    pop.style.top = Math.max(62, Math.min(window.innerHeight - 110, rect.top > 110 ? rect.top - 50 : rect.bottom + 10)) + "px";
  }
  function selInfo() {
    const sel = getSelection();
    if (!$("#rx") || !sel || sel.isCollapsed || !sel.rangeCount || !sel.toString().trim()) return null;
    const r = sel.getRangeAt(0);
    const first = hlRoot("q") && hlRoot("q").contains(sel.anchorNode) ? "q" : "p";   // the pane where the drag started
    for (const c of [first, first === "p" ? "q" : "p"]) {
      const root = hlRoot(c);
      if (!root) continue;
      const inS = root.contains(r.startContainer), inE = root.contains(r.endContainer);
      if (!inS && !inE) continue;
      const cr = r.cloneRange();                       // a drag that runs past the pane still counts, up to the edge of the item it started in
      const an = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
      const blk = (an && root.contains(an) && an.closest(".it, .instr, .lbox > div, .legend > div, .qh, p, td, th, h3, li")) || root;
      const lim = root.contains(blk) ? blk : root;
      if (!inS) cr.setStart(lim, 0);
      if (!inE) cr.setEnd(lim, lim.childNodes.length);
      const el = cr.commonAncestorContainer.nodeType === 1 ? cr.commonAncestorContainer : cr.commonAncestorContainer.parentElement;
      if (el && el.closest("input,select,textarea,button")) return null;
      if (!cr.toString().trim()) return null;
      return { c, r: cr };
    }
    return null;
  }
  let selT = null;
  const overlapIds = (i) => [...new Set($$("mark.uh", hlRoot(i.c)).filter((m) => i.r.intersectsNode(m)).map((m) => m.dataset.h))];
  const onSelect = () => { clearTimeout(selT); selT = setTimeout(() => { const i = selInfo(); if (i) { HLSEL = i; HLACT = null; hlPlace(i.r.getBoundingClientRect(), overlapIds(i).length ? "mark" : "sel"); } }, 120); };
  // right-click on selected or highlighted text opens the same menu (as in the computer-delivered exam)
  document.addEventListener("contextmenu", (e) => {
    if (!$("#rx") || e.target.closest("input,select,textarea")) return;
    const m = e.target.closest("mark.uh");
    const i = selInfo();
    if (i) { e.preventDefault(); clearTimeout(selT); HLSEL = i; HLACT = null; hlPlace(i.r.getBoundingClientRect(), overlapIds(i).length ? "mark" : "sel"); return; }
    if (m && hlFind(m.dataset.h)) { e.preventDefault(); HLACT = m.dataset.h; HLSEL = null; hlPlace(m.getBoundingClientRect(), "mark"); }
  });
  document.addEventListener("mouseup", onSelect); document.addEventListener("touchend", onSelect); document.addEventListener("keyup", onSelect);
  document.addEventListener("selectionchange", () => { if ($("#rx") && !getSelection().isCollapsed) onSelect(); });
  document.addEventListener("pointerdown", (e) => {
    const pop = $("#hlpop"); if (!pop || pop.hidden) return;
    if (pop.contains(e.target) || e.target.closest("mark.uh")) return;
    setTimeout(() => { if (!selInfo()) hlHide(); }, 0);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { hlHide(); const n = $("#rxNote"); if (n) n.hidden = true; } });
  document.addEventListener("click", (e) => {
    if (!$("#rx")) return;
    const m = e.target.closest("mark.uh");
    if (m && !e.target.closest("input,select,textarea,button") && getSelection().isCollapsed) {
      const h = hlFind(m.dataset.h); if (!h) return;
      HLACT = h.id; HLSEL = null; hlPlace(m.getBoundingClientRect(), "mark"); return;
    }
    const b = e.target.closest("#hlpop [data-hl]");
    if (b) {
      const k = b.dataset.hl;
      if (k === "x") {
        if (HLACT) hlRemove(HLACT);
        else if (HLSEL) { overlapIds(HLSEL).forEach(hlRemove); getSelection().removeAllRanges(); }
        hlHide(); return;
      }
      let h = HLACT ? hlFind(HLACT) : null;
      if (!h && HLSEL) {
        const off = rangeOffsets(hlRoot(HLSEL.c), HLSEL.r);
        if (off) {
          h = { id: "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), c: HLSEL.c, s: off[0], e: off[1], col: k === "note" ? "y" : k, note: "", q: HLSEL.r.toString().replace(/\s+/g, " ").trim().slice(0, 120) };
          S.hl = (S.hl || []).concat(h); paintMark(h); save();
        }
        getSelection().removeAllRanges();
      }
      if (!h) { hlHide(); return; }
      if (k === "note") { hlHide(); openNote(h.id); return; }
      h.col = k; styleMark(h); save(); hlHide(); return;
    }
    const fs = e.target.closest("[data-fs]"); if (fs) { setFs(+fs.dataset.fs); return; }
    if (e.target.closest("#rxNotesBtn")) { const d = $("#rxDrawer"); d.hidden = !d.hidden; if (!d.hidden) drawNotes(); return; }
    if (e.target.closest("#rxDrawerX")) { $("#rxDrawer").hidden = true; return; }
    if (e.target.closest("#rxClearAll")) {
      if (!(S.hl || []).length || !confirm("Remove all your highlights and notes for this reading?")) return;
      (S.hl || []).slice().forEach((h) => hlRemove(h.id)); drawNotes(); return;
    }
    const go = e.target.closest("[data-go]");
    if (go) { const m1 = $(`mark[data-h="${go.dataset.go}"]`); if (m1) { m1.scrollIntoView({ block: "center", behavior: "smooth" }); m1.classList.remove("flash"); void m1.offsetWidth; m1.classList.add("flash"); } if (window.innerWidth < 860) $("#rxDrawer").hidden = true; return; }
    const ed = e.target.closest("[data-editnote]"); if (ed) { openNote(ed.dataset.editnote); return; }
    if (e.target.closest("#rxNoteSave")) { const h = hlFind(NOTEID); if (h) { h.note = $("#rxNoteT").value.trim(); styleMark(h); save(); paintNoteCount(); } $("#rxNote").hidden = true; return; }
    if (e.target.closest("#rxNoteDel")) { const h = hlFind(NOTEID); if (h) { h.note = ""; styleMark(h); save(); paintNoteCount(); } $("#rxNote").hidden = true; return; }
    if (e.target.closest("#rxNoteX")) { $("#rxNote").hidden = true; return; }
  });
  function openNote(id) {
    const h = hlFind(id), box = $("#rxNote"); if (!h || !box) return;
    NOTEID = id; $("#rxNoteQ").textContent = "“" + h.q + (h.q.length >= 120 ? "…" : "") + "”"; $("#rxNoteT").value = h.note || "";
    $("#rxNoteDel").hidden = !h.note; box.hidden = false;
    const m = $(`mark[data-h="${id}"]`);
    if (m && window.innerWidth >= 860) {
      const r = m.getBoundingClientRect(), w = box.offsetWidth, hgt = box.offsetHeight;
      box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + "px";
      box.style.top = Math.max(64, Math.min(window.innerHeight - hgt - 8, r.bottom + 8)) + "px";
    } else { box.style.left = ""; box.style.top = ""; }
    setTimeout(() => $("#rxNoteT").focus(), 0);
  }
  function drawNotes() {
    const list = $("#rxDrawerList"); if (!list) return;
    const notes = (S.hl || []).filter((x) => x.note).sort((a, b) => (a.c === b.c ? a.s - b.s : a.c === "p" ? -1 : 1));
    list.innerHTML = notes.length ? notes.map((h) => `<div class="rxd-it"><div class="rxd-q">${h.c === "p" ? "Passage" : "Questions"} · “${esc(h.q)}”</div><div class="rxd-n">${esc(h.note)}</div>
        <div class="rxd-a"><button type="button" class="small-btn" data-go="${h.id}">Show in text</button><button type="button" class="small-btn" data-editnote="${h.id}">Edit</button></div></div>`).join("")
      : `<p class="msg">No notes yet. Select any words in the passage or the questions and press <b>📝 Note</b>.</p>`;
  }
  /* text size for the passage and the questions; remembered on this device */
  const FS = [0.85, 1, 1.15, 1.3, 1.5];
  let fsI = (() => { try { const v = +localStorage.getItem("rgn:rxsize"); const i = FS.indexOf(v); return i < 0 ? 1 : i; } catch (e) { return 1; } })();
  function applyFs() {
    const rx = $("#rx"); if (!rx) return;
    rx.style.setProperty("--rxfs", FS[fsI]);
    const l = $("#rxFs"); if (l) l.textContent = Math.round(FS[fsI] * 100) + "%";
    $$("[data-fs]").forEach((b) => (b.disabled = (+b.dataset.fs < 0 && fsI === 0) || (+b.dataset.fs > 0 && fsI === FS.length - 1)));
  }
  function setFs(d) { fsI = Math.max(0, Math.min(FS.length - 1, fsI + d)); try { localStorage.setItem("rgn:rxsize", FS[fsI]); } catch (e) {} applyFs(); hlHide(); }
  function wrapRange(r, cls) {
    const m = document.createElement("mark"); m.className = cls;
    try { r.surroundContents(m); } catch (e) { m.appendChild(r.extractContents()); r.insertNode(m); }
    return m;
  }
  function unwrap(m) { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); }

  /* find text inside an element (across tags) and wrap it */
  function markText(el, needle, cls) {
    const nq = (t) => t.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").toLowerCase();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; let all = "", n;
    while ((n = walker.nextNode())) { if (n.parentElement.closest(".pl")) continue; nodes.push([n, all.length]); all += n.nodeValue; }
    const hay = nq(all), nd = nq(needle).trim();
    if (!nd) return null;
    let i = -1, from = 0;
    while ((from = hay.indexOf(nd, from)) >= 0) {
      const a = hay[from - 1] || " ", b = hay[from + nd.length] || " ";
      if (!/[a-z0-9]/.test(a) && !/[a-z0-9]/.test(b)) { i = from; break; }
      if (i < 0 && nd.includes(" ")) i = from;
      from++;
    }
    if (i < 0) return null;
    const j = i + needle.trim().length;
    const at = (pos) => { for (let k = nodes.length - 1; k >= 0; k--) if (nodes[k][1] <= pos) return [nodes[k][0], pos - nodes[k][1]]; };
    const r = document.createRange(); const [sn, so] = at(i), [en, eo] = at(j - 1);
    r.setStart(sn, so); r.setEnd(en, eo + 1);
    return wrapRange(r, cls);
  }

  function showEvidence(res) {
    const left = $("#rxLeft"); if (!left) return;
    $$("mark.ev", left).forEach(unwrap);
    const paras = $$(".passage p[data-para]", left);
    Object.entries(res.items || {}).forEach(([k, r]) => {
      const note = r.note || "";
      const pm = note.match(/Para(?:graph)?s?\s*(\d+|[A-Z])\b/);
      let scope = paras;
      if (pm) { const idx = /\d/.test(pm[1]) ? +pm[1] - 1 : LET.indexOf(pm[1]); if (paras[idx]) scope = [paras[idx]]; }
      const q = note.match(/[‘“]([\s\S]{8,}?)[’”](?=[\s.,;:)]|$)/) || note.match(/'([^']{8,}?)'(?=[\s.,;:)]|$)/);
      const pieces = q ? q[1].split(/\s*(?:…|\.\.\.)\s*/).sort((a, b) => b.length - a.length) : [];
      if (!pieces.length && r.show && r.show.length > 1) pieces.push(r.show);
      const cls = "ev " + (r.ok ? "ok" : "bad");
      for (const piece of pieces) {
        let m = null;
        for (const p of scope) { m = markText(p, piece.replace(/[.,;:]+$/, ""), cls); if (m) break; }
        if (m) { m.dataset.q = k; break; }
      }
      const li = $(`#ex-5 .it[data-item="${k}"] .slot`) || $(`#ex-5 [data-evrow="${k}"]`);
      if (li && $(`mark.ev[data-q="${k}"]`, left)) li.insertAdjacentHTML("beforeend", `<button type="button" class="evlink" data-ev="${k}">Show in passage ›</button>`);
    });
  }

  function essayHtml(E) {
    return `<div class="legend"><b class="v">bold</b> = unit vocabulary · <u class="c">highlighted</u> = unit chunk · ${E.words} words</div>
      <div class="model"><h4>Band 9 model answer</h4>${E.paras.map((p) => `<p>${p}</p>`).join("")}</div>
      <div class="grp">Why this is Band 9</div>
      ${E.comments.map((c) => `<div class="wcard"><div class="w"><b style="font-size:16px">${c.t}</b><span class="chip fill" style="margin-left:auto">9</span></div><p class="d">${c.c}</p></div>`).join("")}`;
  }

  function bankHtml(B) {
    return `<div class="tip"><b>Plan:</b> write one essay per week. Before you start, choose five words and three chunks from this unit and tick them off as you use them.</div>
      ${B.map((b, i) => `<div class="wcard bank"><div class="t">Question ${i + 1} · ${b.type}</div><p class="q">${b.s}</p><p class="q"><b>${b.q}</b></p>
        <p class="small" style="font-size:13.5px;color:var(--muted);margin:4px 0">Give reasons for your answer and include any relevant examples. Write at least 250 words.</p>
        <div class="timer"><button class="btn ghost" data-timer="b${i}" data-secs="2400" data-lab="Start 40:00">Start 40:00</button><span class="t" id="tb${i}"></span></div>
        <label class="done-row"><input type="checkbox" data-bank="${i}"${S.bank[i] ? " checked" : ""}> Done</label></div>`).join("")}`;
  }

  function task1Html(T) {
    const inner = T.visual.img ? `<img src="data/units/${T.visual.img}" alt="${esc(T.label)} for Writing Task 1">` : T.visual.html;
    const vis = `<div class="svgwrap zoomable" data-zoom tabindex="0" role="button" aria-label="Open the ${esc(T.label)} full screen">${inner}<span class="zhint">⤢ Tap to enlarge</span></div>`;
    return `${fbBanner("task1")}<div class="task"><div class="lab">WRITING TASK 1</div><p class="small">You should spend about 20 minutes on this task.</p>
      <p class="q" style="font-size:16.5px">${T.prompt}<br>Summarise the information by selecting and reporting the main features, and make comparisons where relevant.</p>
      <p class="small">Write at least 150 words.</p>${vis}</div>
      <div class="tip"><b>Band 7 checklist:</b> ${T.tip}</div>
      <div class="ex"><div class="exh"><span class="code">10</span><h3>Your answer</h3></div>
        <textarea class="big" data-w="task1" placeholder="Write your answer here…">${esc(S.w.task1 || "")}</textarea>
        <div class="wc">Words: <b data-wc="task1">${words(S.w.task1)}</b> · at least 150</div>
        ${submitBox("task1", "task1")}
        <div class="actions"><button class="btn ghost" data-t1model>Show the model answer</button><span class="msg"></span></div><div class="slot"></div></div>`;
  }

  /* ---------------- pages ---------------- */
  function exercisesOf(sec) {
    const list = (sec.exercises || []).slice();
    if (sec.reading) list.push({ id: "5", kind: "reading" });
    return list;
  }
  function allExercises() { return shown().flatMap(exercisesOf); }
  function updateProgress() {
    let all = allExercises(), done = all.filter((e) => isDone(e.id)).length;
    if (isStudent() && HWA) { const r = HW.req(U, HWA.sections); all = r; done = r.filter((x) => HWDONE.has(x.key)).length; }   // same count as the homework banner
    const b = $("#pbar"); if (b) b.style.width = Math.round((100 * done) / all.length) + "%";
    const t = $("#ptxt"); if (t) t.textContent = isStudent() ? `${done} / ${all.length} sent to teacher` : `${done} / ${all.length} exercises`;
    paintSave();
  }

  function topBar(back, title, sub) {
    return `<header class="top"><div class="wrap"><button class="menu-btn" data-menu aria-label="Open the unit menu"><span></span><span></span><span></span></button>${back ? `<a class="back" href="${back}" aria-label="Back">←</a>` : ""}
      <div class="ttl">${title}<small>${sub}</small></div>
      <div class="prog"><span class="savest" id="savest" aria-live="polite"></span><span id="ptxt"></span><div class="bar"><i id="pbar"></i></div></div></div></header>`;
  }

  let CURSEC = null;
  function overview() {
    CURSEC = null; window.RGN_PAGECTX = { unit: UNO, title: `Unit ${U.no} · ${U.topic}` };
    document.body.classList.remove("rx-on"); clearInterval(rxTimer);
    document.title = `Unit ${U.no} · ${U.topic} · RGN_IELTS`;
    const nw = U.sections[0].vocab.reduce((a, g) => a + g.items.length, 0);
    const nc = U.sections[1].chunks.reduce((a, g) => a + g.items.length, 0);
    const reqs = HWA ? HW.req(U, HWA.sections) : [];
    const card = (s) => {
      const isHw = HWA && HWA.sections.includes(s.id);
      let st = "";
      if (isHw) {
        const r = reqs.filter((x) => x.sec === s.id), d = r.filter((x) => HWDONE.has(x.key)).length;
        st = d === r.length ? `<span class="st done">✓ Done</span>` : `<span class="st">${d} / ${r.length}</span>`;
      } else if (!HWA) {
        const ex = exercisesOf(s), d = ex.filter((e) => isDone(e.id)).length;
        st = ex.length ? (d === ex.length ? `<span class="st done">✓ Done</span>` : `<span class="st">${d} / ${ex.length}</span>`) : "";
      }
      if (unsentIn(s).length) st = `<span class="st warn">⚠ Not sent</span>`;
      return `<a class="scard${isHw ? " hwc" : ""}" href="#s=${s.id}"><span class="num">${String(s.num).padStart(2, "0")}</span><div><div class="t">${s.title}${isHw ? ` <span class="hwtag">Homework</span>` : ""}</div><div class="s">${s.sub}</div></div>${st}</a>`;
    };
    const hwBanner = HWA ? (() => { const st = HW.status(HWA, reqs, HWDONE, HWLAST); return `<div class="hwbanner ${st.code}"><div><b>Homework</b> · due ${HW.fmtDue(HWA.due_at)}${HWA.allow_late ? "" : " · no late work"}</div><div class="hwst">${st.label}</div></div>`; })() : "";
    app.innerHTML = topBar("", `Unit ${U.no} · ${U.topic}`, "IELTS Academic · Lexical Resource") + `<main class="wrap">
      <section class="hero"><div class="kick">Unit ${PAD}</div><h1>${U.topic}<span>.</span></h1>
        ${ALLOWED ? `<p>Band 6.0 → 7.0+ · your homework for this unit. Classwork is in your paper worksheet.</p>`
          : `<p>Band 6.0 → 7.0+ · work through the sections in order, or jump to your homework.</p>
        <div class="chips"><span class="chip fill">${nw} words</span><span class="chip">${nc} chunks</span><span class="chip">Reading Passage ${U.sections[4].reading.no}</span>${WHO && WHO.role === "teacher" ? `<a class="chip" href="lesson.html?u=${U.no}&v=20" target="_blank" rel="noopener">Smartboard lesson ↗</a>` : ""}</div>`}</section>
      ${hwBanner}<div id="unsentbar"></div>
      ${ALLOWED ? (() => { const p1 = shown().filter((s) => s.part === 1), p2 = shown().filter((s) => s.part === 2);
          return `${p1.length ? `<div class="part">Set as homework</div><div class="slist">${p1.map(card).join("")}</div>` : ""}<div class="part">Homework</div><div class="slist">${p2.map(card).join("")}</div>`; })()
        : `<div class="part">Part 1 · Classwork</div><div class="slist">${U.sections.filter((s) => s.part === 1).map(card).join("")}</div>
      <div class="part">Part 2 · Homework</div><div class="slist">${U.sections.filter((s) => s.part === 2).map(card).join("")}</div>`}
      <div class="foot">Designed by <b>Mr. Khurshid</b> · RGN_IELTS · ${WHO && WHO.role === "student" ? "answers reach your teacher when you press Check answers" : "your answers are saved on this device"}</div></main>`;
    updateProgress(); paintUnsent();
  }

  function section(id) {
    if (ALLOWED && U.sections.some((s) => s.id === id) && !ALLOWED.has(id)) {
      document.body.classList.remove("rx-on"); clearInterval(rxTimer);
      app.innerHTML = topBar("#", `Unit ${U.no} · ${U.topic}`, "Classwork") + `<main class="wrap"><section class="shead"><div class="kick">Part 1 · Classwork</div>
        <h2>This part is done in class</h2><p>Use your paper worksheet for classwork. Your homework sections are on the unit page.</p></section>
        <p><a class="btn" href="#">See my homework →</a></p></main>`;
      window.scrollTo(0, 0); return;
    }
    const list = shown(), i = list.findIndex((s) => s.id === id);
    if (i < 0) return overview();
    const s = list[i], prev = list[i - 1], next = list[i + 1];
    CURSEC = s; window.RGN_PAGECTX = { unit: UNO, section: s.id, title: `Unit ${U.no} · ${String(s.num).padStart(2, "0")} ${s.title}` };
    document.title = `${s.title} · Unit ${U.no} · RGN_IELTS`;
    // "Continue where you stopped" on the student menu
    if (window.RGNShell && WHO && WHO.role === "student") RGNShell.setLast(`unit.html?u=${UNO}${HWA ? "&hw=" + HWA.id : ""}#s=${s.id}`, `Unit ${U.no} · ${s.title}`, WHO);
    let body = "";
    if (s.vocab) body += vocabHtml(s.vocab);
    if (s.chunks) body += chunksHtml(s.chunks);
    if (s.writing) body += writingHtml(s.writing);
    if (s.speaking) body += speakingHtml(s.speaking);
    if (s.reading) body += readingHtml(s.reading);
    if (s.essay) body += essayHtml(s.essay);
    if (s.bank) body += bankHtml(s.bank);
    if (s.task1) body += task1Html(s.task1);
    if (s.exercises && s.exercises.length) {
      if (s.vocab || s.chunks) body += `<div class="grp" style="margin-top:34px">Practice</div>`;
      body += s.exercises.map(exHtml).join("");
    }
    const nav = `<nav class="snav">${prev ? `<a href="#s=${prev.id}">← Previous<b>${prev.title}</b></a>` : `<a href="#">← Back<b>All sections</b></a>`}
      ${next ? `<a class="next" href="#s=${next.id}">Next →<b>${next.title}</b></a>` : `<a class="next" href="#">Finish →<b>All sections</b></a>`}</nav>`;
    if (s.reading) {
      app.innerHTML = topBar("#", `Unit ${U.no} · ${U.topic}`, `${String(s.num).padStart(2, "0")} · ${s.title}`) + `<main class="rx-wrap">${body}</main>`;
    } else app.innerHTML = topBar("#", `Unit ${U.no} · ${U.topic}`, `${String(s.num).padStart(2, "0")} · ${s.title}`) +
      `<main class="wrap"><div id="unsentbar"></div><section class="shead"><div class="kick">${s.part === 1 ? "Part 1 · Classwork" : "Part 2 · Homework"} · ${String(s.num).padStart(2, "0")}${HWA && HWA.sections.includes(s.id) ? ` · <span class="hwtag">Homework · due ${HW.fmtDue(HWA.due_at)}</span>` : ""}</div><h2>${s.title}</h2><p>${s.sub}</p></section>${body}${nav}
      <div class="foot">Designed by <b>Mr. Khurshid</b> · RGN_IELTS</div></main>`;
    window.scrollTo(0, 0);

    (s.exercises || []).forEach((ex) => mountExercise($("#ex-" + ex.id), ex));
    if (s.reading) { mountExercise($("#ex-5"), { id: "5", kind: "reading" }); mountReading(s.reading); } else { document.body.classList.remove("rx-on"); clearInterval(rxTimer); }
    bindSectionExtras(s);
    lockWriting();
    updateProgress(); paintUnsent();
  }

  /* ---------- word pop-ups: definition, example and pronunciation for marked words and chunks ---------- */
  let LEX = null;
  const IRR = { fell: "fall", fallen: "fall", took: "take", taken: "take", got: "get", gotten: "get", kept: "keep", went: "go", gone: "go", made: "make", gave: "give", given: "give",
    brought: "bring", taught: "teach", left: "leave", held: "hold", ran: "run", came: "come", paid: "pay", lost: "lose", met: "meet", stood: "stand", spent: "spend", caught: "catch",
    was: "be", were: "be", is: "be", are: "be", been: "be", has: "have", had: "have", did: "do", does: "do", done: "do", led: "lead", meant: "mean", sought: "seek",
    my: "~p", your: "~p", his: "~p", her: "~p", its: "~p", our: "~p", their: "~p", someone: "~x", something: "~x", one: "~x" };
  function stem(w) {
    let x = IRR[w] || w;
    if (x.startsWith("~")) return x;
    if (!IRR[w] && x.length > 3 && !/ss$/.test(x)) {
      if (/ied$|ies$/.test(x)) x = x.slice(0, -3) + "y";
      else if (/ing$/.test(x) && x.length > 5) x = x.slice(0, -3);
      else if (/ed$/.test(x) && x.length > 4) x = x.slice(0, -2);
      else if (/es$/.test(x) && x.length > 4) x = x.slice(0, -2);
      else if (/s$/.test(x)) x = x.slice(0, -1);
    }
    return x.replace(/(.)e$/, "$1").replace(/([bcdfgklmnprtvz])\1$/, "$1");
  }
  const toks = (t) => (String(t || "").replace(/<[^>]+>/g, "").toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+/g) || []).map(stem);
  function lexicon() {
    if (LEX) return LEX;
    const v = [], c = [];
    U.sections.forEach((s) => {
      (s.vocab || []).forEach((g) => g.items.forEach((it) => v.push(Object.assign({ pos: g.group }, it, { t: toks(it.w) }))));
      (s.chunks || []).forEach((g) => g.items.forEach((it) => c.push(Object.assign({}, it, { t: toks(it.c).filter((x) => x !== "~x") }))));
    });
    return (LEX = { v, c });
  }
  function lookup(el) {
    const L = lexicon(), t = toks(el.textContent), key = t.join(" ");
    if (!t.length) return null;
    const pref = (a, b) => a.length >= 4 && b.length >= 4 && (a.startsWith(b.slice(0, Math.max(4, b.length - 3))) || b.startsWith(a.slice(0, Math.max(4, a.length - 3))));
    const vocab = () => L.v.find((x) => x.t.join(" ") === key) || (t.length === 1 ? L.v.find((x) => x.t.length === 1 && pref(x.t[0], t[0])) : null);
    const chunk = () => {
      let best = null, bs = 0;
      L.c.forEach((x) => {
        const hit = t.filter((w) => x.t.includes(w)).length, sc = hit / Math.max(t.length, 1) + hit / Math.max(x.t.length, 1) * 0.5;
        if (hit / t.length >= 0.6 && sc > bs) { best = x; bs = sc; }
      });
      return best;
    };
    const v = el.matches("u.c") ? null : vocab(), c = v ? null : chunk();
    if (v) return { kind: "v", x: v };
    if (c) return { kind: "c", x: c };
    const v2 = vocab(); return v2 ? { kind: "v", x: v2 } : null;
  }
  const POS = { Nouns: "noun", Verbs: "verb", Adjectives: "adjective", Adverbs: "adverb" };
  function lexHtml(r) {
    const x = r.x;
    if (r.kind === "v") return `<div class="lx-h"><b>${esc(x.w)}</b>${x.ipa ? `<span class="lx-ipa">${esc(x.ipa)}</span>` : ""}<button type="button" class="lx-say" data-lxsay="${esc(x.w)}" aria-label="Listen">🔊</button></div>
      ${POS[x.pos] || x.pos ? `<div class="lx-pos">${esc(POS[x.pos] || x.pos)}</div>` : ""}<div class="lx-d">${x.d || ""}</div>${x.e ? `<div class="lx-e">${x.e}</div>` : ""}${x.c ? `<div class="lx-c"><span>Collocation</span> ${x.c}</div>` : ""}`;
    return `<div class="lx-h"><b>${esc(String(x.c).replace(/<[^>]+>/g, ""))}</b><button type="button" class="lx-say" data-lxsay="${esc(String(x.c).replace(/<[^>]+>/g, "").replace(/…/g, ""))}" aria-label="Listen">🔊</button></div>
      <div class="lx-pos">chunk</div><div class="lx-d">${x.m || ""}</div>${x.e ? `<div class="lx-e">${x.e}</div>` : ""}`;
  }
  window.__lexLookup = (el) => { const r = lookup(el); return r ? (r.kind === "v" ? r.x.w : r.x.c) : null; };
  let lxEl = null, lxFor = null, lxHideT = null, lxShowT = null;
  function lxPop() { if (!lxEl) { lxEl = document.createElement("div"); lxEl.className = "lexpop"; lxEl.hidden = true; document.body.appendChild(lxEl);
      lxEl.addEventListener("mouseenter", () => clearTimeout(lxHideT)); lxEl.addEventListener("mouseleave", () => lxHideSoon()); } return lxEl; }
  function lxShow(el) {
    const r = lookup(el); if (!r) return;
    const pop = lxPop(); clearTimeout(lxHideT);
    pop.innerHTML = lexHtml(r); pop.hidden = false; lxFor = el;
    const b = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + "px";
    pop.style.top = (b.bottom + h + 12 < window.innerHeight ? b.bottom + 8 : Math.max(8, b.top - h - 8)) + "px";
  }
  function lxHide() { if (lxEl) lxEl.hidden = true; lxFor = null; }
  function lxHideSoon() { clearTimeout(lxHideT); lxHideT = setTimeout(lxHide, 250); }
  const LXSEL = "main b.v:not(.legend b, .key b), main u.c:not(.legend u, .key u)";
  const canHover = window.matchMedia && matchMedia("(hover: hover)").matches;
  document.addEventListener("mouseover", (e) => {
    if (!canHover || !U) return;
    const m = e.target.closest && e.target.closest(LXSEL);
    if (m) { clearTimeout(lxHideT); if (lxFor !== m) { clearTimeout(lxShowT); lxShowT = setTimeout(() => lxShow(m), 120); } }
  });
  document.addEventListener("mouseout", (e) => {
    if (!canHover) return;
    const m = e.target.closest && e.target.closest(LXSEL);
    if (m && !(e.relatedTarget && (m.contains(e.relatedTarget) || (lxEl && lxEl.contains(e.relatedTarget))))) { clearTimeout(lxShowT); lxHideSoon(); }
  });
  document.addEventListener("click", (e) => {
    const say = e.target.closest && e.target.closest("[data-lxsay]");
    if (say) { speak(say.dataset.lxsay); return; }
    const m = e.target.closest && e.target.closest(LXSEL);
    if (m && U) { if (lxFor === m && !canHover) lxHide(); else lxShow(m); return; }
    if (lxEl && !lxEl.hidden && !lxEl.contains(e.target)) lxHide();
  });
  window.addEventListener("scroll", () => { if (lxEl && !lxEl.hidden) lxHide(); }, true);
  window.addEventListener("hashchange", lxHide);

  document.addEventListener("click", (e) => {
    const f = e.target.closest && e.target.closest("[data-flag]"); if (!f || !window.RGNOpenReport) return;
    const id = f.dataset.flag, exd = CURSEC && (CURSEC.exercises || []).find((x) => x.id === id);
    window.RGNOpenReport({ ex: id, exTitle: id === "5" ? "Reading" : exd ? exd.title : "", answers: S.ans[id] || {}, result: S.res[id] ? { score: S.res[id].score, total: S.res[id].total } : null });
  });

  /* ---------- answers typed but not sent to the teacher ---------- */
  const hasAns = (id) => Object.values(S.ans[id] || {}).some((v) => String(v || "").trim());
  function unsentEx(id) { return isStudent() && ((S.unsent && S.unsent[id]) || (!sentSet().has(id) && hasAns(id) && !S.res[id])); }
  const W_TASKS = [["task1", "task1", "Writing Task 1"], ["writing", "essay", "Writing Task 2"]];
  function unsentWriting(secId) {
    if (!isStudent() || !HWA) return [];
    return W_TASKS.filter(([sec, field]) => sec === secId && HWA.sections.includes(sec) && words(S.w[field]) > 0 && !(WROWS[sec === "task1" ? "task1" : "task2"] && WROWS[sec === "task1" ? "task1" : "task2"].submitted_at));
  }
  function unsentIn(s) {
    if (!isStudent()) return [];
    const ex = exercisesOf(s).filter((e) => unsentEx(e.id)).map((e) => ({ sec: s, label: e.id, how: "Check answers" }));
    return ex.concat(unsentWriting(s.id).map((w) => ({ sec: s, label: w[2], how: "Submit to teacher" })));
  }
  function allUnsent() { return shown().flatMap(unsentIn); }
  function paintUnsent() {
    if (!isStudent()) return;
    $$(".ex[data-ex]").forEach((el) => { const n = $(".unsent-note", el); if (n) n.hidden = !unsentEx(el.dataset.ex); });
    const bar = $("#unsentbar"); if (!bar) return;
    const list = allUnsent();
    bar.innerHTML = list.length ? `<div class="unsentbar"><b>⚠ Not sent to your teacher yet:</b> ${list.map((x) => `<a href="#s=${x.sec.id}">${esc(x.label)} · ${esc(x.sec.title)}</a>`).join(" ")}
      <div class="msg">Your answers are saved, but your teacher only receives them when you press <b>Check answers</b> (or <b>Submit to teacher</b> for writing).</div></div>` : "";
  }
  window.addEventListener("beforeunload", (e) => { if (U && allUnsent().length) { e.preventDefault(); e.returnValue = ""; } });

  function bindSectionExtras(s) {
    const main = $("main");
    main.addEventListener("click", async (e) => {
      const say = e.target.closest("[data-say]"); if (say) speak(say.dataset.say);
      const card = e.target.closest(".hide-defs .wcard"); if (card && !say) card.classList.toggle("peek");
      const tab = e.target.closest("[data-tab]");
      if (tab) {
        $$("[data-pane]").forEach((p) => (p.hidden = p.dataset.pane !== tab.dataset.tab));
        $$(".rtabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab.dataset.tab));
        $(".rtabs").scrollIntoView({ block: "start" });
      }
      const m = e.target.closest("[data-model]");
      if (m) { const box = m.closest(".spk").querySelector(".model"); box.hidden = !box.hidden; m.textContent = box.hidden ? "Show band 9 answer" : "Hide band 9 answer"; }
      const t = e.target.closest("[data-timer]"); if (t) timer(t);
      const ev = e.target.closest("[data-ev]");
      if (ev) { const m = $(`#rxLeft mark.ev[data-q="${ev.dataset.ev}"]`); if (m) { m.scrollIntoView({ block: "center", behavior: "smooth" }); m.classList.remove("flash"); void m.offsetWidth; m.classList.add("flash"); } }
      const g = e.target.closest("[data-guide]");
      if (g) modelBox(g, "3", (r) => { const x = r.items.guide; return x ? `<table class="rtable">${x.extra.rows.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join("")}</table>` : ""; }, "Planning guide");
      const sub = e.target.closest("[data-submit]"); if (sub) submitWriting(sub);
      const t1 = e.target.closest("[data-t1model]");
      if (t1) modelBox(t1, "10", (r) => { const x = r.items.model; return x ? x.extra.paras.map((p) => `<p>${p}</p>`).join("") : ""; }, "Model answer");
    });
    main.addEventListener("change", (e) => {
      const h = e.target.closest("[data-hide]"); if (h) main.classList.toggle("hide-defs", h.checked);
      const c = e.target.closest("[data-c]"); if (c) { S.w[c.dataset.c] = c.checked; save(); }
      const b = e.target.closest("[data-bank]"); if (b) { S.bank[b.dataset.bank] = b.checked; save(); }
    });
    main.addEventListener("input", (e) => {
      const w = e.target.closest("[data-w]");
      if (w) { S.w[w.dataset.w] = w.value; save(); const c = $(`[data-wc="${w.dataset.w}"]`); if (c) c.textContent = words(w.value); paintUnsent(); }
    });
  }

  async function modelBox(btn, ex, fmt, title) {
    const slot = btn.closest(".ex").querySelector(".slot"), msg = btn.parentElement.querySelector(".msg");
    if (slot.innerHTML) { slot.innerHTML = ""; btn.textContent = "Show the " + title.toLowerCase(); return; }
    msg.className = "msg"; msg.textContent = "Loading…";
    try {
      const r = await check(ex, {});
      const inner = fmt(r);
      slot.innerHTML = inner ? `<div class="model"><h4>${title}</h4>${inner}</div>` : "";
      msg.textContent = inner ? "" : "Not available yet.";
      if (inner) btn.textContent = "Hide the " + title.toLowerCase();
    } catch (e) { msg.className = "msg err"; msg.textContent = "Could not load. Check your internet connection."; }
  }

  /* speaking timers (2:00) and essay timers in the Task 2 Bank (40:00): one at a time, counted from the clock (works after the screen sleeps or the section is reopened) */
  let tick = null, actx = null;
  function paintSpk() {
    if (!tick) return;
    const n = Math.max(0, Math.ceil((tick.end - Date.now()) / 1000)), out = $("#t" + tick.i), btn = $(`[data-timer="${tick.i}"]`);
    if (n <= 0) { clearInterval(tick.id); tick = null; if (out) out.textContent = "Time!"; if (btn) btn.textContent = btn.dataset.lab || "Start 2:00"; beep(); return; }
    if (out) out.textContent = mmss(n);
    if (btn) btn.textContent = "Stop";
  }
  function timer(btn) {
    const i = btn.dataset.timer, same = tick && tick.i === i;
    if (tick) { clearInterval(tick.id); const o = $("#t" + tick.i); if (o) o.textContent = ""; tick = null; }
    $$("[data-timer]").forEach((b) => (b.textContent = b.dataset.lab || "Start 2:00"));
    if (same) return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {}
    tick = { i, end: Date.now() + (+btn.dataset.secs || 120) * 1000 };
    tick.id = setInterval(paintSpk, 250); paintSpk();
  }
  function beep() {
    try { [0, 0.3, 0.6].forEach((d) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(actx.destination); g.gain.setValueAtTime(0.2, actx.currentTime + d); o.start(actx.currentTime + d); o.stop(actx.currentTime + d + 0.18); }); } catch (e) {}
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { paintSpk(); paintRx(); } });

  async function init() {
    if (!window.RGN) { app.innerHTML = `<div class="wrap loading">Could not load the site. Check your internet connection and refresh.</div>`; return new Promise(() => {}); }
    WHO = await RGN.requireLogin();
    openStore(WHO.user.id, WHO.role === "student");
    let netFail = !!WHO.offline;
    try {
      // Opened from the menu (no homework code)? Use this unit's newest homework for the student's group,
      // so answers and writing still reach the teacher.
      let hwId = HWID;
      if (!hwId && WHO.role === "student") {
        const { data, error } = await RGN.sb.from("assignments").select("id").eq("kind", "unit").eq("unit", UNO).order("created_at", { ascending: false }).limit(1);
        if (error) netFail = true;
        if (data && data[0]) hwId = data[0].id;
      }
      if (!hwId && WHO.role === "student") {
        const { data } = await RGN.sb.from("attempts").select("ex").eq("unit", UNO).eq("student_id", WHO.user.id);
        (data || []).forEach((x) => SENT.add(x.ex));
      }
      if (hwId && WHO.role === "student") {
        const [a, at, w] = await Promise.all([
          RGN.sb.from("assignments").select("*").eq("id", hwId).maybeSingle(),
          RGN.sb.from("attempts").select("ex, created_at").eq("assignment_id", hwId).eq("student_id", WHO.user.id).order("created_at"),
          RGN.sb.from("writing").select("*").eq("assignment_id", hwId).eq("student_id", WHO.user.id),
        ]);
        if (a.error || at.error || w.error) netFail = true;
        if (a.data && a.data.unit === UNO) {
          HWA = a.data;
          (at.data || []).forEach((x) => { HWDONE.add(x.ex); HWLAST = x.created_at; });
          (w.data || []).forEach((x) => { WROWS[x.task] = x; if (x.submitted_at) { HWDONE.add("w:" + x.task); if (!HWLAST || x.submitted_at > HWLAST) HWLAST = x.submitted_at; } });
        }
      }
    } catch (e) { netFail = true; }
    let allowSecs = null;
    if (STUDENTS_SEE_HOMEWORK_ONLY && WHO.role === "student") {
      ALLOWED = new Set(U.sections.filter((s) => s.part === 2).map((s) => s.id));
      try {
        const { data, error } = await RGN.sb.from("assignments").select("sections").eq("kind", "unit").eq("unit", UNO);
        if (error) netFail = true;
        (data || []).forEach((a) => (a.sections || []).forEach((id) => ALLOWED.add(id)));
      } catch (e) { netFail = true; }
      if (HWA) HWA.sections.forEach((id) => ALLOWED.add(id));
      allowSecs = [...ALLOWED];
    }
    // offline: open with what this device saw the last time it was online
    if (WHO.role === "student") {
      const OK = "rgn:off:u" + PAD + ":" + WHO.user.id;
      if (!netFail) {
        try { localStorage.setItem(OK, JSON.stringify({ hwa: HWA, done: [...HWDONE], last: HWLAST, wrows: WROWS, allow: allowSecs })); } catch (e) {}
      } else {
        let o = null; try { o = JSON.parse(localStorage.getItem(OK) || "null"); } catch (e) {}
        if (o) {
          if (!HWA && o.hwa && (!HWID || o.hwa.id === HWID)) { HWA = o.hwa; (o.done || []).forEach((x) => HWDONE.add(x)); HWLAST = o.last || HWLAST; Object.assign(WROWS, o.wrows || {}); }
          if (ALLOWED && o.allow) o.allow.forEach((id) => ALLOWED.add(id));
        }
      }
    }
    await syncOnOpen();
    if (window.RGNShell && WHO) RGNShell.workSide("units", WHO);
  }

  /* ---------- Task 1 chart: tap to open it full screen, with zoom ---------- */
  function openZoom(src) {
    const ZS = [1, 1.5, 2, 3];
    let zi = window.innerWidth < 700 ? 2 : 0;
    const ov = document.createElement("div");
    ov.className = "zoomov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Chart full screen");
    ov.innerHTML = `<div class="zbar"><b>Writing Task 1</b><span class="zsp"></span>
        <button data-zs="-1" aria-label="Smaller">−</button><span class="zpc"></span><button data-zs="1" aria-label="Bigger">+</button>
        <button data-zx aria-label="Close">✕ Close</button></div>
      <div class="zscroll"><div class="zcanvas svgwrap"></div></div>`;
    const canvas = $(".zcanvas", ov);
    canvas.innerHTML = src.innerHTML; const h = $(".zhint", canvas); if (h) h.remove();
    const paint = () => {
      const base = Math.min(window.innerWidth - 24, 1000);
      canvas.style.width = Math.round(base * ZS[zi]) + "px";
      $(".zpc", ov).textContent = Math.round(ZS[zi] * 100) + "%";
      $('[data-zs="-1"]', ov).disabled = zi === 0; $('[data-zs="1"]', ov).disabled = zi === ZS.length - 1;
    };
    const close = () => { ov.remove(); document.body.classList.remove("zoom-on"); document.removeEventListener("keydown", key); src.focus(); };
    const key = (e) => { if (e.key === "Escape") close(); };
    ov.addEventListener("click", (e) => {
      const b = e.target.closest("[data-zs]");
      if (b) { zi = Math.max(0, Math.min(ZS.length - 1, zi + +b.dataset.zs)); paint(); return; }
      if (e.target.closest("[data-zx]") || e.target === $(".zscroll", ov)) close();
    });
    document.addEventListener("keydown", key);
    document.body.appendChild(ov); document.body.classList.add("zoom-on"); paint();
    $("[data-zx]", ov).focus();
  }
  document.addEventListener("click", (e) => { const z = e.target.closest && e.target.closest("[data-zoom]"); if (z && !e.target.closest(".zoomov")) openZoom(z); });
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-zoom]")) { e.preventDefault(); openZoom(e.target); } });

  /* ---------- two tabs of the same unit stay in step ----------
     Every save writes the whole state. When another tab saves, this tab takes that state over,
     so its own next save cannot wipe what was typed there. The box being typed in keeps its text. */
  const shape = () => JSON.stringify([S.res, S.first, S.self, S.hl || [], S.rx || null, S.bank || {}]);
  function exOf(x) { const e = x.closest && x.closest("[data-ex]"); return e ? e.dataset.ex : null; }
  function syncFields() {
    const f = document.activeElement;
    $$("[data-ex]").forEach((el) => {
      const A = S.ans[el.dataset.ex] || {};
      $$("input[data-i], select[data-i], textarea[data-i]", el).forEach((x) => {
        if (x === f) return;
        const v = A[x.dataset.i] == null ? "" : String(A[x.dataset.i]);
        if (x.value !== v) { x.value = v; if (x.classList.contains("gap")) fit(x); }
      });
      $$("button.opt[data-i]", el).forEach((b) => b.classList.toggle("sel", A[b.dataset.i] === b.dataset.v));
      markUsed(el);
    });
    $$("textarea[data-w]").forEach((x) => {
      if (x === f) return;
      const v = S.w[x.dataset.w] || "";
      if (x.value !== v) { x.value = v; const c = $(`[data-wc="${x.dataset.w}"]`); if (c) c.textContent = words(v); }
    });
    $$("input[data-c]").forEach((x) => { x.checked = !!S.w[x.dataset.c]; });
  }
  window.addEventListener("storage", (e) => {
    if (e.key !== STORE_KEY || !e.newValue || !U) return;
    let I; try { I = JSON.parse(e.newValue); } catch (err) { return; }
    const f = document.activeElement, before = shape(), oldRes = Object.assign({}, S.res);
    // what this tab is typing right now wins for that one box
    let mine = null;
    if (f && f.dataset && f.dataset.i && exOf(f)) mine = ["i", exOf(f), f.dataset.i, f.value];
    else if (f && f.dataset && f.dataset.w) mine = ["w", f.dataset.w, f.value];
    S = Object.assign(BLANK(), I);
    if (mine) {
      const same = mine[0] === "i" ? (S.ans[mine[1]] || {})[mine[2]] === mine[3] : S.w[mine[1]] === mine[2];
      if (!same) { if (mine[0] === "i") ans(mine[1])[mine[2]] = mine[3]; else S.w[mine[1]] = mine[2]; save(); }
    }
    // exercises checked in the other tab were received by the server there
    if (isStudent()) Object.keys(S.res).forEach((ex) => { if (!oldRes[ex]) { SENT.add(ex); if (HWA) HWDONE.add(ex); } });
    if (shape() !== before && !(f && f.matches && f.matches("input, textarea, select"))) {
      const y = window.scrollY; RX = null; route(); window.scrollTo(0, y);
    } else syncFields();
    paintUnsent(); updateProgress();
  });

  /* ---------- coming back to the page: fetch what the teacher's side knows now ----------
     Homework details (deadline, sections), what the teacher has received, and writing marks and feedback.
     Typing is never touched: the open section is only redrawn when nothing is being typed and the
     change shows on it (the overview, or a writing section whose submission or feedback changed). */
  async function refreshFromServer() {
    if (!window.RGN || !isStudent() || !U) return;
    try {
      token();
      if (await pull()) showPulled();
      if (dirty) queuePush(300);
    } catch (e) { if (dirty) setSave("local"); }
    const snap = () => JSON.stringify([[...HWDONE].sort(), [...SENT].sort(), WROWS, HWA && [HWA.due_at, HWA.allow_late, HWA.sections]]);
    const before = snap(), wBefore = JSON.stringify(WROWS);
    if (HWA) {
      const [a, at, w] = await Promise.all([
        RGN.sb.from("assignments").select("*").eq("id", HWA.id).maybeSingle(),
        RGN.sb.from("attempts").select("ex, created_at").eq("assignment_id", HWA.id).eq("student_id", WHO.user.id).order("created_at"),
        RGN.sb.from("writing").select("*").eq("assignment_id", HWA.id).eq("student_id", WHO.user.id),
      ]);
      if (a.error || at.error || w.error) return;   // offline or a hiccup: keep what is shown
      if (a.data) HWA = a.data;
      const done = new Set(), rows = {}; let lastAt = null;
      (at.data || []).forEach((x) => { done.add(x.ex); lastAt = x.created_at; });
      (w.data || []).forEach((x) => { rows[x.task] = x; if (x.submitted_at) { done.add("w:" + x.task); if (!lastAt || x.submitted_at > lastAt) lastAt = x.submitted_at; } });
      HWDONE = done; WROWS = rows; HWLAST = lastAt;
    } else {
      const { data, error } = await RGN.sb.from("attempts").select("ex").eq("unit", UNO).eq("student_id", WHO.user.id);
      if (error) return;
      (data || []).forEach((x) => SENT.add(x.ex));
    }
    if (snap() === before) return;
    const m = location.hash.match(/s=([\w-]+)/), sec = m ? m[1] : null;
    const writingSec = sec && W_TASKS.some(([x]) => x === sec);
    const typing = window.RGNFresh ? RGNFresh.busy() : false;
    if (!typing && (!sec || (writingSec && JSON.stringify(WROWS) !== wBefore))) { const y = window.scrollY; route(); window.scrollTo(0, y); }
    else { updateProgress(); paintUnsent(); }
  }

  function route() {
    const m = location.hash.match(/s=([\w-]+)/);
    if (m) section(m[1]); else overview();
  }

  fetch(`data/units/unit${PAD}.json?v=${window.RGN_DV || ""}`).then((r) => { if (!r.ok) throw 0; return r.json(); }).then((d) => {
    U = d;
    const c = U.colors || {};
    if (window.RGNTheme) window.RGNTheme.unitColors(c, "18");
    window.addEventListener("hashchange", route);
    init().then(() => { route(); if (window.RGNFresh) RGNFresh.onReturn(refreshFromServer); });
  }).catch(() => {
    app.innerHTML = `<div class="wrap loading">Unit ${UNO} is not available yet. <a href="./">Back to all units</a></div>`;
  });
})();

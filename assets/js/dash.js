/* RGN_IELTS · teacher dashboard: overview, homework grid, writing marking, most-missed questions,
   student profiles, Telegram reminders and Excel export */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const $$ = (s, e) => Array.from((e || document).querySelectorAll(s));
  const sb = RGN.sb;
  const SITE = location.origin + location.pathname.replace(/teacher\.html.*$/, "");
  const BANK_KEY = "rgn:comment-bank";
  const DEFAULT_BANK = [
    "Clear position throughout. Well done.",
    "Your introduction needs a clear answer to the question.",
    "Develop each main idea with an explanation and an example.",
    "Use a wider range of linking words, and avoid starting every sentence with them.",
    "Good use of topic vocabulary from the unit.",
    "Watch your articles (a / an / the).",
    "Check subject–verb agreement.",
    "Use more complex sentences: relative clauses and conditionals.",
    "The overview is missing: summarise the main trends in one or two sentences.",
    "Too short: aim for at least 250 words (Task 2) / 150 words (Task 1).",
  ];

  let C, getCtx, reload, main, gid = null, view = "grid", D = null, units = [];
  const esc = (s) => C.esc(s);

  /* ---------- data ---------- */
  async function fetchAll(make) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await make().range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }

  async function loadGroup() {
    const A = C.assignments.filter((a) => a.group_id === gid).sort((x, y) => new Date(y.due_at) - new Date(x.due_at));
    const S = C.students.filter((s) => s.group_id === gid && s.active);
    const ids = A.map((a) => a.id);
    const [att, wr, idx] = ids.length ? await Promise.all([
      fetchAll(() => sb.from("attempts").select("id, student_id, assignment_id, ex, score, total, results, created_at").in("assignment_id", ids).order("id")),
      fetchAll(() => sb.from("writing").select("*").in("assignment_id", ids).order("id")),
      fetch(`data/units/index.json?v=${window.RGN_DV || ""}`).then((r) => r.json()),
    ]) : [[], [], await fetch(`data/units/index.json?v=${window.RGN_DV || ""}`).then((r) => r.json())];
    units = idx.units;
    const reqs = {};
    for (const a of A) reqs[a.id] = await HW.reqsOf(a);
    D = { A, S, att, wr, reqs };
  }

  /* one student's state for one homework */
  function cell(sid, a) {
    const reqs = D.reqs[a.id];
    const mine = D.att.filter((x) => x.student_id === sid && x.assignment_id === a.id).sort((p, q) => (p.created_at < q.created_at ? -1 : 1));
    const ws = D.wr.filter((x) => x.student_id === sid && x.assignment_id === a.id);
    const done = new Set(); let last = null;
    mine.forEach((x) => { done.add(x.ex); if (!last || x.created_at > last) last = x.created_at; });
    ws.filter((w) => w.submitted_at).forEach((w) => { done.add("w:" + w.task); if (!last || w.submitted_at > last) last = w.submitted_at; });
    const items = reqs.map((r) => {
      if (r.key.startsWith("w:")) {
        const w = ws.find((x) => x.task === r.key.slice(2));
        return { ...r, w, done: !!(w && w.submitted_at), at: w && w.submitted_at };
      }
      const tries = mine.filter((x) => x.ex === r.key);
      const first = tries.find((x) => x.total > 0);
      return { ...r, tries: tries.length, first, done: tries.length > 0, at: tries.length ? tries[0].created_at : null };
    });
    const sc = items.filter((i) => i.first).map((i) => i.first.score / i.first.total);
    const avg = sc.length ? Math.round((100 * sc.reduce((s, x) => s + x, 0)) / sc.length) : null;
    const st = HW.status(a, reqs, done, last);
    return { st, items, avg, last };
  }

  const title = (a) => HW.title(a, units);
  const shortTitle = (a) => (a.kind === "extra" ? (a.title.length > 22 ? a.title.slice(0, 21) + "…" : a.title) : `Unit ${a.unit}`);
  const sub = (a) => (a.kind === "extra" ? (a.files || []).filter((f) => f.req).map((f) => (HW.FILE[f.type] || HW.FILE.other).label).join(" · ") : a.sections.map((x) => HW.short[x] || x).join(" · "));
  const pct = (v) => (v == null ? "–" : v + "%");
  const toBand = (m) => (m && m.overall != null ? Number(m.overall).toFixed(1) : "");
  const late = (w, a) => w && w.submitted_at && new Date(w.submitted_at) > new Date(a.due_at);

  function toast(t) { const d = document.createElement("div"); d.className = "dtoast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3000); }

  /* ---------- page ---------- */
  async function render() {
    C = getCtx();
    if (!C.groups.length) { main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Dashboard</h2></section>${C.tabsHtml()}<p class="msg">Create a group first.</p>`; return; }
    if (!gid || !C.groups.some((g) => g.id === gid)) gid = C.groups[0].id;
    main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Dashboard</h2><p>Who has done what, what the class finds hard, and whose writing needs marking.</p></section>${C.tabsHtml()}<div class="loading">Loading results…</div>`;
    try { await loadGroup(); } catch (e) { main.querySelector(".loading").textContent = "Could not load. " + RGN.friendly(e); return; }
    draw();
  }

  function draw() {
    const g = C.groups.find((x) => x.id === gid);
    const toMark = D.wr.filter((w) => w.submitted_at && !w.marked_at);
    main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Dashboard</h2><p>Who has done what, what the class finds hard, and whose writing needs marking.</p></section>
      ${C.tabsHtml()}
      <div class="row" style="margin:14px 0">
        ${C.groups.length > 1 ? `<select id="dgroup" style="max-width:240px">${C.groups.map((x) => `<option value="${x.id}"${x.id === gid ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : `<span class="chip fill">${esc(g.name)}</span>`}
        <button class="small-btn" id="drefresh">↻ Refresh</button>
        <button class="small-btn" id="dexport" style="margin-left:auto">⬇ Export to Excel</button></div>
      ${overview(toMark)}
      <div class="seg dviews" style="margin:18px 0 4px">
        <button data-view="grid" class="${view === "grid" ? "on" : ""}">Homework grid</button>
        <button data-view="writing" class="${view === "writing" ? "on" : ""}">Writing${toMark.length ? ` <span class="badge">${toMark.length}</span>` : ""}</button>
        <button data-view="missed" class="${view === "missed" ? "on" : ""}">Most-missed</button>
        <button data-view="rank" class="${view === "rank" ? "on" : ""}">Class rank</button></div>
      <div id="dview"></div>`;
    drawView();
  }

  function overview(toMark) {
    const now = Date.now(), wk = now - 7 * 864e5;
    let dn = 0, tot = 0, sc = [];
    const overdue = new Set();
    D.A.forEach((a) => D.S.forEach((s) => {
      const c = cell(s.user_id, a);
      if (new Date(a.due_at).getTime() >= wk) { dn += c.st.done; tot += c.st.total; }
      if (c.st.code === "overdue") overdue.add(s.user_id);
      c.items.forEach((i) => i.first && sc.push(i.first.score / i.first.total));
    }));
    const tile = (n, l, cls) => `<div class="tile ${cls || ""}"><b>${n}</b><span>${l}</span></div>`;
    return `<div class="tiles">
      ${tile(tot ? Math.round((100 * dn) / tot) + "%" : "–", "Homework done<br><small>due in the last 7 days or later</small>", tot && dn / tot >= 0.8 ? "good" : tot && dn / tot < 0.5 ? "bad" : "")}
      ${tile(sc.length ? Math.round((100 * sc.reduce((s, x) => s + x, 0)) / sc.length) + "%" : "–", "Average score<br><small>first attempts</small>")}
      ${tile(toMark.length, "Essays to mark", toMark.length ? "warn" : "")}
      ${tile(`${overdue.size}<small>/${D.S.length}</small>`, "Students with<br>overdue work", overdue.size ? "bad" : "good")}</div>`;
  }

  function drawView() {
    const box = $("#dview");
    if (!D.S.length) { box.innerHTML = `<p class="msg">This group has no students yet.</p>`; return; }
    if (!D.A.length) { box.innerHTML = `<p class="msg">No homework set for this group yet. Set some in the Homework tab.</p>`; return; }
    if (view === "writing") return drawWriting(box);
    if (view === "missed") return drawMissed(box);
    if (view === "rank") return drawRank(box);
    drawGrid(box);
    // a hint and a soft edge when there is more homework to the right
    const w = $(".gridwrap", box), outer = $(".gridouter", box), hint = $(".gridhint", box);
    const edge = () => { const more = w.scrollWidth - w.clientWidth - w.scrollLeft > 4; outer.classList.toggle("more", more); };
    hint.hidden = !(w.scrollWidth > w.clientWidth + 4);
    w.addEventListener("scroll", () => { edge(); if (w.scrollLeft > 20) hint.hidden = true; }, { passive: true });
    edge();
  }

  /* ---------- class rank: the same table students see, for the chosen group ---------- */
  async function drawRank(box) {
    box.innerHTML = `<div class="loading">Loading…</div>`;
    const { data, error } = await RGN.sb.rpc("class_rank", { p_group: gid });
    if (!$("#dview") || view !== "rank") return;
    if (error) { box.innerHTML = `<p class="msg err">Could not load the rank. ${esc(RGN.friendly(error))}</p>`; return; }
    const medal = (r) => (r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : r);
    box.innerHTML = !data || !data.length || !data[0].total ? `<p class="msg">The rank starts when you set the first homework.</p>` :
      `<div class="gcard"><table class="rank"><tr><th></th><th>Student</th><th>Points</th><th></th><th>Homework done</th><th>Average score</th></tr>
        ${data.map((r) => `<tr><td class="r">${medal(r.rank)}</td><td><b>${esc(r.name)}</b></td><td class="barw"><div class="rb"><i style="width:${r.points}%"></i></div></td>
          <td class="p">${r.points}</td><td>${r.pct}% <span class="msg">(${r.done}/${r.total})</span></td><td>${r.avg_score}%</td></tr>`).join("")}</table>
        <p class="msg" style="margin:10px 0 0">Points = share of homework done × average first-attempt score, so missing work counts as zero. Ties go to more homework done, then the higher average. Students see their points and rank, not the other two columns.</p></div>`;
  }

  /* ---------- homework grid ---------- */
  function drawGrid(box) {
    const A = D.A;
    const rows = D.S.map((s) => {
      const cs = A.map((a) => cell(s.user_id, a));
      const dn = cs.reduce((n, c) => n + c.st.done, 0), tot = cs.reduce((n, c) => n + c.st.total, 0);
      const sc = cs.filter((c) => c.avg != null);
      return { s, cs, comp: tot ? Math.round((100 * dn) / tot) : 0, avg: sc.length ? Math.round(sc.reduce((n, c) => n + c.avg, 0) / sc.length) : null };
    }).sort((x, y) => y.comp - x.comp || (y.avg || 0) - (x.avg || 0));
    box.innerHTML = `<p class="msg" style="margin:10px 0">Each square shows how much is done and the first-attempt score. Tap a square for details, a name for the student's profile, or 📋 to copy a Telegram reminder.</p>
      <p class="msg gridhint" hidden>Swipe the grid sideways to see all the homework →</p>
      <div class="gridouter"><div class="gridwrap"><table class="hgrid"><thead><tr><th class="nm">Student</th><th class="tot">Overall</th>
        ${A.map((a) => `<th><div class="ht" title="${esc(title(a))}">${a.kind === "extra" ? "📎 " : ""}${esc(shortTitle(a))}</div><div class="hd">${HW.fmtDue(a.due_at).replace(/, (\d\d:\d\d)$/, "")}</div><button class="remind" data-remind="${a.id}" title="Copy a Telegram reminder">📋</button></th>`).join("")}</tr></thead>
        <tbody>${rows.map((r) => `<tr><td class="nm"><button class="lnk" data-profile="${r.s.user_id}">${esc(r.s.display_name)}</button></td>
          <td class="tot"><b>${r.comp}%</b><small>${pct(r.avg)}</small></td>
          ${r.cs.map((c, i) => `<td><button class="hc ${c.st.code}" data-cell="${r.s.user_id}|${A[i].id}" title="${esc(c.st.label)}">
            <b>${c.st.done}/${c.st.total}</b><small>${c.avg == null ? (c.st.code === "overdue" ? "overdue" : "") : c.avg + "%"}</small>${c.st.code === "late" ? `<i>L</i>` : ""}</button></td>`).join("")}</tr>`).join("")}</tbody></table></div></div>
      <div class="legend"><span class="hc done">Done</span><span class="hc late">Done late <i>L</i></span><span class="hc progress">In progress</span><span class="hc overdue">Overdue</span><span class="hc new">Not started</span></div>`;
  }

  function cellModal(sid, aid) {
    const s = D.S.find((x) => x.user_id === sid), a = D.A.find((x) => x.id === aid), c = cell(sid, a);
    const row = (i) => {
      const at = i.at ? `${HW.fmtDue(i.at)}${new Date(i.at) > new Date(a.due_at) ? ` <span class="lt">Late</span>` : ""}` : "–";
      if (i.key.startsWith("w:")) {
        const w = i.w, b = w && w.marked_at ? `Band <b>${toBand(w.marks)}</b>` : w && w.submitted_at ? `<button class="small-btn" data-mark="${w.id}">Mark now</button>` : w ? "Draft, not submitted" : "Not started";
        return `<tr><td>${esc(i.label)}${w && w.words ? ` <small>· ${w.words} words</small>` : ""}</td><td>${b}</td><td>–</td><td>${at}</td></tr>`;
      }
      const f = i.first;
      return `<tr><td>${esc(i.label)}</td><td>${f ? `<b>${f.score}/${f.total}</b> <small>${Math.round((100 * f.score) / f.total)}%</small>` : i.done ? "Done" : "–"}</td><td>${i.tries || "–"}</td><td>${at}</td></tr>`;
    };
    modal(`<h3>${esc(s.display_name)}</h3><p class="msg">${esc(title(a))} · due ${HW.fmtDue(a.due_at)} · <b>${esc(c.st.label)}</b></p>
      <table class="stab"><tr><th>Task</th><th>First score</th><th>Tries</th><th>Finished</th></tr>${c.items.map(row).join("")}</table>`);
  }

  /* ---------- writing ---------- */
  function drawWriting(box) {
    const A = (id) => D.A.find((a) => a.id === id), S = (id) => D.S.find((s) => s.user_id === id) || { display_name: "(removed student)" };
    const inbox = D.wr.filter((w) => w.submitted_at && !w.marked_at).sort((x, y) => (x.submitted_at < y.submitted_at ? -1 : 1));
    const marked = D.wr.filter((w) => w.marked_at).sort((x, y) => (x.marked_at > y.marked_at ? -1 : 1));
    const line = (w) => { const a = A(w.assignment_id); return `<tr><td><b>${esc(S(w.student_id).display_name)}</b></td><td>${esc(a ? title(a) : "")}</td><td>${w.task === "task1" ? "Task 1" : "Task 2"}</td>
      <td>${HW.fmtDue(w.submitted_at)}${a && late(w, a) ? ` <span class="lt">Late</span>` : ""}</td><td>${w.words}</td>
      <td style="text-align:right">${w.marked_at ? `<b class="bandpill">${toBand(w.marks)}</b> <button class="small-btn" data-mark="${w.id}">Edit</button>` : `<button class="btn" style="padding:7px 14px" data-mark="${w.id}">Mark</button>`}</td></tr>`; };
    const head = `<tr><th>Student</th><th>Homework</th><th>Task</th><th>Submitted</th><th>Words</th><th></th></tr>`;
    box.innerHTML = `<div class="part">Waiting to be marked (${inbox.length})</div>
      ${inbox.length ? `<table class="stab">${head}${inbox.map(line).join("")}</table>` : `<p class="msg">Nothing to mark. 🎉</p>`}
      ${marked.length ? `<div class="part">Marked</div><table class="stab">${head}${marked.slice(0, 40).map(line).join("")}</table>` : ""}`;
  }

  const bank = () => { try { const b = JSON.parse(localStorage.getItem(BANK_KEY)); return Array.isArray(b) ? b : DEFAULT_BANK.slice(); } catch (e) { return DEFAULT_BANK.slice(); } };
  const saveBank = (b) => { try { localStorage.setItem(BANK_KEY, JSON.stringify(b)); } catch (e) {} };

  async function markModal(wid) {
    const w = D.wr.find((x) => x.id === wid), a = D.A.find((x) => x.id === w.assignment_id), s = D.S.find((x) => x.user_id === w.student_id) || { display_name: "" };
    let prompt = "";
    if (a && a.kind === "unit") {
      const u = await HW.unitData(a.unit), sec = (u.sections || []).find((x) => x.id === (w.task === "task1" ? "task1" : "writing"));
      if (sec) prompt = w.task === "task1" ? sec.task1 && sec.task1.prompt : sec.writing && sec.writing.q;
    }
    const m = Object.assign({}, w.marks || {});
    const min = w.task === "task1" ? 150 : 250;
    const opts = (k) => `<option value=""${m[k] == null ? " selected" : ""}>–</option>` + [9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((b) => `<option${+m[k] === b && m[k] != null ? " selected" : ""}>${b}</option>`).join("");
    const chips = () => bank().map((t, i) => `<span class="cb"><button data-cbadd="${i}">${esc(t)}</button><button class="x" data-cbdel="${i}" title="Remove from the bank">×</button></span>`).join("");
    modal(`<h3>${esc(s.display_name)} · ${w.task === "task1" ? "Writing Task 1" : "Writing Task 2"}</h3>
      <p class="msg">${esc(a ? title(a) : "")} · submitted ${HW.fmtDue(w.submitted_at)}${a && late(w, a) ? ` <span class="lt">Late</span>` : ""} · <b style="color:${w.words < min ? "var(--bad)" : "inherit"}">${w.words} words${w.words < min ? ` (under ${min})` : ""}</b></p>
      ${prompt ? `<div class="wprompt">${esc(prompt)}</div>` : ""}
      <div class="mgrid"><div class="essay">${esc(w.body)}</div>
        <div class="mside">
          ${HW.crit(w.task).map((c) => `<label class="crit"><span>${c.t}</span><select data-crit="${c.k}">${opts(c.k)}</select></label>`).join("")}
          <div class="ovl"><span>Overall band</span><b id="mov">${HW.overall(m) == null ? "–" : HW.overall(m).toFixed(1)}</b></div>
          <label class="msg" style="font-weight:700;display:block;margin:12px 0 4px">Comment for the student</label>
          <textarea id="mcom" rows="6">${esc(w.comment || "")}</textarea>
          <div class="msg" style="margin:8px 0 4px">Comment bank: tap to add</div><div class="cbank" id="cbank">${chips()}</div>
          <button class="small-btn" id="cbsave" style="margin-top:6px">+ Save my comment to the bank</button>
          <div class="actions" style="margin-top:14px"><button class="btn" id="msave">Save</button><button class="btn ghost" id="mnext">Save &amp; next</button><span class="msg" id="mmsg"></span></div>
        </div></div>`, "wide");
    const box = $(".dmodal .dbox");
    const upd = () => { $$("select[data-crit]", box).forEach((x) => (m[x.dataset.crit] = x.value === "" ? null : +x.value)); const o = HW.overall(m); $("#mov").textContent = o == null ? "–" : o.toFixed(1); };
    $$("select[data-crit]", box).forEach((x) => (x.onchange = upd));
    box.addEventListener("click", (e) => {
      const t = e.target, ta = $("#mcom");
      if (t.dataset.cbadd != null) { const v = bank()[+t.dataset.cbadd]; ta.value = (ta.value.trim() ? ta.value.trimEnd() + "\n" : "") + v; ta.focus(); }
      if (t.dataset.cbdel != null) { const b = bank(); b.splice(+t.dataset.cbdel, 1); saveBank(b); $("#cbank").innerHTML = chips(); }
      if (t.id === "cbsave") { const sel = ta.value.substring(ta.selectionStart, ta.selectionEnd).trim(), v = sel || ta.value.trim().split("\n").pop().trim(); if (!v) return; const b = bank(); if (!b.includes(v)) { b.push(v); saveBank(b); $("#cbank").innerHTML = chips(); } }
    });
    const save = async (next) => {
      upd();
      const o = HW.overall(m), msg = $("#mmsg");
      if (o == null) { msg.className = "msg err"; msg.textContent = "Choose a band for all four criteria."; return; }
      const marks = { tr: m.tr, cc: m.cc, lr: m.lr, gra: m.gra, overall: o };
      msg.className = "msg"; msg.textContent = "Saving…";
      const { error } = await sb.from("writing").update({ marks, comment: $("#mcom").value.trim(), marked_at: new Date().toISOString() }).eq("id", w.id);
      if (error) { msg.className = "msg err"; msg.textContent = "Not saved. " + RGN.friendly(error); return; }
      Object.assign(w, { marks, comment: $("#mcom").value.trim(), marked_at: new Date().toISOString() });
      const nx = D.wr.filter((x) => x.submitted_at && !x.marked_at).sort((x, y) => (x.submitted_at < y.submitted_at ? -1 : 1))[0];
      closeModal(); draw();
      if (next && nx) markModal(nx.id); else toast(next ? "Saved. Nothing else to mark 🎉" : "Saved ✓ The student can see it now.");
    };
    $("#msave").onclick = () => save(false);
    $("#mnext").onclick = () => save(true);
  }

  /* ---------- most-missed questions ---------- */
  let missedA = null;
  async function drawMissed(box) {
    if (!missedA || !D.A.some((a) => a.id === missedA)) missedA = D.A[0].id;
    const a = D.A.find((x) => x.id === missedA);
    const sel = `<select id="dmissed" style="max-width:420px;margin:12px 0">${D.A.map((x) => `<option value="${x.id}"${x.id === missedA ? " selected" : ""}>${esc(title(x))} · due ${HW.fmtDue(x.due_at)}</option>`).join("")}</select>`;
    const firsts = {};
    D.att.filter((x) => x.assignment_id === a.id).sort((p, q) => (p.created_at < q.created_at ? -1 : 1)).forEach((x) => {
      const k = x.student_id + "|" + x.ex; if (!firsts[k] && x.total > 0) firsts[k] = x;
    });
    const F = Object.values(firsts), name = (id) => (D.S.find((s) => s.user_id === id) || { display_name: "?" }).display_name;
    if (a.kind === "extra") {
      const rows = (a.files || []).filter((f) => f.type === "html").map((f) => {
        const xs = F.filter((x) => x.ex === f.key), ps = xs.map((x) => Math.round((100 * x.score) / x.total));
        return `<tr><td>${esc(HW.pretty(f))}</td><td>${xs.length}/${D.S.length}</td><td>${ps.length ? Math.round(ps.reduce((s, x) => s + x, 0) / ps.length) + "%" : "–"}</td>
          <td>${xs.map((x) => `${esc(name(x.student_id))} ${x.score}/${x.total}`).join(" · ") || "–"}</td></tr>`;
      }).join("");
      box.innerHTML = sel + `<p class="msg">Uploaded tests report only the total score, so here are the scores for each test.</p>
        ${rows ? `<table class="stab"><tr><th>Test</th><th>Done</th><th>Average</th><th>Scores</th></tr>${rows}</table>` : `<p class="msg">This homework has no interactive tests.</p>`}`;
      $("#dmissed").onchange = (e) => { missedA = e.target.value; drawMissed(box); };
      return;
    }
    const u = await HW.unitData(a.unit);
    const agg = {};
    F.forEach((x) => Object.entries((x.results && x.results.items) || x.results || {}).forEach(([item, r]) => {
      if (!r || typeof r.ok !== "boolean") return;
      const k = x.ex + "|" + item, g = agg[k] || (agg[k] = { ex: x.ex, item, n: 0, miss: 0, who: [], show: r.show });
      g.n++; if (!r.ok) { g.miss++; g.who.push(name(x.student_id)); }
    }));
    const list = Object.values(agg).filter((g) => g.miss).sort((p, q) => q.miss / q.n - p.miss / p.n || q.miss - p.miss).slice(0, 20);
    box.innerHTML = sel + (list.length ? `<p class="msg">The questions most students got wrong on their first try. Worth going over in the next lesson.</p>
      <table class="stab miss"><tr><th>Question</th><th>Correct answer</th><th style="width:150px">Missed</th></tr>${list.map((g) => {
        const p = Math.round((100 * g.miss) / g.n);
        return `<tr><td><span class="code">${g.ex === "5" ? "Reading" : esc(g.ex)}</span> <b>${esc(g.item)}</b> <span class="qt">${esc(promptOf(u, g.ex, g.item))}</span></td>
          <td><b>${esc(String(g.show == null ? "" : g.show))}</b></td>
          <td><div class="mbar"><i style="width:${p}%"></i></div><b>${p}%</b> <small>(${g.miss}/${g.n})</small><div class="who">${g.who.map(esc).join(", ")}</div></td></tr>`;
      }).join("")}</table>` : `<p class="msg">${F.length ? "No wrong answers on first attempts. 🎉" : "No results yet for this homework."}</p>`);
    $("#dmissed").onchange = (e) => { missedA = e.target.value; drawMissed(box); };
  }

  function promptOf(u, ex, item) {
    const clean = (t) => String(t || "").replace(/<[^>]+>/g, "").replace(/\{\{\w+\}\}/g, "____").replace(/\s+/g, " ").trim().slice(0, 140);
    for (const s of u.sections || []) {
      if (ex === "5" && s.reading) {
        const n = +item, g = (s.reading.groups || []).find((x) => n >= x.start && n <= x.end);
        if (!g || !g.items) return g ? g.title || "" : "";
        const it = g.items[n - g.start];
        return clean(typeof it === "string" ? it : it && (it.q || it.p || it.t || it.text));
      }
      const e = (s.exercises || []).find((x) => x.id === ex);
      if (e && e.items) {
        const it = e.items.find((x) => String(x.n) === String(item));
        if (it) return clean(it.p || (it.pre != null ? `${it.pre} ____ ${it.post || ""}` : ""));
      }
    }
    return "";
  }

  /* ---------- student profile ---------- */
  function profileModal(sid) {
    const s = D.S.find((x) => x.user_id === sid);
    const cs = D.A.map((a) => ({ a, c: cell(sid, a) }));
    const dn = cs.reduce((n, x) => n + x.c.st.done, 0), tot = cs.reduce((n, x) => n + x.c.st.total, 0);
    const sc = cs.filter((x) => x.c.avg != null);
    const ws = D.wr.filter((w) => w.student_id === sid && w.marked_at).sort((x, y) => (x.submitted_at < y.submitted_at ? -1 : 1));
    const acts = D.att.filter((x) => x.student_id === sid).map((x) => x.created_at).concat(D.wr.filter((w) => w.student_id === sid).map((w) => w.updated_at));
    const lastAct = acts.sort().pop();
    const byUnit = {};
    cs.filter((x) => x.a.kind === "unit" && x.c.avg != null).forEach((x) => (byUnit[x.a.unit] = byUnit[x.a.unit] || []).push(x.c.avg));
    modal(`<h3>${esc(s.display_name)}</h3><p class="msg">Username <code>${esc(s.username)}</code> · last active ${lastAct ? HW.fmtDue(lastAct) : "never"}</p>
      <div class="tiles small">
        <div class="tile"><b>${tot ? Math.round((100 * dn) / tot) : 0}%</b><span>Homework done</span></div>
        <div class="tile"><b>${sc.length ? Math.round(sc.reduce((n, x) => n + x.c.avg, 0) / sc.length) + "%" : "–"}</b><span>Average score</span></div>
        <div class="tile"><b>${ws.length ? toBand(ws[ws.length - 1].marks) : "–"}</b><span>Latest writing band</span></div></div>
      ${Object.keys(byUnit).length ? `<div class="part">Average score by unit</div><div class="chips">${Object.entries(byUnit).map(([u, v]) => `<span class="chip">Unit ${u}: <b>${Math.round(v.reduce((n, x) => n + x, 0) / v.length)}%</b></span>`).join("")}</div>` : ""}
      ${ws.length ? `<div class="part">Writing bands</div><table class="stab"><tr><th>Homework</th><th>Task</th><th>Band</th><th></th></tr>${ws.map((w) => { const a = D.A.find((x) => x.id === w.assignment_id);
        return `<tr><td>${esc(a ? title(a) : "")}</td><td>${w.task === "task1" ? "Task 1" : "Task 2"}</td><td><b>${toBand(w.marks)}</b> <small>${["tr", "cc", "lr", "gra"].map((k) => w.marks[k]).join(" / ")}</small></td><td><button class="small-btn" data-mark="${w.id}">Open</button></td></tr>`; }).join("")}</table>` : ""}
      <div class="part">Homework</div><table class="stab"><tr><th>Homework</th><th>Due</th><th>Status</th><th>Score</th></tr>
      ${cs.map((x) => `<tr><td>${esc(title(x.a))}</td><td>${HW.fmtDue(x.a.due_at)}</td><td><span class="hc ${x.c.st.code} inline">${esc(x.c.st.label)}</span></td><td>${pct(x.c.avg)}</td></tr>`).join("")}</table>`);
  }

  /* ---------- Telegram reminder ---------- */
  // what to do, in words students recognise: the file names for extra homework, the parts for a unit
  const remindSub = (a) => {
    if (a.kind !== "extra") return sub(a);
    const names = (a.files || []).filter((f) => f.req).map((f) => f.name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim());
    return names.length > 3 ? `${names.length} tasks` : names.join(" · ");
  };
  async function remind(aid) {
    const a = D.A.find((x) => x.id === aid), g = C.groups.find((x) => x.id === gid);
    const left = D.S.filter((s) => !["done", "late"].includes(cell(s.user_id, a).st.code)).map((s) => s.display_name.split(/\s+/)[0]);
    const past = Date.now() > new Date(a.due_at).getTime();
    const txt = !left.length ? `✅ Everyone has finished ${title(a)}. Well done, ${g.name}! 👏`
      : `📌 Homework reminder\n${title(a)} (${remindSub(a)})\n${past ? "was due" : "is due"} ${HW.fmtDue(a.due_at)}.\n\nStill to finish: ${left.join(", ")}.\n\nLog in: ${SITE}`;
    try { await navigator.clipboard.writeText(txt); toast("Copied. Paste it into your Telegram group."); }
    catch (e) { modal(`<h3>Telegram reminder</h3><p class="msg">Copy this text and paste it into your group:</p><textarea rows="8" style="width:100%">${esc(txt)}</textarea>`); $(".dmodal textarea").select(); }
  }

  /* ---------- Excel export ---------- */
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, bad) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = ok; s.onerror = () => bad(new Error("Could not load the Excel library")); document.head.appendChild(s); });
  }
  async function exportXlsx(btn) {
    btn.disabled = true;
    try {
      await loadXlsx();
      const g = C.groups.find((x) => x.id === gid), A = D.A.slice().reverse();
      const hd = ["Student", "Overall done %", "Average score %"].concat(A.flatMap((a) => [`${title(a)} (due ${HW.fmtDue(a.due_at)}) · done %`, `${title(a)} · score %`, `${title(a)} · status`]));
      const rows = D.S.map((s) => {
        const cs = A.map((a) => cell(s.user_id, a));
        const dn = cs.reduce((n, c) => n + c.st.done, 0), tot = cs.reduce((n, c) => n + c.st.total, 0), sc = cs.filter((c) => c.avg != null);
        return [s.display_name, tot ? Math.round((100 * dn) / tot) : 0, sc.length ? Math.round(sc.reduce((n, c) => n + c.avg, 0) / sc.length) : ""]
          .concat(cs.flatMap((c) => [c.st.total ? Math.round((100 * c.st.done) / c.st.total) : 0, c.avg == null ? "" : c.avg, c.st.label]));
      });
      const wb = XLSX.utils.book_new();
      const ws1 = XLSX.utils.aoa_to_sheet([hd].concat(rows)); ws1["!cols"] = hd.map((h, i) => ({ wch: i ? 16 : 22 }));
      XLSX.utils.book_append_sheet(wb, ws1, "Homework");
      const S = (id) => (D.S.find((s) => s.user_id === id) || { display_name: "(removed)" }).display_name;
      const wh = ["Student", "Homework", "Task", "Submitted", "Late", "Words", "Task Response / Achievement", "Coherence & Cohesion", "Lexical Resource", "Grammar", "Overall band", "Comment"];
      const wrows = D.wr.filter((w) => w.submitted_at).map((w) => { const a = D.A.find((x) => x.id === w.assignment_id), m = w.marks || {};
        return [S(w.student_id), a ? title(a) : "", w.task === "task1" ? "Task 1" : "Task 2", HW.fmtDue(w.submitted_at), a && late(w, a) ? "Late" : "", w.words, m.tr ?? "", m.cc ?? "", m.lr ?? "", m.gra ?? "", m.overall ?? "", w.comment || ""]; });
      const ws2 = XLSX.utils.aoa_to_sheet([wh].concat(wrows)); ws2["!cols"] = wh.map((h, i) => ({ wch: i === 11 ? 60 : i === 1 ? 26 : 14 }));
      XLSX.utils.book_append_sheet(wb, ws2, "Writing");
      XLSX.writeFile(wb, `RGN_IELTS ${g.name} ${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) { alert(RGN.friendly(e)); }
    btn.disabled = false;
  }

  /* ---------- modal ---------- */
  function modal(html, cls) {
    closeModal();
    const d = document.createElement("div");
    d.className = "dmodal";
    d.innerHTML = `<div class="dbox ${cls || ""}"><button class="dclose" aria-label="Close">✕</button>${html}</div>`;
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.classList.contains("dclose")) closeModal();
      const mk = e.target.closest("[data-mark]"); if (mk) markModal(mk.dataset.mark);
    });
    document.body.appendChild(d);
    document.body.style.overflow = "hidden";
  }
  function closeModal() { const d = $(".dmodal"); if (d) d.remove(); document.body.style.overflow = ""; }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  /* ---------- events (bound once on the teacher page's main element) ---------- */
  let bound = false;
  function bind() {
    if (bound) return; bound = true;
    main.addEventListener("click", async (e) => {
      if (!D || !$("#dview")) return;
      const t = e.target;
      const v = t.closest("[data-view]"); if (v) { view = v.dataset.view; draw(); return; }
      const c = t.closest("[data-cell]"); if (c) { const [s, a] = c.dataset.cell.split("|"); cellModal(s, a); return; }
      const p = t.closest("[data-profile]"); if (p) { profileModal(p.dataset.profile); return; }
      const r = t.closest("[data-remind]"); if (r) { remind(r.dataset.remind); return; }
      const mk = t.closest("[data-mark]"); if (mk) { markModal(mk.dataset.mark); return; }
      if (t.id === "drefresh") { t.disabled = true; await reload(); await render(); return; }
      if (t.id === "dexport") { exportXlsx(t); return; }
    });
    main.addEventListener("change", async (e) => { if (e.target.id === "dgroup") { gid = e.target.value; await render(); } });
  }

  window.Dash = {
    render: async (m, g, r) => { main = m; getCtx = g; reload = r; bind(); await render(); },
    // quiet reload when the teacher comes back to the page: same group, same view, same scroll position
    refresh: async () => {
      if (!main || !$("#dview") || document.querySelector(".dmodal")) return;
      const y = window.scrollY;
      try { await reload(); } catch (e) { return; }
      main.style.minHeight = main.offsetHeight + "px";   // hold the page height so the view does not jump while it redraws
      await render(); window.scrollTo(0, y);
      setTimeout(() => { window.scrollTo(0, y); main.style.minHeight = ""; }, 800);
    },
  };
})();

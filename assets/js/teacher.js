/* RGN_IELTS · teacher area: groups, student accounts and login slips */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const $$ = (s, e) => Array.from((e || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const main = $("#main");
  const SITE = location.origin + location.pathname.replace(/teacher\.html.*$/, "");
  const sb = RGN.sb;
  let groups = [], students = [], assignments = [], liveUnits = [], tab = (new URLSearchParams(location.search).get("tab") || "groups").replace(/^mocks$/, "groups"), hwMode = "unit", picked = [];
  const MAXB = 50 * 1048576;

  $("#logout").onclick = async () => { await RGN.signOut(); location.href = "login.html"; };

  function slipHtml(c) {
    return `<div class="slip"><div class="b">RGN_IELTS · ${esc(c.group || "")}</div><div class="n">${esc(c.name)}</div>
      <div>Username: <code>${esc(c.username)}</code></div><div>Password: <code>${esc(c.password)}</code></div>
      <div class="url">Log in at ${esc(SITE)}login.html</div></div>`;
  }
  function printSlips(list) {
    $("#print").innerHTML = `<div class="slip-list">${list.map(slipHtml).join("")}</div>`;
    setTimeout(() => window.print(), 50);
  }

  let openReports = 0;
  async function countReports() {
    try { const r = await sb.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"); openReports = r.count || 0; } catch (e) {}
  }
  async function load() {
    const [g, s, a, idx] = await Promise.all([
      sb.from("groups").select("id, name, created_at").order("created_at"),
      sb.from("students").select("user_id, display_name, username, group_id, active, created_at").order("display_name"),
      sb.from("assignments").select("*").order("due_at", { ascending: false }),
      fetch(`data/units/index.json?v=${window.RGN_DV || ""}`).then((r) => r.json()),
    ]);
    if (g.error || s.error || a.error) throw new Error((g.error || s.error || a.error).message);
    groups = g.data; students = s.data; assignments = a.data;
    await countReports();
    for (const x of assignments.filter((x) => x.kind !== "extra" && (!x.reqs || !x.reqs.length))) {
      const reqs = HW.req(await HW.unitData(x.unit), x.sections).map((r) => r.key);
      await sb.from("assignments").update({ reqs }).eq("id", x.id); x.reqs = reqs;
    }
    liveUnits = idx.units.filter((u) => idx.live.includes(u.no));
  }
  const unitName = (n) => { const u = liveUnits.find((x) => x.no === n); return u ? `Unit ${n} · ${u.topic}` : `Unit ${n}`; };

  function tabsHtml() {
    return `<div class="tabs"><button data-tab="groups" class="${tab === "groups" ? "on" : ""}">Groups &amp; students</button><button data-tab="hw" class="${tab === "hw" ? "on" : ""}">Homework</button><button data-tab="dash" class="${tab === "dash" ? "on" : ""}">Dashboard</button><button data-tab="reports" class="${tab === "reports" ? "on" : ""}">Reports${openReports ? ` <span class="badge">${openReports}</span>` : ""}</button></div>`;
  }

  function renderHw() {
    const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    const d = new Date(Date.now() + 3 * 864e5), iso = ymd(d), today = ymd(new Date());
    const now = Date.now();
    const card = (a) => {
      const g = groups.find((x) => x.id === a.group_id);
      const past = new Date(a.due_at).getTime() < now;
      const ex = a.kind === "extra";
      return `<div class="gcard"><div class="row"><h3 style="font-size:18px">${ex ? "📎 " + esc(a.title) : esc(unitName(a.unit))}</h3><span class="chip">${esc(g ? g.name : "")}</span>
          <span class="chip ${past ? "" : "fill"}">${past ? "Closed" : "Due"} ${HW.fmtDue(a.due_at)}</span>${a.allow_late ? "" : `<span class="chip">No late work</span>`}
          <span style="margin-left:auto;display:flex;gap:6px">${ex ? `<a class="small-btn" href="extra.html?hw=${a.id}" style="text-decoration:none">Open · edit</a>` : ""}<button class="small-btn danger" data-hwdel="${a.id}">Delete</button></span></div>
        <div class="chips" style="margin:10px 0 0">${ex ? (a.files || []).map((f) => `<span class="chip">${(HW.FILE[f.type] || HW.FILE.other).icon} ${esc(HW.pretty(f))}</span>`).join("") : a.sections.map((x) => `<span class="chip">${esc(HW.short[x] || x)}</span>`).join("")}</div>
        ${ex && a.note ? `<p class="msg" style="margin:8px 0 0;white-space:pre-wrap">${esc(a.note)}</p>` : ""}</div>`;
    };
    const up = assignments.filter((a) => new Date(a.due_at).getTime() >= now).sort((x, y) => new Date(x.due_at) - new Date(y.due_at));
    const past = assignments.filter((a) => new Date(a.due_at).getTime() < now);
    main.innerHTML = `
      <section class="shead"><div class="kick">Teacher area</div><h2>Homework</h2><p>Set unit homework from the course, or extra homework from your own files: interactive listening and reading tests, audio, PDFs and documents. It appears straight away on each student's homepage.</p></section>
      ${tabsHtml()}
      <div class="gcard" id="hwform"><div class="row"><h3>Set new homework</h3>
          <div class="seg hwmode" style="margin-left:auto"><button data-mode="unit" class="${hwMode === "unit" ? "on" : ""}">Unit homework</button><button data-mode="extra" class="${hwMode === "extra" ? "on" : ""}">Extra homework (files)</button></div></div>
        <div class="plan two" style="margin-top:8px">
          <div><label class="msg" style="font-weight:700">Group</label><select id="hwg">${groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select></div>
          ${hwMode === "unit" ? `<div><label class="msg" style="font-weight:700">Unit</label><select id="hwu">${liveUnits.map((u) => `<option value="${u.no}">Unit ${u.no} · ${esc(u.topic)}</option>`).join("")}</select></div>`
            : `<div><label class="msg" style="font-weight:700">Title</label><input class="line" id="hwtitle" placeholder="e.g. Listening Test 3 + Reading: Taste buds"></div>`}
          <div><label class="msg" style="font-weight:700">Deadline date</label><input class="line" type="date" id="hwd" value="${iso}" min="${today}"></div>
          <div><label class="msg" style="font-weight:700">Deadline time</label><input class="line" type="time" id="hwt" value="23:59"></div>
        </div>
        ${hwMode === "unit" ? `<label class="msg" style="font-weight:700;display:block;margin:14px 0 6px">Sections</label>
        <div class="checks">${HW.SECTIONS.map((x) => `<label><input type="checkbox" value="${x.id}"${x.def ? " checked" : ""}> ${x.title}</label>`).join("")}</div>` : extraFields()}
        <label class="checks" style="margin-top:12px"><label><input type="checkbox" id="hwlate" checked> Accept late work (marked "Late")</label></label>
        <div class="actions"><button class="btn" id="hwadd">Set homework</button><span class="msg" id="hwmsg"></span></div></div>
      ${up.length ? `<div class="part">Current homework</div>${up.map(card).join("")}` : ""}
      ${past.length ? `<div class="part">Past homework</div>${past.map(card).join("")}` : ""}
      ${!assignments.length ? `<p class="msg">No homework set yet.</p>` : ""}`;
  }

  function extraFields() {
    return `<label class="msg" style="font-weight:700;display:block;margin:14px 0 6px">Instructions for students (optional)</label>
      <textarea id="hwnote" rows="3" placeholder="e.g. Do the listening in one go, without pausing. Then do the reading in 20 minutes."></textarea>
      <label class="msg" style="font-weight:700;display:block;margin:14px 0 6px">Files</label>
      <div class="drop" id="drop"><b>Choose files</b> or drop them here<br><span class="msg">Interactive HTML tests, audio (MP3), PDF, Word, PowerPoint, pictures · up to 50 MB each</span>
        <input type="file" id="hwfiles" multiple accept=".html,.htm,.mp3,.m4a,.wav,.ogg,.aac,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.txt,.rtf,.png,.jpg,.jpeg,.gif,.webp"></div>
      <div id="picked">${pickedHtml()}</div>`;
  }
  function pickedHtml() {
    if (!picked.length) return "";
    const meta = picked.map((f) => ({ name: f.name, type: HW.fileType(f.name, f.type) }));
    HW.markReqs(meta);
    return `<div class="flist">${picked.map((f, i) => { const m = meta[i], T = HW.FILE[m.type];
      return `<div class="fitem" style="padding:10px 12px"><span class="ic">${T.icon}</span><div style="flex:1;min-width:160px"><div class="t">${esc(f.name)}</div>
        <div class="s">${T.label} · ${HW.fmtSize(f.size)}${f.size > MAXB ? ` · <b style="color:var(--bad)">too big (max 50 MB)</b>` : ""} · ${m.req ? (m.type === "html" ? "score is recorded" : "student marks it done") : "plays at the top of the test"}</div></div>
        <button class="small-btn danger" data-unpick="${i}">Remove</button></div>`; }).join("")}</div>`;
  }
  function addPicked(list) {
    for (const f of list) if (!picked.some((p) => p.name === f.name && p.size === f.size)) picked.push(f);
    const box = $("#picked"); if (box) box.innerHTML = pickedHtml();
  }
  const safeName = (n) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-80);

  async function addExtra(t, m, dueOk) {
    const gid = $("#hwg").value, title = $("#hwtitle").value.trim(), d = $("#hwd").value, tm = $("#hwt").value || "23:59";
    const err = (x) => { m.className = "msg err"; m.textContent = x; };
    if (!groups.length) return err("Create a group first.");
    if (!title) return err("Give the homework a title.");
    if (!picked.length) return err("Choose at least one file.");
    if (picked.some((f) => f.size > MAXB)) return err("One of the files is bigger than 50 MB. Remove it or make it smaller.");
    const due = new Date(`${d}T${tm}:00`);
    if (!d || isNaN(due)) return err("Check the deadline date and time.");
    if (dueOk && !dueOk(due, m)) return;
    const id = crypto.randomUUID(), done = [], files = [];
    t.disabled = true;
    try {
      for (let i = 0; i < picked.length; i++) {
        const f = picked[i], path = `${gid}/${id}/${i}-${safeName(f.name)}`;
        m.className = "msg"; m.textContent = `Uploading ${i + 1} of ${picked.length}: ${f.name}…`;
        const type = HW.fileType(f.name, f.type);
        const { error } = await sb.storage.from("homework").upload(path, f, { contentType: f.type || (type === "html" ? "text/html" : "application/octet-stream"), upsert: false });
        if (error) throw new Error(`${f.name}: ${RGN.friendly(error)}`);
        done.push(path);
        files.push({ path, name: f.name, type, size: f.size });
      }
      const reqs = HW.markReqs(files);
      const { error } = await sb.from("assignments").insert({ id, group_id: gid, kind: "extra", unit: null, sections: [], reqs, files, title, note: $("#hwnote").value.trim(), due_at: due.toISOString(), allow_late: $("#hwlate").checked });
      if (error) throw new Error(RGN.friendly(error));
    } catch (e) {
      if (done.length) await sb.storage.from("homework").remove(done);
      t.disabled = false; return err("Not saved. " + RGN.friendly(e));
    }
    picked = [];
    await load(); render();
    const mm = $("#hwmsg"); if (mm) { mm.className = "msg"; mm.textContent = "Homework set ✓"; }
  }

  function render() {
    if (tab === "hw") return renderHw();
    if (tab === "dash") return Dash.render(main, () => ({ groups, students, assignments, liveUnits, unitName, tabsHtml, esc }), load);
    if (tab === "reports") return ReportsAdmin.render(main, () => ({ groups, students, tabsHtml, esc }), async () => { await countReports(); });
    main.innerHTML = `
      <section class="shead"><div class="kick">Teacher area</div><h2>Groups and students</h2>
        <p>Create a group, add your students, then print their login slips. Passwords are shown only once, when you create or reset them.</p></section>
      ${tabsHtml()}
      <div class="gcard"><div class="row"><input class="line" id="gname" placeholder="New group name, e.g. Achievers" style="flex:1;min-width:220px"><button class="btn" id="gadd">Create group</button></div><p class="msg" id="gmsg"></p></div>
      ${groups.map((g) => {
        const list = students.filter((s) => s.group_id === g.id);
        return `<div class="gcard" data-g="${g.id}">
          <div class="row"><h3>${esc(g.name)}</h3><span class="chip">${list.length} student${list.length === 1 ? "" : "s"}</span></div>
          ${list.length ? `<table class="stab"><tr><th>Name</th><th>Username</th><th></th></tr>${list.map((s) => `
            <tr><td>${esc(s.display_name)}</td><td><code>${esc(s.username)}</code></td>
            <td style="text-align:right;white-space:nowrap"><button class="small-btn" data-reset="${s.user_id}">Reset password</button> <button class="small-btn danger" data-del="${s.user_id}" data-name="${esc(s.display_name)}">Remove</button></td></tr>`).join("")}</table>` : `<p class="msg">No students yet.</p>`}
          <div class="new"><label class="msg" style="font-weight:700">Add students: one full name per line</label>
            <textarea rows="4" placeholder="Aziz Karimov&#10;Madina Yusupova"></textarea>
            <div class="row"><button class="btn" data-add>Create accounts</button><span class="msg"></span></div></div>
          <div class="result"></div></div>`;
      }).join("")}`;
  }

  function showCreated(card, gname, list) {
    const ok = list.filter((c) => c.username), bad = list.filter((c) => c.error);
    ok.forEach((c) => (c.group = gname));
    const box = $(".result", card);
    box.innerHTML = `${ok.length ? `<div class="tip"><b>${ok.length} account${ok.length === 1 ? "" : "s"} created.</b> Print or copy these slips now; the passwords will not be shown again.
        <div class="row" style="margin-top:8px"><button class="btn" data-print>Print login slips</button> <button class="small-btn" data-copyall>Copy all</button> <span class="msg" data-copymsg></span></div></div>
        <div class="slip-list">${ok.map(slipHtml).join("")}</div>` : ""}
      ${bad.length ? `<p class="msg err">Not created: ${bad.map((b) => esc(b.name) + " (" + esc(b.error) + ")").join(", ")}</p>` : ""}`;
    const p = $("[data-print]", box); if (p) p.onclick = () => printSlips(ok);
    const c = $("[data-copyall]", box);
    if (c) c.onclick = async () => {
      const text = ok.map((x) => `${x.name}\nUsername: ${x.username}\nPassword: ${x.password}\nLog in at ${SITE}login.html`).join("\n\n");
      const m = $("[data-copymsg]", box);
      if (await copyText(text)) { m.className = "msg"; m.textContent = `Copied ${ok.length} login${ok.length === 1 ? "" : "s"} ✓`; }
      else { m.className = "msg err"; m.textContent = "Could not copy. Select the slips and copy them by hand."; }
    };
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try {
      const ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok;
    } catch (e) { return false; }
  }

  async function refreshKeep(cardId, after) {
    await load(); render();
    const card = cardId && $(`[data-g="${cardId}"]`);
    if (card && after) after(card);
  }

  main.addEventListener("click", async (e) => {
    const t = e.target;
    const tb = t.closest("[data-tab]"); if (tb) { tab = tb.dataset.tab; render(); return; }
    const md = t.closest("[data-mode]"); if (md) { hwMode = md.dataset.mode; renderHw(); return; }
    if (t.matches("[data-unpick]")) { picked.splice(+t.dataset.unpick, 1); $("#picked").innerHTML = pickedHtml(); return; }
    // A new homework must end in the future; under an hour away needs a yes.
    const dueOk = (due, m) => {
      const left = due.getTime() - Date.now();
      if (left <= 0) { m.className = "msg err"; m.textContent = "This deadline is already in the past. Choose a later date or time."; return false; }
      if (left < 3600e3 && !confirm(`The deadline is in ${Math.max(1, Math.round(left / 60000))} minutes. Set it anyway?`)) return false;
      return true;
    };
    if (t.id === "hwadd" && hwMode === "extra") { await addExtra(t, $("#hwmsg"), dueOk); return; }
    if (t.id === "hwadd") {
      const m = $("#hwmsg"), secs = $$("#hwform .checks input[value]:checked").map((x) => x.value);
      const d = $("#hwd").value, tm = $("#hwt").value || "23:59";
      if (!groups.length) { m.className = "msg err"; m.textContent = "Create a group first."; return; }
      if (!secs.length) { m.className = "msg err"; m.textContent = "Choose at least one section."; return; }
      if (!d) { m.className = "msg err"; m.textContent = "Choose a deadline date."; return; }
      const due = new Date(`${d}T${tm}:00`);
      if (isNaN(due)) { m.className = "msg err"; m.textContent = "Check the date and time."; return; }
      if (!dueOk(due, m)) return;
      const unit = +$("#hwu").value;
      t.disabled = true; m.className = "msg"; m.textContent = "Saving…";
      const reqs = HW.req(await HW.unitData(unit), secs).map((r) => r.key);
      const { error } = await sb.from("assignments").insert({ group_id: $("#hwg").value, unit, sections: secs, reqs, title: unitName(unit), due_at: due.toISOString(), allow_late: $("#hwlate").checked });
      if (error) { t.disabled = false; m.className = "msg err"; m.textContent = "Not saved. " + RGN.friendly(error); return; }
      await load(); render();
      const mm = $("#hwmsg"); if (mm) { mm.className = "msg"; mm.textContent = "Homework set ✓"; }
      return;
    }
    if (t.matches("[data-hwdel]")) {
      if (!confirm("Delete this homework? Students' results stay saved, but the homework disappears from their list.")) return;
      const a = assignments.find((x) => x.id === t.dataset.hwdel);
      const { error } = await sb.from("assignments").delete().eq("id", t.dataset.hwdel);
      if (error) { alert(RGN.friendly(error)); return; }
      if (a && a.files && a.files.length) await sb.storage.from("homework").remove(a.files.map((f) => f.path));
      await load(); render(); return;
    }
    if (t.id === "gadd") {
      const name = $("#gname").value.trim(), m = $("#gmsg");
      if (!name) { m.textContent = "Type a group name first."; return; }
      t.disabled = true;
      const { error } = await sb.from("groups").insert({ name });
      t.disabled = false;
      if (error) { m.className = "msg err"; m.textContent = /duplicate/i.test(error.message) ? "A group with this name already exists." : RGN.friendly(error); return; }
      await refreshKeep();
    }
    if (t.matches("[data-add]")) {
      const card = t.closest("[data-g]"), gid = card.dataset.g, gname = groups.find((g) => g.id === gid).name;
      const names = $("textarea", card).value.split("\n").map((x) => x.trim()).filter(Boolean);
      const m = t.nextElementSibling;
      if (!names.length) { m.textContent = "Type at least one name."; return; }
      t.disabled = true; m.className = "msg"; m.textContent = `Creating ${names.length} account${names.length === 1 ? "" : "s"}…`;
      try {
        const r = await RGN.teacherAction({ action: "create_students", group_id: gid, names });
        await refreshKeep(gid, (c) => showCreated(c, gname, r.created));
      } catch (err) { t.disabled = false; m.className = "msg err"; m.textContent = RGN.friendly(err); }
    }
    if (t.matches("[data-reset]")) {
      const card = t.closest("[data-g]"), gname = groups.find((g) => g.id === card.dataset.g).name;
      if (!confirm("Create a new password for this student? The old one will stop working.")) return;
      t.disabled = true;
      try { const r = await RGN.teacherAction({ action: "reset_password", student_id: t.dataset.reset }); showCreated(card, gname, [r]); }
      catch (err) { alert(RGN.friendly(err)); }
      t.disabled = false;
    }
    if (t.matches("[data-del]")) {
      if (!confirm(`Remove ${t.dataset.name}? Their account and all their results will be deleted. This cannot be undone.`)) return;
      t.disabled = true;
      try { await RGN.teacherAction({ action: "delete_student", student_id: t.dataset.del }); await refreshKeep(); }
      catch (err) { alert(RGN.friendly(err)); t.disabled = false; }
    }
  });

  main.addEventListener("change", (e) => { if (e.target.id === "hwfiles") { addPicked(Array.from(e.target.files)); e.target.value = ""; } });
  main.addEventListener("dragover", (e) => { const d = e.target.closest("#drop"); if (d) { e.preventDefault(); d.classList.add("over"); } });
  main.addEventListener("dragleave", (e) => { const d = e.target.closest("#drop"); if (d) d.classList.remove("over"); });
  main.addEventListener("drop", (e) => { const d = e.target.closest("#drop"); if (d) { e.preventDefault(); d.classList.remove("over"); addPicked(Array.from(e.dataTransfer.files)); } });

  (async () => {
    const who = await RGN.me();
    if (!who.user) { location.replace("login.html?next=teacher.html"); return; }
    if (who.role !== "teacher") {
      main.innerHTML = `<div class="gate"><h2>Teacher area</h2><p class="msg">This page is only for the teacher.</p><p><a class="btn" href="./">Go to the units</a></p></div>`;
      return;
    }
    try { await load(); render(); }
    catch (err) { main.innerHTML = `<div class="gate"><p class="msg err">Could not load. ${esc(RGN.friendly(err))}</p></div>`; return; }
    // coming back to the teacher area: new reports show on the Reports tab, and the dashboard reloads.
    // Forms you are filling in (groups, homework, reports) are never redrawn.
    if (window.RGNFresh) RGNFresh.onReturn(async () => {
      await countReports();
      const rb = document.querySelector('.tabs [data-tab="reports"]');
      if (rb) { const old = rb.querySelector(".badge"); if (openReports) { if (old) old.textContent = openReports; else rb.insertAdjacentHTML("beforeend", ` <span class="badge">${openReports}</span>`); } else if (old) old.remove(); }
      if (tab === "dash" && window.Dash && Dash.refresh) await Dash.refresh();
    });
  })();
})();

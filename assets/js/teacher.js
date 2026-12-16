/* RGN_IELTS · teacher area: groups, student accounts and login slips */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const $$ = (s, e) => Array.from((e || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const main = $("#main");
  const SITE = location.origin + location.pathname.replace(/teacher\.html.*$/, "");
  const sb = RGN.sb;
  let groups = [], students = [], assignments = [], liveUnits = [], tab = "groups";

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

  async function load() {
    const [g, s, a, idx] = await Promise.all([
      sb.from("groups").select("id, name, created_at").order("created_at"),
      sb.from("students").select("user_id, display_name, username, group_id, active, created_at").order("display_name"),
      sb.from("assignments").select("*").order("due_at", { ascending: false }),
      fetch("data/units/index.json").then((r) => r.json()),
    ]);
    if (g.error || s.error || a.error) throw new Error((g.error || s.error || a.error).message);
    groups = g.data; students = s.data; assignments = a.data;
    for (const x of assignments.filter((x) => !x.reqs || !x.reqs.length)) {
      const reqs = HW.req(await HW.unitData(x.unit), x.sections).map((r) => r.key);
      await sb.from("assignments").update({ reqs }).eq("id", x.id); x.reqs = reqs;
    }
    liveUnits = idx.units.filter((u) => idx.live.includes(u.no));
  }
  const unitName = (n) => { const u = liveUnits.find((x) => x.no === n); return u ? `Unit ${n} · ${u.topic}` : `Unit ${n}`; };

  function tabsHtml() {
    return `<div class="tabs"><button data-tab="groups" class="${tab === "groups" ? "on" : ""}">Groups &amp; students</button><button data-tab="hw" class="${tab === "hw" ? "on" : ""}">Homework</button><button disabled title="Coming next">Dashboard (next)</button></div>`;
  }

  function renderHw() {
    const d = new Date(Date.now() + 3 * 864e5), iso = d.toISOString().slice(0, 10);
    const now = Date.now();
    const card = (a) => {
      const g = groups.find((x) => x.id === a.group_id);
      const past = new Date(a.due_at).getTime() < now;
      return `<div class="gcard"><div class="row"><h3 style="font-size:18px">${esc(unitName(a.unit))}</h3><span class="chip">${esc(g ? g.name : "")}</span>
          <span class="chip ${past ? "" : "fill"}">${past ? "Closed" : "Due"} ${HW.fmtDue(a.due_at)}</span>${a.allow_late ? "" : `<span class="chip">No late work</span>`}
          <button class="small-btn danger" style="margin-left:auto" data-hwdel="${a.id}">Delete</button></div>
        <div class="chips" style="margin:10px 0 0">${a.sections.map((x) => `<span class="chip">${esc(HW.short[x] || x)}</span>`).join("")}</div></div>`;
    };
    const up = assignments.filter((a) => new Date(a.due_at).getTime() >= now).sort((x, y) => new Date(x.due_at) - new Date(y.due_at));
    const past = assignments.filter((a) => new Date(a.due_at).getTime() < now);
    main.innerHTML = `
      <section class="shead"><div class="kick">Teacher area</div><h2>Homework</h2><p>Choose a group, a unit, the sections and a deadline. It appears straight away on each student's homepage.</p></section>
      ${tabsHtml()}
      <div class="gcard" id="hwform"><h3>Set new homework</h3>
        <div class="plan two" style="margin-top:8px">
          <div><label class="msg" style="font-weight:700">Group</label><select id="hwg">${groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select></div>
          <div><label class="msg" style="font-weight:700">Unit</label><select id="hwu">${liveUnits.map((u) => `<option value="${u.no}">Unit ${u.no} · ${esc(u.topic)}</option>`).join("")}</select></div>
          <div><label class="msg" style="font-weight:700">Deadline date</label><input class="line" type="date" id="hwd" value="${iso}"></div>
          <div><label class="msg" style="font-weight:700">Deadline time</label><input class="line" type="time" id="hwt" value="23:59"></div>
        </div>
        <label class="msg" style="font-weight:700;display:block;margin:14px 0 6px">Sections</label>
        <div class="checks">${HW.SECTIONS.map((x) => `<label><input type="checkbox" value="${x.id}"${x.def ? " checked" : ""}> ${x.title}</label>`).join("")}</div>
        <label class="checks" style="margin-top:12px"><label><input type="checkbox" id="hwlate" checked> Accept late work (marked "Late")</label></label>
        <div class="actions"><button class="btn" id="hwadd">Set homework</button><span class="msg" id="hwmsg"></span></div></div>
      ${up.length ? `<div class="part">Current homework</div>${up.map(card).join("")}` : ""}
      ${past.length ? `<div class="part">Past homework</div>${past.map(card).join("")}` : ""}
      ${!assignments.length ? `<p class="msg">No homework set yet.</p>` : ""}`;
  }

  function render() {
    if (tab === "hw") return renderHw();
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
        <div class="row" style="margin-top:8px"><button class="btn" data-print>Print login slips</button></div></div>
        <div class="slip-list">${ok.map(slipHtml).join("")}</div>` : ""}
      ${bad.length ? `<p class="msg err">Not created: ${bad.map((b) => esc(b.name) + " (" + esc(b.error) + ")").join(", ")}</p>` : ""}`;
    const p = $("[data-print]", box); if (p) p.onclick = () => printSlips(ok);
  }

  async function refreshKeep(cardId, after) {
    await load(); render();
    const card = cardId && $(`[data-g="${cardId}"]`);
    if (card && after) after(card);
  }

  main.addEventListener("click", async (e) => {
    const t = e.target;
    const tb = t.closest("[data-tab]"); if (tb) { tab = tb.dataset.tab; render(); return; }
    if (t.id === "hwadd") {
      const m = $("#hwmsg"), secs = $$("#hwform .checks input[value]:checked").map((x) => x.value);
      const d = $("#hwd").value, tm = $("#hwt").value || "23:59";
      if (!groups.length) { m.className = "msg err"; m.textContent = "Create a group first."; return; }
      if (!secs.length) { m.className = "msg err"; m.textContent = "Choose at least one section."; return; }
      if (!d) { m.className = "msg err"; m.textContent = "Choose a deadline date."; return; }
      const due = new Date(`${d}T${tm}:00`);
      if (isNaN(due)) { m.className = "msg err"; m.textContent = "Check the date and time."; return; }
      const unit = +$("#hwu").value;
      t.disabled = true; m.className = "msg"; m.textContent = "Saving…";
      const reqs = HW.req(await HW.unitData(unit), secs).map((r) => r.key);
      const { error } = await sb.from("assignments").insert({ group_id: $("#hwg").value, unit, sections: secs, reqs, title: unitName(unit), due_at: due.toISOString(), allow_late: $("#hwlate").checked });
      if (error) { t.disabled = false; m.className = "msg err"; m.textContent = error.message; return; }
      await load(); render();
      const mm = $("#hwmsg"); if (mm) { mm.className = "msg"; mm.textContent = "Homework set ✓"; }
      return;
    }
    if (t.matches("[data-hwdel]")) {
      if (!confirm("Delete this homework? Students' results stay saved, but the homework disappears from their list.")) return;
      const { error } = await sb.from("assignments").delete().eq("id", t.dataset.hwdel);
      if (error) { alert(error.message); return; }
      await load(); render(); return;
    }
    if (t.id === "gadd") {
      const name = $("#gname").value.trim(), m = $("#gmsg");
      if (!name) { m.textContent = "Type a group name first."; return; }
      t.disabled = true;
      const { error } = await sb.from("groups").insert({ name });
      t.disabled = false;
      if (error) { m.className = "msg err"; m.textContent = /duplicate/i.test(error.message) ? "A group with this name already exists." : error.message; return; }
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
      } catch (err) { t.disabled = false; m.className = "msg err"; m.textContent = err.message; }
    }
    if (t.matches("[data-reset]")) {
      const card = t.closest("[data-g]"), gname = groups.find((g) => g.id === card.dataset.g).name;
      if (!confirm("Create a new password for this student? The old one will stop working.")) return;
      t.disabled = true;
      try { const r = await RGN.teacherAction({ action: "reset_password", student_id: t.dataset.reset }); showCreated(card, gname, [r]); }
      catch (err) { alert(err.message); }
      t.disabled = false;
    }
    if (t.matches("[data-del]")) {
      if (!confirm(`Remove ${t.dataset.name}? Their account and all their results will be deleted. This cannot be undone.`)) return;
      t.disabled = true;
      try { await RGN.teacherAction({ action: "delete_student", student_id: t.dataset.del }); await refreshKeep(); }
      catch (err) { alert(err.message); t.disabled = false; }
    }
  });

  (async () => {
    const who = await RGN.me();
    if (!who.user) { location.replace("login.html?next=teacher.html"); return; }
    if (who.role !== "teacher") {
      main.innerHTML = `<div class="gate"><h2>Teacher area</h2><p class="msg">This page is only for the teacher.</p><p><a class="btn" href="./">Go to the units</a></p></div>`;
      return;
    }
    try { await load(); render(); }
    catch (err) { main.innerHTML = `<div class="gate"><p class="msg err">Could not load: ${esc(err.message)}</p></div>`; }
  })();
})();

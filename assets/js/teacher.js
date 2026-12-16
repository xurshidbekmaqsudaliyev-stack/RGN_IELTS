/* RGN_IELTS · teacher area: groups, student accounts and login slips */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const $$ = (s, e) => Array.from((e || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const main = $("#main");
  const SITE = location.origin + location.pathname.replace(/teacher\.html.*$/, "");
  const sb = RGN.sb;
  let groups = [], students = [];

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
    const [g, s] = await Promise.all([
      sb.from("groups").select("id, name, created_at").order("created_at"),
      sb.from("students").select("user_id, display_name, username, group_id, active, created_at").order("display_name"),
    ]);
    if (g.error || s.error) throw new Error((g.error || s.error).message);
    groups = g.data; students = s.data;
  }

  function render() {
    main.innerHTML = `
      <section class="shead"><div class="kick">Teacher area</div><h2>Groups and students</h2>
        <p>Create a group, add your students, then print their login slips. Passwords are shown only once, when you create or reset them.</p></section>
      <div class="tabs"><button class="on">Groups &amp; students</button><button disabled title="Coming next">Homework (next)</button><button disabled title="Coming next">Dashboard (next)</button></div>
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

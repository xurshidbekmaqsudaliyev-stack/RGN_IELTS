/* RGN_IELTS · teacher: problem reports sent by students */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const sb = RGN.sb;
  let main, getCtx, recount, C, R = [], filter = "open", pics = {};
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const two = (n) => String(n).padStart(2, "0");
  const when = (iso) => { const d = new Date(iso); return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ", " + two(d.getHours()) + ":" + two(d.getMinutes()); };
  const toast = (t) => { const d = document.createElement("div"); d.className = "dtoast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3000); };

  async function load() {
    const { data, error } = await sb.from("reports").select("*").order("created_at", { ascending: false }).limit(300);
    if (error) throw error;
    R = data || [];
  }
  function who(id) {
    const s = C.students.find((x) => x.user_id === id), g = s && C.groups.find((x) => x.id === s.group_id);
    return s ? `${esc(s.display_name)} <span class="msg">${esc(s.username)}${g ? " · " + esc(g.name) : ""}</span>` : `<span class="msg">Removed student</span>`;
  }
  function card(r) {
    const c = r.context || {}, ans = c.answers ? Object.entries(c.answers).filter(([, v]) => String(v || "").trim()) : [];
    return `<div class="gcard rp-card ${r.status}" data-id="${r.id}">
      <div class="rp-h"><div>${who(r.student_id)}</div><span class="chip ${r.status === "fixed" ? "rp-ok" : "rp-open"}">${r.status === "fixed" ? "✓ Fixed" : "Open"}</span><span class="msg">${when(r.created_at)}</span></div>
      <div class="rp-where">📍 <a href="${esc(r.page || "./")}" target="_blank" rel="noopener">${esc(c.title || r.page || "Page")}</a>${r.ex && !(c.title || "").includes("Exercise") ? ` · Exercise ${esc(r.ex)}` : ""}</div>
      <div class="rp-msg">${esc(r.message)}</div>
      ${r.image ? `<div class="rp-pic" data-pic="${esc(r.image)}">${pics[r.image] ? `<a href="${pics[r.image]}" target="_blank" rel="noopener"><img src="${pics[r.image]}" alt="Screenshot"></a>` : `<span class="msg">Loading the screenshot…</span>`}</div>` : ""}
      ${ans.length ? `<details class="rp-ans"><summary>Their answers for ${esc(r.ex)}${c.result ? ` · scored ${c.result.score}/${c.result.total}` : ""}</summary><div class="rp-grid">${ans.map(([k, v]) => `<div><b>${esc(k)}</b> ${esc(v)}</div>`).join("")}</div></details>` : ""}
      <details class="rp-tech"><summary>Device</summary><div class="msg">${esc(c.browser || "")}<br>Screen ${esc(c.screen || "")} · ${esc(c.theme || "")} mode</div></details>
      <label class="rp-l">Reply to ${r.status === "fixed" ? "the student" : "the student (optional)"}</label>
      <textarea class="rp-reply" rows="2" placeholder="e.g. Thanks, fixed! “tuition” is now accepted.">${esc(r.reply || "")}</textarea>
      <div class="rp-acts">${r.status === "open" ? `<button class="small-btn pri" data-fix="${r.id}">✓ Mark fixed</button>` : `<button class="small-btn" data-save="${r.id}">Save reply</button><button class="small-btn" data-reopen="${r.id}">Reopen</button>`}
        <button class="small-btn danger" data-del="${r.id}">🗑 Delete</button></div></div>`;
  }
  function draw() {
    C = getCtx();
    const list = R.filter((r) => filter === "all" || r.status === filter), nOpen = R.filter((r) => r.status === "open").length;
    main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Reports</h2><p>Problems your students flagged with ⚑ Report a problem. Each one shows where it happened and, for exercises, their answers.</p></section>
      ${C.tabsHtml()}<div id="rp-root">
      <div class="seg" style="margin:16px 0 12px"><button data-f="open" class="${filter === "open" ? "on" : ""}">Open${nOpen ? ` <span class="badge">${nOpen}</span>` : ""}</button><button data-f="fixed" class="${filter === "fixed" ? "on" : ""}">Fixed</button><button data-f="all" class="${filter === "all" ? "on" : ""}">All</button>
        <button class="small-btn" id="rp-refresh" style="margin-left:8px">↻ Refresh</button></div>
      ${list.length ? list.map(card).join("") : `<p class="msg">${filter === "open" ? "No open reports. 🎉" : "Nothing here yet."}</p>`}</div>`;
    loadPics();
  }
  async function loadPics() {
    for (const el of main.querySelectorAll("[data-pic]")) {
      const p = el.dataset.pic; if (pics[p]) continue;
      const { data } = await sb.storage.from("reports").download(p);
      if (!data) { el.innerHTML = `<span class="msg">The screenshot could not be loaded.</span>`; continue; }
      pics[p] = URL.createObjectURL(data);
      el.innerHTML = `<a href="${pics[p]}" target="_blank" rel="noopener"><img src="${pics[p]}" alt="Screenshot"></a>`;
    }
  }
  async function update(id, row, msg) {
    const { error } = await sb.from("reports").update(row).eq("id", id);
    if (error) { alert(RGN.friendly(error)); return; }
    Object.assign(R.find((r) => r.id === id), row);
    await recount(); draw(); if (msg) toast(msg);
  }

  let bound = false;
  function bind() {
    if (bound) return; bound = true;
    main.addEventListener("click", async (e) => {
      if (!$("#rp-root")) return;
      const t = e.target, cardEl = t.closest(".rp-card"), reply = cardEl ? $(".rp-reply", cardEl).value.trim() : "";
      const f = t.closest("[data-f]"); if (f) { filter = f.dataset.f; draw(); return; }
      if (t.id === "rp-refresh") { await load(); await recount(); draw(); return; }
      const fx = t.closest("[data-fix]"); if (fx) { update(fx.dataset.fix, { status: "fixed", reply: reply || null, resolved_at: new Date().toISOString() }, "Marked fixed ✓"); return; }
      const sv = t.closest("[data-save]"); if (sv) { update(sv.dataset.save, { reply: reply || null }, "Reply saved ✓"); return; }
      const ro = t.closest("[data-reopen]"); if (ro) { update(ro.dataset.reopen, { status: "open", resolved_at: null }, "Reopened"); return; }
      const d = t.closest("[data-del]");
      if (d) {
        if (!confirm("Delete this report for good? This cannot be undone.")) return;
        const r = R.find((x) => x.id === d.dataset.del);
        const { error } = await sb.from("reports").delete().eq("id", r.id);
        if (error) { alert(RGN.friendly(error)); return; }
        if (r.image) await sb.storage.from("reports").remove([r.image]);
        R = R.filter((x) => x.id !== r.id); await recount(); draw(); toast("Deleted");
      }
    });
  }

  window.ReportsAdmin = {
    render: async (m, g, rc) => {
      main = m; getCtx = g; recount = rc || (async () => {}); C = g(); bind();
      main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Reports</h2></section>${C.tabsHtml()}<div class="loading" id="rp-root">Loading…</div>`;
      try { await load(); } catch (e) { $("#rp-root").textContent = "Could not load reports. " + RGN.friendly(e); return; }
      draw();
    },
  };
})();

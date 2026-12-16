/* RGN_IELTS · students: sign up for a mock exam */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const two = (n) => String(n).padStart(2, "0");
  const app = $("#app");
  let who, M = [], MY = {}, TODAY = [], openForm = null;
  const toast = (t) => { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3000); };
  const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const time = (iso) => { const d = new Date(iso); return two(d.getHours()) + ":" + two(d.getMinutes()); };
  const header = `<header class="top"><div class="wrap"><button class="menu-btn" data-menu aria-label="Open the menu"><span></span><span></span><span></span></button>
    <div class="ttl">Mock exams<small>RGN_IELTS</small></div></div></header>`;

  async function load() {
    const [m, b] = await Promise.all([
      RGN.sb.from("mocks").select("id, title, starts_at, room, notes, status").eq("status", "scheduled").gt("starts_at", new Date().toISOString()).order("starts_at"),
      RGN.sb.from("mock_bookings").select("id, mock_id, full_name, created_at, mocks(id, title, starts_at, room, status)").eq("student_id", who.user.id),
    ]);
    if (m.error) throw m.error;
    M = m.data || []; MY = {};
    (b.data || []).forEach((x) => (MY[x.mock_id] = x));
    // booked mocks that are on today (or running now): the way into the exam room
    TODAY = (b.data || []).map((x) => x.mocks).filter((x) => x && (x.status === "running" || (x.status === "scheduled" && Math.abs(new Date(x.starts_at) - Date.now()) < 12 * 3600e3)))
      .sort((a, c) => new Date(a.starts_at) - new Date(c.starts_at));
  }

  function card(m) {
    const b = MY[m.id], d = new Date(m.starts_at);
    return `<div class="mcard${b ? " booked" : ""}"><div class="mtop">
        <div class="mday"><b>${d.getDate()}</b><span>${d.toLocaleDateString("en-GB", { month: "short" })}</span></div>
        <div style="flex:1;min-width:0"><h3>${esc(m.title)}</h3>
          <div class="mmeta">${day(m.starts_at)} · starts at <b>${time(m.starts_at)}</b>${m.room ? ` · ${esc(m.room)}` : ""}</div></div></div>
      <div class="mflow"><span>🎧 Listening · 30 min</span><span>📖 Reading · 60 min</span><span>✍️ Writing · 60 min</span><span>No breaks · about 2 h 35 min</span></div>
      ${m.notes ? `<div class="mnote">${esc(m.notes)}</div>` : ""}
      ${b ? `<div class="mok"><span>✓ <b>Booked</b> as <b style="color:var(--ink)">${esc(b.full_name)}</b></span><button class="btn ghost" style="margin-left:auto;padding:8px 14px" data-cancel="${b.id}">Cancel booking</button></div>`
        : openForm === m.id ? `<div class="mbook"><label for="fn-${m.id}">Your full name (as it should appear on your result)</label>
            <input class="line" id="fn-${m.id}" value="${esc(who.name || "")}" autocomplete="name" maxlength="80">
            <div class="actions" style="margin-top:10px"><button class="btn" data-book="${m.id}">Book my place</button><button class="btn ghost" data-close>Not now</button><span class="msg" id="bm-${m.id}"></span></div>
            <p class="mrules">The mock is on the room computers, with headphones. The listening plays once and cannot be paused. Results are released by your teacher after the mock.</p></div>`
        : `<div class="actions" style="margin-top:14px"><button class="btn" data-open="${m.id}">Sign up</button></div>`}
    </div>`;
  }

  function draw() {
    app.innerHTML = header + `<main class="wrap"><section class="hero"><div class="kick">IELTS practice</div><h1>Sign up for a mock<span>.</span></h1>
      <p>Choose a date, check the details and book your place. It’s a full computer-delivered test: Listening, Reading and Writing.</p></section>
      ${TODAY.map((x) => `<a class="mcard booked mtoday" href="exam.html?m=${x.id}"><div class="mtop"><div class="mday" style="background:var(--ok)"><b>📝</b><span>${x.status === "running" ? "Now" : "Today"}</span></div>
        <div style="flex:1;min-width:0"><h3>${esc(x.title)}</h3><div class="mmeta">${x.status === "running" ? "The mock has started" : "Starts at <b>" + time(x.starts_at) + "</b>"}${x.room ? " · " + esc(x.room) : ""}</div></div>
        <span class="btn" style="align-self:center">Enter the exam room →</span></div></a>`).join("")}
      ${M.filter((x) => !TODAY.some((t) => t.id === x.id)).length ? M.filter((x) => !TODAY.some((t) => t.id === x.id)).map(card).join("") : TODAY.length ? "" : `<div class="mcard"><p class="msg" style="margin:0">No mocks are scheduled yet. Your teacher will add them here.</p></div>`}
      <p style="margin-top:22px"><a href="./">← Back to the homepage</a></p></main>`;
  }

  app.addEventListener("click", async (e) => {
    const t = e.target;
    const o = t.closest("[data-open]"); if (o) { openForm = o.dataset.open; draw(); const i = $("#fn-" + openForm); if (i) i.focus(); return; }
    if (t.closest("[data-close]")) { openForm = null; draw(); return; }
    const bk = t.closest("[data-book]");
    if (bk) {
      const id = bk.dataset.book, name = $("#fn-" + id).value.trim().replace(/\s+/g, " "), msg = $("#bm-" + id);
      if (name.length < 2) { msg.className = "msg err"; msg.textContent = "Please write your full name."; return; }
      bk.disabled = true; msg.className = "msg"; msg.textContent = "Booking…";
      const { error } = await RGN.sb.from("mock_bookings").insert({ mock_id: id, student_id: who.user.id, full_name: name });
      if (error) { bk.disabled = false; msg.className = "msg err"; msg.textContent = /duplicate/i.test(error.message) ? "You have already booked this mock." : /row-level|policy/i.test(error.message) ? "Booking for this mock is closed." : "Could not book: " + error.message; return; }
      openForm = null; await load(); draw(); toast("Booked ✓ See you there!"); return;
    }
    const c = t.closest("[data-cancel]");
    if (c) {
      if (!confirm("Cancel your booking for this mock?")) return;
      c.disabled = true;
      const { error } = await RGN.sb.from("mock_bookings").delete().eq("id", c.dataset.cancel);
      if (error) { c.disabled = false; alert("Could not cancel: " + error.message); return; }
      await load(); draw(); toast("Booking cancelled");
    }
  });

  (async () => {
    if (!window.RGN) { app.innerHTML = `<div class="loading">Could not load the site. Check your internet connection and refresh.</div>`; return; }
    who = await RGN.requireLogin();
    if (who.role === "teacher") { app.innerHTML = header + `<main class="wrap"><div class="mcard" style="margin-top:24px"><b>This is the students’ sign-up page.</b><p class="msg">You manage mocks and see the bookings in the teacher area.</p><a class="btn" href="teacher.html?tab=mocks">Open Mocks in the teacher area</a></div></main>`; return; }
    try { await load(); } catch (e) { app.innerHTML = header + `<div class="loading">Could not load the mocks: ${esc(e.message)}</div>`; return; }
    draw();
  })();
})();

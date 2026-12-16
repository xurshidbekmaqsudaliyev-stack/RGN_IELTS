/* RGN_IELTS · teacher: mock exams (step 1: schedule, upload tests, bookings) */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const sb = RGN.sb;
  const BUCKET = "mocks", MAXB = 50 * 1048576;
  const SITE = location.origin + location.pathname.replace(/teacher\.html.*$/, "");
  let main, getCtx, C, M = [], CONTENT = {}, BOOK = {}, editing = null, openBookings = new Set(), picked = {};
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const two = (n) => String(n).padStart(2, "0");
  const safeName = (n) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-80);
  const when = (iso) => { const d = new Date(iso); return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) + ", " + two(d.getHours()) + ":" + two(d.getMinutes()); };
  const toast = (t) => { const d = document.createElement("div"); d.className = "dtoast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3000); };

  async function load() {
    const [m, c, b] = await Promise.all([
      sb.from("mocks").select("*").order("starts_at", { ascending: false }),
      sb.from("mock_content").select("*"),
      sb.from("mock_bookings").select("id, mock_id, full_name, created_at, student_id, students(username, display_name, groups(name))").order("created_at"),
    ]);
    if (m.error) throw m.error;
    M = m.data || []; CONTENT = {}; BOOK = {};
    (c.data || []).forEach((x) => (CONTENT[x.mock_id] = x));
    (b.data || []).forEach((x) => (BOOK[x.mock_id] = BOOK[x.mock_id] || []).push(x));
  }

  /* what the mock still needs before it can run */
  function readiness(id) {
    const c = CONTENT[id] || { files: {}, writing: {} }, f = c.files || {}, w = c.writing || {};
    const audioOk = !!(f.audio || (f.listening && f.listening.audio_inside));
    const items = [
      ["Listening", !!f.listening], ["Listening audio", audioOk], ["Reading", !!f.reading],
      ["Task 1 prompt", !!(w.t1 || "").trim()], ["Task 1 picture", !!f.t1img], ["Task 2 prompt", !!(w.t2 || "").trim()],
    ];
    return { items, ready: items.every((x) => x[1]) };
  }

  /* quick look inside an uploaded test file */
  async function inspectHtml(file) {
    const t = await file.text();
    const nums = new Set(); (t.match(/(?:id|name|data-q|data-for)=["']q?(\d{1,2})["']/gi) || []).forEach((m) => { const n = +m.replace(/\D/g, ""); if (n >= 1 && n <= 40) nums.add(n); });
    const embedded = /data:audio\//i.test(t), link = /<audio[\s>]|<source[^>]+\.(mp3|m4a|wav|ogg)|https?:[^"'\s]+\.(mp3|m4a|wav|ogg)/i.test(t);
    const arr = [...nums].sort((a, b) => a - b);
    return { questions: arr.length ? `${arr[0]}–${arr[arr.length - 1]} (${arr.length} found)` : "", audio_inside: embedded ? "embedded" : link ? "link" : false };
  }

  function formHtml(m) {
    const c = (m && CONTENT[m.id]) || { files: {}, writing: {} }, f = c.files || {}, w = c.writing || {};
    const d = m ? new Date(m.starts_at) : new Date(Date.now() + 7 * 864e5);
    const date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time = m ? `${two(d.getHours())}:${two(d.getMinutes())}` : "10:00";
    const cur = (k, extra) => f[k] ? `<div class="mk-cur">Current: <b>${esc(f[k].name)}</b> · ${HW.fmtSize(f[k].size || 0)}${extra || ""} · choose a new file to replace it</div>` : "";
    const fileRow = (k, label, accept, help) => `<div class="mk-file"><label>${label}</label>${cur(k, k === "listening" && f.listening ? (f.listening.audio_inside ? " · audio inside ✓" : " · no audio inside") : "")}
      <input type="file" data-mkfile="${k}" accept="${accept}"><div class="msg" id="mk-info-${k}">${help || ""}</div></div>`;
    return `<div class="gcard mk-form" id="mk-form"><h3>${m ? "Edit mock" : "Create a mock"}</h3>
      <div class="plan two"><div><label class="msg" style="font-weight:700">Title</label><input class="line" id="mk-title" value="${esc(m ? m.title : "")}" placeholder="e.g. IELTS Mock 1 · Computer-delivered"></div>
        <div><label class="msg" style="font-weight:700">Room</label><input class="line" id="mk-room" value="${esc(m ? m.room : "")}" placeholder="e.g. Computer room 2"></div></div>
      <div class="plan two" style="margin-top:8px"><div><label class="msg" style="font-weight:700">Date</label><input class="line" type="date" id="mk-date" value="${date}"></div>
        <div><label class="msg" style="font-weight:700">Start time</label><input class="line" type="time" id="mk-time" value="${time}"></div></div>
      <label class="msg" style="font-weight:700;display:block;margin:12px 0 6px">Notes for students (optional)</label>
      <textarea id="mk-notes" rows="2" placeholder="e.g. Come 15 minutes early. Bring your login details.">${esc(m ? m.notes : "")}</textarea>
      <div class="mk-sec"><h4>🎧 Listening</h4>
        ${fileRow("listening", "Listening test (HTML)", ".html,.htm", "")}
        ${fileRow("audio", "Audio file (only if the HTML has no audio inside)", ".mp3,.m4a,.wav,.ogg,.aac", "The audio plays once, with no pausing, through each student’s headphones.")}</div>
      <div class="mk-sec"><h4>📖 Reading</h4>${fileRow("reading", "Reading test (HTML)", ".html,.htm", "")}</div>
      <div class="mk-sec"><h4>✍️ Writing</h4>
        <label class="msg" style="font-weight:700;display:block;margin:4px 0 6px">Task 1 prompt</label>
        <textarea id="mk-t1" rows="3" placeholder="e.g. The chart below shows … Summarise the information by selecting and reporting the main features, and make comparisons where relevant.">${esc(w.t1 || "")}</textarea>
        ${fileRow("t1img", "Task 1 picture (chart, graph, map or diagram)", ".png,.jpg,.jpeg,.gif,.webp", "")}
        <label class="msg" style="font-weight:700;display:block;margin:12px 0 6px">Task 2 prompt</label>
        <textarea id="mk-t2" rows="3" placeholder="e.g. Some people believe that … To what extent do you agree or disagree?">${esc(w.t2 || "")}</textarea>
        <p class="msg" style="margin:6px 0 0">Students get 60 minutes for both tasks together. “Write at least 150 / 250 words” is added for them.</p></div>
      <div class="actions"><button class="btn" id="mk-save">${m ? "Save changes" : "Create mock"}</button><button class="btn ghost" id="mk-cancel">Cancel</button><span class="msg" id="mk-msg"></span></div></div>`;
  }

  function cardHtml(m) {
    const r = readiness(m.id), bk = BOOK[m.id] || [], past = new Date(m.starts_at) < Date.now(), open = openBookings.has(m.id);
    const st = { scheduled: past ? "Date passed" : "Scheduled", running: "Running", finished: "Finished", released: "Results released" }[m.status] || m.status;
    return `<div class="gcard mk-card"><div class="row" style="align-items:flex-start">
        <div class="mk-date"><b>${new Date(m.starts_at).getDate()}</b><span>${new Date(m.starts_at).toLocaleDateString("en-GB", { month: "short" })}</span></div>
        <div style="flex:1;min-width:200px"><h3 style="font-size:18px;margin:0">${esc(m.title)}</h3>
          <div class="msg">${when(m.starts_at)}${m.room ? " · " + esc(m.room) : ""}</div>
          <div class="chips" style="margin:8px 0 0"><span class="chip">${st}</span><span class="chip ${bk.length ? "fill" : ""}">${bk.length} booked</span>
            ${r.ready ? `<span class="chip ok">✓ Ready</span>` : `<span class="chip warn">Missing: ${r.items.filter((x) => !x[1]).map((x) => x[0]).join(", ")}</span>`}</div></div>
        <div class="mk-btns"><button class="small-btn" data-mk-book="${m.id}">${open ? "Hide" : "Bookings"} (${bk.length})</button>
          <button class="small-btn" data-mk-remind="${m.id}">📋 Reminder</button>
          ${m.status === "scheduled" ? `<button class="small-btn" data-mk-edit="${m.id}">✎ Edit</button>` : ""}
          <button class="small-btn danger" data-mk-del="${m.id}">🗑 Delete</button></div></div>
      ${m.notes ? `<p class="msg" style="margin:10px 0 0;white-space:pre-wrap">${esc(m.notes)}</p>` : ""}
      ${open ? `<div class="mk-bk">${bk.length ? `<table class="stab"><tr><th>#</th><th>Full name</th><th>Student</th><th>Group</th><th>Booked</th><th></th></tr>${bk.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.full_name)}</b></td>
          <td>${esc(x.students ? x.students.username : "")}</td><td>${esc(x.students && x.students.groups ? x.students.groups.name : "")}</td><td>${HW.fmtDue(x.created_at)}</td>
          <td style="text-align:right"><button class="small-btn danger" data-mk-unbook="${x.id}">Remove</button></td></tr>`).join("")}</table>` : `<p class="msg">Nobody has booked yet. Copy the reminder and send it to your Telegram group.</p>`}</div>` : ""}</div>`;
  }

  function draw() {
    C = getCtx();
    const now = Date.now();
    const up = M.filter((m) => new Date(m.starts_at) >= now - 6 * 3600e3 || m.status === "running").sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
    const past = M.filter((m) => !up.includes(m));
    main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Mocks</h2><p>Schedule computer-based mock exams: Listening → Reading → Writing with no breaks. Students sign up from the ☰ menu.</p></section>
      ${C.tabsHtml()}<div id="mocks-root">
      ${editing ? formHtml(editing === "new" ? null : M.find((m) => m.id === editing)) : `<div class="row" style="margin:16px 0"><button class="btn" id="mk-new">＋ Create a mock</button><span class="msg">Sign-up page for students: <a href="mocks.html" target="_blank" rel="noopener">mocks.html</a></span></div>`}
      <div class="part">Upcoming</div>${up.length ? up.map(cardHtml).join("") : `<p class="msg">No upcoming mocks.</p>`}
      ${past.length ? `<div class="part">Past</div>${past.map(cardHtml).join("")}` : ""}</div>`;
    if (editing) $("#mk-form").scrollIntoView({ block: "start" });
  }

  async function save(btn) {
    const msg = $("#mk-msg"), err = (t) => { msg.className = "msg err"; msg.textContent = t; btn.disabled = false; };
    const title = $("#mk-title").value.trim(), d = $("#mk-date").value, tm = $("#mk-time").value || "10:00", at = new Date(`${d}T${tm}:00`);
    if (!title) return err("Give the mock a title.");
    if (!d || isNaN(at)) return err("Check the date and time.");
    for (const k in picked) if (picked[k] && picked[k].file.size > MAXB) return err(`${picked[k].file.name} is bigger than 50 MB.`);
    btn.disabled = true;
    const isNew = editing === "new", id = isNew ? crypto.randomUUID() : editing;
    const old = (CONTENT[id] && CONTENT[id].files) || {}, files = Object.assign({}, old), uploaded = [], replaced = [];
    try {
      for (const k of Object.keys(picked)) {
        const p = picked[k]; if (!p) continue;
        msg.className = "msg"; msg.textContent = `Uploading ${p.file.name}…`;
        const path = `${id}/${k}-${Date.now()}-${safeName(p.file.name)}`;
        const { error } = await sb.storage.from(BUCKET).upload(path, p.file, { contentType: p.file.type || (k === "listening" || k === "reading" ? "text/html" : "application/octet-stream"), upsert: false });
        if (error) throw new Error(`${p.file.name}: ${error.message}`);
        uploaded.push(path);
        if (old[k]) replaced.push(old[k].path);
        files[k] = Object.assign({ path, name: p.file.name, size: p.file.size }, p.info || {});
      }
      msg.textContent = "Saving…";
      const row = { title, starts_at: at.toISOString(), room: $("#mk-room").value.trim(), notes: $("#mk-notes").value.trim() };
      const r1 = isNew ? await sb.from("mocks").insert(Object.assign({ id, status: "scheduled" }, row)) : await sb.from("mocks").update(row).eq("id", id);
      if (r1.error) throw new Error(r1.error.message);
      const content = { mock_id: id, files, writing: { t1: $("#mk-t1").value.trim(), t2: $("#mk-t2").value.trim() }, updated_at: new Date().toISOString() };
      const r2 = await sb.from("mock_content").upsert(content);
      if (r2.error) throw new Error(r2.error.message);
    } catch (e) {
      if (uploaded.length) await sb.storage.from(BUCKET).remove(uploaded);
      return err("Not saved: " + e.message);
    }
    if (replaced.length) await sb.storage.from(BUCKET).remove(replaced);
    editing = null; picked = {};
    await load(); draw(); toast(isNew ? "Mock created ✓" : "Saved ✓");
  }

  async function remind(id) {
    const m = M.find((x) => x.id === id), bk = BOOK[id] || [];
    const txt = `📝 IELTS Mock: ${m.title}\n📅 ${when(m.starts_at)}${m.room ? `\n📍 ${m.room}` : ""}\n🎧 Listening → 📖 Reading → ✍️ Writing · about 2 h 35 min, no breaks\n` +
      (m.notes ? `\n${m.notes}\n` : "") + `\nBooked (${bk.length}): ${bk.length ? bk.map((x) => x.full_name).join(", ") : "nobody yet"}\n\nNot booked yet? Sign up here: ${SITE}mocks.html`;
    try { await navigator.clipboard.writeText(txt); toast("Copied. Paste it into your Telegram group."); }
    catch (e) { prompt("Copy this reminder:", txt); }
  }

  let bound = false;
  function bind() {
    if (bound) return; bound = true;
    main.addEventListener("change", async (e) => {
      const inp = e.target.closest("[data-mkfile]"); if (!inp || !$("#mocks-root")) return;
      const k = inp.dataset.mkfile, file = inp.files[0], info = $("#mk-info-" + k);
      if (!file) { delete picked[k]; return; }
      const p = { file, info: {} };
      let note = `Selected: <b>${esc(file.name)}</b> · ${HW.fmtSize(file.size)}`;
      if (file.size > MAXB) note += ` · <b style="color:var(--bad)">too big (max 50 MB)</b>`;
      if (k === "listening" || k === "reading") {
        const r = await inspectHtml(file);
        if (r.questions) note += ` · questions ${r.questions}`;
        if (k === "listening") { p.info.audio_inside = r.audio_inside; note += r.audio_inside ? (r.audio_inside === "embedded" ? " · ✓ audio inside the file" : " · audio link found inside (upload the MP3 too, to be safe)") : ` · <b style="color:var(--warn)">no audio inside: upload the audio file below</b>`; }
      }
      picked[k] = p; info.innerHTML = note;
    });
    main.addEventListener("click", async (e) => {
      if (!$("#mocks-root")) return;
      const t = e.target;
      if (t.id === "mk-new") { editing = "new"; picked = {}; draw(); return; }
      if (t.id === "mk-cancel") { editing = null; picked = {}; draw(); return; }
      if (t.id === "mk-save") { save(t); return; }
      const ed = t.closest("[data-mk-edit]"); if (ed) { editing = ed.dataset.mkEdit; picked = {}; draw(); return; }
      const bk = t.closest("[data-mk-book]"); if (bk) { const id = bk.dataset.mkBook; openBookings.has(id) ? openBookings.delete(id) : openBookings.add(id); draw(); return; }
      const rm = t.closest("[data-mk-remind]"); if (rm) { remind(rm.dataset.mkRemind); return; }
      const ub = t.closest("[data-mk-unbook]");
      if (ub) {
        if (!confirm("Remove this student from the mock?")) return;
        const { error } = await sb.from("mock_bookings").delete().eq("id", ub.dataset.mkUnbook);
        if (error) { alert(error.message); return; }
        await load(); draw(); return;
      }
      const del = t.closest("[data-mk-del]");
      if (del) {
        const m = M.find((x) => x.id === del.dataset.mkDel), n = (BOOK[m.id] || []).length;
        if (!confirm(`Delete “${m.title}” for good?\n\nIts test files${n ? ` and ${n} booking${n > 1 ? "s" : ""}` : ""} will be deleted. This cannot be undone.`)) return;
        const files = Object.values((CONTENT[m.id] && CONTENT[m.id].files) || {}).map((f) => f.path);
        const { error } = await sb.from("mocks").delete().eq("id", m.id);
        if (error) { alert(error.message); return; }
        if (files.length) await sb.storage.from(BUCKET).remove(files);
        await load(); draw(); toast("Deleted"); return;
      }
    });
  }

  window.MocksAdmin = {
    render: async (m, g) => {
      main = m; getCtx = g; C = g(); bind();
      main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Mocks</h2></section>${C.tabsHtml()}<div class="loading" id="mocks-root">Loading…</div>`;
      try { await load(); } catch (e) { $("#mocks-root").textContent = "Could not load mocks: " + e.message; return; }
      draw();
    },
  };
})();

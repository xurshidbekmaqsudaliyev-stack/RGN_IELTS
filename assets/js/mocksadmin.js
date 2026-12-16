/* RGN_IELTS · teacher: mock exams — schedule, upload tests (answers read out and hidden), bookings, live view */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const sb = RGN.sb;
  const BUCKET = "mocks", MAXB = 50 * 1048576;
  const SITE = location.origin + location.pathname.replace(/teacher\.html.*$/, "");
  let main, getCtx, C, M = [], CONTENT = {}, BOOK = {}, KEYS = {}, editing = null, openBookings = new Set(), picked = {}, live = null, liveTimer = null;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const two = (n) => String(n).padStart(2, "0");
  const safeName = (n) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-80);
  const extOf = (name, mime) => ((name || "").match(/\.(\w{2,4})(?:\?|$)/) || [])[1] || ((mime || "").split("/")[1] || "bin").replace("mpeg", "mp3");
  const when = (iso) => { const d = new Date(iso); return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) + ", " + two(d.getHours()) + ":" + two(d.getMinutes()); };
  const mmss = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return (h ? h + ":" + two(m) : m) + ":" + two(s % 60); };
  const toast = (t) => { const d = document.createElement("div"); d.className = "dtoast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3000); };

  async function load() {
    const [m, c, b, k] = await Promise.all([
      sb.from("mocks").select("*").order("starts_at", { ascending: false }),
      sb.from("mock_content").select("*"),
      sb.from("mock_bookings").select("id, mock_id, full_name, created_at, student_id, students(username, display_name, groups(name))").order("created_at"),
      sb.from("mock_keys").select("mock_id, section, item, accept"),
    ]);
    if (m.error) throw m.error;
    M = m.data || []; CONTENT = {}; BOOK = {}; KEYS = {};
    (c.data || []).forEach((x) => (CONTENT[x.mock_id] = x));
    (b.data || []).forEach((x) => (BOOK[x.mock_id] = BOOK[x.mock_id] || []).push(x));
    (k.data || []).forEach((x) => { const o = (KEYS[x.mock_id] = KEYS[x.mock_id] || { listening: {}, reading: {} }); o[x.section][x.item] = x.accept; });
  }

  /* what the mock still needs before it can run */
  function readiness(id) {
    const c = CONTENT[id] || { files: {}, writing: {} }, f = c.files || {}, w = c.writing || {}, k = KEYS[id] || { listening: {}, reading: {} };
    const items = [
      ["Listening", !!(f.listening && f.listening.serve)], ["Listening audio", !!(f.audio && (f.audio.tracks || []).length)],
      ["Listening answers", Object.keys(k.listening).length > 0], ["Reading", !!(f.reading && f.reading.serve)],
      ["Reading answers", Object.keys(k.reading).length > 0],
      ["Task 1 prompt", !!(w.t1 || "").trim()], ["Task 1 picture", !!(f.t1img && f.t1img.serve)], ["Task 2 prompt", !!(w.t2 || "").trim()],
    ];
    return { items, ready: items.every((x) => x[1]) };
  }

  /* ---------- create / edit form ---------- */
  function keyBox(sec, id) {
    const cur = (KEYS[id] || {})[sec] || {}, n = Object.keys(cur).length;
    return `<div class="mk-key" id="mk-key-${sec}" ${n ? "" : "hidden"}>
      <label>Answer key <span class="msg">(one per line, “number: answer”; separate other accepted answers with |)</span></label>
      <textarea id="mk-keytext-${sec}" rows="6" spellcheck="false">${esc(MockTools.keyToText(cur))}</textarea>
      <div class="msg" id="mk-keyinfo-${sec}">${n ? `${n} answers. Students are marked against this list.` : ""}</div></div>`;
  }
  function formHtml(m) {
    const id = m ? m.id : null, c = (m && CONTENT[m.id]) || { files: {}, writing: {} }, f = c.files || {}, w = c.writing || {};
    const d = m ? new Date(m.starts_at) : new Date(Date.now() + 7 * 864e5);
    const date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time = m ? `${two(d.getHours())}:${two(d.getMinutes())}` : "10:00";
    const cur = (k) => f[k] ? `<div class="mk-cur">Current: <b>${esc(f[k].name)}</b>${f[k].size ? " · " + HW.fmtSize(f[k].size) : ""} · choose a new file to replace it</div>` : "";
    const tracks = (f.audio && f.audio.tracks) || [];
    const audioCur = tracks.length ? `<div class="mk-cur">Current audio: <b>${tracks.length} track${tracks.length > 1 ? "s" : ""}</b>${f.audio.total ? " · " + mmss(f.audio.total) : ""}${f.audio.from ? " · " + esc(f.audio.from) : ""} · choose a file to replace it</div>` : "";
    const fileRow = (k, label, accept, help, extra) => `<div class="mk-file"><label>${label}</label>${extra != null ? extra : cur(k)}
      <input type="file" data-mkfile="${k}" accept="${accept}"><div class="msg" id="mk-info-${k}">${help || ""}</div></div>`;
    return `<div class="gcard mk-form" id="mk-form"><h3>${m ? "Edit mock" : "Create a mock"}</h3>
      <div class="plan two"><div><label class="msg" style="font-weight:700">Title</label><input class="line" id="mk-title" value="${esc(m ? m.title : "")}" placeholder="e.g. IELTS Mock 1 · Computer-delivered"></div>
        <div><label class="msg" style="font-weight:700">Room</label><input class="line" id="mk-room" value="${esc(m ? m.room : "")}" placeholder="e.g. Computer room 2"></div></div>
      <div class="plan two" style="margin-top:8px"><div><label class="msg" style="font-weight:700">Date</label><input class="line" type="date" id="mk-date" value="${date}"></div>
        <div><label class="msg" style="font-weight:700">Start time</label><input class="line" type="time" id="mk-time" value="${time}"></div></div>
      <label class="msg" style="font-weight:700;display:block;margin:12px 0 6px">Notes for students (optional)</label>
      <textarea id="mk-notes" rows="2" placeholder="e.g. Come 15 minutes early. Bring your login details.">${esc(m ? m.notes : "")}</textarea>
      <div class="mk-sec"><h4>🎧 Listening</h4>
        ${fileRow("listening", "Listening test (HTML)", ".html,.htm", "Its answers are read out and kept hidden; students get a copy without them.")}
        ${keyBox("listening", id)}
        ${fileRow("audio", "Audio file (only needed if the HTML has no audio inside)", ".mp3,.m4a,.wav,.ogg,.aac", "Plays once, with no pausing, through each student’s headphones.", audioCur)}</div>
      <div class="mk-sec"><h4>📖 Reading</h4>${fileRow("reading", "Reading test (HTML)", ".html,.htm", "Its answers are read out and kept hidden; students get a copy without them.")}${keyBox("reading", id)}</div>
      <div class="mk-sec"><h4>✍️ Writing</h4>
        <label class="msg" style="font-weight:700;display:block;margin:4px 0 6px">Task 1 prompt</label>
        <textarea id="mk-t1" rows="3" placeholder="e.g. The chart below shows … Summarise the information by selecting and reporting the main features, and make comparisons where relevant.">${esc(w.t1 || "")}</textarea>
        ${fileRow("t1img", "Task 1 picture (chart, graph, map or diagram)", ".png,.jpg,.jpeg,.gif,.webp", "")}
        <label class="msg" style="font-weight:700;display:block;margin:12px 0 6px">Task 2 prompt</label>
        <textarea id="mk-t2" rows="3" placeholder="e.g. Some people believe that … To what extent do you agree or disagree?">${esc(w.t2 || "")}</textarea>
        <p class="msg" style="margin:6px 0 0">Students get 60 minutes for both tasks together.</p></div>
      <div class="actions"><button class="btn" id="mk-save">${m ? "Save changes" : "Create mock"}</button><button class="btn ghost" id="mk-cancel">Cancel</button><span class="msg" id="mk-msg"></span></div></div>`;
  }

  /* read a chosen test file: answers, clean copy, audio */
  async function inspect(k, file) {
    const info = $("#mk-info-" + k), p = { file };
    let note = `Selected: <b>${esc(file.name)}</b> · ${HW.fmtSize(file.size)}`;
    if (file.size > MAXB) note += ` · <b style="color:var(--bad)">too big (max 50 MB)</b>`;
    if (k === "listening" || k === "reading") {
      info.innerHTML = note + " · reading the file…";
      const proc = await MockTools.processHtml(await file.text());
      p.proc = proc;
      const nk = Object.keys(proc.key).length, nq = proc.nums.length;
      const missing = proc.nums.filter((n) => !proc.key[n]), extra = Object.keys(proc.key).map(Number).filter((n) => !proc.nums.includes(n));
      note += ` · ${nq ? `answer boxes for questions ${proc.nums[0]}–${proc.nums[nq - 1]} (${nq})` : "<b style='color:var(--bad)'>no answer boxes found</b>"}`;
      note += nk ? ` · <b style="color:var(--ok)">✓ ${nk} answers found</b>` : ` · <b style="color:var(--bad)">no answer key found: type the answers in the box below</b>`;
      if (missing.length && nk) note += ` · <b style="color:var(--warn)">no answer for ${missing.join(", ")}</b>`;
      if (extra.length && nq) note += ` · <span style="color:var(--warn)">answers without a box: ${extra.join(", ")}</span>`;
      if (proc.leaks.length) note += ` · <b style="color:var(--warn)">some answers may still appear in the file’s text</b>`;
      if (k === "listening") {
        note += proc.embedded.length ? ` · ✓ ${proc.embedded.length} audio track${proc.embedded.length > 1 ? "s" : ""} inside the file` : proc.links.length ? ` · audio link inside (it will be copied when you save; if that fails, upload the MP3)` : ` · <b style="color:var(--warn)">no audio inside: upload the audio file below</b>`;
      }
      $("#mk-key-" + k).hidden = false;
      $("#mk-keytext-" + k).value = MockTools.keyToText(proc.key);
      $("#mk-keyinfo-" + k).textContent = nk ? `${nk} answers found in the file. Check them before the mock: students are marked against this list.` : "Type one answer per line, e.g. “1: RUDDICK” or “4: 31 July | July 31”.";
    }
    picked[k] = p; info.innerHTML = note;
  }

  async function up(path, body, type) {
    const { error } = await sb.storage.from(BUCKET).upload(path, body, { contentType: type || "application/octet-stream", upsert: true });
    if (error) throw new Error(`${path.split("/").pop()}: ${error.message}`);
    return path;
  }

  async function save(btn) {
    const msg = $("#mk-msg"), err = (t) => { msg.className = "msg err"; msg.textContent = t; btn.disabled = false; };
    const title = $("#mk-title").value.trim(), d = $("#mk-date").value, tm = $("#mk-time").value || "10:00", at = new Date(`${d}T${tm}:00`);
    if (!title) return err("Give the mock a title.");
    if (!d || isNaN(at)) return err("Check the date and time.");
    for (const k in picked) if (picked[k] && picked[k].file.size > MAXB) return err(`${picked[k].file.name} is bigger than 50 MB.`);
    const keys = {};
    for (const sec of ["listening", "reading"]) {
      const ta = $("#mk-keytext-" + sec);
      if (ta && !$("#mk-key-" + sec).hidden) {
        const r = MockTools.textToKey(ta.value);
        if (r.bad.length) return err(`${sec === "listening" ? "Listening" : "Reading"} answer key: line ${r.bad.join(", ")} should look like “12: answer”.`);
        keys[sec] = r.key;
      }
    }
    btn.disabled = true;
    const isNew = editing === "new", id = isNew ? crypto.randomUUID() : editing;
    const old = (CONTENT[id] && CONTENT[id].files) || {}, files = JSON.parse(JSON.stringify(old)), newPaths = [], gone = [];
    const ts = Date.now();
    let listeningSecs = null;
    try {
      for (const k of ["listening", "reading"]) {
        const p = picked[k]; if (!p) continue;
        msg.className = "msg"; msg.textContent = `Saving ${p.file.name}…`;
        const raw = await up(`${id}/raw/${k}-${ts}-${safeName(p.file.name)}`, p.file, "text/html"); newPaths.push(raw);
        await up(`${id}/serve/${k}.html`, new Blob([p.proc.clean], { type: "text/html" }), "text/html");
        if (old[k] && old[k].path && old[k].path !== raw) gone.push(old[k].path);
        files[k] = { path: raw, serve: `${id}/serve/${k}.html`, name: p.file.name, size: p.file.size, questions: p.proc.nums };
      }
      // listening audio: an uploaded file wins; otherwise audio inside the HTML; otherwise a link inside it
      let tracks = null, from = "";
      const lp = picked.listening && picked.listening.proc;
      if (picked.audio) {
        const f = picked.audio.file;
        msg.textContent = `Saving ${f.name}…`;
        const path = await up(`${id}/serve/audio-1.${extOf(f.name, f.type)}`, f, f.type || "audio/mpeg");
        tracks = [{ path, duration: await MockTools.duration(f) }]; from = f.name;
      } else if (lp && lp.embedded.length) {
        tracks = [];
        for (const [i, a] of lp.embedded.entries()) {
          msg.textContent = `Saving audio ${i + 1} of ${lp.embedded.length} from the HTML…`;
          const blob = MockTools.b64ToBlob(a.b64, a.mime), path = await up(`${id}/serve/audio-${i + 1}.${extOf("", a.mime)}`, blob, a.mime);
          tracks.push({ path, duration: await MockTools.duration(blob) });
        }
        from = "taken from the HTML";
      } else if (lp && lp.links.length) {
        tracks = [];
        for (const [i, u] of lp.links.entries()) {
          msg.textContent = `Copying audio ${i + 1} from its link…`;
          let blob;
          try { const r = await fetch(u); if (!r.ok) throw 0; blob = await r.blob(); } catch (e) { throw new Error("The audio link inside the HTML could not be copied. Download the audio and upload it as a file."); }
          const path = await up(`${id}/serve/audio-${i + 1}.${extOf(u, blob.type)}`, blob, blob.type || "audio/mpeg");
          tracks.push({ path, duration: await MockTools.duration(blob) });
        }
        from = "copied from the link in the HTML";
      }
      if (tracks) {
        tracks.forEach((t) => newPaths.push(t.path));
        ((old.audio && old.audio.tracks) || []).forEach((t) => { if (!tracks.some((n) => n.path === t.path)) gone.push(t.path); });
        const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
        files.audio = { tracks, total: total || null, from };
        if (total && tracks.every((t) => t.duration)) listeningSecs = Math.ceil(total) + 120;
      }
      if (picked.t1img) {
        const f = picked.t1img.file, path = await up(`${id}/serve/t1img.${extOf(f.name, f.type)}`, f, f.type || "image/png");
        if (old.t1img && old.t1img.serve && old.t1img.serve !== path) gone.push(old.t1img.serve);
        files.t1img = { serve: path, name: f.name, size: f.size };
      }
      msg.textContent = "Saving…";
      const row = { title, starts_at: at.toISOString(), room: $("#mk-room").value.trim(), notes: $("#mk-notes").value.trim() };
      if (listeningSecs) row.listening_secs = listeningSecs;
      const r1 = isNew ? await sb.from("mocks").insert(Object.assign({ id, status: "scheduled" }, row)) : await sb.from("mocks").update(row).eq("id", id);
      if (r1.error) throw new Error(r1.error.message);
      const r2 = await sb.from("mock_content").upsert({ mock_id: id, files, writing: { t1: $("#mk-t1").value.trim(), t2: $("#mk-t2").value.trim() }, updated_at: new Date().toISOString() });
      if (r2.error) throw new Error(r2.error.message);
      for (const sec of Object.keys(keys)) {
        const del = await sb.from("mock_keys").delete().eq("mock_id", id).eq("section", sec);
        if (del.error) throw new Error(del.error.message);
        const rows = Object.entries(keys[sec]).map(([item, accept]) => ({ mock_id: id, section: sec, item: +item, accept }));
        if (rows.length) { const ins = await sb.from("mock_keys").insert(rows); if (ins.error) throw new Error(ins.error.message); }
      }
    } catch (e) {
      if (isNew && newPaths.length) await sb.storage.from(BUCKET).remove(newPaths);
      return err("Not saved: " + e.message);
    }
    if (gone.length) await sb.storage.from(BUCKET).remove(gone);
    editing = null; picked = {};
    await load(); draw(); toast(isNew ? "Mock created ✓" : "Saved ✓");
  }

  /* ---------- list ---------- */
  function cardHtml(m) {
    const r = readiness(m.id), bk = BOOK[m.id] || [], past = new Date(m.starts_at) < Date.now(), open = openBookings.has(m.id);
    const st = { scheduled: past ? "Not started" : "Scheduled", running: "● Running", finished: "Finished", released: "Results released" }[m.status] || m.status;
    return `<div class="gcard mk-card"><div class="row" style="align-items:flex-start">
        <div class="mk-date"><b>${new Date(m.starts_at).getDate()}</b><span>${new Date(m.starts_at).toLocaleDateString("en-GB", { month: "short" })}</span></div>
        <div style="flex:1;min-width:200px"><h3 style="font-size:18px;margin:0">${esc(m.title)}</h3>
          <div class="msg">${when(m.starts_at)}${m.room ? " · " + esc(m.room) : ""} · Listening ${Math.round(m.listening_secs / 60)} min · Reading ${Math.round(m.reading_secs / 60)} · Writing ${Math.round(m.writing_secs / 60)}</div>
          <div class="chips" style="margin:8px 0 0"><span class="chip ${m.status === "running" ? "fill" : ""}">${st}</span><span class="chip">${bk.length} booked</span>
            ${r.ready ? `<span class="chip ok">✓ Ready</span>` : `<span class="chip warn">Missing: ${r.items.filter((x) => !x[1]).map((x) => x[0]).join(", ")}</span>`}</div></div>
        <div class="mk-btns">${m.status === "scheduled" || m.status === "running" || m.status === "finished" ? `<button class="small-btn pri" data-mk-live="${m.id}">${m.status === "finished" ? "Scores" : "▶ Live view"}</button>` : ""}
          <button class="small-btn" data-mk-book="${m.id}">${open ? "Hide" : "Bookings"} (${bk.length})</button>
          <button class="small-btn" data-mk-remind="${m.id}">📋 Reminder</button>
          ${m.status === "scheduled" ? `<button class="small-btn" data-mk-edit="${m.id}">✎ Edit</button>` : ""}
          <button class="small-btn danger" data-mk-del="${m.id}">🗑 Delete</button></div></div>
      ${m.notes ? `<p class="msg" style="margin:10px 0 0;white-space:pre-wrap">${esc(m.notes)}</p>` : ""}
      ${open ? `<div class="mk-bk">${bk.length ? `<table class="stab"><tr><th>#</th><th>Full name</th><th>Student</th><th>Group</th><th>Booked</th><th></th></tr>${bk.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.full_name)}</b></td>
          <td>${esc(x.students ? x.students.username : "")}</td><td>${esc(x.students && x.students.groups ? x.students.groups.name : "")}</td><td>${HW.fmtDue(x.created_at)}</td>
          <td style="text-align:right">${m.status === "scheduled" ? `<button class="small-btn danger" data-mk-unbook="${x.id}">Remove</button>` : ""}</td></tr>`).join("")}</table>` : `<p class="msg">Nobody has booked yet. Copy the reminder and send it to your Telegram group.</p>`}</div>` : ""}</div>`;
  }

  function draw() {
    C = getCtx();
    if (live) return drawLive();
    const now = Date.now();
    const upc = M.filter((m) => m.status === "running" || (m.status === "scheduled" && new Date(m.starts_at) >= now - 12 * 3600e3)).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
    const past = M.filter((m) => !upc.includes(m));
    main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Mocks</h2><p>Computer-based mock exams: Listening → Reading → Writing with no breaks. Students sign up from the ☰ menu.</p></section>
      ${C.tabsHtml()}<div id="mocks-root">
      ${editing ? formHtml(editing === "new" ? null : M.find((m) => m.id === editing)) : `<div class="row" style="margin:16px 0"><button class="btn" id="mk-new">＋ Create a mock</button><span class="msg">Sign-up page for students: <a href="mocks.html" target="_blank" rel="noopener">mocks.html</a></span></div>`}
      <div class="part">Upcoming</div>${upc.length ? upc.map(cardHtml).join("") : `<p class="msg">No upcoming mocks.</p>`}
      ${past.length ? `<div class="part">Past</div>${past.map(cardHtml).join("")}` : ""}</div>`;
    if (editing) $("#mk-form").scrollIntoView({ block: "start" });
  }

  /* ---------- live view ---------- */
  let LV = { attempts: [], scores: [], offset: 0 };
  function timeline(m, a) {
    if (!m.started_at || m.status === "scheduled") return { section: "waiting" };
    const ex = (a && a.extra) || {}, s = new Date(m.started_at).getTime() / 1000;
    const lend = s + m.listening_secs + (+ex.listening || 0), rend = lend + m.reading_secs + (+ex.reading || 0), wend = rend + m.writing_secs + (+ex.writing || 0);
    const now = (Date.now() + LV.offset) / 1000;
    const section = m.status === "finished" || m.status === "released" ? "done" : now < lend ? "listening" : now < rend ? "reading" : now < wend ? "writing" : "done";
    const end = { listening: lend, reading: rend, writing: wend }[section];
    return { section, left: end ? end - now : 0 };
  }
  async function pollLive() {
    const m = M.find((x) => x.id === live); if (!m) return;
    const [a, mm, t, b] = await Promise.all([
      sb.from("mock_attempts").select("*").eq("mock_id", live),
      sb.from("mocks").select("*").eq("id", live).maybeSingle(),
      sb.rpc("mock_server_now"),
      sb.from("mock_bookings").select("id, mock_id, full_name, created_at, student_id, students(username, display_name, groups(name))").eq("mock_id", live).order("created_at"),
    ]);
    if (b.data) BOOK[live] = b.data;
    if (mm.data) Object.assign(m, mm.data);
    if (t.data) LV.offset = new Date(t.data).getTime() - Date.now();
    LV.attempts = a.data || [];
    if (m.status !== "scheduled") {
      const s = await sb.rpc("mock_score", { p_mock: live });
      if (!s.error) LV.scores = s.data || [];
    }
    if (live && $("#mk-live")) drawLive();
  }
  function drawLive() {
    const m = M.find((x) => x.id === live), bk = BOOK[live] || [], g = timeline(m, null);
    const A = {}; LV.attempts.forEach((a) => (A[a.student_id] = a));
    const SC = {}; LV.scores.forEach((s) => ((SC[s.student_id] = SC[s.student_id] || {})[s.section] = s));
    const now = (Date.now() + LV.offset) / 1000;
    const label = { waiting: "Waiting to start", listening: "🎧 Listening", reading: "📖 Reading", writing: "✍️ Writing", done: "Finished" };
    const ready = bk.filter((b) => A[b.student_id] && A[b.student_id].ready_at).length, joined = bk.filter((b) => A[b.student_id]).length;
    const keyN = KEYS[live] || { listening: {}, reading: {} };
    const sc = (sid, sec) => {
      const a = A[sid], t = timeline(m, a), s = (SC[sid] || {})[sec];
      const over = t.section === "done" || (sec === "listening" && t.section !== "listening" && t.section !== "waiting") || (sec === "reading" && (t.section === "writing" || t.section === "done"));
      if (!s || !over) return "–";
      const b = MockTools.band(sec, s.raw, s.total); return `<b>${s.raw}/${s.total}</b> <span class="bandpill">${b != null ? b.toFixed(1) : "–"}</span>`;
    };
    const rows = bk.map((b) => {
      const a = A[b.student_id], t = timeline(m, a), online = a && a.last_seen && now - new Date(a.last_seen).getTime() / 1000 < 25;
      const nl = a ? Object.keys((a.answers || {}).listening || {}).length : 0, nr = a ? Object.keys((a.answers || {}).reading || {}).length : 0;
      const ex = a ? Object.values(a.extra || {}).reduce((s, v) => s + (+v || 0), 0) : 0;
      return `<tr><td><b>${esc(b.full_name)}</b><div class="msg">${esc(b.students ? b.students.username : "")}</div></td>
        <td>${!a ? `<span class="ldot"></span>Not joined` : `<span class="ldot ${online ? "on" : ""}"></span>${online ? "Online" : "Offline"}${a.ready_at && g.section === "waiting" ? " · ready ✓" : ""}`}</td>
        <td>${a ? label[t.section] + (t.left > 0 && t.section !== "waiting" ? ` · ${mmss(t.left)}` : "") : "–"}</td>
        <td>${nl}/${Object.keys(keyN.listening).length || "?"}</td><td>${nr}/${Object.keys(keyN.reading).length || "?"}</td>
        <td>${a && a.leaves ? `<b style="color:var(--bad)">${a.leaves}</b>` : "0"}</td>
        <td>${sc(b.student_id, "listening")}</td><td>${sc(b.student_id, "reading")}</td>
        <td style="text-align:right">${a && m.status === "running" && ["listening", "reading", "writing"].includes(t.section) ? `<button class="small-btn" data-mk-extra="${b.student_id}">+5 min</button>` : ""}${ex ? `<div class="msg">+${Math.round(ex / 60)} min given</div>` : ""}</td></tr>`;
    }).join("");
    const r = readiness(live);
    main.innerHTML = `<section class="shead"><div class="kick">Teacher area · Mocks · Live view</div><h2>${esc(m.title)}</h2><p>${when(m.starts_at)}${m.room ? " · " + esc(m.room) : ""}</p></section>
      ${C.tabsHtml()}<div id="mocks-root"><div id="mk-live">
      <div class="row" style="margin:14px 0"><button class="small-btn" id="mk-back">← All mocks</button><span style="flex:1"></span>
        ${m.status === "running" ? `<button class="small-btn danger" id="mk-finish">■ Finish the mock now</button>` : ""}</div>
      <div class="tiles">
        <div class="tile"><b style="font-size:22px">${label[g.section]}</b><span>${g.section !== "waiting" && g.section !== "done" ? "Time left: " + mmss(g.left) : m.status === "scheduled" ? "Press Start when everyone is ready" : "All sections are over"}</span></div>
        <div class="tile"><b>${joined}<small>/${bk.length}</small></b><span>Joined</span></div>
        <div class="tile"><b>${ready}<small>/${bk.length}</small></b><span>Ready (sound checked)</span></div>
        <div class="tile"><b ${LV.attempts.some((a) => a.leaves) ? 'style="color:var(--bad)"' : ""}>${LV.attempts.reduce((s, a) => s + (a.leaves || 0), 0)}</b><span>Times students left the exam screen</span></div></div>
      ${m.status === "scheduled" ? `<div class="gcard mk-start"><div><b>Students open the exam on their computer:</b> ☰ menu → 📝 Sign up for a mock → <i>Enter the exam room</i> (or <code>${esc(SITE)}exam.html</code>). When everyone is ready, press Start: all students begin Listening at the same moment.</div>
          ${r.ready ? "" : `<p class="msg err">This mock is not ready: missing ${r.items.filter((x) => !x[1]).map((x) => x[0]).join(", ")}.</p>`}
          <button class="btn mk-go" id="mk-start" ${r.ready ? "" : "disabled"}>▶ Start for everyone</button></div>` : ""}
      <div class="tablewrap"><table class="stab live"><tr><th>Student</th><th>Status</th><th>Section</th><th>Listening answered</th><th>Reading answered</th><th>Left screen</th><th>Listening</th><th>Reading</th><th></th></tr>${rows || `<tr><td colspan="9" class="msg">Nobody has booked this mock.</td></tr>`}</table></div>
      <p class="msg">Updates every few seconds. Scores appear when each section ends; students cannot see them until you release the results.</p></div></div>`;
  }
  function openLive(id) {
    live = id; LV = { attempts: [], scores: [], offset: 0 };
    clearInterval(liveTimer);
    drawLive(); pollLive();
    liveTimer = setInterval(() => { if (!$("#mk-live")) { clearInterval(liveTimer); live = null; return; } pollLive(); }, 4000);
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
      const k = inp.dataset.mkfile, file = inp.files[0];
      if (!file) { delete picked[k]; return; }
      try { await inspect(k, file); } catch (er) { $("#mk-info-" + k).innerHTML = `<b style="color:var(--bad)">Could not read this file: ${esc(er.message || er)}</b>`; }
    });
    main.addEventListener("click", async (e) => {
      if (!$("#mocks-root")) return;
      const t = e.target;
      if (t.id === "mk-new") { editing = "new"; picked = {}; draw(); return; }
      if (t.id === "mk-cancel") { editing = null; picked = {}; draw(); return; }
      if (t.id === "mk-save") { save(t); return; }
      if (t.id === "mk-back") { live = null; clearInterval(liveTimer); await load(); draw(); return; }
      if (t.id === "mk-start") {
        const m = M.find((x) => x.id === live), bk = BOOK[live] || [], rd = LV.attempts.filter((a) => a.ready_at).length;
        if (!confirm(`Start “${m.title}” for everyone now?\n\n${rd} of ${bk.length} booked students are ready. Listening begins immediately and cannot be paused.`)) return;
        t.disabled = true;
        const { error } = await sb.rpc("mock_start", { p_mock: live });
        if (error) { t.disabled = false; alert(error.message); return; }
        toast("Started ✓"); await pollLive(); return;
      }
      if (t.id === "mk-finish") {
        if (!confirm("Finish the mock now for everyone? Students will not be able to answer any more.")) return;
        const { error } = await sb.rpc("mock_finish", { p_mock: live });
        if (error) { alert(error.message); return; }
        await pollLive(); return;
      }
      const ex = t.closest("[data-mk-extra]");
      if (ex) {
        const m = M.find((x) => x.id === live), a = LV.attempts.find((x) => x.student_id === ex.dataset.mkExtra), tl = timeline(m, a);
        if (!a || !["listening", "reading", "writing"].includes(tl.section)) return;
        const extra = Object.assign({}, a.extra || {}); extra[tl.section] = (+extra[tl.section] || 0) + 300;
        ex.disabled = true;
        const { error } = await sb.from("mock_attempts").update({ extra }).eq("mock_id", live).eq("student_id", a.student_id);
        if (error) { ex.disabled = false; alert(error.message); return; }
        toast("+5 minutes given"); await pollLive(); return;
      }
      const lv = t.closest("[data-mk-live]"); if (lv) { openLive(lv.dataset.mkLive); return; }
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
        if (!confirm(`Delete “${m.title}” for good?\n\nIts test files${n ? `, ${n} booking${n > 1 ? "s" : ""}` : ""} and any answers will be deleted. This cannot be undone.`)) return;
        const f = (CONTENT[m.id] && CONTENT[m.id].files) || {};
        const files = [f.listening && f.listening.path, f.listening && f.listening.serve, f.reading && f.reading.path, f.reading && f.reading.serve, f.t1img && f.t1img.serve, f.t1img && f.t1img.path]
          .concat(((f.audio && f.audio.tracks) || []).map((x) => x.path), f.audio && f.audio.path).filter(Boolean);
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
      if (!live) clearInterval(liveTimer);
      main.innerHTML = `<section class="shead"><div class="kick">Teacher area</div><h2>Mocks</h2></section>${C.tabsHtml()}<div class="loading" id="mocks-root">Loading…</div>`;
      try { await load(); } catch (e) { $("#mocks-root").textContent = "Could not load mocks: " + e.message; return; }
      if (live) openLive(live); else draw();
    },
  };
})();

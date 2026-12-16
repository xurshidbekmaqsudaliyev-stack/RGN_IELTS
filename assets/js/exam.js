/* RGN_IELTS · student: the mock exam room (waiting room → Listening → Reading → Writing → done) */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const two = (n) => String(n).padStart(2, "0");
  const app = $("#app"), sb = () => RGN.sb;
  const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
  const LABEL = { listening: "🎧 Listening", reading: "📖 Reading", writing: "✍️ Writing" };

  let who, MOCK, S = null, offset = 0, section = null, shown = null, pollT = null, tickT = null, pingT = null, saveT = null;
  let answers = {}, dirty = false, lastSaved = null, leavesPending = 0, frameLoaded = false, total = 0, finalWait = null;
  let tracks = [], urls = {}, AUD = null, needTap = false, ending = false, volume = 1, audioOn = false, roomReady = null;
  try { volume = Math.min(1, Math.max(0, +(localStorage.getItem("rgn:mockvol") || 1))); } catch (e) {}

  const now = () => Date.now() + offset;                // server time, ms
  const ts = (iso) => (iso ? new Date(iso).getTime() : null);
  const mmss = (ms) => { let s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return (h ? h + ":" + two(m) : two(m)) + ":" + two(s % 60); };
  const endOf = (sec) => ts(S && S[sec + "_end"]);

  async function state() {
    const t0 = Date.now();
    const { data, error } = await sb().rpc("mock_state", { p_mock: MOCK });
    const t1 = Date.now();
    if (error) throw error;
    offset = new Date(data.now).getTime() - (t0 + t1) / 2;
    S = data;
    return data;
  }

  /* ---------- screens ---------- */
  function message(title, body) {
    stopAll(); document.body.classList.remove("exam");
    app.innerHTML = `<div class="xroom"><div class="xcard"><h1>${title}</h1>${body}</div></div>`;
  }

  function waitingRoom() {
    document.body.classList.remove("exam");
    const st = new Date(S.starts_at);
    app.innerHTML = `<div class="xroom"><div class="xcard"><div class="kick" style="margin-bottom:6px">Mock exam room</div>
      <h1>${esc(S.title)}</h1><p class="msg" style="margin:0">${st.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · ${two(st.getHours())}:${two(st.getMinutes())}${S.room ? " · " + esc(S.room) : ""} · <b style="color:var(--ink)">${esc(S.full_name)}</b></p>
      <div class="xflow"><span>🎧 Listening · ${Math.round(S.listening_secs / 60)} min</span><span>📖 Reading · ${Math.round(S.reading_secs / 60)} min</span><span>✍️ Writing · ${Math.round(S.writing_secs / 60)} min</span><span>No breaks</span></div></div>
      <div class="xcard"><h2>Before you start</h2>
      <ol class="xsteps"><li>Put on your headphones.</li><li>Press <b>Sound check</b>. You should hear a short tune. Use the volume on this computer if it is too quiet.</li>
        <li>Press <b>I’m ready</b>. The exam opens in full screen. Stay on this screen: leaving it is recorded.</li>
        <li>The Listening starts when your teacher presses Start. It plays <b>once</b> and cannot be paused.</li></ol>
      <div class="actions" style="margin-top:16px"><span class="xtone"><button class="btn ghost" id="x-tone">🔊 Sound check</button><span id="x-tone-msg" class="msg"></span></span></div>
      <div class="actions" style="margin-top:12px">${S.ready ? `<button class="btn xbig" id="x-ready">⛶ Back to full screen</button>` : `<button class="btn xbig" id="x-ready">✓ I’m ready</button>`}</div>
      ${S.ready ? `<div class="xwait"><span class="xpulse"></span>You are ready. Waiting for your teacher to start the mock…</div>` : ""}
      <p class="msg" style="margin-top:16px">Your answers are saved automatically. Results are released by your teacher after the mock.</p></div></div>`;
  }

  function tone() {
    try {
      const AC = new (window.AudioContext || window.webkitAudioContext)();
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + i * 0.22;
        o.frequency.value = f; o.type = "sine"; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25 * volume, t + 0.03); g.gain.linearRampToValueAtTime(0, t + 0.2);
        o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.22);
      });
      setTimeout(() => AC.close(), 1500);
      $("#x-tone-msg").innerHTML = `Did you hear it? If not, check the headphones are plugged in.`;
    } catch (e) { $("#x-tone-msg").textContent = "Sound is not available in this browser."; }
  }
  function unlockAudio() {
    if (!AUD) { AUD = new Audio(); AUD.preload = "auto"; }
    AUD.volume = volume;
    if (!AUD.src || AUD.src.startsWith("data:")) { AUD.src = SILENT; AUD.play().then(() => AUD.pause()).catch(() => {}); }
  }
  function fullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
  }

  function sectionScreen(sec) {
    document.body.classList.add("exam");
    app.innerHTML = `<div class="xbar"><span class="brand">RGN_IELTS</span><span class="who">${esc(S.full_name)}</span><span class="sec">${LABEL[sec]}</span><span class="sp"></span>
      ${sec === "listening" ? `<label class="vol" title="Volume">🔈<input type="range" id="x-vol" min="0" max="1" step="0.05" value="${volume}"></label>` : ""}
      <span class="saved" id="x-saved"></span><span class="left" id="x-left">--:--</span></div>
      ${sec === "writing" ? writingHtml() : `<iframe id="xframe" title="${sec}" sandbox="allow-scripts"></iframe>`}
      <div id="x-over"></div><div id="x-warn"></div>`;
    paint();
  }

  function doneScreen() {
    stopAudio(); document.body.classList.remove("exam");
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    app.innerHTML = `<div class="xroom"><div class="xcard" style="text-align:center"><div style="font-size:54px">🎉</div><h1>The mock is over</h1>
      <p>Well done, ${esc(S.full_name.split(" ")[0])}. Your answers have been saved and sent to your teacher.</p>
      <p class="msg">Your results will appear after your teacher releases them. You can close this page now.</p>
      <a class="btn" href="./">Back to the homepage</a></div></div>`;
  }

  /* ---------- the running exam ---------- */
  async function enter(sec) {
    section = sec; shown = sec; answers = (S.answers && typeof S.answers === "object") ? Object.assign({}, S.answers) : {};
    if (sec === "writing") answers = { t1: answers.t1 || "", t2: answers.t2 || "" }; dirty = false; frameLoaded = false; total = 0; lastSaved = null;
    sectionScreen(sec);
    if (sec === "writing") { loadPicture(); showTask(wTask); return; }
    const frame = $("#xframe");
    try {
      const html = await download(S.file, "text");
      if (shown !== sec) return;
      frame.srcdoc = MockTools.injectExam(html);
    } catch (e) {
      $("#x-over").innerHTML = `<div class="xover"><div class="xcard"><h2>The test did not load</h2><p class="msg">${esc(e.message || e)}</p><button class="btn" id="x-reload">Try again</button></div></div>`;
      return;
    }
    if (sec === "listening") startAudio();
  }

  async function download(path, as) {
    if (!path) throw new Error("This part of the mock has no file. Tell your teacher.");
    for (let i = 0; i < 3; i++) {
      const { data, error } = await sb().storage.from("mocks").download(path);
      if (!error && data) return as === "text" ? await data.text() : data;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
      if (i === 2) throw new Error(error ? error.message : "Download failed");
    }
  }

  /* audio: one continuous play from the moment the teacher pressed Start, kept in step with the server clock */
  async function startAudio() {
    tracks = (S.audio || []).map((t) => ({ path: t.path, duration: t.duration }));
    if (!tracks.length) return;
    unlockAudio();
    audioOn = true;
    AUD.onended = () => sync(true);
    AUD.onpause = () => { if (audioOn && section === "listening" && !AUD.ended) setTimeout(() => sync(), 300); };
    try {
      for (const t of tracks) if (!urls[t.path]) urls[t.path] = URL.createObjectURL(await download(t.path, "blob"));
    } catch (e) {
      $("#x-over").innerHTML = `<div class="xover"><div class="xcard"><h2>The audio did not load</h2><p class="msg">${esc(e.message || e)}</p><button class="btn" id="x-audio-retry">Try again</button></div></div>`;
      return;
    }
    sync();
  }
  function where() {
    const pos = (now() - ts(S.started_at)) / 1000;
    let acc = 0;
    for (let i = 0; i < tracks.length; i++) {
      const d = tracks[i].duration;
      if (d == null) return { i, at: Math.max(0, pos - acc) };     // unknown length: assume it is this one
      if (pos < acc + d) return { i, at: Math.max(0, pos - acc) };
      acc += d;
    }
    return null;                                                    // audio is over: time to check answers
  }
  function sync(force) {
    if (!audioOn || section !== "listening" || !AUD || !tracks.length || S.status !== "running") return;
    const w = where();
    if (!w) { stopAudio(); return; }
    const url = urls[tracks[w.i].path]; if (!url) return;
    if (AUD.src !== url) { AUD.src = url; AUD.currentTime = w.at; }
    else if (force || Math.abs(AUD.currentTime - w.at) > 1.5) AUD.currentTime = w.at;
    AUD.volume = volume;
    if (AUD.paused) {
      if (needTap && !force) return;               // waiting for the student's tap: playing needs a click
      AUD.play().then(() => { if (needTap) { needTap = false; $("#x-over").innerHTML = ""; } }).catch(() => {
        if (needTap) return;
        needTap = true;
        $("#x-over").innerHTML = `<div class="xover"><div class="xcard"><div style="font-size:46px">🎧</div><h2>Press to hear the recording</h2><p class="msg">The recording is already playing for everyone. It will continue from the right place.</p><button class="btn xbig" id="x-tap">▶ Continue listening</button></div></div>`;
      });
    }
  }
  window.__exam = () => ({ section, needTap, audioOn, paused: AUD ? AUD.paused : null, t: AUD ? AUD.currentTime : null, src: AUD ? String(AUD.src).slice(0, 30) : null, err: AUD && AUD.error ? AUD.error.code : null });
  function stopAudio() { audioOn = false; if (AUD) { try { AUD.pause(); } catch (e) {} } if (needTap) { needTap = false; const o = $("#x-over"); if (o) o.innerHTML = ""; } }

  /* ---------- writing: two tasks, one shared timer, no submit button ---------- */
  let wTask = 1, picUrl = null;
  const words = (t) => (String(t || "").match(/[A-Za-z0-9\u00C0-\u024F]+(?:['’-][A-Za-z0-9\u00C0-\u024F]+)*/g) || []).length;
  const para = (t) => esc(t || "").split(/\n{2,}/).map((x) => `<p>${x.replace(/\n/g, "<br>")}</p>`).join("");
  function writingHtml() {
    const P = S.prompts || {};
    const pane = (n) => `<div class="wtask" id="wt${n}" hidden>
        <div class="wq"><div class="wh">Writing Task ${n}</div><p class="wmeta">You should spend about ${n === 1 ? 20 : 40} minutes on this task.</p>
          <div class="wprompt">${para(P["t" + n]) || "<p><i>Your teacher will give you this task.</i></p>"}</div>
          ${n === 1 ? `<div class="wpic" id="wpic"></div>` : ""}
          <p class="wmeta"><b>Write at least ${n === 1 ? 150 : 250} words.</b></p></div>
        <div class="wa"><textarea id="wtext${n}" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder="Type your answer to Task ${n} here.">${esc(answers["t" + n] || "")}</textarea>
          <div class="wcount"><span id="wc${n}">${words(answers["t" + n])}</span> words</div></div></div>`;
    return `<div class="xmid wmid">${pane(1)}${pane(2)}</div>
      <div class="wtabs"><button data-wtask="1" id="wtab1">Task 1 <small id="wtc1">${words(answers.t1)} words</small></button><button data-wtask="2" id="wtab2">Task 2 <small id="wtc2">${words(answers.t2)} words</small></button>
        <span class="wnote">No submit button: your writing is saved as you type and sent automatically when the time is up.</span></div>`;
  }
  function showTask(n) {
    wTask = n;
    [1, 2].forEach((k) => { const p = $("#wt" + k); if (p) p.hidden = k !== n; const b = $("#wtab" + k); if (b) b.classList.toggle("on", k === n); });
    const ta = $("#wtext" + n); if (ta) ta.focus();
  }
  async function loadPicture() {
    const box = $("#wpic"); if (!box || !S.file) return;
    try { if (!picUrl) picUrl = URL.createObjectURL(await download(S.file, "blob")); box.innerHTML = `<img src="${picUrl}" alt="Task 1 picture">`; }
    catch (e) { box.innerHTML = `<p class="msg">The picture did not load. Tell your teacher.</p>`; }
  }
  function readWriting() {
    if (section !== "writing") return;
    const t1 = $("#wtext1"), t2 = $("#wtext2"); if (!t1 || !t2) return;
    const a = { t1: t1.value, t2: t2.value };
    if (a.t1 !== answers.t1 || a.t2 !== answers.t2) { answers = a; dirty = true; }
  }

  /* answers: from the test inside the frame */
  window.addEventListener("message", (e) => {
    const f = $("#xframe"); if (!f || e.source !== f.contentWindow) return;
    const d = e.data || {};
    if (d.rgnMock === "loaded") { frameLoaded = true; total = d.total || 0; f.contentWindow.postMessage({ rgnMock: "fill", answers }, "*"); paint(); }
    if (d.rgnMock === "answers") {
      const a = d.answers || {};
      if (JSON.stringify(a) !== JSON.stringify(answers)) { answers = a; dirty = true; }
      if (d.total) total = d.total;
      if (d.final && finalWait) { finalWait(); finalWait = null; }
      paint();
    }
  });
  async function save(force) {
    if (!section || (!dirty && !force)) return;
    const snap = answers, sec = section;
    dirty = false;
    const { error } = await sb().rpc("mock_save", { p_mock: MOCK, p_section: sec, p_answers: snap });
    if (error) { dirty = true; const el = $("#x-saved"); if (el) el.textContent = "⚠ not saved yet · retrying"; return false; }
    lastSaved = new Date(); paint(); return true;
  }
  function collectFinal() {
    return new Promise((res) => {
      const f = $("#xframe");
      if (!f || !frameLoaded) return res();
      finalWait = res; f.contentWindow.postMessage({ rgnMock: "collect" }, "*");
      setTimeout(() => { if (finalWait) { finalWait = null; res(); } }, 1500);
    });
  }

  function paint() {
    const left = $("#x-left");
    if (left && section) {
      const ms = endOf(section) - now();
      left.textContent = mmss(ms) + " left";
      left.classList.toggle("low", ms < 5 * 60e3);
    }
    const sv = $("#x-saved");
    if (sv && section) {
      const n = Object.keys(answers).length, at = lastSaved ? ` · saved ${two(lastSaved.getHours())}:${two(lastSaved.getMinutes())}:${two(lastSaved.getSeconds())}` : "";
      sv.textContent = section === "writing" ? `Task 1: ${words(answers.t1)} words · Task 2: ${words(answers.t2)} words${at}` : `${n}${total ? "/" + total : ""} answered${at}`;
    }
    const warn = $("#x-warn");
    if (warn) warn.innerHTML = section && !document.fullscreenElement && document.fullscreenEnabled ? `<div class="xwarn">You left full screen. Please go back. <button id="x-fs">⛶ Full screen</button></div>` : "";
  }

  async function tick() {
    if (!S || !section || ending) return;
    paint();
    if (now() >= endOf(section)) await nextSection();
  }
  async function nextSection() {
    if (ending) return; ending = true;
    const was = section;
    try {
      if (was === "listening" || was === "reading") await collectFinal();
      if (was === "writing") readWriting();
      await save(true);
      if (was === "listening") stopAudio();
      for (let i = 0; i < 10; i++) {
        try { await state(); } catch (e) { await new Promise((r) => setTimeout(r, 1500)); continue; }
        if (S.section !== was) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
    } finally { ending = false; }
    route();
  }

  function route() {
    if (!S) return;
    const sec = S.section;
    if (sec === "waiting") { section = null; if (shown !== "waiting" || roomReady !== S.ready) { shown = "waiting"; roomReady = S.ready; waitingRoom(); } return; }
    if (sec === "done") { section = null; shown = "done"; doneScreen(); stopAll(); return; }
    if (shown !== sec) enter(sec);
    else paint();
  }

  async function poll() {
    if (ending) return;
    const prev = section;
    try { await state(); } catch (e) { return; }
    if (ending) return;
    if (prev && S.section !== prev) {
      ending = true;
      try { if (prev === "writing") readWriting(); else await collectFinal(); await save(true); if (prev === "listening") stopAudio(); } finally { ending = false; }
    }
    route();
    if (section === "listening") sync();
  }
  async function ping() {
    const n = leavesPending; leavesPending = 0;
    const { error } = await sb().rpc("mock_ping", { p_mock: MOCK, p_left: n });
    if (error) leavesPending += n;
  }
  function stopAll() { clearInterval(pollT); clearInterval(tickT); clearInterval(pingT); clearInterval(saveT); stopAudio(); }

  function left() { if (section) { leavesPending++; } }
  document.addEventListener("visibilitychange", () => { if (document.hidden) left(); else if (section === "listening") sync(); });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) left(); paint(); });
  window.addEventListener("beforeunload", (e) => { if (section) { if (section === "writing") readWriting(); save(true); e.preventDefault(); e.returnValue = ""; } });

  app.addEventListener("input", (e) => {
    if (e.target.id === "wtext1" || e.target.id === "wtext2") {
      readWriting(); const n = e.target.id.slice(-1), w = words(e.target.value);
      $("#wc" + n).textContent = w; $("#wtc" + n).textContent = w + " words"; paint(); return;
    }
    if (e.target.id === "x-vol") { volume = +e.target.value; if (AUD) AUD.volume = volume; try { localStorage.setItem("rgn:mockvol", volume); } catch (er) {} }
  });
  app.addEventListener("click", async (e) => {
    const t = e.target;
    if (t.id === "x-tone") { tone(); return; }
    const wt = t.closest("[data-wtask]"); if (wt) { showTask(+wt.dataset.wtask); return; }
    if (t.id === "x-ready") {
      unlockAudio(); fullscreen();
      if (!S.ready) { t.disabled = true; const { error } = await sb().rpc("mock_ready", { p_mock: MOCK }); if (error) { t.disabled = false; alert(error.message); return; } S.ready = true; }
      roomReady = S.ready; waitingRoom(); return;
    }
    if (t.id === "x-tap") { unlockAudio(); sync(true); fullscreen(); return; }   // play first: full screen uses up the click
    if (t.id === "x-fs") { fullscreen(); return; }
    if (t.id === "x-reload") { $("#x-over").innerHTML = ""; shown = null; route(); return; }
    if (t.id === "x-audio-retry") { $("#x-over").innerHTML = ""; startAudio(); return; }
  });

  async function pickMock() {
    const p = new URLSearchParams(location.search).get("m");
    if (p) return p;
    const { data } = await sb().from("mock_bookings").select("mock_id, mocks(starts_at, status)").eq("student_id", who.user.id);
    const soon = (data || []).filter((x) => x.mocks && (x.mocks.status === "running" || (x.mocks.status === "scheduled" && Math.abs(new Date(x.mocks.starts_at) - Date.now()) < 12 * 3600e3)))
      .sort((a, b) => (a.mocks.status === "running" ? -1 : 1) - (b.mocks.status === "running" ? -1 : 1) || new Date(a.mocks.starts_at) - new Date(b.mocks.starts_at));
    return soon[0] ? soon[0].mock_id : null;
  }

  (async () => {
    if (!window.RGN) { app.innerHTML = `<div class="loading">Could not load the site. Check your internet connection and refresh.</div>`; return; }
    who = await RGN.requireLogin();
    if (who.role === "teacher") { location.replace("teacher.html?tab=mocks"); return; }
    MOCK = await pickMock();
    if (!MOCK) return message("No mock today", `<p>You have no mock booked for today.</p><a class="btn" href="mocks.html">See mocks and sign up</a>`);
    try { await state(); }
    catch (e) { return message("You can’t enter this mock", `<p>${/booked/i.test(e.message) ? "You have not booked this mock." : esc(e.message)}</p><a class="btn" href="mocks.html">See mocks and sign up</a>`); }
    route();
    pollT = setInterval(poll, 3000);
    tickT = setInterval(tick, 250);
    pingT = setInterval(ping, 10000);
    saveT = setInterval(() => save(false), 5000);
  })();
})();

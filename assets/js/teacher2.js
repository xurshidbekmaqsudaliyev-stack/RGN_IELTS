/* RGN_IELTS · new teacher area (teacher2.html).
   Same data and the same database calls as the old teacher page (teacher.js, dash.js, reportsadmin.js),
   in a new layout: side menu on a laptop, bottom bar on a phone, Today / Homework / Students / Marking / Reports / Settings. */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const $$ = (s, e) => Array.from((e || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sb = RGN.sb;
  const SITE = location.origin + location.pathname.replace(/teacher2?\.html.*$/, "");
  const MAXB = 50 * 1048576;
  const view = $("#view");

  /* ---------- small helpers ---------- */
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("rgn:t2:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("rgn:t2:" + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem("rgn:t2:" + k); } catch (e) {} },
  };
  const ICON = {
    today: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    homework: "M9 4h6M8 3h8a2 2 0 0 1 2 2v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2zM9 11h6M9 15h4",
    students: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3",
    marking: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
    reports: "M5 21V4h11l-2 4 2 4H5",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
    board: "M3 4h18v12H3zM8 20h8M12 16v4",
    out: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
    plus: "M12 5v14M5 12h14",
    back: "M15 6l-6 6 6 6",
    chev: "M9 6l6 6-6 6",
    trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",
    old: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
    groups: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5",
  };
  const svg = (k, s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
  const two = (n) => String(n).padStart(2, "0");
  const fmt = (iso) => HW.fmtDue(iso);
  const dayKey = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  function dueText(iso) {
    const d = new Date(iso), now = new Date(), t = `${two(d.getHours())}:${two(d.getMinutes())}`;
    const days = Math.round((new Date(dayKey(d)) - new Date(dayKey(now))) / 864e5);
    if (d < now) return days === 0 ? `Was due today, ${t}` : days === -1 ? `Was due yesterday, ${t}` : `Was due ${fmt(iso)}`;
    if (days === 0) return `Due tonight, ${t}`.replace("tonight", +d.getHours() < 17 ? "today" : "tonight");
    if (days === 1) return `Due tomorrow, ${t}`;
    return `Due ${fmt(iso)}`;
  }
  function ago(iso) {
    if (!iso) return "never";
    const ms = Date.now() - new Date(iso).getTime(), m = Math.round(ms / 60000);
    if (m < 2) return "just now";
    if (m < 60) return `${m} min ago`;
    const d = new Date(iso), now = new Date();
    if (dayKey(d) === dayKey(now)) return `today, ${two(d.getHours())}:${two(d.getMinutes())}`;
    const days = Math.round((new Date(dayKey(now)) - new Date(dayKey(d))) / 864e5);
    if (days === 1) return "yesterday";
    if (days < 7) return `${days} days ago`;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  const initials = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0] || "").join("").toUpperCase();
  const AVC = ["#C35037", "#2E6F73", "#8A5A00", "#5B4B8A", "#1E7F4F", "#3C4352", "#B3261E", "#7D2E1F", "#1D5B8F", "#6B4E16"];
  const avColor = (id) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AVC[h % AVC.length]; };
  const firstWord = (n) => String(n || "").trim().split(/\s+/)[0];
  const first = (n) => String(n || "").trim(); // names are stored in different orders, so the full name is shown
  const pct = (v) => (v == null ? "–" : v + "%");
  const band = (m) => (m && m.overall != null ? Number(m.overall).toFixed(1) : "");
  const isLate = (w, a) => w && w.submitted_at && a && new Date(w.submitted_at) > new Date(a.due_at);
  function toast(t) { $$(".t2-toast").forEach((x) => x.remove()); const d = document.createElement("div"); d.className = "t2-toast"; d.setAttribute("role", "status"); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3200); }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try { const ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; }
  }

  /* ---------- settings kept on this device ---------- */
  const SET = Object.assign({ name: "Mr. Khurshid", time: "23:59", late: true, next: true, allBands: false, size: "normal" }, LS.get("settings", {}));
  const saveSet = () => LS.set("settings", SET);
  const applySize = () => document.documentElement.classList.toggle("t2-large", SET.size === "large");
  applySize();

  /* ---------- data ---------- */
  let groups = [], students = [], assignments = [], units = [], live = [], reports = [], D = null, gid = null, rankData = null, rankFor = null, cmpData = null;
  async function fetchAll(make) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await make().range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }
  async function loadBase() {
    const [g, s, a, idx] = await Promise.all([
      sb.from("groups").select("*").order("created_at"),
      sb.from("students").select("user_id, display_name, username, group_id, active, created_at").order("display_name"),
      sb.from("assignments").select("*").order("due_at", { ascending: false }),
      fetch(`data/units/index.json?v=${window.RGN_DV || ""}`).then((r) => r.json()),
    ]);
    if (g.error || s.error || a.error) throw new Error((g.error || s.error || a.error).message);
    groups = g.data; students = s.data; assignments = a.data; units = idx.units;
    live = idx.units.filter((u) => idx.live.includes(u.no));
    // older homework without its list of tasks gets one (the same fix the old page makes)
    for (const x of assignments.filter((x) => x.kind !== "extra" && (!x.reqs || !x.reqs.length))) {
      const reqs = HW.req(await HW.unitData(x.unit), x.sections).map((r) => r.key);
      await sb.from("assignments").update({ reqs }).eq("id", x.id); x.reqs = reqs;
    }
    const saved = LS.get("group", null), act = activeGroups();
    gid = groups.some((x) => x.id === gid) ? gid : groups.some((x) => x.id === saved) ? saved : act[0] ? act[0].id : groups[0] ? groups[0].id : null;
  }
  async function loadReports() {
    const { data, error } = await sb.from("reports").select("*").order("created_at", { ascending: false }).limit(300);
    if (!error) reports = data || [];
  }
  async function loadGroup() {
    const A = assignments.filter((a) => a.group_id === gid).sort((x, y) => new Date(y.due_at) - new Date(x.due_at));
    const S = students.filter((s) => s.group_id === gid && s.active);
    const ids = A.map((a) => a.id);
    const [att, wr] = ids.length ? await Promise.all([
      fetchAll(() => sb.from("attempts").select("id, student_id, assignment_id, ex, score, total, results, created_at").in("assignment_id", ids).order("id")),
      fetchAll(() => sb.from("writing").select("*").in("assignment_id", ids).order("id")),
    ]) : [[], []];
    const reqs = {};
    for (const a of A) reqs[a.id] = await HW.reqsOf(a);
    D = { A, S, att, wr, reqs };
  }
  async function loadRank() {
    if (rankFor === gid && rankData) return rankData;
    const { data, error } = await sb.rpc("class_rank", { p_group: gid });
    rankFor = gid; rankData = error ? [] : data || [];
    return rankData;
  }
  async function loadAll() { await loadBase(); await Promise.all([loadReports(), gid ? loadGroup() : Promise.resolve()]); rankData = null; cmpData = null; }

  /* ---------- groups: archive, schedule, settings ---------- */
  const activeGroups = () => groups.filter((g) => !g.archived_at);
  const GC = ["#C35037", "#2E6F73", "#8A5A00", "#5B4B8A", "#1D5B8F", "#1E7F4F", "#7D2E1F", "#3C4352"];
  const gColor = (id) => GC[Math.max(0, groups.findIndex((g) => g.id === id)) % GC.length];
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const gset = (g) => Object.assign({ late: SET.late !== false, time: SET.time || "23:59", rank: true }, (g && g.settings) || {});
  function nextLesson(g, from) {
    from = from || new Date();
    if (!g || !g.days || !g.days.length || !g.lesson_time) return null;
    const [h, m] = String(g.lesson_time).split(":").map(Number);
    for (let i = 0; i < 9; i++) {
      const d = new Date(from); d.setDate(d.getDate() + i); d.setHours(h, m || 0, 0, 0);
      if (g.days.includes(((d.getDay() + 6) % 7) + 1) && d > from) return d;
    }
    return null;
  }
  const lessonStr = (d) => `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${two(d.getHours())}:${two(d.getMinutes())}`;
  const schedStr = (g) => g && g.days && g.days.length ? `${g.days.slice().sort().map((n) => DAYS[n - 1]).join(", ")}${g.lesson_time ? " " + String(g.lesson_time).slice(0, 5) : ""}` : "";
  const groupOpts = (sel, withCount) => { const list = activeGroups(); const cur = groups.find((g) => g.id === sel && g.archived_at); return (cur ? [cur] : []).concat(list).map((x) => `<option value="${x.id}"${x.id === sel ? " selected" : ""}>${esc(x.name)}${x.archived_at ? " · archived" : ""}${withCount ? ` · ${students.filter((y) => y.group_id === x.id && y.active).length} students` : ""}</option>`).join(""); };

  /* one student's state for one homework (same rules as the old dashboard) */
  function cell(sid, a, X) {
    X = X || D;
    const reqs = X.reqs[a.id] || [];
    const mine = X.att.filter((x) => x.student_id === sid && x.assignment_id === a.id).sort((p, q) => (p.created_at < q.created_at ? -1 : 1));
    const ws = X.wr.filter((x) => x.student_id === sid && x.assignment_id === a.id);
    const done = new Set(); let last = null;
    mine.forEach((x) => { done.add(x.ex); if (!last || x.created_at > last) last = x.created_at; });
    ws.filter((w) => w.submitted_at).forEach((w) => { done.add("w:" + w.task); if (!last || w.submitted_at > last) last = w.submitted_at; });
    const items = reqs.map((r) => {
      if (r.key.startsWith("w:")) { const w = ws.find((x) => x.task === r.key.slice(2)); return { ...r, w, done: !!(w && w.submitted_at), at: w && w.submitted_at }; }
      const tries = mine.filter((x) => x.ex === r.key), f = tries.find((x) => x.total > 0);
      return { ...r, tries: tries.length, first: f, done: tries.length > 0, at: tries.length ? tries[0].created_at : null };
    });
    const sc = items.filter((i) => i.first).map((i) => i.first.score / i.first.total);
    const avg = sc.length ? Math.round((100 * sc.reduce((s, x) => s + x, 0)) / sc.length) : null;
    const anyAct = ws.map((w) => w.updated_at).concat(mine.map((x) => x.created_at)).sort().pop() || null;
    return { st: HW.status(a, reqs, done, last), items, avg, last, act: anyAct };
  }
  const title = (a) => HW.title(a, units);
  const finished = (c) => c.st.code === "done" || c.st.code === "late";
  function hwSummary(a) {
    const cs = D.S.map((s) => cell(s.user_id, a)), n = cs.filter(finished).length, av = cs.filter((c) => c.avg != null);
    return { n, total: D.S.length, avg: av.length ? Math.round(av.reduce((s, c) => s + c.avg, 0) / av.length) : null, cs };
  }
  function lastActive(sid) {
    const xs = D.att.filter((x) => x.student_id === sid).map((x) => x.created_at).concat(D.wr.filter((w) => w.student_id === sid).map((w) => w.updated_at || w.submitted_at));
    return xs.filter(Boolean).sort().pop() || null;
  }
  const toMark = () => (D ? D.wr.filter((w) => w.submitted_at && !w.marked_at).sort((x, y) => (x.submitted_at < y.submitted_at ? -1 : 1)) : []);
  const openReports = () => reports.filter((r) => r.status === "open");
  const studentName = (id) => (students.find((s) => s.user_id === id) || { display_name: "Removed student" }).display_name;

  /* ---------- frame: menu, bottom bar, routing ---------- */
  const PAGES = [["today", "Today"], ["homework", "Homework"], ["students", "Students"], ["groups", "Groups"], ["marking", "Marking"], ["reports", "Reports"]];
  let R = { page: "today", id: null, sub: null };
  function parse() {
    const h = location.hash.replace(/^#\/?/, "");
    const [page, id, sub] = h.split("/");
    R = { page: ["today", "homework", "past", "new", "students", "add", "groups", "marking", "marked", "reports", "settings"].includes(page) ? page : "today", id: id ? decodeURIComponent(id) : null, sub: sub || null };
  }
  const go = (h) => { if (location.hash === h) render(); else location.hash = h; };
  const navOf = (p) => ({ past: "homework", new: "homework", add: "students", marked: "marking" }[p] || p);
  function badges() {
    const m = toMark().length, r = openReports().length;
    return { marking: m, reports: r };
  }
  function frame() {
    const nav = navOf(R.page), b = badges(), g = groups.find((x) => x.id === gid);
    const link = (k, l) => `<a class="t2-nav${nav === k ? " on" : ""}" href="#${k}"${nav === k ? ' aria-current="page"' : ""}>${svg(k)}<span>${l}</span>${b[k] ? `<span class="t2-badge" aria-label="${b[k]} waiting">${b[k]}</span>` : ""}</a>`;
    $("#side").innerHTML = `<a class="t2-brand" href="#today"><span class="t2-logo">R</span><span><b>RGN_IELTS</b><small>Teacher area</small></span></a>
      <a class="t2-new" href="#new">${svg("plus", 16)}New homework</a>
      ${groups.length > 1 ? `<label class="t2-grp"><span class="t2-lab">Group</span><select data-group>${groupOpts(gid)}</select></label>` : ""}
      ${PAGES.map(([k, l]) => link(k, l)).join("")}
      <div class="t2-low">
        <a class="t2-nav${nav === "settings" ? " on" : ""}" href="#settings">${svg("settings")}<span>Settings</span></a>
        <details><summary class="t2-nav">${svg("board")}<span>Smartboard lesson</span></summary><div class="t2-lessons">${live.map((u) => `<a href="lesson.html?u=${u.no}" target="_blank" rel="noopener">Unit ${u.no} · ${esc(u.topic)} ↗</a>`).join("")}</div></details>
        <button class="t2-nav" data-logout style="border:0;background:none;width:100%;cursor:pointer">${svg("out")}<span>Log out</span></button>
      </div>`;
    const ttl = { today: "Today", homework: "Homework", past: "Homework", new: "New homework", students: "Students", add: "Add students", groups: "Groups", marking: "Marking", marked: "Marking", reports: "Reports", settings: "Settings" }[R.page];
    $("#top").innerHTML = `<div class="ttl"><small>${esc(g ? g.name : "RGN_IELTS")}</small><b>${ttl}</b></div>
      <a class="t2-ib" href="#settings" aria-label="Settings">${svg("settings")}</a><a class="t2-ib pri" href="#new" aria-label="New homework">${svg("plus")}</a>`;
    $("#tabbar").innerHTML = PAGES.map(([k, l]) => `<a href="#${k}" class="${nav === k ? "on" : ""}"${nav === k ? ' aria-current="page"' : ""}>${svg(k, 22)}${l}${b[k] ? `<span class="t2-badge">${b[k]}</span>` : ""}</a>`).join("");
    document.title = `${ttl} · Teacher area · RGN_IELTS`;
  }
  function render() {
    parse(); frame();
    if (!gid && !["settings", "add", "groups"].includes(R.page)) { view.innerHTML = noGroup(); return; }
    const f = { today: pToday, homework: pHomework, past: pHomework, new: pNew, students: pStudents, add: pAdd, groups: pGroups, marking: pMarking, marked: pMarking, reports: pReports, settings: pSettings }[R.page];
    f();
    if (!R.keepScroll) window.scrollTo(0, 0);
  }
  const noGroup = () => `<div class="t2-head"><div><h1>Welcome</h1></div></div><div class="t2-card t2-pad"><h2 class="t2-h">Create your first group</h2><p class="t2-muted">Then add your students and set homework.</p><a class="t2-btn pri" href="#add">Create a group and add students</a></div>`;
  const head = (h1, sub, acts, phHide) => `<div class="t2-head${phHide ? " ph-hide" : ""}"><div>${sub ? `<div class="sub">${sub}</div>` : ""}<h1>${h1}</h1></div>${acts ? `<div class="acts">${acts}</div>` : ""}</div>`;

  /* ---------- Today ---------- */
  function pToday() {
    const now = new Date(), hr = now.getHours(), hi = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
    const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const wk = Date.now() - 7 * 864e5, mk = toMark(), rp = openReports();
    let dn = 0, tot = 0; const sc = [];
    D.A.forEach((a) => D.S.forEach((s) => { const c = cell(s.user_id, a); if (new Date(a.due_at).getTime() >= wk) { dn += c.st.done; tot += c.st.total; } c.items.forEach((i) => i.first && sc.push(i.first.score / i.first.total)); }));
    const cur = D.A.filter((a) => new Date(a.due_at).getTime() >= Date.now()).sort((x, y) => new Date(x.due_at) - new Date(y.due_at));
    const todo = [];
    if (mk.length) todo.push({ ic: "ok", n: mk.length, t: `Mark ${mk.length} essay${mk.length === 1 ? "" : "s"}`, s: [...new Set(mk.map((w) => first(studentName(w.student_id))))].join(", "), b: `<a class="t2-btn" href="#marking">Start marking</a>` });
    if (rp.length) todo.push({ ic: "acc", n: rp.length, t: `Answer ${rp.length} report${rp.length === 1 ? "" : "s"}`, s: [...new Set(rp.map((r) => first(studentName(r.student_id))))].join(", "), b: `<a class="t2-btn" href="#reports">Open reports</a>` });
    cur.filter((a) => new Date(a.due_at).getTime() - Date.now() < 2 * 864e5).forEach((a) => {
      const left = D.S.filter((s) => !finished(cell(s.user_id, a)));
      if (left.length) todo.push({ ic: "warn", n: "!", t: `${title(a)}: ${dueText(a.due_at).toLowerCase()}`, s: `${left.length} still to finish: ${left.map((s) => first(s.display_name)).join(", ")}`, b: `<button class="t2-btn" data-remind="${a.id}">Copy reminder</button>` });
    });
    const overdue = D.S.filter((s) => D.A.some((a) => cell(s.user_id, a).st.code === "overdue"));
    if (overdue.length) todo.push({ ic: "bad", n: overdue.length, t: `${overdue.length} student${overdue.length === 1 ? " has" : "s have"} overdue homework`, s: overdue.map((s) => first(s.display_name)).join(", "), b: `<a class="t2-btn" href="#students">See students</a>` });
    const quiet = D.S.map((s) => ({ s, at: lastActive(s.user_id) })).filter((x) => !x.at || new Date(x.at).getTime() < wk).sort((x, y) => (x.at || "") < (y.at || "") ? -1 : 1);
    const grpSel = `<label class="t2-grpsel"><span>Group</span><select data-group aria-label="Group">${groupOpts(gid, true)}</select></label>`;
    const nl = nextLesson(groups.find((x) => x.id === gid));
    view.innerHTML = head(`${hi}${SET.name ? ", " + esc(SET.name) : ""}`, esc(date) + (nl ? ` · next lesson <b>${esc(lessonStr(nl))}</b>` : ""), grpSel, true) + `
      <div class="t2-tiles">
        <a class="t2-card t2-tile acc" href="#marking"><span>Essays to mark</span><b>${mk.length}</b><small>${mk.length ? "Oldest sent " + ago(mk[0].submitted_at) : "All marked"}</small></a>
        <a class="t2-card t2-tile acc" href="#reports"><span>Open reports</span><b>${rp.length}</b><small>${rp.length ? "Newest " + ago(rp[0].created_at) : "Nothing open"}</small></a>
        <a class="t2-card t2-tile" href="#homework"><span>Homework done</span><b>${tot ? Math.round((100 * dn) / tot) + "%" : "–"}</b><small>Due in the last 7 days or later</small></a>
        <a class="t2-card t2-tile sec" href="#students"><span>Average score</span><b>${sc.length ? Math.round((100 * sc.reduce((s, x) => s + x, 0)) / sc.length) + "%" : "–"}</b><small>First attempts</small></a>
      </div>
      <div class="t2-cols">
        <section class="wide" aria-label="Needs your attention">
          <h2 class="t2-h">Needs your attention</h2>
          ${todo.length ? todo.map((x) => `<div class="t2-card t2-todo"><span class="ic ${x.ic}">${x.n}</span><div class="tx"><b>${esc(x.t)}</b><span>${esc(x.s)}</span></div>${x.b}</div>`).join("") : `<div class="t2-card t2-empty">Nothing needs you right now.</div>`}
          <h2 class="t2-h" style="margin-top:12px">Homework</h2>
          ${cur.length ? cur.map(hwCard).join("") : `<div class="t2-card t2-empty">No current homework. <a class="t2-link" href="#new">Set some</a></div>`}
        </section>
        <aside class="narrow">
          <h2 class="t2-h">Class rank</h2>
          <div class="t2-card" id="rankbox" style="padding:6px 16px 10px"><div class="t2-loading" style="padding:20px">Loading…</div></div>
          <h2 class="t2-h" style="margin-top:8px">Not active this week</h2>
          <div class="t2-card" style="padding:6px 16px">${quiet.length ? quiet.map((x) => `<a href="#students/${x.s.user_id}" style="display:flex;justify-content:space-between;gap:8px;padding:10px 0;text-decoration:none;border-top:1px solid var(--line)"><b style="font-size:14px">${esc(x.s.display_name)}</b><span class="t2-muted">${x.at ? ago(x.at) : "never"}</span></a>`).join("").replace('border-top:1px solid var(--line)', "") : `<div class="t2-empty" style="padding:14px">Everyone has worked this week.</div>`}</div>
        </aside>
      </div>`;
    loadRank().then((r) => {
      const box = $("#rankbox"); if (!box || R.page !== "today") return;
      box.innerHTML = !r.length || !r[0].total ? `<div class="t2-empty" style="padding:14px">The rank starts when you set the first homework.</div>` :
        r.slice(0, 5).map((x, i) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;${i ? "border-top:1px solid var(--line)" : ""}"><span style="width:20px;font-weight:800;color:var(--muted);font-size:13px">${x.rank}</span><span style="flex:1;min-width:0;font-size:14px;font-weight:600">${esc(x.name)}</span><span style="font-size:13px;font-weight:700;color:var(--sec)">${x.points} pts</span></div>`).join("") +
        `<div class="t2-muted" style="padding:6px 0 4px">All time. A weekly rank comes in the next update.</div><a class="t2-link" href="#students">See all ${r.length} students →</a>`;
    });
  }
  function hwCard(a) {
    const s = hwSummary(a), soon = new Date(a.due_at).getTime() - Date.now() < 864e5;
    const p = s.total ? Math.round((100 * s.n) / s.total) : 0;
    return `<a class="t2-card t2-hw" href="#homework/${a.id}"><div class="top"><b>${esc(title(a))}</b><span class="due${soon ? " soon" : ""}">${esc(dueText(a.due_at))}</span></div>
      <div class="t2-bar"><i style="width:${p}%"></i></div><div class="bot"><span>${s.n} of ${s.total} students finished</span><span>${s.avg == null ? "" : "Average " + s.avg + "%"}</span></div></a>`;
  }

  /* ---------- Homework ---------- */
  function pHomework() {
    const now = Date.now(), past = R.page === "past";
    const cur = D.A.filter((a) => new Date(a.due_at).getTime() >= now).sort((x, y) => new Date(x.due_at) - new Date(y.due_at));
    const old = D.A.filter((a) => new Date(a.due_at).getTime() < now);
    const list = past ? old : cur, base = past ? "past" : "homework";
    const sel = (R.id && D.A.find((a) => a.id === R.id)) || null;
    const pick = sel || (window.innerWidth >= 900 ? list[0] : null);
    let lastM = "";
    const items = list.map((a) => {
      const s = hwSummary(a), m = new Date(a.due_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      const hd = past && m !== lastM ? `<div class="t2-month">${m}</div>` : ""; lastM = m;
      return `${hd}<a class="t2-item${pick && pick.id === a.id ? " on" : ""}" href="#${base}/${a.id}"><b>${esc(title(a))}</b><span>${esc(dueText(a.due_at))}</span>
        <div class="t2-bar" style="margin-top:6px"><i style="width:${s.total ? Math.round((100 * s.n) / s.total) : 0}%"></i></div><span>${s.n} of ${s.total} finished${s.avg == null ? "" : " · average " + s.avg + "%"}</span></a>`;
    }).join("");
    view.innerHTML = head("Homework", "", `<button class="t2-btn" data-export>Export to Excel</button><a class="t2-btn pri" href="#new">${svg("plus", 16)}New homework</a>`, !!sel) + `
      <div class="t2-split${sel ? " has-detail" : ""}">
        <section class="t2-list" aria-label="Homework list">
          <nav class="t2-seg" aria-label="Homework lists"><a href="#homework" class="${past ? "" : "on"}"${past ? "" : ' aria-current="page"'}>Current · ${cur.length}</a><a href="#past" class="${past ? "on" : ""}"${past ? ' aria-current="page"' : ""}>Past · ${old.length}</a></nav>
          ${items || `<div class="t2-card t2-empty">${past ? "No past homework yet." : `No current homework. <a class="t2-link" href="#new">Set some</a>`}</div>`}
          <button class="t2-btn" data-export style="margin-top:6px">Export everything to Excel</button>
        </section>
        <section class="t2-detail">${pick ? hwDetail(pick, base) : ""}</section>
      </div>`;
    missedFor = pick ? pick.id : null;
    if (pick && pick.kind !== "extra") missedInto(pick, $("#missed"));
    if (pick && pick.kind === "extra") extraScores(pick, $("#missed"));
  }
  function hwDetail(a, base) {
    const s = hwSummary(a), g = groups.find((x) => x.id === a.group_id), ex = a.kind === "extra";
    const wrN = D.wr.filter((w) => w.assignment_id === a.id && w.submitted_at && !w.marked_at).length;
    const chips = ex ? (a.files || []).map((f) => `<span class="t2-chip">${esc((HW.FILE[f.type] || HW.FILE.other).label)}: ${esc(HW.pretty(f))}</span>`).join("") : a.sections.map((x) => `<span class="t2-chip">${esc(HW.short[x] || x)}</span>`).join("");
    const rows = D.S.map((st, i) => ({ st, c: s.cs[i] })).sort((x, y) => (y.c.st.done / (y.c.st.total || 1)) - (x.c.st.done / (x.c.st.total || 1)) || (y.c.avg || 0) - (x.c.avg || 0));
    const chip = (c) => { const k = c.st.code; return `<span class="t2-chip ${k === "done" ? "ok" : k === "late" ? "warn" : k === "overdue" ? "bad" : k === "progress" ? "warn" : ""}">${esc(c.st.label.replace(" ✓", ""))}</span>`; };
    return `<a class="t2-back" href="#${base}">${svg("back", 18)}All homework</a>
      <div class="t2-card t2-pad" style="display:flex;flex-direction:column;gap:14px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:flex-start">
          <div><div class="t2-muted" style="font-weight:700;text-transform:uppercase;letter-spacing:.06em;font-size:12px;color:var(--t2-acc-ink)">${ex ? "Uploaded files" : "Unit homework"} · ${esc(g ? g.name : "")}</div>
            <h2 style="margin:4px 0 0;font-size:23px;font-weight:800">${esc(title(a))}</h2>
            <div class="t2-muted" style="font-size:14px;margin-top:4px">${esc(dueText(a.due_at))} · ${a.allow_late ? "late work accepted" : "no late work"}</div></div>
          <div style="display:flex;flex-wrap:wrap;gap:8px"><button class="t2-btn" data-remind="${a.id}">Copy Telegram reminder</button>${ex ? `<a class="t2-btn" href="extra.html?hw=${a.id}">Open · edit</a>` : ""}<button class="t2-btn danger" data-hwdel="${a.id}">Delete</button></div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">${chips}</div>
        ${ex && a.note ? `<div class="t2-prompt" style="white-space:pre-wrap">${esc(a.note)}</div>` : ""}
        <div class="t2-stats"><div class="t2-stat"><span>Finished</span><b>${s.n} / ${s.total}</b></div><div class="t2-stat"><span>Average score</span><b style="color:var(--sec)">${pct(s.avg)}</b></div>${ex ? "" : `<div class="t2-stat"><span>Essays to mark</span><b style="color:var(--t2-acc-ink)">${wrN}</b></div>`}</div>
      </div>
      <div class="t2-card t2-tablewrap">
        ${D.S.length ? `<table class="t2-table stack"><thead><tr><th>Student</th><th>Progress</th><th>Score</th><th>Status</th><th>Last worked</th></tr></thead><tbody>
        ${rows.map(({ st, c }) => `<tr class="click" data-cell="${st.user_id}|${a.id}" tabindex="0" aria-label="Details for ${esc(st.display_name)}"><td><b>${esc(st.display_name)}</b></td>
          <td><span class="t2-mini"><span class="t2-bar"><i style="width:${c.st.total ? Math.round((100 * c.st.done) / c.st.total) : 0}%"></i></span><span class="t2-muted">${c.st.done}/${c.st.total}</span></span></td>
          <td class="num">${pct(c.avg)}</td><td>${chip(c)}</td><td class="t2-muted">${c.last ? ago(c.last) : "–"}</td></tr>`).join("")}</tbody></table>` : `<div class="t2-empty">This group has no students yet.</div>`}
      </div>
      <div class="t2-card t2-pad" id="missed"><div class="t2-muted">Loading the most-missed questions…</div></div>`;
  }
  function cellModal(sid, aid) {
    const s = D.S.find((x) => x.user_id === sid), a = D.A.find((x) => x.id === aid), c = cell(sid, a);
    const row = (i) => {
      const at = i.at ? `${fmt(i.at)}${new Date(i.at) > new Date(a.due_at) ? ` <span class="t2-chip warn">Late</span>` : ""}` : "–";
      if (i.key.startsWith("w:")) {
        const w = i.w, b = w && w.marked_at ? `Band <b>${band(w.marks)}</b> <a class="t2-link" href="#marked/${w.id}" data-close>Open</a>` : w && w.submitted_at ? `<a class="t2-btn" href="#marking/${w.id}" data-close>Mark now</a>` : w ? "Draft, not sent" : "Not started";
        return `<tr><td>${esc(i.label)}${w && w.words ? ` <span class="t2-muted">· ${w.words} words</span>` : ""}</td><td>${b}</td><td>–</td><td>${at}</td></tr>`;
      }
      const f = i.first;
      return `<tr><td>${esc(i.label)}</td><td>${f ? `<b>${f.score}/${f.total}</b> <span class="t2-muted">${Math.round((100 * f.score) / f.total)}%</span>` : i.done ? "Done" : "–"}</td><td>${i.tries || "–"}</td><td>${at}</td></tr>`;
    };
    modal(`<h3>${esc(s.display_name)}</h3><p class="t2-muted" style="margin:0 0 12px">${esc(title(a))} · due ${fmt(a.due_at)} · <b>${esc(c.st.label)}</b></p>
      <div class="t2-tablewrap"><table class="t2-table"><thead><tr><th>Task</th><th>First score</th><th>Tries</th><th>Finished</th></tr></thead><tbody>${c.items.map(row).join("")}</tbody></table></div>
      <p style="margin:14px 0 0"><a class="t2-link" href="#students/${sid}" data-close>Open ${esc(first(s.display_name))}’s profile →</a></p>`);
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
      if (e && e.items) { const it = e.items.find((x) => String(x.n) === String(item)); if (it) return clean(it.p || (it.pre != null ? `${it.pre} ____ ${it.post || ""}` : "")); }
    }
    return "";
  }
  function firstsOf(a) {
    const firsts = {};
    D.att.filter((x) => x.assignment_id === a.id).sort((p, q) => (p.created_at < q.created_at ? -1 : 1)).forEach((x) => { const k = x.student_id + "|" + x.ex; if (!firsts[k] && x.total > 0) firsts[k] = x; });
    return Object.values(firsts);
  }
  let missedAll = false, missedFor = null, markFor = null;
  async function missedInto(a, box) {
    if (!box) return;
    const u = await HW.unitData(a.unit), F = firstsOf(a), agg = {};
    F.forEach((x) => Object.entries((x.results && x.results.items) || x.results || {}).forEach(([item, r]) => {
      if (!r || typeof r.ok !== "boolean") return;
      const k = x.ex + "|" + item, g = agg[k] || (agg[k] = { ex: x.ex, item, n: 0, miss: 0, who: [], show: r.show });
      g.n++; if (!r.ok) { g.miss++; g.who.push(first(studentName(x.student_id))); }
    }));
    const all = Object.values(agg).filter((g) => g.miss).sort((p, q) => q.miss / q.n - p.miss / p.n || q.miss - p.miss), list = missedAll ? all.slice(0, 30) : all.slice(0, 5);
    if (!$("#missed") || $("#missed") !== box) return;
    box.innerHTML = `<h3 class="t2-h">Most-missed questions</h3>` + (list.length ? `<p class="t2-muted" style="margin:-4px 0 10px">Wrong on the first try. Worth going over in the next lesson.</p>
      <div style="display:flex;flex-direction:column;gap:10px">${list.map((g) => `<div style="display:flex;gap:12px;align-items:flex-start;border-top:1px solid var(--line);padding-top:10px">
        <div style="flex:1;min-width:0"><b>${g.ex === "5" ? "Reading" : esc(g.ex)} · ${esc(g.item)}</b> <span class="t2-muted">${esc(promptOf(u, g.ex, g.item))}</span>
        <div class="t2-muted" style="margin-top:2px">Answer: <b style="color:var(--ink)">${esc(String(g.show == null ? "" : g.show))}</b> · ${g.who.map(esc).join(", ")}</div></div>
        <span class="t2-chip ${g.miss / g.n >= 0.5 ? "bad" : "warn"}">${g.miss} of ${g.n} wrong</span></div>`).join("")}</div>
      ${all.length > 5 ? `<button class="t2-link" data-missedall style="margin-top:12px">${missedAll ? "Show fewer" : `Show all ${Math.min(all.length, 30)}`}</button>` : ""}` : `<p class="t2-muted" style="margin:0">${F.length ? "No wrong answers on first attempts." : "No results yet for this homework."}</p>`);
  }
  function extraScores(a, box) {
    if (!box) return;
    const F = firstsOf(a);
    const rows = (a.files || []).filter((f) => f.type === "html").map((f) => {
      const xs = F.filter((x) => x.ex === f.key), ps = xs.map((x) => Math.round((100 * x.score) / x.total));
      return `<div style="border-top:1px solid var(--line);padding-top:10px"><b>${esc(HW.pretty(f))}</b> <span class="t2-muted">· ${xs.length} of ${D.S.length} done${ps.length ? " · average " + Math.round(ps.reduce((s, x) => s + x, 0) / ps.length) + "%" : ""}</span>
        <div class="t2-muted" style="margin-top:2px">${xs.map((x) => `${esc(first(studentName(x.student_id)))} ${x.score}/${x.total}`).join(" · ") || "No scores yet"}</div></div>`;
    }).join("");
    box.innerHTML = `<h3 class="t2-h">Test scores</h3>${rows ? `<div style="display:flex;flex-direction:column;gap:10px">${rows}</div>` : `<p class="t2-muted" style="margin:0">This homework has no interactive tests.</p>`}`;
  }
  /* Telegram reminder: same text as the old page */
  async function remind(aid) {
    const a = D.A.find((x) => x.id === aid), g = groups.find((x) => x.id === gid);
    const left = D.S.filter((s) => !finished(cell(s.user_id, a))).map((s) => firstWord(s.display_name));
    const subj = a.kind !== "extra" ? a.sections.map((x) => HW.short[x] || x).join(" · ") : (() => { const n = (a.files || []).filter((f) => f.req).map((f) => f.name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim()); return n.length > 3 ? `${n.length} tasks` : n.join(" · "); })();
    const pastDue = Date.now() > new Date(a.due_at).getTime();
    const txt = !left.length ? `✅ Everyone has finished ${title(a)}. Well done, ${g.name}! 👏` : `📌 Homework reminder\n${title(a)} (${subj})\n${pastDue ? "was due" : "is due"} ${fmt(a.due_at)}.\n\nStill to finish: ${left.join(", ")}.\n\nLog in: ${SITE}`;
    if (await copyText(txt)) toast("Copied. Paste it into your Telegram group.");
    else { modal(`<h3>Telegram reminder</h3><p class="t2-muted">Copy this text and paste it into your group:</p><textarea rows="8">${esc(txt)}</textarea>`); $(".t2-modal textarea").select(); }
  }
  async function delHw(id) {
    if (!confirm("Delete this homework? Students' results stay saved, but the homework disappears from their list.")) return;
    const a = assignments.find((x) => x.id === id);
    const { error } = await sb.from("assignments").delete().eq("id", id);
    if (error) { alert(RGN.friendly(error)); return; }
    if (a && a.files && a.files.length) await sb.storage.from("homework").remove(a.files.map((f) => f.path));
    await reloadQuiet(); toast("Homework deleted"); go(R.page === "past" ? "#past" : "#homework");
  }
  /* Excel export: same two sheets as the old page */
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, bad) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = ok; s.onerror = () => bad(new Error("Could not load the Excel library")); document.head.appendChild(s); });
  }
  async function exportXlsx(btn) {
    btn.disabled = true;
    try {
      await loadXlsx();
      const g = groups.find((x) => x.id === gid), A = D.A.slice().reverse();
      const hd = ["Student", "Overall done %", "Average score %"].concat(A.flatMap((a) => [`${title(a)} (due ${fmt(a.due_at)}) · done %`, `${title(a)} · score %`, `${title(a)} · status`]));
      const rows = D.S.map((s) => {
        const cs = A.map((a) => cell(s.user_id, a)), dn = cs.reduce((n, c) => n + c.st.done, 0), tot = cs.reduce((n, c) => n + c.st.total, 0), sc = cs.filter((c) => c.avg != null);
        return [s.display_name, tot ? Math.round((100 * dn) / tot) : 0, sc.length ? Math.round(sc.reduce((n, c) => n + c.avg, 0) / sc.length) : ""].concat(cs.flatMap((c) => [c.st.total ? Math.round((100 * c.st.done) / c.st.total) : 0, c.avg == null ? "" : c.avg, c.st.label]));
      });
      const wb = XLSX.utils.book_new(), ws1 = XLSX.utils.aoa_to_sheet([hd].concat(rows)); ws1["!cols"] = hd.map((h, i) => ({ wch: i ? 16 : 22 }));
      XLSX.utils.book_append_sheet(wb, ws1, "Homework");
      const wh = ["Student", "Homework", "Task", "Submitted", "Late", "Words", "Task Response / Achievement", "Coherence & Cohesion", "Lexical Resource", "Grammar", "Overall band", "Comment"];
      const wrows = D.wr.filter((w) => w.submitted_at).map((w) => { const a = D.A.find((x) => x.id === w.assignment_id), m = w.marks || {};
        return [studentName(w.student_id), a ? title(a) : "", w.task === "task1" ? "Task 1" : "Task 2", fmt(w.submitted_at), a && isLate(w, a) ? "Late" : "", w.words, m.tr ?? "", m.cc ?? "", m.lr ?? "", m.gra ?? "", m.overall ?? "", w.comment || ""]; });
      const ws2 = XLSX.utils.aoa_to_sheet([wh].concat(wrows)); ws2["!cols"] = wh.map((h, i) => ({ wch: i === 11 ? 60 : i === 1 ? 26 : 14 }));
      XLSX.utils.book_append_sheet(wb, ws2, "Writing");
      XLSX.writeFile(wb, `RGN_IELTS ${g.name} ${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) { alert(RGN.friendly(e)); }
    btn.disabled = false;
  }

  /* ---------- New homework: four steps, kept as a draft on this device ---------- */
  const NEWKEY = "newhw";
  const blankNew = () => { const d = new Date(Date.now() + 3 * 864e5), gs = gset(groups.find((g) => g.id === gid)); return { step: 1, kind: "unit", gid, unit: live[0] ? live[0].no : 1, secs: HW.SECTIONS.filter((x) => x.def).map((x) => x.id), title: "", note: "", date: dayKey(d), time: gs.time || "23:59", late: gs.late !== false }; };
  let N = null, picked = [];
  function pNew() {
    if (!N) N = Object.assign(blankNew(), LS.get(NEWKEY, {}));
    if (!activeGroups().some((g) => g.id === N.gid)) N.gid = activeGroups().some((g) => g.id === gid) ? gid : (activeGroups()[0] || {}).id;
    if (!live.some((u) => u.no === N.unit) && live[0]) N.unit = live[0].no;
    const steps = ["Type", N.kind === "unit" ? "Unit and sections" : "Title and files", "Deadline", "Check and set"];
    const stepsHtml = `<ol class="t2-steps" aria-label="Steps">${steps.map((l, i) => `<li><button data-step="${i + 1}" class="${N.step === i + 1 ? "on" : N.step > i + 1 ? "done" : ""}"${N.step === i + 1 ? ' aria-current="step"' : ""}><span class="n">${N.step > i + 1 ? "✓" : i + 1}</span><span class="l">${l}</span></button></li>`).join("")}</ol>`;
    let body = "";
    if (N.step === 1) {
      body = `<h2 class="t2-h">What kind of homework?</h2><div class="t2-opts">
        <button class="t2-opt${N.kind === "unit" ? " on" : ""}" data-kind="unit" aria-pressed="${N.kind === "unit"}"><b>Unit homework</b><span>Sections from a unit of the course. Checked automatically; writing comes to you to mark.</span></button>
        <button class="t2-opt${N.kind === "extra" ? " on" : ""}" data-kind="extra" aria-pressed="${N.kind === "extra"}"><b>Uploaded files</b><span>Your own interactive listening and reading tests, audio, PDFs and documents.</span></button></div>
        ${activeGroups().length > 1 ? `<label class="t2-field" style="margin-top:16px;max-width:320px"><span class="t2-lab">Group</span><select data-n="gid">${activeGroups().map((g) => `<option value="${g.id}"${g.id === N.gid ? " selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label>` : ""}`;
    } else if (N.step === 2 && N.kind === "unit") {
      body = `<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin-bottom:14px"><h2 class="t2-h" style="margin:0">Which unit and sections?</h2>
        <label class="t2-field"><span class="t2-lab">Unit</span><select data-n="unit">${live.map((u) => `<option value="${u.no}"${u.no === N.unit ? " selected" : ""}>Unit ${u.no} · ${esc(u.topic)}</option>`).join("")}</select></label></div>
        <div class="t2-checks">${HW.SECTIONS.map((x) => `<label class="t2-check"><input type="checkbox" data-sec="${x.id}"${N.secs.includes(x.id) ? " checked" : ""}>${esc(x.title)}</label>`).join("")}</div>
        <div style="display:flex;gap:16px;margin-top:10px"><button class="t2-link" data-secs="all">Select all</button><button class="t2-link" data-secs="none">Clear</button></div>`;
    } else if (N.step === 2) {
      const meta = picked.map((f) => ({ name: f.name, type: HW.fileType(f.name, f.type) })); HW.markReqs(meta);
      body = `<h2 class="t2-h">Title and files</h2>
        <label class="t2-field" style="max-width:560px"><span class="t2-lab">Title</span><input type="text" data-n="title" value="${esc(N.title)}" placeholder="e.g. Listening Test 3 + Reading: Taste buds"></label>
        <label class="t2-field" style="margin-top:14px"><span class="t2-lab">Instructions for students (optional)</span><textarea rows="3" data-n="note" placeholder="e.g. Do the listening in one go, without pausing.">${esc(N.note)}</textarea></label>
        <span class="t2-lab" style="margin-top:14px">Files</span>
        <div class="t2-drop" id="drop"><b>Choose files</b> or drop them here<br><span class="t2-muted">Interactive HTML tests, audio, PDF, Word, PowerPoint, pictures · up to 50 MB each</span>
          <input type="file" id="hwfiles" multiple accept=".html,.htm,.mp3,.m4a,.wav,.ogg,.aac,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.txt,.rtf,.png,.jpg,.jpeg,.gif,.webp" aria-label="Choose files"></div>
        ${picked.map((f, i) => { const m = meta[i], T = HW.FILE[m.type]; return `<div class="t2-file"><span>${T.icon}</span><div style="flex:1;min-width:0"><b>${esc(f.name)}</b><div class="t2-muted">${T.label} · ${HW.fmtSize(f.size)}${f.size > MAXB ? ` · <b style="color:var(--bad)">too big (max 50 MB)</b>` : ""} · ${m.req ? (m.type === "html" ? "score is recorded" : "student marks it done") : "plays at the top of the test"}</div></div><button class="t2-btn danger" data-unpick="${i}">Remove</button></div>`; }).join("")}
        ${picked.length ? "" : `<p class="t2-muted" style="margin:8px 0 0">Files can’t be kept in a draft: if you leave this page, choose them again.</p>`}`;
    } else if (N.step === 3) {
      const quick = [["Tomorrow", 1], ["In 3 days", 3], ["In a week", 7]];
      const nl = nextLesson(groups.find((g) => g.id === N.gid)), before = nl && new Date(nl.getTime() - 60000);
      const bk = before ? `${dayKey(before)}|${two(before.getHours())}:${two(before.getMinutes())}` : "";
      body = `<h2 class="t2-h">When is it due?</h2>
        <div class="t2-quick">${before ? `<button class="t2-btn${N.date + "|" + N.time === bk ? " on" : ""}" data-quick="${bk}">Before the next lesson <span class="t2-muted" style="font-weight:600">· ${esc(lessonStr(before))}</span></button>` : ""}${quick.map(([l, d]) => { const k = dayKey(new Date(Date.now() + d * 864e5)); return `<button class="t2-btn${N.date === k && N.date + "|" + N.time !== bk ? " on" : ""}" data-quick="${k}">${l}</button>`; }).join("")}</div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:14px">
          <label class="t2-field"><span class="t2-lab">Date</span><input type="date" data-n="date" value="${esc(N.date)}" min="${dayKey(new Date())}"></label>
          <label class="t2-field"><span class="t2-lab">Time</span><input type="time" data-n="time" value="${esc(N.time)}"></label></div>
        <label class="t2-check" style="margin-top:14px;max-width:420px"><input type="checkbox" data-n="late"${N.late ? " checked" : ""}>Accept late work (marked “Late”)</label>`;
    } else {
      const g = groups.find((x) => x.id === N.gid), u = live.find((x) => x.no === N.unit), due = new Date(`${N.date}T${N.time || "23:59"}:00`);
      body = `<h2 class="t2-h">Check and set</h2><dl class="t2-sum">
        <dt>Group</dt><dd>${esc(g ? g.name : "")} · ${students.filter((s) => s.group_id === N.gid && s.active).length} students</dd>
        <dt>Homework</dt><dd>${N.kind === "unit" ? `Unit ${N.unit}${u ? " · " + esc(u.topic) : ""}` : esc(N.title || "(no title yet)")}</dd>
        <dt>${N.kind === "unit" ? "Sections" : "Files"}</dt><dd>${N.kind === "unit" ? (N.secs.length ? HW.SECTIONS.filter((x) => N.secs.includes(x.id)).map((x) => esc(HW.short[x.id])).join(", ") : "None chosen") : picked.length ? picked.map((f) => esc(f.name)).join(", ") : "None chosen"}</dd>
        <dt>Deadline</dt><dd>${isNaN(due) ? "Not set" : esc(fmt(due.toISOString()))} · ${N.late ? "late work accepted" : "no late work"}</dd></dl>
        <p class="t2-muted" style="margin:14px 0 0">It appears straight away on each student’s homepage.</p>`;
    }
    view.innerHTML = head("New homework", "", `<span class="t2-muted">Saved as a draft on this device</span>`, false) + `
      <div style="max-width:1000px">${stepsHtml}
      <div class="t2-card t2-pad" style="display:flex;flex-direction:column;gap:0">${body}</div>
      <div style="display:flex;justify-content:space-between;gap:10px;margin-top:16px;flex-wrap:wrap;align-items:center">
        <div style="display:flex;gap:8px">${N.step > 1 ? `<button class="t2-btn big" data-nav="back">Back</button>` : `<a class="t2-btn big" href="#homework">Cancel</a>`}<button class="t2-link" data-newclear>Start again</button></div>
        <span class="t2-msg" id="nmsg" role="status"></span>
        <button class="t2-btn pri big" data-nav="next" id="nnext">${N.step === 4 ? "Set homework" : "Next"}</button></div></div>`;
  }
  const saveNew = () => { if (N) LS.set(NEWKEY, Object.assign({}, N)); };
  function newErr(t) { const m = $("#nmsg"); if (m) { m.className = "t2-msg err"; m.textContent = t; } return false; }
  function stepOk(s) {
    if (s === 1) return !!N.gid || newErr("Create a group first.");
    if (s === 2 && N.kind === "unit") return N.secs.length > 0 || newErr("Choose at least one section.");
    if (s === 2) { if (!N.title.trim()) return newErr("Give the homework a title."); if (!picked.length) return newErr("Choose at least one file."); if (picked.some((f) => f.size > MAXB)) return newErr("One of the files is bigger than 50 MB."); return true; }
    if (s === 3) {
      const due = new Date(`${N.date}T${N.time || "23:59"}:00`);
      if (!N.date || isNaN(due)) return newErr("Choose a deadline date and time.");
      const left = due.getTime() - Date.now();
      if (left <= 0) return newErr("This deadline is already in the past. Choose a later date or time.");
      return true;
    }
    return true;
  }
  async function setHomework(btn) {
    for (const s of [1, 2, 3]) if (!stepOk(s)) { N.step = s; saveNew(); render(); return; }
    const due = new Date(`${N.date}T${N.time || "23:59"}:00`), left = due.getTime() - Date.now();
    if (left < 3600e3 && !confirm(`The deadline is in ${Math.max(1, Math.round(left / 60000))} minutes. Set it anyway?`)) return;
    const m = $("#nmsg"), id = crypto.randomUUID();
    btn.disabled = true; m.className = "t2-msg"; m.textContent = "Saving…";
    if (N.kind === "unit") {
      const reqs = HW.req(await HW.unitData(N.unit), N.secs).map((r) => r.key);
      const u = live.find((x) => x.no === N.unit);
      const { error } = await sb.from("assignments").insert({ id, group_id: N.gid, unit: N.unit, sections: N.secs, reqs, title: `Unit ${N.unit}${u ? " · " + u.topic : ""}`, due_at: due.toISOString(), allow_late: N.late });
      if (error) { btn.disabled = false; return newErr("Not saved. " + RGN.friendly(error)); }
    } else {
      const done = [], files = [], safe = (n) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-80);
      try {
        for (let i = 0; i < picked.length; i++) {
          const f = picked[i], path = `${N.gid}/${id}/${i}-${safe(f.name)}`, type = HW.fileType(f.name, f.type);
          m.textContent = `Uploading ${i + 1} of ${picked.length}: ${f.name}…`;
          const { error } = await sb.storage.from("homework").upload(path, f, { contentType: f.type || (type === "html" ? "text/html" : "application/octet-stream"), upsert: false });
          if (error) throw new Error(`${f.name}: ${RGN.friendly(error)}`);
          done.push(path); files.push({ path, name: f.name, type, size: f.size });
        }
        const reqs = HW.markReqs(files);
        const { error } = await sb.from("assignments").insert({ id, group_id: N.gid, kind: "extra", unit: null, sections: [], reqs, files, title: N.title.trim(), note: N.note.trim(), due_at: due.toISOString(), allow_late: N.late });
        if (error) throw new Error(RGN.friendly(error));
      } catch (e) {
        if (done.length) await sb.storage.from("homework").remove(done);
        btn.disabled = false; return newErr("Not saved. " + RGN.friendly(e));
      }
    }
    const setGid = N.gid;
    N = null; picked = []; LS.del(NEWKEY);
    if (setGid !== gid) { gid = setGid; LS.set("group", gid); }
    await reloadQuiet(); toast("Homework set ✓ Students can see it now."); go(`#homework/${id}`);
  }

  /* ---------- Students ---------- */
  let stSearch = "", slipCache = null;
  function pStudents() {
    const q = stSearch.trim().toLowerCase();
    const list = D.S.filter((s) => !q || s.display_name.toLowerCase().includes(q) || s.username.toLowerCase().includes(q));
    const sel = R.id && D.S.find((s) => s.user_id === R.id);
    const pick = sel || (window.innerWidth >= 900 ? list[0] : null);
    const stat = (s) => { const cs = D.A.map((a) => cell(s.user_id, a)), dn = cs.reduce((n, c) => n + c.st.done, 0), tot = cs.reduce((n, c) => n + c.st.total, 0); return tot ? Math.round((100 * dn) / tot) : null; };
    view.innerHTML = head("Students", "", `<a class="t2-btn pri" href="#add">${svg("plus", 16)}Add students</a>`, !!sel) + `
      <div class="t2-split${sel ? " has-detail" : ""}">
        <section class="t2-list" aria-label="Student list">
          <label class="t2-field"><span class="t2-lab">Search</span><input type="search" id="stq" value="${esc(stSearch)}" placeholder="Name or username"></label>
          <div class="t2-card" style="padding:6px" id="stlist">${list.length ? list.map((s) => { const p = stat(s); return `<a class="t2-item t2-person${pick && pick.user_id === s.user_id ? " on" : ""}" href="#students/${s.user_id}" style="border:0;${pick && pick.user_id === s.user_id ? "background:var(--t2-on-bg);padding:9px 10px" : "padding:9px 10px"}">
            <span class="t2-av" style="background:${avColor(s.user_id)}">${esc(initials(s.display_name))}</span><span style="flex:1;min-width:0"><b style="display:block">${esc(s.display_name)}</b><span>Last active ${esc(ago(lastActive(s.user_id)))}</span></span><span style="font-size:12.5px;font-weight:700;color:var(--sec)">${p == null ? "" : p + "%"}</span></a>`; }).join("") : `<div class="t2-empty">${D.S.length ? "No one matches." : "No students yet."}</div>`}</div>
          <p class="t2-muted" style="margin:4px 2px">% = share of homework done.</p>
        </section>
        <section class="t2-detail">${pick ? profile(pick) : `<div class="t2-card t2-empty">Choose a student.</div>`}</section>
      </div>`;
    if (pick) loadRank().then((r) => { const el = $("#strank"); const me = r.find((x) => x.name === pick.display_name); if (el && me) el.textContent = `rank ${me.rank} of ${r.length} · ${me.points} points`; });
  }
  function profile(s) {
    const g = groups.find((x) => x.id === s.group_id);
    const cs = D.A.map((a) => ({ a, c: cell(s.user_id, a) }));
    const dn = cs.reduce((n, x) => n + x.c.st.done, 0), tot = cs.reduce((n, x) => n + x.c.st.total, 0), sc = cs.filter((x) => x.c.avg != null);
    const ws = D.wr.filter((w) => w.student_id === s.user_id && w.submitted_at).sort((x, y) => (x.submitted_at > y.submitted_at ? -1 : 1));
    const marked = ws.filter((w) => w.marked_at);
    const rps = reports.filter((r) => r.student_id === s.user_id).slice(0, 5);
    const byUnit = {};
    cs.filter((x) => x.a.kind === "unit" && x.c.avg != null).forEach((x) => (byUnit[x.a.unit] = byUnit[x.a.unit] || []).push(x.c.avg));
    const weak = Object.entries(byUnit).map(([u, v]) => [u, Math.round(v.reduce((n, x) => n + x, 0) / v.length)]).sort((x, y) => x[1] - y[1]);
    const chip = (c) => { const k = c.st.code; return `<span class="t2-chip ${k === "done" ? "ok" : k === "late" || k === "progress" ? "warn" : k === "overdue" ? "bad" : ""}">${esc(c.st.label.replace(" ✓", ""))}</span>`; };
    return `<a class="t2-back" href="#students">${svg("back", 18)}All students</a>
      <div class="t2-card t2-pad" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center">
        <span class="t2-av big" style="background:${avColor(s.user_id)}">${esc(initials(s.display_name))}</span>
        <div style="flex:1 1 220px;min-width:0"><h2 style="margin:0;font-size:23px;font-weight:800">${esc(s.display_name)}</h2>
          <div class="t2-muted" style="font-size:14px;margin-top:4px">Username <b style="color:var(--ink)">${esc(s.username)}</b> · ${esc(g ? g.name : "")} · <span id="strank">last active ${esc(ago(lastActive(s.user_id)))}</span></div></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px"><button class="t2-btn" data-reset="${s.user_id}">Reset password</button><button class="t2-btn danger" data-del="${s.user_id}">Remove</button></div>
      </div>
      <div id="slipbox">${slipCache && slipCache.for === s.user_id ? slipsHtml(slipCache.list) : ""}</div>
      <div class="t2-stats">
        <div class="t2-card t2-stat" style="background:var(--card)"><span>Homework done</span><b>${tot ? Math.round((100 * dn) / tot) : 0}%</b></div>
        <div class="t2-card t2-stat" style="background:var(--card)"><span>Average score</span><b style="color:var(--sec)">${sc.length ? Math.round(sc.reduce((n, x) => n + x.c.avg, 0) / sc.length) + "%" : "–"}</b></div>
        <div class="t2-card t2-stat" style="background:var(--card)"><span>Latest writing band</span><b>${marked.length ? band(marked[0].marks) : "–"}</b></div>
        <div class="t2-card t2-stat" style="background:var(--card)"><span>Essays to mark</span><b style="color:var(--t2-acc-ink)">${ws.length - marked.length}</b></div>
      </div>
      <div class="t2-cols">
        <div class="t2-card wide" style="gap:0;overflow:hidden"><h3 class="t2-h" style="padding:16px 18px 6px;margin:0">Homework history</h3>
          ${cs.length ? `<div class="t2-tablewrap"><table class="t2-table stack"><tbody>${cs.map(({ a, c }) => `<tr class="click" data-cell="${s.user_id}|${a.id}" tabindex="0"><td><b>${esc(title(a))}</b><div class="t2-muted">${esc(dueText(a.due_at))}</div></td><td class="num" style="text-align:right">${pct(c.avg)}</td><td style="text-align:right">${chip(c)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="t2-empty">No homework yet.</div>`}
        </div>
        <div class="narrow">
          <div class="t2-card t2-pad"><h3 class="t2-h">Writing</h3>${ws.length ? ws.slice(0, 8).map((w) => { const a = D.A.find((x) => x.id === w.assignment_id); return `<a href="#${w.marked_at ? "marked" : "marking"}/${w.id}" style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:7px 0;text-decoration:none"><span style="font-size:14px">${esc(a ? title(a).replace(/ · .*/, "") : "")} · ${w.task === "task1" ? "Task 1" : "Task 2"}</span>${w.marked_at ? `<span class="t2-chip sec">Band ${band(w.marks)}</span>` : `<span class="t2-chip warn">To mark</span>`}</a>`; }).join("") : `<p class="t2-muted" style="margin:0">No writing sent yet.</p>`}</div>
          ${weak.length > 1 ? `<div class="t2-note"><b>Weakest unit:</b> Unit ${weak[0][0]} (average ${weak[0][1]}%). Strongest: Unit ${weak[weak.length - 1][0]} (${weak[weak.length - 1][1]}%).</div>` : ""}
          <div class="t2-card t2-pad"><h3 class="t2-h">Reports sent</h3>${rps.length ? rps.map((r) => `<a href="#reports/${r.id}" style="display:block;padding:6px 0;text-decoration:none"><span style="font-size:14px;font-weight:600">${esc((r.context && r.context.title) || r.page || "Report")}</span><span class="t2-muted" style="display:block">${esc(ago(r.created_at))} · ${r.status === "fixed" ? "fixed" : "open"}</span></a>`).join("") : `<p class="t2-muted" style="margin:0">No reports.</p>`}</div>
        </div>
      </div>`;
  }
  function slipHtml(c) {
    return `<div class="t2-slip"><div class="b">RGN_IELTS · ${esc(c.group || "")}</div><div class="n">${esc(c.name)}</div><div>Username: <code>${esc(c.username)}</code></div><div>Password: <code>${esc(c.password)}</code></div><div class="url">Log in at ${esc(SITE)}login.html</div></div>`;
  }
  function slipsHtml(list) {
    const ok = list.filter((c) => c.username), bad = list.filter((c) => c.error);
    const reset = slipCache && String(slipCache.for).startsWith("group:");
    return `${ok.length ? `<div class="t2-card t2-pad" style="border-color:var(--hw-line);background:var(--hw-card)"><b>${ok.length === 1 ? "New login ready." : reset ? `New passwords ready for ${ok.length} students.` : ok.length + " accounts created."}</b> Print or copy ${ok.length === 1 ? "it" : "them"} now: passwords are never shown again.
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"><button class="t2-btn pri" data-print>Print login slips</button><button class="t2-btn" data-copyall>Copy all</button><button class="t2-btn" data-slipclose>Done</button></div>
        <div class="t2-slips">${ok.map(slipHtml).join("")}</div></div>` : ""}
      ${bad.length ? `<p class="t2-msg err">${reset ? "No new password for" : "Not created"}: ${bad.map((b) => esc(b.name) + " (" + esc(b.error) + ")").join(", ")}</p>` : ""}`;
  }
  function pAdd() {
    view.innerHTML = head("Add students", "", "", false) + `<div style="display:flex;flex-direction:column;gap:16px;max-width:860px">
      ${activeGroups().length ? `<div class="t2-card t2-pad"><h2 class="t2-h">New students</h2>
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:12px">
          <label class="t2-field"><span class="t2-lab">Group</span><select id="addg">${activeGroups().map((g) => `<option value="${g.id}"${g.id === (R.id || gid) ? " selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label></div>
        <label class="t2-field"><span class="t2-lab">Full names: one per line</span><textarea id="addnames" rows="5" placeholder="Aziz Karimov&#10;Madina Yusupova"></textarea></label>
        <div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap"><button class="t2-btn pri big" id="addgo">Create accounts</button><span class="t2-msg" id="addmsg" role="status"></span></div>
        <div id="addres" style="margin-top:12px">${slipCache && slipCache.for === "add" ? slipsHtml(slipCache.list) : ""}</div></div>` : ""}
      <div class="t2-card t2-pad"><h2 class="t2-h">New group</h2>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end"><label class="t2-field" style="flex:1 1 240px"><span class="t2-lab">Group name</span><input type="text" id="gname" placeholder="e.g. Achievers"></label><button class="t2-btn big" id="gadd">Create group</button></div>
        <p class="t2-msg" id="gmsg" role="status" style="margin:8px 0 0"></p></div></div>`;
  }

  /* ---------- Marking ---------- */
  const BANK_KEY = "rgn:comment-bank";
  const DEFAULT_BANK = ["Clear position throughout. Well done.", "Your introduction needs a clear answer to the question.", "Develop each main idea with an explanation and an example.", "Use a wider range of linking words, and avoid starting every sentence with them.", "Good use of topic vocabulary from the unit.", "Watch your articles (a / an / the).", "Check subject–verb agreement.", "Use more complex sentences: relative clauses and conditionals.", "The overview is missing: summarise the main trends in one or two sentences.", "Too short: aim for at least 250 words (Task 2) / 150 words (Task 1)."];
  const bank = () => { try { const b = JSON.parse(localStorage.getItem(BANK_KEY)); return Array.isArray(b) ? b : DEFAULT_BANK.slice(); } catch (e) { return DEFAULT_BANK.slice(); } };
  const saveBank = (b) => { try { localStorage.setItem(BANK_KEY, JSON.stringify(b)); } catch (e) {} };
  const drafts = {}; // essay id -> { marks, comment } while the teacher is marking
  const prompts = {};
  function pMarking() {
    const done = R.page === "marked";
    const inbox = toMark(), marked = D.wr.filter((w) => w.marked_at).sort((x, y) => (x.marked_at > y.marked_at ? -1 : 1)).slice(0, 60);
    const list = done ? marked : inbox, base = done ? "marked" : "marking";
    const sel = R.id && D.wr.find((w) => w.id === R.id);
    const pick = sel || (window.innerWidth >= 900 ? list[0] : null);
    const item = (w) => { const a = D.A.find((x) => x.id === w.assignment_id); return `<a class="t2-item${pick && pick.id === w.id ? " on" : ""}" href="#${base}/${w.id}"><div class="row"><b>${esc(studentName(w.student_id))}</b>${w.marked_at ? `<span class="t2-chip sec">${band(w.marks)}</span>` : isLate(w, a) ? `<span class="t2-chip warn">Late</span>` : ""}</div><span>${esc(a ? title(a) : "")} · ${w.task === "task1" ? "Task 1" : "Task 2"}</span><span>Sent ${esc(ago(w.submitted_at))} · ${w.words} words</span></a>`; };
    view.innerHTML = head("Marking", "", "", !!sel) + `
      <div class="t2-split mk${sel ? " has-detail" : ""}">
        <section class="t2-list" aria-label="Essays">
          <nav class="t2-seg" aria-label="Essay lists"><a href="#marking" class="${done ? "" : "on"}"${done ? "" : ' aria-current="page"'}>To mark · ${inbox.length}</a><a href="#marked" class="${done ? "on" : ""}"${done ? ' aria-current="page"' : ""}>Marked · ${D.wr.filter((w) => w.marked_at).length}</a></nav>
          ${list.length ? list.map(item).join("") : `<div class="t2-card t2-empty">${done ? "Nothing marked yet." : "Nothing to mark. Well done!"}</div>`}
        </section>
        <section class="t2-detail" id="markbox">${pick ? markPanel(pick, base) : `<div class="t2-card t2-empty">${done ? "" : "When students send writing, it appears here."}</div>`}</section>
      </div>`;
    markFor = pick ? pick.id : null;
    if (pick) fillPrompt(pick);
  }
  function markPanel(w, base) {
    const a = D.A.find((x) => x.id === w.assignment_id), name = studentName(w.student_id), min = w.task === "task1" ? 150 : 250;
    const d = drafts[w.id] || (drafts[w.id] = { marks: Object.assign({}, w.marks || {}), comment: w.comment || "" });
    const vals = SET.allBands ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : [4, 5, 6, 7, 8, 9];
    const ov = HW.overall(d.marks), next = toMark().filter((x) => x.id !== w.id)[0];
    return `<a class="t2-back" href="#${base}">${svg("back", 18)}All essays</a>
      <div class="t2-markgrid">
        <article class="t2-card t2-pad essay" style="display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:baseline"><h2 style="margin:0;font-size:20px;font-weight:800">${esc(name)} · ${w.task === "task1" ? "Writing Task 1" : "Writing Task 2"}</h2>
            <span class="t2-muted"><b style="color:${w.words < min ? "var(--bad)" : "inherit"}">${w.words} words${w.words < min ? ` (under ${min})` : ""}</b> · sent ${esc(fmt(w.submitted_at))}${isLate(w, a) ? ` <span class="t2-chip warn">Late</span>` : ""}</span></div>
          <div class="t2-muted">${esc(a ? title(a) : "")} · <a class="t2-link" href="#students/${w.student_id}">${esc(first(name))}’s profile</a></div>
          <div class="t2-prompt" id="mprompt" hidden></div>
          <div class="t2-essay">${esc(w.body)}</div>
        </article>
        <aside class="t2-card t2-pad side" aria-label="Band scores">
          <h3 class="t2-h">Band scores</h3>
          ${HW.crit(w.task).map((c) => `<fieldset class="t2-crit"><legend>${esc(c.t)}</legend><div class="t2-bands${SET.allBands ? " all" : ""}">${vals.map((b) => `<button type="button" data-band="${c.k}|${b}" class="${d.marks[c.k] != null && +d.marks[c.k] === b ? "on" : ""}" aria-pressed="${d.marks[c.k] != null && +d.marks[c.k] === b}">${b}</button>`).join("")}</div></fieldset>`).join("")}
          <button class="t2-link" data-allbands style="margin:-4px 0 10px">${SET.allBands ? "Show bands 4–9 only" : "Show all bands (0–9)"}</button>
          <div class="t2-overall"><span>Overall band</span><b id="mov">${ov == null ? "–" : ov.toFixed(1)}</b></div>
          <label class="t2-field"><span class="t2-lab">Comment for ${esc(first(name))}</span><textarea id="mcom" rows="6">${esc(d.comment)}</textarea></label>
          <div class="t2-muted" style="margin-top:8px">Comment bank: tap to add</div><div class="t2-bank" id="cbank">${bankChips()}</div>
          <button class="t2-link" id="cbsave">+ Save my comment to the bank</button>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px"><button class="t2-btn pri big" data-msave="${w.id}" style="flex:1">${w.marked_at ? "Save changes" : "Send to " + esc(first(name))}</button></div>
          <p class="t2-msg" id="mmsg" role="status" style="margin:8px 0 0"></p>
          ${!w.marked_at && next ? `<p class="t2-muted" style="margin:6px 0 0">Next: ${esc(studentName(next.student_id))}${SET.next ? " (opens after you send)" : ""}</p>` : ""}
        </aside>
      </div>`;
  }
  const bankChips = () => bank().map((t, i) => `<span><button data-cbadd="${i}">${esc(t)}</button><button class="x" data-cbdel="${i}" aria-label="Remove from the bank">×</button></span>`).join("");
  async function fillPrompt(w) {
    const a = D.A.find((x) => x.id === w.assignment_id); if (!a) return;
    if (a.kind === "extra") {   // an uploaded writing test: the question comes from the file
      const k = a.id + "|" + w.task;
      if (prompts[k] == null) { const wf = await HW.findWritingFile(a, sb), T = wf && wf.spec.tasks[w.task]; prompts[k] = T ? { text: T.prompt.join(" "), img: T.img } : ""; }
      const el = $("#mprompt"), P = prompts[k];
      if (el && P && markFor === w.id) { el.innerHTML = `<b>Task:</b> ${esc(P.text)}${P.img ? `<br><img src="${esc(P.img)}" alt="The Task 1 chart" referrerpolicy="no-referrer" style="display:block;max-width:100%;max-height:320px;margin-top:8px;border:1px solid var(--line);border-radius:8px;background:#fff">` : ""}`; el.hidden = false; }
      return;
    }
    if (a.kind !== "unit") return;
    const k = a.unit + "|" + w.task;
    if (prompts[k] == null) { const u = await HW.unitData(a.unit), sec = (u.sections || []).find((x) => x.id === (w.task === "task1" ? "task1" : "writing")); prompts[k] = sec ? (w.task === "task1" ? sec.task1 && sec.task1.prompt : sec.writing && sec.writing.q) || "" : ""; }
    const el = $("#mprompt"); if (el && prompts[k]) { el.innerHTML = `<b>Task:</b> ${esc(prompts[k])}`; el.hidden = false; }
  }
  async function saveMark(wid) {
    const w = D.wr.find((x) => x.id === wid), d = drafts[wid], msg = $("#mmsg");
    d.comment = $("#mcom").value;
    const o = HW.overall(d.marks);
    if (o == null) { msg.className = "t2-msg err"; msg.textContent = "Choose a band for all four criteria."; return; }
    const marks = { tr: d.marks.tr, cc: d.marks.cc, lr: d.marks.lr, gra: d.marks.gra, overall: o }, wasNew = !w.marked_at;
    msg.className = "t2-msg"; msg.textContent = "Saving…";
    const row = { marks, comment: d.comment.trim(), marked_at: new Date().toISOString() };
    const { error } = await sb.from("writing").update(row).eq("id", w.id);
    if (error) { msg.className = "t2-msg err"; msg.textContent = "Not saved. " + RGN.friendly(error); return; }
    Object.assign(w, row); delete drafts[wid];
    const nx = toMark()[0];
    if (wasNew && SET.next && nx) { toast(`Sent to ${first(studentName(w.student_id))} ✓ Next essay`); go(`#marking/${nx.id}`); }
    else { toast(wasNew ? `Sent ✓ ${first(studentName(w.student_id))} can see it now.` : "Saved ✓"); R.keepScroll = true; render(); R.keepScroll = false; }
  }

  /* ---------- Reports ---------- */
  let rpFilter = "open"; const pics = {};
  function pReports() {
    const list = reports.filter((r) => rpFilter === "all" || r.status === rpFilter), nOpen = openReports().length;
    const sel = R.id && reports.find((r) => r.id === R.id);
    const pick = sel || (window.innerWidth >= 900 ? list[0] : null);
    view.innerHTML = head("Reports", "", `<button class="t2-btn" data-rprefresh>Refresh</button>`, !!sel) + `
      <div class="t2-split${sel ? " has-detail" : ""}">
        <section class="t2-list" aria-label="Reports">
          <div class="t2-seg" role="tablist">${[["open", `Open · ${nOpen}`], ["fixed", "Fixed"], ["all", "All"]].map(([k, l]) => `<button role="tab" aria-selected="${rpFilter === k}" data-rpf="${k}" class="${rpFilter === k ? "on" : ""}">${l}</button>`).join("")}</div>
          ${list.length ? list.map((r) => `<a class="t2-item${pick && pick.id === r.id ? " on" : ""}" href="#reports/${r.id}"><div class="row"><b>${esc(studentName(r.student_id))}</b><span style="white-space:nowrap">${esc(ago(r.created_at))}</span></div><span>${esc((r.context && r.context.title) || r.page || "")}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.message)}</span></a>`).join("") : `<div class="t2-card t2-empty">${rpFilter === "open" ? "No open reports." : "Nothing here yet."}</div>`}
        </section>
        <section class="t2-detail">${pick ? reportPanel(pick) : ""}</section>
      </div>`;
    if (pick && pick.image) loadPic(pick.image);
  }
  function reportPanel(r) {
    const c = r.context || {}, ans = c.answers ? Object.entries(c.answers).filter(([, v]) => String(v || "").trim()) : [];
    const s = students.find((x) => x.user_id === r.student_id), g = s && groups.find((x) => x.id === s.group_id);
    return `<a class="t2-back" href="#reports">${svg("back", 18)}All reports</a>
      <div class="t2-card t2-pad" style="display:flex;flex-direction:column;gap:14px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:flex-start">
          <div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="t2-chip ${r.status === "fixed" ? "ok" : "acc"}">${r.status === "fixed" ? "Fixed" : "Open"}</span><span class="t2-muted">${esc(fmt(r.created_at))}</span></div>
            <h2 style="margin:8px 0 0;font-size:22px;font-weight:800">${s ? esc(s.display_name) : "Removed student"}</h2>
            <div class="t2-muted" style="font-size:14px">${s ? esc(s.username) + (g ? " · " + esc(g.name) : "") : ""}</div></div>
          <a class="t2-btn" href="${esc(r.page || "./")}" target="_blank" rel="noopener">Open the page ↗</a>
        </div>
        <div style="font-size:14.5px"><b>Where:</b> ${esc(c.title || r.page || "Page")}${r.ex && !(c.title || "").includes("Exercise") ? ` · Exercise ${esc(r.ex)}` : ""}</div>
        <blockquote class="t2-quote">${esc(r.message)}</blockquote>
        ${r.image ? `<div class="t2-shot" data-pic="${esc(r.image)}">${pics[r.image] ? `<a href="${pics[r.image]}" target="_blank" rel="noopener"><img src="${pics[r.image]}" alt="The student’s screenshot"></a>` : `<span class="t2-muted">Loading the screenshot…</span>`}</div>` : ""}
        ${ans.length ? `<details class="t2-details"><summary>Their answers for ${esc(r.ex)}${c.result ? ` · scored ${c.result.score}/${c.result.total}` : ""}</summary><div class="t2-grid2">${ans.map(([k, v]) => `<div><b>${esc(k)}</b> ${esc(v)}</div>`).join("")}</div></details>` : ""}
        <details class="t2-details"><summary>Device</summary><div class="t2-muted">${esc(c.browser || "")}<br>Screen ${esc(c.screen || "")} · ${esc(c.theme || "")} mode</div></details>
        <label class="t2-field"><span class="t2-lab">Reply to ${s ? esc(first(s.display_name)) : "the student"}${r.status === "fixed" ? "" : " (optional)"}</span><textarea id="rpreply" rows="3" placeholder="e.g. Thanks, fixed! “tuition” is now accepted.">${esc(r.reply || "")}</textarea></label>
        <div style="display:flex;flex-wrap:wrap;gap:8px">${r.status === "open" ? `<button class="t2-btn pri big" data-rpfix="${r.id}">Mark fixed</button>` : `<button class="t2-btn pri big" data-rpsave="${r.id}">Save reply</button><button class="t2-btn big" data-rpreopen="${r.id}">Reopen</button>`}<button class="t2-btn danger big" data-rpdel="${r.id}">Delete</button></div>
        <p class="t2-muted" style="margin:0">Students see your reply the next time they open “Report a problem”.</p>
      </div>`;
  }
  async function loadPic(p) {
    if (!pics[p]) { const { data } = await sb.storage.from("reports").download(p); if (!data) { const el = $(`[data-pic="${CSS.escape(p)}"]`); if (el) el.innerHTML = `<span class="t2-muted">The screenshot could not be loaded.</span>`; return; } pics[p] = URL.createObjectURL(data); }
    const el = $(`[data-pic="${CSS.escape(p)}"]`); if (el) el.innerHTML = `<a href="${pics[p]}" target="_blank" rel="noopener"><img src="${pics[p]}" alt="The student’s screenshot"></a>`;
  }
  async function updReport(id, row, msg) {
    const { error } = await sb.from("reports").update(row).eq("id", id);
    if (error) { alert(RGN.friendly(error)); return; }
    Object.assign(reports.find((r) => r.id === id), row); toast(msg); R.keepScroll = true; render(); R.keepScroll = false;
  }

  /* ---------- Settings ---------- */
  function pSettings() {
    const theme = window.RGNTheme ? RGNTheme.get() : "auto";
    const seg = (name, opts, cur) => `<div class="t2-seg" role="radiogroup" style="flex:none">${opts.map(([v, l]) => `<button role="radio" aria-checked="${cur === v}" class="${cur === v ? "on" : ""}" data-${name}="${v}">${l}</button>`).join("")}</div>`;
    const sw = (k, label) => `<button class="t2-switch" role="switch" aria-label="${label}" aria-checked="${!!SET[k]}" data-sw="${k}"></button>`;
    const row = (t, s, ctl) => `<div class="t2-row"><div class="tx"><b>${t}</b><span>${s}</span></div>${ctl}</div>`;
    view.innerHTML = head("Settings", "", "", false) + `<div class="t2-set">
      <section class="t2-card t2-pad"><h2 class="t2-h">Appearance</h2>
        ${row("Theme", "How the teacher area looks on this device. The student pages follow it too on this device.", seg("themeset", [["light", "Light"], ["dark", "Dark"], ["auto", "Match my device"]], theme))}
        ${row("Text size", "Makes everything in the teacher area bigger. Useful on the projector.", seg("size", [["normal", "Normal"], ["large", "Large"]], SET.size))}</section>
      <section class="t2-card t2-pad"><h2 class="t2-h">Homework</h2>
        ${row("Default deadline time", "Used when you set new homework. You can still change it each time.", `<input type="time" id="stime" value="${esc(SET.time)}" aria-label="Default deadline time">`)}
        ${row("Accept late work by default", "Students can still finish after the deadline. Their work is marked “Late”.", sw("late", "Accept late work by default"))}</section>
      <section class="t2-card t2-pad"><h2 class="t2-h">Marking</h2>
        ${row("Open the next essay after I send one", "Saves a click when you mark several essays.", sw("next", "Open the next essay after sending"))}
        ${row("Show all bands", "Off: big buttons for bands 4 to 9. On: 0 to 9.", sw("allBands", "Show all bands"))}</section>
      <section class="t2-card t2-pad"><h2 class="t2-h">Class rank</h2><p class="t2-muted" style="margin:0">The weekly rank (resets every Monday, with last week’s winner) comes in the next update. Until then the rank is all-time, the same one students see now.</p></section>
      <section class="t2-card t2-pad"><h2 class="t2-h">Account</h2>
        ${row("Your name on this page", "Used in the greeting on Today.", `<input type="text" id="sname" value="${esc(SET.name)}" aria-label="Your name" style="width:210px">`)}
        <div class="t2-row"><div class="tx"><b>Change my password</b><span>Type your new password twice. At least 8 characters.</span></div>
          <form id="pwform" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center" autocomplete="on"><input type="password" id="pw1" autocomplete="new-password" placeholder="New password" aria-label="New password"><input type="password" id="pw2" autocomplete="new-password" placeholder="Repeat it" aria-label="Repeat the new password"><button class="t2-btn" type="submit">Change</button></form></div>
        <p class="t2-msg" id="pwmsg" role="status" style="margin:0"></p>
        ${row("Signed in on other devices", "Signs you out everywhere, including here.", `<button class="t2-btn" data-outall>Log out on all devices</button>`)}
        ${row("Old teacher page", "Still works while you try the new one.", `<a class="t2-btn" href="teacher.html">Open the old page</a>`)}</section></div>`;
  }

  /* ---------- Groups ---------- */
  let ANN = null, gslipFor = null;
  const fmtDay = (iso) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  async function loadAnn() {
    const { data, error } = await sb.from("announcements").select("*").order("created_at", { ascending: false }).limit(300);
    if (error) { ANN = { list: [], seen: [], error }; return ANN; }
    const ids = (data || []).map((a) => a.id);
    const sn = ids.length ? await sb.from("announcement_seen").select("announcement_id, student_id, acked, seen_at").in("announcement_id", ids) : { data: [] };
    ANN = { list: data || [], seen: sn.data || [] };
    return ANN;
  }
  /* last 30 days, every active group: homework done, average score, writing band */
  async function loadCompare() {
    if (cmpData) return cmpData;
    const since = Date.now() - 30 * 864e5, act = activeGroups();
    const A = assignments.filter((a) => act.some((g) => g.id === a.group_id) && new Date(a.due_at).getTime() >= since);
    const ids = A.map((a) => a.id);
    const [att, wr] = ids.length ? await Promise.all([
      fetchAll(() => sb.from("attempts").select("id, student_id, assignment_id, ex, score, total, created_at").in("assignment_id", ids).order("id")),
      fetchAll(() => sb.from("writing").select("id, student_id, assignment_id, task, submitted_at, updated_at, marked_at, marks").in("assignment_id", ids).order("id")),
    ]) : [[], []];
    const reqs = {};
    for (const a of A) reqs[a.id] = await HW.reqsOf(a);
    const X = { att, wr, reqs };
    cmpData = act.map((g) => {
      const S = students.filter((s) => s.group_id === g.id && s.active), GA = A.filter((a) => a.group_id === g.id);
      let dn = 0, tot = 0; const sc = [];
      GA.forEach((a) => S.forEach((s) => { const c = cell(s.user_id, a, X); dn += c.st.done; tot += c.st.total; c.items.forEach((i) => i.first && sc.push(i.first.score / i.first.total)); }));
      const bands = wr.filter((w) => GA.some((a) => a.id === w.assignment_id) && w.marked_at && w.marks && w.marks.overall != null && S.some((s) => s.user_id === w.student_id)).map((w) => Number(w.marks.overall));
      const nl = nextLesson(g);
      return { g, n: S.length, done: tot ? Math.round((100 * dn) / tot) : null, avg: sc.length ? Math.round((100 * sc.reduce((s, x) => s + x, 0)) / sc.length) : null, band: bands.length ? (Math.round((2 * bands.reduce((s, x) => s + x, 0)) / bands.length) / 2).toFixed(1) : null, next: nl ? lessonStr(nl) : "" };
    });
    return cmpData;
  }
  function pGroups() {
    const want = R.id && groups.find((g) => g.id === R.id);
    if (want && want.id !== gid) {
      gid = want.id; LS.set("group", gid); view.innerHTML = `<div class="t2-loading">Loading…</div>`;
      loadGroup().then(() => { rankData = null; if (R.page === "groups") render(); });
      return;
    }
    const g = groups.find((x) => x.id === gid), act = activeGroups(), arch = groups.filter((x) => x.archived_at);
    const S = students.filter((s) => s.group_id === gid && s.active), tab = R.sub === "ann" ? "ann" : "group";
    const item = (x) => { const n = students.filter((s) => s.group_id === x.id && s.active).length, sc = schedStr(x);
      return x.archived_at ? `<div class="t2-gitem arch${x.id === gid ? " on" : ""}"><a href="#groups/${x.id}" style="flex:1;min-width:0;text-decoration:none"><b>${esc(x.name)}</b><span>${n} student${n === 1 ? "" : "s"} · results kept</span></a><button class="t2-btn" data-grestore="${x.id}">Restore</button></div>`
        : `<a class="t2-gitem${x.id === gid ? " on" : ""}" href="#groups/${x.id}"${x.id === gid ? ' aria-current="true"' : ""}><i style="background:${gColor(x.id)}"></i><span style="flex:1;min-width:0"><b>${esc(x.name)}</b><span>${n} student${n === 1 ? "" : "s"}${sc ? " · " + esc(sc) : ""}</span></span></a>`; };
    const list = `<section class="t2-glist" aria-label="Group list">${act.map(item).join("")}${arch.length ? `<div class="t2-month" style="margin:10px 2px 2px">Archived</div>${arch.map(item).join("")}` : ""}</section>`;
    const tabs = `<nav class="t2-seg" aria-label="Group pages" style="max-width:420px"><a href="#groups/${gid}" class="${tab === "group" ? "on" : ""}"${tab === "group" ? ' aria-current="page"' : ""}>Group</a><a href="#groups/${gid}/ann" class="${tab === "ann" ? "on" : ""}"${tab === "ann" ? ' aria-current="page"' : ""}>Announcements</a></nav>`;
    view.innerHTML = head("Groups", "", `<button class="t2-btn pri" data-gnew>${svg("plus", 16)}New group</button>`, false) + `
      ${act.length > 1 ? `<section class="t2-card t2-tablewrap" id="cmp"><div class="t2-loading" style="padding:18px">Comparing groups…</div></section>` : ""}
      <div class="t2-gwrap">${list}<section class="t2-gmain" aria-label="${esc(g ? g.name : "Group")}">${g ? tabs + (tab === "ann" ? annPanel(g) : groupPanel(g, S)) : `<div class="t2-card t2-empty">Create your first group.</div>`}</section></div>`;
    if (act.length > 1) loadCompare().then((c) => { const box = $("#cmp"); if (!box || R.page !== "groups") return; box.innerHTML = cmpTable(c); }).catch(() => { const box = $("#cmp"); if (box) box.innerHTML = `<div class="t2-empty">Could not compare the groups.</div>`; });
    if (tab === "ann" && g) loadAnn().then(() => { const box = $("#annlist"); if (box && R.page === "groups" && R.sub === "ann") box.innerHTML = annList(g); });
  }
  function cmpTable(c) {
    return `<table class="t2-table"><caption style="text-align:left;padding:14px 16px 4px;font-size:16px;font-weight:800">Compare groups <span class="t2-muted" style="font-weight:600;font-size:12.5px">· homework due in the last 30 days or later</span></caption>
      <thead><tr><th>Group</th><th>Students</th><th>Homework done</th><th>Average score</th><th>Writing band</th><th>Next lesson</th></tr></thead><tbody>
      ${c.map((r) => `<tr><td><b>${esc(r.g.name)}</b></td><td class="num">${r.n}</td><td class="num">${pct(r.done)}</td><td class="num" style="font-weight:700;color:var(--sec)">${pct(r.avg)}</td><td class="num">${r.band || "–"}</td><td class="t2-muted">${esc(r.next || "No schedule")}</td></tr>`).join("")}</tbody></table>`;
  }
  function groupPanel(g, S) {
    const gs = gset(g), nl = nextLesson(g), started = new Date(g.created_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
    const others = activeGroups().filter((x) => x.id !== g.id);
    const sw = (k, label) => `<button class="t2-switch" role="switch" aria-label="${label}" aria-checked="${!!gs[k]}" data-gset="${k}"></button>`;
    const row = (t, s, ctl) => `<div class="t2-row"><div class="tx"><b>${t}</b><span>${s}</span></div>${ctl}</div>`;
    const mv = (s) => `<details class="t2-move"><summary class="t2-btn" aria-label="Move ${esc(s.display_name)} to another group">Move<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>
      <div class="menu"><div class="lab">Move to</div>${others.length ? others.map((x) => `<button data-move="${s.user_id}|${x.id}"><i style="background:${gColor(x.id)}"></i>${esc(x.name)}</button>`).join("") : `<div class="none">No other group yet. Create one with “New group”.</div>`}<div class="cur"><i style="background:${gColor(g.id)}"></i>${esc(g.name)} · current</div></div></details>`;
    return `<div class="t2-card t2-pad" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
        <div><h2 style="margin:0;font-size:23px;font-weight:800">${esc(g.name)}${g.archived_at ? ` <span class="t2-chip">Archived</span>` : ""}</h2>
          <div class="t2-muted" style="font-size:13.5px;margin-top:3px">${S.length} student${S.length === 1 ? "" : "s"} · started ${esc(started)}${g.archived_at ? ` · archived ${esc(fmtDay(g.archived_at))}` : nl ? ` · next lesson <b style="color:var(--ink)">${esc(lessonStr(nl))}</b>` : ""}</div></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px"><button class="t2-btn" data-grename="${g.id}">Rename</button>${g.archived_at ? `<button class="t2-btn" data-grestore="${g.id}">Restore</button>` : `<button class="t2-btn" data-garchive="${g.id}">Archive</button>`}<button class="t2-btn danger" data-gdelete="${g.id}">Delete…</button></div>
      </div>
      <div class="t2-cols">
        <div class="t2-gcol">
          <section class="t2-card t2-pad"><h3 class="t2-h" style="margin-bottom:4px">Lesson schedule</h3>
            <div class="t2-days" role="group" aria-label="Lesson days">${DAYS.map((d, i) => `<button aria-pressed="${(g.days || []).includes(i + 1)}" data-gday="${i + 1}">${d}</button>`).join("")}</div>
            <label class="t2-inl"><span>Starts at</span><input type="time" id="glesson" value="${esc(g.lesson_time ? String(g.lesson_time).slice(0, 5) : "")}" aria-label="Lesson start time"></label>
            <p class="t2-muted" style="margin:10px 0 0;line-height:1.5">New homework gets a <b style="color:var(--ink)">Before the next lesson</b> button (1 minute before the lesson starts), and Today shows the next lesson.</p></section>
          <section class="t2-card t2-pad"><h3 class="t2-h" style="margin-bottom:2px">Group settings</h3>
            ${row("Accept late work", "For new homework. Late work is marked “Late” in results.", sw("late", "Accept late work"))}
            ${row("Default deadline time", "Used for new homework in this group.", `<input type="time" id="gdeadline" value="${esc(gs.time)}" aria-label="Default deadline time">`)}
            ${row("Show the class rank", "On the students’ homepage.", sw("rank", "Show the class rank to students"))}</section>
        </div>
        <div class="t2-gcol">
          <section class="t2-card t2-pad"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 class="t2-h" style="margin:0">Students · ${S.length}</h3>${g.archived_at ? "" : `<a class="t2-link" href="#add/${g.id}">+ Add students</a>`}</div>
            <div style="margin-top:6px">${S.length ? S.map((s) => `<div class="t2-grow"><span class="t2-av" style="background:${avColor(s.user_id)}">${esc(initials(s.display_name))}</span><a class="t2-gname" href="#students/${s.user_id}">${esc(s.display_name)}</a>${mv(s)}</div>`).join("") : `<div class="t2-empty" style="padding:12px 0">No students in this group.</div>`}</div>
            <p class="t2-muted" style="margin:8px 0 0">Moving a student keeps all their results and saved work. From then on they see the new group’s homework.</p></section>
          <section class="t2-card t2-pad" style="display:flex;flex-direction:column;gap:12px"><h3 class="t2-h" style="margin:0">Tools</h3>
            <div class="t2-tool"><span>Copy homework to another group</span><button class="t2-btn" data-gcopy>Choose homework…</button></div>
            <div class="t2-tool"><span>End-of-course report</span><button class="t2-btn" data-export>Excel</button><button class="t2-btn" data-greport>Printable pages</button></div>
            <div class="t2-tool"><span>Login slips for the whole group</span><button class="t2-btn" data-gslips>Print new slips…</button></div>
            <p class="t2-muted" style="margin:0">Passwords are never stored, so new slips give everyone a new password.</p>
            <div id="gslips">${slipCache && slipCache.for === "group:" + g.id ? slipsHtml(slipCache.list) : ""}</div></section>
          <div class="t2-note bad"><b>Archive or delete?</b> Archive hides the group from your lists but keeps its homework, scores and essays, and its students can still log in. Delete removes the group for good: it only works when the group has no students.</div>
        </div>
      </div>`;
  }
  async function saveGroup(id, patch, msg) {
    const { error } = await sb.from("groups").update(patch).eq("id", id);
    if (error) { alert(/groups_name_key|duplicate/i.test(error.message) ? "A group with this name already exists." : RGN.friendly(error)); return false; }
    const g = groups.find((x) => x.id === id); if (g) Object.assign(g, patch);
    cmpData = null; if (msg) toast(msg); return true;
  }

  /* announcements */
  const tgText = (a) => `${a.important ? "❗ Important" : "📢 Announcement"}\n\n${a.body}${SET.name ? `\n\n${SET.name}` : ""}`;
  function annPanel(g) {
    const d = LS.get("anndraft", {}), until = d.until && d.until >= dayKey(new Date()) ? d.until : dayKey(new Date(Date.now() + 3 * 864e5));
    const to = (d.to || [g.id]).filter((id) => activeGroups().some((x) => x.id === id));
    if (!to.length && !g.archived_at) to.push(g.id);
    return `${g.archived_at ? `<div class="t2-note">This group is archived. Restore it to post announcements to it.</div>` : ""}
      <section class="t2-card t2-pad" style="display:flex;flex-direction:column;gap:12px"><h2 class="t2-h" style="margin:0">New announcement</h2>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><span class="t2-lab" style="margin:0">Send to</span>${activeGroups().map((x) => `<label class="t2-check" style="padding:8px 12px"><input type="checkbox" data-anto="${x.id}"${to.includes(x.id) ? " checked" : ""}>${esc(x.name)}</label>`).join("")}</div>
        <label class="t2-field"><span class="t2-lab">Message</span><textarea id="anbody" rows="3" maxlength="1500" placeholder="e.g. The Unit 7 vocabulary quiz is on Wednesday. Revise words 1–30.">${esc(d.body || "")}</textarea></label>
        <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end">
          <label class="t2-field"><span class="t2-lab">Show until</span><input type="date" id="anuntil" value="${esc(until)}" min="${dayKey(new Date())}"></label>
          <div><span class="t2-lab">Type</span><div class="t2-seg" role="radiogroup" style="margin-top:6px">${[["0", "Normal"], ["1", "Important"]].map(([v, l]) => `<button role="radio" aria-checked="${(d.imp ? "1" : "0") === v}" class="${(d.imp ? "1" : "0") === v ? "on" : ""}" data-animp="${v}">${l}</button>`).join("")}</div></div></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><button class="t2-btn pri" data-anpost>Post on the website</button><button class="t2-btn" data-ancopy>Copy for Telegram</button><span class="t2-msg" id="anmsg" role="status"></span></div>
        <p class="t2-muted" style="margin:0">Students see it at the top of their homepage until the end of the date you choose. “Important” stays until they tap “Got it”.</p></section>
      <div id="annlist">${ANN ? annList(g) : `<div class="t2-loading" style="padding:18px">Loading…</div>`}</div>`;
  }
  function annCard(a, ended) {
    const S = students.filter((s) => s.group_id === a.group_id && s.active), sn = ANN.seen.filter((x) => x.announcement_id === a.id && (a.important ? x.acked : true));
    const yes = S.filter((s) => sn.some((x) => x.student_id === s.user_id)), no = S.filter((s) => !yes.includes(s));
    return `<div class="t2-card t2-pad t2-ann${a.important ? " imp" : ""}">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center"><span style="display:flex;gap:6px;flex-wrap:wrap">${a.important ? `<span class="t2-chip bad">Important</span>` : `<span class="t2-chip">Normal</span>`}</span><span class="t2-muted">Posted ${esc(fmtDay(a.created_at))} · ${ended ? "ended" : "until"} ${esc(fmtDay(a.show_until))}</span></div>
      <div class="body">${esc(a.body)}</div>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center"><span class="t2-muted"><b style="color:var(--ok)">✓ ${yes.length} of ${S.length}</b> ${a.important ? "tapped “Got it”" : "have seen it"}${no.length ? ` · Not yet: ${esc(no.map((s) => s.display_name).join(", "))}` : ""}</span>
        <span style="display:flex;flex-wrap:wrap;gap:6px"><button class="t2-btn" data-antg="${a.id}">Copy for Telegram</button>${ended ? "" : `<button class="t2-btn" data-anedit="${a.id}">Edit</button>`}<button class="t2-btn danger" data-andel="${a.id}">Remove</button></span></div></div>`;
  }
  function annList(g) {
    if (ANN.error) return `<p class="t2-msg err">Could not load announcements. ${esc(RGN.friendly(ANN.error))}</p>`;
    const mine = ANN.list.filter((a) => a.group_id === g.id), now = Date.now();
    const on = mine.filter((a) => new Date(a.show_until).getTime() > now), off = mine.filter((a) => new Date(a.show_until).getTime() <= now).slice(0, 10);
    return `<h2 class="t2-h" style="margin-top:6px">Showing now · ${esc(g.name)}</h2>${on.length ? on.map((a) => annCard(a, false)).join("") : `<div class="t2-card t2-empty">Nothing is showing to this group right now.</div>`}
      ${off.length ? `<details class="t2-card t2-pad" style="margin-top:4px"><summary style="cursor:pointer;font-weight:700">Ended · ${off.length}</summary><div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">${off.map((a) => annCard(a, true)).join("")}</div></details>` : ""}`;
  }
  const annDraft = () => { const d = { to: $$("[data-anto]").filter((x) => x.checked).map((x) => x.dataset.anto), body: ($("#anbody") || {}).value || "", until: ($("#anuntil") || {}).value || "", imp: !!$("[data-animp='1'].on") }; LS.set("anndraft", d); return d; };
  const endOfDay = (k) => new Date(`${k}T23:59:59`).toISOString();

  /* copy homework, report pages, new slips, delete */
  function copyModal() {
    const others = activeGroups().filter((x) => x.id !== gid), A = D.A.slice().sort((x, y) => new Date(y.due_at) - new Date(x.due_at));
    if (!others.length) { modal(`<h3>Copy homework</h3><p class="t2-muted">Create another group first. Then you can copy homework to it.</p><button class="t2-btn" data-close>Close</button>`); return; }
    if (!A.length) { modal(`<h3>Copy homework</h3><p class="t2-muted">This group has no homework to copy yet.</p><button class="t2-btn" data-close>Close</button>`); return; }
    const first = A[0], due = new Date(first.due_at), fut = due.getTime() > Date.now(), d0 = fut ? due : new Date(Date.now() + 3 * 864e5);
    const t0 = fut ? `${two(due.getHours())}:${two(due.getMinutes())}` : gset(others[0]).time;
    modal(`<h3>Copy homework to another group</h3>
      <div style="display:flex;flex-direction:column;gap:12px">
        <label class="t2-field"><span class="t2-lab">Homework</span><select id="cphw">${A.map((a) => `<option value="${a.id}">${esc(title(a))} · ${esc(dueText(a.due_at))}</option>`).join("")}</select></label>
        <div><span class="t2-lab">Copy to</span><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">${others.map((x, i) => `<label class="t2-check" style="padding:8px 12px"><input type="checkbox" data-cpg="${x.id}"${i === 0 ? " checked" : ""}>${esc(x.name)}</label>`).join("")}</div></div>
        <div style="display:flex;flex-wrap:wrap;gap:12px"><label class="t2-field"><span class="t2-lab">New deadline</span><input type="date" id="cpdate" value="${dayKey(d0)}" min="${dayKey(new Date())}"></label><label class="t2-field"><span class="t2-lab">Time</span><input type="time" id="cptime" value="${esc(t0)}"></label></div>
        <label class="t2-check"><input type="checkbox" id="cplate"${first.allow_late ? " checked" : ""}>Accept late work</label>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="t2-btn pri" id="cpgo">Copy</button><button class="t2-btn" data-close>Cancel</button><span class="t2-msg" id="cpmsg" role="status"></span></div>
        <p class="t2-muted" style="margin:0">Uploaded files are copied too. The copy is a separate homework: results stay apart.</p></div>`);
  }
  async function doCopy(btn) {
    const m = $("#cpmsg"), a = D.A.find((x) => x.id === $("#cphw").value), to = $$("[data-cpg]").filter((x) => x.checked).map((x) => x.dataset.cpg);
    const due = new Date(`${$("#cpdate").value}T${$("#cptime").value || "23:59"}:00`);
    const err = (t) => { m.className = "t2-msg err"; m.textContent = t; };
    if (!a) return err("Choose the homework.");
    if (!to.length) return err("Choose at least one group.");
    if (isNaN(due) || due.getTime() <= Date.now()) return err("Choose a deadline in the future.");
    btn.disabled = true; m.className = "t2-msg"; m.textContent = "Copying…";
    for (const tg of to) {
      const id = crypto.randomUUID(), files = [], done = [];
      try {
        for (let i = 0; i < (a.files || []).length; i++) {
          const f = a.files[i], path = `${tg}/${id}/${f.path.split("/").pop()}`;
          m.textContent = `Copying file ${i + 1} of ${a.files.length}…`;
          const { error } = await sb.storage.from("homework").copy(f.path, path);
          if (error) throw new Error(`${f.name}: ${RGN.friendly(error)}`);
          done.push(path); files.push(Object.assign({}, f, { path }));
        }
        const row = { id, group_id: tg, kind: a.kind, unit: a.unit, sections: a.sections || [], reqs: a.reqs || [], files, title: a.title, note: a.note || "", due_at: due.toISOString(), allow_late: $("#cplate").checked };
        const { error } = await sb.from("assignments").insert(row);
        if (error) throw new Error(RGN.friendly(error));
      } catch (e) {
        if (done.length) await sb.storage.from("homework").remove(done);
        btn.disabled = false; return err("Not copied. " + RGN.friendly(e));
      }
    }
    closeModal(); await reloadQuiet(); render();
    toast(`Copied to ${to.map((id) => (groups.find((g) => g.id === id) || {}).name).join(", ")} ✓`);
  }
  function printReport() {
    const g = groups.find((x) => x.id === gid), A = D.A.slice().sort((x, y) => new Date(x.due_at) - new Date(y.due_at));
    if (!D.S.length) { alert("This group has no students."); return; }
    const to = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const pages = D.S.map((s) => {
      const cs = A.map((a) => ({ a, c: cell(s.user_id, a) })), dn = cs.reduce((n, x) => n + x.c.st.done, 0), tot = cs.reduce((n, x) => n + x.c.st.total, 0), sc = cs.filter((x) => x.c.avg != null);
      const ws = D.wr.filter((w) => w.student_id === s.user_id && w.marked_at && w.marks && w.marks.overall != null).sort((x, y) => (x.submitted_at < y.submitted_at ? -1 : 1));
      const avgBand = ws.length ? (Math.round((2 * ws.reduce((n, w) => n + Number(w.marks.overall), 0)) / ws.length) / 2).toFixed(1) : "–";
      return `<section class="t2-rep"><div class="rh"><b>RGN_IELTS · ${esc(g.name)}</b><span>Course report · ${esc(to)}</span></div>
        <h1>${esc(s.display_name)}</h1>
        <div class="rs"><div><span>Homework done</span><b>${tot ? Math.round((100 * dn) / tot) : 0}%</b></div><div><span>Average score</span><b>${sc.length ? Math.round(sc.reduce((n, x) => n + x.c.avg, 0) / sc.length) + "%" : "–"}</b></div><div><span>Essays marked</span><b>${ws.length}</b></div><div><span>Average writing band</span><b>${avgBand}</b></div></div>
        <table><thead><tr><th>Homework</th><th>Due</th><th>Status</th><th>Score</th></tr></thead><tbody>${cs.map(({ a, c }) => `<tr><td>${esc(title(a))}</td><td>${esc(fmt(a.due_at).replace(/,.*$/, ""))}</td><td>${esc(c.st.label.replace(" ✓", ""))}</td><td>${pct(c.avg)}</td></tr>`).join("") || `<tr><td colspan="4">No homework.</td></tr>`}</tbody></table>
        ${ws.length ? `<h2>Writing</h2><table><thead><tr><th>Essay</th><th>Sent</th><th>Band</th></tr></thead><tbody>${ws.map((w) => { const a = D.A.find((x) => x.id === w.assignment_id); return `<tr><td>${esc(a ? title(a).replace(/ · .*/, "") : "")} · ${w.task === "task1" ? "Task 1" : "Task 2"}</td><td>${esc(fmt(w.submitted_at).replace(/,.*$/, ""))}</td><td>${band(w.marks)}</td></tr>`; }).join("")}</tbody></table>` : ""}
        <h2>Teacher’s comment</h2><div class="lines"></div><div class="sig">${esc(SET.name || "")}</div></section>`;
    }).join("");
    $("#print").innerHTML = `<div class="t2-reps">${pages}</div>`;
    document.body.classList.add("t2-printrep");
    window.addEventListener("afterprint", () => document.body.classList.remove("t2-printrep"), { once: true });
    setTimeout(() => window.print(), 80);
  }
  function slipsModal() {
    const g = groups.find((x) => x.id === gid);
    if (!D.S.length) { modal(`<h3>Print new slips</h3><p class="t2-muted">This group has no students.</p><button class="t2-btn" data-close>Close</button>`); return; }
    modal(`<h3>New passwords for ${esc(g.name)}?</h3><p>All ${D.S.length} students get a new password. <b>Their old passwords stop working straight away</b>, so give them the new slips before they next log in.</p>
      <p class="t2-muted">Passwords are never stored, so this is the only way to print slips again. Their homework and results are not touched.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="t2-btn pri" id="gslipgo">Make new passwords</button><button class="t2-btn" data-close>Cancel</button><span class="t2-msg" id="gslipmsg" role="status"></span></div>`);
  }
  async function doSlips(btn) {
    const g = groups.find((x) => x.id === gid), list = [], m = $("#gslipmsg");
    btn.disabled = true;
    for (let i = 0; i < D.S.length; i++) {
      const s = D.S[i]; m.className = "t2-msg"; m.textContent = `Making ${i + 1} of ${D.S.length}…`;
      try { const r = await RGN.teacherAction({ action: "reset_password", student_id: s.user_id }); r.group = g.name; r.name = r.name || s.display_name; list.push(r); }
      catch (e) { list.push({ name: s.display_name, error: RGN.friendly(e) }); }
    }
    slipCache = { for: "group:" + g.id, list }; closeModal(); render();
    const b = $("#gslips"); if (b) b.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function deleteModal(id) {
    const g = groups.find((x) => x.id === id), n = students.filter((s) => s.group_id === id).length;
    if (n) { modal(`<h3>Delete ${esc(g.name)}?</h3><p>${esc(g.name)} still has ${n} student${n === 1 ? "" : "s"}. Move them to another group or remove them first, then you can delete the group.</p><p class="t2-muted">If you only want it out of your lists, use <b>Archive</b>: everything is kept.</p><button class="t2-btn" data-close>Close</button>`); return; }
    const hw = assignments.filter((a) => a.group_id === id).length;
    modal(`<h3>Delete ${esc(g.name)} for good?</h3><p>This deletes the group${hw ? `, its ${hw} homework` : ""} and its announcements. <b>It cannot be undone.</b></p>
      <label class="t2-field"><span class="t2-lab">Type the group name to confirm</span><input type="text" id="gdelname" autocomplete="off" placeholder="${esc(g.name)}"></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px"><button class="t2-btn danger" id="gdelgo" data-id="${id}">Delete the group</button><button class="t2-btn" data-close>Cancel</button><span class="t2-msg" id="gdelmsg" role="status"></span></div>`);
  }
  async function doDelete(btn) {
    const id = btn.dataset.id, g = groups.find((x) => x.id === id), m = $("#gdelmsg");
    if ($("#gdelname").value.trim() !== g.name) { m.className = "t2-msg err"; m.textContent = "The name does not match."; return; }
    btn.disabled = true;
    const paths = assignments.filter((a) => a.group_id === id).flatMap((a) => (a.files || []).map((f) => f.path));
    const { error } = await sb.from("groups").delete().eq("id", id);
    if (error) { btn.disabled = false; m.className = "t2-msg err"; m.textContent = /foreign key|students_group/i.test(error.message) ? "This group still has students. Move or remove them first." : RGN.friendly(error); return; }
    if (paths.length) await sb.storage.from("homework").remove(paths);
    if (gid === id) { gid = null; LS.del("group"); }
    closeModal(); await reloadQuiet(); toast(`Group “${g.name}” deleted`); go(gid ? `#groups/${gid}` : "#groups");
  }
  function renameModal(id) {
    const g = groups.find((x) => x.id === id);
    modal(`<h3>Rename ${esc(g.name)}</h3><label class="t2-field"><span class="t2-lab">New name</span><input type="text" id="grnname" maxlength="60" value="${esc(g.name)}"></label>
      <div style="display:flex;gap:8px;margin-top:12px"><button class="t2-btn pri" id="grngo" data-id="${id}">Save</button><button class="t2-btn" data-close>Cancel</button></div>`);
    setTimeout(() => { const i = $("#grnname"); if (i) { i.focus(); i.select(); } }, 30);
  }
  function newGroupModal() {
    modal(`<h3>New group</h3><label class="t2-field"><span class="t2-lab">Group name</span><input type="text" id="gnewname" maxlength="60" placeholder="e.g. Rising Stars"></label>
      <div style="display:flex;gap:8px;margin-top:12px;align-items:center;flex-wrap:wrap"><button class="t2-btn pri" id="gnewgo">Create group</button><button class="t2-btn" data-close>Cancel</button><span class="t2-msg" id="gnewmsg" role="status"></span></div>
      <p class="t2-muted" style="margin:10px 0 0">Then add students to it, set its lesson days and post announcements.</p>`);
    setTimeout(() => { const i = $("#gnewname"); if (i) i.focus(); }, 30);
  }
  function annEditModal(id) {
    const a = ANN.list.find((x) => x.id === id);
    modal(`<h3>Edit announcement</h3><label class="t2-field"><span class="t2-lab">Message</span><textarea id="aebody" rows="4" maxlength="1500">${esc(a.body)}</textarea></label>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:12px"><label class="t2-field"><span class="t2-lab">Show until</span><input type="date" id="aeuntil" value="${dayKey(new Date(a.show_until))}" min="${dayKey(new Date())}"></label>
        <label class="t2-field"><span class="t2-lab">Type</span><select id="aeimp"><option value="0"${a.important ? "" : " selected"}>Normal</option><option value="1"${a.important ? " selected" : ""}>Important</option></select></label></div>
      <div style="display:flex;gap:8px;margin-top:12px;align-items:center;flex-wrap:wrap"><button class="t2-btn pri" id="aego" data-id="${id}">Save</button><button class="t2-btn" data-close>Cancel</button><span class="t2-msg" id="aemsg" role="status"></span></div>`);
  }

  /* ---------- modal ---------- */
  function modal(html) {
    closeModal();
    const d = document.createElement("div");
    d.className = "t2-modal dmodal";
    d.innerHTML = `<div class="t2-box" role="dialog" aria-modal="true"><button class="t2-x" aria-label="Close">✕</button>${html}</div>`;
    d.addEventListener("click", (e) => { if (e.target === d || e.target.closest(".t2-x") || e.target.closest("[data-close]")) closeModal(); });
    document.body.appendChild(d); document.body.style.overflow = "hidden";
    setTimeout(() => { const x = $(".t2-x", d); if (x) x.focus(); }, 0);
  }
  function closeModal() { const d = $(".t2-modal"); if (d) d.remove(); document.body.style.overflow = ""; }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("tr[data-cell]")) { e.preventDefault(); e.target.click(); } });

  /* ---------- events ---------- */
  async function reloadQuiet() { try { await loadAll(); } catch (e) { toast("Could not refresh. " + RGN.friendly(e)); } }
  document.addEventListener("click", async (e) => {
    const t = e.target, q = (s) => t.closest(s);
    let x;
    if ((x = q("[data-logout]"))) { await RGN.signOut(); location.href = "login.html"; return; }
    if ((x = q("[data-remind]"))) { remind(x.dataset.remind); return; }
    if ((x = q("[data-cell]"))) { const [s, a] = x.dataset.cell.split("|"); cellModal(s, a); return; }
    if ((x = q("[data-hwdel]"))) { delHw(x.dataset.hwdel); return; }
    if ((x = q("[data-export]"))) { exportXlsx(x); return; }
    if ((x = q("[data-missedall]"))) { missedAll = !missedAll; const a = D.A.find((y) => y.id === missedFor); if (a) missedInto(a, $("#missed")); return; }
    // new homework
    if ((x = q("[data-step]"))) { const s = +x.dataset.step; if (s > N.step) { for (let i = N.step; i < s; i++) if (!stepOk(i)) return; } N.step = s; saveNew(); render(); return; }
    if ((x = q("[data-kind]"))) { N.kind = x.dataset.kind; saveNew(); render(); return; }
    if ((x = q("[data-secs]"))) { N.secs = x.dataset.secs === "all" ? HW.SECTIONS.map((y) => y.id) : []; saveNew(); render(); return; }
    if ((x = q("[data-quick]"))) { const [d, tm] = x.dataset.quick.split("|"); N.date = d; if (tm) { N.time = tm; N.byLesson = true; } else if (N.byLesson) { N.time = gset(groups.find((g) => g.id === N.gid)).time; N.byLesson = false; } saveNew(); render(); return; }
    if ((x = q("[data-unpick]"))) { picked.splice(+x.dataset.unpick, 1); render(); return; }
    if ((x = q("[data-newclear]"))) { if (!confirm("Clear this draft and start again?")) return; N = null; picked = []; LS.del(NEWKEY); render(); return; }
    if ((x = q("[data-nav]"))) {
      if (x.dataset.nav === "back") { N.step = Math.max(1, N.step - 1); saveNew(); render(); return; }
      if (N.step === 4) { setHomework(x); return; }
      if (!stepOk(N.step)) return; N.step++; saveNew(); render(); return;
    }
    // students
    if ((x = q("[data-reset]"))) {
      if (!confirm("Create a new password for this student? The old one will stop working.")) return;
      x.disabled = true;
      try { const r = await RGN.teacherAction({ action: "reset_password", student_id: x.dataset.reset }); const s = students.find((y) => y.user_id === x.dataset.reset), g = s && groups.find((y) => y.id === s.group_id); r.group = g ? g.name : ""; slipCache = { for: x.dataset.reset, list: [r] }; $("#slipbox").innerHTML = slipsHtml([r]); }
      catch (err) { alert(RGN.friendly(err)); }
      x.disabled = false; return;
    }
    if ((x = q("[data-del]"))) {
      const s = students.find((y) => y.user_id === x.dataset.del);
      if (!confirm(`Remove ${s.display_name}? Their account and all their results will be deleted. This cannot be undone.`)) return;
      x.disabled = true;
      try { await RGN.teacherAction({ action: "delete_student", student_id: x.dataset.del }); await reloadQuiet(); toast(`${s.display_name} removed`); go("#students"); }
      catch (err) { alert(RGN.friendly(err)); x.disabled = false; }
      return;
    }
    if ((x = q("[data-print]"))) { const list = slipCache ? slipCache.list.filter((c) => c.username) : []; $("#print").innerHTML = `<div class="t2-slips">${list.map(slipHtml).join("")}</div>`; setTimeout(() => window.print(), 50); return; }
    if ((x = q("[data-copyall]"))) { const list = slipCache ? slipCache.list.filter((c) => c.username) : []; const txt = list.map((c) => `${c.name}\nUsername: ${c.username}\nPassword: ${c.password}\nLog in at ${SITE}login.html`).join("\n\n"); toast((await copyText(txt)) ? `Copied ${list.length} login${list.length === 1 ? "" : "s"} ✓` : "Could not copy. Select the slips and copy them by hand."); return; }
    if ((x = q("[data-slipclose]"))) { if (!confirm("Have you printed or copied the passwords? They cannot be shown again.")) return; slipCache = null; const b = $("#slipbox") || $("#addres") || $("#gslips"); if (b) b.innerHTML = ""; return; }
    if (t.id === "addgo") {
      const m = $("#addmsg"), names = $("#addnames").value.split("\n").map((y) => y.trim()).filter(Boolean), g = $("#addg").value, gname = (groups.find((y) => y.id === g) || {}).name;
      if (!names.length) { m.className = "t2-msg err"; m.textContent = "Type at least one name."; return; }
      t.disabled = true; m.className = "t2-msg"; m.textContent = `Creating ${names.length} account${names.length === 1 ? "" : "s"}…`;
      try { const r = await RGN.teacherAction({ action: "create_students", group_id: g, names }); r.created.forEach((c) => (c.group = gname)); slipCache = { for: "add", list: r.created }; await reloadQuiet(); render(); }
      catch (err) { t.disabled = false; m.className = "t2-msg err"; m.textContent = RGN.friendly(err); }
      return;
    }
    if (t.id === "gadd") {
      const name = $("#gname").value.trim(), m = $("#gmsg");
      if (!name) { m.className = "t2-msg err"; m.textContent = "Type a group name first."; return; }
      t.disabled = true;
      const { error } = await sb.from("groups").insert({ name });
      t.disabled = false;
      if (error) { m.className = "t2-msg err"; m.textContent = /duplicate/i.test(error.message) ? "A group with this name already exists." : RGN.friendly(error); return; }
      await reloadQuiet(); toast(`Group “${name}” created`); render(); return;
    }
    // groups
    $$("details.t2-move[open]").forEach((d) => { if (!d.contains(t)) d.open = false; });
    if ((x = q("[data-gnew]"))) { newGroupModal(); return; }
    if (t.id === "gnewgo") {
      const name = $("#gnewname").value.trim(), m = $("#gnewmsg");
      if (!name) { m.className = "t2-msg err"; m.textContent = "Type a group name first."; return; }
      t.disabled = true;
      const id = crypto.randomUUID(), { error } = await sb.from("groups").insert({ id, name });
      t.disabled = false;
      if (error) { m.className = "t2-msg err"; m.textContent = /duplicate|groups_name_key/i.test(error.message) ? "A group with this name already exists." : RGN.friendly(error); return; }
      closeModal(); await reloadQuiet(); toast(`Group “${name}” created`); go(`#groups/${id}`); return;
    }
    if ((x = q("[data-grename]"))) { renameModal(x.dataset.grename); return; }
    if (t.id === "grngo") { const name = $("#grnname").value.trim(); if (!name) return; t.disabled = true; if (await saveGroup(t.dataset.id, { name }, "Renamed ✓")) { closeModal(); render(); } else t.disabled = false; return; }
    if ((x = q("[data-garchive]"))) {
      const g = groups.find((y) => y.id === x.dataset.garchive), n = students.filter((s) => s.group_id === g.id && s.active).length;
      if (!confirm(`Archive ${g.name}?\n\nIt leaves your group lists. Its homework, scores and essays are kept${n ? `, and its ${n} student${n === 1 ? "" : "s"} can still log in` : ""}. You can restore it any time.`)) return;
      if (await saveGroup(g.id, { archived_at: new Date().toISOString() }, `${g.name} archived`)) render(); return;
    }
    if ((x = q("[data-grestore]"))) { const g = groups.find((y) => y.id === x.dataset.grestore); if (await saveGroup(g.id, { archived_at: null }, `${g.name} restored ✓`)) render(); return; }
    if ((x = q("[data-gdelete]"))) { deleteModal(x.dataset.gdelete); return; }
    if (t.id === "gdelgo") { doDelete(t); return; }
    if ((x = q("[data-gday]"))) {
      const g = groups.find((y) => y.id === gid), d = +x.dataset.gday, cur = g.days || [];
      const days = cur.includes(d) ? cur.filter((y) => y !== d) : cur.concat(d).sort((p, q2) => p - q2);
      if (await saveGroup(g.id, { days }, "Saved")) { R.keepScroll = true; render(); R.keepScroll = false; } return;
    }
    if ((x = q("[data-gset]"))) {
      const g = groups.find((y) => y.id === gid), k = x.dataset.gset, st = Object.assign({}, g.settings || {}, { [k]: !gset(g)[k] });
      if (await saveGroup(g.id, { settings: st }, "Saved")) x.setAttribute("aria-checked", !!st[k]); return;
    }
    if ((x = q("[data-move]"))) {
      const [sid, tg] = x.dataset.move.split("|"), s = students.find((y) => y.user_id === sid), g2 = groups.find((y) => y.id === tg);
      x.closest("details").open = false;
      if (!confirm(`Move ${s.display_name} to ${g2.name}?\n\nTheir results and saved work stay with them. From now on they see ${g2.name}’s homework and announcements.`)) return;
      const { error } = await sb.from("students").update({ group_id: tg }).eq("user_id", sid);
      if (error) { alert(RGN.friendly(error)); return; }
      await reloadQuiet(); toast(`${s.display_name} moved to ${g2.name} ✓`); R.keepScroll = true; render(); R.keepScroll = false; return;
    }
    if ((x = q("[data-gcopy]"))) { copyModal(); return; }
    if (t.id === "cpgo") { doCopy(t); return; }
    if ((x = q("[data-greport]"))) { printReport(); return; }
    if ((x = q("[data-gslips]"))) { slipsModal(); return; }
    if (t.id === "gslipgo") { doSlips(t); return; }
    // announcements
    if ((x = q("[data-animp]"))) { $$("[data-animp]").forEach((y) => { const on = y === x; y.classList.toggle("on", on); y.setAttribute("aria-checked", on); }); annDraft(); return; }
    if ((x = q("[data-anpost]"))) {
      const d = annDraft(), m = $("#anmsg"), body = d.body.trim(), err = (z) => { m.className = "t2-msg err"; m.textContent = z; };
      if (!d.to.length) return err("Choose at least one group.");
      if (!body) return err("Write a message first.");
      if (!d.until || d.until < dayKey(new Date())) return err("Choose today or a later date.");
      x.disabled = true; m.className = "t2-msg"; m.textContent = "Posting…";
      const { error } = await sb.from("announcements").insert(d.to.map((g) => ({ group_id: g, body, important: d.imp, show_until: endOfDay(d.until) })));
      x.disabled = false;
      if (error) return err("Not posted. " + RGN.friendly(error));
      LS.set("anndraft", { to: d.to }); await loadAnn(); render(); toast("Posted ✓ Students see it on their homepage."); return;
    }
    if ((x = q("[data-ancopy]"))) { const d = annDraft(); if (!d.body.trim()) { const m = $("#anmsg"); m.className = "t2-msg err"; m.textContent = "Write a message first."; return; } toast((await copyText(tgText({ important: d.imp, body: d.body.trim() }))) ? "Copied. Paste it into your Telegram group." : "Could not copy."); return; }
    if ((x = q("[data-antg]"))) { const a = ANN.list.find((y) => y.id === x.dataset.antg); toast((await copyText(tgText(a))) ? "Copied. Paste it into your Telegram group." : "Could not copy."); return; }
    if ((x = q("[data-anedit]"))) { annEditModal(x.dataset.anedit); return; }
    if (t.id === "aego") {
      const body = $("#aebody").value.trim(), until = $("#aeuntil").value, m = $("#aemsg");
      if (!body || !until) { m.className = "t2-msg err"; m.textContent = "Write a message and choose a date."; return; }
      t.disabled = true;
      const { error } = await sb.from("announcements").update({ body, show_until: endOfDay(until), important: $("#aeimp").value === "1", updated_at: new Date().toISOString() }).eq("id", t.dataset.id);
      if (error) { t.disabled = false; m.className = "t2-msg err"; m.textContent = RGN.friendly(error); return; }
      closeModal(); await loadAnn(); render(); toast("Saved ✓"); return;
    }
    if ((x = q("[data-andel]"))) {
      if (!confirm("Remove this announcement? Students stop seeing it straight away.")) return;
      const { error } = await sb.from("announcements").delete().eq("id", x.dataset.andel);
      if (error) { alert(RGN.friendly(error)); return; }
      await loadAnn(); render(); toast("Removed"); return;
    }
    // marking
    if ((x = q("[data-band]"))) { const [k, b] = x.dataset.band.split("|"), wid = markFor; const d = drafts[wid]; if (!d) return; d.comment = $("#mcom").value; d.marks[k] = +b; $$(`[data-band^="${k}|"]`).forEach((y) => { const on = y === x; y.classList.toggle("on", on); y.setAttribute("aria-pressed", on); }); const o = HW.overall(d.marks); $("#mov").textContent = o == null ? "–" : o.toFixed(1); return; }
    if ((x = q("[data-allbands]"))) { const wid = markFor; if (drafts[wid]) drafts[wid].comment = $("#mcom").value; SET.allBands = !SET.allBands; saveSet(); R.keepScroll = true; render(); R.keepScroll = false; return; }
    if ((x = q("[data-cbadd]"))) { const ta = $("#mcom"), v = bank()[+x.dataset.cbadd]; ta.value = (ta.value.trim() ? ta.value.trimEnd() + "\n" : "") + v; ta.focus(); ta.dispatchEvent(new Event("input", { bubbles: true })); return; }
    if ((x = q("[data-cbdel]"))) { const b = bank(); b.splice(+x.dataset.cbdel, 1); saveBank(b); $("#cbank").innerHTML = bankChips(); return; }
    if (t.id === "cbsave") { const ta = $("#mcom"), sel = ta.value.substring(ta.selectionStart, ta.selectionEnd).trim(), v = sel || ta.value.trim().split("\n").pop().trim(); if (!v) return; const b = bank(); if (!b.includes(v)) { b.push(v); saveBank(b); $("#cbank").innerHTML = bankChips(); toast("Added to the comment bank"); } return; }
    if ((x = q("[data-msave]"))) { x.disabled = true; await saveMark(x.dataset.msave); x.disabled = false; return; }
    // reports
    if ((x = q("[data-rpf]"))) { rpFilter = x.dataset.rpf; go("#reports"); return; }
    if ((x = q("[data-rprefresh]"))) { x.disabled = true; await loadReports(); render(); return; }
    if ((x = q("[data-rpfix]"))) { const rep = $("#rpreply").value.trim(); updReport(x.dataset.rpfix, { status: "fixed", reply: rep || null, resolved_at: new Date().toISOString() }, "Marked fixed ✓"); return; }
    if ((x = q("[data-rpsave]"))) { updReport(x.dataset.rpsave, { reply: $("#rpreply").value.trim() || null }, "Reply saved ✓"); return; }
    if ((x = q("[data-rpreopen]"))) { updReport(x.dataset.rpreopen, { status: "open", resolved_at: null }, "Reopened"); return; }
    if ((x = q("[data-rpdel]"))) {
      if (!confirm("Delete this report for good? This cannot be undone.")) return;
      const r = reports.find((y) => y.id === x.dataset.rpdel);
      const { error } = await sb.from("reports").delete().eq("id", r.id);
      if (error) { alert(RGN.friendly(error)); return; }
      if (r.image) await sb.storage.from("reports").remove([r.image]);
      reports = reports.filter((y) => y.id !== r.id); toast("Deleted"); go("#reports"); return;
    }
    // settings
    if ((x = q("[data-themeset]"))) { RGNTheme.set(x.dataset.themeset); render(); return; }
    if ((x = q("[data-size]"))) { SET.size = x.dataset.size; saveSet(); applySize(); render(); return; }
    if ((x = q("[data-sw]"))) { SET[x.dataset.sw] = !SET[x.dataset.sw]; saveSet(); x.setAttribute("aria-checked", !!SET[x.dataset.sw]); return; }
    if ((x = q("[data-outall]"))) { if (!confirm("Log out on all devices, including this one?")) return; try { await sb.auth.signOut({ scope: "global" }); } catch (err) {} await RGN.signOut(); location.href = "login.html"; return; }
  });
  document.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.matches("[data-group]")) { gid = t.value; LS.set("group", gid); view.innerHTML = `<div class="t2-loading">Loading…</div>`; await loadGroup(); rankData = null; render(); return; }
    if (t.matches("[data-n]") && N) { const k = t.dataset.n; N[k] = t.type === "checkbox" ? t.checked : k === "unit" ? +t.value : t.value; if (k === "gid") { const gs = gset(groups.find((g) => g.id === N.gid)); N.time = gs.time; N.late = gs.late !== false; } saveNew(); if (k === "unit" || k === "gid" || k === "date") render(); return; }
    if (t.matches("[data-sec]") && N) { N.secs = $$("[data-sec]").filter((y) => y.checked).map((y) => y.dataset.sec); saveNew(); return; }
    if (t.id === "hwfiles") { for (const f of t.files) if (!picked.some((p) => p.name === f.name && p.size === f.size)) picked.push(f); t.value = ""; render(); return; }
    if (t.id === "glesson") { if (await saveGroup(gid, { lesson_time: t.value || null }, "Saved")) { R.keepScroll = true; render(); R.keepScroll = false; } return; }
    if (t.id === "gdeadline") { const g = groups.find((y) => y.id === gid); await saveGroup(gid, { settings: Object.assign({}, g.settings || {}, { time: t.value || "23:59" }) }, "Saved"); return; }
    if (t.matches("[data-anto]") || t.id === "anuntil") { annDraft(); return; }
    if (t.id === "stime") { SET.time = t.value || "23:59"; saveSet(); toast("Saved"); return; }
    if (t.id === "sname") { SET.name = t.value.trim(); saveSet(); toast("Saved"); return; }
  });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "stq") { stSearch = t.value; const pos = t.selectionStart; render(); const n = $("#stq"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } return; }
    if (t.matches("[data-n]") && N && t.type !== "checkbox") { N[t.dataset.n] = t.value; saveNew(); return; }
    if (t.id === "anbody") { annDraft(); return; }
    if (t.id === "mcom") { const wid = markFor; if (drafts[wid]) drafts[wid].comment = t.value; }
  });
  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "pwform") return;
    e.preventDefault();
    const a = $("#pw1").value, b = $("#pw2").value, m = $("#pwmsg");
    if (a.length < 8) { m.className = "t2-msg err"; m.textContent = "Use at least 8 characters."; return; }
    if (a !== b) { m.className = "t2-msg err"; m.textContent = "The two passwords are different."; return; }
    m.className = "t2-msg"; m.textContent = "Changing…";
    const { error } = await sb.auth.updateUser({ password: a });
    $("#pw1").value = ""; $("#pw2").value = "";
    if (error) { m.className = "t2-msg err"; m.textContent = "Not changed. " + RGN.friendly(error); return; }
    m.className = "t2-msg ok"; m.textContent = "Password changed ✓";
  });
  document.addEventListener("dragover", (e) => { const d = e.target.closest && e.target.closest("#drop"); if (d) { e.preventDefault(); d.classList.add("over"); } });
  document.addEventListener("dragleave", (e) => { const d = e.target.closest && e.target.closest("#drop"); if (d) d.classList.remove("over"); });
  document.addEventListener("drop", (e) => { const d = e.target.closest && e.target.closest("#drop"); if (d) { e.preventDefault(); d.classList.remove("over"); for (const f of e.dataTransfer.files) if (!picked.some((p) => p.name === f.name && p.size === f.size)) picked.push(f); render(); } });
  window.addEventListener("hashchange", () => { closeModal(); render(); });
  document.addEventListener("rgn-theme", () => { if (R.page === "settings") render(); });

  /* ---------- start ---------- */
  (async () => {
    const who = await RGN.me();
    if (!who.user) { location.replace("login.html?next=teacher2.html"); return; }
    if (who.role !== "teacher") { view.innerHTML = `<div class="t2-card t2-pad" style="max-width:460px;margin:60px auto;text-align:center"><h1 style="font-size:24px">Teacher area</h1><p class="t2-muted">This page is only for the teacher.</p><a class="t2-btn pri" href="./">Go to the student page</a></div>`; $("#side").innerHTML = ""; return; }
    try { await loadAll(); }
    catch (err) { view.innerHTML = `<div class="t2-card t2-pad"><p class="t2-msg err">Could not load. ${esc(RGN.friendly(err))}</p><button class="t2-btn" onclick="location.reload()">Try again</button></div>`; return; }
    render();
    // coming back to the page: fresh numbers. Pages where you type (new homework, marking, reports, settings) only update the badges.
    if (window.RGNFresh) RGNFresh.onReturn(async () => {
      if ($(".t2-modal")) return;
      try { await loadAll(); } catch (e) { return; }
      if (["today", "homework", "past", "students"].includes(R.page) && !(document.activeElement && document.activeElement.id === "stq")) { const y = window.scrollY; R.keepScroll = true; render(); R.keepScroll = false; window.scrollTo(0, y); }
      else frame();
    });
  })();
})();

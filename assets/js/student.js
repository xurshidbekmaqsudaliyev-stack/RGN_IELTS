/* RGN_IELTS · student data shared by the new Home and Homework pages:
   homework with progress and first-attempt scores, homework cards, and the weekly rank helpers. */
(function () {
  "use strict";
  const esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const PAD = (n) => String(n).padStart(2, "0");
  const day = (iso, wd) => new Date(iso).toLocaleDateString("en-GB", wd === false ? { day: "numeric", month: "short" } : { weekday: "short", day: "numeric", month: "short" });

  /* every homework of the student's group, newest deadline last, with what the student has done */
  async function homework(who, IDX) {
    const { data: list, error } = await RGN.sb.from("assignments").select("*").order("due_at");
    if (error) return { error };
    const ids = (list || []).map((a) => a.id);
    const [at, w] = ids.length ? await Promise.all([
      RGN.sb.from("attempts").select("assignment_id, ex, score, total, created_at").in("assignment_id", ids).eq("student_id", who.user.id).order("created_at"),
      RGN.sb.from("writing").select("id, assignment_id, task, submitted_at, marked_at, marks").in("assignment_id", ids).eq("student_id", who.user.id),
    ]) : [{ data: [] }, { data: [] }];
    if (at.error || w.error) return { error: at.error || w.error };
    const items = await Promise.all((list || []).map(async (a) => {
      const reqs = await HW.reqsOf(a);
      const done = new Set(), firsts = {}; let last = null;
      (at.data || []).filter((x) => x.assignment_id === a.id).forEach((x) => {
        done.add(x.ex); if (!last || x.created_at > last) last = x.created_at;
        if (!firsts[x.ex] && x.total > 0) firsts[x.ex] = x.score / x.total;   // rows come oldest first
      });
      const wr = (w.data || []).filter((x) => x.assignment_id === a.id);
      wr.filter((x) => x.submitted_at).forEach((x) => { done.add("w:" + x.task); if (!last || x.submitted_at > last) last = x.submitted_at; });
      const st = HW.status(a, reqs, done, last);
      const sc = Object.values(firsts), pct = sc.length ? Math.round((100 * sc.reduce((s, v) => s + v, 0)) / sc.length) : null;
      const marked = wr.filter((x) => x.marked_at);
      let parts;
      if (a.kind === "extra") parts = { done: st.done, total: st.total, word: st.total === 1 ? "test" : "tests" };
      else {
        let rs = []; try { rs = HW.req(await HW.unitData(a.unit), a.sections || []); } catch (e) {}
        const secs = (a.sections || []).filter((s) => rs.some((r) => r.sec === s));
        parts = { done: secs.filter((s) => rs.filter((r) => r.sec === s).every((r) => done.has(r.key))).length, total: secs.length, word: secs.length === 1 ? "section" : "sections" };
      }
      const u = a.kind === "extra" ? null : (IDX.units.find((x) => x.no === a.unit) || { acc: "#888", topic: "" });
      const fs = a.kind === "extra" ? (a.files || []).filter((f) => f.req) : [];
      return {
        a, st, pct, parts, marked, u,
        title: a.kind === "extra" ? a.title : `Unit ${a.unit} · ${u.topic}`,
        href: a.kind === "extra" ? `extra.html?hw=${a.id}${marked.length ? "&w=" + marked[0].task : ""}` : `unit.html?u=${a.unit}&hw=${a.id}${marked.length ? "#s=" + (marked[0].task === "task1" ? "task1" : "writing") : ""}`,
        badge: a.kind === "extra" ? (fs.some((f) => f.type === "html") ? (a.files.some((f) => f.type === "audio") ? "🎧" : "🖥️") : "📎") : PAD(a.unit),
        color: a.kind === "extra" ? "#2E6F73" : RGNTheme.fill(u.acc),
        over: Date.now() > new Date(a.due_at).getTime(),
      };
    }));
    return { items };
  }
  const isOpen = (it) => ["new", "progress"].includes(it.st.code) || (it.st.code === "overdue" && it.a.allow_late);
  const isFinished = (it) => ["done", "late"].includes(it.st.code);

  function chip(it, noPct) {
    const c = it.st.code, p = it.pct != null && !noPct ? ` · ${it.pct}%` : "";
    if (c === "done") return `<span class="t2-chip ok">Done${p}</span>`;
    if (c === "late") return `<span class="t2-chip warn">Done late${p}</span>`;
    if (c === "overdue") return it.a.allow_late ? `<span class="t2-chip bad">Overdue · still open</span>` : `<span class="t2-chip bad">${it.st.done ? "Partly done" : "Missed"}</span>`;
    if (c === "progress") return `<span class="t2-chip sec">In progress</span>`;
    return `<span class="t2-chip">Not started</span>`;
  }
  function card(it) {
    const due = HW.fmtDue(it.a.due_at), c = it.st.code;
    const verb = isFinished(it) || (c === "overdue" && !it.a.allow_late) ? "Review" : c === "new" ? "Start" : "Continue";
    const fb = it.marked.length ? `<span class="fbk">✍️ Feedback ready · ${it.marked.map((x) => `${x.task === "task1" ? "Task 1" : "Task 2"}${x.marks && x.marks.overall != null ? " Band " + Number(x.marks.overall).toFixed(1) : ""}`).join(" · ")}</span>` : "";
    const w = it.parts.total ? Math.round((100 * it.parts.done) / it.parts.total) : 0;
    return `<a class="s2-hwc" href="${it.href}"><span class="num" style="background:${it.color}">${esc(it.badge)}</span>
      <span class="mid"><span class="t">${esc(it.title)}</span><span class="d" style="display:block">Due ${esc(due)}</span>
        <span class="p">${chip(it)}<span>${it.parts.done} of ${it.parts.total} ${it.parts.word} done</span>${fb}</span>
        ${isFinished(it) ? "" : `<span class="s2-bar" style="display:block"><i style="width:${w}%"></i></span>`}</span>
      <span class="t2-btn${verb === "Review" ? "" : " pri"} go">${verb}</span></a>`;
  }
  const ord = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
  const firstName = (s) => { const p = String(s || "").trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : p[0]; };

  window.RGNS = { esc, PAD, day, homework, isOpen, isFinished, chip, card, ord, firstName };
})();

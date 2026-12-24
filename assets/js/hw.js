/* RGN_IELTS · homework helpers shared by the homepage, unit pages and teacher area */
(function () {
  "use strict";
  // sections that can be set as homework, in unit order
  const SECTIONS = [
    { id: "vocab", title: "01 · Advanced Vocabulary (exercises 1A–1E)" },
    { id: "chunks", title: "02 · Language Chunks (2A–2B)" },
    { id: "writing", title: "03 · Writing Task 2 essay (sent to you)", task: "task2" },
    { id: "reading", title: "05 · Reading Passage" },
    { id: "essay", title: "06 · Band 9 essay: notice the language (6A)" },
    { id: "vcheck", title: "07 · Vocabulary Check", def: true },
    { id: "ccheck", title: "08 · Chunks Check", def: true },
    { id: "task1", title: "10 · Writing Task 1 (sent to you)", task: "task1", def: true },
  ];
  const short = { vocab: "Vocabulary", chunks: "Chunks", writing: "Writing Task 2", reading: "Reading", essay: "Band 9 essay", vcheck: "Vocabulary Check", ccheck: "Chunks Check", task1: "Writing Task 1" };

  /* what a student must complete: exercise ids, plus "w:task1" / "w:task2" for writing */
  function req(unit, sections) {
    const out = [];
    (unit.sections || []).forEach((s) => {
      if (!sections.includes(s.id)) return;
      (s.exercises || []).forEach((e) => out.push({ key: e.id, sec: s.id }));
      if (s.reading) out.push({ key: "5", sec: s.id });
      const def = SECTIONS.find((x) => x.id === s.id);
      if (def && def.task) out.push({ key: "w:" + def.task, sec: s.id });
    });
    return out;
  }

  function fmtDue(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + ", " +
      d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }

  /* status from the set of completed keys and the time of the last one */
  function status(a, reqs, doneKeys, lastAt) {
    const done = reqs.filter((r) => doneKeys.has(r.key)).length, total = reqs.length;
    const over = Date.now() > new Date(a.due_at).getTime();
    if (total && done === total) {
      const late = lastAt && new Date(lastAt) > new Date(a.due_at);
      return { code: late ? "late" : "done", label: late ? "Done late" : "Done ✓", done, total };
    }
    if (over) return { code: "overdue", label: done ? `Overdue · ${done}/${total}` : "Overdue", done, total };
    return { code: done ? "progress" : "new", label: done ? `In progress · ${done}/${total}` : "Not started", done, total };
  }

  const units = {};
  function unitData(n) {
    const p = String(n).padStart(2, "0");
    return units[n] || (units[n] = fetch(`data/units/unit${p}.json?v=${window.RGN_DV || ""}`).then((r) => r.json()));
  }

  /* ---------- extra homework files ---------- */
  function fileType(name, mime) {
    const n = String(name || "").toLowerCase(), m = String(mime || "");
    if (/\.html?$/.test(n) || m === "text/html") return "html";
    if (/\.(mp3|m4a|wav|ogg|aac|opus)$/.test(n) || m.startsWith("audio/")) return "audio";
    if (/\.pdf$/.test(n) || m === "application/pdf") return "pdf";
    if (/\.(png|jpe?g|gif|webp)$/.test(n) || m.startsWith("image/")) return "image";
    if (/\.(docx?|pptx?|xlsx?|odt|txt|rtf)$/.test(n)) return "doc";
    return "other";
  }
  const FILE = {
    html: { icon: "🖥️", label: "Interactive test", verb: "Start" },
    audio: { icon: "🎧", label: "Audio", verb: "Listen" },
    pdf: { icon: "📄", label: "PDF", verb: "Open" },
    image: { icon: "🖼️", label: "Picture", verb: "Open" },
    doc: { icon: "📝", label: "Document", verb: "Download" },
    other: { icon: "📎", label: "File", verb: "Download" },
  };
  /* audio goes with an interactive test (a listening) when there is one, so it is not a separate task */
  function markReqs(files) {
    const hasHtml = files.some((f) => f.type === "html");
    files.forEach((f, i) => { f.key = "f:" + i; f.req = !(hasHtml && f.type === "audio"); });
    return files.filter((f) => f.req).map((f) => f.key);
  }
  const pretty = (f) => (f.type === "html" ? f.name.replace(/\.html?$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim() : f.name);
  /* "2 interactive tests · PDF" */
  function fileSummary(fs) {
    const n = {}; fs.forEach((f) => (n[f.type] = (n[f.type] || 0) + 1));
    return Object.keys(n).map((t) => { const l = FILE[t].label; return n[t] > 1 ? `${n[t]} ${l === l.toUpperCase() ? l : l.toLowerCase()}s` : l; }).join(" · ");
  }
  const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");

  /* requirements of any homework, as [{key, label}] */
  async function reqsOf(a) {
    if (a.kind === "extra") return (a.files || []).filter((f) => f.req).map((f) => ({ key: f.key, label: pretty(f), file: f }));
    const u = await unitData(a.unit);
    return req(u, a.sections).map((r) => ({ key: r.key, label: r.key === "w:task1" ? "Writing Task 1" : r.key === "w:task2" ? "Writing Task 2" : r.key === "5" ? "Reading passage" : "Exercise " + r.key }));
  }
  const title = (a, units) => {
    if (a.kind === "extra") return a.title || "Extra homework";
    const u = units && units.find((x) => x.no === a.unit);
    return `Unit ${a.unit}${u ? " · " + u.topic : ""}`;
  };

  /* ---------- writing bands (IELTS: whole band per criterion, overall to the nearest 0.5) ---------- */
  const crit = (task) => [
    { k: "tr", t: task === "task1" ? "Task Achievement" : "Task Response" },
    { k: "cc", t: "Coherence & Cohesion" },
    { k: "lr", t: "Lexical Resource" },
    { k: "gra", t: "Grammatical Range & Accuracy" },
  ];
  function overall(m) {
    const v = ["tr", "cc", "lr", "gra"].map((k) => m && m[k]);
    if (v.some((x) => x == null || x === "")) return null;
    const avg = v.reduce((s, x) => s + +x, 0) / 4;
    return Math.round(avg * 2) / 2; // .25 rounds up to .5, .75 up to the next band
  }
  function marksHtml(task, m) {
    if (!m || m.overall == null) return "";
    return `<div class="bands">${crit(task).map((c) => `<span><small>${c.t}</small><b>${m[c.k]}</b></span>`).join("")}<span class="ov"><small>Overall</small><b>${Number(m.overall).toFixed(1)}</b></span></div>`;
  }

  /* ---------- uploaded writing tests ----------
     An uploaded writing test (an HTML file with Part/Task 1 and 2 and a box to type in) is shown as the
     site's own writing page, so the essays come to the teacher's Marking page. This reads the two tasks
     out of the file as plain text, plus the Task 1 picture. Not a writing test: null. */
  function writingSpec(html) {
    let d;
    try { d = new DOMParser().parseFromString(String(html || ""), "text/html"); } catch (e) { return null; }
    if (!d || !d.querySelector("textarea")) return null;
    // a listening or reading test has many answer boxes; a writing test has only the box to write in
    if (d.querySelectorAll('input:not([type="hidden"]):not([type="button"]):not([type="submit"]), select').length > 3) return null;
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
    const paras = (el) => {
      if (!el) return [];
      const c = el.cloneNode(true);
      c.querySelectorAll("script, style, img, svg, textarea, button").forEach((x) => x.remove());
      c.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
      const ps = Array.from(c.querySelectorAll("p, li, h1, h2, h3, h4")).filter((p) => !p.querySelector("p, li"));
      const out = (ps.length ? ps.map((p) => p.textContent) : [c.textContent]).join("\n").split(/\n+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
      return out;
    };
    const part = (n) => d.querySelector(`#part-${n}, #part${n}, #task-${n}, #task${n}, [data-part="${n}"], [data-task="${n}"]`);
    const head = (n) => d.querySelector(`#part-header-${n}, #task-header-${n}`);
    const tasks = {};
    [1, 2].forEach((n) => {
      const el = part(n); if (!el) return;
      const pr = el.querySelector(".task-prompt, .prompt, .question") || el;
      const img = el.querySelector("img"), src = img ? String(img.getAttribute("src") || "") : "";
      const prompt = paras(pr);
      if (!prompt.length) return;
      // the lines around the question (Write about the following topic: / Give reasons for your answer ...)
      const around = pr === el ? [] : paras(el).filter((x) => !prompt.includes(x));
      const before = [], after = []; let seen = false;
      const all = paras(el);
      all.forEach((x) => { if (prompt.includes(x)) seen = true; else (seen ? after : before).push(x); });
      const hd = paras(head(n)).filter((x) => !/^(part|task)\s*\d$/i.test(x));
      tasks["task" + n] = {
        time: hd.join(" "), before: around.length ? before : [], prompt, after: around.length ? after : [],
        img: /^(https:\/\/|data:image\/)/i.test(src) ? src : "", alt: img ? String(img.getAttribute("alt") || "") : "",
        min: n === 1 ? 150 : 250,
      };
    });
    if (!tasks.task1 && !tasks.task2) return null;
    if (!/\bwords?\b/i.test(JSON.stringify(tasks)) && !/writ/i.test(txt(d.querySelector("title")))) return null;
    return { tasks, title: txt(d.querySelector("title")), store: { task1: "ielts-writing-part-1", task2: "ielts-writing-part-2" } };
  }
  /* which uploaded file of an extra homework is its writing test: files called Writing first */
  const writingCache = {};
  async function findWritingFile(a, sb) {
    if (!a || a.kind !== "extra") return null;
    if (writingCache[a.id] !== undefined) return writingCache[a.id];
    const html = (a.files || []).map((f, i) => ({ f, i })).filter((x) => x.f.type === "html");
    const order = html.filter((x) => /writ/i.test(x.f.name)).concat(html.filter((x) => !/writ/i.test(x.f.name) && !/listen|read/i.test(x.f.name) && (x.f.size || 0) < 200000));
    let found = null;
    for (const x of order) {
      try {
        const { data, error } = await sb.storage.from("homework").download(x.f.path);
        if (error) continue;
        const spec = writingSpec(await data.text());
        if (spec) { found = { file: x.f, index: x.i, spec }; break; }
      } catch (e) {}
    }
    writingCache[a.id] = found;
    return found;
  }

  window.HW = { SECTIONS, short, req, fmtDue, status, unitData, fileType, FILE, markReqs, fmtSize, pretty, fileSummary, reqsOf, title, crit, overall, marksHtml, writingSpec, findWritingFile };
})();

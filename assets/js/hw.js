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
    return units[n] || (units[n] = fetch(`data/units/unit${p}.json`).then((r) => r.json()));
  }

  window.HW = { SECTIONS, short, req, fmtDue, status, unitData };
})();

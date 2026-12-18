/* RGN_IELTS · smartboard lesson
   One task per slide on a 1600×900 stage that scales to fit the screen.
   → / Space / PageDown / click "Next": reveal the next answer, then go to the next slide.
   ← / PageUp: previous slide.  A: reveal all.  F: full screen.  M: slide menu.  B: black screen. */
(function () {
  "use strict";
  const CFG = window.RGN_CONFIG;
  const q = new URLSearchParams(location.search);
  const UNO = Math.max(1, Math.min(21, parseInt(q.get("u") || "1", 10) || 1));
  const PAD = String(UNO).padStart(2, "0");
  const LET = "ABCDEFGHIJKLMNOP";
  const $ = (s, e) => (e || document).querySelector(s);
  const $$ = (s, e) => Array.from((e || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let U, slides = [], cur = 0, A = {};       // A[ex][item] = {show, note, extra}
  const stage = $("#stage"), slideEl = $("#slide");

  /* ---------- scale the 1600×900 stage to the window ---------- */
  function fit() {
    const s = Math.min(innerWidth / 1600, innerHeight / 900);
    stage.style.transform = `scale(${s})`;
    stage.style.left = (innerWidth - 1600 * s) / 2 + "px";
    stage.style.top = (innerHeight - 900 * s) / 2 + "px";
  }
  addEventListener("resize", fit); fit();

  /* ---------- answers (from the database, cached for offline use) ---------- */
  const CACHE = "rgn:lesson-answers:" + PAD;
  async function loadAnswers(exIds) {
    try { A = JSON.parse(localStorage.getItem(CACHE) || "{}"); } catch (e) {}
    const got = await Promise.all(exIds.map(async (ex) => {
      try {
        const { data: j, error } = await RGN.sb.rpc("check_answers", { p_unit: UNO, p_ex: ex, p_responses: {} });
        if (error) throw error;
        A[ex] = j.items || {};
        return true;
      } catch (e) { return false; }
    }));
    try { localStorage.setItem(CACHE, JSON.stringify(A)); } catch (e) {}
    if (got.some((x) => !x) && !Object.keys(A).length) toast("Answers could not be loaded. Check the internet connection.");
    fillAnswers();
  }
  const ansOf = (ex, k) => (A[ex] && A[ex][k]) || null;

  /* reveal placeholders: <span class="rv" data-ex data-k data-f> */
  function rv(ex, k, f, cls, kind) { return `<span class="rv${cls ? " " + cls : ""}" data-ex="${ex}" data-k="${k}"${f ? ` data-f="${f}"` : ""} data-kind="${kind || "gap"}"></span>`; }
  const FMT = {
    letter1A: (a) => { const o = (findEx("1A").options || []).find((o) => o.t === a.show); return o ? o.v : a.show; },
    letter2B: (a) => { const o = (findEx("2B").options || []).find((o) => o.t === a.show); return o ? o.v : a.show; },
    model: (a) => a.show,
  };
  function fillAnswers() {
    $$(".rv[data-ex]").forEach((el) => {
      const a = ansOf(el.dataset.ex, el.dataset.k);
      if (el.classList.contains("pick")) return;
      el.innerHTML = a ? (el.dataset.f ? FMT[el.dataset.f](a) : a.show) : "—";
    });
  }
  function reveal(el) {
    if (!el || el.classList.contains("on")) return false;
    el.classList.add("on");
    if (el.classList.contains("pick")) {
      const a = ansOf(el.dataset.ex, el.dataset.k);
      $$(".o", el).forEach((o) => o.classList.toggle("right", !!a && o.textContent.trim() === a.show));
    }
    if (el.dataset.ex === "5") evidence(el.dataset.k);
    return true;
  }

  /* ---------- slide builders ---------- */
  const findEx = (id) => { for (const s of U.sections) for (const e of s.exercises || []) if (e.id === id) return e; return {}; };
  const sec = (id) => U.sections.find((s) => s.id === id);
  const add = (section, label, html, opts) => slides.push(Object.assign({ section, label, html }, opts || {}));
  const gaps = (html, ex, item, numbered) => html.replace(/\{\{(g|\d+)\}\}/g, (m, g) => g === "g" ? rv(ex, item) : `<span class="gn">(${g})</span> ${rv(ex, g)}`);
  const exHead = (e) => `<div class="exh"><span class="code">${e.id}</span><h2>${e.title}</h2></div>${e.instr ? `<p class="instr">${e.instr}</p>` : ""}`;
  const boxHtml = (b) => b ? `<div class="box">${b.map((w) => `<span>${w}</span>`).join("")}</div>` : "";
  const secTitle = (s, extra) => add(s.title, "Section " + s.num, `<div class="sl center title"><div class="num">${String(s.num).padStart(2, "0")}</div><h1>${s.title}</h1><p>${s.sub}</p>${extra || ""}</div>`);

  function exSlide(sname, e) {
    let body = "";
    if (e.kind === "select") {
      const opts = e.options.slice().sort((a, b) => a.v.localeCompare(b.v));
      const two = e.id === "2B";
      body = `<div class="cols"><ol class="items">${e.items.map((it) => `<li><span class="n">${it.n}</span><span>${it.p} &nbsp;${rv(e.id, it.n, e.id === "1A" ? "letter1A" : "letter2B", "", "letter")}</span></li>`).join("")}</ol>
        <div class="lbox" style="align-self:start;font-size:${two ? 19 : 20}px">${opts.map((o) => `<div><b>${o.v}</b>${o.t}</div>`).join("")}</div></div>`;
    } else if (e.kind === "gaptext") {
      body = boxHtml(e.box) + `<div class="para">${gaps(e.text, e.id)}</div>`;
    } else if (e.kind === "gaps") {
      const many = e.items.length > 8;
      body = boxHtml(e.box) + `<ol class="items" style="font-size:${many ? 21 : 23}px">${e.items.map((it) => `<li><span class="n">${it.n}</span><span>${gaps(it.p, e.id, it.n)}${it.tag ? `<span class="tag">${it.tag}</span>` : ""}</span></li>`).join("")}</ol>`;
    } else if (e.kind === "choice") {
      body = `<ol class="items">${e.items.map((it) => `<li><span class="n">${it.n}</span><span>${it.pre} <span class="rv pick" data-ex="${e.id}" data-k="${it.n}">${it.opts.map((o) => `<span class="o">${o}</span>`).join("/")}</span> ${it.post}</span></li>`).join("")}</ol>`;
    } else if (e.kind === "open") {
      body = `<ol class="items" style="font-size:21px">${e.items.map((it) => `<li><span class="n">${it.n}</span><span style="flex:1"><span class="orig">${it.p}${it.use ? ` <span class="use">→ use: ${it.use}</span>` : ""}</span>${rv(e.id, it.n, "model", "blk", "model")}</span></li>`).join("")}</ol>`;
    }
    add(sname, e.id + " · " + e.title, `<div class="sl">${exHead(e)}<div class="scroll">${body}</div></div>`);
  }

  function build() {
    const S1 = sec("vocab"), S2 = sec("chunks"), S3 = sec("writing"), S4 = sec("speaking"), S5 = sec("reading"), S6 = sec("essay");
    const p1 = U.sections.filter((s) => s.part === 1);
    add("Start", "Unit " + U.no, `<div class="sl center title"><div class="kick">IELTS Academic · Lexical Resource · Unit ${PAD}</div><h1>${U.topic}<span style="color:var(--acc)">.</span></h1><p>Band 6.0 → 7.0+ · Classwork</p>
      <div class="outline">${p1.map((s) => `<div><b>${String(s.num).padStart(2, "0")}</b>${s.title}</div>`).join("")}</div></div>`);

    // 1 · vocabulary
    secTitle(S1);
    // all the words on one scrolling page, like the worksheet table (scroll, or ↓ / ↑; tap a row to highlight it)
    let vn = 0;
    const vrows = S1.vocab.map((g) => `<tbody><tr class="vg"><td colspan="4">${g.group} · ${g.items.length}</td></tr>${g.items.map((v) => `<tr class="vr">
        <td class="vn">${++vn}</td>
        <td class="vw"><b>${v.w}</b><button class="say" data-say="${esc(v.w)}" aria-label="Listen">🔊</button><span class="ipa">${v.ipa}</span><span class="vc">+ ${v.c}</span></td>
        <td class="vd">${v.d}</td><td class="ve">${v.e}</td></tr>`).join("")}</tbody>`).join("");
    add(S1.title, "All words", `<div class="sl vsl"><div class="vhead"><div><div class="kick">Section 01 · Advanced Vocabulary</div><div class="h1">${vn} words for this unit</div></div>
      <div class="vtip">Scroll, or press ↓ / ↑ · tap a row to highlight it</div></div>
      <div class="vscroll"><table class="vtab"><thead><tr><th>#</th><th>Word</th><th>Definition</th><th>Example</th></tr></thead>${vrows}</table></div></div>`);
    (S1.exercises || []).forEach((e) => exSlide(S1.title, e));

    // 2 · chunks
    secTitle(S2);
    let cn = 0;
    const crows = S2.chunks.map((g) => `<tbody><tr class="vg"><td colspan="4">${g.group} · ${g.items.length}</td></tr>${g.items.map((c) => `<tr class="vr">
        <td class="vn">${++cn}</td><td class="vw"><b>${c.c}</b></td><td class="vd">${c.m}</td><td class="ve">${c.e}</td></tr>`).join("")}</tbody>`).join("");
    add(S2.title, "All chunks", `<div class="sl vsl"><div class="vhead"><div><div class="kick">Section 02 · Advanced Language Chunks</div><div class="h1">${cn} chunks for this unit</div></div>
      <div class="vtip">Scroll, or press ↓ / ↑ · tap a row to highlight it</div></div>
      <div class="vscroll"><table class="vtab ch"><thead><tr><th>#</th><th>Chunk</th><th>Meaning / function</th><th>Example</th></tr></thead>${crows}</table></div></div>`);
    (S2.exercises || []).forEach((e) => exSlide(S2.title, e));

    // 3 · writing task 2
    secTitle(S3);
    const W = S3.writing;
    add(S3.title, "The task", `<div class="sl center"><div class="task" style="text-align:left"><div class="lab">WRITING TASK 2 · 40 MINUTES</div>
      <p class="q">${W.q}</p><p class="q" style="font-size:30px">${W.qq}</p><p class="small">Give reasons for your answer and include any relevant examples from your own knowledge or experience. Write at least 250 words.</p></div></div>`);
    add(S3.title, "Analyse the question", `<div class="sl"><div class="kick">Section 03 · Step 1</div><div class="h1">Analyse the question</div><p class="sub">${W.q}</p>
      <div class="guide" data-guide></div></div>`, { guide: true });
    add(S3.title, "Plan together", `<div class="sl"><div class="kick">Section 03 · Step 2</div><div class="h1">Ideas and paragraph plan</div><p class="sub">Brainstorm ideas for and against, then decide your position.</p>
      <div class="grid2" style="margin-bottom:16px"><div class="plan4" style="grid-template-columns:1fr;min-height:150px"><div>Ideas FOR</div></div><div class="plan4" style="grid-template-columns:1fr;min-height:150px"><div>Ideas AGAINST</div></div></div>
      <div class="plan4"><div>Introduction</div><div>Body 1</div><div>Body 2</div><div>Conclusion</div></div></div>`);
    add(S3.title, "Checklist", `<div class="sl"><div class="kick">Section 03 · Step 3</div><div class="h1">Language checklist</div><p class="sub">Tick each one as you use it in your essay.</p>
      <div class="checks">${["3 nouns from Section 1", "3 chunks from Section 2", "2 verbs + their collocations", "1 concession (Admittedly, … / While …)", "2 adjectives / adverbs", "1 specific, well-developed example"].map((c) => `<div>${c}</div>`).join("")}</div>
      <div style="margin-top:26px"><button class="tbtn" data-start="2400">Start 40:00 writing timer</button></div></div>`);

    // 4 · speaking
    secTitle(S4);
    const Sp = S4.speaking;
    add(S4.title, "How to answer", `<div class="sl center"><div class="h1">Answer · Explain · Extend</div><p class="sub">1–2 minutes per question</p>
      <div class="steps" style="text-align:left;max-width:1300px"><div><b>1 · Answer</b>Give a direct opinion in the first sentence.</div><div><b>2 · Explain</b>Add a reason using a chunk from Section 2.</div><div><b>3 · Extend</b>Give an example, or a contrast with another view.</div></div></div>`);
    Sp.cards.forEach((c, i) => {
      add(S4.title, "Q" + (i + 1), `<div class="sl spk" style="justify-content:center"><div class="kick">Speaking Part 3 · Question ${i + 1} of ${Sp.cards.length}</div>
        <div class="q">${c.q}</div><div class="use" style="font-size:18px;margin-bottom:10px">TRY TO USE</div><div class="chips">${c.use.map((u) => `<span>${u}</span>`).join("")}</div>
        <div><button class="tbtn" data-start="120">Start 2:00 timer</button></div></div>`);
      const m = c.model || (i + 1 === Sp.model_q ? Sp.model : "");
      if (m) add(S4.title, "Band 9 · Q" + (i + 1), `<div class="sl"><div class="kick">Band 9 sample answer · Q${i + 1}</div><div class="h1" style="font-size:34px">${c.q}</div>
        <div class="model" style="margin-top:12px"><span class="rv blk" data-txt style="font-family:var(--serif);font-size:25px;line-height:1.7">${m}</span></div></div>`);
    });

    // 5 · reading (split screen)
    secTitle(S5, `<div style="margin-top:26px"><button class="tbtn" data-start="1200" data-goto-next>Start 20:00 and open the passage</button></div>`);
    add(S5.title, "Passage and questions", readingHtml(S5.reading), { reading: true });

    // 6 · essay
    secTitle(S6);
    const E = S6.essay, half = Math.ceil(E.paras.length / 2);
    [E.paras.slice(0, half), E.paras.slice(half)].forEach((ps, i) => add(S6.title, `Essay (${i + 1}/2)`, `<div class="sl"><div class="kick">Band 9 model answer · part ${i + 1} of 2</div>
      <div class="legend2"><b class="v">bold</b> = unit vocabulary · <u class="c">highlighted</u> = unit chunk · ${E.words} words</div>
      <div class="scroll essay">${ps.map((p) => `<p>${p}</p>`).join("")}</div></div>`));
    add(S6.title, "Why Band 9", `<div class="sl"><div class="kick">Examiner commentary</div><div class="h1">Why this is Band 9</div>
      <div class="grid2" style="margin-top:12px">${E.comments.map((c) => `<div class="card"><h4>${c.t} · 9</h4><p>${c.c}</p></div>`).join("")}</div></div>`);
    (S6.exercises || []).forEach((e) => exSlide(S6.title, e));

    add("End", "Homework", `<div class="sl center title"><div class="kick">Well done</div><h1 style="font-size:64px">Homework</h1>
      <p>Sections 07–10 on the website: Vocabulary Check · Chunks Check · Task 2 Bank · Writing Task 1</p>
      <div class="qr"><img src="data/units/unit${PAD}-qr.svg" alt="QR code for this unit on the website"><div><p><b>Scan to open Unit ${U.no}</b></p><p style="font-size:19px;color:var(--muted)">xurshidbekmaqsudaliyev-stack.github.io/RGN_IELTS</p></div></div></div>`);
  }

  /* reading slide */
  function readingHtml(R) {
    const paras = R.paras.map((p, i) => `<p data-para="${i + 1}">${R.labelled ? `<span class="pl2">${LET[i]}</span>` : ""}${p}</p>`).join("");
    const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
    const qs = R.groups.map((g) => {
      const s = g.start, e = g.end, t = g.type;
      let h = `<div class="qh">Questions ${s}–${e}</div><div class="instr">${g.instr}</div>`;
      const li = (n, inner) => `<li><span class="n">${n}</span><span style="flex:1">${inner}</span></li>`;
      if (t === "tfng" || t === "ynng") {
        h += `<div class="legend">${(t === "tfng" ? ["TRUE", "FALSE", "NOT GIVEN"] : ["YES", "NO", "NOT GIVEN"]).join(" · ")}</div>`;
        h += `<ol class="items">${g.items.map((x, i) => li(s + i, `${x}<br>${rv("5", s + i, "", "", t === "tfng" ? "tf" : "yn")}`)).join("")}</ol>`;
      } else if (t === "headings") {
        h += `<div class="lbox">${g.options.map((o, i) => `<div><b>${ROMAN[i]}</b>${o}</div>`).join("")}</div><ol class="items">${g.items.map((x, i) => li(s + i, `${x} ${rv("5", s + i, "", "", "letter")}`)).join("")}</ol>`;
      } else if (t === "features" || t === "endings") {
        h += `<div class="lbox">${g.options.map((o, i) => `<div><b>${LET[i]}</b>${o}</div>`).join("")}</div><ol class="items">${g.items.map((x, i) => li(s + i, `${x} ${rv("5", s + i, "", "", "letter")}`)).join("")}</ol>`;
      } else if (t === "matchinfo") {
        h += `<ol class="items">${g.items.map((x, i) => li(s + i, `${x.replace(/_{4,}/g, "…")} ${rv("5", s + i, "", "", "letter")}`)).join("")}</ol>`;
      } else if (t === "mcq") {
        h += `<ol class="items">${g.items.map(([stem, opts], i) => li(s + i, `${stem}<div style="font-size:18px">${opts.map((o, j) => `<div><b>${LET[j]}</b> ${o}</div>`).join("")}</div>${rv("5", s + i, "", "", "letter")}`)).join("")}</ol>`;
      } else if (t === "sentcomp") {
        h += `<ol class="items">${g.items.map((x, i) => li(s + i, x.replace(/_{4,}/g, rv("5", s + i)))).join("")}</ol>`;
      } else if (t === "notes") {
        h += `<div class="notes"><h5>${g.title}</h5>${g.lines.map(([hd, tx]) => hd ? `<div class="nh">${hd}</div>` : `<div class="ni">• ${gaps(tx, "5")}</div>`).join("")}</div>`;
      } else if (t === "table") {
        h += `<div class="notes"><h5>${g.title}</h5><table class="rtab"><tr>${g.header.map((c) => `<th>${c}</th>`).join("")}</tr>${g.rows.map((r) => `<tr>${r.map((c) => `<td>${gaps(c, "5")}</td>`).join("")}</tr>`).join("")}</table></div>`;
      } else if (t === "summary") {
        h += `<div class="notes"><h5>${g.title}</h5><p>${gaps(g.text, "5")}</p></div>${g.options ? `<div class="lbox">${g.options.map((o, i) => `<div><b>${LET[i]}</b>${o}</div>`).join("")}</div>` : ""}`;
      }
      return h;
    }).join("");
    return `<div class="rd"><div class="pl" id="rdl"><div class="passage"><h3>${R.title}</h3>${R.subtitle ? `<div class="psub">${R.subtitle}</div>` : ""}${paras}</div></div>
      <div class="pr">${qs}</div></div>`;
  }

  /* evidence in the passage for one reading answer */
  function evidence(k) {
    const left = $("#rdl"), a = ansOf("5", k); if (!left || !a) return;
    const note = a.note || "", paras = $$("p[data-para]", left);
    const pm = note.match(/Para(?:graph)?s?\s*(\d+|[A-Z])\b/);
    let scope = paras;
    if (pm) { const i = /\d/.test(pm[1]) ? +pm[1] - 1 : LET.indexOf(pm[1]); if (paras[i]) scope = [paras[i]]; }
    const qm = note.match(/[‘“]([\s\S]{8,}?)[’”](?=[\s.,;:)]|$)/);
    const pieces = qm ? qm[1].split(/\s*(?:…|\.\.\.)\s*/).sort((x, y) => y.length - x.length) : [];
    if (!pieces.length && a.show && a.show.length > 1 && !/^(true|false|not given|yes|no)$/i.test(a.show)) pieces.push(a.show);
    for (const piece of pieces) for (const p of scope) {
      const m = markText(p, piece.replace(/[.,;:]+$/, ""));
      if (m) { m.scrollIntoView({ block: "center", behavior: "smooth" }); m.classList.add("flash"); return; }
    }
  }
  function markText(el, needle) {
    const nq = (t) => t.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").toLowerCase();
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const nodes = []; let all = "", n;
    while ((n = w.nextNode())) { if (n.parentElement.closest(".pl2")) continue; nodes.push([n, all.length]); all += n.nodeValue; }
    const hay = nq(all), nd = nq(needle).trim(); if (!nd) return null;
    let i = -1, from = 0;
    while ((from = hay.indexOf(nd, from)) >= 0) { const a = hay[from - 1] || " ", b = hay[from + nd.length] || " "; if (!/[a-z0-9]/.test(a) && !/[a-z0-9]/.test(b)) { i = from; break; } if (i < 0 && nd.includes(" ")) i = from; from++; }
    if (i < 0) return null;
    const at = (pos) => { for (let k = nodes.length - 1; k >= 0; k--) if (nodes[k][1] <= pos) return [nodes[k][0], pos - nodes[k][1]]; };
    const r = document.createRange(); const [sn, so] = at(i), [en, eo] = at(i + nd.length - 1);
    r.setStart(sn, so); r.setEnd(en, eo + 1);
    const m = document.createElement("mark"); m.className = "ev";
    try { r.surroundContents(m); } catch (e) { m.appendChild(r.extractContents()); r.insertNode(m); }
    return m;
  }

  /* ---------- showing slides ---------- */
  const rendered = {};
  function show(i) {
    cur = Math.max(0, Math.min(slides.length - 1, i));
    const s = slides[cur];
    if (!rendered[cur]) {
      const d = document.createElement("div"); d.className = "slot"; d.innerHTML = s.html; rendered[cur] = d;
      if (s.guide) {
        const g = ansOf("3", "guide"), rows = g && g.extra && g.extra.rows ? g.extra.rows : [];
        $("[data-guide]", d).innerHTML = rows.map(([k, v]) => `<div class="k">${k}</div><span class="rv blk" data-txt>${v}</span>`).join("") || `<div class="k">Guide not available.</div>`;
      }
    }
    slideEl.innerHTML = ""; slideEl.appendChild(rendered[cur]);
    fillAnswers();
    if (together) addControls(rendered[cur]);
    $("#chk").hidden = !together || !$(".rv[data-ex]", slideEl);
    autoFit();
    $("#secname").textContent = s.section + " · " + s.label;
    $("#count").textContent = `${cur + 1} / ${slides.length}`;
    $("#bar").style.width = ((cur + 1) / slides.length) * 100 + "%";
    $("#prev").disabled = cur === 0;
    paintNav();
    history.replaceState(null, "", "#" + (cur + 1));
    $("#menu").hidden = true;
  }
  function autoFit() {
    $$(".scroll", slideEl).forEach((el) => {
      const kids = Array.from(el.children); let z = 1;
      kids.forEach((c) => (c.style.zoom = ""));
      while (el.scrollHeight > el.clientHeight + 2 && z > 0.7) { z -= 0.04; kids.forEach((c) => (c.style.zoom = z)); }
    });
  }
  const pending = () => $$(".rv:not(.on)", slideEl).length;
  function next() {
    const r = $(".rv:not(.on)", slideEl);
    if (r) { reveal(r); show2(); return; }
    if (cur < slides.length - 1) show(cur + 1);
  }
  /* two buttons: Reveal shows the next hidden answer; Next always goes to the next slide */
  function paintNav() {
    const all = $$(".rv", slideEl).length, n = pending(), rb = $("#rev");
    rb.hidden = !all;
    rb.disabled = !n;
    rb.textContent = n ? `Reveal · ${n}` : "All shown";
    $("#next").textContent = cur === slides.length - 1 ? "End" : "Next ›";
    $("#next").disabled = cur === slides.length - 1;
  }
  function show2() { paintNav(); }
  function revealOne() { const r = $(".rv:not(.on)", slideEl); if (r) reveal(r); paintNav(); }
  function goNext() { if (cur < slides.length - 1) show(cur + 1); }
  function revealAll() { $$(".rv:not(.on)", slideEl).forEach(reveal); show2(); }

  /* ---------- answer together: students type or tap their answers on the board ---------- */
  let together = false;
  function addControls(root) {
    $$(".rv[data-ex]", root).forEach((r) => {
      if (r.classList.contains("pick")) { r.classList.add("tgp"); return; }
      if (r.previousElementSibling && r.previousElementSibling.classList.contains("tgc")) return;
      const kind = r.dataset.kind, k = r.dataset.k, ex = r.dataset.ex;
      let html;
      if (kind === "tf" || kind === "yn") {
        const C = kind === "tf" ? ["TRUE", "FALSE", "NOT GIVEN"] : ["YES", "NO", "NOT GIVEN"];
        html = `<span class="tgc tgb" data-ex="${ex}" data-k="${k}">${C.map((c) => `<button type="button" data-v="${c}">${c}</button>`).join("")}</span>`;
      } else if (kind === "model") {
        html = `<textarea class="tgc tgi tgm" data-ex="${ex}" data-k="${k}" rows="1" placeholder="Students' answer…"></textarea>`;
      } else {
        html = `<input class="tgc tgi${kind === "letter" ? " tgl" : ""}" data-ex="${ex}" data-k="${k}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${kind === "letter" ? "?" : "type…"}">`;
      }
      r.insertAdjacentHTML("beforebegin", html);
    });
  }
  function removeControls(root) { $$(".tgc", root).forEach((c) => c.remove()); $$(".tgp", root).forEach((p) => { p.classList.remove("tgp"); $$(".o", p).forEach((o) => o.classList.remove("sel", "ok", "bad")); }); }
  function setTogether(v) {
    together = v;
    document.body.classList.toggle("tgmode", v);
    $("#tg").classList.toggle("on", v);
    $("#chk").hidden = !v;
    Object.values(rendered).forEach((d) => (v ? addControls(d) : removeControls(d)));
    autoFit(); show2();
  }
  async function checkSlide() {
    const by = {};
    $$(".tgc", slideEl).forEach((c) => {
      const ex = c.dataset.ex, k = c.dataset.k;
      const v = c.matches(".tgb") ? (($(".sel", c) || {}).dataset || {}).v || "" : c.value;
      (by[ex] = by[ex] || {})[k] = v;
    });
    $$(".tgp", slideEl).forEach((p) => { const sel = $(".o.sel", p); (by[p.dataset.ex] = by[p.dataset.ex] || {})[p.dataset.k] = sel ? sel.textContent.trim() : ""; });
    const exs = Object.keys(by); if (!exs.length) { toast("There is nothing to check on this slide."); return; }
    let score = 0, total = 0;
    try {
      for (const ex of exs) {
        const { data, error } = await RGN.sb.rpc("check_answers", { p_unit: UNO, p_ex: ex, p_responses: by[ex] });
        if (error) throw error;
        Object.entries(data.items || {}).forEach(([k, r]) => {
          if (!(k in by[ex]) || r.ok === null || r.ok === undefined) return;
          total++; if (r.ok) score++;
          const c = slideEl.querySelector(`.tgc[data-ex="${ex}"][data-k="${k}"]`);
          if (c) { c.classList.remove("ok", "bad"); c.classList.add(r.ok ? "ok" : "bad"); }
          const p = slideEl.querySelector(`.tgp[data-ex="${ex}"][data-k="${k}"]`);
          if (p) { const sel = $(".o.sel", p); if (sel) { sel.classList.remove("ok", "bad"); sel.classList.add(r.ok ? "ok" : "bad"); } }
        });
      }
      toast(total ? `${score} / ${total} correct${score === total ? " · excellent!" : " · reveal the answers or try again"}` : "Compare with the model answers: press Reveal all.");
    } catch (e) { toast("Could not check. Check the internet connection."); }
  }
  function clearSlide() { delete rendered[cur]; show(cur); }

  /* ---------- timer ---------- */
  /* current time in the bottom bar */
  function paintNow() {
    const el = $("#now"); if (!el) return;
    const d = new Date();
    el.innerHTML = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}<small>${d.toLocaleDateString("en-GB", { weekday: "short" })}</small>`;
  }
  paintNow(); setInterval(paintNow, 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) paintNow(); });

  /* counted from the clock, so it stays right when the tab is in the background or the laptop is busy */
  let tLeft = 0, tId = null, tEnd = 0;
  function startTimer(sec) {
    clearInterval(tId); tEnd = Date.now() + sec * 1000; tLeft = sec; const c = $("#clock"); c.classList.add("run"); c.classList.remove("end");
    try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); } catch (e) {}
    const draw = () => {
      tLeft = Math.max(0, Math.ceil((tEnd - Date.now()) / 1000));
      if (tLeft <= 0) { clearInterval(tId); c.textContent = "Time!"; c.classList.remove("run"); c.classList.add("end"); beep(); return; }
      c.textContent = `${Math.floor(tLeft / 60)}:${String(tLeft % 60).padStart(2, "0")}`;
    };
    draw(); tId = setInterval(draw, 250);
  }
  function stopTimer() { clearInterval(tId); tLeft = 0; const c = $("#clock"); c.textContent = "⏱ Timer"; c.classList.remove("run", "end"); }
  let AC = null;
  function beep() { try { const a = AC || new (window.AudioContext || window.webkitAudioContext)(); [0, .35, .7].forEach((t) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.25, a.currentTime + t); o.start(a.currentTime + t); o.stop(a.currentTime + t + .22); }); } catch (e) {} }

  function speak(t) { try { const u = new SpeechSynthesisUtterance(t); u.lang = "en-GB"; u.rate = .85; const v = speechSynthesis.getVoices().find((v) => /en-GB/i.test(v.lang)); if (v) u.voice = v; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {} }
  function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => (el.hidden = true), 3500); }
  function fullscreen() { const d = document; if (!d.fullscreenElement) d.documentElement.requestFullscreen && d.documentElement.requestFullscreen().catch(() => {}); else d.exitFullscreen(); }

  function menu() {
    const m = $("#menu");
    if (!m.hidden) { m.hidden = true; return; }
    const firsts = []; slides.forEach((s, i) => { if (!firsts.length || firsts[firsts.length - 1].section !== s.section) firsts.push({ section: s.section, i, n: 0 }); firsts[firsts.length - 1].n++; });
    const th = window.RGNTheme ? window.RGNTheme.get() : "auto";
    m.innerHTML = `<div class="thm">Appearance ${["light", "dark", "auto"].map((v) => `<button data-thm="${v}" class="${th === v ? "on" : ""}">${v === "light" ? "☀ Light" : v === "dark" ? "☾ Dark" : "Auto"}</button>`).join("")}<span style="font-size:14px;font-weight:500">or press D</span></div>
      <h3>Jump to a section</h3><div class="mgrid">${firsts.map((f) => `<button data-go="${f.i}" class="${cur >= f.i && cur < f.i + f.n ? "cur" : ""}">${f.section}<small>${f.n} slides</small></button>`).join("")}</div>`;
    m.hidden = false;
  }

  /* ---------- input ---------- */
  document.addEventListener("input", (e) => { if (e.target.classList && e.target.classList.contains("tgc")) e.target.classList.remove("ok", "bad"); });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches && e.target.matches("input,textarea")) { if (e.key === "Enter" && together) { e.preventDefault(); const all = $$(".tgi", slideEl); const n = all[all.indexOf(e.target) + 1]; if (n) n.focus(); else checkSlide(); } return; }
    const k = e.key;
    const vs = $(".vscroll", slideEl);
    if (vs && (k === "ArrowDown" || k === "ArrowUp")) { e.preventDefault(); vs.scrollBy({ top: (k === "ArrowDown" ? 1 : -1) * vs.clientHeight * 0.45, behavior: "smooth" }); return; }
    if (["ArrowRight", "PageDown", " ", "Enter", "ArrowDown"].includes(k)) { e.preventDefault(); next(); }
    else if (["ArrowLeft", "PageUp", "Backspace", "ArrowUp"].includes(k)) { e.preventDefault(); show(cur - 1); }
    else if (k === "Home") show(0); else if (k === "End") show(slides.length - 1);
    else if (k === "a" || k === "A") revealAll();
    else if (k === "f" || k === "F") fullscreen();
    else if (k === "m" || k === "M") menu();
    else if ((k === "d" || k === "D") && window.RGNTheme) window.RGNTheme.set(window.RGNTheme.isDark() ? "light" : "dark");
    else if (k === "b" || k === "B" || k === ".") $("#black").hidden = !$("#black").hidden;
    else if (k === "Escape") { $("#menu").hidden = true; $("#tpop").hidden = true; }
  });
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!$("#black").hidden) { $("#black").hidden = true; return; }
    const thb = t.closest("[data-thm]"); if (thb && window.RGNTheme) { window.RGNTheme.set(thb.dataset.thm); $$("[data-thm]").forEach((x) => x.classList.toggle("on", x === thb)); return; }
    const tb = t.closest(".tgb button");
    if (tb) { $$("button", tb.parentElement).forEach((b) => b.classList.toggle("sel", b === tb)); tb.parentElement.classList.remove("ok", "bad"); return; }
    const po = t.closest(".tgp .o");
    if (po && !po.closest(".rv").classList.contains("on")) { $$(".o", po.parentElement).forEach((o) => { o.classList.toggle("sel", o === po); o.classList.remove("ok", "bad"); }); return; }
    if (t.closest(".tgc")) return;
    if (t.closest("#tg")) return setTogether(!together);
    if (t.closest("#chk")) return checkSlide();
    if (t.closest("#clr")) return clearSlide();
    const r = t.closest(".rv"); if (r) { reveal(r); show2(); return; }
    if (t.closest("#next")) return goNext();
    if (t.closest("#rev")) return revealOne();
    const vr = t.closest(".vtab tr.vr"); if (vr && !t.closest("[data-say]")) { const on = vr.classList.contains("cur"); $$(".vtab tr.cur", slideEl).forEach((x) => x.classList.remove("cur")); if (!on) vr.classList.add("cur"); return; }
    if (t.closest("#prev")) return show(cur - 1);
    if (t.closest("#all")) return revealAll();
    if (t.closest("#fs")) return fullscreen();
    if (t.closest("#exit")) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); location.href = `unit.html?u=${UNO}`; return; }
    if (t.closest("#mbtn")) return menu();
    const go = t.closest("[data-go]"); if (go) return show(+go.dataset.go);
    if (t.closest("#clock")) { if (tId && tLeft > 0) stopTimer(); else { const p = $("#tpop"); p.hidden = !p.hidden; } return; }
    const tp = t.closest("[data-min]"); if (tp) { $("#tpop").hidden = true; startTimer(+tp.dataset.min * 60); return; }
    const st = t.closest("[data-start]"); if (st) { startTimer(+st.dataset.start); if (st.hasAttribute("data-goto-next")) show(cur + 1); return; }
    const say = t.closest("[data-say]"); if (say) return speak(say.dataset.say);
    if (!t.closest("#tpop")) $("#tpop").hidden = true;
  });
  // swipe on the board
  let sx = null;
  slideEl.addEventListener("touchstart", (e) => { if (!e.target.closest(".pl,.pr,.scroll")) sx = e.touches[0].clientX; }, { passive: true });
  slideEl.addEventListener("touchend", (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 80) dx < 0 ? next() : show(cur - 1); });

  /* ---------- start (teacher only) ---------- */
  (async () => {
    if (!window.RGN) { slideEl.innerHTML = `<div class="sl center"><div class="h1">Could not load. Check the internet connection.</div></div>`; return; }
    const who = await RGN.requireLogin();
    if (who.role !== "teacher") { slideEl.innerHTML = `<div class="sl center"><div class="h1">The smartboard lesson is for the teacher only.</div><p class="sub"><a href="./">Back to your homepage</a></p></div>`; $("#uname").textContent = "RGN_IELTS"; return; }
    start();
  })();
  function start() {
  fetch(`data/units/unit${PAD}.json?v=${window.RGN_DV || ""}`).then((r) => r.json()).then((d) => {
    U = d;
    const c = U.colors || {};
    if (window.RGNTheme) window.RGNTheme.unitColors(c, "1A");
    document.title = `Smartboard · Unit ${U.no} · ${U.topic} · RGN_IELTS`;
    $("#uname").innerHTML = `Unit ${U.no} <span>·</span> ${U.topic}`;
    build();
    // vocabulary/chunk texts are shown on reveal (they are not answers from the database)
    slides.forEach((s) => (s.html = s.html.replace(/<span class="rv blk([^"]*)" data-txt([^>]*)>/g, '<span class="rv blk$1 txt"$2>')));
    const n = parseInt(location.hash.slice(1), 10);
    show(n ? n - 1 : 0);
    loadAnswers(["1A", "1B", "1C", "1D", "1E", "2A", "2B", "3", "5", "6A"]).then(() => { Object.keys(rendered).forEach((k) => { if (slides[k].guide) delete rendered[k]; }); show(cur); });
  }).catch(() => { $("#slide").innerHTML = `<div class="sl center"><div class="h1">Unit ${UNO} is not available yet.</div></div>`; });
  }
})();

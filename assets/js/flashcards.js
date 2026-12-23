/* RGN_IELTS · flashcards for a unit's words and chunks.
   Tap the card to flip it. "I know it" removes the card from this round; "Still learning" sends it to the back. */
(function () {
  "use strict";
  const $ = (s, e) => (e || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const UNO = Math.max(1, Math.min(21, parseInt(new URLSearchParams(location.search).get("u") || "1", 10) || 1));
  const PAD = String(UNO).padStart(2, "0");
  const box = $("#fc");
  let U, who, mode = "words", reverse = false, queue = [], known = new Set(), cards = [], storeKey = "", hist = [];

  const save = () => { try { localStorage.setItem(storeKey, JSON.stringify({ known: [...known] })); } catch (e) {} };
  const load = () => { try { known = new Set((JSON.parse(localStorage.getItem(storeKey) || "{}").known) || []); } catch (e) { known = new Set(); } };

  function speak(t) { try { const u = new SpeechSynthesisUtterance(t); u.lang = "en-GB"; u.rate = .9; const v = speechSynthesis.getVoices().find((v) => /en-GB/i.test(v.lang)); if (v) u.voice = v; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {} }
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function build() {
    storeKey = `rgn:fc:${who.user.id}:${PAD}:${mode}`;
    load();
    const S1 = U.sections.find((s) => s.id === "vocab"), S2 = U.sections.find((s) => s.id === "chunks");
    cards = mode === "words"
      ? S1.vocab.flatMap((g) => g.items.map((v) => ({ id: v.w, g: g.group, front: v.w, ipa: v.ipa, d: v.d, e: v.e, c: v.c })))
      : S2.chunks.flatMap((g) => g.items.map((c) => ({ id: c.c, g: g.group, front: c.c, d: c.m, e: c.e })));
    queue = shuffle(cards.filter((c) => !known.has(c.id)));
    hist = [];
    draw();
  }

  function face(c, back) {
    if (!back === !reverse) {
      return `<div class="g">${esc(c.g)}</div><div class="w">${c.front}</div>${c.ipa ? `<div class="ipa">${c.ipa}</div>` : ""}<button class="say" data-say="${esc(c.front)}" aria-label="Listen">🔊</button><div class="tapi">Tap to flip</div>`;
    }
    return `<div class="g">${esc(c.g)}</div><div class="d">${c.d}</div>${!reverse && c.e ? `<div class="e">${c.e}</div>` : ""}${!reverse && c.c ? `<div class="c">+ ${c.c}</div>` : ""}<div class="tapi">Tap to flip</div>`;
  }

  function draw() {
    const total = cards.length, k = cards.filter((c) => known.has(c.id)).length;
    const tools = `<section class="shead"><div class="kick">Unit ${PAD} · Flashcards</div><h2>${esc(U.topic)}</h2></section>
      <div class="fc-tools"><div class="seg"><button data-mode="words" class="${mode === "words" ? "on" : ""}">Words</button><button data-mode="chunks" class="${mode === "chunks" ? "on" : ""}">Chunks</button></div>
        <label class="toggle"><input type="checkbox" data-rev${reverse ? " checked" : ""}> Meaning first</label>
        <span class="fc-prog">${k} / ${total} known</span></div>
      <div class="bar" style="width:100%;margin:0 0 6px"><i style="width:${total ? (100 * k) / total : 0}%"></i></div>`;
    if (!queue.length) {
      box.innerHTML = tools + `<div class="done-box"><h2>🎉 All ${total} ${mode} known!</h2><p class="msg">Come back tomorrow to check you still remember them.</p>
        <div class="actions" style="justify-content:center"><button class="btn" data-reset>Start again</button>${mode === "words" ? `<button class="btn ghost" data-mode="chunks">Try the chunks</button>` : ""}</div></div>`;
      return;
    }
    const c = queue[0];
    box.innerHTML = tools + `<div class="deck"><div class="card3" id="card"><div class="face">${face(c, false)}</div><div class="face back">${face(c, true)}</div></div></div>
      <div class="fc-btns"><button class="no" data-ans="0">↺ Still learning</button><button class="yes" data-ans="1">✓ I know it</button></div>
      <div class="fc-sub"><button class="fc-mini" data-prev${hist.length ? "" : " disabled"}>← Previous</button>
        <span class="msg">${queue.length} card${queue.length === 1 ? "" : "s"} left</span>
        <button class="fc-mini" data-reset>↺ Restart</button></div>`;
  }

  box.addEventListener("click", (e) => {
    const say = e.target.closest("[data-say]"); if (say) { e.stopPropagation(); speak(say.dataset.say); return; }
    const card = e.target.closest("#card"); if (card) { card.classList.toggle("flip"); return; }
    const m = e.target.closest("[data-mode]"); if (m) { mode = m.dataset.mode; build(); return; }
    const r = e.target.closest("[data-reset]");
    if (r) {
      e.preventDefault();
      if (queue.length && known.size && !confirm(`Start this deck again? The ${known.size} card${known.size === 1 ? "" : "s"} you know will come back.`)) return;
      known.clear(); save(); build(); return;
    }
    // Previous: show the last card again and undo the answer given to it
    const p = e.target.closest("[data-prev]");
    if (p && hist.length) {
      const h = hist.pop();
      if (h.knew) { known.delete(h.c.id); save(); }
      else { const i = queue.lastIndexOf(h.c); if (i > 0) queue.splice(i, 1); }
      if (queue[0] !== h.c) queue.unshift(h.c);
      draw(); return;
    }
    const a = e.target.closest("[data-ans]");
    if (a && queue.length) {
      const c = queue.shift(), knew = a.dataset.ans === "1";
      if (knew) { known.add(c.id); save(); } else queue.push(c);
      hist.push({ c, knew }); if (hist.length > 50) hist.shift();
      draw();
    }
  });
  box.addEventListener("change", (e) => { if (e.target.matches("[data-rev]")) { reverse = e.target.checked; draw(); } });
  document.addEventListener("keydown", (e) => {
    if (e.key === " ") { const c = $("#card"); if (c) { e.preventDefault(); c.classList.toggle("flip"); } }
    if (e.key === "ArrowRight") { const b = $('[data-ans="1"]'); if (b) b.click(); }
    if (e.key === "ArrowLeft") { const b = $('[data-ans="0"]'); if (b) b.click(); }
    if (e.key === "Backspace" && !(e.target.matches && e.target.matches("input, textarea"))) { const b = $("[data-prev]"); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
  });

  (async () => {
    if (!window.RGN) { box.innerHTML = `<div class="loading">Could not load. Check your internet connection.</div>`; return; }
    who = await RGN.requireLogin();
    if (window.RGNShell) RGNShell.workSide("words", who);
    try { U = await fetch(`data/units/unit${PAD}.json?v=${window.RGN_DV || ""}`).then((r) => { if (!r.ok) throw 0; return r.json(); }); }
    catch (e) { box.innerHTML = `<div class="loading">Unit ${UNO} is not available yet. <a href="./">Back</a></div>`; return; }
    if (U.colors && U.colors.acc && window.RGNTheme) window.RGNTheme.unitColors({ acc: U.colors.acc });
    document.title = `Flashcards · Unit ${U.no} · ${U.topic} · RGN_IELTS`;
    $("#ttl").innerHTML = `Flashcards<small>Unit ${U.no} · ${esc(U.topic)}</small>`;
    build();
  })();
})();

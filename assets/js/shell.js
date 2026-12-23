/* RGN_IELTS · student frame: the menu on the left on a laptop and the bottom bar on a phone,
   the same design as the teacher area. Pages: index (Home), homework, units, words, rank, settings. */
(function () {
  "use strict";
  const ICON = {
    home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    homework: "M9 4h6M8 3h8a2 2 0 0 1 2 2v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2zM9 11h6M9 15h4",
    units: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7",
    words: "M4 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 3h10a2 2 0 0 1 2 2v12",
    rank: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
    report: "M5 21V4h11l-2 4 2 4H5",
    out: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
    play: "M7 4l13 8-13 8z",
  };
  const svg = (k, s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
  const esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const PAGES = [["home", "Home", "index.html"], ["homework", "Homework", "homework.html"], ["units", "Units", "units.html"], ["words", "Words & chunks", "words.html", "Words"], ["rank", "Rank", "rank.html"]];
  const VER = window.RGN_DV || "1";
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  let WHO = null;
  const uid = () => (WHO && WHO.user ? WHO.user.id : "x");

  /* report a problem: the form is loaded only when a student opens it */
  window.RGNOpenReport = window.RGNOpenReport || ((ctx) => {
    const go = () => window.RGNReport.open(ctx);
    if (window.RGNReport) return go();
    const sc = document.createElement("script"); sc.src = "assets/js/report.js?v=" + VER; sc.onload = go; document.head.appendChild(sc);
  });

  function side(page) {
    const last = LS.get("rgn:last:" + uid(), null), n = LS.get("rgn:hwopen:" + uid(), 0);
    const link = ([k, l, href]) => `<a class="t2-nav${page === k ? " on" : ""}" href="${href}"${page === k ? ' aria-current="page"' : ""}>${svg(k)}<span>${esc(l)}</span>${k === "homework" && n ? `<span class="t2-badge" aria-label="${n} to finish">${n}</span>` : ""}</a>`;
    return `<a class="t2-brand" href="index.html"><span class="t2-logo">R</span><span><b>RGN_IELTS</b><small>Student page</small></span></a>
      ${last && last.href ? `<a class="t2-new s2-cont" href="${esc(last.href)}"><b>${svg("play", 14)}Continue where you stopped</b><small>${esc(last.title || "")}</small></a>` : ""}
      ${PAGES.map(link).join("")}
      <div class="t2-low">
        <a class="t2-nav${page === "settings" ? " on" : ""}" href="settings.html"${page === "settings" ? ' aria-current="page"' : ""}>${svg("settings")}<span>Settings</span></a>
        <button class="t2-nav s2-low-btn" type="button" data-s2report>${svg("report")}<span>Report a problem</span></button>
        <button class="t2-nav s2-low-btn" type="button" data-s2logout>${svg("out")}<span>Log out</span></button>
      </div>`;
  }
  function tabbar(page) {
    const n = LS.get("rgn:hwopen:" + uid(), 0);
    return PAGES.map(([k, l, href, sh]) => `<a href="${href}" class="${page === k ? "on" : ""}"${page === k ? ' aria-current="page"' : ""}>${svg(k, 22)}${esc(sh || l)}${k === "homework" && n ? `<span class="t2-badge">${n}</span>` : ""}</a>`).join("");
  }
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-s2report]")) { e.preventDefault(); window.RGNOpenReport(window.RGN_PAGECTX); return; }
    if (e.target.closest("[data-s2logout]")) { e.preventDefault(); if (window.RGN) await window.RGN.signOut(); location.href = "login.html"; }
  });

  window.RGNShell = {
    svg, esc, LS,
    /* full pages: fills #side, #top and #tabbar */
    frame(page, who, title) {
      WHO = who;
      const s = document.getElementById("side"), t = document.getElementById("top"), b = document.getElementById("tabbar");
      if (s) s.innerHTML = side(page);
      if (t) t.innerHTML = `<div class="ttl"><small>${esc(who && who.student && who.student.groups ? who.student.groups.name : "RGN_IELTS")}</small><b>${esc(title)}</b></div>
        <a class="t2-ib" href="settings.html" aria-label="Settings">${svg("settings")}</a>`;
      if (b) b.innerHTML = tabbar(page);
    },
    /* work pages (unit, flashcards): the same menu, fixed on the left on a laptop; phones keep the ☰ menu */
    workSide(page, who) {
      WHO = who;
      if (!who || who.role !== "student") return;
      let s = document.querySelector(".s2-fixed");
      if (!s) { s = document.createElement("nav"); s.className = "t2-side s2-fixed"; s.setAttribute("aria-label", "Main menu"); document.body.appendChild(s); }
      s.innerHTML = side(page);
      document.body.classList.add("s2w");
    },
    /* the number of homework still to finish, shown on the menu */
    setCount(n) {
      LS.set("rgn:hwopen:" + uid(), n);
      document.querySelectorAll('a[href="homework.html"]').forEach((a) => {
        let bd = a.querySelector(".t2-badge");
        if (!n) { if (bd) bd.remove(); return; }
        if (!bd) { bd = document.createElement("span"); bd.className = "t2-badge"; a.appendChild(bd); }
        bd.textContent = n;
      });
    },
    /* "Continue where you stopped" */
    setLast(href, title, who) { if (who) WHO = who; LS.set("rgn:last:" + uid(), { href, title, at: Date.now() }); },
  };
})();

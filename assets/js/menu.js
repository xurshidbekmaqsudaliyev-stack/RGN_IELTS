/* RGN_IELTS · slide-out unit menu (top-left ☰ button) */
(function () {
  // report a problem: the form is loaded only when a student opens it
  const VER = ((document.currentScript && document.currentScript.src.match(/[?&]v=(\d+)/)) || [])[1] || "1";
  window.RGNOpenReport = (ctx) => {
    const go = () => window.RGNReport.open(ctx);
    if (window.RGNReport) return go();
    const sc = document.createElement("script"); sc.src = "assets/js/report.js?v=" + VER; sc.onload = go; document.head.appendChild(sc);
  };
  "use strict";
  const LET = (n) => String(n).padStart(2, "0");
  let data = null, open = false;

  const drawer = document.createElement("div");
  drawer.innerHTML = `<div class="mshade" hidden></div>
    <nav class="mdrawer" aria-label="Units" aria-hidden="true">
      <div class="mhead"><a href="./" class="mbrand">RGN_IELTS<small>IELTS Lexical Resource</small></a>
        <button class="mclose" aria-label="Close menu">✕</button></div>
      <a class="mhome" href="./">⌂ Home</a><a class="mhome" href="homework.html">📝 Homework</a><a class="mhome" href="words.html">🃏 Words &amp; chunks</a><a class="mhome" href="rank.html">🏆 Class rank</a><a class="mhome" href="settings.html">⚙ Settings</a><div class="macct"></div>
      <div class="mpart">Units</div><div class="mlist">Loading…</div>
      <div class="mtheme"><div class="lab">Appearance</div><div class="tseg">
        <button data-theme-set="light">☀ Light</button><button data-theme-set="dark">☾ Dark</button><button data-theme-set="auto">Auto</button></div></div></nav>`;
  document.body.appendChild(drawer);
  const shade = drawer.querySelector(".mshade"), nav = drawer.querySelector(".mdrawer"), list = drawer.querySelector(".mlist");

  function paintTheme() {
    const v = window.RGNTheme ? window.RGNTheme.get() : "auto";
    drawer.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === v));
  }
  paintTheme();
  document.addEventListener("rgn-theme", paintTheme);

  function current() {
    if (!/unit\.html/.test(location.pathname)) return 0;
    return parseInt(new URLSearchParams(location.search).get("u") || "1", 10) || 1;
  }

  let loggedIn = false;
  function render() {
    if (!data) return;
    if (!loggedIn) { list.innerHTML = `<p class="msg" style="padding:6px 10px">Log in to see the units.</p>`; return; }
    const cur = current();
    list.innerHTML = data.units.map((u) => {
      const live = data.live.includes(u.no), on = u.no === cur;
      return `<a class="mitem${on ? " on" : ""}${live ? "" : " off"}" href="${live ? "unit.html?u=" + u.no : "#"}"${live ? "" : ' aria-disabled="true" tabindex="-1"'}>
        <span class="mnum" style="${live ? "background:" + RGNTheme.fill(u.acc) : "background:var(--panel);color:var(--muted);border:1px solid var(--line2)"}">${LET(u.no)}</span>
        <span class="mt">${u.topic}<small>${live ? (on ? "You are here" : "Open") : "Coming soon"}</small></span></a>`;
    }).join("");
  }

  function setOpen(v) {
    open = v;
    shade.hidden = !v;
    nav.classList.toggle("on", v);
    nav.setAttribute("aria-hidden", String(!v));
    document.body.style.overflow = v ? "hidden" : "";
    if (v) { render(); const on = list.querySelector(".on"); if (on) on.scrollIntoView({ block: "center" }); }
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-menu]")) { e.preventDefault(); setOpen(!open); return; }
    if (e.target.closest("[data-report]")) { e.preventDefault(); setOpen(false); window.RGNOpenReport(); return; }
    const th = e.target.closest("[data-theme-set]"); if (th && window.RGNTheme) { window.RGNTheme.set(th.dataset.themeSet); return; }
    if (e.target === shade || e.target.closest(".mclose")) setOpen(false);
    const a = e.target.closest(".mitem");
    if (a && !a.classList.contains("off")) setOpen(false);
    if (a && a.classList.contains("off")) e.preventDefault();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) setOpen(false); });
  window.addEventListener("popstate", () => open && setOpen(false));

  async function account() {
    const box = drawer.querySelector(".macct");
    if (!window.RGN) { box.innerHTML = `<a class="mhome" href="login.html">→ Log in</a>`; return; }
    try {
      const who = await window.RGN.me();
      if (!who.user || !who.role) { box.innerHTML = `<a class="mhome" href="login.html">→ Log in</a>`; return; }
      loggedIn = true; render();
      box.innerHTML = `<div class="mwho">Signed in as <b></b></div>${who.role === "teacher" ? `<a class="mhome" href="teacher.html">✎ Teacher area</a>` : `<a class="mhome" href="#" data-report>⚑ Report a problem</a>`}<a class="mhome" href="#" data-logout>⎋ Log out</a>`;
      box.querySelector(".mwho b").textContent = who.name + (who.student ? " (" + who.student.username + ")" : "");
      box.querySelector("[data-logout]").onclick = async (e) => { e.preventDefault(); await window.RGN.signOut(); location.href = "./"; };
    } catch (e) { box.innerHTML = ""; }
  }
  account();

  fetch(`data/units/index.json?v=${window.RGN_DV || ""}`).then((r) => r.json()).then((d) => { data = d; render(); }).catch(() => (list.textContent = "Could not load the units."));
})();

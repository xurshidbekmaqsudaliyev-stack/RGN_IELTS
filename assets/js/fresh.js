/* RGN_IELTS · keeps open pages up to date.
   1. RGNFresh.onReturn(fn) runs fn when the student comes back to the page (switching back to the tab or app,
      unlocking the phone, the Back button, the internet coming back) and every 5 minutes while the page is shown.
      It never runs while a box is being typed in or a window (marking, report, zoom) is open.
   2. When a newer version of the site has been published, a small bar offers to refresh. */
(function () {
  "use strict";
  var fns = [], last = Date.now(), GAP = 20000, EVERY = 5 * 60000, barShown = false;

  function busy() {
    var a = document.activeElement;
    if (a && a.matches && a.matches("input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]")) return true;
    return !!document.querySelector(".dmodal, .rpt-shade, .zoomov, .lexpop:not([hidden])");
  }

  function run(force) {
    if (document.hidden || busy()) return;
    if (!force && Date.now() - last < GAP) return;
    last = Date.now();
    fns.forEach(function (f) { try { var p = f(); if (p && p.catch) p.catch(function () {}); } catch (e) {} });
    checkVersion();
  }

  /* ---------- new version notice ---------- */
  function checkVersion() {
    if (barShown || !window.RGN_DV || !window.fetch) return;
    fetch("version.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && +j.v > +window.RGN_DV) showBar(); })
      .catch(function () {});
  }
  function showBar() {
    if (barShown) return; barShown = true;
    var inTest = document.body.classList.contains("viewer");
    var bar = document.createElement("div");
    bar.className = "newver"; bar.setAttribute("role", "status");
    bar.innerHTML = '<span>' + (inTest ? "The site was updated. Finish this test first, then refresh." : "The site was updated. Tap to refresh.") +
      '</span><button type="button" class="nv-go">Refresh</button><button type="button" class="nv-x" aria-label="Close">✕</button>';
    bar.querySelector(".nv-go").onclick = function () {
      try { document.dispatchEvent(new Event("rgn-save-now")); } catch (e) {}
      setTimeout(function () { location.reload(); }, 60);
    };
    bar.querySelector(".nv-x").onclick = function () { bar.remove(); };
    document.body.appendChild(bar);
  }
  var css = document.createElement("style");
  css.textContent = ".newver{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:400;display:flex;align-items:center;gap:10px;" +
    "max-width:calc(100% - 24px);padding:10px 10px 10px 16px;border-radius:14px;background:var(--ink,#1B2333);color:var(--on-ink,#fff);" +
    "box-shadow:0 10px 30px rgba(0,0,0,.25);font:600 14px/1.35 var(--sans,system-ui,sans-serif)}" +
    ".newver button{border:0;border-radius:10px;min-height:40px;font:inherit;cursor:pointer}" +
    ".newver .nv-go{background:var(--acc-fill,#C35037);color:#fff;padding:0 16px;font-weight:800}" +
    ".newver .nv-x{background:transparent;color:inherit;min-width:40px;opacity:.75}";
  document.head.appendChild(css);

  document.addEventListener("visibilitychange", function () { if (!document.hidden) run(false); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) run(true); });
  window.addEventListener("online", function () { run(true); });
  setInterval(function () { if (Date.now() - last >= EVERY) run(true); }, 30000);
  // the page itself may have come from a cache: check the version soon after it opens
  setTimeout(checkVersion, 4000);

  window.RGNFresh = { onReturn: function (fn) { fns.push(fn); }, busy: busy, check: checkVersion };
})();

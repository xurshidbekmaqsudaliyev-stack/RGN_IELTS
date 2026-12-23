/* RGN_IELTS · light / dark / auto appearance. Loaded in <head> so pages never flash the wrong colours. */
/* the site version (from this script's ?v=), added to data files so an update is never served from an old cache */
window.RGN_DV = (function () { try { return (document.currentScript.src.split("?v=")[1] || "").split("&")[0]; } catch (e) { return ""; } })();
(function () {
  var K = "rgn:theme";
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function pref() { try { return localStorage.getItem(K) || "auto"; } catch (e) { return "auto"; } }
  /* unit colours: used as they are in light mode, brightened in dark mode so text stays readable */
  var UC = null;
  function hsl(hex) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h, s, l];
  }
  function hex(h, s, l) {
    function f(n) { var k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); var c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return ("0" + Math.round(c * 255).toString(16)).slice(-2); }
    return "#" + f(0) + f(8) + f(4);
  }
  function bright(c) { var x = hsl(c); return hex(x[0], Math.min(x[1], .62), Math.min(.74, Math.max(.64, x[2]))); }
  /* a darker shade of a colour that keeps white text readable (contrast 4.6:1 or more), for buttons and badges */
  function lum(c) { var n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }).reduce(function (a, v, i) { return a + v * [.2126, .7152, .0722][i]; }, 0); }
  var FC = {};
  function fill(c) {
    if (!c || c.charAt(0) !== "#" || c.length !== 7) return c;
    if (FC[c]) return FC[c];
    var x = hsl(c), l = x[2], out = c;
    while (1.05 / (lum(out) + .05) < 4.6 && l > .05) { l -= .01; out = hex(x[0], x[1], l); }
    return (FC[c] = out);
  }
  function paintUnit() {
    if (!UC) return;
    var st = document.documentElement.style, dk = document.documentElement.getAttribute("data-theme") === "dark";
    ["acc", "sec", "ter"].forEach(function (k) { if (UC[k]) st.setProperty("--" + k, dk ? bright(UC[k]) : UC[k]); });
    if (UC.acc) st.setProperty("--acc-fill", fill(UC.acc));
    if (UC.acc) st.setProperty("--acc-soft", dk ? bright(UC.acc) + "26" : UC.acc + (UC.soft || "18"));
    if (UC.sec) { if (dk) st.setProperty("--sec-soft", bright(UC.sec) + "22"); else st.removeProperty("--sec-soft"); }
  }
  function apply() {
    var p = pref(), dark = p === "dark" || (p === "auto" && mq && mq.matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", dark ? "#10151D" : "#FFFFFF");
    paintUnit();
  }
  apply();
  if (mq) { if (mq.addEventListener) mq.addEventListener("change", apply); else if (mq.addListener) mq.addListener(apply); }
  window.addEventListener("storage", function (e) { if (e.key === K) apply(); });
  window.RGNTheme = {
    get: pref,
    set: function (v) { try { localStorage.setItem(K, v); } catch (e) {} apply(); document.dispatchEvent(new Event("rgn-theme")); },
    unitColors: function (c, soft) { UC = { acc: c.acc, sec: c.sec, ter: c.ter, soft: soft }; paintUnit(); },
    fill: fill,
    isDark: function () { return document.documentElement.getAttribute("data-theme") === "dark"; },
  };
})();
/* offline copy (sw.js): keeps the student site on the device. Emergency off switch: offline: false in config.js */
(function () {
  if (!("serviceWorker" in navigator) || !window.caches) return;
  window.addEventListener("load", function () {
    var C = window.RGN_CONFIG || {};
    if (C.offline === false) {
      var wipe = function () { return caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("rgn-") === 0; }).map(function (k) { return caches.delete(k); })); }).catch(function () {}); };
      navigator.serviceWorker.getRegistrations()
        .then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); })
        .then(wipe).then(function () { setTimeout(wipe, 3000); }).catch(function () {});
      return;
    }
    navigator.serviceWorker.register("sw.js").catch(function () {});
  });
})();

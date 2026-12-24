/* RGN_IELTS · offline copy (Batch F).
   Keeps the student pages, their scripts and styles, the unit data, the fonts and the Supabase library on the device,
   so the site opens without internet. Answers are never kept here: they stay in the page's own storage
   and are sent by the page when the internet is back. Answer checking always needs the server.

   - Pages (HTML): internet first, so everyone online always gets the newest page; the stored copy only when offline.
   - Files with ?v= (scripts, styles, unit data): stored per version; a new version uses new addresses.
   - Supabase (logins, homework, answers): never stored, always straight to the server.
   - Emergency off switch: set offline: false in assets/js/config.js, or publish a sw.js that only unregisters. */
"use strict";
const V = "40.1";
const CORE = "rgn-core-" + V;
const RUN = "rgn-run-1";
const PAGES = ["index.html", "homework.html", "units.html", "words.html", "rank.html", "settings.html", "unit.html", "login.html", "flashcards.html", "extra.html"];
const FILES = ["assets/css/app.css", "assets/css/teacher2.css", "assets/css/student.css", "assets/js/shell.js", "assets/js/student.js", "assets/js/report.js", "assets/js/theme.js", "assets/js/config.js", "assets/js/auth.js", "assets/js/fresh.js",
  "assets/js/hw.js", "assets/js/menu.js", "assets/js/unit.js", "assets/js/flashcards.js", "assets/js/extra.js"].map((f) => f + "?v=" + V);
const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js";
const RUN_HOSTS = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];
const PAGE_WAIT = 6000;   // on a very slow connection, show the stored page after 6 seconds

const pageKey = (url) => { const u = new URL(url); let p = u.pathname; if (p.endsWith("/")) p += "index.html"; return u.origin + p; };

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CORE);
    // one missing file must not stop the rest
    const add = (u, key) => fetch(u, { cache: "no-cache" }).then((r) => { if (r.ok) return c.put(key || u, r); }).catch(() => {});
    await Promise.all(PAGES.map((p) => add(p, pageKey(new URL(p, self.registration.scope)))).concat(FILES.map((f) => add(f))));
    try {
      const r = await fetch("data/units/index.json?v=" + V, { cache: "no-cache" });
      if (r.ok) {
        const idx = await r.clone().json();
        await c.put("data/units/index.json?v=" + V, r);
        await Promise.all((idx.live || []).map((n) => { const p = String(n).padStart(2, "0"); return Promise.all([add(`data/units/unit${p}.json?v=${V}`), add(`data/units/unit${p}-task1.svg`)]); }));
      }
    } catch (err) {}
    try { const rc = await caches.open(RUN); if (!(await rc.match(LIB))) { const r = await fetch(LIB); if (r.ok) await rc.put(LIB, r); } } catch (err) {}
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keep = [CORE, RUN];
    for (const k of await caches.keys()) if (k.startsWith("rgn-") && !keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function pageFirstFromNet(req) {
  const key = pageKey(req.url), c = await caches.open(CORE);
  const net = fetch(req).then((r) => { if (r.ok && r.type === "basic") c.put(key, r.clone()); return r; });
  net.catch(() => {});
  const timer = new Promise((res) => setTimeout(() => res(null), PAGE_WAIT));
  try {
    const r = await Promise.race([net, timer]);
    if (r) return r;
    const stored = await c.match(key);
    return stored || (await net);
  } catch (err) {
    const stored = (await c.match(key)) || (await caches.match(key));
    if (stored) return stored;
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · RGN_IELTS</title>
      <body style="font:16px/1.5 system-ui,sans-serif;padding:32px;max-width:560px;margin:auto"><h1 style="font-size:22px">You are offline</h1>
      <p>This page has not been saved on this device yet. Connect to the internet and try again.</p><p><a href="index.html">Go to the homepage</a></p></body>`,
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

async function storedFirst(req, cacheName) {
  const c = await caches.open(cacheName);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === "opaque") c.put(req, r.clone());
  return r;
}

async function netThenStored(req) {
  const c = await caches.open(CORE);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch (err) {
    const hit = (await c.match(req)) || (await c.match(req, { ignoreSearch: true }));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const path = url.pathname;
    if (path.endsWith("/version.json") || path.endsWith("/sw.js")) return;          // always the server
    if (/\.(mp3|m4a|ogg|wav|mp4|webm)$/i.test(path) || req.headers.has("range")) return;  // audio and video: straight through
    if (req.mode === "navigate" || path.endsWith(".html") || path.endsWith("/")) { e.respondWith(pageFirstFromNet(req)); return; }
    if (url.searchParams.has("v")) { e.respondWith(storedFirst(req, CORE)); return; }
    e.respondWith(netThenStored(req));
    return;
  }
  if (RUN_HOSTS.includes(url.hostname)) { e.respondWith(storedFirst(req, RUN)); return; }
  // everything else (Supabase: logins, homework, answers) goes straight to the server
});

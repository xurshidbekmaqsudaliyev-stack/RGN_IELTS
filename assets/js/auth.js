/* RGN_IELTS · sign-in helpers (Supabase Auth). Students sign in with a username,
   which is turned into an internal address; the teacher signs in with an e-mail. */
(function () {
  "use strict";
  const C = window.RGN_CONFIG;
  if (!window.supabase || !window.supabase.createClient) return; // library blocked: pages fall back to anonymous mode
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "rgn-auth" },
  });
  const DOMAIN = "students.rgnielts.invalid";
  let cache = null;

  /* Offline: the last account that opened the site on this device is remembered (name and role only),
     so pages still open without internet. The data itself stays protected on the server. */
  const WHO_KEY = "rgn-who";
  const saveWho = (w) => { try { localStorage.setItem(WHO_KEY, JSON.stringify({ user: { id: w.user.id, email: w.user.email }, role: w.role, student: w.student, name: w.name })); } catch (e) {} };
  const loadWho = () => { try { return JSON.parse(localStorage.getItem(WHO_KEY) || "null"); } catch (e) { return null; } };
  const storedAuth = () => { try { const a = JSON.parse(localStorage.getItem("rgn-auth") || "null"); return a && (a.refresh_token || (a.currentSession && a.currentSession.refresh_token)) ? a : null; } catch (e) { return null; } };
  const storedUserId = () => { const a = storedAuth(); return a ? ((a.user && a.user.id) || (a.currentSession && a.currentSession.user && a.currentSession.user.id) || null) : null; };

  async function me() {
    if (cache) return cache;
    let session = null;
    try { const { data } = await sb.auth.getSession(); session = data && data.session ? data.session : null; } catch (e) {}
    const saved = loadWho();
    const user = session ? session.user : null;
    if (!user) {
      // no internet to renew the login, but this device is still signed in: open offline
      if (saved && saved.role && storedUserId() === saved.user.id) return (cache = Object.assign({}, saved, { offline: true }));
      return (cache = { user: null, role: null });
    }
    try {
      const [t, s] = await Promise.all([
        sb.from("teachers").select("user_id").eq("user_id", user.id).maybeSingle(),
        sb.from("students").select("display_name, username, group_id, groups(name)").eq("user_id", user.id).maybeSingle(),
      ]);
      if (t.error || s.error) throw t.error || s.error;
      cache = { user, role: t.data ? "teacher" : s.data ? "student" : null, student: s.data || null,
                name: t.data ? "Teacher" : s.data ? s.data.display_name : user.email };
      if (cache.role) saveWho(cache);
      return cache;
    } catch (e) {
      if (saved && saved.role && saved.user.id === user.id) return (cache = Object.assign({}, saved, { user, offline: true }));
      return (cache = { user, role: null });
    }
  }

  async function signIn(login, password) {
    login = String(login || "").trim().toLowerCase();
    const email = login.includes("@") ? login : `${login}@${DOMAIN}`;
    const { error } = await sb.auth.signInWithPassword({ email, password });
    cache = null;
    if (error) throw new Error(/invalid/i.test(error.message) ? "Wrong username or password." : friendly(error));
    return me();
  }
  async function signOut() { try { localStorage.removeItem(WHO_KEY); } catch (e) {} await sb.auth.signOut(); cache = null; }
  async function token() { const { data } = await sb.auth.getSession(); return data.session ? data.session.access_token : null; }
  async function teacherAction(body) {
    const t = await token();
    const r = await fetch(C.supabaseUrl + "/functions/v1/teacher", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: C.supabaseKey, Authorization: "Bearer " + t },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({ error: "Unexpected response." }));
    if (!r.ok || j.error) throw new Error(j.error || "Request failed.");
    return j;
  }

  /* send visitors who are not logged in to the login page; optionally require the teacher */
  async function requireLogin(role) {
    const who = await me();
    const here = location.pathname.split("/").pop() + location.search + location.hash;
    if (!who.user || !who.role) { location.replace("login.html?next=" + encodeURIComponent(here || "index.html")); return new Promise(() => {}); }
    if (role && who.role !== role) return null;
    return who;
  }

  // Turn a server or network error into a plain sentence. Our own short messages pass through;
  // technical ones are replaced (the original goes to the browser console for fixing).
  const TECH = /violates|constraint|relation|column|syntax|PGRST|null value|duplicate key|does not exist|Database error|status code|unexpected|undefined|TypeError|JSON|schema|function|sql|\bat\b .*:\d+/i;
  function friendly(e) {
    const raw = String((e && (e.message || e.error_description || e.error)) || e || "").trim();
    if (raw) console.warn("[RGN]", raw);
    if (/Failed to fetch|NetworkError|Load failed|network|ERR_INTERNET/i.test(raw) || navigator.onLine === false) return "No internet connection. Check it and try again.";
    if (/JWT|jwt|token|not authenticated|log in again|session/i.test(raw)) return "Your login has expired. Please log out and log in again.";
    if (/row-level|policy|permission denied|42501/i.test(raw)) return "You are not allowed to do this.";
    if (/duplicate key|already exists|23505/i.test(raw)) return "This already exists.";
    if (/too large|payload|maximum allowed size|exceeded|\b413\b/i.test(raw)) return "The file is too big.";
    if (/timeout|timed out|\b50[0234]\b|bad gateway|unavailable/i.test(raw)) return "The server did not answer. Try again in a minute.";
    if (raw && raw.length <= 120 && !TECH.test(raw)) return /[.!?]$/.test(raw) ? raw : raw + ".";
    return "Something went wrong. Please try again in a minute.";
  }
  window.RGN = { sb, me, signIn, signOut, token, teacherAction, requireLogin, DOMAIN, friendly };
})();

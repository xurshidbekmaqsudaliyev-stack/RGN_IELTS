// RGN_IELTS · emails the teacher when a student submits a writing.
// Called by a database trigger with {id}. It trusts nothing in the request except the id:
// it reads the row itself and only sends for a real, newly submitted writing, once.
// Needs the RESEND_API_KEY and ALERT_EMAIL secrets (set by the Database workflow).
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = "https://xurshidbekmaqsudaliyev-stack.github.io/RGN_IELTS/teacher.html";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let id = "";
  try { id = String((await req.json()).id || ""); } catch { /* bad body */ }
  if (!UUID.test(id)) return json({ error: "bad id" }, 400);

  const key = Deno.env.get("RESEND_API_KEY") || "";
  const to = Deno.env.get("ALERT_EMAIL") || "";
  if (!key || !to) {
    console.log("writing-alert: RESEND_API_KEY or ALERT_EMAIL not set, no email sent");
    return json({ ok: false, reason: "not configured" });
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: w, error } = await db.from("writing").select("*").eq("id", id).maybeSingle();
  if (error) return json({ error: error.message }, 500);
  if (!w || !w.submitted_at) return json({ ok: false, reason: "not submitted" }, 404);
  if (w.alert_sent_at && new Date(w.alert_sent_at) >= new Date(w.submitted_at)) {
    return json({ ok: true, reason: "already sent" });
  }

  // claim this submission so a repeated call cannot send twice
  const { data: claimed } = await db.from("writing").update({ alert_sent_at: new Date().toISOString() })
    .eq("id", id).eq("submitted_at", w.submitted_at)
    .or(`alert_sent_at.is.null,alert_sent_at.lt.${w.submitted_at}`)
    .select("id");
  if (!claimed || !claimed.length) return json({ ok: true, reason: "already sent" });

  const [{ data: st }, { data: hw }] = await Promise.all([
    db.from("students").select("display_name, username, group_id").eq("user_id", w.student_id).maybeSingle(),
    w.assignment_id
      ? db.from("assignments").select("title").eq("id", w.assignment_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const { data: grp } = st?.group_id
    ? await db.from("groups").select("name").eq("id", st.group_id).maybeSingle()
    : { data: null };

  const name = st?.display_name || st?.username || "A student";
  const kind = w.task === "task1" ? "Task 1 report" : "Task 2 essay";
  const when = new Date(w.submitted_at).toLocaleString("en-GB", {
    timeZone: "Asia/Tashkent", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  const facts = [
    ["Student", name + (grp?.name ? ` (${grp.name})` : "")],
    ["Writing", `Unit ${w.unit} · ${kind}`],
    ["Homework", hw?.title || ""],
    ["Words", String(w.words ?? "")],
    ["Sent", when + " (Tashkent)"],
  ].filter(([, v]) => v);

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
<p><b>${esc(name)}</b> has sent a ${kind} for Unit ${w.unit}.</p>
<table style="border-collapse:collapse">${facts.map(([k, v]) =>
    `<tr><td style="padding:2px 12px 2px 0;color:#666">${k}</td><td>${esc(v)}</td></tr>`).join("")}</table>
<p><a href="${SITE}">Open the teacher area to mark it</a></p>
<hr><div style="white-space:pre-wrap;line-height:1.5">${esc(String(w.body || ""))}</div></div>`;
  const text = `${name} has sent a ${kind} for Unit ${w.unit}.\n\n` +
    facts.map(([k, v]) => `${k}: ${v}`).join("\n") + `\n\nMark it: ${SITE}\n\n---\n${w.body || ""}`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "RGN IELTS <onboarding@resend.dev>",
      to: [to],
      subject: `New ${kind}: ${name}, Unit ${w.unit}`,
      html,
      text,
    }),
  });
  if (!r.ok) {
    const msg = (await r.text()).slice(0, 300);
    console.log("writing-alert: Resend refused:", r.status, msg);
    // let a later call try again
    await db.from("writing").update({ alert_sent_at: null }).eq("id", id);
    return json({ ok: false, reason: "email failed", status: r.status }, 502);
  }
  return json({ ok: true });
});

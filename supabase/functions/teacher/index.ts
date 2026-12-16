// RGN_IELTS · teacher actions that need admin rights (create student accounts, reset passwords).
// The caller must be logged in and listed in public.teachers.
import { createClient } from "npm:@supabase/supabase-js@2";

const DOMAIN = "students.rgnielts.invalid"; // student usernames become username@DOMAIN (no e-mail is ever sent)
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const LETTERS = "abcdefghjkmnpqrstuvwxyz"; // no i, l, o (easy to confuse)
function password(): string {
  const r = crypto.getRandomValues(new Uint32Array(6));
  let p = "";
  for (let i = 0; i < 3; i++) p += LETTERS[r[i] % LETTERS.length];
  for (let i = 3; i < 6; i++) p += String(r[i] % 10);
  return p; // e.g. kad482
}
function base(name: string): string {
  const first = name.trim().split(/\s+/)[0] || "student";
  const b = first.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  return (b || "student").slice(0, 12);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u?.user) return json({ error: "Please log in again." }, 401);
    const { data: t, error: te } = await admin.from("teachers").select("user_id").eq("user_id", u.user.id).maybeSingle();
    if (te) return json({ error: "Database error: " + te.message }, 500);
    if (!t) return json({ error: "Only the teacher can do this." }, 403);

    const body = await req.json();

    if (body.action === "create_students") {
      const groupId = String(body.group_id || "");
      const names: string[] = (body.names || []).map((n: string) => String(n).trim()).filter(Boolean).slice(0, 60);
      const { data: g } = await admin.from("groups").select("id").eq("id", groupId).maybeSingle();
      if (!g) return json({ error: "Group not found." }, 400);
      const { data: taken } = await admin.from("students").select("username");
      const used = new Set((taken || []).map((x: { username: string }) => x.username));
      const out = [];
      for (const name of names) {
        const b = base(name);
        let n = 1, username = "";
        do { username = b + String(n).padStart(2, "0"); n++; } while (used.has(username));
        used.add(username);
        const pw = password();
        const { data: cu, error: ce } = await admin.auth.admin.createUser({
          email: `${username}@${DOMAIN}`, password: pw, email_confirm: true,
          user_metadata: { display_name: name, username, role: "student" },
        });
        if (ce || !cu?.user) { out.push({ name, error: ce?.message || "could not create" }); continue; }
        const { error: ie } = await admin.from("students").insert({ user_id: cu.user.id, group_id: groupId, display_name: name, username });
        if (ie) { await admin.auth.admin.deleteUser(cu.user.id); out.push({ name, error: ie.message }); continue; }
        out.push({ name, username, password: pw });
      }
      return json({ created: out });
    }

    if (body.action === "reset_password") {
      const { data: s } = await admin.from("students").select("user_id, display_name, username").eq("user_id", body.student_id).maybeSingle();
      if (!s) return json({ error: "Student not found." }, 400);
      const pw = password();
      const { error } = await admin.auth.admin.updateUserById(s.user_id, { password: pw });
      if (error) return json({ error: error.message }, 400);
      return json({ name: s.display_name, username: s.username, password: pw });
    }

    if (body.action === "delete_student") {
      const { data: s } = await admin.from("students").select("user_id").eq("user_id", body.student_id).maybeSingle();
      if (!s) return json({ error: "Student not found." }, 400);
      const { error } = await admin.auth.admin.deleteUser(s.user_id);
      if (error) return json({ error: error.message }, 400);
      return json({ deleted: true });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

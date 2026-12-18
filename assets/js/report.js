/* RGN_IELTS · students: report a problem to the teacher (with the page, exercise, answers and an optional screenshot) */
(function () {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const CSS = `.rpt-shade{position:fixed;inset:0;background:rgba(10,14,25,.55);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:6vh 12px;overflow:auto}
  .rpt{width:min(520px,100%);background:var(--card,#fff);color:var(--ink,#1b2333);border:1px solid var(--line,#e3e6ec);border-radius:18px;box-shadow:0 18px 48px rgba(0,0,0,.28);padding:20px;font-family:var(--sans,Inter,system-ui,sans-serif)}
  .rpt h3{margin:0 0 4px;font-size:20px}.rpt .about{font-size:14px;color:var(--muted,#667);margin:0 0 14px}
  .rpt label.l{display:block;font-weight:700;font-size:14px;margin:12px 0 6px}
  .rpt textarea{width:100%;min-height:110px;font:inherit;font-size:16px;line-height:1.5;padding:10px 12px;border:1px solid var(--line,#ccd);border-radius:12px;background:var(--field,#fff);color:inherit;resize:vertical;box-sizing:border-box}
  .rpt .shot{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13.5px;color:var(--muted,#667)}
  .rpt .shot img{max-height:90px;max-width:160px;border-radius:8px;border:1px solid var(--line,#ccd)}
  .rpt .shot button,.rpt .pick{border:1px solid var(--line,#ccd);background:var(--panel,#f5f6f8);color:inherit;border-radius:9px;padding:7px 11px;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .rpt .chk{display:flex;gap:8px;align-items:center;font-size:14px;margin-top:12px}
  .rpt .acts{display:flex;gap:8px;align-items:center;margin-top:16px;flex-wrap:wrap}
  .rpt .acts .send{background:var(--acc-fill,#c35037);color:#fff;border:0;border-radius:11px;padding:11px 18px;font:inherit;font-weight:800;cursor:pointer}
  .rpt .acts .cancel{background:transparent;border:1px solid var(--line,#ccd);color:inherit;border-radius:11px;padding:10px 16px;font:inherit;font-weight:700;cursor:pointer}
  .rpt .m{font-size:14px}.rpt .m.err{color:var(--bad,#b3261e)}.rpt .m.ok{color:var(--ok,#1e7f4f);font-weight:700}
  .rpt .mine{margin-top:18px;border-top:1px solid var(--line,#e3e6ec);padding-top:12px}
  .rpt .mine h4{margin:0 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#667)}
  .rpt .r{border:1px solid var(--line,#e3e6ec);border-radius:12px;padding:8px 10px;margin-bottom:8px;font-size:14px}
  .rpt .r .h{display:flex;justify-content:space-between;gap:8px;color:var(--muted,#667);font-size:12.5px}
  .rpt .r .st{font-weight:800}.rpt .r .st.fixed{color:var(--ok,#1e7f4f)}.rpt .r .st.open{color:var(--warn,#8a5a00)}
  .rpt .r .rep{margin-top:6px;background:var(--panel,#f5f6f8);border-radius:8px;padding:6px 8px}`;

  function ensureCss() { if (document.getElementById("rpt-css")) return; const st = document.createElement("style"); st.id = "rpt-css"; st.textContent = CSS; document.head.appendChild(st); }

  async function shrink(file) {
    if (file.size <= 4.5 * 1048576 && /png|jpe?g|webp|gif/.test(file.type)) return file;
    const img = await createImageBitmap(file);
    const sc = Math.min(1, 1920 / img.width), c = document.createElement("canvas");
    c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(new File([b], "screenshot.jpg", { type: "image/jpeg" })), "image/jpeg", 0.85));
  }

  async function open(ctx) {
    ctx = Object.assign({}, window.RGN_PAGECTX || {}, ctx || {});
    if (!window.RGN) return;
    const who = await RGN.me();
    if (!who.user || who.role !== "student") { alert("Reports are sent by students. Log in with a student account."); return; }
    ensureCss();
    const where = [ctx.title, ctx.ex ? `Exercise ${ctx.ex}${ctx.exTitle ? " · " + ctx.exTitle : ""}` : ""].filter(Boolean).join(" · ") || ({ "": "Home page", "index.html": "Home page", "flashcards.html": "Flashcards", "extra.html": "Extra homework" }[location.pathname.split("/").pop()]) || document.title.replace(/ · RGN_IELTS$/, "");
    const hasAns = ctx.answers && Object.values(ctx.answers).some((v) => String(v || "").trim());
    const shade = document.createElement("div"); shade.className = "rpt-shade";
    shade.innerHTML = `<div class="rpt" role="dialog" aria-modal="true" aria-label="Report a problem">
      <h3>⚑ Report a problem</h3><p class="about">About: <b>${esc(where)}</b></p>
      <label class="l" for="rptMsg">What is wrong?</label>
      <textarea id="rptMsg" maxlength="2000" placeholder="For example: Question 5 says my answer is wrong, but I think “tuition” should be accepted. Or: the audio does not play."></textarea>
      <label class="l">Screenshot <span style="font-weight:400;color:var(--muted,#667)">(optional)</span></label>
      <div class="shot" id="rptShot"><label class="pick">📷 Add a picture<input type="file" accept="image/*" id="rptFile" hidden></label><span>or press Ctrl + V to paste one</span></div>
      ${hasAns ? `<label class="chk"><input type="checkbox" id="rptAns" checked> Send my answers for ${esc(ctx.ex)} too</label>` : ""}
      <div class="acts"><button type="button" class="send" id="rptSend">Send to my teacher</button><button type="button" class="cancel" id="rptCancel">Cancel</button><span class="m" id="rptM"></span></div>
      <div class="mine" id="rptMine"></div></div>`;
    document.body.appendChild(shade);
    const $ = (s) => shade.querySelector(s);
    let file = null;
    const close = () => { shade.remove(); document.removeEventListener("paste", onPaste); document.removeEventListener("keydown", onKey); };
    const setFile = (f) => {
      file = f; const box = $("#rptShot");
      if (!f) { box.innerHTML = `<label class="pick">📷 Add a picture<input type="file" accept="image/*" id="rptFile" hidden></label><span>or press Ctrl + V to paste one</span>`; return; }
      const url = URL.createObjectURL(f);
      box.innerHTML = `<img src="${url}" alt="Screenshot"><button type="button" id="rptRm">✕ Remove picture</button>`;
    };
    const onPaste = (e) => { const it = [...(e.clipboardData || {}).items || []].find((x) => x.type.startsWith("image/")); if (it) { e.preventDefault(); setFile(it.getAsFile()); } };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("paste", onPaste); document.addEventListener("keydown", onKey);
    shade.addEventListener("click", (e) => { if (e.target === shade || e.target.id === "rptCancel") close(); if (e.target.id === "rptRm") setFile(null); });
    shade.addEventListener("change", (e) => { if (e.target.id === "rptFile" && e.target.files[0]) setFile(e.target.files[0]); });
    setTimeout(() => $("#rptMsg").focus(), 0);

    // the student's earlier reports, with the teacher's reply
    RGN.sb.from("reports").select("created_at, unit, ex, section, message, status, reply, context").order("created_at", { ascending: false }).limit(5).then(({ data }) => {
      if (!data || !data.length) return;
      $("#rptMine").innerHTML = `<h4>Your recent reports</h4>${data.map((r) => `<div class="r"><div class="h"><span>${new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · ${esc((r.context && r.context.title) || (r.unit ? "Unit " + r.unit : ""))}${r.ex ? " · " + esc(r.ex) : ""}</span>
        <span class="st ${r.status}">${r.status === "fixed" ? "✓ Fixed" : "Waiting"}</span></div><div>${esc(r.message.length > 140 ? r.message.slice(0, 139) + "…" : r.message)}</div>${r.reply ? `<div class="rep"><b>Teacher:</b> ${esc(r.reply)}</div>` : ""}</div>`).join("")}`;
    });

    $("#rptSend").addEventListener("click", async () => {
      const btn = $("#rptSend"), m = $("#rptM"), msg = $("#rptMsg").value.trim();
      if (msg.length < 3) { m.className = "m err"; m.textContent = "Please write what is wrong."; return; }
      btn.disabled = true; m.className = "m"; m.textContent = "Sending…";
      try {
        let image = null;
        if (file) {
          const f = await shrink(file), ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
          const path = `${who.user.id}/${Date.now()}.${ext}`;
          const up = await RGN.sb.storage.from("reports").upload(path, f, { contentType: f.type });
          if (up.error) throw new Error("The picture could not be uploaded. " + RGN.friendly(up.error));
          image = path;
        }
        const context = { title: where, browser: navigator.userAgent, screen: `${innerWidth}×${innerHeight}`, theme: document.documentElement.dataset.theme || "light" };
        if (hasAns && $("#rptAns") && $("#rptAns").checked) { context.answers = ctx.answers; if (ctx.result) context.result = ctx.result; }
        const page = location.pathname.split("/").pop() + location.search + location.hash;
        const { error } = await RGN.sb.from("reports").insert({ student_id: who.user.id, page, unit: ctx.unit || null, section: ctx.section || null, ex: ctx.ex || null, context, message: msg, image, status: "open" });
        if (error) throw new Error(/row-level|policy/i.test(error.message) ? "You have sent a lot of reports today. Please try again tomorrow, or tell your teacher in class." : RGN.friendly(error));
        m.className = "m ok"; m.textContent = "✓ Sent. Thank you! Your teacher will look at it.";
        setTimeout(close, 1800);
      } catch (e) { btn.disabled = false; m.className = "m err"; m.textContent = e.message || String(e); }
    });
  }
  window.RGNReport = { open };
})();

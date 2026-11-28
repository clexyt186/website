/* Notes: anything worth writing down - a pen that looks off, a blocked drinker, a delivery, a visitor.
 * Dated, optionally for one pen. Works offline: notes wait on the device and go up with the next sync. */
(function () {
  "use strict";
  const EG = window.EG;
  const { $, $$, esc } = EG;
  const QKEY = () => (EG.isDemo && EG.isDemo() ? "eg_demo_notes_q" : "eg_notes_q");
  const queue = () => JSON.parse(localStorage.getItem(QKEY()) || "[]");
  const setQueue = (q) => localStorage.setItem(QKEY(), JSON.stringify(q));

  /** sends notes that waited on this device; called by EG.sync */
  EG.syncNotes = async () => {
    const q = queue();
    if (!q.length) return 0;
    const r = await EG.api.post("/api/notes", { notes: q });
    const done = new Set(r.results.filter((x) => x.result !== "refused").map((x) => x.uid));
    setQueue(queue().filter((n) => !done.has(n.uid)));
    return done.size;
  };
  EG.pendingNotes = () => queue().length;

  EG.views.notes = async (main) => {
    const t = EG.state.config.trial, npens = t.pens;
    const st = JSON.parse(sessionStorage.getItem("eg_notes") || "{}");
    main.innerHTML = `<div class="page-head"><div><h1>Notes</h1><p class="muted">Anything worth writing down: a pen that looks off, a blocked drinker, a delivery, a visitor. Everyone with access to notes can read them.</p></div></div>
      <div class="grid two notes-grid">
        <div class="card"><h2>New note</h2>
          <div class="inline-fields"><div class="field"><label for="n-date">Date</label><input type="date" id="n-date" value="${EG.today()}" max="${EG.addDays(EG.today(), 1)}"></div>
            <div class="field"><label for="n-pen">Pen <span class="dim">(optional)</span></label><input type="number" id="n-pen" inputmode="numeric" min="1" max="${npens}" placeholder="all pens"></div></div>
          <div class="field"><label for="n-text">Note</label><textarea id="n-text" rows="5" placeholder="What happened?"></textarea></div>
          <button class="btn primary big" id="n-save">Save note</button>
          <p class="dim small" style="margin-top:.6rem">Works offline - it goes up with the next sync.</p></div>
        <div class="card"><div class="row between"><h2 style="margin:0">Notes</h2>
          <div class="row"><input type="number" id="n-filter" placeholder="pen" min="1" max="${npens}" value="${esc(st.pen || "")}" style="max-width:110px;min-height:42px"></div></div>
          <div id="n-list" style="margin-top:.8rem"><p class="dim">Loading…</p></div></div>
      </div>`;
    const draw = async () => {
      const pen = $("#n-filter").value;
      sessionStorage.setItem("eg_notes", JSON.stringify({ pen }));
      const waiting = queue().filter((n) => !pen || String(n.pen || "") === pen);
      let rows = [], offline = false;
      try {
        rows = (await EG.api.get(`/api/notes?from=${t.start_date}&to=${EG.addDays(EG.today(), 1)}${pen ? "&pen=" + pen : ""}`)).rows;
        await EG.local.setCache("notes:" + pen, rows);
      } catch (e) { rows = (await EG.local.getCache("notes:" + pen)) || []; offline = true; }
      const me = EG.state.person;
      const item = (n, wait) => `<div class="note ${wait ? "waiting" : ""}"><div class="note-head"><strong>${esc(EG.niceDate(n.date))}</strong>
          ${n.pen ? `<span class="chip">Pen ${n.pen}</span>` : `<span class="chip">All pens</span>`}
          <span class="dim small">${esc(n.person || me.name)}${wait ? " · waiting to sync" : ""}</span>
          ${!wait && (me.is_admin || n.person_id === me.id) ? `<button class="btn small ghost" data-del="${n.id}" aria-label="Delete">✕</button>` : ""}</div>
        <div class="note-text">${esc(n.text).replace(/\n/g, "<br>")}</div></div>`;
      ($("#n-list") || {}).innerHTML = (offline ? `<div class="warnbox">Offline - showing the notes saved on this device.</div>` : "") +
        ((waiting.length || rows.length) ? waiting.map((n) => item(n, true)).join("") + rows.map((n) => item(n, false)).join("")
          : `<p class="dim">No notes${pen ? " for pen " + esc(pen) : ""} yet.</p>`);
      $$("[data-del]").forEach((b) => b.onclick = async () => {
        if (!(await EG.confirm("Delete this note?"))) return;
        try { await EG.api.post(`/api/notes/${b.dataset.del}/delete`); draw(); } catch (e) { EG.flash(e.message, "bad"); }
      });
    };
    $("#n-filter").oninput = draw;
    $("#n-save").onclick = async () => {
      const text = $("#n-text").value.trim();
      if (!text) { EG.flash("Write something first.", "bad"); return; }
      const pen = $("#n-pen").value ? Number($("#n-pen").value) : null;
      if (pen !== null && !(pen >= 1 && pen <= npens)) { EG.flash(`Pen must be 1–${npens}.`, "bad"); return; }
      setQueue([...queue(), { uid: EG.uid(), date: $("#n-date").value || EG.today(), pen, text, created: Math.floor(Date.now() / 1000), person: EG.state.person.name }]);
      $("#n-text").value = ""; $("#n-pen").value = "";
      try { await EG.syncNotes(); EG.flash("Note saved"); } catch (e) { EG.flash("Saved on this device - it goes up when there's signal.", "warn"); }
      EG.updateSyncChip(); draw();
    };
    draw();
  };
})();

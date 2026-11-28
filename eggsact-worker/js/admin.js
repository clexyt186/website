/* EGGSACT admin side. Every action here is checked again by the server (admins only) -
 * hiding these screens is not the security, the server is. */
(function () {
  "use strict";
  const EG = window.EG;
  const { $, $$, esc, fmt } = EG;
  const cfg = () => EG.state.config;

  // ---------------------------------------------------------------- month calendar
  /** opts: {month: "YYYY-MM", selected, items: {date: [{label, done}]}, onSelect(date), onMonth(month)} */
  function calendar(el, opts) {
    if (!el) return;
    const [y, m] = opts.month.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const startDow = (first.getDay() + 6) % 7; // Monday first
    const start = new Date(y, m - 1, 1 - startDow);
    const title = first.toLocaleDateString([], { month: "long", year: "numeric" });
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const iso = EG.isoDate(d);
      const items = (opts.items[iso] || []);
      cells += `<div class="day ${d.getMonth() !== m - 1 ? "other" : ""} ${iso === EG.today() ? "today" : ""} ${iso === opts.selected ? "sel" : ""}" data-day="${iso}">
        <span class="num">${d.getDate()}</span>${items.slice(0, 3).map((it) => `<span class="item ${it.done ? "done" : ""}">${esc(it.label)}</span>`).join("")}
        ${items.length > 3 ? `<span class="more">+${items.length - 3} more</span>` : ""}${items.length ? `<span class="count">${items.length}</span>` : ""}</div>`;
      if (i === 34) { const nx = new Date(start); nx.setDate(start.getDate() + 35); if (nx.getMonth() !== m - 1) break; }
    }
    el.innerHTML = `<div class="row between" style="margin-bottom:.7rem"><button class="btn" data-mon="-1">‹</button><h2 style="margin:0">${esc(title)}</h2><button class="btn" data-mon="1">›</button></div>
      <div class="cal">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="dow">${d}</div>`).join("")}${cells}</div>`;
    $$("[data-day]", el).forEach((c) => c.onclick = () => opts.onSelect(c.dataset.day));
    $$("[data-mon]", el).forEach((b) => b.onclick = () => {
      const d = new Date(y, m - 1 + Number(b.dataset.mon), 1);
      opts.onMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    });
  }
  const monthRange = (month) => {
    const [y, m] = month.split("-").map(Number);
    return [EG.isoDate(new Date(y, m - 1, -6)), EG.isoDate(new Date(y, m, 7))];
  };

  // ---------------------------------------------------------------- admin home
  const SECTIONS = [
    ["people", "People & permissions", "Who can log in, and which tabs each person sees."],
    ["roster", "Work schedule", "Calendar of who works on which day, and when."],
    ["tasks", "Task calendar", "Calendar of jobs to do each day. Workers see these."],
    ["hours", "Hours & sign-ins", "Sign-in / sign-out times, photos, hours. Print any time."],
    ["fields", "Tabs & fields", "Which tabs show, what each field is called, too-low / too-high limits."],
    ["trial", "Trial & pens", "Trial ID, house, number of pens, birds per pen."],
    ["devices", "Devices", "Phones and tablets using this server. Block a lost one."],
    ["server", "Server & backups", "CLEVITA licence, OneDrive / Google Drive folder, activity."],
    ["notice", "Send a notice", "Post a notification to everyone or admins."],
  ];
  EG.adminSections = SECTIONS;

  EG.views.admin = async (main, section) => {
    if (!EG.state.person.is_admin) { main.innerHTML = `<div class="card"><p>Admins only.</p></div>`; return; }
    if (!section) {
      main.innerHTML = `<div class="page-head"><div><h1>Admin</h1><p class="muted">Full access to EGGSACT for ${esc(EG.state.company || "this farm")}.</p></div></div>
        <div class="grid three">${SECTIONS.map(([id, t, d]) => `<a class="tile" href="#/admin/${id}"><strong>${esc(t)}</strong><span>${esc(d)}</span></a>`).join("")}</div>`;
      return;
    }
    const fn = ADMIN[section];
    if (!fn) { main.innerHTML = `<div class="card"><p>Unknown page.</p></div>`; return; }
    await fn(main);
  };

  const ADMIN = {};

  // ---------------------------------------------------------------- people
  ADMIN.people = async (main) => {
    main.innerHTML = `<div class="page-head"><div><h1>People & permissions</h1><p class="muted">Everyone signs in with name + PIN. Admins need a password of 8+ characters. Egg quality is always open to everyone.</p></div>
      <button class="btn primary" id="p-add">Add person</button></div><div id="p-list"><p class="dim">Loading…</p></div>`;
    const load = async () => {
      const r = await EG.api.get("/api/admin/people");
      ($("#p-list") || {}).innerHTML = `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Can use</th><th>Status</th><th></th></tr></thead><tbody>
        ${r.rows.map((p) => `<tr><td><strong>${esc(p.name)}</strong></td><td>${p.is_admin ? `<span class="chip ok">Admin</span>` : "Worker"}</td>
          <td style="white-space:normal;max-width:420px" class="small">${p.is_admin ? "Everything" : esc(permLabels(p.perms).join(", ") || "Egg quality only")}</td>
          <td>${!p.active ? `<span class="chip bad">off</span>` : p.locked_until > Date.now() / 1000 ? `<span class="chip warn">locked</span>` : `<span class="chip ok">active</span>`}</td>
          <td><button class="btn small" data-edit="${p.id}">Edit</button></td></tr>`).join("")}</tbody></table></div>`;
      $$("[data-edit]").forEach((b) => b.onclick = () => editPerson(r.rows.find((p) => p.id === Number(b.dataset.edit)), r.default_perms, load));
    };
    $("#p-add").onclick = async () => { const r = await EG.api.get("/api/admin/people"); editPerson(null, r.default_perms, load); };
    load().catch((e) => { ($("#p-list") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; });
  };
  function allPerms() {
    return [...cfg().tabs.map((t) => [t.id, `${t.label}${t.locked ? " (always on)" : ""}${t.enabled ? "" : " (tab hidden)"}`, t.locked]),
      ...Object.entries(cfg().extra_perms).map(([k, v]) => [k, v, false])];
  }
  function permLabels(perms) {
    const m = Object.fromEntries(allPerms().map(([k, v]) => [k, v.replace(/ \(.*\)$/, "")]));
    return perms.map((p) => m[p] || p);
  }
  function editPerson(p, defaults, after) {
    const perms = p ? p.perms : defaults;
    EG.modal(`<h2>${p ? "Edit " + esc(p.name) : "Add a person"}</h2>
      <div class="field"><label>Name</label><input type="text" id="pe-name" value="${esc(p ? p.name : "")}" autocomplete="off"></div>
      <div class="field"><label>${p ? "New PIN / password (leave empty to keep)" : "PIN (4+ digits) or password"}</label><input type="password" id="pe-pin" autocomplete="new-password"></div>
      ${p && p.is_admin ? `<label class="check" style="margin-bottom:.6rem"><input type="checkbox" id="pe-admin" checked disabled> Admin - the farm owner (full access; 8+ character password)</label>`
        : `<input type="checkbox" id="pe-admin" class="hidden"><p class="small dim">Workers get exactly what you tick below - on their phone and on the farm tablet.</p>`}
      ${p ? `<label class="check" style="margin-bottom:.6rem"><input type="checkbox" id="pe-active" ${p.active ? "checked" : ""}> Active (can log in)</label>` : ""}
      <div id="pe-perms"><h3 style="margin-top:1rem">Can use</h3><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:.5rem">
        ${allPerms().map(([k, v, locked]) => `<label class="check"><input type="checkbox" data-perm="${k}" ${locked || perms.includes(k) ? "checked" : ""} ${locked ? "disabled" : ""}> ${esc(v)}</label>`).join("")}</div></div>
      <div id="pe-msg"></div>
      <div class="row" style="justify-content:flex-end;margin-top:1rem">${p && p.locked_until > Date.now() / 1000 ? `<button class="btn" id="pe-unlock">Unlock</button>` : ""}<button class="btn" data-close>Cancel</button><button class="btn primary" id="pe-save">Save</button></div>`,
    (m, close) => {
      const togglePerms = () => { $("#pe-perms", m).style.opacity = $("#pe-admin", m).checked ? .4 : 1; };
      $("#pe-admin", m).onchange = togglePerms; togglePerms();
      const save = async (extra) => {
        const body = { name: $("#pe-name", m).value.trim(), is_admin: $("#pe-admin", m).checked,
          perms: $$("[data-perm]", m).filter((c) => c.checked && !c.disabled).map((c) => c.dataset.perm),
          active: p ? $("#pe-active", m).checked : true, ...extra };
        const pin = $("#pe-pin", m).value; if (pin) body.pin = pin;
        if (p) body.id = p.id;
        try { await EG.api.post("/api/admin/people", body); close(); EG.flash("Saved"); after(); await EG.refreshPeople(); }
        catch (e) { $("#pe-msg", m).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
      };
      $("#pe-save", m).onclick = () => save({});
      const u = $("#pe-unlock", m); if (u) u.onclick = () => save({ unlock: true });
    });
  }

  // ---------------------------------------------------------------- roster calendar (who works when)
  ADMIN.roster = async (main) => {
    let month = sessionStorage.getItem("eg_rost_m") || EG.today().slice(0, 7);
    let sel = sessionStorage.getItem("eg_rost_d") || EG.today();
    const people = (await EG.api.get("/api/admin/people")).rows.filter((p) => p.active);
    main.innerHTML = `<div class="page-head"><div><h1>Work schedule</h1><p class="muted">Click a day, then add who works and from when to when. Only admins see this.</p></div></div>
      <div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(300px,1fr)"><div class="card" id="r-cal"></div><div class="card" id="r-day"></div></div>`;
    if (window.innerWidth < 900) $(".grid", main).style.gridTemplateColumns = "1fr";
    let rows = [];
    const load = async () => {
      sessionStorage.setItem("eg_rost_m", month); sessionStorage.setItem("eg_rost_d", sel);
      const [a, b] = monthRange(month);
      rows = (await EG.api.get(`/api/roster?from=${a}&to=${b}`)).rows;
      const items = {};
      rows.forEach((r) => (items[r.date] = items[r.date] || []).push({ label: `${r.start} ${r.name}` }));
      calendar($("#r-cal"), { month, selected: sel, items, onSelect: (d) => { sel = d; load(); }, onMonth: (mm) => { month = mm; load(); } });
      const day = rows.filter((r) => r.date === sel);
      ($("#r-day") || {}).innerHTML = `<h2>${EG.niceDate(sel)}</h2>${day.length ? day.map((r) => `<div class="list-item"><span class="time">${esc(r.start)}</span>
        <div class="grow"><strong>${esc(r.name)}</strong><div class="small muted">${esc(r.start)} – ${esc(r.end)}${r.note ? " · " + esc(r.note) : ""}</div></div>
        <button class="btn small danger" data-del="${r.id}">Remove</button></div>`).join("") : `<p class="dim">Nobody scheduled.</p>`}
        <h3 style="margin-top:1.2rem">Add to this day</h3>
        <div class="field"><label>Person</label><select id="r-person">${people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div>
        <div class="inline-fields"><div class="field"><label>From</label><input type="time" id="r-start" value="07:00"></div><div class="field"><label>To</label><input type="time" id="r-end" value="16:00"></div></div>
        <div class="field"><label>Note</label><input type="text" id="r-note" placeholder="e.g. egg collection"></div>
        <div class="field"><label>Repeat for how many days</label><input type="number" id="r-rep" value="1" min="1" max="62"></div>
        <button class="btn primary" id="r-add">Add</button>`;
      $$("[data-del]").forEach((b) => b.onclick = async () => { await EG.api.post(`/api/roster/${b.dataset.del}/delete`); load(); });
      $("#r-add").onclick = async () => {
        try {
          await EG.api.post("/api/roster", { person_id: Number($("#r-person").value), date: sel, start: $("#r-start").value, end: $("#r-end").value,
            note: $("#r-note").value, repeat_days: Number($("#r-rep").value) || 1 });
          EG.flash("Added"); load();
        } catch (e) { EG.flash(e.message, "bad"); }
      };
    };
    load().catch((e) => EG.flash(e.message, "bad"));
  };

  // ---------------------------------------------------------------- task calendar (what needs doing)
  ADMIN.tasks = async (main) => {
    let month = sessionStorage.getItem("eg_task_m") || EG.today().slice(0, 7);
    let sel = sessionStorage.getItem("eg_task_d") || EG.today();
    const people = (await EG.api.get("/api/admin/people")).rows.filter((p) => p.active);
    main.innerHTML = `<div class="page-head"><div><h1>Task calendar</h1><p class="muted">Click a day, then add tasks at a time. Workers see them as a list on their Tasks tab.</p></div></div>
      <div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(300px,1fr)"><div class="card" id="k-cal"></div><div class="card" id="k-day"></div></div>`;
    if (window.innerWidth < 900) $(".grid", main).style.gridTemplateColumns = "1fr";
    const load = async () => {
      sessionStorage.setItem("eg_task_m", month); sessionStorage.setItem("eg_task_d", sel);
      const [a, b] = monthRange(month);
      const rows = (await EG.api.get(`/api/tasks?from=${a}&to=${b}`)).rows;
      const items = {};
      rows.forEach((r) => (items[r.date] = items[r.date] || []).push({ label: `${r.time || ""} ${r.title}`.trim(), done: !!r.done_by }));
      calendar($("#k-cal"), { month, selected: sel, items, onSelect: (d) => { sel = d; load(); }, onMonth: (mm) => { month = mm; load(); } });
      const day = rows.filter((r) => r.date === sel);
      ($("#k-day") || {}).innerHTML = `<h2>${EG.niceDate(sel)}</h2><div id="k-list">${day.length ? day.map((t) => EG.taskRow(t).replace("</label></div>", `</label><button class="btn small danger" data-del="${t.id}">✕</button></div>`)).join("") : `<p class="dim">No tasks.</p>`}</div>
        <h3 style="margin-top:1.2rem">Add a task</h3>
        <div class="inline-fields"><div class="field"><label>Time</label><input type="time" id="k-time" value="08:00"></div>
          <div class="field"><label>For</label><select id="k-who"><option value="">Everyone</option>${people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div></div>
        <div class="field"><label>Task</label><input type="text" id="k-title" placeholder="e.g. Weigh feed for pens 1–56"></div>
        <div class="field"><label>Notes</label><input type="text" id="k-notes"></div>
        <div class="field"><label>Repeat for how many days</label><input type="number" id="k-rep" value="1" min="1" max="62"></div>
        <button class="btn primary" id="k-add">Add task</button>`;
      EG.bindTaskChecks($("#k-list"));
      $$("[data-del]").forEach((b) => b.onclick = async () => { await EG.api.post(`/api/tasks/${b.dataset.del}/delete`); load(); });
      $("#k-add").onclick = async () => {
        try {
          await EG.api.post("/api/tasks", { date: sel, time: $("#k-time").value, title: $("#k-title").value, notes: $("#k-notes").value,
            assigned_to: $("#k-who").value ? Number($("#k-who").value) : null, repeat_days: Number($("#k-rep").value) || 1 });
          EG.flash("Task added"); load();
        } catch (e) { EG.flash(e.message, "bad"); }
      };
    };
    load().catch((e) => EG.flash(e.message, "bad"));
  };

  // ---------------------------------------------------------------- hours report (printable)
  ADMIN.hours = async (main) => {
    const s0 = JSON.parse(sessionStorage.getItem("eg_hours") || "{}");
    main.innerHTML = `<div class="page-head"><div><h1>Hours & sign-ins</h1><p class="muted">From the farm tablet. Offline sign-ins are marked - check their photo.</p></div></div>
      <div class="card tight no-print"><div class="inline-fields"><div><label>From</label><input type="date" id="h-from" value="${s0.from || EG.addDays(EG.today(), -6)}"></div>
        <div><label>To</label><input type="date" id="h-to" value="${s0.to || EG.today()}"></div>
        <div style="align-self:end"><div class="row"><button class="btn primary" id="h-go">Show</button><button class="btn" id="h-print">Print</button></div></div></div></div>
      <div class="print-only"><h1>EGGSACT - hours worked</h1></div><div id="h-body"></div>`;
    const load = async () => {
      const from = $("#h-from").value, to = $("#h-to").value;
      sessionStorage.setItem("eg_hours", JSON.stringify({ from, to }));
      const r = await EG.api.get(`/api/attendance?from=${from}&to=${to}`);
      const tot = {};
      r.rows.forEach((a) => { tot[a.name] = (tot[a.name] || 0) + (a.hours || 0); });
      ($("#h-body") || {}).innerHTML = `<p class="muted">${esc(cfg().trial.house)} · ${esc(from)} to ${esc(to)}</p>
        <div class="card"><h2>Totals</h2><div class="table-wrap"><table><thead><tr><th>Person</th><th class="num">Hours</th><th class="num">Days</th></tr></thead><tbody>
        ${Object.entries(tot).sort().map(([n, h]) => `<tr><td>${esc(n)}</td><td class="num">${fmt(h, 2)}</td><td class="num">${r.rows.filter((a) => a.name === n).length}</td></tr>`).join("") || `<tr><td colspan="3" class="dim">No sign-ins.</td></tr>`}
        </tbody></table></div></div>
        <div class="card"><h2>Every sign-in</h2><div class="table-wrap"><table><thead><tr><th>Date</th><th>Person</th><th>In</th><th>Out</th><th class="num">Hours</th><th>Checked</th><th class="no-print">Photos</th><th class="no-print"></th></tr></thead><tbody>
        ${r.rows.map((a) => `<tr><td>${esc(a.date)}</td><td>${esc(a.name)}</td><td>${esc(a.in_text)}</td><td>${esc(a.out_text) || `<span class="chip warn">still in</span>`}</td>
          <td class="num">${fmt(a.hours, 2)}</td><td>${a.verified ? "PIN" : `<span class="chip warn">offline</span>`}${a.note ? ` <span class="small dim">${esc(a.note)}</span>` : ""}</td>
          <td class="no-print">${a.photo_in ? `<button class="btn small" data-photo="${esc(a.photo_in)}">in</button>` : ""} ${a.photo_out ? `<button class="btn small" data-photo="${esc(a.photo_out)}">out</button>` : ""}</td>
          <td class="no-print"><button class="btn small" data-fix="${a.id}">Fix</button></td></tr>`).join("")}</tbody></table></div></div>`;
      $$("[data-photo]").forEach((b) => b.onclick = async () => {
        const p = await EG.api.get(`/api/attendance/photo/${encodeURIComponent(b.dataset.photo)}`);
        EG.modal(`<img src="${p.data}" alt="sign-in photo" style="width:100%;border-radius:12px"><div class="row" style="justify-content:flex-end;margin-top:.8rem"><button class="btn" data-close>Close</button></div>`);
      });
      $$("[data-fix]").forEach((b) => b.onclick = () => fixPunch(r.rows.find((a) => a.id === Number(b.dataset.fix)), load));
    };
    $("#h-go").onclick = () => load().catch((e) => EG.flash(e.message, "bad"));
    $("#h-print").onclick = () => window.print();
    load().catch((e) => { ($("#h-body") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; });
  };
  function fixPunch(a, after) {
    const toLocal = (ts) => { if (!ts) return ""; const d = new Date(ts * 1000); return `${EG.isoDate(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    EG.modal(`<h2>Fix ${esc(a.name)} · ${esc(a.date)}</h2>
      <div class="field"><label>Signed in</label><input type="datetime-local" id="fx-in" value="${toLocal(a.sign_in)}"></div>
      <div class="field"><label>Signed out</label><input type="datetime-local" id="fx-out" value="${toLocal(a.sign_out)}"></div>
      <div class="field"><label>Note (why it was changed)</label><input type="text" id="fx-note" value="${esc(a.note || "")}"></div>
      ${a.verified ? "" : `<label class="check"><input type="checkbox" id="fx-ver"> I checked the photo - mark as verified</label>`}
      <div class="row" style="justify-content:flex-end;margin-top:1rem"><button class="btn" data-close>Cancel</button><button class="btn primary" id="fx-save">Save</button></div>`, (m, close) => {
      $("#fx-save", m).onclick = async () => {
        const ts = (v) => v ? Math.floor(new Date(v).getTime() / 1000) : null;
        try {
          await EG.api.post(`/api/attendance/${a.id}/edit`, { sign_in: ts($("#fx-in", m).value), sign_out: ts($("#fx-out", m).value),
            note: $("#fx-note", m).value, verified: $("#fx-ver", m) ? $("#fx-ver", m).checked : false });
          close(); after();
        } catch (e) { EG.flash(e.message, "bad"); }
      };
    });
  }

  // ---------------------------------------------------------------- tabs & fields editor
  ADMIN.fields = async (main) => {
    let tabs = JSON.parse(JSON.stringify(cfg().tabs));
    const render = () => {
      main.innerHTML = `<div class="page-head"><div><h1>Tabs & fields</h1><p class="muted">Tick which tabs show. Rename any field (e.g. Diameter → Thickness), set when a value is too low or too high, add or remove fields. Egg quality always stays on for everyone.</p></div>
        <div class="row"><button class="btn" id="tf-reset">Reset to defaults</button><button class="btn primary" id="tf-save">Save changes</button></div></div>
        ${tabs.map((t, ti) => `<div class="card" data-ti="${ti}">
          <div class="row between"><div class="row"><label class="check"><input type="checkbox" data-en="${ti}" ${t.enabled ? "checked" : ""} ${t.locked ? "disabled" : ""}>
            <strong style="font-size:1.1rem">Show tab</strong></label>${t.locked ? `<span class="chip ok">always on</span>` : ""}</div>
            <span class="dim small">${t.per === "day" ? "once a day" : t.per === "pen" ? "per pen per day" : "per pen, several per day"}</span></div>
          <div class="inline-fields" style="margin-top:.8rem"><div class="field"><label>Tab name</label><input type="text" data-tl="${ti}" value="${esc(t.label)}"></div>
            ${t.per === "pen_sample" ? `<div class="field"><label>Each entry is a…</label><input type="text" data-ts="${ti}" value="${esc(t.sample_label || "")}"></div>` : ""}</div>
          ${t.fields.map((f, fi) => `<div class="field-row">
            <div><label>Field name</label><input type="text" data-fl="${ti}.${fi}" value="${esc(f.label)}"></div>
            <div><label>Unit</label><input type="text" data-fu="${ti}.${fi}" value="${esc(f.unit || "")}"></div>
            ${f.type === "text" ? `<div class="dim small" style="grid-column:span 3;align-self:center">text field</div>` : `
            <div><label>Too low below</label><input type="number" step="any" data-flo="${ti}.${fi}" value="${f.low ?? ""}"></div>
            <div><label>Too high above</label><input type="number" step="any" data-fhi="${ti}.${fi}" value="${f.high ?? ""}"></div>
            <div><label>${t.id === "scales" ? "Should read" : "Type"}</label>${t.id === "scales" ? `<input type="number" step="any" data-fref="${ti}.${fi}" value="${f.reference ?? ""}">` :
              `<select data-ft="${ti}.${fi}"><option value="num" ${f.type === "num" ? "selected" : ""}>decimal</option><option value="int" ${f.type === "int" ? "selected" : ""}>whole</option></select>`}</div>`}
            <div class="row" style="gap:.3rem"><label class="check small" title="Hide from the capture screen"><input type="checkbox" data-fh="${ti}.${fi}" ${f.hidden ? "checked" : ""}> hide</label>
              <button class="btn small danger" data-fdel="${ti}.${fi}" title="Remove field">✕</button></div></div>`).join("")}
          <button class="btn small" data-fadd="${ti}">+ Add field</button></div>`).join("")}
        <div class="card"><h2>Add a new tab</h2><div class="inline-fields"><div class="field"><label>Tab name</label><input type="text" id="nt-label" placeholder="e.g. Litter score"></div>
          <div class="field"><label>Captured</label><select id="nt-per"><option value="pen">per pen per day</option><option value="pen_sample">per pen, several per day</option><option value="day">once a day</option></select></div></div>
          <button class="btn" id="nt-add">Add tab</button></div>`;
      bind();
    };
    const pick = (attr) => (k) => { const [ti, fi] = k.split(".").map(Number); return tabs[ti].fields[fi]; };
    const collect = () => {
      $$("[data-en]").forEach((c) => { tabs[c.dataset.en].enabled = c.checked || !!tabs[c.dataset.en].locked; });
      $$("[data-tl]").forEach((c) => { tabs[c.dataset.tl].label = c.value; });
      $$("[data-ts]").forEach((c) => { tabs[c.dataset.ts].sample_label = c.value; });
      const f = pick();
      const num = (v) => v === "" ? undefined : Number(v);
      $$("[data-fl]").forEach((c) => { f(c.dataset.fl).label = c.value; });
      $$("[data-fu]").forEach((c) => { f(c.dataset.fu).unit = c.value; });
      $$("[data-flo]").forEach((c) => { const x = f(c.dataset.flo); x.low = num(c.value); if (x.low === undefined) delete x.low; });
      $$("[data-fhi]").forEach((c) => { const x = f(c.dataset.fhi); x.high = num(c.value); if (x.high === undefined) delete x.high; });
      $$("[data-fref]").forEach((c) => { const x = f(c.dataset.fref); x.reference = num(c.value); if (x.reference === undefined) delete x.reference; });
      $$("[data-ft]").forEach((c) => { f(c.dataset.ft).type = c.value; });
      $$("[data-fh]").forEach((c) => { const x = f(c.dataset.fh); if (c.checked) x.hidden = true; else delete x.hidden; });
    };
    const slug = (s, taken) => {
      let b = s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 34) || "field";
      if (!/^[a-z]/.test(b)) b = "f_" + b;
      let id = b, i = 2; while (taken.has(id)) id = `${b}_${i++}`;
      return id;
    };
    function bind() {
      $$("[data-fdel]").forEach((b) => b.onclick = async () => {
        collect(); const [ti, fi] = b.dataset.fdel.split(".").map(Number);
        if (tabs[ti].locked && tabs[ti].fields.length === 1) { EG.flash("Egg quality needs at least one field.", "bad"); return; }
        if (!(await EG.confirm(`Remove "${tabs[ti].fields[fi].label}"? Data already captured stays on the server, it just won't be asked any more.`))) return;
        tabs[ti].fields.splice(fi, 1); render();
      });
      $$("[data-fadd]").forEach((b) => b.onclick = () => {
        collect(); const t = tabs[Number(b.dataset.fadd)];
        const label = prompt("Name of the new field (e.g. Haugh units):"); if (!label) return;
        t.fields.push({ id: slug(label, new Set(t.fields.map((x) => x.id))), label, unit: "", type: "num" }); render();
      });
      $("#nt-add").onclick = () => {
        collect(); const label = $("#nt-label").value.trim(); if (!label) { EG.flash("Give the tab a name.", "bad"); return; }
        const per = $("#nt-per").value;
        const t = { id: slug(label, new Set(tabs.map((x) => x.id))), label, per, enabled: true, fields: [{ id: "value", label: "Value", unit: "", type: "num" }] };
        if (per === "pen_sample") t.sample_label = "Sample";
        tabs.push(t); render();
      };
      $("#tf-save").onclick = async () => {
        collect();
        try {
          const r = await EG.api.post("/api/admin/tabs", { tabs });
          EG.state.config.tabs = r.tabs; await EG.saveConfigCache(); tabs = JSON.parse(JSON.stringify(r.tabs));
          EG.flash("Saved - every device picks this up on its next sync."); EG.renderNav(); render();
        } catch (e) { EG.flash(e.message, "bad"); }
      };
      $("#tf-reset").onclick = async () => {
        if (!(await EG.confirm("Put every tab and field back to the EGGSACT defaults?"))) return;
        const r = await EG.api.post("/api/admin/tabs/reset"); EG.state.config.tabs = r.tabs; await EG.saveConfigCache();
        tabs = JSON.parse(JSON.stringify(r.tabs)); EG.renderNav(); render();
      };
    }
    render();
  };

  // ---------------------------------------------------------------- trial & pens
  ADMIN.trial = async (main) => {
    const t = cfg().trial;
    main.innerHTML = `<div class="page-head"><div><h1>Trial & pens</h1><p class="muted">Excel files to import must have the trial ID in their name.</p></div></div>
      <div class="card"><div class="inline-fields">
        <div class="field"><label>Trial ID</label><input type="text" id="tr-id" value="${esc(t.trial_id)}"></div>
        <div class="field"><label>House</label><input type="text" id="tr-house" value="${esc(t.house)}"></div>
        <div class="field"><label>Number of pens</label><input type="number" id="tr-pens" value="${t.pens}"></div>
        <div class="field"><label>Birds per pen (normally)</label><input type="number" id="tr-birds" value="${t.default_birds}"></div>
        <div class="field"><label>Trial start date</label><input type="date" id="tr-start" value="${esc(t.start_date)}"></div>
        <div class="field"><label>Bird age at start (weeks)</label><input type="number" id="tr-age" value="${t.start_age_weeks}"></div>
        <div class="field"><label>Trial length (weeks)</label><input type="number" id="tr-weeks" value="${t.trial_weeks ?? 21}"></div>
        <div class="field"><label>Breed</label><input type="text" id="tr-breed" value="${esc(t.breed || "")}"></div></div>
        <div class="grid two" style="margin-top:.4rem">
          <div><h3>Body-weight crate</h3>
            <p class="small muted">When a pen's hens are weighed together in a crate (a file's BW_SAMPLE_TOTAL), the crate's weight comes off before dividing by the hens. Add a line whenever the crate changes - each weight counts from its date until the next line.</p>
            <div id="tr-crates" class="dated-list"></div><button class="btn small" data-add="crates">+ Add a crate weight</button></div>
          <div><h3>Feed put in</h3>
            <p class="small muted">Feed put into every pen on a date when the data doesn't say how much (e.g. 8000 g). On a day with a feed check it counts as what was added after weighing; otherwise as a fresh fill of an empty trough. Add a line each time.</p>
            <div id="tr-feeds" class="dated-list"></div><button class="btn small" data-add="feeds">+ Add feed put in</button></div>
        </div>
        <button class="btn primary" id="tr-save" style="margin-top:1rem">Save trial</button></div>
      <div class="card"><div class="row between"><div><h2>Pens</h2><p class="muted">Change birds per pen here (6 or 7), or on any capture screen. Treatments come from the imported Excel, or type them.</p></div>
        <div class="row"><button class="btn" id="pn-all">Set all to…</button><button class="btn primary" id="pn-save">Save pens</button></div></div>
        <div class="table-wrap" style="max-height:65vh"><table><thead><tr><th>Pen</th><th>Treatment</th><th>Birds</th></tr></thead><tbody>
        ${cfg().pens.map((p) => `<tr><td>${p.pen}</td><td><input type="text" data-trt="${p.pen}" value="${esc(p.trt || "")}" style="min-height:40px;padding:.4rem .6rem;max-width:140px"></td>
          <td><input type="number" data-birds="${p.pen}" value="${p.birds}" min="0" max="50" style="min-height:40px;padding:.4rem .6rem;max-width:100px"></td></tr>`).join("")}</tbody></table></div></div>`;
    // dated lines: [date] [grams] [x]
    const line = (key, d, g) => `<div class="dated-line" data-line="${key}"><input type="date" value="${esc(d || "")}" aria-label="Date">
      <input type="number" inputmode="decimal" value="${g ?? ""}" placeholder="grams" aria-label="Grams"><span class="dim">g</span>
      <button class="btn small ghost" data-del aria-label="Remove">✕</button></div>`;
    const draw = (key, rows, dk) => {
      $(key === "crates" ? "#tr-crates" : "#tr-feeds").innerHTML = rows.length ? rows.map((r) => line(key, r[dk], r.g)).join("")
        : `<p class="dim small">None yet.</p>`;
      $$(`[data-line="${key}"] [data-del]`).forEach((b) => b.onclick = () => { b.closest(".dated-line").remove(); });
    };
    const readLines = (key, dk) => $$(`[data-line="${key}"]`).map((el) => { const [d, g] = $$("input", el); return { [dk]: d.value, g: g.value }; })
      .filter((r) => r[dk] || r.g !== "");
    draw("crates", t.bw_crates || [], "from");
    draw("feeds", t.feed_given || [], "date");
    $$("[data-add]").forEach((b) => b.onclick = () => {
      const key = b.dataset.add, box = $(key === "crates" ? "#tr-crates" : "#tr-feeds");
      if (!box.querySelector(".dated-line")) box.innerHTML = "";
      box.insertAdjacentHTML("beforeend", line(key, EG.today(), ""));
      $$(`[data-line="${key}"] [data-del]`).forEach((x) => x.onclick = () => { x.closest(".dated-line").remove(); });
    });
    $("#tr-save").onclick = async () => {
      try {
        const r = await EG.api.post("/api/admin/trial", { trial_id: $("#tr-id").value, house: $("#tr-house").value, pens: Number($("#tr-pens").value),
          default_birds: Number($("#tr-birds").value), start_date: $("#tr-start").value, start_age_weeks: Number($("#tr-age").value), breed: $("#tr-breed").value,
          trial_weeks: Number($("#tr-weeks").value), bw_crates: readLines("crates", "from"), feed_given: readLines("feeds", "date") });
        EG.state.config = r.config; await EG.saveConfigCache(); EG.flash("Saved"); EG.renderTop(); ADMIN.trial(main);
      } catch (e) { EG.flash(e.message, "bad"); }
    };
    $("#pn-all").onclick = () => { const n = prompt("Birds in every pen:", t.default_birds); if (n !== null) $$("[data-birds]").forEach((i) => { i.value = n; }); };
    $("#pn-save").onclick = async () => {
      const old = Object.fromEntries(cfg().pens.map((p) => [p.pen, p]));
      const pens = $$("[data-birds]").map((i) => {
        const pen = Number(i.dataset.birds), trt = $(`[data-trt="${pen}"]`).value.trim(), out = { pen };
        if (Number(i.value) !== old[pen].birds) out.birds = Number(i.value);
        if (trt !== (old[pen].trt || "")) out.trt = trt;
        return out;
      }).filter((x) => Object.keys(x).length > 1);
      if (!pens.length) { EG.flash("Nothing changed."); return; }
      try { const r = await EG.api.post("/api/admin/pens", { pens }); EG.state.config = r.config; await EG.saveConfigCache(); EG.flash(`Saved ${pens.length} pen${pens.length === 1 ? "" : "s"}`); }
      catch (e) { EG.flash(e.message, "bad"); }
    };
  };

  // ---------------------------------------------------------------- devices
  ADMIN.devices = async (main) => {
    main.innerHTML = `<div class="page-head"><div><h1>Devices</h1><p class="muted">Every phone and tablet that uses this farm server.
      Make one device <strong>the farm tablet</strong>: it opens on the sign in / sign out screen and shows everyone's names to log in.
      Block a lost phone here straight away.</p></div><button class="btn primary" id="dv-add">Add a phone</button></div><div id="dv"></div>
      <div class="card" id="dv-open"></div>`;
    // what the farm tablet shows to anyone, without a PIN
    const openCard = () => {
      const c = EG.state.config, on = new Set(c.trial.tablet_open || []);
      const opts = [["summary", "Summary, Gert's graphs and checks"], ["tasks", "Today's tasks (read-only)"], ["notifications", "Notifications"]]
        .concat(c.tabs.filter((x) => x.enabled).map((x) => [x.id, "Capture: " + x.label]));
      $("#dv-open").innerHTML = `<h2>Farm tablet: open to everyone</h2>
        <p class="muted">With nobody logged in, the farm tablet shows sign in / sign out plus what you tick here. Entries on an open tab are saved as
          "the farm tablet". Everything else (pen data, exports, admin) needs a name and PIN, so every entry says who captured it.</p>
        <div class="grid three" style="gap:.4rem">${opts.map(([id, label]) => `<label class="opt-check"><input type="checkbox" data-open="${esc(id)}" ${on.has(id) ? "checked" : ""}> ${esc(label)}</label>`).join("")}</div>
        <button class="btn primary" id="dv-open-save" style="margin-top:.8rem">Save</button>`;
      $("#dv-open-save").onclick = async () => {
        try {
          const r = await EG.api.post("/api/admin/trial", { tablet_open: $$("[data-open]").filter((x) => x.checked).map((x) => x.dataset.open) });
          EG.state.config = r.config; await EG.saveConfigCache(); EG.flash("Saved - the farm tablet picks it up straight away.");
        } catch (e) { EG.flash(e.message, "bad"); }
      };
    };
    openCard();
    const load = async () => {
      const r = await EG.api.get("/api/admin/devices");
      const me = EG.api.clv.state.deviceId;
      ($("#dv") || {}).innerHTML = `<div class="table-wrap"><table><thead><tr><th>Device</th><th>Used as</th><th>Last person</th><th>Last seen</th><th></th></tr></thead><tbody>
        ${r.rows.map((d) => { const mode = d.mode || (d.role === "tablet" ? "tablet" : "phone");
          return `<tr><td><strong>${esc(d.name || d.device_id)}</strong>${d.device_id === me ? ` <span class="chip ok">this device</span>` : ""}<div class="small dim">${esc(d.device_id)}</div></td>
          <td><select data-mode="${esc(d.device_id)}" style="min-height:40px;padding:.35rem .5rem">
            <option value="phone" ${mode === "phone" ? "selected" : ""}>Phone (one person)</option>
            <option value="tablet" ${mode === "tablet" ? "selected" : ""}>Farm tablet (sign in / out)</option></select></td>
          <td>${esc(d.last_person || "")}</td><td>${EG.dateTime(d.last_seen)}</td>
          <td>${d.blocked ? `<button class="btn small" data-unblock="${esc(d.device_id)}">Unblock</button>` : `<button class="btn small danger" data-block="${esc(d.device_id)}">Block</button>`}</td></tr>`; }).join("")}</tbody></table></div>`;
      $$("[data-mode]").forEach((s) => s.onchange = async () => {
        try {
          await EG.api.post(`/api/admin/devices/${s.dataset.mode}/mode`, { mode: s.value });
          EG.flash(s.value === "tablet" ? "Now the farm tablet - it shows the sign in / out screen." : "Now a phone.");
          if (s.dataset.mode === me) { await EG.refreshPeople(); const b = await EG.api.get("/api/bootstrap"); EG.state.device = b.device; EG.renderNav(); }
        } catch (e) { EG.flash(e.message, "bad"); load(); }
      });
      $$("[data-block]").forEach((b) => b.onclick = async () => { if (await EG.confirm("Block this device? It's logged out at once.")) { await EG.api.post(`/api/admin/devices/${b.dataset.block}/block`, { blocked: true }).catch((e) => EG.flash(e.message, "bad")); load(); } });
      $$("[data-unblock]").forEach((b) => b.onclick = async () => { await EG.api.post(`/api/admin/devices/${b.dataset.unblock}/block`, { blocked: false }); load(); });
    };
    $("#dv-add").onclick = () => EG.modal(`<h2>Add a phone</h2>
        <p class="muted">Makes a one-time code. The person scans the QR code with their phone camera: the app opens and joins this farm straight away (already approved). It works once and lasts 24 hours.</p>
        <div class="field"><label>Whose phone?</label><input type="text" id="ad-name" placeholder="e.g. Thabo's phone" autocomplete="off"></div>
        <button class="btn primary big" id="ad-go">Make the code</button><div id="ad-out"></div>
        <div class="row" style="justify-content:flex-end;margin-top:1rem"><button class="btn" data-close>Close</button></div>`, (m) => {
      $("#ad-go", m).onclick = async () => {
        const btn = $("#ad-go", m); btn.disabled = true;
        try {
          const r = await EG.api.post("/api/admin/devices/add", { name: $("#ad-name", m).value });
          $("#ad-out", m).innerHTML = `<div class="qr-box">${r.qr || ""}</div>
            <p class="center" style="font-size:1.5rem;letter-spacing:.12em;margin:.4rem 0"><strong>${esc(r.code)}</strong></p>
            <p class="small muted center">No camera? Open the app on the phone and type this code.${r.link ? ` Or send this link: <br><a href="${esc(r.link)}" style="word-break:break-all">${esc(r.link)}</a>` : ""}</p>`;
          btn.classList.add("hidden");
          load();
        } catch (e) { $("#ad-out", m).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; btn.disabled = false; }
      };
    });
    load().catch((e) => { ($("#dv") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; });
  };

  // ---------------------------------------------------------------- server & backups
  ADMIN.server = async (main) => {
    main.innerHTML = `<div class="page-head"><div><h1>Server & backups</h1></div></div><div id="sv"><p class="dim">Loading…</p></div>`;
    try {
      const r = await EG.api.get("/api/admin/status");
      const s = r.site;
      ($("#sv") || {}).innerHTML = `<div class="grid two"><div class="card"><h2>CLEVITA licence</h2>
          <p>${s.ok ? `<span class="chip ok"><span class="dot"></span>Licensed</span>` : `<span class="chip bad"><span class="dot"></span>Not licensed</span>`} ${esc(s.licence_state === "grace" ? "Grace period - renew with CLEVITA" : "")}</p>
          <p class="muted">Company: <strong>${esc(s.company || "–")}</strong><br>Server: ${esc(s.site_name || "–")} (${esc(s.site_id || "–")})<br>
          Certificate valid until ${EG.dateTime(s.cert_expires)}<br>Last check-in ${EG.dateTime(s.last_checkin)}${s.last_error ? `<br><span style="color:var(--amber)">${esc(s.last_error)}</span>` : ""}</p></div>
        <div class="card"><h2>OneDrive / Google Drive folder</h2><p class="muted">A folder on the server PC that OneDrive or Google Drive for desktop keeps synced. Every export and every device's sync file is copied into <code>EGGSACT/</code> inside it.</p>
          <div class="field"><label>Folder on the server PC</label><input type="text" id="bk-path" value="${esc(r.backup_folder)}" placeholder="C:\\Users\\you\\OneDrive\\Farm"></div>
          <button class="btn primary" id="bk-save">Save folder</button></div></div>
        <div class="card"><h2>What's stored</h2><div class="grid kpis">${Object.entries(r.records).map(([k, n]) => `<div class="kpi"><div class="label">${esc((cfg().tabs.find((t) => t.id === k) || {}).label || k)}</div><div class="value">${fmt(n, 0)}</div></div>`).join("")}
          <div class="kpi"><div class="label">People</div><div class="value">${r.people}</div></div><div class="kpi"><div class="label">Database</div><div class="value">${r.db_mb}<span class="unit">MB</span></div></div></div></div>
        <div class="card"><h2>Recent activity</h2><div class="table-wrap" style="max-height:50vh"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>
          ${r.log.map((l) => `<tr><td>${EG.dateTime(l.at)}</td><td>${esc(l.who)}</td><td>${esc(l.what)}</td><td class="small dim" style="white-space:normal;max-width:420px">${esc((l.detail || "").slice(0, 200))}</td></tr>`).join("")}</tbody></table></div></div>`;
      $("#bk-save").onclick = async () => {
        try { await EG.api.post("/api/admin/backup-folder", { path: $("#bk-path").value }); EG.flash("Saved"); } catch (e) { EG.flash(e.message, "bad"); }
      };
    } catch (e) { ($("#sv") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
  };

  // ---------------------------------------------------------------- send notice
  ADMIN.notice = async (main) => {
    main.innerHTML = `<div class="page-head"><div><h1>Send a notice</h1><p class="muted">Shows on everyone's Notifications tab. Inverter, sensor and camera alerts arrive here automatically from the home PC (see the README).</p></div></div>
      <div class="card"><div class="field"><label>Title</label><input type="text" id="nn-title"></div>
        <div class="field"><label>Message</label><textarea id="nn-body" rows="4"></textarea></div>
        <div class="inline-fields"><div class="field"><label>Level</label><select id="nn-level"><option value="info">Info</option><option value="warning">Warning</option><option value="alarm">Alarm</option></select></div>
          <div class="field"><label>Who sees it</label><select id="nn-aud"><option value="all">Everyone</option><option value="admin">Admins only</option></select></div></div>
        <button class="btn primary" id="nn-send">Send</button></div>`;
    $("#nn-send").onclick = async () => {
      try { await EG.api.post("/api/notifications", { title: $("#nn-title").value, body: $("#nn-body").value, level: $("#nn-level").value, audience: $("#nn-aud").value }); EG.flash("Sent"); $("#nn-title").value = ""; $("#nn-body").value = ""; }
      catch (e) { EG.flash(e.message, "bad"); }
    };
  };
})();

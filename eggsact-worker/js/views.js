/* EGGSACT screens used by everyone: home, capture, summary, data, import, export, tasks,
 * notifications and the farm-tablet sign-in / sign-out. */
(function () {
  "use strict";
  const EG = window.EG;
  const { $, $$, esc, fmt } = EG;
  EG.views = EG.views || {};

  const cfg = () => EG.state.config;
  const tabById = (id) => cfg().tabs.find((t) => t.id === id);
  EG.canDo = (perm) => { const p = EG.state.person; return !!p && (p.perms.includes("*") || p.perms.includes(perm)); };
  EG.visibleTabs = () => cfg().tabs.filter((t) => t.enabled && EG.canDo(t.id));
  const weekOf = (iso) => {
    const t = cfg().trial;
    const days = Math.floor((new Date(iso + "T12:00:00") - new Date(t.start_date + "T12:00:00")) / 86400000);
    return t.start_age_weeks + Math.floor(days / 7);
  };
  EG.weekOf = weekOf;

  // ================================================================ HOME
  EG.views.home = async (main) => {
    const p = EG.state.person;
    const tabs = EG.visibleTabs();
    const pending = await EG.pendingCount();
    const outbox = await EG.local.all("outbox");
    const refused = outbox.filter((r) => r.status === "refused");
    const last = Number(localStorage.getItem("eg_last_sync") || 0);
    main.innerHTML = `
      <div class="page-head"><div><h1>${p.open ? esc(cfg().trial.house) : "Hello, " + esc(p.name)}</h1>
        <p class="muted">${EG.niceDate(EG.today())} · Week ${weekOf(EG.today())} · ${esc(cfg().trial.house)} · ${cfg().trial.pens} pens</p></div></div>
      <div class="grid two ${p.open ? "open-board" : ""}">
        ${p.open ? `<div class="card accent"><h2>Farm tablet</h2>
          <p class="muted">Sign in and out for work here. To capture pen data, log in with your name and PIN - then every entry shows who captured it.</p>
          <a class="btn primary big" href="#/attendance">Sign in / Sign out</a>
          <a class="btn big" href="#/login" style="margin-top:.6rem">Log in to capture</a></div>` : `<div class="card accent">
          <h2>Sync</h2>
          <p class="muted">${pending ? `<strong style="color:var(--amber)">${pending}</strong> waiting to go to the farm server.` : "Everything on this device is on the farm server."}
          ${last ? `<br>Last sync ${EG.dateTime(last)}.` : ""}</p>
          <button class="btn primary" id="sync-now">Sync now</button>
        </div>`}
        <div class="card" id="home-tasks"><h2>Today's tasks</h2><p class="dim">Loading…</p></div>
      </div>
      ${p.open && EG.canDo("summary") ? `<div id="home-kpis"></div>` : ""}
      ${refused.length ? `<div class="card"><h2>Entries the server refused</h2>
        ${refused.map((r) => `<div class="list-item"><div class="grow"><strong>${esc(tabById(r.kind)?.label || r.kind)}</strong> · ${esc(r.date)}${r.pen ? " · pen " + r.pen : ""}${r.sample ? " · " + esc(r.sample) : ""}
        <div class="small" style="color:var(--red)">${esc(r.error)}</div></div><button class="btn small danger" data-drop="${r.uid}">Remove</button></div>`).join("")}</div>` : ""}
      <h2 style="margin-top:1.4rem">Capture</h2>
      <div class="grid three">${tabs.map((t) => `<a class="tile" href="#/capture/${t.id}"><strong>${esc(t.label)}</strong>
        <span>${t.per === "day" ? "Once a day" : t.per === "pen" ? "Per pen" : "Per pen, per " + esc((t.sample_label || "sample").toLowerCase())} · ${t.fields.filter((f) => !f.hidden).length} fields</span></a>`).join("")}</div>`;
    if ($("#sync-now")) $("#sync-now").onclick = () => EG.sync(true).then(() => EG.route()).catch(() => {});
    if ($("#home-kpis")) {   // the open farm tablet: last 7 days at a glance
      try {
        const s = await EG.api.get(`/api/summary?from=${EG.addDays(EG.today(), -6)}&to=${EG.today()}`);
        const o = s.overall;
        $("#home-kpis").innerHTML = `<h2 style="margin-top:1.4rem">Last 7 days</h2><div class="grid kpis">
          ${kpi("Laying rate", o.hd_pct, "%")}${kpi("Eggs collected", o.eggs, "", "", 0)}${kpi("Egg weight", o.egg_weight, "g")}
          ${kpi("Feed intake", o.adfi, "g/bird/day")}${kpi("FCR", o.fcr_g_g, "g/g", "", 3)}${kpi("Deaths", o.deaths, "", "", 0)}</div>
          <p><a href="#/summary">Full summary and Gert's graphs →</a></p>`;
      } catch (e) { $("#home-kpis").innerHTML = ""; }
    }
    $$("[data-drop]").forEach((b) => b.onclick = async () => { await EG.local.del("outbox", b.dataset.drop); EG.route(); });
    if (EG.canDo("tasks") || p.is_admin) {
      try {
        const t = await EG.api.get(`/api/tasks?from=${EG.today()}&to=${EG.today()}`);
        ($("#home-tasks") || {}).innerHTML = `<h2>Today's tasks</h2>` + (t.rows.length ? t.rows.slice(0, 6).map(taskRow).join("") +
          `<a href="#/tasks">All tasks →</a>` : `<p class="dim">Nothing scheduled for today.</p>`);
        bindTaskChecks($("#home-tasks"));
      } catch (e) { ($("#home-tasks") || {}).innerHTML = `<h2>Today's tasks</h2><p class="dim">${esc(e.message)}</p>`; }
    } else $("#home-tasks").classList.add("hidden");
  };

  // ================================================================ CAPTURE (one screen for every tab)
  const nextSample = (s) => {
    if (/^\d+$/.test(s)) return String(Number(s) + 1);
    if (/^[A-Ya-y]$/.test(s)) return String.fromCharCode(s.charCodeAt(0) + 1);
    return s;
  };
  const memo = (tid) => JSON.parse(sessionStorage.getItem("eg_cap_" + tid) || "{}");
  const setMemo = (tid, v) => sessionStorage.setItem("eg_cap_" + tid, JSON.stringify(v));

  // ---- "sure?" before saving a value far from what's normal for that pen (farm server's /api/checks/typical)
  const typicalCache = new Map();
  function typicalFor(pen, date) {
    if (EG.isDemo() || !pen) return Promise.resolve(null);
    const key = pen + "|" + date;
    if (!typicalCache.has(key)) {
      typicalCache.set(key, EG.api.get(`/api/checks/typical?pen=${pen}&date=${date}`).catch(() => { typicalCache.delete(key); return null; }));
    }
    // never hold the worker up: no answer within 2.5 s (offline, slow link) = no extra check
    return Promise.race([typicalCache.get(key), new Promise((r) => setTimeout(() => r(null), 2500))]);
  }
  async function oddValues(tid, rec) {
    if (!["eggs", "bodyweight", "mortality"].includes(tid) || !rec.pen) return [];
    const t = await typicalFor(rec.pen, rec.date);
    if (!t) return [];
    const d = rec.data, out = [], pct = (v, ref) => Math.round((v - ref) / ref * 100);
    if (tid === "eggs") {
      if (t.live_birds !== null && t.live_birds !== undefined && d.eggs > t.live_birds) out.push(`Pen ${rec.pen} has ${t.live_birds} hens alive, but ${d.eggs} eggs are typed in.`);
      if (d.ew_n && d.ew_total && t.egg_weight) {
        const per = d.ew_total / d.ew_n, p = pct(per, t.egg_weight);
        if (Math.abs(p) >= 15) out.push(`Average egg weight ${fmt(per, 1)} g is ${Math.abs(p)} % ${p > 0 ? "above" : "below"} pen ${rec.pen}'s usual (${fmt(t.egg_weight, 1)} g) - check the total and the number weighed.`);
      }
    }
    if (tid === "bodyweight" && d.weight) {
      if (t.bw_last) {
        const p = pct(d.weight, t.bw_last);
        if (Math.abs(p) >= 25) out.push(`${fmt(d.weight, 0)} g is ${Math.abs(p)} % ${p > 0 ? "above" : "below"} pen ${rec.pen}'s last weighing (${fmt(t.bw_last, 0)} g per hen on ${t.bw_last_date}).`);
      } else if (t.bw_trt) {
        const p = pct(d.weight, t.bw_trt);
        if (Math.abs(p) >= 30) out.push(`${fmt(d.weight, 0)} g is ${Math.abs(p)} % ${p > 0 ? "above" : "below"} the usual hen in ${t.trt} (${fmt(t.bw_trt, 0)} g).`);
      }
    }
    if (tid === "mortality" && d.count && t.live_birds !== null && t.live_birds !== undefined && d.count > t.live_birds) {
      out.push(`Pen ${rec.pen} only has ${t.live_birds} birds alive, but ${d.count} are entered as dead.`);
    }
    return out;
  }

  EG.views.capture = async (main, tid) => {
    const tab = tabById(tid);
    if (!tab || !tab.enabled || !EG.canDo(tid)) { main.innerHTML = `<div class="card"><p>You don't have access to this tab.</p></div>`; return; }
    const m = memo(tid);
    const date = m.date || EG.today();
    const shownFields = tab.fields.filter((f) => !f.hidden);
    const fields = shownFields.filter((f) => f.type !== "calc");      // typed in
    const calcs = shownFields.filter((f) => f.type === "calc");       // worked out by the app
    const npens = cfg().trial.pens;
    const choices = tab.samples && tab.samples.length ? tab.samples : null;
    const sampleDefault = choices ? choices[0] : tid === "bodyweight" ? "A" : "1";
    const monthly = tab.collect === "month";
    const month = m.month || EG.today().slice(0, 7);
    let known = {};          // egg quality: what the server already has for this egg this month
    main.innerHTML = `
      <div class="page-head"><div><h1>${esc(tab.label)}</h1>${tab.help ? `<p class="muted">${esc(tab.help)}</p>` : ""}</div>
        <span class="chip">Week <strong id="cap-week">${weekOf(date)}</strong></span></div>
      <div class="grid two capture">
      <div class="card">
        <div class="inline-fields">
          <div class="field"><label for="cap-date">Date</label><input type="date" id="cap-date" value="${date}" max="${EG.addDays(EG.today(), 1)}"></div>
          ${monthly ? `<div class="field"><label for="cap-month">Collection month</label><input type="month" id="cap-month" value="${esc(month)}"></div>` : ""}
          ${tab.per === "pen_sample" && !choices ? `<div class="field"><label for="cap-sample">${esc(tab.sample_label || "Sample")}</label>
            <input type="text" id="cap-sample" value="${esc(m.sample || sampleDefault)}" autocomplete="off"></div>` : ""}
        </div>
        ${tab.per !== "day" ? `
        <label for="cap-pen">Pen (1–${npens})</label>
        <div class="pen-bar"><button class="btn" id="pen-prev" aria-label="Previous pen">‹</button>
          <input type="number" id="cap-pen" inputmode="numeric" min="1" max="${npens}" value="${m.pen || 1}">
          <button class="btn" id="pen-next" aria-label="Next pen">›</button></div>
        <div class="pen-info" id="pen-info"></div>` : ""}
        ${choices ? `<label>${esc(tab.sample_label || "Sample")}</label>
          <div class="seg" id="cap-seg">${choices.map((c) => `<button type="button" class="btn" data-s="${esc(c)}">${esc(tab.sample_label || "")} ${esc(c)}</button>`).join("")}</div>
          <input type="hidden" id="cap-sample" value="${esc(choices.includes(m.sample) ? m.sample : sampleDefault)}">` : ""}
        ${monthly ? `<div id="cap-known" class="known"></div>` : ""}
        <div id="cap-fields" class="fields-grid">${fields.map((f) => `
          <div class="field"><label for="f-${f.id}">${esc(f.label)}${f.unit ? ` <span class="dim">(${esc(f.unit)})</span>` : ""}</label>
          <input id="f-${f.id}" data-f="${f.id}" type="${f.type === "text" ? "text" : "number"}" ${f.type === "text" ? "" : `inputmode="${f.type === "int" ? "numeric" : "decimal"}" step="${f.step || (f.type === "int" ? 1 : "any")}"`}
            ${f.default !== undefined ? `value="${f.default}"` : ""} autocomplete="off" enterkeyhint="next">
          <div class="hint" id="h-${f.id}">${limitText(f)}</div></div>`).join("")}</div>
        ${calcs.length ? `<div class="calc-box"><div class="calc-title">Worked out by the app</div><div class="fields-grid">${calcs.map((f) => `
          <div class="calc-item"><span class="calc-label">${esc(f.label)}${f.unit ? ` <span class="dim">(${esc(f.unit)})</span>` : ""}</span>
          <strong id="c-${f.id}">–</strong><div class="hint" id="hc-${f.id}">${limitText(f)}</div></div>`).join("")}</div></div>` : ""}
        <button class="btn primary big" id="cap-save">Save</button>
        <p class="dim small" style="margin-top:.6rem">Enter moves to the next box. Saving goes to the next ${tab.per === "pen" ? "pen" : tab.per === "pen_sample" ? (tab.sample_label || "sample").toLowerCase() : "day"} automatically. Works offline.</p>
      </div>
      <div class="card"><h2>Captured on this device</h2><div id="cap-list"></div></div>
      </div>`;

    const penInput = $("#cap-pen"), dateInput = $("#cap-date"), sampleInput = $("#cap-sample"), monthInput = $("#cap-month");
    const typed = () => {
      const d = {};
      for (const f of fields) { const v = $("#f-" + f.id).value.trim(); if (v !== "" && f.type !== "text") d[f.id] = Number(v); }
      return d;
    };
    const showCalcs = () => {
      if (!calcs.length) return;
      const d = EG.derive(tab, { ...known, ...typed() });
      for (const f of calcs) {
        const el = $("#c-" + f.id), v = d[f.id], o = outside(f, v ?? null);
        el.textContent = v === undefined ? "–" : fmt(v, 3);
        el.className = o === "low" ? "too-low" : o === "high" ? "too-high" : "";
        $("#hc-" + f.id).innerHTML = o === "low" ? `<span style="color:var(--amber)">Too low - below ${f.low}</span>`
          : o === "high" ? `<span style="color:var(--red)">Too high - above ${f.high}</span>` : limitText(f);
      }
    };
    const loadKnown = async () => {
      if (!monthly) return;
      known = {};
      const box = $("#cap-known");
      const pen = Number(penInput.value), smp = sampleInput.value, mo = monthInput.value;
      // what this device still has waiting counts too
      const local = (await EG.local.all("outbox")).filter((r) => r.kind === tid && r.pen === pen && r.sample === smp &&
        (r.month || r.date.slice(0, 7)) === mo).sort((a, b) => a.captured_at - b.captured_at);
      const dates = {};
      try {
        const r = await EG.api.get(`/api/eggquality/egg?month=${mo}&pen=${pen}&sample=${encodeURIComponent(smp)}`);
        if (r.rows[0]) { Object.assign(known, r.rows[0].data); Object.assign(dates, r.rows[0].dates); }
      } catch (e) { /* offline: only this device's entries */ }
      for (const r of local) for (const [k, v] of Object.entries(r.data)) { known[k] = v; dates[k] = r.date; }
      const have = fields.filter((f) => known[f.id] !== undefined);
      box.innerHTML = have.length ? `<div class="calc-title">Already captured for pen ${pen} egg ${esc(smp)} in ${esc(mo)}</div>
        <div class="known-list">${have.map((f) => `<span class="chip">${esc(f.label)}: <strong>${fmt(known[f.id], 3)}</strong> <span class="dim">${esc(dates[f.id] || "")}</span></span>`).join("")}</div>`
        : `<p class="dim small">Nothing captured yet for pen ${pen} egg ${esc(smp)} in ${esc(mo)}.</p>`;
      showCalcs();
    };
    const markSeg = () => $$("#cap-seg [data-s]").forEach((b) => b.classList.toggle("primary", b.dataset.s === sampleInput.value));
    if (choices) {
      $$("#cap-seg [data-s]").forEach((b) => b.onclick = () => { sampleInput.value = b.dataset.s; markSeg(); remember(); loadKnown(); });
      markSeg();
    }
    if (monthInput) monthInput.onchange = () => { remember(); loadKnown(); };
    const showPen = () => {
      if (!penInput) return;
      const pen = cfg().pens.find((p) => p.pen === Number(penInput.value));
      $("#pen-info").innerHTML = pen ? `<span class="chip">Pen ${pen.pen}</span>${pen.trt ? `<span class="chip">${esc(pen.trt)}</span>` : ""}
        <span class="chip ok">${pen.birds} birds</span>${EG.canDo("edit_birds") ? `<button class="btn small ghost" id="edit-birds">Change birds</button>` : ""}`
        : `<span class="chip bad">No pen ${esc(penInput.value)}</span>`;
      const eb = $("#edit-birds");
      if (eb) eb.onclick = () => editBirds(pen, showPen);
      if (pen && ["eggs", "bodyweight", "mortality"].includes(tid)) typicalFor(pen.pen, dateInput.value);   // fetch ahead, so Save is instant
    };
    const remember = () => setMemo(tid, { date: dateInput.value, pen: penInput ? Number(penInput.value) : undefined,
      sample: sampleInput ? sampleInput.value : undefined, month: monthInput ? monthInput.value : undefined });
    if (penInput) {
      $("#pen-prev").onclick = () => { penInput.value = Math.max(1, Number(penInput.value) - 1); showPen(); remember(); renderList(); loadKnown(); };
      $("#pen-next").onclick = () => { penInput.value = Math.min(npens, Number(penInput.value) + 1); showPen(); remember(); renderList(); loadKnown(); };
      penInput.oninput = () => { showPen(); remember(); renderList(); loadKnown(); };
      showPen();
    }
    dateInput.onchange = () => { $("#cap-week").textContent = weekOf(dateInput.value); remember(); renderList(); };
    if (sampleInput && !choices) sampleInput.oninput = remember;

    const inputs = $$("#cap-fields input");
    inputs.forEach((inp, i) => {
      inp.addEventListener("input", () => { checkLimit(fields.find((f) => f.id === inp.dataset.f), inp); showCalcs(); });
      inp.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        if (i < inputs.length - 1) inputs[i + 1].focus(); else save();
      });
    });
    $("#cap-save").onclick = save;
    (inputs[0] || penInput)?.focus();

    async function save() {
      const data = {};
      for (const f of fields) {
        const v = $("#f-" + f.id).value.trim();
        if (v !== "") data[f.id] = f.type === "text" ? v : Number(v);
      }
      if (!Object.keys(data).length) { EG.flash("Nothing filled in.", "bad"); return; }
      const rec = { kind: tid, date: dateInput.value, data, captured_by: EG.state.person.name, ...(EG.state.person.open ? { open: true } : {}) };
      if (!rec.date) { EG.flash("Pick a date.", "bad"); return; }
      if (penInput) {
        rec.pen = Number(penInput.value);
        if (!(rec.pen >= 1 && rec.pen <= npens)) { EG.flash(`Pen must be 1–${npens}.`, "bad"); return; }
      }
      if (sampleInput) {
        rec.sample = sampleInput.value.trim();
        if (!rec.sample) { EG.flash(`Fill in ${tab.sample_label || "the sample"}.`, "bad"); return; }
      }
      if (monthInput) {
        rec.month = monthInput.value;
        if (!/^\d{4}-\d{2}$/.test(rec.month)) { EG.flash("Pick the collection month.", "bad"); return; }
      }
      const all = EG.derive(tab, { ...known, ...data });
      const out = [...fields, ...calcs].filter((f) => outside(f, all[f.id]));
      if (out.length && !(await EG.confirm(`Outside the limits: ${out.map((f) => `${f.label} = ${fmt(all[f.id], 3)}`).join(", ")}. Save anyway?`))) return;
      const odd = await oddValues(tid, rec);
      if (odd.length && !(await EG.confirm(`Please check: ${odd.join(" ")} Save anyway?`))) return;
      // the same egg, same month: the latest entry wins - but say so first
      const again = monthly ? fields.filter((f) => known[f.id] !== undefined && data[f.id] !== undefined && known[f.id] !== data[f.id]) : [];
      if (again.length && !(await EG.confirm(`Pen ${rec.pen} egg ${rec.sample} already has ${again.map((f) => `${f.label} ${fmt(known[f.id], 3)}`).join(", ")} for ${rec.month}. Replace with the new value${again.length > 1 ? "s" : ""}?`))) return;
      await EG.queueRecord(rec);
      EG.flash(`Saved${rec.pen ? " pen " + rec.pen : ""}${rec.sample ? " · " + (tab.sample_label ? tab.sample_label + " " : "") + rec.sample : ""}`);
      // move on
      inputs.forEach((inp) => {
        const f = fields.find((x) => x.id === inp.dataset.f);
        inp.value = f.default !== undefined ? f.default : "";
        inp.classList.remove("too-low", "too-high");
        $("#h-" + f.id).textContent = limitText(f);
      });
      if (tab.per === "pen" && penInput && Number(penInput.value) < npens) penInput.value = Number(penInput.value) + 1;
      if (tab.per === "pen_sample" && sampleInput) {
        if (choices) {  // A -> B -> C, then the next pen's egg A
          const i = choices.indexOf(sampleInput.value);
          if (i >= 0 && i < choices.length - 1) sampleInput.value = choices[i + 1];
          else { sampleInput.value = choices[0]; if (penInput && Number(penInput.value) < npens) penInput.value = Number(penInput.value) + 1; }
          markSeg();
        } else sampleInput.value = nextSample(sampleInput.value);
      }
      showPen(); remember(); renderList(); await loadKnown(); showCalcs();
      inputs[0]?.focus();
    }

    async function renderList() {
      const all = (await EG.local.all("outbox")).filter((r) => r.kind === tid && r.date === dateInput.value)
        .sort((a, b) => b.captured_at - a.captured_at);
      $("#cap-list").innerHTML = all.length ? `<div class="table-wrap"><table><thead><tr>${tab.per !== "day" ? "<th>Pen</th>" : ""}
        ${tab.per === "pen_sample" ? `<th>${esc(tab.sample_label)}</th>` : ""}${fields.slice(0, 4).map((f) => `<th>${esc(f.label)}</th>`).join("")}<th>Status</th></tr></thead><tbody>
        ${all.slice(0, 80).map((r) => `<tr>${tab.per !== "day" ? `<td>${r.pen}</td>` : ""}${tab.per === "pen_sample" ? `<td>${esc(r.sample)}</td>` : ""}
          ${fields.slice(0, 4).map((f) => `<td class="${outside(f, r.data[f.id]) || ""}">${fmt(r.data[f.id], 4)}</td>`).join("")}
          <td>${r.status === "synced" ? `<span class="chip ok">synced</span>` : r.status === "refused" ? `<span class="chip bad" title="${esc(r.error)}">refused</span>` : `<span class="chip warn">waiting</span>`}</td></tr>`).join("")}
        </tbody></table></div>` : `<p class="dim">Nothing captured for ${esc(dateInput.value)} on this device yet.</p>`;
    }
    renderList();
    loadKnown();
    showCalcs();
  };

  function limitText(f) {
    if (f.type === "text") return "";
    const parts = [];
    if (f.low !== undefined) parts.push(`too low below ${f.low}`);
    if (f.high !== undefined) parts.push(`too high above ${f.high}`);
    if (f.reference !== undefined) parts.push(`should read ${f.reference}`);
    return parts.join(" · ");
  }
  function outside(f, v) {
    if (typeof v !== "number") return null;
    if (f.low !== undefined && v < f.low) return "low";
    if (f.high !== undefined && v > f.high) return "high";
    return null;
  }
  EG.outside = outside;
  function checkLimit(f, inp) {
    const v = inp.value === "" ? null : Number(inp.value);
    const o = outside(f, v);
    inp.classList.toggle("too-low", o === "low");
    inp.classList.toggle("too-high", o === "high");
    const h = $("#h-" + f.id);
    if (o === "low") h.innerHTML = `<span style="color:var(--amber)">Too low - below ${f.low}</span>`;
    else if (o === "high") h.innerHTML = `<span style="color:var(--red)">Too high - above ${f.high}</span>`;
    else h.textContent = limitText(f) + (f.reference !== undefined && v !== null ? ` · off by ${fmt(v - f.reference, 4)}` : "");
  }

  function editBirds(pen, after) {
    EG.modal(`<h2>Birds in pen ${pen.pen}</h2><p class="muted">Usually ${cfg().trial.default_birds}. Some pens have 7.</p>
      <div class="field"><input type="number" id="birds-n" min="0" max="50" value="${pen.birds}" inputmode="numeric"></div>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-close>Cancel</button><button class="btn primary" id="birds-save">Save</button></div>`,
    (m, close) => {
      $("#birds-n", m).focus();
      $("#birds-save", m).onclick = async () => {
        try {
          const r = await EG.api.post("/api/pens/birds", { pen: pen.pen, birds: Number($("#birds-n", m).value) });
          EG.state.config.pens = r.pens; await EG.saveConfigCache();
          close(); EG.flash(`Pen ${pen.pen} now has ${$("#birds-n", m).value} birds`); after();
        } catch (e) { EG.flash(e.message, "bad"); }
      };
    });
  }
  EG.editBirds = editBirds;

  // ================================================================ SUMMARY (graphs + figures)
  EG.views.summary = async (main) => {
    const t = cfg().trial;
    const s0 = JSON.parse(sessionStorage.getItem("eg_sum") || "{}");
    const to = s0.to || EG.today();
    const from = s0.from || (EG.addDays(to, -27) < t.start_date ? t.start_date : EG.addDays(to, -27));
    const trts = [...new Set(cfg().pens.map((p) => p.trt).filter(Boolean))].sort((a, b) => (parseInt(a.replace(/\D/g, "")) || 0) - (parseInt(b.replace(/\D/g, "")) || 0));
    main.innerHTML = `
      <div class="page-head"><div><h1>Summary</h1><p class="muted">Graphs and figures from everything captured and imported.</p></div></div>
      <div class="card tight no-print"><div class="inline-fields">
        <div><label>From</label><input type="date" id="s-from" value="${from}"></div>
        <div><label>To</label><input type="date" id="s-to" value="${to}"></div>
        <div><label>Treatment</label><select id="s-trt"><option value="">All pens</option>${trts.map((x) => `<option ${s0.trt === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div>
        <div style="align-self:end"><div class="row"><button class="btn primary" id="s-go">Show</button><button class="btn" id="s-print">Print</button></div></div>
      </div><div class="row" style="margin-top:.7rem">
        <button class="btn small" data-range="7">Last 7 days</button><button class="btn small" data-range="28">Last 4 weeks</button>
        <button class="btn small" data-range="all">Whole trial</button></div></div>
      <div id="s-body"><p class="dim">Loading…</p></div><div id="s-gert"></div>`;
    const go = () => {
      sessionStorage.setItem("eg_sum", JSON.stringify({ from: $("#s-from").value, to: $("#s-to").value, trt: $("#s-trt").value }));
      load();
    };
    $("#s-go").onclick = go;
    $("#s-print").onclick = () => window.print();
    $$("[data-range]").forEach((b) => b.onclick = () => {
      const r = b.dataset.range;
      $("#s-to").value = EG.today();
      $("#s-from").value = r === "all" ? t.start_date : EG.addDays(EG.today(), -(Number(r) - 1));
      go();
    });
    async function load() {
      const q = `from=${$("#s-from").value}&to=${$("#s-to").value}${$("#s-trt").value ? "&trt=" + encodeURIComponent($("#s-trt").value) : ""}`;
      let s;
      try { s = await EG.api.get("/api/summary?" + q); await EG.local.setCache("summary:" + q, s); }
      catch (e) {
        s = await EG.local.getCache("summary:" + q);
        if (!s) { ($("#s-body") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; return; }
        EG.flash("Offline - showing the last saved summary.", "warn");
      }
      renderSummary(s);
      loadGert();
    }
    // Gert's graphs + statistics (same period; all pens - his analysis compares treatments)
    async function loadGert() {
      const box = $("#s-gert"); if (!box) return;
      box.innerHTML = `<div class="card"><h2>Gert's version</h2><p class="dim">Working out Gert's graphs and statistics…</p></div>`;
      const q = `from=${$("#s-from").value}&to=${$("#s-to").value}`;
      let a;
      try { a = await EG.api.get("/api/analysis?" + q); await EG.local.setCache("analysis:" + q, a); }
      catch (e) { a = await EG.local.getCache("analysis:" + q); }
      if (!$("#s-gert")) return;
      $("#s-gert").innerHTML = a ? EG.gertHtml(a) : `<div class="card"><h2>Gert's version</h2><p class="muted">Can't work it out right now (offline?).</p></div>`;
    }
    load();
  };

  function kpi(label, v, unit, sub, dp) {
    return `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${fmt(v, dp)}${v !== null && v !== undefined && unit ? `<span class="unit">${esc(unit)}</span>` : ""}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;
  }

  function renderSummary(s) {
    const o = s.overall, d = s.daily;
    const labels = d.map((x) => x.date.slice(5));
    const metricRows = [["hd_pct", "Laying rate HD %"], ["hdep", "HDEP eggs/hen/wk"], ["eggs", "Eggs"], ["egg_weight", "Egg weight g"],
      ["egg_mass", "Egg mass g/hen/day"], ["adfi", "Feed intake g/bird/day"], ["fcr_g_g", "FCR g/g"], ["fcr_kg_dozen", "FCR kg/dozen"],
      ["feed_cost_dozen", "Feed cost R/dozen"], ["cracked_pct", "Cracked %"], ["dirty_pct", "Dirty %"], ["shell_less_pct", "Shell-less %"],
      ["deaths", "Deaths"], ["mortality_pct", "Mortality % to date"], ["bw_mean", "Body weight g"], ["bw_uniformity", "Uniformity %"]];
    const trtRows = s.treatments.filter((r) => r.trt !== "-");
    ($("#s-body") || {}).innerHTML = `
      <p class="muted">${esc(s.from)} to ${esc(s.to)} · weeks ${s.week_from}–${s.week_to} · ${o.pens} pens · ${o.birds_placed} birds placed</p>
      <div class="grid kpis">
        ${kpi("Laying rate (hen-day)", o.hd_pct, "%")}${kpi("HDEP", o.hdep, "eggs/hen/wk")}${kpi("Eggs collected", o.eggs, "", "", 0)}
        ${kpi("Average egg weight", o.egg_weight, "g")}${kpi("Egg mass", o.egg_mass, "g/hen/day")}${kpi("Feed intake", o.adfi, "g/bird/day")}
        ${kpi("FCR", o.fcr_g_g, "g/g", "", 3)}${kpi("FCR per dozen", o.fcr_kg_dozen, "kg/doz", "", 3)}${kpi("Feed cost per dozen", o.feed_cost_dozen, "R")}
        ${kpi("Mortality to date", o.mortality_pct, "%", `${fmt(o.deaths_to_date, 0)} birds · ${fmt(o.deaths, 0)} in period`)}
        ${kpi("Body weight", o.bw_mean, "g", o.bw_n ? `n=${o.bw_n} · CV ${fmt(o.bw_cv)}% · unif. ${fmt(o.bw_uniformity)}%` : "")}
        ${kpi("Water", s.water.per_day_l, "L/day", s.water.total_l ? `${fmt(s.water.total_l)} L over ${s.water.days} days` : "")}
      </div>
      <div class="grid charts" style="margin-top:1rem">
        <div class="card"><h3>Laying rate, HD % per day</h3>${EG.lineChart(labels, [{ name: "HD %", values: d.map((x) => x.hd_pct) }], { unit: "%" })}</div>
        <div class="card"><h3>Eggs collected per day</h3>${EG.barChart(labels, d.map((x) => x.eggs), { unit: "eggs" })}</div>
        <div class="card"><h3>Average egg weight (g)</h3>${EG.lineChart(labels, [{ name: "Egg weight", values: d.map((x) => x.egg_weight) }], { unit: "g", zero: false })}</div>
        <div class="card"><h3>Feed intake (g/bird/day)</h3>${EG.lineChart(labels, [{ name: "Feed intake", values: d.map((x) => x.adfi) }], { unit: "g" })}</div>
        <div class="card"><h3>Cumulative mortality %</h3>${EG.lineChart(labels, [{ name: "Mortality %", values: d.map((x) => x.mortality_pct) }], { unit: "%" })}</div>
        <div class="card"><h3>Water (ml per bird per day)</h3>${EG.barChart(labels, d.map((x) => x.water_ml_bird), { unit: "ml", color: "#3b82c4" })}</div>
      </div>
      ${trtRows.length > 1 ? `<div class="grid charts">
        <div class="card"><h3>HD % by treatment</h3>${EG.hbarChart(trtRows.map((r, i) => ({ label: r.trt, value: r.hd_pct, color: EG.palette(i) })))}</div>
        <div class="card"><h3>FCR (g/g) by treatment</h3>${EG.hbarChart(trtRows.map((r, i) => ({ label: r.trt, value: r.fcr_g_g, color: EG.palette(i) })))}</div>
      </div>
      <div class="card"><h3>Weekly HD % by treatment</h3>${EG.lineChart(s.weekly.map((w) => "Wk " + w.week),
        trtRows.map((r) => ({ name: r.trt, values: s.weekly.map((w) => (w.treatments[r.trt] || {}).hd_pct ?? null) })), { unit: "%" })}</div>` : ""}
      <div class="card"><h2>By treatment</h2><div class="table-wrap"><table><thead><tr><th>TRT</th><th class="num">Pens</th><th class="num">Birds</th>
        ${metricRows.map((m) => `<th class="num">${esc(m[1])}</th>`).join("")}</tr></thead><tbody>
        ${[{ trt: "ALL", ...o }, ...trtRows].map((r) => `<tr><td><strong>${esc(r.trt)}</strong></td><td class="num">${r.pens}</td><td class="num">${r.birds_placed}</td>
          ${metricRows.map((m) => `<td class="num">${fmt(r[m[0]], 3)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>
      <div class="card"><h2>Weekly</h2><div class="table-wrap"><table><thead><tr><th>Week</th><th>Dates</th><th class="num">HD %</th><th class="num">HDEP</th>
        <th class="num">Feed g/bird/day</th><th class="num">FCR g/g</th><th class="num">FCR kg/doz</th><th class="num">Egg wt g</th><th class="num">Egg mass</th><th class="num">Eggs</th><th class="num">Deaths</th></tr></thead><tbody>
        ${s.weekly.map((w) => { const m = w.overall; return `<tr><td>${w.week}</td><td>${esc(w.from.slice(5))} – ${esc(w.to.slice(5))}</td><td class="num">${fmt(m.hd_pct)}</td>
          <td class="num">${fmt(m.hdep)}</td><td class="num">${fmt(m.adfi)}</td><td class="num">${fmt(m.fcr_g_g, 3)}</td><td class="num">${fmt(m.fcr_kg_dozen, 3)}</td>
          <td class="num">${fmt(m.egg_weight)}</td><td class="num">${fmt(m.egg_mass)}</td><td class="num">${fmt(m.eggs, 0)}</td><td class="num">${fmt(m.deaths, 0)}</td></tr>`; }).join("")}</tbody></table></div></div>
      <div class="grid two">
        <div class="card"><h2>Egg quality</h2>${s.egg_quality.length ? `<div class="table-wrap"><table><thead><tr><th>Field</th><th class="num">n</th><th class="num">Mean</th><th class="num">SD</th><th class="num">Min</th><th class="num">Max</th><th class="num">Too low</th><th class="num">Too high</th></tr></thead><tbody>
          ${s.egg_quality.map((f) => `<tr><td>${esc(f.label)} ${f.unit ? `<span class="dim">${esc(f.unit)}</span>` : ""}</td><td class="num">${f.n}</td><td class="num">${fmt(f.mean, 4)}</td><td class="num">${fmt(f.sd, 4)}</td>
            <td class="num">${fmt(f.min, 4)}</td><td class="num">${fmt(f.max, 4)}</td><td class="num ${f.too_low ? "low" : ""}">${f.too_low}</td><td class="num ${f.too_high ? "high" : ""}">${f.too_high}</td></tr>`).join("")}</tbody></table></div>` : `<p class="dim">No egg quality data.</p>`}</div>
        <div class="card"><h2>Scale checks</h2>${s.scales.length ? `<div class="table-wrap"><table><thead><tr><th>Scale</th><th class="num">Should read</th><th class="num">Last reading</th><th class="num">Off by</th><th>Date</th><th class="num">Failed</th></tr></thead><tbody>
          ${s.scales.map((c) => `<tr><td>${esc(c.label)}</td><td class="num">${fmt(c.reference, 4)} ${esc(c.unit)}</td><td class="num ${c.failed && c.last_off ? "high" : ""}">${fmt(c.last, 4)}</td>
            <td class="num">${fmt(c.last_off, 4)}</td><td>${esc(c.last_date || "–")}</td><td class="num">${c.failed} of ${c.checks}</td></tr>`).join("")}</tbody></table></div>` : `<p class="dim">No scale checks.</p>`}</div>
      </div>
      <details class="card"><summary style="cursor:pointer;font-weight:600">Every pen (${s.pens.length})</summary><div class="table-wrap" style="margin-top:.8rem;max-height:70vh"><table><thead><tr><th>Pen</th><th>TRT</th><th class="num">Birds</th><th class="num">Live</th>
        ${metricRows.slice(0, 9).map((m) => `<th class="num">${esc(m[1])}</th>`).join("")}<th class="num">Deaths</th></tr></thead><tbody>
        ${s.pens.map((r) => `<tr><td>${r.pen}</td><td>${esc(r.trt || "")}</td><td class="num">${r.birds}</td><td class="num">${fmt(r.live, 0)}</td>${metricRows.slice(0, 9).map((m) => `<td class="num">${fmt(r[m[0]], 3)}</td>`).join("")}<td class="num">${fmt(r.deaths_to_date, 0)}</td></tr>`).join("")}
        </tbody></table></div></details>`;
  }

  // ================================================================ DATA (look at what's captured)
  EG.views.data = async (main) => {
    const tabs = cfg().tabs.filter((t) => EG.canDo(t.id) || EG.canDo("data"));
    const s0 = JSON.parse(sessionStorage.getItem("eg_data") || "{}");
    main.innerHTML = `<div class="page-head"><div><h1>Data</h1><p class="muted">${EG.canDo("data") ? "Everything on the farm server." : "Your own entries on the farm server."} Amber = too low, red = too high.</p></div></div>
      <div class="card tight"><div class="inline-fields">
        <div><label>Tab</label><select id="d-kind">${tabs.map((t) => `<option value="${t.id}" ${s0.kind === t.id ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>
        <div><label>From</label><input type="date" id="d-from" value="${s0.from || EG.addDays(EG.today(), -6)}"></div>
        <div><label>To</label><input type="date" id="d-to" value="${s0.to || EG.today()}"></div>
        <div><label>Pen (optional)</label><input type="number" id="d-pen" value="${s0.pen || ""}" inputmode="numeric"></div>
        <div style="align-self:end"><button class="btn primary" id="d-go">Show</button></div></div></div>
      <div id="d-body"></div>`;
    const load = async () => {
      const q = { kind: $("#d-kind").value, from: $("#d-from").value, to: $("#d-to").value, pen: $("#d-pen").value };
      sessionStorage.setItem("eg_data", JSON.stringify(q));
      const tab = tabById(q.kind);
      ($("#d-body") || {}).innerHTML = `<p class="dim">Loading…</p>`;
      try {
        const r = await EG.api.get(`/api/records?kind=${q.kind}&from=${q.from}&to=${q.to}${q.pen ? "&pen=" + q.pen : ""}`);
        const fields = tab.fields;
        ($("#d-body") || {}).innerHTML = `<p class="muted">${r.records.length} entr${r.records.length === 1 ? "y" : "ies"}.</p>` + (r.records.length ? `<div class="table-wrap" style="max-height:72vh"><table><thead><tr><th>Date</th>
          ${tab.per !== "day" ? "<th>Pen</th>" : ""}${tab.per === "pen_sample" ? `<th>${esc(tab.sample_label)}</th>` : ""}
          ${fields.map((f) => `<th class="num">${esc(f.label)}${f.unit ? ` (${esc(f.unit)})` : ""}</th>`).join("")}<th>Captured by</th><th>Device</th><th>Source</th></tr></thead><tbody>
          ${r.records.map((x) => `<tr><td>${esc(x.date)}</td>${tab.per !== "day" ? `<td>${x.pen}</td>` : ""}${tab.per === "pen_sample" ? `<td>${x.sample === "ALL" ? "pen total (file)" : esc(x.sample)}</td>` : ""}
            ${fields.map((f) => `<td class="num ${x.flags[f.id] || ""}">${fmt(x.data[f.id], 4)}</td>`).join("")}
            <td>${esc(x.person || "")}</td><td>${esc(x.device_name || "")}</td><td>${x.source === "app" ? "app" : esc(x.source.replace("import:", "file: "))}</td></tr>`).join("")}</tbody></table></div>` : "");
      } catch (e) { ($("#d-body") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
    };
    $("#d-go").onclick = load;
    load();
  };

  // ================================================================ IMPORT EXCEL
  EG.views.import = async (main) => {
    const tid = cfg().trial.trial_id;
    main.innerHTML = `<div class="page-head"><div><h1>Import Excel</h1>
      <p class="muted">Pick a <strong>${esc(tid)}</strong> dataset file - the normal 2FB file or Gert's version. EGGSACT pulls each entry into its own format. Records pile up: importing a file again only adds what's new, and nothing typed into the app is ever overwritten.</p></div></div>
      <div class="card"><div class="field"><label for="imp-file">Excel file (.xlsx) with ${esc(tid)} in its name</label>
        <input type="file" id="imp-file" accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div>
        <div id="imp-check"></div><button class="btn primary big" id="imp-go" disabled>Import</button></div>
      <div id="imp-result"></div>`;
    let file = null;
    $("#imp-file").onchange = () => {
      file = $("#imp-file").files[0] || null;
      const okName = file && file.name.toUpperCase().includes(tid.toUpperCase()) && /\.xls[xm]$/i.test(file.name);
      $("#imp-check").innerHTML = !file ? "" : okName ? `<div class="okbox">${esc(file.name)} · ${(file.size / 1e6).toFixed(2)} MB</div>`
        : `<div class="errbox">${esc(file.name)} doesn't have ${esc(tid)} in its name. Only this trial's files can be imported.</div>`;
      $("#imp-go").disabled = !okName;
    };
    $("#imp-go").onclick = async () => {
      if (!file) return;
      $("#imp-go").disabled = true; $("#imp-go").textContent = "Importing…";
      try {
        const r = await EG.api.request("POST", "/api/import", { raw: await file.arrayBuffer(), headers: { "X-Filename": file.name } });
        const lab = (k) => (tabById(k) || {}).label || k;
        ($("#imp-result") || {}).innerHTML = `<div class="card"><h2>Imported ${esc(r.file)}</h2>
          <div class="grid kpis">${kpi("New", r.totals.new || 0, "", "", 0)}${kpi("Changed", r.totals.changed || 0, "", "", 0)}${kpi("Already there", r.totals.same || 0, "", "", 0)}${kpi("Kept app values", r.totals.kept || 0, "", "typed in the app - not overwritten", 0)}</div>
          ${(r.warnings || []).map((w) => `<div class="warnbox">${esc(w)}</div>`).join("")}
          <div class="table-wrap" style="margin-top:1rem"><table><thead><tr><th>What</th><th class="num">New</th><th class="num">Changed</th><th class="num">Same</th><th class="num">Kept</th><th class="num">Read</th></tr></thead><tbody>
          ${Object.entries(r.by_tab).map(([k, v]) => `<tr><td>${esc(lab(k))}</td><td class="num">${v.new || 0}</td><td class="num">${v.changed || 0}</td><td class="num">${v.same || 0}</td><td class="num">${v.kept || 0}</td><td class="num">${v.read || ""}</td></tr>`).join("")}
          </tbody></table></div></div>`;
        await EG.refreshConfig();
      } catch (e) { ($("#imp-result") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
      $("#imp-go").disabled = false; $("#imp-go").textContent = "Import";
    };
  };

  // ================================================================ EXPORT
  EG.download = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  EG.views.export = async (main) => {
    const t = cfg().trial;
    let months = [];
    try { months = (await EG.api.get("/api/eggquality/months")).months; } catch (e) { /* offline or no access */ }
    const thisMonth = EG.today().slice(0, 7);
    if (!months.includes(thisMonth)) months.push(thisMonth);
    months.sort().reverse();
    const dates = (p) => `<div class="inline-fields"><div class="field"><label>From</label><input type="date" id="${p}-from" value="${t.start_date}"></div>
        <div class="field"><label>To</label><input type="date" id="${p}-to" value="${EG.today()}"></div></div>`;
    main.innerHTML = `<div class="page-head"><div><h1>Export</h1><p class="muted">Three layouts. Every export also lands on the farm server and in its OneDrive / Google Drive folder.</p></div></div>
      <div class="grid three export-cards">
        <div class="card"><h2>App format</h2><p class="muted">All data in EGGSACT's own layout: a sheet per tab, egg quality by month, and summaries by treatment, pen, day and week.</p>
          ${dates("xa")}<button class="btn primary big" data-x="app">Download</button><div class="x-out"></div></div>
        <div class="card"><h2>Gert's version</h2><p class="muted">The 2FB dataset layout (Pen_week, Pen_day, Pen_trial…) with Data Check, BW Graph, FI Graph and BW stats - graphs and statistics included.</p>
          ${dates("xg")}<button class="btn primary big" data-x="gert">Download</button><div class="x-out"></div></div>
        <div class="card"><h2>Egg quality tables</h2><p class="muted">"Egg quality Parameter tables (Fibre and Binder trial)" filled in for one collection month, with albumen, albumen : yolk and average shell thickness worked out.</p>
          <div class="field"><label for="xq-month">Collection month</label><select id="xq-month">${months.map((m) => `<option value="${m}">${esc(new Date(m + "-15").toLocaleDateString([], { month: "long", year: "numeric" }))}</option>`).join("")}</select></div>
          <button class="btn primary big" data-x="eggquality">Download</button><div class="x-out"></div></div>
      </div>`;
    $$("[data-x]").forEach((b) => b.onclick = async () => {
      const fmtName = b.dataset.x, out = b.parentElement.querySelector(".x-out"), label = b.textContent;
      const q = fmtName === "eggquality" ? `month=${$("#xq-month").value}`
        : fmtName === "app" ? `from=${$("#xa-from").value}&to=${$("#xa-to").value}` : `from=${$("#xg-from").value}&to=${$("#xg-to").value}`;
      b.disabled = true; b.textContent = "Building…";
      try {
        await EG.sync().catch(() => {});
        const r = await EG.api.request("GET", `/api/export?format=${fmtName}&${q}`, { blob: true });
        EG.download(r.blob, r.filename);
        out.innerHTML = `<div class="okbox">Downloaded ${esc(r.filename)}</div>`;
      } catch (e) { out.innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
      b.disabled = false; b.textContent = label;
    });
  };

  // ================================================================ TASKS (workers)
  function taskRow(t) {
    return `<div class="list-item ${t.done_by ? "done" : ""}"><span class="time">${esc(t.time || "–")}</span>
      <div class="grow"><strong>${esc(t.title)}</strong>${t.notes ? `<div class="small muted">${esc(t.notes)}</div>` : ""}
      <div class="small dim">${t.assigned_name ? "For " + esc(t.assigned_name) : "Everyone"}${t.done_by ? ` · done by ${esc(t.done_by)} ${EG.time(t.done_at)}` : ""}</div></div>
      <label class="check"><input type="checkbox" data-task="${t.id}" ${t.done_by ? "checked" : ""}> Done</label></div>`;
  }
  EG.taskRow = taskRow;
  function bindTaskChecks(root) {
    $$("[data-task]", root).forEach((c) => c.onchange = async () => {
      try { await EG.api.post(`/api/tasks/${c.dataset.task}/done`, { done: c.checked }); c.closest(".list-item").classList.toggle("done", c.checked); }
      catch (e) { EG.flash(e.message, "bad"); c.checked = !c.checked; }
    });
  }
  EG.bindTaskChecks = bindTaskChecks;

  EG.views.tasks = async (main) => {
    let day = sessionStorage.getItem("eg_task_day") || EG.today();
    main.innerHTML = `<div class="page-head"><div><h1>Tasks</h1><p class="muted">What needs doing, day by day.</p></div>
      <div class="row"><button class="btn" id="t-prev">‹</button><input type="date" id="t-day" value="${day}" style="width:auto"><button class="btn" id="t-next">›</button><button class="btn" id="t-today">Today</button>${EG.state.person && !EG.state.person.open ? `<button class="btn" id="t-xl">Download</button>` : ""}</div></div>
      <div class="card"><h2 id="t-title"></h2><div id="t-list"></div></div><div class="card"><h2>Next 7 days</h2><div id="t-week"></div></div>`;
    const load = async () => {
      sessionStorage.setItem("eg_task_day", day);
      $("#t-day").value = day; ($("#t-title") || {}).textContent = EG.niceDate(day);
      try {
        const r = await EG.api.get(`/api/tasks?from=${day}&to=${day}`);
        ($("#t-list") || {}).innerHTML = r.rows.length ? r.rows.map(taskRow).join("") : `<p class="dim">No tasks for this day.</p>`;
        bindTaskChecks($("#t-list"));
        const w = await EG.api.get(`/api/tasks?from=${EG.addDays(day, 1)}&to=${EG.addDays(day, 7)}`);
        ($("#t-week") || {}).innerHTML = w.rows.length ? w.rows.map((t) => `<div class="list-item"><span class="time">${esc(t.date.slice(5))}</span><div class="grow">${esc(t.time || "")} ${esc(t.title)}</div></div>`).join("") : `<p class="dim">Nothing coming up.</p>`;
      } catch (e) { ($("#t-list") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
    };
    $("#t-prev").onclick = () => { day = EG.addDays(day, -1); load(); };
    $("#t-next").onclick = () => { day = EG.addDays(day, 1); load(); };
    $("#t-today").onclick = () => { day = EG.today(); load(); };
    if ($("#t-xl")) $("#t-xl").onclick = async () => {   // anyone: their own shifts + tasks (admin: everyone's)
      try { const f = await EG.api.request("GET", `/api/my/schedule.xlsx?from=${day}&to=${EG.addDays(day, 30)}`, { blob: true }); EG.download(f.blob, f.filename); }
      catch (e) { EG.flash(e.message, "bad"); }
    };
    $("#t-day").onchange = () => { day = $("#t-day").value || EG.today(); load(); };
    load();
  };

  // ================================================================ NOTIFICATIONS
  EG.views.notifications = async (main) => {
    main.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p class="muted">Power, sensors, cameras and messages from the farm admin.</p></div>
      <button class="btn" id="n-read">Mark all read</button></div><div id="n-list"><p class="dim">Loading…</p></div>`;
    let rows = [];
    const load = async () => {
      try {
        const r = await EG.api.get("/api/notifications"); rows = r.rows;
        ($("#n-list") || {}).innerHTML = rows.length ? rows.map((n) => `<div class="list-item" style="${n.seen ? "opacity:.7" : ""}">
          <span class="badge ${n.level}">${n.level === "alarm" ? "!" : n.level === "warning" ? "!" : "i"}</span>
          <div class="grow"><strong>${esc(n.title)}</strong>${n.body ? `<div class="muted small">${esc(n.body)}</div>` : ""}
          <div class="dim small">${EG.dateTime(n.at)} · ${esc(n.source || "")}${n.audience === "admin" ? " · admins only" : ""}</div></div>
          ${n.seen ? "" : `<span class="badge">new</span>`}</div>`).join("") : `<div class="card"><p class="dim">No notifications.</p></div>`;
        EG.updateNavBadges();
      } catch (e) { ($("#n-list") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
    };
    $("#n-read").onclick = async () => { await EG.api.post("/api/notifications/read", { ids: rows.filter((r) => !r.seen).map((r) => r.id) }); load(); };
    load();
  };

  // ================================================================ SIGN IN / SIGN OUT (farm tablet)
  EG.views.attendance = async (main) => {
    const people = EG.state.people || [];
    main.innerHTML = `<div class="page-head"><div><h1>Sign in / Sign out</h1><p class="muted">Tap your name, look at the camera, enter your PIN.</p></div>
      <div class="row"><span class="chip" id="clock"></span>${EG.state.person && !EG.state.person.open ? "" : EG.openTablet && EG.openTablet() ? `<a class="btn" href="#/home">Back</a>` : `<a class="btn" href="#/login">Back to login</a>`}</div></div>
      <div class="grid two"><div class="card"><h2>Everyone</h2><div class="people" id="att-people">
        ${people.map((p) => `<button class="person-btn" data-pid="${p.id}">${esc(p.name)}<small id="in-${p.id}"></small></button>`).join("")}</div></div>
      <div class="card"><h2>Signed in now</h2><div id="att-board"><p class="dim">Loading…</p></div></div></div>`;
    const tick = () => { const c = $("#clock"); if (c) c.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
    tick(); const timer = setInterval(() => { if (!$("#clock")) clearInterval(timer); else tick(); }, 10000);
    const board = async () => {
      try {
        const r = await EG.api.get("/api/attendance/board");
        $$("#att-people small").forEach((s) => { s.textContent = ""; });
        r.signed_in.forEach((x) => { const s = $("#in-" + x.id); if (s) s.textContent = "in since " + EG.time(x.sign_in); });
        ($("#att-board") || {}).innerHTML = r.signed_in.length ? r.signed_in.map((x) => `<div class="list-item"><span class="time">${EG.time(x.sign_in)}</span><div class="grow"><strong>${esc(x.name)}</strong></div></div>`).join("") : `<p class="dim">Nobody yet.</p>`;
      } catch (e) {
        const q = await EG.local.all("punches");
        ($("#att-board") || {}).innerHTML = `<div class="warnbox">Offline. Sign-ins are saved on this tablet (${q.length} waiting) and checked when it's back online.</div>`;
      }
    };
    board();
    $$("[data-pid]").forEach((b) => b.onclick = () => punchDialog(people.find((p) => p.id === Number(b.dataset.pid)), board));
  };

  async function punchDialog(person, after) {
    let stream = null, pin = "";
    const close = EG.modal(`<h2>${esc(person.name)}</h2>
      <div class="grid two" style="align-items:start"><div><video class="camera" id="cam" autoplay playsinline muted></video>
        <p class="dim small" id="cam-note">Look at the camera - a photo is taken when you sign in or out.</p></div>
      <div><div class="pin-display" id="pin-show">&nbsp;</div><div class="pinpad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join("")}<button data-k="clr">⌫</button><button data-k="0">0</button><button data-k="ok" style="background:var(--green-strong)">OK</button></div>
        <input type="password" id="pin-typed" placeholder="or type PIN" autocomplete="off" style="margin-top:.8rem"></div></div>
      <div id="punch-msg"></div><div class="row" style="justify-content:flex-end;margin-top:.6rem"><button class="btn" data-close>Cancel</button></div>`, (m) => {
      const show = () => { $("#pin-show", m).textContent = pin ? "•".repeat(pin.length) : " "; };
      $$("[data-k]", m).forEach((b) => b.onclick = () => {
        const k = b.dataset.k;
        if (k === "clr") pin = pin.slice(0, -1); else if (k === "ok") return go(); else if (pin.length < 32) pin += k;
        show();
      });
      $("#pin-typed", m).onkeydown = (e) => { if (e.key === "Enter") { pin = e.target.value; go(); } };
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: false })
          .then((s) => { stream = s; $("#cam", m).srcObject = s; })
          .catch(() => { $("#cam-note", m).innerHTML = `<span style="color:var(--amber)">No camera access - allow the camera for this site so photos are taken.</span>`; });
      }
    });
    const stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); };
    const obs = new MutationObserver(() => { if (!$("#cam")) { stop(); obs.disconnect(); } });
    obs.observe($("#modal-root"), { childList: true });

    async function go() {
      const typed = $("#pin-typed"); if (typed && typed.value) pin = typed.value;
      const photo = snap();
      const msg = $("#punch-msg");
      try {
        const r = await EG.api.post("/api/attendance/punch", { person_id: person.id, pin, photo });
        stop(); close();
        EG.flash(`${r.name} signed ${r.action === "in" ? "IN" : "OUT"} at ${EG.time(r.at)}${r.hours ? ` · ${r.hours} h` : ""}`);
        after();
      } catch (e) {
        if (e.status === 0) { // offline: keep it on the tablet, server checks it later (marked unverified)
          await EG.local.put("punches", { uid: EG.uid(), person_id: person.id, at: Math.floor(Date.now() / 1000), photo });
          stop(); close(); EG.flash(`Saved offline for ${person.name} - it will be checked when the tablet is back online.`, "warn"); after();
        } else { pin = ""; $("#pin-show").innerHTML = "&nbsp;"; if (typed) typed.value = ""; msg.innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
      }
    }
    function snap() {
      const v = $("#cam");
      if (!v || !v.videoWidth) return null;
      const c = document.createElement("canvas"); c.width = 320; c.height = Math.round(320 * v.videoHeight / v.videoWidth);
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.72);
    }
  }
})();

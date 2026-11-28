/* FeedALot demo - the screens. Same look as EGGSACT. Pretend you're "Demo farmer" in Group 1:
   look at the figures, capture a weighing or a feeding, and watch the graphs and flags change. */
(function () {
  "use strict";
  const FA = window.FA, EG = window.EG;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = EG.esc, fmt = EG.fmt;
  const nice = (d) => new Date(d + "T12:00:00").toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  const short = (d) => d.slice(8) + "/" + d.slice(5, 7);
  const R = (v, dp = 2) => fmt(FA.round(v, dp), dp);

  let gid = sessionStorage.getItem("fa_g") || FA.USER.group;
  const G = () => FA.group(gid);
  const setGroup = (id) => { gid = id; sessionStorage.setItem("fa_g", id); renderTop(); route(); };

  EG.flash = (msg, kind) => {
    const old = $(".flash"); if (old) old.remove();
    const el = document.createElement("div"); el.className = "flash" + (kind ? " " + kind : ""); el.textContent = msg;
    document.body.appendChild(el); setTimeout(() => el.remove(), kind === "bad" ? 6000 : 3000);
  };
  function modal(html, onOpen) {
    let root = $("#modal-root"); if (!root) { root = document.createElement("div"); root.id = "modal-root"; document.body.appendChild(root); }
    root.innerHTML = `<div class="modal"><div class="card">${html}<div class="row" style="justify-content:flex-end;margin-top:1rem"><button class="btn" data-close>Close</button></div></div></div>`;
    const m = root.firstElementChild, close = () => { root.innerHTML = ""; };
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    $$("[data-close]", m).forEach((b) => b.onclick = close);
    if (onOpen) onOpen(m, close);
  }
  /** horizontal bars either side of zero (RFI, or an ADG that went negative) */
  function divChart(rows) {
    const vals = rows.map((r) => r.value).filter((v) => v !== null && v !== undefined);
    if (!vals.length) return `<p class="dim">No data.</p>`;
    const lo0 = Math.min(0, ...vals), hi0 = Math.max(0, ...vals), pad = (hi0 - lo0 || 1) * 0.12;
    const lo = lo0 < 0 ? lo0 - pad : 0, hi = hi0 > 0 ? hi0 + pad : 0, span = (hi - lo) || 1;   // room for the numbers
    const W = 760, rowH = 26, L = 92, Rm = 64, pw = W - L - Rm, H = rows.length * rowH + 10;
    const x = (v) => L + ((v - lo) / span) * pw, x0 = x(0);
    let body = `<line x1="${x0}" x2="${x0}" y1="0" y2="${H}" stroke="#7f8d84" stroke-width="1"/>`;
    rows.forEach((r, i) => {
      const y = 5 + i * rowH, xv = x(r.value || 0), left = Math.min(x0, xv), w = Math.abs(xv - x0);
      body += `<text x="${L - 10}" y="${y + 16}" text-anchor="end">${esc(r.label)}</text>
        <rect x="${left}" y="${y + 4}" width="${Math.max(w, 0.5)}" height="16" rx="3" fill="${r.color || "#38c97f"}"><title>${esc(r.label)}: ${fmt(r.value)}</title></rect>
        <text x="${r.value < 0 ? left - 6 : left + w + 6}" y="${y + 16}" text-anchor="${r.value < 0 ? "end" : "start"}" style="fill:#f1f5f2">${fmt(r.value)}</text>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${body}</svg>`;
  }
  const kpi = (label, v, unit, sub, dp = 2) => `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${fmt(FA.round(v, dp), dp)}${v !== null && v !== undefined && unit ? `<span class="unit">${esc(unit)}</span>` : ""}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;

  // ------------------------------------------------------------ text size (same as EGGSACT)
  const SIZES = [0.88, 1, 1.12, 1.25, 1.42];
  const applyText = () => {
    const short = Math.min(innerWidth, innerHeight), base = short < 480 ? 14.5 : innerWidth < 1100 ? 15 : 16;
    document.documentElement.style.fontSize = Math.round(base * SIZES[Number(localStorage.getItem("fa_text") ?? 1)] * 2) / 2 + "px";
  };
  const textStep = (d) => { localStorage.setItem("fa_text", Math.max(0, Math.min(SIZES.length - 1, Number(localStorage.getItem("fa_text") ?? 1) + d))); applyText(); };

  // ------------------------------------------------------------ nav
  const ICON = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    scale: '<path d="M12 3v3M5 21h14M7 6h10l3 7H4z"/>', feed: '<path d="M4 10h16l-2 10H6zM8 10V6a4 4 0 0 1 8 0v4"/>', milk: '<path d="M8 2h8v4l2 4v12H6V10l2-4z"/>',
    heart: '<path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    syringe: '<path d="M18 2l4 4M15 5l4 4M14 6l-9 9-2 6 6-2 9-9"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', ration: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6 5"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>', fat: '<path d="M4 18h16M6 14h12M8 10h8M10 6h4"/>',
    cross: '<path d="M12 3v18M5 9h14"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[n] || ICON.list}</svg>`;
  function captureTabs() {
    const sp = FA.SPECIES[G().species];
    return [["weigh", "Weighing", "scale"], ["feed", "Feeding (AM / PM)", "feed"], sp.milk && ["milk", "Milk recording", "milk"],
      sp.backfat && ["backfat", "Backfat (P2)", "fat"], ["health", "Sick / treatment", "heart"], ["obs", "Daily observations", "eye"],
      ["processing", "Processing", "syringe"], ["death", "Death / removal", "cross"]].filter(Boolean);
  }
  function renderNav() {
    const link = (h, ic, t) => `<a href="${h}" data-href="${h}">${icon(ic)}<span>${esc(t)}</span></a>`;
    $("#nav").innerHTML = `<div class="group">1 · Capture</div>` + captureTabs().map(([id, t, ic]) => link("#/capture/" + id, ic, t)).join("") +
      `<div class="group">2 · Summary &amp; analysis</div>` + summaryTabs().map(([id, t, ic]) => link("#/" + id, ic, t)).join("") +
      `<div class="group">Demo</div>` + link("#/about", "info", "About this demo");
    markNav();
  }
  // the pages under "Summary & analysis", in tab order
  const summaryTabs = () => [["home", "Summary", "home"], ["animals", "Animals", "list"], ["efficiency", "Efficiency (RFI, FCR)", "chart"],
    ["compare", "Compare groups", "chart"], ["ration", "Feed, ration & stock", "ration"], ["export", "Data & Excel export", "download"]];
  const HOME = "#/capture/weigh";            // the app opens on Capture
  function markNav() { const cur = (location.hash || HOME).split("?")[0]; $$("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.href === cur)); }
  /** two big tabs (Capture / Summary & analysis) and, under them, the pages of the open one */
  function renderModeBar(page, arg) {
    const capturing = page === "capture", summary = summaryTabs().some(([id]) => id === page) || page === "animal";
    const lastCap = sessionStorage.getItem("fa_cap") || "weigh", lastSum = sessionStorage.getItem("fa_sum") || "home";
    let sub = "";
    if (capturing) sub = captureTabs().map(([id, t]) => `<a class="btn ${id === arg ? "primary" : ""}" href="#/capture/${id}">${esc(t)}</a>`).join("");
    else if (summary) sub = summaryTabs().map(([id, t]) => `<a class="btn ${id === page || (page === "animal" && id === "animals") ? "primary" : ""}" href="#/${id}">${esc(t)}</a>`).join("");
    $("#mode-bar").innerHTML = `<nav class="mode-tabs" aria-label="Capture or summary">
        <a href="#/capture/${lastCap}" class="${capturing ? "on" : ""}"><span class="num">1</span>Capture</a>
        <a href="#/${lastSum}" class="${summary ? "on" : ""}"><span class="num">2</span>Summary &amp; analysis</a></nav>` +
      (sub ? `<div class="seg cap-tabs">${sub}</div>` : "");
    if (capturing) sessionStorage.setItem("fa_cap", arg);
    else if (summary && page !== "animal") sessionStorage.setItem("fa_sum", page);
  }
  function renderTop() {
    $("#brand-group").textContent = G().short;
    $("#who-chip").textContent = gid === FA.USER.group ? "Demo farmer · Group 1" : `Demo farmer · viewing ${G().short.split(" ")[0]}`;
    renderNav();
  }
  const groupPicker = () => `<div class="seg group-pick">${FA.GROUPS.map((g) => `<button class="btn ${g.id === gid ? "primary" : ""}" data-g="${g.id}">
      <span class="gp-sp">${esc(FA.SPECIES[g.species].label)}</span>${esc(g.short)}</button>`).join("")}</div>`;
  const bindPicker = (root) => $$("[data-g]", root).forEach((b) => b.onclick = () => setGroup(b.dataset.g));

  // ------------------------------------------------------------ dashboard
  function home(main) {
    const A = FA.analyse(gid), g = A.g, sp = A.sp, h = A.herd;
    const labels = A.weekly.map((w) => short(w.date));
    const species = g.species;
    let kp = kpi("Head on feed", h.head, "", h.dead ? `${h.dead} died / removed` : `${FA.DAYS} days on feed`, 0) +
      kpi("Mean weight", h.now, "kg", `started ${fmt(FA.round(h.start, 1), 1)} kg`, 1) +
      kpi("ADG", h.adg, "kg/day", `SD ${R(h.adgSd, 3)} · CV ${R(h.adgCv, 1)} %`, 3);
    if (species === "dairy") {
      kp += kpi("Milk", h.milk, "L/cow/day", `ECM ${R(h.ecm, 1)} kg`, 1) + kpi("Fat / protein", h.fat, "%", `protein ${R(h.prot, 2)} %`) +
        kpi("Somatic cells", h.scc / 1000, "k/ml", "bulk average", 0) + kpi("Feed efficiency", h.fe, "kg ECM / kg DM", "", 2) +
        kpi("DMI", h.dmiHead, "kg DM/cow/day", `${R(h.dmiPctBw, 2)} % of body weight`, 1) + kpi("Income over feed", h.iofc, "R/cow/day", `milk R ${g.milkPrice}/L`, 2);
    } else {
      kp += kpi("FCR", h.fcr, "kg DM / kg gain", "whole group, from the feed records", 2) + kpi("DMI", h.dmiHead, "kg DM/head/day", `${R(h.dmiPctBw, 2)} % of body weight`, 2) +
        kpi("Cost of gain", h.costGain, "R/kg", `feed R ${R(h.pricePerKg, 2)}/kg as fed`, 2) +
        kpi("To target", h.toTarget, "days", `target ${g.target} kg`, 0) + kpi("Feed left over", h.refusalPct, "%", "of what was put in", 1);
      if (sp.famacha) kp += kpi("FAMACHA (mean)", A.weekly[A.weekly.length - 1].famacha, "", "1 = red, healthy · 5 = anaemic", 1);
      if (sp.backfat) kp += kpi("Backfat P2", h.p2, "mm", "last scan", 1);
    }
    const flags = A.flags.slice(0, 10);
    const feedDays = A.eatenByDay.slice(-21);
    main.innerHTML = `
      <div class="card accent intro">
        <div><h1 style="margin:0 0 .3rem">Summary</h1>
          <p class="muted" style="margin:0">Everything captured for <strong>${esc(g.short)}</strong>, worked out for you - ${nice(FA.TODAY)}, day ${FA.DAYS} on feed.
          Go back to <a href="#/capture/weigh">1 · Capture</a> to add a weighing or <a href="#/capture/feed">a feeding</a> and watch these figures change.</p></div>
      </div>
      ${groupPicker()}
      <div class="page-head"><div><h1>${esc(g.name)}</h1><p class="muted">${esc(sp.label)} · ${esc(g.pen)} · ration: ${esc(A.ration.name)} · started ${nice(FA.START)}</p></div></div>
      <div class="grid kpis">${kp}</div>
      <div class="grid charts" style="margin-top:1rem">
        <div class="card"><h3>Mean weight <span class="dim">kg${g.target ? ` · target ${g.target} kg` : ""}</span></h3>
          ${EG.lineChart(labels, [{ name: "Mean weight", values: A.weekly.map((w) => FA.round(w.weight, 1)) }].concat(g.target ? [{ name: "Target", values: labels.map(() => g.target), color: "#f3c552" }] : []), { unit: "kg", zero: false })}</div>
        <div class="card"><h3>ADG week by week <span class="dim">kg/day</span></h3>${EG.barChart(labels.slice(1), A.weekly.slice(1).map((w) => FA.round(w.adg, 3)), { unit: "kg/day", allLabels: true })}</div>
        ${species === "dairy" ? `<div class="card"><h3>Milk per cow per day <span class="dim">litres</span></h3>${milkChart(gid)}</div>
          <div class="card"><h3>Somatic cell count <span class="dim">x1000 / ml, weekly test</span></h3>${sccChart(gid)}</div>` :
          `<div class="card"><h3>Feed per day <span class="dim">kg as fed · last 3 weeks</span></h3>${EG.lineChart(feedDays.map((x) => short(x.date)),
            [{ name: "Put in", values: feedDays.map((x) => FA.round(x.putIn, 1)) }, { name: "Left over", values: feedDays.map((x) => FA.round(x.left, 1)), color: "#f3c552" }], { unit: "kg" })}</div>
          <div class="card"><h3>FCR week by week <span class="dim">kg DM per kg gain</span></h3>${EG.barChart(labels.slice(1), A.weeklyFcr.slice(1).map((v) => FA.round(v, 2)), { unit: "", color: "#6fb3ff", allLabels: true })}</div>`}
        ${sp.famacha ? `<div class="card"><h3>FAMACHA and body condition <span class="dim">group mean</span></h3>${EG.lineChart(labels,
          [{ name: "FAMACHA", values: A.weekly.map((w) => FA.round(w.famacha, 2)), color: "#ff7fae" }, { name: "BCS", values: A.weekly.map((w) => FA.round(w.bcs, 2)) }], { zero: true })}</div>` : ""}
      </div>
      <div class="grid two">
        <div class="card"><h2>Needs a look <span class="badge">${A.flags.length}</span></h2>
          ${flags.length ? `<div class="checks">${flags.map((f) => `<div class="check ${f.level}"><strong><a href="#/animal/${encodeURIComponent(f.id)}">${esc(f.id)}</a></strong><div>${esc(f.text)}</div></div>`).join("")}</div>` : `<p class="ok-text">Nothing stands out.</p>`}
          <p class="dim small" style="margin-top:.6rem">Flagged automatically: weight lost since the last weighing, ADG far from the group (robust z ≥ 3 and ≥ 20 % away), FAMACHA 4-5, SCC over 400k, RFI more than 2 SD above, deaths.</p></div>
        <div class="card"><h2>Today</h2>${todayCard(A)}</div>
      </div>`;
    bindPicker(main);
  }
  function milkChart(id) {
    const m = FA.data.milk.filter((x) => x.group === id), days = [...new Set(m.map((x) => x.date))].sort().slice(-28);
    return EG.lineChart(days.map(short), [{ name: "Litres", values: days.map((d) => FA.round(FA.mean(m.filter((x) => x.date === d).map((x) => x.am + x.pm)), 1)) }], { unit: "L", zero: false });
  }
  function sccChart(id) {
    const m = FA.data.milk.filter((x) => x.group === id && x.scc), days = [...new Set(m.map((x) => x.date))].sort();
    return EG.barChart(days.map(short), days.map((d) => FA.round(FA.mean(m.filter((x) => x.date === d).map((x) => x.scc)) / 1000, 0)), { unit: "k/ml", color: "#c99bff", allLabels: true });
  }
  function todayCard(A) {
    const f = FA.data.feed.filter((x) => x.group === gid && x.date === FA.TODAY);
    const w = FA.data.weighs.filter((x) => x.group === gid && x.date === FA.TODAY);
    const lastFeed = A.eatenByDay[A.eatenByDay.length - 1];
    return `<div class="list-item"><span class="time">AM</span><div class="grow">${f.find((x) => x.amIn) ? `Fed ${fmt(f.find((x) => x.amIn).amIn, 1)} kg` : "Morning feeding not captured yet"}</div><a class="btn small" href="#/capture/feed">Capture</a></div>
      <div class="list-item"><span class="time">PM</span><div class="grow">${f.find((x) => x.pmIn) ? `Fed ${fmt(f.find((x) => x.pmIn).pmIn, 1)} kg` : "Afternoon feeding not captured yet"}</div><a class="btn small" href="#/capture/feed">Capture</a></div>
      <div class="list-item"><span class="time">⚖</span><div class="grow">${w.length ? `${w.length} weighed today` : `Next weighing: ${nice(FA.addDays(A.dates[A.dates.length - 1], 7))}`}</div><a class="btn small" href="#/capture/weigh">Weigh</a></div>
      <p class="dim small" style="margin-top:.6rem">Yesterday: ${fmt(FA.round(lastFeed?.putIn, 1), 1)} kg put in, ${fmt(FA.round(lastFeed?.left, 1), 1)} kg left over.</p>`;
  }

  // ------------------------------------------------------------ animals
  let sortKey = "id", sortDir = 1;
  function animals(main) {
    const A = FA.analyse(gid), sp = A.sp;
    const cols = [["id", "ID"], ["start", "Start kg", 1], ["now", "Now kg", 1], ["gain", "Gain kg", 1], ["adg", "ADG kg/d", 3], ["interval", "Last week ADG", 3]];
    if (sp.individualIntake) cols.push(["dmi", "DMI kg/d", 2], ["fcr", "FCR", 2], ["rfi", "RFI kg/d", 2], ["costGain", "R / kg gain", 2]);
    if (sp.milk) cols.push(["milk", "Milk L/d", 1], ["fat", "Fat %", 2], ["scc", "SCC k", 0], ["dim", "DIM", 0]);
    if (sp.famacha) cols.push(["famacha", "FAMACHA", 0]);
    if (sp.bcs) cols.push(["bcs", "BCS", 1]);
    if (sp.backfat) cols.push(["p2", "P2 mm", 1]);
    if (A.g.target) cols.push(["toTarget", "Days to target", 0]);
    const flagged = new Set(A.flags.map((f) => f.id));
    const rows = [...A.rows].sort((a, b) => { const x = a[sortKey], y = b[sortKey]; return (x === null || x === undefined ? 1e12 : x) > (y === null || y === undefined ? 1e12 : y) ? sortDir : -sortDir; });
    main.innerHTML = `${groupPicker()}<div class="page-head"><div><h1>Animals</h1><p class="muted">${esc(A.g.name)} · ${A.rows.length} animals. Tap a column to sort, an animal to open it.</p></div>
      <input type="search" id="a-find" placeholder="Find an ID…" style="max-width:220px"></div>
      <div class="card"><div class="table-wrap" style="max-height:70vh"><table class="sortable"><thead><tr>${cols.map(([k, t]) => `<th class="${k === "id" ? "" : "num"}" data-sort="${k}">${esc(t)}${sortKey === k ? (sortDir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr class="click ${r.dead ? "dead" : ""}" data-id="${esc(r.id)}">${cols.map(([k, , dp]) => k === "id" ? `<td><strong>${esc(r.id)}</strong>${flagged.has(r.id) ? ' <span class="flag-dot" title="needs a look">●</span>' : ""}${r.dead ? ' <span class="chip bad">died</span>' : ""}${r.rfiClass ? ` <span class="chip ${r.rfiClass === "efficient" ? "ok" : r.rfiClass === "inefficient" ? "warn" : ""}">${r.rfiClass}</span>` : ""}</td>`
        : `<td class="num ${k === "rfi" && r.rfi > 0 ? "high" : ""}">${k === "scc" ? fmt(FA.round((r.scc || 0) / 1000, 0), 0) : fmt(FA.round(r[k], dp), dp)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`;
    bindPicker(main);
    $$("[data-sort]").forEach((th) => th.onclick = () => { if (sortKey === th.dataset.sort) sortDir = -sortDir; else { sortKey = th.dataset.sort; sortDir = 1; } animals(main); });
    $$("tr[data-id]").forEach((tr) => tr.onclick = () => { location.hash = "#/animal/" + encodeURIComponent(tr.dataset.id); });
    $("#a-find").oninput = (e) => { const q = e.target.value.toLowerCase(); $$("tr[data-id]").forEach((tr) => tr.classList.toggle("hidden", !tr.dataset.id.toLowerCase().includes(q))); };
  }
  function animal(main, id) {
    const a = FA.data.animals[id]; if (!a) { main.innerHTML = `<div class="errbox">No animal ${esc(id)}</div>`; return; }
    if (a.group !== gid) { gid = a.group; sessionStorage.setItem("fa_g", gid); renderTop(); }
    const A = FA.analyse(gid), r = A.rows.find((x) => x.id === id), sp = A.sp;
    const ws = FA.data.weighs.filter((w) => w.id === id).sort((x, y) => x.date.localeCompare(y.date));
    const health = FA.data.health.filter((x) => x.id === id), proc = FA.data.processing.filter((x) => x.id === id);
    const flags = A.flags.filter((f) => f.id === id);
    main.innerHTML = `<div class="page-head"><div><h1>${esc(id)}</h1><p class="muted">${esc(A.g.name)} · ${esc(r.pen)}${a.eid ? " · EID " + esc(a.eid) : ""} · ${a.sex === "F" ? "female" : a.sex === "C" ? "castrate" : "male"}${a.parity ? " · parity " + a.parity : ""}</p></div>
      <div class="row"><a class="btn" href="#/animals">‹ All animals</a><a class="btn primary" href="#/capture/weigh?id=${encodeURIComponent(id)}">Weigh</a><a class="btn" href="#/capture/health?id=${encodeURIComponent(id)}">Sick / treat</a></div></div>
      ${flags.length ? `<div class="checks" style="margin-bottom:1rem">${flags.map((f) => `<div class="check ${f.level}"><div>${esc(f.text)}</div></div>`).join("")}</div>` : ""}
      <div class="grid kpis">${kpi("Now", r.now, "kg", `${ws.length} weighings`, 1)}${kpi("ADG", r.adg, "kg/day", "slope over all weighings", 3)}${kpi("Last week", r.interval, "kg/day", "", 3)}
        ${sp.individualIntake ? kpi("DMI", r.dmi, "kg DM/day", "", 2) + kpi("RFI", r.rfi, "kg DM/day", r.rfiClass || "", 2) + kpi("FCR", r.fcr, "", "", 2) : ""}
        ${sp.milk ? kpi("Milk", r.milk, "L/day", `DIM ${r.dim}`, 1) + kpi("SCC", (r.scc || 0) / 1000, "k/ml", "", 0) : ""}
        ${sp.famacha ? kpi("FAMACHA", r.famacha, "", "", 0) : ""}${sp.bcs ? kpi("BCS", r.bcs, "", "", 1) : ""}${sp.backfat ? kpi("Backfat P2", r.p2, "mm", "", 1) : ""}
        ${A.g.target ? kpi("Days to target", r.toTarget, "days", `${A.g.target} kg`, 0) : ""}</div>
      <div class="grid charts" style="margin-top:1rem"><div class="card"><h3>Weight <span class="dim">kg · group mean in grey</span></h3>
        ${EG.lineChart(A.weekly.map((w) => short(w.date)), [{ name: id, values: A.weekly.map((w) => ws.find((x) => x.date === w.date)?.weight ?? null) }, { name: "Group mean", values: A.weekly.map((w) => FA.round(w.weight, 1)), color: "#7f8d84" }], { unit: "kg", zero: false })}</div>
        <div class="card"><h3>Weighings</h3><div class="table-wrap"><table><thead><tr><th>Date</th><th class="num">kg</th>${sp.bcs ? '<th class="num">BCS</th>' : ""}${sp.famacha ? '<th class="num">FAMACHA</th>' : ""}<th>By</th></tr></thead>
          <tbody>${ws.slice().reverse().map((w) => `<tr><td>${short(w.date)}</td><td class="num">${fmt(w.weight, 1)}</td>${sp.bcs ? `<td class="num">${fmt(w.bcs, 1)}</td>` : ""}${sp.famacha ? `<td class="num">${fmt(w.famacha, 0)}</td>` : ""}<td class="small">${esc(w.by || "")}${w.mine ? ' <span class="chip ok">you</span>' : ""}</td></tr>`).join("")}</tbody></table></div></div></div>
      <div class="grid two"><div class="card"><h3>Health</h3>${health.length ? health.map((x) => `<div class="list-item"><span class="time">${short(x.date)}</span><div class="grow"><strong>${esc(x.symptoms)}</strong><div class="small muted">${esc(x.treatment || "")}${x.outcome ? " → " + esc(x.outcome) : ""}</div></div></div>`).join("") : `<p class="dim">No sick records.</p>`}</div>
        <div class="card"><h3>Processing</h3>${proc.map((p) => `<p class="small muted">${nice(p.date)}${p.weight ? ` · ${fmt(p.weight, 1)} kg` : ""}</p><div class="known-list">${Object.entries(p.done || {}).map(([t, v]) => `<span class="chip ${v ? "ok" : ""}">${v ? "✓" : "–"} ${esc(t)}</span>`).join("")}</div>`).join("")}</div></div>`;
  }

  // ------------------------------------------------------------ capture
  function animalOptions(sel) {
    const A = FA.analyse(gid);
    return A.rows.filter((r) => !r.dead).map((r) => `<option ${r.id === sel ? "selected" : ""}>${esc(r.id)}</option>`).join("");
  }
  const F = {
    date: (id = "c-date", v = FA.TODAY) => `<div class="field"><label>Date</label><input type="date" id="${id}" value="${v}"></div>`,
    animal: (sel) => `<div class="field"><label>Animal</label><select id="c-id">${animalOptions(sel)}</select></div>`,
    num: (id, label, unit, step = "0.1", ph = "") => `<div class="field"><label>${esc(label)}${unit ? ` <span class="dim">(${esc(unit)})</span>` : ""}</label><input type="number" inputmode="decimal" step="${step}" id="${id}" placeholder="${esc(ph)}"></div>`,
    text: (id, label, ph = "") => `<div class="field"><label>${esc(label)}</label><input type="text" id="${id}" placeholder="${esc(ph)}"></div>`,
    area: (id, label, ph = "") => `<div class="field"><label>${esc(label)}</label><textarea id="${id}" rows="2" placeholder="${esc(ph)}"></textarea></div>`,
    select: (id, label, opts) => `<div class="field"><label>${esc(label)}</label><select id="${id}">${opts.map((o) => `<option>${esc(o)}</option>`).join("")}</select></div>`,
  };
  const val = (id) => { const e = $("#" + id); return e ? e.value.trim() : ""; };
  const numv = (id) => { const v = val(id).replace(",", "."); return v === "" ? null : Number(v); };

  function capture(main, kind, params) {
    const g = G(), sp = FA.SPECIES[g.species], A = FA.analyse(gid);
    const pre = params.get("id") || "";
    const tabs = captureTabs();
    const lastW = (id) => [...FA.data.weighs].reverse().find((w) => w.id === id);
    const forms = {
      weigh: () => `${F.date()}${F.animal(pre)}<div class="known" id="c-last"></div>
        <div class="fields-grid">${F.num("c-weight", "Weight", "kg", g.species === "sheep" || g.species === "pigs" ? "0.1" : "1", g.species === "beef" ? "e.g. 352" : "")}
        ${sp.bcs ? F.select("c-bcs", "Body condition score", ["", "1", "1.5", "2", "2.5", "3", "3.5", "4", "4.5", "5"]) : ""}
        ${sp.famacha ? F.select("c-famacha", "FAMACHA (eye colour)", ["", "1 - red", "2 - red-pink", "3 - pink", "4 - pink-white", "5 - white"]) : ""}</div>
        <p class="dim small">Saving jumps to the next animal - a whole weighing goes quickly.</p>`,
      feed: () => `${F.date()}<div class="grid two" style="gap:1rem"><div class="sub-card"><h3>Morning</h3>${F.text("c-amBy", "Who fed", "e.g. Demo farmer & Sipho")}
          ${F.num("c-amIn", "Feed put in", "kg")}${F.num("c-amLeft", "Feed left over (weighed out first)", "kg")}</div>
        <div class="sub-card"><h3>Afternoon</h3>${F.text("c-pmBy", "Who fed", "")}${F.num("c-pmIn", "Feed put in", "kg")}${F.num("c-pmLeft", "Feed left over", "kg")}</div></div>
        ${F.area("c-note", "Notes", "e.g. new bag opened, feed damp, bunk moved")}
        <p class="dim small">Yesterday: ${fmt(FA.round(A.eatenByDay[A.eatenByDay.length - 1]?.putIn, 1), 1)} kg put in. Intake = put in − left over; FCR and cost of gain update straight away.</p>`,
      milk: () => `${F.date()}${F.animal(pre)}<div class="fields-grid">${F.num("c-am", "Morning milk", "litres")}${F.num("c-pm", "Afternoon milk", "litres")}
        ${F.num("c-fat", "Butterfat (test day)", "%", "0.01")}${F.num("c-prot", "Protein (test day)", "%", "0.01")}${F.num("c-scc", "Somatic cells (test day)", "x1000 / ml", "1")}</div>`,
      backfat: () => `${F.date()}${F.animal(pre)}<div class="fields-grid">${F.num("c-p2", "Backfat at P2", "mm", "0.1")}</div><p class="dim small">P2: 65 mm from the midline at the last rib, ultrasound.</p>`,
      health: () => `${F.date()}${F.animal(pre)}${F.select("c-problem", "Problem", ["(choose)", ...sp.health, "Other"])}
        ${F.area("c-symptoms", "Symptoms", "What you saw, temperature, eating / not eating")}${F.area("c-treat", "Treatment", "Product, dose, route, withdrawal days")}${F.area("c-outcome", "Condition after treatment", "")}`,
      obs: () => `${F.date()}${F.select("c-session", "Session", ["Morning", "Afternoon"])}<div class="fields-grid">
        ${F.select("c-behaviour", "Behaviour / condition", ["All good, everyone eating", "Calm, lying down", "Restless", "Some not eating - see notes", "Grouped together (cold / wind)"])}
        ${F.select("c-water", "Water", ["Clean", "Cleaned and refilled", "Dirty - cleaned", "Empty! - refilled"])}
        ${F.select("c-dung", "Dung", ["Normal", "Majority score 1, some 2", "Soft / runny", "Hard / dry"])}
        ${F.select("c-pen", "Pen condition", ["Clean", "Cleaned", "Wet / muddy", "Needs cleaning"])}
        ${F.text("c-weather", "Weather", "e.g. 24 °C sunny")}</div>${F.area("c-notes", "Notes", "")}`,
      processing: () => `${F.date()}${F.animal(pre)}${F.num("c-pweight", "Weight", "kg")}<label>Done today</label>
        <div class="grid three" style="gap:.3rem;margin-bottom:1rem">${sp.treatments.map((t, i) => `<label class="opt-check"><input type="checkbox" data-tr="${i}"> ${esc(t)}</label>`).join("")}</div>`,
      death: () => `${F.date()}${F.animal(pre)}${F.select("c-dtype", "What happened", ["Died", "Culled", "Sold early", "Moved to another group"])}${F.num("c-dweight", "Weight (if known)", "kg")}${F.area("c-cause", "Cause / reason", "")}`,
    };
    const title = (tabs.find((t) => t[0] === kind) || tabs[0])[1];
    const mine = FA.loadCaptures().filter((c) => c.group === gid && c.type === kind).slice(-8).reverse();
    const firstVisit = !FA.loadCaptures().length;
    main.innerHTML = `${firstVisit ? `<div class="card accent start-tip"><h2 style="margin:0 0 .3rem">Hello, Demo farmer 👋</h2>
        <p class="muted" style="margin:0">This is where workers start: capture in the pen, on the phone, with or without signal. Try it - save a weighing or a feeding below,
        then open <a href="#/home"><strong>2 · Summary &amp; analysis</strong></a> and watch the figures change. Everything you type stays on this device.</p></div>` : ""}
      ${groupPicker()}<div class="page-head"><div><h1>${esc(title)}</h1><p class="muted">${esc(g.name)}. Works without signal - it syncs to the group file on the home PC later.
      <span class="chip warn">demo: stays on this device</span></p></div></div>
      <div class="grid capture" style="grid-template-columns:minmax(0,1.4fr) minmax(260px,1fr)"><div class="card">${forms[kind] ? forms[kind]() : ""}
        <button class="btn primary big" id="c-save">Save</button></div>
        <div class="card"><h3>What you captured here</h3>${mine.length ? mine.map((c) => `<div class="list-item"><span class="time">${short(c.date)}</span><div class="grow">${esc(summary(c))}</div>
          <button class="btn small danger" data-del="${c.uid}">Remove</button></div>`).join("") : `<p class="dim">Nothing yet - try it: the summary, the animal's page and the Excel export include it straight away.</p>`}</div></div>`;
    if (innerWidth < 900) $(".capture").style.gridTemplateColumns = "1fr";
    bindPicker(main);
    $$("[data-del]").forEach((b) => b.onclick = () => { FA.deleteCapture(b.dataset.del); route(); });
    const showLast = () => {
      const box = $("#c-last"); if (!box) return;
      const w = lastW(val("c-id"));
      box.innerHTML = w ? `<span class="small muted">Last weighed ${nice(w.date)}: <strong>${fmt(w.weight, 1)} kg</strong>${w.bcs ? ` · BCS ${w.bcs}` : ""}${w.famacha ? ` · FAMACHA ${w.famacha}` : ""}</span>` : "";
    };
    if ($("#c-id")) $("#c-id").onchange = showLast;
    showLast();
    $("#c-save").onclick = () => {
      const base = { type: kind, group: gid, date: val("c-date") || FA.TODAY, by: FA.USER.name };
      let c;
      if (kind === "weigh") {
        const w = numv("c-weight"); if (!w) return EG.flash("Type the weight.", "bad");
        const last = lastW(val("c-id"));
        if (last && Math.abs(w - last.weight) / last.weight > 0.15 && !confirm(`${w} kg is far from the last weight (${last.weight} kg). Save anyway?`)) return;
        c = { ...base, id: val("c-id"), weight: w, bcs: val("c-bcs") ? Number(val("c-bcs")) : undefined, famacha: val("c-famacha") ? Number(val("c-famacha")[0]) : undefined };
      } else if (kind === "feed") {
        c = { ...base, amBy: val("c-amBy"), amIn: numv("c-amIn"), amLeft: numv("c-amLeft"), pmBy: val("c-pmBy"), pmIn: numv("c-pmIn"), pmLeft: numv("c-pmLeft"), note: val("c-note") };
        if (c.amIn === null && c.pmIn === null) return EG.flash("Type how much feed went in.", "bad");
      } else if (kind === "milk") {
        if (numv("c-am") === null && numv("c-pm") === null) return EG.flash("Type the litres.", "bad");
        c = { ...base, id: val("c-id"), am: numv("c-am") || 0, pm: numv("c-pm") || 0, fat: numv("c-fat"), prot: numv("c-prot"), scc: numv("c-scc") ? numv("c-scc") * 1000 : null, dim: (FA.analyse(gid).rows.find((r) => r.id === val("c-id")) || {}).dim };
      } else if (kind === "backfat") {
        if (numv("c-p2") === null) return EG.flash("Type the P2 backfat.", "bad");
        c = { ...base, id: val("c-id"), p2: numv("c-p2") };
      } else if (kind === "health") {
        const sym = (val("c-problem") !== "(choose)" ? val("c-problem") + ". " : "") + val("c-symptoms");
        if (!sym.trim()) return EG.flash("Say what's wrong.", "bad");
        c = { ...base, id: val("c-id"), symptoms: sym.trim(), treatment: val("c-treat"), outcome: val("c-outcome") };
      } else if (kind === "obs") {
        c = { ...base, session: val("c-session"), behaviour: val("c-behaviour"), water: val("c-water"), dung: val("c-dung"), pen: val("c-pen"), weather: val("c-weather"), notes: val("c-notes") };
      } else if (kind === "processing") {
        c = { ...base, id: val("c-id"), weight: numv("c-pweight"), done: Object.fromEntries(sp.treatments.map((t, i) => [t, $(`[data-tr="${i}"]`).checked])) };
      } else if (kind === "death") {
        c = { ...base, id: val("c-id"), cause: `${val("c-dtype")}: ${val("c-cause") || "no reason given"}`, weight: numv("c-dweight") };
      }
      FA.saveCapture(c);
      EG.flash("Saved on this device ✓ (in the real app it syncs to the group file)");
      if (kind === "weigh" || kind === "milk" || kind === "backfat") {   // next animal
        const ids = FA.analyse(gid).rows.filter((r) => !r.dead).map((r) => r.id), i = ids.indexOf(c.id);
        location.hash = `#/capture/${kind}?id=${encodeURIComponent(ids[(i + 1) % ids.length])}`;
      } else route();
    };
  }
  function summary(c) {
    if (c.type === "weigh") return `${c.id}: ${c.weight} kg${c.bcs ? ", BCS " + c.bcs : ""}${c.famacha ? ", FAMACHA " + c.famacha : ""}`;
    if (c.type === "feed") return `AM in ${c.amIn ?? "–"} / left ${c.amLeft ?? "–"} kg · PM in ${c.pmIn ?? "–"} / left ${c.pmLeft ?? "–"} kg`;
    if (c.type === "milk") return `${c.id}: ${(c.am || 0) + (c.pm || 0)} L`;
    if (c.type === "backfat") return `${c.id}: P2 ${c.p2} mm`;
    if (c.type === "health") return `${c.id}: ${c.symptoms}`;
    if (c.type === "obs") return `${c.session}: ${c.behaviour}`;
    if (c.type === "processing") return `${c.id}: ${Object.entries(c.done).filter(([, v]) => v).map(([t]) => t).join(", ") || "nothing ticked"}`;
    if (c.type === "death") return `${c.id}: ${c.cause}`;
    return c.type;
  }

  // ------------------------------------------------------------ efficiency
  function efficiency(main) {
    const A = FA.analyse(gid), sp = A.sp;
    let body = "";
    if (sp.individualIntake && A.rfiModel) {
      const m = A.rfiModel, ok = A.live.filter((r) => r.rfi !== undefined).sort((x, y) => x.rfi - y.rfi);
      body += `<div class="card"><h2>Residual feed intake (RFI)</h2>
        <p class="muted">RFI = what an animal actually eats − what it's expected to eat for its size and growth${sp.milk ? " and milk" : ""}. Negative = eats less for the same result = more efficient.
          Worked out by regression on ${m.n} animals (R² ${R(m.r2, 2)}, SD ${R(m.sd, 2)} kg DM/day).</p>
        <div class="small mono" style="margin-bottom:.8rem">Expected DMI = ${m.b.map((b, i) => `${i ? (b >= 0 ? " + " : " − ") : ""}${fmt(FA.round(Math.abs(b), 3), 3)}${i ? " × " + esc(m.terms[i]) : ""}`).join("")}</div>
        ${divChart(ok.map((r) => ({ label: r.id, value: FA.round(r.rfi, 2), color: r.rfi < 0 ? "#38c97f" : "#f3c552" })))}
        <div class="grid two" style="margin-top:1rem"><div><h3>Most efficient</h3>${table(ok.slice(0, 5))}</div><div><h3>Least efficient</h3>${table(ok.slice(-5).reverse())}</div></div></div>`;
    } else {
      body += `<div class="card"><h2>Feed efficiency</h2><p class="muted">${esc(sp.label)} in this group eat from one trough, so feed is known for the <strong>group</strong>, not per animal.
        FCR is worked out for the group (feed goes into a pen, not into one animal - a per-animal FCR would be invented). RFI needs individual intake: groups 3, 4 and 5 show it.</p>
        <div class="grid kpis">${kpi("FCR", A.herd.fcr, "kg DM / kg gain", "", 2)}${kpi("Cost of gain", A.herd.costGain, "R/kg", "", 2)}${kpi("DMI", A.herd.dmiPctBw, "% of body weight", "", 2)}${kpi("Total gain", A.herd.totalGain, "kg", `${fmt(FA.round(A.herd.totalDm, 0), 0)} kg DM fed`, 0)}</div></div>`;
    }
    const adgSorted = A.live.filter((r) => r.adg !== null).sort((x, y) => y.adg - x.adg);
    body += `<div class="card"><h2>ADG by animal <span class="dim">kg/day, slope over all weighings</span></h2>${divChart(adgSorted.map((r) => ({ label: r.id, value: FA.round(r.adg, 3), color: r.adg < A.herd.adg - 2 * A.herd.adgSd ? "#f27272" : "#38c97f" })))}</div>`;
    main.innerHTML = `${groupPicker()}<div class="page-head"><div><h1>Efficiency</h1><p class="muted">${esc(A.g.name)}</p></div></div>${body}`;
    bindPicker(main);
    function table(rows) {
      return `<div class="table-wrap"><table><thead><tr><th>ID</th><th class="num">RFI</th><th class="num">DMI</th><th class="num">Expected</th><th class="num">ADG</th>${sp.milk ? '<th class="num">ECM</th>' : ""}</tr></thead><tbody>
        ${rows.map((r) => `<tr class="click" onclick="location.hash='#/animal/${encodeURIComponent(r.id)}'"><td>${esc(r.id)}</td><td class="num">${R(r.rfi, 2)}</td><td class="num">${R(r.dmi, 2)}</td><td class="num">${R(r.expected, 2)}</td><td class="num">${R(r.adg, 3)}</td>${sp.milk ? `<td class="num">${R(r.ecm, 1)}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
    }
  }

  // ------------------------------------------------------------ compare groups
  function compare(main) {
    const all = FA.GROUPS.map((g) => FA.analyse(g.id));
    const s = JSON.parse(sessionStorage.getItem("fa_cmp") || '{"a":"g1","b":"g2"}');
    const A = FA.analyse(s.a), B = FA.analyse(s.b);
    const ad = A.live.map((r) => r.adg).filter((v) => v !== null), bd = B.live.map((r) => r.adg).filter((v) => v !== null);
    const w = FA.welch(ad, bd);
    const warn = [];
    if (A.g.species !== B.g.species) warn.push("Different species - compare the numbers with care (an ADG of a steer and a lamb aren't the same thing).");
    if (ad.length < 5 || bd.length < 5) warn.push("Fewer than 5 animals in a group - the test has little power.");
    const opt = (sel) => FA.GROUPS.map((g) => `<option value="${g.id}" ${g.id === sel ? "selected" : ""}>${esc(g.short)}</option>`).join("");
    main.innerHTML = `<div class="page-head"><div><h1>Compare groups</h1><p class="muted">Every group side by side, and a Welch t-test between any two (it doesn't assume equal group sizes or spread).</p></div></div>
      <div class="card"><div class="table-wrap"><table><thead><tr><th>Group</th><th class="num">Head</th><th class="num">Now kg</th><th class="num">ADG</th><th class="num">SD</th><th class="num">CV %</th><th class="num">DMI % BW</th><th class="num">FCR</th><th class="num">R / kg gain</th><th class="num">Died</th></tr></thead>
        <tbody>${all.map((a) => `<tr class="click" data-g="${a.g.id}"><td><strong>${esc(a.g.short)}</strong></td><td class="num">${a.herd.head}</td><td class="num">${R(a.herd.now, 1)}</td><td class="num">${R(a.herd.adg, 3)}</td><td class="num">${R(a.herd.adgSd, 3)}</td><td class="num">${R(a.herd.adgCv, 1)}</td>
          <td class="num">${R(a.herd.dmiPctBw, 2)}</td><td class="num">${R(a.herd.fcr, 2)}</td><td class="num">${R(a.herd.costGain, 2)}</td><td class="num">${a.herd.dead}</td></tr>`).join("")}</tbody></table></div></div>
      <div class="grid charts"><div class="card"><h3>ADG by group <span class="dim">kg/day</span></h3>${EG.hbarChart(all.map((a, i) => ({ label: a.g.short, value: FA.round(a.herd.adg, 3), color: EG.palette(i) })))}</div>
        <div class="card"><h3>Cost of gain <span class="dim">R per kg</span></h3>${EG.hbarChart(all.filter((a) => a.herd.costGain).map((a, i) => ({ label: a.g.short, value: FA.round(a.herd.costGain, 2), color: EG.palette(i + 3) })))}</div></div>
      <div class="card"><h2>Test two groups (ADG)</h2><div class="inline-fields"><div><label>Group A</label><select id="cmp-a">${opt(s.a)}</select></div><div><label>Group B</label><select id="cmp-b">${opt(s.b)}</select></div></div>
        ${w ? `<div class="grid kpis" style="margin-top:1rem">${kpi("Difference (A − B)", w.diff, "kg/day", "", 3)}${kpi("t", w.t, "", `df ${R(w.df, 1)}`, 2)}<div class="kpi"><div class="label">P</div><div class="value">${FA.pText(w.p)}</div><div class="sub">Welch t-test, two-sided</div></div></div>
          <p style="font-size:1.1rem;margin-top:.6rem">P = <strong>${FA.pText(w.p)}</strong> - ${w.p < 0.05 ? `<span class="ok-text">the groups' ADG differs (P &lt; 0.05)</span>` : "no clear difference in ADG (P ≥ 0.05)"}.
          n = ${ad.length} vs ${bd.length}, ${FA.DAYS} days on feed each.</p>` : `<p class="muted">Not enough animals.</p>`}
        ${warn.map((x) => `<div class="warnbox">${esc(x)}</div>`).join("")}</div>`;
    const go = () => { sessionStorage.setItem("fa_cmp", JSON.stringify({ a: $("#cmp-a").value, b: $("#cmp-b").value })); compare(main); };
    $("#cmp-a").onchange = go; $("#cmp-b").onchange = go;
    $$("tr[data-g]").forEach((tr) => tr.onclick = () => { setGroup(tr.dataset.g); location.hash = "#/home"; });
  }

  // ------------------------------------------------------------ ration + stock
  function ration(main) {
    const A = FA.analyse(gid), r = A.ration;
    const perKg = r.items.reduce((s, [, pct, price]) => s + pct / 100 * price, 0);
    const delivered = Math.ceil(A.herd.totalFed * 1.25 / 50) * 50;            // made-up stock: one delivery at the start
    const left = Math.max(0, delivered - A.herd.totalFed), perDay = FA.mean(A.eatenByDay.slice(-7).map((x) => x.putIn));
    const first21 = A.eatenByDay.slice(0, 21);
    main.innerHTML = `${groupPicker()}<div class="page-head"><div><h1>Feed, ration & stock</h1><p class="muted">${esc(A.g.name)} · ${esc(r.name)}</p></div></div>
      <div class="grid kpis">${kpi("Ration cost", perKg, "R/kg as fed", `R ${fmt(FA.round(perKg * 1000, 0), 0)} per tonne`, 2)}${kpi("Dry matter", r.dm * 100, "%", "", 0)}
        ${kpi("Eaten so far", A.herd.totalFed, "kg as fed", `R ${fmt(FA.round(A.herd.costFeed, 0), 0)}`, 0)}${kpi("In stock", left, "kg", `${fmt(Math.floor(left / 50), 0)} bags of 50 kg`, 0)}
        ${kpi("Lasts", perDay ? left / perDay : null, "days", `at ${fmt(FA.round(perDay, 1), 1)} kg/day`, 0)}</div>
      <div class="grid two" style="margin-top:1rem"><div class="card"><h3>Ration</h3><div class="table-wrap"><table><thead><tr><th>Raw material</th><th class="num">%</th><th class="num">kg per 1 000 kg mix</th><th class="num">R/kg</th><th class="num">R per tonne</th></tr></thead>
        <tbody>${r.items.map(([n, pct, price]) => `<tr><td>${esc(n)}</td><td class="num">${fmt(pct, 1)}</td><td class="num">${fmt(pct * 10, 0)}</td><td class="num">${fmt(price, 2)}</td><td class="num">${fmt(FA.round(pct * 10 * price, 0), 0)}</td></tr>`).join("")}
        <tr><td><strong>Total</strong></td><td class="num"><strong>${fmt(r.items.reduce((s, x) => s + x[1], 0), 1)}</strong></td><td class="num">1 000</td><td></td><td class="num"><strong>${fmt(FA.round(perKg * 1000, 0), 0)}</strong></td></tr></tbody></table></div>
        <p class="dim small">Mixing order: roughage first, then grains and oilcakes, molasses last. The real app keeps the stock ledger in the group's Excel file (formulas kept).</p></div>
        <div class="card"><h3>${A.g.species === "pigs" ? "Feed per day" : "Adaptation - first 3 weeks"} <span class="dim">kg as fed per head per day</span></h3>
          ${EG.barChart(first21.map((x) => short(x.date)), first21.map((x) => FA.round(x.eaten / Math.max(1, A.herd.head + A.herd.dead), 2)), { unit: "kg/head" })}
          <p class="dim small">Ruminants start on roughage and go up over 14 days to avoid acidosis and bloat.</p></div></div>
      <div class="card"><h3>Feeding log <span class="dim">last 14 days</span></h3><div class="table-wrap"><table><thead><tr><th>Date</th><th>Morning by</th><th class="num">In</th><th class="num">Left</th><th>Afternoon by</th><th class="num">In</th><th class="num">Left</th><th class="num">Eaten</th><th>Notes</th></tr></thead>
        <tbody>${FA.data.feed.filter((f) => f.group === gid).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 14).map((f) => `<tr><td>${short(f.date)}${f.mine ? ' <span class="chip ok">you</span>' : ""}</td><td class="small">${esc(f.amBy || "")}</td><td class="num">${fmt(f.amIn, 1)}</td><td class="num">${fmt(f.amLeft, 1)}</td><td class="small">${esc(f.pmBy || "")}</td><td class="num">${fmt(f.pmIn, 1)}</td><td class="num">${fmt(f.pmLeft, 1)}</td>
          <td class="num"><strong>${fmt(FA.round((f.amIn || 0) + (f.pmIn || 0) - (f.amLeft || 0) - (f.pmLeft || 0), 1), 1)}</strong></td><td class="small">${esc(f.note || "")}</td></tr>`).join("")}</tbody></table></div></div>`;
    bindPicker(main);
  }

  // ------------------------------------------------------------ export
  function exportView(main) {
    main.innerHTML = `<div class="page-head"><div><h1>Data & Excel export</h1><p class="muted">The real app works in each group's own Excel workbook (merged cells and formulas kept) and can export everything. In the demo you get the demo farm, including what you captured.</p></div></div>
      <div class="grid two"><div class="card"><h2>This group</h2><p class="muted">${esc(G().name)}: animals with ADG / FCR / RFI, weighings, feeding, health, observations, processing${FA.SPECIES[G().species].milk ? ", milk" : ""}${FA.SPECIES[G().species].backfat ? ", backfat" : ""}.</p>
        <button class="btn primary big" data-x="one">Download Excel</button></div>
        <div class="card"><h2>Whole farm</h2><p class="muted">All five groups in one workbook, plus a group comparison sheet.</p><button class="btn big" data-x="all">Download Excel</button></div></div>
      <div class="card"><h3>Captured on this device</h3>${FA.loadCaptures().length ? `<p>${FA.loadCaptures().length} entries.</p><button class="btn danger" id="x-reset">Clear what I captured (reset the demo)</button>` : `<p class="dim">Nothing yet.</p>`}</div>`;
    $$("[data-x]").forEach((b) => b.onclick = () => download(b.dataset.x === "all" ? FA.GROUPS.map((g) => g.id) : [gid], b));
    if ($("#x-reset")) $("#x-reset").onclick = () => { if (confirm("Remove everything you captured in the demo?")) { FA.resetDemo(); route(); } };
  }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "../feedalot-worker/js/vendor/xlsx.full.min.js"; s.onload = res; s.onerror = () => rej(new Error("Couldn't load the Excel writer (offline?)")); document.head.appendChild(s); });
  }
  async function download(ids, btn) {
    const label = btn.textContent; btn.disabled = true; btn.textContent = "Building…";
    try {
      await loadXlsx();
      const wb = XLSX.utils.book_new();
      const add = (name, rows) => { if (rows.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name.slice(0, 31)); };
      const D = FA.data, rd = (v, dp) => (v === null || v === undefined ? "" : FA.round(v, dp));
      if (ids.length > 1) add("Compare groups", ids.map((id) => { const a = FA.analyse(id); return { Group: a.g.name, Species: a.sp.label, Head: a.herd.head, Died: a.herd.dead, "Start kg": rd(a.herd.start, 1), "Now kg": rd(a.herd.now, 1),
        "ADG kg/d": rd(a.herd.adg, 3), "ADG SD": rd(a.herd.adgSd, 3), "DMI kg/head/d": rd(a.herd.dmiHead, 2), "DMI % BW": rd(a.herd.dmiPctBw, 2), FCR: rd(a.herd.fcr, 2), "R per kg gain": rd(a.herd.costGain, 2), "Feed fed kg": rd(a.herd.totalFed, 0) }; }));
      for (const id of ids) {
        const a = FA.analyse(id), p = ids.length > 1 ? a.g.short.split(" ")[0] + " " : "";
        add(p + "Animals", a.rows.map((r) => ({ ID: r.id, EID: r.eid, Pen: r.pen, Status: r.dead ? "died" : "on feed", "Start kg": rd(r.start, 1), "Now kg": rd(r.now, 1), "Gain kg": rd(r.gain, 1), "ADG kg/d": rd(r.adg, 3), "Last week ADG": rd(r.interval, 3),
          ...(a.sp.individualIntake ? { "DMI kg/d": rd(r.dmi, 2), FCR: rd(r.fcr, 2), "RFI kg/d": rd(r.rfi, 2), "RFI class": r.rfiClass || "", "R per kg gain": rd(r.costGain, 2) } : {}),
          ...(a.sp.milk ? { "Milk L/d": rd(r.milk, 1), "Fat %": rd(r.fat, 2), "Protein %": rd(r.prot, 2), SCC: r.scc ? Math.round(r.scc) : "", DIM: r.dim } : {}),
          ...(a.sp.famacha ? { FAMACHA: r.famacha ?? "" } : {}), ...(a.sp.bcs ? { BCS: r.bcs ?? "" } : {}), ...(a.sp.backfat ? { "P2 mm": rd(r.p2, 1) } : {}), ...(a.g.target ? { "Days to target": rd(r.toTarget, 0) } : {}) })));
        add(p + "Weighing", D.weighs.filter((x) => x.group === id).map((x) => ({ Date: x.date, ID: x.id, "Weight kg": x.weight, BCS: x.bcs ?? "", FAMACHA: x.famacha ?? "", By: x.by || "" })));
        add(p + "Feeding", D.feed.filter((x) => x.group === id).map((x) => ({ Date: x.date, "AM feeders": x.amBy || "", "AM in kg": x.amIn ?? "", "AM left kg": x.amLeft ?? "", "PM feeders": x.pmBy || "", "PM in kg": x.pmIn ?? "", "PM left kg": x.pmLeft ?? "",
          "Eaten kg": FA.round((x.amIn || 0) + (x.pmIn || 0) - (x.amLeft || 0) - (x.pmLeft || 0), 1), Notes: x.note || "" })));
        if (a.sp.milk) add(p + "Milk", D.milk.filter((x) => x.group === id).map((x) => ({ Date: x.date, ID: x.id, "AM L": x.am, "PM L": x.pm, "Fat %": x.fat ?? "", "Protein %": x.prot ?? "", SCC: x.scc ?? "", DIM: x.dim ?? "" })));
        if (a.sp.backfat) add(p + "Backfat", D.backfat.filter((x) => x.group === id).map((x) => ({ Date: x.date, ID: x.id, "P2 mm": x.p2 })));
        if (a.sp.individualIntake && !a.sp.milk) add(p + "Daily intake", D.intake.filter((x) => x.group === id && x.date > FA.addDays(FA.TODAY, -14)).map((x) => ({ Date: x.date, ID: x.id, "DMI kg": x.dmi, "As fed kg": x.asfed })));
        add(p + "Sick & treatments", D.health.filter((x) => x.group === id).map((x) => ({ Date: x.date, ID: x.id, Symptoms: x.symptoms, Treatment: x.treatment || "", "Condition after": x.outcome || "", By: x.by || "" })));
        add(p + "Observations", D.obs.filter((x) => x.group === id).map((x) => ({ Date: x.date, Session: x.session, Behaviour: x.behaviour, Water: x.water, Dung: x.dung, Pen: x.pen, Weather: x.weather, Notes: x.notes || "", By: x.by || "" })));
        add(p + "Processing", D.processing.filter((x) => x.group === id).map((x) => ({ Date: x.date, ID: x.id, "Weight kg": x.weight ?? "", ...Object.fromEntries(Object.entries(x.done || {}).map(([k, v]) => [k, v ? "yes" : ""])) })));
        add(p + "Deaths", D.deaths.filter((x) => x.group === id).map((x) => ({ Date: x.date, ID: x.id, "Cause / reason": x.cause, "Weight kg": x.weight ?? "" })));
      }
      XLSX.writeFile(wb, `FeedALot DEMO ${ids.length > 1 ? "whole farm" : FA.group(ids[0]).short} ${FA.TODAY}.xlsx`);
      EG.flash("Downloaded ✓");
    } catch (e) { EG.flash(e.message, "bad"); }
    btn.disabled = false; btn.textContent = label;
  }

  // ------------------------------------------------------------ about
  function about(main) {
    main.innerHTML = `<div class="page-head"><div><h1>About this demo</h1></div></div>
      <div class="grid two"><div class="card"><h2>What you're looking at</h2>
        <p>A made-up farm with five groups on feed for ${FA.DAYS} days: lambs, ewes, beef steers, dairy cows and pigs. The animals, weights and feed are invented, but
          they behave like the real thing - and a few problems are hidden in them for the app to find (a lamb with worms that stops gaining, a ewe losing weight,
          a slow steer, a cow with mastitis, a pig that died).</p>
        <p>You're <strong>Demo farmer in Group 1</strong>. Capture a weighing, a feeding or a sick animal and it shows up in the figures, the flags, the animal's page and the Excel export. It stays on this device only.</p>
        <button class="btn danger" id="ab-reset">Reset the demo</button></div>
        <div class="card"><h2>The real FeedALot</h2><ul>
          <li>Each group's data lives in its own Excel workbook on the farm's home PC - nothing is retyped.</li>
          <li>Workers capture on their phones in the pens, with or without signal; it syncs to the group file when they're back online.</li>
          <li>Weighing (ADG between actual weigh dates), FAMACHA and BCS, twice-daily feeding with left-overs, observations, sick records, processing, deaths, ration and feed stock.</li>
          <li>Analysis: ADG, FCR and cost of gain per group, DMI as % of body weight, RFI where animals are fed individually, uniformity, days to target, and group comparisons with a Welch t-test.</li>
          <li>Sheep, beef, dairy (milk recording, SCC, income over feed cost) and pigs (backfat, days to slaughter weight).</li></ul>
          <p class="muted">Want it for your farm or trial? <a href="../contact.html">Get in touch</a>.</p></div></div>`;
    $("#ab-reset").onclick = () => { if (confirm("Remove everything you captured in the demo?")) { FA.resetDemo(); EG.flash("Demo reset"); } };
  }

  // ------------------------------------------------------------ router
  function route() {
    const main = $("#main");
    $("#nav").classList.remove("open");
    const [path, qs] = (location.hash.replace(/^#\/?/, "") || HOME.slice(2)).split("?");
    let [page, arg] = path.split("/");
    if (page === "capture" && !captureTabs().some(([id]) => id === arg)) arg = "weigh";   // e.g. milk on a group with no milk
    const params = new URLSearchParams(qs || "");
    markNav(); renderModeBar(page, arg); scrollTo(0, 0);
    try {
      if (page === "animals") animals(main);
      else if (page === "animal") animal(main, decodeURIComponent(arg || ""));
      else if (page === "capture") capture(main, arg, params);
      else if (page === "efficiency") efficiency(main);
      else if (page === "compare") compare(main);
      else if (page === "ration") ration(main);
      else if (page === "export") exportView(main);
      else if (page === "about") about(main);
      else home(main);
    } catch (e) { main.innerHTML = `<div class="errbox">${esc(e.message)}</div>`; console.error(e); }
  }

  applyText();
  addEventListener("resize", applyText);
  $("#text-up").onclick = () => textStep(1);
  $("#text-down").onclick = () => textStep(-1);
  $("#menu-btn").onclick = () => $("#nav").classList.toggle("open");
  addEventListener("hashchange", route);
  renderTop();
  route();
})();

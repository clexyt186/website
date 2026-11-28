/* Graphs & checks: compare any figure per pen or per treatment, per day, per week or over the whole
 * period, with pens and treatments that stand out flagged - plus Gert's statistics (BW and feed intake:
 * Tukey letters, SEM, P, CV and the pens worth checking).
 *
 * The server sends raw per-pen, per-day totals (/api/explore); everything is added up here, so switching
 * views is instant. Figures are ratios of sums, the same as the server and the 2FB Field_dictionary:
 * HD % = eggs / live bird-days x 100 (never a mean of daily %), ADFI = feed / live bird-days, etc. */
(function () {
  "use strict";
  const EG = window.EG;
  const { $, $$, esc, fmt } = EG;
  EG.views = EG.views || {};

  const div = (a, b) => (b ? a / b : null);
  const q = (k) => (a) => (a.q && a.q[k] && a.q[k][1] ? a.q[k][0] / a.q[k][1] : null);
  const hd = (a) => (a.bd ? a.e / a.bd * 100 : null);
  const ew = (a) => div(a.wt, a.wn);
  const mass = (a) => { const h = hd(a), w = ew(a); return h !== null && w ? h / 100 * w : (a.bd && a.e === 0 ? 0 : null); };
  const adfi = (a) => div(a.f, a.fb);

  // what can be shown: [id, label, unit, decimals, fn(acc, ctx), group]
  const METRICS = [
    ["eggs", "Eggs collected", "eggs", 0, (a) => (a.bd ? a.e : null), "Production"],
    ["sellable", "Sellable eggs (weighed - dirty)", "eggs", 0, (a) => (a.wn ? Math.max(0, a.wn - (a.dy || 0)) : null), "Production"],
    ["hd", "Laying rate HD %", "%", 2, hd, "Production"],
    ["hdep", "HDEP (eggs/hen/week)", "eggs", 2, (a) => (a.bd ? a.e / a.bd * 7 : null), "Production"],
    ["ew", "Egg weight", "g", 2, ew, "Production"],
    ["mass", "Egg mass", "g/hen/day", 2, mass, "Production"],
    ["cracked", "Cracked %", "%", 2, (a) => (a.cr !== undefined && a.e ? a.cr / a.e * 100 : null), "Production"],
    ["dirty", "Dirty %", "%", 2, (a) => (a.dy !== undefined && a.e ? a.dy / a.e * 100 : null), "Production"],
    ["adfi", "Feed intake (ADFI)", "g/hen/day", 2, adfi, "Feed"],
    ["fcr", "FCR", "g/g", 3, (a) => { const f = adfi(a), m = mass(a); return f !== null && m ? f / m : null; }, "Feed"],
    ["fcrdoz", "FCR per dozen", "kg/dozen", 3, (a) => { const f = adfi(a), h = hd(a); return f !== null && h ? f / 1000 / (h / 100 / 12) : null; }, "Feed"],
    ["bw", "Body weight", "g/hen", 0, (a) => div(a.bs, a.bn), "Birds"],
    ["deaths", "Deaths", "birds", 0, (a) => a.d || 0, "Birds"],
    ["mort", "Mortality to date", "%", 2, (a, c) => (c.placed ? c.cumDead / c.placed * 100 : null), "Birds"],
    ["q_str", "Shell breaking strength", "N", 2, q("str"), "Egg quality"],
    ["q_th", "Shell thickness", "mm", 3, q("th"), "Egg quality"],
    ["q_sw", "Shell weight", "g", 2, q("sw"), "Egg quality"],
    ["q_yk", "Yolk weight", "g", 2, q("yk"), "Egg quality"],
    ["q_al", "Albumen weight", "g", 2, q("al"), "Egg quality"],
    ["q_ar", "Albumen : yolk", "", 2, q("ar"), "Egg quality"],
    ["q_qw", "Egg weight (egg quality eggs)", "g", 2, q("qw"), "Egg quality"],
  ];
  const M = Object.fromEntries(METRICS.map((m) => [m[0], m]));
  const trtKey = (t) => [parseInt(String(t).replace(/\D/g, ""), 10) || 9999, String(t)];
  const byTrt = (a, b) => { const x = trtKey(a), y = trtKey(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : 1); };

  function addAcc(to, r) {
    for (const [k, v] of Object.entries(r)) {
      if (k === "q") {
        to.q = to.q || {};
        for (const [qk, [s, n]] of Object.entries(v)) { const t = to.q[qk] || (to.q[qk] = [0, 0]); t[0] += s; t[1] += n; }
      } else to[k] = (to[k] || 0) + v;
    }
  }

  /** groups the explore data: returns {periods: [label], keys: [entity], cell(entity, periodIdx) -> {acc, ctx}} */
  function group(x, by, over, trtFilter) {
    const pens = x.pens.filter((p) => !trtFilter || p.trt === trtFilter);
    const penInfo = Object.fromEntries(x.pens.map((p) => [p.pen, p]));
    const keep = new Set(pens.map((p) => p.pen));
    const periodOf = over === "day" ? (i) => i : over === "week" ? (i) => x.weeks[i] : () => 0;
    const periodsRaw = over === "day" ? x.days.map((d, i) => i) : over === "week" ? [...new Set(x.weeks)] : [0];
    const pIndex = new Map(periodsRaw.map((p, i) => [p, i]));
    const labels = over === "day" ? x.days.map((d) => d.slice(5)) : over === "week" ? periodsRaw.map((w) => "Wk " + w) : ["Whole period"];
    const entityOf = (pen) => (by === "pen" ? String(pen) : by === "trt" ? penInfo[pen].trt || "-" : "All pens");
    const cells = new Map();   // entity|period -> acc
    // deaths per pen per period, for cumulative mortality
    const deadP = new Map();
    for (const [pen, i, r] of x.rows) {
      if (!keep.has(pen)) continue;
      const pi = pIndex.get(periodOf(i));
      const key = entityOf(pen) + "|" + pi;
      if (!cells.has(key)) cells.set(key, {});
      addAcc(cells.get(key), r);
      if (r.d) deadP.set(pen + "|" + pi, (deadP.get(pen + "|" + pi) || 0) + r.d);
    }
    const ents = [...new Set(pens.map((p) => entityOf(p.pen)))].sort(by === "trt" ? byTrt : (a, b) => (Number(a) || 0) - (Number(b) || 0));
    const placed = {}, deadBefore = {}, pensOf = {};
    for (const p of pens) {
      const e = entityOf(p.pen);
      placed[e] = (placed[e] || 0) + p.birds; deadBefore[e] = (deadBefore[e] || 0) + (x.dead_before[p.pen] || 0);
      (pensOf[e] = pensOf[e] || []).push(p.pen);
    }
    const cum = {};
    const ctx = (e, pi) => {   // only needed for mortality to date
      if (!cum[e]) {   // running deaths per entity, period by period
        let run = deadBefore[e] || 0; cum[e] = [];
        for (let k = 0; k < labels.length; k++) {
          for (const pen of pensOf[e] || []) run += deadP.get(pen + "|" + k) || 0;
          cum[e].push(run);
        }
      }
      return { placed: placed[e], cumDead: cum[e][pi] };
    };
    return { labels, ents, penInfo,
      value: (mid, e, pi) => { const a = cells.get(e + "|" + pi) || {}; return M[mid][4](a, mid === "mort" ? ctx(e, pi) : null); } };
  }

  // robust z: (x - median) / (1.4826 x MAD). |z| >= 3.5 is the usual "look at this" line.
  const median = (v) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  function robust(values) {
    const v = values.filter((x) => x !== null && Number.isFinite(x));
    if (v.length < 4) return null;
    const med = median(v);
    let mad = median(v.map((x) => Math.abs(x - med))) * 1.4826;
    if (!mad) mad = v.reduce((s, x) => s + Math.abs(x - med), 0) / v.length * 1.2533;
    return mad ? { med, mad } : null;
  }
  const CUT = 3.5;
  // ...and big enough to matter: a pen 10 % away from its treatment's pens, a treatment 5 % from the others
  const MIN_PEN = 0.10, MIN_TRT = 0.05;
  const big = (v, med, min) => Math.abs(v - med) >= Math.abs(med) * min && Math.abs(v - med) > 1e-9;

  /** pens that stand out from their own treatment, and treatments that stand out from the rest */
  function outliers(x, mid, over) {
    const out = [];
    const gp = group(x, "pen", over), gt = group(x, "trt", over);
    const pensBy = {};
    for (const p of x.pens) (pensBy[p.trt || "-"] = pensBy[p.trt || "-"] || []).push(p.pen);
    for (let pi = 0; pi < gp.labels.length; pi++) {
      for (const [trt, pens] of Object.entries(pensBy)) {
        const vals = pens.map((pen) => [pen, gp.value(mid, String(pen), pi)]);
        const r = robust(vals.map((v) => v[1]));
        if (!r) continue;
        for (const [pen, v] of vals) {
          if (v === null) continue;
          const z = (v - r.med) / r.mad;
          if (Math.abs(z) >= CUT && big(v, r.med, MIN_PEN)) out.push({ kind: "pen", what: `Pen ${pen}`, trt, period: gp.labels[pi], v, ref: r.med, z, refText: `${trt} pens' median` });
        }
      }
      const tv = gt.ents.filter((e) => e !== "-").map((e) => [e, gt.value(mid, e, pi)]);
      const rt = robust(tv.map((v) => v[1]));
      if (rt) for (const [trt, v] of tv) {
        if (v === null) continue;
        const z = (v - rt.med) / rt.mad;
        if (Math.abs(z) >= CUT && big(v, rt.med, MIN_TRT)) out.push({ kind: "trt", what: trt, trt, period: gt.labels[pi], v, ref: rt.med, z, refText: "median of all treatments" });
      }
    }
    return out.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  }
  EG.outliers = outliers;

  // ---------------------------------------------------------------- the screen
  EG.views.graphs = async (main) => {
    const t = EG.state.config.trial;
    const st = JSON.parse(sessionStorage.getItem("eg_graphs") || "{}");
    const s = { from: st.from || t.start_date, to: st.to || EG.today(), m1: st.m1 || "hd", m2: st.m2 || "adfi",
      by: st.by || "trt", over: st.over || "week", trt: st.trt || "" };
    const trts = [...new Set(EG.state.config.pens.map((p) => p.trt).filter(Boolean))].sort(byTrt);
    const opts = (sel) => [...new Set(METRICS.map((m) => m[5]))].map((g) => `<optgroup label="${esc(g)}">${METRICS.filter((m) => m[5] === g)
      .map((m) => `<option value="${m[0]}" ${m[0] === sel ? "selected" : ""}>${esc(m[1])}</option>`).join("")}</optgroup>`).join("");
    main.innerHTML = `
      <div class="page-head"><div><h1>Graphs & checks</h1><p class="muted">Compare any figure per pen or treatment, per day, per week or over the whole period. Pens and treatments that stand out are listed so you know what to check.</p></div></div>
      <div id="g-checks"></div>
      <div class="card tight no-print g-controls"><div class="inline-fields">
        <div class="field"><label for="g-m1">Show</label><select id="g-m1">${opts(s.m1)}</select></div>
        <div class="field"><label for="g-m2">Compare with</label><select id="g-m2"><option value="">(nothing)</option>${opts(s.m2)}</select></div>
        <div class="field"><label for="g-by">Per</label><select id="g-by">
          <option value="trt" ${s.by === "trt" ? "selected" : ""}>Treatment</option><option value="pen" ${s.by === "pen" ? "selected" : ""}>Pen</option>
          <option value="all" ${s.by === "all" ? "selected" : ""}>All pens together</option></select></div>
        <div class="field"><label for="g-over">Over</label><select id="g-over">
          <option value="day" ${s.over === "day" ? "selected" : ""}>Day by day</option><option value="week" ${s.over === "week" ? "selected" : ""}>Week by week</option>
          <option value="all" ${s.over === "all" ? "selected" : ""}>Whole period</option></select></div>
        <div class="field"><label for="g-trt">Pens of</label><select id="g-trt"><option value="">All treatments</option>${trts.map((x) => `<option ${s.trt === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div>
        <div class="field"><label for="g-from">From</label><input type="date" id="g-from" value="${s.from}"></div>
        <div class="field"><label for="g-to">To</label><input type="date" id="g-to" value="${s.to}"></div>
      </div>
      <div class="row"><button class="btn small" data-r="7">Last 7 days</button><button class="btn small" data-r="28">Last 4 weeks</button><button class="btn small" data-r="all">Whole trial</button>
        <button class="btn small" id="g-print">Print</button></div></div>
      <div id="g-body"><p class="dim">Loading…</p></div>
      <div id="g-stats"></div>`;
    let x = null;
    const save = () => sessionStorage.setItem("eg_graphs", JSON.stringify(s));
    const read = () => { for (const k of ["m1", "m2", "by", "over", "trt"]) s[k] = $("#g-" + k).value; save(); draw(); };
    ["m1", "m2", "by", "over", "trt"].forEach((k) => { $("#g-" + k).onchange = read; });
    ["from", "to"].forEach((k) => { $("#g-" + k).onchange = () => { s[k] = $("#g-" + k).value; save(); load(); }; });
    $$("[data-r]").forEach((b) => b.onclick = () => {
      s.to = EG.today(); s.from = b.dataset.r === "all" ? t.start_date : EG.addDays(s.to, -(Number(b.dataset.r) - 1));
      if (s.from < t.start_date) s.from = t.start_date;
      $("#g-from").value = s.from; $("#g-to").value = s.to; save(); load();
    });
    $("#g-print").onclick = () => window.print();

    async function load() {
      ($("#g-body") || {}).innerHTML = `<p class="dim">Loading…</p>`;
      const key = `explore:${s.from}:${s.to}`;
      try { x = await EG.api.get(`/api/explore?from=${s.from}&to=${s.to}`); await EG.local.setCache(key, x); }
      catch (e) {
        x = await EG.local.getCache(key);
        if (!x) { ($("#g-body") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; return; }
        EG.flash("Offline - showing the last saved figures.", "warn");
      }
      draw();
      loadStats();
    }

    function chartFor(mid) {
      const m = M[mid], g = group(x, s.by, s.over, s.trt);
      const unit = m[2], dp = m[3];
      const val = (e, pi) => g.value(mid, e, pi);
      if (s.over === "all") {
        if (s.by === "trt") return EG.hbarChart(g.ents.map((e, i) => ({ label: e, value: round(val(e, 0), dp), color: EG.palette(i) })), { unit });
        if (s.by === "pen") {
          const trtColor = Object.fromEntries(trts.map((tt, i) => [tt, EG.palette(i)]));
          return EG.barChart(g.ents.map((e) => "P" + e), g.ents.map((e) => round(val(e, 0), dp)), { unit, colors: g.ents.map((e) => trtColor[g.penInfo[e]?.trt] || "#1f9a5a") });
        }
        return `<div class="kpi"><div class="label">${esc(m[1])}</div><div class="value">${fmt(val(g.ents[0], 0), dp)}<span class="unit">${esc(unit)}</span></div></div>`;
      }
      let ents = g.ents;
      let note = "";
      if (s.by === "pen" && !s.trt && ents.length > 14) {   // too many lines: show the pens that stand out most
        const ranked = ents.map((e) => [e, g.labels.reduce((acc, _, pi) => { const v = val(e, pi); return v === null ? acc : acc + 1; }, 0)]);
        ents = ranked.filter((r) => r[1]).slice(0, 14).map((r) => r[0]);
        note = `<p class="dim small">Showing 14 of ${g.ents.length} pens - pick a treatment under "Pens of" to see its pens.</p>`;
      }
      return EG.lineChart(g.labels, ents.map((e, i) => ({ name: s.by === "pen" ? "Pen " + e : e, values: g.labels.map((_, pi) => round(val(e, pi), dp)), color: EG.palette(i) })),
        { unit, zero: !["ew", "bw", "q_th", "q_sw", "q_yk", "q_al", "q_ar", "q_qw", "q_str", "fcr", "fcrdoz"].includes(mid) }) + note;
    }
    const round = (v, dp) => (v === null || v === undefined ? null : Math.round(v * 10 ** dp) / 10 ** dp);

    function tableFor(mid) {
      const m = M[mid], g = group(x, s.by, s.over, s.trt);
      if (g.labels.length > 40) return "";
      return `<div class="table-wrap" style="max-height:50vh"><table><thead><tr><th>${s.by === "pen" ? "Pen" : s.by === "trt" ? "TRT" : ""}</th>
        ${g.labels.map((l) => `<th class="num">${esc(l)}</th>`).join("")}</tr></thead><tbody>
        ${g.ents.map((e) => `<tr><td><strong>${esc(s.by === "pen" ? e + (g.penInfo[e]?.trt ? " · " + g.penInfo[e].trt : "") : e)}</strong></td>
          ${g.labels.map((_, pi) => `<td class="num">${fmt(round(g.value(mid, e, pi), m[3]), m[3])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    }

    function checksFor(mid) {
      const m = M[mid];
      const list = outliers(x, mid, s.over).filter((o) => !s.trt || o.trt === s.trt);
      if (!list.length) return `<p class="ok-text">Nothing stands out for ${esc(m[1].toLowerCase())} ${s.over === "all" ? "over this period" : s.over === "week" ? "in any week" : "on any day"}.</p>`;
      const shown = list.slice(0, 25);
      return `<div class="checks">${shown.map((o) => `<div class="check ${o.z > 0 ? "hi" : "lo"}">
        <strong>${esc(o.what)}</strong>${o.kind === "pen" ? ` <span class="chip">${esc(o.trt)}</span>` : ""} <span class="dim">${esc(o.period)}</span>
        <div>${esc(m[1])} <strong>${fmt(round(o.v, m[3]), m[3])}</strong> ${esc(m[2])} - ${o.z > 0 ? "high" : "low"} against the ${esc(o.refText)} (${fmt(round(o.ref, m[3]), m[3])})</div></div>`).join("")}</div>
        ${list.length > shown.length ? `<p class="dim small">…and ${list.length - shown.length} more.</p>` : ""}
        <p class="dim small">"Stands out" = more than 3.5 robust standard deviations from the middle (median and MAD, so one odd pen can't hide the others) <em>and</em> at least 10 % away for a pen, 5 % for a treatment.</p>`;
    }

    function draw() {
      if (!x) return;
      const ms = [s.m1, s.m2].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
      const per = s.by === "pen" ? "per pen" : s.by === "trt" ? "per treatment" : "all pens";
      const over = s.over === "day" ? "day by day" : s.over === "week" ? "week by week" : "over the period";
      ($("#g-body") || {}).innerHTML = `<div class="grid ${ms.length > 1 ? "charts" : ""}">${ms.map((mid) => `<div class="card">
          <h3>${esc(M[mid][1])} <span class="dim">${esc(M[mid][2])} · ${per}, ${over}${s.trt ? " · " + esc(s.trt) : ""}</span></h3>${chartFor(mid)}</div>`).join("")}</div>
        <div class="grid ${ms.length > 1 ? "charts" : ""}">${ms.map((mid) => `<div class="card"><h3>Check these - ${esc(M[mid][1].toLowerCase())}</h3>${checksFor(mid)}</div>`).join("")}</div>
        ${ms.map((mid) => { const tb = tableFor(mid); return tb ? `<details class="card"><summary style="cursor:pointer;font-weight:600">${esc(M[mid][1])} - table</summary>${tb}</details>` : ""; }).join("")}`;
    }

    async function loadStats() {
      const box = $("#g-stats"); if (!box) return;
      box.innerHTML = `<div class="card"><h2>Gert's statistics</h2><p class="dim">Working out…</p></div>`;
      let a;
      try { a = await EG.api.get(`/api/analysis?from=${s.from}&to=${s.to}`); await EG.local.setCache(`analysis:${s.from}:${s.to}`, a); }
      catch (e) { a = await EG.local.getCache(`analysis:${s.from}:${s.to}`); if (!a) { box.innerHTML = ""; return; } }
      box.innerHTML = EG.gertHtml(a);
    }

    load();
    EG.loadChecks($("#g-checks"));
  };

  // ---------------------------------------------------------------- Data checks (all figures, from the farm server)
  const WHY = { treatment: "vs its treatment's pens", others: "vs the other treatments", previous: "vs its own last period",
    model: "Gert's model", impossible: "impossible", deaths: "deaths", missing: "missing" };
  const TAB_OF = { hd: "eggs", ew: "eggs", mass: "eggs", cracked: "eggs", dirty: "eggs", eggs: "eggs", adfi: "feed", fcr: "feed",
    bw: "bodyweight", deaths: "mortality" };
  const demoMarks = () => JSON.parse(sessionStorage.getItem("eg_demo_checks") || "{}");

  /** the demo has no farm server: the same "stands out from its treatment" rule, worked out here */
  async function demoChecks() {
    const t = EG.state.config.trial, to = EG.today(), from = EG.addDays(to, -27) < t.start_date ? t.start_date : EG.addDays(to, -27);
    const x = await EG.api.get(`/api/explore?from=${from}&to=${to}`);
    const flags = [];
    for (const mid of ["hd", "ew", "adfi", "bw", "cracked"]) {
      for (const o of outliers(x, mid, "all").slice(0, 6)) {
        const m = M[mid];
        flags.push({ key: `${mid}|${o.kind}|${o.kind === "pen" ? o.what.replace("Pen ", "") : o.trt}|treatment`, metric: mid, label: m[1], unit: m[2], dp: m[3],
          scope: o.kind, pen: o.kind === "pen" ? Number(o.what.replace("Pen ", "")) : null, trt: o.trt, why: o.kind === "pen" ? "treatment" : "others",
          period: "last 4 weeks", from, to, value: o.v, ref: o.ref, diff_pct: o.ref ? (o.v - o.ref) / Math.abs(o.ref) * 100 : null, expire_days: 7, level: "warning",
          text: `${o.what}: ${m[1].toLowerCase()} ${fmt(o.v, m[3])} ${m[2]}` });
      }
    }
    const marks = demoMarks();
    return { flags: flags.filter((f) => !marks[f.key]), checked: flags.filter((f) => marks[f.key]).map((f) => ({ ...f, checked: marks[f.key] })) };
  }

  EG.loadChecks = async (box) => {
    if (!box) return;
    box.innerHTML = `<div class="card"><h2>Data checks</h2><p class="dim">Looking for odd values…</p></div>`;
    let r;
    try {
      r = EG.isDemo() ? await demoChecks() : await EG.api.get("/api/checks");
      if (!r.flags) throw new Error("This farm server doesn't do data checks yet - restart it with the new version.");
      await EG.local.setCache("checks", r);
    } catch (e) {
      r = await EG.local.getCache("checks");
      if (!r) { box.innerHTML = `<div class="card"><h2>Data checks</h2><p class="muted">${esc(e.message)}</p></div>`; return; }
    }
    const can = EG.state.person && !EG.state.person.open;
    const metrics = [...new Set(r.flags.map((f) => f.label))];
    const sel = sessionStorage.getItem("eg_checks_m") || "";
    const shown = r.flags.filter((f) => !sel || f.label === sel);
    const num = (f, v) => (v === null || v === undefined ? "–" : fmt(v, f.dp));
    const row = (f, i, done) => `<tr class="${f.level === "alarm" ? "chk-alarm" : ""}">
        <td><strong>${f.scope === "pen" ? "Pen " + f.pen : esc(f.trt)}</strong></td><td>${f.scope === "pen" ? esc(f.trt || "") : "all pens"}</td>
        <td>${esc(f.label)}</td><td class="small">${esc(f.period)}</td>
        <td class="num"><strong>${num(f, f.value)}</strong> <span class="dim small">${esc(f.unit)}</span></td>
        <td class="num">${f.why === "previous" ? "was " : ""}${num(f, f.ref)}</td>
        <td class="num ${f.diff_pct > 0 ? "high" : f.diff_pct < 0 ? "low" : ""}">${f.diff_pct === null || f.diff_pct === undefined ? "" : (f.diff_pct > 0 ? "+" : "") + fmt(f.diff_pct, 0) + " %"}</td>
        <td class="small">${esc(WHY[f.why] || f.why)}</td>
        <td class="chk-act">${f.scope === "pen" && TAB_OF[f.metric] ? `<button class="btn small" data-open="${i}" data-set="${done ? "c" : "f"}">Open pen</button>` : ""}
          ${can ? (done ? `<button class="btn small ghost" data-undo="${i}">Undo</button>` : `<button class="btn small" data-ok="${i}" title="Checked against the raw records - it's right">Checked ✓</button>`) : ""}</td></tr>`;
    const head = `<thead><tr><th>Pen</th><th>TRT</th><th>Figure</th><th>Period</th><th class="num">Value</th><th class="num">Usual</th><th class="num">Diff</th><th>Why</th><th></th></tr></thead>`;
    box.innerHTML = `<div class="card checks-card"><h2>Data checks <span class="badge ${r.flags.length ? "warning" : ""}">${r.flags.length}</span></h2>
      <p class="muted small">Every figure, every pen: values far from the other pens of the same treatment, far from the pen's own last week or weighing,
        far from Gert's model, or impossible (more eggs than hens, a pen with no count). Daily figures are checked over the last 7 days, feed and FCR over 4 weeks,
        body weight per weighing. Laying rate, egg mass and FCR wait until a treatment is in lay (50 %). <strong>Open pen</strong> shows the raw entries; if they're right,
        tap <strong>Checked ✓</strong> and it stays off this list${can ? "" : " (log in to mark checks)"}.</p>
      ${metrics.length > 1 ? `<div class="seg chk-filter"><button class="btn small ${!sel ? "primary" : ""}" data-m="">All (${r.flags.length})</button>${metrics.map((m) =>
        `<button class="btn small ${sel === m ? "primary" : ""}" data-m="${esc(m)}">${esc(m)} (${r.flags.filter((f) => f.label === m).length})</button>`).join("")}</div>` : ""}
      ${shown.length ? `<div class="table-wrap" style="max-height:60vh"><table class="chk-table">${head}<tbody>${shown.map((f) => row(f, r.flags.indexOf(f), false)).join("")}</tbody></table></div>`
        : `<p class="ok-text">Nothing looks odd${sel ? " for " + esc(sel.toLowerCase()) : ""}. 👍</p>`}
      ${r.checked.length ? `<details style="margin-top:.8rem"><summary class="small" style="cursor:pointer">Already checked (${r.checked.length})</summary>
        <div class="table-wrap"><table class="chk-table">${head}<tbody>${r.checked.map((f, i) => row(f, i, true).replace("</td></tr>",
          `<div class="dim small">by ${esc(f.checked.by)}, ${EG.dateTime ? EG.dateTime(f.checked.at) : ""}</div></td></tr>`)).join("")}</tbody></table></div></details>` : ""}</div>`;
    $$("[data-m]", box).forEach((b) => b.onclick = () => { sessionStorage.setItem("eg_checks_m", b.dataset.m); EG.loadChecks(box); });
    const mark = async (f, undo) => {
      try {
        if (EG.isDemo()) {
          const m = demoMarks();
          if (undo) delete m[f.key]; else m[f.key] = { by: EG.state.person.name, at: Math.floor(Date.now() / 1000) };
          sessionStorage.setItem("eg_demo_checks", JSON.stringify(m));
        } else await EG.api.post("/api/checks/ok", { key: f.key, days: f.expire_days || 7, undo });
        EG.flash(undo ? "Back on the list" : "Marked as checked"); EG.loadChecks(box);
      } catch (e) { EG.flash(e.message, "bad"); }
    };
    $$("[data-ok]", box).forEach((b) => b.onclick = () => mark(r.flags[Number(b.dataset.ok)], false));
    $$("[data-undo]", box).forEach((b) => b.onclick = () => mark(r.checked[Number(b.dataset.undo)], true));
    $$("[data-open]", box).forEach((b) => b.onclick = () => {
      const f = (b.dataset.set === "c" ? r.checked : r.flags)[Number(b.dataset.open)];
      const back = f.metric === "bw" ? 0 : 6;
      sessionStorage.setItem("eg_data", JSON.stringify({ kind: TAB_OF[f.metric], from: EG.addDays(f.from || f.to, -back), to: f.to, pen: String(f.pen) }));
      location.hash = "#/data";
    });
  };

  /** Everything in Gert's version file, on screen: BW Graph, FI Graph (per protein level),
   *  the two Data Check charts (per pen), the Data Check table, then BW / FI stats. */
  EG.gertHtml = (a) => {
    const dc = a.data_check || [];
    if (!dc.length) return `<div class="card"><h2>Gert's version</h2><p class="muted">No feed checks or body weights in this period yet.</p></div>`;
    const mean = (v) => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : null);
    const byTrt = (key, rows = dc) => {
      const g = {};
      rows.forEach((r) => { if (r[key] !== null && r[key] !== undefined) (g[r.trt] = g[r.trt] || []).push(r[key]); });
      return Object.fromEntries(Object.entries(g).map(([t, v]) => [t, mean(v)]));
    };
    const trtNum = (t) => parseInt(String(t).replace(/\D/g, ""), 10) || 0;
    const allTrts = [...new Set(dc.map((r) => r.trt))].sort((x, y) => trtNum(x) - trtNum(y));
    const colOf = (t) => EG.palette(Math.max(0, allTrts.indexOf(t)));
    const bar = (labels, values, unit, colors) => EG.barChart(labels, values, { unit, colors, height: 300, allLabels: true, zero: false });
    const pivot = (obj, keys, dp, unit, grand) => `<div class="table-wrap"><table><thead><tr><th>TRT</th><th class="num">Average (${esc(unit)})</th></tr></thead><tbody>
      ${keys.map((t) => `<tr><td>${esc(t)}</td><td class="num">${fmt(obj[t], dp)}</td></tr>`).join("")}
      <tr><td><strong>Grand total</strong></td><td class="num"><strong>${fmt(grand, dp)}</strong></td></tr></tbody></table></div>`;

    // BW Graph - Gert's pivot sorts the treatments as text (TRT1, TRT10, TRT11 ... TRT2)
    const bw = byTrt("bw_hen"), bwKeys = Object.keys(bw).sort();
    const bwAll = mean(dc.map((r) => r.bw_hen).filter((v) => v !== null && v !== undefined));
    const bwCard = bwKeys.length ? `<div class="card"><h3>BW Graph <span class="dim">average body weight per hen by treatment, g</span></h3>
      ${bar(bwKeys, bwKeys.map((t) => bw[t]), "g", bwKeys.map(colOf))}
      <details><summary class="small" style="cursor:pointer">Table</summary>${pivot(bw, bwKeys, 1, "g/hen", bwAll)}</details></div>`
      : `<div class="card"><h3>BW Graph</h3><p class="muted">No body weights in this period.</p></div>`;

    // FI Graph - one chart per protein level, highest protein first
    const prot = a.protein || {};
    const groups = {};
    dc.forEach((r) => { if (r.fi !== null && r.fi !== undefined) { const k = prot[r.trt] ?? ""; (groups[k] = groups[k] || new Set()).add(r.trt); } });
    const gkeys = Object.keys(groups).sort((x, y) => (Number(y) || 0) - (Number(x) || 0));
    const fiCards = gkeys.length ? gkeys.map((k) => {
      const trts = [...groups[k]].sort((x, y) => trtNum(x) - trtNum(y));
      const rows = dc.filter((r) => groups[k].has(r.trt));
      const fi = byTrt("fi", rows);
      const all = mean(rows.map((r) => r.fi).filter((v) => v !== null && v !== undefined));
      return `<div class="card"><h3>FI Graph <span class="dim">feed intake per hen per day, g${k !== "" ? ` · ${esc(k)} % protein` : ""}</span></h3>
        ${bar(trts, trts.map((t) => fi[t]), "g/hen/day", trts.map(colOf))}
        <details><summary class="small" style="cursor:pointer">Table</summary>${pivot(fi, trts, 2, "g/hen/day", all)}</details></div>`;
    }).join("") : `<div class="card"><h3>FI Graph</h3><p class="muted">No closed feed checks in this period.</p></div>`;

    // Data Check - Gert's two charts: one bar per pen, labelled "P<pen> <trt>"; pens his model flags are red
    const RED = "#e5484d";
    const flagBw = new Set(((a.bw || {}).flagged || []).map((f) => f.pen)), flagFi = new Set(((a.fi || {}).flagged || []).map((f) => f.pen));
    const fiPens = dc.filter((r) => r.fi !== null && r.fi !== undefined);
    const bwPens = dc.filter((r) => r.bw_hen !== null && r.bw_hen !== undefined);
    const lab = (r) => `P${r.pen} ${r.trt}`;
    const dcCharts = `<div class="grid charts">
      <div class="card"><h3>Ave FI TRT/h/d <span class="dim">Data Check · every pen${flagFi.size ? ` · <span style="color:${RED}">red = check this pen</span>` : ""}</span></h3>${fiPens.length ? bar(fiPens.map(lab), fiPens.map((r) => r.fi), "g/hen/day", fiPens.map((r) => (flagFi.has(r.pen) ? RED : colOf(r.trt)))) : `<p class="muted">No feed checks.</p>`}</div>
      <div class="card"><h3>Hen BW Ave/TRT <span class="dim">Data Check · every pen${flagBw.size ? ` · <span style="color:${RED}">red = check this pen</span>` : ""}</span></h3>${bwPens.length ? bar(bwPens.map(lab), bwPens.map((r) => r.bw_hen), "g", bwPens.map((r) => (flagBw.has(r.pen) ? RED : colOf(r.trt)))) : `<p class="muted">No body weights.</p>`}</div></div>`;
    const anyFlag = flagBw.size || flagFi.size;
    const why = (r) => [flagFi.has(r.pen) && "feed intake", flagBw.has(r.pen) && "body weight"].filter(Boolean).join(", ");
    const dcTable = `<details class="card" ${anyFlag ? "open" : ""}><summary style="cursor:pointer;font-weight:600">Data Check - table (${dc.length} pens${anyFlag ? `, <span style="color:${RED}">${new Set([...flagBw, ...flagFi]).size} to check</span>` : ""})</summary>
      <div class="table-wrap" style="max-height:60vh"><table><thead><tr><th>Pen</th><th>TRT</th><th class="num">Block</th><th class="num">Fed g</th><th class="num">Left g</th><th class="num">Days</th><th class="num">FI g/h/d</th><th class="num">BW g/hen</th><th>Check</th></tr></thead><tbody>
      ${[...dc].sort((x, y) => (why(y) ? 1 : 0) - (why(x) ? 1 : 0)).map((r) => `<tr class="${why(r) ? "chk-row" : ""}"><td><strong>${r.pen}</strong></td><td>${esc(r.trt)}</td><td class="num">${r.block ?? ""}</td><td class="num">${fmt(r.fed_g, 0)}</td><td class="num">${fmt(r.left_g, 0)}</td>
        <td class="num">${r.feed_days ?? ""}</td><td class="num ${flagFi.has(r.pen) ? "high" : ""}">${fmt(r.fi, 2)}</td><td class="num ${flagBw.has(r.pen) ? "high" : ""}">${fmt(r.bw_hen, 1)}</td>
        <td class="small">${why(r) ? `<strong style="color:${RED}">${esc(why(r))}</strong>` : ""}</td></tr>`).join("")}</tbody></table></div></details>`;

    return `<h2 style="margin-top:1.6rem">Gert's version</h2>
      <p class="muted small">The graphs and analyses from Gert's file, worked out from the data in the app${a.from ? ` (${esc(a.from)} to ${esc(a.to)})` : ""}.
        One value per pen: the last closed feed check and the last weighing in the period.</p>
      <div class="grid charts">${bwCard}${fiCards}</div>${dcCharts}${dcTable}${EG.statsHtml(a)}`;
  };

  /** Gert's BW and FI statistics as cards (also used by the demo) */
  EG.statsHtml = (a) => {
    const one = (res, notes, title, unit, dp) => !res ? `<div class="card"><h3>${esc(title)}</h3>${notes.map((n) => `<p class="muted">${esc(n)}</p>`).join("")}</div>` : `
      <div class="card"><h3>${esc(title)} <span class="dim">${esc(unit)}</span></h3>
        <div class="grid two" style="gap:1rem"><div>${EG.hbarChart(res.table.map((r, i) => ({ label: r.trt, value: r.mean, color: EG.palette(i) })))}</div>
        <div class="table-wrap"><table><thead><tr><th>TRT</th><th class="num">Mean</th><th>Tukey</th><th class="num">Min</th><th class="num">Max</th><th class="num">CV %</th><th class="num">Pens</th></tr></thead><tbody>
          ${res.table.map((r) => `<tr><td>${esc(r.trt)}</td><td class="num">${fmt(r.mean, dp)}</td><td><strong>${esc(r.letters)}</strong></td><td class="num">${fmt(r.min, dp)}</td><td class="num">${fmt(r.max, dp)}</td><td class="num">${fmt(r.cv, 2)}</td><td class="num">${r.n}</td></tr>`).join("")}
          <tr><td>SEM</td><td class="num">${fmt(res.sem, 2)}</td><td colspan="5"></td></tr>
          <tr><td>P (TRT)</td><td class="num ${res.p_trt < 0.05 ? "high" : ""}">${esc(res.p_trt_text)}</td><td colspan="5"></td></tr>
          <tr><td>P (Block)</td><td class="num">${esc(res.p_block_text)}</td><td colspan="5"></td></tr>
          <tr><td>CV (%, model)</td><td class="num">${fmt(res.cv_model, 2)}</td><td colspan="5"></td></tr></tbody></table></div></div>
        ${(res.flagged || []).length ? `<h3 style="margin-top:1rem;color:#e5484d">Pens to check <span class="dim">far from what the model expects for their treatment and block</span></h3>
          <div class="table-wrap"><table><thead><tr><th>Pen</th><th>TRT</th><th class="num">Value</th><th class="num">Expected</th><th class="num">Difference</th><th class="num">Size (×root MSE)</th></tr></thead><tbody>
          ${res.flagged.map((f) => `<tr class="chk-row"><td><strong>Pen ${f.pen}</strong></td><td>${esc(f.trt)}</td><td class="num"><strong>${fmt(f.value, dp)}</strong></td>
            <td class="num">${fmt(f.value - f.residual, dp)}</td><td class="num ${f.residual > 0 ? "high" : "low"}">${f.residual > 0 ? "+" : ""}${fmt(f.residual, dp)}</td><td class="num">${fmt(Math.abs(f.z), 1)}</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="ok-text small" style="margin-top:.6rem">No pen stands out from the model.</p>`}
        ${notes.map((n) => `<p class="muted">${esc(n)}</p>`).join("")}</div>`;
    return `<h2 style="margin-top:1.4rem">Gert's statistics</h2>
      <p class="muted small">Randomised block model (value = TRT + Block), one value per pen from the last feed check and the last weighing in the period.
        Letters are Tukey (a = highest); treatments sharing a letter don't differ (P &lt; 0.05).${(a.bw_crates || []).length ? ` Body weights from a file have the crate taken off (${a.bw_crates.map((c) => fmt(c.g, 0) + " g from " + c.from).join(", ")}).` : ""}</p>
      <div class="grid charts">${one(a.bw, a.bw_notes, "Body weight", "g/hen", 1)}${one(a.fi, a.fi_notes, "Feed intake", "g/hen/day", 2)}</div>`;
  };
})();

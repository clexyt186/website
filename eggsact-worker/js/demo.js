/* DEMO mode: "Try the demo" on the first screen.
 *
 * A made-up trial (DEMO-0001, 168 pens, 14 treatments, 8 weeks) built by server/make_demo.py, which runs the
 * REAL server code on it and saves the answers in demo/. Here those files stand in for the farm server, so
 * every screen, graph, statistic and Excel export is exactly what the real thing gives - and the demo works
 * without the farm server (e.g. on the website). Nothing typed in the demo leaves this device. */
(function () {
  "use strict";
  const EG = window.EG;
  const cache = {};
  const file = async (name) => {
    if (!cache[name]) cache[name] = fetch("demo/" + name, { cache: "no-cache" }).then((r) => {
      if (!r.ok) throw new EG.ApiError("The demo files are missing on this copy of the app.", r.status);
      return r.json();
    });
    return cache[name];
  };
  EG.isDemo = () => sessionStorage.getItem("eg_demo") === "1";

  // ---------------------------------------------------------------- the stand-in server
  const days = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000) + 1;
  const ok = (extra) => ({ ok: true, demo: true, ...(extra || {}) });
  let noteShown = 0;
  const demoNotes = [];   // notes typed in the demo: shown for this visit only, never sent
  const savedNote = () => { if (Date.now() - noteShown > 8000) { noteShown = Date.now(); EG.flash("Demo - this isn't saved anywhere.", "warn"); } };

  async function exploreFor(from, to) {
    const x = await file("explore.json");
    if (from <= x.from && to >= x.to) return x;
    const i0 = Math.max(0, x.days.indexOf(from) >= 0 ? x.days.indexOf(from) : x.days.findIndex((d) => d >= from));
    let i1 = x.days.indexOf(to); if (i1 < 0) { i1 = x.days.length - 1; while (i1 > 0 && x.days[i1] > to) i1--; }
    if (i0 < 0 || i1 < i0) return { ...x, days: [], weeks: [], rows: [] };
    const deadBefore = { ...x.dead_before };
    for (const [pen, i, r] of x.rows) if (i < i0 && r.d) deadBefore[pen] = (deadBefore[pen] || 0) + r.d;
    return { ...x, from: x.days[i0], to: x.days[i1], days: x.days.slice(i0, i1 + 1), weeks: x.weeks.slice(i0, i1 + 1),
      dead_before: deadBefore, rows: x.rows.filter(([, i]) => i >= i0 && i <= i1).map(([p, i, r]) => [p, i - i0, r]) };
  }

  async function route(method, path, opts) {
    const url = new URL(path, "https://demo.local");
    const p = url.pathname, a = (k) => url.searchParams.get(k);
    const misc = await file("misc.json");
    if (method === "GET") {
      if (p === "/api/me") return { person: EG.state.person, config: EG.state.config };
      if (p === "/api/bootstrap") return { device: EG.state.device, people: misc.people, needs_first_admin: false, config: EG.state.config };
      if (p === "/api/summary") {
        const n = days(a("from") || EG.state.config.trial.start_date, a("to") || misc.today);
        return file(n <= 10 ? "summary-7.json" : n <= 35 ? "summary-28.json" : "summary-all.json");
      }
      if (p === "/api/explore") return exploreFor(a("from") || EG.state.config.trial.start_date, a("to") || misc.today);
      if (p === "/api/analysis") return file("analysis.json");
      if (p === "/api/records") {
        const all = await file("records.json"), kind = a("kind"), f = a("from") || misc.today, t = a("to") || misc.today, pen = a("pen");
        return { records: all.filter((r) => (!kind || r.kind === kind) && r.date >= f && r.date <= t && (!pen || r.pen === Number(pen))), only_mine: false };
      }
      if (p === "/api/eggquality/months") return { months: (await file("eggquality.json")).months };
      if (p === "/api/eggquality/egg") {
        const q = await file("eggquality.json");
        return { rows: q.rows.filter((r) => r.month === a("month") && (!a("pen") || r.pen === Number(a("pen"))) && (!a("sample") || r.sample === a("sample"))) };
      }
      if (p === "/api/export") {
        const ex = await file("exports.json"), fm = a("format") || "app";
        const key = fm === "eggquality" ? `eggquality-${a("month")}` : fm;
        if (!ex[key]) throw new EG.ApiError(fm === "eggquality" ? "The demo has egg quality for October and November 2026 only." : "Unknown export.", 400);
        const r = await fetch(`demo/exports/${key.startsWith("eggquality") ? key : fm}.xlsx`);
        return { blob: await r.blob(), filename: "DEMO_" + ex[key] };
      }
      if (p === "/api/notes") return { rows: [...demoNotes, ...(misc.notes || [])].filter((n) => !a("pen") || String(n.pen || "") === a("pen")) };
      if (p === "/api/tasks") return { rows: misc.tasks.filter((t) => t.date >= (a("from") || misc.today) && t.date <= (a("to") || misc.today)) };
      if (p === "/api/notifications") {
        // the demo admin's own day, like a worker sees it at the top of Notifications
        const mine = [0, 1].map((i) => { const d = EG.addDays(misc.today, i);
          return { date: d, when: i ? "Tomorrow" : "Today", shifts: misc.roster.filter((r) => r.date === d).slice(0, 1).map((r) => ({ start: r.start, end: r.end, note: r.note })),
            tasks: misc.tasks.filter((t) => t.date === d).map((t) => ({ time: t.time, title: t.title, done_by: t.done_by })) }; })
          .filter((m) => m.shifts.length || m.tasks.length);
        return { rows: misc.notifications, unread: misc.notifications.filter((n) => !n.seen).length, mine, push: false };
      }
      if (p === "/api/my/schedule") {
        const f = a("from") || misc.today, t2 = a("to") || EG.addDays(misc.today, 30);
        return { shifts: misc.roster.filter((r) => r.date >= f && r.date <= t2), tasks: misc.tasks.filter((x) => x.date >= f && x.date <= t2), name: "Demo admin", everyone: true };
      }
      if (p === "/api/my/schedule.xlsx") throw new EG.ApiError("The demo doesn't make this file. On the farm server everyone can download their own schedule.", 400);
      if (p === "/api/roster") return { rows: misc.roster.filter((r) => r.date >= (a("from") || misc.today) && r.date <= (a("to") || misc.today)) };
      if (p === "/api/attendance") return { rows: misc.attendance.filter((r) => r.date >= (a("from") || misc.today) && r.date <= (a("to") || misc.today)) };
      if (p === "/api/attendance/board") return { signed_in: misc.attendance.filter((r) => r.date === misc.today && !r.sign_out).map((r) => ({ id: r.person_id, name: r.name, sign_in: r.sign_in })) };
      if (p.startsWith("/api/attendance/photo/")) throw new EG.ApiError("The demo has no photos.", 404);
      if (p === "/api/admin/people") return { rows: misc.admin_people, default_perms: misc.default_perms };
      if (p === "/api/admin/devices") return { rows: misc.devices };
      if (p === "/api/admin/status") {
        return { site: { ok: true, company: "Demo farm", site_name: "Demo server", site_id: "demo", cert_expires: Date.now() / 1000 + 86400 * 300, last_checkin: Date.now() / 1000 },
          backup_folder: "C:\\Users\\farm\\OneDrive\\Farm", records: { eggs: 9408, feed: 1512, bodyweight: 1344, eggquality: 2900, water: 56, scales: 56 },
          db_mb: 6.4, people: misc.people.length, log: [{ at: Date.now() / 1000 - 600, who: "Thabo", what: "sync", detail: '{"saved": 168}' }], public_url: "" };
      }
      return { rows: [] };
    }
    // POST
    if (p === "/api/notes") {
      const list = opts.json.notes || [opts.json];
      list.forEach((n) => demoNotes.unshift({ ...n, id: 0, person: EG.state.person.name, person_id: 1 }));
      return { results: list.map((n) => ({ uid: n.uid, result: "new" })) };
    }
    if (p === "/api/sync") return { results: (opts.json.records || []).map((r) => ({ uid: r.uid, result: "new" })), saved: 0 };
    if (p === "/api/login" || p === "/api/first-admin") return { token: "demo", expires: 0, person: EG.state.person };
    if (p === "/api/logout") return ok();
    if (p === "/api/import") return { file: opts.headers?.["X-Filename"] || "file.xlsx", by_tab: {}, totals: {}, warnings: ["The demo doesn't import files. On the farm server this file's entries would be added to the app's layout (records pile up; nothing typed in the app is overwritten)."] };
    if (p === "/api/attendance/punch") {
      const person = misc.people.find((x) => x.id === opts.json.person_id) || { name: "Someone" };
      return { ok: true, action: "in", name: person.name, at: Math.floor(Date.now() / 1000), hours: null };
    }
    if (p === "/api/pens/birds") { savedNote(); return ok({ pens: EG.state.config.pens }); }
    if (["/api/admin/trial", "/api/admin/pens"].includes(p)) { savedNote(); return ok({ config: EG.state.config }); }
    if (p === "/api/admin/tabs" || p === "/api/admin/tabs/reset") { savedNote(); return ok({ tabs: EG.state.config.tabs }); }
    savedNote();
    return ok({ id: 0, ids: [] });
  }

  // ---------------------------------------------------------------- start / stop
  EG.demo = {
    /** from a button: switch on and reload, so the demo starts clean with its own storage */
    enter() {
      sessionStorage.setItem("eg_demo", "1");
      location.hash = "#/home";
      location.reload();
    },
    /** at start-up when the demo is on (called by app.js instead of talking to a server) */
    async start() {
      const [config, misc] = await Promise.all([file("config.json"), file("misc.json")]);
      const realToday = EG.today;
      EG.realToday = realToday;
      EG.today = () => misc.today;     // the demo trial's "today" is its last day of data
      EG.state.config = config;
      EG.state.people = misc.people;
      EG.state.company = "Demo farm";
      EG.state.device = { did: "demo-tablet", name: "Farm tablet (demo)", role: "tablet", admin: true, perms: ["*"] };
      EG.state.person = { id: 1, name: "Demo admin", is_admin: true, perms: ["*"] };
      EG.state.idleMinutes = 600;
      EG.api.server = "demo";
      EG.api.session = "demo";
      EG.api.setSession = function (tk) { this.session = tk || ""; };   // never touches the real saved login
      EG.api.request = (method, path, opts = {}) => route(method, path, opts);
      EG.api.clv = { state: { deviceId: "demo-tablet" }, status: () => "approved", masterUrl: "(demo)", daysLeft: () => 300,
        pass: () => ({ name: "Farm tablet (demo)", role: "tablet", cname: "Demo farm", exp: Date.now() / 1000 + 86400 * 300, lic: "demo" }),
        refresh: async () => {}, reset: async () => EG.demo.stop(), signHeaders: async () => ({}) };
      // the demo's entries stay in a separate store on this device, never mixed with real ones
      EG.demoOutbox = true;
      document.body.classList.add("demo");
      const chip = document.getElementById("demo-chip");
      if (chip) chip.classList.remove("hidden");
      EG.renderTop(); EG.renderNav(); EG.updateSyncChip();
      if (!location.hash || /login|home/.test(location.hash)) location.hash = "#/home";
      EG.route();
    },
    stop() {
      sessionStorage.removeItem("eg_demo");
      location.hash = "";
      location.reload();
    },
  };
})();

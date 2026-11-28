/* EGGSACT app: start-up, joining with CLEVITA, login, navigation, background sync. */
(function () {
  "use strict";
  const EG = window.EG;
  const { $, $$, esc } = EG;
  EG.state = { config: null, person: null, people: [], device: null, company: "" };

  // Used only until the farm server answers once. The server's copy always wins.
  const FALLBACK_MANIFEST = {
    app_id: "eggsact", name: "EGGSACT", version: "3.0.0", publisher: "CLEVITA", app_url: "https://clexyt.netlify.app/eggsact-worker/",
    roles: { admin: { label: "Admin device", admin: true, permissions: ["*"] },
      tablet: { label: "Farm tablet (sign-in + capture)", permissions: ["attendance", "capture", "import"] },
      worker: { label: "Worker phone", permissions: ["capture"] } },
    default_role: "worker",
  };

  const ICONS = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    egg: '<path d="M12 3c-4 0-7 6-7 10.5C5 18 8 21 12 21s7-3 7-7.5C19 9 16 3 12 3z"/>',
    feed: '<path d="M4 10h16l-2 10H6zM8 10V6a4 4 0 0 1 8 0v4"/>',
    cross: '<path d="M12 3v18M5 9h14"/>',
    scale: '<path d="M12 3v3M5 21h14M7 6h10l3 7H4z"/>',
    quality: '<circle cx="12" cy="12" r="8"/><path d="M8 12l3 3 5-6"/>',
    water: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    table: '<path d="M3 5h18v14H3zM3 10h18M9 5v14"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
    tasks: '<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
    device: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ICONS.table}</svg>`;

  // ------------------------------------------------------------ config cache
  EG.saveConfigCache = () => EG.local.setCache("bootstrap", { config: EG.state.config, people: EG.state.people, device: EG.state.device, company: EG.state.company });
  EG.refreshConfig = async () => {
    try {
      const r = await EG.api.get("/api/me");
      EG.state.config = r.config; EG.state.person = r.person;
      if (!EG.isDemo()) localStorage.setItem("eg_person", JSON.stringify(r.person));
      await EG.saveConfigCache(); EG.renderNav();
    } catch (e) { /* offline: keep the cached copy */ }
  };
  EG.refreshPeople = async () => {
    try { const b = await EG.api.get("/api/bootstrap"); EG.state.people = b.people; EG.state.config = b.config; await EG.saveConfigCache(); } catch (e) { /* offline */ }
  };

  /** On the farm tablet with nobody logged in: summary, today's tasks, sign in/out and the open tabs
   *  stay on screen. Anything else needs a name + PIN (so every entry says who captured it). */
  EG.openTablet = () => {
    const d = EG.state.device, c = EG.state.config;
    if (EG.isDemo() || EG.api.session || !d || d.mode !== "tablet" || !c) return null;
    const perms = (c.trial.tablet_open || []).filter((x) => !["export", "import", "data", "edit_birds"].includes(x));
    return { id: null, name: d.name || "Farm tablet", is_admin: false, perms, open: true };
  };

  // ------------------------------------------------------------ top bar + nav
  EG.renderTop = () => {
    $("#brand-house").textContent = EG.state.config ? `${EG.state.config.trial.house} · ${EG.state.config.trial.trial_id}` : "";
    const who = $("#who-chip");
    if (EG.state.person) { who.classList.remove("hidden"); who.innerHTML = EG.state.person.open ? "Farm tablet · nobody logged in" : `${esc(EG.state.person.name)}${EG.state.person.is_admin ? " · admin" : ""}`; }
    else who.classList.add("hidden");
  };
  const setNet = () => {
    const c = $("#net-chip"); const on = EG.online();
    c.className = "chip " + (on ? "ok" : "warn");
    c.innerHTML = `<span class="dot"></span><span class="lbl">${on ? "Online" : "Offline"}</span>`; c.title = on ? "Online" : "Offline";
  };

  EG.renderNav = () => {
    const nav = $("#nav"), p = EG.state.person;
    if (!p || !EG.state.config) { nav.classList.add("hidden"); $("#menu-btn").classList.add("hidden"); $("#shell").classList.add("no-nav"); return; }
    nav.classList.remove("hidden"); $("#menu-btn").classList.remove("hidden"); $("#shell").classList.remove("no-nav");
    const link = (href, ic, label, extra) => `<a href="${href}" data-href="${href}">${icon(ic)}<span>${esc(label)}</span>${extra || ""}</a>`;
    const devCan = (perm) => { const d = EG.state.device; return d && (d.perms.includes("*") || d.perms.includes(perm)); };
    let h = link("#/home", "home", "Home");
    h += `<div class="group">Capture</div>` + EG.visibleTabs().map((t) => link("#/capture/" + t.id, t.icon || "table", t.label)).join("");
    h += `<div class="group">Farm</div>`;
    if (EG.canDo("summary")) h += link("#/summary", "chart", "Summary") + link("#/graphs", "chart", "Graphs & checks");
    if (!p.open) h += link("#/data", "table", "Data");
    if (!p.open) h += link("#/my", "clock", "My schedule");
    if (EG.canDo("import")) h += link("#/import", "upload", "Import Excel");
    if (EG.canDo("export")) h += link("#/export", "download", "Export");
    if (EG.canDo("tasks") || p.is_admin) h += link("#/tasks", "tasks", "Tasks");
    if (EG.canDo("notes") || p.is_admin) h += link("#/notes", "table", "Notes");
    if (EG.canDo("notifications") || p.is_admin) h += link("#/notifications", "bell", "Notifications", `<span class="badge hidden" id="nav-unread"></span>`);
    if (devCan("attendance")) h += link("#/attendance", "clock", "Sign in / out");
    if (p.is_admin) {
      h += `<div class="group">Admin</div>` + link("#/admin", "shield", "Admin home");
      h += EG.adminSections.map(([id, t]) => link("#/admin/" + id, { people: "shield", roster: "clock", tasks: "tasks", hours: "clock", fields: "table", trial: "egg", devices: "device", server: "shield", notice: "bell" }[id], t)).join("");
    }
    h += `<div class="group">This device</div>` + link("#/device", "device", "Device & CLEVITA") +
      (p.open ? link("#/login", "shield", "Log in (name + PIN)") : link("#/logout", "out", "Log out"));
    nav.innerHTML = h;
    markNav();
    EG.updateNavBadges();
  };
  function markNav() {
    const cur = location.hash || "#/home";
    $$("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.href === cur));
  }
  EG.updateNavBadges = async () => {
    const b = $("#nav-unread"); if (!b || (!EG.api.session && !(EG.state.person && EG.state.person.open))) return;
    try { const r = await EG.api.get("/api/notifications"); b.textContent = r.unread; b.classList.toggle("hidden", !r.unread); } catch (e) { /* offline */ }
  };

  // ------------------------------------------------------------ router
  EG.route = async () => {
    const main = $("#main");
    $("#nav").classList.remove("open");
    const hash = location.hash.replace(/^#\/?/, "") || "home";
    const [page, arg] = hash.split("/");
    const st = EG.api.clv ? EG.api.clv.status() : "new";
    if (st !== "approved") return joinScreen(main);
    if (!EG.state.config) return main.innerHTML = `<div class="center-box card"><h2>Can't reach the farm server</h2><p class="muted">This device is approved, but it needs to reach the farm server once to load the trial. Check the internet and try again.</p><button class="btn primary" onclick="location.reload()">Try again</button></div>`;
    if (page === "device") return deviceScreen(main);
    if (page === "attendance" && (!EG.state.person || EG.state.person.open)) return EG.views.attendance(main);
    if (!EG.state.person || EG.state.person.open) {
      const open = !EG.state.needsFirstAdmin && page !== "login" && EG.openTablet();
      if (!open) { EG.state.person = null; return EG.state.needsFirstAdmin ? firstAdminScreen(main) : loginScreen(main); }
      if (!EG.state.person) { EG.state.person = open; EG.renderTop(); EG.renderNav(); EG.updateSyncChip(); }
      if (["admin", "export", "import", "data", "notes", "my", "logout"].includes(page)) {
        main.innerHTML = `<div class="center-box card"><h2>Log in for this</h2><p class="muted">On the farm tablet this needs your name and PIN.</p>
          <a class="btn primary big" href="#/login">Log in</a></div>`;
        return;
      }
    }
    if (page === "logout") return EG.isDemo() ? EG.demo.stop() : logout();
    if (page === "login") { location.hash = "#/home"; return; }
    markNav();
    window.scrollTo(0, 0);
    try {
      if (page === "capture") await EG.views.capture(main, arg);
      else if (page === "admin") await EG.views.admin(main, arg);
      else if (EG.views[page]) await EG.views[page](main);
      else await EG.views.home(main);
    } catch (e) {
      main.innerHTML = `<div class="errbox">${esc(e.message)}</div>`;
    }
  };

  // ------------------------------------------------------------ joining (device approval by CLEVITA)
  async function joinScreen(main) {
    const clv = EG.api.clv;
    EG.renderNav();
    const st = clv ? clv.status() : "new";
    const pending = st === "pending";
    const blocked = ["blocked", "revoked", "rejected", "expired"].includes(st);
    main.innerHTML = `<div class="center-box"><img class="logo-big" src="icons/icon.svg" alt="">
      <div class="card"><h1 class="center">${pending ? "Waiting for approval" : blocked ? "This device can't get in" : "Join EGGSACT"}</h1>
      ${pending ? `<p class="muted center">CLEVITA has your request. As soon as it's approved this screen moves on by itself.</p>
          <button class="btn primary big" id="j-check">Check now</button>`
        : blocked ? `<div class="errbox">Status: <strong>${esc(st)}</strong>${clv.state.reason ? " - " + esc(clv.state.reason) : ""}. Contact CLEVITA.</div>
          <button class="btn primary big" id="j-check">Check again</button>`
        : `<p class="muted">Every phone, tablet and PC is approved once by CLEVITA. Enter the join code you were given (or scan its QR code).</p>
          <div class="field"><label>Join code</label><input type="text" id="j-code" value="${esc((clv && clv.pendingCode) || sessionStorage.getItem("eg_join_code") || "")}" placeholder="ABCDE-FGHJK" autocapitalize="characters" autocomplete="off"></div>
          <div class="field"><label>Your name, or what this device is</label><input type="text" id="j-name" placeholder="e.g. Farm tablet / Thabo's phone"></div>
          <button class="btn primary big" id="j-go">Join</button>`}
      <div id="j-msg"></div>
      <details style="margin-top:1.2rem"><summary class="muted" style="cursor:pointer">No internet to CLEVITA? Get approved by phone</summary>
        <p class="small muted" style="margin-top:.6rem">Make a code, send it to CLEVITA on WhatsApp, then paste the answer you get back.</p>
        <button class="btn" id="j-ch">Make offline code</button><textarea id="j-chout" rows="3" readonly class="hidden" style="margin-top:.6rem"></textarea>
        <div class="field" style="margin-top:.6rem"><label>Answer from CLEVITA</label><textarea id="j-ans" rows="3"></textarea></div><button class="btn" id="j-acc">Use answer</button></details>
      <p class="small dim" style="margin-top:1rem">Farm server: ${esc(EG.api.server || "not set")} · <a href="#" id="j-server">change</a></p></div>
      ${tryCard()}</div>`;
    bindTry();
    const msg = (html) => { $("#j-msg").innerHTML = html; };
    const check = async () => {
      try { await clv.refresh(); } catch (e) { msg(`<div class="errbox">${esc(e.message)}</div>`); }
      if (clv.status() === "approved") { await afterApproved(); EG.route(); } else if (clv.status() !== st) EG.route();
    };
    const c = $("#j-check"); if (c) c.onclick = check;
    const go = $("#j-go");
    if (go) go.onclick = async () => {
      const code = $("#j-code").value.trim(), name = $("#j-name").value.trim();
      if (!code) { msg(`<div class="errbox">Enter the join code.</div>`); return; }
      go.disabled = true;
      try { await clv.register({ code, userName: name }); await check(); EG.route(); }
      catch (e) { msg(`<div class="errbox">${esc(e.message)}</div>`); go.disabled = false; }
    };
    $("#j-ch").onclick = async () => {
      const t = await clv.makeChallenge({ name: ($("#j-name") || {}).value || "" });
      const o = $("#j-chout"); o.value = t; o.classList.remove("hidden"); o.select();
      try { await navigator.clipboard.writeText(t); EG.flash("Copied - send it to CLEVITA"); } catch (e) { /* copy by hand */ }
    };
    $("#j-acc").onclick = async () => {
      try { await clv.acceptOffline($("#j-ans").value); await afterApproved(); EG.route(); }
      catch (e) { msg(`<div class="errbox">${esc(e.message)}</div>`); }
    };
    $("#j-server").onclick = (e) => { e.preventDefault(); serverScreen(main); };
    if (pending) { clearInterval(EG._joinPoll); EG._joinPoll = setInterval(() => { if (clv.status() !== "pending" || !$("#j-check")) clearInterval(EG._joinPoll); else check(); }, 15000); }
  }

  // "Log in" or "Try": the demo is offered on every first screen
  const tryCard = () => `<div class="card try-card"><div><h2>Just looking?</h2>
      <p class="muted">Try EGGSACT with a made-up trial: capture screens, graphs, Gert's statistics and all three Excel exports. Nothing you type in the demo is sent anywhere.</p></div>
      <button class="btn big" id="try-demo">Try the demo</button></div>`;
  const bindTry = () => { const b = $("#try-demo"); if (b) b.onclick = () => EG.demo.enter(); };

  function serverScreen(main) {
    main.innerHTML = `<div class="center-box"><div class="card"><h1>Farm server address</h1>
      <p class="muted">The https address of the EGGSACT server, e.g. <code>https://your-farm.ngrok-free.dev</code>. If you opened this app from the server itself, leave it empty.</p>
      <div class="field"><input type="text" id="sv-url" value="${esc(localStorage.getItem("eg_server") || "")}" placeholder="https://…"></div>
      <div class="row"><button class="btn primary" id="sv-save">Save</button><button class="btn" onclick="location.hash='#/home';location.reload()">Cancel</button></div><div id="sv-msg"></div></div>
      ${tryCard()}</div>`;
    bindTry();
    $("#sv-save").onclick = async () => {
      const u = $("#sv-url").value.trim().replace(/\/+$/, "");
      try {
        const base = u || location.origin;
        const r = await fetch(base + "/api/hello", { headers: { "ngrok-skip-browser-warning": "true" } });
        const h = await r.json();
        if (h.app !== "eggsact") throw new Error("That address isn't an EGGSACT server.");
        if (u) localStorage.setItem("eg_server", u); else localStorage.removeItem("eg_server");
        if (EG.api.clv) await EG.api.clv.setMasterUrl(base + "/clv");
        location.hash = "#/home"; location.reload();
      } catch (e) { $("#sv-msg").innerHTML = `<div class="errbox">Couldn't reach it: ${esc(e.message)}</div>`; }
    };
  }

  async function afterApproved() {
    try {
      const b = await EG.api.get("/api/bootstrap");
      EG.state.config = b.config; EG.state.people = b.people; EG.state.device = b.device;
      EG.state.needsFirstAdmin = b.needs_first_admin; EG.state.idleMinutes = b.tablet_idle_minutes; EG.state.homePc = b.home_pc;
      await EG.saveConfigCache();
      return true;
    } catch (e) {
      if (e.status === 503) EG.state.serverProblem = e.message;
      const c = await EG.local.getCache("bootstrap");
      if (c) Object.assign(EG.state, { config: c.config, people: c.people, device: c.device, company: c.company });
      return false;
    }
  }

  // ------------------------------------------------------------ first admin + login
  function firstAdminScreen(main) {
    const d = EG.state.device;
    main.innerHTML = `<div class="center-box"><div class="card"><h1>Create the farm admin</h1>
      ${d && (d.admin || EG.state.homePc) ? `<p class="muted">Nobody has been set up on this server yet. Create the farm admin - that's you, the farm owner. Admin is only for you; everyone else gets the permissions you give them.</p>
        <div class="field"><label>Your name</label><input type="text" id="fa-name" autocomplete="off"></div>
        <div class="field"><label>Password (8+ characters)</label><input type="password" id="fa-pin" autocomplete="new-password"></div>
        <div class="field"><label>Type it again</label><input type="password" id="fa-pin2" autocomplete="new-password"></div>
        <button class="btn primary big" id="fa-go">Create admin</button><div id="fa-msg"></div>`
        : `<p class="muted">Nobody has been set up on this server yet. Create the farm admin on the server PC itself: open <strong>http://127.0.0.1:5090</strong> there.</p>`}</div></div>`;
    const go = $("#fa-go");
    if (go) go.onclick = async () => {
      if ($("#fa-pin").value !== $("#fa-pin2").value) { $("#fa-msg").innerHTML = `<div class="errbox">The passwords don't match.</div>`; return; }
      try { const r = await EG.api.post("/api/first-admin", { name: $("#fa-name").value, pin: $("#fa-pin").value }); EG.state.needsFirstAdmin = false; loggedIn(r); }
      catch (e) { $("#fa-msg").innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
    };
  }

  function loginScreen(main) {
    EG.renderNav(); EG.renderTop();
    const people = EG.state.people || [];
    const d = EG.state.device || { perms: [] };
    const kiosk = d.mode === "tablet" || d.perms.includes("attendance");
    main.innerHTML = `<div class="center-box" style="max-width:860px">
      ${EG.state.serverProblem ? `<div class="errbox">${esc(EG.state.serverProblem)}</div>` : ""}
      ${kiosk ? `<a class="btn primary big" href="#/attendance" style="margin-bottom:1rem">Sign in / Sign out for work</a>` : ""}
      <div class="card"><h1>Log in</h1><p class="muted">${d.mode === "tablet" ? "Farm tablet - tap your name." : "Tap your name."}</p>
      <div class="people">${people.map((p) => `<button class="person-btn" data-pid="${p.id}">${esc(p.name)}${p.is_admin ? "<small>admin</small>" : ""}</button>`).join("") || `<p class="dim">Nobody set up yet.</p>`}</div>
      <div id="l-pin" class="hidden" style="margin-top:1.2rem"><h2 id="l-who"></h2>
        <div class="field"><label for="l-pass">PIN or password</label><input type="password" id="l-pass" autocomplete="current-password" enterkeyhint="go"></div>
        <button class="btn primary big" id="l-go">Log in</button><div id="l-msg"></div></div></div>
      ${tryCard()}
      <p class="small dim center">${esc(EG.state.company || "")} · device: ${esc(d.name || "")} (${esc(d.role || "")})</p></div>`;
    bindTry();
    let pid = null;
    $$("[data-pid]").forEach((b) => b.onclick = () => {
      pid = Number(b.dataset.pid);
      $$("[data-pid]").forEach((x) => x.classList.toggle("on", x === b));
      $("#l-pin").classList.remove("hidden"); $("#l-who").textContent = people.find((p) => p.id === pid).name;
      $("#l-pass").value = ""; $("#l-msg").innerHTML = ""; $("#l-pass").focus();
    });
    const go = async () => {
      try { loggedIn(await EG.api.post("/api/login", { person_id: pid, pin: $("#l-pass").value })); }
      catch (e) { $("#l-msg").innerHTML = `<div class="errbox">${esc(e.message)}</div>`; $("#l-pass").value = ""; }
    };
    $("#l-go").onclick = go;
    $("#l-pass").onkeydown = (e) => { if (e.key === "Enter") go(); };
  }

  function loggedIn(r) {
    EG.api.setSession(r.token);
    EG.state.person = r.person;
    localStorage.setItem("eg_person", JSON.stringify(r.person));
    EG.renderTop(); EG.renderNav(); EG.updateSyncChip();
    EG.refreshConfig();
    EG.sync().catch(() => {});
    location.hash = "#/home"; EG.route();
  }

  async function logout() {
    if (await EG.pendingCount() && !(await EG.confirm("Some entries haven't synced yet. They stay safely on this device and go up at the next login. Log out?"))) { location.hash = "#/home"; return; }
    try { await EG.api.post("/api/logout"); } catch (e) { /* offline is fine */ }
    EG.onLoggedOut();
  }
  EG.onLoggedOut = () => {
    EG.api.setSession(""); EG.state.person = null; localStorage.removeItem("eg_person");
    EG.renderTop(); EG.renderNav(); EG.updateSyncChip();
    location.hash = EG.openTablet() ? "#/home" : "#/login"; EG.route();
  };

  // ------------------------------------------------------------ this device
  function deviceScreen(main) {
    const clv = EG.api.clv, p = clv.pass() || {};
    main.innerHTML = `<div class="page-head"><div><h1>This device</h1><p class="muted">Approved by CLEVITA. The device key never leaves this device.</p></div></div>
      <div class="card"><div class="table-wrap"><table><tbody>
        <tr><td>Status</td><td><strong>${esc(clv.status())}</strong></td></tr>
        <tr><td>Name</td><td>${esc(p.name || "")}</td></tr><tr><td>Role</td><td>${esc(p.role || "")}</td></tr>
        <tr><td>Company</td><td>${esc(p.cname || "")}</td></tr><tr><td>Pass valid until</td><td>${EG.dateTime(p.exp)} (${clv.daysLeft()} days)</td></tr>
        <tr><td>Licence</td><td>${esc(p.lic || "")}</td></tr><tr><td>Device ID</td><td class="small">${esc(clv.state.deviceId || "")}</td></tr>
        <tr><td>Farm server</td><td class="small">${esc(EG.api.server)}</td></tr><tr><td>CLEVITA master</td><td class="small">${esc(clv.masterUrl)}</td></tr></tbody></table></div>
      <div class="row" style="margin-top:1rem"><button class="btn primary" id="dv-refresh">Check with CLEVITA now</button><button class="btn" id="dv-server">Change farm server</button>
        <button class="btn danger" id="dv-reset">Forget this device</button></div></div>`;
    $("#dv-refresh").onclick = async () => { try { await clv.refresh(); EG.flash("Pass renewed"); deviceScreen(main); } catch (e) { EG.flash(e.message, "bad"); } };
    $("#dv-server").onclick = () => serverScreen(main);
    $("#dv-reset").onclick = async () => {
      if (!(await EG.confirm("Forget this device? It will need a new join code and CLEVITA approval. Unsynced entries stay on this device."))) return;
      await clv.reset(); EG.api.setSession(""); location.hash = "#/home"; location.reload();
    };
  }

  // ------------------------------------------------------------ start-up
  async function boot() {
    EG.applyTextSize();
    $("#text-up").onclick = () => EG.changeTextSize(1);
    $("#text-down").onclick = () => EG.changeTextSize(-1);
    $("#menu-btn").onclick = () => $("#nav").classList.toggle("open");
    setNet(); addEventListener("online", () => { setNet(); EG.sync().catch(() => {}); }); addEventListener("offline", setNet);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    const dchip = $("#demo-chip");
    if (dchip) dchip.onclick = () => EG.demo.stop();
    if (EG.isDemo()) {           // "Try the demo": no farm server, no login, nothing leaves the device
      addEventListener("hashchange", EG.route);
      return EG.demo.start();
    }

    const m = location.hash.match(/server=([^&]+)/);
    if (m) { localStorage.setItem("eg_server", decodeURIComponent(m[1]).replace(/\/+$/, "")); history.replaceState(null, "", location.pathname); }
    // QR code / link from the CLEVITA master: #clv-enroll=<base64url {"m":..,"c":"CODE","a":"eggsact"}>
    const en = location.hash.match(/clv-enroll=([A-Za-z0-9_-]+)/);
    if (en) {
      try {
        const j = JSON.parse(atob(en[1].replace(/-/g, "+").replace(/_/g, "/")));
        if (j.c) sessionStorage.setItem("eg_join_code", String(j.c));
      } catch (e) { /* bad link - they can still type the code */ }
      history.replaceState(null, "", location.pathname);
    }
    // a copy of the app hosted elsewhere (e.g. the website) sets window.EG_SERVER in config.js
    EG.api.server = localStorage.getItem("eg_server") || (window.EG_SERVER || "").replace(/\/+$/, "") || location.origin;

    let hello = JSON.parse(localStorage.getItem("eg_hello") || "null");
    try {
      const r = await fetch(EG.api.server + "/api/hello", { headers: { "ngrok-skip-browser-warning": "true" }, cache: "no-store" });
      const h = await r.json();
      if (h.app !== "eggsact") throw new Error("not eggsact");
      hello = h; localStorage.setItem("eg_hello", JSON.stringify(h));
      EG.state.serverProblem = h.licensed ? "" : h.reason;
    } catch (e) {
      if (!hello) {
        // a copy that knows its farm server (the website copy) goes on to the first screen, where the demo is
        if (!localStorage.getItem("eg_server") && !window.EG_SERVER && !location.hostname.match(/^(localhost|127\.)/)) return serverScreen($("#main"));
      }
    }
    EG.state.company = hello ? hello.company : "";
    const clv = new EG.ClevitaWrapper(hello ? hello.manifest : FALLBACK_MANIFEST);
    await clv.init();
    EG.api.clv = clv;
    if (clv.status() === "approved") {
      await afterApproved();
      const saved = localStorage.getItem("eg_person");
      if (EG.api.session && saved) {
        EG.state.person = JSON.parse(saved);
        EG.refreshConfig();
      }
    }
    EG.renderTop(); EG.renderNav(); EG.updateSyncChip();
    addEventListener("hashchange", EG.route);
    EG.route();

    // background jobs
    setInterval(() => { if (EG.online()) { EG.sync().catch(() => {}); if (!EG.api.session) EG.syncPunches().catch(() => {}); } }, 60000);
    // the open farm tablet: keep the summary and today's tasks fresh
    setInterval(() => { const p = EG.state.person; if (p && p.open && EG.online() && ["", "#/home", "#/summary"].includes(location.hash)) EG.route(); }, 10 * 60000);
    setInterval(() => { if (EG.online()) clv.refresh().catch(() => {}); }, 10 * 60000);
    setInterval(() => { if (EG.online() && EG.api.session) { EG.refreshConfig(); EG.updateNavBadges(); } }, 5 * 60000);
    // shared farm tablet: log the person out after a few idle minutes
    let lastAct = Date.now();
    ["pointerdown", "keydown"].forEach((ev) => addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true }));
    setInterval(() => {
      const d = EG.state.device;
      if (d && d.mode === "tablet" && EG.state.person && !EG.state.person.open && Date.now() - lastAct > (EG.state.idleMinutes || 5) * 60000) {
        EG.flash("Logged out after a few idle minutes (shared tablet).", "warn"); EG.onLoggedOut();
      }
    }, 30000);
  }

  // The CLEVITA client, pointed at the master THROUGH the farm server (one internet address).
  EG.ClevitaWrapper = function (manifest) {
    return new window.ClevitaClient({ manifest, masterUrl: EG.api.server + "/clv", dbName: "clevita-eggsact" });
  };

  boot().catch((e) => { $("#main").innerHTML = `<div class="center-box"><div class="errbox">Couldn't start: ${esc(e.message)}</div></div>`; });
})();

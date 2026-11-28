/* Notifications (with your own today / tomorrow on top), My schedule, phone pop-ups and "Add to Home Screen". */
(function () {
  "use strict";
  const EG = window.EG;
  const { $, $$, esc } = EG;

  // ================================================================ "Add to Home Screen"
  // Android / Chrome / Edge: the browser offers a real install button (beforeinstallprompt).
  // iPhone / iPad: Safari has no button - show how: Share, then "Add to Home Screen".
  // Opened inside WhatsApp / Facebook etc.: those can't install - say "open in Chrome / Safari".
  let deferred = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; EG.showInstall(); });
  addEventListener("appinstalled", () => { deferred = null; localStorage.setItem("eg_installed", "1"); EG.showInstall(); });

  const ua = navigator.userAgent || "";
  EG.installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  EG.isIOS = () => /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const inApp = () => /WhatsApp|FBAN|FBAV|Instagram|Line\/|; wv\)/.test(ua);
  const phoneLike = () => matchMedia("(pointer: coarse)").matches;

  EG.installHtml = () => {
    if (EG.installed() || EG.isDemo() || sessionStorage.getItem("eg_install_hide")) return "";
    let how = "";
    if (inApp()) how = `This page is open inside another app (like WhatsApp), which can't install apps. Tap <strong>⋮</strong> or <strong>…</strong> and choose <strong>Open in ${EG.isIOS() ? "Safari" : "Chrome"}</strong>, then add it to your home screen there.`;
    else if (EG.isIOS()) how = `In Safari tap <strong>Share</strong> <span aria-hidden="true">⬆</span> at the bottom, then <strong>Add to Home Screen</strong>. Open EGGSACT from the home screen from then on - that's also how pop-up notifications work on iPhone.`;
    else if (deferred) how = `Put EGGSACT on your home screen: it opens like a normal app, works offline and can show pop-up notifications.`;
    else if (phoneLike()) how = `In Chrome tap <strong>⋮</strong> (top right), then <strong>Add to Home screen</strong> or <strong>Install app</strong>.`;
    else return "";
    return `<div class="card install-bar" id="install-bar"><div><strong>Add EGGSACT to your home screen</strong><p class="muted small" style="margin:.2rem 0 0">${how}</p></div>
      ${deferred ? `<button class="btn primary" id="install-go">Install</button>` : ""}<button class="btn small" id="install-hide">Not now</button></div>`;
  };
  EG.showInstall = () => {
    const old = $("#install-bar"); if (old) old.remove();
    const h = EG.installHtml(); if (!h) return;
    const main = $("#main"); if (!main) return;
    main.insertAdjacentHTML("afterbegin", h);
    const go = $("#install-go");
    if (go) go.onclick = async () => { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; EG.showInstall(); };
    $("#install-hide").onclick = () => { sessionStorage.setItem("eg_install_hide", "1"); $("#install-bar").remove(); };
  };
  addEventListener("hashchange", () => setTimeout(EG.showInstall, 60));
  addEventListener("load", () => setTimeout(EG.showInstall, 1500));

  // ================================================================ phone pop-ups (Web Push)
  const b64ToBytes = (s) => {
    const pad = "=".repeat((4 - (s.length % 4)) % 4);
    const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  };
  EG.push = {
    supported: () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    state: async () => {
      if (!EG.push.supported()) return EG.isIOS() && !EG.installed() ? "ios-install" : "unsupported";
      if (Notification.permission === "denied") return "denied";
      const reg = await navigator.serviceWorker.ready;
      return (await reg.pushManager.getSubscription()) ? "on" : "off";
    },
    enable: async (key) => {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Notifications were not allowed. Allow them in the phone's settings for this app.");
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      await EG.api.post("/api/push/subscribe", { subscription: sub.toJSON() });
    },
    disable: async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { await EG.api.post("/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
    },
  };

  async function pushCard(r) {
    if (EG.isDemo() || !r.push || !EG.api.session) return "";
    const st = await EG.push.state().catch(() => "unsupported");
    const text = {
      on: "Pop-ups are <strong>on</strong> for this device: power, data checks and your schedule show up even when the app is closed.",
      off: "Get a pop-up on this device for power alerts, pens to check and your schedule - even when the app is closed.",
      denied: "Notifications are blocked for this app. Allow them in the phone's settings (Notifications → EGGSACT / Chrome), then come back.",
      "ios-install": "On iPhone, pop-ups only work for the app on the Home Screen: Share ⬆ → Add to Home Screen, then open it from there.",
      unsupported: "This browser can't show pop-ups. Notifications still show here in the app.",
    }[st];
    return `<div class="card"><div class="row between"><div style="flex:1 1 260px"><h3 style="margin:0">Pop-up notifications</h3><p class="muted small" style="margin:.3rem 0 0">${text}</p></div>
      <div class="row">${st === "off" ? `<button class="btn primary" id="push-on">Turn on</button>` : ""}
      ${st === "on" ? `<button class="btn" id="push-test">Send a test</button><button class="btn" id="push-off">Turn off</button>` : ""}</div></div></div>`;
  }

  // ================================================================ NOTIFICATIONS
  const dayCard = (m) => `<div class="card mine-day"><h3 style="margin-top:0">${esc(m.when)} · ${esc(EG.niceDate(m.date))}</h3>
      ${m.shifts.length ? `<p style="margin:.2rem 0 .5rem"><strong>You work ${m.shifts.map((s) => `${esc(s.start)}–${esc(s.end)}${s.note ? ` (${esc(s.note)})` : ""}`).join(" and ")}</strong></p>` : `<p class="muted">Not on the work schedule.</p>`}
      ${m.tasks.length ? `<div class="small muted">Jobs:</div><ol style="margin:.2rem 0 0;padding-left:1.3rem">${m.tasks.map((t) => `<li${t.done_by ? ' style="text-decoration:line-through;opacity:.7"' : ""}>${t.time ? `<strong>${esc(t.time)}</strong> ` : ""}${esc(t.title)}</li>`).join("")}</ol>` : ""}
    </div>`;

  EG.views.notifications = async (main) => {
    main.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p class="muted">Your day, data checks, power, sensors and messages from the farm admin.</p></div>
      <button class="btn" id="n-read">Mark all read</button></div><div id="n-mine"></div><div id="n-push"></div><div id="n-list"><p class="dim">Loading…</p></div>`;
    let rows = [];
    const load = async () => {
      try {
        const r = await EG.api.get("/api/notifications"); rows = r.rows;
        ($("#n-mine") || {}).innerHTML = (r.mine || []).length ? `<div class="grid two">${r.mine.map(dayCard).join("")}</div>` : "";
        const pc = await pushCard(r);
        if ($("#n-push")) {
          $("#n-push").innerHTML = pc;
          const on = $("#push-on"), off = $("#push-off"), test = $("#push-test");
          if (on) on.onclick = async () => { try { await EG.push.enable(r.push_key); EG.flash("Pop-ups are on for this device."); load(); } catch (e) { EG.flash(e.message, "bad"); } };
          if (off) off.onclick = async () => { await EG.push.disable(); load(); };
          if (test) test.onclick = async () => { try { const t = await EG.api.post("/api/push/test", {}); EG.flash(t.devices ? "Sent - it should pop up in a few seconds." : "No device of yours has pop-ups on.", t.devices ? undefined : "warn"); } catch (e) { EG.flash(e.message, "bad"); } };
        }
        // a status that keeps updating (e.g. power from the inverter script) sits on top
        const status = rows.filter((n) => n.key && n.key !== "checks"), rest = rows.filter((n) => !(n.key && n.key !== "checks"));
        const row = (n) => `<div class="list-item note-row ${esc(n.level)} ${n.key && n.key !== "checks" ? "status-note" : ""}" style="${n.seen ? "opacity:.75" : ""}">
          <div class="grow"><strong>${esc(n.title)}</strong>${n.body ? `<div class="muted small pre">${esc(n.body)}</div>` : ""}
          <div class="dim small">${n.key && n.key !== "checks" ? "Updated " : ""}${EG.dateTime(n.at)} · ${esc(n.source || "")}${n.audience === "admin" ? " · admins only" : ""}
          ${n.key === "checks" ? ` · <a href="#/graphs">open Graphs &amp; checks</a>` : ""}</div></div>
          ${n.seen ? "" : `<span class="badge">new</span>`}</div>`;
        ($("#n-list") || {}).innerHTML = rows.length ? `${status.length ? `<div class="card"><h3 style="margin-top:0">Live status</h3>${status.map(row).join("")}</div>` : ""}
          <div class="card">${rest.map(row).join("") || `<p class="dim">No messages.</p>`}</div>` : `<div class="card"><p class="dim">No notifications.</p></div>`;
        EG.updateNavBadges();
      } catch (e) { ($("#n-list") || {}).innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
    };
    $("#n-read").onclick = async () => { await EG.api.post("/api/notifications/read", { ids: rows.filter((r) => !r.seen).map((r) => r.id) }).catch(() => {}); load(); };
    load();
  };

  // ================================================================ MY SCHEDULE
  EG.views.my = async (main) => {
    const p = EG.state.person;
    const s0 = JSON.parse(sessionStorage.getItem("eg_my") || "{}");
    const from = s0.from || EG.today(), to = s0.to || EG.addDays(EG.today(), 30);
    main.innerHTML = `<div class="page-head"><div><h1>${p.is_admin ? "Schedule (everyone)" : "My schedule"}</h1>
        <p class="muted">${p.is_admin ? "Everyone's shifts and all tasks." : "When you work and the jobs for you (or for everyone). Only you see your shifts."}</p></div></div>
      <div class="card tight"><div class="inline-fields"><div><label>From</label><input type="date" id="my-from" value="${from}"></div>
        <div><label>To</label><input type="date" id="my-to" value="${to}"></div>
        <div style="align-self:end"><div class="row"><button class="btn primary" id="my-go">Show</button><button class="btn" id="my-xl">Download (Excel)</button></div></div></div></div>
      <div id="my-body"><p class="dim">Loading…</p></div>`;
    const q = () => `from=${$("#my-from").value}&to=${$("#my-to").value}`;
    const load = async () => {
      sessionStorage.setItem("eg_my", JSON.stringify({ from: $("#my-from").value, to: $("#my-to").value }));
      let r;
      try { r = await EG.api.get("/api/my/schedule?" + q()); await EG.local.setCache("my:" + q(), r); }
      catch (e) { r = await EG.local.getCache("my:" + q()); if (!r) { $("#my-body").innerHTML = `<div class="errbox">${esc(e.message)}</div>`; return; } EG.flash("Offline - showing the last saved schedule.", "warn"); }
      const days = [...new Set([...r.shifts.map((x) => x.date), ...r.tasks.map((x) => x.date)])].sort();
      $("#my-body").innerHTML = days.length ? days.map((d) => {
        const sh = r.shifts.filter((x) => x.date === d), tk = r.tasks.filter((x) => x.date === d);
        return `<div class="card ${d === EG.today() ? "mine-day" : ""}"><h3 style="margin-top:0">${esc(EG.niceDate(d))}${d === EG.today() ? " · today" : ""}</h3>
          ${sh.map((x) => `<div class="list-item"><span class="time">${esc(x.start)}</span><div class="grow"><strong>${r.everyone ? esc(x.name) : "You work"}</strong> ${esc(x.start)}–${esc(x.end)}${x.note ? ` <span class="muted">· ${esc(x.note)}</span>` : ""}</div></div>`).join("")}
          ${tk.map((x) => `<div class="list-item ${x.done_by ? "done" : ""}"><span class="time">${esc(x.time || "–")}</span><div class="grow">${esc(x.title)}
            <div class="small dim">${x.assigned_name ? "For " + esc(x.assigned_name) : "Everyone"}${x.done_by ? " · done by " + esc(x.done_by) : ""}</div></div></div>`).join("")}</div>`;
      }).join("") : `<div class="card"><p class="dim">Nothing scheduled in this period.</p></div>`;
    };
    $("#my-go").onclick = load;
    $("#my-xl").onclick = async () => {
      try { const f = await EG.api.request("GET", "/api/my/schedule.xlsx?" + q(), { blob: true }); EG.download(f.blob, f.filename); }
      catch (e) { EG.flash(e.message, "bad"); }
    };
    load();
  };
})();

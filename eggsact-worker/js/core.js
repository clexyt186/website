/* EGGSACT core: helpers, offline storage, the signed API and sync.
 *
 * Security model (the server checks all of this on every request):
 *   - this device holds a private key that can't be read out, and a pass signed by the CLEVITA master
 *   - every request is signed with that key and carries the pass
 *   - a person logs in with name + PIN; the session token only works on this device
 * Nothing secret is stored in this file or anywhere in the app's code.
 */
(function () {
  "use strict";
  const EG = (window.EG = window.EG || {});
  const enc = new TextEncoder();

  // ------------------------------------------------------------ small helpers
  EG.$ = (sel, root) => (root || document).querySelector(sel);
  EG.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  EG.esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  EG.today = () => EG.isoDate(new Date());
  EG.isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  EG.addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return EG.isoDate(d); };
  EG.uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  EG.fmt = (v, dp) => (v === null || v === undefined || v === "" || Number.isNaN(v)) ? "–" :
    (typeof v === "number" ? v.toLocaleString(undefined, { maximumFractionDigits: dp ?? 2, minimumFractionDigits: 0 }) : EG.esc(v));
  EG.time = (ts) => ts ? new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  EG.dateTime = (ts) => ts ? new Date(ts * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
  EG.niceDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", year: "numeric" });

  EG.flash = (msg, kind) => {
    const old = EG.$(".flash"); if (old) old.remove();
    const el = document.createElement("div");
    el.className = "flash" + (kind ? " " + kind : "");
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), kind === "bad" ? 6000 : 2600);
  };

  EG.modal = (html, onOpen) => {
    const root = EG.$("#modal-root");
    root.innerHTML = `<div class="modal"><div class="card">${html}</div></div>`;
    const m = root.firstElementChild;
    const close = () => { root.innerHTML = ""; };
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    EG.$$("[data-close]", m).forEach((b) => b.addEventListener("click", close));
    if (onOpen) onOpen(m, close);
    return close;
  };
  EG.confirm = (text) => new Promise((resolve) => {
    EG.modal(`<p style="font-size:1.1rem">${EG.esc(text)}</p><div class="row" style="justify-content:flex-end">
      <button class="btn" data-no>Cancel</button><button class="btn primary" data-yes>Yes</button></div>`, (m, close) => {
      EG.$("[data-yes]", m).onclick = () => { close(); resolve(true); };
      EG.$("[data-no]", m).onclick = () => { close(); resolve(false); };
    });
  });

  // text size (zoom also works with pinch / Ctrl +)
  // A-/A+ steps are a factor on a base that suits the screen: phone ~14px, tablet 15px, PC 16px
  const SIZES = [0.88, 1, 1.12, 1.25, 1.42, 1.6];
  const baseSize = () => {
    const short = Math.min(window.innerWidth, window.innerHeight);
    return short < 480 ? 14.5 : window.innerWidth < 1100 ? 15 : 16;
  };
  EG.applyTextSize = () => {
    const i = Number(localStorage.getItem("eg_text") ?? 1);
    const f = SIZES[Math.max(0, Math.min(SIZES.length - 1, Number.isFinite(i) ? i : 1))];
    document.documentElement.style.fontSize = Math.round(baseSize() * f * 2) / 2 + "px";
  };
  let _rs;
  window.addEventListener("resize", () => { clearTimeout(_rs); _rs = setTimeout(EG.applyTextSize, 150); });
  EG.changeTextSize = (d) => {
    const i = Math.max(0, Math.min(SIZES.length - 1, Number(localStorage.getItem("eg_text") ?? 1) + d));
    localStorage.setItem("eg_text", i); EG.applyTextSize();
  };

  // ------------------------------------------------------------ IndexedDB (offline outbox)
  let dbp = null;
  function idb() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      // the demo gets its own database: nothing typed in the demo can ever reach the real outbox
      const r = indexedDB.open(sessionStorage.getItem("eg_demo") === "1" ? "eggsact-demo" : "eggsact-data", 2);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "uid" });
        if (!db.objectStoreNames.contains("punches")) db.createObjectStore("punches", { keyPath: "uid" });
        if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache");
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await idb();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
    });
  }
  EG.local = {
    put: (store, v) => tx(store, "readwrite", (s) => s.put(v)),
    del: (store, k) => tx(store, "readwrite", (s) => s.delete(k)),
    all: (store) => tx(store, "readonly", (s) => s.getAll()),
    get: (store, k) => tx(store, "readonly", (s) => s.get(k)),
    setCache: (k, v) => tx("cache", "readwrite", (s) => s.put(v, k)),
    getCache: (k) => tx("cache", "readonly", (s) => s.get(k)),
  };

  // ------------------------------------------------------------ API
  class ApiError extends Error {
    constructor(msg, status, body) { super(msg); this.status = status; this.body = body || {}; }
  }
  EG.ApiError = ApiError;

  function b64uText(text) {
    const bytes = enc.encode(text); let s = "";
    bytes.forEach((b) => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  EG.api = {
    server: "",
    clv: null,
    session: localStorage.getItem("eg_session") || "",

    setSession(token) {
      this.session = token || "";
      if (token) localStorage.setItem("eg_session", token); else localStorage.removeItem("eg_session");
    },

    /** request(method, path, {json, raw, headers, blob}) - signed with this device's key */
    async request(method, path, opts = {}) {
      if (!this.server) throw new ApiError("No server address yet.", 0);
      const clv = this.clv;
      let bytes = new Uint8Array();
      const headers = { "ngrok-skip-browser-warning": "true" };
      if (opts.json !== undefined) { bytes = enc.encode(JSON.stringify(opts.json)); headers["Content-Type"] = "application/json"; }
      if (opts.raw) { bytes = new Uint8Array(opts.raw); headers["Content-Type"] = "application/octet-stream"; }
      Object.assign(headers, opts.headers || {});
      const url = new URL(this.server + path);
      if (clv && clv.state.deviceId && clv.state.pass) {
        Object.assign(headers, await clv.signHeaders(method, url.pathname, bytes, clv.state.deviceId));
        headers["X-Clv-Pass"] = clv.state.pass;
        headers["X-Clv-Jwk"] = b64uText(JSON.stringify(clv.jwk));
      }
      if (this.session) headers["X-Eg-Session"] = this.session;
      let r;
      try {
        r = await fetch(url.toString(), { method, headers, body: method === "POST" ? bytes : undefined, cache: "no-store" });
      } catch (e) {
        throw new ApiError("Can't reach the farm server. Working offline.", 0);
      }
      if (opts.blob && r.ok) return { blob: await r.blob(), filename: r.headers.get("X-Filename") || "eggsact.xlsx" };
      const data = await r.json().catch(() => ({}));
      if (data.server_time && clv) clv.state.clockOffset = data.server_time - Math.floor(Date.now() / 1000);
      if (!r.ok) {
        const e = new ApiError(data.error || `Server answered ${r.status}`, r.status, data);
        if (data.code === "login" && EG.onLoggedOut) EG.onLoggedOut();
        throw e;
      }
      return data;
    },
    get(path) { return this.request("GET", path); },
    post(path, json) { return this.request("POST", path, { json: json || {} }); },
  };

  EG.online = () => navigator.onLine !== false;

  // ------------------------------------------------------------ worked-out ("calc") fields
  // Same formulas as server/eggsact/derive.py - keep the two in step.
  const num = (v) => (typeof v === "number" && !Number.isNaN(v) ? v : null);
  const FORMULAS = {
    eq_thickness: (d) => {
      const v = ["shell_sharp", "shell_equator", "shell_blunt"].map((k) => num(d[k])).filter((x) => x !== null);
      return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10000) / 10000 : null;
    },
    eq_albumen: (d) => {
      const e = num(d.egg_weight), s = num(d.shell_weight), y = num(d.yolk);
      return e === null || s === null || y === null ? null : Math.round((e - (s + y)) * 1000) / 1000;
    },
    eq_ratio: (d) => {
      const a = FORMULAS.eq_albumen(d), y = num(d.yolk);
      return a !== null && y ? Math.round(a / y * 1000) / 1000 : null;
    },
    sellable: (d) => { const w = num(d.ew_n); return w === null ? null : Math.max(0, w - (num(d.dirty) || 0)); },
  };
  /** a copy of data with the tab's calc fields worked out */
  EG.derive = (tab, data) => {
    const out = { ...data };
    for (const f of (tab && tab.fields) || []) {
      if (f.type !== "calc") continue;
      const fn = FORMULAS[f.calc];
      const v = fn ? fn(out) : null;
      if (v !== null) out[f.id] = v; else delete out[f.id];
    }
    return out;
  };

  // ------------------------------------------------------------ capture outbox + sync
  EG.queueRecord = async (rec) => {
    const item = { uid: EG.uid(), captured_at: Math.floor(Date.now() / 1000), status: "pending", ...rec };
    await EG.local.put("outbox", item);
    EG.updateSyncChip();
    EG.syncSoon();
    return item;
  };

  let syncing = false, syncTimer = null;
  EG.syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => EG.sync().catch(() => {}), 1500); };

  EG.sync = async (verbose) => {
    const open = !EG.api.session && EG.state && EG.state.person && EG.state.person.open;
    if (syncing || (!EG.api.session && !open)) return null;
    syncing = true;
    let sent = 0, refused = 0;
    const warnings = [];
    try {
      // the open farm tablet only sends what was captured on its open tabs; a worker's own entries wait for their login
      const all = (await EG.local.all("outbox")).filter((r) => r.status === "pending" && (!open || r.open));
      for (let i = 0; i < all.length; i += 200) {
        const batch = all.slice(i, i + 200);
        const out = await EG.api.post("/api/sync", {
          records: batch.map(({ uid, kind, date, pen, sample, month, data, captured_by, captured_at }) =>
            ({ uid, kind, date, pen, sample, month, data, captured_by, captured_at })),
        });
        const byUid = Object.fromEntries(out.results.map((r) => [r.uid, r]));
        for (const rec of batch) {
          const res = byUid[rec.uid];
          if (!res) continue;
          if (res.result === "refused") { rec.status = "refused"; rec.error = res.error; refused++; }
          else { rec.status = "synced"; rec.synced_at = Math.floor(Date.now() / 1000); sent++; }
          if (res.warning) { rec.warning = res.warning; warnings.push(res.warning); }
          await EG.local.put("outbox", rec);
        }
      }
      if (warnings.length) EG.flash(warnings.length === 1 ? warnings[0] : `${warnings.length} readings replaced earlier ones - e.g. ${warnings[0]}`, "warn");
      await EG.syncPunches();
      if (EG.syncNotes && !open) await EG.syncNotes();
      localStorage.setItem("eg_last_sync", String(Math.floor(Date.now() / 1000)));
      // keep synced entries 14 days so "My entries" still shows them
      const cutoff = Date.now() / 1000 - 14 * 86400;
      for (const r of await EG.local.all("outbox")) if (r.status === "synced" && r.synced_at < cutoff) await EG.local.del("outbox", r.uid);
      if (verbose) EG.flash(refused ? `Synced ${sent}. ${refused} refused - see Home.` : `Synced ${sent} entr${sent === 1 ? "y" : "ies"}.`, refused ? "warn" : undefined);
      return { sent, refused };
    } catch (e) {
      if (verbose) EG.flash(e.message, "bad");
      throw e;
    } finally {
      syncing = false;
      EG.updateSyncChip();
    }
  };

  EG.pendingCount = async () => (await EG.local.all("outbox")).filter((r) => r.status === "pending").length +
    (await EG.local.all("punches")).length + (EG.pendingNotes ? EG.pendingNotes() : 0);

  EG.updateSyncChip = async () => {
    const chip = EG.$("#sync-chip"); if (!chip) return;
    if (!EG.api.session && !(EG.state && EG.state.person && EG.state.person.open)) { chip.classList.add("hidden"); return; }
    const n = await EG.pendingCount();
    chip.classList.remove("hidden");
    chip.className = "chip " + (n ? "warn" : "ok");
    chip.innerHTML = n ? `<span class="dot"></span>${n}<span class="lbl">&nbsp;to sync</span>` : `<span class="dot"></span><span class="lbl">All synced</span>`;
  };

  // attendance punches made while offline
  EG.syncPunches = async () => {
    for (const p of await EG.local.all("punches")) {
      try {
        await EG.api.post("/api/attendance/punch", { ...p, offline: true });
        await EG.local.del("punches", p.uid);
      } catch (e) {
        if (e.status === 0) throw e;          // still offline
        if (e.status >= 400 && e.status < 500) await EG.local.del("punches", p.uid); // refused for good
      }
    }
  };
})();

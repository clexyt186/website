/*
 * CLEVITA client library for PWAs (phones and PCs) - by Cletus Mulaudi.
 * Drop this ONE file into any app and include it:  <script src="clevita-client.js"></script>
 *
 *   const clv = new ClevitaClient({
 *     manifest: MANIFEST,               // your app's manifest (app_id, name, roles...)
 *     masterUrl: "https://master...",   // optional if the app is opened from a QR/enrol link
 *     masterKeys: [...],                // optional but recommended: from the dashboard "For your apps"
 *   });
 *   await clv.init();                   // announces the app, reads a QR enrol link if there is one
 *   clv.status()                        // "new" | "pending" | "approved" | "blocked" | "revoked" | "rejected"
 *   await clv.register({ code, userName })   // join with an enrolment code
 *   await clv.refresh()                 // ask the master for news / renew the pass (call every few minutes)
 *   clv.pass()                          // verified pass (works offline) or null
 *   clv.can("export")  clv.isAdmin()    // permission checks for your UI
 *
 * The device's private key is created inside the browser and can never be read
 * out (non-extractable WebCrypto key in IndexedDB). Clearing site data = new device.
 */
(function (global) {
  "use strict";
  const VERSION = "1.0.0";
  const enc = new TextEncoder();
  const subtle = global.crypto && global.crypto.subtle;
  const ALG = { name: "ECDSA", namedCurve: "P-256" };
  const SIG = { name: "ECDSA", hash: "SHA-256" };

  // ---------------------------------------------------------- encoding
  function b64u(bytes) {
    let s = "";
    new Uint8Array(bytes).forEach((b) => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64uDec(text) {
    const t = text.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  const b64uJson = (obj) => b64u(enc.encode(JSON.stringify(obj)));
  const jsonFromB64u = (t) => JSON.parse(new TextDecoder().decode(b64uDec(t)));
  async function sha256Hex(bytes) {
    const d = new Uint8Array(await subtle.digest("SHA-256", bytes));
    return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  const cleanJwk = (j) => ({ kty: "EC", crv: "P-256", x: j.x, y: j.y });
  async function thumbprint(jwk) {
    const s = `{"crv":"P-256","kty":"EC","x":"${jwk.x}","y":"${jwk.y}"}`;
    return b64u(await subtle.digest("SHA-256", enc.encode(s)));
  }
  function randomHex(n) {
    const a = new Uint8Array(n); global.crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  // ---------------------------------------------------------- tiny IndexedDB key/value store
  function openDb(name) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function kv(db, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", mode);
      const store = tx.objectStore("kv");
      const req = fn(store);
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function verifyWith(jwk, sigB64, data) {
    try {
      const key = await subtle.importKey("jwk", cleanJwk(jwk), ALG, false, ["verify"]);
      return await subtle.verify(SIG, key, b64uDec(sigB64), enc.encode(data));
    } catch (e) { return false; }
  }

  class ClevitaError extends Error {
    constructor(msg, status, body) { super(msg); this.status = status; this.body = body || {}; }
  }

  // ---------------------------------------------------------- client
  class ClevitaClient {
    constructor(opts) {
      if (!subtle) throw new Error("CLEVITA needs https:// (or localhost) - this page is not a secure context");
      opts = opts || {};
      if (!opts.manifest || !opts.manifest.app_id) throw new Error("ClevitaClient needs your app manifest");
      this.manifest = opts.manifest;
      this.appId = opts.manifest.app_id;
      this.dbName = opts.dbName || `clevita-${this.appId}`;
      this.optMasterUrl = (opts.masterUrl || "").replace(/\/+$/, "");
      this.pinnedKeys = opts.masterKeys || null;
      this.onChange = opts.onChange || null;
      this.state = {};
      this.keys = null;
      this._pass = null;
    }

    // ---- lifecycle
    async init() {
      this.db = await openDb(this.dbName);
      this.state = (await kv(this.db, "readonly", (s) => s.get("state"))) || {};
      this.keys = await kv(this.db, "readonly", (s) => s.get("keypair"));
      if (!this.keys) {
        this.keys = await subtle.generateKey(ALG, false, ["sign", "verify"]); // private key can't be exported
        await kv(this.db, "readwrite", (s) => s.put(this.keys, "keypair"));
      }
      this.jwk = cleanJwk(await subtle.exportKey("jwk", this.keys.publicKey));
      this.thumb = await thumbprint(this.jwk);
      if (!this.state.trusted && this.pinnedKeys) {
        this.state.trusted = {};
        this.pinnedKeys.forEach((k) => { this.state.trusted[k.kid] = cleanJwk(k.jwk); });
      }
      this._readEnrolLink();
      if (!this.state.masterUrl && this.optMasterUrl) this.state.masterUrl = this.optMasterUrl;
      await this._save();
      await this._loadPass();
      if (this.state.masterUrl) {
        try { await this.info(); await this.announce(); } catch (e) { /* offline is fine */ }
        if (this.state.deviceId) { try { await this.refresh(); } catch (e) { /* offline */ } }
      }
      return this;
    }

    /** QR codes from the dashboard open the app with #clv-enroll=... */
    _readEnrolLink() {
      const m = (global.location && global.location.hash || "").match(/clv-enroll=([A-Za-z0-9_-]+)/);
      if (!m) return;
      try {
        const p = jsonFromB64u(m[1]);
        if (p.a && p.a !== this.appId) return;
        if (p.m) this.state.masterUrl = String(p.m).replace(/\/+$/, "");
        if (p.c) this.state.enrolCode = String(p.c);
      } catch (e) { /* bad link */ }
      try { history.replaceState(null, "", global.location.pathname + global.location.search); } catch (e) { /* */ }
    }

    async _save() { await kv(this.db, "readwrite", (s) => s.put(this.state, "state")); this._changed(); }
    _changed() { if (this.onChange) { try { this.onChange(this); } catch (e) { /* app's problem */ } } }

    get masterUrl() { return this.state.masterUrl || ""; }
    async setMasterUrl(url) {
      this.state.masterUrl = String(url || "").trim().replace(/\/+$/, "");
      await this._save();
      try { await this.info(); } catch (e) { /* offline - pinned masterKeys still work */ }
    }
    /** enrolment code that arrived in a QR link (fill your code box with it) */
    get pendingCode() { return this.state.enrolCode || ""; }

    // ---- HTTP
    async _fetch(method, path, bodyObj, signerId) {
      if (!this.masterUrl) throw new ClevitaError("no master address yet - scan the QR code or enter it");
      const body = bodyObj === undefined ? "" : JSON.stringify(bodyObj);
      const headers = { "ngrok-skip-browser-warning": "true" };
      if (method === "POST") headers["Content-Type"] = "application/json";
      if (signerId) Object.assign(headers, await this.signHeaders(method, path, enc.encode(body), signerId));
      let r;
      try {
        r = await fetch(this.masterUrl + path, { method, headers, body: method === "POST" ? body : undefined, cache: "no-store" });
      } catch (e) { throw new ClevitaError("can't reach the master - check the internet connection"); }
      const data = await r.json().catch(() => ({}));
      if (data.server_time) this.state.clockOffset = data.server_time - Math.floor(Date.now() / 1000);
      if (!r.ok) throw new ClevitaError(data.error || `master answered ${r.status}`, r.status, data);
      return data;
    }

    /** Headers that prove a request came from this device. Use them for your own client server too. */
    async signHeaders(method, path, bodyBytes, signerId) {
      const ts = String(Math.floor(Date.now() / 1000) + (this.state.clockOffset || 0));
      const nonce = randomHex(12);
      const canonical = `${method.toUpperCase()}\n${path}\n${ts}\n${nonce}\n${await sha256Hex(bodyBytes || new Uint8Array())}`;
      const sig = await subtle.sign(SIG, this.keys.privateKey, enc.encode(canonical));
      return { "X-Clv-Id": signerId || this.state.deviceId || "new", "X-Clv-Ts": ts, "X-Clv-Nonce": nonce, "X-Clv-Sig": b64u(sig) };
    }

    // ---- master keys
    async info() {
      const d = await this._fetch("GET", "/api/v1/info");
      await this._learnKeys(d.keys || []);
      await this._save();
      return d;
    }

    async _learnKeys(keys) {
      const trusted = this.state.trusted || (this.state.trusted = {});
      if (!Object.keys(trusted).length) { // first contact (pin masterKeys to avoid trusting blindly)
        keys.forEach((k) => { trusted[k.kid] = cleanJwk(k.jwk); });
        return;
      }
      let changed = true;
      while (changed) { // a new key is accepted only if a key we trust vouches for it
        changed = false;
        for (const k of keys) {
          if (trusted[k.kid] || !k.endorsement) continue;
          const parts = k.endorsement.split(".");
          if (parts.length !== 3) continue;
          let p; try { p = jsonFromB64u(parts[1]); } catch (e) { continue; }
          if (p.nkid === k.kid && trusted[p.kid] && await verifyWith(trusted[p.kid], parts[2], `${parts[0]}.${parts[1]}`)) {
            trusted[k.kid] = cleanJwk(k.jwk); changed = true;
          }
        }
      }
    }

    /** Verify any master-signed token offline. Returns the payload or throws. */
    async verifyToken(token, typ) {
      const parts = String(token || "").trim().split(".");
      if (parts.length !== 3 || parts[0] !== "CLV1") throw new ClevitaError("not a CLEVITA token");
      const p = jsonFromB64u(parts[1]);
      const key = (this.state.trusted || {})[p.kid];
      if (!key) throw new ClevitaError("signed by a key this device doesn't trust yet - go online once");
      if (!await verifyWith(key, parts[2], `${parts[0]}.${parts[1]}`)) throw new ClevitaError("bad signature");
      if (typ && p.typ !== typ) throw new ClevitaError(`expected a ${typ} token`);
      if (p.exp < Date.now() / 1000) throw new ClevitaError("expired");
      return p;
    }

    // ---- app + device
    async announce() {
      return this._fetch("POST", "/api/v1/apps/announce", { manifest: this.manifest });
    }

    async register({ code, userName, label, info } = {}) {
      code = code || this.state.enrolCode;
      if (!this.state.trusted || !Object.keys(this.state.trusted).length) await this.info();
      const out = await this._fetch("POST", "/api/v1/devices/register", {
        public_key: this.jwk, app_id: this.appId, code: code || null, user_name: userName || "",
        label: label || this._deviceLabel(), manifest: this.manifest, info: info || null,
      }, "new");
      this.state.deviceId = out.device_id;
      this.state.userName = userName || this.state.userName || "";
      delete this.state.enrolCode;
      await this._take(out);
      return out;
    }

    async refresh(info) {
      if (!this.state.deviceId) return { status: "new" };
      try {
        const out = await this._fetch("POST", "/api/v1/devices/status", { info: info || null }, this.state.deviceId);
        await this._take(out);
        return out;
      } catch (e) {
        if (e.status === 404) { // master forgot this device
          delete this.state.deviceId; this.state.status = "new"; await this._save();
        }
        throw e;
      }
    }

    async _take(out) {
      this.state.status = out.status;
      this.state.reason = out.reason || "";
      if (out.pass) { this.state.pass = out.pass; }
      if (["revoked", "rejected"].includes(out.status)) { delete this.state.pass; }
      this.state.lastContact = Math.floor(Date.now() / 1000);
      await this._loadPass();
      await this._save();
    }

    async _loadPass() {
      this._pass = null;
      if (!this.state.pass) return;
      try {
        const p = await this.verifyToken(this.state.pass, "device");
        if (p.dkt === this.thumb && p.app === this.appId) this._pass = p;
      } catch (e) { /* expired or untrusted */ }
    }

    /** "new" | "pending" | "approved" | "blocked" | "revoked" | "rejected" | "expired" */
    status() {
      if (this._pass) return "approved";
      if (this.state.status === "approved" && this.state.pass) return "expired";
      return this.state.status || (this.state.deviceId ? "pending" : "new");
    }
    pass() { return this._pass; }
    can(permission) {
      const p = this._pass; if (!p) return false;
      return p.perms.includes("*") || p.perms.includes(permission);
    }
    isAdmin() { return !!(this._pass && this._pass.admin); }
    daysLeft() { return this._pass ? Math.floor((this._pass.exp - Date.now() / 1000) / 86400) : 0; }

    // ---- offline approval (no connection to the master)
    async makeChallenge({ role, name, note } = {}) {
      const nonce = randomHex(8);
      const body = { v: 1, kind: "device", pk: this.jwk, app: this.appId, role: role || null,
        name: name || this.state.userName || "", note: note || "", n: nonce, ts: Math.floor(Date.now() / 1000) };
      const head = "CLVCH1." + b64uJson(body);
      const sig = await subtle.sign(SIG, this.keys.privateKey, enc.encode(head));
      this.state.challengeNonce = nonce;
      await this._save();
      return head + "." + b64u(sig);
    }

    async acceptOffline(text) {
      const token = String(text || "").replace(/\s+/g, "");
      let p;
      try { p = await this.verifyToken(token, "device"); }
      catch (e) { // maybe we just haven't fetched the master's keys yet
        if (!this.masterUrl) throw e;
        await this.info();
        p = await this.verifyToken(token, "device");
      }
      if (p.n !== this.state.challengeNonce) throw new ClevitaError("this answer is for a different request");
      if (p.dkt !== this.thumb) throw new ClevitaError("this answer is for a different device");
      if (p.app !== this.appId) throw new ClevitaError("this answer is for a different app");
      this.state.deviceId = p.did; this.state.pass = token; this.state.status = "approved";
      delete this.state.challengeNonce;
      await this._loadPass(); await this._save();
      return p;
    }

    /** Forget this device completely (it will need a new code). */
    async reset() {
      await kv(this.db, "readwrite", (s) => { s.delete("state"); return s.delete("keypair"); });
      this.state = {}; this._pass = null;
      await this.init();
    }

    _deviceLabel() {
      const ua = (global.navigator && global.navigator.userAgent) || "";
      const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Windows/.test(ua) ? "Windows" :
        /Mac/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "device";
      return `${os} browser`;
    }
  }

  ClevitaClient.VERSION = VERSION;
  ClevitaClient.Error = ClevitaError;
  global.ClevitaClient = ClevitaClient;
})(typeof window !== "undefined" ? window : globalThis);

/* FeedALot demo - made-up but realistic trial data, and the maths (ADG, FCR, RFI, cost of gain, Welch t-test).
   Everything is generated in the browser from a fixed seed, so every visitor sees the same farm. Nothing is sent anywhere. */
(function () {
  "use strict";
  const FA = (window.FA = window.FA || {});
  // the same small helpers EGGSACT's charts use
  const EG = (window.EG = window.EG || {});
  EG.esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  EG.fmt = (v, dp) => (v === null || v === undefined || v === "" || Number.isNaN(v) || v === Infinity) ? "–" :
    (typeof v === "number" ? v.toLocaleString(undefined, { maximumFractionDigits: dp ?? 2, minimumFractionDigits: 0 }) : EG.esc(v));

  // ------------------------------------------------------------ small helpers
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  FA.addDays = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
  FA.daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
  const r2 = (v, dp = 2) => (v === null || v === undefined || !isFinite(v) ? null : Math.round(v * 10 ** dp) / 10 ** dp);
  FA.round = r2;
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  FA.mean = mean; FA.sd = sd; FA.median = median;

  function rng(seed) {      // mulberry32
    let a = seed >>> 0;
    const next = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    next.norm = (m = 0, s = 1) => { let u = 0, v = 0; while (!u) u = next(); while (!v) v = next(); return m + s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    next.pick = (arr) => arr[Math.floor(next() * arr.length)];
    return next;
  }

  // ------------------------------------------------------------ the farm
  FA.START = "2026-10-05";
  FA.TODAY = "2026-11-29";
  FA.DAYS = FA.daysBetween(FA.START, FA.TODAY);            // 55 days on feed
  FA.USER = { name: "Demo farmer", group: "g1" };

  const PEOPLE = ["Demo farmer", "Sipho", "Lindi", "Pieter", "Naledi", "Kgosi", "Anri", "Thabo"];
  const pairs = ["Demo farmer & Sipho", "Lindi & Pieter", "Naledi & Kgosi", "Anri & Thabo", "Demo farmer & Naledi", "Everyone"];

  // what each species captures and measures - the input fields of the app
  FA.SPECIES = {
    sheep: { label: "Sheep", unit: "kg", weighEvery: 7, individualIntake: false, famacha: true, bcs: true,
      treatments: ["Dewormer (oral)", "Multivax P (2 ml)", "Vitamin B Co", "Ovi-Clos P", "Ultraject", "Hoof trim"],
      health: ["Bloat", "Pulpy kidney", "Lameness", "Not eating", "Pneumonia", "Heartwater", "Diarrhoea"] },
    beef: { label: "Beef cattle", unit: "kg", weighEvery: 7, individualIntake: true, famacha: false, bcs: true,
      treatments: ["Dectomax (pour-on)", "Bovi-Shield (IBR/BVD)", "Clostridial 7-in-1", "Vitamin AD3E", "Growth implant", "Dip (ticks)"],
      health: ["Bloat", "Acidosis", "Lameness", "Pneumonia (BRD)", "Pink eye", "Not eating"] },
    dairy: { label: "Dairy cattle", unit: "kg", weighEvery: 7, individualIntake: true, famacha: false, bcs: true, milk: true,
      treatments: ["Dry-cow tube", "Teat sealant", "Calcium bolus", "Lepto vaccine", "Hoof trim", "Mastitis tube"],
      health: ["Mastitis (clinical)", "Milk fever", "Ketosis", "Lameness", "Retained placenta", "Displaced abomasum"] },
    pigs: { label: "Pigs", unit: "kg", weighEvery: 7, individualIntake: true, famacha: false, bcs: false, backfat: true,
      treatments: ["Iron injection", "Mycoplasma vaccine", "Circovirus vaccine", "Dewormer (in feed)", "Tail dock check", "Ear tag"],
      health: ["Diarrhoea", "Coughing", "Tail biting", "Lameness", "Not eating", "Strep meningitis"] },
  };

  // rations: % of the mix (as fed), dry matter, rand per kg
  const RATIONS = {
    lambs: { name: "Lamb finisher (16 % CP)", dm: 0.89, items: [["Maize meal", 38, 4.10], ["Teff hay (milled)", 30, 2.60], ["Molasses meal", 17.5, 3.20],
      ["Soybean oilcake", 5, 9.80], ["Sunflower oilcake", 5, 6.90], ["HPC 82 (urea premix)", 2.5, 14.50], ["Ammonium sulphate", 1, 8.00], ["Feed lime", 0.5, 2.20], ["Salt", 0.5, 3.00]] },
    ewes: { name: "Ewe maintenance + flush (13 % CP)", dm: 0.89, items: [["Teff hay (milled)", 45, 2.60], ["Maize meal", 25, 4.10], ["Molasses meal", 15, 3.20],
      ["Sunflower oilcake", 10, 6.90], ["HPC 82 (urea premix)", 3, 14.50], ["Feed lime", 1, 2.20], ["Salt", 1, 3.00]] },
    beef: { name: "Feedlot finisher (13.5 % CP)", dm: 0.87, items: [["Hominy chop", 42, 3.60], ["Maize (cracked)", 20, 4.20], ["Eragrostis hay", 12, 2.40], ["Molasses", 8, 3.00],
      ["Cottonseed oilcake", 9, 6.30], ["Feedlot premix (ionophore)", 6, 9.50], ["Feed lime", 2, 2.20], ["Salt", 1, 3.00]] },
    dairy: { name: "Dairy TMR (17 % CP)", dm: 0.52, items: [["Maize silage", 45, 1.15], ["Lucerne hay", 18, 3.40], ["Maize meal", 15, 4.10], ["Soybean oilcake", 10, 9.80],
      ["Brewers grain (wet)", 9, 1.20], ["Dairy premix", 2, 12.00], ["Feed lime", 1, 2.20]] },
    pigs: { name: "Pig grower (17 % CP, 13.8 MJ DE)", dm: 0.88, items: [["Maize meal", 62, 4.10], ["Soybean oilcake", 24, 9.80], ["Wheat bran", 8, 3.10],
      ["Grower premix (lysine)", 3, 18.00], ["Feed lime", 1.5, 2.20], ["Monocalcium phosphate", 1, 14.00], ["Salt", 0.5, 3.00]] },
  };
  FA.RATIONS = RATIONS;
  const rationCost = (r) => r.items.reduce((s, [, pct, price]) => s + pct / 100 * price, 0);  // R per kg as fed

  FA.GROUPS = [
    { id: "g1", name: "Group 1 · Dohne Merino lambs", short: "G1 Dohne lambs", species: "sheep", ration: "lambs", n: 24, prefix: "DM 26", bw0: [31, 3.2], adg: [0.26, 0.048],
      target: 48, rfiSd: 0, intakePct: 0.036, pen: "Pen 1", noise: 0.45, sale: 98 },
    { id: "g2", name: "Group 2 · Merino ewes (Merino Mob)", short: "G2 Merino ewes", species: "sheep", ration: "ewes", n: 16, prefix: "UP 25", bw0: [46, 5], adg: [0.13, 0.05],
      target: 60, rfiSd: 0, intakePct: 0.028, pen: "Pen 2", noise: 0.6, sale: 82 },
    { id: "g3", name: "Group 3 · Bonsmara steers", short: "G3 Bonsmara steers", species: "beef", ration: "beef", n: 30, prefix: "BN ", bw0: [275, 45], adg: [1.62, 0.26],
      target: 450, rfiSd: 0.38, intakePct: 0.024, pen: "Bunk row A", noise: 2.2, sale: 52 },
    { id: "g4", name: "Group 4 · Holstein cows (milking)", short: "G4 Holstein cows", species: "dairy", ration: "dairy", n: 40, prefix: "HF ", bw0: [628, 46], adg: [0.18, 0.25],
      target: null, rfiSd: 0.9, intakePct: 0.034, pen: "Free stall 2", noise: 6, milkPrice: 7.40 },
    { id: "g5", name: "Group 5 · Large White x Landrace pigs", short: "G5 LW x LR pigs", species: "pigs", ration: "pigs", n: 36, prefix: "P", bw0: [27.5, 3], adg: [0.89, 0.085],
      target: 105, rfiSd: 0.12, intakePct: 0.045, pen: "Grower house B", noise: 0.8, sale: 34 },
  ];
  FA.group = (id) => FA.GROUPS.find((g) => g.id === id);

  // ------------------------------------------------------------ generate
  function generate() {
    const R = rng(20261005);
    const D = { animals: {}, weighs: [], feed: [], intake: [], milk: [], backfat: [], health: [], obs: [], processing: [], deaths: [] };
    for (const g of FA.GROUPS) {
      const sp = FA.SPECIES[g.species];
      const list = [];
      for (let i = 0; i < g.n; i++) {
        const id = g.species === "beef" ? g.prefix + (2410 + i * 3) : g.species === "dairy" ? g.prefix + (1180 + i * 7) :
          g.species === "pigs" ? g.prefix + String(301 + i).padStart(3, "0") : g.prefix + String(101 + i).padStart(3, "0");
        const a = { id, group: g.id, bw0: Math.max(g.bw0[0] * 0.7, R.norm(...g.bw0)), adg: R.norm(...g.adg), rfi: g.rfiSd ? R.norm(0, g.rfiSd) : 0,
          eid: g.species === "pigs" ? "" : "964 0010" + String(52000000 + Math.floor(R() * 7999999)), sex: g.species === "dairy" ? "F" : g.id === "g2" ? "F" : g.species === "pigs" ? R.pick(["F", "C"]) : "M",
          pen: g.species === "pigs" ? ["B1", "B2", "B3"][i % 3] : g.pen };
        if (g.species === "dairy") { a.dim0 = Math.floor(25 + R() * 190); a.parity = 1 + Math.floor(R() * 4); a.peak = R.norm(36, 5) + (a.parity > 1 ? 4 : 0); a.fat = R.norm(3.85, 0.3); a.prot = R.norm(3.3, 0.18); a.scc = Math.exp(R.norm(4.7, 0.6)) * 1000; }
        if (g.species === "pigs") a.bf0 = R.norm(7.2, 0.9);
        list.push(a);
      }
      // planted problems the app should catch
      if (g.id === "g1") { list[16].sick = 28; list[16].adg = 0.24; list[5].adg = 0.36; }
      if (g.id === "g2") list[3].adg = -0.04;
      if (g.id === "g3") { list[11].adg = 0.72; list[22].rfi = 1.9; list[7].rfi = -1.4; }
      if (g.id === "g4") { list[9].mastitis = 34; list[17].lame = 20; }
      if (g.id === "g5") { list[20].dies = 31; list[8].adg = 0.58; }
      list.forEach((a) => { D.animals[a.id] = a; });

      const bwAt = (a, t) => a.bw0 + a.adg * t - (a.sick && t > a.sick ? (t - a.sick) * (a.adg + 0.12) : 0) - (a.mastitis && t > a.mastitis ? Math.min(t - a.mastitis, 10) * 0.9 : 0);
      a_loop: for (const a of list) {
        for (let t = 0; t <= FA.DAYS; t += sp.weighEvery) {
          if (a.dies && t >= a.dies) break;
          const d = FA.addDays(FA.START, t);
          const w = Math.max(1, bwAt(a, t) + R.norm(0, g.noise));
          const rec = { group: g.id, id: a.id, date: d, weight: r2(w, g.species === "sheep" || g.species === "pigs" ? 1 : 0), by: R.pick(pairs) };
          if (sp.bcs) rec.bcs = r2(Math.min(4.5, Math.max(1.5, (g.species === "sheep" ? 2.4 : 2.9) + (t / FA.DAYS) * (g.species === "dairy" ? -0.1 : 0.6) + R.norm(0, 0.25) - (a.sick && t > a.sick ? 0.8 : 0))) * 2, 0) / 2;
          if (sp.famacha) rec.famacha = Math.min(5, Math.max(1, Math.round(R.norm(1.9, 0.6) + (a.sick && t > a.sick ? 2 : 0))));
          D.weighs.push(rec);
        }
        if (a.dies) D.deaths.push({ group: g.id, id: a.id, date: FA.addDays(FA.START, a.dies), cause: "Strep meningitis - found down in the morning", weight: r2(bwAt(a, a.dies), 1) });
        continue a_loop;
      }

      // feed: daily, AM + PM, as fed. Intake follows bodyweight (adaptation over the first 14 days for ruminants)
      const ration = RATIONS[g.ration];
      for (let t = 0; t < FA.DAYS; t++) {
        const d = FA.addDays(FA.START, t);
        const alive = list.filter((a) => !(a.dies && t >= a.dies));
        const adapt = g.species === "pigs" ? 1 : Math.min(1, 0.55 + t * 0.035);
        let groupDm = 0;
        for (const a of alive) {
          const bw = bwAt(a, t), mbw = Math.pow(bw, 0.75);
          let dmi;
          if (g.species === "dairy") {
            const dim = a.dim0 + t, milk = Math.max(8, a.peak * Math.pow(dim / 50, 0.2) * Math.exp(-0.0032 * (dim - 50)) - (a.mastitis && t > a.mastitis && t < a.mastitis + 9 ? 9 : 0));
            const ecm = milk * (0.327 + 12.95 * a.fat / 100 + 7.65 * a.prot / 100) / 1;
            dmi = (0.372 * ecm + 0.0968 * mbw) * (1 - Math.exp(-0.192 * (dim / 7 + 3.67))) + a.rfi;   // NRC 2001 style
            const am = milk * 0.56;
            D.milk.push({ group: g.id, id: a.id, date: d, am: r2(am + R.norm(0, 0.6), 1), pm: r2(milk - am + R.norm(0, 0.6), 1),
              fat: t % 7 === 3 ? r2(a.fat + R.norm(0, 0.12), 2) : null, prot: t % 7 === 3 ? r2(a.prot + R.norm(0, 0.07), 2) : null,
              scc: t % 7 === 3 ? Math.round(a.scc * (a.mastitis && t > a.mastitis && t < a.mastitis + 14 ? 9 : 1) * Math.exp(R.norm(0, 0.25))) : null, dim });
          } else if (g.species === "beef") {
            dmi = (0.0153 * 0 + 0.0954 * mbw + 1.5 * Math.max(0, a.adg)) * adapt + a.rfi;      // DMI ~ MBW + ADG + RFI
          } else if (g.species === "pigs") {
            dmi = (0.11 * mbw + 0.9 * Math.max(0.3, a.adg)) * 0.62 + a.rfi;
          } else {
            dmi = bw * g.intakePct * adapt * (a.sick && t > a.sick ? 0.55 : 1);
          }
          dmi = Math.max(0.2, dmi * Math.exp(R.norm(0, 0.04)));
          groupDm += dmi;
          if (sp.individualIntake) D.intake.push({ group: g.id, id: a.id, date: d, dmi: r2(dmi, 2), asfed: r2(dmi / ration.dm, 2) });
        }
        const eaten = groupDm / ration.dm;                       // kg as fed
        const putIn = Math.ceil(eaten * (1.06 + R() * 0.05) * 2) / 2;
        const left = Math.max(0, r2(putIn - eaten, 1));
        const am = Math.round(putIn * 0.5 * 2) / 2;
        D.feed.push({ group: g.id, date: d, amIn: am, amLeft: r2(left * 0.35, 1), amBy: R.pick(pairs), pmIn: r2(putIn - am, 1), pmLeft: r2(left * 0.65, 1), pmBy: R.pick(pairs),
          note: t === 0 ? "Start of adaptation" : t === 14 && g.species !== "pigs" ? "Full ration from today" : t === 23 ? "New bag batch opened" : "" });
      }
      if (g.species === "pigs") list.forEach((a) => { if (!a.dies) D.backfat.push({ group: g.id, id: a.id, date: FA.START, p2: r2(a.bf0, 1) }, { group: g.id, id: a.id, date: FA.addDays(FA.START, 49), p2: r2(a.bf0 + 4.2 + (a.adg - 0.89) * 6 + R.norm(0, 0.8), 1) }); });
      // processing at arrival
      list.forEach((a) => D.processing.push({ group: g.id, id: a.id, date: FA.START, weight: r2(a.bw0, 1),
        done: Object.fromEntries(sp.treatments.map((tr, k) => [tr, k < 3 ? true : R() < 0.6])) }));
    }
    // health records
    D.health.push(
      { group: "g1", id: "DM 26117", date: FA.addDays(FA.START, 29), symptoms: "Off feed at morning feeding, standing alone, pale eyelids (FAMACHA 4)", treatment: "Dewormer (oral), rumen stimulant drench", outcome: "Ate a little in the afternoon", by: "Demo farmer & Sipho" },
      { group: "g1", id: "DM 26117", date: FA.addDays(FA.START, 31), symptoms: "Still eating less, lost 1.5 kg in a week", treatment: "Moved to sick pen, hay + water with electrolytes", outcome: "Drinking well, watching", by: "Lindi & Pieter" },
      { group: "g2", id: "UP 25104", date: FA.addDays(FA.START, 20), symptoms: "Limping on left front leg", treatment: "Hoof trimmed, zinc sulphate foot bath", outcome: "Walking better next day", by: "Naledi & Kgosi" },
      { group: "g3", id: "BN 2443", date: FA.addDays(FA.START, 16), symptoms: "Coughing, nasal discharge, 40.1 °C", treatment: "Long-acting antibiotic (vet), anti-inflammatory", outcome: "Temperature normal after 2 days", by: "Anri & Thabo" },
      { group: "g4", id: "HF 1243", date: FA.addDays(FA.START, 35), symptoms: "Clots in milk, right hind quarter hard and warm. SCC jumped.", treatment: "Mastitis tube x3 milkings, milk withheld 4 days", outcome: "Milk clear after 5 days", by: "Demo farmer & Naledi" },
      { group: "g4", id: "HF 1299", date: FA.addDays(FA.START, 21), symptoms: "Lame, score 3", treatment: "Hoof block, trimmed", outcome: "Score 2 after a week", by: "Lindi & Pieter" },
      { group: "g5", id: "P321", date: FA.addDays(FA.START, 30), symptoms: "Paddling on its side, not getting up", treatment: "Vet called, penicillin", outcome: "Died next morning", by: "Anri & Thabo" });
    // daily observations (morning + afternoon), group 1 in full, others now and then
    const R2 = rng(77);
    const behav = ["All good, everyone eating", "Calm, lying in the shade", "Lively and eating", "Grouped under the roof - cold wind", "Eating well, a few lying down"];
    const water = ["Clean", "Cleaned and refilled", "Cleanish - grass floating", "Clean, trough scrubbed"];
    const dung = ["Normal pellets", "Majority score 1, a few score 2", "Slightly soft after new batch", "Normal"];
    const penC = ["Cleaned", "Dry, cleaned under feeder", "Wet near trough - cleaned", "Clean"];
    const weather = ["Sunny, 24 °C", "Cloudy, 17 °C", "Windy, cold 9 °C", "Light rain, 14 °C", "Hot, 31 °C - extra water checked"];
    for (const g of FA.GROUPS) for (let t = 0; t < FA.DAYS; t++) {
      if (g.id !== "g1" && t % 3) continue;
      D.obs.push({ group: g.id, date: FA.addDays(FA.START, t), session: "Morning", behaviour: R2.pick(behav), water: R2.pick(water), dung: R2.pick(dung), pen: R2.pick(penC), weather: R2.pick(weather), notes: "", by: R2.pick(pairs) });
      if (g.id === "g1") D.obs.push({ group: g.id, date: FA.addDays(FA.START, t), session: "Afternoon", behaviour: R2.pick(behav), water: R2.pick(water), dung: R2.pick(dung), pen: R2.pick(penC), weather: R2.pick(weather), notes: t === 29 ? "DM 26117 not interested in feed - see sick records" : "", by: R2.pick(pairs) });
    }
    return D;
  }

  // ------------------------------------------------------------ captures from the demo user (kept on this device)
  const KEY = "feedalot_demo_v1";
  FA.loadCaptures = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } };
  FA.saveCapture = (c) => { const all = FA.loadCaptures(); all.push({ ...c, uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now() }); localStorage.setItem(KEY, JSON.stringify(all)); FA.rebuild(); };
  FA.deleteCapture = (uid) => { localStorage.setItem(KEY, JSON.stringify(FA.loadCaptures().filter((c) => c.uid !== uid))); FA.rebuild(); };
  FA.resetDemo = () => { localStorage.removeItem(KEY); FA.rebuild(); };

  FA.rebuild = () => {
    const D = generate();
    for (const c of FA.loadCaptures()) {
      const row = { ...c, by: c.by || FA.USER.name, mine: true };
      // what you capture replaces the made-up entry for the same animal (or group) and day
      const same = (x) => x.group === c.group && x.date === c.date && (c.id ? x.id === c.id : true);
      if (c.type === "weigh") { D.weighs = D.weighs.filter((x) => !same(x)); D.weighs.push(row); }
      else if (c.type === "feed") { D.feed = D.feed.filter((x) => !same(x)); D.feed.push(row); }
      else if (c.type === "milk") { D.milk = D.milk.filter((x) => !same(x)); D.milk.push(row); }
      else if (c.type === "backfat") { D.backfat = D.backfat.filter((x) => !same(x)); D.backfat.push(row); }
      else if (c.type === "health") D.health.push(row);
      else if (c.type === "obs") D.obs.push(row);
      else if (c.type === "processing") D.processing.push(row);
      else if (c.type === "death") D.deaths.push(row);
    }
    FA.data = D;
    FA.cache = {};
  };

  // ------------------------------------------------------------ maths
  // least squares: y ~ X (X already has the 1 column); returns coefficients
  function ols(X, y) {
    const k = X[0].length, A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
    X.forEach((row, i) => { for (let a = 0; a < k; a++) { for (let b = 0; b < k; b++) A[a][b] += row[a] * row[b]; A[a][k] += row[a] * y[i]; } });
    for (let c = 0; c < k; c++) {                    // Gauss-Jordan
      let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      if (Math.abs(A[c][c]) < 1e-12) return null;
      for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map((row, i) => row[k] / A[i][i]);
  }
  FA.ols = ols;
  // slope of weight on days (the standard ADG for a feed-efficiency test)
  function slope(points) {
    if (points.length < 2) return null;
    const mx = mean(points.map((p) => p[0])), my = mean(points.map((p) => p[1]));
    const sxx = points.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
    return sxx ? points.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx : null;
  }
  // Student t distribution: two-sided p via the regularised incomplete beta function
  function betacf(a, b, x) {
    let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((a - 1 + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break;
    }
    return h;
  }
  function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const v of c) s += v / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function ibeta(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
  FA.tP = (t, df) => ibeta(df / 2, 0.5, df / (df + t * t));
  FA.welch = (a, b) => {
    if (a.length < 2 || b.length < 2) return null;
    const va = sd(a) ** 2 / a.length, vb = sd(b) ** 2 / b.length;
    const t = (mean(a) - mean(b)) / Math.sqrt(va + vb), df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
    return { t, df, p: FA.tP(t, df), diff: mean(a) - mean(b) };
  };
  FA.pText = (p) => (p === null || p === undefined ? "–" : p < 0.001 ? "< 0.001" : p.toFixed(3));

  // ------------------------------------------------------------ per group analysis (cached)
  FA.analyse = (gid) => {
    if (FA.cache[gid]) return FA.cache[gid];
    const g = FA.group(gid), sp = FA.SPECIES[g.species], D = FA.data, ration = RATIONS[g.ration];
    const pricePerKg = rationCost(ration);
    const animals = Object.values(D.animals).filter((a) => a.group === gid);
    const dead = new Set(D.deaths.filter((x) => x.group === gid).map((x) => x.id));
    const weighs = D.weighs.filter((w) => w.group === gid).sort((a, b) => a.date.localeCompare(b.date));
    const dates = [...new Set(weighs.map((w) => w.date))].sort();
    const rows = animals.map((a) => {
      const ws = weighs.filter((w) => w.id === a.id);
      const pts = ws.map((w) => [FA.daysBetween(FA.START, w.date), w.weight]);
      const first = ws[0], last = ws[ws.length - 1], prev = ws[ws.length - 2];
      const adg = slope(pts);
      const interval = last && prev ? (last.weight - prev.weight) / Math.max(1, FA.daysBetween(prev.date, last.date)) : null;
      const r = { id: a.id, eid: a.eid, pen: a.pen, sex: a.sex, dead: dead.has(a.id), start: first?.weight ?? null, now: last?.weight ?? null, lastDate: last?.date,
        gain: first && last ? last.weight - first.weight : null, adg, interval, weighs: ws.length, bcs: [...ws].reverse().find((w) => w.bcs)?.bcs ?? null,
        famacha: [...ws].reverse().find((w) => w.famacha)?.famacha ?? null, mid: pts.length ? mean(pts.map((p) => p[1])) : null };
      if (sp.individualIntake) {
        const it = D.intake.filter((x) => x.id === a.id);
        r.dmi = mean(it.map((x) => x.dmi)); r.asfed = mean(it.map((x) => x.asfed));
        r.fcr = r.adg > 0 && r.dmi ? r.dmi / r.adg : null;
        r.costGain = r.adg > 0 && r.asfed ? r.asfed * pricePerKg / r.adg : null;
      }
      if (sp.milk) {
        const m = D.milk.filter((x) => x.id === a.id), last7 = m.filter((x) => x.date > FA.addDays(FA.TODAY, -7));
        const fats = m.filter((x) => x.fat), sccs = m.filter((x) => x.scc);
        r.milk = mean(last7.map((x) => x.am + x.pm)); r.fat = fats.length ? fats[fats.length - 1].fat : null; r.prot = fats.length ? fats[fats.length - 1].prot : null;
        r.scc = sccs.length ? sccs[sccs.length - 1].scc : null; r.dim = m.length ? m[m.length - 1].dim : null;
        r.ecm = r.milk && r.fat && r.prot ? r.milk * (0.327 + 12.95 * r.fat / 100 + 7.65 * r.prot / 100) : null;
        r.fe = r.ecm && r.dmi ? r.ecm / mean(D.intake.filter((x) => x.id === a.id && x.date > FA.addDays(FA.TODAY, -7)).map((x) => x.dmi)) : null;
        r.parity = FA.data.animals[a.id].parity;
      }
      if (sp.backfat) { const bf = D.backfat.filter((x) => x.id === a.id).sort((x, y) => x.date.localeCompare(y.date)); r.p2 = bf.length ? bf[bf.length - 1].p2 : null; }
      r.toTarget = g.target && r.adg > 0.01 && r.now ? Math.max(0, (g.target - r.now) / r.adg) : null;
      return r;
    });
    const live = rows.filter((r) => !r.dead);
    // RFI: DMI explained by metabolic mid-weight and ADG (dairy: + ECM); RFI = actual - expected
    let rfiModel = null;
    if (sp.individualIntake) {
      const ok = live.filter((r) => r.dmi && r.adg !== null && r.mid && (!sp.milk || r.ecm));
      const X = ok.map((r) => (sp.milk ? [1, r.mid ** 0.75, r.ecm, r.adg] : [1, r.mid ** 0.75, r.adg]));
      const b = ok.length > 6 ? ols(X, ok.map((r) => r.dmi)) : null;
      if (b) {
        ok.forEach((r, i) => { r.expected = X[i].reduce((s, x, j) => s + x * b[j], 0); r.rfi = r.dmi - r.expected; });
        const res = ok.map((r) => r.rfi), sst = ok.reduce((s, r) => s + (r.dmi - mean(ok.map((x) => x.dmi))) ** 2, 0);
        rfiModel = { b, r2: 1 - res.reduce((s, x) => s + x * x, 0) / sst, n: ok.length, sd: sd(res),
          terms: sp.milk ? ["intercept", "MBW (kg^0.75)", "ECM (kg/d)", "ADG (kg/d)"] : ["intercept", "MBW (kg^0.75)", "ADG (kg/d)"] };
        const sorted = [...ok].sort((x, y) => x.rfi - y.rfi);
        sorted.forEach((r, i) => { r.rfiClass = i < sorted.length / 3 ? "efficient" : i >= (2 * sorted.length) / 3 ? "inefficient" : "average"; });
      }
    }
    // group feed
    const feed = D.feed.filter((f) => f.group === gid).sort((a, b) => a.date.localeCompare(b.date));
    const eatenByDay = feed.map((f) => ({ date: f.date, putIn: (f.amIn || 0) + (f.pmIn || 0), left: (f.amLeft || 0) + (f.pmLeft || 0) }))
      .map((x) => ({ ...x, eaten: x.putIn - x.left }));
    const headDays = feed.reduce((s, f) => s + animals.filter((a) => !(dead.has(a.id) && FA.data.deaths.find((x) => x.id === a.id).date <= f.date)).length, 0);
    const totalFed = eatenByDay.reduce((s, x) => s + x.eaten, 0);
    const totalDm = totalFed * ration.dm;
    const totalGain = live.reduce((s, r) => s + (r.gain || 0), 0);
    const adgs = live.map((r) => r.adg).filter((v) => v !== null);
    const nowW = live.map((r) => r.now).filter(Boolean);
    const herd = {
      head: live.length, dead: dead.size, start: mean(live.map((r) => r.start).filter(Boolean)), now: mean(nowW), adg: mean(adgs), adgSd: sd(adgs),
      cv: mean(nowW) ? sd(nowW) / mean(nowW) * 100 : null, adgCv: mean(adgs) ? sd(adgs) / Math.abs(mean(adgs)) * 100 : null,
      dmiHead: headDays ? totalDm / headDays : null, asfedHead: headDays ? totalFed / headDays : null, totalFed, totalDm, totalGain,
      fcr: totalGain > 0 ? totalDm / totalGain : null, costFeed: totalFed * pricePerKg, pricePerKg,
      costGain: totalGain > 0 ? totalFed * pricePerKg / totalGain : null, days: FA.DAYS, refusalPct: mean(eatenByDay.map((x) => x.putIn ? x.left / x.putIn * 100 : 0)),
      toTarget: g.target ? median(live.map((r) => r.toTarget).filter((v) => v !== null)) : null,
    };
    herd.dmiPctBw = herd.dmiHead && herd.now ? herd.dmiHead / mean([herd.start, herd.now]) * 100 : null;
    if (sp.milk) {   // milking cows: efficiency is milk per kg feed, not feed per kg of body weight
      herd.fcr = null; herd.costGain = null;
      herd.milk = mean(live.map((r) => r.milk).filter(Boolean)); herd.ecm = mean(live.map((r) => r.ecm).filter(Boolean));
      herd.fat = mean(live.map((r) => r.fat).filter(Boolean)); herd.prot = mean(live.map((r) => r.prot).filter(Boolean));
      herd.scc = mean(live.map((r) => r.scc).filter(Boolean)); herd.fe = mean(live.map((r) => r.fe).filter(Boolean));
      herd.iofc = herd.milk && herd.asfedHead ? herd.milk * g.milkPrice - herd.asfedHead * pricePerKg : null;   // income over feed cost per cow per day
    }
    if (sp.backfat) herd.p2 = mean(live.map((r) => r.p2).filter(Boolean));
    // weekly means for charts
    const weekly = dates.map((d) => {
      const w = weighs.filter((x) => x.date === d && !dead.has(x.id));
      return { date: d, weight: mean(w.map((x) => x.weight)), famacha: mean(w.map((x) => x.famacha).filter(Boolean)), bcs: mean(w.map((x) => x.bcs).filter(Boolean)), n: w.length };
    });
    weekly.forEach((w, i) => { w.adg = i ? (w.weight - weekly[i - 1].weight) / FA.daysBetween(weekly[i - 1].date, w.date) : null; });
    const weeklyFcr = weekly.map((w, i) => {
      if (!i) return null;
      const fed = eatenByDay.filter((x) => x.date >= weekly[i - 1].date && x.date < w.date).reduce((s, x) => s + x.eaten, 0) * ration.dm;
      const gain = (w.weight - weekly[i - 1].weight) * w.n;
      return gain > 0 ? fed / gain : null;
    });
    // flags: what needs a look
    const flags = [];
    const medAdg = median(adgs), mad = median(adgs.map((v) => Math.abs(v - medAdg))) * 1.4826 || null;
    live.forEach((r) => {
      const lossKg = r.interval !== null ? -r.interval * 7 : 0;
      if (lossKg > ({ sheep: 1, pigs: 1.5, beef: 8, dairy: 20 }[g.species] || 1)) flags.push({ id: r.id, level: "hi", text: `lost ${FA.round(-r.interval * FA.daysBetween(FA.addDays(r.lastDate, -7), r.lastDate), 1)} kg since the last weighing` });
      if (mad && r.adg !== null && Math.abs(r.adg - medAdg) / mad >= 3 && Math.abs(r.adg - medAdg) / Math.abs(medAdg) >= 0.2)
        flags.push({ id: r.id, level: r.adg < medAdg ? "hi" : "lo", text: `ADG ${FA.round(r.adg, 3)} kg/d - ${r.adg < medAdg ? "well below" : "well above"} the group (${FA.round(medAdg, 3)})` });
      if (r.famacha >= 4) flags.push({ id: r.id, level: "hi", text: `FAMACHA ${r.famacha} - check for worms / anaemia` });
      if (r.scc > 400000) flags.push({ id: r.id, level: "hi", text: `SCC ${Math.round(r.scc / 1000)}k - possible mastitis` });
      if (r.rfi !== undefined && rfiModel && r.rfi > 2 * rfiModel.sd) flags.push({ id: r.id, level: "lo", text: `eats ${FA.round(r.rfi, 2)} kg DM/day more than expected (RFI)` });
      if (r.weighs < 2) flags.push({ id: r.id, level: "lo", text: "only one weighing so far" });
    });
    D.deaths.filter((x) => x.group === gid).forEach((x) => flags.push({ id: x.id, level: "hi", text: `died ${x.date}: ${x.cause}` }));
    const out = { g, sp, ration, rows, live, herd, weekly, weeklyFcr, eatenByDay, flags, rfiModel, dates };
    FA.cache[gid] = out;
    return out;
  };

  FA.rebuild();
})();

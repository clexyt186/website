/* Small SVG charts - no libraries, work offline, readable on dark backgrounds. */
(function () {
  "use strict";
  const EG = window.EG;
  const PALETTE = ["#38c97f", "#9be6bd", "#f3c552", "#6fb3ff", "#c99bff", "#ff9f7a", "#7fd6d0", "#d9e37a",
    "#ff7fae", "#b4c2b8", "#4fa36f", "#ffd38a", "#8bb4ff", "#e0a0ff"];
  EG.palette = (i) => PALETTE[i % PALETTE.length];

  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }

  function frame(labels, ymin, ymax, opts) {
    const W = 760, H = opts.height || 280, L = 52, R = 14, T = 14, B = 42;
    const pw = W - L - R, ph = H - T - B;
    const n = Math.max(1, labels.length);
    const x = (i) => L + (n === 1 ? pw / 2 : (i * pw) / (n - 1));
    const y = (v) => T + ph - ((v - ymin) / (ymax - ymin || 1)) * ph;
    let g = `<g class="grid">`;
    for (let k = 0; k <= 4; k++) {
      const v = ymin + ((ymax - ymin) * k) / 4, yy = y(v);
      g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end">${EG.fmt(+v.toFixed(2), 2)}</text>`;
    }
    g += `</g>`;
    const step = Math.max(1, Math.ceil(n / 9));
    let xl = "";
    labels.forEach((lb, i) => {
      if (i % step === 0 || i === n - 1) xl += `<text x="${x(i)}" y="${H - 16}" text-anchor="middle">${EG.esc(lb)}</text>`;
    });
    const axis = `<line class="axis" x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}"/>`;
    return { W, H, L, R, T, B, pw, ph, x, y, head: g + axis + xl };
  }

  /** series: [{name, values: [number|null]}], labels: [string] */
  EG.lineChart = (labels, series, opts = {}) => {
    const all = series.flatMap((s) => s.values).filter((v) => v !== null && v !== undefined && !Number.isNaN(v));
    if (!all.length) return `<p class="dim">No data for this period yet.</p>`;
    const ymin = opts.zero === false ? Math.min(...all) * 0.95 : 0;
    const ymax = niceMax(Math.max(...all) * 1.05);
    const f = frame(labels, ymin, ymax, opts);
    let body = "";
    series.forEach((s, si) => {
      const col = s.color || EG.palette(si);
      let d = "", dots = "";
      s.values.forEach((v, i) => {
        if (v === null || v === undefined || Number.isNaN(v)) return;
        d += (d && s.values[i - 1] !== null && s.values[i - 1] !== undefined ? "L" : "M") + f.x(i) + "," + f.y(v);
        dots += `<circle cx="${f.x(i)}" cy="${f.y(v)}" r="3.2" fill="${col}"><title>${EG.esc(s.name)} - ${EG.esc(labels[i])}: ${EG.fmt(v)}${opts.unit ? " " + opts.unit : ""}</title></circle>`;
      });
      body += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round"/>${dots}`;
    });
    const legend = series.length > 1 ? `<div class="legend">${series.map((s, i) => `<span><i style="background:${s.color || EG.palette(i)}"></i>${EG.esc(s.name)}</span>`).join("")}</div>` : "";
    return `<svg class="chart" viewBox="0 0 ${f.W} ${f.H}" role="img" aria-label="${EG.esc(opts.title || "chart")}">${f.head}${body}</svg>${legend}`;
  };

  EG.barChart = (labels, values, opts = {}) => {
    const vals = values.filter((v) => v !== null && v !== undefined);
    if (!vals.length) return `<p class="dim">No data for this period yet.</p>`;
    const ymax = niceMax(Math.max(...vals) * 1.05);
    const f = frame(labels, 0, ymax, opts);
    const n = labels.length, bw = Math.max(3, Math.min(34, (f.pw / Math.max(1, n)) * 0.68));
    let body = "";
    values.forEach((v, i) => {
      if (v === null || v === undefined) return;
      const cx = n === 1 ? f.L + f.pw / 2 : f.L + (i * f.pw) / (n - 1);
      body += `<rect x="${cx - bw / 2}" y="${f.y(v)}" width="${bw}" height="${f.T + f.ph - f.y(v)}" rx="3" fill="${(opts.colors && opts.colors[i]) || opts.color || "#1f9a5a"}"><title>${EG.esc(labels[i])}: ${EG.fmt(v)}${opts.unit ? " " + opts.unit : ""}</title></rect>`;
    });
    return `<svg class="chart" viewBox="0 0 ${f.W} ${f.H}" role="img" aria-label="${EG.esc(opts.title || "chart")}">${f.head}${body}</svg>`;
  };

  /** horizontal bars for comparing treatments */
  EG.hbarChart = (rows, opts = {}) => {
    const vals = rows.map((r) => r.value).filter((v) => v !== null && v !== undefined);
    if (!vals.length) return `<p class="dim">No data for this period yet.</p>`;
    const max = niceMax(Math.max(...vals) * 1.05);
    const W = 760, rowH = 30, L = 90, R = 70, H = rows.length * rowH + 10;
    let body = "";
    rows.forEach((r, i) => {
      const y = 5 + i * rowH;
      const w = r.value ? ((W - L - R) * r.value) / max : 0;
      body += `<text x="${L - 10}" y="${y + 19}" text-anchor="end">${EG.esc(r.label)}</text>
        <rect x="${L}" y="${y + 5}" width="${W - L - R}" height="18" rx="4" fill="#1a211c"/>
        <rect x="${L}" y="${y + 5}" width="${w}" height="18" rx="4" fill="${r.color || "#38c97f"}"><title>${EG.esc(r.label)}: ${EG.fmt(r.value)}</title></rect>
        <text x="${L + w + 8}" y="${y + 19}" style="fill:#f1f5f2">${r.value === null || r.value === undefined ? "–" : EG.fmt(r.value)}</text>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${EG.esc(opts.title || "chart")}">${body}</svg>`;
  };
})();

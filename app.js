/* Cao's Livestock Market: a static site over the JSON files market_build.py writes to data/. No libraries. */
"use strict";

const DATA = "data/";
const cache = new Map();
const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");
const tip = $("#tip");
let META = null, MARKET = null, ROWS = null, BYID = null, SECTIONS = null, SEC = null, FAMILIES = null;

/* ------------------------------------------------------------------ loading */
function getJSON(name) {
  if (!cache.has(name)) {
    cache.set(name, fetch(DATA + name, { cache: "no-cache" }).then(r => {
      if (!r.ok) throw new Error(r.status + " " + name);
      return r.json();
    }).catch(e => { cache.delete(name); throw e; }));
  }
  return cache.get(name);
}
async function loadIndex() {
  if (ROWS) return;
  const [meta, idx, mk] = await Promise.all([getJSON("meta.json"), getJSON("index.json"), getJSON("market.json")]);
  META = meta; MARKET = mk;
  ROWS = idx.rows.map(r => { const o = {}; idx.fields.forEach((f, i) => o[f] = r[i]); o.lname = String(o.name).toLowerCase(); return o; });
  BYID = new Map(ROWS.map(r => [r.id, r]));
  SECTIONS = mk.sections || []; FAMILIES = mk.families || [];
  SEC = Object.fromEntries(SECTIONS.map(s => [s.key, s]));
  const t = new Date(META.latest_snapshot || META.latest_hour);
  $("#updated").textContent = "Prices from " + fmtDateTime(t) + (META.latest_source === "umbral" ? " (Umbral Market scan)" : "");
}

/* ------------------------------------------------------------------ formatting */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = new Intl.NumberFormat("en-GB");
const num = n => n == null ? "–" : nf.format(Math.round(n));
function compact(n) {
  if (n == null) return "–";
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "M";
  if (a >= 1e4) return (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + "K";
  return nf.format(Math.round(n));
}
/* copper to the game's own coins: 12● 34● 56● */
function money(c) {
  if (c == null || isNaN(c)) return '<span class="faint">–</span>';
  c = Math.round(c);
  const neg = c < 0; c = Math.abs(c);
  const g = Math.floor(c / 10000), s = Math.floor(c / 100) % 100, cp = c % 100;
  const parts = [];
  if (g) parts.push(nf.format(g) + '<i class="coin g" title="gold"></i>');
  if (s && g < 1000) parts.push(s + '<i class="coin s" title="silver"></i>');
  if (cp && !g) parts.push(cp + '<i class="coin c" title="copper"></i>');
  if (!parts.length) parts.push('0<i class="coin c" title="copper"></i>');
  return `<span class="money" aria-label="${moneyText(neg ? -c : c)}">${neg ? "−" : ""}${parts.join("")}</span>`;
}
function moneyText(c) {
  if (c == null) return "–";
  c = Math.round(c);
  const g = Math.floor(Math.abs(c) / 10000), s = Math.floor(Math.abs(c) / 100) % 100, cp = Math.abs(c) % 100;
  if (g >= 100) return nf.format(g) + "g";
  if (g) return g + "g" + (s ? " " + s + "s" : "");
  if (s) return s + "s" + (cp ? " " + cp + "c" : "");
  return cp + "c";
}
function pct(x, digits = 1) {
  if (x == null || !isFinite(x)) return '<span class="flat">–</span>';
  const cls = x > 0.05 ? "up" : x < -0.05 ? "down" : "flat";
  const arrow = x > 0.05 ? "▲" : x < -0.05 ? "▼" : "";
  const v = Math.abs(x) >= 1000 ? compact(Math.abs(x)) : Math.abs(x).toFixed(Math.abs(x) >= 100 ? 0 : digits);
  return `<span class="${cls}">${arrow ? arrow + " " : ""}${x < -0.05 ? "−" : x > 0.05 ? "+" : ""}${v}%</span>`;
}
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const fmtDay = d => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const fmtDateTime = d => d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function ago(d) {
  const m = Math.round((Date.now() - d) / 60000);
  if (m < 60) return m + " minutes ago";
  const h = Math.round(m / 60);
  return h < 48 ? h + (h === 1 ? " hour ago" : " hours ago") : Math.round(h / 24) + " days ago";
}
const iconUrl = (icon, size = "medium") => icon ? `https://wow.zamimg.com/images/wow/icons/${size}/${encodeURIComponent(icon)}.jpg` : "";
function icon(r, lg = false) {
  const q = r.q ?? r.quality ?? 1;
  const u = iconUrl(r.icon, lg ? "large" : "medium");
  const cls = `ico b${q}${lg ? " lg" : ""}`;
  return u ? `<img class="${cls}" src="${u}" alt="" loading="lazy" onerror="this.removeAttribute('src')">` : `<span class="${cls}"></span>`;
}
function itemLink(r, extra = "") {
  if (!r) return '<span class="faint">Unknown item</span>';
  const q = r.q ?? r.quality ?? 1;
  return `<a class="item" href="#/item/${r.id}" data-tip-id="${r.id}">${icon(r)}<span class="nm q${q}">${esc(r.name)}</span>${extra}</a>`;
}
function flagsFor(r) {
  const t = [];
  if (r.flags & 1) t.push('<span class="flag" title="A trend alert is firing">Alert</span>');
  if (r.flags & 2) t.push('<span class="flag" title="Has a weekly buy and sell cycle">Cycle</span>');
  if (r.flags & 4) t.push('<span class="flag" title="Named in recent news">News</span>');
  return t.join("");
}
/* the in-game style tooltip for any item name on the page */
function itemTip(r) {
  const s = SEC?.[r.sec];
  return `<div class="t-name q${r.q ?? 1}">${esc(r.name)}</div>` +
    (s ? `<div class="k">${esc(s.name)}</div>` : "") +
    (r.ilvl ? `<div>Item Level ${r.ilvl}</div>` : "") + (r.req ? `<div>Requires Level ${r.req}</div>` : "") +
    `<div style="margin-top:6px">Price ${money(r.p6 ?? r.now)}</div>` +
    `<div class="k">24 hours ${pct(r.chg24)}, 7 days ${pct(r.chg7)}</div>` +
    (r.vendor ? `<div class="t-yellow">Sell Price: ${money(r.vendor)}</div>` : "");
}
document.addEventListener("pointerover", e => {
  const a = e.target.closest && e.target.closest("[data-tip-id]");
  if (!a || !BYID) return;
  const r = BYID.get(+a.dataset.tipId);
  if (!r) return;
  const rect = a.getBoundingClientRect();
  showTip(itemTip(r), rect.right + window.scrollX, rect.top + window.scrollY + rect.height + 8, true);
  a.addEventListener("pointerleave", hideTip, { once: true });
});

/* ------------------------------------------------------------------ charts (SVG, no libraries) */
function niceTicks(lo, hi, n = 5) {
  if (!(hi > lo)) { hi = lo + 1; }
  const span = hi - lo, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function logTicks(lo, hi) {
  const out = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++)
    for (const m of [1, 2, 5]) { const v = m * Math.pow(10, e); if (v >= lo && v <= hi) out.push(v); }
  return out.length >= 2 ? out : [lo, hi];
}
function svgEl(tag, attrs = {}) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
function showTip(html, x, y, below = false) {
  tip.innerHTML = html; tip.style.display = "block";
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let left = x + 14, top = below ? y : y - h - 10;
  if (left + w > window.scrollX + document.documentElement.clientWidth - 8) left = x - w - 14;
  if (top < window.scrollY + 60) top = y + 16;
  tip.style.left = left + "px"; tip.style.top = top + "px";
}
const hideTip = () => { tip.style.display = "none"; };

/* Line chart over time. xs: ms timestamps; series: [{name, y:[], alt:[] (dashed points)}]; band: {lo, hi}. */
function lineChart(el, { xs, series, band, height = 260, yFmt = moneyText, tipFmt, log = false, xDaily = false, zero = false }) {
  const ok = v => v != null && (v > 0 || (zero && v === 0));   // -1 = no snapshot (bridged), null = gap
  el.innerHTML = "";
  el.classList.add("chart");
  const W = el.clientWidth || 600, H = height, m = { l: 62, r: 14, t: 10, b: 26 };
  const vals = [];
  series.forEach(s => s.y.forEach(v => v != null && v > 0 && vals.push(v)));
  if (band) [band.lo, band.hi].forEach(a => a.forEach(v => v != null && v > 0 && vals.push(v)));
  if (!vals.length) { el.innerHTML = '<div class="empty">No prices in this range.</div>'; return; }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (zero && !log) lo = 0;
  if (lo === hi) { lo *= 0.9; hi *= 1.1; }
  const pad = (hi - lo) * 0.06;
  let ticks, y;
  if (log) {
    lo = lo / 1.15; hi = hi * 1.15;
    ticks = logTicks(lo, hi);
    const a = Math.log(lo), b = Math.log(hi);
    y = v => m.t + (H - m.t - m.b) * (1 - (Math.log(v) - a) / (b - a));
  } else {
    lo = zero ? 0 : Math.max(0, lo - pad); hi = hi + pad;
    ticks = niceTicks(lo, hi, 5); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    y = v => m.t + (H - m.t - m.b) * (1 - (v - lo) / (hi - lo));
  }
  const x0 = xs[0], x1 = xs[xs.length - 1] === x0 ? x0 + 1 : xs[xs.length - 1];
  const x = t => m.l + (W - m.l - m.r) * (t - x0) / (x1 - x0);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img" });
  const g = svgEl("g", { class: "grid" }), ax = svgEl("g", { class: "axis" });
  ticks.forEach(v => {
    g.appendChild(svgEl("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
    const t = svgEl("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }); t.textContent = yFmt(v); ax.appendChild(t);
  });
  // x ticks: day boundaries, thinned to fit
  const days = [];
  const dayMs = 86400000;
  for (let t = Math.ceil(x0 / dayMs) * dayMs; t <= x1; t += dayMs) days.push(t);
  const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor((W - m.l - m.r) / 70))));
  days.forEach((t, i) => {
    if (i % every) return;
    const d = new Date(t);
    const lab = svgEl("text", { x: x(t), y: H - 6, "text-anchor": "middle" });
    lab.textContent = xDaily || days.length > 8 ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
      : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
    ax.appendChild(lab);
  });
  svg.appendChild(g);
  svg.appendChild(svgEl("line", { class: "baseline", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
  svg.appendChild(ax);
  if (band) {
    // band: one polygon per run of points with both ends
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const top = run.map(i => `${x(xs[i])},${y(band.hi[i])}`), bot = run.slice().reverse().map(i => `${x(xs[i])},${y(band.lo[i])}`);
        svg.appendChild(svgEl("polygon", { class: "band", points: top.concat(bot).join(" ") }));
      }
      run = [];
    };
    xs.forEach((_, i) => (band.lo[i] > 0 && band.hi[i] > 0) ? run.push(i) : flush()); flush();
  }
  series.forEach(s => {
    let d = "", dAlt = "", prev = null;
    s.y.forEach((v, i) => {
      if (v === -1) return;                       // no snapshot that hour: bridge the gap
      if (!ok(v)) { prev = null; return; }
      const alt = s.alt && (s.alt[i] || (prev != null && s.alt[prev]));
      const pt = `${x(xs[i]).toFixed(1)},${y(v).toFixed(1)}`;
      if (alt) { dAlt += (prev == null ? "M" : `M${x(xs[prev]).toFixed(1)},${y(s.y[prev]).toFixed(1)}L`) + pt; }
      else d += (prev == null || (s.alt && s.alt[prev]) ? "M" : "L") + pt;
      prev = i;
    });
    svg.appendChild(svgEl("path", { class: "line", d }));
    if (dAlt) svg.appendChild(svgEl("path", { class: "line alt", d: dAlt }));
    // a lone point would be invisible as a path: dot it
    const near = (i, step) => { let j = i + step; while (s.y[j] === -1) j += step; return s.y[j]; };
    s.y.forEach((v, i) => {
      if (ok(v) && !ok(near(i, -1)) && !ok(near(i, 1))) svg.appendChild(svgEl("circle", { class: "dot", cx: x(xs[i]), cy: y(v), r: 3 }));
    });
  });
  // end dot
  const s0 = series[0];
  const li = s0.y.map((v, i) => ok(v) ? i : -1).filter(i => i >= 0).pop();
  if (li != null) svg.appendChild(svgEl("circle", { class: "dot", cx: x(xs[li]), cy: y(s0.y[li]), r: 4 }));
  // hover layer
  const cross = svgEl("line", { class: "cross", y1: m.t, y2: H - m.b, x1: 0, x2: 0, visibility: "hidden" });
  const hov = svgEl("circle", { class: "dot", r: 4.5, cx: 0, cy: 0, visibility: "hidden" });
  svg.appendChild(cross); svg.appendChild(hov);
  const hit = svgEl("rect", { class: "hit", x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, tabindex: 0 });
  svg.appendChild(hit);
  const pick = clientX => {
    const r = svg.getBoundingClientRect();
    const px = (clientX - r.left) * W / r.width;
    const t = x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0);
    let best = 0, bd = Infinity;
    xs.forEach((tt, i) => { const d = Math.abs(tt - t); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const show = (i, pageX, pageY) => {
    cross.setAttribute("x1", x(xs[i])); cross.setAttribute("x2", x(xs[i]));
    const v = s0.y[i];
    if (ok(v)) { hov.setAttribute("cx", x(xs[i])); hov.setAttribute("cy", y(v)); hov.setAttribute("visibility", "visible"); }
    else hov.setAttribute("visibility", "hidden");
    cross.setAttribute("visibility", "visible");
    showTip(tipFmt ? tipFmt(i) : `<div class="k">${fmtDateTime(new Date(xs[i]))}</div><div class="v">${v > 0 ? money(v) : "Not listed"}</div>`, pageX, pageY);
  };
  let focusI = xs.length - 1;
  hit.addEventListener("pointermove", e => show(focusI = pick(e.clientX), e.pageX, e.pageY));
  hit.addEventListener("pointerleave", () => { hideTip(); cross.setAttribute("visibility", "hidden"); hov.setAttribute("visibility", "hidden"); });
  hit.addEventListener("keydown", e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    focusI = Math.max(0, Math.min(xs.length - 1, focusI + (e.key === "ArrowRight" ? 1 : -1)));
    const r = svg.getBoundingClientRect();
    show(focusI, r.left + window.scrollX + x(xs[focusI]) * r.width / W, r.top + window.scrollY + 20);
    e.preventDefault();
  });
  hit.addEventListener("blur", hideTip);
  el.appendChild(svg);
}

/* Diverging bars around zero: [{label, value, n}] */
function barChart(el, bars, { height = 170, fmt = v => (v > 0 ? "+" : "") + v.toFixed(1) + "%", tipLabel = b => b.label } = {}) {
  el.innerHTML = ""; el.classList.add("chart");
  const W = el.clientWidth || 400, H = height, m = { l: 40, r: 6, t: 8, b: 22 };
  const vals = bars.map(b => b.value).filter(v => v != null);
  if (!vals.length) { el.innerHTML = '<div class="empty">Not enough data yet.</div>'; return; }
  const amax = Math.max(0.5, ...vals.map(Math.abs));
  const ticks = niceTicks(-amax, amax, 4);
  const lo = Math.min(ticks[0], -amax), hi = Math.max(ticks[ticks.length - 1], amax);
  const y = v => m.t + (H - m.t - m.b) * (1 - (v - lo) / (hi - lo));
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img" });
  const g = svgEl("g", { class: "grid" }), ax = svgEl("g", { class: "axis" });
  ticks.forEach(v => {
    g.appendChild(svgEl("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
    const t = svgEl("text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end" }); t.textContent = (v > 0 ? "+" : "") + v + "%"; ax.appendChild(t);
  });
  svg.appendChild(g);
  const slot = (W - m.l - m.r) / bars.length, bw = Math.min(24, slot - 2);
  const labelEvery = Math.ceil(bars.length / Math.max(1, Math.floor((W - m.l - m.r) / 26)));
  bars.forEach((b, i) => {
    const cx = m.l + slot * i + slot / 2;
    if (i % labelEvery === 0) {
      const t = svgEl("text", { x: cx, y: H - 6, "text-anchor": "middle" }); t.textContent = b.label; ax.appendChild(t);
    }
    if (b.value == null) return;
    const y0 = y(0), y1 = y(b.value), r = Math.min(4, Math.abs(y1 - y0) / 2);
    const top = Math.min(y0, y1), h = Math.max(1, Math.abs(y1 - y0)), xL = cx - bw / 2;
    // rounded at the data end, square at the baseline
    const d = b.value >= 0
      ? `M${xL},${y0}V${top + r}Q${xL},${top} ${xL + r},${top}H${xL + bw - r}Q${xL + bw},${top} ${xL + bw},${top + r}V${y0}Z`
      : `M${xL},${y0}V${top + h - r}Q${xL},${top + h} ${xL + r},${top + h}H${xL + bw - r}Q${xL + bw},${top + h} ${xL + bw},${top + h - r}V${y0}Z`;
    const p = svgEl("path", { class: "bar " + (b.value >= 0 ? "pos" : "neg") + (b.dim ? " dim" : ""), d });
    svg.appendChild(p);
    const hit = svgEl("rect", { class: "hit", x: m.l + slot * i, y: m.t, width: slot, height: H - m.t - m.b, tabindex: 0 });
    const html = `<div class="k">${esc(tipLabel(b))}</div><div class="v">${fmt(b.value)}</div>${b.n != null ? `<div class="k">${num(b.n)} samples</div>` : ""}`;
    hit.addEventListener("pointermove", e => { p.style.opacity = .8; showTip(html, e.pageX, e.pageY); });
    hit.addEventListener("pointerleave", () => { p.style.opacity = ""; hideTip(); });
    hit.addEventListener("focus", () => { const r = hit.getBoundingClientRect(); showTip(html, r.left + window.scrollX + r.width / 2, r.top + window.scrollY + 30); });
    hit.addEventListener("blur", hideTip);
    svg.appendChild(hit);
  });
  svg.appendChild(svgEl("line", { class: "baseline", x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }));
  svg.appendChild(ax);
  el.appendChild(svg);
}

function spark(vals) {
  const v = (vals || []).map(x => x > 0 ? x : null);
  const have = v.filter(x => x != null);
  if (have.length < 2) return '<svg class="spark"></svg>';
  const lo = Math.min(...have), hi = Math.max(...have), W = 96, H = 26;
  const x = i => 2 + (W - 4) * i / (v.length - 1), y = val => hi === lo ? H / 2 : 3 + (H - 6) * (1 - (val - lo) / (hi - lo));
  let d = "", prev = false, last = null;
  v.forEach((val, i) => { if (val == null) { prev = false; return; } d += (prev ? "L" : "M") + x(i).toFixed(1) + "," + y(val).toFixed(1); prev = true; last = i; });
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}"/><circle cx="${x(last)}" cy="${y(v[last])}" r="2.5"/></svg>`;
}

/* local-time hour labels for UTC-hour profiles */
function hourBars(profile) {
  const out = [];
  for (let h = 0; h < 24; h++) {
    const d = new Date(Date.UTC(2026, 0, 5, h));
    out.push({ local: d.getHours(), value: profile[h]?.pct ?? null, n: profile[h]?.n });
  }
  out.sort((a, b) => a.local - b.local);
  return out.map(b => ({ ...b, label: String(b.local).padStart(2, "0") }));
}

/* ------------------------------------------------------------------ search */
function search(q, limit = 50, pool = ROWS) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const id = /^\d+$/.test(q) ? +q : null;
  const words = q.split(/\s+/);
  const out = [];
  for (const r of pool) {
    let score = 0;
    if (id && r.id === id) score = 100;
    else if (r.lname === q) score = 90;
    else if (r.lname.startsWith(q)) score = 70;
    else if (words.every(w => r.lname.includes(w))) score = r.lname.split(/\s+/).some(w => w.startsWith(words[0])) ? 50 : 40;
    if (score) out.push([score + Math.min(9.9, Math.log10(1 + (r.turnover || 0))), r]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, limit).map(x => x[1]);
}
function setupSearch() {
  const input = $("#q"), box = $("#suggest");
  let act = -1, list = [];
  const render = () => {
    if (!ROWS || !input.value.trim()) { box.classList.remove("open"); return; }
    list = search(input.value, 8);
    box.innerHTML = (list.length ? list.map((r, i) =>
      `<a href="#/item/${r.id}" class="${i === act ? "act" : ""}" role="option">${icon(r)}<span class="q${r.q ?? 1}">${esc(r.name)}</span><span class="price">${money(r.p6 ?? r.now)}</span></a>`).join("")
      : '<div class="empty small">No items match.</div>') +
      `<a class="all" href="#/browse?q=${encodeURIComponent(input.value.trim())}">See every result for “${esc(input.value.trim())}”</a>`;
    box.classList.add("open");
  };
  input.addEventListener("input", async () => { act = -1; await loadIndex(); render(); });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { act = Math.min(list.length - 1, act + 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { act = Math.max(-1, act - 1); render(); e.preventDefault(); }
    else if (e.key === "Enter") {
      location.hash = act >= 0 && list[act] ? "#/item/" + list[act].id : "#/browse?q=" + encodeURIComponent(input.value.trim());
      box.classList.remove("open"); input.blur();
    } else if (e.key === "Escape") box.classList.remove("open");
  });
  input.addEventListener("blur", () => setTimeout(() => box.classList.remove("open"), 150));
  input.addEventListener("focus", render);
}

/* ------------------------------------------------------------------ shared bits */
const TAGLINES = {
  "Gathered": "Picked, mined, skinned and looted",
  "Crafting reagents": "Refined materials the professions build with",
  "Consumables": "Potions, food, scrolls and boosts",
  "Gear": "Weapons and armour",
  "Recipes": "Patterns, plans, formulae and schematics",
  "Other": "Bags, ammo, pets, quest items and the rest",
};
const famOf = r => SEC[r.sec]?.fam || "Other";
function moverTable(list, valueFmt, label) {
  if (!list || !list.length) return '<div class="empty small">Nothing moving here yet.</div>';
  return `<table class="compact movers-t"><thead><tr><th>Item</th><th class="num">Price</th><th class="num">${label}</th></tr></thead><tbody>` +
    list.slice(0, 8).map(([id, v]) => {
      const r = BYID.get(id); if (!r) return "";
      return `<tr><td class="item-cell">${itemLink(r)}</td><td class="num">${money(r.p6 ?? r.now)}</td><td class="num">${valueFmt(v, r)}</td></tr>`;
    }).join("") + "</tbody></table>";
}
function ruleBadge(r) {
  if (!r) return "";
  return r.beats_chance ? `<span class="pill good" title="Won ${r.hit_pct}% of ${num(r.trials)} times, against ${r.baseline_hit_pct}% at a random moment">Beats chance</span>`
    : `<span class="pill weak" title="Not clearly better than a random moment yet">Unproven</span>`;
}
function alertsTable(list, rules, short = false) {
  const R = Object.fromEntries(rules.map(r => [r.key, r]));
  if (!list.length) return '<div class="empty">No alerts right now.</div>';
  return `<div class="tbl-wrap"><table><thead><tr><th>Item</th><th>Pattern</th><th>Bet</th><th class="num">Now</th><th class="num">Usual</th>
    <th class="num">Expect in 3 days</th>${short ? "" : '<th class="num">Profit each after cut</th><th class="num">Sensible qty</th>'}<th class="num">Track record</th></tr></thead><tbody>` +
    list.map(a => {
      const r = BYID.get(a.id), rule = R[a.rule];
      const bet = a.bet === "buy" ? '<span class="pill buy">Buy</span>' : '<span class="pill sell">Sell or avoid</span>';
      return `<tr><td class="item-cell">${itemLink(r)}</td><td title="${esc(rule.desc)}">${esc(rule.name)}</td><td>${bet}</td>
        <td class="num">${money(a.now)}</td><td class="num">${money(a.usual)}</td><td class="num">${pct(rule.median_move_pct)}</td>
        ${short ? "" : `<td class="num">${a.bet === "buy" ? (a.edge_after_cut ? money(a.profit_each) : '<span class="faint">No edge</span>') : '<span class="faint">–</span>'}</td>
        <td class="num">${a.bet === "buy" ? num(a.qty) : '<span class="faint">–</span>'}</td>`}
        <td class="num">${rule.hit_pct}% ${ruleBadge(rule)}</td></tr>`;
    }).join("") + "</tbody></table></div>";
}

/* ------------------------------------------------------------------ markets (overview) */
async function pageOverview() {
  await loadIndex();
  const mk = MARKET, sg = await getJSON("signals.json");
  const k = mk.kpis;
  const lastIdx = [...mk.index].reverse().find(v => v != null);
  const famRows = fam => SECTIONS.filter(s => s.fam === fam);
  app.innerHTML = `
  <div class="lead">
    <div>
      <h1>The auction house today</h1>
      <p>Every item on the ${esc(META.house.replace(/ · /g, " "))} auction house in WoW Forever, priced every hour. Updated ${ago(new Date(META.latest_snapshot || META.latest_hour))}.</p>
    </div>
    <div>
      <div class="index-line"><span class="v">${lastIdx != null ? lastIdx.toFixed(1) : "–"}</span>
        <span class="k">Market index, launch day = 100. ${pct(k.index_chg1)} today, ${pct(k.index_chg7)} this week</span></div>
      <div id="ch-index"></div>
    </div>
  </div>
  <div class="figures">
    <div class="figure"><div class="v">${num(k.items_listed)}</div><div class="k">items listed</div></div>
    <div class="figure"><div class="v">${num(k.items_traded)}</div><div class="k">actively traded</div></div>
    <div class="figure"><div class="v"><span class="money">${compact(k.gold_listed)}<i class="coin g"></i></span></div><div class="k">gold on the auction house</div></div>
    <div class="figure"><div class="v"><span class="money">${compact(k.value_left_day)}<i class="coin g"></i></span></div><div class="k">gold leaving it a day</div></div>
  </div>

  <div class="section">
    <div class="section-head"><h2>Markets</h2><span class="muted">7 days is the typical move of each market's traded items</span></div>
    <div class="ledger">${FAMILIES.filter(f => famRows(f).length).map(fam => `
      <div class="family"><h2>${esc(fam)}</h2><div class="tagline">${esc(TAGLINES[fam] || "")}</div>
        <div class="mrow head"><span>Market</span><span class="g">Gold a day</span><span class="c">7 days</span><span>3 weeks</span></div>
        <div class="rows">${famRows(fam).map(s => `<a class="mrow" href="#/browse?sec=${s.key}">
          <span class="name">${esc(s.name)}<small>${s.top.map(id => esc(BYID.get(id)?.name || "")).filter(Boolean).join(", ") || num(s.items) + " items"}</small></span>
          <span class="g">${compact(s.gold_day)}</span><span class="c">${pct(s.chg7)}</span><span>${spark(s.index.slice(-21))}</span></a>`).join("")}</div>
      </div>`).join("")}
    </div>
  </div>

  <div class="section">
    <div class="section-head"><h2>Movers</h2>
      <div class="tabs" id="mv-fam">${["All", ...FAMILIES].map((f, i) => `<button data-v="${esc(f)}" class="${i ? "" : "on"}">${esc(f)}</button>`).join("")}</div></div>
    <div class="cols c3" id="movers"></div>
  </div>

  <div class="section">
    <div class="section-head"><h2>Market rhythm</h2><span class="muted">When prices sit high or low, across the most traded items</span></div>
    <div class="cols c2">
      <div class="panel"><h3>By day of the week</h3><div id="ch-dow"></div><p class="faint small">Each day against an average day. Days in UTC.</p></div>
      <div class="panel"><h3>By hour of the day, your time</h3><div id="ch-hour"></div><p class="faint small">Each hour against the item's own 24-hour median.</p></div>
    </div>
  </div>

  <div class="section">
    <div class="section-head"><h2>Trend alerts</h2><a class="small muted" href="#/signals">All signals</a></div>
    <div class="panel">${alertsTable(sg.rules.flatMap(r => sg.alerts.filter(a => a.rule === r.key && a.beats_chance).slice(0, 2)), sg.rules, true)}</div>
  </div>`;

  const drawMovers = fam => {
    const m = fam === "All" ? mk.movers : (mk.movers_by_family?.[fam] || {});
    $("#movers").innerHTML = `
      <div class="panel"><h3>Rising this week</h3>${moverTable(m.gain7, v => pct(v), "7 days")}</div>
      <div class="panel"><h3>Falling this week</h3>${moverTable(m.lose7, v => pct(v), "7 days")}</div>
      <div class="panel"><h3>Most traded</h3>${moverTable(m.traded, v => compact(v), "Gold a day")}</div>`;
  };
  drawMovers("All");
  $("#mv-fam").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    document.querySelectorAll("#mv-fam button").forEach(x => x.classList.toggle("on", x === b)); drawMovers(b.dataset.v);
  });
  const xs = mk.days.map(d => Date.parse(d + "T12:00:00Z"));
  lineChart($("#ch-index"), {
    xs, series: [{ y: mk.index }], height: 170, xDaily: true, yFmt: v => v.toFixed(0),
    tipFmt: i => `<div class="k">${fmtDay(new Date(xs[i]))}</div><div class="v">${mk.index[i] != null ? mk.index[i].toFixed(1) : "–"}</div><div class="k">${num(mk.index_items[i])} items moved it</div>`
  });
  barChart($("#ch-dow"), DOW.map((d, i) => ({ label: d, value: mk.weekday[i]?.pct, n: mk.weekday[i]?.n })));
  barChart($("#ch-hour"), hourBars(mk.hour), { tipLabel: b => b.label + ":00 your time" });
}

/* ------------------------------------------------------------------ browse */
function parseQuery() {
  const h = location.hash.split("?")[1] || "";
  return Object.fromEntries(new URLSearchParams(h));
}
const COLS = [
  ["name", "Item", false], ["p6", "Price", true], ["chg24", "24 hours", true], ["chg7", "7 days", true], ["qty", "Listed", true],
  ["lpd", "Leave a day", true], ["turnover", "Gold a day", true], ["spark", "14 days", false]
];
async function pageBrowse() {
  await loadIndex();
  const st = { q: "", fam: "", sec: "", qual: "", traded: "", flag: "", sort: "turnover", dir: "desc", ...parseQuery() };
  if (st.sec && SEC[st.sec]) st.fam = SEC[st.sec].fam;
  const count = pred => ROWS.filter(pred).length;
  const famCount = Object.fromEntries(FAMILIES.map(f => [f, count(r => famOf(r) === f)]));
  const secCount = Object.fromEntries(SECTIONS.map(s => [s.key, count(r => r.sec === s.key)]));
  app.innerHTML = `<div class="browse">
    <nav class="cats" aria-label="Markets" id="cats"></nav>
    <div>
      <select class="cats-select" id="cats-sel" aria-label="Market"></select>
      <h1 id="b-title"></h1><p class="sub" id="b-sub"></p>
      <div class="filters">
        <input type="search" id="f-q" placeholder="Filter by name or item id" value="${esc(st.q)}">
        <select id="f-qual" aria-label="Quality"><option value="">Any quality</option>${["Poor", "Common", "Uncommon", "Rare", "Epic", "Legendary"].map((n, i) => `<option value="${i}" ${String(i) === st.qual ? "selected" : ""}>${n}</option>`).join("")}</select>
        <label class="chk"><input type="checkbox" id="f-traded" ${st.traded ? "checked" : ""}> Actively traded only</label>
        <div class="tabs" id="f-flag">${[["", "All"], ["1", "Alerts"], ["2", "Cycles"], ["4", "News"]].map(([v, n]) => `<button data-v="${v}" class="${st.flag === v ? "on" : ""}">${n}</button>`).join("")}</div>
      </div>
      <div class="panel" style="padding:6px 8px"><div class="tbl-wrap"><table id="tbl"><thead><tr><th class="rank">#</th>${COLS.map(([k, n, numc]) => `<th class="${numc ? "num " : ""}${k !== "spark" ? "sort" : ""}" data-k="${k}">${n}<span class="arrow"></span></th>`).join("")}</tr></thead><tbody></tbody></table></div>
      <div class="more"><button class="btn" id="more">Show more</button></div><div class="faint small" id="count" style="padding:0 8px 8px"></div></div>
    </div></div>`;
  let shown = 100;
  const href = (fam, sec) => "#/browse" + (sec ? "?sec=" + sec : fam ? "?fam=" + encodeURIComponent(fam) : "");
  const drawCats = () => {
    $("#cats").innerHTML = `<a class="fam ${!st.fam && !st.sec ? "on" : ""}" href="#/browse" data-fam="" data-sec="">All items <span>${num(ROWS.length)}</span></a>` +
      FAMILIES.filter(f => famCount[f]).map(f => `<a class="fam ${st.fam === f && !st.sec ? "on" : ""}" href="${href(f)}" data-fam="${esc(f)}" data-sec="">${esc(f)} <span>${num(famCount[f])}</span></a>` +
        SECTIONS.filter(s => s.fam === f && secCount[s.key]).map(s => `<a class="sec ${st.sec === s.key ? "on" : ""}" href="${href(f, s.key)}" data-fam="${esc(f)}" data-sec="${s.key}">${esc(s.name)} <span>${num(secCount[s.key])}</span></a>`).join("")).join("");
    $("#cats-sel").innerHTML = `<option value="|">All items</option>` + FAMILIES.filter(f => famCount[f]).map(f => `<option value="${esc(f)}|" ${st.fam === f && !st.sec ? "selected" : ""}>${esc(f)}</option>` +
      SECTIONS.filter(s => s.fam === f && secCount[s.key]).map(s => `<option value="${esc(f)}|${s.key}" ${st.sec === s.key ? "selected" : ""}> ${esc(s.name)}</option>`).join("")).join("");
    const s = SEC[st.sec];
    $("#b-title").textContent = s ? s.name : st.fam || "All items";
    $("#b-sub").innerHTML = s ? `${esc(s.blurb ? s.blurb + ". " : "")}${num(s.items)} items, ${num(s.traded)} actively traded, ${compact(s.gold_day)} gold a day. Typical move this week ${pct(s.chg7)}.`
      : st.fam ? esc(TAGLINES[st.fam] || "") + "." : `${num(ROWS.length)} items seen on the auction house since ${fmtDay(new Date(META.hourly_from))}. Pick a market on the left.`;
  };
  const push = () => {
    const q = new URLSearchParams(Object.entries(st).filter(([k, v]) => v && !(k === "fam" && st.sec) && !(k === "sort" && v === "turnover") && !(k === "dir" && v === "desc")));
    history.replaceState(null, "", "#/browse" + (q.toString() ? "?" + q : ""));
  };
  const render = () => {
    let pool = ROWS;
    if (st.sec) pool = pool.filter(r => r.sec === st.sec);
    else if (st.fam) pool = pool.filter(r => famOf(r) === st.fam);
    let list = st.q ? search(st.q, 100000, pool) : pool.slice();
    if (st.qual !== "") list = list.filter(r => String(r.q) === st.qual);
    if (st.traded) list = list.filter(r => (r.lpd || 0) >= META.liquid);
    if (st.flag) list = list.filter(r => r.flags & +st.flag);
    if (!(st.q && st.sort === "turnover" && !parseQuery().sort)) {
      const k = st.sort, d = st.dir === "asc" ? 1 : -1;
      list.sort((a, b) => {
        const va = a[k], vb = b[k];
        if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
        return (k === "name" ? String(va).localeCompare(vb) : va - vb) * d;
      });
    }
    $("#tbl tbody").innerHTML = list.slice(0, shown).map((r, i) => `<tr><td class="rank">${i + 1}</td><td class="item-cell">${itemLink(r, flagsFor(r))}</td>
      <td class="num">${money(r.p6 ?? r.now)}</td><td class="num">${pct(r.chg24)}</td><td class="num">${pct(r.chg7)}</td>
      <td class="num">${r.qty ? num(r.qty) : '<span class="faint">0</span>'}</td><td class="num">${r.lpd != null ? num(r.lpd) : "–"}</td>
      <td class="num">${r.turnover != null ? compact(r.turnover) : "–"}</td><td>${spark(r.spark)}</td></tr>`).join("")
      || `<tr><td colspan="9" class="empty">No items match these filters.</td></tr>`;
    $("#count").textContent = `Showing ${num(Math.min(shown, list.length))} of ${num(list.length)}`;
    $("#more").style.display = list.length > shown ? "" : "none";
    document.querySelectorAll("#tbl th.sort").forEach(th => {
      th.querySelector(".arrow").textContent = th.dataset.k === st.sort ? (st.dir === "asc" ? "▲" : "▼") : "";
      th.setAttribute("aria-sort", th.dataset.k === st.sort ? (st.dir === "asc" ? "ascending" : "descending") : "none");
    });
  };
  const pick = (fam, sec) => { st.fam = fam; st.sec = sec; shown = 100; drawCats(); push(); render(); };
  drawCats(); render();
  $("#cats").addEventListener("click", e => { const a = e.target.closest("a"); if (!a) return; e.preventDefault(); pick(a.dataset.fam, a.dataset.sec); });
  $("#cats-sel").addEventListener("change", e => { const [f, s] = e.target.value.split("|"); pick(f, s); });
  let tmr;
  $("#f-q").addEventListener("input", e => { clearTimeout(tmr); tmr = setTimeout(() => { st.q = e.target.value; shown = 100; push(); render(); }, 120); });
  $("#f-qual").addEventListener("change", e => { st.qual = e.target.value; push(); render(); });
  $("#f-traded").addEventListener("change", e => { st.traded = e.target.checked ? "1" : ""; push(); render(); });
  $("#f-flag").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    st.flag = b.dataset.v; document.querySelectorAll("#f-flag button").forEach(x => x.classList.toggle("on", x === b)); push(); render();
  });
  document.querySelectorAll("#tbl th.sort").forEach(th => th.addEventListener("click", () => {
    const k = th.dataset.k;
    if (st.sort === k) st.dir = st.dir === "asc" ? "desc" : "asc"; else { st.sort = k; st.dir = k === "name" ? "asc" : "desc"; }
    push(); render();
  }));
  $("#more").addEventListener("click", () => { shown += 200; render(); });
}

/* ------------------------------------------------------------------ item */
async function pageItem(id) {
  await loadIndex();
  const row = BYID.get(id);
  app.innerHTML = '<div class="loading">Looking it up…</div>';
  let it;
  try { it = await getJSON(`items/${id}.json`); }
  catch (e) { app.innerHTML = `<div class="empty">Item ${esc(id)} hasn't been on this auction house in the last few weeks.</div>`; return; }
  const sg = await getJSON("signals.json");
  const s = it.stats, r = row || { id, name: it.name, q: it.quality, icon: it.icon };
  const typical = s.p6 ?? s.now;
  const umbral = META.credits[0].item_url.replace("{id}", id);
  const traded = (s.lpd || 0) >= META.liquid;
  const secName = it.sec_name || SEC[it.sec]?.name;
  app.innerHTML = `
  <div class="item-top">
    <div class="tooltip-card">${icon(r, true)}
      <div><div class="t-name q${it.quality ?? 1}">${esc(it.name)}</div>
        ${secName ? `<div class="t-line">${esc(secName)}</div>` : ""}
        ${it.ilvl ? `<div class="t-line">Item Level ${it.ilvl}</div>` : ""}
        ${it.req ? `<div class="t-line">Requires Level ${it.req}</div>` : ""}
        ${it.vendor ? `<div class="t-yellow">Sell Price: ${money(it.vendor)}</div>` : ""}
        <div class="t-links"><a href="${umbral}" rel="noopener">Umbral Market</a><a href="https://www.wowhead.com/forever/item=${id}" rel="noopener">Wowhead</a>
          ${it.sec ? `<a href="#/browse?sec=${it.sec}">More ${esc(secName)}</a>` : ""}</div>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Price now</div><div class="v">${money(typical)}</div><div class="d">median cheapest, last 6 hours</div></div>
      <div class="stat"><div class="k">24 hours</div><div class="v">${row ? pct(row.chg24) : "–"}</div><div class="d">7 days ${row ? pct(row.chg7) : "–"}, 30 days ${row ? pct(row.chg30) : "–"}</div></div>
      <div class="stat"><div class="k">7-day range</div><div class="v" style="font-size:18px">${s.lo7 ? money(s.lo7) + ' <span class="faint">to</span> ' + money(s.hi7) : "–"}</div></div>
      <div class="stat"><div class="k">Listed now</div><div class="v">${s.qty != null ? num(s.qty) : "–"}</div></div>
      <div class="stat"><div class="k">Leave a day</div><div class="v">${s.lpd != null ? num(s.lpd) : "–"}</div><div class="d">${traded ? "sold, cancelled or expired" : "thinly traded"}</div></div>
      <div class="stat"><div class="k">Gold a day</div><div class="v">${row?.turnover != null ? compact(row.turnover) : "–"}</div></div>
    </div>
  </div>
  <div class="panel section">
    <div class="panel-head"><h2>Price history</h2>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
        <div class="tabs" id="rng">${[["48h", "48 hours"], ["7d", "7 days"], ["14d", "14 days"], ["all", "Since launch"]].map(([v, n]) => `<button data-v="${v}">${n}</button>`).join("")}</div>
        <label class="chk small"><input type="checkbox" id="logy"> Log scale</label>
      </div></div>
    <div class="legend" id="legend"></div>
    <div id="ch-price" style="margin-top:8px"></div>
    <h3 style="margin-top:16px">Units listed</h3>
    <div id="ch-qty"></div>
    <details style="margin-top:12px"><summary class="faint small">Show as a table</summary><div id="tbl-price" class="tbl-wrap" style="max-height:340px;overflow:auto"></div></details>
  </div>
  <div class="cols c2 section">
    <div class="panel"><h3>By day of the week</h3><div id="ch-idow"></div><p class="faint small" id="dow-note"></p></div>
    <div class="panel"><h3>By hour of the day, your time</h3><div id="ch-ihour"></div><p class="faint small">Against its own 24-hour median.</p></div>
  </div>
  <div class="cols c2 section">
    <div class="panel"><h3>Signals for this item</h3><div id="item-signals"></div></div>
    <div class="panel"><h3>How its patterns played out</h3><div id="item-events"></div></div>
  </div>`;

  const hourlyXs = it.p.map((_, i) => (it.h0 + i) * 3600000);
  const d0 = Date.parse(it.d0 + "T12:00:00Z");
  const dailyXs = it.d.map((_, i) => d0 + i * 86400000);
  let range = traded ? "7d" : "all";
  const gen = GEN;
  const draw = () => {
    if (gen !== GEN || !$("#logy")) return;
    document.querySelectorAll("#rng button").forEach(b => b.classList.toggle("on", b.dataset.v === range));
    const log = $("#logy").checked;
    let xs, y, alt = null, band = null, qty, tipFmt, rows;
    if (range === "all") {
      xs = dailyXs; y = it.d.map(r0 => r0 ? r0[0] : null); alt = it.d.map(r0 => r0 ? r0[5] === 2 : false);
      band = { lo: it.d.map(r0 => r0 ? r0[1] : null), hi: it.d.map(r0 => r0 ? (r0[2] ?? r0[1]) : null) };
      qty = it.d.map(r0 => r0 ? r0[3] : null);
      tipFmt = i => { const r0 = it.d[i]; return `<div class="k">${fmtDay(new Date(xs[i]))}</div>` + (r0 ? `<div class="v">${money(r0[0])}</div>
        <div class="k">low ${moneyText(r0[1])}${r0[2] ? ", high " + moneyText(r0[2]) : ""}</div><div class="k">${r0[3] != null ? num(r0[3]) + " listed" : ""}${r0[5] === 2 ? ", Umbral Market daily" : ""}</div>` : '<div class="v">No data</div>'); };
      rows = it.d.map((r0, i) => r0 ? [fmtDay(new Date(xs[i])), r0[0], r0[1], r0[2], r0[3]] : null).filter(Boolean);
      $("#legend").innerHTML = '<span>Daily median of the cheapest price</span><span class="wash">Day low to high</span>' + (alt.some(Boolean) ? '<span class="dash">From Umbral Market daily history</span>' : "");
    } else {
      const n = { "48h": 48, "7d": 168, "14d": 336 }[range];
      const a = Math.max(0, it.p.length - n);
      xs = hourlyXs.slice(a); y = it.p.slice(a).map(v => v === -1 ? -1 : (v || null)); qty = it.q.slice(a).map(v => v < 0 ? -1 : v);
      tipFmt = i => y[i] === -1 ? `<div class="k">${fmtDateTime(new Date(xs[i]))}</div><div class="v">No snapshot this hour</div>`
        : `<div class="k">${fmtDateTime(new Date(xs[i]))}</div><div class="v">${y[i] ? money(y[i]) : "Not listed"}</div><div class="k">${num(qty[i])} listed</div>`;
      rows = xs.map((t, i) => [fmtDateTime(new Date(t)), y[i], null, null, qty[i]]).filter(r0 => r0[1] !== -1);
      $("#legend").innerHTML = "<span>Cheapest buyout each hour</span>";
    }
    lineChart($("#ch-price"), { xs, series: [{ y, alt }], band, log, tipFmt, height: 280, xDaily: range === "all" });
    lineChart($("#ch-qty"), { xs, series: [{ y: qty }], height: 110, yFmt: v => compact(v), zero: true, xDaily: range === "all",
      tipFmt: i => `<div class="k">${range === "all" ? fmtDay(new Date(xs[i])) : fmtDateTime(new Date(xs[i]))}</div><div class="v">${qty[i] != null && qty[i] >= 0 ? num(qty[i]) + " listed" : "No snapshot"}</div>` });
    $("#tbl-price").innerHTML = `<table class="compact"><thead><tr><th>${range === "all" ? "Day" : "Hour"}</th><th class="num">${range === "all" ? "Median" : "Cheapest"}</th>${range === "all" ? '<th class="num">Low</th><th class="num">High</th>' : ""}<th class="num">Listed</th></tr></thead><tbody>` +
      rows.slice().reverse().map(r0 => `<tr><td>${r0[0]}</td><td class="num">${money(r0[1])}</td>${range === "all" ? `<td class="num">${money(r0[2])}</td><td class="num">${money(r0[3])}</td>` : ""}<td class="num">${r0[4] != null && r0[4] >= 0 ? num(r0[4]) : "–"}</td></tr>`).join("") + "</tbody></table>";
  };
  $("#rng").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { range = b.dataset.v; draw(); } });
  const pv = it.p.filter(v => v > 0);
  $("#logy").checked = pv.length && Math.max(...pv) / Math.min(...pv) > 8;
  $("#logy").addEventListener("change", draw);
  draw();
  window.onresize = () => { clearTimeout(window._rs); window._rs = setTimeout(draw, 150); };

  if (it.weekday && it.weekday.some(x => x.pct != null)) {
    barChart($("#ch-idow"), DOW.map((d, i) => ({ label: d, value: it.weekday[i].pct, n: it.weekday[i].n })));
    const best = it.weekday.map((x, i) => [x.pct, i]).filter(x => x[0] != null).sort((a, b) => a[0] - b[0]);
    $("#dow-note").innerHTML = best.length >= 2 ? `Cheapest on ${DOW[best[0][1]]} (${pct(best[0][0])}), dearest on ${DOW[best[best.length - 1][1]]} (${pct(best[best.length - 1][0])}), from ${num(it.weekday.reduce((a, b) => a + b.n, 0))} days. A few weeks of data, so treat it as a hint.` : "";
  } else $("#ch-idow").innerHTML = '<div class="empty small">Shown for actively traded items.</div>';
  if (it.hour && it.hour.some(x => x.pct != null)) barChart($("#ch-ihour"), hourBars(it.hour), { tipLabel: b => b.label + ":00 your time" });
  else $("#ch-ihour").innerHTML = '<div class="empty small">Shown for actively traded items.</div>';

  const R = Object.fromEntries(sg.rules.map(x => [x.key, x]));
  const parts = [];
  it.alerts.forEach(a => {
    const rule = R[a.rule];
    parts.push(`<div class="note"><strong>${esc(rule.name)}</strong> ${a.bet === "buy" ? '<span class="pill buy">Buy</span>' : '<span class="pill sell">Sell or avoid</span>'} ${ruleBadge(rule)}<br>
      ${esc(rule.desc)} Now ${money(a.now)} against a usual ${money(a.usual)}; listed ${esc(a.listed)}.
      In the past this pattern moved the price ${pct(rule.median_move_pct)} over 3 days (median), and ${a.bet === "buy" ? "cleared the 5% cut" : "fell"} ${rule.hit_pct}% of ${num(rule.trials)} times.
      ${a.bet === "buy" && a.edge_after_cut ? `If that repeats: about ${money(a.profit_each)} each after the cut, on up to ${num(a.qty)}.` : ""}</div>`);
  });
  if (it.cycle) {
    const c = it.cycle;
    parts.push(`<div class="note"><strong>Weekly cycle.</strong> Buy ${c.buy_day} around ${money(c.buy_at_c)}, sell ${c.sell_day} around ${money(c.sell_at_c)} (${money(c.profit_each_c)} each after the cut).
      Held on ${c.weeks_won} of ${c.weeks} weeks; cheapest ${esc(c.cheapest_each_week)}, dearest ${esc(c.dearest_each_week)}. Confidence ${c.confidence_pct}%.</div>`);
  }
  it.news.forEach(n => parts.push(`<div class="note"><strong>News: ${esc(n.action)}.</strong> ${esc(n.why)}.<br>
    <a href="${esc(n.source_url)}" rel="noopener">${esc(n.headline)}</a> (${esc(n.source)}). ${esc(n.how_long || "")}. Confidence ${n.confidence_pct}%.</div>`));
  $("#item-signals").innerHTML = parts.join("") || '<div class="empty small">Nothing firing for this item right now.</div>';
  $("#item-events").innerHTML = it.events.length ? `<table class="compact"><thead><tr><th>When</th><th>Pattern</th><th class="num">3 days later</th></tr></thead><tbody>` +
    it.events.slice().reverse().slice(0, 12).map(([h, rule, mv]) => `<tr><td>${fmtDateTime(new Date(h * 3600000))}</td><td>${esc(R[rule]?.name || rule)}</td><td class="num">${pct(mv)}</td></tr>`).join("") +
    "</tbody></table>" : '<div class="empty small">No past patterns on record for this item.</div>';
}

/* ------------------------------------------------------------------ signals */
async function pageSignals(tab) {
  await loadIndex();
  const sg = await getJSON("signals.json");
  tab = tab || "alerts";
  const tabs = [["alerts", "Trend alerts"], ["record", "Track record"], ["cycles", "Weekly cycles"], ["news", "News"]];
  app.innerHTML = `<h1>Signals</h1><p class="sub">Speculation with its working shown. Every pattern is tested against the market's own history; none of it is a promise.</p>
  <div class="tabs" style="margin-bottom:18px">${tabs.map(([k, n]) => `<button onclick="location.hash='#/signals/${k}'" class="${k === tab ? "on" : ""}">${n}</button>`).join("")}</div>
  <div id="tab"></div>`;
  const el = $("#tab");
  if (tab === "alerts") {
    const st = { rule: "", proven: "1", fam: "", shown: 60 };
    el.innerHTML = `<div class="filters"><div class="tabs" id="f-rule"><button data-v="" class="on">All patterns</button>${sg.rules.map(r => `<button data-v="${r.key}">${esc(r.name)} <span class="faint">${sg.alerts.filter(a => a.rule === r.key).length}</span></button>`).join("")}</div>
      <select id="f-fam" aria-label="Market"><option value="">Every market</option>${FAMILIES.map(f => `<option>${esc(f)}</option>`).join("")}</select>
      <label class="chk"><input type="checkbox" id="f-proven" checked> Only patterns that beat chance</label></div><div class="panel" id="alist"></div>
      <p class="faint small">“Expect in 3 days” is the median move after this pattern in the past. A buy only wins if the price rises 5.3% or more, to cover the auction house cut. Sensible qty is a quarter of what usually leaves the auction house in 3 days.</p>`;
    const render = () => {
      const list = sg.alerts.filter(a => (!st.rule || a.rule === st.rule) && (!st.proven || a.beats_chance) && (!st.fam || (BYID.get(a.id) && famOf(BYID.get(a.id)) === st.fam)));
      $("#alist").innerHTML = alertsTable(list.slice(0, st.shown), sg.rules) + (list.length > st.shown ? `<div class="more"><button class="btn" id="amore">Show more</button></div><p class="faint small">${num(st.shown)} of ${num(list.length)}, biggest markets first.</p>` : "");
      $("#amore")?.addEventListener("click", () => { st.shown += 100; render(); });
    };
    $("#f-rule").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; st.rule = b.dataset.v; st.shown = 60; document.querySelectorAll("#f-rule button").forEach(x => x.classList.toggle("on", x === b)); render(); });
    $("#f-fam").addEventListener("change", e => { st.fam = e.target.value; st.shown = 60; render(); });
    $("#f-proven").addEventListener("change", e => { st.proven = e.target.checked ? "1" : ""; render(); });
    render();
  } else if (tab === "record") {
    el.innerHTML = `<div class="cols c2">${sg.rules.map(r => `<div class="panel">
      <div class="panel-head"><h2>${esc(r.name)}</h2>${ruleBadge(r)}</div>
      <p class="muted" style="margin-top:0">${esc(r.desc)}</p>
      <dl class="kv"><dt>Bet</dt><dd>${r.bet === "buy" ? "Buy, sell 3 days later" : "Sell now, or don't buy"}</dd>
      <dt>Times seen</dt><dd>${num(r.trials)} on ${num(r.items)} items</dd>
      <dt>Won</dt><dd><strong>${r.hit_pct ?? "–"}%</strong> <span class="muted">against ${r.baseline_hit_pct}% at a random moment</span></dd>
      <dt>Median move in 3 days</dt><dd>${pct(r.median_move_pct)}</dd></dl></div>`).join("")}</div>
      <div class="note section"><strong>How this is tested.</strong> Every 6 hours of the last ${META.hourly_days} days, for each actively traded item, the rules look only at what was known then.
      Three days later the typical price is compared. A buy wins if it rose ${((1 / META.cut - 1) * 100).toFixed(1)}% or more (enough to pay the cut); a sell wins if it fell.
      “Random moment” is the same bet made at every one of the ${num(sg.baseline_n)} moments tested. A pattern beats chance after 30+ events and 10+ points better than random.
      The cheapest price is noisy on thin items, so real fills can be worse than this.</div>`;
  } else if (tab === "cycles") {
    const c = sg.cycles, ch = c.check || {};
    const inside = ch.passing != null && ch.passing <= ch.luck_high;
    el.innerHTML = `<div class="note" style="margin-bottom:16px"><strong>Luck check.</strong> ${num(ch.passing)} of ${num(ch.busy_items)} busy items passed the weekly test; shuffled prices pass ${num(ch.luck_low)} to ${num(ch.luck_high)} by chance.
      ${inside ? "That's inside the luck range, so treat these as unproven until more weeks come in." : "That's above the luck range: some of these cycles look real."}</div>
      <div class="panel tbl-wrap"><table><thead><tr><th>Item</th><th>Buy</th><th>Sell</th><th class="num">Buy around</th><th class="num">Sell around</th><th class="num">Profit each</th><th class="num">Price now</th><th>Weeks held</th><th class="num">Confidence</th></tr></thead><tbody>
      ${c.picks.map(p => `<tr><td class="item-cell">${itemLink(BYID.get(p.item_id) || { id: p.item_id, name: p.item })}</td><td>${p.buy_day}</td><td>${p.sell_day}</td>
      <td class="num">${money(p.buy_at_c)}</td><td class="num">${money(p.sell_at_c)}</td><td class="num">${money(p.profit_each_c)}</td><td class="num">${money(p.now_c)}</td>
      <td>${p.weeks_won} of ${p.weeks} <span class="faint small">(${esc(p.trades)})</span></td><td class="num">${p.confidence_pct}%</td></tr>`).join("") || '<tr><td colspan="9" class="empty">No cycles yet.</td></tr>'}
      </tbody></table></div>`;
  } else if (tab === "news") {
    el.innerHTML = `<div class="panel tbl-wrap"><h3>Items named in the news</h3><table><thead><tr><th>Item</th><th>Idea</th><th>Why</th><th class="num">Now</th><th class="num">Buy up to</th><th class="num">Sell for</th><th>How long</th><th class="num">Confidence</th><th>Source</th></tr></thead><tbody>
      ${sg.news.ideas.map(n => `<tr><td class="item-cell">${itemLink(BYID.get(n.item_id) || { id: n.item_id, name: n.item })}</td><td>${esc(n.action)}</td><td>${esc(n.why)}</td>
      <td class="num">${money(n.now_c)}</td><td class="num">${money(n.buy_up_to_c)}</td><td class="num">${money(n.sell_for_c)}</td><td class="small">${esc(n.how_long)}</td><td class="num">${n.confidence_pct}%</td>
      <td class="small"><a href="${esc(n.source_url)}" rel="noopener">${esc(n.headline)}</a></td></tr>`).join("") || '<tr><td colspan="9" class="empty">No news ideas right now.</td></tr>'}
      </tbody></table></div>
      <div class="panel section"><h3>Latest WoW Forever news read</h3>${sg.news.feed.slice(0, 40).map(n => `<div style="padding:7px 0;border-bottom:1px solid var(--line)">
      <a href="${esc(n.url)}" rel="noopener">${esc(n.title)}</a> <span class="faint small">${esc(n.source)}, ${n.published ? fmtDay(new Date(n.published)) : ""}${n.ideas ? ", " + n.ideas + " ideas" : ""}</span></div>`).join("")}</div>
      <p class="faint small">Ideas come from fixed rules (supply cuts, new demand, datamines, content launches and so on) matched against item names in each article, then priced from the last 72 hours. No AI.</p>`;
  }
}

/* ------------------------------------------------------------------ about */
async function pageAbout() {
  await loadIndex();
  app.innerHTML = `<div class="prose"><h1>About this site</h1>
  <p class="sub">Cao's Livestock Market watches the WoW Forever ${esc(META.house.replace(/ · /g, " "))} auction house every hour, keeps the full history, and looks for patterns worth trading.</p>
  <h2>Where the numbers come from</h2>
  <ul><li><strong>Hourly prices</strong>: snapshots from Undermine Exchange's API, saved every hour since ${fmtDay(new Date(META.hourly_from))}. When it has nothing new for over 100 minutes, that hour comes from Umbral Market instead.</li>
  <li><strong>History back to launch</strong>: Umbral Market's daily history for every item, dashed on the price chart where hourly snapshots don't reach.</li>
  <li><strong>Item names, quality, types and icons</strong>: Umbral Market. Icons are served by Wowhead.</li></ul>
  <p><a class="credit" href="https://umbralmarket.com/forever" rel="noopener">Data by Umbral Market</a>. Hourly snapshots by <a href="https://undermine.exchange/" rel="noopener">Undermine Exchange</a>.</p>
  <h2>How items are grouped</h2>
  <p>Each item sits in one market, from the game's own item type: gathered goods (herbs, ore, leather, cloth, gems, elementals, meat), crafting reagents (bars, bolts and cured hides, enchanting materials, engineering parts, dyes, class reagents), consumables, gear, recipes and everything else. Raw and refined goods of the same kind are split by name, so Thorium Ore and Thorium Bar land in different markets.</p>
  <h2>What the numbers mean</h2>
  <ul><li><strong>Price</strong> is the median of the cheapest buyout over the last 6 hours, so one odd listing doesn't swing it.</li>
  <li><strong>Leave a day</strong> counts units that left the auction house: sales, plus cancelled and expired listings. It's a ceiling on sales, not a sales count.</li>
  <li><strong>Gold a day</strong> is that count times the price.</li>
  <li><strong>Actively traded</strong>: ${META.liquid} or more units leave a day, 10 or more are usually listed, it's listed in at least 80% of hours and it's worth 1 silver or more.</li>
  <li><strong>Market index</strong>: day-to-day changes of the typical price of the most traded items, trimmed of extremes and chained so launch day is 100. Each market on the Markets page has its own.</li>
  <li><strong>Day of week and hour of day</strong>: how far each day or hour sits from the item's own surrounding average, averaged over every item and week.</li></ul>
  <h2>Speculation</h2>
  <p>Trend alerts, weekly cycles and news ideas are rules, not predictions. Each shows how it did in the past against trading at a random moment. Patterns fade, other traders read the same charts, and the auction house keeps 5% of every sale.</p>
  <h2>Updates</h2>
  <p>Rebuilt every hour after the new snapshot. Last built ${fmtDateTime(new Date(META.built))}.</p>
  <h2>Small print</h2>
  <p>Not affiliated with or endorsed by Blizzard Entertainment. World of Warcraft and WoW are trademarks of Blizzard Entertainment, Inc. Prices are for information only; nothing here is financial or gold advice.</p></div>`;
}

/* ------------------------------------------------------------------ router */
let GEN = 0;          // bumps on every navigation, so late timers from the last page draw nothing
async function route() {
  hideTip();
  GEN++;
  window.onresize = null;
  clearTimeout(window._rs);
  const h = location.hash.replace(/^#\/?/, "");
  const [path] = h.split("?");
  const parts = path.split("/");
  const page = parts[0] || "overview";
  document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === (page === "item" ? "browse" : page)));
  try {
    if (page === "browse") await pageBrowse();
    else if (page === "item" && parts[1]) await pageItem(+parts[1]);
    else if (page === "signals") await pageSignals(parts[1]);
    else if (page === "about") await pageAbout();
    else await pageOverview();
    document.title = page === "item" && BYID?.get(+parts[1]) ? BYID.get(+parts[1]).name + " price history: Cao's Livestock Market"
      : "Cao's Livestock Market: WoW Forever auction house prices, EU PvP Horde";
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="empty">Couldn't load the market data (${esc(e.message)}). Try again in a minute.</div>`;
  }
  window.scrollTo(0, 0);
}
let lastW = window.innerWidth;
window.addEventListener("hashchange", route);
window.addEventListener("resize", () => {
  if (Math.abs(window.innerWidth - lastW) < 40) return;
  lastW = window.innerWidth;
  const p = location.hash.replace(/^#\/?/, "").split(/[/?]/)[0] || "overview";
  if (p === "overview") { clearTimeout(window._ro); window._ro = setTimeout(route, 200); }
});
setupSearch();
route();

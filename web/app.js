// Made by Farbod Yekta.
import { PLANS, LIMITS, normalize, simulate, extraCurve, verdict, underwater, calendar, scheduleCsv } from "./core.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); n.append(...kids); return n; };
const svg = (tag, attrs, text) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text !== undefined) n.textContent = text; return n; };
const usd = (c) => "$" + Math.round(c / 100).toLocaleString("en-US");
const exact = (c) => "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const date = (n) => { const [y, m] = calendar(start(), n); return MONTHS[m - 1] + " " + y; };
const span = (n) => { const y = Math.floor(n / 12), m = n % 12; return [y && y + (y === 1 ? " year" : " years"), m && m + (m === 1 ? " month" : " months")].filter(Boolean).join(" ") || "0 months"; };
const COLORS = ["#2f7ec7", "#e0a100", "#2e8f6b", "#b4527f", "#7a63c4", "#d9703a", "#4aa3a8", "#8a6d4b", "#6b7f92", "#a3b030"];
const KEY = "debt-snowball-arena";

let examples = [], state = null, clean = null, runs = {}, at = 0, timer = 0, lastStart = "";

// ---------- ClayFolks Pro gate ----------
// Free: up to three debts, avalanche against snowball, the race chart. Everything else is Pro.
const FREE_DEBTS = 3;
let pro = null;
const isPro = () => Boolean(pro && pro.isUnlocked());
const needPro = (name) => (isPro() ? true : pro ? pro.requirePro(name) : false);
function applyGate() {
  const G = window.ClayFolksGate, locked = !isPro();
  if (locked && (state.debts.length > FREE_DEBTS || state.lumps.length)) { state.debts = state.debts.slice(0, FREE_DEBTS); state.lumps = []; renderInputs(); update(); }
  fillExamples();
  if (G) {
    const gates = [["curvePanel", "Extra Payment Curve", "See the interest and months that every extra dollar saves."], ["plansPanel", "All Five Plans", "Add cash flow, your own order and minimums only to the comparison."], ["lumpPanel", "One-Time Payments", "Drop in a refund or bonus and watch both payoff dates move."], ["schedulePanel", "Full Schedule and Export", "Get every payment by month, export CSV, and save or open plans."]];
    for (const [id, title, text] of gates) { const n = $(id); if (locked) G.overlay(n, title, text); else G.removeOverlay(n); for (const c of n.children) if (!c.classList.contains("cf-lock-overlay")) c.inert = locked; }
  }
  renderInputs();
}

// ---------- Inputs ----------
const nextMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 1); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
const goodMonth = (s) => typeof s === "string" && /^(20|21)\d\d-(0[1-9]|1[0-2])$/.test(s);
const start = () => lastStart;
function numberInput(obj, key, max, label, step) {
  const i = el("input", { type: "number", inputMode: "decimal", min: 0, max, step: step || "any", value: obj[key], required: true });
  i.setAttribute("aria-label", label);
  i.oninput = () => { obj[key] = i.value === "" ? 0 : Number(i.value); custom(); update(); };
  return i;
}
const custom = () => { $("example").value = ""; };
function renderInputs() {
  const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f : null;
  $("debts").replaceChildren(...state.debts.map((d, i) => {
    const name = el("input", { value: d.name, maxLength: 40 }); name.setAttribute("aria-label", "Debt name");
    name.oninput = () => { d.name = name.value; custom(); update(); };
    const btn = (text, label, disabled, fn, f) => { const b = el("button", { type: "button", className: "icon", textContent: text, disabled, onclick: fn }); b.setAttribute("aria-label", label + " " + d.name); b.dataset.f = f + i; return b; };
    const move = (by) => () => { if (!needPro("Your own payoff order")) return; const [x] = state.debts.splice(i, 1); state.debts.splice(i + by, 0, x); custom(); renderInputs(); update(); };
    const row = el("li", { className: "debt" },
      el("div", { className: "name" }, name, ...(isPro() ? [btn("↑", "Move up", i === 0, move(-1), "u"), btn("↓", "Move down", i === state.debts.length - 1, move(1), "d")] : []), btn("×", "Remove", state.debts.length === 1, () => { state.debts.splice(i, 1); custom(); renderInputs(); update(); }, "x")),
      el("label", {}, "Balance ($)", numberInput(d, "balance", LIMITS.balance, d.name + " balance")),
      el("label", {}, "APR (%)", numberInput(d, "apr", LIMITS.apr, d.name + " APR")),
      el("label", {}, "Minimum ($)", numberInput(d, "min", LIMITS.payment, d.name + " minimum payment")));
    row.style.borderColor = COLORS[i % COLORS.length];
    return row;
  }));
  if (focus) { const n = document.querySelector('[data-f="' + focus + '"]'); if (n) n.focus(); }
  if (window.ClayFolksGate) window.ClayFolksGate.markTab($("add"), !isPro() && state.debts.length >= FREE_DEBTS);
  $("add").disabled = state.debts.length >= LIMITS.debts;
  $("extra").value = state.extra; $("start").value = state.start;
  syncRange();
  $("lumps").replaceChildren(...state.lumps.map((l, i) => {
    const when = el("select", {}, ...Array.from({ length: 60 }, (_, m) => el("option", { value: m + 1, textContent: date(m + 1) }))); when.value = l.month;
    when.onchange = () => { l.month = Number(when.value); update(); };
    const x = el("button", { type: "button", className: "icon", textContent: "×", onclick: () => { state.lumps.splice(i, 1); renderInputs(); update(); } }); x.setAttribute("aria-label", "Remove payment " + (i + 1));
    return el("li", {}, el("label", {}, "When", when), el("label", {}, "Amount ($)", numberInput(l, "amount", LIMITS.balance, "Payment amount")), x);
  }));
}
function syncRange() { const r = $("extraRange"); r.max = Math.max(1000, Math.ceil(state.extra / 500) * 500); r.value = state.extra; }
function fillExamples() {
  const v = $("example").value;
  $("example").replaceChildren(el("option", { value: "", textContent: "My numbers" }), ...examples.map((x) => el("option", { value: x.id, textContent: x.label + (!isPro() && x.debts.length > FREE_DEBTS ? " (Pro)" : "") })));
  $("example").value = v;
}
function load(x) {
  state = { debts: x.debts.map((d) => ({ name: String(d.name), balance: d.balance, apr: d.apr, min: d.min })), extra: x.extra, lumps: (x.lumps || []).map((l) => ({ month: l.month, amount: l.amount })), start: goodMonth(x.start) ? x.start : nextMonth() };
  lastStart = state.start; at = 0;
}

// ---------- Results ----------
function update() {
  $("example").dataset.prev = $("example").value;
  clean = normalize(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage is optional */ }
  stop();
  runs = Object.fromEntries(PLANS.map((p) => [p.id, simulate(clean, p.id)]));
  const empty = clean.debts.length === 0;
  document.querySelectorAll(".sides, .race, .scrub, .readout").forEach((n) => { n.hidden = empty; });
  const mins = clean.debts.reduce((s, d) => s + d.min, 0);
  $("budget").textContent = "You pay " + exact(mins + clean.extra) + " a month: " + exact(mins) + " in minimums plus " + exact(clean.extra) + " extra. When a debt is gone, its minimum moves to the next one.";
  const { avalanche: a, snowball: s } = runs;
  headline(a, s, empty);
  if (empty) return;
  for (const [k, r] of [["a", a], ["s", s]]) {
    $(k + "Date").textContent = r.done ? date(r.months) : "Never";
    const stats = [["Time", r.done ? span(r.months) : "Over 50 years"], ["Interest", r.done ? usd(r.interest) : "No end"], ["First debt gone", r.firstWin ? date(r.firstWin) : "Never"]];
    $(k + "Stats").replaceChildren(...stats.map(([t, v]) => el("div", {}, el("dt", { textContent: t }), el("dd", { textContent: v }))));
  }
  const longest = Math.max(a.months, s.months);
  $("month").max = longest; at = Math.min(at || Math.round(longest * .4), longest); $("month").value = at;
  renderRace(); renderMonth(); renderPlans(); renderCurve(); renderSchedule();
}
function headline(a, s, empty) {
  const v = verdict(a, s), under = underwater(clean.debts), w = $("warn");
  w.hidden = true; $("trade").textContent = "";
  if (empty) { $("verdict").textContent = "Enter a balance to start the race."; return; }
  if (!a.done || !s.done) {
    $("verdict").textContent = a.done ? "Only the avalanche gets you to zero." : "These payments never clear the debt.";
    $("trade").textContent = "Raise the monthly extra until both plans have an end date.";
  } else if (v.saved === 0) {
    $("verdict").textContent = "It is a tie: both plans cost the same.";
    $("trade").textContent = clean.debts.length === 1 ? "Add a second debt to see the plans split." : a.order.join() === s.order.join() ? "Your smallest balance also has the highest rate, so both plans follow the same order." : "The order makes no difference with these numbers.";
  } else {
    const win = v.winner === "avalanche" ? "Avalanche" : "Snowball";
    const faster = v.winner === "avalanche" ? v.months : -v.months;
    $("verdict").textContent = win + " saves " + (v.saved < 10000 ? exact(v.saved) : usd(v.saved)) + (faster > 0 ? " and finishes " + span(faster) + " sooner." : " in interest.");
    $("trade").textContent = v.headStart > 0 ? "Snowball clears its first debt " + span(v.headStart) + " earlier, if you want a quick win." : v.headStart < 0 ? "Avalanche also clears its first debt " + span(-v.headStart) + " earlier." : "Both plans clear their first debt in the same month.";
  }
  if (under.length) { w.hidden = false; w.textContent = "The minimum on " + under.map((d) => d.name).join(" and ") + " does not cover its interest, so that balance grows until extra money reaches it."; }
}

const H = 150, GAP = 34;
function renderRace() {
  const W = Math.max(280, $("race").clientWidth), top = 8, { avalanche: a, snowball: s } = runs;
  const end = Math.max(a.months, s.months), x = (m) => (m / end) * W;
  const start0 = clean.debts.map((d) => d.balance), total = start0.reduce((p, c) => p + c, 0);
  const peak = Math.max(total, ...a.schedule.map((r) => r.balance), ...s.schedule.map((r) => r.balance));
  const g = svg("svg", { viewBox: "0 0 " + W + " " + (2 * H + GAP + top + 4), role: "img", "aria-label": "Balances over time. Avalanche is above the timeline, snowball is mirrored below it." });
  const draw = (r, base, dir) => {
    const rows = [start0, ...r.schedule.map((q) => q.balances)], under = rows.map(() => 0);
    // The last debt to be attacked sits on the axis, so the pile wears away from the outside.
    for (const i of [...r.order].reverse()) {
      const low = rows.map((_, m) => x(m).toFixed(1) + " " + (base + dir * (under[m] / peak) * H).toFixed(1));
      rows.forEach((q, m) => { under[m] += q[i]; });
      const high = rows.map((_, m) => x(m).toFixed(1) + " " + (base + dir * (under[m] / peak) * H).toFixed(1));
      const p = svg("path", { d: "M" + high.join("L") + "L" + low.reverse().join("L") + "Z", fill: COLORS[i % COLORS.length], stroke: "#fff", "stroke-width": 1 });
      p.append(svg("title", {}, clean.debts[i].name)); g.append(p);
    }
  };
  const up = top + H, down = up + GAP;
  draw(a, up, -1); draw(s, down, 1);
  g.append(svg("text", { x: W, y: top + 14, "text-anchor": "end", class: "plan-a" }, "Avalanche"), svg("text", { x: W, y: down + H - 4, "text-anchor": "end", class: "plan-s" }, "Snowball"));
  const years = Math.ceil(end / 12), every = Math.max(1, Math.ceil(years / Math.max(3, Math.floor(W / 90))));
  const [y0, m0] = calendar(start(), 1);
  g.append(svg("text", { x: 0, y: up + 22 }, "Today"));
  for (let y = 1; y <= years; y += every) { const m = y * 12 - m0 + 1; const px = x(m); if (m > 0 && px > 58 && px < W - 30) g.append(svg("line", { x1: px, x2: px, y1: up, y2: up + 6, stroke: "#7c8fa2" }), svg("text", { x: px, y: up + 22, "text-anchor": "middle" }, y0 + y)); }
  const cur = svg("g", { id: "cursor" });
  cur.append(svg("line", { x1: 0, x2: 0, y1: top, y2: down + H, stroke: "#10263b", "stroke-width": 2 }));
  g.append(cur);
  const seek = (e) => { const b = g.getBoundingClientRect(); at = Math.round(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * end); $("month").value = at; stop(); renderMonth(); };
  g.onpointerdown = seek; g.onpointermove = (e) => { if (e.buttons) seek(e); };
  $("race").replaceChildren(g);
  renderRace.x = x;
}
function renderMonth() {
  const line = $("cursor"); if (line) line.setAttribute("transform", "translate(" + renderRace.x(at) + " 0)");
  const owed = (r) => (at === 0 ? clean.debts.reduce((p, d) => p + d.balance, 0) : at > r.months ? 0 : r.schedule[at - 1].balance);
  const left = (r) => r.cleared.filter((c) => c === null || c > at).length;
  const say = (label, r) => label + (owed(r) === 0 ? " is debt free" : " owes " + usd(owed(r)) + " on " + left(r) + (left(r) === 1 ? " debt" : " debts"));
  const text = at === 0 ? "Today: both plans owe " + usd(owed(runs.avalanche)) + "." : date(at) + ", month " + at + ": " + say("avalanche", runs.avalanche) + ", " + say("snowball", runs.snowball) + ".";
  $("readout").textContent = text; $("month").setAttribute("aria-valuetext", text);
}
function stop() { clearInterval(timer); timer = 0; $("play").textContent = "Play"; }

function renderPlans() {
  if (!isPro()) { $("plans").replaceChildren(el("caption", { textContent: "Five plans" })); return; }
  const finished = PLANS.map((p) => runs[p.id]).filter((r) => r.done), best = Math.min(...finished.map((r) => r.interest));
  $("plans").replaceChildren(el("thead", {}, el("tr", {}, ...["Plan", "Debt free", "Interest", "First debt gone"].map((h) => el("th", { textContent: h, scope: "col" })))),
    el("tbody", {}, ...PLANS.map((p) => { const r = runs[p.id]; return el("tr", { className: r.done && r.interest === best ? "best" : "" }, el("th", { scope: "row" }, p.label, el("small", { textContent: p.rule })), el("td", { textContent: r.done ? date(r.months) : "Never" }), el("td", { textContent: r.done ? usd(r.interest) : "No end" }), el("td", { textContent: r.firstWin ? date(r.firstWin) : "Never" })); })));
}
function renderCurve() {
  if (!isPro()) { $("curve").replaceChildren(); $("curveText").textContent = "More each month means less interest."; return; }
  const W = Math.max(280, $("curve").clientWidth), H2 = 210, L = 62, B = 26;
  const max = Math.max(50000, Math.ceil((clean.extra * 2) / 10000) * 10000), pts = extraCurve(clean, max, 24);
  const ok = pts.filter((p) => p.avalanche.done && p.snowball.done);
  const now = runs.avalanche, more = simulate({ ...clean, extra: clean.extra + 5000 }, "avalanche");
  $("curveText").textContent = more.done && now.done ? "Another $50 a month would save " + usd(Math.max(0, now.interest - more.interest)) + (now.months > more.months ? " and " + span(now.months - more.months) : "") + " with the avalanche." : "Raise the extra payment until the plan has an end date.";
  if (!ok.length) { $("curve").replaceChildren(); return; }
  const top = Math.max(...ok.map((p) => Math.max(p.avalanche.interest, p.snowball.interest)), 1);
  const mag = 10 ** Math.floor(Math.log10(top)), step = [0.5, 1, 2, 5].map((k) => k * mag).find((k) => top / k <= 4) || mag * 5, ceil = Math.ceil(top / step) * step;
  const x = (e) => L + (e / max) * (W - L - 8), y = (v) => 14 + (1 - v / ceil) * (H2 - 14);
  const g = svg("svg", { viewBox: "0 0 " + W + " " + (H2 + B + 22), role: "img", "aria-label": "Total interest falls as the extra monthly payment rises, for both plans." });
  for (let v = 0; v <= ceil + 1; v += step) g.append(svg("line", { x1: L, x2: W, y1: y(v), y2: y(v), class: "grid" }), svg("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, usd(v)));
  for (let i = 0; i <= 4; i++) g.append(svg("text", { x: x((max * i) / 4), y: H2 + 20, "text-anchor": i === 4 ? "end" : i ? "middle" : "start" }, usd((max * i) / 4)));
  g.append(svg("text", { x: L, y: H2 + 42 }, "Extra each month"));
  for (const k of ["avalanche", "snowball"]) g.append(svg("path", { class: "line-" + k[0], d: "M" + ok.map((p) => x(p.extra).toFixed(1) + " " + y(p[k].interest).toFixed(1)).join("L") }));
  g.append(svg("text", { x: W, y: 28, "text-anchor": "end", class: "plan-a" }, "Avalanche interest"), svg("text", { x: W, y: 48, "text-anchor": "end", class: "plan-s" }, "Snowball interest"));
  if (now.done) g.append(svg("line", { x1: x(clean.extra), x2: x(clean.extra), y1: y(now.interest), y2: H2, stroke: "#10263b", "stroke-dasharray": "3 3" }), svg("circle", { cx: x(clean.extra), cy: y(now.interest), r: 6, fill: "#10263b" }), svg("text", { x: x(clean.extra) + 10, y: H2 - 10 }, "You: " + usd(clean.extra)));
  $("curve").replaceChildren(g);
}
function renderSchedule() {
  const r = runs[$("schedPlan").value];
  const rows = isPro() ? r.schedule : [];
  $("schedule").replaceChildren(el("thead", {}, el("tr", {}, ...["Month", "Payment", "Interest", ...clean.debts.map((d) => d.name), "Total left"].map((h) => el("th", { textContent: h, scope: "col" })))),
    el("tbody", {}, ...rows.map((m) => el("tr", {}, el("td", { textContent: date(m.month) }), el("td", { textContent: exact(m.payment) }), el("td", { textContent: exact(m.interest) }), ...m.balances.map((b) => el("td", { textContent: exact(b), className: b === 0 ? "zero" : "" })), el("td", { textContent: exact(m.balance), className: m.balance === 0 ? "zero" : "" })))));
}

function note(t) { $("note").textContent = t; clearTimeout(note.t); note.t = setTimeout(() => { $("note").textContent = ""; }, 5000); }
function download(name, mime, text) { const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

async function begin() {
  examples = (await (await fetch("data/examples.json")).json()).examples;
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const c = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({ app: c.slug, buyAllUrl: c.buyAllUrl, mount: "#pro-slot" });
  }
  fillExamples();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* start fresh */ }
  if (saved && Array.isArray(saved.debts) && saved.debts.length) { load({ lumps: [], extra: 0, ...saved }); $("example").value = ""; } else { load(examples[0]); $("example").value = examples[0].id; }
  $("schedPlan").replaceChildren(...PLANS.map((p) => el("option", { value: p.id, textContent: p.label })));
  renderInputs(); update(); applyGate(); renderPlans(); renderCurve(); renderSchedule();
  if (pro) pro.onChange(() => { applyGate(); update(); });

  $("form").onsubmit = (e) => e.preventDefault();
  $("example").onchange = (e) => { const x = examples.find((q) => q.id === e.target.value); if (!x) return; if (x.debts.length > FREE_DEBTS && !needPro("More than three debts")) { e.target.value = e.target.dataset.prev || ""; return; } load(x); renderInputs(); update(); };
  $("add").onclick = () => { if (state.debts.length >= FREE_DEBTS && !needPro("More than three debts")) return; state.debts.push({ name: "New debt", balance: 1000, apr: 20, min: 35 }); custom(); renderInputs(); update(); const last = $("debts").lastChild.querySelector("input"); last.focus(); last.select(); };
  $("extraRange").oninput = (e) => { state.extra = Number(e.target.value); $("extra").value = state.extra; update(); };
  $("extra").oninput = (e) => { state.extra = Math.max(0, Number(e.target.value) || 0); syncRange(); update(); };
  $("start").onchange = (e) => { if (!goodMonth(e.target.value)) { e.target.value = state.start; return; } state.start = lastStart = e.target.value; renderInputs(); update(); };
  $("month").oninput = (e) => { stop(); at = Number(e.target.value); renderMonth(); };
  $("play").onclick = () => {
    if (timer) { stop(); return; }
    const end = Number($("month").max); if (at >= end) at = 0;
    $("play").textContent = "Pause";
    timer = setInterval(() => { at++; $("month").value = at; renderMonth(); if (at >= end) stop(); }, Math.max(40, 5000 / end));
  };
  $("addLump").onclick = () => { if (!needPro("One-time payments") || state.lumps.length >= 24) return; state.lumps.push({ month: 6, amount: 500 }); renderInputs(); update(); };
  $("schedPlan").onchange = renderSchedule;
  $("csv").onclick = () => { if (!needPro("Export CSV")) return; const r = runs[$("schedPlan").value]; download(r.plan + "-schedule.csv", "text/csv", scheduleCsv(clean.debts, r, start())); };
  $("json").onclick = () => { if (needPro("Save plan as JSON")) download("debt-plan.json", "application/json", JSON.stringify({ app: KEY, ...state }, null, 2)); };
  $("importBtn").onclick = () => { if (needPro("Open a saved plan")) $("import").click(); };
  $("import").onchange = async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text()), n = normalize(j);
      if (!n.debts.length) throw 0;
      load({ debts: n.debts.map((d) => ({ name: d.name, balance: d.balance / 100, apr: d.aprBps / 100, min: d.min / 100 })), extra: n.extra / 100, lumps: Object.entries(n.lumps).filter(([m]) => m <= 60).map(([m, c]) => ({ month: Number(m), amount: c / 100 })), start: j.start });
      custom(); renderInputs(); update(); note("Plan opened.");
    } catch { note("That file is not a Debt Payoff Arena plan."); }
    e.target.value = "";
  };
  let w = innerWidth;
  addEventListener("resize", () => { if (w !== innerWidth) { w = innerWidth; if (clean.debts.length) { renderRace(); renderMonth(); renderCurve(); } } });
}
begin();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

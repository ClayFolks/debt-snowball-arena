// Made by Farbod Yekta.
// Debt Payoff Studio web app: portfolio manager, strategy comparison, charts, schedules, scenarios and reports.

import { DEBT_TYPES, STRATEGIES, compareAll, monthLabel, scheduleRows, normalizeScenario } from "./studio.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const LS = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let pro = null;
const isPro = () => Boolean(pro && pro.isUnlocked());
const needPro = (name) => (isPro() ? true : pro ? pro.requirePro(name) : false);
const FREE_DEBTS = 3;

const usd = (c, digits = 0) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
const usd2 = (c) => usd(c, 2);
const pct = (bps) => (bps / 100).toFixed(2).replace(/\.00$/, "") + "%";
const typeLabel = (id) => (DEBT_TYPES.find((t) => t.id === id) || DEBT_TYPES[5]).label;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "className") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

const DEFAULT = {
  start: "2027-01",
  extra: 300,
  debts: [
    { id: "a", name: "Rewards credit card", type: "credit_card", balance: 6800, apr: 26.49, minMode: "dollar", min: 205, dueDay: 8 },
    { id: "b", name: "Store card (0% promo)", type: "credit_card", balance: 2400, apr: 28.99, minMode: "percent", minPct: 3, minFloor: 30, promoApr: 0, promoMonths: 10, revertApr: 28.99, dueDay: 15 },
    { id: "c", name: "Auto loan", type: "auto", balance: 12400, apr: 7.25, minMode: "dollar", min: 345, dueDay: 3 },
    { id: "d", name: "Student loan", type: "student", balance: 14200, apr: 5.5, minMode: "dollar", min: 155, dueDay: 21 },
  ],
  lumps: [{ month: 4, amount: 1500, label: "Tax refund" }],
  consolidation: { apr: 11.5, term: 48, fee: 1 },
  transfer: { promoApr: 0, promoMonths: 18, revertApr: 22.99, fee: 3 },
};

const state = {
  scenario: LS.get("dsa.current", null) || structuredClone(DEFAULT),
  examples: [],
  result: null,
  view: "overview",
  stackStrategy: "avalanche",
  schedStrategy: "avalanche",
  schedDebt: "all",
  editing: null,
  scenarios: LS.get("dsa.scenarios", []),
};

const COLORS = { avalanche: "var(--s1)", snowball: "var(--s2)", custom: "var(--s3)", consolidation: "var(--s4)", transfer: "var(--s5)", minimum: "var(--s0)" };
const LABELS = { avalanche: "Avalanche", snowball: "Snowball", custom: "Custom priority", consolidation: "Consolidation loan", transfer: "Balance transfer", minimum: "Minimum payments only" };

// ------------------------------------------------------------------ portfolio UI
function renderPortfolio() {
  const list = $("#debtList");
  list.replaceChildren();
  const debts = state.scenario.debts;
  debts.forEach((d, i) => {
    const minText = d.minMode === "percent" ? (Number(d.minPct) || 0) + "% of balance (min " + usd(Math.round((Number(d.minFloor ?? 25)) * 100)) + ")" : usd(Math.round((Number(d.min) || 0) * 100)) + " minimum";
    const promo = Number(d.promoMonths) > 0 && d.promoApr !== "" && d.promoApr != null ? "Promo " + Number(d.promoApr) + "% for " + d.promoMonths + " mo" + (d.revertApr !== "" && d.revertApr != null ? ", then " + Number(d.revertApr) + "%" : "") : "";
    const meta = el("div", { className: "meta" }, (Number(d.apr) || 0).toFixed(2) + "% APR · " + minText + (d.dueDay ? " · due day " + d.dueDay : ""));
    const item = el("div", { className: "debt" },
      el("div", { className: "ord" }, String(i + 1)),
      el("div", {},
        el("div", { className: "name" }, d.name, el("span", { className: "type" }, typeLabel(d.type))),
        meta,
        promo ? el("div", { className: "meta promo" }, promo) : null,
        Number(d.btFee) > 0 ? el("div", { className: "meta" }, "Transfer fee " + Number(d.btFee) + "% added to balance") : null),
      el("div", { className: "nums" },
        el("div", { className: "bal" }, usd(Math.round((Number(d.balance) || 0) * 100), 2))),
      el("div", { className: "tools" },
          el("button", { type: "button", title: "Move up", "aria-label": "Move " + d.name + " up", disabled: i === 0, onclick: () => moveDebt(i, -1) }, "Up"),
          el("button", { type: "button", title: "Move down", "aria-label": "Move " + d.name + " down", disabled: i === debts.length - 1, onclick: () => moveDebt(i, 1) }, "Down"),
          el("button", { type: "button", "aria-label": "Edit " + d.name, onclick: () => openDebt(i) }, "Edit"),
          el("button", { type: "button", "aria-label": "Delete " + d.name, disabled: debts.length <= 1, onclick: () => { debts.splice(i, 1); changed(); } }, "Delete")));
    list.append(item);
  });
  const total = debts.reduce((s, d) => s + (Number(d.balance) || 0), 0);
  const weighted = total ? debts.reduce((s, d) => s + (Number(d.balance) || 0) * (Number(d.apr) || 0), 0) / total : 0;
  const mins = state.result ? state.result.scenario.debts.reduce((s, d) => s + 0, 0) : 0;
  $("#portfolioSummary").replaceChildren(
    el("div", {}, el("div", { className: "k" }, "Debts"), el("div", { className: "v" }, String(debts.length))),
    el("div", {}, el("div", { className: "k" }, "Total balance"), el("div", { className: "v" }, usd(Math.round(total * 100)))),
    el("div", {}, el("div", { className: "k" }, "Weighted APR"), el("div", { className: "v" }, weighted.toFixed(2) + "%")));
  renderLumps();
}

function moveDebt(i, by) {
  const debts = state.scenario.debts;
  const j = i + by;
  if (j < 0 || j >= debts.length) return;
  [debts[i], debts[j]] = [debts[j], debts[i]];
  changed();
}

function renderLumps() {
  const box = $("#lumpList");
  box.replaceChildren();
  const lumps = state.scenario.lumps || [];
  if (!lumps.length) { box.append(el("p", { className: "hint" }, "No one-time payments scheduled.")); return; }
  lumps.forEach((l, i) => {
    const label = el("input", { type: "text", value: l.label || "", "aria-label": "Payment label", onchange: (e) => { l.label = e.target.value; changed(); } });
    const month = el("input", { type: "number", min: "1", max: "600", value: l.month, "aria-label": "Month number", title: "Month number from the first payment", onchange: (e) => { l.month = Math.max(1, Math.round(Number(e.target.value) || 1)); changed(); } });
    const amount = el("input", { type: "number", min: "0", step: "50", value: l.amount, "aria-label": "Amount", onchange: (e) => { l.amount = Math.max(0, Number(e.target.value) || 0); changed(); } });
    box.append(el("div", { className: "lump" }, label, month, amount, el("button", { type: "button", "aria-label": "Remove payment", onclick: () => { lumps.splice(i, 1); changed(); } }, "×")));
  });
}

// ------------------------------------------------------------------ debt dialog
function openDebt(index) {
  state.editing = index;
  const d = index == null ? { name: "", type: "credit_card", balance: "", apr: "", minMode: "dollar", min: "", minPct: 3, minFloor: 25 } : state.scenario.debts[index];
  $("#debtDialogTitle").textContent = index == null ? "Add debt" : "Edit debt";
  $("#fName").value = d.name || "";
  $("#fType").value = d.type || "credit_card";
  $("#fDue").value = d.dueDay ?? "";
  $("#fBalance").value = d.balance ?? "";
  $("#fApr").value = d.apr ?? "";
  $("#fMinMode").value = d.minMode === "percent" ? "percent" : "dollar";
  $("#fMin").value = d.min ?? "";
  $("#fMinPct").value = d.minPct ?? 3;
  $("#fFloor").value = d.minFloor ?? 25;
  $("#fPromoApr").value = d.promoApr ?? "";
  $("#fPromoMonths").value = d.promoMonths ?? "";
  $("#fRevert").value = d.revertApr ?? "";
  $("#fBtFee").value = d.btFee ?? "";
  $("#debtError").hidden = true;
  syncMinMode();
  $("#debtDialog").showModal();
  $("#fName").focus();
}
function syncMinMode() {
  const pctMode = $("#fMinMode").value === "percent";
  $("#fMinDollarWrap").hidden = pctMode;
  $("#fMinPctWrap").hidden = !pctMode;
  $("#fFloorWrap").hidden = !pctMode;
}
function saveDebt() {
  const name = $("#fName").value.trim();
  const balance = Number($("#fBalance").value);
  const apr = Number($("#fApr").value);
  const err = $("#debtError");
  if (!name || !(balance > 0) || !(apr >= 0)) { err.hidden = false; err.textContent = "Enter a name, a balance above zero and an APR."; return false; }
  const d = {
    id: state.editing == null ? uid() : state.scenario.debts[state.editing].id,
    name, type: $("#fType").value, balance, apr,
    minMode: $("#fMinMode").value,
    min: Number($("#fMin").value) || 0,
    minPct: Number($("#fMinPct").value) || 0,
    minFloor: $("#fFloor").value === "" ? 25 : Number($("#fFloor").value),
    promoApr: $("#fPromoApr").value === "" ? "" : Number($("#fPromoApr").value),
    promoMonths: $("#fPromoMonths").value === "" ? "" : Number($("#fPromoMonths").value),
    revertApr: $("#fRevert").value === "" ? "" : Number($("#fRevert").value),
    btFee: $("#fBtFee").value === "" ? 0 : Number($("#fBtFee").value),
    dueDay: $("#fDue").value === "" ? "" : Number($("#fDue").value),
  };
  if (state.editing == null) state.scenario.debts.push(d); else state.scenario.debts[state.editing] = d;
  changed();
  return true;
}

// ------------------------------------------------------------------ calculations & rendering
function allResults() {
  const r = state.result;
  const list = [...r.strategies];
  list.push(r.consolidation);
  if (r.transfer.available) list.push(r.transfer);
  return list;
}
const findResult = (id) => (id === "minimum" ? state.result.baseline : allResults().find((x) => x.id === id) || state.result.strategies[0]);

function payoffText(r) {
  if (!r.done) return "Not paid off in 50 years";
  return monthLabel(state.result.scenario.start, r.months);
}

function recompute() {
  // apply balance transfer fee already charged: engine doesn't add btFee automatically; do it here by adjusting balances copy
  const input = structuredClone(state.scenario);
  input.debts = input.debts.map((d) => ({ ...d, balance: (Number(d.balance) || 0) * (1 + (Number(d.btFee) || 0) / 100) }));
  state.result = compareAll(input);
  renderPortfolio();
  renderOverview();
  renderStrategies();
  renderSchedule();
  renderScenarios();
  renderStatus();
}

function changed() {
  LS.set("dsa.current", state.scenario);
  recompute();
}

function renderOverview() {
  const r = state.result;
  const candidates = allResults().filter((x) => x.done);
  const best = candidates.slice().sort((a, b) => a.interest - b.interest || a.months - b.months)[0];
  const totalBalance = r.scenario.debts.reduce((s, d) => s + d.balance, 0);
  const kpis = $("#kpis");
  kpis.replaceChildren(
    kpi("Total debt", usd(totalBalance), r.scenario.debts.length + " debts"),
    kpi("Lowest interest strategy", best ? LABELS[best.id] : "None", best ? "Paid off " + payoffText(best) : "Increase payments", true),
    kpi("Interest with best strategy", best ? usd(best.interest) : "—", best ? "Total interest paid" : ""),
    kpi("Interest saved vs. minimums", best && best.interestSaved != null ? usd(best.interestSaved) : "—", "Compared with paying minimums only", true),
    kpi("Time saved vs. minimums", best && best.monthsSaved != null ? best.monthsSaved + " months" : "—", r.baseline.done ? "Minimums only: " + r.baseline.months + " months" : "Minimums never pay off"),
  );

  const t = $("#compareTable");
  const head = ["Strategy", "Rule", "Payoff date", "Months", "Total interest", "Interest saved", "Months saved", "Total paid"];
  const thead = el("thead", {}, el("tr", {}, head.map((h, i) => el("th", { className: i >= 3 ? "num" : "" }, h))));
  const tb = el("tbody");
  const rules = { avalanche: "Highest APR first", snowball: "Lowest balance first", custom: "Portfolio order", consolidation: "One fixed loan", transfer: "Promo card for card balances", minimum: "No extra, no rollover" };
  const rows = [...allResults(), r.baseline];
  for (const x of rows) {
    const tr = el("tr", { className: best && x.id === best.id ? "best" : "" },
      el("td", {}, el("span", { className: "swatch", style: "background:" + COLORS[x.id] }), LABELS[x.id]),
      el("td", {}, rules[x.id]),
      el("td", {}, payoffText(x)),
      el("td", { className: "num" }, x.done ? String(x.months) : "—"),
      el("td", { className: "num" }, x.done ? usd2(x.interest) : usd2(x.interest) + " so far"),
      el("td", { className: "num" + (x.interestSaved > 0 ? " pos" : "") }, x.id === "minimum" ? "Baseline" : x.interestSaved == null ? "—" : usd2(x.interestSaved)),
      el("td", { className: "num" }, x.id === "minimum" ? "Baseline" : x.monthsSaved == null ? "—" : String(x.monthsSaved)),
      el("td", { className: "num" }, usd2(x.paid)));
    tb.append(tr);
  }
  t.replaceChildren(thead, tb);
  $("#baselineNote").textContent = "Baseline: minimum payments only" + (r.baseline.done ? ", paid off " + payoffText(r.baseline) + " with " + usd(r.baseline.interest) + " interest" : ", not paid off within 50 years");

  const horizon = Math.max(1, ...allResults().filter((x) => x.done).map((x) => x.months));
  const clip = (vals) => vals.slice(0, horizon + 1);
  const series = rows.filter((x) => x.schedule.length).map((x) => ({ id: x.id, label: LABELS[x.id], color: COLORS[x.id], values: clip([x.schedule[0].start, ...x.schedule.map((m) => m.end)]), dashed: x.id === "minimum" }));
  lineChart($("#chartBalance"), series, { yFormat: (v) => compact(v) });
  const cum = rows.filter((x) => x.schedule.length).map((x) => { let s = 0; return { id: x.id, label: LABELS[x.id], color: COLORS[x.id], dashed: x.id === "minimum", values: clip([0, ...x.schedule.map((m) => (s += m.interest))]) }; });
  lineChart($("#chartInterest"), cum, { yFormat: (v) => compact(v) });
  stackedChart($("#chartStack"), findResult(state.stackStrategy));
}

function kpi(k, v, s, good) {
  return el("div", { className: "kpi" + (good ? " good" : "") }, el("div", { className: "k" }, k), el("div", { className: "v", title: v }, v), s ? el("div", { className: "s" }, s) : null);
}
function compact(cents) {
  const v = cents / 100;
  if (Math.abs(v) >= 1e6) return "$" + (v / 1e6).toFixed(1) + "M";
  if (Math.abs(v) >= 1000) return "$" + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + "k";
  return "$" + Math.round(v);
}

// ------------------------------------------------------------------ charts (SVG)
const SVGNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}, text) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * p;
}

function chartFrame(W, H, pad, maxY, months, yFormat, start) {
  const svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img" });
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const x = (m) => pad.l + (months ? (m / months) * iw : 0);
  const y = (v) => pad.t + ih - (v / maxY) * ih;
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    svg.append(svgEl("line", { class: "gridline", x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }));
    svg.append(svgEl("text", { x: pad.l - 8, y: y(v) + 4, "text-anchor": "end" }, yFormat(v)));
  }
  svg.append(svgEl("line", { class: "axis", x1: pad.l, x2: W - pad.r, y1: pad.t + ih, y2: pad.t + ih }));
  const ticks = Math.min(6, Math.max(1, months));
  for (let i = 0; i <= ticks; i++) {
    const m = Math.round((months / ticks) * i);
    const label = m === 0 ? monthLabel(start, 1) : monthLabel(start, m);
    svg.append(svgEl("text", { x: x(m), y: pad.t + ih + 18, "text-anchor": i === 0 ? "start" : i === ticks ? "end" : "middle" }, label));
  }
  return { svg, x, y, iw, ih };
}

function legend(svg, items, x0, y0, W) {
  let x = x0;
  const g = svgEl("g", { class: "legend" });
  for (const it of items) {
    g.append(svgEl("line", { x1: x, x2: x + 18, y1: y0 - 4, y2: y0 - 4, stroke: it.color, "stroke-width": 2.5, "stroke-dasharray": it.dashed ? "4 3" : "" }));
    const t = svgEl("text", { x: x + 23, y: y0 }, it.label);
    g.append(t);
    x += 30 + it.label.length * 6.2;
    if (x > W - 120) { x = x0; y0 += 16; }
  }
  svg.append(g);
}

function lineChart(container, series, opts) {
  container.replaceChildren();
  const W = 640, H = 280, pad = { l: 58, r: 16, t: 34, b: 32 };
  const months = Math.max(1, ...series.map((s) => s.values.length - 1));
  const maxY = niceMax(Math.max(1, ...series.map((s) => Math.max(...s.values))));
  const { svg, x, y } = chartFrame(W, H, pad, maxY, months, opts.yFormat, state.result.scenario.start);
  for (const s of series) {
    const d = s.values.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join(" ");
    svg.append(svgEl("path", { d, fill: "none", stroke: s.color, "stroke-width": s.id === "minimum" ? 1.5 : 2.2, "stroke-dasharray": s.dashed ? "5 4" : "", "stroke-linejoin": "round" }));
  }
  legend(svg, series, pad.l, 16, W);
  container.append(svg);
}

function stackedChart(container, result) {
  container.replaceChildren();
  const W = 1280, H = 280, pad = { l: 58, r: 16, t: 34, b: 32 };
  const sched = result.schedule;
  const months = Math.max(1, sched.length);
  const maxY = niceMax(Math.max(1, ...sched.map((m) => m.payment)));
  const { svg, x, y, iw } = chartFrame(W, H, pad, maxY, months, compact, state.result.scenario.start);
  const bw = Math.max(1, (iw / months) * 0.78);
  sched.forEach((m, i) => {
    const cx = x(i + 1) - bw / 2 - (iw / months) / 2 + (iw / months) / 2;
    const x0 = x(i) + ((iw / months) - bw) / 2 + (iw / months) * 0 ; 
    const left = pad.l + (i / months) * iw + ((iw / months) - bw) / 2;
    const principal = Math.max(0, m.principal);
    const yP = y(principal), yT = y(principal + m.interest), yB = y(0);
    svg.append(svgEl("rect", { x: left, y: yP, width: bw, height: Math.max(0, yB - yP), fill: "var(--s1)" }));
    svg.append(svgEl("rect", { x: left, y: yT, width: bw, height: Math.max(0, yP - yT), fill: "var(--s3)" }));
  });
  legend(svg, [{ label: "Principal", color: "var(--s1)" }, { label: "Interest", color: "var(--s3)" }], pad.l, 16, W);
  container.append(svg);
}

// ------------------------------------------------------------------ strategies view
function renderStrategies() {
  const r = state.result;
  const box = $("#strategyCards");
  box.replaceChildren();
  const candidates = allResults().filter((x) => x.done);
  const best = candidates.slice().sort((a, b) => a.interest - b.interest)[0];
  const budget = r.scenario.debts.length ? null : null;
  for (const s of r.strategies) {
    const freed = r.scenario.debts.reduce((sum, d) => sum, 0);
    const card = el("div", { className: "sc" + (best && best.id === s.id ? " best" : "") },
      el("div", { className: "top" }, el("h3", {}, LABELS[s.id]), el("span", { className: "rule" }, STRATEGIES.find((x) => x.id === s.id).rule)),
      el("div", { className: "date" }, payoffText(s)),
      el("dl", {},
        el("dt", {}, "Months to payoff"), el("dd", {}, s.done ? String(s.months) : "—"),
        el("dt", {}, "Total interest"), el("dd", {}, usd2(s.interest)),
        el("dt", {}, "Interest saved vs. minimums"), el("dd", {}, s.interestSaved == null ? "—" : usd2(s.interestSaved)),
        el("dt", {}, "Months saved vs. minimums"), el("dd", {}, s.monthsSaved == null ? "—" : String(s.monthsSaved)),
        el("dt", {}, "Monthly payment budget"), el("dd", {}, s.monthlyBudget == null ? "—" : usd2(s.monthlyBudget)),
        el("dt", {}, "First debt cleared"), el("dd", {}, (() => { const c = s.cleared.filter((x) => x != null); return c.length ? monthLabel(r.scenario.start, Math.min(...c)) : "—"; })())));
    box.append(card);
  }
  const c = r.consolidation;
  $("#consDetail").replaceChildren(el("dl", {},
    el("dt", {}, "Loan amount (incl. fee)"), el("dd", {}, usd2(c.principal)),
    el("dt", {}, "Origination fee"), el("dd", {}, usd2(c.fee)),
    el("dt", {}, "Fixed monthly payment"), el("dd", {}, usd2(c.payment)),
    el("dt", {}, "Payoff date"), el("dd", {}, payoffText(c)),
    el("dt", {}, "Total interest and fees"), el("dd", {}, usd2(c.interest)),
    el("dt", {}, "Interest saved vs. minimums"), el("dd", {}, c.interestSaved == null ? "—" : usd2(c.interestSaved)),
    el("dt", {}, "Compared with best payoff strategy"), el("dd", {}, best ? (c.interest - best.interest >= 0 ? usd2(c.interest - best.interest) + " more interest than " + LABELS[best.id] : usd2(best.interest - c.interest) + " less interest than " + LABELS[best.id]) : "—")));

  const bt = r.transfer;
  const det = $("#btDetail");
  if (!bt.available) det.replaceChildren(el("p", {}, "Add at least one credit card to compare a balance transfer."));
  else det.replaceChildren(el("dl", {},
    el("dt", {}, "Card balances transferred"), el("dd", {}, usd2(bt.transferred) + " (" + bt.cards + ")"),
    el("dt", {}, "Transfer fee"), el("dd", {}, usd2(bt.fee)),
    el("dt", {}, "Payoff date"), el("dd", {}, payoffText(bt)),
    el("dt", {}, "Total interest and fees"), el("dd", {}, usd2(bt.interest)),
    el("dt", {}, "Interest saved vs. minimums"), el("dd", {}, bt.interestSaved == null ? "—" : usd2(bt.interestSaved)),
    el("dt", {}, "Compared with avalanche"), el("dd", {}, (() => { const a = r.strategies[0]; if (!a.done || !bt.done) return "—"; const diff = a.interest - bt.interest; return diff >= 0 ? usd2(diff) + " less interest" : usd2(-diff) + " more interest"; })())));

  const t = $("#orderTable");
  const debts = r.scenario.debts;
  const thead = el("thead", {}, el("tr", {}, el("th", {}, "Debt"), el("th", {}, "Type"), el("th", { className: "num" }, "Balance"), el("th", { className: "num" }, "APR"),
    ...r.strategies.map((s) => el("th", { className: "num" }, LABELS[s.id] + " payoff"))));
  const tb = el("tbody");
  debts.forEach((d, i) => {
    tb.append(el("tr", {}, el("td", {}, d.name), el("td", {}, typeLabel(d.type)), el("td", { className: "num" }, usd2(d.balance)), el("td", { className: "num" }, pct(d.aprBps)),
      ...r.strategies.map((s) => el("td", { className: "num" }, s.cleared[i] ? monthLabel(r.scenario.start, s.cleared[i]) + " (#" + (s.order.indexOf(i) + 1) + ")" : "—"))));
  });
  t.replaceChildren(thead, tb);
}

// ------------------------------------------------------------------ schedule
function fillStrategySelects() {
  const ids = [...STRATEGIES.map((s) => s.id), "consolidation", ...(state.result.transfer.available ? ["transfer"] : []), "minimum"];
  for (const sel of [$("#stackStrategy"), $("#schedStrategy")]) {
    const prev = sel.value;
    sel.replaceChildren(...ids.map((id) => el("option", { value: id }, LABELS[id])));
    sel.value = ids.includes(prev) ? prev : sel.id === "stackStrategy" ? state.stackStrategy : state.schedStrategy;
  }
  const ds = $("#schedDebt");
  const prev = state.schedDebt;
  ds.replaceChildren(el("option", { value: "all" }, "Entire portfolio"), ...state.result.scenario.debts.map((d, i) => el("option", { value: String(i) }, d.name)));
  ds.value = [...ds.options].some((o) => o.value === prev) ? prev : "all";
  state.schedDebt = ds.value;
}

function renderSchedule() {
  fillStrategySelects();
  const res = findResult(state.schedStrategy);
  const debtIdx = state.schedDebt === "all" || res.id === "consolidation" || res.id === "transfer" ? null : Number(state.schedDebt);
  const rows = scheduleRows(res, debtIdx);
  const t = $("#scheduleTable");
  const head = ["Month", "Date", "Starting balance", "Payment", "Principal", "Interest", "Ending balance"];
  const tb = el("tbody");
  for (const r of rows) {
    tb.append(el("tr", {}, el("td", {}, String(r.month)), el("td", {}, monthLabel(state.result.scenario.start, r.month)),
      el("td", { className: "num" }, usd2(r.start)), el("td", { className: "num" }, usd2(r.payment)), el("td", { className: "num" }, usd2(r.principal)),
      el("td", { className: "num" }, usd2(r.interest)), el("td", { className: "num" }, usd2(r.end))));
  }
  t.replaceChildren(el("thead", {}, el("tr", {}, head.map((h, i) => el("th", { className: i >= 2 ? "num" : "" }, h)))), tb);
  const sumPay = rows.reduce((s, r) => s + r.payment, 0), sumInt = rows.reduce((s, r) => s + r.interest, 0), sumPrin = rows.reduce((s, r) => s + r.principal, 0);
  $("#scheduleFoot").replaceChildren(
    el("span", {}, rows.length + " months"),
    el("span", {}, "Total payments " + usd2(sumPay)),
    el("span", {}, "Principal " + usd2(sumPrin)),
    el("span", {}, "Interest " + usd2(sumInt)),
    ...(debtIdx == null && (res.id === "consolidation" || res.id === "transfer") ? [el("span", {}, "Shown as a consolidated balance")] : []));
}

// ------------------------------------------------------------------ scenarios
function renderScenarios() {
  const t = $("#scenarioTable");
  const thead = el("thead", {}, el("tr", {}, ["Scenario", "Saved", "Debts", "Total balance", "Best strategy", ""].map((h) => el("th", {}, h))));
  const tb = el("tbody");
  if (!state.scenarios.length) tb.append(el("tr", {}, el("td", { colspan: "6", className: "muted" }, "No saved scenarios yet.")));
  for (const s of state.scenarios) {
    const total = s.scenario.debts.reduce((a, d) => a + (Number(d.balance) || 0), 0);
    tb.append(el("tr", {}, el("td", {}, s.name), el("td", {}, new Date(s.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })),
      el("td", {}, String(s.scenario.debts.length)), el("td", {}, usd(Math.round(total * 100))), el("td", {}, s.best || ""),
      el("td", {}, el("button", { type: "button", className: "small", onclick: () => { state.scenario = structuredClone(s.scenario); syncInputs(); changed(); setView("overview"); } }, "Load"), " ",
        el("button", { type: "button", className: "small", onclick: () => { state.scenarios = state.scenarios.filter((x) => x !== s); LS.set("dsa.scenarios", state.scenarios); renderScenarios(); } }, "Delete"))));
  }
  t.replaceChildren(thead, tb);
}

function bestLabel() {
  const c = allResults().filter((x) => x.done).sort((a, b) => a.interest - b.interest)[0];
  return c ? LABELS[c.id] : "";
}

function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function csvCell(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

function exportSchedule(kind) {
  if (!needPro(kind === "csv" ? "CSV export" : "JSON export")) return;
  const res = findResult(state.schedStrategy);
  const debtIdx = state.schedDebt === "all" || res.id === "consolidation" || res.id === "transfer" ? null : Number(state.schedDebt);
  const rows = scheduleRows(res, debtIdx);
  const start = state.result.scenario.start;
  if (kind === "csv") {
    const lines = [["Month", "Date", "Starting balance", "Payment", "Principal", "Interest", "Ending balance"].join(",")];
    for (const r of rows) lines.push([r.month, monthLabel(start, r.month), (r.start / 100).toFixed(2), (r.payment / 100).toFixed(2), (r.principal / 100).toFixed(2), (r.interest / 100).toFixed(2), (r.end / 100).toFixed(2)].map(csvCell).join(","));
    download("debt-payoff-" + res.id + "-schedule.csv", "text/csv", lines.join("\r\n") + "\r\n");
  } else {
    download("debt-payoff-" + res.id + "-schedule.json", "application/json", JSON.stringify({ strategy: res.id, start, rows: rows.map((r) => ({ month: r.month, date: monthLabel(start, r.month), startingBalance: r.start / 100, payment: r.payment / 100, principal: r.principal / 100, interest: r.interest / 100, endingBalance: r.end / 100 })) }, null, 2));
  }
}

// ------------------------------------------------------------------ report
function buildReport() {
  const r = state.result;
  const start = r.scenario.start;
  const money = (c) => usd2(c);
  let html = "<h1>Debt Payoff Plan</h1><p class=\"muted\">Prepared " + new Date().toLocaleDateString("en-US", { dateStyle: "long" }) + " · First payment " + monthLabel(start, 1) + " · Copyright (c) 2026 ClayFolks.</p>";
  html += "<h2>Portfolio</h2><table><thead><tr><th>#</th><th>Debt</th><th>Type</th><th class=\"num\">Balance</th><th class=\"num\">APR</th><th>Minimum</th><th>Promo</th><th>Due day</th></tr></thead><tbody>";
  state.scenario.debts.forEach((d, i) => {
    html += "<tr><td>" + (i + 1) + "</td><td>" + esc(d.name) + "</td><td>" + typeLabel(d.type) + "</td><td class=\"num\">" + usd2(Math.round(d.balance * 100)) + "</td><td class=\"num\">" + Number(d.apr).toFixed(2) + "%</td><td>" + (d.minMode === "percent" ? Number(d.minPct) + "% (floor " + usd(Math.round((d.minFloor ?? 25) * 100)) + ")" : usd2(Math.round((d.min || 0) * 100))) + "</td><td>" + (Number(d.promoMonths) > 0 ? Number(d.promoApr) + "% for " + d.promoMonths + " months" : "—") + "</td><td>" + (d.dueDay || "—") + "</td></tr>";
  });
  html += "</tbody></table><p>Extra monthly payment: " + usd2(Math.round((Number(state.scenario.extra) || 0) * 100)) + (state.scenario.lumps.length ? " · One-time payments: " + state.scenario.lumps.map((l) => esc(l.label || "Lump sum") + " " + usd(Math.round(l.amount * 100)) + " in month " + l.month).join("; ") : "") + "</p>";
  html += "<h2>Strategy comparison</h2><table><thead><tr><th>Strategy</th><th>Payoff</th><th class=\"num\">Months</th><th class=\"num\">Total interest</th><th class=\"num\">Interest saved</th><th class=\"num\">Months saved</th></tr></thead><tbody>";
  for (const x of [...allResults(), r.baseline]) {
    html += "<tr><td>" + LABELS[x.id] + "</td><td>" + payoffText(x) + "</td><td class=\"num\">" + (x.done ? x.months : "—") + "</td><td class=\"num\">" + money(x.interest) + "</td><td class=\"num\">" + (x.id === "minimum" ? "Baseline" : x.interestSaved == null ? "—" : money(x.interestSaved)) + "</td><td class=\"num\">" + (x.id === "minimum" ? "Baseline" : x.monthsSaved == null ? "—" : x.monthsSaved) + "</td></tr>";
  }
  html += "</tbody></table>";
  const best = allResults().filter((x) => x.done).sort((a, b) => a.interest - b.interest)[0] || r.strategies[0];
  html += "<h2>Recommended schedule: " + LABELS[best.id] + "</h2><table><thead><tr><th>Month</th><th>Date</th><th class=\"num\">Starting balance</th><th class=\"num\">Payment</th><th class=\"num\">Principal</th><th class=\"num\">Interest</th><th class=\"num\">Ending balance</th></tr></thead><tbody>";
  for (const row of scheduleRows(best, null)) html += "<tr><td>" + row.month + "</td><td>" + monthLabel(start, row.month) + "</td><td class=\"num\">" + money(row.start) + "</td><td class=\"num\">" + money(row.payment) + "</td><td class=\"num\">" + money(row.principal) + "</td><td class=\"num\">" + money(row.interest) + "</td><td class=\"num\">" + money(row.end) + "</td></tr>";
  html += "</tbody></table><p class=\"muted\">Estimates assume fixed terms and no new charges. This is a planning tool, not financial advice.</p>";
  $("#printReport").innerHTML = html;
}

function renderStatus() {
  const r = state.result;
  $("#stDebts").textContent = r.scenario.debts.length + " debts · " + usd(r.scenario.debts.reduce((s, d) => s + d.balance, 0));
  const a = r.strategies[0];
  $("#stBudget").textContent = a.monthlyBudget != null ? "Monthly budget " + usd2(a.monthlyBudget) : "";
  $("#stBest").textContent = bestLabel() ? "Lowest interest: " + bestLabel() : "";
}

function setView(v) {
  state.view = v;
  for (const b of $$(".views [data-view]")) b.setAttribute("aria-selected", String(b.dataset.view === v));
  for (const s of $$(".view")) s.hidden = s.id !== "view-" + v;
}

function syncInputs() {
  $("#extra").value = state.scenario.extra ?? 0;
  $("#start").value = state.scenario.start || DEFAULT.start;
  const c = state.scenario.consolidation || DEFAULT.consolidation;
  $("#consApr").value = c.apr; $("#consTerm").value = c.term; $("#consFee").value = c.fee;
  const b = state.scenario.transfer || DEFAULT.transfer;
  $("#btApr").value = b.promoApr; $("#btMonths").value = b.promoMonths; $("#btRevert").value = b.revertApr; $("#btFee").value = b.fee;
}

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  LS.set("dsa.theme", t);
  $("#themeBtn").textContent = t === "dark" ? "Light" : "Dark";
}
function applyGate() {
  $$("[data-pro-tag]").forEach((t) => { t.hidden = isPro(); });
}

async function init() {
  applyTheme(LS.get("dsa.theme", "dark"));
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const c = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({ app: c.slug, buyAllUrl: c.buyAllUrl, mount: "#pro-slot" });
    pro.onChange(() => { applyGate(); if (state.result) recompute(); });
  }
  applyGate();
  $("#fType").replaceChildren(...DEBT_TYPES.map((t) => el("option", { value: t.id }, t.label)));
  try {
    const data = await fetch("data/examples.json").then((r) => r.json());
    state.examples = data.examples || [];
  } catch {}
  $("#example").replaceChildren(el("option", { value: "" }, "Current portfolio"), el("option", { value: "studio" }, "Household portfolio with promo card"),
    ...state.examples.map((x) => el("option", { value: x.id }, x.label)));

  if (!state.scenario.consolidation) state.scenario.consolidation = { ...DEFAULT.consolidation };
  if (!state.scenario.transfer) state.scenario.transfer = { ...DEFAULT.transfer };
  if (!state.scenario.lumps) state.scenario.lumps = [];
  syncInputs();
  recompute();

  $("#themeBtn").onclick = () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  $$(".views [data-view]").forEach((b) => { b.onclick = () => setView(b.dataset.view); });
  $("#addDebt").onclick = () => { if (state.scenario.debts.length >= FREE_DEBTS && !needPro("More than three debts")) return; openDebt(null); };
  $("#debtCancel").onclick = () => $("#debtDialog").close();
  $("#fMinMode").onchange = syncMinMode;
  $("#debtForm").addEventListener("submit", (e) => { e.preventDefault(); if (saveDebt()) $("#debtDialog").close(); });
  $("#extra").onchange = (e) => { state.scenario.extra = Math.max(0, Number(e.target.value) || 0); changed(); };
  $("#start").onchange = (e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { state.scenario.start = e.target.value; changed(); } };
  $("#addLump").onclick = () => { if (!needPro("One-time payments")) return; state.scenario.lumps.push({ month: 6, amount: 500, label: "Bonus" }); changed(); };
  for (const [id, group, key] of [["#consApr", "consolidation", "apr"], ["#consTerm", "consolidation", "term"], ["#consFee", "consolidation", "fee"], ["#btApr", "transfer", "promoApr"], ["#btMonths", "transfer", "promoMonths"], ["#btRevert", "transfer", "revertApr"], ["#btFee", "transfer", "fee"]]) {
    $(id).onchange = (e) => { state.scenario[group][key] = Number(e.target.value) || 0; changed(); };
  }
  $("#stackStrategy").onchange = (e) => { state.stackStrategy = e.target.value; stackedChart($("#chartStack"), findResult(state.stackStrategy)); };
  $("#schedStrategy").onchange = (e) => { state.schedStrategy = e.target.value; renderSchedule(); };
  $("#schedDebt").onchange = (e) => { state.schedDebt = e.target.value; renderSchedule(); };
  $("#exportCsv").onclick = () => exportSchedule("csv");
  $("#exportJson").onclick = () => exportSchedule("json");
  $("#example").onchange = (e) => {
    const v = e.target.value;
    if (!v) return;
    if (v === "studio") state.scenario = structuredClone(DEFAULT);
    else {
      const x = state.examples.find((q) => q.id === v);
      if (!x) return;
      if (x.debts.length > FREE_DEBTS && !needPro("More than three debts")) { e.target.value = ""; return; }
      state.scenario = { ...structuredClone(DEFAULT), extra: x.extra, debts: x.debts.map((d, i) => ({ id: uid(), type: /card/i.test(d.name) ? "credit_card" : /car/i.test(d.name) ? "auto" : /student/i.test(d.name) ? "student" : "personal", minMode: "dollar", ...d })), lumps: [] };
    }
    e.target.value = "";
    syncInputs(); changed();
  };
  $("#saveScenario").onclick = () => {
    if (!needPro("Saving scenarios")) return;
    const name = prompt("Scenario name", "Scenario " + (state.scenarios.length + 1));
    if (!name) return;
    state.scenarios.unshift({ id: uid(), name, at: Date.now(), scenario: structuredClone(state.scenario), best: bestLabel() });
    LS.set("dsa.scenarios", state.scenarios);
    renderScenarios();
  };
  $("#downloadScenario").onclick = () => { if (!needPro("Scenario export")) return; download("debt-payoff-scenario.json", "application/json", JSON.stringify(state.scenario, null, 2)); };
  $("#openScenario").onclick = () => { if (!needPro("Scenario import")) return; $("#scenarioFile").click(); };
  $("#scenarioFile").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try { const data = JSON.parse(await f.text()); if (!Array.isArray(data.debts)) throw new Error("No debts"); state.scenario = { ...structuredClone(DEFAULT), ...data }; syncInputs(); changed(); $("#scenarioNote").textContent = "Loaded " + f.name; }
    catch { $("#scenarioNote").textContent = "That file is not a saved scenario."; }
  };
  $("#printBtn").onclick = () => { if (!needPro("Printable payoff plan report")) return; buildReport(); window.print(); };

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  window.DSA = { state, recompute };
}
init();

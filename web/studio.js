// Made by Farbod Yekta.
// Debt Payoff Studio engine: portfolio amortization with promo APRs, percentage minimums,
// strategy comparison, consolidation and balance-transfer analysis.
// Money is whole cents and rates are whole basis points. Shared by the web app, the Node.js API and the mobile app.

export const MAX_MONTHS = 600;
export const DEBT_TYPES = [
  { id: "credit_card", label: "Credit card" },
  { id: "auto", label: "Auto loan" },
  { id: "student", label: "Student loan" },
  { id: "personal", label: "Personal loan" },
  { id: "mortgage", label: "Mortgage" },
  { id: "other", label: "Other" },
];
export const STRATEGIES = [
  { id: "avalanche", label: "Avalanche", rule: "Highest APR first" },
  { id: "snowball", label: "Snowball", rule: "Lowest balance first" },
  { id: "custom", label: "Custom priority", rule: "Your portfolio order" },
];

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clamp = (v, lo, hi, d = 0) => Math.min(hi, Math.max(lo, num(v, d)));
export const toCents = (v) => Math.round(clamp(v, 0, 1e8) * 100);
const bps = (v) => Math.round(clamp(v, 0, 99.99) * 100);

/** Monthly interest, rounded half up to the cent. */
export const monthlyInterest = (balance, aprBps) => Math.floor((balance * aprBps + 60000) / 120000);

export function normalizeDebt(d, i = 0) {
  d = d && typeof d === "object" ? d : {};
  const type = DEBT_TYPES.some((t) => t.id === d.type) ? d.type : "credit_card";
  const promoMonths = d.promoMonths === "" || d.promoMonths == null ? 0 : Math.round(clamp(d.promoMonths, 0, MAX_MONTHS));
  const hasPromo = promoMonths > 0 && d.promoApr !== "" && d.promoApr != null;
  return {
    id: d.id || "d" + (i + 1),
    name: String(d.name || "Debt " + (i + 1)).slice(0, 48),
    type,
    balance: toCents(d.balance),
    aprBps: bps(d.apr),
    minMode: d.minMode === "percent" ? "percent" : "dollar",
    min: toCents(d.min),
    minPctBps: Math.round(clamp(d.minPct, 0, 100) * 100),
    minFloor: toCents(d.minFloor ?? 25),
    promoAprBps: hasPromo ? bps(d.promoApr) : null,
    promoMonths: hasPromo ? promoMonths : 0,
    revertAprBps: d.revertApr === "" || d.revertApr == null ? null : bps(d.revertApr),
    btFeeBps: Math.round(clamp(d.btFee, 0, 10) * 100),
    dueDay: d.dueDay === "" || d.dueDay == null ? null : Math.round(clamp(d.dueDay, 1, 31, 1)),
  };
}

export function normalizeScenario(input) {
  const src = input && typeof input === "object" ? input : {};
  const debts = (Array.isArray(src.debts) ? src.debts : []).slice(0, 30).map(normalizeDebt).filter((d) => d.balance > 0);
  const lumps = {};
  const lumpList = [];
  for (const l of (Array.isArray(src.lumps) ? src.lumps : []).slice(0, 60)) {
    const month = Math.round(clamp(l && l.month, 0, MAX_MONTHS));
    const amount = toCents(l && l.amount);
    if (month >= 1 && amount > 0) { lumps[month] = (lumps[month] || 0) + amount; lumpList.push({ month, amount, label: String((l && l.label) || "Lump sum").slice(0, 40) }); }
  }
  const c = src.consolidation && typeof src.consolidation === "object" ? src.consolidation : {};
  const b = src.transfer && typeof src.transfer === "object" ? src.transfer : {};
  return {
    debts,
    extra: toCents(src.extra),
    lumps,
    lumpList,
    start: /^\d{4}-\d{2}$/.test(src.start || "") ? src.start : new Date().toISOString().slice(0, 7),
    consolidation: {
      aprBps: bps(c.apr ?? 11.5),
      term: Math.round(clamp(c.term ?? 48, 1, 360, 48)),
      feeBps: Math.round(clamp(c.fee ?? 0, 0, 15) * 100),
    },
    transfer: {
      promoAprBps: bps(b.promoApr ?? 0),
      promoMonths: Math.round(clamp(b.promoMonths ?? 18, 0, 60, 18)),
      revertAprBps: bps(b.revertApr ?? 22.99),
      feeBps: Math.round(clamp(b.fee ?? 3, 0, 10) * 100),
    },
  };
}

const rateFor = (d, m) => {
  if (d.promoAprBps != null && m <= d.promoMonths) return d.promoAprBps;
  if (d.promoAprBps != null && d.revertAprBps != null) return d.revertAprBps;
  return d.aprBps;
};

function minimumFor(d, balanceAfterInterest) {
  let min;
  if (d.minMode === "percent") {
    min = Math.max(d.minFloor, Math.floor((balanceAfterInterest * d.minPctBps + 5000) / 10000));
  } else min = d.min;
  return Math.min(min, balanceAfterInterest);
}

export function priorityOrder(debts, strategy, month = 1) {
  const idx = debts.map((_, i) => i);
  if (strategy === "avalanche") return idx.sort((a, b) => rateFor(debts[b], month) - rateFor(debts[a], month) || debts[a].balance - debts[b].balance || a - b);
  if (strategy === "snowball") return idx.sort((a, b) => debts[a].balance - debts[b].balance || rateFor(debts[b], month) - rateFor(debts[a], month) || a - b);
  return idx;
}

/**
 * Simulate one strategy month by month.
 * Each month: interest accrues, every open debt receives its minimum, then the extra budget,
 * lump sums and minimums freed by paid-off debts go to the priority target.
 * strategy "minimum" pays minimums only, with no extra money and no rollover.
 */
export function simulate(scenario, strategy) {
  const { debts, extra, lumps } = scenario;
  const minimumOnly = strategy === "minimum";
  const bal = debts.map((d) => d.balance);
  const baseMin = debts.map((d) => minimumFor(d, d.balance + monthlyInterest(d.balance, rateFor(d, 1))));
  const budgetBase = baseMin.reduce((a, b) => a + b, 0);
  const cleared = debts.map(() => null);
  const schedule = [];
  let totalInterest = 0, totalPaid = 0, m = 0;
  while (bal.some((b) => b > 0) && m < MAX_MONTHS) {
    m++;
    const rows = [];
    let monthInterest = 0, paid = 0;
    const startBal = [...bal];
    const interest = bal.map((b, i) => (b > 0 ? monthlyInterest(b, rateFor(debts[i], m)) : 0));
    interest.forEach((x, i) => { bal[i] += x; monthInterest += x; });
    const pays = bal.map(() => 0);
    bal.forEach((b, i) => {
      if (b <= 0) return;
      const p = minimumFor(debts[i], b);
      bal[i] -= p; pays[i] += p; paid += p;
    });
    if (!minimumOnly) {
      // Budget: original minimums of every debt (freed minimums roll over) + extra + lump sums.
      let pool = budgetBase + extra + (lumps[m] || 0) - paid;
      // Percentage minimums can exceed the starting budget; never reduce payments below current minimums.
      if (pool < 0) pool = 0;
      const order = priorityOrder(debts.map((d, i) => ({ ...d, balance: bal[i] })), strategy, m);
      for (const i of order) {
        if (pool <= 0) break;
        if (bal[i] <= 0) continue;
        const p = Math.min(pool, bal[i]);
        bal[i] -= p; pool -= p; pays[i] += p; paid += p;
      }
    } else if (lumps[m]) {
      // Minimum-only baseline ignores extra payments and lump sums.
    }
    bal.forEach((b, i) => { if (b === 0 && cleared[i] === null && (startBal[i] > 0 || pays[i] > 0)) cleared[i] = m; });
    debts.forEach((d, i) => {
      if (startBal[i] <= 0 && cleared[i] !== null) return;
      if (startBal[i] <= 0) return;
      rows.push({ debt: i, start: startBal[i], interest: interest[i], payment: pays[i], principal: pays[i] - interest[i], end: bal[i], aprBps: rateFor(d, m) });
    });
    totalInterest += monthInterest; totalPaid += paid;
    schedule.push({ month: m, start: startBal.reduce((a, b) => a + b, 0), interest: monthInterest, payment: paid, principal: paid - monthInterest, end: bal.reduce((a, b) => a + b, 0), rows, balances: [...bal] });
  }
  const done = bal.every((b) => b === 0);
  return {
    id: strategy,
    done,
    months: m,
    interest: totalInterest,
    paid: totalPaid,
    remaining: bal.reduce((a, b) => a + b, 0),
    cleared,
    order: minimumOnly ? debts.map((_, i) => i) : priorityOrder(debts, strategy, 1),
    monthlyBudget: minimumOnly ? null : budgetBase + extra,
    schedule,
  };
}

/** Fixed monthly payment for an amortizing loan (cents), rounded up to the cent. */
export function loanPayment(principal, aprBps, term) {
  if (principal <= 0) return 0;
  if (aprBps === 0) return Math.ceil(principal / term);
  const r = aprBps / 120000;
  return Math.ceil((principal * r) / (1 - Math.pow(1 + r, -term)));
}

/** Consolidation loan: all balances plus an origination fee, repaid with a fixed payment over a fixed term. */
export function consolidation(scenario) {
  const { debts, consolidation: c } = scenario;
  const principal0 = debts.reduce((s, d) => s + d.balance, 0);
  const fee = Math.floor((principal0 * c.feeBps + 5000) / 10000);
  let bal = principal0 + fee;
  const payment = loanPayment(bal, c.aprBps, c.term);
  const schedule = [];
  let interest = fee, m = 0, paid = 0;
  while (bal > 0 && m < MAX_MONTHS) {
    m++;
    const start = bal;
    const add = monthlyInterest(bal, c.aprBps);
    bal += add;
    const p = Math.min(payment, bal);
    bal -= p;
    interest += add; paid += p;
    schedule.push({ month: m, start, interest: add, payment: p, principal: p - add, end: bal, rows: [{ debt: -1, start, interest: add, payment: p, principal: p - add, end: bal, aprBps: c.aprBps }], balances: [bal] });
  }
  return { id: "consolidation", done: bal === 0, months: m, interest, paid, fee, principal: principal0 + fee, payment, remaining: bal, schedule, cleared: [bal === 0 ? m : null] };
}

/**
 * Balance transfer: card balances move to a promotional card (fee added), loans stay as they are.
 * Payments follow the avalanche order across the transfer card and the remaining loans.
 */
export function balanceTransfer(scenario) {
  const t = scenario.transfer;
  const cards = scenario.debts.filter((d) => d.type === "credit_card");
  const others = scenario.debts.filter((d) => d.type !== "credit_card");
  const cardTotal = cards.reduce((s, d) => s + d.balance, 0);
  const fee = Math.floor((cardTotal * t.feeBps + 5000) / 10000);
  if (!cards.length) return { id: "transfer", available: false, done: false, months: 0, interest: 0, paid: 0, fee: 0, schedule: [], cleared: [] };
  const transferDebt = {
    id: "bt", name: "Balance transfer card", type: "credit_card", balance: cardTotal + fee,
    aprBps: t.revertAprBps, minMode: "percent", min: 0, minPctBps: 200, minFloor: 2500,
    promoAprBps: t.promoMonths > 0 ? t.promoAprBps : null, promoMonths: t.promoMonths, revertAprBps: t.revertAprBps, btFeeBps: 0, dueDay: null,
  };
  const cardMin = cards.reduce((s, d) => s + minimumFor(d, d.balance), 0);
  const sub = { ...scenario, debts: [transferDebt, ...others] };
  const r = simulate(sub, "avalanche");
  // Keep the payment budget at least as large as the original card minimums plus other minimums plus extra.
  return { ...r, id: "transfer", available: true, fee, transferred: cardTotal, cards: cards.length, cardMin };
}

export function compareAll(input) {
  const s = normalizeScenario(input);
  const baseline = simulate(s, "minimum");
  const results = STRATEGIES.map((st) => simulate(s, st.id));
  const cons = consolidation(s);
  const bt = balanceTransfer(s);
  const enrich = (r) => ({
    ...r,
    interestSaved: baseline.done && r.done ? baseline.interest - r.interest : null,
    monthsSaved: baseline.done && r.done ? baseline.months - r.months : null,
    payoffDate: r.done ? calendar(s.start, r.months) : null,
  });
  return { scenario: s, baseline: enrich(baseline), strategies: results.map(enrich), consolidation: enrich(cons), transfer: bt.available ? enrich(bt) : bt };
}

/** [year, month] of payment n when the first payment falls in start "YYYY-MM". */
export function calendar(start, n) {
  const [y, m] = start.split("-").map(Number);
  const t = y * 12 + m - 1 + n - 1;
  return [Math.floor(t / 12), (t % 12) + 1];
}
export function monthLabel(start, n) {
  const [y, m] = calendar(start, n);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function scheduleRows(result, debtIndex = null) {
  const out = [];
  for (const m of result.schedule) {
    if (debtIndex == null) out.push({ month: m.month, start: m.start, payment: m.payment, principal: m.principal, interest: m.interest, end: m.end });
    else { const r = m.rows.find((x) => x.debt === debtIndex); if (r) out.push({ month: m.month, ...r }); }
  }
  return out;
}

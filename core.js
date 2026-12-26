// Made by Farbod Yekta.
// Debt Payoff Arena engine. All money is whole cents and every rate is whole basis points,
// so the JavaScript, Go and Python versions give exactly the same answers.

export const MAX_MONTHS = 600;
export const LIMITS = { debts: 20, balance: 10000000, apr: 99.99, payment: 1000000 };

export const PLANS = [
  { id: "avalanche", label: "Avalanche", rule: "Highest APR first" },
  { id: "snowball", label: "Snowball", rule: "Smallest balance first" },
  { id: "cashflow", label: "Cash flow", rule: "Fewest minimum payments left first" },
  { id: "custom", label: "Your order", rule: "The order in your list" },
  { id: "minimum", label: "Minimums only", rule: "No extra, nothing rolls over" },
];

const clamp = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };
const cents = (v, max) => Math.round(clamp(v, 0, max) * 100);

/** Clean up user input. Debts with no balance are left out. */
export function normalize(input) {
  const src = input && typeof input === "object" ? input : {};
  const debts = (Array.isArray(src.debts) ? src.debts : []).slice(0, LIMITS.debts).map((d, i) => ({
    name: String((d && d.name) || "Debt " + (i + 1)).slice(0, 40),
    balance: cents(d && d.balance, LIMITS.balance),
    aprBps: Math.round(clamp(d && d.apr, 0, LIMITS.apr) * 100),
    min: cents(d && d.min, LIMITS.payment),
  })).filter((d) => d.balance > 0);
  const lumps = {};
  for (const l of (Array.isArray(src.lumps) ? src.lumps : []).slice(0, 24)) {
    const month = Math.round(clamp(l && l.month, 0, MAX_MONTHS)), amount = cents(l && l.amount, LIMITS.balance);
    if (month >= 1 && amount > 0) lumps[month] = (lumps[month] || 0) + amount;
  }
  return { debts, extra: cents(src.extra, LIMITS.payment), lumps };
}

/** The order in which a plan attacks the debts, as indexes. It is fixed at the start. */
export function attackOrder(debts, plan) {
  const idx = debts.map((_, i) => i);
  const by = {
    avalanche: (a, b) => debts[b].aprBps - debts[a].aprBps || debts[a].balance - debts[b].balance,
    snowball: (a, b) => debts[a].balance - debts[b].balance || debts[b].aprBps - debts[a].aprBps,
    // balance / minimum, compared by cross-multiplying so there is no rounding. No minimum goes last.
    cashflow: (a, b) => { const x = debts[a], y = debts[b]; if (!x.min || !y.min) return (x.min ? 0 : 1) - (y.min ? 0 : 1); return x.balance * y.min - y.balance * x.min; },
  }[plan];
  return by ? idx.sort((a, b) => by(a, b) || a - b) : idx;
}

/** Run one plan month by month: interest, then every minimum, then all spare money to the current target. */
export function simulate(clean, plan) {
  if (!PLANS.some((p) => p.id === plan)) throw new RangeError("Unknown plan " + plan + ".");
  const { debts, extra, lumps } = clean;
  const order = attackOrder(debts, plan);
  const bal = debts.map((d) => d.balance);
  const budget = debts.reduce((s, d) => s + d.min, 0) + extra;
  const months = [], cleared = debts.map(() => null);
  let interest = 0, paid = 0, m = 0;
  while (bal.some((b) => b > 0) && m < MAX_MONTHS) {
    m++;
    let charge = 0, payment = 0;
    const pays = bal.map((b, i) => {
      const add = Math.floor((b * debts[i].aprBps + 60000) / 120000);
      bal[i] += add; charge += add;
      const p = Math.min(debts[i].min, bal[i]);
      bal[i] -= p; payment += p;
      return p;
    });
    if (plan !== "minimum") {
      let pool = budget + (lumps[m] || 0) - payment;
      for (const i of order) {
        if (pool <= 0) break;
        const p = Math.min(pool, bal[i]);
        bal[i] -= p; pool -= p; payment += p; pays[i] += p;
      }
    }
    bal.forEach((b, i) => { if (b === 0 && cleared[i] === null) cleared[i] = m; });
    interest += charge; paid += payment;
    months.push({ month: m, interest: charge, payment, balance: bal.reduce((a, b) => a + b, 0), pays, balances: [...bal] });
  }
  const done = bal.every((b) => b === 0);
  const wins = cleared.filter((c) => c !== null);
  return { plan, done, months: m, interest, paid, order, cleared, firstWin: wins.length ? Math.min(...wins) : null, schedule: months };
}

const brief = ({ schedule, ...rest }) => rest;
export function compare(input) {
  const clean = normalize(input);
  return { debts: clean.debts, extra: clean.extra, results: PLANS.map((p) => brief(simulate(clean, p.id))) };
}

/** Months and interest for both contestants at evenly spaced extra payments (in cents). */
export function extraCurve(clean, maxExtra, steps = 20) {
  const n = Math.round(clamp(steps, 1, 60)), out = [];
  for (let i = 0; i <= n; i++) {
    const extra = Math.round((maxExtra * i) / n);
    const [a, s] = ["avalanche", "snowball"].map((p) => simulate({ ...clean, extra }, p));
    out.push({ extra, avalanche: { done: a.done, months: a.months, interest: a.interest }, snowball: { done: s.done, months: s.months, interest: s.interest } });
  }
  return out;
}

/** Plain-language result of avalanche against snowball. */
export function verdict(a, s) {
  if (!a.done || !s.done) return { winner: null, saved: 0, months: 0, headStart: 0 };
  return { winner: a.interest < s.interest ? "avalanche" : s.interest < a.interest ? "snowball" : "tie", saved: Math.abs(s.interest - a.interest), months: s.months - a.months, headStart: a.firstWin - s.firstWin };
}

/** Debts whose minimum does not even cover the first month's interest. */
export const underwater = (debts) => debts.filter((d) => d.min <= Math.floor((d.balance * d.aprBps + 60000) / 120000) && d.aprBps > 0);

/** Month n of a plan as [year, month 1-12]; the first payment falls in the start month "YYYY-MM". */
export function calendar(start, n) {
  const [y, m] = start.split("-").map(Number);
  const t = y * 12 + m - 1 + n - 1;
  return [Math.floor(t / 12), (t % 12) + 1];
}

export function scheduleCsv(debts, result, start) {
  const money = (c) => (c / 100).toFixed(2);
  const cell = (s) => { const v = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ["Month", "Date", "Interest", "Payment", ...debts.flatMap((d) => [cell(d.name + " payment"), cell(d.name + " balance")]), "Total balance"];
  const rows = result.schedule.map((r) => [r.month, calendar(start, r.month).map((v) => String(v).padStart(2, "0")).join("-"), money(r.interest), money(r.payment), ...debts.flatMap((_, i) => [money(r.pays[i]), money(r.balances[i])]), money(r.balance)]);
  return [head, ...rows].map((r) => r.join(",")).join("\r\n") + "\r\n";
}

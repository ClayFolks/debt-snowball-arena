// Made by Farbod Yekta.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLANS, normalize, simulate, compare, extraCurve, verdict, underwater, calendar, scheduleCsv } from "../web/core.js";

const { examples } = JSON.parse(readFileSync(new URL("../data/examples.json", import.meta.url)));
const vectors = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url)));
const go = (input, plan) => simulate(normalize(input), plan);

test("one month by hand: 12% APR on $1,000 is $10 of interest", () => {
  const r = go({ debts: [{ name: "A", balance: 1000, apr: 12, min: 100 }], extra: 50 }, "avalanche");
  assert.deepEqual([r.schedule[0].interest, r.schedule[0].payment, r.schedule[0].balance], [1000, 15000, 86000]);
});
test("every payment is accounted for", () => {
  for (const { input } of vectors) for (const p of PLANS) {
    const clean = normalize(input), r = simulate(clean, p.id), owed = clean.debts.reduce((s, d) => s + d.balance, 0);
    const left = r.schedule.at(-1).balance;
    assert.equal(owed + r.interest - r.paid, left);
    assert.equal(r.done, left === 0);
    for (const m of r.schedule) assert.ok(m.balances.every((b) => b >= 0));
  }
});
test("avalanche never costs meaningfully more than another rollover plan", () => {
  for (const { input } of vectors) {
    const a = go(input, "avalanche");
    for (const p of ["snowball", "cashflow", "custom"]) { const r = go(input, p); if (a.done && r.done) assert.ok(a.interest <= r.interest + 100, p + " " + (a.interest - r.interest)); }
  }
});
test("the budget stays level when a debt is cleared", () => {
  const r = go(examples[0], "snowball");
  assert.ok(r.schedule.slice(0, -1).every((m) => m.payment === 52000));
});
test("lump sums land in their month only", () => {
  const r = go({ ...examples[0], lumps: [{ month: 3, amount: 1000 }] }, "avalanche");
  assert.deepEqual(r.schedule.slice(1, 4).map((m) => m.payment), [52000, 152000, 52000]);
});
test("plans that cannot finish say so", () => {
  const bad = { debts: [{ name: "A", balance: 5000, apr: 29.99, min: 50 }] };
  assert.equal(go(bad, "avalanche").done, false);
  assert.equal(underwater(normalize(bad).debts).length, 1);
  assert.equal(verdict(go(bad, "avalanche"), go(bad, "snowball")).winner, null);
});
test("more extra never means more interest", () => {
  const c = extraCurve(normalize(examples[1]), 100000, 20);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].avalanche.interest <= c[i - 1].avalanche.interest);
});
test("messy input is cleaned", () => {
  const n = normalize({ debts: [null, { balance: "12.345", apr: "abc", min: -4 }, { balance: 0 }], extra: "x" });
  assert.deepEqual(n, { debts: [{ name: "Debt 2", balance: 1235, aprBps: 0, min: 0 }], extra: 0, lumps: {} });
  assert.throws(() => simulate(n, "nope"), RangeError);
  assert.deepEqual(compare({}).debts, []);
});
test("dates and CSV", () => {
  assert.deepEqual([calendar("2026-12", 1), calendar("2026-12", 2), calendar("2026-12", 14)], [[2026, 12], [2027, 1], [2028, 1]]);
  const n = normalize({ debts: [{ name: "=A,1", balance: 10, apr: 0, min: 10 }] });
  assert.equal(scheduleCsv(n.debts, simulate(n, "snowball"), "2027-01").split("\r\n")[1], "1,2027-01,0.00,10.00,10.00,0.00,0.00");
  assert.match(scheduleCsv(n.debts, simulate(n, "snowball"), "2027-01"), /"'=A,1 payment"/);
});
test("shared vectors are up to date", () => { for (const v of vectors) assert.deepEqual(JSON.parse(JSON.stringify(compare(v.input).results)), v.results); });
test("Pro gate takes this app's keys and All-Access keys only", () => {
  const module = { exports: {} };
  new Function("module", readFileSync(new URL("../web/license-core.js", import.meta.url), "utf8"))(module);
  const L = module.exports;
  assert.equal(L.validate(L.buildKey("DSA", "TESTTEST"), "debt-snowball-arena").ok, true);
  assert.equal(L.validate(L.buildKey("ALL", "TESTTEST"), "DSA").scope, "all");
  assert.equal(L.validate(L.buildKey("CDX", "TESTTEST"), "DSA").reason, "wrong-app");
  assert.equal(L.validate("CF-DSA-AAAA-AAAA-AAAA", "DSA").ok, false);
});

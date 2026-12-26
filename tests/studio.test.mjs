// Made by Farbod Yekta.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareAll, loanPayment, normalizeScenario } from "../web/studio.js";

const vectors = JSON.parse(readFileSync(new URL("./studio-vectors.json", import.meta.url)));
const summary = (result) => {
  const out = {};
  for (const r of [result.baseline, ...result.strategies, result.consolidation, result.transfer]) {
    out[r.id] = Object.fromEntries(["done", "months", "interest", "paid", "interestSaved", "monthsSaved"].map((k) => [k, r[k] === undefined ? null : r[k]]));
  }
  return out;
};

test("studio vectors are stable", () => {
  for (const v of vectors) assert.deepEqual(summary(compareAll(v.input)), v.expected, v.name);
});
test("a 12% loan of $10,000 over 12 months costs $888.49 a month", () => {
  assert.equal(loanPayment(1000000, 1200, 12), 88849);
});
test("promo APR applies during the promo and reverts afterwards", () => {
  const s = normalizeScenario({ debts: [{ name: "Card", type: "credit_card", balance: 1000, apr: 24, min: 50, promoApr: 0, promoMonths: 3, revertApr: 24 }] });
  const r = compareAll({ ...s, debts: [{ name: "Card", type: "credit_card", balance: 1000, apr: 24, min: 50, promoApr: 0, promoMonths: 3, revertApr: 24 }] });
  const rows = r.strategies[0].schedule;
  assert.equal(rows[0].interest, 0);
  assert.equal(rows[2].interest, 0);
  assert.ok(rows[3].interest > 0);
});
test("schedule balances reconcile: start + interest - payment = end", () => {
  for (const v of vectors) {
    const c = compareAll(v.input);
    for (const r of [...c.strategies, c.baseline]) for (const m of r.schedule) assert.equal(m.start + m.interest - m.payment, m.end);
  }
});

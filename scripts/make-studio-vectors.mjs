// Made by Farbod Yekta.
// Writes tests/studio-vectors.json from the Debt Payoff Studio engine in web/studio.js.
import { writeFileSync, readFileSync } from "node:fs";
import { compareAll } from "../web/studio.js";

const summary = (result) => {
  const out = {};
  for (const r of [result.baseline, ...result.strategies, result.consolidation, result.transfer]) {
    out[r.id] = Object.fromEntries(["done", "months", "interest", "paid", "interestSaved", "monthsSaved"].map((k) => [k, r[k] === undefined ? null : r[k]]));
  }
  return out;
};
const { examples } = JSON.parse(readFileSync(new URL("../data/examples.json", import.meta.url)));
const inputs = [
  { name: "household with promo card", input: { start: "2027-01", extra: 300, lumps: [{ month: 4, amount: 1500 }], consolidation: { apr: 11.5, term: 48, fee: 1 }, transfer: { promoApr: 0, promoMonths: 18, revertApr: 22.99, fee: 3 }, debts: [
    { name: "Rewards credit card", type: "credit_card", balance: 6800, apr: 26.49, min: 205 },
    { name: "Store card", type: "credit_card", balance: 2400, apr: 28.99, minMode: "percent", minPct: 3, minFloor: 30, promoApr: 0, promoMonths: 10, revertApr: 28.99 },
    { name: "Auto loan", type: "auto", balance: 12400, apr: 7.25, min: 345 },
    { name: "Student loan", type: "student", balance: 14200, apr: 5.5, min: 155 }] } },
  { name: "loans only, no cards", input: { extra: 150, debts: [{ name: "Mortgage", type: "mortgage", balance: 180000, apr: 6.1, min: 1250 }, { name: "Personal loan", type: "personal", balance: 5200, apr: 13.4, min: 160 }] } },
  { name: "underwater minimum", input: { extra: 0, debts: [{ name: "Card", type: "credit_card", balance: 3000, apr: 29.99, minMode: "percent", minPct: 1, minFloor: 10 }] } },
  ...examples.map((x) => ({ name: x.label, input: { extra: x.extra, debts: x.debts.map((d) => ({ ...d, type: /card/i.test(d.name) ? "credit_card" : "personal" })) } })),
];
const vectors = inputs.map(({ name, input }) => ({ name, input, expected: summary(compareAll(input)) }));
writeFileSync(new URL("../tests/studio-vectors.json", import.meta.url), JSON.stringify(vectors, null, 2) + "\n");
console.log("wrote", vectors.length, "scenarios");

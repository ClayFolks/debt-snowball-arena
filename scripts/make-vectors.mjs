// Made by Farbod Yekta.
// Writes tests/vectors.json from web/core.js. The Go and Python engines must reproduce it.
import { readFileSync, writeFileSync } from "node:fs";
import { compare } from "../web/core.js";

const { examples } = JSON.parse(readFileSync(new URL("../data/examples.json", import.meta.url)));
const inputs = examples.map(({ debts, extra }) => ({ debts, extra }));
inputs.push({ ...inputs[0], lumps: [{ month: 3, amount: 1200 }, { month: 3, amount: 50.25 }, { month: 9, amount: 400 }] });
inputs.push({ debts: [{ name: "Growing", balance: 5000, apr: 29.99, min: 50 }, { name: "Small", balance: 200, apr: 12, min: 25 }], extra: 0 });
inputs.push({ debts: [{ name: "Twin A", balance: 1000, apr: 15, min: 0 }, { name: "Twin B", balance: 1000, apr: 15, min: 40 }], extra: 60 });
// Repeatable pseudo-random households
let seed = 20261226;
const next = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed % n; };
for (let k = 0; k < 14; k++) {
  const debts = Array.from({ length: 1 + next(7) }, (_, i) => { const balance = (5000 + next(2500000)) / 100; return { name: "Debt " + (i + 1), balance, apr: next(3000) / 100, min: Math.round(balance * (2 + next(4))) / 100 }; });
  inputs.push({ debts, extra: next(60000) / 100 });
}
writeFileSync(new URL("../tests/vectors.json", import.meta.url), JSON.stringify(inputs.map((input) => ({ input, results: compare(input).results }))).replace(/\},\{"input"/g, '},\n{"input"') + "\n");
console.log("Wrote " + inputs.length + " vectors");

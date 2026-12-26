// Made by Farbod Yekta.
import test from "node:test";
import assert from "node:assert/strict";
import { server } from "../api/server.js";

let base;
test.before(() => new Promise((done) => server.listen(0, () => { base = "http://localhost:" + server.address().port; done(); })));
test.after(() => { server.close(); server.closeAllConnections(); });
const get = async (path) => { const r = await fetch(base + path); return [r.status, await r.json()]; };
const post = async (path, body) => { const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }); return [r.status, await r.json()]; };

const debts = [{ name: "A", balance: 900, apr: 0, min: 45 }, { name: "B", balance: 2400, apr: 18.99, min: 70 }];
test("compare, schedule and curve", async () => {
  assert.equal((await get("/api/plans"))[1].length, 5);
  assert.equal((await get("/api/examples"))[1].length, 3);
  const [status, r] = await post("/api/compare", { debts, extra: 100 });
  assert.deepEqual([status, r.results.length], [200, 5]);
  assert.equal((await post("/api/schedule", { debts, extra: 100, plan: "snowball" }))[1].schedule[0].payment, 21500);
  assert.equal((await post("/api/curve", { debts, maxExtra: 500, steps: 5 }))[1].length, 6);
});
test("bad requests get a 400 and a reason", async () => {
  for (const [status, body] of [await post("/api/compare", {}), await post("/api/compare", "{x"), await post("/api/schedule", { debts, plan: "x" }), await post("/api/curve", { debts, maxExtra: -1 })]) { assert.equal(status, 400); assert.ok(body.error); }
});

test("serves the web app and nothing outside it", async () => {
  assert.equal((await fetch(base + "/")).status, 200);
  assert.equal((await get("/api/nope"))[0], 404);
  assert.equal((await get("/..%2fpackage.json"))[0], 404);
});

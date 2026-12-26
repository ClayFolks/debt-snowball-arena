// Made by Farbod Yekta.
// Debt Payoff Arena REST API. Node 20+, no dependencies. Also serves the web app from web/.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLANS, normalize, compare, simulate, extraCurve } from "../web/core.js";
import { compareAll, scheduleRows } from "../web/studio.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.join(root, "web");
const json = async (name) => JSON.parse(await readFile(path.join(root, "data", name), "utf8"));
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };
const fail = (status, message) => Object.assign(new Error(message), { status });

const { examples } = await json("examples.json");
const clean = (body) => { const c = normalize(body); if (!c.debts.length) throw fail(400, "debts must hold at least one item with a balance above zero."); return c; };

// Send dollars and percent. Results are in cents.
const routes = {
  "GET /api/health": () => ({ ok: true }),
  "GET /api/plans": () => PLANS,
  "GET /api/examples": () => examples,
  "POST /api/compare": (body) => { clean(body); return compare(body); },
  "POST /api/schedule": (body) => {
    const plan = body.plan || "avalanche";
    if (!PLANS.some((p) => p.id === plan)) throw fail(400, "plan must be one of: " + PLANS.map((p) => p.id).join(", ") + ".");
    return simulate(clean(body), plan);
  },
  "POST /api/studio/compare": (body) => {
    const r = compareAll(body);
    if (!r.scenario.debts.length) throw fail(400, "debts must hold at least one item with a balance above zero.");
    const strip = ({ schedule, ...rest }) => ({ ...rest, schedule: scheduleRows({ schedule }, null) });
    return { baseline: strip(r.baseline), strategies: r.strategies.map(strip), consolidation: strip(r.consolidation), transfer: r.transfer.available ? strip(r.transfer) : r.transfer };
  },
  "POST /api/curve": (body) => {
    const max = Number(body.maxExtra ?? 1000);
    if (!(max > 0 && max <= 100000)) throw fail(400, "maxExtra must be between 0 and 100000.");
    return extraCurve(clean(body), Math.round(max * 100), body.steps ?? 20);
  },
};

async function readBody(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 100000) throw fail(413, "Request body is too large.");
  }
  let body;
  try { body = JSON.parse(text || "{}"); } catch { throw fail(400, "Body must be valid JSON."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw fail(400, "Body must be a JSON object.");
  return body;
}

async function serveStatic(pathname, res) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { throw fail(400, "Bad path."); }
  const file = path.join(web, rel.endsWith("/") ? rel + "index.html" : rel);
  if (!file.startsWith(web + path.sep)) throw fail(404, "Not found.");
  const body = await readFile(file).catch(() => { throw fail(404, "Not found."); });
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
}

export const server = http.createServer(async (req, res) => {
  const send = (status, value) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  res.setHeader("Access-Control-Allow-Origin", "*");
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" }).end();
      return;
    }
    const url = new URL(req.url, "http://localhost");
    const route = routes[req.method + " " + url.pathname];
    if (route) return send(200, await route(req.method === "POST" ? await readBody(req) : url.searchParams));
    if (url.pathname.startsWith("/api/") || !["GET", "HEAD"].includes(req.method)) throw fail(404, "No such endpoint.");
    await serveStatic(url.pathname, res);
  } catch (err) {
    if (!err.status) console.error(err);
    if (!res.headersSent) send(err.status || 500, { error: err.status ? err.message : "Server error." });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => console.log("Listening on http://localhost:" + port));
}

// Runs the real counter code on a real local database.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { Miniflare } from "miniflare";
import { onRequestGet, onRequestPost } from "../functions/api/visits.js";
import { DAY_LIMIT, countVisit } from "../server/visits.js";
import { ask } from "../src/visits.js";

const HOME = "https://site.test";
let mf;
let env;

before(async () => {
  mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] });
  env = { DB: await mf.getD1Database("DB"), SITE_HOST: "site.test" };
});
after(() => mf.dispose());

const read = async () => (await onRequestGet({ env })).json();
const visit = async (origin = HOME, url = HOME) => {
  const res = await onRequestPost({ request: new Request(url + "/api/visits", { method: "POST", headers: { Origin: origin } }), env });
  return { status: res.status, ...(await res.json()) };
};

test("starts at 0 and counts every visit, also at the same moment", async () => {
  assert.deepEqual(await read(), { visits: 0 });
  assert.equal((await visit()).visits, 1);
  await Promise.all(Array.from({ length: 10 }, () => visit()));
  assert.deepEqual(await read(), { visits: 11 });
});

test("other websites and old addresses cannot count", async () => {
  assert.equal((await visit("https://other.test")).status, 403);
  assert.equal((await visit("https://old.site.test", "https://old.site.test")).status, 403);
  assert.deepEqual(await read(), { visits: 11 });
});

test("stops for the day at the limit and goes on the next day", async () => {
  assert.equal(await countVisit(env.DB, "2030-01-01"), 12);
  await env.DB.prepare("UPDATE visits SET today = ?").bind(DAY_LIMIT - 1).run();
  assert.equal(await countVisit(env.DB, "2030-01-01"), 13);
  assert.equal(await countVisit(env.DB, "2030-01-01"), 13);
  assert.equal(await countVisit(env.DB, "2030-01-02"), 14);
  assert.equal(await countVisit(env.DB, "2030-01-02"), 15);
});

test("no database: no number, and no error", async () => {
  assert.deepEqual(await (await onRequestGet({ env: {} })).json(), { visits: null });
});

test("a browser counts once a day, and only when it can remember", async (t) => {
  const store = new Map();
  let full = false;
  let answer = { visits: 5 };
  const sent = [];
  const realFetch = globalThis.fetch;
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2030-01-01T06:00:00Z") });
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error("full"); store.set(k, v); }, removeItem: (k) => store.delete(k) };
  globalThis.fetch = async (url, { method }) => { sent.push(method); if (answer instanceof Error) throw answer; return Response.json(answer); };
  t.after(() => { globalThis.fetch = realFetch; delete globalThis.localStorage; });

  assert.equal(await ask(true), 5);
  assert.equal(store.size, 0, "the preview leaves no mark");
  await Promise.all([ask(), ask()]);
  await ask();
  assert.deepEqual(sent.splice(0), ["GET", "POST", "GET", "GET"]);

  t.mock.timers.tick(86400000);
  answer = new Error("connection lost");
  await assert.rejects(ask());
  answer = { visits: 6 };
  await ask();
  assert.deepEqual(sent.splice(0), ["POST", "GET"], "it may already be counted");

  t.mock.timers.tick(86400000);
  answer = { error: "server" };
  await assert.rejects(ask());
  answer = { visits: 7 };
  await ask();
  assert.deepEqual(sent.splice(0), ["POST", "POST"], "the server said it was not counted");

  t.mock.timers.tick(86400000);
  full = true;
  assert.equal(await ask(), 7);
  assert.deepEqual(sent.splice(0), ["GET"]);
});

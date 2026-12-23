// Runs the real server code on a real local database, with a clock the test can move.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { Miniflare } from "miniflare";
import { handleAdmin } from "../server/admin.js";

const HOME = "https://site.test";
const CODE = "test-setup-code-0123456789";
const HOUR = 3600;
const DAY = 86400;
const realNow = Date.now;
let clock = 1800000000;
let mf;
let env;

before(async () => {
  mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] });
  env = { DB: await mf.getD1Database("DB"), SITE_HOST: "site.test", PEPPER: "test-pepper-0123456789", SETUP_CODE: CODE };
  Date.now = () => clock * 1000;
});
after(async () => {
  Date.now = realNow;
  await mf.dispose();
});

// Drops cookies when their time is over, as a browser does.
class Browser {
  constructor() { this.jar = new Map(); }
  async call(method, path, body) {
    const cookies = [...this.jar].filter(([, c]) => c.until > clock).map(([k, c]) => `${k}=${c.value}`).join("; ");
    const res = await handleAdmin(new Request(`${HOME}/api/admin/${path}`, { method, headers: { Origin: HOME, Cookie: cookies, "Content-Type": "application/json" }, body: body && JSON.stringify(body) }), env, path);
    this.set = res.headers.getSetCookie();
    this.set.forEach((c) => {
      const [, k, value, age] = c.match(/^([^=]+)=([^;]*);.*Max-Age=(\d+)/);
      this.jar.set(k, { value, until: clock + Number(age) });
    });
    return res.json();
  }
  open() { return this.call("GET", "me"); }
}

const owner = new Browser();

test("opening the admin every few days keeps it signed in", async () => {
  assert.equal((await owner.call("POST", "setup", { code: CODE, username: "owner", password: "abc123" })).user, "owner");
  for (const days of [3, 3, 6.9, 3, 6.9, 3]) {
    clock += days * DAY;
    assert.equal((await owner.open()).user, "owner", `after ${days} days`);
  }
  assert.ok((await owner.call("GET", "content")).content);
});

test("it is saved at most once an hour", async () => {
  clock += 2 * HOUR;
  await owner.open();
  assert.equal(owner.set.length, 1);
  await owner.open();
  assert.equal(owner.set.length, 0);
});

test("the admin still opens when the 7 days cannot be saved", async () => {
  clock += 2 * HOUR;
  const { DB } = env;
  env.DB = { prepare: (sql) => { if (sql.startsWith("UPDATE sessions")) throw new Error("no writes today"); return DB.prepare(sql); } };
  assert.equal((await owner.open()).user, "owner");
  assert.equal(owner.set.length, 0);
  // Signed out elsewhere while this page is being opened.
  env.DB = { prepare: (sql) => DB.prepare(sql.startsWith("UPDATE sessions") ? sql + " AND 0" : sql) };
  assert.equal((await owner.open()).user, "owner");
  assert.equal(owner.set.length, 0, "an ended session is not handed out again");
  env.DB = DB;
});

test("a stolen or old cookie stops after 7 days without a visit", async () => {
  const old = new Browser();
  old.jar = new Map([...owner.jar].map(([k, c]) => [k, { ...c, until: Infinity }]));
  clock += 7 * DAY + 1;
  assert.equal((await owner.open()).user, null);
  assert.equal((await old.open()).user, null, "the server refuses it too");
  assert.equal((await old.call("GET", "content")).error, "signedOut");
});

test("a temporary password keeps its short 12 hours", async () => {
  await owner.call("POST", "login", { username: "owner", password: "abc123" });
  const { temporary } = await owner.call("POST", "admins", { username: "helper" });
  const helper = new Browser();
  await helper.call("POST", "login", { username: "helper", password: temporary });
  clock += 11 * HOUR;
  assert.equal((await helper.open()).mustChange, true);
  clock += 2 * HOUR;
  assert.equal((await helper.open()).user, null);
  await helper.call("POST", "login", { username: "helper", password: temporary });
  await helper.call("POST", "account", { next: "helper1" });
  clock += 6 * DAY;
  assert.equal((await helper.open()).user, "helper", "7 days once the own password is chosen");
});

test("sign out, and a reset by another admin, still end it at once", async () => {
  const helper = new Browser();
  await helper.call("POST", "login", { username: "helper", password: "helper1" });
  await owner.call("POST", "login", { username: "owner", password: "abc123" });
  const { admins } = await owner.call("GET", "admins");
  await owner.call("POST", "admins/reset", { id: admins.find((a) => a.username === "helper").id });
  assert.equal((await helper.open()).user, null);
  const copy = new Browser();
  copy.jar = new Map(owner.jar);
  await owner.call("POST", "logout", {});
  assert.equal((await owner.open()).user, null);
  assert.equal((await copy.open()).user, null);
});

// Runs the real server code on a real local database. Build the site first.
import assert from "node:assert/strict";
import { spawn, execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";

const PORT = 8799;
const HOME = `http://localhost:${PORT}`;
const CODE = "test-setup-code-0123456789";
const CODE_2 = "second-setup-code-9876543210";
const store = mkdtempSync(join(tmpdir(), "akshaya-"));
let server;

async function start(code) {
  server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "pages", "dev", "dist", "--port", PORT, "--d1", "DB", "--persist-to", store, "--compatibility-date", "2026-04-01",
    "--binding", "PEPPER=test-pepper-0123456789", "--binding", "SITE_HOST=localhost", "--binding", `SETUP_CODE=${code}`], { stdio: "ignore" });
  for (let i = 0; i < 80; i += 1) {
    if (await fetch(HOME + "/api/content").then((r) => r.ok, () => false)) return;
    await new Promise((r) => { setTimeout(r, 500); });
  }
  throw new Error("server did not start");
}

async function stop() {
  const gone = new Promise((r) => { server.once("exit", r); });
  if (process.platform === "win32") execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: "ignore" });
  else server.kill();
  await gone;
}

before(() => start(CODE), { timeout: 50000 });
after(stop);

class Browser {
  constructor(ip) { this.jar = new Map(); this.ip = ip; }
  async call(method, path, body, headers = {}) {
    const res = await fetch(HOME + "/api/admin/" + path, {
      method,
      headers: { Origin: HOME, Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(this.ip && { "CF-Connecting-IP": this.ip }), ...(body && { "Content-Type": "application/json" }), ...headers },
      body: body && JSON.stringify(body)
    });
    res.headers.getSetCookie().forEach((c) => {
      const [, k, v] = c.match(/^([^=]+)=([^;]*)/);
      if (v) this.jar.set(k, v); else this.jar.delete(k);
    });
    return { status: res.status, ...(await res.json()) };
  }
  get(path) { return this.call("GET", path); }
  post(path, body = {}, headers) { return this.call("POST", path, body, headers); }
}

const me = new Browser();
const father = new Browser();
const pub = async () => (await (await fetch(HOME + "/api/content")).json()).content;
const service = (content, group, id) => content.services.find((g) => g.id === group).items.find((i) => i.id === id);
const editable = ({ id, ...value }) => value;

test("before setup: no content, nobody gets in", async () => {
  assert.equal(await pub(), null);
  assert.deepEqual(await me.get("me"), { status: 200, user: null, setup: true });
  assert.equal((await me.get("content")).error, "signedOut");
  assert.equal((await me.post("change", { op: "save", kind: "product", value: { name: { en: "x" } } })).error, "signedOut");
  assert.equal((await me.post("login", { username: "sajith", password: "whatever" })).error, "wrongLogin");
  assert.equal((await me.post("setup", { code: "wrong", username: "sajith", password: "abc123" })).error, "wrongCode");
  assert.equal((await me.post("setup", { code: CODE, username: "sajith", password: "abc" })).error, "shortPassword");
});

test("parallel setup creates exactly one admin, and the code works once", async () => {
  const racers = await Promise.all(["sajith", "stranger", "other"].map((username) => new Browser().post("setup", { code: CODE, username, password: "abc123" })));
  assert.equal(racers.filter((r) => r.status === 200).length, 1);
  const winner = racers.find((r) => r.status === 200).user;
  assert.equal((await new Browser().post("setup", { code: CODE, username: winner, password: "hacked1" })).error, "usedCode");
  assert.equal((await me.post("login", { username: ` ${winner.toUpperCase()} `, password: "abc123" })).user, winner);
  assert.equal((await me.get("admins")).admins.length, 1);
  assert.ok(me.jar.get("__Host-session") && me.jar.get("__Host-device"));
});

test("requests from other addresses are refused", async () => {
  const change = { op: "save", kind: "product", value: { name: { en: "x" } } };
  assert.equal((await me.post("change", change, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await me.post("change", change, { Origin: "" })).status, 403);
  assert.equal((await me.post("change", change, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await me.post("change", { ...change, value: { name: { en: "x".repeat(70000) } } })).status, 413);
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < 90; i += 1) c.enqueue(new Uint8Array(1024).fill(32)); c.close(); } });
  assert.equal((await fetch(HOME + "/api/admin/login", { method: "POST", duplex: "half", body: stream, headers: { Origin: HOME, "Content-Type": "application/json" } })).status, 413);
  assert.equal((await me.get("nothing")).status, 404);
  assert.equal((await fetch(HOME + "/api/nothing")).status, 404);
});

test("a save shows on the site, a stale save is refused, undo puts it back", async () => {
  const { content } = await me.get("content");
  const before = editable(service(content, "civil", "civil-0"));
  const target = { op: "save", kind: "service", groupId: "civil", id: "civil-0", before };
  assert.equal((await me.post("change", { ...target, value: { ...before, docs: [{ ml: "പഴയ റേഷൻ കാർഡ്" }], fee: { en: "₹25" } } })).version, 1);
  const live = service(await pub(), "civil", "civil-0");
  assert.deepEqual([live.docs, live.fee], [[{ ml: "പഴയ റേഷൻ കാർഡ്" }], { en: "₹25" }]);
  assert.equal((await me.post("change", { ...target, value: { ...before, fee: { en: "₹99" } } })).error, "conflict");
  await me.post("change", { op: "save", kind: "product", value: { name: { en: "Pens" } } });
  assert.equal((await me.post("undo", { version: 1 })).version, 3);
  assert.equal(service(await pub(), "civil", "civil-0").fee, null);
  assert.ok((await pub()).products.some((p) => p.name.en === "Pens"));
  await me.post("change", { ...target, value: { ...before, fee: { en: "₹30" } } });
  assert.equal((await me.post("undo", { version: 1 })).error, "changedSince");
  assert.equal((await me.get("history")).changes.length, 4);
});

test("hidden and ended things never leave the server", async () => {
  const { content } = await me.get("content");
  const { id, ...value } = content.products.at(-1);
  await me.post("change", { op: "save", kind: "product", id, before: value, value: { ...value, hidden: true } });
  await me.post("change", { op: "save", kind: "notice", newId: "old", value: { text: { en: "Ended notice" }, until: "2020-01-01" } });
  assert.equal(JSON.stringify(await pub()).match(/Pens|Ended notice/), null);
  assert.ok(JSON.stringify(await me.get("content")).includes("Ended notice"));
});

test("the same new entry sent twice is added once", async () => {
  const add = { op: "save", kind: "product", newId: "once", value: { name: { en: "Only once" } } };
  const sent = await Promise.all([me.post("change", add), me.post("change", add)]);
  assert.deepEqual(sent.map((r) => r.status), [200, 200]);
  assert.equal((await pub()).products.filter((p) => p.name.en === "Only once").length, 1);
});

test("saves at the same moment are all kept", async () => {
  const names = ["A", "B", "C"];
  const saved = await Promise.all(names.map((en) => me.post("change", { op: "save", kind: "product", value: { name: { en } } })));
  assert.deepEqual(saved.map((s) => s.status), [200, 200, 200]);
  const products = (await pub()).products.map((p) => p.name.en);
  assert.ok(names.every((n) => products.includes(n)));
});

test("a new admin must choose a password before doing anything", async () => {
  const { temporary } = await me.post("admins", { username: "Father" });
  assert.equal((await me.post("admins", { username: "father" })).error, "nameTaken");
  assert.equal((await father.post("login", { username: "father", password: temporary })).mustChange, true);
  assert.equal((await father.get("content")).error, "mustChange");
  assert.equal((await father.post("admins", { username: "sneaky" })).error, "mustChange");
  assert.equal((await father.post("account", { next: "12345" })).error, "shortPassword");
  assert.equal((await father.post("account", { next: "father1" })).mustChange, false);
  assert.equal((await father.get("content")).status, 200);
  assert.equal((await new Browser().post("login", { username: "father", password: temporary })).error, "wrongLogin");
});

test("changing a password needs the old one and signs other browsers out", async () => {
  const phone = new Browser("10.0.9.1");
  assert.equal((await phone.post("login", { username: "father", password: "father1" })).status, 200);
  assert.equal((await father.post("account", { current: "wrong", next: "father9" })).error, "wrongCurrent");
  assert.equal((await father.post("account", { current: "father1", next: "father9" })).status, 200);
  assert.equal((await phone.get("content")).error, "signedOut");
  assert.equal((await father.post("account", { current: "father9", next: "father1" })).status, 200);
  assert.ok(father.jar.get("__Host-device"), "this browser is known now");
});

test("an admin changes the own username, alone or with the password", async () => {
  const owner = (await me.get("me")).user;
  const phone = new Browser("10.0.9.2");
  await phone.post("login", { username: "father", password: "father1" });
  assert.equal((await father.post("account", { username: "dad" })).error, "wrongCurrent");
  assert.equal((await father.post("account", { current: "father1", username: "a b" })).error, "badUsername");
  assert.equal((await father.post("account", { current: "father1", username: "father\uFE0F" })).error, "badUsername", "invisible characters");
  assert.equal((await father.post("account", { current: "father1", username: "അച്ഛൻ" })).user, "അച്ഛൻ", "Malayalam names work");
  assert.equal((await father.post("account", { current: "father1", username: "father" })).user, "father");
  assert.equal((await father.post("account", { current: "father1", username: owner.toUpperCase() })).error, "nameTaken");
  assert.equal((await father.post("account", { current: "father1", username: owner, next: "stolen1" })).error, "nameTaken");
  assert.equal((await father.get("me")).user, "father", "nothing changed so far");

  for (let i = 0; i < 6; i += 1) assert.equal((await father.post("account", { current: "father1", username: owner })).error, "nameTaken", "a taken name is not a wrong password");

  await father.post("change", { op: "save", kind: "product", value: { name: { en: "Father's pick" } } });
  await father.post("admins", { username: "guest" });
  assert.equal((await father.post("account", { current: "father1", username: " Dad " })).user, "dad");
  assert.equal((await me.get("history")).changes[0].admin, "dad", "past changes follow the new name");
  const guest = (await me.get("admins")).admins.find((a) => a.username === "guest");
  assert.equal(guest.addedBy, "dad");
  await me.post("admins/remove", { id: guest.id });
  assert.equal((await phone.get("me")).user, "dad", "other browsers stay signed in");
  assert.equal((await new Browser("10.0.9.3").post("login", { username: "father", password: "father1" })).error, "wrongLogin");
  assert.equal((await new Browser("10.0.9.3").post("login", { username: "dad", password: "father1" })).status, 200);

  assert.deepEqual(await father.post("account", { current: "father1", username: "father", next: "both99" }), { status: 200, user: "father", mustChange: false });
  assert.equal((await phone.get("me")).user, null, "a new password signs other browsers out");
  assert.equal((await father.post("account", { current: "both99", next: "father1" })).status, 200);
  assert.equal((await me.get("admins")).admins.filter((a) => a.username === "father").length, 1);
});

test("a sign-in at the moment of a reset does not survive it", async () => {
  const { temporary: first } = await me.post("admins", { username: "racer" });
  const racer = new Browser("10.0.8.1");
  await racer.post("login", { username: "racer", password: first });
  await racer.post("account", { next: "racer00" });
  const { id } = (await me.get("admins")).admins.find((a) => a.username === "racer");
  const thieves = Array.from({ length: 6 }, (_, i) => new Browser(`10.0.7.${i}`));
  await Promise.all([...thieves.map((b) => b.post("login", { username: "racer", password: "racer00" })), me.post("admins/reset", { id })]);
  for (const thief of thieves) {
    assert.equal((await thief.get("content")).error, "signedOut");
    assert.equal((await thief.post("account", { next: "stolen1" })).error, "signedOut");
  }
  assert.equal((await me.post("admins/remove", { id })).status, 200);
  assert.equal((await racer.get("content")).error, "signedOut");
});

test("five wrong tries, even in parallel, but a known browser still gets in", async () => {
  const stranger = new Browser("10.0.0.1");
  const tries = await Promise.all(Array.from({ length: 12 }, () => stranger.post("login", { username: "father", password: "nope00" })));
  assert.equal(tries.filter((t) => t.error === "wrongLogin").length, 5);
  assert.equal(tries.filter((t) => t.error === "tooManyTries" && t.minutes <= 15).length, 7);
  assert.equal((await stranger.post("login", { username: "father", password: "father1" })).error, "tooManyTries");
  await father.post("logout");
  assert.equal((await father.get("content")).error, "signedOut");
  assert.equal((await father.post("login", { username: "father", password: "nope00" })).error, "wrongLogin");
  const crowd = await Promise.all([1, 2, 3, 4].flatMap((n) => Array.from({ length: 5 }, () => new Browser(`10.0.1.${n}`).post("login", { username: "father", password: "nope00" }))));
  assert.ok(crowd.some((t) => t.error === "tooManyTries"));
  assert.equal((await new Browser("10.0.2.1").post("login", { username: "father", password: "father1" })).error, "tooManyTries", "20 wrong tries across networks");
  assert.equal((await father.post("login", { username: "father", password: "father1" })).status, 200, "known browser");
});

test("reset and removal end sessions at once; the last admin stays", async () => {
  const { admins } = await me.get("admins");
  const mine = admins.find((a) => a.you).id;
  const his = admins.find((a) => a.username === "father").id;
  assert.equal((await me.post("admins/remove", { id: mine })).error, "badRequest");
  const { temporary } = await me.post("admins/reset", { id: his });
  assert.equal((await father.get("content")).error, "signedOut");
  assert.equal((await father.post("login", { username: "father", password: "father1" })).error, "wrongLogin");
  assert.equal((await father.post("login", { username: "father", password: temporary })).mustChange, true);
  await father.post("account", { next: "father2" });
  const both = await Promise.all([me.post("admins/remove", { id: his }), father.post("admins/remove", { id: mine })]);
  assert.equal(both.filter((r) => r.status === 200).length, 1);
  const left = both[0].status === 200 ? me : father;
  assert.equal((await left.get("admins")).admins.length, 1);
  assert.equal((await (left === me ? father : me).get("content")).error, "signedOut");
});

test("locked out: a new setup code gives an existing admin a new password, once", async () => {
  const [left] = (await Promise.all([me, father].map(async (b) => ({ b, admins: (await b.get("admins")).admins })))).filter((x) => x.admins);
  const name = left.admins[0].username;
  await stop();
  await start(CODE_2);
  const owner = new Browser("10.0.3.1");
  assert.equal((await owner.post("setup", { code: CODE, username: name, password: "again1" })).error, "wrongCode");
  const unknown = await owner.post("setup", { code: CODE_2, username: "stranger", password: "again1" });
  assert.deepEqual([unknown.error, unknown.names], ["noSuchAdmin", [name]], "whoever has the code can see the names");
  assert.equal((await owner.post("setup", { code: CODE_2, username: name, password: "again1" })).status, 200);
  assert.equal((await owner.get("admins")).admins.length, 1);
  assert.equal((await left.b.get("content")).error, "signedOut");
  assert.equal((await new Browser("10.0.3.2").post("setup", { code: CODE_2, username: name, password: "again2" })).error, "usedCode");
  assert.ok((await pub()).products.length > 0, "the content is still there");
});

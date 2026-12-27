// Runs the real payments code on a real local database, with a clock the test can move. All payments are invented.
import assert from "node:assert/strict";
import test, { after, before, mock } from "node:test";
import { Miniflare } from "miniflare";
import { handleAdmin } from "../server/admin.js";
import { handleReport } from "../server/bankreport.js";
import { createTables } from "../server/store.js";

const HOME = "https://site.test";
const KEY = "test-report-key-0123456789-0123456789";
const CODE = "test-setup-code-0123456789";
const DAY = 86400000;
let mf;
let env;
const at = (iso) => mock.timers.setTime(Date.parse(iso));

before(async () => {
  mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] });
  env = { DB: await mf.getD1Database("DB"), SITE_HOST: "site.test", PEPPER: "test-pepper-0123456789", SETUP_CODE: CODE, REPORT_KEY: KEY };
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2030-03-10T06:00:00Z") });
});
after(async () => {
  mock.timers.reset();
  await mf.dispose();
});

class Browser {
  jar = new Map();
  async call(path, body) {
    const headers = { Origin: HOME, Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), "Content-Type": "application/json" };
    const res = await handleAdmin(new Request(`${HOME}/api/admin/${path}`, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) }), env, path);
    res.headers.getSetCookie().forEach((c) => this.jar.set(...c.match(/^([^=]+)=([^;]*)/).slice(1)));
    return { status: res.status, ...(await res.json()) };
  }
}
const anu = new Browser();

async function report(body, { key = KEY, url = HOME } = {}) {
  const res = await handleReport(new Request(url + "/api/bank-report", { method: "POST", headers: { "Content-Type": "application/json", "X-Report-Key": key }, body: JSON.stringify(body) }), env);
  return { status: res.status, ...(await res.json()) };
}
const pay = (n, day, paise) => ({ rrn: String(n).padStart(12, "0"), day, paise });
const ARRIVED = Date.parse("2030-03-10T04:00:00Z");
const paid = (day, payments) => ({ paid: day, arrived: ARRIVED, payments, total: payments.reduce((a, p) => a + p.paise, 0) });
const cash = (id, day, paise, note = "") => ({ id: id.padEnd(8, "-"), value: { day, paise, note } });
const sum = (list) => list.reduce((a, x) => a + x.paise, 0);
const only = (list, day) => list.filter((x) => x.day === day);

test("a database from before payments still renames an admin, and the tables appear when needed", async () => {
  await createTables(env.DB);
  await anu.call("setup", { code: CODE, username: "owner", password: "abc123" });
  await env.DB.batch(["cash", "online", "reports", "payment_days", "script_status"].map((t) => env.DB.prepare(`DROP TABLE ${t}`)));
  assert.equal((await anu.call("account", { username: "anu", current: "abc123" })).user, "anu");
  await env.DB.batch(["cash", "online", "reports", "payment_days", "script_status"].map((t) => env.DB.prepare(`DROP TABLE ${t}`)));
  const page = await anu.call("payments");
  assert.deepEqual(page, { status: 200, today: "2030-03-10", mins: 690, first: "2030-01-25", cash: [], online: [], reports: [], closed: [], script: null });
});

test("only signed-in admins see payments", async () => {
  const stranger = new Browser();
  for (const [path, body] of [["payments"], ["cash/add", cash("a", "2030-03-10", 100)], ["cash/remove", {}], ["online/remove", { day: "2030-03-10" }]]) {
    assert.equal((await stranger.call(path, body)).status, 401);
  }
});

test("cash: add, retry, edit, delete and undo", async () => {
  const first = cash("one", "2030-03-10", 5000, " Photo ");
  let page = await anu.call("cash/add", first);
  assert.equal(page.cash[0].addedBy, "anu");
  assert.equal(page.cash[0].note, "Photo");
  page = await anu.call("cash/add", first);
  assert.equal(page.cash.length, 1, "a retry does not add it twice");
  assert.equal((await anu.call("cash/add", cash("one", "2030-03-10", 9000))).error, "changedNow");

  const before = { day: "2030-03-10", paise: 5000, note: "Photo" };
  const value = { day: "2030-03-09", paise: 6000, note: "" };
  page = await anu.call("cash/edit", { id: first.id, before, value });
  assert.deepEqual([page.cash[0].day, page.cash[0].paise], ["2030-03-09", 6000]);
  assert.equal((await anu.call("cash/edit", { id: first.id, before, value })).status, 200, "a repeated edit is fine");
  assert.equal((await anu.call("cash/edit", { id: first.id, before, value: { ...value, paise: 1 } })).error, "changedNow");
  assert.equal((await anu.call("cash/remove", { id: first.id, before })).error, "changedNow");

  assert.equal((await anu.call("cash/remove", { id: first.id, before: value })).cash.length, 0);
  assert.equal((await anu.call("cash/edit", { id: first.id, before: value, value: before })).error, "gone");
  page = await anu.call("cash/restore", { id: first.id, before: value });
  assert.equal(sum(page.cash), 6000);
});

test("cash that cannot be right is refused", async () => {
  for (const paise of [0, -5, 1.5, "50", null, 100000001]) assert.equal((await anu.call("cash/add", cash("bad", "2030-03-10", paise))).error, "badAmount");
  for (const day of ["2030-03-11", "2030-01-24", "2030-02-30", "x", null]) assert.equal((await anu.call("cash/add", cash("bad", day, 100))).error, "dayClosed");
  assert.equal((await anu.call("cash/add", cash("bad", "2030-03-10", 100, "x".repeat(101)))).error, "tooBig");
  assert.equal((await anu.call("cash/add", { id: "' OR 1", value: {} })).error, "badRequest");
  assert.equal((await anu.call("cash/add", cash("edge", "2030-01-25", 100))).status, 200, "the 45th day is still open");
});

test("a bank report needs the key and the right address", async () => {
  const good = paid("2030-03-10", [pay(1, "2030-03-09", 5000)]);
  assert.equal((await report(good, { key: "" })).status, 401);
  assert.equal((await report(good, { key: KEY + "x" })).status, 401);
  assert.equal((await report(good, { url: "https://old.site.test" })).status, 403);
  const { REPORT_KEY } = env;
  for (const weak of [undefined, "", "short"]) {
    env.REPORT_KEY = weak;
    assert.equal((await report(good, { key: weak || "" })).status, 503);
  }
  env.REPORT_KEY = REPORT_KEY;
  assert.equal((await anu.call("payments")).online.length, 0);
});

test("a wrong report is refused as a whole", async () => {
  const good = paid("2030-03-10", [pay(1, "2030-03-09", 5000), pay(2, "2030-03-09", 2500)]);
  const wrong = [
    { ...good, total: 7501 }, { ...good, paid: "2030-03-11" }, { ...good, payments: "x" }, paid("2030-03-10", [pay(1, "2030-03-09", 5000), pay(1, "2030-03-09", 5000)]),
    paid("2030-03-10", [pay(1, "2030-03-10", 0)]), paid("2030-03-10", [pay(1, "2030-03-09", -100)]), paid("2030-03-09", [pay(1, "2030-03-10", 100)]),
    paid("2030-03-10", [{ rrn: "12", day: "2030-03-09", paise: 100 }]), { paid: "2030-03-10", payments: [null], total: 0 }, { ...good, arrived: undefined }, { ...good, arrived: "1" }, { ...good, arrived: Date.parse("2030-03-13T06:00:00Z") }, { problem: "<b>", paid: "2030-03-10", arrived: ARRIVED }, { problem: "layout", paid: "2030-03-10" },
    paid("2030-03-10", Array.from({ length: 501 }, (_, i) => pay(i, "2030-03-09", 100)))
  ];
  for (const body of wrong) assert.equal((await report(body)).error, "badReport", JSON.stringify(body).slice(0, 80));
  assert.equal((await anu.call("payments")).online.length, 0);
});

const online = async () => {
  const page = await anu.call("payments");
  return { page, day: (day) => sum(only(page.online, day)), report: (day) => page.reports.find((r) => r.day === day) };
};

test("a report counts once, and a late payment says nothing about its own day's report", async () => {
  const good = paid("2030-03-10", [pay(1, "2030-03-09", 5000), pay(2, "2030-03-09", 2550), pay(3, "2030-03-08", 1000)]);
  assert.equal((await report(good)).ok, true);
  assert.equal((await report(good)).ok, true);
  const now = await online();
  assert.deepEqual([now.day("2030-03-09"), now.day("2030-03-08")], [7550, 1000]);
  assert.deepEqual(now.page.reports, [{ day: "2030-03-09", problem: null, removedBy: null }]);
  assert.equal(now.page.script.installed, "2030-03-10");
  assert.equal(now.page.script.stalled, false);
  assert.ok(!JSON.stringify(now.page).includes("000000000001"), "reference numbers stay on the server");
});

test("a second or forged email cannot spoil a day that was read well", async () => {
  for (const problem of ["layout", "sender", "merchant"]) await report({ problem, paid: "2030-03-10", arrived: ARRIVED + 60000 });
  const now = await online();
  assert.equal(now.day("2030-03-09"), 7550);
  assert.equal(now.report("2030-03-09").problem, null);
});

test("a corrected report replaces the amounts of the older one, in whatever order they are read again", async () => {
  const wrong = paid("2030-03-10", [pay(1, "2030-03-09", 5000), pay(2, "2030-03-09", 2550), pay(3, "2030-03-08", 1000)]);
  const right = { ...paid("2030-03-10", [pay(1, "2030-03-09", 6000), pay(2, "2030-03-09", 2550), pay(3, "2030-03-08", 1000)]), arrived: ARRIVED + 3600000 };
  await report(right);
  assert.equal((await online()).day("2030-03-09"), 8550);
  await report(wrong);
  assert.equal((await online()).day("2030-03-09"), 8550, "the older email changes nothing");

  const page = await anu.call("online/remove", { day: "2030-03-09" });
  assert.deepEqual([page.online, page.reports], [[], [{ day: "2030-03-09", problem: null, removedBy: "anu" }]]);
  await report(wrong);
  assert.equal((await online()).report("2030-03-09").removedBy, "anu", "the older email does not bring it back");
  await report(right);
  const now = await online();
  assert.deepEqual([now.day("2030-03-09"), now.report("2030-03-09")], [8550, { day: "2030-03-09", problem: null, removedBy: null }]);
});

test("what does not match an earlier report is pointed out, not counted twice", async () => {
  at("2030-03-11T06:00:00Z");
  await report({ ...paid("2030-03-11", [pay(1, "2030-03-09", 9999), pay(4, "2030-03-10", 300)]), arrived: ARRIVED + DAY });
  let now = await online();
  assert.deepEqual([now.day("2030-03-09"), now.day("2030-03-10"), now.report("2030-03-10").problem], [8550, 300, "changed"]);
  await report({ ...paid("2030-03-11", [pay(5, "2030-03-10", 200)]), arrived: ARRIVED + DAY + 1 });
  now = await online();
  assert.deepEqual([now.day("2030-03-10"), now.report("2030-03-10").problem], [500, "changed"], "a payment the newer report no longer has");
  const page = await anu.call("online/remove", { day: "2030-03-10" });
  assert.equal(sum(only(page.online, "2030-03-09")), 8550, "other reports keep their payments");
  assert.equal(only(page.online, "2030-03-10").length, 0);
});

test("removing a report keeps the payments that a later report also has", async () => {
  await report({ ...paid("2030-03-11", [pay(7, "2030-03-10", 700), pay(8, "2030-03-10", 800)]), arrived: ARRIVED + DAY + 2 });
  at("2030-03-12T06:00:00Z");
  await report({ ...paid("2030-03-12", [pay(7, "2030-03-10", 700)]), arrived: ARRIVED + 2 * DAY - 9 });
  assert.equal((await online()).day("2030-03-10"), 1500, "counted once");
  await anu.call("login", { username: "anu", password: "abc123" });
  assert.equal(sum(only((await anu.call("online/remove", { day: "2030-03-10" })).online, "2030-03-10")), 700);
  await env.DB.batch(["online", "reports"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE day >= '2030-03-10'`)));
});

test("an unread email is shown until a good copy comes, or an admin removes the notice", async () => {
  at("2030-03-12T06:00:00Z");
  await anu.call("login", { username: "anu", password: "abc123" });
  await report({ problem: "layout", paid: "2030-03-12", arrived: ARRIVED + 2 * DAY });
  assert.equal((await online()).report("2030-03-11").problem, "layout");
  await report({ ...paid("2030-03-12", []), arrived: ARRIVED + 2 * DAY });
  assert.equal((await online()).report("2030-03-11").problem, null);

  at("2030-03-13T06:00:00Z");
  await report({ problem: "layout", paid: "2030-03-13", arrived: ARRIVED + 3 * DAY });
  await report({ ...paid("2030-03-11", [pay(4, "2030-03-10", 300)]), arrived: ARRIVED + 3 * DAY - 5 });
  assert.equal((await online()).report("2030-03-12").problem, "layout", "another good email does not hide it");
  await report({ ...paid("2030-03-11", [pay(4, "2030-03-10", 300)]), arrived: ARRIVED + 3 * DAY });
  const now = await online();
  assert.equal(now.report("2030-03-12"), undefined, "it was the report of an earlier day");
  assert.equal(now.day("2030-03-10"), 300);

  await report({ problem: "sender", paid: "2030-03-13", arrived: ARRIVED + 3 * DAY });
  assert.equal((await anu.call("online/remove", { day: "2030-03-12" })).reports[0].removedBy, "anu");
});

test("cash without a chosen day goes to today, also after midnight and when sent again", async () => {
  at("2030-03-13T18:20:00Z");
  const body = { id: "midnight-1", value: { paise: 4200, note: "" } };
  assert.equal(only((await anu.call("cash/add", body)).cash, "2030-03-13").length, 1);
  at("2030-03-13T18:40:00Z");
  const page = await anu.call("cash/add", body);
  assert.equal(page.today, "2030-03-14");
  assert.deepEqual([only(page.cash, "2030-03-13").length, only(page.cash, "2030-03-14").length], [1, 0]);
  assert.equal(only((await anu.call("cash/add", { ...body, id: "midnight-2" })).cash, "2030-03-14").length, 1);
});

test("the page knows when the email check has stopped", async () => {
  await env.DB.prepare("UPDATE script_status SET seen = ?").bind(Date.now() / 1000 - 7 * 3600).run();
  assert.equal((await anu.call("payments")).script.stalled, true);
  await report({});
  assert.equal((await anu.call("payments")).script.stalled, false);
});

test("a busy day of 500 payments fits", async () => {
  const rows = Array.from({ length: 500 }, (_, i) => pay(5000 + i, "2030-03-13", 100 + i));
  assert.equal((await report({ ...paid("2030-03-14", rows), arrived: ARRIVED + 4 * DAY })).ok, true);
  const now = await online();
  assert.equal(only(now.page.online, "2030-03-13").length, 500);
  assert.equal(now.report("2030-03-13").problem, null);
});

test("after 45 days only totals stay, whoever opens the page and however often", async () => {
  let page = await anu.call("payments");
  const closedBefore = page.closed.reduce((a, d) => a + d.cash + d.online, 0);
  const cashBefore = sum(page.cash);
  const onlineBefore = sum(page.online);
  await anu.call("cash/add", cash("deleted", "2030-03-13", 777));
  await anu.call("cash/remove", { id: "deleted-", before: { day: "2030-03-13", paise: 777, note: "" } });

  mock.timers.setTime(Date.parse("2030-03-14T06:00:00Z") + 45 * DAY);
  await anu.call("login", { username: "anu", password: "abc123" });
  await Promise.all(Array.from({ length: 5 }, () => anu.call("payments")));
  page = await anu.call("payments");
  assert.equal(page.first, "2030-03-15");
  assert.deepEqual([page.cash, page.online, page.reports], [[], [], []]);
  assert.equal(closedBefore, 100, "the edge day was closed one day earlier");
  assert.equal(page.closed.reduce((a, d) => a + d.cash, 0), cashBefore + closedBefore);
  assert.equal(page.closed.reduce((a, d) => a + d.online, 0), onlineBefore);
  assert.deepEqual(page.closed.find((d) => d.day === "2030-03-13"), { day: "2030-03-13", cash: 4200, cashCount: 1, online: sum(Array.from({ length: 500 }, (_, i) => ({ paise: 100 + i }))), onlineCount: 500, report: 1 });
});

test("a closed day never changes again", async () => {
  const { closed } = await anu.call("payments");
  await report(paid("2030-03-11", [pay(900001, "2030-03-10", 5000)]));
  assert.equal((await anu.call("cash/add", cash("late", "2030-03-09", 100))).error, "dayClosed");
  assert.equal((await anu.call("online/remove", { day: "2030-03-09" })).error, "dayClosed");
  // Even when a clock is wrong and the day looks open again.
  at("2030-03-12T06:00:00Z");
  assert.equal((await anu.call("cash/add", cash("late", "2030-03-09", 100))).error, "dayClosed");
  await report(paid("2030-03-11", [pay(900001, "2030-03-10", 5000)]));
  const page = await anu.call("payments");
  assert.deepEqual([page.closed, page.cash, page.online], [closed, [], []]);
});

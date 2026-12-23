import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import BUNDLED from "../src/content.js";
import { applyChange, check, clean, publicView, readEntity, undoOf } from "../src/content-model.js";
import { getStatus, hoursSentence, istNow, weekPlans } from "../src/hours.js";
import { hostAllowed } from "../server/admin.js";
import { network } from "../server/auth.js";
import { findPlace, placeIn } from "../server/maplink.js";
import { sectionOf } from "../src/preview.js";

const base = clean(BUNDLED);
const { schedule } = base.centre;
const days = base.specialDays;
const at = (date, mins) => getStatus({ date, mins }, schedule, days);
const EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

test("bundled content survives cleaning unchanged", () => {
  assert.deepEqual(clean(base), base);
  const shape = (c) => [c.specialDays.length, c.products.length, c.services.map((g) => g.items.map((i) => [i.name, (i.docs || []).length, Boolean(i.fee), Boolean(i.time), Boolean(i.validity)]))];
  assert.deepEqual(shape(base), shape(BUNDLED));
  assert.equal(base.specialDays.length, 29);
});

test("opening status knows holidays, weekends and the year end", () => {
  assert.equal(at("2026-12-23", 660).state, "open");
  assert.equal(at("2026-12-23", 1035).state, "soon");
  const christmas = at("2026-12-25", 660);
  assert.equal(christmas.closedToday, true);
  assert.equal(christmas.reason.en, "Christmas");
  assert.equal(christmas.next.when, "tomorrow");
  assert.equal(at("2026-12-24", 1100).next.date, "2026-12-26");
  assert.equal(at("2027-01-01", 1100).next.date, "2027-01-04");
  assert.equal(at("2027-09-10", 1100).next.date, "2027-09-16");
  assert.equal(at("2026-12-27", 600).closedToday, false);
  assert.equal(getStatus({ date: "2026-12-23", mins: 600 }, { ...schedule, days: [] }, []).next, null);
});

test("a short day uses its own hours", () => {
  const short = [{ date: "2026-12-23", type: "hours", open: "10:00", close: "13:00", reason: null }];
  assert.equal(getStatus({ date: "2026-12-23", mins: 590 }, schedule, short).next.open, 600);
  assert.equal(getStatus({ date: "2026-12-23", mins: 700 }, schedule, short).close, 780);
  assert.equal(getStatus({ date: "2026-12-23", mins: 800 }, schedule, short).state, "closed");
});

test("dates follow Kerala time", () => {
  assert.deepEqual(istNow(new Date("2026-12-24T18:29:00Z")), { date: "2026-12-24", mins: 1439 });
  assert.deepEqual(istNow(new Date("2026-12-24T18:30:00Z")), { date: "2026-12-25", mins: 0 });
  assert.deepEqual(weekPlans("2026-12-27", schedule, days).map((p) => p.date.slice(8) + (p.isOpen ? "" : "x")), ["21", "22", "23", "24", "25x", "26", "27x"]);
});

test("the hours sentence follows the schedule", () => {
  assert.equal(hoursSentence(schedule, "en", EN), "Monday to Saturday, 9:30 AM to 5:30 PM. Closed on Sunday and public holidays.");
  assert.equal(hoursSentence({ ...schedule, days: [1, 3] }, "en", EN).startsWith("Monday, Wednesday, 9:30 AM"), true);
});

test("one language is enough, blank means missing", () => {
  const { value } = check("service", { name: { ml: "റേഷൻ" }, fee: { en: " ", ml: "" }, docs: [{ en: "" }] });
  assert.deepEqual(value, { name: { ml: "റേഷൻ" }, docs: [], fee: null, validity: null, time: null, hidden: false });
  assert.equal(check("service", { name: { en: " " } }).error, "nameNeeded");
});

test("contact details are checked", () => {
  const contact = (over) => check("contact", { ...base.centre, ...over });
  assert.deepEqual(contact({ phones: ["9446797646", "0474 2454321"] }).value.phones, ["+91 94467 97646", "0474 2454321"]);
  for (const bad of ["*21*123#", "12", "call me"]) assert.equal(contact({ phones: [bad] }).error, "badPhone");
  for (const bad of ["a@b.com?bcc=x@y.com", "a b@c.com", "x"]) assert.equal(contact({ email: bad }).error, "badEmail");
  assert.equal(check("map", { lat: "9&q=1", lng: 76 }).error, "badPlace");
  assert.equal(check("special", { date: "2027-02-30" }).error, "badDate");
  assert.equal(check("hours", { open: "18:00", close: "09:00", days: [1] }).error, "badTimes");
  for (const kind of ["constructor", "__proto__", "nope"]) assert.equal(check(kind, {}).error, "badRequest");
});

test("broken content never throws", () => {
  for (const bad of [null, {}, [], "x", { centre: null }, { ...base, centre: { ...base.centre, phones: [null, 5], schedule: {} } }]) assert.equal(clean(bad), null);
  assert.deepEqual(clean({ ...base, services: "x", notices: [null], products: [{ name: 1 }] }).services, []);
});

const ration = { kind: "service", id: "civil-0", groupId: "civil" };

test("changing, undoing and conflicting edits", () => {
  const before = readEntity(base, ration);
  const value = { ...before, fee: { en: "₹25" } };
  const one = applyChange(base, { op: "save", ...ration, before, value });
  assert.deepEqual(readEntity(one.content, ration).fee, { en: "₹25" });
  assert.equal(readEntity(base, ration).fee, null);
  assert.equal(applyChange(one.content, { op: "save", ...ration, before, value: { ...before, fee: { en: "₹99" } } }).error, "conflict");
  assert.equal(applyChange(one.content, { op: "save", ...ration, before, value }).unchanged, true, "the same save sent twice");
  const product = applyChange(one.content, { op: "save", kind: "product", newId: "p1", value: { name: { en: "Pens" } } });
  const undone = applyChange(product.content, undoOf(one.log));
  assert.equal(readEntity(undone.content, ration).fee, null);
  assert.equal(undone.content.products.at(-1).id, "p1");
});

test("delete puts the same item back in the same place", () => {
  const before = readEntity(base, ration);
  const gone = applyChange(base, { op: "delete", ...ration, before });
  assert.equal(readEntity(gone.content, ration), null);
  assert.deepEqual(applyChange(gone.content, undoOf(gone.log)).content, base);
  assert.equal(applyChange(base, { op: "delete", kind: "group", id: "civil", before: readEntity(base, { kind: "group", id: "civil" }) }).error, "groupNotEmpty");
});

test("two entries cannot share a date, and moving stays inside the list", () => {
  assert.equal(applyChange(base, { op: "save", kind: "special", newId: "x", value: { date: "2027-04-15" } }).error, "dateTaken");
  assert.equal(applyChange(base, { op: "move", ...ration, dir: "up" }).error, "badRequest");
  assert.equal(applyChange(base, { op: "move", ...ration, dir: "down" }).content.services[3].items[1].id, "civil-0");
});

test("a new entry sent twice is added once", () => {
  const add = (content, en, before) => applyChange(content, { op: "save", kind: "product", newId: "p1", before, value: { name: { en } } });
  const first = add(base, "Pens");
  assert.equal(add(first.content, "Pens").unchanged, true);
  assert.equal(add(first.content, "Pencils").error, "conflict");
  const second = add(first.content, "Pencils", { name: { en: "Pens" }, hidden: false });
  assert.equal(second.content.products.length, base.products.length + 1);
  for (const newId of [undefined, "a b", "x".repeat(41), {}]) assert.equal(applyChange(base, { op: "save", kind: "product", newId, value: { name: { en: "x" } } }).error, "badRequest");
});

test("visitors never receive hidden or ended things", () => {
  const today = "2026-12-23";
  const text = (content) => JSON.stringify(publicView(content, today));
  for (const target of [ration, { kind: "group", id: "civil" }, { kind: "product", id: base.products[0].id }]) {
    const before = readEntity(base, target);
    const name = (before.name || before.title).en;
    assert.equal(text(base).includes(name), true);
    assert.equal(text(applyChange(base, { op: "save", ...target, before, value: { ...before, hidden: true } }).content).includes(name), false, name);
  }
  const notices = [{ id: "a", text: { en: "x" }, until: "2026-12-22" }, { id: "b", text: { en: "x" }, until: today }, { id: "c", text: { en: "x" }, until: null }];
  assert.deepEqual(publicView({ ...base, notices }, today).notices.map((n) => n.id), ["b", "c"]);
});

test("stored text reads back the same, so undo works", () => {
  const twice = (kind, raw) => { const { value } = check(kind, raw); assert.deepEqual(check(kind, value).value, value); return value; };
  assert.deepEqual(twice("contact", { ...base.centre, phones: ["0474 2450000 (O)", "Ph 0474 2450000"] }).phones, ["0474 2450000", "0474 2450000"]);
  twice("product", { name: { en: "x".repeat(159) + " y" } });
  assert.equal(twice("contact", { ...base.centre, address: { en: "Saj Tower,\r\n\n  NH 744 " } }).address.en, "Saj Tower,\nNH 744");
});

test("the admin answers only on its own address", () => {
  assert.equal(hostAllowed("site.pages.dev", "site.pages.dev"), true);
  for (const host of ["abc.site.pages.dev", "site.pages.dev.evil.com", "evil.com"]) assert.equal(hostAllowed(host, "site.pages.dev"), false);
  assert.equal(hostAllowed("abc.site.pages.dev", "*.site.pages.dev"), true);
  for (const host of ["site.pages.dev", "evilsite.pages.dev"]) assert.equal(hostAllowed(host, "*.site.pages.dev"), false);
});

test("one home network counts as one", () => {
  const key = (ip) => network(new Request("http://x", { headers: { "CF-Connecting-IP": ip } }));
  assert.equal(key("2001:db8::a1:2:3:4"), key("2001:db8::b1:2:3:4"));
  assert.equal(key("2001:db8:0:0:1:2:3:4"), key("2001:db8::9"));
  assert.notEqual(key("2001:db8:0:1::1"), key("2001:db8:0:2::1"));
  assert.equal(key("10.0.0.1"), "10.0.0.1");
});

test("map links", () => {
  assert.deepEqual(placeIn("https://www.google.com/maps/place/X/@9.1,76.1,17z/data=!3m1!3d9.0054!4d76.7772"), { lat: 9.0054, lng: 76.7772, exact: true });
  assert.equal(placeIn("https://www.google.com/maps/@9.1,76.1,17z").exact, false);
  assert.deepEqual(placeIn("9.0054, 76.7772"), { lat: 9.0054, lng: 76.7772, exact: true });
  assert.equal(placeIn("https://www.google.com/maps?q=Kottarakara"), null);
  for (const end of ["search/9.0054,+76.7772?entry=tts", "place/9.0054,76.7772", "dir//9.0054,76.7772/", "dir/Kollam/9.0054,76.7772/@9.1,76.1,17z"]) {
    assert.deepEqual(placeIn("https://www.google.com/maps/" + end), { lat: 9.0054, lng: 76.7772, exact: true }, end);
  }
});

test("only Google Maps addresses are ever opened", async (t) => {
  const opened = [];
  let next = "";
  t.mock.method(globalThis, "fetch", async (url) => { opened.push(String(url)); return new Response(null, { status: 302, headers: { Location: next } }); });
  const find = (link) => findPlace({ body: { link } }).then((r) => r.body, (e) => e.message);
  for (const link of ["https://evil.example/x", "https://www.google.com.evil.example/maps", "https://user@www.google.com/maps", "https://www.google.com:8443/maps", "https://goo.gl/other", "file:///etc/passwd", ""]) assert.equal(await find(link), "badLink", link);
  assert.equal(opened.length, 0);
  next = "http://169.254.169.254/latest";
  assert.equal(await find("https://maps.app.goo.gl/abc"), "noPlace");
  assert.deepEqual(opened, ["https://maps.app.goo.gl/abc"]);
  next = "https://www.google.com/maps/place/9.0054,76.7772";
  assert.deepEqual(await find("Our centre https://maps.app.goo.gl/abc"), { lat: 9.0054, lng: 76.7772, exact: true });
  assert.equal(await find("48.137, 11.575"), "badPlace");
});

test("the site shows live content, then the saved copy, then the bundled one", async () => {
  const { loadContent } = await import("../src/loadContent.js");
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const answer = (reply) => { globalThis.window = { siteContent: reply }; return loadContent(); };
  const live = { ...publicView(base, "2026-12-23"), products: [{ id: "p", name: { en: "Live" }, hidden: false }] };
  assert.equal((await answer(Response.json({ content: null }))).stale, false);
  assert.equal((await answer(new Response("<html>"))).stale, true);
  assert.equal((await answer(Response.json({ content: live }))).products[0].name.en, "Live");
  const stalled = new Response(new ReadableStream({ start() {} }));
  for (const bad of [new Response("<html>"), Response.json({ error: "server" }, { status: 500 }), Promise.reject(new Error("offline")), stalled]) {
    const site = await answer(bad);
    assert.deepEqual([site.products[0].name.en, site.stale], ["Live", undefined]);
  }
});

test("the preview jumps to the part being edited", () => {
  const html = ["Hero", "Hours", "Notices", "Products", "Services", "Visit"].map((f) => readFileSync(`src/components/${f}.jsx`, "utf8")).join("");
  const onPage = (selector) => new RegExp(`(id|className)=["{\\s"]*[^>]*\\b${selector.slice(1)}\\b`).test(html);
  for (const kind of ["notice", "product", "group", "hours", "contact", "map"]) assert.ok(onPage(sectionOf({ kind }, base, "2026-12-25")), kind);
  const [day] = base.specialDays;
  assert.equal(sectionOf({ kind: "special", id: day.id }, base, day.date), ".hero");
  assert.equal(sectionOf({ kind: "special", id: day.id }, base, "2027-01-01"), ".hours-block");
});

import assert from "node:assert/strict";
import test from "node:test";
import { dayList, missingDays, monthTotals, rupees, toCsv, toPaise } from "../src/payments.js";

const centre = { schedule: { days: [1, 2, 3, 4, 5, 6], open: "09:00", close: "17:00" } };
const holiday = [{ date: "2030-03-06", type: "closed" }];
// 10 March 2030 is a Sunday, so 11 March is a Monday.
const data = (more) => ({ today: "2030-03-12", mins: 900, first: "2030-01-27", cash: [], online: [], reports: [], closed: [], script: { installed: "2030-03-01", seen: 1 }, ...more });
const known = (...days) => days.map((day) => ({ day, problem: null, removedBy: null }));
const missing = (d) => missingDays(d, centre, holiday);

test("amounts are read and shown the Indian way", () => {
  assert.deepEqual(["50", " ₹1,250.5 ", "0.5", "1234567"].map(toPaise), [5000, 125050, 50, 123456700]);
  for (const wrong of ["", "0", "-5", "5.555", "abc", "1e3", "12345678", "5 rupees"]) assert.equal(toPaise(wrong), null, wrong);
  assert.deepEqual([5000, 12345600, 125050].map(rupees), ["₹50", "₹1,23,456", "₹1,250.50"]);
});

test("a missing report: not before noon, not for closed days, not before the installation", () => {
  const reports = known("2030-03-01", "2030-03-02", "2030-03-04", "2030-03-05", "2030-03-07", "2030-03-08", "2030-03-09");
  assert.deepEqual(missing(data({ reports })), [{ day: "2030-03-11", recent: true }]);
  assert.deepEqual(missing(data({ reports, mins: 719 })), [], "it may still come");
  assert.deepEqual(missing(data({ reports, script: null })), []);
  assert.deepEqual(missing(data({ reports, script: { installed: "2030-03-12" } })), []);
  assert.deepEqual(missing(data({ reports: reports.slice(0, -1).concat(known("2030-03-11")) })), [{ day: "2030-03-09", recent: false }]);
  assert.deepEqual(missing(data({ reports: reports.slice(0, -1) })).map((m) => m.recent), [true, true]);
});

test("each day says what is known about its online money", () => {
  const d = data({
    online: [{ day: "2030-03-04", paise: 100 }], reports: [...known("2030-03-05"), { day: "2030-03-07", problem: "layout" }, { day: "2030-03-08", removedBy: "anu", problem: null }],
    cash: [{ day: "2030-02-20", paise: 500, note: "", addedBy: "anu" }], closed: [{ day: "2030-01-10", cash: 5, cashCount: 1, online: 0, onlineCount: 0, report: 0 }]
  });
  const states = Object.fromEntries(dayList(d, missing(d)).map((x) => [x.day.slice(5), x.state]));
  assert.deepEqual(states, { "03-12": "later", "03-11": "missing", "03-09": "missing", "03-08": "removed", "03-07": "unread", "03-05": "known", "03-04": "missing", "03-02": "missing", "03-01": "missing", "02-20": "none", "01-10": "none" });
});

test("a late payment does not hide a missing report, and a mismatch keeps the day known", () => {
  const d = data({ online: [{ day: "2030-03-11", paise: 100 }], reports: [...known("2030-03-08"), { day: "2030-03-09", problem: "changed" }] });
  assert.equal(missing(d)[0].day, "2030-03-11");
  const [, late, mismatch] = dayList(d, missing(d));
  assert.deepEqual([late.state, late.online, mismatch.state], ["missing", 100, "known"]);
});

test("a month adds up details and closed days", () => {
  const d = data({
    today: "2030-03-20", first: "2030-02-04", cash: [{ day: "2030-02-05", paise: 100 }, { day: "2030-02-05", paise: 250 }], online: [{ day: "2030-02-05", paise: 1000 }],
    closed: [{ day: "2030-02-03", cash: 7, cashCount: 1, online: 9, onlineCount: 2, report: 1 }]
  });
  const [march, february] = monthTotals(dayList(d));
  assert.deepEqual([march.month, march.cash, march.online], ["2030-03", 0, 0]);
  assert.deepEqual([february.cash, february.online, february.days.length], [357, 1009, 2]);
});

test("the Excel file marks day totals and cannot run a note as a formula", () => {
  const d = data({
    cash: [{ day: "2030-03-04", paise: 5050, note: '=HYPERLINK("x")', addedBy: "-anu" }, { day: "2030-03-04", paise: 100, note: "ഫോട്ടോ, 2", addedBy: "ravi" }], online: [{ day: "2030-03-04", paise: 2000 }],
    closed: [{ day: "2030-03-01", cash: 700, cashCount: 3, online: 0, onlineCount: 0, report: 0 }]
  });
  assert.equal(toCsv(d, monthTotals(dayList(d))[0]), "\uFEFF" + [
    '"Date","Type","Amount","Payments","Note","Added by"', '"2030-03-01","Cash, day total","7.00","3","",""',
    '"2030-03-04","Cash","1.00","1","ഫോട്ടോ, 2","ravi"', `"2030-03-04","Cash","50.50","1","'=HYPERLINK(""x"")","'-anu"`, '"2030-03-04","Online","20.00","1","",""', ""
  ].join("\r\n"));
});

import { addDays, dayPlan } from "./hours.js";

// The bank's report comes in the morning. Until noon nobody is told that it is missing.
const REPORT_BY = 12 * 60;

export const rupees = (paise) => "₹" + new Intl.NumberFormat("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);

export function toPaise(text) {
  const plain = text.replace(/[₹,\s]/g, "");
  return /^\d{1,7}(\.\d{1,2})?$/.test(plain) && Number(plain) > 0 ? Math.round(Number(plain) * 100) : null;
}

const lastDue = ({ today, mins }) => addDays(today, mins < REPORT_BY ? -2 : -1);

// Open days whose report should be here by now, newest first. A closed centre has nothing to report.
export function missingDays(data, { schedule }, specialDays) {
  if (!data.script) return [];
  const known = new Set(data.reports.map((r) => r.day));
  const from = data.script.installed > data.first ? data.script.installed : data.first;
  const list = [];
  for (let day = lastDue(data); day >= from; day = addDays(day, -1)) {
    if (dayPlan(day, schedule, specialDays).isOpen) list.push({ day, missing: !known.has(day) });
  }
  const inARow = list.findIndex((d) => !d.missing);
  return list.filter((d) => d.missing).map(({ day }, i) => ({ day, recent: i < (inARow < 0 ? list.length : inARow) }));
}

export function dayList(data, missing = []) {
  const days = new Map();
  const at = (day) => {
    if (!days.has(day)) days.set(day, { day, cash: 0, cashCount: 0, online: 0, onlineCount: 0, report: null, closed: false });
    return days.get(day);
  };
  at(data.today);
  missing.forEach((m) => at(m.day));
  for (const { day, paise } of data.cash) { const d = at(day); d.cash += paise; d.cashCount += 1; }
  for (const { day, paise } of data.online) { const d = at(day); d.online += paise; d.onlineCount += 1; }
  data.reports.forEach((r) => { at(r.day).report = r; });
  data.closed.forEach((c) => { days.set(c.day, { ...c, closed: true, report: c.report ? { problem: null } : null }); });
  return [...days.values()].map((d) => ({ ...d, state: onlineState(data, d) })).sort((a, b) => (a.day < b.day ? 1 : -1));
}

// What to say about a day's online money: known, unread, removed, later, missing, or nothing before the script was installed.
function onlineState({ script, today, mins }, { day, report }) {
  if (report && report.removedBy) return "removed";
  if (report) return !report.problem || report.problem === "changed" ? "known" : "unread";
  if (!script || day < script.installed) return "none";
  return day > lastDue({ today, mins }) ? "later" : "missing";
}

export function monthTotals(days) {
  const months = new Map();
  for (const d of days) {
    const key = d.day.slice(0, 7);
    const m = months.get(key) || { month: key, cash: 0, online: 0, days: [] };
    m.cash += d.cash;
    m.online += d.online;
    m.days.push(d);
    months.set(key, m);
  }
  return [...months.values()];
}

// Quotes everything, and keeps a spreadsheet from running a note as a formula.
const field = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;

export function toCsv(data, { days }) {
  const money = (paise) => (paise / 100).toFixed(2);
  const rows = [["Date", "Type", "Amount", "Payments", "Note", "Added by"]];
  for (const d of [...days].reverse()) {
    if (d.closed) {
      if (d.cashCount) rows.push([d.day, "Cash, day total", money(d.cash), d.cashCount, "", ""]);
      if (d.onlineCount) rows.push([d.day, "Online, day total", money(d.online), d.onlineCount, "", ""]);
    } else {
      data.cash.filter((c) => c.day === d.day).reverse().forEach((c) => rows.push([d.day, "Cash", money(c.paise), 1, c.note, c.addedBy]));
      data.online.filter((o) => o.day === d.day).forEach((o) => rows.push([d.day, "Online", money(o.paise), 1, "", ""]));
    }
  }
  return "\uFEFF" + rows.map((r) => r.map(field).join(",")).join("\r\n") + "\r\n";
}

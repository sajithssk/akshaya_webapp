const IST = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function istNow(at = new Date()) {
  const p = Object.fromEntries(IST.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) };
}

const utc = (date) => new Date(date + "T00:00:00Z");
export const weekday = (date) => utc(date).getUTCDay();
export const addDays = (date, n) => new Date(utc(date).getTime() + n * 86400000).toISOString().slice(0, 10);
export const toMins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function dayPlan(date, schedule, specialDays) {
  const special = specialDays.find((s) => s.date === date);
  const isOpen = special ? special.type === "hours" : schedule.days.includes(weekday(date));
  const times = special && isOpen ? special : schedule;
  return { date, isOpen, open: toMins(times.open), close: toMins(times.close), special: Boolean(special), reason: special ? special.reason : null };
}

export function weekPlans(date, schedule, specialDays) {
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  return [0, 1, 2, 3, 4, 5, 6].map((n) => dayPlan(addDays(monday, n), schedule, specialDays));
}

export function getStatus(now, schedule, specialDays) {
  const today = dayPlan(now.date, schedule, specialDays);
  const { open, close, reason } = today;
  if (today.isOpen && now.mins >= open && now.mins < close) {
    const left = close - now.mins;
    return { state: left <= 30 ? "soon" : "open", left, pct: (now.mins - open) / (close - open), open, close, reason };
  }
  const closed = { state: "closed", pct: 0, closedToday: today.special && !today.isOpen, open, close, reason, next: null };
  if (today.isOpen && now.mins < open) return { ...closed, next: { when: "today", date: now.date, open } };
  for (let k = 1; k <= 60; k += 1) {
    const plan = dayPlan(addDays(now.date, k), schedule, specialDays);
    if (plan.isOpen) return { ...closed, next: { when: k === 1 ? "tomorrow" : k <= 6 ? "day" : "date", date: plan.date, open: plan.open } };
  }
  return closed;
}

export function fmtTime(mins, lang) {
  const h = Math.floor(mins / 60);
  const m = String(mins % 60).padStart(2, "0");
  const h12 = h % 12 || 12;
  if (lang === "ml") return (h < 12 ? "രാവിലെ " : h < 16 ? "ഉച്ചകഴിഞ്ഞ് " : "വൈകിട്ട് ") + h12 + ":" + m;
  return h12 + ":" + m + " " + (h < 12 ? "AM" : "PM");
}

export function fmtDate(date, lang, options = { day: "numeric", month: "long" }) {
  return new Intl.DateTimeFormat(lang === "ml" ? "ml-IN" : "en-GB", { ...options, timeZone: "UTC" }).format(utc(date));
}

export function hoursSentence(schedule, lang, dayNames) {
  const week = [1, 2, 3, 4, 5, 6, 0];
  const openDays = week.filter((d) => schedule.days.includes(d));
  const closedDays = week.filter((d) => !schedule.days.includes(d)).map((d) => dayNames[d]);
  const run = openDays.length > 2 && week.indexOf(openDays.at(-1)) - week.indexOf(openDays[0]) === openDays.length - 1;
  const [first, last] = [dayNames[openDays[0]], dayNames[openDays.at(-1)]];
  const [open, close] = [fmtTime(toMins(schedule.open), lang), fmtTime(toMins(schedule.close), lang)];
  const names = openDays.map((d) => dayNames[d]).join(", ");
  if (lang === "ml") {
    return `${run ? `${first} മുതൽ ${last} വരെ` : names}, ${open} മുതൽ ${close} വരെ. അവധി: ${closedDays.concat("പൊതു അവധി ദിവസങ്ങൾ").join(", ")}.`;
  }
  return `${run ? `${first} to ${last}` : names}, ${open} to ${close}. Closed on ${closedDays.concat("public holidays").join(closedDays.length > 1 ? ", " : " and ")}.`;
}

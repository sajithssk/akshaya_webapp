import { addDays } from "../src/hours.js";
import { realDate } from "../src/content-model.js";
import { hostAllowed } from "./admin.js";
import { equal, sha } from "./auth.js";
import { ApiError, json, readJson } from "./http.js";
import { closeOldDays, isAmount, OPEN, openDays } from "./payments.js";
import { withTables } from "./store.js";

const MAX_ROWS = 500;
const MAX_STORED = 20000;
const PROBLEMS = ["layout", "sender", "merchant"];

const bad = () => { throw new ApiError(400, "badReport"); };

function checkReport({ paid, payments, total }) {
  if (!Array.isArray(payments) || payments.length > MAX_ROWS) bad();
  const seen = new Set();
  let sum = 0;
  const rows = payments.map((p) => {
    const { rrn, day, paise } = p || {};
    if (typeof rrn !== "string" || !/^\d{12}$/.test(rrn) || seen.has(rrn) || !realDate(day) || day > paid || !isAmount(paise)) bad();
    seen.add(rrn);
    sum += paise;
    return { rrn, day, paise };
  });
  if (sum !== total) bad();
  return JSON.stringify(rows);
}

// An unread email is kept with its time as a negative number, so only a good copy of that same email clears it.
// A problem never touches a report that was read well. Only a later email's report for the same day does.
const saveProblem = (db, day, first, arrived, problem) => [
  db.prepare(`INSERT INTO reports (day, arrived, problem) SELECT ?1, ?4, ?3 WHERE ${OPEN("?1", "?2")}
    ON CONFLICT(day) DO UPDATE SET problem = excluded.problem, arrived = excluded.arrived WHERE reports.problem <> 'changed'`).bind(day, first, problem, -arrived)
];

const saveReport = (db, day, first, arrived, rows) => [
  db.prepare("DELETE FROM reports WHERE day <> ? AND arrived = ?").bind(day, -arrived),
  db.prepare(`INSERT INTO reports (day, arrived) SELECT ?1, ?3 WHERE ${OPEN("?1", "?2")}
    ON CONFLICT(day) DO UPDATE SET arrived = excluded.arrived, problem = NULL, removed_by = NULL WHERE excluded.arrived >= reports.arrived`).bind(day, first, arrived),
  db.prepare(`INSERT INTO online (rrn, day, paise, report) SELECT j.value ->> 'rrn', j.value ->> 'day', j.value ->> 'paise', ?1 FROM json_each(?4) j
    WHERE EXISTS (SELECT 1 FROM reports WHERE day = ?1 AND arrived = ?3) AND (SELECT COUNT(*) FROM online) < ${MAX_STORED} AND ${OPEN("j.value ->> 'day'", "?2")}
    ON CONFLICT(rrn) DO UPDATE SET day = excluded.day, paise = excluded.paise, report = excluded.report
    WHERE online.report = excluded.report OR (online.day = excluded.day AND online.paise = excluded.paise)`).bind(day, first, arrived, rows),
  // Points out a payment that another report gave differently or that could not be counted, and one that this newer report no longer has.
  db.prepare(`UPDATE reports SET problem = 'changed' WHERE day = ?1 AND arrived = ?2 AND (
    EXISTS (SELECT 1 FROM json_each(?3) j WHERE NOT EXISTS (SELECT 1 FROM online o WHERE o.rrn = j.value ->> 'rrn' AND o.day = j.value ->> 'day' AND o.paise = j.value ->> 'paise'))
    OR EXISTS (SELECT 1 FROM online WHERE report = ?1 AND rrn NOT IN (SELECT value ->> 'rrn' FROM json_each(?3))))`).bind(day, arrived, rows)
];

// Only the Gmail script calls this. It can add bank reports and read nothing.
async function receive(request, env) {
  if (!env.DB || !env.SITE_HOST || typeof env.REPORT_KEY !== "string" || env.REPORT_KEY.length < 32) throw new ApiError(503, "notConfigured");
  if (!hostAllowed(new URL(request.url).hostname, env.SITE_HOST)) throw new ApiError(403, "wrongAddress");
  const [real, sent] = [await sha(env.REPORT_KEY), await sha(request.headers.get("X-Report-Key") || "")];
  if (!equal(real, sent)) throw new ApiError(401, "wrongKey");

  const body = await readJson(request);
  const db = env.DB;
  const { today, first } = openDays();
  const seen = db.prepare("INSERT INTO script_status (id, installed, seen) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET seen = excluded.seen").bind(today, Math.floor(Date.now() / 1000));
  const steps = [...closeOldDays(db, first), seen];

  if (body.paid !== undefined) {
    const { paid, problem, arrived } = body;
    if (!realDate(paid) || paid > today || !Number.isInteger(arrived) || arrived <= 0 || arrived > Date.now() + 86400000) bad();
    // The report of one morning is about the day before it.
    const day = addDays(paid, -1);
    if (problem !== undefined) {
      if (!PROBLEMS.includes(problem)) bad();
      steps.push(...saveProblem(db, day, first, arrived, problem));
    } else {
      steps.push(...saveReport(db, day, first, arrived, checkReport(body)));
    }
  }
  await withTables(db, () => db.batch(steps));
  return { ok: true };
}

export async function handleReport(request, env) {
  try {
    return json(await receive(request, env));
  } catch (e) {
    if (e instanceof ApiError) return json(e.body, e.status);
    console.error("bank report", e && e.message);
    return json({ error: "server" }, 500);
  }
}

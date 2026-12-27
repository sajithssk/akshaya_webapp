import { addDays, istNow } from "../src/hours.js";
import { realDate } from "../src/content-model.js";
import { ApiError } from "./http.js";
import { withTables } from "./store.js";

// Details are kept for today and the 44 days before it. Older days keep only their totals.
export const KEEP_DAYS = 45;
export const MAX_PAISE = 100000000;
const NOTE = 100;
// The Gmail script reports in every hour.
const STALLED = 6 * 3600;

export function openDays() {
  const { date, mins } = istNow();
  return { today: date, mins, first: addDays(date, 1 - KEEP_DAYS) };
}

export const isAmount = (v) => Number.isInteger(v) && v > 0 && v <= MAX_PAISE;

// A row in payment_days means the day is closed, so every write checks for it inside the statement.
export const OPEN = (day, first) => `${day} >= ${first} AND NOT EXISTS (SELECT 1 FROM payment_days p WHERE p.day = ${day})`;

// The totals are saved before the details go, in one step that is safe to repeat.
export const closeOldDays = (db, first) => [
  db.prepare(`INSERT OR IGNORE INTO payment_days (day, cash, cash_n, online, online_n, report)
    SELECT day, SUM(cash), SUM(cash_n), SUM(online), SUM(online_n), MAX(report) FROM (
      SELECT day, paise AS cash, 1 AS cash_n, 0 AS online, 0 AS online_n, 0 AS report FROM cash WHERE deleted = 0
      UNION ALL SELECT day, 0, 0, paise, 1, 1 FROM online
      UNION ALL SELECT day, 0, 0, 0, 0, 1 FROM reports WHERE (problem IS NULL OR problem = 'changed') AND removed_by IS NULL
    ) WHERE day < ? GROUP BY day`).bind(first),
  ...["cash", "online", "reports"].map((table) => db.prepare(`DELETE FROM ${table} WHERE day < ?`).bind(first))
];

export async function payments({ env }) {
  const db = env.DB;
  const { today, mins, first } = openDays();
  const lists = await withTables(db, () => db.batch([
    ...closeOldDays(db, first),
    db.prepare("SELECT id, day, paise, note, added_by AS addedBy, at FROM cash WHERE deleted = 0 ORDER BY at DESC, id"),
    db.prepare("SELECT day, paise FROM online ORDER BY day DESC, rrn"),
    db.prepare("SELECT day, problem, removed_by AS removedBy FROM reports ORDER BY day DESC"),
    db.prepare("SELECT day, cash, cash_n AS cashCount, online, online_n AS onlineCount, report FROM payment_days ORDER BY day DESC"),
    db.prepare("SELECT installed, seen FROM script_status")
  ]));
  const [cash, online, reports, closed, script] = lists.slice(-5).map((r) => r.results);
  return { body: { today, mins, first, cash, online, reports, closed, script: script[0] ? { installed: script[0].installed, seen: script[0].seen, stalled: Date.now() / 1000 - script[0].seen > STALLED } : null } };
}

function entry(v) {
  const { today, first } = openDays();
  const { day = today, paise, note } = v && typeof v === "object" ? v : {};
  if (!isAmount(paise)) throw new ApiError(400, "badAmount");
  if (!realDate(day) || day > today || day < first) throw new ApiError(400, "dayClosed");
  if (typeof note !== "string" || note.length > NOTE) throw new ApiError(400, "tooBig");
  return { day, paise, note: note.trim() };
}

function entryId(id) {
  if (typeof id !== "string" || !/^[\w-]{8,40}$/.test(id)) throw new ApiError(400, "badRequest");
  return id;
}

const old = (v) => [v && v.day, v && v.paise, v && v.note].map((x) => (typeof x === "string" || typeof x === "number" ? x : ""));
const same = (row, v) => row.day === v.day && row.paise === v.paise && row.note === v.note;
const find = (db, id) => db.prepare("SELECT day, paise, note, deleted FROM cash WHERE id = ?").bind(id).first();

function lost(row) {
  if (!row || row.deleted) throw new ApiError(409, "gone");
  throw new ApiError(409, "changedNow");
}

export async function addCash({ env, admin, body }) {
  const db = env.DB;
  const id = entryId(body.id);
  // Without a day it is today by the server's clock, also when the page was left open overnight.
  const v = entry(body.value);
  await withTables(db, () => db.prepare(`INSERT INTO cash (id, day, paise, note, added_by, at) SELECT ?1, ?2, ?3, ?4, ?5, unixepoch() WHERE ${OPEN("?2", "?6")} ON CONFLICT(id) DO NOTHING`)
    .bind(id, v.day, v.paise, v.note, admin.username, openDays().first).run());
  // Sent again after a lost answer: fine when it is the same entry.
  const row = await find(db, id);
  if (!row) throw new ApiError(400, "dayClosed");
  if (!same(row, { ...v, day: body.value.day === undefined ? row.day : v.day })) lost(row);
  return payments({ env });
}

export async function editCash({ env, body }) {
  const db = env.DB;
  const id = entryId(body.id);
  const v = entry(body.value);
  const { meta } = await withTables(db, () => db.prepare(`UPDATE cash SET day = ?2, paise = ?3, note = ?4 WHERE id = ?1 AND deleted = 0 AND day = ?6 AND paise = ?7 AND note = ?8 AND ${OPEN("?2", "?5")}`)
    .bind(id, v.day, v.paise, v.note, openDays().first, ...old(body.before)).run());
  if (!meta.changes) {
    const row = await find(db, id);
    if (!row || row.deleted || !same(row, v)) lost(row);
  }
  return payments({ env });
}

async function setDeleted({ env, body }, deleted) {
  const db = env.DB;
  const id = entryId(body.id);
  const { meta } = await withTables(db, () => db.prepare("UPDATE cash SET deleted = ?2 WHERE id = ?1 AND deleted <> ?2 AND day = ?3 AND paise = ?4 AND note = ?5")
    .bind(id, deleted, ...old(body.before)).run());
  if (!meta.changes) {
    const row = await find(db, id);
    if (!row || row.deleted !== deleted) lost(row);
  }
  return payments({ env });
}

export const removeCash = (request) => setDeleted(request, 1);
export const restoreCash = (request) => setDeleted(request, 0);

export async function removeOnline({ env, admin, body }) {
  const db = env.DB;
  if (!realDate(body.day) || body.day < openDays().first) throw new ApiError(400, "dayClosed");
  await withTables(db, () => db.batch([
    db.prepare("UPDATE reports SET removed_by = ?, problem = NULL WHERE day = ?").bind(admin.username, body.day),
    db.prepare("DELETE FROM online WHERE report = ?").bind(body.day)
  ]));
  return payments({ env });
}

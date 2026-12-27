import BUNDLED from "../src/content.js";
import { applyChange, canUndo, clean, undoOf } from "../src/content-model.js";
import { ApiError } from "./http.js";

const KEEP = 300;
const LISTED = 30;

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, iterations INTEGER NOT NULL, must_change INTEGER NOT NULL DEFAULT 0, temp_expires INTEGER, added_by TEXT, created_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL, expires INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS devices (hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, username TEXT, n INTEGER NOT NULL, until INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS used_codes (hash TEXT PRIMARY KEY, used_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS versions (id INTEGER PRIMARY KEY, content TEXT NOT NULL, log TEXT NOT NULL, admin TEXT NOT NULL, at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, total INTEGER NOT NULL, day TEXT NOT NULL, today INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS cash (id TEXT PRIMARY KEY, day TEXT NOT NULL, paise INTEGER NOT NULL, note TEXT NOT NULL, added_by TEXT NOT NULL, at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS online (rrn TEXT PRIMARY KEY, day TEXT NOT NULL, paise INTEGER NOT NULL, report TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS reports (day TEXT PRIMARY KEY, arrived INTEGER NOT NULL, problem TEXT, removed_by TEXT)",
  "CREATE TABLE IF NOT EXISTS payment_days (day TEXT PRIMARY KEY, cash INTEGER NOT NULL, cash_n INTEGER NOT NULL, online INTEGER NOT NULL, online_n INTEGER NOT NULL, report INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS script_status (id INTEGER PRIMARY KEY, installed TEXT NOT NULL, seen INTEGER NOT NULL)"
];

export const createTables = (db) => db.batch(SCHEMA.map((sql) => db.prepare(sql)));

export const isMissingTable = (e) => /no such table/i.test(String(e));

// The live database gets a new table the first time it is needed.
export async function withTables(db, work) {
  try {
    return await work();
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    await createTables(db);
    return work();
  }
}
export const isDuplicate = (e) => /UNIQUE constraint|SQLITE_CONSTRAINT/i.test(String(e));

// Null until the first save, so the site keeps using the content shipped with the code.
export async function latest(db) {
  let row;
  try {
    row = await db.prepare("SELECT id, content FROM versions ORDER BY id DESC LIMIT 1").first();
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
  if (!row) return null;
  const content = clean(JSON.parse(row.content));
  if (!content) throw new Error("stored content is not usable");
  return { version: row.id, content };
}

export const editable = async (db) => (await latest(db)) || { version: 0, content: clean(BUNDLED) };

export async function saveChange(db, admin, change, note) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const base = await editable(db);
    const result = applyChange(base.content, { ...change, newId: change.newId || crypto.randomUUID().slice(0, 8) });
    if (result.error) {
      throw new ApiError(result.error === "conflict" || result.error === "gone" ? 409 : 400, result.error, { content: base.content });
    }
    if (result.unchanged) return { content: base.content };
    const version = base.version + 1;
    try {
      await db.batch([
        db.prepare("INSERT INTO versions (id, content, log, admin, at) VALUES (?, ?, ?, ?, unixepoch())")
          .bind(version, JSON.stringify(result.content), JSON.stringify({ ...result.log, ...note }), admin),
        db.prepare("DELETE FROM versions WHERE id <= ?").bind(version - KEEP)
      ]);
      return { version, content: result.content };
    } catch (e) {
      // Another save took this version number: apply the change again on top of it.
      if (!isDuplicate(e)) throw e;
    }
  }
  throw new ApiError(409, "busy");
}

export async function history(db) {
  let rows = [];
  try {
    rows = (await db.prepare("SELECT id, log, admin, at FROM versions ORDER BY id DESC LIMIT ?").bind(LISTED).all()).results;
  } catch (e) {
    if (!isMissingTable(e)) throw e;
  }
  return rows.map((r) => ({ version: r.id, admin: r.admin, at: r.at, ...JSON.parse(r.log) }));
}

export async function undo(db, admin, version) {
  const row = Number.isInteger(version) && await db.prepare("SELECT log FROM versions WHERE id = ?").bind(version).first();
  const log = row && JSON.parse(row.log);
  if (!log || !canUndo(log)) throw new ApiError(400, "badRequest");
  try {
    return await saveChange(db, admin, undoOf(log), { undoOf: version });
  } catch (e) {
    if (e instanceof ApiError && ["conflict", "gone", "badRequest"].includes(e.message)) throw new ApiError(409, "changedSince");
    throw e;
  }
}

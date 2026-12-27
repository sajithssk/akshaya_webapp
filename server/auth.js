import { ApiError, readCookie } from "./http.js";
import { createTables, isDuplicate, isMissingTable } from "./store.js";

const SESSION = "__Host-session";
const DEVICE = "__Host-device";
const SESSION_SECONDS = 7 * 86400;
const TEMP_SESSION_SECONDS = 12 * 3600;
const DEVICE_SECONDS = 400 * 86400;
const TEMP_SECONDS = 48 * 3600;
// The free plan allows about 10 ms of CPU per request. The secret pepper is what protects a leaked database.
const ITERATIONS = 20000;

const enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const randomToken = () => b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" })[c]);
export const sha = async (v) => b64(await crypto.subtle.digest("SHA-256", enc.encode(v)));

export function equal(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return diff === 0;
}

async function hashPassword(env, password, salt, iterations) {
  const hmac = await crypto.subtle.importKey("raw", enc.encode(env.PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const peppered = await crypto.subtle.sign("HMAC", hmac, enc.encode(password));
  const key = await crypto.subtle.importKey("raw", peppered, "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(salt), iterations }, key, 256));
}

async function newSecret(env, password) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  return [salt, await hashPassword(env, password, salt, ITERATIONS), ITERATIONS];
}

function username(v) {
  const name = typeof v === "string" ? v.normalize("NFC").trim().toLowerCase() : "";
  if (!/^[\p{L}\p{M}\p{N}._-]{3,30}$/u.test(name) || /\p{Default_Ignorable_Code_Point}/u.test(name)) throw new ApiError(400, "badUsername");
  return name;
}

function password(v) {
  if (typeof v !== "string" || v.length < 6) throw new ApiError(400, "shortPassword");
  if (v.length > 128) throw new ApiError(400, "longPassword");
  return v;
}

const cookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
export const clearSession = () => cookie(SESSION, "", 0);

// Works only while the password that was just checked is still the current one.
async function startSession(db, adminId, passwordHash, seconds = SESSION_SECONDS) {
  const token = randomToken();
  const [, added] = await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires < ?").bind(now()),
    db.prepare("INSERT INTO sessions (hash, admin_id, expires) SELECT ?, id, ? FROM admins WHERE id = ? AND hash = ?")
      .bind(await sha(token), now() + seconds, adminId, passwordHash)
  ]);
  if (!added.meta.changes) throw new ApiError(401, "wrongLogin");
  return cookie(SESSION, token, seconds);
}

// Opening the admin keeps this browser signed in for another 7 days; saved at most once an hour.
export async function staySignedIn(request, db, admin) {
  const until = now() + SESSION_SECONDS;
  if (admin.mustChange || until - admin.expires < 3600) return [];
  const token = readCookie(request, SESSION);
  try {
    const { meta } = await db.prepare("UPDATE sessions SET expires = ? WHERE hash = ?").bind(until, await sha(token)).run();
    return meta.changes ? [cookie(SESSION, token, SESSION_SECONDS)] : [];
  } catch (e) {
    // The page can still open for the time that is left.
    console.error("stay signed in", e && e.message);
    return [];
  }
}

// Remembers this browser, so wrong tries made elsewhere cannot keep its owner out.
async function rememberDevice(db, adminId) {
  const token = randomToken();
  await db.batch([
    db.prepare("INSERT INTO devices (hash, admin_id, created_at) VALUES (?, ?, ?)").bind(await sha(token), adminId, now()),
    db.prepare("DELETE FROM devices WHERE admin_id = ?1 AND hash NOT IN (SELECT hash FROM devices WHERE admin_id = ?1 ORDER BY created_at DESC LIMIT 10)").bind(adminId)
  ]);
  return cookie(DEVICE, token, DEVICE_SECONDS);
}

export async function currentAdmin(request, db) {
  const token = readCookie(request, SESSION);
  if (!token) return null;
  try {
    const row = await db.prepare("SELECT a.id, a.username, a.must_change, a.salt, a.hash, a.iterations, s.expires FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.hash = ? AND s.expires > ?")
      .bind(await sha(token), now()).first();
    return row && { id: row.id, username: row.username, mustChange: row.must_change === 1, secret: [row.salt, row.hash, row.iterations], expires: row.expires };
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
}

export async function hasAdmins(db) {
  try {
    return Boolean(await db.prepare("SELECT 1 FROM admins LIMIT 1").first());
  } catch (e) {
    if (isMissingTable(e)) return false;
    throw e;
  }
}

const wait = (until) => new ApiError(429, "tooManyTries", { minutes: Math.max(1, Math.ceil((until - now()) / 60)) });

// Counts the try before the password is checked, so parallel guesses cannot slip through.
async function countTry(db, name, { key, limit, seconds }) {
  const at = now();
  const seen = await db.prepare("SELECT n, until FROM attempts WHERE key = ?").bind(key).first();
  if (seen && seen.until > at && seen.n >= limit) throw wait(seen.until);
  const row = await db.prepare(`INSERT INTO attempts (key, username, n, until) VALUES (?1, ?2, 1, ?3)
    ON CONFLICT(key) DO UPDATE SET
      n = CASE WHEN until <= ?4 THEN 1 ELSE n + 1 END,
      until = CASE WHEN until <= ?4 OR n + 1 = ?5 THEN ?3 ELSE until END
    RETURNING n, until`).bind(key, name, at + seconds, at, limit).first();
  if (row.n > limit) throw wait(row.until);
}

export function network(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.split("::");
  const groups = head.split(":");
  const missing = 8 - groups.length - tail.split(":").length;
  return groups.concat(Array(Math.max(missing, 0)).fill("0"), tail.split(":")).slice(0, 4).map((g) => parseInt(g || "0", 16)).join(":");
}

const QUARTER = 15 * 60;

export async function login({ request, env, body }) {
  const db = env.DB;
  let name = "";
  try { name = username(body.username); } catch { throw new ApiError(401, "wrongLogin"); }
  const typed = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  const deviceToken = readCookie(request, DEVICE);
  const deviceHash = deviceToken && await sha(deviceToken);

  let row;
  try {
    row = await db.prepare("SELECT a.*, d.hash AS device FROM admins a LEFT JOIN devices d ON d.admin_id = a.id AND d.hash = ? WHERE a.username = ?")
      .bind(deviceHash || "", name).first();
  } catch (e) {
    if (isMissingTable(e)) throw new ApiError(401, "wrongLogin");
    throw e;
  }

  // A browser that signed in before has its own count, so strangers cannot lock the owners out.
  const ip = network(request);
  const limits = row && row.device
    ? [{ key: `device|${row.device}`, limit: 5, seconds: QUARTER }]
    : [
        { key: `net|${ip}`, limit: 30, seconds: QUARTER },
        { key: `user|${name}|${ip}`, limit: 5, seconds: QUARTER },
        // Temporary passwords are too long to guess, so this limit would only help someone lock a new admin out.
        ...(row && row.must_change ? [] : [{ key: `all|${name}`, limit: 20, seconds: 3600 }])
      ];
  for (const limit of limits) await countTry(db, name, limit);

  const hash = await hashPassword(env, typed, row ? row.salt : "AAAAAAAAAAAAAAAAAAAAAA==", row ? row.iterations : ITERATIONS);
  if (!row || !equal(hash, row.hash)) throw new ApiError(401, "wrongLogin");
  if (row.must_change && row.temp_expires < now()) throw new ApiError(401, "tempExpired");

  const cookies = [await startSession(db, row.id, row.hash, row.must_change ? TEMP_SESSION_SECONDS : SESSION_SECONDS)];
  if (!row.device && !row.must_change) cookies.push(await rememberDevice(db, row.id));
  await db.batch([
    ...limits.filter((l) => !l.key.startsWith("net|")).map((l) => db.prepare("DELETE FROM attempts WHERE key = ?").bind(l.key)),
    db.prepare("DELETE FROM attempts WHERE until < ?").bind(now())
  ]);
  return { body: { user: row.username, mustChange: row.must_change === 1 }, cookies };
}

export async function logout({ request, env }) {
  const token = readCookie(request, SESSION);
  if (token) {
    try {
      await env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(await sha(token)).run();
    } catch (e) {
      if (!isMissingTable(e)) throw e;
    }
  }
  return { body: { ok: true }, cookies: [clearSession()] };
}

const forget = (db, id, name) => [
  db.prepare("DELETE FROM sessions WHERE admin_id = ?").bind(id),
  db.prepare("DELETE FROM devices WHERE admin_id = ?").bind(id),
  db.prepare("DELETE FROM attempts WHERE username = ?").bind(name)
];

// Creates the very first admin, or gives an existing admin a new password. Each code works once.
export async function setup({ env, body }) {
  const db = env.DB;
  const real = typeof env.SETUP_CODE === "string" ? env.SETUP_CODE.trim() : "";
  const typed = typeof body.code === "string" ? body.code.trim() : "";
  const [realHash, typedHash] = [await sha(real), await sha(typed)];
  if (real.length < 20 || !equal(realHash, typedHash)) throw new ApiError(401, "wrongCode");
  const name = username(body.username);
  const next = password(body.password);

  await createTables(db);
  if (await db.prepare("SELECT 1 FROM used_codes WHERE hash = ?").bind(realHash).first()) throw new ApiError(401, "usedCode");
  const first = !(await hasAdmins(db));
  const existing = first ? null : await db.prepare("SELECT id FROM admins WHERE username = ?").bind(name).first();
  if (!first && !existing) {
    const { results } = await db.prepare("SELECT username FROM admins ORDER BY id").all();
    throw new ApiError(404, "noSuchAdmin", { names: results.map((a) => a.username) });
  }

  const secret = await newSecret(env, next);
  const useCode = db.prepare("INSERT INTO used_codes (hash, used_at) VALUES (?, ?)").bind(realHash, now());
  try {
    await db.batch(first
      ? [useCode, db.prepare("INSERT INTO admins (username, salt, hash, iterations, created_at) VALUES (?, ?, ?, ?, ?)").bind(name, ...secret, now())]
      : [useCode, db.prepare("UPDATE admins SET salt = ?, hash = ?, iterations = ?, must_change = 0, temp_expires = NULL WHERE id = ?").bind(...secret, existing.id), ...forget(db, existing.id, name)]);
  } catch (e) {
    if (isDuplicate(e)) throw new ApiError(401, "usedCode");
    throw e;
  }
  const admin = existing || await db.prepare("SELECT id FROM admins WHERE username = ?").bind(name).first();
  return { body: { user: name, mustChange: false }, cookies: [await startSession(db, admin.id, secret[1]), await rememberDevice(db, admin.id)] };
}

// Changes the signed-in admin's own username, password or both. A first sign-in must set a password.
export async function changeAccount({ env, admin, body }) {
  const db = env.DB;
  const name = body.username === undefined ? null : username(body.username);
  const next = admin.mustChange || body.next !== undefined ? password(body.next) : null;
  const [salt, hash, iterations] = admin.secret;
  if (!admin.mustChange) {
    await countTry(db, admin.username, { key: `change|${admin.id}`, limit: 5, seconds: QUARTER });
    const typed = typeof body.current === "string" ? body.current.slice(0, 200) : "";
    if (!equal(await hashPassword(env, typed, salt, iterations), hash)) throw new ApiError(400, "wrongCurrent");
  }
  const secret = next === null ? admin.secret : await newSecret(env, next);
  const passed = db.prepare("DELETE FROM attempts WHERE key = ?").bind(`change|${admin.id}`);
  // Past changes follow the new name, so whoever takes the old one does not inherit them.
  const rename = (table, column) => db.prepare(`UPDATE ${table} SET ${column} = ?1 WHERE ${column} = ?2 AND EXISTS (SELECT 1 FROM admins WHERE id = ?3 AND username = ?1)`).bind(name, admin.username, admin.id);
  let changed;
  try {
    if (name !== null) await createTables(db);
    [changed] = await db.batch([
      db.prepare("UPDATE admins SET username = COALESCE(?, username), salt = ?, hash = ?, iterations = ?, must_change = 0, temp_expires = NULL WHERE id = ? AND hash = ? RETURNING username").bind(name, ...secret, admin.id, hash),
      ...(name === null ? [] : [rename("versions", "admin"), rename("admins", "added_by"), rename("cash", "added_by"), rename("reports", "removed_by")]),
      ...(next === null ? [passed] : forget(db, admin.id, admin.username))
    ]);
  } catch (e) {
    if (!isDuplicate(e)) throw e;
    await passed.run();
    throw new ApiError(400, "nameTaken");
  }
  if (!changed.results.length) throw new ApiError(401, "signedOut");
  const result = { body: { user: changed.results[0].username, mustChange: false } };
  return next === null ? result : { ...result, cookies: [await startSession(db, admin.id, secret[1]), await rememberDevice(db, admin.id)] };
}

export async function listAdmins({ env, admin }) {
  const { results } = await env.DB.prepare("SELECT id, username, must_change, added_by, created_at FROM admins ORDER BY id").all();
  return { body: { admins: results.map((a) => ({ id: a.id, username: a.username, waiting: a.must_change === 1, addedBy: a.added_by, at: a.created_at, you: a.id === admin.id })) } };
}

// No letters or digits that look alike, so it can be read out on the phone.
function temporaryPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const pick = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => letters[b % letters.length]).join("");
  return pick.slice(0, 5) + "-" + pick.slice(5);
}

export async function addAdmin({ env, admin, body }) {
  const db = env.DB;
  const name = username(body.username);
  const temp = temporaryPassword();
  const { results } = await db.prepare("SELECT COUNT(*) AS n FROM admins").all();
  if (results[0].n >= 20) throw new ApiError(400, "tooMany");
  try {
    await db.prepare("INSERT INTO admins (username, salt, hash, iterations, must_change, temp_expires, added_by, created_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)")
      .bind(name, ...await newSecret(env, temp), now() + TEMP_SECONDS, admin.username, now()).run();
  } catch (e) {
    if (isDuplicate(e)) throw new ApiError(400, "nameTaken");
    throw e;
  }
  return { body: { username: name, temporary: temp } };
}

async function otherAdmin(db, admin, id) {
  if (!Number.isInteger(id) || id === admin.id) throw new ApiError(400, "badRequest");
  const row = await db.prepare("SELECT id, username FROM admins WHERE id = ?").bind(id).first();
  if (!row) throw new ApiError(409, "gone");
  return row;
}

export async function resetAdmin({ env, admin, body }) {
  const db = env.DB;
  const other = await otherAdmin(db, admin, body.id);
  const temp = temporaryPassword();
  const [changed] = await db.batch([
    db.prepare("UPDATE admins SET salt = ?, hash = ?, iterations = ?, must_change = 1, temp_expires = ? WHERE id = ? RETURNING username")
      .bind(...await newSecret(env, temp), now() + TEMP_SECONDS, other.id),
    ...forget(db, other.id, other.username)
  ]);
  if (!changed.results.length) throw new ApiError(409, "gone");
  return { body: { username: changed.results[0].username, temporary: temp } };
}

export async function removeAdmin({ env, admin, body }) {
  const db = env.DB;
  const other = await otherAdmin(db, admin, body.id);
  const [removed] = await db.batch([
    db.prepare("DELETE FROM admins WHERE id = ?1 AND EXISTS (SELECT 1 FROM admins WHERE id = ?2 AND must_change = 0)").bind(other.id, admin.id),
    db.prepare("DELETE FROM sessions WHERE admin_id NOT IN (SELECT id FROM admins)"),
    db.prepare("DELETE FROM devices WHERE admin_id NOT IN (SELECT id FROM admins)")
  ]);
  if (!removed.meta.changes) throw new ApiError(409, "gone");
  return { body: { ok: true } };
}

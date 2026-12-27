import { ApiError, json, readJson } from "./http.js";
import { addAdmin, changeAccount, clearSession, currentAdmin, hasAdmins, listAdmins, login, logout, removeAdmin, resetAdmin, setup, staySignedIn } from "./auth.js";
import { findPlace } from "./maplink.js";
import { addCash, editCash, removeCash, removeOnline, restoreCash, payments } from "./payments.js";
import { editable, history, saveChange, undo } from "./store.js";

const OPEN = { "POST login": login, "POST logout": logout, "POST setup": setup };

const SIGNED_IN = {
  "GET content": async ({ env }) => ({ body: await editable(env.DB) }),
  "GET history": async ({ env }) => ({ body: { changes: await history(env.DB) } }),
  "GET admins": listAdmins,
  "POST admins": addAdmin,
  "POST admins/reset": resetAdmin,
  "POST admins/remove": removeAdmin,
  "POST account": changeAccount,
  "POST place": findPlace,
  "GET payments": payments,
  "POST cash/add": addCash,
  "POST cash/edit": editCash,
  "POST cash/remove": removeCash,
  "POST cash/restore": restoreCash,
  "POST online/remove": removeOnline,
  "POST undo": async ({ env, admin, body }) => ({ body: await undo(env.DB, admin.username, body.version) }),
  "POST change": async ({ env, admin, body }) => {
    const { op, kind, id, newId, groupId, before, value, dir } = body;
    return { body: await saveChange(env.DB, admin.username, { op, kind, id, newId, groupId, before, value, dir }) };
  }
};

// SITE_HOST is one exact host, or "*.name" for test deployments. Old production deployments keep their own address and are refused.
export function hostAllowed(host, allowed) {
  return allowed.startsWith("*.") ? host.endsWith(allowed.slice(1)) : host === allowed;
}

async function route({ request, env, path }) {
  const url = new URL(request.url);
  if (!env.DB || !env.SITE_HOST || !env.PEPPER || env.PEPPER.length < 20) throw new ApiError(503, "notConfigured");
  if (!hostAllowed(url.hostname, env.SITE_HOST)) throw new ApiError(403, "wrongAddress");
  const name = request.method + " " + path;

  if (name === "GET me") {
    const admin = await currentAdmin(request, env.DB);
    return admin
      ? { body: { user: admin.username, mustChange: admin.mustChange }, cookies: await staySignedIn(request, env.DB, admin) }
      : { body: { user: null, setup: !(await hasAdmins(env.DB)) } };
  }

  let body = {};
  if (request.method !== "GET") {
    if (request.headers.get("Origin") !== url.origin) throw new ApiError(403, "wrongAddress");
    body = await readJson(request);
  }
  if (Object.hasOwn(OPEN, name)) return OPEN[name]({ request, env, body });
  if (!Object.hasOwn(SIGNED_IN, name)) throw new ApiError(404, "notFound");

  const admin = await currentAdmin(request, env.DB);
  if (!admin) throw new ApiError(401, "signedOut");
  if (admin.mustChange && name !== "POST account") throw new ApiError(403, "mustChange");
  return SIGNED_IN[name]({ request, env, body, admin });
}

export async function handleAdmin(request, env, path) {
  try {
    const { body, cookies } = await route({ request, env, path });
    return json(body, 200, cookies);
  } catch (e) {
    if (e instanceof ApiError) return json(e.body, e.status, e.message === "signedOut" ? [clearSession()] : []);
    console.error("admin api", path, e && e.message);
    return json({ error: "server" }, 500);
  }
}

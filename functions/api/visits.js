import { hostAllowed } from "../../server/admin.js";
import { json } from "../../server/http.js";
import { countVisit, totalVisits } from "../../server/visits.js";

async function answer(env, read) {
  if (!env.DB) return json({ visits: null });
  try {
    return json({ visits: await read(env.DB) });
  } catch (e) {
    console.error("visits", e && e.message);
    return json({ error: "server" }, 500);
  }
}

export const onRequestGet = ({ env }) => answer(env, totalVisits);

export async function onRequestPost({ request, env }) {
  const { origin, hostname } = new URL(request.url);
  if (request.headers.get("Origin") !== origin || !hostAllowed(hostname, env.SITE_HOST || "")) return json({ error: "wrongAddress" }, 403);
  // The UTC day, because Cloudflare's free daily limits start again at midnight UTC.
  return answer(env, (db) => countVisit(db, new Date().toISOString().slice(0, 10)));
}

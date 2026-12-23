import { publicView } from "../../src/content-model.js";
import { istNow } from "../../src/hours.js";
import { json } from "../../server/http.js";
import { latest } from "../../server/store.js";

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ content: null });
  try {
    const saved = await latest(env.DB);
    return json({ content: saved && publicView(saved.content, istNow().date) });
  } catch (e) {
    console.error("content", e && e.message);
    return json({ error: "server" }, 500);
  }
}

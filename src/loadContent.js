import BUNDLED from "./content.js";
import { clean, publicView } from "./content-model.js";
import { istNow } from "./hours.js";

const KEY = "site-content";
const WAIT_MS = 2500;

const bundled = (stale) => ({ ...publicView(clean(BUNDLED), istNow().date), stale });

async function live() {
  const res = await (window.siteContent || fetch("/api/content"));
  const body = await res.json();
  if (!res.ok || !("content" in body)) throw new Error("no content");
  return body.content;
}

const timeUp = () => new Promise((_, reject) => { setTimeout(() => reject(new Error("slow")), WAIT_MS); });

// Live content first, then the copy this browser saved last time, then the one shipped with the code.
export async function loadContent() {
  try {
    const content = await Promise.race([live(), timeUp()]);
    if (content === null) return bundled(false);
    const site = clean(content);
    if (site) {
      try { localStorage.setItem(KEY, JSON.stringify(site)); } catch { /* storage is full or blocked */ }
      return site;
    }
  } catch { /* fall through to the saved copy */ }
  try {
    const saved = clean(JSON.parse(localStorage.getItem(KEY)));
    if (saved) return saved;
  } catch { /* no usable copy */ }
  return bundled(true);
}

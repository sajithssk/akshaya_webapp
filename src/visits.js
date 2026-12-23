import { istNow } from "./hours.js";
import { inPreview } from "./preview.js";

const KEY = "visit-day";

// Marked before asking, so a reload on a slow phone cannot count twice. A browser that cannot remember only looks.
function markToday() {
  const today = istNow().date;
  try {
    if (localStorage.getItem(KEY) === today) return false;
    localStorage.setItem(KEY, today);
    return true;
  } catch {
    return false;
  }
}

// Each browser counts once a day; the admin's preview never counts.
export async function ask(preview = inPreview) {
  const isNew = !preview && markToday();
  const res = await fetch("/api/visits", { method: isNew ? "POST" : "GET" });
  const { visits } = await res.json();
  if (!Number.isInteger(visits)) {
    if (isNew) localStorage.removeItem(KEY);
    throw new Error("no count");
  }
  return visits;
}

let asked;
export const visits = () => (asked ??= ask());

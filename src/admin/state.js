import { createContext, useContext, useSyncExternalStore } from "react";

export const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);

export class CallError extends Error {
  constructor(code, body = {}) {
    super(code);
    this.body = body;
  }
}

export async function call(method, path, body) {
  let res;
  let data;
  try {
    res = await fetch("/api/admin/" + path, { method, ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    data = await res.json();
  } catch {
    throw new CallError(res ? "server" : "offline");
  }
  if (!res.ok) throw new CallError(data.error || "server", data);
  return data;
}

export function errorText(s, e) {
  const found = s.errors[e.message] || s.errors.server;
  return typeof found === "function" ? found(e.body.minutes) : found;
}

// Below this width the preview covers the page, as in admin.css.
const narrow = matchMedia("(max-width: 1099px)");
export const covers = () => narrow.matches;
const watchNarrow = (changed) => {
  narrow.addEventListener("change", changed);
  return () => narrow.removeEventListener("change", changed);
};
export const useCovers = () => useSyncExternalStore(watchNarrow, covers);
export const go = (hash) => { location.hash = hash; };
export const nextYearMissing = (days, today) => Number(today.slice(5, 7)) >= 11 && !days.some((d) => d.date.startsWith(String(Number(today.slice(0, 4)) + 1)));
export const isIncomplete = (item) => !item.docs.length || !item.fee || !item.time;

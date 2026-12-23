import { ApiError } from "./http.js";

const HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "www.google.com", "google.com", "maps.google.com", "www.google.co.in", "google.co.in", "maps.google.co.in"]);
const NUM = "(-?\\d{1,3}\\.\\d+)";

const point = (m, exact) => m && { lat: Number(m[1]), lng: Number(m[2]), exact };

// The pin is in !3d…!4d…; the @ part is only the middle of the screen.
export function placeIn(value) {
  let s = value;
  try { s = decodeURIComponent(value); } catch { /* keep it as typed */ }
  const pins = [...s.matchAll(new RegExp(`!3d${NUM}!4d${NUM}`, "g"))];
  return point(pins.at(-1), true)
    || point(s.match(new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`)), true)
    || point(s.match(new RegExp(`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${NUM},\\+?\\s*${NUM}`)), true)
    || point(s.match(new RegExp(`/(?:search|place|dir/[^/]*)/${NUM},[+\\s]*${NUM}`)), true)
    || point(s.match(new RegExp(`@${NUM},${NUM}`)), false);
}

function mapsUrl(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  const ok = url.protocol === "https:" && !url.port && !url.username && !url.password && HOSTS.has(url.hostname);
  return ok && (url.hostname !== "goo.gl" || url.pathname.startsWith("/maps/")) ? url : null;
}

export async function findPlace({ body }) {
  const typed = typeof body.link === "string" ? body.link.trim().slice(0, 2000) : "";
  const link = (typed.match(/https?:\/\/\S+/) || [typed])[0].replace(/^http:/, "https:");
  let place = /^https:/.test(link) ? null : placeIn(link);
  let url = mapsUrl(link);
  if (!place && !url) throw new ApiError(400, "badLink");
  for (let hop = 0; !place && url && hop < 5; hop += 1) {
    place = placeIn(url.href);
    if (place) break;
    let next;
    try {
      const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) });
      next = res.headers.get("Location");
      if (res.body) await res.body.cancel();
    } catch {
      throw new ApiError(502, "linkFailed");
    }
    url = next ? mapsUrl(new URL(next, url).href) : null;
  }
  if (!place) throw new ApiError(400, "noPlace");
  if (place.lat < 8 || place.lat > 13 || place.lng < 74 || place.lng > 78) throw new ApiError(400, "badPlace");
  return { body: place };
}

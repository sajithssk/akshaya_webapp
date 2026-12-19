import { useEffect, useRef, useState } from "react";
import SITE from "./content.js";

export const t = (obj, lang) => (obj && (obj[lang] || obj.en)) || "";

export const digits = (v) => v.replace(/[^\d]/g, "");

export const telHref = (v) => "tel:" + v.replace(/\s/g, "");

export const directionsUrl = () =>
  "https://www.google.com/maps/dir/?api=1&destination=" + SITE.centre.lat + "," + SITE.centre.lng;

const IST = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" });
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function istNow() {
  const parts = Object.fromEntries(IST.formatToParts(new Date()).map((p) => [p.type, p.value]));
  return { day: WEEKDAYS.indexOf(parts.weekday), mins: Number(parts.hour) * 60 + Number(parts.minute) };
}

const toMins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function getStatus(now, schedule) {
  const open = toMins(schedule.open);
  const close = toMins(schedule.close);
  const openToday = schedule.days.includes(now.day);
  if (openToday && now.mins >= open && now.mins < close) {
    const left = close - now.mins;
    return { state: left <= 30 ? "soon" : "open", left, pct: (now.mins - open) / (close - open), open, close };
  }
  let next = { when: "today", day: now.day };
  if (!(openToday && now.mins < open)) {
    for (let k = 1; k <= 7; k += 1) {
      const day = (now.day + k) % 7;
      if (schedule.days.includes(day)) {
        next = { when: k === 1 ? "tomorrow" : "day", day };
        break;
      }
    }
  }
  return { state: "closed", pct: 0, next, open, close };
}

export function fmtTime(mins, lang) {
  const h = Math.floor(mins / 60);
  const m = String(mins % 60).padStart(2, "0");
  const h12 = h % 12 || 12;
  if (lang === "ml") return (h < 12 ? "രാവിലെ " : h < 16 ? "ഉച്ചകഴിഞ്ഞ് " : "വൈകിട്ട് ") + h12 + ":" + m;
  return h12 + ":" + m + " " + (h < 12 ? "AM" : "PM");
}

export function useReveal(delay = 0) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || !("IntersectionObserver" in window)) {
      setShown(true);
      return undefined;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShown(true);
        io.disconnect();
      }
    }, { threshold: 0.1 });
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return { ref, shown, revealClass: "reveal" + (shown ? " in" : ""), style: { transitionDelay: delay + "ms" } };
}

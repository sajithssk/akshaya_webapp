import { useEffect, useState } from "react";
import SITE from "./content.js";
import { fmtTime, getStatus, istNow } from "./lib.js";

export default function useHours(lang, u) {
  const schedule = SITE.centre.schedule;
  const [now, setNow] = useState(istNow);

  useEffect(() => {
    const refresh = () => setNow(istNow());
    const id = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const st = getStatus(now, schedule);
  const duration = (min) => {
    const h = Math.floor(min / 60);
    return h ? `${h} ${u.hr} ${min % 60} ${u.min}` : `${min} ${u.min}`;
  };

  let title = u.stOpen;
  let sub;
  if (st.state === "closed") {
    title = u.stClosed;
    const time = fmtTime(st.open, lang);
    if (st.next.when === "today") sub = u.opensToday(time);
    else if (st.next.when === "tomorrow") sub = u.opensTomorrow(time);
    else sub = u.opensOn(u.dayNames[st.next.day], time);
  } else if (st.state === "soon") {
    title = u.stSoon;
    sub = u.closesIn(duration(st.left));
  } else {
    sub = u.closesAt(fmtTime(st.close, lang));
  }

  return { now, st, title, sub, schedule };
}

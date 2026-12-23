import { useEffect, useState } from "react";
import { fmtDate, fmtTime, getStatus, istNow, weekday, weekPlans } from "./hours.js";
import { t } from "./lib.js";
import { useSite } from "./site.js";

function nextOpening(next, lang, u) {
  if (!next) return "";
  const time = fmtTime(next.open, lang);
  if (next.when === "today") return u.opensToday(time);
  if (next.when === "tomorrow") return u.opensTomorrow(time);
  return u.opensOn(next.when === "day" ? u.dayNames[weekday(next.date)] : fmtDate(next.date, lang), time);
}

export default function useHours(lang, u) {
  const { centre, specialDays } = useSite();
  const schedule = centre.schedule;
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

  const st = getStatus(now, schedule, specialDays);
  const duration = (min) => {
    const h = Math.floor(min / 60);
    return h ? `${h} ${u.hr} ${min % 60} ${u.min}` : `${min} ${u.min}`;
  };

  const withReason = (line) => [t(st.reason, lang), line].filter(Boolean).join(". ");
  let title = u.stOpen;
  let sub;
  if (st.state === "closed") {
    title = st.closedToday ? u.stClosedToday : u.stClosed;
    sub = withReason(nextOpening(st.next, lang, u));
  } else if (st.state === "soon") {
    title = u.stSoon;
    sub = withReason(u.closesIn(duration(st.left)));
  } else {
    sub = withReason(u.closesAt(fmtTime(st.close, lang)));
  }

  return { now, st, title, sub, week: weekPlans(now.date, schedule, specialDays) };
}

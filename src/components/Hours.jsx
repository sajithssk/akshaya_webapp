import { fmtTime, weekday } from "../hours.js";
import { useReveal } from "../lib.js";

export default function Hours({ lang, u, hours }) {
  const { now, st, title, sub, week } = hours;
  const { ref, shown } = useReveal(0);
  const pct = Math.round(st.pct * 100);
  const markerAt = Math.min(Math.max(pct, 12), 88);

  return (
    <div className="hrs" ref={ref}>
      <p className={"st-big " + st.state}>
        <span className="st-dot" />
        {title}
      </p>
      <p className="st-sub">{sub}</p>
      <div className={"st-bar " + st.state}>
        {st.state !== "closed" && (
          <div className="st-marker" style={{ left: (shown ? markerAt : 0) + "%" }}>
            {u.now} {fmtTime(now.mins, lang)}
          </div>
        )}
        <div className="st-fill" style={{ width: (shown ? pct : 0) + "%" }} />
      </div>
      <div className="st-ends">
        <span>{fmtTime(st.open, lang)}</span>
        <span>{fmtTime(st.close, lang)}</span>
      </div>
      <div className="st-days">
        {week.map(({ date, isOpen }) => (
          <div key={date} className={"st-day" + (date === now.date ? " today" : "") + (isOpen ? "" : " off")}>
            {u.dayLetters[weekday(date)]}
            <small>{isOpen ? u.dayOpen : u.dayClosed}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { useReveal } from "../lib.js";
import { visits } from "../visits.js";

const STRIP = Array.from({ length: 30 }, (_, i) => <i key={i}>{i % 10}</i>);

export default function VisitCounter({ u }) {
  const { ref, shown } = useReveal();
  const [total, setTotal] = useState(null);

  useEffect(() => {
    visits().then(setTotal, () => {});
  }, []);

  return (
    <div ref={ref} className={"visits" + (shown ? " in" : "")}>
      {total !== null && (
        <>
          <div className="meter" aria-hidden="true">
            {[...String(total).padStart(6, "0")].map((d, i) => (
              <span className="wheel" key={i}><span style={{ "--n": 20 + Number(d), animationDelay: i * 90 + "ms" }}>{STRIP}</span></span>
            ))}
          </div>
          <p><span className="sr">{total.toLocaleString("en-IN")} </span>{u.visitors}</p>
        </>
      )}
    </div>
  );
}

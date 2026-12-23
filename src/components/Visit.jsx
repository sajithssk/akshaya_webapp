import { hoursSentence } from "../hours.js";
import { useSite } from "../site.js";
import { t, useReveal, telHref } from "../lib.js";
import ActionLinks from "./ActionLinks.jsx";
import Hours from "./Hours.jsx";

export default function Visit({ lang, u, hours }) {
  const c = useSite().centre;
  const info = useReveal(0);
  const map = useReveal(80);
  return (
    <section className="wrap visit" id="visit">
      <h2>{u.visit}</h2>
      <div className="visit-grid">
        <div ref={info.ref} className={"info " + info.revealClass} style={info.style}>
          <p><strong>{u.address}</strong><span className="lines">{t(c.address, lang)}</span></p>
          <div className="hours-block">
            <strong>{u.hours}</strong>
            <Hours lang={lang} u={u} hours={hours} />
            <p className="st-note">{hoursSentence(c.schedule, lang, u.dayNames)}</p>
          </div>
          <p className="contact">
            <strong>{u.phone}</strong>
            {c.phones.map((n) => <a key={n} href={telHref(n)}>{n}</a>)}
          </p>
          {c.email && (
            <p className="contact"><strong>{u.email}</strong><a href={"mailto:" + encodeURIComponent(c.email).replace("%40", "@")}>{c.email}</a></p>
          )}
          <ActionLinks u={u} />
        </div>
        <iframe
          ref={map.ref}
          id="map"
          className={map.revealClass}
          style={map.style}
          title={t(c.name, lang)}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          src={"https://www.google.com/maps?q=" + c.lat + "," + c.lng + "&z=17&output=embed"}
        />
      </div>
    </section>
  );
}

import SITE from "../content.js";
import { t, useReveal, telHref } from "../lib.js";
import ActionLinks from "./ActionLinks.jsx";
import Hours from "./Hours.jsx";

export default function Visit({ lang, u, hours }) {
  const c = SITE.centre;
  const info = useReveal(0);
  const map = useReveal(80);
  return (
    <section className="wrap visit" id="visit">
      <h2>{u.visit}</h2>
      <div className="visit-grid">
        <div ref={info.ref} className={"info " + info.revealClass} style={info.style}>
          <p><strong>{u.address}</strong>{t(c.address, lang)}</p>
          <div className="hours-block">
            <strong>{u.hours}</strong>
            <Hours lang={lang} u={u} hours={hours} />
            <p className="st-note">{t(c.hours, lang)}</p>
          </div>
          <p className="contact">
            <strong>{u.phone}</strong>
            {c.phones.map((n) => <a key={n} href={telHref(n)}>{n}</a>)}
          </p>
          {c.email && (
            <p className="contact"><strong>{u.email}</strong><a href={"mailto:" + c.email}>{c.email}</a></p>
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

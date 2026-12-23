import { useState } from "react";
import { useSite } from "../site.js";
import { t, useReveal } from "../lib.js";

const bothLanguages = (obj) => ((obj.en || "") + " " + (obj.ml || "")).toLowerCase();

function ServiceCard({ group, items, index, lang, onOpen }) {
  const { ref, revealClass, style } = useReveal((index % 3) * 80);
  return (
    <article ref={ref} id={"group-" + group.id} className={"card " + revealClass} style={style}>
      <h3>{t(group.title, lang)}</h3>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <button className="svc" type="button" onClick={() => onOpen(item, group)}>{t(item.name, lang)}</button>
          </li>
        ))}
      </ul>
    </article>
  );
}

export default function Services({ lang, u, onOpen }) {
  const { services } = useSite();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const visible = services
    .map((group) => {
      const groupHit = bothLanguages(group.title).includes(q);
      return { group, items: group.items.filter((i) => groupHit || bothLanguages(i.name).includes(q)) };
    })
    .filter((entry) => entry.items.length);

  return (
    <section className="wrap" id="services-section">
      <h2>{u.services}</h2>
      <label className="search">
        <span className="sr">{u.search}</span>
        <input type="search" autoComplete="off" placeholder={u.searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="grid">
        {visible.map(({ group, items }, index) => (
          <ServiceCard key={group.id} group={group} items={items} index={index} lang={lang} onOpen={onOpen} />
        ))}
      </div>
      {!visible.length && <p className="empty">{u.noResults}</p>}
    </section>
  );
}

import { useEffect, useState } from "react";
import { useSite } from "./site.js";
import { UI } from "./i18n.js";
import { t, directionsUrl } from "./lib.js";
import { inPreview, sectionOf } from "./preview.js";
import Header from "./components/Header.jsx";
import Hero from "./components/Hero.jsx";
import Ticker from "./components/Ticker.jsx";
import Notices from "./components/Notices.jsx";
import Services from "./components/Services.jsx";
import Products from "./components/Products.jsx";
import Visit from "./components/Visit.jsx";
import Credit from "./components/Credit.jsx";
import VisitCounter from "./components/VisitCounter.jsx";
import ServiceDialog from "./components/ServiceDialog.jsx";
import useHours from "./useHours.js";

function initialLang() {
  const forced = new URLSearchParams(location.search).get("lang");
  if (forced === "en" || forced === "ml") return forced;
  const saved = localStorage.getItem("lang");
  if (saved === "en" || saved === "ml") return saved;
  return (navigator.language || "").startsWith("ml") ? "ml" : "en";
}

export default function App({ focus }) {
  const site = useSite();
  const { centre } = site;
  const [lang, setLang] = useState(initialLang);
  const [selected, setSelected] = useState(null);
  const u = UI[lang];
  const hours = useHours(lang, u);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t(centre.name, lang);
    if (!inPreview) localStorage.setItem("lang", lang);
  }, [lang, centre]);

  // In the admin's preview: keep the thing being edited in view.
  useEffect(() => {
    if (!focus) {
      setSelected(null);
      return;
    }
    const group = focus.kind === "service" && site.services.find((g) => g.id === focus.groupId);
    const item = group && group.items.find((i) => i.id === focus.id);
    setSelected(item ? { item, group } : null);
    const section = focus.kind !== "service" && document.querySelector(sectionOf(focus, site, hours.now.date));
    if (!section) return;
    // scrollIntoView would also move the admin page around the preview.
    const { top, height } = section.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + top - Math.max(80, (window.innerHeight - height) / 2) });
  }, [focus, site]);

  const open = (item, group) => setSelected({ item, group });

  return (
    <>
      <div className="strip">
        <a href={directionsUrl(centre)} target="_blank" rel="noopener">{u.directions}</a>
      </div>
      <Header lang={lang} u={u} onToggleLang={() => setLang(lang === "en" ? "ml" : "en")} />
      <main id="top">
        <Hero u={u} hours={hours} />
        <Ticker lang={lang} onOpen={open} />
        <Notices lang={lang} today={hours.now.date} />
        <Services lang={lang} u={u} onOpen={open} />
        <Products lang={lang} u={u} />
        <Visit lang={lang} u={u} hours={hours} />
      </main>
      <footer className="foot">
        <div className="wrap">
          <VisitCounter u={u} />
          {u.footer}
          <Credit u={u} year={hours.now.date.slice(0, 4)} />
        </div>
      </footer>
      <ServiceDialog selected={selected} lang={lang} u={u} onClose={() => setSelected(null)} />
    </>
  );
}

import { useEffect, useState } from "react";
import SITE from "./content.js";
import { UI } from "./i18n.js";
import { t, directionsUrl } from "./lib.js";
import Header from "./components/Header.jsx";
import Hero from "./components/Hero.jsx";
import Ticker from "./components/Ticker.jsx";
import Notices from "./components/Notices.jsx";
import Services from "./components/Services.jsx";
import Products from "./components/Products.jsx";
import Visit from "./components/Visit.jsx";
import ServiceDialog from "./components/ServiceDialog.jsx";
import useHours from "./useHours.js";

function initialLang() {
  const forced = new URLSearchParams(location.search).get("lang");
  if (forced === "en" || forced === "ml") return forced;
  const saved = localStorage.getItem("lang");
  if (saved === "en" || saved === "ml") return saved;
  return (navigator.language || "").startsWith("ml") ? "ml" : "en";
}

export default function App() {
  const [lang, setLang] = useState(initialLang);
  const [selected, setSelected] = useState(null);
  const u = UI[lang];
  const hours = useHours(lang, u);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t(SITE.centre.name, lang);
    localStorage.setItem("lang", lang);
  }, [lang]);

  const open = (item, group) => setSelected({ item, group });

  return (
    <>
      <div className="strip">
        <a href={directionsUrl()} target="_blank" rel="noopener">{u.directions}</a>
      </div>
      <Header lang={lang} u={u} onToggleLang={() => setLang(lang === "en" ? "ml" : "en")} />
      <main id="top">
        <Hero u={u} hours={hours} />
        <Ticker lang={lang} onOpen={open} />
        <Notices lang={lang} />
        <Services lang={lang} u={u} onOpen={open} />
        <Products lang={lang} u={u} />
        <Visit lang={lang} u={u} hours={hours} />
      </main>
      <footer className="foot">
        <div className="wrap">{u.footer}</div>
      </footer>
      <ServiceDialog selected={selected} lang={lang} u={u} onClose={() => setSelected(null)} />
    </>
  );
}

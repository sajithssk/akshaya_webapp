import { useState } from "react";
import SITE from "../content.js";
import { t } from "../lib.js";

export default function Header({ lang, u, onToggleLang }) {
  const [open, setOpen] = useState(false);
  const links = [["services-section", u.navServices], ["visit", u.navVisit]];
  if (SITE.products.length) links.splice(1, 0, ["products-section", u.navProducts]);

  return (
    <header className="top">
      <div className="wrap top-row">
        <a className="brand" href="#top">
          <img src="logo.png" alt="" width="49" height="34" />
          {t(SITE.centre.name, lang)}
        </a>
        <nav className={"nav" + (open ? " open" : "")} id="nav" aria-label="Main">
          {links.map(([id, label]) => (
            <a key={id} href={"#" + id} onClick={() => setOpen(false)}>{label}</a>
          ))}
        </nav>
        <div className="top-actions">
          <button className="lang" type="button" aria-label="Change language" onClick={onToggleLang}>{u.langBtn}</button>
          <button className="menu-btn" type="button" aria-label={u.menu} aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>
            <span />
          </button>
        </div>
      </div>
    </header>
  );
}

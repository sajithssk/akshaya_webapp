import SITE from "../content.js";
import { t } from "../lib.js";

export default function Notices({ lang }) {
  if (!SITE.notices.length) return null;
  return (
    <section className="wrap notices">
      {SITE.notices.map((n, i) => (
        <div className="notice" key={i}>{t(n, lang)}</div>
      ))}
    </section>
  );
}

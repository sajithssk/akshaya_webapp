import { isShowing } from "../content-model.js";
import { useSite } from "../site.js";
import { t } from "../lib.js";

export default function Notices({ lang, today }) {
  const notices = useSite().notices.filter((n) => isShowing(n, today));
  if (!notices.length) return null;
  return (
    <section className="wrap notices">
      {notices.map((n) => (
        <div className="notice lines" key={n.id}>{t(n.text, lang)}</div>
      ))}
    </section>
  );
}

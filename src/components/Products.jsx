import SITE from "../content.js";
import { t, useReveal } from "../lib.js";

function Chip({ product, index, lang }) {
  const { ref, revealClass, style } = useReveal((index % 3) * 80);
  return <li ref={ref} className={revealClass} style={style}>{t(product.name, lang)}</li>;
}

export default function Products({ lang, u }) {
  if (!SITE.products.length) return null;
  return (
    <section className="wrap" id="products-section">
      <h2>{u.products}</h2>
      <ul className="chips">
        {SITE.products.map((p, i) => (
          <Chip key={p.name.en} product={p} index={i} lang={lang} />
        ))}
      </ul>
    </section>
  );
}

import { useSite } from "../site.js";
import { t, useReveal } from "../lib.js";

function Chip({ product, index, lang }) {
  const { ref, revealClass, style } = useReveal((index % 3) * 80);
  return <li ref={ref} className={revealClass} style={style}>{t(product.name, lang)}</li>;
}

export default function Products({ lang, u }) {
  const { products } = useSite();
  if (!products.length) return null;
  return (
    <section className="wrap" id="products-section">
      <h2>{u.products}</h2>
      <ul className="chips">
        {products.map((p, i) => (
          <Chip key={p.id} product={p} index={i} lang={lang} />
        ))}
      </ul>
    </section>
  );
}

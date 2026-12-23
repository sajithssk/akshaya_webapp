import { useSite } from "../site.js";
import { t } from "../lib.js";

export default function Ticker({ lang, onOpen }) {
  const entries = useSite().services.flatMap((group) => group.items.map((item) => ({ item, group })));
  return (
    <div className="ticker">
      <div className="ticker-track">
        {entries.concat(entries).map(({ item, group }, n) => {
          const copy = n >= entries.length;
          return (
            <button
              key={n}
              type="button"
              tabIndex={copy ? -1 : undefined}
              aria-hidden={copy || undefined}
              onClick={() => onOpen(item, group)}
            >
              {t(item.name, lang)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

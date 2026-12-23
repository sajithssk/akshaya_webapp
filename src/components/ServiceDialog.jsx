import { useEffect, useRef, useState } from "react";
import { useSite } from "../site.js";
import { t, digits, telHref } from "../lib.js";
import { inPreview } from "../preview.js";

function Row({ label, children }) {
  return (
    <div className="d-row">
      <strong>{label}</strong>
      {children}
    </div>
  );
}

function AskLink({ item, lang, u }) {
  const { whatsapp, phones } = useSite().centre;
  if (whatsapp) {
    const text = encodeURIComponent(u.whatsappHello + t(item.name, lang));
    return <a className="btn cta" href={"https://wa.me/" + digits(whatsapp) + "?text=" + text} target="_blank" rel="noopener">{u.askWhatsapp}</a>;
  }
  if (phones.length) return <a className="btn cta" href={telHref(phones[0])}>{u.askCall}</a>;
  return null;
}

export default function ServiceDialog({ selected, lang, u, onClose }) {
  const { stale } = useSite();
  const ref = useRef(null);

  const [shown, setShown] = useState(null);

  useEffect(() => {
    const dialog = ref.current;
    if (selected) {
      dialog.classList.remove("closing");
      setShown(selected);
      if (!dialog.open) {
        // Inert while opening, so the preview does not take the cursor from the admin's text box.
        dialog.inert = inPreview;
        dialog.showModal();
        dialog.inert = false;
      }
      return undefined;
    }
    if (!dialog.open) return undefined;
    dialog.classList.add("closing");
    const id = setTimeout(() => {
      dialog.close();
      dialog.classList.remove("closing");
      setShown(null);
    }, 250);
    return () => clearTimeout(id);
  }, [selected]);

  const item = shown && shown.item;
  const group = shown && shown.group;
  const pending = <span className="d-pending">{u.toBeAdded}</span>;

  return (
    <dialog
      id="detail"
      ref={ref}
      aria-label="Service details"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      {item && (
        <div className="sheet">
          <button className="d-close" type="button" aria-label={u.close} onClick={onClose}>×</button>
          <p className="d-cat">{t(group.title, lang)}</p>
          <h3>{t(item.name, lang)}</h3>
          <Row label={u.bring}>
            {item.docs && item.docs.length
              ? <ul>{item.docs.map((d, i) => <li key={i}>{t(d, lang)}</li>)}</ul>
              : pending}
          </Row>
          <Row label={u.fee}>{item.fee ? <span className="lines">{stale ? u.confirmFee : t(item.fee, lang)}</span> : pending}</Row>
          {item.validity && <Row label={u.valid}><span>{t(item.validity, lang)}</span></Row>}
          <Row label={u.time}>{item.time ? <span>{t(item.time, lang)}</span> : pending}</Row>
          <AskLink item={item} lang={lang} u={u} />
        </div>
      )}
    </dialog>
  );
}

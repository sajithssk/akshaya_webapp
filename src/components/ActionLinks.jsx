import { useSite } from "../site.js";
import { digits, directionsUrl, telHref } from "../lib.js";

export default function ActionLinks({ u }) {
  const { centre } = useSite();
  const { phones, whatsapp } = centre;
  const phone = phones[0];
  return (
    <div className="actions">
      {phone && <a className="btn" href={telHref(phone)}>{u.call}</a>}
      {whatsapp && (
        <a className="btn ghost" href={"https://wa.me/" + digits(whatsapp)} target="_blank" rel="noopener">{u.whatsapp}</a>
      )}
      <a className={"btn" + (phone || whatsapp ? " ghost" : "")} href={directionsUrl(centre)} target="_blank" rel="noopener">
        {u.directions}
      </a>
    </div>
  );
}

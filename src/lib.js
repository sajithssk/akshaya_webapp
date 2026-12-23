import { useEffect, useRef, useState } from "react";

export const t = (obj, lang) => (obj && (obj[lang] || obj.en || obj.ml)) || "";

export const digits = (v) => v.replace(/[^\d]/g, "");

export const telHref = (v) => "tel:" + v.replace(/\s/g, "");

export const directionsUrl = ({ lat, lng }) =>
  "https://www.google.com/maps/dir/?api=1&destination=" + lat + "," + lng;

export function useReveal(delay = 0) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || !("IntersectionObserver" in window)) {
      setShown(true);
      return undefined;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShown(true);
        io.disconnect();
      }
    }, { threshold: 0.1 });
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return { ref, shown, revealClass: "reveal" + (shown ? " in" : ""), style: { transitionDelay: delay + "ms" } };
}

// True only inside the admin's preview panel, which sends the content instead of the server.
export const inPreview = typeof window !== "undefined" && window.parent !== window && location.search === "?preview";

export function onPreview(show) {
  window.addEventListener("message", (e) => {
    if (e.origin === location.origin && e.source === window.parent) show(e.data);
  });
  // Links inside the preview must not add steps to the phone's Back button.
  document.addEventListener("click", (e) => {
    const link = e.target.closest('a[href^="#"]');
    if (!link) return;
    e.preventDefault();
    location.replace(link.hash);
  });
  window.parent.postMessage("preview-ready", location.origin);
}

const SECTION = { notice: ".notices", product: "#products-section", hours: ".hours-block", contact: "#visit", map: "#map" };

// The part of the page where the thing being edited shows up.
export function sectionOf({ kind, id }, site, today) {
  if (kind === "group") return site.services.some((g) => g.id === id) ? "#group-" + id : "#services-section";
  if (kind !== "special") return SECTION[kind];
  return site.specialDays.some((d) => d.id === id && d.date === today) ? ".hero" : ".hours-block";
}

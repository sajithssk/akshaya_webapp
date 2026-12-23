import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { clean } from "./content-model.js";
import { loadContent } from "./loadContent.js";
import { inPreview, onPreview } from "./preview.js";
import { SiteContext } from "./site.js";
import "./styles.css";

const root = createRoot(document.getElementById("root"));

const show = (site, focus) => root.render(
  <StrictMode>
    <SiteContext value={site}>
      <App focus={focus} />
    </SiteContext>
  </StrictMode>
);

if (inPreview) {
  onPreview(({ content, focus }) => {
    const site = clean(content);
    if (site) show(site, focus);
  });
} else {
  show(await loadContent());
}

import { useEffect, useRef, useState } from "react";
import { isList, itemsOf, publicView } from "../content-model.js";
import { istNow } from "../hours.js";
import { useAdmin, useCovers } from "./state.js";
import { IconButton, Message, Tag } from "./ui.jsx";

// The real public page, showing the admin's unsaved version. Nothing here is sent to the website.
export default function Preview({ draft, onClose }) {
  const { s, content } = useAdmin();
  const covering = useCovers();
  const frame = useRef(null);
  const close = useRef(null);
  const [loads, setLoads] = useState(0);
  const shown = (draft && draft.content) || content;
  const focus = draft ? draft.focus : null;

  useEffect(() => {
    if (!covering) return undefined;
    const opener = document.activeElement;
    close.current.focus();
    return () => opener.focus();
  }, [covering]);

  useEffect(() => {
    const ready = (e) => {
      if (e.source === frame.current.contentWindow && e.data === "preview-ready") setLoads((n) => n + 1);
    };
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, []);

  useEffect(() => {
    if (loads) frame.current.contentWindow.postMessage({ content: publicView(shown, istNow().date), focus }, location.origin);
  }, [loads, shown, focus]);

  const unsaved = Boolean(draft && (draft.unsaved || draft.problem));
  const item = focus && isList(focus.kind) && itemsOf(shown, focus).find((e) => e.id === focus.id);
  const note = draft && draft.problem ? s.errors[draft.problem] + " " + s.previewWaits
    : item && item.hidden ? s.previewHidden
      : item && item.items && !item.items.some((i) => !i.hidden) ? s.previewEmpty : "";

  return (
    <aside className="preview" aria-label={s.previewTitle}>
      <header>
        <h2>{s.previewTitle}</h2>
        <Tag look={unsaved ? "warn" : "good"}>{unsaved ? s.previewDraft : s.previewLive}</Tag>
        <IconButton ref={close} icon="x" label={s.previewClose} onClick={onClose} />
      </header>
      <div className="preview-note"><Message look="warn">{note}</Message></div>
      <iframe ref={frame} title={s.previewTitle} src="/?preview" />
    </aside>
  );
}

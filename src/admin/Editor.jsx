import { useEffect, useRef, useState } from "react";
import { applyChange, check, isList, itemsOf, readEntity, same } from "../content-model.js";
import { Ask, Button, Icon, IconButton, Message } from "./ui.jsx";
import { call, errorText, go, useAdmin } from "./state.js";

function readDraft(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}

function writeDraft(key, draft) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft)); else sessionStorage.removeItem(key);
  } catch { /* the draft is only a safety net */ }
}

// Compares what would be stored, so an opened but empty language box does not count as a change.
const stored = (kind, value) => check(kind, value).value || value;

// The frame around every edit screen: loading, unsaved work, saving, deleting and ordering.
export default function Editor({ kind, id, groupId, blank, title, nameOf, backTo, draftName = "new", canDelete = true, children }) {
  const { s, content, setContent, flash, guard, previewing, togglePreview, setDraft } = useAdmin();
  const key = ["draft", kind, groupId, id || draftName].join(":");
  const [start] = useState(() => {
    const now = readEntity(content, { kind, id, groupId });
    const draft = readDraft(key);
    return { newId: (draft && draft.newId) || crypto.randomUUID().slice(0, 8), before: draft ? draft.before : now, value: draft ? draft.value : now || blank, restored: Boolean(draft), missing: Boolean(id) && !now };
  });
  // A new entry keeps one id, so saving it again after a lost answer cannot add it twice.
  const target = { kind, id: id || start.newId, groupId };
  const [before, setBefore] = useState(start.before);
  const [value, setValue] = useState(start.value);
  const [restored, setRestored] = useState(start.restored);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState("");
  const [clash, setClash] = useState(false);
  const here = useRef(false);
  const saved = useRef(false);

  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const dirty = !same(stored(kind, value), before || stored(kind, blank));
  // A new entry that is already complete can be saved as it is, for example "closed today".
  const canSave = dirty || (!before && Boolean(check(kind, value).value));

  useEffect(() => {
    writeDraft(key, dirty ? { before, value, newId: start.newId } : null);
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [key, dirty, before, value, start.newId]);

  useEffect(() => {
    if (!previewing) return undefined;
    const focus = { kind, id: id || start.newId, groupId };
    const next = applyChange(content, { op: "save", ...focus, id, newId: start.newId, before: readEntity(content, focus), value });
    setDraft({ content: next.content, focus, unsaved: canSave, problem: dirty && next.error });
    // After a save the preview stays on the saved item; otherwise it lets go.
    return () => setDraft(saved.current ? { focus } : null);
  }, [previewing, content, value, dirty, canSave, kind, id, groupId, start.newId, setDraft]);

  const finish = (message, version) => {
    saved.current = true;
    writeDraft(key, null);
    flash(message, version);
    if (here.current) go(backTo);
  };

  async function send(change, message) {
    setBusy(true);
    setError("");
    setClash(false);
    try {
      const result = await guard(() => call("POST", "change", { ...target, ...(!id && { id: undefined, newId: start.newId }), before, ...change }));
      setContent(result.content);
      if (change.op !== "move") finish(message, result.version);
    } catch (e) {
      if (e.body && e.body.content) {
        setContent(e.body.content);
        if (change.op === "delete" && e.message === "gone") {
          finish(s.deleted);
          return;
        }
        const theirs = readEntity(e.body.content, target);
        if (theirs && e.message === "conflict") {
          setBefore(theirs);
          setClash(dirty);
          if (!dirty) {
            setValue(theirs);
            setError(s.errors.changedNow);
            return;
          }
        }
      }
      setError(errorText(s, e));
    } finally {
      setBusy(false);
    }
  }

  function save(e) {
    e.preventDefault();
    const problem = check(kind, value).error;
    if (problem) setError(s.errors[problem]); else send({ op: "save", value }, s.saved);
  }

  function discard() {
    const now = readEntity(content, target);
    setBefore(now);
    setValue(now || blank);
    setRestored(false);
    setClash(false);
    setError("");
  }

  if (start.missing) return <Screen title={title} backTo={backTo}><Message look="warn">{s.errors.gone}</Message></Screen>;

  const list = isList(kind) ? itemsOf(content, target) : [];
  const place = list.findIndex((e) => e.id === id);
  const patch = (part) => setValue((v) => ({ ...v, ...part }));
  return (
    <form className="screen" onSubmit={save} noValidate>
      <header className="bar">
        <IconButton icon="back" label={s.back} onClick={() => (dirty ? setAsking("leave") : go(backTo))} />
        <h1>{title}</h1>
      </header>
      <div className="body">
        {restored && dirty && !clash && <div className="msg warn">{s.draftBack} <button type="button" className="text-btn" onClick={discard}>{s.discard}</button></div>}
        <fieldset className="fields" disabled={busy}>{children({ value, patch, setValue })}</fieldset>
        {id && isList(kind) && (
          <div className="editor-foot">
            {kind !== "special" && kind !== "notice" && (
              <div className="order">
                <span aria-live="polite">{s.order(place + 1, list.length)}</span>
                <IconButton icon="up" label={s.moveUp} disabled={busy || place < 1} onClick={() => send({ op: "move", dir: "up" })} />
                <IconButton icon="down" label={s.moveDown} disabled={busy || place > list.length - 2} onClick={() => send({ op: "move", dir: "down" })} />
              </div>
            )}
            {canDelete && <Button look="danger-line" disabled={busy} onClick={() => setAsking("delete")}>{s.deleteBtn}</Button>}
          </div>
        )}
      </div>
      <footer className="save">
        <Message look="bad">{error}</Message>
        {clash && <Button look="line" onClick={discard}>{s.discard}</Button>}
        <div className="save-row">
          <Button look="line" onClick={togglePreview}>{s.preview}</Button>
          <button className="b amber" type="submit" disabled={busy || !canSave}>{busy ? s.saving : s.save}</button>
        </div>
        <small>{canSave ? s.goesLive : s.noChange}</small>
      </footer>
      {asking === "leave" && <Ask title={s.leaveTitle} yes={s.leave} no={s.stay} danger onYes={() => { writeDraft(key, null); go(backTo); }} onNo={() => setAsking("")} />}
      {asking === "delete" && (
        <Ask title={s.deleteAsk(nameOf(before))} sub={s.deleteSub} yes={s.deleteYes} no={s.cancel} danger
          onYes={() => { setAsking(""); send({ op: "delete" }, s.deleted); }} onNo={() => setAsking("")} />
      )}
    </form>
  );
}

export function Screen({ title, backTo = "", foot, children }) {
  const { s } = useAdmin();
  return (
    <section className="screen">
      <header className="bar">
        <a className="icon-btn" href={"#" + backTo} aria-label={s.back}><Icon name="back" /></a>
        <h1>{title}</h1>
      </header>
      <div className="body">{children}</div>
      {foot && <div className="save">{foot}</div>}
    </section>
  );
}

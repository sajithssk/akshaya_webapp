import { useEffect, useState } from "react";
import { canUndo, same } from "../content-model.js";
import { UI } from "../i18n.js";
import { fmtDate } from "../hours.js";
import { t } from "../lib.js";
import { Screen } from "./Editor.jsx";
import { AccountForm } from "./SignIn.jsx";
import { Ask, Button, Field, Message, Tag } from "./ui.jsx";
import { call, errorText, go, useAdmin } from "./state.js";

const when = (at, lang) => new Intl.DateTimeFormat(lang === "ml" ? "ml-IN" : "en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(at * 1000);

function useList(path) {
  const { s, guard } = useAdmin();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = () => guard(() => call("GET", path)).then(setData, (e) => setError(errorText(s, e)));
  useEffect(() => { load(); }, []);
  return { data, load, error, setError };
}

export function Admins() {
  const { s, lang, guard, flash } = useAdmin();
  const { data, load, error, setError } = useList("admins");
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState(null);
  const [temp, setTemp] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const act = async (path, body, done) => {
    setBusy(true);
    setError("");
    try {
      const result = await guard(() => call("POST", path, body));
      done(result);
      await load();
    } catch (e) {
      setError(errorText(s, e));
    } finally {
      setBusy(false);
    }
  };
  const showTemp = (result) => { setTemp(result); setCopied(false); setAdding(false); setName(""); };
  const copy = () => navigator.clipboard.writeText(temp.temporary).then(() => setCopied(true), () => {});

  return (
    <Screen title={s.admins}>
      {temp && (
        <div className="card strong" role="status">
          <h2>{s.tempFor(temp.username)}</h2>
          <output className="code">{temp.temporary}</output>
          <p>{s.tempHint}</p>
          <div className="pair"><Button look="line" onClick={copy}>{copied ? s.copied : s.copy}</Button><Button onClick={() => setTemp(null)}>{s.done}</Button></div>
        </div>
      )}
      <Message look="bad">{error}</Message>
      {!temp && (adding ? (
        <form className="card" onSubmit={(e) => { e.preventDefault(); act("admins", { username: name }, showTemp); }}>
          <Field label={s.username} hint={s.usernameHint}><input type="text" autoFocus autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="pair"><Button look="line" onClick={() => setAdding(false)}>{s.cancel}</Button><button className="b" type="submit" disabled={busy || !name.trim()}>{s.createAdmin}</button></div>
        </form>
      ) : <Button onClick={() => setAdding(true)}>+ {s.adminAdd}</Button>)}
      {data && data.admins.map((a) => (
        <div className="card" key={a.id}>
          <div><strong>{a.username}</strong> {a.you && <Tag>{s.you}</Tag>} {a.waiting && <Tag look="warn">{s.waiting}</Tag>}</div>
          {a.addedBy && <small>{s.addedBy(a.addedBy, when(a.at, lang))}</small>}
          {a.you ? <a className="b line" href="#account">{s.changeMine}</a> : (
            <div className="pair">
              <Button look="line" disabled={busy} onClick={() => setAsking({ kind: "reset", admin: a })}>{s.reset}</Button>
              <Button look="danger-line" disabled={busy} onClick={() => setAsking({ kind: "remove", admin: a })}>{s.remove}</Button>
            </div>
          )}
        </div>
      ))}
      <p className="hint">{s.adminsNote}</p>
      {asking && asking.kind === "reset" && (
        <Ask title={s.resetAsk(asking.admin.username)} sub={s.resetSub} yes={s.reset} no={s.cancel} onNo={() => setAsking(null)}
          onYes={() => { setAsking(null); act("admins/reset", { id: asking.admin.id }, showTemp); }} />
      )}
      {asking && asking.kind === "remove" && (
        <Ask danger title={s.removeAsk(asking.admin.username)} sub={s.removeSub} yes={s.removeYes} no={s.cancel} onNo={() => setAsking(null)}
          onYes={() => { setAsking(null); act("admins/remove", { id: asking.admin.id }, () => flash(s.deleted)); }} />
      )}
    </Screen>
  );
}

export function MyAccount() {
  const { s, flash, user, setMe } = useAdmin();
  const done = (who) => {
    flash(who.user === user ? s.passwordChanged : s.usernameChanged(who.user));
    setMe(who);
    go("");
  };
  return <Screen title={s.account}><AccountForm key={user} onDone={done} /></Screen>;
}

function shown(key, v, s, lang) {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return s.nothing;
  if (key === "docs") return v.map((d) => t(d, lang)).join(", ");
  if (key === "days") return v.map((d) => UI[lang].dayNames[d]).join(", ");
  if (key === "hidden") return v ? s.no : s.yes;
  if (key === "type") return v === "hours" ? s.otherHours : s.allDay;
  if (key === "date" || key === "until") return fmtDate(v, lang, { day: "numeric", month: "short", year: "numeric" });
  if (Array.isArray(v)) return v.join(", ");
  return typeof v === "object" ? t(v, lang) : String(v);
}

function Change({ change, onUndo, busy }) {
  const { s, lang } = useAdmin();
  const { kind, before, after, op } = change;
  const labels = { name: s.name, title: s.name, text: s.kinds.notice, docs: s.bring, fee: s.fee, validity: s.validity, time: s.time, hidden: s.onSite, until: s.noticeUntil, date: s.date, type: s.kinds.special, open: s.opens, close: s.closes, reason: s.reason, days: s.week, address: s.address, phones: s.phones, whatsapp: s.whatsapp, email: s.email, lat: s.mapLocation, lng: s.mapLocation };
  const it = after || before;
  const name = t(it.name || it.title || it.text || it.reason, lang) || (it.date ? shown("date", it.date, s, lang) : "");
  const edited = op === "save" && before;
  const rows = edited ? Object.keys(after).filter((k) => !same(before[k], after[k])).map((k) => {
    // When only the other language changed, show that one.
    const inLang = [lang, lang === "en" ? "ml" : "en"].map((l) => [shown(k, before[k], s, l), shown(k, after[k], s, l)]);
    const [from, to] = inLang.find(([a, b]) => a !== b) || inLang[0];
    return { k, from, to };
  }) : [];
  return (
    <div className="card">
      <div><small>{s.kinds[kind]}</small> {change.undoOf && <Tag>{s.wasUndo}</Tag>} {!edited && <Tag look={op === "delete" ? "bad" : "good"}>{op === "delete" ? s.removed : op === "move" ? s.moved : s.added}</Tag>}</div>
      {name && <strong>{name}</strong>}
      {rows.map(({ k, from, to }) => <p className="diff" key={k}><span>{labels[k]}:</span> <del>{from}</del> → <ins>{to}</ins></p>)}
      <small>{change.admin}, {when(change.at, lang)}</small>
      {canUndo(change) && <Button look="line" icon="undo" disabled={busy} onClick={onUndo}>{s.undo}</Button>}
    </div>
  );
}

export function History() {
  const { s, guard, setContent, flash } = useAdmin();
  const { data, load, error, setError } = useList("history");
  const [busy, setBusy] = useState(false);
  const undo = async (version) => {
    setBusy(true);
    setError("");
    try {
      const result = await guard(() => call("POST", "undo", { version }));
      setContent(result.content);
      flash(s.undone);
      await load();
    } catch (e) {
      setError(errorText(s, e));
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title={s.history}>
      <p className="hint">{s.historyNote}</p>
      <Message look="bad">{error}</Message>
      {data && data.changes.map((c) => <Change key={c.version} change={c} busy={busy} onUndo={() => undo(c.version)} />)}
      {data && !data.changes.length && <p className="none">{s.empty}</p>}
    </Screen>
  );
}

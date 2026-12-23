import { useState } from "react";
import { Button, Field, IconButton, Message, PasswordField } from "./ui.jsx";
import { call, errorText, useAdmin } from "./state.js";

function Card({ title, sub, onBack, children }) {
  const { s, toggleLang } = useAdmin();
  return (
    <main className="gate">
      <header className="gate-top">
        <div className="gate-bar">
          {onBack ? <IconButton icon="back" label={s.back} onClick={onBack} /> : <span />}
          <button type="button" className="lang-btn" onClick={toggleLang}>{s.langBtn}</button>
        </div>
        <img src="/logo.png" alt="" width="72" height="50" />
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </header>
      <div className="gate-body">{children}</div>
    </main>
  );
}

function useSend(path, onDone, { run = (step) => step(), onExpired } = {}) {
  const { s } = useAdmin();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (body) => {
    setBusy(true);
    setError("");
    try {
      onDone(await run(() => call("POST", path, body)));
    } catch (e) {
      if (e.message === "signedOut" && onExpired) {
        onExpired();
        return;
      }
      setError(e.message === "offline" ? s.errors.server : errorText(s, e));
      setBusy(false);
    }
  };
  return { send, busy, setError, error: <Message look="bad">{error}</Message> };
}

const nameBox = { type: "text", autoComplete: "username", autoCapitalize: "none", spellCheck: false, maxLength: 30, required: true };

function CodeForm({ first, onIn }) {
  const { s } = useAdmin();
  const [f, setF] = useState({ code: "", username: "", password: "" });
  const { send, busy, error } = useSend("setup", onIn);
  const set = (key) => (e) => setF({ ...f, [key]: e.target.value });
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); send(f); }}>
      <Field label={s.setupCode} hint={s.setupHint}><input type="password" autoComplete="off" value={f.code} required onChange={set("code")} /></Field>
      <Field label={s.username} hint={first ? s.usernameHint : ""}><input {...nameBox} value={f.username} onChange={set("username")} /></Field>
      <PasswordField label={first ? s.password : s.newPassword} hint={s.min6} autoComplete="new-password" value={f.password} onChange={(password) => setF({ ...f, password })} />
      {error}
      <button className="b" type="submit" disabled={busy}>{first ? s.createAdmin : s.setPassword}</button>
    </form>
  );
}

export function SignIn({ setup, again, onIn }) {
  const { s } = useAdmin();
  const [forgot, setForgot] = useState(false);
  const [f, setF] = useState({ username: "", password: "" });
  const { send, busy, error } = useSend("login", onIn);

  if (setup) return <Card title={s.firstTitle}><CodeForm first onIn={onIn} /></Card>;
  if (forgot) {
    return (
      <Card title={s.forgot} onBack={() => setForgot(false)}>
        <div className="card"><h2>{s.forgotAsk}</h2><p>{s.forgotAskSub}</p></div>
        <div className="card"><h2>{s.forgotNobody}</h2><p>{s.forgotNobodySub}</p><CodeForm onIn={onIn} /></div>
      </Card>
    );
  }
  return (
    <Card title={again ? s.signedOutTitle : s.loginTitle} sub={again ? s.signedOutSub : ""}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); send(f); }}>
        <Field label={s.username}><input {...nameBox} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <PasswordField label={s.password} autoComplete="current-password" value={f.password} onChange={(password) => setF({ ...f, password })} />
        {error}
        <button className="b" type="submit" disabled={busy}>{s.signIn}</button>
        <button className="text-btn" type="button" onClick={() => setForgot(true)}>{s.forgot}</button>
      </form>
    </Card>
  );
}

// One panel for the admin's own username and password; either can be changed alone.
export function AccountForm({ onDone }) {
  const { s, guard, user } = useAdmin();
  const [f, setF] = useState({ username: user, next: "", again: "", current: "" });
  const { send, busy, error, setError } = useSend("account", onDone, { run: guard });
  const set = (key) => (v) => setF({ ...f, [key]: v });
  const renamed = f.username.trim().toLowerCase() !== user;
  const submit = (e) => {
    e.preventDefault();
    if (f.next && f.next !== f.again) setError(s.errors.notSame);
    else send({ current: f.current, ...(renamed && { username: f.username }), ...(f.next && { next: f.next }) });
  };
  return (
    <form className="stack" onSubmit={submit}>
      <div className="card">
        <Field label={s.username} hint={s.usernameHint}><input {...nameBox} value={f.username} onChange={(e) => set("username")(e.target.value)} /></Field>
        <PasswordField label={s.newPassword} hint={s.keepPassword} autoComplete="new-password" required={false} value={f.next} onChange={set("next")} />
        <PasswordField label={s.again} autoComplete="new-password" required={Boolean(f.next)} value={f.again} onChange={set("again")} />
      </div>
      <PasswordField label={s.currentPassword} hint={s.currentHint} autoComplete="current-password" value={f.current} onChange={set("current")} />
      {error}
      <button className="b amber" type="submit" disabled={busy || !(renamed || f.next)}>{busy ? s.saving : s.save}</button>
    </form>
  );
}

export function OwnPassword({ onDone, onExpired, onSignOut }) {
  const { s } = useAdmin();
  const [f, setF] = useState({ next: "", again: "" });
  const { send, busy, error, setError } = useSend("account", onDone, { onExpired });
  const submit = (e) => {
    e.preventDefault();
    if (f.next !== f.again) setError(s.errors.notSame); else send({ next: f.next });
  };
  return (
    <Card title={s.ownTitle} sub={s.ownSub}>
      <form className="stack" onSubmit={submit}>
        <PasswordField label={s.newPassword} hint={s.min6} autoComplete="new-password" value={f.next} onChange={(next) => setF({ ...f, next })} />
        <PasswordField label={s.again} autoComplete="new-password" value={f.again} onChange={(again) => setF({ ...f, again })} />
        {error}
        <button className="b" type="submit" disabled={busy}>{s.savePassword}</button>
      </form>
      <Button look="line" icon="out" onClick={onSignOut}>{s.signOut}</Button>
    </Card>
  );
}

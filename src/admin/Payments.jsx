import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fmtDate, istNow } from "../hours.js";
import { dayList, missingDays, monthTotals, rupees, toCsv, toPaise } from "../payments.js";
import { Screen } from "./Editor.jsx";
import { Ask, Button, Field, Icon, Message, Row } from "./ui.jsx";
import { call, errorText, useAdmin } from "./state.js";

const DAY = { weekday: "short", day: "numeric", month: "short" };
const RECENT = 10;

// Kept between the payments pages, so opening a day does not start from an empty page.
let stored = null;
let version = 0;
const listeners = new Set();
export function setPayments(data) {
  stored = data;
  version += 1;
  listeners.forEach((f) => f());
}
const watch = (f) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

// An answer that was already on its way when something was saved is out of date.
async function loadPayments() {
  const asked = version;
  const data = await call("GET", "payments");
  if (asked === version) setPayments(data);
}

function usePayments() {
  const { s, guard, content } = useAdmin();
  const data = useSyncExternalStore(watch, () => stored);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    guard(loadPayments).catch((e) => setError(e.message === "offline" ? s.payOffline : errorText(s, e)));
  };
  useEffect(() => {
    const opened = () => { if (!document.hidden) load(); };
    load();
    document.addEventListener("visibilitychange", opened);
    return () => document.removeEventListener("visibilitychange", opened);
  }, []);
  const missing = data ? missingDays(data, content.centre, content.specialDays) : [];
  return { data, missing, days: data ? dayList(data, missing) : [], error, load };
}

function Frame({ title, backTo, page, foot, children }) {
  const { s } = useAdmin();
  return (
    <Screen title={title} backTo={backTo} foot={page.data && foot}>
      {page.error && <><Message look="bad">{page.error}</Message><Button look="line" onClick={page.load}>{s.tryAgain}</Button></>}
      {!page.data && !page.error && <p className="loading">{s.loading}</p>}
      {page.data && children}
    </Screen>
  );
}

const reportText = (s, lang, { script }, d) => (script.stalled ? s.payStalled(fmtDate(istNow(new Date(script.seen * 1000)).date, lang, DAY)) : (d.onlineCount ? s.payPart : s.payMissing)(fmtDate(d.day, lang, DAY)));

function DayRow({ day }) {
  const { s, lang } = useAdmin();
  const title = fmtDate(day.day, lang, DAY);
  const sub = [s.payCashN(rupees(day.cash), day.cashCount), (day.onlineCount > 0 || day.state === "known") && s.payOnlineN(rupees(day.online), day.onlineCount), s.payState[day.state]].filter(Boolean).join(", ");
  if (!day.closed) return <Row title={title} sub={sub} href={"#payday/" + day.day} />;
  return <div className="row"><span className="row-main"><strong>{title}</strong><small>{sub}</small></span></div>;
}

const monthName = (month, lang) => fmtDate(month + "-01", lang, { month: "long", year: "numeric" });

export function Payments() {
  const { s, lang } = useAdmin();
  const page = usePayments();
  const [adding, setAdding] = useState(false);
  const { data, days, missing } = page;
  const months = monthTotals(days);
  const now = data && months.find((m) => m.month === data.today.slice(0, 7));
  const today = data && days.find((d) => d.day === data.today);
  const latest = days.find((d) => d.state === "known" && !d.closed) || days.find((d) => d.onlineCount);
  const row = missing.filter((m) => m.recent);
  const problem = days.slice(0, RECENT).find((d) => !d.closed && d.report && d.report.problem);
  const show = (day) => fmtDate(day, lang, DAY);
  return (
    <Frame title={s.payments} page={page} foot={<Button look="amber" onClick={() => setAdding(true)}>+ {s.payAdd}</Button>}>
      {data && (
        <>
          <section className="pay-month">
            <h2>{s.paySoFar(fmtDate(data.today, lang, { month: "long" }))}</h2>
            <p className="pay-big">{rupees(now.cash + now.online)}</p>
            <p className="pay-split"><span>{s.payCash} {rupees(now.cash)}</span><span>{s.payOnline} {rupees(now.online)}</span></p>
            {latest && <p>{s.payUpTo(show(latest.day))}</p>}
          </section>
          <div className="pair">
            <div className="card"><small>{s.payCashToday}</small><p className="pay-big">{rupees(today.cash)}</p><small>{s.payEntries(today.cashCount)}</small></div>
            <div className="card">
              <small>{latest ? s.payOnlineOn(show(latest.day)) : s.payOnline}</small>
              <p className="pay-big">{latest ? rupees(latest.online) : s.payNotYet}</p>
              <small>{latest && s.payPayments(latest.onlineCount)}</small>
            </div>
          </div>
          {data.script && data.script.stalled ? <Message look="warn">{reportText(s, lang, data, today)}</Message>
            : row.length > 1 ? <Message look="warn">{s.payStopped(show(row.at(-1).day))}</Message>
            : row.length === 1 && <Message>{reportText(s, lang, data, days.find((d) => d.day === row[0].day))}</Message>}
          {problem && <Message look="warn">{(problem.report.problem === "changed" ? s.payChanged : s.payUnread)(show(problem.day))}</Message>}
          <p className="hint">{latest ? s.payTomorrow : s.payFirst}</p>
          <h2 className="sec">{s.payDays}</h2>
          <div className="stack">{days.slice(0, RECENT).map((d) => <DayRow key={d.day} day={d} />)}</div>
          <h2 className="sec">{s.payMonths}</h2>
          <div className="stack">{months.map((m) => <Row key={m.month} title={monthName(m.month, lang)} sub={rupees(m.cash + m.online)} href={"#paymonth/" + m.month} />)}</div>
          {adding && <CashBox onClose={() => setAdding(false)} />}
        </>
      )}
    </Frame>
  );
}

export function PayMonth({ month }) {
  const { s, lang } = useAdmin();
  const page = usePayments();
  const m = monthTotals(page.days).find((x) => x.month === month);
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(page.data, m)], { type: "text/csv" }));
    a.download = `payments-${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  return (
    <Frame title={/^\d{4}-\d{2}$/.test(month) ? monthName(month, lang) : s.payments} backTo="payments" page={page}>
      {!m ? <p className="none">{s.empty}</p> : (
        <>
          <section className="pay-month">
            <p className="pay-big">{rupees(m.cash + m.online)}</p>
            <p className="pay-split"><span>{s.payCash} {rupees(m.cash)}</span><span>{s.payOnline} {rupees(m.online)}</span></p>
          </section>
          <Button look="line" onClick={download}>{s.payDownload}</Button>
          <div className="stack">{m.days.filter((d) => !d.closed).map((d) => <DayRow key={d.day} day={d} />)}</div>
          {m.days.some((d) => d.closed) && <p className="hint">{s.payClosed}</p>}
          <div className="stack">{m.days.filter((d) => d.closed).map((d) => <DayRow key={d.day} day={d} />)}</div>
        </>
      )}
    </Frame>
  );
}

export function PayDay({ day }) {
  const { s, lang, guard, again } = useAdmin();
  const page = usePayments();
  const [box, setBox] = useState(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const { data, days } = page;
  const d = days.find((x) => x.day === day);
  const open = data && day >= data.first && day <= data.today;
  const entries = data ? data.cash.filter((c) => c.day === day) : [];
  const online = data ? data.online.filter((o) => o.day === day) : [];
  const report = d && d.report;

  const removeOnline = async () => {
    setAsking(false);
    setError("");
    try {
      setPayments(await guard(() => call("POST", "online/remove", { day })));
    } catch (e) {
      setError(errorText(s, e));
    }
  };

  return (
    <Frame title={/^\d{4}-\d{2}-\d{2}$/.test(day) ? fmtDate(day, lang, DAY) : s.payments} backTo="payments" page={page}>
      {!open ? <p className="hint">{s.payClosed}</p> : (
        <>
          <Message look="bad">{error}</Message>
          <section className="card">
            <div className="group-head"><h2>{s.payCash}</h2><strong>{rupees(d ? d.cash : 0)}</strong></div>
            {entries.map((c) => (
              <button type="button" className="pay-entry" key={c.id} onClick={() => setBox(c)}>
                <span className="row-main"><strong>{rupees(c.paise)}</strong><small>{[c.note, s.payBy(c.addedBy)].filter(Boolean).join(", ")}</small></span>
                <span className="pay-edit">{s.payChange}</span>
              </button>
            ))}
            {!entries.length && <p className="none">{s.payNoCash}</p>}
          </section>
          <Button look="line" onClick={() => setBox({})}>+ {s.payAdd}</Button>
          <section className="card">
            <div className="group-head"><h2>{s.payOnline}</h2>{d && (d.onlineCount > 0 || d.state === "known") && <strong>{rupees(d.online)}</strong>}</div>
            {report && report.problem && <Message look="warn">{(report.problem === "changed" ? s.payChanged : s.payUnread)(fmtDate(day, lang, DAY))}</Message>}
            {report && report.removedBy && <p className="none">{s.payRemoved(report.removedBy)}</p>}
            {(!d || ["none", "later", "missing"].includes(d.state)) && <p className="none">{!d || d.state === "none" ? s.payState.missing : d.state === "later" ? s.payLater : reportText(s, lang, data, d)}</p>}
            {online.length > 0 && (
              <>
                <small>{s.payFrom(online.length)}</small>
                <ul className="pay-list">{online.map((o, i) => <li key={i}>{rupees(o.paise)}</li>)}</ul>
              </>
            )}
            {report && !report.removedBy && <button type="button" className="text-btn" onClick={() => setAsking(true)}>{s.payRemove}</button>}
          </section>
          {box && <CashBox entry={box.id ? box : null} day={day} onClose={() => setBox(null)} />}
          {asking && !again && <Ask danger title={s.payRemoveAsk(fmtDate(day, lang, DAY))} sub={s.payRemoveSub} yes={s.removeYes} no={s.cancel} onYes={removeOnline} onNo={() => setAsking(false)} />}
        </>
      )}
    </Frame>
  );
}

const pick = ({ day, paise, note }) => ({ day, paise, note });

// Without a day the server takes today. Adding keeps the box open and empty for the next customer. Changing an entry closes it.
function CashBox({ entry, day, onClose }) {
  const { s, lang, guard, flash, again } = useAdmin();
  const data = useSyncExternalStore(watch, () => stored);
  const ref = useRef(null);
  const amountRef = useRef(null);
  const newId = useRef(crypto.randomUUID());
  const [amount, setAmount] = useState(entry ? String(entry.paise / 100) : "");
  const [note, setNote] = useState(entry ? entry.note : "");
  const [date, setDate] = useState(entry ? entry.day : day);
  const [noting, setNoting] = useState(Boolean(entry && entry.note));
  const [dating, setDating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  // Closed while sign-in is on top, because an open dialog blocks everything behind it.
  useEffect(() => {
    if (again) return ref.current.close();
    ref.current.showModal();
    amountRef.current.focus();
  }, [again]);

  const run = async (path, body, done) => {
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const result = await guard(() => call("POST", path, body));
      setPayments(result);
      done(result);
    } catch (e) {
      const twice = !entry && ["changedNow", "gone"].includes(e.message);
      if (twice) newId.current = crypto.randomUUID();
      setError(twice ? s.payTwice : errorText(s, e));
      if (["changedNow", "gone"].includes(e.message)) loadPayments().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const save = (e) => {
    e.preventDefault();
    if (busy) return;
    const paise = toPaise(amount);
    if (!paise) {
      setSaved("");
      setError(s.errors.badAmount);
      amountRef.current.focus();
      return;
    }
    const value = { day: date, paise, note: note.trim() };
    if (entry) {
      run("cash/edit", { id: entry.id, before: pick(entry), value }, () => { flash(s.paySaved(rupees(paise))); onClose(); });
      return;
    }
    run("cash/add", { id: newId.current, value }, (result) => {
      newId.current = crypto.randomUUID();
      const on = date || result.today;
      const list = result.cash.filter((c) => c.day === on);
      setSaved(`${s.paySaved(rupees(paise))} ${fmtDate(on, lang, DAY)}: ${s.payCashN(rupees(list.reduce((a, c) => a + c.paise, 0)), list.length)}`);
      setAmount("");
      setNote("");
      setNoting(false);
      setDating(false);
      setDate(day);
      amountRef.current.focus();
    });
  };

  const remove = () => run("cash/remove", { id: entry.id, before: pick(entry) }, () => {
    flash(s.payDeleted(rupees(entry.paise)), null, async () => setPayments(await guard(() => call("POST", "cash/restore", { id: entry.id, before: pick(entry) }))));
    onClose();
  });

  return (
    <dialog ref={ref} className="ask pay-box" aria-label={entry ? s.payEdit : s.payAdd} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form className="stack" noValidate onSubmit={save}>
        <div className="group-head"><h2>{entry ? s.payEdit : s.payAdd}</h2><button type="button" className="icon-btn" aria-label={s.payClose} onClick={onClose}><Icon name="x" /></button></div>
        <Field label={s.payAmount}><input ref={amountRef} className="pay-amount" type="text" inputMode="decimal" autoComplete="off" maxLength={12} placeholder="₹" value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); }} /></Field>
        {noting && <Field label={s.payNote}><input type="text" autoFocus maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
        {dating && <Field label={s.payDate}><input type="date" autoFocus min={data.first} max={data.today} value={date || data.today} onChange={(e) => setDate(e.target.value || day)} /></Field>}
        {(!noting || !dating) && (
          <div className="group-head">
            {!noting && <button type="button" className="text-btn" onClick={() => setNoting(true)}>+ {s.payNote}</button>}
            {!dating && <button type="button" className="text-btn" onClick={() => setDating(true)}>{s.payDate}: {!date || date === data.today ? s.payToday : fmtDate(date, lang, DAY)}</button>}
          </div>
        )}
        <Message look="bad">{error}</Message>
        <div role="status">{saved && <p className="msg good">{saved}</p>}</div>
        <button className="b" type="submit" disabled={busy}>{busy ? s.saving : s.paySave}</button>
        {entry ? <Button look="danger-line" disabled={busy} onClick={remove}>{s.deleteBtn}</Button> : <Button look="line" onClick={onClose}>{s.payClose}</Button>}
      </form>
    </dialog>
  );
}

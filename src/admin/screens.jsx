import { useState } from "react";
import { UI } from "../i18n.js";
import { isShowing, LIMITS, realDate } from "../content-model.js";
import { addDays, dayPlan, fmtDate, fmtTime, getStatus, hoursSentence, istNow, toMins } from "../hours.js";
import { t } from "../lib.js";
import Editor, { Screen } from "./Editor.jsx";
import { Button, Choice, Field, IconButton, Message, Row, Switch, Tag, TwoLang } from "./ui.jsx";
import { call, errorText, isIncomplete, nextYearMissing, useAdmin } from "./state.js";

const DAY = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
const LAST_DATE = "2099-12-31";
const span = (s, lang, d) => (d.type === "hours" && d.open && d.close ? s.isShort(fmtTime(toMins(d.open), lang), fmtTime(toMins(d.close), lang)) : s.isClosed);

export function Home({ onSignOut }) {
  const { s, lang, content, user } = useAdmin();
  const u = UI[lang];
  const now = istNow();
  const st = getStatus(now, content.centre.schedule, content.specialDays);
  const title = st.state === "open" ? u.stOpen : st.state === "soon" ? u.stSoon : st.closedToday ? u.stClosedToday : u.stClosed;
  const next = content.specialDays.find((d) => d.type === "closed" && d.date > now.date);
  const items = content.services.flatMap((g) => g.items);
  const showing = content.notices.filter((n) => isShowing(n, now.date)).length;
  const today = content.specialDays.find((d) => d.date === now.date);
  return (
    <section className="screen">
      <div className="body">
        <div className="card">
          <small>{s.seenNow}</small>
          <div><Tag look={st.state === "closed" ? "bad" : "good"}>{title}</Tag> {t(st.reason, lang)}</div>
          <a className="b line" href={"#day/" + (today ? today.id : "today")}>{today ? s.changeToday : s.closeToday}</a>
        </div>
        {nextYearMissing(content.specialDays, now.date) && <Message look="warn">{s.noNextYear(Number(now.date.slice(0, 4)) + 1)}</Message>}
        <nav className="stack" aria-label={s.home}>
          <Row icon="rupee" title={s.payments} sub={s.paymentsSub} href="#payments" />
          <Row icon="list" title={s.services} sub={s.servicesSub(items.filter(isIncomplete).length)} href="#services" />
          <Row icon="bag" title={s.products} sub={s.productsSub(content.products.filter((p) => !p.hidden).length)} href="#products" />
          <Row icon="bell" title={s.notices} sub={showing ? s.noticesN(showing) : s.noticesNone} href="#notices" />
          <Row icon="clock" title={s.hours} sub={next && s.nextClosed(fmtDate(next.date, lang, DAY))} href="#hours" />
          <Row icon="pin" title={s.contact} sub={s.contactSub} href="#contact" />
        </nav>
        <h2 className="sec">{s.more}</h2>
        <nav className="stack" aria-label={s.more}>
          <Row icon="undo" title={s.history} sub={s.historySub} href="#history" />
          <Row icon="users" title={s.admins} sub={s.adminsSub} href="#admins" />
          <Row icon="user" title={s.account} sub={s.accountSub(user)} href="#account" />
        </nav>
        <a className="b line phone-only" href="/" target="_blank" rel="noopener">{s.viewSite}</a>
        <Button look="line phone-only" icon="out" onClick={onSignOut}>{s.signOut}</Button>
      </div>
    </section>
  );
}

export function Notices() {
  const { s, lang, content } = useAdmin();
  const today = istNow().date;
  const live = (n) => isShowing(n, today);
  const row = (n) => <Row key={n.id} title={t(n.text, lang)} sub={n.until ? s.untilDay(fmtDate(n.until, lang, DAY)) : s.untilRemoved} href={"#notice/" + n.id} />;
  const ended = content.notices.filter((n) => !live(n));
  return (
    <Screen title={s.notices}>
      <a className="b" href="#notice/new">+ {s.noticeAdd}</a>
      <h2 className="sec">{s.showingNow}</h2>
      <div className="stack">{content.notices.filter(live).map(row)}</div>
      {!content.notices.some(live) && <p className="none">{s.noticesNone}</p>}
      {ended.length > 0 && <><h2 className="sec">{s.ended}</h2><div className="stack">{ended.map(row)}</div></>}
    </Screen>
  );
}

export function NoticeEdit({ id }) {
  const { s, lang } = useAdmin();
  const week = addDays(istNow().date, 6);
  return (
    <Editor kind="notice" id={id} blank={{ text: null, until: week }} title={id ? s.kinds.notice : s.noticeAdd} backTo="notices" nameOf={(v) => t(v.text, lang)}>
      {({ value, patch }) => (
        <>
          <TwoLang label={s.noticeText} long autoFocus={!id} value={value.text} onChange={(text) => patch({ text })} />
          <Switch label={s.noticeKeep} on={!value.until} onChange={(keep) => patch({ until: keep ? null : week })} />
          {value.until && <Field label={s.noticeUntil}><input type="date" max={LAST_DATE} value={value.until} onChange={(e) => patch({ until: e.target.value || week })} /></Field>}
        </>
      )}
    </Editor>
  );
}

export function Hours() {
  const { s, lang, content } = useAdmin();
  const [past, setPast] = useState(false);
  const today = istNow().date;
  const days = content.specialDays.filter((d) => past || d.date >= today);
  return (
    <Screen title={s.hours}>
      <Row icon="clock" title={s.week} sub={hoursSentence(content.centre.schedule, lang, UI[lang].dayNames)} href="#week" />
      <h2 className="sec">{s.specialTitle}</h2>
      {nextYearMissing(content.specialDays, today) && <Message look="warn">{s.noNextYear(Number(today.slice(0, 4)) + 1)}</Message>}
      <a className="b line" href="#day/new">+ {s.specialAdd}</a>
      <div className="stack">
        {days.map((d) => <Row key={d.id} title={t(d.reason, lang) || span(s, lang, d)} sub={fmtDate(d.date, lang, DAY) + ", " + span(s, lang, d)} href={"#day/" + d.id} />)}
      </div>
      {!past && days.length < content.specialDays.length && <button type="button" className="text-btn" onClick={() => setPast(true)}>{s.showPast}</button>}
    </Screen>
  );
}

export function WeekEdit() {
  const { s, lang } = useAdmin();
  const u = UI[lang];
  return (
    <Editor kind="hours" blank={null} title={s.week} backTo="hours">
      {({ value, patch }) => (
        <>
          <div className="days" role="group" aria-label={s.week}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = value.days.includes(d);
              return <button key={d} type="button" aria-pressed={on} aria-label={u.dayNames[d]} onClick={() => patch({ days: on ? value.days.filter((x) => x !== d) : [...value.days, d].sort() })}>{u.dayLetters[d]}</button>;
            })}
          </div>
          <p className="hint">{s.weekHint}</p>
          <Times value={value} patch={patch} />
          {value.days.length > 0 && value.open && value.close && <div className="card"><small>{s.visitorsSee}</small><span>{hoursSentence(value, lang, u.dayNames)}</span></div>}
        </>
      )}
    </Editor>
  );
}

function Times({ value, patch }) {
  const { s } = useAdmin();
  return (
    <div className="pair">
      <Field label={s.opens}><input type="time" value={value.open || ""} onChange={(e) => patch({ open: e.target.value })} /></Field>
      <Field label={s.closes}><input type="time" value={value.close || ""} onChange={(e) => patch({ close: e.target.value })} /></Field>
    </div>
  );
}

export function DayEdit({ id, today }) {
  const { s, lang, content } = useAdmin();
  const { schedule } = content.centre;
  const blank = { date: today ? istNow().date : "", type: "closed", open: null, close: null, reason: null };
  return (
    <Editor kind="special" id={id} blank={blank} title={s.special} draftName={today ? "today" : "new"} backTo={today ? "" : "hours"} nameOf={(v) => t(v.reason, lang) || fmtDate(v.date, lang, DAY)}>
      {({ value, patch }) => (
        <>
          <Field label={s.date}><input type="date" max={LAST_DATE} value={value.date} onChange={(e) => patch({ date: e.target.value })} /></Field>
          <Choice label={s.special} value={value.type} options={[["closed", s.allDay], ["hours", s.otherHours]]}
            onChange={(type) => patch(type === "hours" ? { type, open: value.open || schedule.open, close: value.close || schedule.close } : { type })} />
          {value.type === "hours" && <Times value={value} patch={patch} />}
          <TwoLang label={s.reason} max={LIMITS.name} value={value.reason} onChange={(reason) => patch({ reason })} />
          {realDate(value.date) && <DayPreview value={value} />}
        </>
      )}
    </Editor>
  );
}

function DayPreview({ value }) {
  const { s, lang, content } = useAdmin();
  const plan = dayPlan(value.date, content.centre.schedule, value.type === "hours" && !(value.open && value.close) ? [] : [value]);
  return (
    <div className="card">
      <small>{s.visitorsSee}: {fmtDate(value.date, lang, DAY)}</small>
      <div><Tag look={plan.isOpen ? "good" : "bad"}>{plan.isOpen ? s.isShort(fmtTime(plan.open, lang), fmtTime(plan.close, lang)) : s.isClosed}</Tag> {t(value.reason, lang)}</div>
    </div>
  );
}

export function Services({ groupId, id }) {
  const { s, lang, content } = useAdmin();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const hit = (p) => ((p.en || "") + " " + (p.ml || "")).toLowerCase().includes(q);
  const groups = content.services
    .map((g) => ({ ...g, items: g.items.filter((i) => hit(g.title) || hit(i.name)) }))
    .filter((g) => !q || g.items.length);
  return (
    <Screen title={s.services}>
      <Field label={s.search}><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></Field>
      {groups.map((g) => (
        <div className="stack" key={g.id}>
          <div className="group-head">
            <h2 className="sec">{t(g.title, lang)} {g.hidden && <Tag>{s.hidden}</Tag>}</h2>
            <a className="text-btn" href={"#group/" + g.id}>{s.groupEdit}</a>
          </div>
          {g.items.map((i) => (
            <Row key={i.id} title={t(i.name, lang)} href={`#service/${g.id}/${i.id}`} active={g.id === groupId && i.id === id}
              tags={<>{i.hidden && <Tag>{s.hidden}</Tag>}{isIncomplete(i) && <Tag look="warn">{s.missing}</Tag>}</>} />
          ))}
          {!g.items.length && <p className="none">{s.noServices}</p>}
          {!q && <a className="b line" href={`#service/${g.id}/new`}>+ {s.serviceAdd}</a>}
        </div>
      ))}
      {q && !groups.length && <p className="none">{s.nothingFound}</p>}
      {!q && <a className="b line" href="#group/new">+ {s.groupAdd}</a>}
    </Screen>
  );
}

const Shown = ({ value, patch }) => {
  const { s } = useAdmin();
  return <Switch label={s.onSite} sub={value.hidden ? s.onSiteOff : ""} on={!value.hidden} onChange={(on) => patch({ hidden: !on })} />;
};

function Documents({ docs, onChange }) {
  const { s, lang, content } = useAdmin();
  const [picking, setPicking] = useState(false);
  const has = new Set(docs.map((d) => JSON.stringify(d)));
  const known = [...new Map(content.services.flatMap((g) => g.items).flatMap((i) => i.docs).filter((d) => t(d, lang).length < 45).map((d) => [JSON.stringify(d), d])).entries()].filter(([k]) => !has.has(k));
  const swap = (a, b) => onChange(docs.map((d, i) => (i === a ? docs[b] : i === b ? docs[a] : d)));
  const add = (doc) => { onChange([...docs, doc]); setPicking(false); };
  return (
    <div className="stack">
      <h2 className="sec">{s.bring}</h2>
      {docs.map((d, i) => (
        <div className="card doc" key={i}>
          <div className="doc-head">
            <strong>{s.doc} {i + 1}</strong>
            <IconButton icon="up" label={s.moveUp} disabled={i === 0} onClick={() => swap(i, i - 1)} />
            <IconButton icon="down" label={s.moveDown} disabled={i === docs.length - 1} onClick={() => swap(i, i + 1)} />
            <IconButton icon="x" label={`${s.remove}: ${t(d, lang) || i + 1}`} onClick={() => onChange(docs.filter((_, n) => n !== i))} />
          </div>
          <TwoLang label={s.doc} value={d} onChange={(v) => onChange(docs.map((x, n) => (n === i ? v : x)))} />
        </div>
      ))}
      {picking ? (
        <div className="card">
          <small>{s.docPick}</small>
          <div className="chips">{known.map(([k, d]) => <button type="button" className="chip" key={k} onClick={() => add(d)}>{t(d, lang)}</button>)}</div>
          <Button look="line" onClick={() => add({})}>{s.docType}</Button>
        </div>
      ) : <Button look="line" onClick={() => setPicking(true)}>+ {s.docAdd}</Button>}
    </div>
  );
}

export function ServiceEdit({ id, groupId }) {
  const { s, lang } = useAdmin();
  const blank = { name: null, docs: [], fee: null, validity: null, time: null, hidden: false };
  return (
    <Editor kind="service" id={id} groupId={groupId} blank={blank} title={id ? s.service : s.serviceAdd} backTo="services" nameOf={(v) => t(v.name, lang)}>
      {({ value, patch }) => (
        <>
          <TwoLang label={s.name} max={LIMITS.name} autoFocus={!id} value={value.name} onChange={(name) => patch({ name })} />
          <Documents docs={value.docs} onChange={(docs) => patch({ docs })} />
          <TwoLang label={s.fee} value={value.fee} long onChange={(fee) => patch({ fee })} />
          <TwoLang label={s.time} value={value.time} onChange={(time) => patch({ time })} />
          <TwoLang label={s.validity} value={value.validity} onChange={(validity) => patch({ validity })} />
          <p className="hint">{s.blankHint}</p>
          <Shown value={value} patch={patch} />
        </>
      )}
    </Editor>
  );
}

export function GroupEdit({ id }) {
  const { s, lang, content } = useAdmin();
  const group = content.services.find((g) => g.id === id);
  const empty = !group || !group.items.length;
  return (
    <Editor kind="group" id={id} blank={{ title: null, hidden: false }} title={id ? s.groupEdit : s.groupAdd} backTo="services" canDelete={empty} nameOf={(v) => t(v.title, lang)}>
      {({ value, patch }) => (
        <>
          <TwoLang label={s.name} max={LIMITS.name} autoFocus={!id} value={value.title} onChange={(title) => patch({ title })} />
          <Shown value={value} patch={patch} />
          {!empty && <p className="hint">{s.groupHint}</p>}
        </>
      )}
    </Editor>
  );
}

export function Products() {
  const { s, lang, content } = useAdmin();
  return (
    <Screen title={s.products}>
      <a className="b" href="#product/new">+ {s.productAdd}</a>
      <div className="stack">{content.products.map((p) => <Row key={p.id} title={t(p.name, lang)} href={"#product/" + p.id} tags={p.hidden && <Tag>{s.hidden}</Tag>} />)}</div>
      {!content.products.length && <p className="none">{s.empty}</p>}
    </Screen>
  );
}

export function ProductEdit({ id }) {
  const { s, lang } = useAdmin();
  return (
    <Editor kind="product" id={id} blank={{ name: null, hidden: false }} title={id ? s.product : s.productAdd} backTo="products" nameOf={(v) => t(v.name, lang)}>
      {({ value, patch }) => (
        <>
          <TwoLang label={s.name} max={LIMITS.name} autoFocus={!id} value={value.name} onChange={(name) => patch({ name })} />
          <Shown value={value} patch={patch} />
        </>
      )}
    </Editor>
  );
}

export function ContactEdit() {
  const { s } = useAdmin();
  return (
    <Editor kind="contact" blank={null} title={s.contact} backTo="">
      {({ value, patch }) => {
        const { phones } = value;
        const swap = (a, b) => patch({ phones: phones.map((p, i) => (i === a ? phones[b] : i === b ? phones[a] : p)) });
        return (
          <>
            <div className="stack">
              <h2 className="sec">{s.phones}</h2>
              {phones.map((p, i) => (
                <div className="phone" key={i}>
                  <input type="tel" aria-label={`${s.phones} ${i + 1}`} value={p} maxLength={20} autoFocus={!p} onChange={(e) => patch({ phones: phones.map((x, n) => (n === i ? e.target.value : x)) })} />
                  <IconButton icon="up" label={s.moveUp} disabled={i === 0} onClick={() => swap(i, i - 1)} />
                  <IconButton icon="x" label={`${s.remove} ${p}`} onClick={() => patch({ phones: phones.filter((_, n) => n !== i) })} />
                  {i === 0 && <Tag look="good">{s.callBtn}</Tag>}
                </div>
              ))}
              {phones.length < LIMITS.phones && <Button look="line" onClick={() => patch({ phones: [...phones, ""] })}>+ {s.phoneAdd}</Button>}
            </div>
            <Field label={s.whatsapp}><input type="tel" value={value.whatsapp} maxLength={20} onChange={(e) => patch({ whatsapp: e.target.value })} /></Field>
            <Field label={s.email}><input type="email" value={value.email} maxLength={120} onChange={(e) => patch({ email: e.target.value })} /></Field>
            <TwoLang label={s.address} long value={value.address} onChange={(address) => patch({ address })} />
            <Row icon="pin" title={s.mapOpen} href="#map" />
          </>
        );
      }}
    </Editor>
  );
}

export function MapEdit() {
  const { s, guard } = useAdmin();
  const [link, setLink] = useState("");
  const [note, setNote] = useState(null);
  const [finding, setFinding] = useState(false);
  return (
    <Editor kind="map" blank={null} title={s.mapLocation} backTo="contact">
      {({ value, setValue }) => {
        const pick = ({ lat, lng, exact }, rough) => {
          setValue({ lat, lng });
          setNote(exact ? null : ["warn", rough]);
        };
        const locate = () => {
          setNote(["", s.hereSearching]);
          if (!navigator.geolocation) { setNote(["bad", s.hereFail]); return; }
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => pick({ lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)), exact: coords.accuracy < 60 }, s.hereRough),
            () => setNote(["bad", s.hereFail]),
            { enableHighAccuracy: true, timeout: 15000 }
          );
        };
        const find = async () => {
          setFinding(true);
          setNote(["", s.finding]);
          try {
            pick(await guard(() => call("POST", "place", { link })), s.roughPlace);
          } catch (e) {
            setNote(["bad", e.message === "offline" ? s.errors.linkFailed : errorText(s, e)]);
          } finally {
            setFinding(false);
          }
        };
        return (
          <>
            <Button look="line" icon="pin" onClick={locate}>{s.here}</Button>
            <p className="hint">{s.hereSub}</p>
            <Field label={s.link}><input type="url" inputMode="url" value={link} placeholder="https://maps.app.goo.gl/…" onChange={(e) => setLink(e.target.value)} /></Field>
            <Button look="line" disabled={finding || !link.trim()} onClick={find}>{s.find}</Button>
            {note && <Message look={note[0]}>{note[1]}</Message>}
            <h2 className="sec">{s.rightPlace}</h2>
            <iframe className="map" title={s.mapLocation} src={`https://www.google.com/maps?q=${value.lat},${value.lng}&z=17&output=embed`} />
          </>
        );
      }}
    </Editor>
  );
}

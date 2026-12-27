import { useEffect, useId, useRef, useState } from "react";
import { LIMITS } from "../content-model.js";
import { useAdmin } from "./state.js";

const PATHS = {
  back: "M15 5l-7 7 7 7", go: "M9 5l7 7-7 7", bell: "M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4", clock: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01", bag: "M5 8h14l1 13H4zM9 8a3 3 0 016 0", pin: "M12 21s7-6 7-11a7 7 0 00-14 0c0 5 7 11 7 11zM12 7.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z",
  user: "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-4 4-6 8-6s8 2 8 6", users: "M9 4a4 4 0 100 8 4 4 0 000-8zM2 21c0-4 3-6 7-6s7 2 7 6M17 5a3.500 3.500 0 010 7M19 15c2 1 3 3 3 6", undo: "M9 7L4 12l5 5M4 12h10a6 6 0 016 6", plus: "M12 5v14M5 12h14",
  rupee: "M7 5h10M7 9h10M7 5h2c6 0 6 8 0 8H7l7 7",
  up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", x: "M6 6l12 12M18 6L6 18", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z", out: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9", home: "M4 11l8-7 8 7v9H4zM10 20v-6h4v6"
};

export const Icon = ({ name }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;

export function IconButton({ icon, label, ...rest }) {
  return <button type="button" className="icon-btn" aria-label={label} title={label} {...rest}><Icon name={icon} /></button>;
}

export function Button({ look = "", icon, children, ...rest }) {
  return <button type="button" className={"b " + look} {...rest}>{icon && <Icon name={icon} />}{children}</button>;
}

export function Row({ icon, title, sub, tags, href, active }) {
  return (
    <a className={"row" + (active ? " active" : "")} href={href} aria-current={active || undefined}>
      {icon && <span className="row-icon"><Icon name={icon} /></span>}
      <span className="row-main">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
        {tags}
      </span>
      <Icon name="go" />
    </a>
  );
}

export const Tag = ({ look = "", children }) => <span className={"tag " + look}>{children}</span>;
export const Message = ({ look, children }) => (children ? <div className={"msg " + look} role={look === "bad" ? "alert" : "status"}>{children}</div> : null);

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function PasswordField({ label, hint, value, onChange, autoComplete, required = true }) {
  const { s } = useAdmin();
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="pw">
        <input id={id} type={shown ? "text" : "password"} value={value} maxLength={128} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} required={required} onChange={(e) => onChange(e.target.value)} />
        <IconButton icon="eye" label={shown ? s.hide : s.show} aria-pressed={shown} onClick={() => setShown(!shown)} />
      </div>
      {hint && <small>{hint}</small>}
    </div>
  );
}

const LANG_NAME = { en: "English", ml: "മലയാളം" };

// One text in one or two languages. The second language appears only when it has text or is asked for.
export function TwoLang({ label, value, onChange, long, autoFocus, max = LIMITS.text }) {
  const { s, lang } = useAdmin();
  const other = lang === "en" ? "ml" : "en";
  const [asked, setAsked] = useState(false);
  const text = value || {};
  const both = asked || Boolean(text[other]);
  const set = (key, v) => {
    if (key === other) setAsked(true);
    onChange({ ...text, [key]: v });
  };
  const box = (key) => {
    const props = { value: text[key] || "", lang: key, maxLength: max, onChange: (e) => set(key, e.target.value) };
    return long ? <textarea rows={2} {...props} autoFocus={autoFocus && key === lang} /> : <input type="text" {...props} autoFocus={autoFocus && key === lang} />;
  };
  return (
    <div className="two-lang" role="group" aria-label={label}>
      {label && <p className="two-label">{label}</p>}
      <div className={both ? "pair" : ""}>
        <label className="field">
          <span className={both ? "" : "sr"}>{both ? LANG_NAME[lang] : `${label} ${LANG_NAME[lang]}`}</span>
          {box(lang)}
          {both && text[other] && !text[lang] && <small>{s.otherShown}</small>}
        </label>
        {both && <label className="field"><span>{LANG_NAME[other]}</span>{box(other)}</label>}
      </div>
      {!both && <button type="button" className="text-btn" onClick={() => setAsked(true)}>+ {s.addOther}</button>}
    </div>
  );
}

export function Switch({ label, sub, on, onChange }) {
  return (
    <button type="button" className="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span className="row-main"><strong>{label}</strong>{sub && <small>{sub}</small>}</span>
      <span className="knob" />
    </button>
  );
}

export function Choice({ value, options, onChange, label }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}
    </div>
  );
}

export function Ask({ title, sub, yes, no, danger, onYes, onNo }) {
  const ref = useRef(null);
  const safe = useRef(null);
  useEffect(() => {
    ref.current.showModal();
    safe.current.focus();
  }, []);
  return (
    <dialog ref={ref} className="ask" aria-label={title} onCancel={(e) => { e.preventDefault(); onNo(); }}>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      <Button look={danger ? "danger" : ""} onClick={onYes}>{yes}</Button>
      <Button look="line" ref={safe} onClick={onNo}>{no}</Button>
    </dialog>
  );
}

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { STRINGS } from "./strings.js";
import { AdminContext, call, CallError, covers, errorText, useCovers } from "./state.js";
import { Button, Icon, Message } from "./ui.jsx";
import { OwnPassword, SignIn } from "./SignIn.jsx";
import { ContactEdit, DayEdit, GroupEdit, Home, Hours, MapEdit, NoticeEdit, Notices, ProductEdit, Products, ServiceEdit, Services, WeekEdit } from "./screens.jsx";
import { Admins, History, MyAccount } from "./more.jsx";
import { PayDay, PayMonth, Payments, setPayments } from "./Payments.jsx";
import Preview from "./Preview.jsx";
import "./admin.css";

const real = (id) => (id === "new" || id === "today" ? undefined : id);

function Page({ route, onSignOut }) {
  const [name, a, b] = route.split("/").map(decodeURIComponent);
  switch (name) {
    case "notices": return <Notices />;
    case "notice": return <NoticeEdit id={real(a)} />;
    case "hours": return <Hours />;
    case "week": return <WeekEdit />;
    case "day": return <DayEdit id={real(a)} today={a === "today"} />;
    case "services": return <Services />;
    case "service": return <div className="split"><Services groupId={a} id={b} /><ServiceEdit key={route} groupId={a} id={real(b)} /></div>;
    case "group": return <GroupEdit id={real(a)} />;
    case "products": return <Products />;
    case "product": return <ProductEdit id={real(a)} />;
    case "contact": return <ContactEdit />;
    case "map": return <MapEdit />;
    case "payments": return <Payments />;
    case "payday": return <PayDay day={a} />;
    case "paymonth": return <PayMonth month={a} />;
    case "history": return <History />;
    case "admins": return <Admins />;
    case "account": return <MyAccount />;
    default: return <Home onSignOut={onSignOut} />;
  }
}

const PAY_PAGES = ["payments", "payday", "paymonth"];
const MENU = [["", "home", "home"], ["payments", "rupee", ...PAY_PAGES], ["services", "list", "services", "service", "group"], ["products", "bag", "products", "product"], ["notices", "bell", "notices", "notice"], ["hours", "clock", "hours", "week", "day"], ["contact", "pin", "contact", "map"], ["history", "undo", "history"], ["admins", "users", "admins"], ["account", "user", "account"]];

const readRoute = () => location.hash.slice(1);

function App() {
  const [lang, setLang] = useState(() => (localStorage.getItem("lang") === "ml" ? "ml" : "en"));
  const [me, setMe] = useState(null);
  const [content, setContent] = useState(null);
  const [problem, setProblem] = useState("");
  const [again, setAgain] = useState(false);
  const [toast, setToast] = useState(null);
  const [route, setRoute] = useState(readRoute);
  const [previewing, setPreviewing] = useState(false);
  const [draft, setDraft] = useState(null);
  const waiting = useRef([]);
  const s = STRINGS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("lang", lang);
  }, [lang]);

  useEffect(() => {
    const change = () => {
      setRoute(readRoute());
      setDraft((d) => (d && d.content ? d : null));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);

  useEffect(() => {
    call("GET", "me").then(setMe, (e) => setProblem(e.message));
  }, []);

  // The phone's Back button closes a preview that covers the page.
  useEffect(() => {
    const back = () => { if (covers()) setPreviewing(false); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const togglePreview = useCallback(() => {
    if (!previewing) {
      setDraft(null);
      setPreviewing(true);
      // Another admin may have saved since this page was opened.
      call("GET", "content").then((r) => setContent((now) => (now === content ? r.content : now)), () => {});
    } else if (covers() && history.state === "preview") {
      history.back();
    } else {
      setPreviewing(false);
    }
  }, [previewing, content]);

  const covering = useCovers();
  useEffect(() => {
    if (!previewing) return;
    if (covering && history.state !== "preview") history.pushState("preview", "");
    if (!covering && history.state === "preview") history.replaceState(null, "");
  }, [previewing, covering]);

  const user = me && me.user;
  const ready = user && !me.mustChange;
  useEffect(() => {
    if (ready) call("GET", "content").then((r) => setContent(r.content), (e) => (e.message === "signedOut" ? setMe({ user: null, setup: false }) : setProblem(e.message)));
  }, [ready]);

  // Coming back to an open tab or window also counts as opening the admin, which keeps it signed in.
  useEffect(() => {
    if (!ready) return undefined;
    const opened = () => { if (!document.hidden) call("GET", "me").catch(() => {}); };
    document.addEventListener("visibilitychange", opened);
    window.addEventListener("focus", opened);
    return () => {
      document.removeEventListener("visibilitychange", opened);
      window.removeEventListener("focus", opened);
    };
  }, [ready]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(id);
  }, [toast]);

  // When this browser is no longer signed in, sign-in opens on top and the interrupted step then runs again.
  const guard = useCallback(async (step) => {
    try {
      return await step();
    } catch (e) {
      if (e.message !== "signedOut") throw e;
      setAgain(true);
      await new Promise((resolve, reject) => { waiting.current.push({ resolve, reject }); });
      return step();
    }
  }, []);

  const flash = useCallback((text, version, onUndo) => setToast({ text, version, onUndo }), []);
  const value = useMemo(() => ({ s, lang, toggleLang: () => setLang(lang === "en" ? "ml" : "en"), content, setContent, guard, flash, previewing, togglePreview, setDraft, user, setMe, again }), [s, lang, content, guard, flash, previewing, togglePreview, user, again]);

  const signedIn = (who) => {
    setMe(who);
    setAgain(false);
    const steps = waiting.current.splice(0);
    steps.forEach((w) => (who.mustChange ? w.reject(new CallError("signedOut")) : w.resolve()));
  };

  const signOut = async () => {
    try {
      await call("POST", "logout", {});
    } catch (e) {
      setToast({ text: errorText(s, e.message === "offline" ? new CallError("server") : e), bad: true });
      return;
    }
    Object.keys(sessionStorage).filter((k) => k.startsWith("draft:")).forEach((k) => sessionStorage.removeItem(k));
    location.hash = "";
    setPreviewing(false);
    setDraft(null);
    setContent(null);
    setPayments(null);
    setToast(null);
    setMe({ user: null, setup: false });
  };

  const undoLast = async () => {
    const { version, onUndo } = toast;
    setToast(null);
    try {
      if (onUndo) await onUndo();
      else setContent((await guard(() => call("POST", "undo", { version }))).content);
      setToast({ text: s.undone });
    } catch (e) {
      setToast({ text: errorText(s, e), bad: true });
    }
  };

  let page;
  if (problem) page = <main className="gate-body"><Message look="warn">{problem === "notConfigured" ? s.notSetUp : errorText(s, new CallError(problem === "offline" ? "server" : problem))}</Message><Button onClick={() => location.reload()}>{s.tryAgain}</Button></main>;
  else if (!me) page = <p className="loading">{s.loading}</p>;
  else if (!user) page = <SignIn setup={me.setup} onIn={signedIn} />;
  else if (me.mustChange) page = <OwnPassword onDone={setMe} onExpired={() => setMe({ user: null, setup: false })} onSignOut={signOut} />;
  else if (!content) page = <p className="loading">{s.loading}</p>;
  else {
    const name = route.split("/")[0];
    // The preview shows the public site, where payments never appear.
    const canPreview = !PAY_PAGES.includes(name);
    const showPreview = previewing && canPreview;
    page = (
      <div className={"app" + (showPreview ? " previewing" : "")} hidden={again}>
        <header className="app-top">
          <a href="#" className="app-name"><img src="/logo.png" alt="" width="49" height="34" />{s.admin}</a>
          {canPreview && <button type="button" className="lang-btn" aria-pressed={previewing} onClick={togglePreview}>{s.preview}</button>}
          <a className="lang-btn desk" href="/" target="_blank" rel="noopener">{s.viewSite}</a>
          <button type="button" className="lang-btn" onClick={value.toggleLang}>{s.langBtn}</button>
          <button type="button" className="lang-btn desk" onClick={signOut}>{s.signOut}</button>
        </header>
        <nav className="side" aria-label={s.admin}>
          {MENU.map(([hash, icon, label, ...more]) => (
            <a key={hash} href={"#" + hash} aria-current={hash === name || more.includes(name) ? "page" : undefined}><Icon name={icon} />{s[label]}</a>
          ))}
        </nav>
        <main className={route ? "" : "at-home"}><Page key={name === "service" ? name : route} route={route} onSignOut={signOut} /></main>
        {showPreview && <Preview draft={draft} onClose={togglePreview} />}
      </div>
    );
  }

  return (
    <AdminContext value={value}>
      {page}
      {again && <SignIn again onIn={signedIn} />}
      {toast && (
        <div className={"toast" + (toast.bad ? " bad" : "")} role="status">
          <span>{toast.text}</span>
          {(toast.version || toast.onUndo) && <button type="button" onClick={undoLast}>{s.undo}</button>}
        </div>
      )}
    </AdminContext>
  );
}

createRoot(document.getElementById("root")).render(<StrictMode><App /></StrictMode>);

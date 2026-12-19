import ActionLinks from "./ActionLinks.jsx";

export default function Hero({ u, hours }) {
  return (
    <section className="hero">
      <div className="wrap">
        <h1>{u.heroTitle}</h1>
        <p>{u.heroSub}</p>
        <a className={"hero-status " + hours.st.state} href="#visit">
          <span className="st-dot" />
          <b>{hours.title}</b>
          <span>{hours.sub}</span>
        </a>
        <ActionLinks u={u} />
      </div>
    </section>
  );
}

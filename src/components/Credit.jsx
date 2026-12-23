const showAll = (e) => {
  if (e.currentTarget.open) window.scrollTo(0, document.documentElement.scrollHeight);
};

export default function Credit({ u, year }) {
  return (
    <details className="credit" onToggle={showAll}>
      <summary>© {year} Sajith Sajan Koshy</summary>
      <a href="mailto:sajithsajan@gmail.com">sajithsajan@gmail.com</a>
      <span>{u.version} {__BUILD_DATE__.replaceAll("-", ".")}</span>
    </details>
  );
}

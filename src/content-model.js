// Rules for the site content, shared by the public site, the admin page and the server.
export const LIMITS = { name: 160, text: 600, services: 50, groups: 20, products: 60, docs: 20, notices: 50, specialDays: 300, phones: 5 };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const goodId = (v) => typeof v === "string" && /^[\w-]{1,40}$/.test(v);
const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;

const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max).trim() : "");
const lines = (v, max) => (typeof v === "string" ? v.split(/\r?\n/).map((l) => text(l, max)).filter(Boolean).join("\n").slice(0, max).trim() : "");

function pair(v, max = LIMITS.text, read = text) {
  const en = read(v && v.en, max);
  const ml = read(v && v.ml, max);
  if (!en && !ml) return null;
  return { ...(en && { en }), ...(ml && { ml }) };
}

export function realDate(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function formatPhone(v) {
  const typed = text(v, 30).replace(/[^\d+]/g, "");
  const mobile = typed.match(/^(?:\+?91|0)?([6-9]\d{9})$/);
  if (mobile) return "+91 " + mobile[1].slice(0, 5) + " " + mobile[1].slice(5);
  return /^\+?\d{8,15}$/.test(typed) ? text(v, 30).replace(/[^\d+ -]/g, "").trim() : "";
}

const inRange = (v, min, max) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

// Each shape turns any input into its stored form, or gives an error code.
const SHAPES = {
  service(v) {
    const name = pair(v.name, 160);
    if (!name) return { error: "nameNeeded" };
    const docs = list(v.docs).map((d) => pair(d)).filter(Boolean);
    if (docs.length > LIMITS.docs) return { error: "tooMany" };
    return { value: { name, docs, fee: pair(v.fee, LIMITS.text, lines), validity: pair(v.validity), time: pair(v.time), hidden: v.hidden === true } };
  },
  group(v) {
    const title = pair(v.title, 160);
    return title ? { value: { title, hidden: v.hidden === true } } : { error: "nameNeeded" };
  },
  product(v) {
    const name = pair(v.name, 160);
    return name ? { value: { name, hidden: v.hidden === true } } : { error: "nameNeeded" };
  },
  notice(v) {
    const body = pair(v.text, LIMITS.text, lines);
    if (!body) return { error: "textNeeded" };
    if (v.until && !realDate(v.until)) return { error: "badDate" };
    return { value: { text: body, until: v.until || null } };
  },
  special(v) {
    if (!realDate(v.date)) return { error: "badDate" };
    const value = { date: v.date, type: v.type === "hours" ? "hours" : "closed", open: null, close: null, reason: pair(v.reason, 160) };
    if (value.type === "hours") {
      if (!TIME.test(v.open) || !TIME.test(v.close) || v.open >= v.close) return { error: "badTimes" };
      value.open = v.open;
      value.close = v.close;
    }
    return { value };
  },
  hours(v) {
    if (!TIME.test(v.open) || !TIME.test(v.close) || v.open >= v.close) return { error: "badTimes" };
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => list(v.days).includes(d));
    return days.length ? { value: { open: v.open, close: v.close, days } } : { error: "noDays" };
  },
  contact(v) {
    const typed = list(v.phones).filter((p) => text(p, 30));
    const phones = typed.map(formatPhone);
    const whatsapp = text(v.whatsapp, 30) ? formatPhone(v.whatsapp) : "";
    if (phones.includes("") || (text(v.whatsapp, 30) && !whatsapp.startsWith("+"))) return { error: "badPhone" };
    if (phones.length > LIMITS.phones) return { error: "tooMany" };
    const email = text(v.email, 120);
    if (email && !EMAIL.test(email)) return { error: "badEmail" };
    const address = pair(v.address, LIMITS.text, lines);
    return address ? { value: { address, phones, whatsapp, email } } : { error: "addressNeeded" };
  },
  map(v) {
    return inRange(v.lat, 8, 13) && inRange(v.lng, 74, 78) ? { value: { lat: v.lat, lng: v.lng } } : { error: "badPlace" };
  }
};

export function check(kind, value) {
  if (!Object.hasOwn(SHAPES, kind) || !value || typeof value !== "object") return { error: "badRequest" };
  return SHAPES[kind](value);
}

function entries(raw, kind, prefix) {
  const seen = new Set();
  return list(raw).flatMap((v, i) => {
    const { value } = check(kind, v);
    if (!value) return [];
    let id = goodId(v.id) ? v.id : prefix + "-" + i;
    while (seen.has(id)) id += "x";
    seen.add(id);
    return [{ id, ...value }];
  });
}

const byDate = (a, b) => (a.date < b.date ? -1 : 1);

// Makes any stored or received content safe to render. Never throws; returns null when the basics are missing.
export function clean(raw) {
  const c = raw && raw.centre;
  const contact = check("contact", c).value;
  const map = check("map", c).value;
  const schedule = check("hours", c && c.schedule).value;
  const name = pair(c && c.name, 160);
  if (!contact || !map || !schedule || !name) return null;
  const groups = entries(raw.services, "group", "group");
  return {
    schema: 1,
    centre: { name, ...contact, ...map, schedule },
    specialDays: entries(raw.specialDays, "special", "day").sort(byDate),
    notices: entries(raw.notices, "notice", "notice"),
    services: groups.map((g) => {
      const source = list(raw.services).find((r) => r && r.id === g.id);
      return { ...g, items: entries(source && source.items, "service", g.id) };
    }),
    products: entries(raw.products, "product", "product")
  };
}

export const isShowing = (notice, today) => !notice.until || notice.until >= today;

// What visitors may receive: nothing hidden or ended, no empty groups.
export function publicView(content, today) {
  const shown = (v) => !v.hidden;
  return {
    ...content,
    notices: content.notices.filter((n) => isShowing(n, today)),
    services: content.services.filter(shown).map((g) => ({ ...g, items: g.items.filter(shown) })).filter((g) => g.items.length),
    products: content.products.filter(shown)
  };
}

const LISTS = {
  service: (c, groupId) => (c.services.find((g) => g.id === groupId) || {}).items,
  group: (c) => c.services,
  product: (c) => c.products,
  notice: (c) => c.notices,
  special: (c) => c.specialDays
};
const LIST_LIMIT = { service: LIMITS.services, group: LIMITS.groups, product: LIMITS.products, notice: LIMITS.notices, special: LIMITS.specialDays };
const SINGLES = {
  contact: { get: (c) => c.centre, set: (c, v) => Object.assign(c.centre, v) },
  map: { get: (c) => c.centre, set: (c, v) => Object.assign(c.centre, v) },
  hours: { get: (c) => c.centre.schedule, set: (c, v) => { c.centre.schedule = v; } }
};

export const itemsOf = (content, { kind, groupId }) => LISTS[kind](content, groupId) || [];
export const isList = (kind) => Object.hasOwn(LISTS, kind);

const view = (kind, entity) => (entity ? check(kind, entity).value || null : null);
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The editable part of one thing, as the admin page loads it and the server compares it.
export function readEntity(content, { kind, id, groupId }) {
  if (Object.hasOwn(SINGLES, kind)) return view(kind, SINGLES[kind].get(content));
  const found = isList(kind) && itemsOf(content, { kind, groupId }).find((e) => e.id === id);
  return view(kind, found);
}

// "before" is what the admin was looking at; if it no longer matches, the change is refused.
export function applyChange(content, change) {
  const { op, kind, groupId } = change;
  const next = structuredClone(content);
  const single = Object.hasOwn(SINGLES, kind) ? SINGLES[kind] : null;
  const items = isList(kind) ? LISTS[kind](next, groupId) : null;
  if (!single && !items) return { error: kind === "service" ? "gone" : "badRequest" };

  const isNew = op === "save" && !single && !change.id;
  const id = isNew ? change.newId : change.id;
  if (isNew && !goodId(id)) return { error: "badRequest" };
  const at = single ? -1 : items.findIndex((e) => e.id === id);
  const creating = isNew && at < 0;
  if (!single && !creating && at < 0) return { error: "gone" };

  const before = creating ? null : readEntity(next, { kind, id, groupId });
  const log = { op, kind, id: single ? undefined : id, groupId, before, after: null, index: at };

  if (op === "move") {
    const to = at + (change.dir === "up" ? -1 : 1);
    if (single || to < 0 || to >= items.length) return { error: "badRequest" };
    [items[at], items[to]] = [items[to], items[at]];
    return { content: next, log: { ...log, after: before } };
  }

  const { value, error } = op === "save" ? check(kind, change.value) : {};
  if (error) return { error };
  // The same save sent twice, for example after its answer got lost, is not a conflict.
  if (value && same(before, value)) return { content, log, unchanged: true };
  if (!creating && !same(before, change.before)) return { error: "conflict" };

  if (op === "delete") {
    if (single) return { error: "badRequest" };
    if (kind === "group" && items[at].items.length) return { error: "groupNotEmpty" };
    items.splice(at, 1);
    return { content: next, log };
  }

  if (op !== "save") return { error: "badRequest" };
  log.after = value;
  if (single) {
    single.set(next, value);
  } else {
    if (kind === "special" && items.some((e) => e.date === value.date && e.id !== id)) return { error: "dateTaken" };
    if (creating) {
      if (items.length >= LIST_LIMIT[kind]) return { error: "tooMany" };
      const index = Number.isInteger(change.index) ? Math.min(Math.max(change.index, 0), items.length) : items.length;
      items.splice(index, 0, { id, ...value, ...(kind === "group" && { items: [] }) });
      log.index = index;
    } else {
      items[at] = { ...items[at], ...value };
    }
    if (kind === "special") items.sort(byDate);
  }
  return { content: next, log };
}

export const canUndo = (log) => log.op === "save" || log.op === "delete";

// The change that puts back exactly what one earlier change did.
export function undoOf(log) {
  const { kind, id, groupId } = log;
  if (log.op === "delete") return { op: "save", kind, newId: id, groupId, value: log.before, index: log.index };
  if (!log.before) return { op: "delete", kind, id, groupId, before: log.after };
  return { op: "save", kind, id, groupId, before: log.after, value: log.before };
}

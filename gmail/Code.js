// Google Apps Script. Reads the bank's daily QR report from Gmail and sends only date, amount and reference number to the admin.
// Script Properties: BANK_FROM (sender address), MERCHANT (merchant code in the report), REPORT_KEY (same value as in Cloudflare).

const SITE = "https://akshaya-kottarakara.pages.dev/api/bank-report";
const LOOK_BACK_DAYS = 30;
const MAX_PDF = 2 * 1024 * 1024;

// Run once by hand. Starts from now: older reports are not read.
function install() {
  settings();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("SINCE")) props.setProperty("SINCE", String(Date.now()));
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("checkMail").timeBased().everyHours(1).create();
  checkMail();
  console.log("Installed. It now looks for the bank's report every hour.");
}

// Run by hand to test: reads the newest report and sends nothing.
function tryNewest() {
  const set = settings();
  const [newest] = findMails(set, Date.now() - LOOK_BACK_DAYS * 86400000);
  if (!newest) return console.log("No email with a PDF from this sender in the last 30 days. Check BANK_FROM.");
  const mail = Gmail.Users.Messages.get("me", newest.id, { format: "full" });
  console.log("Sender confirmed by Google: " + (isFromBank(mail, set.from) ? "yes" : "NO"));
  pdfsOf(mail).forEach((pdf) => {
    try {
      const report = readReport(pdf, set.merchant);
      console.log("Report of " + report.paid + ": " + report.payments.length + " payments, total matches.");
    } catch (e) {
      console.log("The report could not be read: " + codeOf(e));
    }
  });
}

// Run by hand after a fix to read all reports since the installation again. Nothing is counted twice.
function readAgain() {
  PropertiesService.getScriptProperties().deleteProperty("DONE");
  checkMail();
}

function checkMail() {
  const set = settings();
  const props = PropertiesService.getScriptProperties();
  const since = Number(props.getProperty("SINCE"));
  if (!since) throw new Error("Run install first");
  const done = JSON.parse(props.getProperty("DONE") || "[]");
  send(set, {});
  findMails(set, Math.max(since, Date.now() - LOOK_BACK_DAYS * 86400000)).reverse().forEach(({ id }) => {
    if (done.includes(id)) return;
    const mail = Gmail.Users.Messages.get("me", id, { format: "full" });
    const arrived = Number(mail.internalDate);
    const unread = (problem) => ({ problem, arrived, paid: Utilities.formatDate(new Date(arrived), "Asia/Kolkata", "yyyy-MM-dd") });
    if (isFromBank(mail, set.from)) {
      pdfsOf(mail).forEach((pdf) => {
        let report;
        try {
          report = readReport(pdf, set.merchant);
        } catch (e) {
          report = unread(codeOf(e));
        }
        // A report the website refuses is announced, so it cannot hold up the later ones.
        if (!send(set, { ...report, arrived })) send(set, unread("layout"));
      });
    } else {
      send(set, unread("sender"));
    }
    // Only after the site has everything from this email.
    done.push(id);
    props.setProperty("DONE", JSON.stringify(done.slice(-200)));
  });
}

function settings() {
  const all = PropertiesService.getScriptProperties().getProperties();
  const missing = ["BANK_FROM", "MERCHANT", "REPORT_KEY"].filter((k) => !(all[k] || "").trim());
  if (missing.length) throw new Error("Add these Script Properties first: " + missing.join(", "));
  return { from: all.BANK_FROM.trim().toLowerCase(), merchant: all.MERCHANT.trim(), key: all.REPORT_KEY.trim() };
}

function send(set, body) {
  const answer = UrlFetchApp.fetch(SITE, { method: "post", contentType: "application/json", headers: { "X-Report-Key": set.key }, payload: JSON.stringify(body), followRedirects: false, muteHttpExceptions: true });
  const code = answer.getResponseCode();
  if (![200, 400, 413].includes(code)) throw new Error("The website answered " + code + ". It is tried again in an hour.");
  return code === 200;
}

function findMails(set, sinceMs) {
  const q = "from:" + set.from + " filename:pdf after:" + Math.floor(sinceMs / 1000);
  return Gmail.Users.Messages.list("me", { q, maxResults: 100 }).messages || [];
}

// The From line alone can be faked, so Google's own check, always the topmost one, must confirm it.
function isFromBank(mail, address) {
  const headers = mail.payload.headers;
  const value = (name) => (headers.find((h) => h.name.toLowerCase() === name) || { value: "" }).value;
  const from = value("from").trim().toLowerCase();
  const domain = address.split("@")[1];
  let verdict = value("authentication-results").toLowerCase().replace(/"[^"\\]*"/g, "");
  for (let before; before !== verdict;) [before, verdict] = [verdict, verdict.replace(/\([^()]*\)/g, "")];
  // The sender chooses part of this text, so quoting tricks are refused.
  if (/["\\]/.test(verdict)) return false;
  const checks = verdict.split(";").map((c) => c.trim());
  const ours = (v) => v === domain || v.endsWith("." + domain);
  const failed = checks.some((c) => /^dmarc=(?!pass\b)/.test(c));
  const passed = !failed && checks.slice(1).some((c) => {
    const part = (name) => (new RegExp("(?:^|\\s)" + name + "=@?([^\\s;]+)").exec(c) || [])[1] || "";
    return (/^dmarc=pass\b/.test(c) && part("header\\.from") === domain) || (/^dkim=pass\b/.test(c) && ours((part("header\\.i") || part("header\\.d")).split("@").pop()));
  });
  return (from === address || from.endsWith("<" + address + ">")) && checks[0] === "mx.google.com" && passed;
}

function pdfsOf(mail) {
  const found = [];
  const walk = (part) => {
    if (/\.pdf$/i.test(part.filename || "")) found.push(part);
    (part.parts || []).forEach(walk);
  };
  walk(mail.payload);
  return found.map(({ body }) => {
    if (body.size > MAX_PDF) return [];
    const data = body.data || Gmail.Users.Messages.Attachments.get("me", mail.id, body.attachmentId).data;
    return (typeof data === "string" ? Utilities.base64DecodeWebSafe(data) : data).map((b) => b & 255);
  });
}

const fail = (code) => { throw Object.assign(new Error(code), { code }); };
const codeOf = (e) => e.code || "layout";

// Columns are found by their headings, and every number must add up to the bank's own total. Anything else is refused.
function readReport(bytes, merchant) {
  const NEEDED = ["S.No", "PAID Date", "MID", "RRN No.", "Txn Date", "Txn Type", "Txn Currency", "NET"];
  const payments = [];
  const paidDays = new Set();
  const before = [];
  let heads = null;
  let total = null;
  pagesOf(bytes).forEach((cells) => {
    const rows = {};
    cells.forEach((c) => { (rows[Math.round(c.y)] = rows[Math.round(c.y)] || []).push(c); });
    Object.keys(rows).map(Number).sort((a, b) => b - a).forEach((y) => {
      const row = rows[y];
      if (row.some((c) => c.text === "S.No")) {
        heads = row;
        if (!NEEDED.every((n) => heads.some((h) => h.text === n))) fail("layout");
        return;
      }
      if (!heads) return void before.push(...row.map((c) => c.text));
      const at = (name) => row.filter((c) => nearest(heads, c).text === name).map((c) => c.text).join(" ");
      if (row.some((c) => c.text === "GRAND TOTAL")) {
        if (total !== null) fail("layout");
        total = toPaise(at("NET"));
      } else if (/^\d+$/.test(at("S.No"))) {
        if (total !== null || Number(at("S.No")) !== payments.length + 1 || at("Txn Type") !== "SALE" || at("Txn Currency") !== "INR" || !/^\d{12}$/.test(at("RRN No."))) fail("layout");
        if (at("MID") !== merchant) fail("merchant");
        paidDays.add(isoDay(at("PAID Date")));
        payments.push({ rrn: at("RRN No."), day: isoDay(at("Txn Date")), paise: toPaise(at("NET")) });
      }
    });
  });
  if (total === 0 && !payments.length && before.includes(merchant)) before.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c)).forEach((d) => paidDays.add(d));
  if (total === null || paidDays.size !== 1 || payments.reduce((a, p) => a + p.paise, 0) !== total) fail("layout");
  return { paid: [...paidDays][0], payments, total };
}

const nearest = (heads, cell) => heads.reduce((best, h) => (Math.abs(h.mid - cell.mid) < Math.abs(best.mid - cell.mid) ? h : best));

function toPaise(text) {
  if (!/^\d[\d,]*(\.\d{1,2})?$/.test(text)) fail("layout");
  return Math.round(Number(text.replace(/,/g, "")) * 100);
}

function isoDay(text) {
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const named = /^(\d{2})-([a-z]{3})-(\d{4})$/i.exec(text);
  if (named && months.includes(named[2].toLowerCase())) return named[3] + "-" + String(months.indexOf(named[2].toLowerCase()) + 1).padStart(2, "0") + "-" + named[1];
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : fail("layout");
}

// A small PDF reader for this kind of file: text cells with their place on each page.
function pagesOf(bytes) {
  const text = latin(bytes);
  if (!text.startsWith("%PDF-") || /\/Encrypt\b/.test(text)) fail("layout");
  const objects = {};
  for (const m of text.matchAll(/(?:^|\s)(\d+) 0 obj\b/g)) {
    const start = m.index + m[0].length;
    const end = text.indexOf("endobj", start);
    const stream = text.indexOf("stream", start);
    const isStream = stream > 0 && stream < end;
    objects[m[1]] = { dict: text.slice(start, isStream ? stream : end), at: isStream ? stream + (text[stream + 6] === "\r" ? 8 : 7) : 0 };
  }
  const dictOf = (id) => (objects[id] || fail("layout")).dict;
  const dataOf = (id) => {
    const dict = dictOf(id);
    const [, size, isRef] = /\/Length (\d+)( 0 R)?/.exec(dict) || fail("layout");
    const at = objects[id].at;
    const raw = bytes.slice(at, at + Number(isRef ? dictOf(size) : size));
    return latin(/\/FlateDecode/.test(dict) ? inflate(raw) : raw);
  };
  const refs = (s) => [...(s || "").matchAll(/(\d+) 0 R/g)].map((m) => m[1]);
  const inner = (dict, name) => {
    const ref = new RegExp("/" + name + "\\s+(\\d+) 0 R").exec(dict);
    return ref ? dictOf(ref[1]) : (new RegExp("/" + name + "\\s*<<([\\s\\S]*?)>>").exec(dict) || ["", dict])[1];
  };
  const pageIds = Object.keys(objects).filter((id) => /\/Type\s*\/Page\b/.test(objects[id].dict));
  const order = Object.keys(objects).filter((id) => /\/Type\s*\/Pages\b/.test(objects[id].dict)).flatMap((id) => refs((/\/Kids\s*\[([^\]]*)\]/.exec(objects[id].dict) || [])[1])).filter((id) => pageIds.includes(id));
  if (!order.length || order.length !== pageIds.length) fail("layout");
  return order.map((id) => {
    const page = dictOf(id);
    const fonts = {};
    for (const f of inner(inner(page, "Resources"), "Font").matchAll(/\/(\w+)\s+(\d+) 0 R/g)) {
      const map = /\/ToUnicode (\d+) 0 R/.exec(dictOf(f[2]));
      fonts[f[1]] = map ? lettersOf(dataOf(map[1])) : {};
    }
    const contents = /\/Contents\s*(\[[^\]]*\]|\d+ 0 R)/.exec(page) || fail("layout");
    return cellsOf(refs(contents[1]).map(dataOf).join("\n"), fonts);
  });
}

function cellsOf(drawing, fonts) {
  const cells = [];
  let font = {};
  let cell = null;
  let x = 0;
  let y = 0;
  for (const m of drawing.matchAll(/\bBT\b|\/(\w+) [\d.]+ Tf|(-?[\d.]+) (-?[\d.]+) Td|<([0-9A-Fa-f]*)>\s*Tj/g)) {
    if (m[0] === "BT") {
      x = 0;
      y = 0;
      cell = { text: "" };
      cells.push(cell);
    } else if (m[1]) {
      font = fonts[m[1]] || {};
    } else if (m[2] !== undefined) {
      x += Number(m[2]);
      y += Number(m[3]);
    } else if (cell) {
      if (!cell.text) Object.assign(cell, { from: x, y });
      (m[4].match(/.{4}/g) || []).forEach((g) => { cell.text += font[parseInt(g, 16)] || "\uFFFD"; });
      cell.mid = (cell.from + x) / 2;
    }
  }
  return cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() })).filter((c) => c.text);
}

function lettersOf(cmap) {
  const map = {};
  const num = (h) => parseInt(h, 16);
  const chars = (h) => (h.match(/.{4}/g) || []).map((c) => String.fromCharCode(num(c))).join("");
  for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of block[1].matchAll(/<(\w+)>\s*<(\w+)>/g)) map[num(p[1])] = chars(p[2]);
  }
  for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const p of block[1].matchAll(/<(\w+)>\s*<(\w+)>\s*(?:<(\w+)>|\[([^\]]*)\])/g)) {
      const list = p[4] === undefined ? null : [...p[4].matchAll(/<(\w+)>/g)].map((q) => chars(q[1]));
      for (let i = num(p[1]); i <= Math.min(num(p[2]), 0xffff); i += 1) map[i] = list ? list[i - num(p[1])] : String.fromCharCode(num(p[3]) + i - num(p[1]));
    }
  }
  return map;
}

function latin(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 8192) parts.push(String.fromCharCode.apply(null, bytes.slice(i, i + 8192)));
  return parts.join("");
}

// Apps Script has no built-in way to unpack the zlib data inside a PDF (RFC 1951).
function inflate(data) {
  const MAX = 20 * 1024 * 1024;
  const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DISTANCES = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DISTANCE_BITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  const out = [];
  let pos = 16;
  const bits = (n) => {
    if (pos + n > data.length * 8) fail("layout");
    let v = 0;
    for (let i = 0; i < n; i += 1, pos += 1) v |= ((data[pos >> 3] >> (pos & 7)) & 1) << i;
    return v;
  };
  const tree = (lengths) => {
    const count = Array(16).fill(0);
    lengths.forEach((l) => { count[l] += 1; });
    count[0] = 0;
    const symbols = [];
    for (let l = 1; l < 16; l += 1) lengths.forEach((v, i) => { if (v === l) symbols.push(i); });
    return { count, symbols };
  };
  const next = ({ count, symbols }) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let l = 1; l < 16; l += 1) {
      code |= bits(1);
      if (code - first < count[l]) return symbols[index + code - first];
      index += count[l];
      first = (first + count[l]) << 1;
      code <<= 1;
    }
    return fail("layout");
  };
  const readTrees = () => {
    const [a, b, c] = [bits(5) + 257, bits(5) + 1, bits(4) + 4];
    const sizes = Array(19).fill(0);
    for (let i = 0; i < c; i += 1) sizes[ORDER[i]] = bits(3);
    const codes = tree(sizes);
    const lengths = [];
    while (lengths.length < a + b) {
      const s = next(codes);
      if (s < 16) lengths.push(s);
      else {
        const v = s === 16 ? lengths[lengths.length - 1] : 0;
        for (let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); n > 0; n -= 1) lengths.push(v);
      }
    }
    return [tree(lengths.slice(0, a)), tree(lengths.slice(a))];
  };
  const fixed = () => [tree([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]), tree(Array(30).fill(5))];

  for (let last = 0; !last;) {
    last = bits(1);
    const type = bits(2);
    if (type === 3) fail("layout");
    if (type === 0) {
      pos = (pos + 7) & ~7;
      const size = bits(16);
      bits(16);
      for (let i = 0; i < size; i += 1) out.push(bits(8));
    } else {
      const [letters, distances] = type === 1 ? fixed() : readTrees();
      for (let s = next(letters); s !== 256; s = next(letters)) {
        if (s < 256) out.push(s);
        else {
          const size = LENGTHS[s - 257] + bits(LENGTH_BITS[s - 257]);
          const d = next(distances);
          const back = DISTANCES[d] + bits(DISTANCE_BITS[d]);
          if (back > out.length || out.length > MAX) fail("layout");
          for (let i = 0; i < size; i += 1) out.push(out[out.length - back]);
        }
      }
    }
  }
  return out;
}

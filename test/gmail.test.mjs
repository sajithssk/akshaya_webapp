// Runs the Gmail script with a pretend mailbox. Every report, name and number here is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { constants, deflateSync } from "node:zlib";

const CODE = readFileSync(new URL("../gmail/Code.js", import.meta.url), "utf8");
const BANK = "reports@bank.example";
const HEADS = ["S.No", "PAID Date", "MID", "TID", "Card Number", "Account No.", "RRN No.", "Auth Code", "BATCH", "Txn Date", "Txn Type", "Card", "CARD_TYPE", "Channel Type", "Txn Amt", "Txn Currency", "Payment Amount", "Payment Currency", "MSF", "Total GST", "NET"];
const row = (n, net, more = {}) => ({ "S.No": n, "PAID Date": "2030-03-10", MID: "SHOP1", TID: "T1", "Card Number": "someone@upi", "RRN No.": String(700000000000 + n), "Txn Date": "09-Mar-2030", "Txn Type": "SALE", "Channel Type": "UPI", "Txn Amt": net, "Txn Currency": "INR", "Payment Amount": 0, "Payment Currency": "INR", NET: net, ...more });
const grand = (net) => ({ "Channel Type": "GRAND TOTAL", NET: net });

// Draws the cells the way the bank's PDF does: one letter at a time, centred, with coded letters.
function pdf(pages, { level = 6, strategy = constants.Z_DEFAULT_STRATEGY, encrypt = "" } = {}) {
  const code = (c) => (c.charCodeAt(0) - 29).toString(16).padStart(4, "0");
  const cell = (text, mid, y) => {
    const letters = [...String(text)];
    const from = mid - ((letters.length - 1) * 5) / 2;
    return `BT\n/F6 10 Tf 1 0 0 -1 0 0 Tm\n${letters.map((c, i) => `${i ? "5 0" : `${from} ${y}`} Td <${code(c)}> Tj`).join("\n")}\nET\n`;
  };
  const drawings = pages.map((rows, n) => {
    let out = cell("MERCHANT CODE", 80, -10) + cell("SHOP1", 200, -10) + cell("2030-03-10", 1207, -121);
    if (!n) out += HEADS.map((h, i) => cell(h, 60 + i * 90, -209)).join("");
    rows.forEach((r, k) => { out += Object.entries(r).map(([h, v]) => cell(v, 60 + HEADS.indexOf(h) * 90, -224 - k * 15)).join(""); });
    return out;
  });
  const objects = [];
  const add = (body) => objects.push(body);
  const stream = (s) => { const z = deflateSync(Buffer.from(s, "latin1"), { level, strategy }); return `<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n${z.toString("latin1")}\nendstream`; };
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  add(stream("1 beginbfrange\n<0003> <005d> <0020>\nendbfrange"));
  add("<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /ToUnicode 3 0 R >>");
  add("<< /Font << /F6 4 0 R >> >>");
  drawings.forEach((d, i) => { add(`<< /Type /Page /Parent 2 0 R /Contents ${7 + i * 2} 0 R /Resources 5 0 R >>`); add(stream(d)); });
  return [...Buffer.from(`%PDF-1.4\n${objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj\n`).join("")}trailer << /Root 1 0 R ${encrypt} >>\n%%EOF`, "latin1")];
}

const GOOD = `mx.google.com;\r\n       dkim=pass header.i=@bank.example header.s=a header.b=x;\r\n       spf=pass smtp.mailfrom=x@bank.example;\r\n       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=bank.example`;
const mail = (id, when, bytes, { from = `The Bank <${BANK}>`, auth = GOOD } = {}) => ({
  id, internalDate: String(Date.parse(when)),
  payload: { headers: [{ name: "Authentication-Results", value: auth }, { name: "From", value: from }], parts: [{ filename: "", body: { size: 1 } }, { filename: "R.PDF", body: { size: bytes.length, attachmentId: id } }] }, bytes
});

function gmail(mails, start = "2030-03-10T00:00:00Z") {
  const props = new Map([["BANK_FROM", BANK], ["MERCHANT", "SHOP1"], ["REPORT_KEY", "k".repeat(40)], ["SINCE", String(Date.parse(start))]]);
  const box = { sent: [], logs: [], status: 200, props, mails, triggers: [] };
  class Clock extends Date { static now() { return Date.parse("2030-03-12T00:00:00Z"); } }
  box.world = vm.createContext({
    Date: Clock, console: { log: (x) => box.logs.push(x) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), deleteProperty: (k) => props.delete(k), getProperties: () => Object.fromEntries(props) }) },
    Utilities: { formatDate: (d) => new Date(d.getTime() + 19800000).toISOString().slice(0, 10), base64DecodeWebSafe: (s) => [...Buffer.from(s, "base64url")].map((b) => (b > 127 ? b - 256 : b)) },
    UrlFetchApp: { fetch: (url, o) => { if (box.refuse && box.refuse(JSON.parse(o.payload))) return { getResponseCode: () => 400 }; if (box.status === 200) box.sent.push({ url, key: o.headers["X-Report-Key"], ...JSON.parse(o.payload) }); return { getResponseCode: () => box.status }; } },
    ScriptApp: { getProjectTriggers: () => box.triggers, deleteTrigger: () => box.triggers.pop(), newTrigger: (name) => ({ timeBased: () => ({ everyHours: () => ({ create: () => box.triggers.push(name) }) }) }) },
    Gmail: { Users: { Messages: {
      list: (_, { q }) => ({ messages: mails.filter((m) => Number(m.internalDate) >= Number(/after:(\d+)/.exec(q)[1]) * 1000).sort((a, b) => b.internalDate - a.internalDate).map(({ id }) => ({ id })) }),
      get: (_, id) => mails.find((m) => m.id === id),
      Attachments: { get: (_, id, attachment) => ({ data: mails.find((m) => m.id === attachment).bytes.map((b) => (b > 127 ? b - 256 : b)) }) }
    } } }
  });
  vm.runInContext(CODE, box.world);
  box.run = (name) => vm.runInContext(`${name}()`, box.world);
  box.reports = () => box.sent.filter((s) => s.paid);
  return box;
}
const read = (bytes) => {
  const box = gmail([]);
  box.world.bytes = bytes;
  return JSON.parse(vm.runInContext("JSON.stringify((() => { try { return readReport(bytes, 'SHOP1'); } catch (e) { return codeOf(e); } })())", box.world));
};

test("reads every payment, also over several pages and with paise", () => {
  const report = read(pdf([[row(1, 50), row(2, "1,250.50")], [row(3, 30, { "Txn Date": "08-Mar-2030" }), grand("1330.5")]]));
  assert.deepEqual(report, { paid: "2030-03-10", total: 133050, payments: [
    { rrn: "700000000001", day: "2030-03-09", paise: 5000 }, { rrn: "700000000002", day: "2030-03-09", paise: 125050 }, { rrn: "700000000003", day: "2030-03-08", paise: 3000 }] });
});

test("follows the report's own NET amount", () => {
  assert.equal(read(pdf([[row(1, 49, { "Txn Amt": 50 }), grand(49)]])).total, 4900);
});

test("unpacks every kind of zlib data", () => {
  const rows = [Array.from({ length: 60 }, (_, i) => row(i + 1, 10 + i)).concat(grand(2370))];
  for (const options of [{ level: 0 }, { level: 1 }, { level: 9 }, { strategy: constants.Z_FIXED }, { strategy: constants.Z_HUFFMAN_ONLY }]) assert.equal(read(pdf(rows, options)).payments.length, 60);
});

test("a report without payments is an empty report", () => {
  assert.deepEqual(read(pdf([[grand(0)]])), { paid: "2030-03-10", payments: [], total: 0 });
});

test("refuses what it does not fully understand", () => {
  const bad = {
    "wrong total": [[row(1, 50), grand(60)]], "no total": [[row(1, 50)]], "missing row": [[row(1, 50), row(3, 20), grand(70)]], refund: [[row(1, 50, { "Txn Type": "REFUND" }), grand(50)]],
    negative: [[row(1, -50), grand(-50)]], dollars: [[row(1, 50, { "Txn Currency": "USD" }), grand(50)]], "no reference": [[row(1, 50, { "RRN No.": "" }), grand(50)]], "two paid days": [[row(1, 50), row(2, 5, { "PAID Date": "2030-03-11" }), grand(55)]]
  };
  for (const [name, pages] of Object.entries(bad)) assert.equal(read(pdf(pages)), "layout", name);
  assert.equal(read(pdf([[row(1, 50, { MID: "OTHER" }), grand(50)]])), "merchant");
  const good = pdf([[row(1, 50), grand(50)]]);
  assert.equal(read(good.slice(0, 900)), "layout");
  assert.equal(read([]), "layout");
  assert.equal(read([...Buffer.from("<html>")]), "layout");
  assert.equal(read(pdf([[row(1, 50), grand(50)]], { encrypt: "/Encrypt 9 0 R" })), "layout");
});

test("sends only day, amount and reference, once, starting from the installation", () => {
  const box = gmail([mail("old", "2030-03-09T04:00:00Z", pdf([[row(9, 1), grand(1)]])), mail("a", "2030-03-10T04:00:00Z", pdf([[row(1, 50), grand(50)]]))]);
  box.run("checkMail");
  box.run("checkMail");
  assert.equal(box.reports().length, 1);
  assert.deepEqual(box.reports()[0], { url: "https://akshaya-kottarakara.pages.dev/api/bank-report", key: "k".repeat(40), paid: "2030-03-10", payments: [{ rrn: "700000000001", day: "2030-03-09", paise: 5000 }], total: 5000, arrived: Date.parse("2030-03-10T04:00:00Z") });
  assert.ok(!JSON.stringify([box.sent, box.logs]).includes("someone"));
  box.run("readAgain");
  assert.equal(box.reports().length, 2);
});

test("tries again when the website did not answer well", () => {
  const box = gmail([mail("a", "2030-03-10T04:00:00Z", pdf([[row(1, 50), grand(50)]]))]);
  box.status = 503;
  assert.throws(() => box.run("checkMail"), /answered 503/);
  box.status = 200;
  box.run("checkMail");
  assert.equal(box.reports().length, 1);
});

test("a forged email never becomes payments", () => {
  const bytes = pdf([[row(1, 50), grand(50)]]);
  const forged = [
    { auth: "mx.google.com; dkim=none; spf=softfail; dmarc=fail header.from=bank.example" }, { auth: "" }, { auth: GOOD.replace("mx.google.com", "mx.evil.example") },
    { auth: "mx.google.com; dkim=pass header.i=@evil.example; dmarc=pass header.from=evil.example" }, { auth: "mx.google.com; dkim=pass header.i=@notbank.example" },
    { auth: String.raw`mx.google.com; spf=pass smtp.mailfrom="a\"; dmarc=pass header.from=bank.example; \""@evil.example; dmarc=fail header.from=bank.example` },
    { auth: `mx.google.com; spf=pass smtp.mailfrom="a; dmarc=pass header.from=bank.example` }, { auth: `${GOOD}; dmarc=fail header.from=bank.example` },
    { auth: "mx.google.com; spf=pass (google.com: domain of a; dmarc=pass header.from=bank.example x@evil.example (ok) permits) smtp.mailfrom=x@evil.example" },
    { auth: `mx.google.com; spf=fail smtp.mailfrom="dmarc=pass header.from=bank.example"` }, { from: `"${BANK}" <x@evil.example>` }
  ];
  forged.forEach((options, i) => {
    const box = gmail([mail("f" + i, "2030-03-10T04:00:00Z", bytes, options)]);
    box.run("checkMail");
    assert.deepEqual(box.reports().map((r) => [r.problem, r.paid, r.payments]), [["sender", "2030-03-10", undefined]], JSON.stringify(options));
  });
});

test("an unreadable report is announced and does not stop the next one", () => {
  const box = gmail([mail("a", "2030-03-10T04:00:00Z", pdf([[row(1, 50), grand(51)]])), mail("b", "2030-03-11T04:00:00Z", pdf([[row(1, 20), grand(20)]]))]);
  box.run("checkMail");
  assert.deepEqual(box.reports().map((r) => r.problem), ["layout", undefined]);
});

test("a report the website refuses is announced and does not hold up the next one", () => {
  const box = gmail([mail("a", "2030-03-10T04:00:00Z", pdf([[row(1, 50), grand(50)]])), mail("b", "2030-03-11T04:00:00Z", pdf([[row(1, 20), grand(20)]]))]);
  box.refuse = (body) => body.total === 5000;
  box.run("checkMail");
  box.run("checkMail");
  assert.deepEqual(box.reports().map((r) => [r.paid, r.problem, r.total]), [["2030-03-10", "layout", undefined], ["2030-03-10", undefined, 2000]]);
});

test("install sets one hourly check, and says what is missing", () => {
  const box = gmail([mail("a", "2030-03-10T04:00:00Z", pdf([[row(1, 50), grand(50)]]))]);
  box.props.delete("SINCE");
  box.run("install");
  box.run("install");
  assert.deepEqual(box.triggers, ["checkMail"]);
  assert.equal(box.reports().length, 0, "older reports are left alone");
  box.run("tryNewest");
  assert.deepEqual(box.logs.slice(-2), ["Sender confirmed by Google: yes", "Report of 2030-03-10: 1 payments, total matches."]);
  box.props.set("MERCHANT", " ");
  assert.throws(() => box.run("install"), /MERCHANT/);
});

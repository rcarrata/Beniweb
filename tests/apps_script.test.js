// Unit tests for the pure helpers in apps-script/Code.gs.  Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const code = fs.readFileSync(path.join(__dirname, "..", "apps-script", "Code.gs"), "utf8");
const sandbox = { module: { exports: {} }, console };
vm.runInNewContext(code, sandbox);
const { clean_, validate_, nights_, esc_, REPLY } = sandbox.module.exports;

const ok = { name: "Ana", email: "ana@example.com", from: "2027-07-01", to: "2027-07-16" };

test("valid request passes", () => assert.strictEqual(validate_(clean_(ok)), ""));
test("missing name", () => assert.strictEqual(validate_(clean_({ ...ok, name: " " })), "name"));
test("bad email", () => assert.strictEqual(validate_(clean_({ ...ok, email: "ana@" })), "email"));
test("departure before arrival", () => assert.strictEqual(validate_(clean_({ ...ok, to: "2027-06-30" })), "dates"));
test("stay shorter than the minimum", () => assert.strictEqual(validate_(clean_({ ...ok, to: "2027-07-10" })), "short"));
test("garbage dates", () => assert.strictEqual(validate_(clean_({ ...ok, from: "mañana" })), "dates"));
test("fields are trimmed and capped", () => {
  const r = clean_({ ...ok, email: "  ANA@Example.com ", message: "x".repeat(5000) });
  assert.strictEqual(r.email, "ana@example.com");
  assert.strictEqual(r.message.length, 3000);
  assert.strictEqual(r.lang, "es");
});
test("nights", () => assert.strictEqual(nights_("2027-07-01", "2027-07-16"), 15));
test("html is escaped", () => assert.strictEqual(esc_('<b a="1">&'), "&lt;b a=&quot;1&quot;&gt;&amp;"));
test("guest reply exists for every site language", () => {
  for (const l of ["es", "en", "fr", "de", "ca"]) assert.ok(REPLY[l] && REPLY[l].b.length > 20, l);
});

/* ---- doPost / doGet with Google services faked in memory ---- */
function backend() {
  const sent = [], props = {}, cache = {};
  const env = {
    module: { exports: {} }, console,
    MailApp: { sendEmail: m => sent.push(m) },
    PropertiesService: { getScriptProperties: () => ({
      getProperties: () => ({ ...props }), getProperty: k => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => "Europe/Madrid" },
    Utilities: { formatDate: d => d.toISOString().slice(0, 10) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: s => ({ setMimeType: () => JSON.parse(s) }) },
  };
  env.LOCAL = { OWNERS: "a@example.com,b@example.com" };
  vm.runInNewContext(code, env);
  const post = d => env.module.exports.doPost({ postData: { contents: JSON.stringify({ elapsed: 9000, ...d }) } });
  return { env, sent, props, cache, post };
}
const req = { name: "Ana <b>Spam</b> http://x.example", email: "ana@example.com", from: "2027-07-01", to: "2027-07-16", guests: "2", lang: "en" };

test("a request emails the owners and the guest; the guest mail does not echo the name", () => {
  const b = backend();
  assert.deepStrictEqual(b.post(req), { ok: true });
  assert.strictEqual(b.sent.length, 2);
  const [owners, guest] = b.sent;
  assert.strictEqual(owners.to, "a@example.com,b@example.com");
  assert.strictEqual(owners.replyTo, "ana@example.com");
  assert.ok(!owners.htmlBody.includes("<b>Spam</b>"), "name must be escaped in the owners' html");
  assert.strictEqual(guest.to, "ana@example.com");
  assert.ok(!guest.body.includes("Spam") && !guest.body.includes("x.example"), guest.body);
  assert.ok(guest.subject.endsWith("We have received your request"), guest.subject);
});

test("bots are dropped silently", () => {
  const b = backend();
  assert.deepStrictEqual(b.post({ ...req, website: "x" }), { ok: true });
  assert.deepStrictEqual(b.post({ ...req, elapsed: 100 }), { ok: true });
  assert.strictEqual(b.sent.length, 0);
});

test("hourly limit per address", () => {
  const b = backend();
  for (let i = 0; i < 3; i++) assert.deepStrictEqual(b.post(req), { ok: true });
  assert.deepStrictEqual(b.post(req), { ok: false, error: "rate" });
});

test("daily limit in total survives the hourly cache expiring", () => {
  const b = backend();
  const max = b.env.module.exports.CONFIG.MAX_TOTAL_DAY;
  for (let i = 0; i < max; i++) {
    for (const k of Object.keys(b.cache)) delete b.cache[k]; // a new hour every time
    assert.deepStrictEqual(b.post({ ...req, email: `g${i}@example.com` }), { ok: true });
  }
  for (const k of Object.keys(b.cache)) delete b.cache[k];
  assert.deepStrictEqual(b.post({ ...req, email: "late@example.com" }), { ok: false, error: "rate" });
  assert.strictEqual(b.sent.length, max * 2);
});

test("daily limit per address", () => {
  const b = backend();
  const max = b.env.module.exports.CONFIG.MAX_PER_EMAIL_DAY;
  for (let i = 0; i < max; i++) { for (const k of Object.keys(b.cache)) delete b.cache[k]; assert.deepStrictEqual(b.post(req), { ok: true }); }
  for (const k of Object.keys(b.cache)) delete b.cache[k];
  assert.deepStrictEqual(b.post(req), { ok: false, error: "rate" });
});

test("GET without action reports the deployed version", () => {
  const b = backend();
  assert.strictEqual(b.env.module.exports.doGet({ parameter: {} }).version, b.env.module.exports.VERSION);
});

test("owners' subject says what it is, the dates, the nights and who", () => {
  const { ownerSubject_ } = backend().env.module.exports;
  assert.strictEqual(ownerSubject_(clean_({ ...ok, name: "Ana García", from: "2027-01-11", to: "2027-01-22" })),
    "Beniweb · Solicitud de reserva · 11 ene → 22 ene 2027 · 11 noches · Ana García");
  assert.strictEqual(ownerSubject_(clean_({ ...ok, from: "2027-12-26", to: "2028-01-08" })),
    "Beniweb · Solicitud de reserva · 26 dic 2027 → 8 ene 2028 · 13 noches · Ana");
});

test("owners' email: clickable contact, origin page, arrival time; one-line fields", () => {
  const b = backend();
  b.post({ ...req, name: "Ana\r\nBcc: x@evil.example", phone: "+34 600 11 22 33", page: "https://rcarrata.github.io/Beniweb/en/" });
  const owners = b.sent[0];
  assert.ok(!/[\r\n]/.test(owners.subject), owners.subject);
  assert.ok(owners.htmlBody.includes('href="mailto:ana@example.com"'));
  assert.ok(owners.htmlBody.includes('href="tel:+34600112233"'));
  assert.ok(owners.htmlBody.includes('href="https://rcarrata.github.io/Beniweb/en/"'));
  assert.ok(owners.body.includes("Recibida: ") && owners.body.includes("Enviada desde: https://"));
  assert.ok(b.sent[1].subject.startsWith(b.env.module.exports.CONFIG.SITE_NAME + " · "));
});

test("a page address that isn't https is not turned into a link", () => {
  const b = backend();
  b.post({ ...req, page: "javascript:alert(1)" });
  assert.ok(!b.sent[0].htmlBody.includes("javascript:"));
});

test("if the guest's acknowledgement fails, the owners still have the request and are told", () => {
  const b = backend();
  const real = b.env.MailApp.sendEmail;
  b.env.MailApp.sendEmail = m => { if (m.to === "ana@example.com") throw new Error("quota"); real(m); };
  assert.deepStrictEqual(b.post(req), { ok: true });
  assert.strictEqual(b.sent.length, 2);
  assert.ok(b.sent[0].subject.includes("Solicitud de reserva"));
  assert.ok(b.sent[1].subject.includes("No se pudo enviar el acuse"));
});

test("test mode: both emails go only to the owners, marked PRUEBA, and the answer says so", () => {
  const b = backend();
  assert.deepStrictEqual(b.post({ ...req, email: "e2e@example.com", test: "1" }), { ok: true, test: true });
  assert.strictEqual(b.sent.length, 2);
  for (const m of b.sent) assert.strictEqual(m.to, "a@example.com,b@example.com");
  assert.ok(b.sent[0].subject.startsWith("Beniweb · PRUEBA · Solicitud de reserva"), b.sent[0].subject);
  assert.ok(b.sent[1].subject.startsWith("[PRUEBA acuse para e2e@example.com]"), b.sent[1].subject);
});

test("test mode is off unless asked", () => {
  const b = backend();
  assert.deepStrictEqual(b.post({ ...req, test: "no" }), { ok: true });
  assert.strictEqual(b.sent[1].to, "ana@example.com");
});

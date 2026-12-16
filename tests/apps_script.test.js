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

// Helper for test_site.py: open a vault with the browser code (src/guest.js) and print the data.
// usage: node tests/guest_open.js VAULT USER PASSWORD
const fs = require("node:fs");
const path = require("node:path");
globalThis.atob ??= s => Buffer.from(s, "base64").toString("binary");
globalThis.btoa ??= s => Buffer.from(s, "binary").toString("base64");
const { unlock, openData } = require(path.join(__dirname, "..", "src", "guest.js"));
const [vaultPath, user, password] = process.argv.slice(2);
const vault = JSON.parse(fs.readFileSync(vaultPath, "utf8"));
unlock(vault, user, password)
  .then(key => openData(vault, key))
  .then(d => process.stdout.write(JSON.stringify(d)))
  .catch(e => { process.stderr.write(String(e.message)); process.exit(3); });

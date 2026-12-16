// Helper for test_site.py: log in to the guest page in a real (headless) phone browser.
// usage: node tests/guest_browser.js URL USER PASSWORD   → prints JSON with what was rendered
const { chromium, devices } = require("playwright");
const [url, user, password] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const errors = [];
  try {
    const p = await (await b.newContext({ ...devices["iPhone 13"] })).newPage();
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(url);
    await p.fill("input[name=user]", user);
    await p.fill("input[name=password]", password);
    await p.click(".guest-login button[type=submit]");
    await p.waitForSelector(".guest-content:not([hidden])", { timeout: 20000 });
    const links = await p.$$eval(".guest-content a", as => as.map(a => a.getAttribute("href")));
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await p.reload();
    await p.waitForSelector(".guest-content:not([hidden])", { timeout: 20000 });
    process.stdout.write(JSON.stringify({ links, overflow, resumed: true, errors }));
  } catch (e) {
    process.stdout.write(JSON.stringify({ failed: e.message, errors }));
  } finally { await b.close(); }
})();

// Helper for test_site.py: fill in and send the request form in a headless phone browser.
// The Apps Script endpoint is faked: GET ?action=busy returns one busy day, POST records the body.
// usage: node tests/form_browser.js URL   → prints JSON with what happened
const { chromium, devices } = require("playwright");
const [url] = process.argv.slice(2);
const pad = n => String(n).padStart(2, "0");
const day = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

(async () => {
  const b = await chromium.launch();
  const errors = [], posts = [], out = { errors, posts };
  try {
    const ctx = await b.newContext({ ...devices["iPhone 13"] });
    await ctx.addInitScript(() => localStorage.setItem("consent", "no"));
    await ctx.route(/script\.google(usercontent)?\.com/, route => {
      const r = route.request();
      if (r.method() === "POST") {
        posts.push(JSON.parse(r.postData()));
        return route.fulfill({ contentType: "application/json", body: '{"ok":true}' });
      }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ busy: [[day(10), day(11)]] }) });
    });
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(url);
    const f = ".form ";
    await p.waitForFunction(() => !document.querySelector(".cal-status")?.textContent.includes("…"), null, { timeout: 10000 }).catch(() => {});

    // 0. the busy day from the calendar is shown as busy
    out.busyShown = await p.$$eval(`.cal-months [data-d="${day(10)}"]`, els => els.some(e => e.classList.contains("busy"))).catch(() => null);

    // 1. empty form: nothing is sent, the name field is flagged
    out.emptyBefore = await p.$$eval(".dt", fs => fs.every(f => !f.value));
    await p.click(f + "button[type=submit]");
    out.emptyInvalid = await p.getAttribute(f + "input[name=name]", "aria-invalid");

    // 2. text fields
    await p.fill(f + "input[name=name]", "Ana Prueba");
    await p.fill(f + "input[name=email]", "ana@example.com");
    await p.fill(f + "input[name=phone]", "+34 600 000 000");
    await p.selectOption(f + "select[name=guests]", "3");

    // 3. dates with the range picker: arrival, a too-short departure (refused), a valid one
    await p.click(f + ".dt[data-k=a]");
    await p.waitForSelector(".picker[open]");
    await p.click(`.pk-months [data-d="${day(20)}"]`);
    await p.click(`.pk-months [data-d="${day(25)}"]`);
    out.shortMsg = await p.textContent(".pk-hint");
    out.shortTo = await p.inputValue(f + "input[name=to]");
    await p.click(`.pk-months [data-d="${day(40)}"]`);
    await p.waitForSelector(".picker:not([open])", { state: "attached", timeout: 3000 });
    out.picked = { from: await p.inputValue(f + "input[name=from]"), to: await p.inputValue(f + "input[name=to]") };
    out.heroShows = await p.$$eval(".search .dt", fs => fs.map(f => f.value));
    out.emptyAfter = await p.$$eval(".dt", fs => fs.some(f => !f.value));

    // 4. type, message, consent, send
    await p.selectOption(f + "select[name=type]", { index: 1 });
    await p.fill(f + "textarea[name=message]", "Somos dos adultos y un niño.");
    await p.check(f + "input[name=consent]");
    out.postsBefore = posts.length;
    await p.click(f + "button[type=submit]");
    await p.waitForSelector(".done", { timeout: 10000 });
    out.done = await p.textContent(".done h3");
    out.expect = { from: day(20), to: day(40) };

    out.overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  } catch (e) {
    out.failed = e.message;
  } finally {
    await b.close();
    process.stdout.write(JSON.stringify(out));
  }
})();

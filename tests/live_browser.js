// Helper for test_live.py: send the request form from the built page to the REAL Apps Script, in test mode.
// Nothing is mocked: the page, the network call and the script are real; the script mails only the owners (PRUEBA).
// usage: node tests/live_browser.js URL EMAIL NIGHTS   → prints JSON with what happened
const { chromium, devices } = require("playwright");
const [url, email, nights] = process.argv.slice(2);

(async () => {
  const b = await chromium.launch();
  const errors = [], out = { errors };
  try {
    const ctx = await b.newContext({ ...devices["iPhone 13"] });
    await ctx.addInitScript(() => localStorage.setItem("consent", "no"));
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));
    p.on("response", r => { if (/script\.google/.test(r.url()) && r.request().method() === "POST") out.postStatus = r.status(); });
    await p.goto(url);
    await p.waitForFunction(() => !document.querySelector(".cal-status")?.textContent.includes("…"), null, { timeout: 20000 })
      .catch(() => {});
    out.calStatus = (await p.textContent(".cal-status")) || "";
    const f = ".form ";
    await p.fill(f + "input[name=name]", "Prueba automática");
    await p.fill(f + "input[name=email]", email);
    await p.selectOption(f + "select[name=guests]", "2");
    // dates with the real range picker: the first free stretch about half a year ahead (real busy days skipped)
    await p.click(f + ".dt[data-k=a]");
    await p.waitForSelector(".picker[open]");
    const [d1, d2] = await p.evaluate(n => {
      const days = [...document.querySelectorAll(".pk-months .d[data-d]")];
      for (let i = 150; i + n < days.length; i++) {
        if (days.slice(i, i + n + 1).every(d => !d.classList.contains("busy") && !d.classList.contains("past"))) {
          return [days[i].dataset.d, days[i + n].dataset.d];
        }
      }
      return [null, null];
    }, Number(nights));
    out.picked = [d1, d2];
    for (const d of [d1, d2]) {
      const el = p.locator(`.pk-months [data-d="${d}"]`);
      await el.scrollIntoViewIfNeeded();
      await el.click();
    }
    await p.waitForSelector(".picker:not([open])", { state: "attached", timeout: 3000 });
    out.sentDates = { from: await p.inputValue(f + "input[name=from]"), to: await p.inputValue(f + "input[name=to]") };
    await p.evaluate(() => {  // test mode: the script mails only the owners, marked PRUEBA
      const t = document.createElement("input"); t.type = "hidden"; t.name = "test"; t.value = "1";
      document.querySelector(".form").append(t);
    });
    await p.selectOption(f + "select[name=type]", { index: 1 });
    await p.fill(f + "textarea[name=message]", "Prueba de punta a punta desde GitHub Actions. Se puede borrar.");
    await p.check(f + "input[name=consent]");
    await p.waitForTimeout(3500);  // the script drops forms sent faster than a person could
    await p.click(f + "button[type=submit]");
    await p.waitForSelector(".done, .form-msg.err:not(:empty)", { timeout: 30000 });
    out.done = await p.$eval(".done h3", h => h.textContent).catch(() => null);
    out.error = await p.$eval(".form-msg", m => m.textContent).catch(() => null);
  } catch (e) {
    out.failed = e.message;
  } finally {
    await b.close();
    process.stdout.write(JSON.stringify(out));
  }
})();

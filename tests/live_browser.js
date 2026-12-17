// Helper for test_live.py: send the request form from the built page to the REAL Apps Script, in test mode.
// Nothing is mocked: the page, the network call and the script are real; the script mails only the owners (PRUEBA).
// usage: node tests/live_browser.js URL EMAIL FROM TO   → prints JSON with what happened
const { chromium, devices } = require("playwright");
const [url, email, from, to] = process.argv.slice(2);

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
    await p.evaluate(([a, b]) => {  // the picker itself is covered by form_browser.js
      const form = document.querySelector(".form");
      form.elements.from.value = a; form.elements.to.value = b;
      const t = document.createElement("input"); t.type = "hidden"; t.name = "test"; t.value = "1"; form.append(t);
    }, [from, to]);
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

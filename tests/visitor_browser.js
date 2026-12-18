// Helper for test_visitor.py: a first-time visitor on a phone, start to finish.
// Lands on the site root, reads, looks at photos, picks dates around a busy week, sends a request,
// switches language and opens the legal and guest pages. Records anything a visitor would notice:
// script errors, broken images, missing files, sideways scrolling.
// The Apps Script endpoint is faked: one busy week, POST answers ok. Nothing leaves the machine.
// usage: node tests/visitor_browser.js BASE_URL   → prints JSON with what happened
const { chromium, devices } = require("playwright");
const [base] = process.argv.slice(2);
const pad = n => String(n).padStart(2, "0");
const day = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const BUSY = [day(25), day(32)];  // nights 25..31 taken (check-out style end)

(async () => {
  const b = await chromium.launch();
  const errors = [], missing = [], posts = [], out = { errors, missing, posts, steps: {} };
  const S = out.steps;
  try {
    const ctx = await b.newContext({ ...devices["iPhone 13"], locale: "es-ES" });
    await ctx.route(url => !url.href.startsWith(base), route => {
      if (route.request().method() === "POST") {
        posts.push(JSON.parse(route.request().postData()));
        return route.fulfill({ contentType: "application/json", body: '{"ok":true}' });
      }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ busy: [BUSY] }) });
    });
    // The analytics beacon (ADR 0013) is a script: answer it with empty JS, not the JSON stub.
    await ctx.route("https://static.cloudflareinsights.com/**", route =>
      route.fulfill({ contentType: "application/javascript", body: "" }));
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));
    p.on("response", r => { if (r.url().startsWith(base) && r.status() >= 400) missing.push(`${r.status()} ${r.url()}`); });
    const overflow = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const brokenImgs = () => p.$$eval("img", is => is.filter(i => i.complete && i.loading !== "lazy" && !i.naturalWidth).map(i => i.src));

    // 1. arrives at the bare address: lands in Spanish, sees the cookie notice, accepts
    await p.goto(base);
    await p.waitForURL(/\/es\/$/, { timeout: 5000 });
    S.landed = new URL(p.url()).pathname;
    S.cookie = await p.isVisible(".cookie");
    await p.click(".cookie-yes");
    S.h1 = (await p.textContent("h1")).trim();
    S.heroLoaded = await p.$eval(".hero-media img", i => i.complete && i.naturalWidth > 0);
    S.mapsLink = await p.getAttribute(".hero a.pill", "href");

    // 2. scrolls the whole page: every image loads, the booking bar shows up
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } });
    await p.waitForTimeout(500);
    await p.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 8000 }).catch(() => {});
    S.notLoaded = await p.$$eval("main img:not(dialog img)", is => is.filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.currentSrc || i.src));
    S.allImagesLoaded = S.notLoaded.length === 0;
    await p.evaluate(() => document.querySelector("#fotos").scrollIntoView({ behavior: "instant" }));
    await p.waitForTimeout(400);
    S.bookingBar = await p.$eval(".mbar", m => m.classList.contains("on"));
    S.overflowHome = await overflow();

    // 3. back to the top, picks dates in the hero: the busy week is shown and can't be crossed
    await p.evaluate(() => scrollTo(0, 0));
    await p.click(".search .dt[data-k=a]");
    await p.waitForSelector(".picker[open]");
    S.busyShown = await p.$eval(`.pk-months [data-d="${day(27)}"]`, e => e.classList.contains("busy"));
    await p.click(`.pk-months [data-d="${day(27)}"]`);  // a taken day: nothing happens
    S.busyIgnored = (await p.inputValue(".form input[name=from]")) === "";
    await p.click(`.pk-months [data-d="${day(5)}"]`);   // arrival
    S.crossBlocked = await p.$eval(`.pk-months [data-d="${day(40)}"]`, e => !e.classList.contains("end-ok"));
    S.checkoutOnBusyStart = await p.$eval(`.pk-months [data-d="${day(25)}"]`, e => e.classList.contains("end-ok"));
    await p.click(`.pk-months [data-d="${day(20)}"]`);  // departure, 15 days later
    await p.waitForSelector(".picker:not([open])", { state: "attached", timeout: 3000 });
    S.heroDates = await p.$$eval(".search .dt", fs => fs.map(f => f.value));
    await p.selectOption(".search select[name=guests]", "4");
    await p.click(".search button[type=submit]");
    S.formInView = await p.waitForFunction(() => { const r = document.querySelector("#solicitar").getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, null, { timeout: 5000 }).then(() => true, () => false);
    S.carried = { from: await p.inputValue(".form input[name=from]"), to: await p.inputValue(".form input[name=to]"),
                  guests: await p.inputValue(".form select[name=guests]") };

    // 4. sends the request
    await p.fill(".form input[name=name]", "Visitante Nuevo");
    await p.fill(".form input[name=email]", "nuevo@example.com");
    await p.check(".form input[name=consent]");
    await p.click(".form button[type=submit]");
    await p.waitForSelector(".done", { timeout: 10000 });
    S.sent = true;

    // 5. switches to English, then opens the legal page and the guest area
    await p.click('.bar .langs a[data-lang="en"]');
    await p.waitForURL(/\/en\/$/);
    S.enLang = await p.getAttribute("html", "lang");
    S.enH1 = (await p.textContent("h1")).trim();
    for (const [k, path, sel] of [["privacy", "es/privacidad/", "h1"], ["guest", "es/huespedes/", "input[name=password]"]]) {
      await p.goto(base + path);
      S[k] = { ok: await p.isVisible(sel), overflow: await overflow(), broken: await brokenImgs() };
    }
  } catch (e) {
    out.failed = e.message;
  } finally {
    await b.close();
    out.expect = { from: day(5), to: day(20) };
    process.stdout.write(JSON.stringify(out));
  }
})();

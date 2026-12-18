// Helper for test_site.py: the public page's widgets in a headless phone browser.
// Nothing leaves the machine: requests to other hosts are answered locally.
// usage: node tests/site_browser.js BASE_URL LANG...   → prints JSON with what happened
const { chromium, devices } = require("playwright");
const [base, ...langs] = process.argv.slice(2);

(async () => {
  const b = await chromium.launch();
  const errors = [], out = { errors, pages: {} };
  try {
    const ctx = await b.newContext({ ...devices["iPhone 13"] });
    await ctx.route(url => !url.href.startsWith(base), route =>
      route.fulfill({ contentType: "application/json", body: '{"busy":[]}' }));
    // The analytics beacon (ADR 0013) is a script: answer it with empty JS, not the JSON stub.
    await ctx.route("https://static.cloudflareinsights.com/**", route =>
      route.fulfill({ contentType: "application/javascript", body: "" }));
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));

    for (const l of langs) {  // every language loads without script errors and shows its own text
      await p.goto(`${base}${l}/`);
      out.pages[l] = { lang: await p.getAttribute("html", "lang"), h1: (await p.textContent("h1")).trim() };
    }
    await p.goto(`${base}${langs[0]}/`);

    // cookie notice: shown on the first visit, hidden after a choice, choice remembered
    out.cookieShown = await p.isVisible(".cookie");
    await p.click(".cookie-yes");
    out.cookieHidden = !(await p.isVisible(".cookie"));
    out.consent = await p.evaluate(() => localStorage.getItem("consent"));
    await p.reload();
    out.cookieAfterReload = await p.isVisible(".cookie");

    // gallery lightbox: opens on the photo, next/prev change the photo, close button closes it
    const shots = await p.$$(".gallery button");
    out.photos = shots.length;
    await shots[0].scrollIntoViewIfNeeded();
    await shots[0].click();
    out.lbOpen = await p.$eval(".lightbox", d => d.open);
    const first = await p.getAttribute(".lightbox img", "src");
    await p.click(".lb-next");
    out.lbNext = (await p.getAttribute(".lightbox img", "src")) !== first;
    await p.click(".lb-prev");
    out.lbBack = (await p.getAttribute(".lightbox img", "src")) === first;
    await p.click(".lb-close");
    out.lbClosed = !(await p.$eval(".lightbox", d => d.open));

    // map: only a photo until asked, then the Google Maps iframe
    out.mapBefore = await p.$$eval(".map iframe", f => f.length);
    await p.click(".map-load");
    out.mapAfter = await p.$$eval(".map iframe", f => f.map(x => new URL(x.src).host));

    // language link remembers the choice only with consent
    await p.click(`.foot .langs a[data-lang="${langs[1]}"]`);
    await p.waitForURL(`**/${langs[1]}/`);
    out.langStored = await p.evaluate(() => localStorage.getItem("lang"));

    out.overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  } catch (e) {
    out.failed = e.message;
  } finally { await b.close(); }
  process.stdout.write(JSON.stringify(out));
})();

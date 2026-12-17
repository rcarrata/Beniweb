(() => {
  "use strict";
  const S = window.SITE, T = S.t;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* header border on scroll */
  const bar = $(".bar");
  const onScroll = () => bar.classList.toggle("scrolled", scrollY > 8);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  /* mobile booking bar: shown once the hero search is off screen, hidden at the form
     and while the cookie notice is open */
  const mbar = $(".mbar"), watch = [$(".hero .search"), $("#solicitar")].filter(Boolean);
  if (mbar && "IntersectionObserver" in window) {
    const seen = new Map(watch.map(el => [el, true]));
    const sync = () => {
      const on = ![...seen.values()].some(Boolean) && ($(".cookie")?.hidden ?? true);
      mbar.classList.toggle("on", on);
      mbar.setAttribute("aria-hidden", on ? "false" : "true");
      $("a", mbar).tabIndex = on ? 0 : -1;
    };
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => seen.set(e.target, e.isIntersecting)); sync();
    }, { threshold: 0 });
    watch.forEach(el => io.observe(el));
    const c = $(".cookie"); if (c) new MutationObserver(sync).observe(c, { attributes: true, attributeFilter: ["hidden"] });
  }

  /* footer share: native share sheet on phones, copy the link elsewhere */
  $$(".share").forEach(b => b.addEventListener("click", async () => {
    const url = b.dataset.url, title = b.dataset.title, label = $("span", b), was = label.textContent;
    try {
      if (navigator.share) { await navigator.share({ title, url }); return; }
      await navigator.clipboard.writeText(url);
      label.textContent = b.dataset.done; setTimeout(() => { label.textContent = was; }, 2000);
    } catch (e) { /* share cancelled */ }
  }));

  /* cookie / storage notice. Only technical storage exists; the language is remembered only after "accept". */
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    put: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
    drop: k => { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const notice = $(".cookie");
  const choose = yes => {
    store.put("consent", yes ? "yes" : "no");
    if (!yes) store.drop("lang");
    if (notice) notice.hidden = true;
    const st = $(".cookie-status"); if (st) st.textContent = SITE.c.saved;
  };
  if (notice) {
    if (!store.get("consent")) notice.hidden = false;
    $(".cookie-yes", notice).onclick = () => choose(true);
    $(".cookie-no", notice).onclick = () => choose(false);
  }
  $(".cookie-change")?.addEventListener("click", () => {
    store.drop("consent");
    if (notice) { notice.hidden = false; $(".cookie-yes", notice).focus(); }
  });

  /* remember chosen language (only with consent) */
  $$("[data-lang]").forEach(a => a.addEventListener("click", () => {
    if (store.get("consent") === "yes") store.put("lang", a.dataset.lang);
  }));

  /* lightbox */
  const lb = $(".lightbox");
  if (lb && lb.showModal) {
    const items = $$(".gallery button").map(b => {
      const img = $("img", b);
      return { src: img.dataset.full, cap: b.getAttribute("aria-label") };
    });
    const lbImg = $("img", lb), lbCap = $("figcaption", lb);
    let cur = 0;
    const show = i => {
      cur = (i + items.length) % items.length;
      lbImg.src = items[cur].src; lbImg.alt = items[cur].cap;
      lbCap.textContent = `${items[cur].cap} · ${cur + 1}/${items.length}`;
    };
    $$(".gallery button").forEach((b, i) => b.addEventListener("click", () => { show(i); lb.showModal(); }));
    $(".lb-close", lb).onclick = () => lb.close();
    $(".lb-prev", lb).onclick = () => show(cur - 1);
    $(".lb-next", lb).onclick = () => show(cur + 1);
    lb.addEventListener("click", e => { if (e.target === lb || e.target.tagName === "FIGURE") lb.close(); });
    lb.addEventListener("keydown", e => {
      if (e.key === "ArrowLeft") show(cur - 1);
      if (e.key === "ArrowRight") show(cur + 1);
    });
    let x0 = null;
    lb.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener("touchend", e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1));
    });
  }

  /* map: load the iframe only on request */
  const map = $(".map");
  $(".map-load")?.addEventListener("click", e => {
    const f = document.createElement("iframe");
    f.src = map.dataset.src; f.title = "OpenStreetMap"; f.loading = "lazy";
    $(".map-photo", map).replaceWith(f);
    e.currentTarget.remove();
  });

  /* ---------- availability calendar ---------- */
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayIso = iso(today);

  const form = $(".form");
  if (!form) return; // pages without the request form (e.g. guest area)
  const inFrom = form.elements.from, inTo = form.elements.to;
  inFrom.min = inTo.min = todayIso;

  let busy = new Set();          // ISO dates of taken nights
  let pickA = null, pickB = null; // ISO strings
  let offset = 0;                // first visible month, relative to now
  const MAX = 18;
  const monthsEl = $(".cal-months"), status = $(".cal-status");
  const prevBtn = $(".cal-prev"), nextBtn = $(".cal-next");
  const fmtMonth = new Intl.DateTimeFormat(T.lang, { month: "long", year: "numeric" });
  const fmtDay = new Intl.DateTimeFormat(T.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  function render() {
    monthsEl.textContent = "";
    for (let k = 0; k < 2; k++) {
      const first = new Date(today.getFullYear(), today.getMonth() + offset + k, 1);
      const m = document.createElement("div"); m.className = "m";
      const h = document.createElement("h4"); const mt = fmtMonth.format(first); h.textContent = mt.charAt(0).toUpperCase() + mt.slice(1); m.append(h);
      const g = document.createElement("div"); g.className = "m-grid";
      T.weekdays.forEach(w => { const c = document.createElement("span"); c.className = "wd"; c.textContent = w; g.append(c); });
      const lead = (first.getDay() + 6) % 7;
      for (let i = 0; i < lead; i++) g.append(document.createElement("span"));
      const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      for (let d = 1; d <= days; d++) {
        const date = new Date(first.getFullYear(), first.getMonth(), d), id = iso(date);
        const b = document.createElement("button");
        b.type = "button"; b.className = "d"; b.textContent = d; b.dataset.d = id;
        let label = fmtDay.format(date);
        if (id < todayIso) { b.classList.add("past"); b.tabIndex = -1; }
        else if (busy.has(id)) { b.classList.add("busy"); label += ` · ${T.legend_busy}`; }
        if (id === pickA || id === pickB) b.classList.add("sel");
        else if (pickA && pickB && id > pickA && id < pickB) b.classList.add("in");
        b.setAttribute("aria-label", label);
        g.append(b);
      }
      m.append(g); monthsEl.append(m);
    }
    prevBtn.disabled = offset <= 0;
    nextBtn.disabled = offset >= MAX - 2;
  }

  monthsEl.addEventListener("click", e => {
    const b = e.target.closest(".d"); if (!b || b.classList.contains("past")) return;
    const id = b.dataset.d;
    if (!pickA || pickB || id <= pickA) {
      if (busy.has(id)) return;
      pickA = id; pickB = null;
    } else {
      pickB = id;
    }
    inFrom.value = pickA || ""; inTo.value = pickB || "";
    checkRange(); render();
    if (pickA && pickB) { const r = monthsEl.querySelector(`[data-d="${id}"]`); r && r.focus(); }
  });
  prevBtn.onclick = () => { offset = Math.max(0, offset - 1); render(); };
  nextBtn.onclick = () => { offset = Math.min(MAX - 2, offset + 1); render(); };

  [inFrom, inTo].forEach(inp => inp.addEventListener("change", () => {
    pickA = inFrom.value || null; pickB = inTo.value || null;
    if (pickA) {
      const a = parse(pickA);
      const o = (a.getFullYear() - today.getFullYear()) * 12 + a.getMonth() - today.getMonth();
      offset = Math.min(Math.max(0, o), MAX - 2);
    }
    if (pickA) inTo.min = plusMin(pickA);
    checkRange(); render();
  }));

  const days = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const plusMin = a => { const d = parse(a); d.setDate(d.getDate() + S.min); return iso(d); };
  function overlapsBusy(a, b) {
    for (let d = parse(a); iso(d) < b; d.setDate(d.getDate() + 1)) if (busy.has(iso(d))) return true;
    return false;
  }
  const msg = $(".form-msg");
  function say(text, err) { msg.textContent = text || ""; msg.classList.toggle("err", !!err); }
  function checkRange() {
    if (pickA && pickB && pickB <= pickA) { say(T.err_dates, true); return false; }
    if (pickA && pickB && days(pickA, pickB) < S.min) { say(T.err_min.replace("{n}", S.min), true); return false; }
    if (pickA && pickB && overlapsBusy(pickA, pickB)) { say(T.err_busy, false); return true; }
    say(""); return true;
  }

  /* hero search bar: carry dates and guests into the request form */
  const search = $(".search");
  if (search) {
    search.elements.from.min = search.elements.to.min = todayIso;
    search.elements.from.addEventListener("change", () => { const f = search.elements.from.value; search.elements.to.min = f ? plusMin(f) : todayIso; });
    search.addEventListener("submit", e => {
      e.preventDefault();
      const s = search.elements;
      if (s.from.value) inFrom.value = s.from.value;
      if (s.to.value) inTo.value = s.to.value;
      form.elements.guests.value = s.guests.value;
      inFrom.dispatchEvent(new Event("change"));
      $("#solicitar").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      setTimeout(() => form.elements.name.focus({ preventScroll: true }), 600);
    });
  }

  render();
  if (S.endpoint) {
    fetch(`${S.endpoint}?action=busy`, { method: "GET" })
      .then(r => r.json())
      .then(j => {
        (j.busy || []).forEach(([a, b]) => {
          for (let d = parse(a); iso(d) < b; d.setDate(d.getDate() + 1)) busy.add(iso(d));
        });
        status.textContent = ""; render();
      })
      .catch(() => { status.textContent = T.cal_offline; });
  } else {
    status.textContent = "";
  }

  /* ---------- request form ---------- */
  const started = Date.now();
  form.addEventListener("submit", async e => {
    e.preventDefault();
    let ok = true;
    $$("input[required], select[required]", form).forEach(f => {
      const bad = f.type === "checkbox" ? !f.checked : !f.value.trim() || (f.type === "email" && !/^\S+@\S+\.\S+$/.test(f.value));
      f.setAttribute("aria-invalid", bad ? "true" : "false");
      if (bad && ok) { f.focus(); ok = false; }
    });
    if (!ok) return;
    pickA = inFrom.value; pickB = inTo.value;
    if (!checkRange() || msg.classList.contains("err")) return;

    const btn = $("button[type=submit]", form);
    const data = Object.fromEntries(new FormData(form));
    data.lang = T.lang; data.elapsed = Date.now() - started; data.page = location.href;
    btn.disabled = true; btn.textContent = T.f_sending; say("");
    try {
      if (!S.endpoint) throw new Error("no endpoint");
      const r = await fetch(S.endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(data)
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "failed");
      const done = document.createElement("div");
      done.className = "done"; done.setAttribute("role", "status"); done.tabIndex = -1;
      const h = document.createElement("h3"); h.textContent = T.ok_title;
      const p = document.createElement("p"); p.textContent = T.ok_body;
      done.append(h, p); form.replaceWith(done); done.focus();
    } catch (err) {
      say(T.err_body, true);
      btn.disabled = false; btn.textContent = T.f_submit;
    }
  });
})();

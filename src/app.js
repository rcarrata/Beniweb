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

  /* ---------- availability calendar + range picker ----------
     One booking range for the whole page (hero search, picker dialog, inline calendar, form).
     First tap = arrival; the next tap at least S.min days later = departure (like airline and
     hotel sites). Earlier days restart the selection; days too close are greyed out; a
     departure can't jump over a taken night. */
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayIso = iso(today);

  const form = $(".form");
  if (!form) return; // pages without the request form (e.g. guest area)
  const inFrom = form.elements.from, inTo = form.elements.to; // hidden ISO values

  let busy = new Set();          // ISO dates of taken nights
  let pickA = null, pickB = null; // ISO strings
  let offset = 0;                // first month of the inline calendar, relative to now
  const MAX = 18;
  const monthsEl = $(".cal-months"), status = $(".cal-status");
  const prevBtn = $(".cal-prev"), nextBtn = $(".cal-next");
  const fmtMonth = new Intl.DateTimeFormat(T.lang, { month: "long", year: "numeric" });
  const fmtDay = new Intl.DateTimeFormat(T.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const fmtShort = new Intl.DateTimeFormat(T.lang, { day: "numeric", month: "short", year: "numeric" });
  const days = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const plusMin = a => { const d = parse(a); d.setDate(d.getDate() + S.min); return iso(d); };
  // last possible departure after arrival a: the first taken night after it (check-out that morning)
  const lastEnd = a => { const d = parse(a); for (let i = 0; i < 400; i++) { d.setDate(d.getDate() + 1); if (busy.has(iso(d))) return iso(d); } return null; };
  const canEnd = id => pickA && !pickB && id >= plusMin(pickA) && (!lastEnd(pickA) || id <= lastEnd(pickA));

  function month(first) {
    const m = document.createElement("div"); m.className = "m";
    const h = document.createElement("h4"); const mt = fmtMonth.format(first); h.textContent = mt.charAt(0).toUpperCase() + mt.slice(1); m.append(h);
    const g = document.createElement("div"); g.className = "m-grid";
    T.weekdays.forEach(w => { const c = document.createElement("span"); c.className = "wd"; c.textContent = w; g.append(c); });
    const lead = (first.getDay() + 6) % 7;
    for (let i = 0; i < lead; i++) g.append(document.createElement("span"));
    const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const choosingEnd = pickA && !pickB, minEnd = choosingEnd && plusMin(pickA), maxEnd = choosingEnd && lastEnd(pickA);
    for (let d = 1; d <= n; d++) {
      const date = new Date(first.getFullYear(), first.getMonth(), d), id = iso(date);
      const b = document.createElement("button");
      b.type = "button"; b.className = "d"; b.textContent = d; b.dataset.d = id;
      let label = fmtDay.format(date);
      if (id < todayIso) { b.classList.add("past"); b.tabIndex = -1; }
      else if (busy.has(id) && !(choosingEnd && id === maxEnd)) { b.classList.add("busy"); label += ` · ${T.legend_busy}`; }
      else if (choosingEnd && id > pickA && id < minEnd) b.classList.add("short");
      else if (choosingEnd && id >= minEnd && (!maxEnd || id <= maxEnd)) b.classList.add("end-ok");
      if (id === pickA) b.classList.add("sel", ...(pickB ? ["a"] : []));
      if (id === pickB) b.classList.add("sel", "z");
      else if (pickA && pickB && id > pickA && id < pickB) b.classList.add("in");
      b.setAttribute("aria-label", label);
      if (id === pickA || id === pickB) b.setAttribute("aria-pressed", "true");
      g.append(b);
    }
    m.append(g); return m;
  }

  const picker = $(".picker"), pkMonths = $(".pk-months"), pkHint = $(".pk-hint"), pkSum = $(".pk-sum");
  const fields = $$(".dt");
  function render() {
    monthsEl.textContent = "";
    for (let k = 0; k < 2; k++) monthsEl.append(month(new Date(today.getFullYear(), today.getMonth() + offset + k, 1)));
    prevBtn.disabled = offset <= 0;
    nextBtn.disabled = offset >= MAX - 2;
    if (picker && picker.open) {
      const top = pkMonths.scrollTop; pkMonths.textContent = "";
      for (let k = 0; k < 12; k++) pkMonths.append(month(new Date(today.getFullYear(), today.getMonth() + k, 1)));
      pkMonths.scrollTop = top;
      pkHint.classList.remove("warn");
      pkHint.textContent = !pickA ? T.pick_from : !pickB ? T.pick_to.replace("{n}", S.min) : "";
      pkSum.textContent = pickA && pickB ? `${fmtShort.format(parse(pickA))} → ${fmtShort.format(parse(pickB))} · ${T.nights.replace("{n}", days(pickA, pickB))}` : "";
    }
    // every date field on the page shows the same range
    inFrom.value = pickA || ""; inTo.value = pickB || "";
    fields.forEach(f => {
      const v = f.dataset.k === "a" ? pickA : pickB;
      f.value = v ? fmtShort.format(parse(v)) : "";
      if (v) f.removeAttribute("aria-invalid");
    });
  }

  function pick(id, b) {
    if (canEnd(id)) { pickB = id; checkRange(); render(); if (picker?.open) setTimeout(() => picker.close(), 350); return; }
    if (pickA && !pickB && id > pickA && id < plusMin(pickA)) {
      if (picker?.open) { pkHint.textContent = T.pick_short.replace("{n}", S.min); pkHint.classList.add("warn"); }
      else say(T.err_min.replace("{n}", S.min), true);
      return;
    }
    if (b.classList.contains("busy")) return;
    pickA = id; pickB = null; say(""); render();
  }
  const onDay = e => { const b = e.target.closest(".d"); if (b && !b.classList.contains("past")) pick(b.dataset.d, b); };
  monthsEl.addEventListener("click", onDay);
  pkMonths?.addEventListener("click", onDay);
  // desktop: preview the range under the pointer while choosing the departure
  const preview = e => {
    const box = e.currentTarget, b = e.target.closest(".d");
    $$(".in-hover", box).forEach(x => x.classList.remove("in-hover"));
    if (!b || !pickA || pickB || !canEnd(b.dataset.d)) return;
    $$(".d", box).forEach(x => { if (x.dataset.d > pickA && x.dataset.d < b.dataset.d) x.classList.add("in-hover"); });
  };
  [monthsEl, pkMonths].forEach(box => box?.addEventListener("pointerover", preview));
  prevBtn.onclick = () => { offset = Math.max(0, offset - 1); render(); };
  nextBtn.onclick = () => { offset = Math.min(MAX - 2, offset + 1); render(); };

  function openPicker(k) {
    if (!picker) return;
    if (k === "a" && pickA && pickB) { pickA = pickB = null; } // tapping arrival again starts over
    picker.showModal(); render();
    const target = pkMonths.querySelector(`[data-d="${pickA || todayIso}"]`);
    if (target) pkMonths.scrollTop = target.closest(".m").offsetTop - pkMonths.offsetTop;
  }
  fields.forEach(f => {
    f.addEventListener("click", () => openPicker(f.dataset.k));
    f.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") { e.preventDefault(); openPicker(f.dataset.k); } });
  });
  $(".pk-x")?.addEventListener("click", () => picker.close());
  $(".pk-done")?.addEventListener("click", () => picker.close());
  $(".pk-clear")?.addEventListener("click", () => { pickA = pickB = null; say(""); render(); });
  picker?.addEventListener("click", e => { if (e.target === picker) picker.close(); });
  picker?.addEventListener("close", () => {
    if (pickA) { const a = parse(pickA); offset = Math.min(Math.max(0, (a.getFullYear() - today.getFullYear()) * 12 + a.getMonth() - today.getMonth()), MAX - 2); }
    render();
  });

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

  /* hero search bar: dates are already shared; carry the guests and go to the form */
  const search = $(".search");
  if (search) {
    search.addEventListener("submit", e => {
      e.preventDefault();
      form.elements.guests.value = search.elements.guests.value;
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

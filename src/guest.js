/* Guest area: unlocks src/guest/vault.json in the browser (Web Crypto) and renders it.
   Vault format and tool: tools/guest_vault.py. Decision: docs/adr/0007. */
(() => {
  "use strict";
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const subtle = (typeof crypto !== "undefined" && crypto.subtle) || null;

  /* Returns the raw data key (ArrayBuffer) or throws. */
  async function unlock(vault, user, password) {
    const u = vault.users[String(user || "").trim().toLowerCase()];
    if (!u) throw new Error("auth");
    const base = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    const kek = await subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(u.salt), iterations: vault.iter },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    try { return await subtle.decrypt({ name: "AES-GCM", iv: b64(u.iv) }, kek, b64(u.key)); }
    catch (e) { throw new Error("auth"); }
  }

  async function openData(vault, rawKey) {
    const dek = await subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
    const plain = await subtle.decrypt({ name: "AES-GCM", iv: b64(vault.iv) }, dek, b64(vault.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  if (typeof module !== "undefined") module.exports = { unlock, openData, toB64, b64 };
  if (typeof document === "undefined") return;

  /* ---------- page ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const root = $(".guest"); if (!root) return;
  const T = window.SITE.g, lang = window.SITE.t.lang;
  const loginBox = $(".guest-login", root), content = $(".guest-content", root);
  const form = $("form", loginBox), msg = $(".form-msg", loginBox), btn = $("button[type=submit]", form);
  const KEY = "guest-key";
  let vault = null;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = name => { const t = document.createElement("template"); t.innerHTML = `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`; return t.content.firstChild; };
  const pick = v => (v && typeof v === "object" && !Array.isArray(v)) ? (v[lang] ?? v.es ?? Object.values(v)[0]) : v;
  const digits = s => String(s).replace(/[^\d+]/g, "");

  function action(href, label, ic, primary) {
    const a = el("a", "btn " + (primary ? "" : "btn-ghost") + " btn-sm");
    a.href = href; a.append(icon(ic), document.createTextNode(label));
    if (href.startsWith("http")) { a.target = "_blank"; a.rel = "noopener"; }
    return a;
  }

  function render(data) {
    content.textContent = "";
    const head = el("div", "guest-head");
    const h = el("p", "guest-welcome", T.welcome); h.tabIndex = -1;
    const out = el("button", "btn btn-ghost btn-sm", T.logout); out.type = "button";
    out.prepend(icon("logout"));
    out.onclick = () => { try { sessionStorage.removeItem(KEY); } catch (e) {} location.reload(); };
    head.append(h, out);
    content.append(head);
    const intro = pick(data.intro); if (intro) content.append(el("p", "body-lg", intro));

    if (data.contacts?.length) {
      content.append(el("h2", "g-title", T.contacts));
      const grid = el("div", "g-contacts");
      data.contacts.forEach(c => {
        const card = el("div", "card g-contact");
        card.append(el("strong", "g-name", c.name));
        if (pick(c.role)) card.append(el("span", "g-role", pick(c.role)));
        const line = (text, href) => { const a = el("a", "g-line", text); a.href = href; card.append(a); };
        if (c.phone) line(c.phone, "tel:" + digits(c.phone));
        if (c.email) line(c.email, "mailto:" + c.email);
        const acts = el("div", "g-actions");
        if (c.phone) acts.append(action("tel:" + digits(c.phone), T.call, "phone", true));
        if (c.phone && c.whatsapp !== false) acts.append(action("https://wa.me/" + digits(c.phone).replace("+", ""), T.whatsapp, "chat"));
        if (c.email) acts.append(action("mailto:" + c.email, T.email, "mail"));
        card.append(acts); grid.append(card);
      });
      content.append(grid);
    }

    if (data.items?.length) {
      content.append(el("h2", "g-title", T.info));
      const list = el("ul", "g-items card");
      data.items.forEach(it => {
        const li = el("li");
        li.append(icon(it.icon || "info"));
        const body = el("div");
        body.append(el("span", "g-label", pick(it.label)));
        const val = pick(it.value);
        if (it.href) { const a = el("a", "g-value", val); a.href = it.href; if (it.href.startsWith("http")) { a.target = "_blank"; a.rel = "noopener"; } body.append(a); }
        else body.append(el("span", "g-value", val));
        li.append(body);
        if (it.copy !== false && navigator.clipboard) {
          const cp = el("button", "g-copy", T.copy); cp.type = "button";
          cp.onclick = async () => { try { await navigator.clipboard.writeText(val); cp.textContent = T.copied; setTimeout(() => cp.textContent = T.copy, 1600); } catch (e) {} };
          li.append(cp);
        }
        list.append(li);
      });
      content.append(list);
    }

    const notes = pick(data.notes);
    if (notes?.length) {
      content.append(el("h2", "g-title", T.notes));
      const ul = el("ul", "g-notes");
      notes.forEach(n => { const li = el("li"); li.append(icon("check"), document.createTextNode(n)); ul.append(li); });
      content.append(ul);
    }
    loginBox.hidden = true; content.hidden = false;
    h.focus();
  }

  async function getVault() {
    if (!vault) vault = await (await fetch(root.dataset.vault, { cache: "no-cache" })).json();
    return vault;
  }

  async function resume() {
    let k = null; try { k = sessionStorage.getItem(KEY); } catch (e) {}
    if (!k) return;
    try { render(await openData(await getVault(), b64(k).buffer)); }
    catch (e) { try { sessionStorage.removeItem(KEY); } catch (_) {} }
  }

  $(".pw-toggle", form)?.addEventListener("click", e => {
    const p = form.elements.password, show = p.type === "password";
    p.type = show ? "text" : "password"; e.currentTarget.setAttribute("aria-pressed", String(show));
  });

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!subtle) { msg.textContent = T.unsupported; msg.className = "form-msg err"; return; }
    btn.disabled = true; const label = btn.textContent; btn.textContent = T.checking; msg.textContent = "";
    try {
      const v = await getVault();
      const key = await unlock(v, form.elements.user.value, form.elements.password.value);
      const data = await openData(v, key);
      try { sessionStorage.setItem(KEY, toB64(key)); } catch (_) {}
      form.reset(); render(data);
    } catch (err) {
      msg.textContent = err.message === "auth" ? T.error : T.unsupported; msg.className = "form-msg err";
      form.elements.password.select();
    } finally { btn.disabled = false; btn.textContent = label; }
  });

  if (!subtle) { msg.textContent = T.unsupported; msg.className = "form-msg err"; }
  resume();
})();

"""Site checks. Run with:  python3 -m pytest -q"""
import json
import os
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import build  # noqa: E402

SRC = ROOT / "src"
SITE, LANGS = build.load_site(SRC)
BASE = next(t for t in LANGS if t["path"] == SITE["default_language"])


@pytest.fixture(scope="session")
def out(tmp_path_factory):
    d = tmp_path_factory.mktemp("site")
    build.build(SRC, d)
    return d


def shape(x):
    """Structure of a JSON value: dict keys, list lengths, leaf types."""
    if isinstance(x, dict):
        return {k: shape(v) for k, v in x.items()}
    if isinstance(x, list):
        return [shape(v) for v in x]
    return type(x).__name__


# ---------- content ----------

@pytest.mark.parametrize("t", LANGS, ids=lambda t: t["path"])
def test_translation_has_same_keys_as_default(t):
    a, b = shape(BASE), shape(t)
    assert a == b, f"{t['path']}.json differs in structure from {BASE['path']}.json"


@pytest.mark.parametrize("t", LANGS, ids=lambda t: t["path"])
def test_no_empty_strings(t):
    def walk(x, path):
        if isinstance(x, dict):
            for k, v in x.items():
                walk(v, f"{path}.{k}")
        elif isinstance(x, list):
            for i, v in enumerate(x):
                walk(v, f"{path}[{i}]")
        elif isinstance(x, str) and path not in {".prices.rows[1][2]"}:
            assert x.strip() or path.endswith(("[2]", "[4]")), f"empty string at {path}"  # [2] unit, [4] price tag: optional
            assert not x.startswith("TODO"), f"untranslated text at {path}: {x}"
    walk(t, "")


def test_every_photo_exists_and_has_captions():
    for name, layout in SITE["photos"]:
        assert (SRC / "photos" / f"{name}.jpg").exists(), f"missing src/photos/{name}.jpg"
        assert layout in {"", "big", "wide", "tall"}, f"unknown layout {layout!r} for {name}"
        for t in LANGS:
            assert t["gallery"]["captions"].get(name), f"no caption for {name} in {t['path']}.json"
    names = [n for n, _ in SITE["photos"]]
    for key in ("hero_photo", "flat_photo", "community_photo", "location_photo"):
        assert SITE[key] in names, f"site.json {key} must be one of the gallery photos"


def test_every_page_has_strings_in_every_language():
    for page in build.discover_pages(SRC):
        for t in LANGS:
            p = t["pages"].get(page["id"])
            assert p and p.get("title") and p.get("description"), \
                f"{t['path']}.json needs pages.{page['id']}.title and .description"


def test_gallery_rows_fill_the_grid():
    area = {"": 2, "big": 8, "wide": 6, "tall": 4}  # 6-column grid, cells of 1 row
    total = sum(area[layout] for _, layout in SITE["photos"])
    assert total % 6 == 0, f"gallery leaves a gap: area {total} is not a multiple of 6 (see AGENTS.md › Photos)"


# ---------- built output ----------

class Collector(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs, self.imgs, self.h1, self.ids, self.html_lang = [], [], 0, [], None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html":
            self.html_lang = a.get("lang")
        if tag == "h1":
            self.h1 += 1
        if "id" in a:
            self.ids.append(a["id"])
        if tag == "img":
            self.imgs.append(a)
        for k in ("href", "src", "data-full"):
            if a.get(k):
                self.refs.append(a[k])
        if a.get("srcset") or a.get("imagesrcset"):
            for part in (a.get("srcset") or a.get("imagesrcset")).split(","):
                self.refs.append(part.strip().split(" ")[0])


def html_pages(out):
    return [p for p in out.rglob("index.html") if p.parent != out]


def test_build_makes_every_page_in_every_language(out):
    for page in build.discover_pages(SRC):
        for t in LANGS:
            assert (out / t["path"] / page["url_path"] / "index.html").exists()
    for f in ("index.html", "404.html", "sitemap.xml", "robots.txt", "app.js", "favicon.svg"):
        assert (out / f).exists(), f


def test_pages_are_well_formed(out):
    for f in html_pages(out):
        html = f.read_text()
        assert "{{" not in html and "{%" not in html, f"template leftovers in {f}"
        c = Collector()
        c.feed(html)
        assert c.h1 == 1, f"{f}: exactly one <h1> expected, found {c.h1}"
        assert c.html_lang, f"{f}: <html lang> missing"
        dupes = {i for i in c.ids if c.ids.count(i) > 1}
        assert not dupes, f"{f}: duplicate ids {dupes}"
        for img in (i for i in c.imgs if i.get("src")):  # the empty lightbox <img> is filled by JS
            assert img.get("alt"), f"{f}: image without alt text: {img.get('src')}"
            assert img.get("width") and img.get("height"), f"{f}: image without size: {img.get('src')}"


def test_internal_links_and_assets_resolve(out):
    for f in html_pages(out):
        c = Collector()
        c.feed(f.read_text())
        for ref in c.refs:
            u = urlsplit(ref)
            if u.scheme or ref.startswith(("#", "mailto:", "tel:")):
                continue
            target = (f.parent / u.path).resolve()
            if u.path.endswith("/") or u.path in ("", "./"):
                target = target / "index.html"
            assert target.exists(), f"{f.relative_to(out)} links to missing {ref}"


def test_page_weight_budget(out):
    for f in html_pages(out):
        assert f.stat().st_size < 70_000, f"{f} HTML is {f.stat().st_size} bytes (budget 70 KB)"
    hero = sorted((out / "img").glob(f"{SITE['hero_photo']}-*.webp"))
    fonts = sum(p.stat().st_size for p in (out / "fonts").iterdir())
    first_view = (out / "es" / "index.html").stat().st_size + hero[-1].stat().st_size + fonts + (out / "app.js").stat().st_size
    assert first_view < 700_000, f"first view weighs {first_view} bytes (budget 700 KB)"


def test_form_posts_to_configured_endpoint(out):
    html = (out / BASE["path"] / "index.html").read_text()
    cfg = json.loads(re.search(r"window\.SITE=(\{.*?\});</script>", html).group(1))
    assert cfg["endpoint"] == SITE["form_endpoint"]
    if SITE["form_endpoint"]:
        assert SITE["form_endpoint"].startswith("https://script.google.com/macros/s/")


def test_adding_a_page_is_just_a_template_and_strings(tmp_path):
    src = tmp_path / "src"
    shutil.copytree(SRC, src)
    (src / "pages" / "guia.html").write_text(
        '{% extends "base.html" %}{% block content %}<section class="sec"><h1>{{ p.title }}</h1>'
        '{{ img(site.hero_photo, "100vw") }}</section>{% endblock %}')
    for f in (src / "i18n").glob("*.json"):
        t = json.loads(f.read_text())
        t["pages"]["guia"] = {"title": "Guía", "description": "Guía del huésped"}
        f.write_text(json.dumps(t, ensure_ascii=False))
    out = tmp_path / "out"
    build.build(src, out)
    page = out / "en" / "guia" / "index.html"
    assert page.exists()
    test_internal_links_and_assets_resolve(out)


# ---------- JavaScript ----------

def need_playwright(exe):
    """Skip where Playwright is missing, except in CI (REQUIRE_BROWSER=1), where a skip would hide a failure."""
    if subprocess.run([exe, "-e", "require('playwright')"], capture_output=True, cwd=ROOT).returncode:
        if os.environ.get("REQUIRE_BROWSER"):
            pytest.fail("Playwright is required here (REQUIRE_BROWSER=1) but not installed")
        pytest.skip("playwright is not installed")


def serve(site):
    """Serve a built site on a free local port. Returns (base_url, server)."""
    import functools
    import http.server
    import threading
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(site))
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_port}/", srv


def node():
    exe = shutil.which("node")
    if not exe:
        pytest.skip("node is not installed")
    return exe


def test_javascript_parses(tmp_path):
    exe = node()
    subprocess.run([exe, "--check", str(SRC / "app.js")], check=True)
    gs = tmp_path / "code.js"
    gs.write_text((ROOT / "apps-script" / "Code.gs").read_text())
    subprocess.run([exe, "--check", str(gs)], check=True)


def test_apps_script_unit_tests():
    exe = node()
    subprocess.run([exe, "--test", str(ROOT / "tests" / "apps_script.test.js")], check=True)


# ---------- guest area ----------

def test_guest_vault_roundtrip_python_and_browser(tmp_path, monkeypatch):
    sys.path.insert(0, str(ROOT / "tools"))
    import guest_vault as gv
    vault = tmp_path / "vault.json"
    data = tmp_path / "data.json"
    data.write_text(json.dumps({"contacts": [{"name": "Test", "email": "t@example.com"}], "items": [], "notes": {}}))
    monkeypatch.setenv("GUEST_VAULT_NEW_PASSWORD", "admin-pass-123456")
    gv.main(["--vault", str(vault), "init", "--user", "Admin", str(data)])
    monkeypatch.setenv("GUEST_VAULT_PASSWORD", "admin-pass-123456")
    monkeypatch.setenv("GUEST_VAULT_NEW_PASSWORD", "guest-pass-567890")
    gv.main(["--vault", str(vault), "add-user", "invitado", "--as", "admin"])
    raw = vault.read_text()
    assert "t@example.com" not in raw and "Test" not in raw, "vault must not contain plaintext"
    v = json.loads(raw)
    assert set(v["users"]) == {"admin", "invitado"}
    # the browser code opens it with either user, and rejects a wrong password
    exe = node()
    for user, pw in (("invitado", "guest-pass-567890"), ("ADMIN", "admin-pass-123456")):
        out = subprocess.run([exe, str(ROOT / "tests" / "guest_open.js"), str(vault), user, pw],
                             check=True, capture_output=True, text=True).stdout
        assert json.loads(out)["contacts"][0]["email"] == "t@example.com"
    bad = subprocess.run([exe, str(ROOT / "tests" / "guest_open.js"), str(vault), "invitado", "nope"],
                         capture_output=True, text=True)
    assert bad.returncode == 3 and "auth" in bad.stderr


def test_committed_vault_is_encrypted_and_published(out):
    vault = SRC / "guest" / "vault.json"
    assert vault.exists(), "src/guest/vault.json missing: run tools/guest_vault.py init"
    raw = vault.read_text()
    assert "@" not in raw and "+34" not in raw, "vault looks like it holds plaintext"
    v = json.loads(raw)
    assert v["iter"] >= 300_000 and v["users"], "weak or empty vault"
    assert (out / "guest" / "vault.json").read_text() == raw
    for t in LANGS:
        assert (out / t["path"] / "huespedes" / "index.html").exists()
    assert "huespedes" not in (out / "sitemap.xml").read_text(), "private page must stay out of the sitemap"


def test_guest_login_in_a_phone_browser(tmp_path, monkeypatch):
    """Real login on the built page (skipped where Playwright isn't installed, e.g. CI)."""
    exe = node()
    need_playwright(exe)
    sys.path.insert(0, str(ROOT / "tools"))
    import guest_vault as gv
    site = tmp_path / "site"
    build.build(SRC, site)
    data = tmp_path / "data.json"
    data.write_text(json.dumps({
        "contacts": [{"name": "Test", "phone": "+34 600 000 000", "email": "t@example.com"}],
        "items": [{"icon": "wifi", "label": {"es": "WiFi"}, "value": "clave"}],
        "notes": {"es": ["Hola"]}}))
    monkeypatch.setenv("GUEST_VAULT_NEW_PASSWORD", "guest-pass-567890")
    (site / "guest" / "vault.json").unlink()
    gv.main(["--vault", str(site / "guest" / "vault.json"), "init", "--user", "invitado", str(data)])
    base, srv = serve(site)
    try:
        url = f"{base}es/huespedes/"
        res = json.loads(subprocess.run([exe, str(ROOT / "tests" / "guest_browser.js"), url, "invitado",
                                         "guest-pass-567890"], capture_output=True, text=True,
                                        timeout=90, cwd=ROOT).stdout)
    finally:
        srv.shutdown()
    assert "failed" not in res and not res["errors"], res
    assert {"tel:+34600000000", "https://wa.me/34600000000", "mailto:t@example.com"} <= set(res["links"])
    assert not res["overflow"], "guest page scrolls sideways on a phone"


def test_public_pages_keep_private_details_out(out):
    """Street number, floor, parking space and exact pin belong in the guest area only (AGENTS.md rule 3)."""
    for page in out.rglob("*.html"):
        html = page.read_text()
        for bad in ("Salvador, 308", "Salvador 308", "marker=", "mlat=", "plaza 52", "nº 52"):
            assert bad.lower() not in html.lower(), f"{page.relative_to(out)} shows private detail {bad!r}"


def test_only_external_script_is_the_cookieless_analytics_beacon(out):
    """ADR 0013: Cloudflare Web Analytics is the one third-party script, and the privacy page names it."""
    token = SITE["analytics_token"]
    assert re.fullmatch(r"[0-9a-f]{32}", token)
    for page in (p for t in LANGS for p in (out / t["path"]).rglob("*.html")):
        html = page.read_text()
        srcs = re.findall(r'<script[^>]*\bsrc="(https?://[^"]+)"', html)
        assert srcs == ["https://static.cloudflareinsights.com/beacon.min.js"], f"{page.relative_to(out)}: {srcs}"
        assert f'data-cf-beacon=\'{{"token": "{token}"}}\'' in html
    for t in LANGS:
        assert "Cloudflare Web Analytics" in (out / t["path"] / "privacidad" / "index.html").read_text()


def test_privacy_page_and_cookie_notice_everywhere(out):
    for t in LANGS:
        assert (out / t["path"] / "privacidad" / "index.html").exists()
        for page in (out / t["path"]).rglob("index.html"):
            html = page.read_text()
            assert 'class="cookie"' in html and "privacidad/" in html, f"{page} lacks notice or privacy link"
        home = (out / t["path"] / "index.html").read_text()
        assert re.search(r'name="consent".*?privacidad/', home, re.S), "form consent must link the privacy policy"


def test_request_form_in_a_phone_browser(tmp_path):
    """Fill in name, email, phone, guests, dates, type and message and send the form, with the
    Apps Script endpoint faked (skipped where Playwright isn't installed, e.g. CI)."""
    exe = node()
    need_playwright(exe)
    site = tmp_path / "site"
    build.build(SRC, site)
    base, srv = serve(site)
    try:
        res = json.loads(subprocess.run([exe, str(ROOT / "tests" / "form_browser.js"),
                                         f"{base}es/"],
                                        capture_output=True, text=True, timeout=90, cwd=ROOT).stdout)
    finally:
        srv.shutdown()
    es = json.loads((SRC / "i18n" / "es.json").read_text())
    assert "failed" not in res and not res["errors"], res
    assert res["emptyBefore"] and not res["emptyAfter"], "date fields don't show the picked range"
    assert res["emptyInvalid"] == "true", "an empty form must flag the name field"
    assert "11" in res["shortMsg"] and res["shortTo"] == "", "a departure under the minimum stay must be refused"
    assert res["picked"] == res["expect"], res["picked"]
    assert all(res["heroShows"]), "the hero search must show the picked range too"
    assert res["postsBefore"] == 0
    assert len(res["posts"]) == 1, res["posts"]
    sent = res["posts"][0]
    assert sent["name"] == "Ana Prueba" and sent["email"] == "ana@example.com"
    assert sent["phone"] == "+34 600 000 000" and sent["guests"] == "3"
    assert sent["from"] == res["expect"]["from"] and sent["to"] == res["expect"]["to"]
    assert sent["type"] == es["book"]["f_types"][1] and "niño" in sent["message"]
    assert sent["consent"] == "on" and sent["website"] == "" and sent["lang"] == "es"
    assert res["done"] == es["book"]["ok_title"]
    assert res["busyShown"], "busy days from the calendar are not marked"
    assert not res["overflow"], "home page scrolls sideways on a phone"


def test_public_page_widgets_in_a_phone_browser(out):
    """Every language loads without script errors; cookie notice, lightbox, map and language memory work."""
    exe = node()
    need_playwright(exe)
    base, srv = serve(out)
    try:
        res = json.loads(subprocess.run([exe, str(ROOT / "tests" / "site_browser.js"), base,
                                         *[t["path"] for t in LANGS]],
                                        capture_output=True, text=True, timeout=120, cwd=ROOT).stdout)
    finally:
        srv.shutdown()
    assert "failed" not in res and not res["errors"], res
    for t in LANGS:
        assert res["pages"][t["path"]]["lang"] == t["lang"], t["path"]
    assert res["cookieShown"] and res["cookieHidden"] and res["consent"] == "yes" and not res["cookieAfterReload"]
    assert res["photos"] == len(SITE["photos"])
    assert res["lbOpen"] and res["lbNext"] and res["lbBack"] and res["lbClosed"], res
    assert res["mapBefore"] == 0 and res["mapAfter"] == ["maps.google.com"], res
    assert res["langStored"] == LANGS[1]["path"]
    assert not res["overflow"], "home page scrolls sideways on a phone"

"""Search-engine checks: titles, canonical/hreflang, structured data, sitemap, and the custom-domain switch."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import build  # noqa: E402

SRC = ROOT / "src"
SITE, LANGS = build.load_site(SRC)
PAGES = build.discover_pages(SRC)
PUBLIC = [p for p in PAGES if p["id"] not in SITE.get("private_pages", [])]
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9", "x": "http://www.w3.org/1999/xhtml"}


@pytest.fixture(scope="module")
def out(tmp_path_factory):
    d = tmp_path_factory.mktemp("seo")
    build.build(SRC, d)
    return d


def head(out, t, page):
    return (out / t["path"] / page["url_path"] / "index.html").read_text().split("</head>")[0]


def test_titles_and_descriptions_fit_search_results():
    seen = set()
    for t in LANGS:
        for p in PAGES:
            s = t["pages"][p["id"]]
            assert 20 <= len(s["title"]) <= 70, f"{t['path']}/{p['id']} title is {len(s['title'])} chars"
            assert 70 <= len(s["description"]) <= 160, f"{t['path']}/{p['id']} description is {len(s['description'])}"
            assert s["title"] not in seen, f"duplicate title {s['title']}"
            seen.add(s["title"])
    for t in LANGS:
        assert SITE["brand"] in t["pages"]["index"]["title"], "home title should carry the brand"


def test_canonical_and_hreflang_point_at_every_translation(out):
    base = SITE["base_url"]
    for p in PAGES:
        for t in LANGS:
            h = head(out, t, p)
            assert f'<link rel="canonical" href="{base}/{t["path"]}/{p["url_path"]}">' in h
            for lt in LANGS:
                assert f'hreflang="{lt["lang"]}" href="{base}/{lt["path"]}/{p["url_path"]}"' in h, (t["path"], p["id"])
            assert f'hreflang="x-default" href="{base}/{SITE["default_language"]}/{p["url_path"]}"' in h
            assert '<meta property="og:image:height"' in h and '<meta property="og:image:alt"' in h
            private = p["id"] in SITE.get("private_pages", [])
            assert ('name="robots" content="noindex"' in h) == private, (t["path"], p["id"])


def test_structured_data_describes_the_rental_without_an_exact_pin(out):
    for t in LANGS:
        h = head(out, t, PAGES[[p["id"] for p in PAGES].index("index")])
        raw = re.search(r'<script type="application/ld\+json">(.*?)</script>', h, re.S).group(1)
        graph = {n["@type"]: n for n in json.loads(raw)["@graph"]}
        r = graph["VacationRental"]
        assert r["url"] == f"{SITE['base_url']}/{t['path']}/" and r["name"] == t["pages"]["index"]["title"]
        assert len(r["image"]) >= 8 and all(u.startswith(SITE["base_url"] + "/img/") for u in r["image"])
        for u in r["image"]:
            assert (out / u[len(SITE["base_url"]) + 1:]).exists(), u
        assert r["containsPlace"]["occupancy"]["value"] == SITE["property"]["max_guests"]
        assert r["identifier"] == SITE["registration"]
        for k in ("latitude", "longitude"):
            assert len(str(r["geo"][k]).split(".")[1]) <= 2, "coordinates must stay rounded (no exact pin)"
        assert "streetAddress" not in r["address"]
        assert graph["WebSite"]["inLanguage"] == t["lang"]


def test_sitemap_lists_public_pages_with_their_translations(out):
    root = ET.parse(out / "sitemap.xml").getroot()
    urls = root.findall("s:url", NS)
    assert len(urls) == len(PUBLIC) * len(LANGS)
    for u in urls:
        loc = u.find("s:loc", NS).text
        assert "huespedes" not in loc
        alts = {a.get("hreflang"): a.get("href") for a in u.findall("x:link", NS)}
        assert set(alts) == {t["lang"] for t in LANGS} | {"x-default"}
        assert loc in alts.values()
    robots = (out / "robots.txt").read_text()
    path = "/" + "/".join(SITE["base_url"].split("/")[3:])
    assert f"Sitemap: {SITE['base_url']}/sitemap.xml" in robots
    assert f"Disallow: {path.rstrip('/')}/guest/" in robots


def test_switching_to_a_custom_domain_is_one_setting(tmp_path, monkeypatch):
    """ADR 0012: changing site.json › base_url is all it takes; nothing else names github.io."""
    real = build.load_site

    def custom(src=SRC):
        site, langs = real(src)
        site["base_url"] = "https://miraplaya.com"
        return site, langs

    monkeypatch.setattr(build, "load_site", custom)
    build.build(SRC, tmp_path)
    for f in tmp_path.rglob("*"):
        if f.suffix in {".html", ".xml", ".txt", ".js", ".json"}:
            assert "github.io" not in f.read_text(), f"{f} still names github.io"
    assert 'location.replace("/"+s+"/"' in (tmp_path / "404.html").read_text()
    robots = (tmp_path / "robots.txt").read_text()
    assert "Disallow: /guest/" in robots and "Sitemap: https://miraplaya.com/sitemap.xml" in robots
    assert '<link rel="canonical" href="https://miraplaya.com/es/">' in (tmp_path / "es" / "index.html").read_text()

#!/usr/bin/env python3
"""Build the static site from src/ into _site/ (deployed to GitHub Pages by CI).

    python3 build.py            # build into _site/
    python3 build.py --serve    # build, then serve on http://localhost:8000

Where things live (see AGENTS.md for the full map):
    src/site.json          settings: languages, photos, nav, form endpoint, map
    src/i18n/<lang>.json   every visible string, one file per language
    src/pages/<id>.html    one template per page; index.html is the home page
    src/templates/         shared layout (base.html)
    src/photos/<name>.jpg  original photos; resized to WebP here
"""
from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined
from markupsafe import Markup, escape
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "_site"
WIDTHS = (640, 1024, 1600)  # responsive widths; never upscaled


def brand_color(css: str) -> str:
    """The brand blue has one source: the --blue token at the top of styles.css."""
    return re.search(r"--blue:\s*(#[0-9a-fA-F]{6})", css).group(1)


def touch_icon(path, color, size=180):
    """Home-screen / share icon: the favicon drawn at 180 px (iOS ignores SVG icons)."""
    import math

    from PIL import ImageDraw
    k = 4; s = size * k; u = s / 32
    im = Image.new("RGB", (s, s), color); d = ImageDraw.Draw(im)
    d.ellipse([(16 - 3.6) * u, (11.5 - 3.6) * u, (16 + 3.6) * u, (11.5 + 3.6) * u], fill="#fff")
    pts = []
    for i in range(401):  # two half-waves like the SVG path
        x = 5 + 22 * i / 400
        pts.append((x * u, (20 - 2.25 * math.sin(math.pi * (x - 5) / 11)) * u))
    r = 1.2 * u  # round brush along the wave
    for x, y in pts:
        d.ellipse([x - r, y - r, x + r, y + r], fill="#fff")
    im.resize((size, size), Image.LANCZOS).save(path, optimize=True)


def load_site(src: Path = SRC) -> tuple[dict, list[dict]]:
    site = json.loads((src / "site.json").read_text())
    langs = []
    for code in site["languages"]:
        t = json.loads((src / "i18n" / f"{code}.json").read_text())
        t.setdefault("path", code)
        langs.append(t)
    return site, langs


def discover_pages(src: Path = SRC) -> list[dict]:
    """Every src/pages/<id>.html becomes /<lang>/<id>/ (index.html becomes /<lang>/)."""
    pages = []
    for f in sorted((src / "pages").glob("*.html")):
        pid = f.stem
        pages.append({"id": pid, "template": f.name,
                      "url_path": "" if pid == "index" else f"{pid}/",
                      "depth": 1 if pid == "index" else 2})
    return pages


def process_photos(site: dict, src: Path, out: Path) -> dict:
    """Resize every photo listed in site.json to WebP. Returns {name: (w, h, [widths])}."""
    (out / "img").mkdir(parents=True, exist_ok=True)
    dims = {}
    for name, _layout in site["photos"]:
        im = ImageOps.exif_transpose(Image.open(src / "photos" / f"{name}.jpg")).convert("RGB")
        w0, h0 = im.size
        widths = []
        for w in WIDTHS:
            if w > w0 and widths:
                break
            ww = min(w, w0)
            im.resize((ww, round(h0 * ww / w0)), Image.LANCZOS).save(
                out / "img" / f"{name}-{w}.webp", "WEBP", quality=80, method=6)
            widths.append(w)
        dims[name] = (w0, h0, widths)
    # one JPEG for link previews (WhatsApp, Facebook… don't read WebP everywhere)
    hero = ImageOps.exif_transpose(Image.open(src / "photos" / f"{site['hero_photo']}.jpg")).convert("RGB")
    hero.thumbnail((1600, 1600))
    hero.save(out / "img" / f"{site['hero_photo']}-1600.jpg", "JPEG", quality=82, optimize=True, progressive=True)
    return dims


def jsonld(site: dict, t: dict, dims: dict) -> Markup:
    """schema.org description of the flat, so search engines understand the page."""
    pr = site["property"]
    data = {
        "@context": "https://schema.org", "@type": "Apartment",
        "name": t["pages"]["index"]["title"], "description": t["pages"]["index"]["description"],
        "url": f"{site['base_url']}/{t['path']}/",
        "image": f"{site['base_url']}/img/{site['hero_photo']}-1600.jpg",
        "address": {"@type": "PostalAddress", "postalCode": pr["postal_code"],
                    "addressLocality": pr["locality"], "addressRegion": pr["region"], "addressCountry": pr["country"]},
        "geo": {"@type": "GeoCoordinates", "latitude": round(site["map"]["lat"], 2), "longitude": round(site["map"]["lon"], 2)},
        "numberOfBedrooms": pr["bedrooms"], "numberOfBathroomsTotal": pr["bathrooms"],
        "floorSize": {"@type": "QuantitativeValue", "value": pr["floor_m2"], "unitCode": "MTK"},
        "occupancy": {"@type": "QuantitativeValue", "maxValue": pr["max_guests"]},
        "petsAllowed": pr["pets_allowed"],
        "amenityFeature": [{"@type": "LocationFeatureSpecification", "name": a, "value": True} for a in pr["amenities"]],
    }
    return Markup(json.dumps(data, ensure_ascii=False).replace("</", "<\\/"))


def minify_css(css: str) -> str:
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\s+", " ", css)
    css = re.sub(r"\s*([{}:;,>])\s*", r"\1", css)
    return css.replace(";}", "}").strip()


def build(src: Path = SRC, out: Path = OUT) -> dict:
    site, langs = load_site(src)
    pages = discover_pages(src)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    dims = process_photos(site, src, out)
    css = Markup(minify_css((src / "styles.css").read_text()))
    brand = brand_color(css)

    lat, lon = site["map"]["lat"], site["map"]["lon"]
    bbox = Markup(f"{lon-0.018:.5f}%2C{lat-0.01:.5f}%2C{lon+0.018:.5f}%2C{lat+0.01:.5f}")  # area, not the block

    env = Environment(loader=FileSystemLoader([src / "pages", src / "templates"]),
                      autoescape=True, undefined=StrictUndefined, trim_blocks=True, lstrip_blocks=True)

    for page in pages:
        root = "../" * page["depth"]
        img_base = f"{root}img/"

        def srcset(name, img_base=img_base):
            w0, _, widths = dims[name]
            return Markup(", ".join(f"{img_base}{name}-{w}.webp {min(w, w0)}w" for w in widths))

        tpl = env.get_template(page["template"])
        for t in langs:
            t = json.loads(json.dumps(t))  # private copy
            t["hero"]["title"] = Markup(t["hero"]["title"])  # the only string allowed to hold HTML (<em>)
            captions = t["gallery"]["captions"]

            def img(name, sizes, eager=False, img_base=img_base, captions=captions, srcset=srcset):
                w0, h0, widths = dims[name]
                a = (f'src="{img_base}{name}-{widths[0]}.webp" srcset="{srcset(name)}" sizes="{sizes}" '
                     f'width="{w0}" height="{h0}" alt="{escape(captions.get(name, ""))}" '
                     f'data-full="{img_base}{name}-{widths[-1]}.webp" decoding="async"')
                a += ' fetchpriority="high"' if eager else ' loading="lazy"'
                return Markup(f"<img {a}>")

            js = {"endpoint": site["form_endpoint"], "min": site["min_days"], "t": {"lang": t["lang"], **t["book"]},
                  "g": t["guest"], "c": {"saved": t["cookie"]["saved"]}}
            page_css = Markup(css.replace("url(../fonts/", f"url({root}fonts/"))
            html = tpl.render(
                t=t, p=t["pages"][page["id"]], page=page, site=site, langs=langs,
                root=root, home="./" if page["id"] == "index" else "../",
                css=page_css, brand=brand, bbox=bbox, img=img, srcset=srcset,
                jsonld=lambda tt: jsonld(site, tt, dims),
                icon=lambda n: Markup(f'<svg class="i" aria-hidden="true"><use href="#i-{n}"/></svg>'),
                js_config=Markup(json.dumps(js, ensure_ascii=False).replace("</", "<\\/")))
            d = out / t["path"] / page["url_path"]
            d.mkdir(parents=True, exist_ok=True)
            (d / "index.html").write_text(html)

    write_static(site, langs, pages, src, out, brand)
    total = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    return {"languages": len(langs), "pages": len(pages), "photos": len(dims), "bytes": total}


def write_static(site, langs, pages, src, out, brand):
    shutil.copytree(src / "fonts", out / "fonts")
    shutil.copy(src / "app.js", out / "app.js")
    shutil.copy(src / "guest.js", out / "guest.js")
    if (src / "guest" / "vault.json").exists():
        (out / "guest").mkdir(exist_ok=True)
        shutil.copy(src / "guest" / "vault.json", out / "guest" / "vault.json")
    (out / ".nojekyll").write_text("")
    (out / "favicon.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
        f'<rect width="32" height="32" rx="6" fill="{brand}"/>'
        '<path d="M5 20c3.5-3 7.5-3 11 0s7.5 3 11 0" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>'
        '<circle cx="16" cy="11.5" r="3.6" fill="#fff"/></svg>')
    touch_icon(out / "apple-touch-icon.png", brand)

    default = site["default_language"]
    paths = [t["path"] for t in langs]
    by_browser = {t["lang"]: t["path"] for t in langs}
    parts = site["base_url"].split("/", 3)
    base_path = "/" + parts[3].strip("/") + "/" if len(parts) > 3 and parts[3].strip("/") else "/"

    def chooser(prefix: str) -> str:
        links = "".join(f'<li><a href="{prefix}{t["path"]}/" hreflang="{t["lang"]}">{t["label"]}</a></li>' for t in langs)
        return f"""<!doctype html><html lang="{default}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{site["brand"]} · {site["brand_sub"]}</title>
<link rel="canonical" href="{site["base_url"]}/{default}/">
<link rel="icon" href="{prefix}favicon.svg" type="image/svg+xml">
<script>(function(){{var p={json.dumps(paths)},m={json.dumps(by_browser)},s=null;
try{{s=localStorage.getItem("lang")}}catch(e){{}}
if(p.indexOf(s)<0){{s="{default}";var l=navigator.languages||[navigator.language||""];
for(var i=0;i<l.length;i++){{var c=(l[i]||"").toLowerCase().split("-")[0];if(m[c]){{s=m[c];break}}}}}}
location.replace("{prefix}"+s+"/"+location.hash)}})();</script>
<style>body{{font:17px/1.6 system-ui,sans-serif;background:#f3eee5;color:#1c1a17;padding:40px}}</style>
</head><body><ul>{links}</ul></body></html>"""

    (out / "index.html").write_text(chooser(""))
    (out / "404.html").write_text(chooser(base_path))
    (out / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {site['base_url']}/sitemap.xml\n")
    urls = "".join(f"<url><loc>{site['base_url']}/{t['path']}/{p['url_path']}</loc></url>"
                   for p in pages if p["id"] not in site.get("private_pages", []) for t in langs)
    (out / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>'
                                     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls + "</urlset>")


if __name__ == "__main__":
    stats = build()
    print(f"built {stats['pages']} page(s) × {stats['languages']} languages, "
          f"{stats['photos']} photos, {stats['bytes']/1024:.0f} KB in {OUT.name}/")
    if "--serve" in sys.argv:
        import functools
        import http.server
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(OUT))
        print("serving on http://localhost:8000/es/")
        http.server.ThreadingHTTPServer(("", 8000), handler).serve_forever()

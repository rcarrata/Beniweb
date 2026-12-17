#!/usr/bin/env python3
"""Add (or replace) a photo in the site.

    python3 tools/add_photo.py PATH NAME [--layout big|wide|tall|small] [--caption-es "..."]
                               [--caption-en "..."] ... [--replace]

- Strips EXIF metadata (phone photos carry GPS coordinates) after applying rotation.
- Caps the long side at 2400 px and saves as src/photos/NAME.jpg (quality 88).
- Adds NAME to site.json › photos (unless it is already there) with the layout.
- Adds the caption to every src/i18n/<lang>.json. Missing languages get the Spanish
  caption marked "TODO:" so tests fail until someone translates it.
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
MAX_SIDE = 2400
AREA = {"": 2, "big": 8, "wide": 6, "tall": 4}


def main(argv=None):
    site = json.loads((SRC / "site.json").read_text())
    langs = site["languages"]
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path", type=Path)
    ap.add_argument("name", help="lowercase-with-dashes, e.g. salon-2")
    ap.add_argument("--layout", default="small", choices=["small", "big", "wide", "tall"])
    ap.add_argument("--replace", action="store_true", help="overwrite an existing photo with the same name")
    for lang in langs:
        ap.add_argument(f"--caption-{lang}", default="")
    a = ap.parse_args(argv)

    if not all(c.isalnum() or c == "-" for c in a.name) or a.name != a.name.lower():
        sys.exit("NAME must be lowercase letters, digits and dashes")
    dest = SRC / "photos" / f"{a.name}.jpg"
    if dest.exists() and not a.replace:
        sys.exit(f"{dest.relative_to(ROOT)} exists; pass --replace to overwrite it")

    im = ImageOps.exif_transpose(Image.open(a.path)).convert("RGB")
    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    clean = Image.new("RGB", im.size)
    clean.paste(im)  # new image = no EXIF/GPS carried over
    clean.save(dest, "JPEG", quality=88, optimize=True, progressive=True)
    print(f"saved {dest.relative_to(ROOT)} {clean.size[0]}×{clean.size[1]}")
    if max(clean.size) < 1200:
        print("warning: under 1200 px on the long side; it will look soft in large slots")

    layout = "" if a.layout == "small" else a.layout
    names = [n for n, _ in site["photos"]]
    if a.name in names:
        site["photos"][names.index(a.name)][1] = layout
    else:
        site["photos"].append([a.name, layout])
    (SRC / "site.json").write_text(json.dumps(site, ensure_ascii=False, indent=2) + "\n")

    es_caption = getattr(a, f"caption_{site['default_language']}") or a.name
    for lang in langs:
        f = SRC / "i18n" / f"{lang}.json"
        t = json.loads(f.read_text())
        cap = getattr(a, f"caption_{lang}") or t["gallery"]["captions"].get(a.name) or f"TODO: {es_caption}"
        t["gallery"]["captions"][a.name] = cap
        f.write_text(json.dumps(t, ensure_ascii=False, indent=2) + "\n")

    total = sum(AREA[layout] for _, layout in site["photos"])
    if total % 6:
        print(f"note: gallery area is {total}; add or resize photos until it is a multiple of 6 "
              f"(small=2, tall=4, wide=6, big=8) so the grid has no gaps")


if __name__ == "__main__":
    main()

---
name: add-photos
description: Add, replace, reorder or remove photos on the Miraplaya website. Use when the owners send new photos (upload, Drive, WhatsApp) or ask to change the gallery, hero or section photos.
---

# Add or replace photos

Photos live in `src/photos/<name>.jpg` and are listed, in gallery order, in `src/site.json › photos`
as `[name, layout]`. Captions (used as alt text) live in every `src/i18n/<lang>.json › gallery.captions`.

## Steps

1. **Get the file.** From Google Drive use the Drive connector's download tool (the file is saved
   locally; use that path). From an upload, use its path. Put downloads in a fresh temp folder.
2. **Look at it** (open the image) before choosing a name, layout and caption. Reject blurry,
   dark or cluttered shots and tell the owners why; suggest what to reshoot.
3. **Import it** (strips GPS/EXIF, caps at 2400 px, registers it, writes captions):
   ```bash
   python3 tools/add_photo.py /path/to/IMG_1234.jpg salon-2 --layout wide \
     --caption-es "Salón con salida a la terraza" --caption-en "Living room opening onto the terrace" \
     --caption-fr "Séjour donnant sur la terrasse" --caption-de "Wohnzimmer mit Zugang zur Terrasse" \
     --caption-va "Saló amb eixida a la terrassa"
   ```
   Names: lowercase, dashes, room first (`salon-2`, `bano-1`, `terraza-3`). `--replace` overwrites.
4. **Layout.** 6-column grid: `small`=2 cols×1 row, `tall`=2×2, `wide`=3×2, `big`=4×2.
   The total area (small 2, tall 4, wide 6, big 8) must be a multiple of 6 or the grid has holes;
   the script prints a note and a test fails if not. Portrait photos → `tall`. Only sharp photos
   ≥ 1200 px wide go in `wide`/`big`.
5. **Order.** Reorder entries in `site.json › photos` to tell a story: beach → terrace/views →
   living → kitchen → bedroom → bathroom → pool → parking.
6. **Section photos** (optional): `hero_photo`, `flat_photo`, `community_photo`, `location_photo`
   in `site.json` must name a gallery photo. Hero should be the best landscape shot ≥ 1600 px.
7. **Remove a photo:** delete its entry in `site.json`, its caption in every language, and the file.
8. Run `python3 -m pytest -q`, then `python3 build.py --serve` and check the gallery at
   desktop and mobile width. Commit with a message like `photos: add living room`.

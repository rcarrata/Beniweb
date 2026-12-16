# 0006. Self-host photos as responsive WebP, originals without EXIF

- Status: Accepted
- Date: 2026-12-16

## Context
Photos are the heaviest part of the page and phone photos carry GPS metadata.

## Decision
Originals in `src/photos/<name>.jpg` (max 2400 px, EXIF stripped by `tools/add_photo.py`).
`build.py` writes WebP at 640/1024/1600 px (never upscaled) with `srcset`, plus one JPEG of the hero
for link previews. Gallery layout per photo in `site.json` (small/tall/wide/big) on a 6-column grid;
a test checks the grid has no gaps.

## Consequences
Low-resolution originals stay soft; replace them rather than upscaling.

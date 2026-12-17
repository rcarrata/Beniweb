# 0011. Use a Google Maps embed, loaded only on request, for the location map

- Status: Accepted
- Date: 2026-12-17

## Context
The location section showed a photo with a "Load map" button that swapped in an OpenStreetMap iframe, next to an
"Open in Google Maps" link. Roberto (2026-12-17) asked for the map itself to be Google Maps: it is the map guests
know, and it matches the link and the hero pill. Constraints: no API key or account, no request to a third party
before the visitor asks (no cookie consent needed for the page itself), and only the area is shown, never the block.

## Decision
- `src/site.json › map.embed` holds a keyless embed URL (`maps.google.com/maps?q=…&z=15&output=embed`) that searches
  the same area as `map.gmaps` ("Playa Heliópolis, Benicàssim"), not the address.
- `src/pages/index.html` puts it in `data-src`; `src/app.js` creates the iframe only when the button is pressed.
- The privacy page (`legal.sections`, all languages) says Google receives the IP and may set cookies once the map loads.
- The OpenStreetMap bounding box in `build.py` is gone; `map.lat`/`map.lon` stay for the schema.org data.

## Consequences
- Same look and speed: still a photo until asked, no third-party request on page load.
- Once loaded, Google can set its cookies; that is why the map stays behind the button. Loading it automatically would
  need a cookie consent covering Google first.
- The keyless `output=embed` URL is not a documented API; if Google stops serving it, switch `map.embed` to an
  "Embed a map" URL from Google Maps' Share menu (no code change).
- Undo: put the old OpenStreetMap URL in `map.embed` and restore the privacy sentence.

## Implementation checklist
- [x] Embed URL in site.json, template and app.js
- [x] Privacy text in es, en, fr, de, va
- [x] Tests updated (`tests/site_browser.js` checks the iframe host after the button)

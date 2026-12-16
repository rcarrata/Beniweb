---
name: edit-content
description: Change any text, price, rule, amenity, distance or restaurant on the Miraplaya website in all five languages. Use for requests like "change the price", "add that there's WiFi", "fix this sentence".
---

# Edit text in every language

All visible text is in `src/i18n/{es,en,fr,de,va}.json`. Templates only reference keys.

## Steps

1. Find the key in `src/i18n/es.json` (search for the Spanish text). Main sections:
   `hero`, `flat` (rooms, specs), `gallery`, `community`, `location` (distances, food),
   `prices` (rows, notes), `book` (form), `footer`, `pages.<id>` (title + meta description).
2. Edit **Spanish first**, then make the same change in en, fr, de and va. Keep the tone:
   positive, concrete and warm: lead with what guests gain; never call the flat small or mention drawbacks
   (orientation, usable m², restrictions phrased as "no …" when a positive form exists). No empty clichés ("paradise", "stunning").
   Valencian: normative AVL forms (*eixida*, *menut*, *estiu*), `lang` stays `ca`.
3. Lists (`rooms`, `specs`, `distances`, `food`, `prices.rows`, `prices.notes`) must have the same
   number of items in every language, in the same order. Pairs are `[label, text]`;
   price rows are `[period, amount, unit, note]` (unit may be "").
4. Facts (prices, distances, amenities, rules) only from the owners. If a fact changes in one place,
   search for it elsewhere (e.g. "4 personas" appears in hero facts; property facts in `site.json › property`).
5. Settings that aren't text (registration number, map position, form endpoint, nav) are in `src/site.json`.
6. `python3 -m pytest -q` (catches missing keys, empty or `TODO` strings), then commit:
   `content: update summer prices`.

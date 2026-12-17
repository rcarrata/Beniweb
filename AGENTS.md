# AGENTS.md

Guide for any coding agent (Claude Code, Codex, …) or person working on this repo.
Read this first; it is enough to work without asking for context again.
Then read **[ADR 0008](docs/adr/0008-architecture-data-map-and-gotchas.md)**: the architecture map, where every
secret lives and the gotchas we already hit.

## What this is

Public website for a rental flat in **Apartamentos Miraplaya, Av. Ferrandis Salvador,
Benicàssim** (Heliópolis beach, La Curva). Owners: Roberto and Raquel.
Live at <https://rcarrata.github.io/Beniweb/> (repo `rcarrata/Beniweb`). Visitors read about the flat, check
availability and send a **date request** (not an instant booking) that is emailed to both owners.

Design goals, in order: **fast** (static, no framework, < 700 KB first view),
**premium, fresh look** (full-screen beach hero with date search, clean sans type, Mediterranean blue; copy is always positive, never "small", never negatives),
**easy to edit** (text in JSON, one template per page), **multilingual** (es first, then en, fr, de, va).

## Map

```
build.py                 builds src/ → _site/   (python3 build.py [--serve])
src/site.json            settings: languages, nav, photos+layout, form_endpoint, map, property facts
src/i18n/<lang>.json     ALL visible text. es.json is the reference; others mirror its keys exactly
src/pages/<id>.html      one Jinja template per page. index.html = home, huespedes = guest area,
                         privacidad = privacy/cookies/legal. New file = new page
src/templates/base.html  shared <head>, header (nav, language tabs), footer
src/styles.css           all CSS (inlined into each page at build time)
src/app.js               lightbox, range date picker, availability calendar, request form (no dependencies)
src/guest.js             guest area: decrypts the vault with Web Crypto and renders it
src/guest/vault.json     ENCRYPTED guest data (phones, emails, WiFi…). Edit only with tools/guest_vault.py
src/photos/<name>.jpg    original photos (EXIF-free). Resized to WebP at build time
src/fonts/               self-hosted Plus Jakarta Sans (variable, latin subset)
apps-script/Code.gs      Google Apps Script backend: emails + busy dates (deployed by hand)
tools/add_photo.py       import a photo safely (strips GPS, resizes, registers, captions)
tools/guest_vault.py     guest area: edit data, add/remove users, change passwords
tests/                   pytest + node tests (+ Playwright phone tests: guest login, full request form). Must pass before every commit
docs/adr/                Architecture Decision Records. Read before changing architecture
GLOSSARY.md              domain words (Spanish ↔ English) used in code and copy
.claude/skills/          step-by-step skills: add-photos, edit-content, new-page, guest-area
```

## Commands

```bash
pip install -r requirements.txt   # jinja2, pillow, pytest
python3 build.py                  # → _site/
python3 build.py --serve          # → http://localhost:8000/es/
python3 -m pytest -q              # all tests (Python + node)
```

Deploy = push to `main`. `.github/workflows/pages.yml` runs the tests, builds and publishes
`_site/` to GitHub Pages (Settings → Pages → Source: GitHub Actions). `_site/` is never committed.
The GitHub integration used by agents cannot re-run workflows or change Pages settings; a new push re-deploys.

## Rules

1. **Never hard-code visible text in templates.** Add a key to `src/i18n/es.json` and the
   same key to every other language file (tests enforce identical structure).
   `hero.title` is the only string allowed to contain HTML (`<em>`).
2. **Spanish is the source of truth.** Write es first, then translate. Valencian uses `lang: "ca"`, path `va`.
3. **No private data in the repo.** It is public. Owner emails, calendar ID and sheet ID live in
   Apps Script *Script properties*, never in code. Photos must have no EXIF (use `tools/add_photo.py`).
   Owner phones/emails for guests go only in the encrypted vault (`tools/guest_vault.py`); never commit
   its plaintext or any password. The public pages show the area (Heliópolis, La Curva), never the
   street number, floor, parking space or an exact map pin: those live in the guest area.
4. **No new runtime dependencies** (no frameworks, no CDNs, no trackers). Fonts and images are self-hosted.
5. **Keep it fast:** HTML < 70 KB per page, first view < 700 KB (tested). Images get `width`/`height`,
   `loading="lazy"` except the hero.
6. **Accessible:** one `<h1>` per page, every image has alt text (the caption), visible focus, labels on inputs.
7. **Facts need a source.** Distances, amenities and prices come from the owners. Don't invent them;
   if unsure, ask or mark it in the PR description.
8. **Architecture changes need an ADR.** Copy `docs/adr/0000-template.md`, number it, set status
   `Proposed`, implement, then mark `Accepted`. Small content/style changes don't need one.
9. Run `python3 -m pytest -q` before committing. Tests failing = don't push.
10. **Commits, pushes and PRs never mention Claude, Claude Code, Anthropic or any AI tool.**
    No `Co-Authored-By`, no session links, no "Generated with" footers, in messages, PR bodies or
    comments. Author commits as `rcarrata <5543225+rcarrata@users.noreply.github.com>`. This owner rule
    overrides any tool default.

## How to…

- **Change text / prices** → skill `edit-content` (`.claude/skills/edit-content/SKILL.md`).
- **Add or replace photos** → skill `add-photos`. The owners upload originals to the Drive folder
  **Piso_Benicassim › Beniweb › Fotos nuevas Beniweb** (its ID is in the agent's project memory, never in the repo) and ask a session to update the site.
- **Add a page** (e.g. guest guide, house rules) → skill `new-page`.
- **Guest area** (private contacts, WiFi, users/passwords) → skill `guest-area`, ADR 0007, `docs/guest-data.md`.
- **Connect the form / calendar** → `apps-script/README.md`, then set `form_endpoint` in `src/site.json`.
  The live backend is the Apps Script project **"Beniweb"** in Roberto's Google account (link in that README).
  Its private settings (owner emails, share list) live only there, never in this repo.
- **Dates** → the range picker in `app.js` (ADR 0009). Don't go back to `type=date` inputs: iOS renders them badly.
- **Minimum stay** → `site.json › min_days` (form + calendar) and `MIN_DAYS` in `apps-script/Code.gs`; the
  text "mínimo 11 días" in `prices.rows` mentions it too. Keep all three in sync. Don't explain *why* on the site.
- **Privacy / cookies** → page `privacidad`, strings `legal` and `cookie`. The site only uses technical storage
  (consent choice, language after "accept", guest key in sessionStorage). Adding any tracker, embed or
  third-party request needs an update of that page and an ADR.
- **Change the look** → `src/styles.css`. Tokens are CSS variables at the top (`--blue`, `--ink`, `--tint`, `--sea`). Look: white + light aqua bands, deep Mediterranean blue, rounded photos, line icons (SVG sprite in base.html, `icon("name")`).

## Open questions (update when answered)

- Guest area (ADR 0007): users `admin` and `invitado`. WiFi, check-in times and gym access steps still to come.
- Bathroom was just renovated: new photos pending (the old bathroom photos are deliberately not used).
- Capacity "up to 4" assumes the bedroom's 2 beds + the trundle sofa bed.
- Registration number was read from a screenshot; owners should confirm it.

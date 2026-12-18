# AGENTS.md

Guide for any coding agent or person working on this repo.
Read this first; it is enough to work without asking for context again.
Then read **[ADR 0008](docs/adr/0008-architecture-data-map-and-gotchas.md)**: the architecture map, where every
secret lives and the gotchas we already hit.

## What this is

Public website for a rental flat in **Apartamentos Miraplaya, Av. Ferrandis Salvador,
Benicàssim** (Heliópolis beach, La Curva). Owners: Roberto and Raquel.
Live at <https://miraplaya.com/> (repo `rcarrata/Beniweb`). Visitors read about the flat, check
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
apps-script/Code.gs      Google Apps Script backend: emails + busy dates (deployed by hand; bump VERSION, ADR 0010)
tools/add_photo.py       import a photo safely (strips GPS, resizes, registers, captions)
tools/guest_vault.py     guest area: edit data, add/remove users, change passwords (words in tools/words.txt)
tests/                   pytest + node tests + Playwright phone tests (home widgets, guest login, request form). CI runs all
ruff.toml                Python lint settings (CI runs `ruff check .`)
.claude/settings.json    hook (.claude/hooks/guard_git.py): blocks pushes to main, AI mentions in commits, red tests
docs/adr/                Architecture Decision Records. Read before changing architecture
GLOSSARY.md              domain words (Spanish ↔ English) used in code and copy
.claude/skills/          step-by-step skills: add-photos, edit-content, new-page, guest-area
```

## Commands

```bash
pip install -r requirements.txt   # jinja2, pillow, pytest
python3 build.py                  # → _site/
python3 build.py --serve          # → http://localhost:8000/es/
python3 -m pytest -q              # all tests (Python + node; phone tests need: npm i --no-save playwright)
ruff check .                      # lint (pip install ruff)
```

Deploy = merge a pull request into `main`. `.github/workflows/pages.yml` checks commit messages, lints, runs every
test (phone browser included), builds and publishes `_site/` to GitHub Pages. `_site/` is never committed.
The GitHub integration used by agents cannot re-run workflows, merge without the owner's ask, or change settings.

## Workflow and definition of done

**Never push to `main`.** `main` is protected on GitHub (pull request + green "build" check) and the hook in
`.claude/settings.json` blocks it locally. Every change, however small, goes:

1. **Branch** from the latest `main`, named `<area>/<topic>` (e.g. `content/summer-text`), never with a tool's name. If the branch is behind, merge `main` into it;
   don't rebase or force-push a branch someone else pushed to.
2. **Change** the smallest set of files that does the job. Reuse what exists before adding code; no new dependencies.
3. **Test:** `python3 -m pytest -q` and `ruff check .` pass. A new behaviour gets a test (Python, `tests/*.test.js`
   for Code.gs, or a phone check in `tests/*_browser.js`). Never skip or weaken a test to get green.
4. **Look at it** when the page changes: `python3 build.py --serve`, screenshots at phone (390 px) and desktop width.
5. **Docs in the same PR:** AGENTS.md / ADR 0008 if a part, rule or gotcha changed; a new ADR for architecture
   (rule 8); `VERSION` bump in `Code.gs` if it changed.
6. **Pull request** (the agent opens it itself with `gh api`; the owner never copies or pastes anything) with what changes, why, where each new fact comes from (rule 7) and anything the owners must
   do by hand (e.g. redeploy the Apps Script). Wait for CI to be green; fix red CI in the same PR.
7. **Merge** only when the owner asks. The PR is done when it is merged and the live site shows the change.

**One session per area at a time.** Areas: *content* (`src/i18n`, `site.json`, photos), *look* (`styles.css`,
templates), *browser code* (`app.js`, `guest.js`), *backend* (`apps-script/`), *build & CI* (`build.py`, `tests/`,
`.github/`, `tools/`), *guest data* (vault). Before starting, check open PRs (`gh api repos/rcarrata/Beniweb/pulls`):
if one touches your area, build on its branch or wait for it.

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
   The one exception is the cookieless Cloudflare Web Analytics beacon (ADR 0013).
5. **Keep it fast:** HTML < 70 KB per page, first view < 700 KB (tested). Images get `width`/`height`,
   `loading="lazy"` except the hero.
6. **Accessible:** one `<h1>` per page, every image has alt text (the caption), visible focus, labels on inputs.
7. **Facts need a source.** Distances, amenities and prices come from the owners. Don't invent them;
   if unsure, ask or mark it in the PR description.
8. **Architecture changes need an ADR.** Copy `docs/adr/0000-template.md`, number it, set status
   `Proposed`, implement, then mark `Accepted`. Small content/style changes don't need one.
9. Run `python3 -m pytest -q` before committing. Tests failing = don't push.
10. **Commits are the owner's.** Author them as `rcarrata <5543225+rcarrata@users.noreply.github.com>`;
    commit messages and branch names don't name the AI tool (no `Co-Authored-By`, no session links; CI checks
    messages). Agents open, update and manage pull requests themselves: the "Generated by …" footer that
    agent platforms add to PR bodies and comments is accepted by the owner (2026-12-17).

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
  (consent choice, language after "accept", guest key in sessionStorage) plus cookieless visit counts
  (Cloudflare Web Analytics, ADR 0013; stats in Roberto's Cloudflare dashboard). Adding any tracker, embed or
  third-party request needs an update of that page and an ADR.
- **SEO / custom domain** → ADR 0012. `site.json › base_url` is the only place with the host; titles ≤ 70 and
  descriptions ≤ 160 characters (`tests/test_seo.py`). Moving to `miraplaya.com` = DNS + Pages settings by the
  owner, then a one-line PR changing `base_url`.
- **Change the look** → `src/styles.css`. Tokens are CSS variables at the top (`--blue`, `--ink`, `--tint`, `--sea`). Look: white + light aqua bands, deep Mediterranean blue, rounded photos, line icons (SVG sprite in base.html, `icon("name")`).

## Open questions (update when answered)

- Guest area (ADR 0007): users `admin` and `invitado`. WiFi, check-in times and gym access steps still to come.
- Bathroom was just renovated: new photos pending (the old bathroom photos are deliberately not used).
- Registration number was read from a screenshot; owners should confirm it.

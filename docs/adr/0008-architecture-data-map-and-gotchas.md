# 0008. Keep one architecture map: where each piece and each secret lives, and the gotchas

- Status: Accepted
- Date: 2026-12-17

## Context
The site is changed from different sessions and tools (Claude Code, Codex, another person) and the
owner works only from an iPhone. Each new session must find out quickly how the parts fit, where the
private data is (the repo is public), and what has already bitten us. ADRs 0001–0007 explain single
decisions. This one is the map that ties them together. Read it first, then the ADR for the part you touch.

## Decision

### Parts

```
Visitor's browser ─┬─ GitHub Pages: rcarrata.github.io/Beniweb  (static, built by Actions from main)
                   │     /es /en /fr /de /va  ← build.py renders src/pages × src/i18n
                   │     app.js: gallery, range picker, availability calendar, request form
                   │     guest.js: guest area, decrypts guest/vault.json in the browser (ADR 0007)
                   │
                   └─ Apps Script web app (…/macros/s/…/exec, URL in src/site.json › form_endpoint)
                         GET  ?action=busy → busy nights from the "Miraplaya alquiler" calendar
                         POST            → emails both owners + acknowledgement to the guest
```

| Piece | Where it lives | Who can change it |
|---|---|---|
| Site code, text, photos | this repo, `main` → Actions → Pages (ADR 0001, 0004) | anyone with push |
| Form backend code | `apps-script/Code.gs` here **and** the Apps Script project "Beniweb" in Roberto's Google account (see `apps-script/README.md`) | Roberto in script.google.com; agents only give him code to paste |
| Owner emails, calendar name, share list, signature | `LOCAL` block / Script properties **inside the Apps Script project only** | Roberto |
| Availability | Google Calendar "Miraplaya alquiler" (Roberto's account, shared with Raquel). Any event = busy | Roberto, Raquel |
| Request emails | Roberto's Gmail (sent by the script as him) | – |
| Guest data (phones, emails, address, WiFi…) | `src/guest/vault.json`, AES-GCM encrypted (ADR 0007) | `tools/guest_vault.py` + a password |
| Guest passwords | nowhere in the repo; the owners keep them | owners |
| Original photos | owners' Google Drive folder (ID kept out of the repo) → imported with `tools/add_photo.py` | agent on request |

### Secrets rule
The repo is public. Never commit: emails or phones of the owners, passwords, the vault plaintext,
calendar or sheet IDs, Drive folder IDs, API keys. The Apps Script URL and project ID are fine: they
are already public in the page, or useless without Roberto's Google login.
Tests check that the public pages hold no street number, floor, parking space or map pin.

### How the owners update things (iPhone only)
- **Text, prices, photos:** they write the change in a Claude session (or upload photos to their Drive
  folder and say so). The agent edits on a branch, runs the tests and opens a PR; the owner merges it from the
  GitHub app and Pages redeploys in about a minute.
- **Busy dates:** add an event to "Miraplaya alquiler" in the Google Calendar app.
- **Form backend:** the agent changes `Code.gs` here (bumping `VERSION`), Roberto pastes it in script.google.com
  and makes a new version of the same deployment (same URL). CI warns while the live version differs (ADR 0010).

## Gotchas
- **Never mention Claude or any AI tool** in commits, PRs or comments; author as rcarrata noreply (AGENTS.md rule 10).
- **`main` only changes through pull requests** (ruleset on GitHub, plus a hook in `.claude/settings.json`).
- **Pages only deploys if the tests pass.** A red run leaves the old site live. Run `python3 -m pytest -q` and check
  its *exit code*, not just the last line.
- Agents' GitHub access can't re-run workflows or change Pages settings: push again instead.
- Agents' sandbox can't reach `rcarrata.github.io` or `script.google.com` directly. Use WebFetch for the site, or a
  cloud browser for `…/exec?action=busy`. Drive can't create or rename Apps Script projects made elsewhere.
- **Every i18n file must mirror `es.json` exactly**; only `prices.rows[i][2]` (unit) and `[4]` (tag) may be empty.
- The minimum stay is in three places: `site.json › min_days`, `MIN_DAYS` in `Code.gs`, the text in `prices.rows`.
  Never write *why* it is 11 days.
- Summer prices are never shown ("Consultar" + "Temporada alta" tag). Copy is always positive.
- **Date fields are not native `type=date`.** iOS Safari draws empty date inputs blank and picks one date at a time,
  so the site uses its own range picker (ADR 0009). The form posts ISO dates from hidden inputs `from`/`to`.
- Busy data from the script is a list of `[start, end)` pairs (end = check-out day, not a busy night).
- `tests/*_browser.js` drive a real phone browser (Playwright). CI installs it, so they run on every PR.
- Two kinds of form tests: mocked (`form_browser.js`, `apps_script.test.js`, run everywhere) and **live**
  (`test_live.py`, CI job `e2e`, `LIVE=1`): real script, test mode, two `Beniweb · PRUEBA` emails to the owners per run.
- Free Gmail sends to ~100 recipients/day from Apps Script; each request uses 3. Daily and hourly caps in `Code.gs`.
- Photos: no EXIF (GPS), gallery areas must add up to a multiple of 6, old bathroom photos are deliberately not used.
- The hero photo is the owner's sunrise shot; the Drive photo zoomed to the beach was too low-res.

## Consequences
New sessions get the whole picture from AGENTS.md → this ADR → the specific ADR. Keep this file current:
when a part moves or a new gotcha appears, edit it in the same commit.

## Implementation checklist
- [x] Map, data table and gotchas written
- [x] Linked from AGENTS.md

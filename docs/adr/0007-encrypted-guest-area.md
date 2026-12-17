# 0007. Encrypt the guest area in the repo and decrypt it in the browser

- Status: Accepted
- Date: 2026-12-16

## Context
The owners want a private "guest" section with their phones, emails and practical details (WiFi, garage,
check-in), reachable with a username and password and easy to use on a phone. The site is static on
GitHub Pages and the repo is public, so a password check in JavaScript alone protects nothing, and
plain data in the repo would be readable by anyone. ADR 0005 postponed this until the need was clear.

## Decision
- Keep the guest data **encrypted** in `src/guest/vault.json` (published as `/guest/vault.json`).
- One random 256-bit data key encrypts the data with AES-256-GCM. Each user (username + password)
  holds a copy of that key, wrapped with AES-GCM under a key derived from their password with
  PBKDF2-SHA256, 600 000 iterations, random 16-byte salt.
- The page `src/pages/huespedes.html` (`/<lang>/huespedes/`) asks for username and password; `src/guest.js`
  decrypts with Web Crypto and renders contacts (call / WhatsApp / email buttons), useful info
  (with copy buttons) and notes. The unwrapped key stays in `sessionStorage` until the tab closes or "Salir".
- `tools/guest_vault.py` is the only way to edit the vault (init, show, set, add-user, passwd,
  remove-user). Plaintext and passwords never enter the repo. Data format: `docs/guest-data.md`.
- The page is `noindex` and left out of the sitemap (`site.json › private_pages`).

## Consequences
- Works with no server and no new dependency; same speed budget.
- Security rests on password strength: the vault is public, so anyone can try passwords offline.
  Use generated passphrases: `guest_vault.py genpass` picks 4 of 576 words + 2 digits (≈ 43 bits,
  years for one GPU at 600,000 PBKDF2 iterations); ≥ 16 chars enforced. Until 2026-12-17 the list had
  40 words (a 3-word password fell in hours), so passwords from before then must be rotated. Rotate the guest
  password too when it has been widely shared. Don't put door codes or anything critical here.
- Removing a user stops future logins, but someone who saved the old vault and knew the password could
  still read that old copy. For a real revocation, also change the data (and ideally the data key:
  re-run `init` with the current data and re-add users).
- Undo: delete the page, `src/guest.js`, the vault and the nav link.

## Implementation checklist
- [x] Vault format, tool and browser code (`tools/guest_vault.py`, `src/guest.js`)
- [x] Page, strings in 5 languages, header link
- [x] Tests: Python↔browser round-trip, committed vault is encrypted, phone-browser login (skipped without Playwright)
- [x] AGENTS.md, GLOSSARY.md, skill `guest-area`

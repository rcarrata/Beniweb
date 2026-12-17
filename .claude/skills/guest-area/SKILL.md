---
name: guest-area
description: Change the private guest area of the Miraplaya website (phones, emails, WiFi, notes) or its users and passwords. Use for "add my phone to the guest area", "new password for guests", "give X access".
---

# Guest area (Zona de huéspedes)

Private page `/<lang>/huespedes/`. Its data is encrypted in `src/guest/vault.json`; the browser decrypts it
with the user's password (ADR 0007). **Never commit plaintext data or passwords**, never write them in
commit messages, PRs or files in the repo.

You need one existing user's password (`--as`) for anything except `users`, `remove-user` and `genpass`.
Ask the owners for it if you don't have it. Pass passwords through environment variables, not arguments:
`GUEST_VAULT_PASSWORD` (the `--as` user) and `GUEST_VAULT_NEW_PASSWORD` (the user being created or changed).

## Change the information

1. Export the current data to a file **outside the repo**:
   `GUEST_VAULT_PASSWORD=… python3 tools/guest_vault.py show --as admin > ~/private/guest-data.json`
2. Edit it. Format: `docs/guest-data.md`. Write Spanish first, then en, fr, de, ca. Only facts the owners gave.
3. Save it: `GUEST_VAULT_PASSWORD=… python3 tools/guest_vault.py set --as admin ~/private/guest-data.json`
4. Check: `show` again, then `python3 -m pytest -q` (includes a real phone-browser login if Playwright is installed).
5. Commit only `src/guest/vault.json` (rule 10 in AGENTS.md for the message). Push deploys.

## Users and passwords

- List: `python3 tools/guest_vault.py users`
- Suggest a password: `python3 tools/guest_vault.py genpass` → English words in CamelCase + 2 digits, no dashes
  (owners' preference: international, easy to type). Always 4 words, guest and admin alike; ≥ 16 characters enforced.
  The vault is public, so a 3-word password from a short list falls to one GPU in hours (ADR 0007).
- Add: `GUEST_VAULT_PASSWORD=<admin pw> GUEST_VAULT_NEW_PASSWORD=<new pw> python3 tools/guest_vault.py add-user ana --as admin`
- Change a password: same with `passwd <user>`.
- Remove: `python3 tools/guest_vault.py remove-user <user>`. Old copies of the vault stay readable with
  the old password, so also change the data that mattered (e.g. WiFi key) when revoking someone.

Give new passwords to the owners in the conversation, never in the repo.

## Change the page itself

Texts: `guest.*` keys in `src/i18n/*.json` (skill `edit-content`). Layout: `src/guest.js` (`render`) and the
`.guest*`/`.g-*` rules in `src/styles.css`. Template: `src/pages/huespedes.html`.

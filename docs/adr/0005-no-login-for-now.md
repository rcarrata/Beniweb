# 0005. No login until we know what it protects

- Status: Superseded by 0007
- Date: 2026-12-16

## Context
The owners mentioned "login, user/password if possible". GitHub Pages serves every file publicly, so a
password check in the browser protects nothing.

## Decision
Ship without login. If a private guest area is wanted (door codes, WiFi, check-in steps), serve that
content from the Apps Script (password checked server-side, content returned only on success), or use a
proper auth provider. Write a new ADR when the owners decide.

## Consequences
Nothing private may be put in the site until this is resolved.

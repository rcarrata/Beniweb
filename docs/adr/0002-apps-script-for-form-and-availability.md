# 0002. Use a Google Apps Script web app for the request form and availability

- Status: Accepted
- Date: 2026-12-16

## Context
GitHub Pages can't run server code. Requests must reach both owners by email, the guest must get an
automatic "we will answer as soon as possible" reply, and taken dates live in a shared Google Calendar
that must stay private.

## Decision
`apps-script/Code.gs`, deployed from Roberto's Google account as a web app ("Execute as me", "Anyone").
- `POST` → `MailApp` emails owners (reply-to guest) + guest acknowledgement in their language.
- `GET ?action=busy` → busy ranges from the calendar (cached 10 min). Events titled `[Pendiente] …` don't block.
- Private config (owner emails, calendar ID, sheet ID, signature) in Script properties.
- Browser sends `Content-Type: text/plain` JSON to avoid a CORS preflight.
- Anti-spam: honeypot field, minimum fill time, per-email and global hourly limits.

## Consequences
- Free, emails come from the owners' real Gmail. ~100 emails/day quota (2 per request).
- Redeploying must use "Manage deployments → New version" to keep the same URL.
- If spam grows: add Cloudflare Turnstile (new ADR).

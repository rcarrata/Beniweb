# 0013. Use Cloudflare Web Analytics for cookieless visit counts

- Status: Accepted
- Date: 2026-12-18

## Context
Roberto (2026-12-18) wants to see how many people visit the site. Search Console only shows Google searches. The
site has no trackers and no analytics cookies (AGENTS.md rule 4, privacy page), and must stay fast. The domain
`miraplaya.com` is already in Roberto's Cloudflare account, as DNS only (grey cloud) because GitHub Pages serves it.

## Decision
- Cloudflare Web Analytics site created for host `miraplaya.com` in Roberto's Cloudflare account (no auto-install,
  because the zone is not proxied). Its public site token is `src/site.json › analytics_token`.
- `src/templates/base.html` adds the beacon (`static.cloudflareinsights.com/beacon.min.js`, `defer`) to every
  page when that token is set. Empty or missing token = no beacon.
- Privacy page (`legal.sections` "Cookies", all languages) names Cloudflare Web Analytics and what it collects.
- Chosen over Google Analytics (needs consent + cookies, heavier) and over Search Console alone (no visit counts).

## Consequences
- No cookies, no localStorage, no IP stored by the beacon, so the cookie notice does not change.
- One small third-party script (~6 KB, deferred), not part of the first-view budget measured by the tests.
- Data: Cloudflare dashboard › Analytics & Logs › Web Analytics › miraplaya.com.
- Visits from browsers that block the beacon are not counted.
- Undo: delete `analytics_token` from `site.json` and the sentence from the privacy page.

## Implementation checklist
- [x] Site in Cloudflare Web Analytics, token in site.json, beacon in base.html
- [x] Privacy text in es, en, fr, de, va
- [x] Test: the beacon is the only external script and the privacy page names it
- [x] AGENTS.md / ADR 0008 updated

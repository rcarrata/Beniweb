# 0004. Deploy to GitHub Pages with GitHub Actions

- Status: Accepted
- Date: 2026-12-16

## Context
Hosting must be free and automatic. Build output shouldn't clutter commits.

## Decision
`.github/workflows/pages.yml`: on push to `main`, install deps, run tests, `python3 build.py`, upload
`_site/` and deploy with `actions/deploy-pages`. Repo `rcarrata/beniweb` is public (Pages on free plan).

## Consequences
- A failing test blocks deployment (good).
- Custom domain later: add `CNAME` handling in `build.py` and set `base_url` in `site.json`.

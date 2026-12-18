# 0012. Describe the site for search engines and move to miraplaya.com with one setting

- Status: Accepted
- Date: 2026-12-18

## Context
The owners want the site found on Google and plan to buy `miraplaya.com` (DNS at Cloudflare). The site lives
today at `rcarrata.github.io/Beniweb/`. The switch must be quick, must not break links already shared, and the
public pages must keep the privacy rule (area only, no exact pin).

## Decision
**Search engines.** `build.py` and `base.html` produce, for every page and language:
- a canonical URL, `hreflang` links to the five translations (`va` is `ca`) and `x-default` → the Spanish page;
- Open Graph tags with image size and alt text, and `og:locale:alternate` for the other languages;
- on the home page, JSON-LD `@graph` with `WebSite` and `VacationRental` (Google's shape: `containsPlace` →
  `Accommodation` with occupancy, rooms, m², amenities; 16 photos; the registration number as `identifier`).
  Coordinates stay rounded to two decimals (~1 km) and there is no `streetAddress`;
- `sitemap.xml` with each page's translations (`xhtml:link`), private pages left out; `robots.txt` points to it
  and keeps `/guest/` (the encrypted vault) out of crawlers. The guest page is `noindex`.
Titles carry the brand and "alquiler / to rent"; titles ≤ 70 and descriptions ≤ 160 characters (tested).

**Custom domain.** `src/site.json › base_url` is the only place that names the host. Every link inside the site
is relative, and the 404 page and `robots.txt` take their path from `base_url`. The switch is:
1. Cloudflare DNS for `miraplaya.com`: four `A` records `@` → `185.199.108.153`, `185.199.109.153`,
   `185.199.110.153`, `185.199.111.153` (optionally the four `AAAA` `2606:50c0:8000::153` … `8003::153`), and
   `CNAME www` → `rcarrata.github.io`. All **DNS only (grey cloud)** so GitHub can issue the HTTPS certificate.
2. GitHub › account Settings › Pages › *Verified domains*: add `miraplaya.com` (a TXT record in Cloudflare), so no
   one else can claim it.
3. Repo Settings › Pages › *Custom domain*: `miraplaya.com`, wait for the check, then tick *Enforce HTTPS*.
   With the Actions workflow no `CNAME` file is needed (GitHub ignores it).
4. A one-line PR: `base_url` → `https://miraplaya.com`. Merge, and Pages redeploys.
5. Google Search Console: add the *Domain* property with a TXT record in Cloudflare and submit
   `https://miraplaya.com/sitemap.xml`. Same for Bing Webmaster Tools (it can import from Search Console).

GitHub redirects old `rcarrata.github.io/Beniweb/...` links to the custom domain; check one shared link after the switch.
Source: [GitHub Docs, managing a custom domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

## Consequences
- Search results and link previews show the right language and photo. `robots.txt` only takes effect at a domain
  root, so it starts to matter after the switch.
- Cloudflare's orange-cloud proxy can be turned on later (SSL mode *Full (strict)*), but it is not needed: GitHub
  already serves through a CDN. Leave it grey unless there is a reason.
- Undo: remove the custom domain in Pages settings and set `base_url` back; github.io works again at once.
- The Apps Script backend does not check the page origin, so the form keeps working after the switch.

## Implementation checklist
- [x] Meta, hreflang, JSON-LD, sitemap with alternates, robots
- [x] Tests (`tests/test_seo.py`), including a build with `base_url = https://miraplaya.com`
- [x] AGENTS.md and ADR 0008 updated
- [ ] Owners: buy the domain, DNS records, verify, set custom domain, then the `base_url` PR

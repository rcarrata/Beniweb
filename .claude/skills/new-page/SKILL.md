---
name: new-page
description: Add a new page to the Miraplaya website (e.g. guest guide, house rules, things to do, FAQ) in all languages, with its own URL and nav link.
---

# Add a page

A page = one template in `src/pages/<id>.html` + strings in every language. The build makes
`/<lang>/<id>/` for each language automatically. `index.html` is the home page.

## Steps

1. Pick an id: short, lowercase, Spanish, dashes (`guia`, `normas`, `que-hacer`). It becomes the URL.
2. Strings: in every `src/i18n/<lang>.json`, add
   ```json
   "pages": { "...": {}, "guia": { "title": "Guía del huésped · Miraplaya", "description": "…" } }
   ```
   and a top-level section for the page body, e.g. `"guia": { "title": "...", "items": [[..., ...]] }`.
   Same keys in every language (tests enforce it).
3. Template `src/pages/guia.html`:
   ```jinja
   {% extends "base.html" %}
   {% block content %}
   <section class="sec" aria-labelledby="h-guia">
     <header class="sec-head"><span class="num">01</span><h1 id="h-guia">{{ t.guia.title }}</h1></header>
     <ul class="ruled">{% for i in t.guia["items"] %}<li><strong>{{ i[0] }}</strong><span>{{ i[1] }}</span></li>{% endfor %}</ul>
   </section>
   {% endblock %}
   ```
   Exactly one `<h1>`. Reuse existing classes (`sec`, `sec-head`, `split`, `ruled`, `lead`, `prices`)
   before writing new CSS. Images: `{{ img("photo-name", "(min-width: 960px) 45vw, 100vw") }}`.
   Links to other pages: `{{ home }}` is this language's home (`{{ home }}guia/`).
   Use `t.x["items"]`, not `t.x.items` (Jinja would call dict.items).
4. Navigation (optional): add `{"key": "guide", "href": "guia/"}` to `site.json › nav` and
   `"guide": "Guía"` to `nav` in every language. On the home page anchors look like `#piso`.
5. If the page holds anything private (door codes, WiFi, phones, exact address), it does not go on a
   public page: GitHub Pages is public. Put it in the encrypted guest area instead (skill `guest-area`, ADR 0007).
6. `python3 -m pytest -q`, `python3 build.py --serve`, check `/es/guia/` and one other language.

# 0003. One URL and one JSON file per language

- Status: Accepted
- Date: 2026-12-16

## Context
Visitors are Spanish, Valencian and foreign (English, French, German). Language must be switchable
from the header ("tabs") and indexable by search engines.

## Decision
Each language is a folder (`/es/`, `/en/`, `/fr/`, `/de/`, `/va/`) built from `src/i18n/<lang>.json`.
Header shows language tabs linking to the same page in each language, with `hreflang` alternates.
The root `/` redirects to the saved choice, else the browser language, else Spanish.
`es.json` is the reference; tests require every file to have the same structure.

## Consequences
- Adding a language: add the code to `site.json › languages` and a translated JSON file.
- Every new string must be added to all five files (tests catch omissions).

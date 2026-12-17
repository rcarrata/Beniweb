# 0009. Use our own range picker instead of native date inputs

- Status: Accepted
- Date: 2026-12-17

## Context
The owner tested on an iPhone: empty `type=date` fields render as blank boxes until tapped, and arrival and
departure are two separate wheels, so choosing "1 → 17 January" kept resetting. Guests expect the
airline/hotel pattern: one calendar, first tap = arrival, second tap = departure, range highlighted.

## Decision
- All four date fields (hero search and request form) are readonly text inputs (`.dt`, `data-k="a"|"b"`) that open
  one `<dialog class="picker">` with 12 months (2 columns on desktop, 1 scrolling column on phones).
- One shared range for the page (`pickA`, `pickB` in `app.js`) drives the picker, the inline availability calendar,
  the visible fields (formatted with `Intl`) and the hidden form inputs `from`/`to` (ISO, what the script receives).
- Rules: first tap = arrival. Days closer than `site.json › min_days` are greyed (`.short`) and a tap there shows a hint.
  Valid departures are bold (`.end-ok`) and stop at the first busy night (check-out that morning is allowed).
  A tap before the arrival, or after a complete range, starts again. Choosing the departure closes the picker.
- No dependency added (vanilla JS, ~150 lines), keeping ADR 0001's "no frameworks" rule.

## Consequences
Same behaviour on every browser, and the minimum stay is enforced while picking, not after sending.
Keyboard users open the picker with Enter/Space/↓ on the field. If the picker ever breaks, the form still validates
on submit and the script validates again (`MIN_DAYS`). Covered by `tests/form_browser.js`
(`test_request_form_in_a_phone_browser`), which fills every field, tries a too-short stay and sends the form
against a fake endpoint.

## Implementation checklist
- [x] Picker dialog, shared range, hidden ISO inputs
- [x] Strings `book.pick_*`, `book.nights`, `book.f_date_ph` in all languages
- [x] Browser test for the whole form
- [x] AGENTS.md and ADR 0008 updated

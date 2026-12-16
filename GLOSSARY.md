# Glossary

Words used in the code, the copy and conversations with the owners.

| Term | Meaning |
|---|---|
| **Miraplaya** | The residential complex (Apartamentos Miraplaya) the flat is in. Also the site's brand name. |
| **Heliópolis** | The beach in front of the complex, south part of Benicàssim. Valencian: *Heliòpolis*. |
| **La Curva** | The quiet southern stretch of Heliópolis where Miraplaya is. |
| **Benicàssim** | The town (Castelló province, Valencian Community). Spanish spelling *Benicasim* also seen. |
| **Urbanización** | Private residential complex with shared pool, gardens and concierge. In code: `community`. |
| **Conserjería** | Concierge / porter service of the complex. |
| **Sofá-cama nido** | Trundle sofa bed (a second bed slides out underneath); sleeps two in the living room. |
| **Alquiler de temporada** | Seasonal (mid-term) rental under Spanish law: stays with a stated non-holiday reason (work, study…). Used October–June. |
| **Registro (número de registro)** | Official seasonal-rental registration number; must be shown on any listing. In `site.json › registration`. |
| **Quincena** | A fortnight (1st–15th or 16th–end of month). Summer lets are by quincena or full month. |
| **Solicitud** | A date *request* from a guest. Not a confirmed booking; owners reply by email. |
| **Ocupado / busy** | Dates blocked in the shared Google Calendar; shown struck through on the site. |
| **Pendiente** | Calendar events titled `[Pendiente] …` are unconfirmed and do **not** block dates. |
| **Endpoint** | The Apps Script web-app URL in `site.json › form_endpoint`. |
| **Page id** | File name in `src/pages/` without `.html`; also the key in `i18n › pages`. `index` = home. |
| **Layout (photo)** | Gallery cell size: small (2×1), tall (2×2), wide (3×2), big (4×2) on a 6-column grid. |
| **es / en / fr / de / va** | Language folders. `va` = Valencian, `lang="ca"`. |
| **Zona de huéspedes** | Private guest area, `/<lang>/huespedes/`. Page id `huespedes`; in code `guest`. |
| **Vault** | `src/guest/vault.json`: the guest data, encrypted. Each user unlocks it with their own password. |
| **admin / invitado** | The two vault users: owners (`admin`) and the shared guest login (`invitado`). |
| **Estancia mínima** | Minimum stay: 11 days (`site.json › min_days`). Required for seasonal rental; the reason is not shown on the site. |
| **Aviso de cookies** | The cookie/storage notice (`.cookie` in base.html). Accept / Reject; choice kept in `localStorage.consent`. |

# Guest area data format

What `tools/guest_vault.py set --as <user> data.json` expects. Keep the plaintext file **outside the repo**
(e.g. `~/private/guest-data.json`) and delete any temporary copy.

Any text can be a plain string (same in every language) or an object keyed by language:
`{"es": "…", "en": "…", "fr": "…", "de": "…", "ca": "…"}` (Valencian is `ca`). Missing languages fall back to `es`.

```json
{
  "intro": {"es": "Aquí tienes nuestros contactos…", "en": "Here are our contacts…"},
  "contacts": [
    {"name": "Roberto", "role": {"es": "Propietario"}, "phone": "+34 600 000 000",
     "email": "someone@example.com", "whatsapp": true}
  ],
  "items": [
    {"icon": "wifi", "label": {"es": "WiFi", "en": "WiFi"}, "value": "Red: X · Clave: Y"},
    {"icon": "home", "label": {"es": "Dirección"}, "value": "Av. Ferrandis Salvador 308…",
     "href": "https://maps.google.com/?q=…"},
    {"icon": "alert", "label": {"es": "Emergencias"}, "value": "112", "href": "tel:112", "copy": false}
  ],
  "notes": {"es": ["La piscina abre todo el verano."], "en": ["The pool is open all summer."]}
}
```

- `contacts[]`: `phone` adds Call and WhatsApp buttons (set `"whatsapp": false` to hide WhatsApp);
  `email` adds an Email button. All fields except `name` are optional.
- `items[]`: `icon` is any sprite icon in `src/templates/base.html` (`wifi`, `key`, `home`, `car`,
  `phone`, `alert`, `info`, `pool`, `beach`…). `href` makes the value a link. A Copy button shows unless `"copy": false`.
- `notes`: a list of short sentences per language, shown with check marks.

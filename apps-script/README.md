# Form and availability backend (Google Apps Script)

The website is static, so it can't send email by itself. `Code.gs` is a small
Google Apps Script web app that runs under Roberto's Google account:

- **POST** from the request form: emails Roberto and Raquel (reply-to = the guest),
  and sends the guest an automatic "we will answer you as soon as possible" email
  in their language. Optional: logs to a Google Sheet and adds a `[Pendiente]` event.
- **GET `?action=busy`**: returns the taken dates from the shared Google Calendar,
  so the site's calendar can grey them out without making the calendar public.

## Set up (once, about 5 minutes)

1. Go to <https://script.google.com> → **New project**. Name it `Miraplaya web`.
2. Replace the contents of `Code.gs` with this folder's `Code.gs`.
3. **Project Settings (⚙️) → Script properties → Add**. These stay private
   (the GitHub repo is public, so emails never go in the code):
   - `OWNERS` = `you@gmail.com,raquel@…` (comma-separated)
   - `CALENDAR_ID` = Google Calendar → the shared calendar → Settings →
     *Integrate calendar* → Calendar ID. Skip it to hide availability.
   - `SHEET_ID` (optional) = ID of a Google Sheet to log every request.
   - `SIGNATURE` (optional) = how the guest email is signed, e.g. `Roberto y Raquel`.
4. Run the `selfTest` function once (▶). Google asks for permission to send mail
   and read the calendar: accept.
5. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the web app URL (`https://script.google.com/macros/s/…/exec`) into
   `src/site.json` → `form_endpoint`, commit and push. The site redeploys itself.

## Where the live script is

- Apps Script project **"Beniweb"** (until 2026-12-17 "Proyecto sin título"), standalone, in Roberto's Google Drive, folder
  *Piso_Benicassim › Beniweb* (next to the "Fotos nuevas Beniweb" folder). Open it (only works logged in as him):
  <https://script.google.com/d/10CAj8vgZo7Z-fTy9gUU5HN7vI60dtPYPv5UrRX49SsST8vfgi9mbVHDv/edit>
- Or: <https://script.google.com> → *My projects*, or Google Drive → search "Beniweb".
- Web app URL: `src/site.json › form_endpoint`. Renaming the project doesn't change it.
- Private settings: the `LOCAL` block at the top of the deployed code and *Project settings → Script properties*.
  They exist only there. GitHub holds the same code without them.

## Current deployment (2026-12-17)

Since 2026-12-17 the code lives in one file `Beniweb.gs` (the `LOCAL` block on top, then this folder's `Code.gs`),
deployed as a new **Web app** deployment (execute as Roberto, access: anyone). Its `/exec` URL is in
`src/site.json › form_endpoint`; the earlier deployment was archived. To update it later use
*Manage deployments → ✏️ → New version* on that same deployment so the URL stays.

## First deployment (2026-12-16)

Deployed from Roberto's account as one file: a `var LOCAL = {…}` block (OWNERS, CALENDAR_NAME,
SHARE_WITH, SIGNATURE) pasted above `Code.gs`. That block lives only in the Apps Script project, never here.
On first use the script created the calendar **"Miraplaya alquiler"** and shared it with Raquel; its ID is
stored in the Script properties. An all-day event in that calendar = busy dates on the website.

## Changing the script later (ADR 0010)

1. Change `Code.gs` here, **bump `VERSION`** (CI fails the PR otherwise) and add or update its Node test.
2. After the PR is merged, Roberto pastes the new `Code.gs` below his `LOCAL` block in the Apps Script editor,
   then **Deploy → Manage deployments → ✏️ → Version: New version**. Same deployment = same URL.
3. Check: opening the `/exec` URL in a browser shows `"version": "<the new VERSION>"`. Until then every CI run
   shows a warning "live Apps Script is …".

## Limits

Free Gmail accounts can send to about 100 recipients a day from Apps Script. Each request
uses 3 (two owners + the guest). The script accepts at most 3 requests per email per hour,
30 per hour in total, 5 per email per day and 25 per day in total (`CONFIG` in `Code.gs`),
and silently drops obvious bots (hidden honeypot field, form sent in under 3 seconds).
The acknowledgement to the guest never repeats the name they typed, so the form can't be used
to send a stranger's text from the owners' Gmail.

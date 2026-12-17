/**
 * Miraplaya · form and availability backend (Google Apps Script web app).
 *
 * Runs under the Google account that deploys it, so every email is sent from
 * that Gmail. The website talks to it in two ways:
 *   GET  ?action=busy   -> {"busy": [["2027-07-01","2027-07-16"], ...]}  (end date exclusive)
 *   POST (JSON body)    -> emails the owners + sends the guest an acknowledgement
 *
 * Setup and redeploy steps: apps-script/README.md. Decision records: docs/adr/0002, 0010.
 */

// Bump on every change to this file (CI checks it). After redeploying, GET ?action=version must
// return this value; CI warns while the live script is behind the repo (ADR 0010).
const VERSION = '2026-12-17.2';

// Private values (never in this public repo) come from, in order:
//   1. Project Settings > Script properties
//   2. a `Local.gs` file that exists only in the deployed project:  var LOCAL = { OWNERS: '…', … };
// Keys:
//   OWNERS         comma-separated emails that receive each request
//   CALENDAR_ID    Google Calendar with the stays. If missing and CALENDAR_NAME is set, the script
//                  creates that calendar on first use, shares it with SHARE_WITH and remembers its ID.
//   CALENDAR_NAME  e.g. 'Miraplaya alquiler'
//   SHARE_WITH     comma-separated emails that get edit access to the created calendar
//   SHEET_ID       optional Google Sheet to log every request
//   SIGNATURE      how the guest email is signed
const PROPS = Object.assign({},
  (typeof LOCAL !== 'undefined') ? LOCAL : {},
  (typeof PropertiesService !== 'undefined') ? PropertiesService.getScriptProperties().getProperties() : {});

const CONFIG = {
  OWNERS: String(PROPS.OWNERS || '').split(',').map(s => s.trim()).filter(Boolean),
  CALENDAR_ID: PROPS.CALENDAR_ID || '',
  CALENDAR_NAME: PROPS.CALENDAR_NAME || '',
  SHARE_WITH: String(PROPS.SHARE_WITH || '').split(',').map(s => s.trim()).filter(Boolean),
  // Events whose title starts with this prefix do NOT block dates (e.g. unconfirmed requests).
  PENDING_PREFIX: '[Pendiente]',
  // true: every request also creates a "[Pendiente] …" all-day event in the calendar.
  ADD_PENDING_EVENTS: false,
  SHEET_ID: PROPS.SHEET_ID || '',
  // Shortest stay accepted, in days (departure - arrival). Same value as site.json › min_days.
  MIN_DAYS: 11,
  SITE_NAME: 'Miraplaya · Benicàssim',
  MAIL_TAG: 'Beniweb',  // first word of every subject the owners get, easy to filter in Gmail
  MONTHS_AHEAD: 18,
  // Anti-spam
  MIN_FILL_MS: 3000,        // humans take longer than this to fill the form
  MAX_PER_EMAIL_HOUR: 3,
  MAX_TOTAL_HOUR: 30,
  // Daily caps keep Gmail's ~100 recipients/day for real guests. Each request = 2 owners + 1 guest.
  MAX_PER_EMAIL_DAY: 5,
  MAX_TOTAL_DAY: 25,
};

/* ------------------------------------------------------------------ GET */

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || '';
  if (action === 'busy') return json_({ busy: busyRanges_() });
  return json_({ ok: true, service: CONFIG.SITE_NAME, version: VERSION });
}

/** Busy date ranges [start, endExclusive] as YYYY-MM-DD, cached for 10 minutes. */
function busyRanges_() {
  ensureCalendar_();
  if (!CONFIG.CALENDAR_ID) return [];
  const cache = CacheService.getScriptCache();
  const hit = cache.get('busy');
  if (hit) return JSON.parse(hit);

  const cal = CalendarApp.getCalendarById(CONFIG.CALENDAR_ID);
  if (!cal) return [];
  const tz = Session.getScriptTimeZone();
  const from = new Date(); from.setHours(0, 0, 0, 0);
  const to = new Date(from); to.setMonth(to.getMonth() + CONFIG.MONTHS_AHEAD + 1);

  const ranges = cal.getEvents(from, to)
    .filter(ev => ev.getTitle().indexOf(CONFIG.PENDING_PREFIX) !== 0)
    .map(ev => {
      if (ev.isAllDayEvent()) {
        return [fmt_(ev.getAllDayStartDate(), tz), fmt_(ev.getAllDayEndDate(), tz)];
      }
      // Timed event: block the nights from its start day up to (not including) its end day.
      const s = fmt_(ev.getStartTime(), tz);
      let end = fmt_(ev.getEndTime(), tz);
      if (end <= s) { const n = new Date(ev.getStartTime()); n.setDate(n.getDate() + 1); end = fmt_(n, tz); }
      return [s, end];
    })
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));

  cache.put('busy', JSON.stringify(ranges), 600);
  return ranges;
}

/** Creates the stays calendar once (if CALENDAR_NAME is set and there is no CALENDAR_ID) and shares it. */
function ensureCalendar_() {
  if (CONFIG.CALENDAR_ID || !CONFIG.CALENDAR_NAME) return;
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let id = props.getProperty('CALENDAR_ID');
    if (!id) {
      const cal = CalendarApp.createCalendar(CONFIG.CALENDAR_NAME, {
        summary: 'Estancias del piso. Un evento = días ocupados. Los títulos que empiezan por ' +
                 CONFIG.PENDING_PREFIX + ' no bloquean.',
        timeZone: 'Europe/Madrid',
      });
      id = cal.getId();
      props.setProperty('CALENDAR_ID', id);
      CONFIG.SHARE_WITH.forEach(email => {
        try { // Calendar REST API with the script's own token: no advanced service to enable.
          UrlFetchApp.fetch('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(id) + '/acl', {
            method: 'post', contentType: 'application/json',
            headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
            payload: JSON.stringify({ role: 'writer', scope: { type: 'user', value: email } }),
          });
        } catch (err) { console.error('share ' + email + ': ' + err); }
      });
    }
    CONFIG.CALENDAR_ID = id;
  } finally { lock.releaseLock(); }
}

/* ----------------------------------------------------------------- POST */

function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    // Bots: honeypot filled or form submitted impossibly fast. Pretend success, do nothing.
    if (d.website || Number(d.elapsed || 0) < CONFIG.MIN_FILL_MS) return json_({ ok: true });

    const r = clean_(d);
    const problem = validate_(r);
    if (problem) return json_({ ok: false, error: problem });
    if (!rateOk_(r.email)) return json_({ ok: false, error: 'rate' });

    notifyOwners_(r);  // owners first: if anything fails later, they still have the request
    try {
      acknowledgeGuest_(r, r.test ? CONFIG.OWNERS.join(',') : r.email);
    } catch (err) {
      console.error('ack: ' + err);
      MailApp.sendEmail({ to: CONFIG.OWNERS.join(','), name: CONFIG.SITE_NAME,
        subject: CONFIG.MAIL_TAG + ' · No se pudo enviar el acuse a ' + r.email,
        body: 'La solicitud llegó bien, pero el acuse automático al huésped falló (' + err + '). Escribidle vosotros.' });
    }
    if (r.test) return json_({ ok: true, test: true });  // end-to-end check: nothing else to touch
    if (CONFIG.ADD_PENDING_EVENTS && CONFIG.CALENDAR_ID) addPendingEvent_(r);
    if (CONFIG.SHEET_ID) logRow_(r);

    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

function clean_(d) {
  // One line per field (no line breaks reach a mail header); only the message keeps its lines.
  const s = (v, n) => String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);
  const text = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  return {
    name: s(d.name, 120), email: s(d.email, 160).toLowerCase(), phone: s(d.phone, 40),
    from: s(d.from, 10), to: s(d.to, 10), guests: s(d.guests, 2), type: s(d.type, 80),
    message: text(d.message, 3000), lang: s(d.lang, 5) || 'es', page: s(d.page, 300),
    // Test mode (tests/test_live.py): both emails go to the owners only, marked PRUEBA.
    test: d.test === true || d.test === '1' || d.test === 'true',
  };
}

function validate_(r) {
  if (!r.name) return 'name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return 'email';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.from) || !/^\d{4}-\d{2}-\d{2}$/.test(r.to)) return 'dates';
  if (r.to <= r.from) return 'dates';
  if (nights_(r.from, r.to) < CONFIG.MIN_DAYS) return 'short';
  return '';
}

/** Hourly limits in the cache; daily limits in Script properties (the cache keeps at most 6 h). */
function rateOk_(email) {
  const cache = CacheService.getScriptCache();
  const bump = key => { const n = Number(cache.get(key) || 0) + 1; cache.put(key, String(n), 3600); return n; };
  if (bump('e:' + email) > CONFIG.MAX_PER_EMAIL_HOUR || bump('all') > CONFIG.MAX_TOTAL_HOUR) return false;

  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const key = 'day:' + fmt_(new Date(), Session.getScriptTimeZone());
    let day = {};
    try { day = JSON.parse(props.getProperty(key) || '{}'); } catch (err) { day = {}; }
    const mine = (day[email] || 0) + 1, total = (day['*'] || 0) + 1;
    if (mine > CONFIG.MAX_PER_EMAIL_DAY || total > CONFIG.MAX_TOTAL_DAY) return false;
    day[email] = mine; day['*'] = total;
    Object.keys(props.getProperties()).forEach(k => { if (k.indexOf('day:') === 0 && k !== key) props.deleteProperty(k); });
    props.setProperty(key, JSON.stringify(day));
    return true;
  } finally { lock.releaseLock(); }
}

/* --------------------------------------------------------------- emails */

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** '2027-01-11' → '11 ene 2027' */
function dayEs_(iso) { const p = iso.split('-').map(Number); return p[2] + ' ' + MONTHS_ES[p[1] - 1] + ' ' + p[0]; }

/** e.g. "Beniweb · Solicitud de reserva · 11 ene → 18 ene 2027 · 7 noches · Ana García" */
function ownerSubject_(r) {
  const a = dayEs_(r.from), b = dayEs_(r.to), sameYear = r.from.slice(0, 4) === r.to.slice(0, 4);
  return [CONFIG.MAIL_TAG].concat(r.test ? ['PRUEBA'] : []).concat(['Solicitud de reserva',
    (sameYear ? a.slice(0, -5) : a) + ' → ' + b, nights_(r.from, r.to) + ' noches', r.name]).join(' · ');
}

function notifyOwners_(r) {
  const tz = Session.getScriptTimeZone();
  const received = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm');
  const tel = r.phone.replace(/[^\d+]/g, '');
  const page = /^https:\/\//.test(r.page) ? r.page : '';
  const link = (href, text) => '<a href="' + esc_(href) + '">' + esc_(text) + '</a>';
  // [label, plain value, html value]
  const rows = [
    ['Nombre', r.name], ['Email', r.email, link('mailto:' + r.email, r.email)],
    ['Teléfono', r.phone || '—', tel ? link('tel:' + tel, r.phone) : '—'],
    ['Llegada', dayEs_(r.from)], ['Salida', dayEs_(r.to)], ['Noches', String(nights_(r.from, r.to))],
    ['Personas', r.guests], ['Tipo', r.type || '—'], ['Idioma', r.lang],
    ['Recibida', received], ['Enviada desde', page || '—', page ? link(page, page) : '—'],
  ];
  const overlap = overlapsBusy_(r.from, r.to);
  const html =
    '<div style="font:15px/1.5 -apple-system,Segoe UI,sans-serif;color:#1c1a17">' +
    (overlap ? '<p style="color:#b0532f"><b>Fechas ocupadas:</b> coinciden con días ya bloqueados en el calendario.</p>' : '') +
    '<table cellpadding="6" style="border-collapse:collapse">' +
    rows.map(([k, v, h]) => '<tr><td style="color:#6a6358">' + k + '</td><td><b>' + (h || esc_(v)) + '</b></td></tr>').join('') +
    '</table><p style="white-space:pre-wrap;border-left:3px solid #d8cfbf;padding-left:12px">' + esc_(r.message || '(sin mensaje)') + '</p>' +
    '<p style="color:#6a6358;font-size:13px">Al huésped le llega ahora un acuse automático en su idioma (si falla, os llega otro aviso). ' +
    'Responde a este correo para contestar directamente a ' + esc_(r.name) + '.</p></div>';

  MailApp.sendEmail({
    to: CONFIG.OWNERS.join(','),
    replyTo: r.email,
    name: CONFIG.SITE_NAME,
    subject: ownerSubject_(r),
    htmlBody: html,
    body: (overlap ? 'FECHAS OCUPADAS: coinciden con días bloqueados en el calendario.\n\n' : '') +
      rows.map(([k, v]) => k + ': ' + v).join('\n') + '\n\n' + (r.message || '(sin mensaje)'),
  });
}

const REPLY = {
  es: { s: 'Hemos recibido tu solicitud', h: 'Hola', b: 'Gracias por escribirnos. Hemos recibido tu solicitud y te responderemos lo antes posible.', d: 'Fechas', g: 'Personas', bye: 'Un saludo,' },
  en: { s: 'We have received your request', h: 'Hello', b: 'Thank you for writing. We have received your request and will answer you as soon as possible.', d: 'Dates', g: 'Guests', bye: 'Best regards,' },
  fr: { s: 'Nous avons bien reçu votre demande', h: 'Bonjour', b: 'Merci de nous avoir écrit. Nous avons bien reçu votre demande et vous répondrons dès que possible.', d: 'Dates', g: 'Personnes', bye: 'Bien cordialement,' },
  de: { s: 'Wir haben Ihre Anfrage erhalten', h: 'Hallo', b: 'Vielen Dank für Ihre Nachricht. Wir haben Ihre Anfrage erhalten und antworten Ihnen so schnell wie möglich.', d: 'Termine', g: 'Personen', bye: 'Viele Grüße,' },
  ca: { s: 'Hem rebut la teua sol·licitud', h: 'Hola', b: 'Gràcies per escriure’ns. Hem rebut la teua sol·licitud i et respondrem com més prompte millor.', d: 'Dates', g: 'Persones', bye: 'Una salutació,' },
};

function acknowledgeGuest_(r, to) {
  const t = REPLY[r.lang] || REPLY.es;
  // The guest's name is not repeated: anyone can type any name and address, and this mail goes
  // out from the owners' Gmail, so it must not carry text chosen by a stranger.
  const body = t.h + ',\n\n' + t.b + '\n\n' +
    t.d + ': ' + r.from + ' → ' + r.to + '\n' + t.g + ': ' + r.guests + '\n\n' +
    t.bye + '\n' + (PROPS.SIGNATURE || CONFIG.SITE_NAME);
  MailApp.sendEmail({
    to: to,
    replyTo: CONFIG.OWNERS.join(','),
    name: CONFIG.SITE_NAME,
    subject: (r.test ? '[PRUEBA acuse para ' + r.email + '] ' : '') + CONFIG.SITE_NAME + ' · ' + t.s,
    body: body,
  });
}

/* ------------------------------------------------------ calendar / sheet */

function addPendingEvent_(r) {
  const cal = CalendarApp.getCalendarById(CONFIG.CALENDAR_ID);
  if (!cal) return;
  cal.createAllDayEvent(CONFIG.PENDING_PREFIX + ' ' + r.name, parse_(r.from), parse_(r.to), {
    description: r.email + '\n' + r.phone + '\n' + r.guests + ' pers.\n\n' + r.message,
  });
}

function logRow_(r) {
  const sh = SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(['Fecha', 'Nombre', 'Email', 'Teléfono', 'Llegada', 'Salida', 'Personas', 'Tipo', 'Idioma', 'Mensaje']);
  sh.appendRow([new Date(), r.name, r.email, r.phone, r.from, r.to, r.guests, r.type, r.lang, r.message]);
}

/* -------------------------------------------------------------- helpers */

function overlapsBusy_(from, to) {
  return busyRanges_().some(([a, b]) => from < b && a < to);
}
function nights_(a, b) { return Math.round((parse_(b) - parse_(a)) / 864e5); }
function parse_(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function fmt_(d, tz) { return Utilities.formatDate(d, tz, 'yyyy-MM-dd'); }
function esc_(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor to grant permissions and check the setup. */
function selfTest() {
  if (!CONFIG.OWNERS.length) throw new Error('Set the OWNERS script property first.');
  console.log('Owners:', CONFIG.OWNERS.join(', '));
  ensureCalendar_();
  console.log('Calendar:', CONFIG.CALENDAR_ID || '(none)');
  console.log('Busy ranges:', JSON.stringify(busyRanges_()));
  console.log('Mail quota left today:', MailApp.getRemainingDailyQuota());
}

// Exported for the Node unit tests (ignored by Apps Script).
if (typeof module !== 'undefined') {
  module.exports = { clean_, validate_, nights_, esc_, ownerSubject_, REPLY, CONFIG, VERSION, doGet, doPost };
}

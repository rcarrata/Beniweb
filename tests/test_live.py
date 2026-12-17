"""End-to-end checks against the LIVE Apps Script (ADR 0010). Skipped unless LIVE=1.

CI runs them in the `e2e` job (GitHub can reach script.google.com; agents' sandboxes can't).
Requests use test mode: the script sends both emails to the owners only, with PRUEBA in the subject,
so every run leaves two test emails in the owners' inbox and nothing reaches anyone else.
"""
import json
import os
import re
import subprocess
import time
import urllib.request
from datetime import date, timedelta
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SITE = json.loads((ROOT / "src" / "site.json").read_text())
ENDPOINT = SITE["form_endpoint"]
VERSION = re.search(r"^const VERSION = '([^']+)'", (ROOT / "apps-script" / "Code.gs").read_text(), re.M).group(1)

pytestmark = pytest.mark.skipif(not os.environ.get("LIVE"), reason="live end-to-end checks run only with LIVE=1")


def call(url, body=None):
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Content-Type": "text/plain;charset=utf-8"})
    with urllib.request.urlopen(req, timeout=60) as r:  # follows Apps Script's redirect to googleusercontent
        return json.loads(r.read())


def stay(days_ahead=300, nights=SITE["min_days"] + 3):
    a = date.today() + timedelta(days=days_ahead)
    return a.isoformat(), (a + timedelta(days=nights)).isoformat()


def test_live_script_runs_the_code_in_this_repo():
    live = call(ENDPOINT).get("version")
    assert live == VERSION, (f"live Apps Script reports version {live!r}, repo has {VERSION!r}: paste Code.gs and "
                             "deploy a new version of the same deployment (apps-script/README.md)")


def test_live_busy_dates_are_well_formed():
    busy = call(ENDPOINT + "?action=busy")["busy"]
    assert isinstance(busy, list)
    for a, b in busy:
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", a) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", b) and a < b, (a, b)


def require_current_script():
    """Older scripts ignore test mode and would email the fake guest address: don't send then."""
    live = call(ENDPOINT).get("version")
    if live != VERSION:
        pytest.skip(f"live script is {live!r}, not {VERSION!r}: test mode not available yet")


def test_live_request_sends_test_emails():
    require_current_script()
    a, b = stay()
    res = call(ENDPOINT, {"name": "Prueba automática (API)", "email": f"e2e-api-{int(time.time())}@example.com",
                          "from": a, "to": b, "guests": "2", "type": "Vacaciones", "lang": "es",
                          "message": "Prueba de punta a punta (API). Se puede borrar.", "elapsed": 5000,
                          "page": "https://github.com/rcarrata/Beniweb/actions", "test": "1"})
    assert res == {"ok": True, "test": True}, res


def test_live_request_from_the_real_page_in_a_phone_browser(tmp_path):
    from test_site import build, need_playwright, node, serve  # test_site puts the repo root on sys.path
    require_current_script()
    exe = node()
    need_playwright(exe)
    site = tmp_path / "site"
    build.build(ROOT / "src", site)
    base, srv = serve(site)
    try:
        res = json.loads(subprocess.run([exe, str(ROOT / "tests" / "live_browser.js"), f"{base}es/",
                                         f"e2e-web-{int(time.time())}@example.com", str(SITE["min_days"] + 3)],
                                        capture_output=True, text=True, timeout=120, cwd=ROOT).stdout)
    finally:
        srv.shutdown()
    es = json.loads((ROOT / "src" / "i18n" / "es.json").read_text())
    assert "failed" not in res and not res["errors"], res
    assert res["calStatus"].strip() != es["book"]["cal_offline"], "the calendar could not load busy dates"
    assert res["sentDates"]["from"] == res["picked"][0] and res["sentDates"]["to"] == res["picked"][1], res
    assert res["done"] == es["book"]["ok_title"], res

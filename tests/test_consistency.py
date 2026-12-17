"""Values that live in more than one place must agree (AGENTS.md › How to… › Minimum stay)."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = json.loads((ROOT / "src" / "site.json").read_text())
CODE_GS = (ROOT / "apps-script" / "Code.gs").read_text()


def test_minimum_stay_is_the_same_on_site_backend_and_prices():
    n = SITE["min_days"]
    gs = int(re.search(r"MIN_DAYS:\s*(\d+)", CODE_GS).group(1))
    assert gs == n, f"apps-script/Code.gs MIN_DAYS={gs} but site.json min_days={n} (redeploy the script after fixing)"
    for lang in SITE["languages"]:
        rows = json.dumps(json.loads((ROOT / "src" / "i18n" / f"{lang}.json").read_text())["prices"]["rows"],
                          ensure_ascii=False)
        assert str(n) in rows, f"{lang}.json prices.rows should mention the {n}-day minimum"


def test_guest_email_reply_exists_for_every_site_language():
    for lang in SITE["languages"]:
        code = json.loads((ROOT / "src" / "i18n" / f"{lang}.json").read_text())["lang"]
        assert re.search(rf"^\s*{code}:\s*\{{", CODE_GS, re.M), \
            f"apps-script/Code.gs REPLY has no '{code}' entry: guests writing in {lang} get the Spanish email"


def test_form_and_calendar_look_ahead_agree():
    gs = int(re.search(r"MONTHS_AHEAD:\s*(\d+)", CODE_GS).group(1))
    js = int(re.search(r"const MAX = (\d+);", (ROOT / "src" / "app.js").read_text()).group(1))
    assert gs >= js, f"calendar shows {js} months but the backend only returns {gs} months of busy dates"

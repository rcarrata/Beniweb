"""A first-time visitor's whole journey on a phone (tests/visitor_browser.js)."""
import json
import subprocess

from test_site import ROOT, SRC, need_playwright, node, serve

import build


def test_first_time_visitor_on_a_phone(tmp_path):
    exe = node()
    need_playwright(exe)
    build.build(SRC, tmp_path)
    base, srv = serve(tmp_path)
    try:
        res = json.loads(subprocess.run([exe, str(ROOT / "tests" / "visitor_browser.js"), base],
                                        capture_output=True, text=True, timeout=120, cwd=ROOT).stdout)
    finally:
        srv.shutdown()
    s = res["steps"]
    assert "failed" not in res, res
    assert not res["errors"], f"script errors: {res['errors']}"
    assert not res["missing"], f"missing files: {res['missing']}"
    # lands in Spanish, sees the cookie notice and a loaded hero
    assert s["landed"].endswith("/es/") and s["cookie"] and s["h1"] and s["heroLoaded"]
    assert s["mapsLink"].startswith("https://www.google.com/maps/")
    # the whole page: every image loads, booking bar appears, no sideways scroll
    assert s["allImagesLoaded"], f"images that did not load: {s['notLoaded']}"
    assert s["bookingBar"] and not s["overflowHome"]
    # dates: busy week visible and untouchable, a range can't jump over it, check-out on its first day is fine
    assert s["busyShown"] and s["busyIgnored"]
    assert s["crossBlocked"] and s["checkoutOnBusyStart"]
    assert all(s["heroDates"]), s["heroDates"]
    # hero search carries dates and guests to the form, which is brought into view
    assert s["formInView"]
    assert s["carried"] == {**res["expect"], "guests": "4"}, s["carried"]
    # the request goes out with what the visitor chose
    assert s["sent"] and len(res["posts"]) == 1
    sent = res["posts"][0]
    assert (sent["from"], sent["to"], sent["guests"]) == (res["expect"]["from"], res["expect"]["to"], "4")
    assert sent["email"] == "nuevo@example.com" and sent["lang"] == "es"
    # other languages and pages
    assert s["enLang"] == "en" and s["enH1"] and s["enH1"] != s["h1"]
    for page in ("privacy", "guest"):
        assert s[page]["ok"] and not s[page]["overflow"] and not s[page]["broken"], (page, s[page])

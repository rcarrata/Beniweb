#!/usr/bin/env python3
"""Private guest area: encrypted vault in src/guest/vault.json.

The site is public, so the guest information (phones, emails, WiFi…) is stored
encrypted. Each user (username + password) unlocks the same data key; the browser
does the decryption with Web Crypto (see src/guest.js). Nothing readable is committed.

    python3 tools/guest_vault.py init  --user admin              # new vault, first user
    python3 tools/guest_vault.py show  --as admin                # print the data (JSON)
    python3 tools/guest_vault.py set   --as admin data.json      # replace the data
    python3 tools/guest_vault.py add-user invitado --as admin    # give someone access
    python3 tools/guest_vault.py passwd invitado --as admin      # change a password
    python3 tools/guest_vault.py remove-user invitado
    python3 tools/guest_vault.py users
    python3 tools/guest_vault.py genpass                          # suggest a password

Passwords are asked interactively, or read from GUEST_VAULT_PASSWORD (for --as)
and GUEST_VAULT_NEW_PASSWORD (for the user being created/changed).
Data format: docs/guest-data.md. Decision: docs/adr/0007.
"""
from __future__ import annotations

import argparse
import base64
import getpass
import json
import os
import secrets
import sys
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ROOT = Path(__file__).resolve().parents[1]
VAULT = ROOT / "src" / "guest" / "vault.json"
ITERATIONS = 600_000
# 576 easy English words (tools/words.txt). 4 words + 2 digits ≈ 43 bits: the vault is public, so a
# password must survive an offline GPU attack for years, not hours (docs/adr/0007).
WORDS = (Path(__file__).with_name("words.txt")).read_text().split()
MIN_WORDS = 4


def b64(b: bytes) -> str:
    return base64.b64encode(b).decode()


def unb64(s: str) -> bytes:
    return base64.b64decode(s)


def kek(password: str, salt: bytes, iterations: int) -> bytes:
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations).derive(password.encode())


def wrap(dek: bytes, password: str, iterations: int = ITERATIONS) -> dict:
    salt, iv = os.urandom(16), os.urandom(12)
    return {"salt": b64(salt), "iv": b64(iv), "key": b64(AESGCM(kek(password, salt, iterations)).encrypt(iv, dek, None))}


def unwrap(vault: dict, user: str, password: str) -> bytes:
    u = vault["users"].get(user.lower())
    if not u:
        raise SystemExit(f"no user {user!r}")
    try:
        return AESGCM(kek(password, unb64(u["salt"]), vault["iter"])).decrypt(unb64(u["iv"]), unb64(u["key"]), None)
    except Exception:
        raise SystemExit("wrong password") from None


def seal(vault: dict, dek: bytes, data: dict) -> None:
    iv = os.urandom(12)
    vault["iv"] = b64(iv)
    vault["data"] = b64(AESGCM(dek).encrypt(iv, json.dumps(data, ensure_ascii=False).encode(), None))


def open_data(vault: dict, dek: bytes) -> dict:
    return json.loads(AESGCM(dek).decrypt(unb64(vault["iv"]), unb64(vault["data"]), None))


def load(path: Path = VAULT) -> dict:
    return json.loads(path.read_text())


def save(vault: dict, path: Path = VAULT) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(vault, indent=2) + "\n")


def genpass(words: int = MIN_WORDS) -> str:
    """English words in CamelCase plus two digits, no separators: easy to type on any keyboard."""
    if words < MIN_WORDS:
        raise SystemExit(f"use at least {MIN_WORDS} words")
    while True:  # rare short draws are redrawn so check_new() always accepts the result
        pw = "".join(secrets.choice(WORDS).capitalize() for _ in range(words)) + str(secrets.randbelow(90) + 10)
        if len(pw) >= 16:
            return pw


def ask(env: str, prompt: str, confirm: bool = False) -> str:
    if os.environ.get(env):
        return os.environ[env]
    p = getpass.getpass(prompt)
    if confirm and p != getpass.getpass("repeat: "):
        raise SystemExit("passwords differ")
    return p


def check_new(user: str, pw: str) -> None:
    if not user or not user.replace("-", "").replace("_", "").isalnum():
        raise SystemExit("usernames: letters, digits, - and _")
    if len(pw) < 16:
        raise SystemExit("use at least 16 characters (try: genpass, 4 words)")


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--vault", type=Path, default=VAULT)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("init"); p.add_argument("--user", required=True); p.add_argument("data", nargs="?", type=Path)
    p = sub.add_parser("show"); p.add_argument("--as", dest="who", required=True)
    p = sub.add_parser("set"); p.add_argument("--as", dest="who", required=True); p.add_argument("data", type=Path)
    p = sub.add_parser("add-user"); p.add_argument("user"); p.add_argument("--as", dest="who", required=True)
    p = sub.add_parser("passwd"); p.add_argument("user"); p.add_argument("--as", dest="who", required=True)
    p = sub.add_parser("remove-user"); p.add_argument("user")
    sub.add_parser("users")
    p = sub.add_parser("genpass"); p.add_argument("--words", type=int, default=MIN_WORDS)
    a = ap.parse_args(argv)

    if a.cmd == "genpass":
        print(genpass(a.words)); return
    if a.cmd == "init":
        if a.vault.exists():
            raise SystemExit(f"{a.vault} exists; use set/add-user")
        pw = ask("GUEST_VAULT_NEW_PASSWORD", f"new password for {a.user}: ", confirm=True)
        check_new(a.user, pw)
        dek = AESGCM.generate_key(256)
        vault = {"v": 1, "kdf": "PBKDF2-SHA256", "iter": ITERATIONS, "users": {a.user.lower(): wrap(dek, pw)}}
        seal(vault, dek, json.loads(a.data.read_text()) if a.data else {"contacts": [], "items": [], "notes": {}})
        save(vault, a.vault); print(f"created {a.vault.relative_to(ROOT) if a.vault.is_relative_to(ROOT) else a.vault}"); return

    vault = load(a.vault)
    if a.cmd == "users":
        print("\n".join(sorted(vault["users"]))); return
    if a.cmd == "remove-user":
        if a.user.lower() not in vault["users"]:
            raise SystemExit(f"no user {a.user!r}")
        if len(vault["users"]) == 1:
            raise SystemExit("can't remove the last user")
        del vault["users"][a.user.lower()]; save(vault, a.vault); print(f"removed {a.user}"); return

    dek = unwrap(vault, a.who, ask("GUEST_VAULT_PASSWORD", f"password for {a.who}: "))
    if a.cmd == "show":
        print(json.dumps(open_data(vault, dek), ensure_ascii=False, indent=2)); return
    if a.cmd == "set":
        seal(vault, dek, json.loads(a.data.read_text())); save(vault, a.vault); print("data updated"); return
    if a.cmd in ("add-user", "passwd"):
        exists = a.user.lower() in vault["users"]
        if a.cmd == "add-user" and exists:
            raise SystemExit(f"{a.user} exists; use passwd")
        if a.cmd == "passwd" and not exists:
            raise SystemExit(f"no user {a.user!r}")
        pw = ask("GUEST_VAULT_NEW_PASSWORD", f"new password for {a.user}: ", confirm=True)
        check_new(a.user, pw)
        vault["users"][a.user.lower()] = wrap(dek, pw, vault["iter"])
        save(vault, a.vault); print(f"{'added' if a.cmd == 'add-user' else 'changed'} {a.user}")


if __name__ == "__main__":
    sys.exit(main())

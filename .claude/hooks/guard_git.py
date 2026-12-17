#!/usr/bin/env python3
"""Agent PreToolUse hook for Bash: enforces AGENTS.md before git commit / git push.

- No push to main: every change goes through a pull request.
- Commit messages never mention an AI tool (rule 10); paths inside the agent settings folder are fine.
- Fast tests (no phone browser) must pass before a commit (rule 9).
Exit code 2 blocks the command and shows the reason to the agent.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# Written with [x] classes so the tool names themselves never appear in this repo.
AI = re.compile(r"cl[a]ude|anthr[o]pic|co-authored-by|generated with|open[a]i|chatg[p]t|copil[o]t|cod[e]x", re.I)


def block(msg: str) -> None:
    print(msg, file=sys.stderr)
    sys.exit(2)


def main() -> None:
    try:
        cmd = json.load(sys.stdin).get("tool_input", {}).get("command", "")
    except ValueError:
        return
    if re.search(r"\bgit\b[^|;&]*\bpush\b", cmd):
        branch = subprocess.run(["git", "-C", str(ROOT), "branch", "--show-current"],
                                capture_output=True, text=True).stdout.strip()
        to_main = re.search(r"\bpush\b.*(\s|:|\+)(refs/heads/)?main\b", cmd)
        if to_main or (branch == "main" and ":" not in cmd):
            block("Blocked: never push to main. Push your branch and open a pull request (AGENTS.md › Definition of done).")
    if re.search(r"\bgit\b[^|;&]*\bcommit\b", cmd):
        if AI.search(re.sub(r"\.cl[a]ude/[\w./-]*", "", cmd)):
            block("Blocked: the commit command mentions an AI tool (AGENTS.md rule 10). "
                  "Remove it, including any Co-Authored-By or session link.")
        r = subprocess.run([sys.executable, "-m", "pytest", "-q", "-x", "-k", "not browser"],
                           cwd=ROOT, capture_output=True, text=True)
        if r.returncode:
            block("Blocked: tests fail, fix them before committing (rule 9).\n" + r.stdout[-3000:])


if __name__ == "__main__":
    main()

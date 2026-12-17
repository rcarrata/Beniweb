# 0010. Redeploy the Apps Script by hand, and let CI tell when it is behind

- Status: Accepted
- Date: 2026-12-17

## Context
`apps-script/Code.gs` lives in this repo, but the code that runs is a copy pasted into the Apps Script
project "Beniweb" in Roberto's Google account (ADR 0002). An agent can change the repo copy and nobody
notices that the live script is still the old one. The owners work only from an iPhone.

Two ways to close the gap:
1. **Deploy from GitHub Actions with `clasp`.** Needs a Google OAuth refresh token of Roberto's account
   stored as a GitHub secret. That token can read and change every Apps Script project of his and send
   mail as him; anyone who can change the workflow could use it. Setting it up also needs a computer.
2. **Keep the manual paste, but make drift visible.** The script reports a version; CI compares it.

## Decision
Option 2.
- `Code.gs` has `const VERSION = 'YYYY-MM-DD.n'`. `GET /exec` (no action) returns `{ok, service, version}`.
- CI, on a pull request: if `apps-script/Code.gs` changes, its `VERSION` line must change too, or the build fails.
- CI, on every run: asks the live script for its version and adds a **warning** (not a failure) when it differs
  from the repo, so a pending redeploy never blocks a site deploy.
- **End to end (`e2e` CI job, `tests/test_live.py`):** against the live script, it checks the version, the busy dates
  and sends two requests in *test mode* (`test: "1"`): one straight to the API, one from the real built page in a
  phone browser. Test mode sends both emails to the owners only, with `PRUEBA` in the subject, and touches nothing else.
  It runs when the form path changes, every Monday and by hand; it doesn't block a deploy.
- The PR that changes `Code.gs` says in its description that Roberto must paste the code and make a new version
  of the same deployment (steps in `apps-script/README.md`). The agent gives him the code in a Google Doc.

## Consequences
- No Google credentials in GitHub. The live script can be behind for a while, but CI says so on every run.
- An agent forgetting to bump `VERSION` is caught in the PR.
- Revisit `clasp` if the script starts changing often or someone with a computer can set up a
  dedicated Google account just for the script.
- Undo: remove the CI step and the `VERSION` constant.

## Implementation checklist
- [x] `VERSION` in Code.gs, returned by `doGet`; Node test
- [x] CI: version bump check on PRs, live version warning
- [x] apps-script/README.md and ADR 0008 updated
- [x] Live end-to-end job in test mode (2026-12-17)

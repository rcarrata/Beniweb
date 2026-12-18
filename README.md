# Miraplaya · Benicàssim

Website for our flat in Apartamentos Miraplaya, on Heliópolis beach (Benicàssim).
Live: **https://miraplaya.com/** (also rcarrata.github.io/Beniweb, which redirects)

- Static, fast, five languages (es · en · fr · de · va).
- Request form emails both owners and replies to the guest automatically (Google Apps Script).
- Availability calendar read from our shared Google Calendar.

```bash
pip install -r requirements.txt
python3 build.py --serve     # http://localhost:8000/es/
python3 -m pytest -q
```

Push to `main` → tests → build → GitHub Pages.
Working on it (people or agents): start with [AGENTS.md](AGENTS.md).
Form setup: [apps-script/README.md](apps-script/README.md). Decisions: [docs/adr](docs/adr).

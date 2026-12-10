# Topform Logs

Raiders search for their character and see how they did on every boss, next to the top players of their spec.

- `site/` – the web page. It only reads ready-made JSON files.
- `tools/fetch.mjs` – reads Topform's logs from Warcraft Logs. GitHub runs it every hour (Actions → Update logs).
- `logs.txt` – extra log links, for logs that were not posted in Discord #logs.

Secrets (Settings → Secrets and variables → Actions): `WCL_ID` and `WCL_SECRET` from warcraftlogs.com/api/clients, and `LOGS_URL`, the address that lists the links in #logs.

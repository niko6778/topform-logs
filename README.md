# Topform Logs

Raiders search for their character and see how they did on every boss, next to the top players of their spec.

- `site/` – the web page. It only reads ready-made JSON files.
- `tools/fetch.mjs` – reads Topform's logs from Warcraft Logs. GitHub runs it every hour (Actions → Update logs).
- `logs.txt` – extra log links, for logs that were not posted in Discord #logs.

Secrets (Settings → Secrets and variables → Actions): `WCL_ID` and `WCL_SECRET` from warcraftlogs.com/api/clients, and `LOGS_URL`, the address that lists the links in #logs.

## Credits

The ideas behind the death handling, shared pauses, luck, cooldown timing and "where the difference comes from" are inspired by [Parse Mirror](https://github.com/nordens-paris/tools/tree/main/tools/parse-mirror) by Nordens Paris. The code here is our own. The hit numbers per item in `site/hit.json` are taken from its item data, under this licence:

```
MIT License

Copyright (c) 2026 Nordens Paris contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

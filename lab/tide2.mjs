import fs from 'node:fs';
const { WCL_ID, WCL_SECRET } = process.env, API = 'https://www.warcraftlogs.com/api/v2/client';
let token, points, waited = true;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function gql(query, variables) {
  if (!token) token = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(WCL_ID.trim() + ':' + WCL_SECRET.trim()).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
  for (let i = 0; i < 700; i++) {
    const r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }'), variables }) });
    if (r.status === 429) { if (i % 50 === 0) console.log('429, waiting'); await sleep(4e3); continue; }
    const t = await r.text(), j = JSON.parse(t);
    if (j.errors) console.log('ERR', JSON.stringify(j.errors).slice(0, 400), query.slice(0, 300));
    const p = j.data && j.data.rateLimitData;
    if (p) { console.log(`cost ${points ? (p.pointsSpentThisHour - points).toFixed(1) : '?'} (at ${p.pointsSpentThisHour.toFixed(0)}) ${(t.length / 1e6).toFixed(2)} MB  ${(query.match(/dataType:\w+/g) || []).join()}`); points = p.pointsSpentThisHour; }
    if (p && !waited) { waited = true; if (p.pointsSpentThisHour > 850) { console.log('waiting for new points', p.pointsResetIn); await sleep((p.pointsResetIn + 2) * 1000); i--; continue; } }
    return j.data;
  }
}
const cut = (x, n = 1200) => (JSON.stringify(x) || '').slice(0, n);
// Hvem fik mana fra Mana Tide og Mana Spring (nyeste raid først)
fs.mkdirSync('result', { recursive: true });
for (const code of ['nkqN1WtrFMKRZL4a', 'mLpWqwNKH8tCkn13', 'xvLr3zCbAP2Hf7qG']) try {
  const out = []; let from = 0, m;
  while (from != null) {
    m = (await gql(`{ reportData { report(code:"${code}") { startTime fights { id encounterID name kill size startTime endTime } masterData { actors { id name type subType petOwner } abilities { gameID name } }
      e: events(dataType:All, filterExpression:"ability.name in ('Mana Tide','Mana Tide Totem','Mana Spring','Mana Tide (Rank 4)','Mana Tide Totem (Rank 4)') or ability.id in (1325256,1325257)", startTime:${from}, endTime:99999999, limit:10000) { data nextPageTimestamp } } } }`)).reportData.report;
    out.push(...m.e.data); from = m.e.nextPageTimestamp;
  }
  m.e = out; m.masterData.abilities = m.masterData.abilities.filter(a => /mana (tide|spring)/i.test(a.name));
  fs.writeFileSync(`result/${code}.json`, JSON.stringify(m));
  const n = {}; for (const e of out) n[e.type + ' ' + e.abilityGameID] = (n[e.type + ' ' + e.abilityGameID] || 0) + 1;
  console.log('GOT', code, JSON.stringify(n), JSON.stringify(m.masterData.abilities), JSON.stringify(out.find(e => e.type === 'resourcechange')));
} catch (e) { console.log('FAIL', code, e.stack); }

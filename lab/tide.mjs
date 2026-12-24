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
// Mana Tide Totem: alle kast og hvem der fik mana, i 20-mands raids (nyeste først)
fs.mkdirSync('result', { recursive: true });
const CODES = ['nkqN1WtrFMKRZL4a', 'YKN2B4xFa1nCrhfZ', 'mLpWqwNKH8tCkn13', 'MHZnYrcGt4qPJ6h7', 'GHVjgbALM2tBWD8q', '2vcHK4CdgJG3jQzk', 'wkYnv13Q2t4AWXp6', '4jJNcmgxfdZaphY3', 'xvLr3zCbAP2Hf7qG', '38ZKRTMJxpDQfmL2'];
for (const code of CODES) try {
  const E = (k, type, id) => `${k}: events(dataType:${type}, abilityID:${id}, startTime:0, endTime:99999999, limit:10000) { data nextPageTimestamp }`;
  const m = (await gql(`{ reportData { report(code:"${code}") { startTime endTime fights { id encounterID name kill size difficulty startTime endTime bossPercentage friendlyPlayers } masterData { abilities { gameID name } actors { id name type subType petOwner } }
    ${E('c', 'Casts', 1325256)} ${E('g', 'Resources', 1325257)} ${E('b', 'Buffs', 1325257)} } } }`)).reportData.report;
  if (!m) { console.log('NOACCESS', code); continue; }
  const ids = m.masterData.abilities.filter(a => /mana tide/i.test(a.name)); m.masterData.abilities = ids;
  fs.writeFileSync(`result/${code}.json`, JSON.stringify(m));
  console.log('GOT', code, m.fights.length, JSON.stringify(ids), 'casts', m.c.data.length, 'gains', m.g.data.length, 'buffs', m.b.data.length, m.c.nextPageTimestamp, m.g.nextPageTimestamp, m.b.nextPageTimestamp, JSON.stringify([m.c.data[0], m.g.data[0], m.b.data[0]]));
} catch (e) { console.log('FAIL', code, e.stack); }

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
// Prøve: Sunder + hvide slag på bossen i ét opslag. Hvad koster det, og hvornår kan bossen rammes?
fs.mkdirSync('result', { recursive: true });
const names = ['Sunder Armor', ...[1, 2, 3, 4, 5, 6, 7].map(r => `Sunder Armor (Rank ${r})`)].map(n => `'${n}'`).join(',');
for (const [code, id] of [['2zBPjv7YhamZGcWy', 1], ['2zBPjv7YhamZGcWy', 7], ['2zBPjv7YhamZGcWy', 24], ['2zBPjv7YhamZGcWy', 39], ['mhcHVznQ7Z2Tfdar', 7]]) {
  const r = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${id}]) { id startTime endTime } masterData { abilities { gameID name } actors { id name type subType petOwner } }
    e: events(dataType:All, fightIDs:[${id}], startTime:0, endTime:999999999, limit:10000, filterExpression:"ability.name in (${names}) or (ability.id in (1,75) and type = 'damage' and source.disposition = 'friendly')") { data nextPageTimestamp } } } }`)).reportData.report;
  fs.writeFileSync(`result/${code}-${id}.json`, JSON.stringify(r));
  const n = {}; for (const e of r.e.data) n[e.type + ' ' + e.abilityGameID] = (n[e.type + ' ' + e.abilityGameID] || 0) + 1;
  console.log('GOT', code, id, r.e.nextPageTimestamp, JSON.stringify(n));
}

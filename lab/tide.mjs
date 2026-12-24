import fs from 'node:fs';
const { WCL_ID, WCL_SECRET } = process.env, API = 'https://www.warcraftlogs.com/api/v2/client';
let token, points, waited = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function gql(query, variables) {
  if (!token) token = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(WCL_ID.trim() + ':' + WCL_SECRET.trim()).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
  for (let i = 0; i < 300; i++) {
    const r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }'), variables }) });
    if (r.status === 429) { if (i % 20 === 0) console.log('429, waiting'); await sleep(15e3); continue; }
    const t = await r.text(), j = JSON.parse(t);
    if (j.errors) console.log('ERR', JSON.stringify(j.errors).slice(0, 400), query.slice(0, 300));
    const p = j.data && j.data.rateLimitData;
    if (p) { console.log(`cost ${points ? (p.pointsSpentThisHour - points).toFixed(1) : '?'} (at ${p.pointsSpentThisHour.toFixed(0)}) ${(t.length / 1e6).toFixed(2)} MB  ${(query.match(/dataType:\w+/g) || []).join()}`); points = p.pointsSpentThisHour; }
    if (p && !waited) { waited = true; if (p.pointsSpentThisHour > 850) { console.log('waiting for new points', p.pointsResetIn); await sleep((p.pointsResetIn + 2) * 1000); i--; continue; } }
    return j.data;
  }
}
const cut = (x, n = 1200) => (JSON.stringify(x) || '').slice(0, n);
// Mana Tide Totem: alle kast i 20-mands raids, kills, wipes og trash
fs.mkdirSync('result', { recursive: true });
const CODES = ['nkqN1WtrFMKRZL4a', 'YKN2B4xFa1nCrhfZ', 'mLpWqwNKH8tCkn13', 'MHZnYrcGt4qPJ6h7', 'GHVjgbALM2tBWD8q', 'Lm67VnjzTCr2Zqty', '2vcHK4CdgJG3jQzk', 'xvLr3zCbAP2Hf7qG', 'wkYnv13Q2t4AWXp6', '4jJNcmgxfdZaphY3', '38ZKRTMJxpDQfmL2', 'H2R1w3Qrhkv9fXcC', 'nwhDXT9cQF7R2Vap', 'N8rK1h93BbqP7RfL', 'cZwpdJnFT6PQ3jNf'];
await Promise.all(CODES.map(async code => {
  try {
    const m = (await gql(`{ reportData { report(code:"${code}") { startTime endTime fights { id encounterID name kill size difficulty startTime endTime bossPercentage friendlyPlayers } masterData { abilities { gameID name } actors(type:"Player") { id name subType } } } } }`)).reportData.report;
    const ids = m.masterData.abilities.filter(a => /mana tide/i.test(a.name)), out = [];
    for (const a of ids) { let from = 0; while (from != null) { const x = (await gql(`{ reportData { report(code:"${code}") { e: events(dataType:Casts, abilityID:${a.gameID}, startTime:${from}, endTime:${m.endTime - m.startTime}, limit:10000) { data nextPageTimestamp } } } }`)).reportData.report.e; out.push(...x.data); from = x.nextPageTimestamp; } }
    const N = Object.fromEntries(m.masterData.actors.map(a => [a.id, a]));
    fs.writeFileSync(`result/${code}.json`, JSON.stringify({ code, start: m.startTime, end: m.endTime, ids, shamans: m.masterData.actors.filter(a => a.subType === 'Shaman'), names: Object.fromEntries(m.masterData.actors.map(a => [a.id, a.name])), fights: m.fights, casts: out.map(e => ({ t: e.timestamp, type: e.type, by: (N[e.sourceID] || {}).name, fight: e.fight, ab: e.abilityGameID })) }));
    console.log('GOT', code, m.fights.length, JSON.stringify(ids), out.length);
  } catch (e) { console.log('FAIL', code, e.stack); }
}));

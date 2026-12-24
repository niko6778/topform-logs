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
// Strategi: mål, fjendens kast, faser, buffs, kast og positioner for 13 bosser hos Unmuted og os
fs.mkdirSync('result', { recursive: true });
const PAIRS = [['mhcHVznQ7Z2Tfdar', 36], ['nkqN1WtrFMKRZL4a', 13], ['mhcHVznQ7Z2Tfdar', 38], ['nkqN1WtrFMKRZL4a', 21], ['mhcHVznQ7Z2Tfdar', 34], ['nkqN1WtrFMKRZL4a', 12], ...[[18, 13], [21, 17], [28, 47], [12, 31], [32, 53], [24, 43], [7, 25], [3, 22], [1, 8], [14, 11]].flatMap(([a, b]) => [['mhcHVznQ7Z2Tfdar', a], ['mLpWqwNKH8tCkn13', b]])];
const strip = (k, v) => (['gear', 'talents', 'combatantInfo', 'abilityIcon', 'composition', 'icon', 'bands'].includes(k) ? undefined : v);
const md = {};
for (const [code, id] of PAIRS) try {
  if (!md[code]) md[code] = (await gql(`{ reportData { report(code:"${code}") { masterData { abilities { gameID name } actors { id name type subType petOwner gameID } } phases { encounterID phases { id name isIntermission } } } } }`)).reportData.report;
  const A = Object.fromEntries(md[code].masterData.abilities.map(a => [a.gameID, a.name])), P = Object.fromEntries(md[code].masterData.actors.map(a => [a.id, a]));
  const f0 = `fightIDs:[${id}], startTime:0, endTime:99999999`, T = `table(${f0}, `;
  const r = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${id}]) { id encounterID name startTime endTime phaseTransitions { id startTime } enemyNPCs { id gameID instanceCount } }
    pd: playerDetails(${f0}) dd: ${T}dataType:DamageDone) tgt: ${T}dataType:DamageDone, viewBy:Target) buffs: ${T}dataType:Buffs) ecast: ${T}dataType:Casts, hostilityType:Enemies) taken: ${T}dataType:DamageTaken, viewBy:Ability)
    c: events(${f0}, dataType:Casts, limit:10000) { data nextPageTimestamp } e: events(${f0}, dataType:Casts, hostilityType:Enemies, limit:10000) { data nextPageTimestamp } h: events(${f0}, dataType:DamageTaken, includeResources:true, limit:10000) { data nextPageTimestamp } } } }`)).reportData.report;
  const t0 = r.fights[0].startTime, N = i => (P[i] ? (P[i].petOwner ? 'pet:' : '') + P[i].name : i);
  const o = { ...r, phases: md[code].phases, enemies: r.fights[0].enemyNPCs.map(e => [N(e.id), e.instanceCount]), c: r.c.data.filter(e => e.type === 'cast').map(e => [e.timestamp - t0, N(e.sourceID), A[e.abilityGameID], e.targetID > 0 ? N(e.targetID) : '', e.targetInstance || 0]), e: r.e.data.map(e => [e.timestamp - t0, e.type, N(e.sourceID), A[e.abilityGameID], e.targetID > 0 ? N(e.targetID) : '']),
    h: r.h.data.map(e => [e.timestamp - t0, N(e.sourceID), N(e.targetID), A[e.abilityGameID], e.amount || 0, e.x, e.y, e.hitPoints, e.maxHitPoints, e.resourceActor]) };
  fs.writeFileSync(`result/${code}-${id}.json`, JSON.stringify(o, strip)); console.log('GOT', code, id, r.fights[0].name, r.c.nextPageTimestamp, r.h.nextPageTimestamp);
} catch (e) { console.log('FAIL', code, id, e.stack); }

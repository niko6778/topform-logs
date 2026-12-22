import fs from 'node:fs';
const { WCL_ID, WCL_SECRET } = process.env;
const t = await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${WCL_ID.trim()}:${WCL_SECRET.trim()}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json();
let last = 0;
async function gql(query) {
  for (;;) {
    const r = await fetch('https://www.warcraftlogs.com/api/v2/client', { method: 'POST', headers: { Authorization: 'Bearer ' + t.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }') }) });
    const j = await r.json().catch(() => ({ error: r.status }));
    if (r.status === 429 || /limit|exhaust/i.test(j.error || '')) { console.log('waiting', r.status, JSON.stringify(j).slice(0, 200)); await new Promise(s => setTimeout(s, 60e3)); continue; }
    return j;
  }
}
const code = '38ZKRTMJxpDQfmL2', fid = 6;
const m = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${fid}]) { id name startTime endTime friendlyPlayers enemyNPCs { id gameID } } masterData { abilities { gameID name icon type } actors { id name type subType gameID icon } } } } }`));
const rep = m.data.reportData.report, f = rep.fights[0];
last = m.data.rateLimitData.pointsSpentThisHour;
console.log(JSON.stringify(m.data.rateLimitData), f.name, (f.endTime - f.startTime) / 1000, 'abilities', rep.masterData.abilities.length, JSON.stringify(rep.masterData.abilities[5]));
const range = `fightIDs:[${fid}], startTime:${f.startTime}, endTime:${f.endTime}`;
const boss = rep.masterData.actors.find(a => a.type === 'NPC' && a.subType === 'Boss' && f.enemyNPCs.some(e => e.id === a.id));
console.log('boss', JSON.stringify(boss));
const me = f.friendlyPlayers[3];
const tests = {
  ci: `events(dataType:CombatantInfo, ${range}, limit:200) { data nextPageTimestamp }`,
  heal: `events(dataType:Healing, ${range}, limit:10000, includeResources:true) { data nextPageTimestamp }`,
  taken: `events(dataType:DamageTaken, ${range}, limit:10000, includeResources:true) { data nextPageTimestamp }`,
  log: `events(dataType:All, ${range}, limit:10000, includeResources:true, filterExpression:"type in (\\"cast\\",\\"begincast\\",\\"applybuff\\",\\"applybuffstack\\",\\"removebuff\\",\\"removebuffstack\\",\\"resourcechange\\")") { data nextPageTimestamp }`,
  castsOnly: `events(dataType:Casts, ${range}, limit:10000, includeResources:true) { data nextPageTimestamp }`,
  mix: `events(dataType:All, ${range}, limit:10000, sourceID:${me}, includeResources:true, filterExpression:"type in (\\"cast\\",\\"combatantinfo\\",\\"damage\\")") { data nextPageTimestamp }`,
  graphHp: `graph(dataType:Resources, hostilityType:Enemies, abilityID:1000, ${range}, sourceID:${boss ? boss.id : 0})`,
  hpEv: `events(dataType:DamageDone, ${range}, limit:3000, sourceID:${me}, includeResources:true) { data nextPageTimestamp }`,
  deaths: `events(dataType:Deaths, ${range}, limit:200) { data nextPageTimestamp }`,
  done: `events(dataType:DamageDone, ${range}, limit:10000, sourceID:${me}, includeResources:true) { data nextPageTimestamp }`,
};
for (const [k, q] of Object.entries(tests)) {
  const j = await gql(`{ reportData { report(code:"${code}") { x: ${q} } } }`);
  const x = j.data && j.data.reportData.report && j.data.reportData.report.x, rl = j.data && j.data.rateLimitData;
  const d = x && (Array.isArray(x.data) ? x.data : x);
  console.log(`\n== ${k}: cost ${rl && (rl.pointsSpentThisHour - last).toFixed(2)} n=${Array.isArray(d) ? d.length : '-'} next=${x && x.nextPageTimestamp} bytes=${JSON.stringify(x || j).length}`, j.errors ? JSON.stringify(j.errors).slice(0, 400) : '');
  if (rl) last = rl.pointsSpentThisHour;
  if (Array.isArray(d)) { const by = {}; for (const e of d) (by[e.type] = by[e.type] || []).push(e); for (const [ty, l] of Object.entries(by)) console.log(ty, l.length, JSON.stringify(l[Math.min(3, l.length - 1)]).slice(0, k === 'ci' ? 6000 : 900)); }
  else console.log(JSON.stringify(x || j).slice(0, 1500));
}

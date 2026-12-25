import { mechFight } from '../tools/mech.mjs';
const { WCL_ID, WCL_SECRET } = process.env, log = s => console.log('GOT ' + s);
const tok = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${WCL_ID.trim()}:${WCL_SECRET.trim()}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
let spent = 0;
async function gql(query, variables = {}) {
  const res = await fetch('https://www.warcraftlogs.com/api/v2/client', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }'), variables }) });
  if (res.status === 429) { log('429 no points'); process.exit(0); }
  const j = await res.json(); if (j.errors) log('ERR ' + j.errors.map(e => e.message).join('; ').slice(0, 200)); if (j.data && j.data.rateLimitData) { const r = j.data.rateLimitData; gql.d = r.pointsSpentThisHour - spent; spent = r.pointsSpentThisHour; gql.r = r; } return j.data || {};
}
const time = async (n, fn) => { const a = spent, t = Date.now(), x = await fn(); log(`${n}: ${(spent - a).toFixed(1)} points, ${((Date.now() - t) / 1000).toFixed(1)} s`); return x; };
await gql('{ gameData { classes { id } } }'); log('start ' + JSON.stringify(gql.r));
const C = 'nkqN1WtrFMKRZL4a', since = Date.now() - 10 * 864e5;
const g = await time('guild + its reports with fights', () => gql(`{ guildData { guild(id:835610) { name server { slug region { slug } } } } reportData { reports(guildID:835610, startTime:${since}, limit:10) { data { code startTime endTime title } } } }`));
log(JSON.stringify(g).slice(0, 900));
const fi = (await time('report fights', () => gql(`{ reportData { report(code:"${C}") { startTime endTime fights { id encounterID kill startTime endTime size difficulty } } } }`))).reportData.report;
const f = fi.fights.find(x => x.id === 21), F = `fightIDs:[21], startTime:${f.startTime}, endTime:${f.endTime}`;
await time('rankings dps+hps', () => gql(`{ reportData { report(code:"${C}") { dps: rankings(fightIDs:[21], playerMetric:dps) hps: rankings(fightIDs:[21], playerMetric:hps) } } }`));
const sh = (await time('raid tables (pd dall hall deaths taken tgt)', () => gql(`{ reportData { report(code:"${C}") { pd: playerDetails(${F}, includeCombatantInfo:true) dall: table(dataType:DamageDone, ${F}) hall: table(dataType:Healing, ${F}) deaths: table(dataType:Deaths, ${F}) taken: table(dataType:DamageTaken, ${F}) tgt: table(dataType:DamageDone, ${F}, viewBy:Target) } } }`))).reportData.report;
const ids = Object.values((sh.pd.data || sh.pd).playerDetails).flat().map(p => p.id).slice(0, 4);
const T = (deb) => gql(`{ reportData { ${ids.map((id, i) => `r${i}: report(code:"${C}") { main: table(dataType:DamageDone, ${F}, sourceID:${id}) casts: table(dataType:Casts, ${F}, sourceID:${id}) buffs: table(dataType:Buffs, ${F}, targetID:${id}) ${deb ? `debuffs: table(dataType:Debuffs, hostilityType:Enemies, ${F}, sourceID:${id})` : ''} tgt: table(dataType:DamageDone, ${F}, sourceID:${id}, viewBy:Target) events(dataType:Casts, ${F}, sourceID:${id}, limit:4000) { data } }`).join('\n')} } }`);
await time('4 players with debuffs', () => T(true)); await time('4 players without debuffs', () => T(false));
await time('mechanics', () => mechFight(gql, C, 21));
log('end ' + JSON.stringify(gql.r));

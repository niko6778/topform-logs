// Fejlfinding: viser formen på rigtige Warcraft Logs-data og hvad hver slags forespørgsel koster i point.
// Kør fra GitHub: Actions → Probe → Run workflow. Skriver kun offentlige logdata ud.
const { WCL_ID, WCL_SECRET } = process.env;
const API = 'https://www.warcraftlogs.com/api/v2/client';
const CODE = process.argv[2] || '38ZKRTMJxpDQfmL2';
const FIGHT = +(process.argv[3] || 6);

const tok = (await (await fetch('https://www.warcraftlogs.com/oauth/token', {
  method: 'POST',
  headers: { Authorization: 'Basic ' + Buffer.from(`${WCL_ID.trim()}:${WCL_SECRET.trim()}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'grant_type=client_credentials',
})).json()).access_token;
let spent = null;
async function q(label, query, variables = {}) {
  const res = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  const j = await res.json();
  const r = await (await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ rateLimitData { pointsSpentThisHour limitPerHour } }' }) })).json();
  const now = r.data.rateLimitData.pointsSpentThisHour;
  console.log(`\n##### ${label}: ${spent == null ? '?' : (now - spent).toFixed(2)} points (spent ${now}/${r.data.rateLimitData.limitPerHour})`);
  spent = now;
  if (j.errors) console.log('ERRORS', JSON.stringify(j.errors).slice(0, 800));
  return j.data;
}
const show = (label, v, n = 2500) => console.log(`--- ${label}:\n` + JSON.stringify(v, null, 1).slice(0, n));
const keys = o => (o && typeof o === 'object' ? Object.keys(o).join(', ') : String(o));

await q('warmup', '{ rateLimitData { pointsSpentThisHour } }');
const rep = (await q('report basics', `query($c:String){ reportData { report(code:$c) { startTime guild { id name server { slug region { slug } } } owner { id name } fights(fightIDs:[${FIGHT}]) { id startTime endTime encounterID size difficulty } } } }`, { c: CODE })).reportData.report;
show('report', rep);
const f = rep.fights[0];
const V = { c: CODE, f: [FIGHT], s: f.startTime, e: f.endTime };

const pd = (await q('playerDetails with combatantInfo', `query($c:String,$f:[Int],$s:Float,$e:Float){ reportData { report(code:$c) { playerDetails(fightIDs:$f, startTime:$s, endTime:$e, includeCombatantInfo:true) } } }`, V)).reportData.report.playerDetails;
const groups = pd.data.playerDetails;
const one = groups.dps.find(p => /Warrior|Rogue|Hunter/.test(p.type)) || groups.dps[0];
const caster = groups.dps.find(p => /Mage|Warlock|Priest/.test(p.type));
console.log('player keys:', keys(one));
console.log('combatantInfo keys:', keys(one.combatantInfo));
show('stats ' + one.name + ' ' + one.type, one.combatantInfo.stats, 3000);
show('gear[0..3]', (one.combatantInfo.gear || []).slice(0, 4), 2500);
show('gear[15..17]', (one.combatantInfo.gear || []).slice(15, 18), 1500);
show('talents', one.combatantInfo.talents || one.combatantInfo.talentTree, 800);
console.log('other combatantInfo:', Object.entries(one.combatantInfo).filter(([k]) => !/gear|stats|talent/.test(k)).map(([k, v]) => k + '=' + JSON.stringify(v).slice(0, 150)).join('\n'));
if (caster) show('caster stats ' + caster.name + ' ' + caster.type, caster.combatantInfo.stats, 2000);

const src = one.id;
const tbl = async (label, args) => (await q(label, `query($c:String,$f:[Int],$s:Float,$e:Float){ reportData { report(code:$c) { t: table(${args}, fightIDs:$f, startTime:$s, endTime:$e) } } }`, V)).reportData.report.t.data;
const dmg = await tbl('DamageDone sourceID', `dataType:DamageDone, sourceID:${src}`);
console.log('DamageDone keys:', keys(dmg)); show('DamageDone entry[0]', dmg.entries && dmg.entries[0], 2500);
const all = await tbl('DamageDone all players', 'dataType:DamageDone');
console.log('all keys:', keys(all)); show('all entry[0]', all.entries && all.entries[0], 1500);
const bySrc = await tbl('DamageDone viewBy:Source', 'dataType:DamageDone, viewBy:Source');
show('viewBy Source entry[0]', bySrc.entries && bySrc.entries[0], 1500);
const buffs = await tbl('Buffs sourceID', `dataType:Buffs, sourceID:${src}`);
console.log('buffs keys:', keys(buffs)); show('buff aura[0]', buffs.auras && buffs.auras[0], 800);
console.log('buff names:', (buffs.auras || []).map(a => a.name).join(' | '));
const buffsT = await tbl('Buffs targetID', `dataType:Buffs, targetID:${src}`);
console.log('buff (targetID) names:', (buffsT.auras || []).map(a => a.name).join(' | '));
const deb = await tbl('Debuffs on enemies by player', `dataType:Debuffs, hostilityType:Enemies, sourceID:${src}`);
console.log('debuff names:', (deb.auras || []).map(a => `${a.name} ${(a.totalUptime / deb.totalTime * 100).toFixed(0)}%`).join(' | '));
const casts = await tbl('Casts sourceID', `dataType:Casts, sourceID:${src}`);
show('casts entry[0]', casts.entries && casts.entries[0], 800);
const sum = await tbl('Summary sourceID', `dataType:Summary, sourceID:${src}`);
console.log('summary keys:', keys(sum));
await tbl('DamageTaken sourceID', `dataType:DamageTaken, sourceID:${src}`);
await tbl('Deaths sourceID', `dataType:Deaths, sourceID:${src}`);
const ev = await q('Casts events', `query($c:String,$f:[Int],$s:Float,$e:Float){ reportData { report(code:$c) { events(dataType:Casts, fightIDs:$f, startTime:$s, endTime:$e, sourceID:${src}, limit:5000) { data } } } }`, V);
show('event[0..2]', ev.reportData.report.events.data.slice(0, 3), 1200);

const rk = await q('report rankings dps', `query($c:String,$f:[Int]){ reportData { report(code:$c) { rankings(fightIDs:$f, playerMetric:dps) } } }`, V);
show('ranking char[0]', rk.reportData.report.rankings.data[0].roles.dps.characters[0], 1500);
console.log('ranking fight keys:', keys(rk.reportData.report.rankings.data[0]));
const cr = await q('characterRankings page 1', `{ worldData { encounter(id:${f.encounterID}) { characterRankings(className:"${one.type}", specName:"${one.specs[0].spec || one.specs[0]}", metric:dps, size:${f.size}) } } }`);
const crr = cr.worldData.encounter.characterRankings;
console.log('characterRankings keys:', keys(crr), 'count', crr.count, 'hasMore', crr.hasMorePages);
show('ranking[0]', crr.rankings[0], 1500);
const cr2 = await q('characterRankings page 3 with combatantInfo', `{ worldData { encounter(id:${f.encounterID}) { characterRankings(className:"${one.type}", specName:"${one.specs[0].spec || one.specs[0]}", metric:dps, size:${f.size}, page:3, includeCombatantInfo:true) } } }`);
const r3 = cr2.worldData.encounter.characterRankings;
console.log('page3 count', r3.rankings && r3.rankings.length); show('page3 ranking[0]', r3.rankings && r3.rankings[0], 2500);
if (rep.guild) {
  const g = await q('guild reports', `{ reportData { reports(guildID:${rep.guild.id}, limit:25) { data { code title startTime zone { name } } } } }`);
  show('guild reports', g.reportData.reports.data.map(r => [r.code, r.title, new Date(r.startTime).toISOString(), r.zone && r.zone.name]), 3000);
}

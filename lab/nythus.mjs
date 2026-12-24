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
// Nythus: alle egne pulls mod verdens hurtigste kills
fs.mkdirSync('result', { recursive: true });
const CODE = 'nkqN1WtrFMKRZL4a', ENC = 3348;
const unwrap = t => (t && t.data) || t || {};
async function grab(code, fightId, label) {
  const meta = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${fightId}]) { id name kill startTime endTime size difficulty bossPercentage fightPercentage averageItemLevel friendlyPlayers enemyNPCs { id gameID instanceCount } }
    masterData { abilities { gameID name icon type } actors { id name type subType icon petOwner gameID } } } } }`)).reportData.report;
  const f = meta.fights[0], r = `fightIDs:[${f.id}], startTime:${f.startTime}, endTime:${f.endTime}`;
  const actors = new Map(meta.masterData.actors.map(a => [a.id, a])), ab = new Map(meta.masterData.abilities.map(a => [a.gameID, a]));
  const N = id => { const a = actors.get(id); return a ? (a.petOwner ? a.name + ' (pet)' : a.name) : String(id); }, A = id => (ab.get(id) || {}).name || String(id);
  const T = `table(${r}, `;
  const t = (await gql(`{ reportData { report(code:"${code}") {
    pd: playerDetails(${r}) sum: ${T}dataType:Summary) dd: ${T}dataType:DamageDone) tgt: ${T}dataType:DamageDone, viewBy:Target) heal: ${T}dataType:Healing) deaths: ${T}dataType:Deaths) int: ${T}dataType:Interrupts) disp: ${T}dataType:Dispels)
    ecast: ${T}dataType:Casts, hostilityType:Enemies) ebuff: ${T}dataType:Buffs, hostilityType:Enemies) edeb: ${T}dataType:Debuffs, hostilityType:Enemies) pdeb: ${T}dataType:Debuffs) hp: graph(${r}, dataType:Resources, hostilityType:Enemies, abilityID:1000) } } }`)).reportData.report;
  const ev = async (type, extra = '') => { const out = []; let from = f.startTime; for (let p = 0; p < 6 && from != null; p++) { const x = (await gql(`{ reportData { report(code:"${code}") { e: events(dataType:${type}, fightIDs:[${f.id}], startTime:${from}, endTime:${f.endTime}, limit:10000${extra}) { data nextPageTimestamp } } } }`)).reportData.report.e; out.push(...(x.data || [])); from = x.nextPageTimestamp; } return out; };
  const [taken, debs, cds, ecasts] = [await ev("DamageTaken", ", includeResources:true"), await ev("Debuffs"), await ev('Casts'), await ev('Casts', ', hostilityType:Enemies')];
  const o = { label, code, id: f.id, kill: f.kill, start: f.startTime, dur: (f.endTime - f.startTime) / 1000, bossPct: f.bossPercentage, fightPct: f.fightPercentage, size: f.size, il: f.averageItemLevel,
    enemies: f.enemyNPCs.map(e => [N(e.id), (actors.get(e.id) || {}).subType, e.instanceCount]),
    players: ['tanks', 'healers', 'dps'].flatMap(k => ((unwrap(t.pd).playerDetails || {})[k] || []).map(p => [p.name, k, p.type, (p.specs && p.specs[0] && (p.specs[0].spec || p.specs[0])) || ''])),
    hp: (unwrap(t.hp).series || []).map(s => [s.name, s.type, s.data]), t: Object.fromEntries(['sum', 'dd', 'tgt', 'heal', 'deaths', 'int', 'disp', 'ecast', 'ebuff', 'edeb', 'pdeb'].map(k => [k, unwrap(t[k])])),
    taken: taken.map(e => [e.timestamp - f.startTime, N(e.sourceID), N(e.targetID), A(e.abilityGameID), e.amount || 0, e.absorbed || 0, e.unmitigatedAmount || 0, e.hitType, e.overkill || 0, e.x, e.y, e.tick ? 1 : 0, e.hitPoints, e.maxHitPoints]),
    debs: debs.map(e => [e.timestamp - f.startTime, e.type, N(e.sourceID), N(e.targetID), A(e.abilityGameID), e.stack || 0]),
    casts: cds.filter(e => e.type === 'cast' && actors.get(e.sourceID) && actors.get(e.sourceID).type === 'Player').map(e => [e.timestamp - f.startTime, N(e.sourceID), A(e.abilityGameID), e.targetID != null && e.targetID >= 0 ? N(e.targetID) : '']),
    ecasts: ecasts.map(e => [e.timestamp - f.startTime, e.type, N(e.sourceID), A(e.abilityGameID), e.targetID != null && e.targetID >= 0 ? N(e.targetID) : '']) };
  // tabellerne indeholder hver spillers gear osv. – det skal ikke med
  fs.writeFileSync(`result/${label}.json`, JSON.stringify(o, (k, v) => (['gear', 'talents', 'combatantInfo', 'abilityIcon', 'composition'].includes(k) ? undefined : v)));
  console.log('GOT', label, o.kill, o.dur, o.bossPct, o.fightPct, 'taken', o.taken.length, 'casts', o.casts.length, 'ecasts', o.ecasts.length, 'hp', o.hp.map(h => h[0]).join());
}
const pulls = (await gql(`{ reportData { report(code:"${CODE}") { fights { id encounterID name kill startTime endTime bossPercentage fightPercentage } } } }`)).reportData.report.fights;
console.log('FIGHTS', JSON.stringify(pulls.map(p => [p.id, p.encounterID, p.name, p.kill, Math.round((p.endTime - p.startTime) / 1000), p.bossPercentage, p.fightPercentage])));
fs.writeFileSync('result/fights.json', JSON.stringify(pulls));
for (const p of pulls.filter(p => p.encounterID === ENC)) try { await grab(CODE, p.id, 'ny-own-' + String(p.id).padStart(2, '0')); } catch (e) { console.log(p.id, e.stack); }
const tops = (await (await fetch('https://niko6778.github.io/topform-logs/data/raids/3348-20-3.json')).json()).kills.slice(0, 5);
for (const k of tops) try { await grab(k.code, k.fightID, 'ny-top-' + k.rank); } catch (e) { console.log(k.guild, e.stack); }

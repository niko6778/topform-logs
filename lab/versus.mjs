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
fs.mkdirSync('result', { recursive: true }); const unwrap = t => (t && t.data) || t || {};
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
  const [taken, cds, ecasts] = [await ev('DamageTaken'), await ev('Casts'), await ev('Casts', ', hostilityType:Enemies')];
  const o = { label, code, id: f.id, kill: f.kill, start: f.startTime, dur: (f.endTime - f.startTime) / 1000, bossPct: f.bossPercentage, fightPct: f.fightPercentage, size: f.size, il: f.averageItemLevel,
    enemies: f.enemyNPCs.map(e => [N(e.id), (actors.get(e.id) || {}).subType, e.instanceCount]),
    players: ['tanks', 'healers', 'dps'].flatMap(k => ((unwrap(t.pd).playerDetails || {})[k] || []).map(p => [p.name, k, p.type, (p.specs && p.specs[0] && (p.specs[0].spec || p.specs[0])) || ''])),
    hp: (unwrap(t.hp).series || []).map(s => [s.name, s.type, s.data]), t: Object.fromEntries(['sum', 'dd', 'tgt', 'heal', 'deaths', 'int', 'disp', 'ecast', 'ebuff', 'edeb', 'pdeb'].map(k => [k, unwrap(t[k])])),
    taken: taken.map(e => [e.timestamp - f.startTime, N(e.sourceID), N(e.targetID), A(e.abilityGameID), e.amount || 0, e.absorbed || 0, e.unmitigatedAmount || 0, e.hitType, e.overkill || 0]),
    casts: cds.filter(e => e.type === 'cast' && actors.get(e.sourceID) && actors.get(e.sourceID).type === 'Player').map(e => [e.timestamp - f.startTime, N(e.sourceID), A(e.abilityGameID), e.targetID != null && e.targetID >= 0 ? N(e.targetID) : '']),
    ecasts: ecasts.map(e => [e.timestamp - f.startTime, e.type, N(e.sourceID), A(e.abilityGameID), e.targetID != null && e.targetID >= 0 ? N(e.targetID) : '']) };
  // tabellerne indeholder hver spillers gear osv. – det skal ikke med
  fs.writeFileSync(`result/${label}.json`, JSON.stringify(o, (k, v) => (['gear', 'talents', 'combatantInfo', 'abilityIcon', 'composition'].includes(k) ? undefined : v)));
  console.log('GOT', label, o.kill, o.dur, o.bossPct, o.fightPct, 'taken', o.taken.length, 'casts', o.casts.length, 'ecasts', o.ecasts.length, 'hp', o.hp.map(h => h[0]).join());
}
// Unmuted (13/13 uden synlige tab) mod vores egne kills
const PAIRS = { mhcHVznQ7Z2Tfdar: [34, 36, 38, 1, 3, 7, 12, 14, 18, 21, 24, 28, 32], nkqN1WtrFMKRZL4a: [12, 13, 21], mLpWqwNKH8tCkn13: [8, 11, 13, 17, 22, 25, 31, 43, 47, 53] };
const strip = (k, v) => (['gear', 'talents', 'combatantInfo', 'abilityIcon', 'composition', 'damageAbilities', 'icon'].includes(k) ? undefined : v);
await grab('mhcHVznQ7Z2Tfdar', 34, 'unmuted-34');
await Promise.all(Object.entries(PAIRS).map(async ([code, ids]) => {
  for (const id of ids) try {
    const T = `table(fightIDs:[${id}], startTime:0, endTime:99999999, `;
    const r = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${id}]) { id encounterID name startTime endTime averageItemLevel } pd: playerDetails(fightIDs:[${id}], startTime:0, endTime:99999999)
      dd: ${T}dataType:DamageDone) heal: ${T}dataType:Healing) taken: ${T}dataType:DamageTaken, viewBy:Ability) deaths: ${T}dataType:Deaths) buffs: ${T}dataType:Buffs) int: ${T}dataType:Interrupts) disp: ${T}dataType:Dispels) } } }`)).reportData.report;
    fs.writeFileSync(`result/${code}-${id}.json`, JSON.stringify(r, strip)); console.log('GOT', code, id, r.fights[0].name);
  } catch (e) { console.log('FAIL', code, id, e.stack); }
}));

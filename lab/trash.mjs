import fs from 'node:fs';
// Hyjal: tiden mellem bosserne og hvilke trash-mobs der bliver dræbt, os mod hurtige guilds
const { WCL_ID, WCL_SECRET } = process.env, API = 'https://www.warcraftlogs.com/api/v2/client';
const token = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(WCL_ID.trim() + ':' + WCL_SECRET.trim()).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
let spent = 0, resetIn = 0;
async function gql(query) {
  if (spent > 850) { console.log('waiting', resetIn); await new Promise(r => setTimeout(r, (resetIn + 2) * 1000)); spent = 0; }
  const r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { pointsSpentThisHour pointsResetIn } }') }) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (j.errors) console.log('ERR', JSON.stringify(j.errors).slice(0, 400));
  if (j.data?.rateLimitData) { spent = j.data.rateLimitData.pointsSpentThisHour; resetIn = j.data.rateLimitData.pointsResetIn; }
  return j.data;
}
fs.mkdirSync('result', { recursive: true });
await gql('{ }'.replace('{ }', '{ worldData { __typename } }')); console.log('points at start', spent, 'reset in', resetIn);
const US = '2zBPjv7YhamZGcWy';
const CODES = [US, 'mhcHVznQ7Z2Tfdar', 'jFQ3pgLrxqA91Wdc', 'g9qDWjLBZAdnQKNp', 'VBm3WbKgnDwrjX8C', 'gMv7CwKZXkPaHxfW', 'GgQnhVMvxc6HqfLw', 'rGDvh7bqFfMn3QHP', 'nzKgxPMBvkamh6J3', 'gRYjQNr3FKpt7JGc', 'wxpDvN4XM7tkQWVF', 'zfnGqRvHAdMNbBpt', 'xrM4ntkpYNwdXJKH'];
const out = [];
for (const code of CODES) {
  try {
    const h = (await gql(`{ reportData { report(code:"${code}") { title startTime endTime guild { name } fights { id encounterID name kill startTime endTime size difficulty gameZone { name } enemyNPCs { id gameID instanceCount groupCount } } masterData { abilities { gameID name } actors { id gameID name type subType } } } } }`)).reportData.report;
    const act = new Map(h.masterData.actors.map(a => [a.id, a])), ab = new Map(h.masterData.abilities.map(a => [a.gameID, a.name]));
    const end = h.endTime - h.startTime + 1000;
    const pages = async (args) => { const all = []; let s = 0; for (let i = 0; i < 12 && s != null; i++) { const e = (await gql(`{ reportData { report(code:"${code}") { events(startTime:${s}, endTime:${end}, limit:10000, ${args}) { data nextPageTimestamp } } } }`)).reportData.report.events; all.push(...e.data); s = e.nextPageTimestamp; } return all; };
    const mob = (await pages('dataType:Deaths, hostilityType:Enemies')).map(e => [e.timestamp, act.get(e.targetID)?.name || '?', e.targetInstance || 1, e.fight]);
    const r = { code, guild: h.guild?.name, title: h.title, start: h.startTime, fights: h.fights.map(f => ({ id: f.id, e: f.encounterID, n: f.name, k: f.kill, a: f.startTime, z: f.endTime, size: f.size, zone: f.gameZone?.name, npc: (f.enemyNPCs || []).map(n => [act.get(n.id)?.name, n.instanceCount]) })), mob };
    if (code === US) {
      r.dead = (await pages('dataType:Deaths')).filter(e => act.get(e.targetID)?.type === 'Player').map(e => [e.timestamp, act.get(e.targetID).name, ab.get(e.killingAbilityGameID), e.fight]);
      r.rest = (await pages('dataType:Casts, filterExpression:"ability.name in (\\"Drink\\", \\"Food\\", \\"Refreshment\\", \\"Food & Drink\\", \\"Resurrection\\", \\"Redemption\\", \\"Ancestral Spirit\\", \\"Rebirth\\", \\"Revive\\", \\"Ritual of Summoning\\")"')).filter(e => e.type === 'cast').map(e => [e.timestamp, act.get(e.sourceID)?.name, ab.get(e.abilityGameID)]);
      const t = h.fights.find(f => f.name === 'Tracker Stillwind' && f.kill);
      r.bb = (await pages('dataType:DamageTaken, filterExpression:"ability.id = 1294269"')).filter(e => t && e.timestamp >= t.startTime && e.timestamp <= t.endTime + 500).map(e => [e.timestamp - t.startTime, act.get(e.targetID)?.name]);
    }
    out.push(r); console.log('GOT', code, r.guild, r.fights.length, 'mobs', mob.length, 'points', spent);
  } catch (e) { console.log('SKIP', code, e.message); }
  fs.writeFileSync('result/trash.json', JSON.stringify(out));
}
console.log('DONE', out.length, 'of', CODES.length, 'points', spent);

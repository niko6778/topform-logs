import fs from 'node:fs';
// Umbrinoth: comp, og hvad de hurtigste kills gør ved adds
const { WCL_ID, WCL_SECRET } = process.env, API = 'https://www.warcraftlogs.com/api/v2/client';
const token = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(WCL_ID.trim() + ':' + WCL_SECRET.trim()).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
let spent = 0, resetIn = 0;
async function gql(query) {
  if (spent > 750) throw new Error('point budget reached');
  const r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { pointsSpentThisHour pointsResetIn } }') }) });
  if (r.status === 429) throw new Error('429 no points left');
  const j = await r.json();
  if (j.errors) console.log('ERR', JSON.stringify(j.errors).slice(0, 300));
  if (j.data?.rateLimitData) { spent = j.data.rateLimitData.pointsSpentThisHour; resetIn = j.data.rateLimitData.pointsResetIn; }
  return j.data;
}
fs.mkdirSync('result', { recursive: true });
const un = t => (t && t.data) || t || {}, B = 'Umbrinoth', N_KILLS = 24;
const enc = (await gql(`{ worldData { encounter(id:3488) { ${[['a', ''], ['s10', ', size:10'], ['s20', ', size:20']].map(([k, x]) => `${k}: fightRankings(metric:speed${x}, page:1)`).join(' ')} } } }`)).worldData.encounter;
for (const k of ['a', 's10', 's20']) console.log('RANK', k, enc[k]?.count, enc[k]?.rankings?.length, enc[k]?.error || '', JSON.stringify((enc[k]?.rankings || []).map(r => [Math.round(r.duration / 1000), r.tanks, r.healers, r.melee, r.ranged, r.deaths])).slice(0, 2500));
console.log('points before kills', spent, 'reset in', resetIn);
if (spent > 450) { await new Promise(r => setTimeout(r, (resetIn + 1) * 1000)); spent = 0; }
const list = [enc.s10, enc.a].find(x => x?.rankings?.length)?.rankings || [], seen = new Set(), picks = [];
list.forEach((r, i) => { const g = r.guild?.name || r.report?.code; if (r.report?.code && !seen.has(g) && picks.length < N_KILLS) { seen.add(g); picks.push({ rank: i + 1, guild: g, dur: r.duration / 1000, date: new Date(r.startTime).toISOString().slice(0, 10), code: r.report.code, id: r.report.fightID }); } });
const out = [];
async function one(p) {
  const h = (await gql(`{ reportData { report(code:"${p.code}") { fights(fightIDs:[${p.id}]) { startTime endTime size averageItemLevel } masterData { abilities { gameID name } actors { id name type subType petOwner } } } } }`)).reportData.report;
  const f = h.fights[0], w = `fightIDs:[${p.id}], startTime:${f.startTime}, endTime:${f.endTime}`, x = `target.name != \\"${B}\\"`;
  const act = new Map(h.masterData.actors.map(a => [a.id, a])), ab = new Map(h.masterData.abilities.map(a => [a.gameID, a.name.replace(/ \(Rank \d+\)/, '')]));
  const own = id => { const a = act.get(id); return a?.petOwner ? own(a.petOwner) : a; };
  const d = (await gql(`{ reportData { report(code:"${p.code}") {
    pd: playerDetails(${w}) tgt: table(${w}, dataType:DamageDone, viewBy:Target)
    hit: events(${w}, dataType:DamageDone, limit:10000, filterExpression:"${x}") { data nextPageTimestamp }
    ec: events(${w}, dataType:Casts, hostilityType:Enemies, limit:10000, filterExpression:"ability.name != \\"Melee\\"") { data }
    deb: events(${w}, dataType:Debuffs, hostilityType:Enemies, limit:10000, filterExpression:"type = \\"applydebuff\\" AND ${x}") { data }
    int: events(${w}, dataType:Interrupts, limit:2000) { data } dead: events(${w}, dataType:Deaths, limit:500) { data } } } }`)).reportData.report;
  const pd = un(d.pd).playerDetails || {}, comp = {};
  for (const k of ['tanks', 'healers', 'dps']) comp[k] = (pd[k] || []).map(q => `${q.type}-${q.specs?.[0]?.spec || q.specs?.[0] || q.icon || '?'}`).sort();
  const cls = new Map(['tanks', 'healers', 'dps'].flatMap(k => (pd[k] || []).map(q => [q.id, `${q.type}(${k[0]})`]))), t = e => (e.timestamp - f.startTime) / 1000;
  const adds = {};
  for (const e of d.hit.data) {
    const n = act.get(e.targetID)?.name || '?', a = adds[n] ||= { dmg: 0, inst: {}, sp: {}, by: {} }, amt = (e.amount || 0) + (e.absorbed || 0), key = `${e.targetID}.${e.targetInstance || 1}`, i = a.inst[key] ||= { a: t(e), z: 0, dmg: 0, dead: false };
    a.dmg += amt; i.z = t(e); i.dmg += amt; if (e.overkill != null && e.overkill >= 0 && e.hitPoints === 0 || e.overkill > 0) i.dead = true;
    const s = ab.get(e.abilityGameID) || '?', o = own(e.sourceID), b = cls.get(o?.id) || o?.subType || '?'; a.sp[s] = (a.sp[s] || 0) + amt; a.by[b] = (a.by[b] || 0) + amt;
  }
  const top = (o, n = 7) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n), cnt = l => { const o = {}; for (const k of l) o[k] = (o[k] || 0) + 1; return top(o, 14); };
  const r = { ...p, size: f.size, il: f.averageItemLevel, comp, more: !!d.hit.nextPageTimestamp, tgt: (un(d.tgt).entries || []).map(e => [e.name, e.total]),
    adds: Object.fromEntries(Object.entries(adds).map(([n, a]) => [n, { dmg: a.dmg, inst: Object.values(a.inst).map(i => [+i.a.toFixed(0), +i.z.toFixed(0), i.dmg, i.dead ? 1 : 0]).sort((q, s) => q[0] - s[0]), sp: top(a.sp), by: top(a.by) }])),
    ec: cnt(d.ec.data.map(e => `${act.get(e.sourceID)?.name}:${ab.get(e.abilityGameID)}:${e.type}`)), nether: d.ec.data.filter(e => /nether tear|might of the legion|cave in/i.test(ab.get(e.abilityGameID) || '') && e.type === 'cast').map(e => [ab.get(e.abilityGameID), +t(e).toFixed(0)]),
    cc: cnt(d.deb.data.map(e => `${act.get(e.targetID)?.name}:${ab.get(e.abilityGameID)}`)), ints: cnt(d.int.data.map(e => ab.get(e.extraAbilityGameID))), dead: d.dead.data.filter(e => act.get(e.targetID)?.type === 'Player').map(e => [+t(e).toFixed(0), cls.get(e.targetID), ab.get(e.killingAbilityGameID)]) };
  out.push(r);
}
let next = 0;
await Promise.all(Array.from({ length: 5 }, async () => { while (next < picks.length) { const p = picks[next++]; try { await one(p); } catch (e) { console.log('SKIP', p.rank, p.guild, e.message); } } }));
out.sort((a, b) => a.rank - b.rank); fs.writeFileSync('result/umb.json', JSON.stringify(out));
for (const r of out) console.log('GOT', JSON.stringify(r));
console.log('DONE', out.length, 'of', picks.length, 'points', spent);

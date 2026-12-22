import fs from 'node:fs';
import { loadKit, deepFight, deepTank, addPulls } from '../tools/deep.mjs';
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
fs.mkdirSync('data', { recursive: true });
const kit = await loadKit('data');
console.log(Object.keys(kit).join());
const idx = await (await fetch('https://niko6778.github.io/topform-logs/data/index.json?t=' + Date.now())).json();
const all = (await gql(`{ reportData { ${idx.reports.map((r, i) => `r${i}: report(code:"${r.code}") { visibility }`).join(' ')} } }`)).reportData;
idx.reports.forEach((r, i) => console.log('ACCESS', r.code, r.host, new Date(r.start).toISOString().slice(0, 10), r.kills.length, 'kills', all['r' + i] ? all['r' + i].visibility : 'NO ACCESS'));
const rep = idx.reports.find((r, i) => all['r' + i] && r.kills.some(k => k.enc < 4000 && k.size === 20)), code = rep.code, id = rep.kills.find(k => k.size === 20).id;
console.log('testing', code, id);
const x = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${id}]) { startTime endTime encounterID } } } }`)).reportData.report.fights[0];
const f = `fightIDs:[${id}], startTime:${x.startTime}, endTime:${x.endTime}`;
const g = (await gql(`{ reportData { report(code:"${code}") { a: graph(dataType:Resources, hostilityType:Enemies, abilityID:1000, ${f}) } } }`)).reportData.report.a;
console.log('graph', cut(g, 900));
console.log('graph series', ((g.data || g).series || []).map(s => [s.name, s.type, s.id, s.guid, (s.data || []).length].join(' ')).join(' | '));
const pd = (await gql(`{ reportData { report(code:"${code}") { p: playerDetails(${f}) } } }`)).reportData.report.p.data.playerDetails;
const players = ['tanks', 'healers', 'dps'].flatMap(r => pd[r].map(p => ({ name: p.name, id: p.id, role: r, cls: p.type })));
const one = players.find(p => p.role === 'dps');
await gql(`{ reportData { report(code:"${code}") { a: events(dataType:DamageDone, sourceID:${one.id}, includeResources:true, limit:10000, ${f}) { data nextPageTimestamp } } } }`);
try {
  const d = await deepFight(kit, gql, code, { id }, players);
  fs.mkdirSync('result/deep', { recursive: true }); fs.writeFileSync(`result/deep/${code}-${id}.json`, JSON.stringify(d));
  console.log('size', JSON.stringify(d).length, Object.keys(d).join());
  console.log('hp', d.bosses, d.hp.length, cut(d.hp, 300)); console.log('deb', cut(d.deb, 1500));
  console.log('ci', cut(Object.entries(d.ci).slice(0, 2), 2500)); console.log('healErr', d.healErr, 'tankErr', cut(d.tankErr));
  for (const [n, h] of Object.entries(d.heal || {})) console.log('HEAL', n, cut({ ...h, mana: { ...(h.mana || {}), curve: h.mana && h.mana.curve.length }, spells: h.spells.length, manaGained: undefined }, 2200));
  console.log('dead', cut(d.dead, 1500));
  for (const [n, h] of Object.entries(d.tank)) console.log('TANK', n, cut(h, 6000));
} catch (e) { console.log(e.stack); }
// Sammenligning: de fem fra tops for en dps, en healer og en tank på samme boss
const fr = rep.kills.find(k => k.id === id), base = 'https://niko6778.github.io/topform-logs/data/';
fs.mkdirSync('result/tops', { recursive: true });
for (const s of ['Warrior-Fury-dps', 'Mage-Arcane-dps', 'Warrior-Protection-dps']) {
  const key = `${fr.enc}-${fr.size}-${fr.diff}-${s}`;
  try {
    const cur = await (await fetch(base + 'tops/' + key + '.json')).json();
    const fs2 = (await gql(`{ reportData { ${cur.tops.map((t, i) => `r${i}: report(code:"${t.code}") { fights(fightIDs:[${t.fight.id}]) { id startTime endTime } }`).join(' ')} } }`)).reportData;
    console.log('PULLS', s, await addPulls(kit, gql, cur.tops.map((t, i) => fs2['r' + i] && { code: t.code, fight: fs2['r' + i].fights[0], enc: fr.enc, id: t.actor.id, t }).filter(Boolean)));
    console.log(cut(cur.tops.map(t => [t.actor.name, t.hp && t.hp.length, t.hpB, t.pull && t.pull.tree]), 900));
    if (/Prot/.test(s)) for (const t of cur.tops.slice(0, 2)) { try { t.tank = await deepTank(kit, gql, t.code, t.fight.id, t.actor.name); console.log('TANK PEER', cut(t.tank, 500)); } catch (e) { console.log(e.stack); } }
    fs.writeFileSync(`result/tops/${key}.json`, JSON.stringify(cur));
  } catch (e) { console.log(key, e.stack); }
}
// 2026-12-22T19:01:18Z
